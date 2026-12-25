// Aperçu de remplacement : icône et nom de la page.
function placeholder(t) {
  const box = document.createElement("div"), name = document.createElement("div");
  box.style.cssText = "display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;width:100%;height:100%;background:#2b2a33;color:#fbfbfe;text-align:center;";
  if (t.icon) {
    const icon = new Image(48, 48);
    icon.style.cssText = "position:static;width:48px;height:48px;";
    icon.onerror = () => icon.remove();
    icon.src = t.icon;
    box.append(icon);
  }
  name.textContent = /^about:(newtab|home)/.test(t.url) ? browser.i18n.getMessage("newTab") : t.title;
  box.append(name);
  return box;
}
