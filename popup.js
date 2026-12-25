// Pas de <input type="color"> : sous Firefox (surtout Linux), son sélecteur peut fermer la popup.
const $ = (id) => document.getElementById(id);
const COLORS = ["#171a21", "#000000", "#3a3f4b", "#f2f2f2", "#1e3a8a", "#2563eb",
                "#0f766e", "#166534", "#7c2d12", "#b91c1c", "#6d28d9", "#be185d"];
let settings = { ...DEFAULTS };

function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, "0");
  };
  return "#" + f(0) + f(8) + f(4);
}
function hexToHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  let h = 0;
  if (d) h = max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60) % 360, d ? Math.round(100 * d / (1 - Math.abs(2 * l - 1))) : 0, Math.round(l * 100)];
}

function render(skip) {
  const { mode, blur, dim, color } = settings, isBlur = mode === "blur";
  for (const k of ["mode", "speed", "order", "wheelAnim", "moveKey", "hideUi"]) document.querySelector(`[name=${k}][value="${settings[k]}"]`).checked = true;
  $("blurBox").hidden = !isBlur;
  $("colorBox").hidden = isBlur;
  $("blur").value = blur; $("blurOut").textContent = `${blur} px`;
  $("dim").value = dim; $("dimOut").textContent = `${dim} %`;
  for (const k of ["size", "gap", "radius", "step", "padStep"]) {
    $(k).value = settings[k]; $(`${k}Out`).textContent = `${settings[k]} px`;
  }
  for (const k of ["titles", "gesture", "invert", "wheel", "hideBookmarks", "hoverTabs"]) $(k).checked = settings[k];
  $("wheelBox").hidden = !settings.wheel;
  for (const m of document.querySelectorAll(".mod")) m.textContent = MODS[settings.moveKey].label;
  $("wheelOff").hidden = settings.speed !== 0;
  for (const b of $("accents").children) b.setAttribute("aria-pressed", b.value === settings.accent);
  if (skip !== "hex") $("hex").value = color;
  if (skip !== "hsl") [$("h").value, $("s").value, $("l").value] = hexToHsl(color);
  for (const b of $("swatches").children) b.setAttribute("aria-pressed", b.value === color);
  $("scene").hidden = $("veil").hidden = !isBlur;
  $("scene").style.filter = `blur(${blur / 3}px)`; // aperçu réduit
  $("veil").style.opacity = dim / 100;
  $("preview").style.background = color;
  $("sample").style.color = isBlur ? "#fff" : textColor(color);
  stopRecording();
  // Faux onglets de l'aperçu, à l'échelle réduite.
  const sample = $("sample");
  sample.style.setProperty("--size", `${Math.round(30 + settings.size * 0.11)}px`);
  sample.style.setProperty("--gap", `${Math.round(4 + settings.gap * 0.25)}px`);
  sample.style.setProperty("--radius", `${Math.round(settings.radius * 0.45)}px`);
  sample.style.setProperty("--pick", settings.accent);
  for (const title of sample.querySelectorAll("span")) title.hidden = !settings.titles;
  // Remplissage des curseurs et dégradés teinte / saturation / luminosité.
  for (const r of document.querySelectorAll("input[type=range]:not(.hsl)"))
    r.style.setProperty("--fill", `${100 * (r.value - r.min) / (r.max - r.min)}%`);
  const h = $("h").value, s = $("s").value, l = $("l").value;
  const track = (id, stops) => $(id).style.setProperty("--track", `linear-gradient(to right, ${stops})`);
  track("h", [0, 60, 120, 180, 240, 300, 360].map((x) => `hsl(${x} 90% 55%)`).join());
  track("s", `hsl(${h} 0% ${l}%), hsl(${h} 100% ${l}%)`);
  track("l", `#000, hsl(${h} ${s}% 50%), #fff`);
}
function set(change, skip) {
  Object.assign(settings, change);
  render(skip);
  browser.storage.local.set(settings);
}

// Noms des touches selon le système. La touche Windows est réservée par le système : masquée hors Mac.
for (const r of document.querySelectorAll("[name=moveKey]")) {
  r.nextElementSibling.textContent = MODS[r.value].label;
  r.parentElement.hidden = r.value === "meta" && !IS_MAC;
}
const COMBO = t(IS_MAC ? "comboMac" : "combo");
const HELP = t("shortcutHelp", COMBO);
let recording = false;
function stopRecording() {
  recording = false;
  $("shortcut").classList.remove("recording");
  $("shortcut").textContent = document.querySelector(".keys").textContent = shortcutLabel(settings.shortcut);
  $("shortcutHelp").textContent = HELP;
}
$("shortcut").onclick = () => {
  recording = true;
  $("shortcut").classList.add("recording");
  $("shortcut").textContent = t("typeKeys");
};
$("shortcut").onblur = stopRecording;
$("shortcut").onkeydown = (e) => {
  if (!recording) return;
  e.preventDefault();
  if (e.key === "Escape") return stopRecording();
  if (["Alt", "Control", "Shift", "Meta", "AltGraph"].includes(e.key)) return;
  if (!(e.altKey || e.ctrlKey || e.metaKey) || ["Delete", "Backspace", "Tab"].includes(e.key) || e.key.startsWith("Arrow")) {
    $("shortcutHelp").textContent = t("comboBad", COMBO);
    return;
  }
  if (IS_MAC && e.metaKey && "qwtnhm".includes(keyName(e))) {
    $("shortcutHelp").textContent = t("comboReserved");
    return;
  }
  set({ shortcut: { key: keyName(e), alt: e.altKey, ctrl: e.ctrlKey, shift: e.shiftKey, meta: e.metaKey } });
};

for (const c of COLORS) {
  const b = document.createElement("button");
  b.value = c; b.title = c; b.style.background = c;
  b.onclick = () => set({ color: c });
  $("swatches").append(b);
}
for (const c of ["#6ea8ff", "#ffffff", "#22c55e", "#facc15", "#f97316", "#ef4444", "#ec4899", "#a855f7"]) {
  const b = document.createElement("button");
  b.value = c; b.title = c; b.style.background = c;
  b.onclick = () => set({ accent: c });
  $("accents").append(b);
}
for (const k of ["size", "gap", "radius", "step", "padStep"]) $(k).oninput = (e) => set({ [k]: +e.target.value });
for (const k of ["titles", "gesture", "invert", "wheel", "hideBookmarks"]) $(k).onchange = (e) => set({ [k]: e.target.checked });
// Le survol n'a de sens que si les onglets sont masqués : on les masque au besoin.
$("hoverTabs").onchange = (e) => {
  const change = { hoverTabs: e.target.checked };
  if (e.target.checked && !["tabs", "all"].includes(settings.hideUi)) change.hideUi = settings.hideUi === "url" ? "all" : "tabs";
  set(change);
};
$("version").textContent = t("version", browser.runtime.getManifest().version);
for (const k of ["mode", "speed", "order", "wheelAnim", "moveKey", "hideUi"])
  document.querySelectorAll(`[name=${k}]`).forEach((r) => r.onchange = () => set({ [k]: k === "speed" ? +r.value : r.value }));
$("blur").oninput = (e) => set({ blur: +e.target.value });
$("dim").oninput = (e) => set({ dim: +e.target.value });
$("hex").oninput = (e) => {
  const v = e.target.value.trim().replace(/^#?/, "#").toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) set({ color: v }, "hex");
};
for (const id of ["h", "s", "l"]) $(id).oninput = () => set({ color: hslToHex(+$("h").value, +$("s").value, +$("l").value) }, "hsl");
const askReset = (ask) => { $("reset").hidden = ask; $("confirm").hidden = !ask; };
$("reset").onclick = () => askReset(true);
$("no").onclick = () => askReset(false);
$("yes").onclick = () => { askReset(false); set({ ...DEFAULTS }); };

// Deux pages côte à côte : boutons « Réglages » / « Retour », ou balayage à deux doigts.
function setupPages() {
  const viewport = $("viewport"), track = $("track");
  const pages = [$("pageMain"), $("pageAdv")];
  let current = 0, dragging = false, progress = 0, timer = 0;
  // p : 0 = accueil, 1 = réglages. La hauteur suit le même avancement.
  function show(p) {
    const [a, b] = pages.map((page) => page.offsetHeight);
    track.style.transform = `translateX(${-p * 100}%)`;
    viewport.style.height = a + (b - a) * p + "px";
  }
  const observer = new ResizeObserver(() => { if (!dragging) show(current); });
  pages.forEach((page) => observer.observe(page));
  function go(index) {
    clearTimeout(timer);
    dragging = false;
    viewport.classList.remove("drag");
    const changed = index !== current;
    current = index;
    pages.forEach((page, i) => { page.inert = i !== index; });
    show(index);
    if (changed) {
      pages[index].scrollTop = 0;
      $(index ? "back" : "settingsLink").focus({ preventScroll: true });
    }
  }
  $("settingsLink").onclick = () => go(1);
  $("back").onclick = () => go(0);
  document.addEventListener("wheel", (e) => {
    if (!dragging && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault();
    if (!dragging) { dragging = true; progress = current; viewport.classList.add("drag"); }
    progress = Math.min(1, Math.max(0, progress + e.deltaX / viewport.offsetWidth));
    show(progress);
    clearTimeout(timer);
    timer = setTimeout(() => go(Math.abs(progress - current) > 0.25 ? 1 - current : current), 110);
  }, { passive: false });
  show(0);
}
setupPages();

browser.storage.local.get(DEFAULTS).then((saved) => { settings = saved;
  render();
  requestAnimationFrame(() => document.documentElement.classList.add("ready"));
});

// Position des onglets : c'est un réglage de Firefox, on le lit et on le modifie directement.
const positions = document.querySelectorAll("[name=position]");
async function showPosition() {
  try {
    const { value } = await browser.browserSettings.verticalTabs.get({});
    for (const r of positions) r.checked = r.value === (value ? "left" : "top");
  } catch (e) { // réglage absent avant Firefox 142 : on masque le choix
    $("posLabel").hidden = $("posLabel").nextElementSibling.hidden = true;
  }
}
for (const r of positions) r.onchange = async () => {
  await browser.browserSettings.verticalTabs.set({ value: r.value === "left" });
  showPosition();
};
showPosition();