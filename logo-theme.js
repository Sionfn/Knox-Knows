// Match the browser icons to the artwork on the page.
(function () {
  const root = document.documentElement;
  const inherit = document.currentScript?.hasAttribute('data-use-saved-theme');
  const links = [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')];
  if (!links.length) {
    const link = document.createElement('link');
    link.rel = 'icon';
    link.href = '/favicon-32.png?v=4';
    link.type = 'image/png';
    document.head.appendChild(link);
    links.push(link);
  }
  const originals = links.map(link => ({ link, href: link.getAttribute('href'), type: link.getAttribute('type') }));
  let previous;
  function sync() {
    let christmas = root.classList.contains('knox-christmas');
    if (inherit) {
      let saved;
      try { saved = localStorage.getItem('knoxTheme'); } catch (_) {}
      const available = new Date().getMonth() === 11 || /preview|localhost|127\.0\.0\.1/.test(location.hostname) ||
        new URLSearchParams(location.search).get('christmas') === 'demo';
      christmas = available && (saved === 'christmas' || saved === 'christmas-night');
      root.toggleAttribute('data-christmas-logo', christmas);
    }
    const season = christmas ? 'christmas' : root.classList.contains('knox-seasonal') ? 'fall' : '';
    if (season === previous) return;
    previous = season;
    for (const { link, href, type } of originals) {
      if (!season) {
        link.setAttribute('href', href);
        if (type) link.setAttribute('type', type); else link.removeAttribute('type');
        continue;
      }
      const size = link.sizes?.contains('16x16') ? 16 : 32;
      const icon = link.rel === 'apple-touch-icon' ? `apple-touch-icon-${season}` : `favicon-${season}-${size}`;
      link.setAttribute('href', '/' + icon + '.png' + (season === 'fall' ? '?v=5' : '?v=2'));
      link.setAttribute('type', 'image/png');
    }
  }
  sync();
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['class'] });
  if (inherit) window.addEventListener('storage', sync);
  window.addEventListener('pageshow', sync);
})();
