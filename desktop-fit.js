// desktop-fit.js — keeps MacBook proportions on shorter laptop screens.
//
// Many Windows laptops (125–150% display scaling) give the page only
// ~520–650px of height, versus ~800px on a MacBook. Instead of squeezing
// individual pieces (which throws the proportions off — a tiny logo next to
// full-size text), scale the whole page evenly so it is laid out as in a
// MacBook-height window. Phones and tablets (≤900px wide) and tall screens
// are never touched.
//
// The scale never goes below MIN_ZOOM so text stays readable. When that
// floor still leaves the page a bit shorter than a MacBook window, the
// `knox-fit-short` class lets pages close up a little spacing (never
// shrinking logos or text on their own).
//
// CSS zoom also shrinks vh/vw units, so those rules divide by --kz, and
// script that positions things from getBoundingClientRect() divides by
// window.knoxZoom.
//
// Narrow windows on a computer (the app only: <script data-narrow="desktop">):
// a mouse/trackpad window 769–1000px wide keeps the desktop layout and the
// whole page is zoomed to fit, like a 1000px window (Gauth/Solvely do the
// same). Phones and tablets (touch) still get the phone layout. The CSS uses
// the same test: phone = (max-width: 768px) or ≤900px with touch;
// desktop = (min-width: 901px) or ≥769px with a mouse.
(function () {
  var REF_HEIGHT = 800; // a MacBook Air browser window height, in CSS px
  var REF_WIDTH = 1000; // narrow computer windows are laid out as if this wide
  var DESK = '(min-width: 901px), (min-width: 769px) and (hover: hover) and (pointer: fine)';
  var narrowOK = !!(document.currentScript && document.currentScript.getAttribute('data-narrow') === 'desktop');
  // Legal pages (<script data-loader-only="1">): the page itself is never zoomed; only the
  // loading card is sized like the landing page's (below).
  var loaderOnly = !!(document.currentScript && document.currentScript.getAttribute('data-loader-only') === '1');
  // true = the desktop layout (sidebar etc.); app code uses this instead of innerWidth > 900.
  window.knoxDeskLayout = function () { return narrowOK && window.matchMedia ? matchMedia(DESK).matches : innerWidth > 900; };
  // Never shrink below this, so text stays comfortably readable on every
  // device. If a screen is shorter than this floor can fit, the page scrolls
  // naturally rather than cramming — better than tiny text.
  var MIN_ZOOM = 0.8;
  var root = document.documentElement;
  function fit() {
    // The loading card is the same size on every page (user, Dec 13: it changed size going
    // from a legal page or the app to the landing page). It always shows at the landing
    // page's scale: --kz-loader undoes whatever extra zoom this page has.
    var s = 1;
    if (innerWidth > 900 && innerHeight < REF_HEIGHT) s = Math.max(MIN_ZOOM, innerHeight / REF_HEIGHT);
    s = Math.round(s * 1000) / 1000;
    if (loaderOnly) { window.knoxZoom = 1; root.style.setProperty('--kz-loader', String(s)); return; }
    var z = 1, desk = window.knoxDeskLayout(), short = false;
    if (desk && innerHeight < REF_HEIGHT) {
      z = Math.max(MIN_ZOOM, innerHeight / REF_HEIGHT);
      short = z < 1;
    }
    // A narrow window on a computer: the desktop layout, shrunk to fit.
    if (narrowOK && desk && innerWidth < REF_WIDTH) z = Math.min(z, innerWidth / REF_WIDTH);
    z = Math.round(z * 1000) / 1000;
    window.knoxZoom = z;
    root.style.zoom = z === 1 ? '' : String(z);
    root.style.setProperty('--kz', String(z));
    // Undoes the zoom for things that must draw at 1x (the thinking dots).
    root.style.setProperty('--kz-inv', String(Math.round(1000 / z) / 1000));
    root.style.setProperty('--kz-loader', String(Math.round(s / z * 1000) / 1000));
    // Any scaled (short) desktop window: let pages tighten spacing so the
    // primary call-to-action stays on screen, in light mode too (the light
    // the Fall-mode tip adds height). Spacing only — never logo/text size.
    root.classList.toggle('knox-fit-short', short);
  }
  fit();
  addEventListener('resize', fit);
})();
