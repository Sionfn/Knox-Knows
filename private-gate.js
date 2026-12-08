// private-gate.js — the Ambassador Update Center: the private version of Knox Knows
// (https://next.knoxknowsapp.com). Does nothing anywhere else. There, the page stays
// covered until the server says this account is the owner or on the list
// (api/_private.js, ?route=private-check). The server refuses everyone else anyway;
// this screen just explains it. People who are let in get a small "Ambassador Update
// Center" tag: in the app it sits in the sidebar (above your account, never on top of
// it), with a "Try a plan" button (Free, Plus or Mega, only here; app.html
// knoxSwitchTestPlan and api/_tester-plan.js). On other pages it sits bottom-left.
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
  const NAME = 'Ambassador Update Center';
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

    /* The tag. Pages without the app's sidebar: a pill in the bottom-left corner. */
    #kpvTag { box-sizing: border-box; font: 900 12px/1.2 'Nunito', -apple-system, 'Segoe UI', Arial, sans-serif; color: #5B21B6; }
    #kpvTag.kpv-float { position: fixed; left: 12px; bottom: 12px; z-index: 2147482000; display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 12px; border-radius: 999px; border: 2px solid #CE82FF; background: #F3E8FF; box-shadow: 0 3px 0 #CE82FF; }
    #kpvTag a { color: inherit; text-decoration: underline; white-space: nowrap; }
    #kpvTag .kpv-x { border: none; background: transparent; color: inherit; font: inherit; cursor: pointer; padding: 2px 4px; }
    /* In the app: its own row at the bottom of the sidebar, above your account. */
    #kpvTag.kpv-side { position: relative; margin: 0 10px 8px; padding: 9px 10px 10px; border-radius: 14px; border: 2px solid #CE82FF; background: #F3E8FF; box-shadow: 0 3px 0 #CE82FF; }
    #kpvTag .kpv-head { display: flex; align-items: center; gap: 6px; }
    #kpvTag .kpv-name { flex: 1; min-width: 0; line-height: 1.25; }
    #kpvTag .kpv-plan { display: flex; align-items: center; gap: 6px; width: 100%; margin-top: 8px; padding: 8px 10px; border-radius: 11px; border: 2px solid #CE82FF; background: #fff; color: #2B2433; font: inherit; font-size: 12.5px; text-align: left; box-shadow: 0 2px 0 #CE82FF; cursor: pointer; }
    #kpvTag .kpv-plan:hover { border-color: #A855F7; }
    #kpvTag .kpv-plan:active { transform: translateY(2px); box-shadow: none; }
    #kpvTag .kpv-plan b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #kpvTag .kpv-plan span { color: #7C3AED; white-space: nowrap; }
    #kpvTag .kpv-icon { display: none; }
    /* Sidebar folded to icons: just a 🦊 button that opens the same picker. */
    body.app-sidebar-collapsed #kpvTag.kpv-side { margin: 0 auto 8px; width: 44px; height: 44px; padding: 0; display: flex; align-items: center; justify-content: center; }
    body.app-sidebar-collapsed #kpvTag.kpv-side > :not(.kpv-icon) { display: none; }
    body.app-sidebar-collapsed #kpvTag.kpv-side .kpv-icon { display: block; border: none; background: transparent; font-size: 20px; cursor: pointer; padding: 0; width: 100%; height: 100%; }
    html[data-theme="dark"] #kpvTag.kpv-side, html[data-theme="dark"] #kpvTag.kpv-float { background: #2A1F3D; border-color: #7C3AED; box-shadow: 0 3px 0 #7C3AED; color: #E9D5FF; }
    html[data-theme="dark"] #kpvTag .kpv-plan { background: #221C29; color: #F4EFF8; border-color: #7C3AED; box-shadow: 0 2px 0 #7C3AED; }
    html[data-theme="dark"] #kpvTag .kpv-plan span { color: #D8B4FE; }

    /* "Try a plan": a Knox card next to the tag. */
    #kpvPlans { position: fixed; z-index: 2147482500; width: 300px; max-width: calc(100vw - 24px); box-sizing: border-box; padding: 16px; border-radius: 20px; border: 2px solid #E8E1D6; background: #fff; box-shadow: 0 6px 0 #E8E1D6; color: #2B2433; font-family: 'Nunito', -apple-system, 'Segoe UI', Arial, sans-serif; }
    #kpvPlans[hidden] { display: none; }
    #kpvPlans .kpp-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
    #kpvPlans .kpp-head b { flex: 1; font-size: 17px; font-weight: 900; }
    #kpvPlans .kpp-close { width: 30px; height: 30px; border-radius: 10px; border: 2px solid #E8E1D6; background: #fff; color: #6B6472; font: 900 14px/1 inherit; cursor: pointer; box-shadow: 0 2px 0 #E8E1D6; }
    #kpvPlans .kpp-note { margin: 0 0 12px; font-size: 12.5px; font-weight: 700; color: #6B6472; line-height: 1.45; }
    #kpvPlans .kpp-opts { display: flex; flex-direction: column; gap: 8px; }
    #kpvPlans .kpp-opt { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 12px; border-radius: 14px; border: 2px solid #E8E1D6; background: #fff; color: inherit; font: inherit; text-align: left; box-shadow: 0 3px 0 #E8E1D6; cursor: pointer; transition: transform .12s, box-shadow .12s; }
    #kpvPlans .kpp-opt:hover { border-color: #FF9600; }
    #kpvPlans .kpp-opt:active { transform: translateY(2px); box-shadow: 0 1px 0 #E8E1D6; }
    #kpvPlans .kpp-opt[aria-pressed="true"] { border-color: #FF9600; background: #FFF3E0; box-shadow: 0 3px 0 #E07B00; }
    #kpvPlans .kpp-opt:disabled { opacity: .6; cursor: default; }
    #kpvPlans .kpp-ic { flex: 0 0 34px; height: 34px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 18px; background: #FFF8EE; border: 2px solid #E8E1D6; }
    #kpvPlans .kpp-txt { flex: 1; min-width: 0; }
    #kpvPlans .kpp-txt b { display: block; font-size: 14.5px; font-weight: 900; }
    #kpvPlans .kpp-txt small { display: block; font-size: 12px; font-weight: 700; color: #6B6472; margin-top: 1px; }
    #kpvPlans .kpp-you { font-size: 10.5px; font-weight: 900; padding: 3px 7px; border-radius: 999px; background: #D7FFB8; color: #46A302; white-space: nowrap; }
    #kpvPlans .kpp-check { font-size: 15px; color: #E07B00; font-weight: 900; }
    #kpvPlans .kpp-msg { min-height: 16px; margin-top: 10px; font-size: 12px; font-weight: 800; color: #6B6472; }
    #kpvPlans .kpp-msg.err { color: #E5484D; }
    #kpvPlans .kpp-live { display: block; margin-top: 4px; font-size: 12.5px; font-weight: 900; color: #7C3AED; }
    html[data-theme="dark"] #kpvPlans { background: #221C29; border-color: #3A3242; box-shadow: 0 6px 0 #3A3242; color: #F4EFF8; }
    html[data-theme="dark"] #kpvPlans .kpp-opt, html[data-theme="dark"] #kpvPlans .kpp-close { background: #2B2433; border-color: #3A3242; box-shadow: 0 3px 0 #3A3242; color: #F4EFF8; }
    html[data-theme="dark"] #kpvPlans .kpp-opt[aria-pressed="true"] { border-color: #FF9600; background: #3A2A1A; box-shadow: 0 3px 0 #E07B00; }
    html[data-theme="dark"] #kpvPlans .kpp-ic { background: #17131C; border-color: #3A3242; }
    html[data-theme="dark"] #kpvPlans .kpp-note, html[data-theme="dark"] #kpvPlans .kpp-txt small, html[data-theme="dark"] #kpvPlans .kpp-msg { color: #B9B0C2; }
    html[data-theme="dark"] #kpvPlans .kpp-live { color: #D8B4FE; }
    @media print { #kpvTag, #kpvPlans { display: none; } }
  `;
  (document.head || root).appendChild(style);

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let cover = null;
  function show(html) {
    if (!document.body) { document.addEventListener('DOMContentLoaded', () => show(html), { once: true }); return; }
    if (!cover) { cover = document.createElement('div'); cover.id = 'kpvCover'; cover.setAttribute('role', 'dialog'); cover.setAttribute('aria-modal', 'true'); document.body.appendChild(cover); }
    cover.classList.remove('kpv-hidden');
    cover.innerHTML = `<div class="kpv-card"><img src="/knox-logo-square.jpg" alt=""><div><span class="kpv-tag">🦊 ${NAME}</span></div>${html}</div>`;
  }

  // ── The tag and "Try a plan" ──────────────────────────────────────────
  const PLANS = [
    { tier: 'free', icon: '🪙', name: 'Free', line: 'The study bar, refilled every 5 hours' },
    { tier: 'plus', icon: '⚡', name: 'Knox Plus', line: '5 times the study bar' },
    { tier: 'mega', icon: '💎', name: 'Mega Knox', line: 'No study bar: everything Knox has' },
  ];
  const planOf = t => PLANS.find(p => p.tier === t) || PLANS[0];
  const canSwitch = () => typeof window.knoxSwitchTestPlan === 'function' && !!window.currentUser && !!window.userTier;
  const realHref = () => LIVE + (location.pathname === '/' ? '' : location.pathname);
  let tagOn = false, closed = false, picker = null, busy = false, pickMsg = null;

  function tagHtml(side) {
    const shown = planOf(window.userTier), trying = !!window.userTierTrying;
    const plan = canSwitch() ? `<button type="button" class="kpv-plan" data-kpv-plans aria-haspopup="dialog">${shown.icon} <b>${trying ? 'Trying ' : ''}${esc(shown.name)}</b><span>Try a plan ▾</span></button>` : '';
    if (!side) return `🦊 ${NAME} · <a href="${realHref()}">Real site</a><button type="button" class="kpv-x" aria-label="Hide">✕</button>`;
    // (The real site link lives in the picker, so the full name fits here.)
    return `<div class="kpv-head"><span class="kpv-name">🦊 ${NAME}</span></div>${plan}
      <button type="button" class="kpv-icon" data-kpv-plans aria-label="${NAME}: try a plan" title="${NAME}">🦊</button>`;
  }
  // Put the tag where it fits: the app's sidebar if it's on screen, otherwise the corner.
  function place() {
    if (!tagOn || closed || !document.body) return;
    const slot = document.getElementById('sidebarControlsSlot');
    const side = !!(slot && slot.offsetParent && slot.getBoundingClientRect().width > 0);
    let tag = document.getElementById('kpvTag');
    if (!tag) { tag = document.createElement('div'); tag.id = 'kpvTag'; }
    const want = side ? 'kpv-side' : 'kpv-float', html = tagHtml(side);
    const changed = tag.className !== want || tag.dataset.html !== html;
    if (changed) { tag.className = want; tag.innerHTML = html; tag.dataset.html = html; }
    if (side) { if (tag.parentElement !== slot || slot.firstElementChild !== tag) slot.prepend(tag); }
    else if (tag.parentElement !== document.body) document.body.appendChild(tag);
    // Only redraw an open picker when the plan changed (redrawing it all the time ate clicks).
    if (changed && picker && !picker.hidden && !busy) { renderPicker(); aim(); }
  }
  function renderPicker() {
    const real = window.userTierReal || 'free', shown = window.userTier || real;
    picker.innerHTML = `<div class="kpp-head"><b>🧪 Try a plan</b><button type="button" class="kpp-close" data-kpp-close aria-label="Close">✕</button></div>
      <p class="kpp-note">Only here in the ${NAME}. Your real plan stays <b>${esc(planOf(real).name)}</b> on the real site, and nothing is charged.</p>
      <div class="kpp-opts" role="group" aria-label="Plans">${PLANS.map(p => `<button type="button" class="kpp-opt" data-kpp="${p.tier}" aria-pressed="${p.tier === shown}" ${busy ? 'disabled' : ''}>
        <span class="kpp-ic" aria-hidden="true">${p.icon}</span><span class="kpp-txt"><b>${esc(p.name)}</b><small>${esc(p.line)}</small></span>
        ${p.tier === real ? '<span class="kpp-you">Your plan</span>' : ''}${p.tier === shown ? '<span class="kpp-check" aria-hidden="true">✓</span>' : ''}</button>`).join('')}</div>
      <div class="kpp-msg ${pickMsg?.err ? 'err' : ''}" aria-live="polite">${esc(pickMsg?.text || '')}</div>
      <a class="kpp-live" href="${realHref()}">Go to the real site ↗</a>`;
  }
  function aim() {
    const tag = document.getElementById('kpvTag'); if (!tag || !picker) return;
    // Short laptops zoom the whole page (knox-fit-short): sizes on screen are zoomed, but left/top are set before the zoom.
    const z = parseFloat(getComputedStyle(root).zoom) || 1;
    const r = tag.getBoundingClientRect(), pr = picker.getBoundingClientRect(), w = pr.width, h = pr.height;
    const beside = tag.classList.contains('kpv-side');
    // Beside the sidebar, never on top of it (it covered "New chat" and the sidebar cards).
    const sideRight = beside ? Math.max(r.right, document.getElementById('rightSidebar')?.getBoundingClientRect().right || 0) : 0;
    let left = beside ? sideRight + 12 : r.left, top = beside ? r.bottom - h : r.top - h - 10;
    left = Math.max(12, Math.min(left, innerWidth - w - 12)); top = Math.max(12, Math.min(top, innerHeight - h - 12));
    picker.style.left = left / z + 'px'; picker.style.top = top / z + 'px';
  }
  function openPicker() {
    if (!canSwitch()) return;
    if (!picker) { picker = document.createElement('div'); picker.id = 'kpvPlans'; picker.setAttribute('role', 'dialog'); picker.setAttribute('aria-label', 'Try a plan'); picker.hidden = true; document.body.appendChild(picker); }
    if (!picker.hidden) { closePicker(); return; }
    pickMsg = null; picker.hidden = false; renderPicker(); aim();
    picker.querySelector('[aria-pressed="true"]')?.focus();
  }
  function closePicker() { if (picker) picker.hidden = true; }
  async function pick(tier) {
    if (busy || tier === window.userTier) return;
    busy = true; pickMsg = { text: 'Switching…' }; renderPicker();
    try {
      await window.knoxSwitchTestPlan(tier);
      pickMsg = { text: tier === (window.userTierReal || 'free') ? 'Back on your real plan.' : `Now trying ${planOf(tier).name}.` };
    } catch (err) { pickMsg = { err: true, text: err?.message || 'Couldn’t switch plans. Try again.' }; }
    busy = false; place(); if (picker && !picker.hidden) { renderPicker(); aim(); }
  }

  function letIn(uid) {
    try { sessionStorage.setItem('knoxPrivateOk', uid); } catch {}
    root.classList.remove('kpv-wait');
    cover?.classList.add('kpv-hidden');
    tagOn = true;
    if (document.body) place(); else document.addEventListener('DOMContentLoaded', place, { once: true });
  }
  function shutOut(signedIn) {
    try { sessionStorage.removeItem('knoxPrivateOk'); } catch {}
    tagOn = false; closePicker(); document.getElementById('kpvTag')?.remove();
    root.classList.add('kpv-wait');
    if (!signedIn) {
      show(`<h1>Sign in to continue</h1><p>This is the ${NAME}: the next Knox Knows update, before it goes live. Sign in with an account that has access.</p>
        <div class="kpv-actions"><button type="button" class="kpv-main" data-kpv="signin">Sign in</button><a href="${LIVE}">Go to Knox Knows</a></div>`);
    } else {
      show(`<h1>Ambassadors only</h1><p>The ${NAME} is only for people Knox Knows invited. Your account doesn't have access.</p>
        <div class="kpv-actions"><a class="kpv-main" href="${LIVE}">Go to Knox Knows</a><button type="button" data-kpv="switch">Use a different account</button></div>`);
    }
  }
  document.addEventListener('click', e => {
    const t = e.target;
    if (t.closest?.('#kpvTag .kpv-x')) { closed = true; closePicker(); document.getElementById('kpvTag')?.remove(); return; }
    if (t.closest?.('[data-kpv-plans]')) { e.preventDefault(); openPicker(); return; }
    if (t.closest?.('[data-kpp-close]')) { closePicker(); return; }
    const opt = t.closest?.('[data-kpp]');
    if (opt) { pick(opt.dataset.kpp); return; }
    if (picker && !picker.hidden && !t.closest?.('#kpvPlans')) closePicker();
    const b = t.closest?.('#kpvCover [data-kpv]'); if (!b) return;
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
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && picker && !picker.hidden) closePicker(); });
  // The plan, the sidebar (folded, moved) and the window size all change where and what the tag shows.
  addEventListener('knox-plan-changed', place);
  addEventListener('resize', () => { place(); aim(); });
  setInterval(place, 1500);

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
