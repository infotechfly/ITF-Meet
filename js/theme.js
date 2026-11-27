/* Theme (light / dark), app name and logo. Load AFTER config.js */
(function () {
  const KEY = "itf-theme";
  const LOGO = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="#1e3a5f" stroke="#87ceeb" stroke-width="2"/><rect x="9" y="14" width="14" height="12" rx="3.2" fill="#fff"/><path d="M25 18.4l6-3.2v9.6l-6-3.2z" fill="#87ceeb"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  document.documentElement.setAttribute("data-theme", saved === "dark" ? "dark" : "light");

  const isDark = () => document.documentElement.getAttribute("data-theme") === "dark";
  function paint() {
    document.querySelectorAll("[data-theme-toggle]").forEach(b => {
      b.innerHTML = isDark() ? SUN : MOON;
      b.title = isDark() ? "Switch to light mode" : "Switch to dark mode";
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-logo]").forEach(el => {
      if (!CONFIG.LOGO) { el.innerHTML = LOGO; return; }
      const img = new Image(); img.alt = CONFIG.APP_NAME; img.decoding = "async";
      img.onerror = () => { el.innerHTML = LOGO; };   // fallback to built-in logo
      img.src = CONFIG.LOGO; el.innerHTML = ""; el.appendChild(img);
    });
    document.querySelectorAll("[data-app-name]").forEach(el => (el.textContent = CONFIG.APP_NAME));
    document.querySelectorAll("[data-tagline]").forEach(el => (el.textContent = CONFIG.TAGLINE));
    document.title = document.title.replace("{app}", CONFIG.APP_NAME);

    let ic = document.querySelector('link[rel="icon"]');
    if (!ic) { ic = document.createElement("link"); ic.rel = "icon"; document.head.appendChild(ic); }
    ic.href = "data:image/svg+xml," + encodeURIComponent(LOGO.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" '));
    if (CONFIG.LOGO) { const pi = new Image(); pi.onload = () => { ic.href = CONFIG.LOGO; }; pi.src = CONFIG.LOGO; }

    paint();
    document.querySelectorAll("[data-theme-toggle]").forEach(b =>
      b.addEventListener("click", () => {
        const next = isDark() ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", next);
        try { localStorage.setItem(KEY, next); } catch (e) {}
        paint();
      })
    );
  });
})();
