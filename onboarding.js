(() => {
const $ = (id) => document.getElementById(id);
const OS = {
  mac: { open: "Ouvrir", folder: "Clic droit > Nouveau dossier.", quit: "⌘ Q" },
  win: { open: "Ouvrir le dossier", folder: "Clic droit > Nouveau > Dossier.", quit: "le menu ☰ > Quitter" },
  linux: { open: "Ouvrir le dossier", folder: "Clic droit > Nouveau dossier.", quit: "Ctrl + Q" },
};

function showOs(os) {
  const info = OS[os] || OS.linux;
  for (const k of ["open", "folder", "quit"]) $(k).textContent = info[k];
  for (const b of $("os").children) b.setAttribute("aria-pressed", b.dataset.os === os);
}
$("os").onclick = (e) => { if (e.target.dataset.os) showOs(e.target.dataset.os); };
browser.runtime.getPlatformInfo().then((p) => showOs(p.os));

for (const b of document.querySelectorAll("[data-copy]")) b.onclick = async () => {
  const label = b.textContent;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copié"; }
  catch { b.textContent = "Copie impossible : sélectionnez le texte"; }
  setTimeout(() => { b.textContent = label; }, 1500);
};

function render(s) {
  for (const k of document.querySelectorAll(".mod")) k.textContent = MODS[s.moveKey].label;
  // Par défaut, souris à gauche = onglet de droite.
  for (const d of document.querySelectorAll(".dir")) d.textContent = s.invert ? "droite" : "gauche";
  $("key").textContent = s.shortcut.key.toUpperCase();
  // La vue a son propre raccourci, qui peut différer de la touche du mouvement.
  const q = document.querySelector('[data-step="3"] .mod');
  q.textContent = shortcutLabel(s.shortcut).slice(0, -1).replace(/[ +]+$/, "");
  document.querySelector(".undo").textContent = IS_MAC ? "⌘ Z" : "Ctrl + Z";
  $("hideUi").value = s.hideUi;
  $("demo").classList.toggle("hidden", s.hideUi === "tabs" || s.hideUi === "all");
}
const load = () => browser.storage.local.get(DEFAULTS).then(render);
$("hideUi").onchange = (e) => browser.storage.local.set({ hideUi: e.target.value });
browser.storage.onChanged.addListener(load);
load();

// Une étape par onglet : la suivante est préparée juste à droite.
const step = Math.min(4, Number(location.hash.slice(1)) || 1);
const PAGE = browser.runtime.getURL("onboarding.html");
document.querySelector(`[data-step="${step}"]`).hidden = false;
for (let i = 1; i <= 4; i++) $("count").append(Object.assign(document.createElement("i"), { className: i === step ? "now" : "" }));

// Les animations démarrent quand on arrive sur l'onglet, pas pendant qu'il est caché.
function enter() {
  if (document.hidden || document.body.classList.contains("on")) return;
  document.body.classList.add("on");
  if (step < 4) return;
  for (let i = 0; i < 70; i++) {
    const c = document.createElement("span");
    c.className = "confetti";
    c.style.cssText = `left:${Math.random() * 100}vw;background:hsl(${Math.random() * 360} 85% 62%);animation-delay:${Math.random() * 1.2}s`;
    c.onanimationend = () => c.remove();
    document.body.append(c);
  }
}
addEventListener("visibilitychange", enter);
enter();
document.title = `Étape ${step} · Glisse-onglets`;
$("skip").hidden = step === 4;

let next; // promesse de l'onglet suivant
function prepare() {
  if (next || step === 4 || document.hidden) return next;
  return next = (async () => {
    const me = await browser.tabs.getCurrent();
    const url = `${PAGE}#${step + 1}`;
    const [right] = await browser.tabs.query({ windowId: me.windowId, index: me.index + 1 });
    return right && right.url === url ? right : browser.tabs.create({ url, index: me.index + 1, active: false });
  })();
}
addEventListener("visibilitychange", prepare);
prepare();
$("skip").onclick = async () => browser.tabs.update((await prepare()).id, { active: true });
$("done").onclick = async () => {
  const tabs = await browser.tabs.query({ currentWindow: true });
  browser.tabs.remove(tabs.filter((t) => t.url.startsWith(PAGE)).map((t) => t.id));
};
})();