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
let ctrlDown = false;  // distingue la vraie touche Control du pincement sur pavé tactile
const move = () => MODS[prefs.moveKey] || MODS.alt;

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
const send = (pos, final) => g.frame && tell(g.frame, g.token,
  { pos, final, ...(g.wheel && !g.pad && { way: prefs.wheelAnim !== "auto" ? prefs.wheelAnim : g.vertical ? "btt" : "rtl", speed: prefs.speed }) });

async function begin(me) {
  g = me;
  let info;
  try {
    info = await browser.runtime.sendMessage({ type: "start" });
  } catch (e) {
    console.error(e);
    if (g === me) g = null;
    return;
  }
  if (g !== me) return;
  // Geste éclair (touche relâchée avant que la vue soit prête) : un seul onglet.
  // (À la molette, on affiche quand même la vue pour jouer l'animation.)
  if (me.released && !me.wheel) {
    g = null;
    const index = clamp(info.index + sens() * Math.sign(me.last - me.x), info.count);
    if (index !== info.index) await browser.runtime.sendMessage({ type: "go", index });
    return;
  }
  Object.assign(g, info, { start: info.index });

  g.frame = document.createElement("iframe");
  g.frame.src = `${browser.runtime.getURL("overlay.html")}#${info.token}`;
  g.shield = document.createElement("div");
  const full = "all:initial;position:fixed;top:0;left:0;width:100vw;height:100vh;border:0;z-index:2147483647;";
  g.frame.style.cssText = full + "opacity:0;"; // invisible tant que les images ne sont pas prêtes
  g.shield.style.cssText = full + "cursor:none;";
  g.frame.onload = () => g === me && (me.wheel ? turn() : send(target(me.last)));
  g.host = mount(g.frame, g.shield);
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
      if (me.host) me.host.remove();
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
  setTimeout(() => { me.host.remove(); g = null; }, 80);
}

// Alt + molette avec animation : la même bande d'onglets que le geste souris.
let wheelTimer = 0;
function turn() {
  const wanted = g.pad ? sens() * Math.round(-g.sum / prefs.padStep) : g.steps;
  g.steps = clamp(g.start + wanted, g.count) - g.start;
  // Au bout de la liste : un demi-tour doit répondre tout de suite.
  if (g.pad && g.steps !== wanted) g.sum = -sens() * g.steps * prefs.padStep;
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
  g.pad = false;
  g.released = false;
  g.steps = (g.steps || 0) + dir;
  if (g.count !== undefined) turn();
  if (fresh) begin(g);
  // Validation au relâchement de la touche, ou après un court arrêt de la molette.
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(() => end(true), 900);
}

const PAD_START = 8; // px avant d'afficher la vue ; le premier onglet vient à mi-course
// Alt + deux doigts à l'horizontale : comme Alt + souris, la bande suit les doigts
// et seul le relâchement de la touche valide.
function swipe(dx) {
  if (g && g.ending) return;
  const fresh = !g;
  if (fresh) g = { steps: 0 };
  clearTimeout(wheelTimer);
  if (!g.pad) g.sum = -sens() * (g.steps || 0) * prefs.padStep;
  g.pad = g.wheel = true;
  g.released = false;
  g.sum += dx;
  if (g.count !== undefined) turn();
  if (fresh) begin(g);
}

// La vue vit dans un shadow DOM fermé : la page ne peut ni l'atteindre ni lire son adresse.
function mount(...nodes) {
  const host = document.createElement("swipetab-view");
  host.style.cssText = "all:initial;";
  host.attachShadow({ mode: "closed" }).append(...nodes);
  document.documentElement.append(host);
  return host;
}
// Ordre envoyé à une vue : le jeton prouve qu'il ne vient pas de la page.
const tell = (frame, token, data) => frame.contentWindow.postMessage({ ...data, token }, "*");
const tellGrid = (type, more) => tell(grid, grid.token, { type, ...more });

function closeGrid() {
  if (grid && grid.host) grid.host.remove();
  grid = null;
}

async function openGrid() {
  const frame = grid = document.createElement("iframe");
  // Ce qui est tapé avant que la vue soit prête.
  frame.pending = { steps: 0, released: false };
  let info;
  try {
    info = await browser.runtime.sendMessage({ type: "start", recent: prefs.order === "recent" });
  } catch (e) { // sinon le raccourci resterait muet jusqu'au rechargement de la page
    console.error(e);
    if (grid === frame) closeGrid();
    return;
  }
  if (grid !== frame) return;
  frame.token = info.token;
  frame.src = `${browser.runtime.getURL("grid.html")}#${info.token}`;
  frame.style.cssText = "all:initial;position:fixed;top:0;left:0;width:100vw;height:100vh;border:0;z-index:2147483647;";
  frame.onload = () => frame.focus();
  frame.host = mount(frame);
}

addEventListener("keydown", (e) => {
  if (!e.isTrusted) return;
  if (grid && (e.key === "Delete" || e.key === "Backspace")) { // si la vue n'a pas le clavier
    e.preventDefault();
    if (!grid.pending) tellGrid("glisse-delete");
    return;
  }
  if (grid && isUndo(e)) {
    e.preventDefault();
    if (!grid.pending && !e.repeat) tellGrid("glisse-undo");
    return;
  }
  if (grid && isPin(e, prefs.shortcut) && !isShortcut(e, prefs.shortcut)) {
    e.preventDefault();
    if (!grid.pending && !e.repeat) tellGrid("glisse-pin");
    return;
  }
  if (!isShortcut(e, prefs.shortcut) || g || e.repeat) return;
  e.preventDefault();
  if (!grid) openGrid();
  else if (grid.pending) grid.pending.steps++;
  else tellGrid("glisse-next");
}, true);

addEventListener("message", (e) => {
  if (e.data === "glisse-close" && e.origin + "/" === browser.runtime.getURL("")) closeGrid();
  if (e.data === "glisse-grid-ready" && grid && grid.pending && e.origin + "/" === browser.runtime.getURL("")) {
    tellGrid("glisse-pending", grid.pending);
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
  ctrlDown = e.ctrlKey;
  if (!e[move().prop]) return end(true);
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
    else tellGrid("glisse-release");
  }
  if (e.key === "Control") ctrlDown = false;
  if (e.key !== move().key) return;
  if (g) e.preventDefault(); // évite l'ouverture du menu Firefox
  end(true);
}, true);
addEventListener("keydown", (e) => {
  if (e.isTrusted && e.key === "Escape" && g) { e.preventDefault(); end(false); }
}, true);
addEventListener("keydown", (e) => { if (e.isTrusted && e.key === "Control") ctrlDown = true; }, true);
addEventListener("blur", (e) => { if (e.target === window) { ctrlDown = false; end(false); } });

// Touche + molette ou deux doigts : vers le bas ou la droite = onglet de droite.
let wheelSum = 0, wheelTime = 0;
let padTime = -Infinity, padHeld = -Infinity; // dernier défilement du pavé / avec la touche
// Un pincement sur pavé tactile arrive comme Ctrl + molette, sans touche enfoncée.
const holding = (e) => prefs.moveKey === "ctrl" ? e.ctrlKey && ctrlDown : e[move().prop] && !e.ctrlKey;
const swallow = (e) => { e.preventDefault(); e.stopPropagation(); };
addEventListener("wheel", (e) => {
  if (!e.isTrusted || grid || !prefs.wheel) return;
  const notch = e.deltaMode !== 0; // souris à crans (lu avant deltaX / deltaY)
  const now = e.timeStamp;
  if (!holding(e)) {
    // Inertie du pavé après le relâchement de la touche : la page ne doit pas défiler.
    if (!notch && !e.ctrlKey && now - padHeld < 1000 && now - padTime < 100) { padTime = now; swallow(e); }
    return;
  }
  swallow(e); // sinon Firefox navigue dans l'historique ou zoome
  // L'axe dominant : deux doigts à l'horizontale, ou Maj + molette sur Mac.
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if (!d) return;
  anchor = null;
  if (!notch && (g?.pad || Math.abs(e.deltaX) > Math.abs(e.deltaY))) {
    padTime = padHeld = now;
    if (g?.pad) return swipe(e.deltaX);
    if (Math.sign(e.deltaX) !== Math.sign(wheelSum)) wheelSum = 0;
    wheelSum += e.deltaX;
    if (Math.abs(wheelSum) >= PAD_START) { swipe(wheelSum); wheelSum = 0; }
    return;
  }
  if (notch) wheelSum = Math.sign(d);
  else {
    // Le pavé envoie beaucoup de petits défilements : on les cumule.
    if (now - padTime > 400 || Math.sign(d) !== Math.sign(wheelSum)) wheelSum = 0;
    wheelSum += d;
    padTime = padHeld = now;
    if (Math.abs(wheelSum) < prefs.padStep) return;
  }
  if (now - wheelTime < 80) return;
  wheelStep(Math.sign(wheelSum));
  wheelSum = 0;
  wheelTime = now;
}, { capture: true, passive: false });

// Après fermeture de l'onglet courant, la vue se rouvre sur le voisin.
browser.runtime.onMessage.addListener((msg) => {
  // La vue couvre-t-elle la page ? Si oui, pas de photo.
  if (msg.type === "covered") return Promise.resolve(!!(grid?.isConnected || g?.frame?.isConnected));
  if (msg.type === "close-grid") closeGrid();
  if (msg.type === "open-grid" && !grid) openGrid();
});