// board.js — Knox's Board Game (the January 2027 event).
//
// Knox races Rook the raccoon to space 50. Studying earns dice rolls (the
// first question of a day, then 5 more for a second); Rook moves 2 spaces a
// day on his own. Gifts on the board are won by passing them; sleds slide you
// ahead. The server (api/_board.js, routed by api/flame-fest.js) rolls the die
// and gives the prizes; this file only shows the board.
//
//   window.knoxBoard.open()    — open the board (sidebar card, the roll notice)
//   window.knoxBoard.active()  — true while the event is on
//   window.knoxBoard.earned()  — ask.js said a question earned a roll
//   ?board=demo                — a pretend board to try it (nothing is saved)
(function () {
  const START = '2027-01-01', PLAY_UNTIL = '2027-02-07';
  const onPreview = /preview|localhost|127\.0\.0\.1/.test(location.hostname);
  let demo = new URLSearchParams(location.search).get('board') === 'demo';
  try { if (demo) sessionStorage.setItem('knoxBoardDemo', '1'); else demo = sessionStorage.getItem('knoxBoardDemo') === '1'; } catch (e) {}
  const pad = n => String(n).padStart(2, '0');
  const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const active = () => demo || onPreview || (localDay() >= START && localDay() <= PLAY_UNTIL);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = n => window.KI ? window.KI(n) : '';
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, reduced() ? Math.min(ms, 60) : ms));

  // ── Data ─────────────────────────────────────────────────────────────
  let state = null, wrap = null, rolling = false, lastFocus = null;
  function demoState() {
    const gifts = [[5, 'A Boost', 'boost'], [11, 'A Flame Shield', 'shield'], [17, 'A Rush Hour', 'alarm'], [25, 'A Boost + a Flame Shield', 'gift'],
      [30, 'A Rush Hour', 'alarm'], [36, 'A Flame Shield', 'shield'], [42, 'A Boost', 'boost'], [50, 'A Rush Hour + the Finish badge', 'star']]
      .map(([n, label, icon]) => ({ n, label, icon, got: n <= 5 }));
    return { event: { name: "Knox's Board Game" }, open: true, earning: true, spaces: 50, sleds: { 8: 13, 21: 26, 33: 38, 44: 48 },
      pos: 6, rook: 8, rolls: 3, nextRollIn: 3, gifts, beatRookPrize: { label: '3 days of Mega Knox', icon: 'gem' },
      finished: false, beatRook: false, rolled: 2, rookPerDay: 2, perDay: 2, moreForSecond: 5, demo: true };
  }
  async function api(method, body) {
    const user = window.currentUser;
    if (!user?.getIdToken) throw new Error('Sign in to play.');
    const token = await user.getIdToken();
    const r = await fetch('/api/flame-fest' + (method === 'GET' ? `?event=board&day=${localDay()}` : ''), {
      method, headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000),
    });
    const data = await r.json().catch(() => ({}));
    if (window.currentUser?.uid !== user.uid) throw Object.assign(new Error('Account changed.'), { name: 'AbortError' });
    if (!r.ok) throw new Error(data.error || 'The board is busy right now. Please try again.');
    return data;
  }
  async function load() { state = demo ? (state?.demo ? state : demoState()) : await api('GET'); paintPill(); return state; }
  // The purple board game button beside the study bar: your rolls ready (solid when you can roll).
  function paintPill() {
    const pill = document.getElementById('brdPill'); if (!pill) return;
    const show = !!state && active() && (!!window.currentUser || demo);
    pill.hidden = !show; if (!show) return;
    const ready = state.rolls > 0 && !state.finished;
    pill.querySelector('.brd-pill-ic').innerHTML = ic('die');
    pill.querySelector('.brd-pill-n').textContent = state.finished ? '' : String(state.rolls);
    pill.classList.toggle('ready', ready);
    pill.title = state.finished ? "Knox's Board Game — you finished!" : `Knox's Board Game — ${state.rolls} roll${state.rolls === 1 ? '' : 's'} ready`;
    pill.setAttribute('aria-label', pill.title);
  }
  // A pretend roll for ?board=demo (same rules as the server).
  function demoRoll() {
    const s = state, dice = 1 + Math.floor(Math.random() * 6), from = s.pos, path = [];
    let to = Math.min(s.spaces, from + dice);
    for (let p = from + 1; p <= to; p++) path.push(p);
    let sled = null;
    if (s.sleds[to]) { sled = { from: to, to: s.sleds[to] }; to = s.sleds[to]; }
    const prizes = s.gifts.filter(g => g.n > from && g.n <= to && !g.got).map(g => { g.got = true; return { label: g.label, icon: g.icon }; });
    const finishedNow = to >= s.spaces && !s.finished, beatRookNow = finishedNow && s.rook < s.spaces;
    if (beatRookNow) prizes.push(s.beatRookPrize);
    Object.assign(s, { pos: to, rolls: s.rolls - 1 || 3, rolled: s.rolled + 1, finished: s.finished || finishedNow, beatRook: s.beatRook || beatRookNow });
    return { ...s, dice, from, to, path, sled, prizes, finishedNow, beatRookNow };
  }

  // ── The board: 50 spaces in 5 rows of 10, winding up from the bottom left ──
  const COLS = 10;
  function cellOf(n) {
    const r = Math.floor((n - 1) / COLS), c = (n - 1) % COLS;
    return { row: 5 - r, col: (r % 2 === 0 ? c : COLS - 1 - c) + 1 };
  }
  function tile(n, s) {
    const { row, col } = cellOf(n), gift = s.gifts.find(g => g.n === n), sledTo = s.sleds[n];
    const landing = Object.values(s.sleds).includes(n);
    const kind = n === s.spaces ? 'finish' : gift ? `gift g-${gift.icon}` : sledTo ? 'sled' : landing ? 'landing' : '';
    const inner = n === s.spaces ? ic('flag') : gift ? (gift.got ? '<span class="brd-check" aria-hidden="true">✓</span>' : ic(gift.icon)) : sledTo ? ic('sled') + `<i>→${sledTo}</i>` : '';
    const label = `Space ${n}` + (gift ? `: ${gift.label}${gift.got ? ' (won)' : ''}` : sledTo ? `: sled to space ${sledTo}` : '');
    return `<div class="brd-tile ${kind}${gift?.got ? ' got' : ''}" data-n="${n}" style="grid-row:${row};grid-column:${col}" title="${esc(label)}"><span class="brd-n">${n}</span>${inner}</div>`;
  }
  const lead = s => {
    if (s.finished) return s.beatRook ? 'You beat Rook!' : 'You finished the board!';
    const d = s.pos - s.rook;
    return d > 0 ? `You're ahead by ${d}!` : d < 0 ? `Rook is ahead by ${-d} — study to catch up!` : 'Neck and neck!';
  };
  function rollHelp(s) {
    if (!s.earning) return 'The event is over: use any rolls you saved before February 7.';
    if (s.nextRollIn === 0) return `You've earned today's ${s.perDay} rolls. More tomorrow!`;
    return s.nextRollIn === 1 && s.rolls === 0 ? 'Ask Knox a question to earn a roll.' : `Ask ${s.nextRollIn} more question${s.nextRollIn === 1 ? '' : 's'} today for another roll.`;
  }
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const dieFace = n => `<span class="brd-pips">${Array.from({ length: 9 }, (_, k) => `<i${PIPS[n].includes(k + 1) ? ' class="on"' : ''}></i>`).join('')}</span>`;

  function render() {
    if (!wrap) return;
    const s = state, body = wrap.querySelector('.ff-body');
    const tiles = Array.from({ length: s.spaces }, (_, k) => tile(k + 1, s)).join('');
    const canRoll = s.rolls > 0 && !s.finished && s.open;
    body.innerHTML = `
      <div class="brd-head">
        <span class="brd-badge">${ic('die')} January event</span>
        <h2 id="brdTitle">Race Rook to <span>the finish.</span></h2>
        <p>Study to earn dice rolls. Pass a gift to win it. Beat Rook to space ${s.spaces} for <b>${esc(s.beatRookPrize.label)}</b>.</p>
      </div>
      <div class="brd-score">
        <div class="brd-who you"><span class="brd-face">${ic('fox')}</span><span><small>You</small><b>${s.pos ? 'Space ' + s.pos : 'Start'}</b></span></div>
        <div class="brd-lead${s.pos >= s.rook ? ' ahead' : ''}">${esc(lead(s))}</div>
        <div class="brd-who rook"><span><small>Rook</small><b>${s.rook ? 'Space ' + s.rook : 'Start'}</b></span><span class="brd-face">${ic('rook')}</span></div>
      </div>
      <div class="brd-board-wrap">
        <div class="brd-board" aria-label="The board: you're on ${s.pos ? 'space ' + s.pos : 'the start'}, Rook is on ${s.rook ? 'space ' + s.rook : 'the start'}">${tiles}</div>
        <div class="brd-startpad" data-n="0">Start</div>
        <span class="brd-token rook" aria-hidden="true">${ic('rook')}</span>
        <span class="brd-token you" aria-hidden="true">${ic('fox')}</span>
      </div>
      <div class="brd-roll">
        <button type="button" class="brd-die" data-roll${canRoll ? '' : ' disabled'} aria-label="Roll the die">${dieFace(s.lastDice || 5)}</button>
        <div class="brd-roll-copy">
          <b>${s.finished ? (s.beatRook ? 'Champion!' : 'Finished!') : s.rolls ? `${s.rolls} roll${s.rolls === 1 ? '' : 's'} ready` : 'No rolls yet'}</b>
          <button type="button" class="brd-roll-btn" data-roll${canRoll ? '' : ' disabled'}>${s.finished ? 'You finished the board' : 'Roll the die'}</button>
          <small>${s.finished ? 'Your prizes are on your account.' : esc(rollHelp(s))}</small>
        </div>
      </div>
      <p class="brd-gifts-title">Gifts on the board</p>
      <div class="brd-gifts">${s.gifts.map(g => `<span class="brd-gift${g.got ? ' got' : ''}" title="${esc(g.label)}">${ic(g.icon)}<b>${g.n}</b><small>${esc(g.label)}</small>${g.got ? '<em>Won</em>' : ''}</span>`).join('')}
        <span class="brd-gift big${s.beatRook ? ' got' : ''}">${ic(s.beatRookPrize.icon)}<b>Beat Rook</b><small>${esc(s.beatRookPrize.label)}</small>${s.beatRook ? '<em>Won</em>' : ''}</span></div>
      <p class="brd-how"><b>How it works:</b> your first question each day earns a roll, and ${s.moreForSecond} more that day earn a second. Rook moves ${s.rookPerDay} spaces every day, so keep studying to stay ahead. Land on a ${ic('sled')} sled to slide ahead.${s.demo ? ' <em>(Demo: nothing is saved.)</em>' : ''}</p>
      ${onPreview && !s.demo ? '<div class="ub-test brd-test"><span>Preview only</span><button type="button" data-test-rolls>+ 3 rolls</button></div>' : ''}`;
    requestAnimationFrame(() => { place('you', s.pos, false); place('rook', s.rook, false); });
  }
  // Put a token on a space (0 = the start pad). Both on one space sit side by side.
  function place(who, n, animate = true) {
    const board = wrap?.querySelector('.brd-board-wrap'); if (!board) return;
    const el = board.querySelector(`.brd-token.${who}`), cell = board.querySelector(`[data-n="${n}"]`);
    if (!el || !cell) return;
    // Layout offsets (not screen boxes), so the desktop-fit zoom can't throw them off.
    let x = cell.offsetLeft + cell.offsetWidth / 2, y = cell.offsetTop + cell.offsetHeight / 2;
    if (cell.offsetParent !== board) { const b = cell.offsetParent; x += b.offsetLeft; y += b.offsetTop; }
    const youN = who === 'you' ? n : state.pos, rookN = who === 'rook' ? n : state.rook;
    if (youN === rookN) x += (who === 'you' ? -0.22 : 0.22) * cell.offsetWidth;
    el.classList.toggle('hop', animate);
    el.style.left = x + 'px'; el.style.top = y + 'px';
  }

  async function roll() {
    if (rolling || !state || state.rolls < 1 || state.finished) return;
    rolling = true;
    wrap.querySelectorAll('[data-roll]').forEach(b => { b.disabled = true; });
    const die = wrap.querySelector('.brd-die');
    die.classList.add('spin');
    const shuffle = setInterval(() => { die.innerHTML = dieFace(1 + Math.floor(Math.random() * 6)); }, 80);
    let r;
    try { r = demo ? demoRoll() : await api('POST', { board: 'roll', localDay: localDay() }); }
    catch (e) { clearInterval(shuffle); die.classList.remove('spin'); rolling = false; toast(e.message); render(); return; }
    await wait(500);
    clearInterval(shuffle); die.classList.remove('spin');
    die.innerHTML = dieFace(r.dice);
    window.knoxSound?.play?.('flip');
    await wait(450);
    // Hop space by space, then the sled ride.
    for (const n of r.path) { state.pos = n; place('you', n); await wait(210); }
    if (r.sled) { toast(`Sled ride! Space ${r.sled.from} → ${r.sled.to}`); await wait(250); state.pos = r.sled.to; place('you', r.sled.to); await wait(500); }
    state = { ...r, lastDice: r.dice };
    rolling = false;
    render(); paintPill();
    if (r.prizes?.length) celebrate(r);
    else toast(`You rolled a ${r.dice}!`);
    window.updateUsageIndicator?.(); // a Boost or Rush Hour shows on the study bar
  }
  function celebrate(r) {
    window.knoxSound?.play?.('reward');
    const card = wrap?.querySelector('.ff-card'); if (!card) return;
    const burst = document.createElement('div');
    burst.className = 'ff-burst'; burst.setAttribute('aria-hidden', 'true');
    burst.innerHTML = Array.from({ length: 14 }, (_, k) => `<span style="--a:${k * 360 / 14}deg;--d:${80 + (k % 3) * 30}px">${k % 2 ? ic('die') : ic(r.prizes[0].icon)}</span>`).join('');
    card.append(burst); setTimeout(() => burst.remove(), 1200);
    const head = r.beatRookNow ? 'You beat Rook!' : r.finishedNow ? 'You finished!' : 'You won';
    toast(`${head} ${r.prizes.map(p => p.label).join(' + ')}`, 5200);
  }
  function toast(msg, ms = 3600) {
    const el = wrap?.querySelector('.ff-toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show');
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), ms);
  }

  function close() {
    if (!wrap) return;
    wrap.remove(); wrap = null;
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('resize', onResize);
    lastFocus?.focus?.({ preventScroll: true });
  }
  function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }
  const onResize = () => { if (wrap && !rolling) { place('you', state.pos, false); place('rook', state.rook, false); } };
  async function open() {
    if (!window.currentUser && !demo) { window.openAuthModal?.(); return; }
    if (wrap) return;
    lastFocus = document.activeElement;
    wrap = document.createElement('div');
    wrap.className = 'ff-modal brd-modal';
    wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'brdTitle');
    wrap.innerHTML = '<div class="ff-card brd-card"><button type="button" class="ff-x" aria-label="Close the board game">×</button><div class="ff-body"><div class="ff-loading"><div class="ff-loading-spinner"></div>Setting up the board…</div></div><div class="ff-toast" role="status"></div></div>';
    wrap.addEventListener('click', e => {
      if (e.target === wrap || e.target.closest('.ff-x')) { close(); return; }
      if (e.target.closest('[data-roll]')) roll();
      if (e.target.closest('[data-test-rolls]')) api('POST', { board: 'testRolls', localDay: localDay() }).then(d => { state = d; render(); paintPill(); toast('Preview: 3 rolls added.'); }, e2 => toast(e2.message));
    });
    document.addEventListener('keydown', onKey, true);
    addEventListener('resize', onResize);
    document.body.append(wrap);
    const card = wrap.querySelector('.ff-card'); card.tabIndex = -1; card.focus({ preventScroll: true });
    try { await load(); render(); }
    catch (e) { if (wrap && e.name !== 'AbortError') wrap.querySelector('.ff-body').innerHTML = `<p class="brd-error">${esc(e.message)}</p>`; }
  }

  // A question earned a roll: say so, with a button straight to the board.
  function earned() {
    if (!active()) return;
    if (state && !state.demo) { state.rolls += 1; if (wrap) render(); paintPill(); }
    let el = document.getElementById('brdEarned');
    if (!el) {
      el = document.createElement('button'); el.type = 'button'; el.id = 'brdEarned'; el.className = 'brd-earned';
      el.addEventListener('click', () => { el.classList.remove('show'); open(); });
      document.body.append(el);
    }
    el.innerHTML = `${ic('die')}<span><b>You earned a dice roll!</b><small>Tap to roll on the board</small></span>`;
    requestAnimationFrame(() => el.classList.add('show'));
    clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 7000);
  }

  window.knoxBoard = { open, active, earned, close };
  // Signed in during the event: read the board quietly so the button shows your rolls.
  addEventListener('knox-auth-changed', () => {
    state = demo ? state : null; close(); paintPill();
    if (window.currentUser && active() && !demo) setTimeout(() => { if (window.currentUser && !state) load().catch(() => {}); }, 2500);
  });
  if (demo) addEventListener('load', () => { load().catch(() => {}); });
  if (demo && new URLSearchParams(location.search).get('board') === 'demo') addEventListener('load', () => setTimeout(open, 600));
})();
