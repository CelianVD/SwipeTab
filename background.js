const shots = new Map();
const sessions = new Map(); // windowId -> liste d'onglets figée pendant le geste
const closed = new Map(); // windowId -> onglets fermés depuis la vue
const restoring = new Set(); // fenêtres où l'on ne doit pas photographier la vue

async function capture(windowId) {
  if (restoring.has(windowId)) return;
  try {
    const [tab] = await browser.tabs.query({ active: true, windowId });
    const img = await browser.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 92 });
    const [now] = await browser.tabs.query({ active: true, windowId });
    if (tab && now && tab.id === now.id) shots.set(tab.id, img);
  } catch (e) { /* page protégée */ }
}
const later = (windowId) => setTimeout(() => capture(windowId), 300);

browser.tabs.onActivated.addListener(({ windowId }) => later(windowId));
browser.tabs.onUpdated.addListener((id, info, tab) => {
  if (info.status === "complete" && tab.active) later(tab.windowId);
});
browser.tabs.onRemoved.addListener((id) => shots.delete(id));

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
    return { count: tabs.length, index, vertical };
  }
  const s = sessions.get(win);
  if (!s) return;
  if (msg.type === "data") {
    return { index: s.index, tabs: s.tabs.map((t) => ({ pinned: t.pinned, title: t.title, img: /^about:(?!newtab|home)/.test(t.url) ? undefined : shots.get(t.id), icon: t.favIconUrl, url: t.url })) };
  }
  if (msg.type === "close") {
    const tab = s.tabs[msg.index];
    if (!tab || tab.pinned || s.tabs.length < 2) return false;
    const stack = closed.get(win) || [];
    stack.push({ tab, index: msg.index, shot: shots.get(tab.id) });
    closed.set(win, stack.slice(-25));
    s.tabs.splice(msg.index, 1);
    if (msg.index < s.index) s.index--;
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
    if (!tab) return null;
    const pinned = !tab.pinned, current = s.tabs[s.index];
    await browser.tabs.update(tab.id, { pinned });
    tab.pinned = pinned;
    const before = [...s.tabs];
    if (!s.recent) { // Firefox déplace l'onglet : la vue suit l'ordre de la barre
      const place = new Map((await browser.tabs.query({ windowId: win })).map((t) => [t.id, t.index]));
      s.tabs.sort((a, b) => place.get(a.id) - place.get(b.id));
      s.index = s.tabs.indexOf(current);
    }
    return { pinned, current: s.index, order: s.tabs.map((t) => before.indexOf(t)) };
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
      const index = Math.min(last.index, s.tabs.length);
      s.tabs.splice(index, 0, { ...last.tab, id: tab.id });
      if (index <= s.index) s.index++;
      if (last.shot) shots.set(tab.id, last.shot);
      const t = last.tab;
      return { index, tab: { title: t.title, url: t.url, icon: t.favIconUrl, img: /^about:(?!newtab|home)/.test(t.url) ? undefined : last.shot } };
    } finally {
      setTimeout(() => restoring.delete(win), 600);
    }
  }
  if (msg.type === "go" && s.tabs[msg.index]) {
    await browser.tabs.update(s.tabs[msg.index].id, { active: true });
  }
});

// Barres masquées : des marques invisibles dans le titre de la fenêtre, lues par userChrome.css.
const TABS = "\u2063", URLBAR = "\u2064";
const BOOKMARKS = "\u2062", HOVER = "\u2061";
async function markWindows() {
  const s = await browser.storage.local.get({ hideUi: "none", hideBookmarks: false, hoverTabs: false });
  const tabs = s.hideUi === "tabs" || s.hideUi === "all";
  const mark = (tabs ? TABS : "")
    + (s.hideUi === "url" || s.hideUi === "all" ? URLBAR : "")
    + (s.hideUi === "all" || (s.hideUi === "url" && s.hideBookmarks) ? BOOKMARKS : "")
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
  await browser.storage.local.set({ hideUi: "none" });
  await markWindows();
});

// Présentation à la première installation.
browser.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") browser.tabs.create({ url: "onboarding.html" });
});