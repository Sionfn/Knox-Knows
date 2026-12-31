// january.js — January 2027: the study bar's notifications, the photo cost
// hint, and the owner's test buttons.
//
// Notifications (small cards that point at the bar; nothing is dimmed):
//   • Running low   — the first time a week the bar drops to 25% or less (Plus 15%)
//   • Empty         — once per refill: when it's full again, and Boost / Rush Hour
//   • New Boosts    — the first visit of a new week (Monday's 2 Boosts)
//   • Rush Hour earned — a streak week, the Board Game or an invite gave one
//   • Rush Hour ending — 5 minutes left
//   • Invites       — a friend joined with your link (you got a Rush Hour);
//                     you joined with a friend's link; your welcome Boost
// They wait while the January guide, a pop-up or a menu is open, and never
// stack: one at a time.
//
// The cost hint: with a photo or file attached, the attachment says about how
// much of the bar it will use. Typed questions show nothing (like other AI
// apps), so the chat stays clean. On by default; the owner can switch it off
// on this device to compare (test buttons below).
//
// Test buttons: in the profile menu's "View as" box (owner tools / preview
// testers): every notification, the January guide, the study bar guide, the
// new-account tour, the cost hint switch, and "Reset January pop-ups".
(function () {
  if (window.knoxJanuary) return;
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const onPreview = /preview|localhost|127\.0\.0\.1|^next\.knoxknowsapp\.com$/.test(location.hostname);
  const live = () => onPreview || (today() >= '2027-01-01');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ki = n => window.KI ? window.KI(n, { tint: false }) : '';
  const uid = () => window.currentUser?.uid || 'guest';
  const get = k => { try { return localStorage.getItem(k + '.' + uid()); } catch (e) { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k + '.' + uid(), String(v)); } catch (e) {} };
  const KEYS = ['knoxJanLow', 'knoxJanEmpty', 'knoxJanBoostWeek', 'knoxJanRush', 'knoxJanRushEnd', 'knoxJanInvAwarded', 'knoxWhatsNewJan2027'];
  const myBar = () => { const b = window._knoxBar; return b && b.uid === window.currentUser?.uid ? b : null; };
  const time = ms => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const left = ms => { const m = Math.max(1, Math.round((ms - Date.now()) / 60000)); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`; };
  // The Monday that starts this week (Pacific), like the server's weekKey.
  const weekKey = () => { const d = new Date(Date.now() - 8 * 3600e3), back = (d.getUTCDay() + 6) % 7; return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)).toISOString().slice(0, 10); };
  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility !== 'hidden'; };
  const barEl = () => [...document.querySelectorAll('#headerUsage')].find(visible) || [...document.querySelectorAll('#mobileHistoryBtn')].find(visible) || null;

  // ── The notification card ────────────────────────────────────────────────
  let card = null, ring = null, queue = [], showing = null, autoT = 0, watchT = 0;
  function busy() {
    if (window.knoxTour?.pending?.() || document.body.classList.contains('kt-open') || document.body.classList.contains('app-auth-pending')) return true;
    if (document.getElementById('usageInfoModal')?.classList.contains('open') || document.getElementById('barConfirm')) return true;
    if (document.getElementById('appAccountDropdown')?.style.display === 'block') return true;
    return [...document.querySelectorAll('.modal-backdrop, .ff-modal, .adv-wrap, .kb-wrap, .kb3-stage, .fc-modal, .sl-modal, .knox-theme-menu:not([hidden])')].some(el => getComputedStyle(el).display !== 'none');
  }
  function place() {
    if (!card) return;
    const t = showing?.anchor && visible(showing.anchor) ? showing.anchor : null;
    const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1, W = innerWidth / z, H = innerHeight / z;
    card.classList.toggle('kn-free', !t);
    ring.hidden = !t;
    if (!t) { card.style.left = ''; card.style.top = ''; card.dataset.side = ''; return; }
    const b = t.getBoundingClientRect(), r = { left: b.left / z, top: b.top / z, right: b.right / z, bottom: b.bottom / z, w: b.width / z, h: b.height / z };
    Object.assign(ring.style, { left: r.left - 5 + 'px', top: r.top - 5 + 'px', width: r.w + 10 + 'px', height: r.h + 10 + 'px' });
    const w = card.offsetWidth, h = card.offsetHeight, gap = 14;
    let x, y, side;
    if (r.right + gap + w <= W - 10) { side = 'right'; x = r.right + gap; y = r.top + r.h / 2 - h / 2; }
    else { side = 'top'; x = r.left + r.w / 2 - w / 2; y = r.top - gap - h; if (y < 10) { side = 'bottom'; y = r.bottom + gap; } }
    x = Math.max(10, Math.min(x, W - w - 10)); y = Math.max(10, Math.min(y, H - h - 10));
    card.style.left = x + 'px'; card.style.top = y + 'px'; card.dataset.side = side;
    // The little arrow points at the bar's middle.
    card.style.setProperty('--kn-arrow', side === 'right' ? Math.max(16, Math.min(h - 16, r.top + r.h / 2 - y)) + 'px' : Math.max(18, Math.min(w - 18, r.left + r.w / 2 - x)) + 'px');
  }
  function close(why) {
    clearTimeout(autoT);
    if (!card) return;
    const n = showing; showing = null;
    card.classList.add('kn-out'); ring.remove();
    const c = card; card = null; ring = null;
    setTimeout(() => c.remove(), 180);
    removeEventListener('resize', place);
    n?.onClose?.(why);
    setTimeout(pump, 400);
  }
  function render(n) {
    showing = n;
    n.anchor = n.anchor || barEl();
    card = document.createElement('div');
    card.className = 'kn-card';
    card.dataset.color = n.color || 'orange';
    card.setAttribute('role', 'status');
    card.innerHTML = `<button type="button" class="kn-x" aria-label="Close">×</button>
      <div class="kn-head"><span class="kn-ic" aria-hidden="true">${n.icon || ''}</span><div><b>${n.title}</b><p>${n.text}</p></div></div>
      ${n.buttons?.length ? `<div class="kn-btns">${n.buttons.map((b, k) => `<button type="button" class="kn-btn ${b.main ? 'kn-main' : 'kn-ghost'}" data-k="${k}">${esc(b.label)}</button>`).join('')}</div>` : ''}`;
    ring = document.createElement('div');
    ring.className = 'kn-ring'; ring.dataset.color = card.dataset.color;
    document.body.append(ring, card);
    card.addEventListener('click', e => {
      e.stopPropagation();
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('kn-x')) return close('x');
      const act = n.buttons[+b.dataset.k];
      close('button');
      act?.run?.();
    });
    addEventListener('resize', place);
    place();
    if (n.sound) window.knoxSound?.play?.(n.sound);
    if (n.timeout) autoT = setTimeout(() => close('timeout'), n.timeout);
    // Something opened over the page (the board game, badges, a pop-up): wait until it's closed.
    clearInterval(watchT); watchT = setInterval(() => { if (!showing) return clearInterval(watchT); if (busy()) hold(true); }, 250);
  }
  // A guide is starting: put the open card back in line until it's done.
  function hold(keep) { if (!showing) return; const n = showing; if (!n.now || keep) { n.sound = null; queue.unshift(n); } close('hold'); }
  let pumpT = 0;
  function pump() {
    clearTimeout(pumpT);
    if (showing || !queue.length) return;
    if (busy()) { pumpT = setTimeout(pump, 1500); return; }
    const n = queue.shift();
    if (n.stillGood && !n.stillGood()) return pump();
    render(n);
  }
  function notify(n) {
    if (n.id && (showing?.id === n.id || queue.some(q => q.id === n.id))) return;
    if (n.now) { if (showing) close('replaced'); queue.unshift(n); } else queue.push(n);
    pump();
  }

  // ── The notifications ─────────────────────────────────────────────────────
  const useBoost = () => window.knoxBarAction?.('boost');
  const useRush = () => window.knoxBarAction?.('rush');
  const openBar = () => window.openUsageInfo?.();
  function lowNote(b, test) {
    const btns = [];
    if (b.boosts > 0) btns.push({ label: 'Use a Boost', main: true, run: test ? null : useBoost });
    else if (b.rush > 0) btns.push({ label: 'Start a Rush Hour', main: true, run: test ? null : useRush });
    else btns.push({ label: 'Invite a friend', main: true, run: () => share() });
    btns.push({ label: 'Got it' });
    return { id: 'low', color: 'orange', icon: ki('coin'), title: `Your study bar is at ${b.pct}%`,
      text: (b.resetsAt ? `It’s full again at <b>${time(b.resetsAt)}</b> (in ${left(b.resetsAt)}). ` : '') + (b.boosts > 0 ? `Need more now? A Boost fills it right away. You have ${b.boosts}.` : b.rush > 0 ? 'Need more now? Start a Rush Hour: for one hour nothing uses your bar.' : 'Anything you have left still goes through. Want more? Invite a friend for a free Rush Hour.'),
      buttons: btns, now: !!test };
  }
  function emptyNote(b, test) {
    const btns = [];
    if (b.boosts > 0) btns.push({ label: 'Use a Boost', main: true, run: test ? null : useBoost });
    if (b.rush > 0) btns.push({ label: 'Start a Rush Hour', main: !btns.length, run: test ? null : useRush });
    if (!btns.length) btns.push({ label: 'Invite a friend', main: true, run: () => share() });
    btns.push({ label: btns.length > 1 ? 'Not now' : 'Got it' });
    const saved = [b.boosts > 0 && `<b>${b.boosts} Boost${b.boosts === 1 ? '' : 's'}</b>`, b.rush > 0 && `<b>${b.rush} Rush Hour${b.rush === 1 ? '' : 's'}</b>`].filter(Boolean).join(' and ');
    return { id: 'empty', color: 'red', icon: ki('clock'), title: 'Your study bar is empty',
      text: `It’s full again at <b>${time(b.resetsAt || Date.now() + 5 * 3600e3)}</b>. ` + (saved ? `You have ${saved} saved, so you can keep going right now.`
        : 'No Boosts or Rush Hours saved yet. Invite a friend: when they join Knox, you get a free Rush Hour (and they get a Boost).'),
      buttons: btns.slice(0, 3), now: !!test };
  }
  function boostNote(b, test) {
    return { id: 'boosts', color: 'pink', icon: ki('boost'), title: 'Your weekly Boosts are ready!', sound: 'reward',
      text: `It’s a new week. You have <b>${b.boosts} Boost${b.boosts === 1 ? '' : 's'}</b> saved (up to ${b.boostsMax || 4}). Use one any time to fill your whole bar.`,
      buttons: [{ label: 'See my bar', main: true, run: test ? null : openBar }, { label: 'Nice!' }], now: !!test };
  }
  function rushNote(b, test) {
    return { id: 'rush', color: 'yellow', icon: ki('alarm'), title: 'You earned a Rush Hour! ⏰', sound: 'reward',
      text: `Start it when you have a lot to do: for one hour nothing uses your bar, photos included. You have <b>${b.rush}</b> saved (up to ${b.rushMax || 3}).`,
      buttons: [{ label: 'Start it now', main: true, run: test ? null : useRush }, { label: 'Save it' }], now: !!test };
  }
  function rushEndNote(b, test) {
    return { id: 'rushEnd', color: 'yellow', icon: ki('alarm'), title: `${b.rushUntil ? left(b.rushUntil) : '5 min'} left in your Rush Hour`,
      text: 'Anything you ask before it ends is still free. After that, questions use your bar again.', buttons: [{ label: 'Got it' }], timeout: 12000, now: !!test,
      stillGood: test ? null : () => (myBar()?.rushUntil || 0) > Date.now() };
  }

  // Watch the bar (app.html sends "knox-bar" every time it paints it).
  let rushEndT = 0, lastUid = null;
  function check(b) {
    if (!b || !live() || !window.currentUser) return;
    if (lastUid !== uid()) { lastUid = uid(); queue = []; }
    const rushing = b.rushUntil > Date.now();
    // Rush Hours: a higher count than last time = one was just earned.
    const seenRush = get('knoxJanRush');
    if (seenRush !== null && b.rush > +seenRush) notify(rushNote(b));
    put('knoxJanRush', b.rush);
    // New week: Monday's Boosts (the January guide covers the first week).
    const wk = weekKey(), seenWk = get('knoxJanBoostWeek');
    if (seenWk && seenWk !== wk && b.boosts > 0) notify(boostNote(b));
    put('knoxJanBoostWeek', wk);
    // Rush Hour ending: a nudge 5 minutes before.
    clearTimeout(rushEndT);
    if (rushing && get('knoxJanRushEnd') !== String(b.rushUntil)) {
      const at = b.rushUntil - 5 * 60e3 - Date.now();
      if (at < 15 * 60e3) rushEndT = setTimeout(() => { put('knoxJanRushEnd', b.rushUntil); notify(rushEndNote(myBar() || b)); }, Math.max(0, at));
    }
    if (rushing) return;
    // Empty: once per refill window. Running low: once a week.
    if (b.left <= 0 && b.resetsAt && get('knoxJanEmpty') !== String(b.resetsAt)) { put('knoxJanEmpty', b.resetsAt); notify(emptyNote(b)); }
    else if (b.left > 0 && b.pct <= (b.tier === 'plus' ? 15 : 25) && get('knoxJanLow') !== wk) { put('knoxJanLow', wk); notify(lowNote(b)); }
  }
  addEventListener('knox-bar', e => check(e.detail));
  addEventListener('knox-auth-changed', () => { queue = []; if (showing) close('auth'); });

  // ── The cost hint on an attached photo or file ────────────────────────────
  const hintOn = () => { try { return localStorage.getItem('knoxCostHint') !== 'off'; } catch (e) { return true; } };
  window.knoxCostHintOn = hintOn;
  function hintText() {
    const b = myBar();
    const photos = (window._appImage ? 1 : 0) + (window._appPages?.length || 0), doc = !!window._appDoc;
    if (!b || !hintOn() || (!photos && !doc)) return null;
    if (window._learnModeActive && window._learnSessionId) return { t: 'Free inside this Learn lesson', free: true };
    if (b.rushUntil > Date.now()) return { t: 'Free · your Rush Hour is on', free: true };
    const plus = b.tier === 'plus';
    const range = photos > 1 ? (plus ? '2–3%' : '10–15%') : photos ? (plus ? '1–2%' : '6–9%') : (plus ? '1–2%' : '6–12%');
    if (b.left <= 0) return { t: `Your bar is empty · ` + (b.boosts > 0 ? `use a Boost to keep going (you have ${b.boosts})` : b.rush > 0 ? 'start a Rush Hour to keep going' : `full again at ${time(b.resetsAt || Date.now())}`), low: true };
    // On the last few %: only that it still goes through (any bar left is enough).
    if (b.pct < parseInt(range, 10)) return { t: `You have ${Math.max(1, b.pct)}% left · this still goes through`, low: true };
    return { t: `Uses about ${range} of your study bar` };
  }
  function paintHint() {
    const pill = document.getElementById('appImagePill'), box = pill?.querySelector('.lesson-file-details');
    if (!box) return;
    let el = document.getElementById('appBarCost');
    const h = pill.style.display !== 'none' && !pill.classList.contains('is-reading') ? hintText() : null;
    if (!h) { if (el && !el.hidden) el.hidden = true; return; }
    if (!el) { el = document.createElement('small'); el.id = 'appBarCost'; el.className = 'bar-cost'; box.append(el); }
    // Only touch it when the words change (the pill is watched for changes).
    const key = `${h.free ? 1 : 0}${h.low ? 1 : 0}${h.t}`;
    if (el.dataset.k !== key) {
      el.dataset.k = key;
      el.innerHTML = `${ki(h.free ? 'alarm' : 'coin')}<span>${esc(h.t)}</span>`;
      el.className = 'bar-cost' + (h.free ? ' free' : '') + (h.low ? ' low' : '');
    }
    if (el.hidden) el.hidden = false;
  }
  function watchPill() {
    const pill = document.getElementById('appImagePill');
    if (!pill) return setTimeout(watchPill, 500);
    // Repaint when the attachment changes; our own hint changing doesn't count.
    new MutationObserver(list => { if (list.some(m => !m.target.closest?.('#appBarCost') && m.target.id !== 'appBarCost' && !(m.target.parentElement?.closest?.('#appBarCost')))) paintHint(); })
      .observe(pill, { attributes: true, attributeFilter: ['style', 'class'], childList: true, subtree: true, characterData: true });
    paintHint();
  }
  addEventListener('knox-bar', paintHint);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchPill); else watchPill();

  // ── Invite friends (api/_invite.js) ───────────────────────────────────────
  // A link like knoxknowsapp.com/?invite=CODE. The code is kept until the new
  // account is signed in, then claimed. When the friend gets their first answer,
  // the inviter gets a Rush Hour and the friend a Boost (up to 5 friends a month).
  const INV = 'knoxInvite';
  try { const c = new URLSearchParams(location.search).get('invite'); if (/^[A-Za-z0-9]{8}$/.test(c || '')) localStorage.setItem(INV, c); } catch (e) {}
  let invInfo = null, invWho = null, invLoading = null;
  async function invApi(method, body, make) {
    const u = window.currentUser; if (!u) throw new Error('Sign in first.');
    const r = await fetch('/api/me?route=invite' + (make ? '&make=1' : ''), { method,
      headers: { Authorization: 'Bearer ' + await u.getIdToken(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'That didn’t go through. Try again.'), d, { status: r.status });
    return d;
  }
  async function invite(make, refresh = false) {
    const who = uid();
    if (invWho !== who) { invInfo = null; invLoading = null; invWho = who; }
    if (!refresh && invInfo && (invInfo.code || !make)) return invInfo;
    if (invLoading) {
      const data = await invLoading;
      if (who !== uid()) throw new Error('Account changed.');
      if (!make || data.code) return data;
    }
    const pending = invApi('GET', null, make);
    invLoading = pending;
    try {
      const d = await pending;
      if (who !== uid()) throw new Error('Account changed.');
      invInfo = d; paintInvite(); return d;
    } finally { if (invLoading === pending) invLoading = null; }
  }
  function toast(msg) {
    let el = document.getElementById('ubToast');
    if (!el) { el = document.createElement('div'); el.id = 'ubToast'; el.className = 'ub-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('show');
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 3800);
  }
  async function share(btn) {
    const old = btn?.innerHTML;
    try {
      if (btn) btn.disabled = true;
      const owner = uid(), d = await invite(true);
      if (uid() !== owner || !/^[A-Za-z0-9]{8}$/.test(d.code || '')) throw new Error('Couldn’t get an invite link. Try again.');
      const url = `${location.origin}/?invite=${d.code}`;
      const text = 'I use Knox Knows for homework help. Join with my link and you get a free Boost!';
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: 'Knox Knows', text, url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
      await navigator.clipboard.writeText(url);
      if (btn) { btn.textContent = 'Link copied! Send it to a friend'; setTimeout(() => { btn.innerHTML = old; }, 2800); }
      else toast('Your invite link is copied. Send it to a friend!');
    } catch (e) { toast(e.message || 'Couldn’t copy your link. Try again.'); }
    finally { if (btn) btn.disabled = false; }
  }
  function paintInvite() {
    const el = document.getElementById('ubInviteCount'); if (!el || !invInfo) return;
    el.textContent = invInfo.count >= invInfo.max ? `${invInfo.max} of ${invInfo.max} this month 🎉` : `${invInfo.count} of ${invInfo.max} this month`;
  }
  // The inviter: a friend joined since last time (their Rush Hour came with it).
  function friendJoinedNote(n = 1, test) {
    return { id: 'friend', color: 'pink', icon: ki('gift'), sound: 'reward', now: !!test,
      title: n > 1 ? `${n} friends joined Knox with your invite! 🎉` : 'A friend joined Knox with your invite! 🎉',
      text: `You earned ${n > 1 ? `${n} Rush Hours` : 'a <b>Rush Hour</b>'}: an hour where nothing uses your bar. Invite more friends for more (up to 5 a month).`,
      buttons: [{ label: 'Start it now', main: true, run: test ? null : useRush }, { label: 'Save it' }] };
  }
  function invitedNote(test) {
    return { id: 'invited', color: 'pink', icon: ki('gift'), sound: 'reward', now: !!test, title: 'You joined with a friend’s invite! 🎁',
      text: 'Ask Knox your first question and you get a <b>free Boost</b>, and your friend can earn a Rush Hour (up to five friends a month).', buttons: [{ label: 'Nice!', main: true }] };
  }
  function welcomeBonusNote(test) {
    return { id: 'bonus', color: 'pink', icon: ki('boost'), sound: 'reward', now: !!test, title: 'Your welcome Boost is here! 🚀',
      text: 'Thanks for joining with a friend’s invite. A Boost fills your whole study bar any time.', buttons: [{ label: 'See my bar', main: true, run: test ? null : openBar }, { label: 'Nice!' }] };
  }
  async function claimInvite() {
    let code = null; try { code = localStorage.getItem(INV); } catch (e) {}
    if (!code || !window.currentUser || !live()) return;
    const claimant = uid();
    try {
      const d = await invApi('POST', { code });
      if (claimant !== uid()) return;
      try { if (localStorage.getItem(INV) === code) localStorage.removeItem(INV); } catch (e) {}
      if (d.ok && !d.already) notify(invitedNote());
    } catch (e) { if (claimant === uid() && [400, 404, 409].includes(e.status)) try { if (localStorage.getItem(INV) === code) localStorage.removeItem(INV); } catch (x) {} } // an answer (not a network blip): done with it
  }
  async function checkFriends() {
    if (!window.currentUser || !live() || !myBar()) return;
    try {
      const d = await invite(false, true), seen = get('knoxJanInvAwarded');
      if (seen !== null && d.awarded > +seen) {
        queue = queue.filter(q => q.id !== 'rush'); if (showing?.id === 'rush') close('replaced');
        notify(friendJoinedNote(d.awarded - +seen));
      }
      put('knoxJanInvAwarded', d.awarded);
    } catch (e) {}
  }
  addEventListener('knox-auth-changed', () => setTimeout(() => { claimInvite(); checkFriends(); }, 1200));
  window.knoxInvite = { share, paint: () => { paintInvite(); if (window.currentUser && live()) invite(false).catch(() => {}); }, welcomeBonus: () => notify(welcomeBonusNote()) };

  // ── The owner's test buttons (profile menu → View as box) ─────────────────
  const sample = () => myBar() || { uid: uid(), tier: 'free', pct: 22, left: 22, boosts: 2, boostsMax: 4, rush: 1, rushMax: 3, rushUntil: 0, resetsAt: Date.now() + 2 * 3600e3 + 10 * 60e3 };
  const TESTS = [
    ['guide', 'January guide', () => window.knoxTour?.january()],
    ['bar', 'Study bar guide', () => window.knoxTour?.barGuide()],
    ['low', 'Bar running low', () => { const b = sample(); notify(lowNote({ ...b, pct: Math.min(b.pct, 22), left: Math.max(1, Math.min(b.left ?? 22, 22)) }, true)); }],
    ['empty', 'Bar empty', () => { const b = sample(); notify(emptyNote({ ...b, pct: 0, left: 0, boosts: Math.max(1, b.boosts || 0), rush: Math.max(1, b.rush || 0), resetsAt: b.resetsAt || Date.now() + 3 * 3600e3 }, true)); }],
    ['emptyNone', 'Empty, none saved', () => { const b = sample(); notify(emptyNote({ ...b, pct: 0, left: 0, boosts: 0, rush: 0, resetsAt: b.resetsAt || Date.now() + 3 * 3600e3 }, true)); }],
    ['boosts', 'New Boosts', () => notify(boostNote(sample(), true))],
    ['rush', 'Rush Hour earned', () => { const b = sample(); notify(rushNote({ ...b, rush: Math.max(1, b.rush) }, true)); }],
    ['rushEnd', 'Rush Hour ending', () => notify(rushEndNote({ ...sample(), rushUntil: Date.now() + 5 * 60e3 }, true))],
    ['friend', 'Friend joined', () => notify(friendJoinedNote(1, true))],
    ['invited', 'Joined by invite', () => notify(invitedNote(true))],
    ['bonus', 'Welcome Boost', () => notify(welcomeBonusNote(true))],
    ['tour', 'New-account tour', () => window.knoxTour?.start()],
  ];
  function buildTests() {
    const box = document.getElementById('ddViewAs');
    if (!box || document.getElementById('ddJanTests')) return;
    const wrap = document.createElement('div');
    wrap.id = 'ddJanTests'; wrap.className = 'dd-jan-tests';
    wrap.innerHTML = `<div class="dd-viewas-title">❄️ January tests <span>only you see this</span></div>
      <div class="dd-jan-grid">${TESTS.map(([id, label]) => `<button type="button" data-jt="${id}">${label}</button>`).join('')}</div>
      <div class="dd-jan-row"><button type="button" data-jt="hint" class="dd-jan-toggle" aria-pressed="${hintOn()}"></button><button type="button" data-jt="reset">Reset pop-ups</button></div>
      <p class="dd-viewas-note" id="ddJanNote">Each one shows right away. Reset makes the real ones show again on their own.</p>`;
    box.append(wrap);
    syncTests();
  }
  function syncTests() {
    const t = document.querySelector('#ddJanTests [data-jt="hint"]'); if (!t) return;
    t.textContent = `Photo cost hint: ${hintOn() ? 'On' : 'Off'}`;
    t.setAttribute('aria-pressed', String(hintOn()));
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('#ddJanTests [data-jt]'); if (!b) return;
    e.stopPropagation();
    const id = b.dataset.jt, note = document.getElementById('ddJanNote');
    if (id === 'hint') { try { localStorage.setItem('knoxCostHint', hintOn() ? 'off' : 'on'); } catch (err) {} syncTests(); paintHint(); if (note) note.textContent = hintOn() ? 'The cost hint shows on an attached photo or file.' : 'The cost hint is off on this device.'; return; }
    if (id === 'reset') { KEYS.forEach(k => { try { localStorage.removeItem(k + '.' + uid()); } catch (err) {} }); if (note) note.textContent = 'Reset. The January guide shows next time you open Knox, and the bar notifications show again when they happen.'; return; }
    const t = TESTS.find(x => x[0] === id); if (!t) return;
    window.closeUserDropdown?.();
    setTimeout(t[2], 150);
  });
  addEventListener('knox-plan-changed', buildTests);
  addEventListener('knox-auth-changed', () => setTimeout(buildTests, 300));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', buildTests); else buildTests();

  window.knoxJanuary = { notify, close, hold, check, paintHint, tests: Object.fromEntries(TESTS.map(([id, , run]) => [id, run])) };
})();
