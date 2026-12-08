// private-gate.js — the private version of Knox Knows (https://next.knoxknowsapp.com).
// Does nothing anywhere else. There, the page stays covered until the server
// says this account is the owner or on the private version's list (api/_private.js,
// ?route=private-check). The server refuses everyone else anyway; this screen
// just explains it. People who are let in see a small "Private version" tag.
(() => {
  if (location.hostname !== 'next.knoxknowsapp.com') return;
  // An invite link (admin panel) carries Vercel's bypass secret; once Vercel has
  // set its cookie, take it out of the address bar so it isn't copied on.
  try {
    const u = new URL(location.href), q = u.searchParams;
    if (q.has('x-vercel-protection-bypass') || q.has('x-vercel-set-bypass-cookie')) {
      q.delete('x-vercel-protection-bypass'); q.delete('x-vercel-set-bypass-cookie');
      history.replaceState(history.state, '', u.pathname + (q.toString() ? '?' + q : '') + u.hash);
    }
  } catch {}
  const root = document.documentElement;
  const LIVE = 'https://www.knoxknowsapp.com';
  let okUid = null;
  try { okUid = sessionStorage.getItem('knoxPrivateOk'); } catch {}
  if (!okUid) root.classList.add('kpv-wait'); // hide the page until we know

  const style = document.createElement('style');
  style.textContent = `
    html.kpv-wait body > *:not(#kpvCover) { visibility: hidden !important; }
    #kpvCover { position: fixed; inset: 0; z-index: 2147483000; display: flex; align-items: center; justify-content: center; padding: 20px; background: #FFF8EE; font-family: 'Nunito', -apple-system, 'Segoe UI', Arial, sans-serif; color: #2B2433; }
    #kpvCover .kpv-card { width: 100%; max-width: 400px; text-align: center; background: #fff; border: 2px solid #E8E1D6; border-radius: 24px; box-shadow: 0 6px 0 #E8E1D6; padding: 28px 22px 22px; }
    #kpvCover img { width: 64px; height: 64px; border-radius: 50%; border: 3px solid #FF9600; box-shadow: 0 4px 0 #E07B00; margin-bottom: 12px; object-fit: cover; }
    #kpvCover .kpv-tag { display: inline-block; margin-bottom: 10px; padding: 4px 12px; border-radius: 999px; border: 2px solid #CE82FF; background: #F3E8FF; color: #5B21B6; font-size: 12px; font-weight: 900; }
    #kpvCover h1 { margin: 0 0 8px; font-size: 22px; font-weight: 900; }
    #kpvCover p { margin: 0 0 18px; font-size: 14.5px; font-weight: 700; color: #6B6472; line-height: 1.5; }
    #kpvCover .kpv-actions { display: flex; flex-direction: column; gap: 10px; }
    #kpvCover button, #kpvCover a { display: block; min-height: 46px; padding: 12px 16px; border-radius: 14px; border: 2px solid #E8E1D6; background: #fff; color: #2B2433; font: inherit; font-size: 15px; font-weight: 900; text-decoration: none; box-shadow: 0 3px 0 #E8E1D6; cursor: pointer; box-sizing: border-box; }
    #kpvCover .kpv-main { background: #FF9600; border-color: #E07B00; color: #fff; box-shadow: 0 4px 0 #E07B00; }
    #kpvCover.kpv-hidden { display: none; }
    html[data-theme="dark"] #kpvCover { background: #17131C; color: #F4EFF8; }
    html[data-theme="dark"] #kpvCover .kpv-card, html[data-theme="dark"] #kpvCover button:not(.kpv-main), html[data-theme="dark"] #kpvCover a:not(.kpv-main) { background: #221C29; border-color: #3A3242; box-shadow: 0 4px 0 #3A3242; color: #F4EFF8; }
    html[data-theme="dark"] #kpvCover p { color: #B9B0C2; }
    #kpvTag { position: fixed; left: 12px; bottom: 12px; z-index: 2147482000; display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 12px; border-radius: 999px; border: 2px solid #CE82FF; background: #F3E8FF; color: #5B21B6; box-shadow: 0 3px 0 #CE82FF; font: 900 12px/1 'Nunito', -apple-system, 'Segoe UI', Arial, sans-serif; }
    #kpvTag a { color: inherit; text-decoration: underline; }
    #kpvTag button { border: none; background: transparent; color: inherit; font: inherit; cursor: pointer; padding: 2px 4px; }
    @media print { #kpvTag { display: none; } }
  `;
  (document.head || root).appendChild(style);

  let cover = null;
  function show(html) {
    if (!document.body) { document.addEventListener('DOMContentLoaded', () => show(html), { once: true }); return; }
    if (!cover) { cover = document.createElement('div'); cover.id = 'kpvCover'; cover.setAttribute('role', 'dialog'); cover.setAttribute('aria-modal', 'true'); document.body.appendChild(cover); }
    cover.classList.remove('kpv-hidden');
    cover.innerHTML = `<div class="kpv-card"><img src="/knox-logo-square.jpg" alt=""><div><span class="kpv-tag">🔒 Private version</span></div>${html}</div>`;
  }
  function letIn(uid) {
    try { sessionStorage.setItem('knoxPrivateOk', uid); } catch {}
    root.classList.remove('kpv-wait');
    cover?.classList.add('kpv-hidden');
    if (document.getElementById('kpvTag')) return;
    const add = () => {
      if (document.getElementById('kpvTag')) return;
      const tag = document.createElement('div');
      tag.id = 'kpvTag';
      tag.innerHTML = `🔒 Private version · <a href="${LIVE}${location.pathname === '/' ? '' : location.pathname}">Real site</a><button type="button" aria-label="Hide">✕</button>`;
      tag.querySelector('button').onclick = () => tag.remove();
      document.body.appendChild(tag);
    };
    if (document.body) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
  }
  function shutOut(signedIn) {
    try { sessionStorage.removeItem('knoxPrivateOk'); } catch {}
    root.classList.add('kpv-wait');
    if (!signedIn) {
      show(`<h1>Sign in to continue</h1><p>This is a private version of Knox Knows for testing the next update. Sign in with an account that has access.</p>
        <div class="kpv-actions"><button type="button" class="kpv-main" data-kpv="signin">Sign in</button><a href="${LIVE}">Go to Knox Knows</a></div>`);
    } else {
      show(`<h1>This is private</h1><p>This version of Knox Knows is only for people the owner added. Your account doesn't have access.</p>
        <div class="kpv-actions"><a class="kpv-main" href="${LIVE}">Go to Knox Knows</a><button type="button" data-kpv="switch">Use a different account</button></div>`);
    }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest?.('#kpvCover [data-kpv]'); if (!b) return;
    if (b.dataset.kpv === 'switch') {
      if (typeof window.appHandleLogout === 'function') window.appHandleLogout(); else location.href = '/app';
      return;
    }
    // Sign in: the app's own sign-in window (the landing page sends you to the app).
    if (typeof window.openAuthModal !== 'function') { location.href = '/app'; return; }
    root.classList.remove('kpv-wait');
    cover.classList.add('kpv-hidden');
    window.openAuthModal();
  });

  let checking = 0;
  async function check() {
    const run = ++checking, user = window.currentUser;
    let data = {};
    try {
      const headers = user?.getIdToken ? { Authorization: 'Bearer ' + await user.getIdToken() } : {};
      const r = await fetch('/api/me?route=private-check', { headers, cache: 'no-store' });
      data = await r.json().catch(() => ({}));
    } catch {}
    if (run !== checking) return;
    if (data.allowed && user?.uid) letIn(user.uid);
    else shutOut(!!user);
  }
  // app.html and index.html announce sign-in changes; if a page never does, check anyway.
  window.addEventListener('knox-auth-changed', check);
  window.addEventListener('knox-landing-auth', check);
  setTimeout(() => { if (!checking) check(); }, 6000);
  if (!okUid) show('<h1>Checking your access…</h1><p>One moment.</p>');
})();
