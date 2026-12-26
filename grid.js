let chosen = false, busy = false, sticky = false, drag = null, dragged = false;
let data = null, items = [], cards = [], sel = 0, open_ = null; // open_ : groupe déplié
let prefs = DEFAULTS;
// Vitesse des animations : 1 normale, 0.5 rapide, 0 aucune.
const ms = (d) => d * prefs.speed;
// Couleurs des groupes de Firefox.
const GROUP_COLORS = { blue: "#0060df", purple: "#8000d7", cyan: "#00848b", orange: "#e25100", yellow: "#ffbd2e",
  pink: "#c7007e", green: "#028700", gray: "#5b5b66", grey: "#5b5b66", red: "#c50042" };

const el = (tag, className, text) => Object.assign(document.createElement(tag), { className: className || "", textContent: text || "" });
const token = location.hash.slice(1);
const send = (msg) => browser.runtime.sendMessage({ ...msg, token });
const keyOf = (item) => (item.group !== undefined ? `g${item.group}` : `t${item.tab.id}`);
const ref = (item) => (item.group !== undefined ? { groupId: item.group } : { tabId: item.tab.id });

// Vue principale : un élément par onglet libre, un seul par groupe.
function topItems() {
  const list = [], groups = new Map();
  for (const tab of data.tabs) {
    if (!data.groups[tab.groupId]) list.push({ tab });
    else if (groups.has(tab.groupId)) groups.get(tab.groupId).tabs.push(tab);
    else {
      const item = { group: tab.groupId, tabs: [tab] };
      groups.set(tab.groupId, item);
      list.push(item);
    }
  }
  return list;
}

function picture(tab) {
  if (!tab.img) return placeholder(tab);
  const img = new Image();
  img.src = tab.img;
  img.draggable = false;
  return img;
}

function badge(groupId) {
  const { title, color } = data.groups[groupId];
  const b = el("span", "badge", title || t("group"));
  b.style.background = GROUP_COLORS[color] || GROUP_COLORS.gray;
  if (color === "yellow") b.style.color = "#111318";
  // Un clic sur le nom le modifie.
  b.title = t("renameGroup");
  b.onpointerdown = (e) => e.stopPropagation();
  b.onclick = (e) => { e.stopPropagation(); rename(b, groupId); };
  return b;
}

function action(className, content, title, run) {
  const s = el("span", className);
  s.append(content);
  s.title = title;
  s.onclick = (e) => { e.stopPropagation(); run(); };
  return s;
}

function makeCard(item, delay) {
  const card = el("button", "card"), view = el("div", "view"), name = el("div", "name");
  card.item = item;
  view.style.aspectRatio = `${innerWidth} / ${innerHeight}`;
  if (item.group !== undefined) {
    card.classList.add("group");
    const color = GROUP_COLORS[data.groups[item.group].color] || GROUP_COLORS.gray;
    card.style.setProperty("--group", color);
    const shown = item.tabs.length > 4 ? 3 : item.tabs.length;
    for (const tab of item.tabs.slice(0, shown)) {
      // Un clic sur un mini-onglet l'ouvre directement.
      const mini = el("div", "mini");
      mini.item = { tab };
      mini.title = tab.title;
      mini.append(picture(tab));
      mini.onclick = (e) => { e.stopPropagation(); if (!dragged) go(card, tab, mini); };
      view.append(mini);
    }
    // Au-delà de 4, la dernière case « +X » déplie le groupe.
    if (item.tabs.length > 4) {
      const more = el("div", "mini more", `+${item.tabs.length - shown}`);
      more.onclick = (e) => { e.stopPropagation(); activate(card); };
      view.append(more);
    }
    name.append(badge(item.group), el("span", "count", String(item.tabs.length)));
  } else {
    view.append(picture(item.tab));
    name.textContent = item.tab.title;
  }
  card.append(view, name);
  if (item.tab) {
    const cross = action("close", "✕", t("closeTab", IS_MAC ? "⌫" : t("delKey")), () => closeTab(card));
    const pin = action("pin", pinIcon(), t("pinned"), () => togglePin(card));
    card.append(cross, pin);
    card.classList.toggle("pinned", item.tab.pinned);
  }
  card.style.animationDelay = `${delay}ms`;
  if (delay < 0) card.style.animation = "none";
  if (item.tab) card.onclick = () => activate(card);
  card.onfocus = () => { sel = cards.indexOf(card); };
  card.onpointerdown = (e) => startDrag(e, card);
  return card;
}

// Dessine la vue principale, et le rectangle du groupe déplié s'il y en a un.
function render(selected, first) {
  const board = document.getElementById("board");
  document.getElementById("panel")?.remove();
  const top = topItems();
  if (open_ !== null && !top.some((i) => i.group === open_)) open_ = null;
  const delay = (i) => (first ? ms(Math.min(i * 30, 300)) : -1);
  const topCards = top.map((item, i) => makeCard(item, delay(i)));
  board.replaceChildren(...topCards);
  board.inert = open_ !== null;
  items = top;
  cards = topCards;
  if (open_ !== null) {
    const group = top.find((i) => i.group === open_);
    items = group.tabs.map((tab) => ({ tab }));
    cards = items.map((item) => makeCard(item, -1));
    const panel = el("div"), box = el("div"), head = el("div", "head"), list = el("div", "list");
    panel.id = "panel"; box.id = "box";
    box.style.setProperty("--group", GROUP_COLORS[data.groups[open_].color] || GROUP_COLORS.gray);
    head.append(badge(open_));
    list.append(...cards);
    box.append(head, list);
    panel.append(box);
    document.body.append(panel);
  }
  const i = items.findIndex((item) => keyOf(item) === selected);
  focusCard(i >= 0 ? i : Math.min(sel, cards.length - 1));
}

async function reload(selected) {
  data = await send({ type: "data" });
  render(selected);
}

function focusCard(i) {
  if (!cards.length) return;
  sel = (i + cards.length) % cards.length;
  cards[sel].focus();
}

// Clic ou Entrée : un groupe se déplie, un onglet s'ouvre.
function activate(card) {
  if (dragged || chosen) return;
  if (card.item.group === undefined) return go(card, card.item.tab);
  open_ = card.item.group;
  sel = 0;
  render();
}

function closeGroup() {
  const key = `g${open_}`;
  open_ = null;
  render(key);
}

// Champ posé par-dessus le nom. Entrée ou clic ailleurs : valider. Échap : annuler.
function rename(label, groupId) {
  if (chosen || busy || dragged) return;
  sticky = true; // on peut relâcher Alt pour taper
  const r = label.getBoundingClientRect(), input = el("input", "rename");
  const width = Math.max(r.width + 40, 180);
  input.value = data.groups[groupId].title || "";
  input.placeholder = t("group");
  input.style.cssText = `left:${r.left + (r.width - width) / 2}px;top:${r.top - 4}px;width:${width}px`;
  let done = false;
  const finish = async (save) => {
    if (done) return;
    done = true;
    input.remove();
    if (save) await change(async () => {
      await send({ type: "rename", groupId, title: input.value.trim() });
      await reload(`g${groupId}`);
    });
    else cards[sel]?.focus();
  };
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); finish(e.key === "Enter"); }
  };
  input.onblur = () => finish(true);
  document.body.append(input);
  input.focus();
  input.select();
}

// Retour à l'onglet de départ : sa miniature grandit jusqu'à remplir la page.
function back() {
  if (open_ !== null) return closeGroup();
  const tab = data && data.tabs[data.index];
  const card = tab && cards.find((c) => (c.item.tab ? c.item.tab.id === tab.id : c.item.group === tab.groupId));
  if (card) go(card, tab);
  else close();
}

async function close() {
  await document.documentElement.animate({ opacity: [1, 0] }, { duration: ms(150), fill: "forwards" }).finished;
  parent.postMessage("glisse-close", "*");
}

// La miniature choisie grandit jusqu'à remplir la page, puis on change d'onglet.
async function go(card, tab, view) {
  if (chosen) return;
  chosen = true;
  // Dans un groupe, c'est le mini-onglet visé qui grandit, jamais le rectangle entier.
  view = view || (card.item.group === undefined ? card.querySelector(".view")
    : [...card.querySelectorAll(".mini:not(.more)")].find((m) => m.item.tab === tab));
  if (!view) { // onglet caché derrière « +X » : simple fondu
    await send({ type: "go", index: data.tabs.indexOf(tab) });
    return close();
  }
  // La miniature ne doit pas être rognée par ses conteneurs pendant l'animation.
  for (let p = view.parentElement; p && p !== document.body; p = p.parentElement) p.style.overflow = "visible";
  view.style.position = "relative";
  view.style.zIndex = 2;
  card.style.zIndex = 1;
  card.style.animation = "none";
  card.style.transition = "none";
  card.style.transform = "none";
  const r = view.getBoundingClientRect();
  const x = innerWidth / 2 - (r.left + r.width / 2), y = innerHeight / 2 - (r.top + r.height / 2);
  view.style.outline = "none";
  const zoom = view.animate(
    { transform: ["none", `translate(${x}px, ${y}px) scale(${innerWidth / r.width})`], borderRadius: [`${prefs.radius}px`, "0px"] },
    { duration: ms(300), easing: "cubic-bezier(.22,1,.36,1)", fill: "forwards" });
  // Sans attendre indéfiniment une animation interrompue.
  await Promise.race([zoom.finished.catch(() => {}), new Promise((r) => setTimeout(r, 600))]);
  await send({ type: "go", index: data.tabs.indexOf(tab) });
  parent.postMessage("glisse-close", "*");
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

// Une seule modification à la fois.
async function change(run) {
  if (chosen || busy) return;
  busy = true;
  try { await run(); } finally { busy = false; }
}
const tabIndex = (card) => data.tabs.indexOf(card.item.tab);

// P : épingler ou détacher.
function togglePin(card) {
  if (!card || !card.item.tab) return;
  change(async () => {
    if (await send({ type: "pin", index: tabIndex(card) })) await reload(keyOf(card.item));
  });
}

// Un onglet épinglé ne se ferme pas depuis la vue.
function closeTab(card) {
  if (!card || !card.item.tab || card.item.tab.pinned || data.tabs.length < 2) return;
  change(async () => {
    const next = cards[cards.indexOf(card) + 1] || cards[cards.indexOf(card) - 1];
    if (await send({ type: "close", index: tabIndex(card) })) await reload(next && keyOf(next.item));
  });
}

// Rouvre le dernier onglet fermé depuis la vue.
function undoClose() {
  change(async () => {
    const r = await send({ type: "undo" });
    if (!r) return;
    window.focus();
    await reload(`t${r.id}`);
  });
}

// ↑ ↓ : la miniature la plus proche sur la ligne voisine.
function moveRow(dir) {
  const from = cards[sel];
  if (!from) return;
  const rows = [...new Set(cards.map((c) => c.offsetTop))].sort((a, b) => a - b);
  const top = rows[rows.indexOf(from.offsetTop) + dir];
  if (top === undefined) {
    if (dir > 0 && from.item.group !== undefined) activate(from);
    else if (dir < 0 && open_ !== null) closeGroup();
    return;
  }
  const x = (c) => c.offsetLeft + c.offsetWidth / 2;
  const best = cards.filter((c) => c.offsetTop === top)
    .reduce((m, c) => Math.abs(x(c) - x(from)) < Math.abs(x(m) - x(from)) ? c : m);
  focusCard(cards.indexOf(best));
}

// Glisser-déposer (ordre « Barre d'onglets » seulement).
function startDrag(e, card) {
  if (e.button !== 0 || data.recent || chosen || busy || e.target.closest(".close, .pin")) return;
  // On peut aussi glisser un mini-onglet hors de son groupe.
  drag = { card: e.target.closest(".mini:not(.more)") || card, x: e.clientX, y: e.clientY };
}

// Où tomberait la miniature : bords = avant / après, milieu = grouper.
function dropAt(x, y) {
  const { card } = drag;
  const box = document.getElementById("box");
  if (box) {
    const r = box.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return { where: "out" };
  }
  const a = card.item, hit = document.elementFromPoint(x, y);
  // Entre mini-onglets d'un même groupe : réorganiser.
  let over = hit?.closest(".mini:not(.more)");
  if (!over || !a.tab || over.item.tab.groupId !== a.tab.groupId) {
    over = hit?.closest(".card");
    if (!over || !cards.includes(over)) return null;
    if (over.item.group !== undefined && over.item.group === a.tab?.groupId) return null;
  }
  if (over === card) return null;
  const b = over.item;
  const pinned = (i) => !!(i.tab && i.tab.pinned);
  if (pinned(a) !== pinned(b)) return null;
  const r = over.getBoundingClientRect(), f = (x - r.left) / r.width;
  const canGroup = a.tab && !pinned(a) && open_ === null && !over.classList.contains("mini");
  const where = canGroup && f > 0.25 && f < 0.75 ? "into" : f < 0.5 ? "before" : "after";
  return { over, where };
}

function mark(hit) {
  document.querySelectorAll(".drop-before, .drop-after, .drop-into").forEach((c) => c.classList.remove("drop-before", "drop-after", "drop-into"));
  if (hit && hit.over) hit.over.classList.add(`drop-${hit.where}`);
}

function endDrag() {
  if (!drag) return;
  drag.ghost?.remove();
  drag.card.classList.remove("dragging");
  mark(null);
  drag = null;
  setTimeout(() => { dragged = false; }); // le clic qui suit le lâcher est ignoré
}

addEventListener("pointermove", (e) => {
  if (!drag) return;
  if (!(e.buttons & 1)) return endDrag(); // bouton relâché hors de la vue
  if (!drag.ghost) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    // Après un glissement, relâcher Alt ne ferme plus la vue.
    dragged = sticky = true;
    const r = drag.card.getBoundingClientRect();
    drag.dx = drag.x - r.left; drag.dy = drag.y - r.top;
    drag.ghost = drag.card.cloneNode(true);
    drag.ghost.classList.add("ghost");
    drag.ghost.style.width = `${drag.card.offsetWidth}px`;
    drag.ghost.style.height = `${drag.card.offsetHeight}px`;
    document.body.append(drag.ghost);
    drag.card.classList.add("dragging");
  }
  drag.ghost.style.left = `${e.clientX - drag.dx}px`;
  drag.ghost.style.top = `${e.clientY - drag.dy}px`;
  mark(dropAt(e.clientX, e.clientY));
});
addEventListener("pointerup", (e) => {
  if (!drag || !drag.ghost) return endDrag();
  const source = drag.card.item, hit = dropAt(e.clientX, e.clientY);
  endDrag();
  if (!hit) return;
  change(async () => {
    await send({ type: "drop", source: ref(source), target: hit.over && ref(hit.over.item), where: hit.where });
    if (hit.where === "out") open_ = null;
    await reload(keyOf(source));
  });
});
addEventListener("pointercancel", endDrag);
addEventListener("dragstart", (e) => e.preventDefault());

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
  const back = el("div"), veil = el("div");
  back.id = "backdrop"; veil.id = "veil";
  back.style.backgroundImage = `url("${shot}")`;
  back.style.inset = `-${blur * 2}px`; // déborde pour éviter les bords pâles
  back.style.filter = `blur(${blur}px)`;
  veil.style.opacity = dim / 100;
  document.body.prepend(back, veil);
}

Promise.all([send({ type: "data" }), browser.storage.local.get(DEFAULTS)]).then(async ([first, settings]) => {
  prefs = settings;
  data = first;
  const css = document.documentElement.style;
  for (const k of ["size", "gap", "radius"]) css.setProperty(`--${k}`, `${prefs[k]}px`);
  css.setProperty("--accent", prefs.accent);
  css.setProperty("--speed", prefs.speed);
  document.body.classList.toggle("no-titles", !prefs.titles);
  await background(settings, data.tabs[data.index]?.img);
  render(undefined, true);
  // Comme Alt+Tab : l'élément qui suit l'onglet courant est déjà sélectionné.
  const current = data.tabs[data.index];
  focusCard(items.findIndex((i) => (i.tab ? i.tab === current : i.group === current.groupId)) + 1);
  document.documentElement.style.opacity = 1;
  document.documentElement.animate({ opacity: [0, 1] }, { duration: ms(200), easing: "ease-out" });
  parent.postMessage("glisse-grid-ready", "*");
}).catch((e) => { // en cas d'erreur, ne pas rester bloqué sur une page grise
  console.error(e);
  parent.postMessage("glisse-close", "*");
});

// Molette ou deux doigts : déplace la sélection (vers la droite ou le bas = suivante au pavé).
let swipeX = 0, swipeY = 0, swipeTime = 0;
addEventListener("wheel", (e) => {
  e.preventDefault(); // avec Alt, Firefox naviguerait dans l'historique
  const notch = e.deltaMode !== 0; // lu avant deltaX / deltaY
  if (!prefs?.wheel || chosen || drag || document.querySelector(".rename")) return;
  if (e.ctrlKey && !prefs.shortcut.ctrl) return; // pincement
  const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY);
  const list = cards[sel]?.parentElement.closest("#board, .list");
  // Miniatures qui débordent : la verticale fait défiler.
  if (!horizontal && list && list.scrollHeight > list.clientHeight + 1) {
    list.scrollTop += e.deltaY * (notch ? 40 : 1);
    return;
  }
  const move = (dir) => horizontal ? focusCard(sel + dir) : moveRow(dir);
  const delta = horizontal ? e.deltaX : e.deltaY;
  if (!delta) return;
  if (notch) return move(Math.sign(delta));
  if (e.timeStamp - swipeTime > 400) swipeX = swipeY = 0;
  swipeTime = e.timeStamp;
  if (horizontal) { swipeX -= delta; swipeY = 0; }
  else { swipeY -= delta; swipeX = 0; }
  const sum = horizontal ? swipeX : swipeY;
  if (Math.abs(sum) < prefs.padStep) return;
  swipeX = swipeY = 0;
  move(Math.sign(sum));
}, { passive: false });

addEventListener("keydown", (e) => {
  if (e.target.matches?.("input")) return;
  if (e.key === "Escape") { e.preventDefault(); if (drag) endDrag(); else back(); }
  else if (e.key === "Enter") { e.preventDefault(); if (!e.repeat && cards[sel]) activate(cards[sel]); }
  else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); if (!e.repeat) closeTab(cards[sel]); }
  else if (isUndo(e)) { e.preventDefault(); if (!e.repeat) undoClose(); }
  else if (isShortcut(e, prefs.shortcut)) { e.preventDefault(); if (!e.repeat) next(); }
  else if (isPin(e, prefs.shortcut)) { e.preventDefault(); if (!e.repeat) togglePin(cards[sel]); }
  else if (e.key === "ArrowRight") { e.preventDefault(); focusCard(sel + 1); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); focusCard(sel - 1); }
  else if (e.key === "ArrowDown") { e.preventDefault(); moveRow(1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); moveRow(-1); }
});
// Alt relâché : on va sur la sélection (comme Alt+Tab). Sur un groupe : son dernier onglet utilisé.
// Dernière position de la souris dans la vue (null tant qu’elle n’a pas bougé).
let mouse = null;
addEventListener("pointermove", (e) => { mouse = { x: e.clientX, y: e.clientY }; });
function commit() {
  // Alt relâché sur le nom d'un groupe : on le renomme au lieu de quitter la vue.
  const label = mouse && document.elementFromPoint(mouse.x, mouse.y)?.closest(".badge");
  if (label && !chosen && !drag && !sticky) return label.click();
  if (document.querySelector(".rename")) return;
  const card = cards[sel];
  if (!card || drag || sticky) return;
  const { item } = card;
  go(card, item.tab || item.tabs.reduce((a, b) => (b.lastAccessed > a.lastAccessed ? b : a)));
}
// Alt+Q de nouveau : comme la flèche droite.
function next() { focusCard(sel + 1); }
// Relayé par le script de contenu quand la vue n'a pas le focus clavier.
addEventListener("message", (e) => {
  if (!token || e.data?.token !== token) return; // la page n'a pas le jeton
  const { type, steps, released } = e.data;
  if (type === "glisse-next") next();
  else if (type === "glisse-release") commit();
  else if (type === "glisse-undo") undoClose();
  else if (type === "glisse-pin") togglePin(cards[sel]);
  else if (type === "glisse-delete") closeTab(cards[sel]);
  else if (type === "glisse-pending") {
    for (let i = 0; i < steps; i++) next();
    if (released) commit();
  }
});

// Pendant la saisie d'un nom, un clic ailleurs valide seulement.
let swallow = false;
addEventListener("pointerdown", (e) => {
  swallow = !!document.querySelector(".rename") && !e.target.closest(".rename");
}, true);
addEventListener("click", (e) => { if (swallow) { swallow = false; e.stopPropagation(); } }, true);

// Clic à côté des miniatures : même retour.
addEventListener("click", (e) => {
  if (!dragged && [document.body, document.documentElement, document.getElementById("board"), document.getElementById("panel")].includes(e.target)) back();
});
addEventListener("keyup", (e) => { if (e.key === holdKey(prefs.shortcut)) { e.preventDefault(); commit(); } });