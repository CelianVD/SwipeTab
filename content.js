let prefs = { ...DEFAULTS };
const loadPrefs = () => browser.storage.local.get(DEFAULTS).then((p) => { prefs = p; });
loadPrefs();
browser.storage.onChanged.addListener(loadPrefs);
// -1 : souris à gauche = onglet de droite ; 1 : l'inverse
const sens = () => (prefs.invert ? 1 : -1);
const DEAD_ZONE = 40;  // pixels avant que le geste démarre
let anchor = null;
let g = null;          // geste en cours
let grid = null;       // vue d'ensemble (Alt+Q)

// Dès la zone morte franchie : 1 onglet, et on y reste sur une large plage.
// Ensuite, un onglet de plus tous les prefs.step pixels. Revenir au départ annule.
const tabsFor = (d) => Math.abs(d) <= DEAD_ZONE ? 0
  : Math.sign(d) * (1 + Math.floor(Math.max(0, Math.abs(d) - DEAD_ZONE - prefs.step / 2) / prefs.step));
// Distance minimale qui donne n onglets.
const distanceFor = (n) => n === 0 ? 0
  : Math.sign(n) * (Math.abs(n) === 1 ? DEAD_ZONE + 1 : DEAD_ZONE + prefs.step * (Math.abs(n) - 0.5));
const clamp = (i, count) => Math.max(0, Math.min(count - 1, i));

function target(x) {
  const wanted = g.start + sens() * tabsFor(x - g.x);
  const index = clamp(wanted, g.count);
  // Au bout : on recale l'origine pour qu'un demi-tour réponde tout de suite.
  if (index !== wanted) g.x = x - distanceFor((index - g.start) * sens());
  return index;
}
const send = (pos, final) => g.frame && g.frame.contentWindow.postMessage(
  { pos, final, ...(g.wheel && { way: prefs.wheelAnim !== "auto" ? prefs.wheelAnim : g.vertical ? "btt" : "rtl", speed: prefs.speed }) }, "*");

async function begin(me) {
  g = me;
  const info = await browser.runtime.sendMessage({ type: "start" });
  if (g !== me) return;
  // Geste éclair (Alt relâché avant que la vue soit prête) : un seul onglet.
  // (À la molette, on affiche quand même la vue pour jouer l'animation.)
  if (me.released && !me.wheel) {
    g = null;
    const index = clamp(info.index + sens() * Math.sign(me.last - me.x), info.count);
    if (index !== info.index) await browser.runtime.sendMessage({ type: "go", index });
    return;
  }
  Object.assign(g, info, { start: info.index });

  g.frame = document.createElement("iframe");
  g.frame.src = browser.runtime.getURL("overlay.html");
  g.shield = document.createElement("div");
  const full = "all:initial;position:fixed;top:0;left:0;width:100vw;height:100vh;border:0;z-index:2147483647;";
  g.frame.style.cssText = full + "opacity:0;"; // invisible tant que les images ne sont pas prêtes
  g.shield.style.cssText = full + "cursor:none;";
  g.frame.onload = () => g === me && (me.wheel ? turn() : send(target(me.last)));
  document.documentElement.append(g.frame, g.shield);
  // Si la vue ne répond pas, on ne reste pas bloqué derrière elle.
  setTimeout(() => {
    if (g !== me || !me.wheel || me.ready) return;
    me.ready = true;
    if (me.released) end(true);
  }, 1500);
}

async function end(commit) {
  anchor = null;
  const me = g;
  if (!me || me.ending) return;
  clearTimeout(wheelTimer);
  if (me.count === undefined || (me.wheel && !me.ready)) {
    if (commit) me.released = true; // terminé dès que la vue est prête
    else {
      if (me.frame) { me.frame.remove(); me.shield.remove(); }
      g = null;
    }
    return;
  }
  me.ending = true;
  const index = !commit ? me.start : me.wheel ? me.start + me.steps : Math.round(target(me.last));
  send(index, true);
  await new Promise((r) => setTimeout(r, 350));
  if (index !== me.start) await browser.runtime.sendMessage({ type: "go", index });
  // Crans reçus pendant la fin de l'animation : aucun n'est perdu.
  for (const dir of me.extra || []) browser.runtime.sendMessage({ type: "step", dir });
  setTimeout(() => { me.frame.remove(); me.shield.remove(); g = null; }, 80);
}

// Alt + molette avec animation : la même bande d'onglets que le geste souris.
let wheelTimer = 0;
function turn() {
  g.steps = clamp(g.start + g.steps, g.count) - g.start;
  send(g.start + g.steps);
}
function wheelStep(dir) {
  if (!prefs.speed) { // animations « Aucune » : changement immédiat
    if (g) end(false);
    browser.runtime.sendMessage({ type: "step", dir });
    return;
  }
  if (g && g.ending) { (g.extra || (g.extra = [])).push(dir); return; }
  const fresh = !g;
  if (fresh) g = { steps: 0 };
  g.wheel = true; // un geste souris en cours passe à la molette
  g.released = false;
  g.steps = (g.steps || 0) + dir;
  if (g.count !== undefined) turn();
  if (fresh) begin(g);
  // Validation au relâchement d'Alt, ou après un court arrêt de la molette.
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(() => end(true), 900);
}

function closeGrid() { if (grid) grid.remove(); grid = null; }

async function openGrid() {
  const frame = grid = document.createElement("iframe");
  // Ce qui est tapé avant que la vue soit prête.
  frame.pending = { steps: 0, released: false };
  await browser.runtime.sendMessage({ type: "start", recent: prefs.order === "recent" });
  if (grid !== frame) return;
  frame.src = browser.runtime.getURL("grid.html");
  frame.style.cssText = "all:initial;position:fixed;top:0;left:0;width:100vw;height:100vh;border:0;z-index:2147483647;";
  frame.onload = () => frame.focus();
  document.documentElement.append(frame);
}

addEventListener("keydown", (e) => {
  if (!e.isTrusted) return;
  if (grid && (e.key === "Delete" || e.key === "Backspace")) { // si la vue n'a pas le clavier
    e.preventDefault();
    if (!grid.pending) grid.contentWindow.postMessage("glisse-delete", "*");
    return;
  }
  if (!isShortcut(e, prefs.shortcut) || g || e.repeat) return;
  e.preventDefault();
  if (!grid) openGrid();
  else if (grid.pending) grid.pending.steps++;
  else grid.contentWindow.postMessage("glisse-next", "*");
}, true);

addEventListener("message", (e) => {
  if (e.data === "glisse-close" && e.origin + "/" === browser.runtime.getURL("")) closeGrid();
  if (e.data === "glisse-grid-ready" && grid && grid.pending && e.origin + "/" === browser.runtime.getURL("")) {
    grid.contentWindow.postMessage({ type: "glisse-pending", ...grid.pending }, "*");
    grid.pending = null;
  }
  if (e.data === "glisse-ready" && g && g.frame && e.origin + "/" === browser.runtime.getURL("")) {
    g.frame.style.opacity = 1;
    g.ready = true;
    if (g.wheel && g.released) end(true);
  }
});

addEventListener("mousemove", (e) => {
  if (!e.isTrusted || grid || (g && g.ending)) return;
  if (!e.altKey) return end(true);
  if (g && g.wheel) return;
  if (anchor === null) anchor = e.screenX;
  if (g && g.released) return;
  if (g) { g.last = e.screenX; if (g.count !== undefined) send(target(g.last)); }
  else if (prefs.gesture && Math.abs(e.screenX - anchor) > DEAD_ZONE && !e.buttons) begin({ x: anchor, last: e.screenX });
}, true);

addEventListener("keyup", (e) => {
  if (!e.isTrusted) return;
  // Alt relâché alors que la page a encore le clavier : on le signale à la vue.
  if (grid && e.key === holdKey(prefs.shortcut)) {
    e.preventDefault();
    if (grid.pending) grid.pending.released = true;
    else grid.contentWindow.postMessage("glisse-release", "*");
  }
  if (e.key !== "Alt") return;
  if (g) e.preventDefault(); // évite l'ouverture du menu Firefox
  end(true);
}, true);
addEventListener("keydown", (e) => {
  if (e.isTrusted && e.key === "Escape" && g) { e.preventDefault(); end(false); }
}, true);
addEventListener("blur", (e) => { if (e.target === window) end(false); });

// Alt + molette : un cran = un onglet (vers le bas : à droite).
let wheelSum = 0, wheelTime = 0;
addEventListener("wheel", (e) => {
  if (!e.isTrusted || !e.altKey || e.ctrlKey || !prefs.wheel || grid) return;
  e.preventDefault(); // sinon Firefox navigue dans l'historique
  e.stopPropagation();
  anchor = null;
  // Un pavé tactile envoie beaucoup de petits défilements : on les cumule.
  wheelSum += e.deltaMode ? Math.sign(e.deltaY) * 40 : e.deltaY;
  if (Math.abs(wheelSum) < 40 || e.timeStamp - wheelTime < 80) return;
  wheelStep(Math.sign(wheelSum));
  wheelSum = 0;
  wheelTime = e.timeStamp;
}, { capture: true, passive: false });

// Après fermeture de l'onglet courant, la vue se rouvre sur le voisin.
browser.runtime.onMessage.addListener((msg) => { if (msg.type === "open-grid" && !grid) openGrid(); });
