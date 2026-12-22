// Réglages (partagés entre la popup, la vue Alt+Q et le geste souris).
const DEFAULTS = { mode: "blur", blur: 18, dim: 45, color: "#171a21",
  size: 320, gap: 28, radius: 14, accent: "#6ea8ff", titles: true,
  speed: 1, order: "bar", gesture: true, step: 150, invert: false,
  wheel: true, wheelAnim: "auto", shortcut: { key: "q", alt: true, ctrl: false, shift: false, meta: false } };

const isShortcut = (e, s) => e.key.toLowerCase() === s.key &&
  e.altKey === s.alt && e.ctrlKey === s.ctrl && e.shiftKey === s.shift && e.metaKey === s.meta;
// La touche qu'on garde enfoncée : la relâcher valide la vue.
const holdKey = (s) => (s.alt ? "Alt" : s.ctrl ? "Control" : "Meta");
const shortcutLabel = (s) => [s.ctrl && "Ctrl", s.alt && "Alt", s.shift && "Maj", s.meta && "Méta",
  s.key === " " ? "Espace" : s.key.length === 1 ? s.key.toUpperCase() : s.key[0].toUpperCase() + s.key.slice(1)]
  .filter(Boolean).join(" + ");

// Texte sombre sur fond clair, blanc sinon.
function textColor(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#111318" : "#ffffff";
}
