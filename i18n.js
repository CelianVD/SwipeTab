// Traduit la page. {0}, {1}… dans un message désignent les éléments enfants, dans l’ordre.
(() => {
  document.documentElement.lang = t("lang");
  for (const el of document.querySelectorAll("[data-i18n]")) {
    const kids = [...el.children];
    el.replaceChildren(...t(el.dataset.i18n).split(/\{(\d)\}/).map((part, i) => (i % 2 ? kids[part] : part)));
  }
  for (const el of document.querySelectorAll("[data-i18n-aria]")) el.setAttribute("aria-label", t(el.dataset.i18nAria));
})();
