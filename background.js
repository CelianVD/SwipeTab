const shots = new Map();
const sessions = new Map(); // windowId -> liste d'onglets figée pendant le geste

async function capture(windowId) {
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
    sessions.set(win, { tabs, index });
    // Onglets verticaux ? (Firefox 142+ ; avant, on les considère horizontaux.)
    let vertical = false;
    try { vertical = (await browser.browserSettings.verticalTabs.get({})).value; } catch (e) { /* ancien Firefox */ }
    return { count: tabs.length, index, vertical };
  }
  const s = sessions.get(win);
  if (!s) return;
  if (msg.type === "data") {
    return { index: s.index, tabs: s.tabs.map((t) => ({ title: t.title, img: /^about:(?!newtab|home)/.test(t.url) ? undefined : shots.get(t.id), icon: t.favIconUrl, url: t.url })) };
  }
  if (msg.type === "close") {
    const tab = s.tabs[msg.index];
    if (!tab || s.tabs.length < 2) return false;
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
  if (msg.type === "go" && s.tabs[msg.index]) {
    await browser.tabs.update(s.tabs[msg.index].id, { active: true });
  }
});
