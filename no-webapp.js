// no-webapp.js — Knox Knows is not a Home Screen web app any more (Dec 2026).
// The iPhone app is coming, so the site never runs as an app: opened from a
// Home Screen icon (iOS "Add to Home Screen" / "Open as Web App", or an older
// install), it shows how to use Knox instead — in the browser, or the iPhone
// app. The real iPhone app (Capacitor) is never touched. Loaded in <head>, so
// nothing else shows first.
(function () {
  var cap = window.Capacitor;
  if (cap && cap.isNativePlatform && cap.isNativePlatform()) return;
  var mm = function (q) { try { return window.matchMedia && matchMedia(q).matches; } catch (e) { return false; } };
  // Only a real Home Screen / installed app: iOS's navigator.standalone, or display-mode
  // standalone. Never "fullscreen" — a normal browser window in full-screen mode (the
  // green button on a Mac, F11) reports that too, and must keep working.
  var standalone = navigator.standalone === true || mm('(display-mode: standalone)');
  if (!standalone) return;
  var root = document.documentElement;
  root.classList.add('knox-no-webapp');
  var css = document.createElement('style');
  css.textContent =
    'html.knox-no-webapp,html.knox-no-webapp body{background:#FFF8F0!important;overflow:hidden!important}' +
    'html.knox-no-webapp body>*:not(#knoxNoWebapp){display:none!important}' +
    '#knoxNoWebapp{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:24px;background:#FFF8F0;font-family:Nunito,system-ui,-apple-system,sans-serif;color:#3C3C3C;text-align:center}' +
    '#knoxNoWebapp .nw-card{width:100%;max-width:360px;background:#fff;border:2px solid #E5E5E5;border-radius:24px;box-shadow:0 6px 0 #E5E5E5;padding:26px 22px 22px}' +
    '#knoxNoWebapp img{width:72px;height:72px;border-radius:50%;border:3px solid #FF6B00;box-shadow:0 4px 0 #CC5500;object-fit:cover}' +
    '#knoxNoWebapp h1{margin:14px 0 8px;font-size:22px;font-weight:900;line-height:1.2}' +
    '#knoxNoWebapp h1 span{color:#FF6B00}' +
    '#knoxNoWebapp p{margin:0 0 16px;font-size:15px;font-weight:700;line-height:1.5;color:#777}' +
    '#knoxNoWebapp a.nw-btn{display:block;padding:13px 16px;border-radius:14px;background:#FF6B00;border:2px solid #CC5500;box-shadow:0 4px 0 #CC5500;color:#fff;font-size:16px;font-weight:900;text-decoration:none}' +
    '#knoxNoWebapp .nw-soon{display:block;margin-top:12px;padding:9px 14px;border-radius:12px;background:#F7F7F7;font-size:13.5px;font-weight:800;color:#777}' +
    '#knoxNoWebapp small{display:block;margin-top:16px;font-size:12.5px;font-weight:700;line-height:1.45;color:#999}';
  (document.head || root).appendChild(css);
  function show() {
    if (document.getElementById('knoxNoWebapp')) return;
    var el = document.createElement('div');
    el.id = 'knoxNoWebapp';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-labelledby', 'nwTitle');
    el.innerHTML = '<div class="nw-card"><img src="/knox-logo-square.jpg?v=fox2" alt="">' +
      '<h1 id="nwTitle">Knox lives in your <span>browser</span> now</h1>' +
      '<p>The Home Screen version of Knox Knows has been retired. Open Knox in Safari or Chrome to keep studying &mdash; your chats, decks and streak are all there.</p>' +
      '<a class="nw-btn" href="https://www.knoxknowsapp.com/app" target="_blank" rel="noopener">Open Knox Knows</a>' +
      '<span class="nw-soon">The Knox Knows iPhone app is coming soon</span>' +
      '<small>To remove this icon: press and hold it on your Home Screen, then tap Remove App.</small></div>';
    document.body.appendChild(el);
  }
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
})();
