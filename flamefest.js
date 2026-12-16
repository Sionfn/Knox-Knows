// flamefest.js — the Flame Fest calendar (November 2026 study event).
//
// Each day a student studies in November lights a flame. Weekly goals unlock
// rewards, and lighting 20 flames in the month unlocks the grand prize. The
// server (api/flame-fest.js) keeps the flames and checks every claim; this
// file only shows them.
//
//   window.knoxFlameFest.open()   — open the calendar (streak pill, sidebar card)
//   window.knoxFlameFest.active() — true from Nov 1 until rewards close (Dec 7)
//   window.knoxFlameFest.studied() — a Flashcards review: light today's flame
//   ?flamefest=demo               — a pretend month, for trying the screen
//                                   before November (nothing is saved)
//   ?flamefest=test               — tester mode for the Knox admin account:
//                                   real rewards on your own account, any day
// Also shows a one-time "Flame Fest is on" popup during the event.
(function () {
  const START = '2026-11-01', END = '2026-11-30', CLAIM_UNTIL = '2026-12-07';
  // ?flamefest=demo turns the demo on for the rest of this visit (tab).
  let demo = new URLSearchParams(location.search).get('flamefest') === 'demo';
  const onPreview = /preview|localhost|127\.0\.0\.1/.test(location.hostname);
  // On the private preview the demo only runs while ?flamefest=demo is in the link
  // (so it can't stick around and hide the December look).
  try { if (demo) sessionStorage.setItem('knoxFlameDemo', '1'); else if (onPreview) sessionStorage.removeItem('knoxFlameDemo'); else demo = sessionStorage.getItem('knoxFlameDemo') === '1'; } catch (e) {}
  const pad = n => String(n).padStart(2, '0');
  const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // ?flamefest=test also sticks for this tab (the server checks it's the admin).
  let testMode = new URLSearchParams(location.search).get('flamefest') === 'test';
  try { if (testMode) { sessionStorage.setItem('knoxFlameTest', '1'); sessionStorage.removeItem('knoxFlameDemo'); demo = false; } else testMode = sessionStorage.getItem('knoxFlameTest') === '1'; } catch (e) {}
  // The private preview acts like early December (what students see when the
  // December update goes live): Flame Fest is over and the 🔥 opens "Your flame".
  const previewDecember = onPreview && !demo && !testMode && localDay() < '2026-12-01';
  const today = () => demo ? '2026-11-18' : previewDecember ? '2026-12-02' : localDay();
  const active = () => demo || testMode || (today() >= START && today() <= CLAIM_UNTIL);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ICONS = { w1: '✨', w2: '🛡️', w3: '💙', w4: '🪵', month: '🦅' };
  const STYLE_NAMES = { classic: '🔥 Classic', purple: '💜 Purple Flame', blue: '💙 Blue Flame', gold: '🟡 Golden Flame', slime: '🟢 Slime Flame', diamond: '💎 Diamond Flame', galaxy: '🌌 Galaxy Flame', frost: '❄️ Frost Flame', ruby: '❤️ Ruby Flame', candy: '🍬 Candy Cane Flame' };
  // In the flame picker each look shows its real flame instead of an emoji dot.
  // Rarity: how special a flame is, shown with its own color (not all orange).
  const RARITY = { classic: 'common', purple: 'rare', blue: 'rare', gold: 'epic', diamond: 'epic', slime: 'legendary', galaxy: 'legendary', frost: 'epic', ruby: 'rare', candy: 'legendary' }; // frost and ruby: the Advent Calendar // the animated ones are Legendary
  const RARITY_NAMES = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };
  const rarityOf = s => RARITY[s] || 'common';
  const STYLE_LABELS = { classic: 'Classic', purple: 'Purple Flame', blue: 'Blue Flame', gold: 'Golden Flame', slime: 'Slime Flame', diamond: 'Diamond Flame', galaxy: 'Galaxy Flame', frost: 'Frost Flame', ruby: 'Ruby Flame', candy: 'Candy Cane Flame' };
  // The Discord flame (/link): 🟢 Slime through Thu Dec 10, then the 🍬 Candy Cane
  // (api/_discord-flame.js; the preview and localhost show the Candy Cane now).
  const CANDY_START = Date.parse('2026-12-11T08:00:00Z');
  const discordFlame = () => (onPreview || Date.now() >= CANDY_START) ? 'candy' : 'slime';
  window.knoxDiscordFlame = discordFlame;
  const flameOf = look => `<span class="knox-flame"${look ? ` data-look="${look}"` : ''} aria-hidden="true">🔥</span>`;

  // ── Data ────────────────────────────────────────────────────────────────
  let state = null, loading = false, error = '';
  function demoState() {
    const days = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06', '2026-11-08', '2026-11-09', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18'];
    const rewards = [
      { id: 'w1', name: 'Spark', start: '2026-11-01', end: '2026-11-07', need: 4, label: '+10 bonus questions' },
      { id: 'w2', name: 'Kindling', start: '2026-11-08', end: '2026-11-14', need: 4, label: '🛡️ Flame Shield' },
      { id: 'w3', name: 'Blaze', start: '2026-11-15', end: '2026-11-21', need: 4, label: '+10 bonus questions + 💙 Blue Flame' },
      { id: 'w4', name: 'Bonfire', start: '2026-11-22', end: '2026-11-28', need: 3, label: '🛡️ Flame Shield' },
      { id: 'month', name: 'Phoenix', start: '2026-11-01', end: '2026-11-30', need: 20, label: '7 days of Mega Knox + 🟡 Golden Flame' },
    ].map(r => ({ ...r, flames: days.filter(d => d >= r.start && d <= r.end).length }));
    return { event: { start: START, end: END, claimUntil: CLAIM_UNTIL }, plus: false, rewards, days, shielded: ['2026-11-10'], claimed: { w1: 'demo' }, shields: 1, flameStyle: 'classic', flameStyles: ['classic', 'slime'], plusUntil: 0, megaUntil: 0, giftCode: '', demo: true };
  }
  let accountGeneration = 0;
  const staleAccount = () => Object.assign(new Error('Account changed.'), { name: 'AbortError' });
  async function api(method, body) {
    const user = window.currentUser;
    if (!user?.getIdToken) throw new Error(active() ? 'Sign in to join Flame Fest.' : 'Sign in to see your flame.');
    const generation = accountGeneration;
    try {
    const token = await user.getIdToken();
    if (generation !== accountGeneration || window.currentUser?.uid !== user.uid) throw staleAccount();
    const r = await fetch('/api/flame-fest', {
      method, headers: { 'Authorization': 'Bearer ' + token, ...(testMode && !demo ? { 'X-Knox-Flame-Test': '1' } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000),
    });
    const data = await r.json().catch(() => ({}));
    if (generation !== accountGeneration || window.currentUser?.uid !== user.uid) throw staleAccount();
    if (!r.ok) throw new Error(data.error || 'Knox is busy right now. Please try again.');
    return data;
    } catch (error) {
      if (generation !== accountGeneration || window.currentUser?.uid !== user.uid) throw staleAccount();
      throw error;
    }
  }
  // The last Flames data for this account, kept on this device (user, Dec 9: "make it smooth
  // every time"): after a reload the window still opens at once with it, then refreshes quietly.
  const SAVE_KEY = 'knoxFlames.v1';
  const savedFlames = () => { if (demo || testMode) return null; try { const c = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); return c && c.uid === window.currentUser?.uid && c.host === location.hostname && c.state ? c.state : null; } catch (e) { return null; } };
  const saveFlames = () => { if (demo || testMode || !state || !window.currentUser) return; try { localStorage.setItem(SAVE_KEY, JSON.stringify({ uid: window.currentUser.uid, host: location.hostname, state })); } catch (e) {} };
  async function load() {
    if (demo) { state = state || demoState(); return; }
    const generation = accountGeneration, quiet = quietLoad; quietLoad = false;
    loading = true; error = ''; if (!quiet) render();
    try { const saved = await api('GET'); if (generation === accountGeneration) { state = saved; saveFlames(); } }
    catch (e) { if (generation === accountGeneration && e.name !== 'AbortError') error = e.message; }
    if (generation === accountGeneration) loading = false;
  }  // A background refresh: no redraw while it loads (a redraw restarts the animated flames).
  let quietLoad = false;
  const loadQuietly = () => { quietLoad = true; return load(); };


  // ── Calendar ────────────────────────────────────────────────────────────
  let wrap = null, lastFocus = null;
  function dayCell(n) {
    const key = `2026-11-${pad(n)}`, t = today();
    const lit = state.days.includes(key), shielded = state.shielded.includes(key);
    const cls = lit ? 'lit' : shielded ? 'shielded' : key < t ? 'missed' : key === t ? 'today' : 'future';
    const label = `November ${n}: ${lit ? 'flame lit' : shielded ? 'saved by a Flame Shield' : key < t ? 'no flame' : key === t ? 'today — study to light it' : 'coming up'}`;
    return `<div class="ff-day ${cls}${key === t ? ' is-today' : ''}" role="gridcell" aria-label="${label}"><span class="ff-num">${n}</span><span class="ff-mark" aria-hidden="true">${lit ? '🔥' : shielded ? '🛡️' : ''}</span></div>`;
  }
  // A prize's flame shows as that flame (the same look the streak would wear),
  // not as an emoji: "💎 Diamond Flame" → the Diamond Flame itself.
  const FLAME_EMOJI = { '💜': 'purple', '💙': 'blue', '🟡': 'gold', '💎': 'diamond', '🟢': 'slime', '🌌': 'galaxy', '❄️': 'frost', '❤️': 'ruby', '🍬': 'candy' };
  const giftHtml = label => esc(label).replace(/(💜|💙|🟡|💎|🟢)\s*((?:Purple|Blue|Golden|Diamond|Slime) Flame)/gu, (_, e, name) => flameOf(FLAME_EMOJI[e]) + ' ' + name);
  function rewardRow(r) {
    const claimed = !!state.claimed[r.id], ready = r.flames >= r.need;
    const t = today(), over = r.id !== 'month' && t > r.end && !ready;
    const pct = Math.min(100, Math.round(r.flames / r.need * 100));
    const action = claimed ? '<span class="ff-claimed">✓ Claimed</span>'
      : ready ? `<button type="button" class="ff-claim" data-claim="${r.id}">Claim</button>`
      : over ? '<span class="ff-missed-tag">Missed</span>'
      : `<span class="ff-left">${r.need - r.flames} to go</span>`;
    const when = r.id === 'month' ? 'Light 20 flames in November' : `${r.id === 'w4' ? 'Thanksgiving week · ' : ''}Nov ${Number(r.start.slice(8))}–${Number(r.end.slice(8))} · ${r.need} flames`;
    return `<div class="ff-reward${r.id === 'month' ? ' grand' : ''}${claimed ? ' is-claimed' : ready ? ' is-ready' : ''}">
      <span class="ff-reward-icon" aria-hidden="true">${ICONS[r.id]}</span>
      <div class="ff-reward-body"><b>${esc(r.name)}${r.id === 'month' ? ' · Grand prize' : ''}</b><span class="ff-reward-gift">${giftHtml(r.label)}</span>
        <span class="ff-reward-when">${when}</span>
        <div class="ff-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${r.need}" aria-valuenow="${Math.min(r.flames, r.need)}" aria-label="${esc(r.name)} progress"><span style="width:${pct}%"></span></div></div>
      <div class="ff-reward-action"><span class="ff-count">${Math.min(r.flames, r.need)}/${r.need}</span>${action}</div>
    </div>`;
  }
  function html() {
    // Until the calendar arrives: the same boxed loading card as the app.
    if (loading && !state) return '<div class="ff-loading" role="status"><img class="ff-loading-logo" src="/knox-logo-square.jpg?v=fox3" alt=""><b>' + (active() ? 'Flame Fest' : 'Your flame') + '</b><span class="ff-loading-spinner" aria-hidden="true"></span><span>Lighting your calendar…</span></div>';
    if (error && !state) return `<div class="ff-loading" role="status"><img class="ff-loading-logo" src="/knox-logo-square.jpg?v=fox3" alt=""><b>${active() ? 'Flame Fest' : 'Your flame'}</b><span>${esc(error)}</span><button type="button" class="ff-claim" data-retry>Try again</button></div>`;
    const t = today(), lit = state.days.length;
    const before = t < START, after = t > END;
    const daysLeft = Math.round((Date.parse(START) - Date.parse(t)) / 86400000);
    const sub = before ? `Starts November 1 — ${daysLeft} day${daysLeft === 1 ? '' : 's'} to go. Study each day in November to light your calendar.`
      : after ? `Flame Fest is over — you lit ${lit} flame${lit === 1 ? '' : 's'}! Claim any rewards you earned by December 7.`
      : 'Study any day this month to light its flame. Hit each week’s goal for a reward — and light 20 flames for the grand prize.';
    let grid = '';
    for (const d of ['S', 'M', 'T', 'W', 'T', 'F', 'S']) grid += `<div class="ff-dow" aria-hidden="true">${d}</div>`;
    for (let n = 1; n <= 30; n++) grid += dayCell(n); // Nov 1, 2026 is a Sunday
    const giftUrl = state.giftCode ? `${location.origin}/redeem?code=${state.giftCode}` : '';
    const gift = giftUrl ? `<div class="ff-gift"><b>🎁 Your Mega Knox week to give</b><span>Send this link to a friend who doesn’t have Mega Knox — they get 7 days free. It works once.</span><div class="ff-gift-row"><input class="ff-gift-link" value="${esc(giftUrl)}" readonly aria-label="Your gift link"><button type="button" class="ff-copy" data-copy="${esc(giftUrl)}">Copy link</button></div></div>` : '';
    const plus = state.megaUntil > Date.now() ? `<div class="ff-note">💎 Your free Mega Knox week runs until ${new Date(state.megaUntil).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.</div>` : '';
    const picker = state.flameStyles.length > 1 ? `<div class="ff-styles">${state.flameStyles.map(s => `<button type="button" class="ff-style ff-r-${rarityOf(s)}${s === state.flameStyle ? ' on' : ''}" data-style="${s}" aria-pressed="${s === state.flameStyle}" aria-label="${STYLE_LABELS[s]} (${RARITY_NAMES[rarityOf(s)]})">${flameOf(s)}<span class="ff-style-name">${STYLE_LABELS[s]}<small class="ff-rarity">${RARITY_NAMES[rarityOf(s)]}</small></span></button>`).join('')}</div>` : '';
    // December on: the event is over, so the 🔥 opens "Your flame" (all year).
    // (?flamehome=1 shows it early, e.g. with ?flamefest=demo on the preview.)
    if ((after && !testMode && !demo) || /[?&]flamehome=1/.test(location.search)) return flameHome({ gift, plus, picker });
    return `<div class="ff-head">
        <span class="ff-badge">🔥 November event${state.tier === 'mega' ? ' · 💎 Mega Knox rewards' : state.plus ? ' · ⚡ Knox Plus rewards' : ''}${state.demo ? ' · demo' : ''}</span>
        <h2 id="ffTitle">Flame <span>Fest</span></h2>
        <p>${sub}</p>
        <div class="ff-stats"><div><b>${lit}</b><span>flames lit</span></div><div><b>${state.shields}</b><span>🛡️ shield${state.shields === 1 ? '' : 's'}</span></div><div><b>${Math.max(0, 20 - lit)}</b><span>to grand prize</span></div></div>
      </div>
      ${myFlame(picker)}
      ${plus}${gift}
      <div class="ff-cal" role="grid" aria-label="November 2026">${grid}</div>
      <div class="ff-legend" aria-hidden="true"><span><i class="ff-legend-ic">🔥</i>studied</span><span><i class="ff-legend-ic">🛡️</i>saved by a shield</span><span><i class="ff-legend-today"></i>today</span></div>
      <h3 class="ff-h3">Rewards</h3>
      <div class="ff-rewards">${state.rewards.map(rewardRow).join('')}</div>
      ${state.tester && testMode ? testerPanel() : testMode && !demo ? testerOff() : ''}
      <p class="ff-fine">A flame lights when you study with Knox that day — Ask Knox, Learn or a Flashcards review. 🛡️ Flame Shields save your streak if you miss a day — they’re used automatically. Bonus questions add to your free questions.</p>`;
  }
  // "Your flame" (after Flame Fest, all year): the streak, Flame Shields and the
  // flame looks you've earned; until Dec 7 any Flame Fest rewards left to claim
  // show. Flames only: the Advent Calendar has its own button beside the 🔥.
  function flameHome({ gift, plus, picker }) {
    const t = today(), streak = Number(document.getElementById('streakCount')?.textContent) || 0;
    const claimable = t <= CLAIM_UNTIL ? state.rewards.filter(r => !state.claimed[r.id] && r.flames >= r.need) : [];
    return `<div class="ff-head">
        <span class="ff-badge">🔥 Your streak</span>
        <h2 id="ffTitle">Your <span>flame</span></h2>
        <p>${streak ? `You’re on a ${streak}-day streak. Study with Knox each day to keep it lit!` : 'Study with Knox today to light your streak flame.'}</p>
        <div class="ff-stats"><div><b>${streak}</b><span>day streak</span></div><div><b>${state.shields}</b><span>🛡️ shield${state.shields === 1 ? '' : 's'}</span></div><div><b>${state.flameStyles.length}</b><span>flame look${state.flameStyles.length === 1 ? '' : 's'}</span></div></div>
      </div>
      ${myFlame(picker, true)}${plus}${gift}
      ${claimable.length ? `<h3 class="ff-h3">Flame Fest rewards to claim · until December 7</h3><div class="ff-rewards">${claimable.map(rewardRow).join('')}</div>` : ''}
      <p class="ff-fine">A day counts when you study with Knox: Ask Knox, Learn or a Flashcards review. 🛡️ Flame Shields save your streak if you miss a day; they’re used automatically.</p>`;
  }
  // The flame you're using, big, so you can really see it (and pick another).
  function myFlame(picker, home) {
    const tip = state.flameStyles.length > 1 ? '' : `<span class="ff-myflame-tip">${home ? 'Earn new flames in Knox events' : 'Earn new flames from the rewards below'} — or link your Discord with /link for the ${STYLE_NAMES[discordFlame()]}.</span>`;
    return `<div class="ff-myflame"><span class="knox-flame ff-myflame-icon" aria-hidden="true">🔥</span><div class="ff-myflame-copy"><span class="ff-myflame-label">Your flame</span><b>${STYLE_LABELS[state.flameStyle] || STYLE_LABELS.classic}</b>${tip}${picker}</div></div>`;
  }
  function testerPanel() {
    return `<div class="ff-tester"><b>🧪 Tester mode</b><span>Real rewards on your own account, so you can try everything before November. Only your admin account sees this.</span>
      <div class="ff-tester-row">
        <button type="button" class="ff-claim" data-test="fill">🔥 Light every flame</button>
        <button type="button" class="ff-pop-later" data-test="miss"${state.shields ? '' : ' disabled title="Claim a reward with a Flame Shield first"'}>🛡️ Miss a day</button>
        <button type="button" class="ff-pop-later" data-test="slime"${(state.flameStyles || []).includes('slime') ? ' disabled title="You already have the Slime Flame"' : ''}>${flameOf('slime')} Slime Flame</button>
        <button type="button" class="ff-pop-later" data-test="candy"${(state.flameStyles || []).includes('candy') ? ' disabled title="You already have the Candy Cane Flame"' : ''}>${flameOf('candy')} Candy Cane</button>
        <button type="button" class="ff-pop-later" data-test="reset">↺ Reset</button>
      </div>
      <span class="ff-tester-tip">Miss a day pretends you skipped yesterday — ask Knox anything and watch a shield save your streak.</span></div>`;
  }
  function testerOff() {
    return `<div class="ff-tester ff-tester-off"><b>🧪 Tester mode is off</b><span>${state.testerReady === false
      ? 'This version of the site has no admin account set up (ADMIN_UID), so the tester buttons can’t turn on here.'
      : 'Tester mode only works on the Knox admin account — the one that can open the admin page. Sign in with that account and try again.'}</span></div>`;
  }
  async function runTest(kind, btn) {
    if (kind === 'reset' && !confirm('Reset your Flame Fest? Flames, claims, shields, flame colours and the Flame Fest Mega Knox week are cleared.')) return;
    btn.disabled = true;
    try {
      state = await api('POST', { test: kind, localDay: localDay() });
      render(); applyFlameStyle(state.flameStyle);
      window.knoxRefreshPlan?.(); window.loadStreak?.(window.currentUser?.uid);
      toast(kind === 'fill' ? '🔥 Every flame is lit — claim your rewards!'
        : kind === 'miss' ? '🛡️ Yesterday is now “missed”. Ask Knox something to use a shield.'
        : kind === 'slime' ? 'Slime Flame unlocked and on — like linking Discord.'
        : kind === 'candy' ? 'Candy Cane Flame unlocked and on — like linking Discord from Dec 11.'
        : '↺ Flame Fest reset.');
    } catch (e) { if (e.name === 'AbortError') return; btn.disabled = false; toast(e.message); }
  }
  function render() {
    if (!wrap) return;
    wrap.querySelector('.ff-card').classList.toggle('ff-card-loading', !state);
    wrap.querySelector('.ff-body').innerHTML = html();
    if (state) { applyFlameStyle(state.flameStyle); saveFlames(); } // a claim or a new look is kept too
  }
  async function claim(id, btn) {
    btn.disabled = true; btn.textContent = 'Claiming…';
    try {
      if (demo) {
        // The demo hands out flame colors too, so the color picker can be tried.
        state.claimed[id] = 'demo';
        const won = { w3: 'blue', month: 'gold' }[id];
        if (won && !state.flameStyles.includes(won)) { state.flameStyles.push(won); state.flameStyle = won; }
      } else state = await api('POST', { claim: id });
      const r = state.rewards.find(x => x.id === id);
      render();
      celebrate(r);
      applyFlameStyle(state.flameStyle);
      if (!demo) { window.knoxRefreshPlan?.(); window.loadStreak?.(window.currentUser?.uid); }
    } catch (e) { if (e.name === 'AbortError') return; btn.disabled = false; btn.textContent = 'Claim'; toast(e.message); }
  }
  // The new flame shows at once and saves in the background; if saving fails it
  // switches back. Quick taps: only the last one's answer counts.
  let styleSeq = 0;
  async function pickStyle(style) {
    if (!state || state.flameStyle === style) return;
    const before = state.flameStyle, seq = ++styleSeq;
    // Update just the buttons and your flame in place (no full redraw), so
    // picking feels instant and the animated flames don't restart.
    const show = look => {
      if (wrap) {
        wrap.querySelectorAll('.ff-style').forEach(b => { const on = b.dataset.style === look; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
        const name = wrap.querySelector('.ff-myflame-copy > b'); if (name) name.textContent = STYLE_LABELS[look] || STYLE_LABELS.classic;
      }
      applyFlameStyle(look);
    };
    state.flameStyle = style; show(style);
    if (demo) return;
    try {
      const saved = await api('POST', { style });
      if (seq === styleSeq) { state = saved; if (state.flameStyle !== style) show(state.flameStyle); }
    } catch (e) {
      if (seq !== styleSeq || e.name === 'AbortError') return;
      state.flameStyle = before; show(before); toast(e.message);
    }
  }
  function celebrate(r) {
    window.knoxSound?.play('reward');
    const box = wrap?.querySelector('.ff-card');
    if (!box) return;
    const burst = document.createElement('div');
    burst.className = 'ff-burst';
    burst.setAttribute('aria-hidden', 'true');
    burst.innerHTML = Array.from({ length: 14 }, (_, k) => `<span style="--a:${k * 360 / 14}deg;--d:${80 + (k % 3) * 30}px">${k % 2 ? '🔥' : '✨'}</span>`).join('');
    box.append(burst);
    setTimeout(() => burst.remove(), 1200);
    toast(`${ICONS[r.id]} ${r.name} unlocked: ${r.label}!`);
  }
  function toast(msg) {
    const el = wrap?.querySelector('.ff-toast');
    if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 3800);
  }

  function close() {
    if (!wrap) return;
    wrap.remove(); wrap = null;
    document.removeEventListener('keydown', onKey, true);
    lastFocus?.focus?.({ preventScroll: true });
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab' && wrap) {
      const f = [...wrap.querySelectorAll('button:not([disabled])')];
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  }
  let opening = false;
  async function open() {
    if (!window.currentUser && !demo) { window.openAuthModal?.(); return; }
    if (wrap || opening) return;
    // No loading screen: Flame Fest opens once its data is here (usually already
    // loaded in the background after sign-in).
    if (!state && !demo) { opening = true; try { await load(); } catch {} opening = false; if (wrap) return; }
    lastFocus = document.activeElement;
    wrap = document.createElement('div');
    wrap.className = 'ff-modal';
    wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'ffTitle');
    wrap.innerHTML = '<div class="ff-card"><button type="button" class="ff-x" aria-label="Close">×</button><div class="ff-body"></div><div class="ff-toast" role="status"></div></div>';
    // The ✕ closes on the first touch (no waiting for a click iOS may hold back).
    wrap.addEventListener('pointerup', e => { if (e.target.closest('.ff-x')) { e.preventDefault(); close(); } });
    wrap.addEventListener('click', e => {
      if (e.target === wrap || e.target.closest('.ff-x')) { close(); return; }
      const c = e.target.closest('[data-claim]'); if (c) { claim(c.dataset.claim, c); return; }
      const s = e.target.closest('[data-style]'); if (s) { pickStyle(s.dataset.style); return; }
      const t = e.target.closest('[data-test]'); if (t) { runTest(t.dataset.test, t); return; }
      if (e.target.closest('[data-retry]')) { load().then(render); return; }
      const cp = e.target.closest('[data-copy]');
      if (cp) navigator.clipboard?.writeText(cp.dataset.copy).then(() => toast('Gift link copied — send it to a friend! 🎁'), () => { wrap.querySelector('.ff-gift-link')?.select(); toast('Copy the link above and send it to a friend.'); });
    });
    document.addEventListener('keydown', onKey, true);
    document.body.append(wrap);
    focusCard(wrap.querySelector('.ff-card'));
    // Saved data shows at once (refreshed quietly behind it); only the very first open waits.
    // Refresh quietly; redraw only if something changed (a redraw restarts the animated flames).
    if (!state) await load(); else if (!demo) { const was = JSON.stringify(state); loadQuietly().then(() => { if (wrap && JSON.stringify(state) !== was) render(); }); }
    render();
  }

  // ── Flame look on the streak pill (Purple / Blue / Golden / Slime / Galaxy / Frost / Ruby) ──
  // The Slime Flame is drawn (not a recolored 🔥) so it can wobble and drip
  // like slime; filters and animations on the emoji itself look broken.
  const SLIME = '<svg class="slime-flame" viewBox="0 0 24 32" aria-hidden="true"><defs><linearGradient id="slimeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C9F86E"/><stop offset=".55" stop-color="#6FD83C"/><stop offset="1" stop-color="#33A52A"/></linearGradient></defs><ellipse class="slime-drip" cx="15.2" cy="23.5" rx="1.7" ry="2.1" fill="#5BCB34" stroke="#2A8F22" stroke-width=".8"/><ellipse class="slime-drip slime-drip-2" cx="8.6" cy="22.8" rx="1.3" ry="1.6" fill="#5BCB34" stroke="#2A8F22" stroke-width=".7"/><g class="slime-body"><path d="M12.6 1C14 5.4 19.8 8.6 19.8 16.2c0 4.6-3.5 8-7.8 8s-7.8-3.4-7.8-8c0-4.3 2.2-6.9 3.6-9.8.3 2.8 1.3 4.4 2.6 5.1-.4-4 .3-7.4 2-10.5z" fill="url(#slimeFill)" stroke="#2A8F22" stroke-width="1.3" stroke-linejoin="round"/><ellipse cx="8.9" cy="16.2" rx="1.5" ry="2.7" fill="#fff" opacity=".6"/><circle cx="15.3" cy="19.4" r="1" fill="#fff" opacity=".45"/><circle cx="12.4" cy="13.2" r=".7" fill="#fff" opacity=".4"/></g></svg>';
  // 🌌 Galaxy Flame (website subscribers): a drawn flame of deep space, nebula colors
  // drifting through it, stars twinkling inside and sparks orbiting it.
  const GALAXY = '<svg class="galaxy-flame" viewBox="0 0 24 32" aria-hidden="true"><defs><linearGradient id="galaxyFill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF7AD9"/><stop offset=".45" stop-color="#8B4FFF"/><stop offset="1" stop-color="#1E2A8C"/></linearGradient><radialGradient id="galaxyCore" cx=".5" cy=".62" r=".5"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".95"/><stop offset=".35" stop-color="#7FE3FF" stop-opacity=".7"/><stop offset="1" stop-color="#7FE3FF" stop-opacity="0"/></radialGradient></defs><g class="galaxy-body"><path d="M12.6 1C14 5.4 19.8 8.6 19.8 16.2c0 4.6-3.5 8-7.8 8s-7.8-3.4-7.8-8c0-4.3 2.2-6.9 3.6-9.8.3 2.8 1.3 4.4 2.6 5.1-.4-4 .3-7.4 2-10.5z" fill="url(#galaxyFill)" stroke="#3A1C8F" stroke-width="1.2" stroke-linejoin="round"/><ellipse class="galaxy-swirl" cx="12" cy="15.6" rx="6" ry="1.7" fill="#FF7AD9" opacity=".6"/><ellipse class="galaxy-swirl g2" cx="12" cy="18.4" rx="4.8" ry="1.2" fill="#FFD36E" opacity=".45"/><ellipse class="galaxy-core" cx="12" cy="17.5" rx="4.6" ry="5.4" fill="url(#galaxyCore)"/><circle class="galaxy-star s1" cx="9.2" cy="14" r=".85" fill="#fff"/><circle class="galaxy-star s2" cx="14.6" cy="11.8" r=".6" fill="#fff"/><circle class="galaxy-star s3" cx="15.4" cy="19.6" r=".7" fill="#FFE38A"/><circle class="galaxy-star s4" cx="10.4" cy="20.4" r=".5" fill="#fff"/><path class="galaxy-star s5" d="M12.3 7.2l.45 1.05 1.05.45-1.05.45-.45 1.05-.45-1.05-1.05-.45 1.05-.45z" fill="#fff"/></g><g class="galaxy-orbit"><circle cx="21.2" cy="13" r=".9" fill="#FFE38A"/><circle cx="2.6" cy="20" r=".7" fill="#7FE3FF"/></g></svg>';
  // ❄️ Frost Flame (Advent door 7): an icy flame with snowflakes drifting down around it.
  const FROST = '<svg class="frost-flame" viewBox="0 0 24 32" aria-hidden="true"><defs><linearGradient id="frostFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".45" stop-color="#C9EBFF"/><stop offset="1" stop-color="#5DB8F0"/></linearGradient></defs><g class="frost-body"><path d="M12.6 1C14 5.4 19.8 8.6 19.8 16.2c0 4.6-3.5 8-7.8 8s-7.8-3.4-7.8-8c0-4.3 2.2-6.9 3.6-9.8.3 2.8 1.3 4.4 2.6 5.1-.4-4 .3-7.4 2-10.5z" fill="url(#frostFill)" stroke="#3A9AD9" stroke-width="1.2" stroke-linejoin="round"/><path d="M12 13.4c1.4 1.5 3 2.8 3 5.1a3 3 0 0 1-6 0c0-1.6.9-2.8 1.9-3.5.1.7.5 1.2 1 1.4.1-1.1.1-2 .1-3z" fill="#fff" opacity=".92"/><path d="M8.2 12.2l1.5 1.1M16.1 10.6l-1.2 1.3M10.6 7.4l.9 1.4" stroke="#fff" stroke-width=".8" stroke-linecap="round" opacity=".85"/></g><g class="frost-snow"><g transform="translate(3.2 6)"><g class="fs f1"><path d="M0 -1.7V1.7M-1.47 -0.85L1.47 0.85M-1.47 0.85L1.47 -0.85" stroke="#6BBEF2" stroke-width=".6" stroke-linecap="round"/><circle r=".45" fill="#fff"/></g></g><g transform="translate(21 9)"><g class="fs f2"><path d="M0 -1.4449999999999998V1.4449999999999998M-1.2495 -0.7224999999999999L1.2495 0.7224999999999999M-1.2495 0.7224999999999999L1.2495 -0.7224999999999999" stroke="#6BBEF2" stroke-width=".6" stroke-linecap="round"/><circle r=".45" fill="#fff"/></g></g><g transform="translate(19.5 3)"><g class="fs f3"><path d="M0 -1.19V1.19M-1.029 -0.595L1.029 0.595M-1.029 0.595L1.029 -0.595" stroke="#6BBEF2" stroke-width=".6" stroke-linecap="round"/><circle r=".45" fill="#fff"/></g></g><g transform="translate(4.5 15)"><g class="fs f4"><path d="M0 -1.275V1.275M-1.1025 -0.6375L1.1025 0.6375M-1.1025 0.6375L1.1025 -0.6375" stroke="#6BBEF2" stroke-width=".6" stroke-linecap="round"/><circle r=".45" fill="#fff"/></g></g></g></svg>';
  // ❤️ Ruby Flame (Advent door 17): a cut-gem flame with facets, a shine and sparkle glints.
  const RUBY = '<svg class="ruby-flame" viewBox="0 0 24 32" aria-hidden="true"><defs><linearGradient id="rubyFill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FF7385"/><stop offset=".5" stop-color="#E0182E"/><stop offset="1" stop-color="#8E0A1D"/></linearGradient></defs><g class="ruby-body"><path d="M12.6 1C14 5.4 19.8 8.6 19.8 16.2c0 4.6-3.5 8-7.8 8s-7.8-3.4-7.8-8c0-4.3 2.2-6.9 3.6-9.8.3 2.8 1.3 4.4 2.6 5.1-.4-4 .3-7.4 2-10.5z" fill="url(#rubyFill)" stroke="#6E0614" stroke-width="1.2" stroke-linejoin="round"/><path d="M12.2 6.8 8.6 15.2 12 23.2l3.6-8z" fill="#FF4D63" opacity=".5"/><path d="M8.6 15.2 12 23.2 5.4 18z" fill="#A50D25" opacity=".55"/><path d="M15.6 15.2 12 23.2l6.4-5.2z" fill="#FF97A4" opacity=".42"/><path d="M8.6 15.2h7" stroke="#FFB3BD" stroke-width=".5" opacity=".7"/><path class="ruby-shine" d="M9.4 12.4l1.5-3.4" stroke="#fff" stroke-width="1.1" stroke-linecap="round"/></g><g class="ruby-glints"><path class="rg rg1" d="M4.60 6.60 L5.13 7.97 L6.50 8.50 L5.13 9.03 L4.60 10.40 L4.07 9.03 L2.70 8.50 L4.07 7.97Z" fill="#fff"/><path class="rg rg2" d="M19.80 10.50 L20.22 11.58 L21.30 12.00 L20.22 12.42 L19.80 13.50 L19.38 12.42 L18.30 12.00 L19.38 11.58Z" fill="#FFE2E6"/><path class="rg rg3" d="M16.80 3.40 L17.14 4.26 L18.00 4.60 L17.14 4.94 L16.80 5.80 L16.46 4.94 L15.60 4.60 L16.46 4.26Z" fill="#fff"/><path class="rg rg4" d="M5.60 20.10 L5.96 21.04 L6.90 21.40 L5.96 21.76 L5.60 22.70 L5.24 21.76 L4.30 21.40 L5.24 21.04Z" fill="#FFE2E6"/></g></svg>';
  // 🍬 Candy Cane Flame (Discord, from Dec 11): red and white stripes twist up it
  // like a spinning candy cane while it sways and sparkles.
  const CANDY = '<svg class="candy-flame" viewBox="0 0 24 32" aria-hidden="true"><defs><clipPath id="candyClip"><path d="M12.6 1C14 5.4 19.8 8.6 19.8 16.2c0 4.6-3.5 8-7.8 8s-7.8-3.4-7.8-8c0-4.3 2.2-6.9 3.6-9.8.3 2.8 1.3 4.4 2.6 5.1-.4-4 .3-7.4 2-10.5z"/></clipPath><linearGradient id="candyShade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7A0A1C" stop-opacity="0"/><stop offset=".6" stop-color="#7A0A1C" stop-opacity="0"/><stop offset="1" stop-color="#7A0A1C" stop-opacity=".3"/></linearGradient></defs><g class="candy-body"><path d="M12.6 1C14 5.4 19.8 8.6 19.8 16.2c0 4.6-3.5 8-7.8 8s-7.8-3.4-7.8-8c0-4.3 2.2-6.9 3.6-9.8.3 2.8 1.3 4.4 2.6 5.1-.4-4 .3-7.4 2-10.5z" fill="#FFF9F5"/><g clip-path="url(#candyClip)"><g transform="rotate(-32 12 14)"><g class="candy-stripes"><rect x="-22" y="-36" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="-32.1" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="-30" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="-26.1" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="-24" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="-20.1" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="-18" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="-14.1" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="-12" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="-8.1" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="-6" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="-2.1" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="0" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="3.9" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="6" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="9.9" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="12" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="15.9" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="18" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="21.9" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="24" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="27.9" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="30" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="33.9" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="36" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="39.9" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="42" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="45.9" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="48" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="51.9" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="54" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="57.9" width="68" height=".8" fill="#E8253A" opacity=".85"/><rect x="-22" y="60" width="68" height="2.7" fill="#E8253A"/><rect x="-22" y="63.9" width="68" height=".8" fill="#E8253A" opacity=".85"/></g></g><path d="M12.6 1C14 5.4 19.8 8.6 19.8 16.2c0 4.6-3.5 8-7.8 8s-7.8-3.4-7.8-8c0-4.3 2.2-6.9 3.6-9.8.3 2.8 1.3 4.4 2.6 5.1-.4-4 .3-7.4 2-10.5z" fill="url(#candyShade)"/></g><path d="M12.6 1C14 5.4 19.8 8.6 19.8 16.2c0 4.6-3.5 8-7.8 8s-7.8-3.4-7.8-8c0-4.3 2.2-6.9 3.6-9.8.3 2.8 1.3 4.4 2.6 5.1-.4-4 .3-7.4 2-10.5z" fill="none" stroke="#A30D24" stroke-width="1.3" stroke-linejoin="round"/><ellipse cx="8.9" cy="15.8" rx="1.35" ry="3" fill="#fff" opacity=".8"/><circle cx="15.2" cy="19.6" r=".85" fill="#fff" opacity=".6"/></g><path class="cs c1" d="M20.6 6.5L21.19 8.01L22.700000000000003 8.6L21.19 9.19L20.6 10.7L20.01 9.19L18.5 8.6L20.01 8.01z" fill="#fff" stroke="#FF8FA3" stroke-width=".5"/><path class="cs c2" d="M3.4 10.8L3.85 11.95L5.0 12.4L3.85 12.85L3.4 14.0L2.95 12.85L1.7999999999999998 12.4L2.95 11.95z" fill="#fff" stroke="#FF8FA3" stroke-width=".45"/><path class="cs c3" d="M20.2 20.099999999999998L20.56 21.04L21.5 21.4L20.56 21.76L20.2 22.7L19.84 21.76L18.9 21.4L19.84 21.04z" fill="#BFF2D4" stroke="#3FB87A" stroke-width=".4"/></svg>';
  let currentStyle = 'classic', slimeCount = 0, galaxyCount = 0, frostCount = 0, rubyCount = 0, candyCount = 0;
  function applyFlameStyle(style) {
    if (style) currentStyle = style;
    document.querySelectorAll('#streakFlame, .knox-flame').forEach(el => {
      const look = el.dataset.look || currentStyle;
      el.classList.remove('flame-purple', 'flame-blue', 'flame-gold', 'flame-slime', 'flame-diamond', 'flame-galaxy', 'flame-frost', 'flame-ruby', 'flame-candy');
      if (['purple', 'blue', 'gold', 'slime', 'diamond', 'galaxy', 'frost', 'ruby', 'candy'].includes(look)) el.classList.add('flame-' + look);
      // Each copy gets its own gradient id: a shared id breaks when the first copy is hidden.
      if (look === 'slime') { if (!el.querySelector('.slime-flame')) el.innerHTML = SLIME.replace(/slimeFill/g, 'slimeFill' + (++slimeCount)); }
      else if (look === 'galaxy') { if (!el.querySelector('.galaxy-flame')) { const n = ++galaxyCount; el.innerHTML = GALAXY.replace(/galaxyFill/g, 'galaxyFill' + n).replace(/galaxyCore/g, 'galaxyCore' + n); } }
      else if (look === 'frost') { if (!el.querySelector('.frost-flame')) el.innerHTML = FROST.replace(/frostFill/g, 'frostFill' + (++frostCount)); }
      else if (look === 'ruby') { if (!el.querySelector('.ruby-flame')) el.innerHTML = RUBY.replace(/rubyFill/g, 'rubyFill' + (++rubyCount)); }
      else if (look === 'candy') { if (!el.querySelector('.candy-flame')) { const n = ++candyCount; el.innerHTML = CANDY.replace(/candyClip/g, 'candyClip' + n).replace(/candyShade/g, 'candyShade' + n); } }
      else if (el.querySelector('.slime-flame, .galaxy-flame, .frost-flame, .ruby-flame, .candy-flame')) el.textContent = '🔥';
    });
  }
  // ── Flame peek: press and hold a flame (mouse or finger) to see it big,
  // alive and turning in 3D; letting go hides it. Layers stacked in depth give
  // it thickness as it sways. A normal click/tap still does what it did.
  const GLOW = { classic: '#FF6B00', purple: '#A35BFF', blue: '#2E9BFF', gold: '#F2B705', slime: '#6FD83C', diamond: '#8FE3FF', galaxy: '#B455FF', frost: '#BFE6FF', ruby: '#E5383B', candy: '#FF4D6A' };
  const PEEK_AT = '#streakPill, .ff-myflame-icon, .discord-slime-badge, .ff-style, .km-flame-pill, .km-streak-card';
  let peek = null, peekFor = null, peekTimer = 0;
  function peekLook(host) {
    const own = host.matches('.knox-flame') ? host : host.querySelector('.knox-flame[data-look], .knox-flame, #streakFlame');
    return (own && own.dataset.look) || currentStyle;
  }
  function showPeek(host) {
    if (peekFor === host) return;
    hidePeek();
    const look = peekLook(host);
    const streak = host.matches('#streakPill, .km-flame-pill, .km-streak-card') ? Number(document.getElementById('streakCount')?.textContent) || 0 : null;
    const layers = [6, 5, 4, 3, 2, 1, 0].map(z => `<span class="fp-layer${z ? ' fp-depth' : ''}" style="--z:${z}">${flameOf(look)}</span>`).join('');
    const embers = Array.from({ length: 7 }, (_, i) => `<i style="--x:${(i * 37) % 70 - 35}px;--d:${(i * 0.43).toFixed(2)}s;--s:${3 + (i % 3)}px"></i>`).join('');
    peek = document.createElement('div');
    peek.className = 'flame-peek fp-r-' + rarityOf(look);
    peek.setAttribute('aria-hidden', 'true');
    peek.style.setProperty('--fp-glow', GLOW[look] || GLOW.classic);
    peek.innerHTML = `<div class="fp-stage"><div class="fp-halo"></div><div class="fp-embers">${embers}</div><div class="fp-rotor">${layers}</div><div class="fp-floor"></div></div>
      <b>${esc(STYLE_LABELS[look] || STYLE_LABELS.classic)}</b><small class="ff-rarity fp-rarity ff-r-${rarityOf(look)}">${RARITY_NAMES[rarityOf(look)]}</small>${streak !== null ? `<span>${streak}-day streak</span>` : ''}`;
    document.body.append(peek);
    applyFlameStyle();
    // Beside the flame when there's room (the sidebar), otherwise above or below it.
    // Short laptops zoom the whole page (desktop-fit.js): work in its CSS pixels.
    const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1, b = host.getBoundingClientRect();
    const r = { left: b.left / z, top: b.top / z, right: b.right / z, bottom: b.bottom / z, width: b.width / z, height: b.height / z };
    const W = innerWidth / z, H = innerHeight / z, w = peek.offsetWidth, h = peek.offsetHeight, gap = 12;
    let x, y;
    if (r.right + gap + w <= W - 8) { x = r.right + gap; y = r.top + r.height / 2 - h / 2; }
    else { x = r.left + r.width / 2 - w / 2; y = r.top - gap - h >= 8 ? r.top - gap - h : r.bottom + gap; }
    // Keep it clear of the notch / Dynamic Island and the home bar (iPhone app).
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.append(probe); const cs = getComputedStyle(probe), safeTop = parseFloat(cs.paddingTop) || 0, safeBottom = parseFloat(cs.paddingBottom) || 0; probe.remove();
    if (y < safeTop + 8 && r.bottom + gap + h <= H - safeBottom - 8) y = r.bottom + gap;
    peek.style.left = Math.max(8, Math.min(x, W - w - 8)) + 'px';
    peek.style.top = Math.max(safeTop + 8, Math.min(y, H - h - safeBottom - 8)) + 'px';
    // The native "Your study streak" tooltip would sit on top of it.
    if (host.title) { host.dataset.peekTitle = host.title; host.removeAttribute('title'); }
    peekFor = host;
    peek.classList.add('open'); // after the size read above, so it still animates in
  }
  function hidePeek() {
    clearTimeout(peekTimer);
    if (peekFor && peekFor.dataset.peekTitle) { peekFor.title = peekFor.dataset.peekTitle; delete peekFor.dataset.peekTitle; }
    peekFor = null;
    if (peek) { const old = peek; peek = null; old.classList.remove('open'); setTimeout(() => old.remove(), 180); }
  }
  const HOLD_MS = 1500;
  let charging = null, swallowClick = false;
  function stopCharge() { clearTimeout(peekTimer); if (charging) charging.classList.remove('fp-charging'); charging = null; }
  document.addEventListener('pointerdown', e => {
    const host = e.button === 0 && e.target.closest?.(PEEK_AT);
    if (!host) return;
    stopCharge(); swallowClick = false;
    charging = host; host.classList.add('fp-charging');
    peekTimer = setTimeout(() => { stopCharge(); swallowClick = true; showPeek(host); }, HOLD_MS);
  });
  // Letting go (or moving off / scrolling) ends it.
  ['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, () => { stopCharge(); if (peekFor) hidePeek(); }, true));
  document.addEventListener('pointerout', e => { if (charging && !charging.contains(e.relatedTarget)) stopCharge(); });
  // The click that ends a hold shouldn't also open the streak window or pick a look.
  addEventListener('click', e => { if (swallowClick) { swallowClick = false; e.preventDefault(); e.stopPropagation(); } }, true);
  // A long press on phones would otherwise open the browser's menu.
  document.addEventListener('contextmenu', e => { if (e.target.closest?.(PEEK_AT)) e.preventDefault(); });
  ['scroll', 'resize', 'blur'].forEach(t => addEventListener(t, () => { stopCharge(); if (peekFor) hidePeek(); }, true));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && peekFor) hidePeek(); });

  // Clicking the Knox Discord card: say how to earn the Slime Flame (linking in
  // the server unlocks it; see api/_discord-link.js).
  function discordHint() {
    const name = STYLE_NAMES[discordFlame()];
    if (window.knoxDiscordLinked) { note(`✅ Your Discord is already linked — the ${name} is yours.`); return; }
    note(`${name.split(' ')[0]} Join, then type /link in the Knox Discord to unlock the ${name.slice(name.indexOf(' ') + 1)}!`);
  }

  // ── Flashcards review → today's flame (and the streak) ──────────────────
  const studiedKey = (uid = window.currentUser?.uid) => `knoxStudied.${uid}.${localDay()}`;
  async function studied() {
    if (!window.currentUser || demo) return;
    const uid = window.currentUser.uid;
    try { if (localStorage.getItem(studiedKey(uid))) return; } catch (e) {}
    try {
      const s = await api('POST', { studied: 'flashcards', localDay: localDay() });
      if (window.currentUser?.uid !== uid) return;
      try { localStorage.setItem(studiedKey(uid), '1'); } catch (e) {}
      const lit = s.days?.includes(localDay());
      if (state && !state.demo) state = s;
      window.loadStreak?.(window.currentUser.uid);
      if (lit && active()) note('🔥 Today’s Flame Fest flame is lit!');
    } catch (e) { /* a missed flame is never worth an error */ }
  }

  // ── Small popups: launch announcement, gift messages, quick notes ───────
  function note(msg) {
    let el = document.getElementById('ffNote');
    if (!el) { el = document.createElement('div'); el.id = 'ffNote'; el.className = 'ff-float'; el.setAttribute('role', 'status'); document.body.append(el); }
    el.textContent = msg; el.classList.add('show');
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 3800);
  }
  function popup(html, buttons) {
    if (wrap || document.querySelector('.ff-modal')) return;
    const m = document.createElement('div');
    m.className = 'ff-modal';
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'ffPopTitle');
    m.innerHTML = `<div class="ff-card ff-pop">${html}<div class="ff-pop-actions">${buttons.map((b, i) => `<button type="button" class="${i ? 'ff-pop-later' : 'ff-claim'}" data-i="${i}">${b.label}</button>`).join('')}</div></div>`;
    const done = () => { m.remove(); document.removeEventListener('keydown', esc_, true); };
    const esc_ = e => { if (e.key === 'Escape') { e.preventDefault(); done(); } };
    m.addEventListener('click', e => {
      const b = e.target.closest('[data-i]');
      if (b) { done(); buttons[+b.dataset.i].run?.(); }
      else if (e.target === m) done();
    });
    document.addEventListener('keydown', esc_, true);
    document.body.append(m);
    focusCard(m.querySelector('.ff-card'));
  }
  // Focus the window, not its first button, so no focus ring shows on open;
  // Tab still goes straight to the buttons (orange ring, see flamefest.css).
  function focusCard(card) { card.tabIndex = -1; card.focus({ preventScroll: true }); }
  // preview: show the Nov 1 version now, whatever the date (the admin's
  // "Preview Nov 1 popup" button in the profile menu); nothing is saved.
  function intro(preview) {
    if (preview !== true) {
      // Only for signed-in students, right after they log in, never for visitors.
      if (!window.currentUser) return;
      // A new account's tour goes first; the popup follows when it's done.
      if (window.knoxTour?.pending()) { addEventListener('knox-tour-done', () => setTimeout(intro, 600), { once: true }); return; }
      // Never on top of signing in or up: wait until that box is closed (a new
      // account then gets its tour first, and this popup after it).
      const auth = document.getElementById('authModal');
      // Same for the account loading screen and any other open box (e.g. "Welcome to Knox Plus!").
      if ((auth && getComputedStyle(auth).display !== 'none') || document.body.classList.contains('app-auth-pending') ||
          [...document.querySelectorAll('.modal-backdrop')].some(el => getComputedStyle(el).display !== 'none')) { setTimeout(intro, 1500); return; }
      if (!active() || today() > END) return; // not during the Dec 1–7 claim week
      const key = 'knoxFlameFestIntro2026.' + window.currentUser.uid; // once per account, not per browser
      try { if (!demo && localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) {}
    }
    const startsToday = preview === true || today() === START;
    popup(`<div class="ff-pop-flame" aria-hidden="true">🔥</div><h2 id="ffPopTitle">Flame Fest ${startsToday ? 'starts today!' : 'is on!'}</h2>
      <p>All November, every day you study with Knox lights a flame on your calendar.</p>
      <ul class="ff-pop-list"><li>🎁 Hit each week’s goal for a reward</li><li>🛡️ Win Flame Shields that save your streak</li><li>👑 Light 20 flames for the grand prize${window.userTier === 'mega' ? ' — a Mega Knox week to gift a friend' : window.userTier === 'plus' ? ' — two free weeks of Mega Knox' : ' — a free week of Mega Knox'}</li></ul>`,
      [{ label: window.currentUser ? 'Open my calendar' : 'Sign in to join', run: () => window.currentUser ? open() : window.openAuthModal?.() }, { label: 'Later' }]);
  }
  // Each time someone signs in (or the page opens already signed in), try the
  // popup; it shows once per browser (see the key above) and skips visitors.
  let introTimer = 0;
  // A different account (or signing out) drops the last one's Flame Fest and
  // starts on the classic flame; the next streak read paints its own look.
  addEventListener('knox-auth-changed', () => { accountGeneration++; state = null; error = ''; loading = false; styleSeq++; close(); applyFlameStyle('classic'); state = window.currentUser ? savedFlames() : null; });
  addEventListener('knox-auth-changed', () => { clearTimeout(introTimer); introTimer = setTimeout(intro, 1500); });
  // Load it in the background after sign-in when this device has no copy yet, so even the
  // first open is instant (any time of year, not just during the event; with a copy, opening
  // refreshes it quietly instead).
  addEventListener('knox-auth-changed', () => { if (window.currentUser && !state) setTimeout(() => { if (window.currentUser && !state && !loading) loadQuietly().catch(() => {}); }, 3000); });
  if (window.currentUser) introTimer = setTimeout(intro, 1500); // signed in before this script loaded
  if (window.currentUser && !state) { state = savedFlames(); if (!state) setTimeout(() => { if (window.currentUser && !state && !loading) loadQuietly().catch(() => {}); }, 3000); }

  window.knoxFlameFest = { open, active, applyFlameStyle, close, studied, discordHint, previewIntro: () => intro(true), styles: () => (state && state.flameStyles) || ['classic'] }; // styles: the flame looks you have (wallpaper stickers)
  // The Discord card offers this month's Discord flame (Slime → Candy Cane on Dec 11).
  if (discordFlame() === 'candy') document.querySelectorAll('.discord-slime-badge').forEach(badge => {
    const f = badge.querySelector('.knox-flame'); if (f) f.dataset.look = 'candy';
    badge.classList.add('is-candy');
    if (!window.knoxDiscordLinked) badge.lastChild.textContent = 'Free Candy Cane Flame';
  });
  // Flames with a fixed look on the page (e.g. the Discord card's flame) draw right away.
  applyFlameStyle();
})();
