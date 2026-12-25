let chosen = false, buttons = [], sel = 0, current = 0;
let prefs = DEFAULTS;
// Vitesse des animations : 1 normale, 0.5 rapide, 0 aucune.
const ms = (d) => d * prefs.speed;

// Retour à l'onglet de départ : sa miniature grandit jusqu'à remplir la page.
function back() {
  const b = buttons[current];
  if (b) open(b, b.firstChild);
  else close(); // miniatures pas encore prêtes
}

async function close() {
  await document.documentElement.animate({ opacity: [1, 0] }, { duration: ms(150), fill: "forwards" }).finished;
  parent.postMessage("glisse-close", "*");
}

// La miniature choisie grandit jusqu'à remplir la page, puis on change d'onglet.
async function open(b, view) {
  if (chosen) return;
  const index = buttons.indexOf(b);
  chosen = true;
  b.style.zIndex = 1;
  b.style.animation = "none";
  b.style.transition = "none";
  b.style.transform = "none";
  const r = view.getBoundingClientRect();
  const x = innerWidth / 2 - (r.left + r.width / 2), y = innerHeight / 2 - (r.top + r.height / 2);
  view.style.outline = "none";
  await view.animate(
    { transform: ["none", `translate(${x}px, ${y}px) scale(${innerWidth / r.width})`], borderRadius: [`${prefs.radius}px`, "0px"] },
    { duration: ms(300), easing: "cubic-bezier(.22,1,.36,1)", fill: "forwards" }).finished;
  await browser.runtime.sendMessage({ type: "go", index });
  parent.postMessage("glisse-close", "*");
}
function focusTab(i) {
  sel = (i + buttons.length) % buttons.length;
  buttons[sel].focus();
}

// Icône MapPin de Papicons (licence MIT, voir papicons-LICENSE.txt).
function pinIcon() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: 16, height: 16, fill: "#fff" })) svg.setAttribute(k, v);
  path.setAttribute("fill-rule", "evenodd");
  path.setAttribute("d", "M12 3c4.418 0 8 3 8 8.389 0 4.159-4.765 8.219-6.94 9.855a1.75 1.75 0 0 1-2.12 0C8.765 19.608 4 15.548 4 11.39 4 5.999 7.582 3 12 3m0 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6");
  svg.append(path);
  return svg;
}

function makeButton(t, delay) {
  const b = document.createElement("button"), view = document.createElement("div"), name = document.createElement("div");
  view.className = "view"; name.className = "name";
  name.textContent = t.title;
  if (t.img) { const img = new Image(); img.src = t.img; view.append(img); }
  else view.append(placeholder(t));
  view.style.aspectRatio = `${innerWidth} / ${innerHeight}`;
  b.append(view, name);
  {
    const cross = document.createElement("span");
    cross.className = "close"; cross.textContent = "✕"; cross.title = `Fermer l’onglet (${IS_MAC ? "⌫" : "Suppr"})`;
    cross.onclick = (e) => { e.stopPropagation(); closeTab(b); };
    const pin = document.createElement("span");
    pin.className = "pin"; pin.append(pinIcon()); pin.title = "Onglet épinglé (P pour détacher)";
    b.append(cross, pin);
  }
  setPinned(b, t.pinned);
  b.style.animationDelay = `${delay}ms`;
  b.onclick = () => open(b, view);
  b.onfocus = () => { sel = buttons.indexOf(b); };
  return b;
}

// Un onglet épinglé ne se ferme pas depuis la vue.
function setPinned(b, pinned) {
  b.pinned = pinned;
  b.classList.toggle("pinned", pinned);
}

async function togglePin(b) {
  if (chosen || closing || !b) return;
  closing = true;
  try {
    const r = await browser.runtime.sendMessage({ type: "pin", index: buttons.indexOf(b) });
    if (r) {
      setPinned(b, r.pinned);
      buttons = r.order.map((i) => buttons[i]);
      for (const x of buttons) { x.style.animation = "none"; document.body.append(x); }
      current = r.current;
      focusTab(buttons.indexOf(b));
    }
  } finally { closing = false; }
}

// Rouvre le dernier onglet fermé depuis la vue.
async function undoClose() {
  if (chosen || closing) return;
  closing = true;
  try {
    const r = await browser.runtime.sendMessage({ type: "undo" });
    if (r) {
      const b = makeButton(r.tab, 0);
      document.body.insertBefore(b, buttons[r.index] || null);
      buttons.splice(r.index, 0, b);
      if (r.index <= current) current++;
      window.focus();
      focusTab(r.index);
    }
  } finally { closing = false; }
}

// ↑ ↓ : la miniature la plus proche sur la ligne voisine.
function moveRow(dir) {
  const from = buttons[sel];
  if (!from) return;
  const rows = [...new Set(buttons.map((b) => b.offsetTop))].sort((a, b) => a - b);
  const top = rows[rows.indexOf(from.offsetTop) + dir];
  if (top === undefined) return;
  const x = (b) => b.offsetLeft + b.offsetWidth / 2;
  const best = buttons.filter((b) => b.offsetTop === top)
    .reduce((m, b) => Math.abs(x(b) - x(from)) < Math.abs(x(m) - x(from)) ? b : m);
  focusTab(buttons.indexOf(best));
}

let closing = false;
async function closeTab(b) {
  const i = buttons.indexOf(b);
  if (chosen || closing || i < 0 || b.pinned || buttons.length < 2) return;
  closing = true;
  if (await browser.runtime.sendMessage({ type: "close", index: i })) {
    b.remove();
    buttons.splice(i, 1);
    if (i < current) current--;
    else if (i === current) current = Math.min(i, buttons.length - 1);
    focusTab(Math.min(i, buttons.length - 1));
  }
  closing = false;
}

// Fond : l'onglet courant flouté, ou la couleur choisie.
async function background(settings, shot) {
  const { mode, blur, dim, color } = settings;
  const blurred = mode === "blur" && shot;
  // Sans capture (page protégée), on retombe sur la couleur.
  const base = blurred || mode === "color" ? color : DEFAULTS.color;
  document.body.style.background = base;
  document.body.style.color = blurred ? "#fff" : textColor(base);
  if (!blurred) return;
  document.body.style.setProperty("--shadow", "0 1px 4px #000");
  const img = new Image();
  img.src = shot;
  await img.decode().catch(() => {});
  const back = document.createElement("div"), veil = document.createElement("div");
  back.id = "backdrop"; veil.id = "veil";
  back.style.backgroundImage = `url("${shot}")`;
  back.style.inset = `-${blur * 2}px`; // déborde pour éviter les bords pâles
  back.style.filter = `blur(${blur}px)`;
  veil.style.opacity = dim / 100;
  document.body.prepend(back, veil);
}

Promise.all([
  browser.runtime.sendMessage({ type: "data" }),
  browser.storage.local.get(DEFAULTS),
]).then(async ([{ tabs, index }, settings]) => {
  prefs = settings;
  const css = document.documentElement.style;
  for (const k of ["size", "gap", "radius"]) css.setProperty(`--${k}`, `${prefs[k]}px`);
  css.setProperty("--accent", prefs.accent);
  css.setProperty("--speed", prefs.speed);
  document.body.classList.toggle("no-titles", !prefs.titles);
  await background(settings, tabs[index] && tabs[index].img);
  buttons = tabs.map((t, i) => {
    const b = makeButton(t, ms(Math.min(i * 30, 300)));
    document.body.append(b);
    return b;
  });
  current = index;
  focusTab(index + 1); // comme Alt+Tab : l'onglet suivant est déjà sélectionné
  document.documentElement.style.opacity = 1;
  document.documentElement.animate({ opacity: [0, 1] }, { duration: ms(200), easing: "ease-out" });
  parent.postMessage("glisse-grid-ready", "*");
});

addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.preventDefault(); back(); }
  else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); if (!e.repeat && buttons[sel]) closeTab(buttons[sel]); }
  else if (isUndo(e)) { e.preventDefault(); if (!e.repeat) undoClose(); }
  else if (isShortcut(e, prefs.shortcut)) { e.preventDefault(); if (!e.repeat) next(); }
  else if (isPin(e, prefs.shortcut)) { e.preventDefault(); if (!e.repeat) togglePin(buttons[sel]); }
  else if (e.key === "ArrowRight") { e.preventDefault(); focusTab(sel + 1); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); focusTab(sel - 1); }
  else if (e.key === "ArrowDown") { e.preventDefault(); moveRow(1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); moveRow(-1); }
});
// Alt relâché : on va sur l'onglet sélectionné (comme Alt+Tab).
function commit() {
  const b = buttons[sel];
  if (b) open(b, b.firstChild);
}
// Alt+Q de nouveau : comme la flèche droite.
function next() { if (buttons.length) focusTab(sel + 1); }
// Relayé par la page quand la vue n'a pas le focus clavier.
addEventListener("message", (e) => {
  if (e.data === "glisse-next") next();
  else if (e.data === "glisse-release") commit();
  else if (e.data === "glisse-undo") undoClose();
  else if (e.data === "glisse-pin") togglePin(buttons[sel]);
  else if (e.data === "glisse-delete" && buttons[sel]) closeTab(buttons[sel]);
  else if (e.data && e.data.type === "glisse-pending") {
    for (let i = 0; i < e.data.steps; i++) next();
    if (e.data.released) commit();
  }
});

// Clic à côté des miniatures : même retour.
addEventListener("click", (e) => {
  if (e.target === document.body || e.target === document.documentElement) back();
});
addEventListener("keyup", (e) => { if (e.key === holdKey(prefs.shortcut)) { e.preventDefault(); commit(); } });