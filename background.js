const shots = new Map();
const sessions = new Map(); // windowId -> liste d'onglets figée pendant le geste
const closed = new Map(); // windowId -> onglets fermés depuis la vue
const restoring = new Set(); // fenêtres où l'on ne doit pas photographier la vue
// Jeton à usage unique de chaque vue : un site qui chargerait grid.html n'en a pas.
const tokens = new Map(); // jeton -> { tabId, frameId de la première vue qui le présente }
const VIEWS = ["grid.html", "overlay.html"].map((p) => browser.runtime.getURL(p));
function newToken(tabId) {
  for (const [key, v] of tokens) if (v.tabId === tabId) tokens.delete(key);
  const token = crypto.randomUUID();
  tokens.set(token, { tabId, frameId: null });
  return token;
}
function allowed(msg, sender) {
  if (!VIEWS.includes(sender.url.split(/[?#]/)[0])) return true; // script de contenu
  const v = tokens.get(msg.token);
  if (!v || v.tabId !== sender.tab.id) return false;
  v.frameId ??= sender.frameId;
  return v.frameId === sender.frameId;
}

async function capture(windowId) {
  if (restoring.has(windowId)) return;
  try {
    const [tab] = await browser.tabs.query({ active: true, windowId });
    // Jamais de photo pendant que la vue couvre la page : la miniature serait grise.
    if (tab && await browser.tabs.sendMessage(tab.id, { type: "covered" }).catch(() => false)) return;
    const img = await browser.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 92 });
    const [now] = await browser.tabs.query({ active: true, windowId });
    if (tab && now && tab.id === now.id) shots.set(tab.id, img);
  } catch (e) { /* page protégée */ }
}
const later = (windowId) => setTimeout(() => capture(windowId), 300);

browser.tabs.onActivated.addListener(({ windowId, previousTabId }) => {
  // En quittant un onglet, on y referme la vue (sauf pendant une réouverture).
  if (previousTabId && !restoring.has(windowId)) browser.tabs.sendMessage(previousTabId, { type: "close-grid" }).catch(() => {});
  later(windowId);
});
browser.tabs.onUpdated.addListener((id, info, tab) => {
  if (info.status === "complete" && tab.active) later(tab.windowId);
});
browser.tabs.onRemoved.addListener((id) => {
  shots.delete(id);
  for (const [key, v] of tokens) if (v.tabId === id) tokens.delete(key);
});

let queue = Promise.resolve(); // les crans de molette sont traités dans l'ordre
function step(windowId, dir) {
  queue = queue.then(async () => {
    const tabs = (await browser.tabs.query({ windowId })).filter((t) => !t.hidden);
    const next = tabs[tabs.findIndex((t) => t.active) + dir];
    if (next) await browser.tabs.update(next.id, { active: true });
  }).catch(() => {});
  return queue;
}

browser.runtime.onMessage.addListener(async (msg, sender) => {
  if (!allowed(msg, sender)) return;
  const win = sender.tab.windowId;
  if (msg.type === "step") return step(win, msg.dir);
  if (msg.type === "start") {
    await capture(win);
    const tabs = (await browser.tabs.query({ windowId: win })).filter((t) => !t.hidden);
    if (msg.recent) tabs.sort((a, b) => b.lastAccessed - a.lastAccessed); // ordre Alt+Tab
    const index = tabs.findIndex((t) => t.id === sender.tab.id);
    // Tente de capturer les onglets sans image (about:, nouvel onglet, non visités).
    const missing = tabs.filter((t) => !shots.has(t.id) && !t.discarded).map((t) =>
      browser.tabs.captureTab(t.id, { format: "jpeg", quality: 92 }).then((img) => shots.set(t.id, img)).catch(() => {}));
    await Promise.race([Promise.all(missing), new Promise((r) => setTimeout(r, 400))]);
    sessions.set(win, { tabs, index, recent: msg.recent });
    // Onglets verticaux ? (Firefox 142+ ; avant, on les considère horizontaux.)
    let vertical = false;
    try { vertical = (await browser.browserSettings.verticalTabs.get({})).value; } catch (e) { /* ancien Firefox */ }
    return { count: tabs.length, index, vertical, token: newToken(sender.tab.id) };
  }
  const s = sessions.get(win);
  if (!s) return;
  if (msg.type === "data") {
    const groups = {};
    for (const g of await browser.tabGroups.query({ windowId: win }).catch(() => [])) groups[g.id] = { title: g.title, color: g.color };
    return {
      index: s.tabs.findIndex((t) => t.id === sender.tab.id), recent: s.recent, groups,
      tabs: s.tabs.map((t) => ({ id: t.id, pinned: t.pinned, groupId: t.groupId ?? -1, lastAccessed: t.lastAccessed, title: t.title, img: image(t, shots.get(t.id)), icon: t.favIconUrl, url: t.url })),
    };
  }
  if (msg.type === "close") {
    const tab = s.tabs[msg.index];
    if (!tab || tab.pinned || s.tabs.length < 2) return false;
    const group = tab.groupId > -1 ? await browser.tabGroups.get(tab.groupId).catch(() => null) : null;
    const stack = closed.get(win) || [];
    stack.push({ tab, group, index: msg.index, shot: shots.get(tab.id) });
    closed.set(win, stack.slice(-25));
    s.tabs.splice(msg.index, 1);
    if (tab.id === sender.tab.id) {
      // La vue est dans cet onglet : on passe au voisin, puis on l'y rouvre.
      const next = s.tabs[Math.min(msg.index, s.tabs.length - 1)];
      await browser.tabs.update(next.id, { active: true });
      await browser.tabs.remove(tab.id);
      browser.tabs.sendMessage(next.id, { type: "open-grid" }).catch(() => {});
    } else await browser.tabs.remove(tab.id);
    return true;
  }
  if (msg.type === "pin") {
    const tab = s.tabs[msg.index];
    if (!tab) return false;
    await browser.tabs.update(tab.id, { pinned: !tab.pinned });
    await refresh(win, s);
    return true;
  }
  if (msg.type === "rename") {
    await browser.tabGroups.update(msg.groupId, { title: msg.title });
    return true;
  }
  if (msg.type === "drop") {
    try { await drop(win, msg); } catch (e) { console.error(e); }
    await refresh(win, s);
    return true;
  }
  if (msg.type === "undo") {
    const stack = closed.get(win) || [];
    const last = stack.pop();
    if (!last) return null;
    const found = (await browser.sessions.getRecentlyClosed())
      .find((r) => r.tab && r.tab.windowId === win && r.tab.url === last.tab.url);
    if (!found) return null; // oublié par Firefox (navigation privée, déjà rouvert…)
    restoring.add(win);
    try {
      const { tab } = await browser.sessions.restore(found.tab.sessionId);
      await browser.tabs.update(sender.tab.id, { active: true }); // on reste sur la vue
      if (last.group) await regroup(tab.id, last);
      s.tabs.splice(Math.min(last.index, s.tabs.length), 0, { ...last.tab, id: tab.id });
      if (last.shot) shots.set(tab.id, last.shot);
      await refresh(win, s);
      return { id: tab.id };
    } finally {
      setTimeout(() => restoring.delete(win), 600);
    }
  }
  if (msg.type === "go" && s.tabs[msg.index]) {
    await browser.tabs.update(s.tabs[msg.index].id, { active: true });
  }
});

const image = (t, shot) => (/^about:(?!newtab|home)/.test(t.url) ? undefined : shot);

// Relit les onglets après un changement. En ordre « récents », la vue garde son ordre.
async function refresh(win, s) {
  const now = (await browser.tabs.query({ windowId: win })).filter((t) => !t.hidden);
  if (!s.recent) { s.tabs = now; return; }
  const byId = new Map(now.map((t) => [t.id, t]));
  const kept = s.tabs.filter((t) => byId.has(t.id)).map((t) => byId.get(t.id));
  s.tabs = kept.concat(now.filter((t) => !kept.includes(t)));
}

// Un onglet rouvert retrouve son groupe, recréé s'il avait disparu avec lui.
async function regroup(tabId, { tab, group }) {
  try { await browser.tabs.group({ tabIds: [tabId], groupId: tab.groupId }); }
  catch (e) {
    const groupId = await browser.tabs.group({ tabIds: [tabId] });
    await browser.tabGroups.update(groupId, { title: group.title, color: group.color });
  }
}

// Glisser-déposer. source : { tabId } ou { groupId } ; target : pareil (absent pour « out »).
// where : "before", "after", "into" (grouper) ou "out" (sortir du groupe).
async function drop(win, { source, target, where }) {
  const all = () => browser.tabs.query({ windowId: win });
  let tabs = await all();
  const members = (ref) => tabs.filter((t) => (ref.groupId !== undefined ? t.groupId === ref.groupId : t.id === ref.tabId));
  const moved = members(source);
  if (!moved.length) return;
  if (where === "out") return browser.tabs.ungroup([source.tabId]);
  const aim = members(target);
  if (!aim.length || aim.some((t) => moved.includes(t)) || aim[0].pinned !== moved[0].pinned) return;
  if (where === "into") {
    if (source.groupId !== undefined || moved[0].pinned) return;
    const groupId = target.groupId ?? (aim[0].groupId > -1 ? aim[0].groupId : undefined);
    return browser.tabs.group(groupId === undefined ? { tabIds: [aim[0].id, source.tabId] } : { tabIds: [source.tabId], groupId });
  }
  if (source.tabId !== undefined) {
    // D'abord l'appartenance au groupe (celle de la cible), ensuite la place.
    const groupId = target.tabId !== undefined ? aim[0].groupId ?? -1 : -1;
    if ((moved[0].groupId ?? -1) !== groupId) {
      if (groupId === -1) await browser.tabs.ungroup([source.tabId]);
      else await browser.tabs.group({ tabIds: [source.tabId], groupId });
      tabs = await all();
    }
  }
  // Position calculée sans les onglets déplacés.
  const ids = new Set(members(source).map((t) => t.id));
  const rest = tabs.filter((t) => !ids.has(t.id));
  const places = members(target).map((t) => rest.findIndex((r) => r.id === t.id));
  const index = where === "before" ? Math.min(...places) : Math.max(...places) + 1;
  if (source.groupId !== undefined) await browser.tabGroups.move(source.groupId, { index });
  else await browser.tabs.move(source.tabId, { index });
}

// Barres masquées : des marques invisibles dans le titre de la fenêtre, lues par userChrome.css.
const TABS = "\u2063", URLBAR = "\u2064";
const BOOKMARKS = "\u2062", HOVER = "\u2061";
async function markWindows() {
  const s = await browser.storage.local.get({ hideUi: "none", hideBookmarks: false, hoverTabs: false });
  const tabs = s.hideUi === "tabs" || s.hideUi === "all";
  const mark = (tabs ? TABS : "")
    + (s.hideUi === "url" || s.hideUi === "all" ? URLBAR : "")
    + (s.hideUi === "all" || s.hideBookmarks ? BOOKMARKS : "")
    + (tabs && s.hoverTabs ? HOVER : "");
  for (const w of await browser.windows.getAll()) {
    await browser.windows.update(w.id, { titlePreface: mark }).catch(console.error);
  }
}
browser.storage.onChanged.addListener((c) => { if (c.hideUi || c.hideBookmarks || c.hoverTabs) markWindows(); });
browser.windows.onCreated.addListener(markWindows);
markWindows();

// Issue de secours au clavier : réaffiche toujours tout, sans jamais masquer.
browser.commands.onCommand.addListener(async (name) => {
  if (name !== "toggle-ui") return;
  await browser.storage.local.set({ hideUi: "none", hideBookmarks: false });
  await markWindows();
});

// Présentation à la première installation.
browser.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") browser.tabs.create({ url: "onboarding.html" });
});