// Texte dans la langue de Firefox ; {0} est remplacé par le premier argument.
const t = (key, ...args) => browser.i18n.getMessage(key).replace(/\{(\d)\}/g, (m, i) => args[i] ?? m);
const IS_MAC = /Mac/.test(navigator.platform);
// Touches possibles pour le mouvement (geste souris et molette).
const MODS = {
  alt: { prop: "altKey", key: "Alt", label: IS_MAC ? "⌥ Option" : "Alt" },
  ctrl: { prop: "ctrlKey", key: "Control", label: IS_MAC ? "⌃ Control" : "Ctrl" },
  meta: { prop: "metaKey", key: "Meta", label: IS_MAC ? `⌘ ${t("keyCommand")}` : t("keyMeta") },
  shift: { prop: "shiftKey", key: "Shift", label: IS_MAC ? `⇧ ${t("keyShift")}` : t("keyShift") },
};

// Réglages (partagés entre la popup, la vue Alt+Q et le geste souris).
const DEFAULTS = { mode: "blur", blur: 18, dim: 45, color: "#171a21",
  size: 320, gap: 28, radius: 14, accent: "#6ea8ff", titles: true,
  speed: 1, order: "bar", gesture: true, step: 150, invert: false,
  wheel: true, hideUi: "none", hideBookmarks: false, hoverTabs: false, wheelAnim: "auto", moveKey: "alt", padStep: 40, shortcut: { key: "q", alt: true, ctrl: false, shift: false, meta: false } };

// Sur Mac, Option + lettre tape un caractère spécial (œ, ‡…) : on retrouve la lettre par keyCode.
const keyName = (e) => IS_MAC && e.altKey && /^[A-Z0-9]$/.test(String.fromCharCode(e.keyCode))
  ? String.fromCharCode(e.keyCode).toLowerCase() : e.key.toLowerCase();
// ⌘ Z sur Mac, Ctrl + Z ailleurs (la touche du raccourci peut rester enfoncée).
const isUndo = (e) => (IS_MAC ? e.metaKey : e.ctrlKey) && !e.shiftKey && keyName(e) === "z";
// P : épingler (sans Ctrl ni ⌘, sauf si le raccourci de la vue les utilise).
const isPin = (e, s) => keyName(e) === "p" && (!e.ctrlKey || s.ctrl) && (!e.metaKey || s.meta);
const isShortcut = (e, s) => keyName(e) === s.key &&
  e.altKey === s.alt && e.ctrlKey === s.ctrl && e.shiftKey === s.shift && e.metaKey === s.meta;
// La touche qu'on garde enfoncée : la relâcher valide la vue.
const holdKey = (s) => (s.alt ? "Alt" : s.ctrl ? "Control" : "Meta");
const shortcutLabel = (s) => [s.ctrl && (IS_MAC ? "⌃" : "Ctrl"), s.alt && (IS_MAC ? "⌥" : "Alt"),
  s.shift && (IS_MAC ? "⇧" : t("keyShift")), s.meta && (IS_MAC ? "⌘" : t("keyMeta")),
  s.key === " " ? t("keySpace") : s.key.length === 1 ? s.key.toUpperCase() : s.key[0].toUpperCase() + s.key.slice(1)]
  .filter(Boolean).join(IS_MAC ? " " : " + ");

// Texte sombre sur fond clair, blanc sinon.
function textColor(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#111318" : "#ffffff";
}