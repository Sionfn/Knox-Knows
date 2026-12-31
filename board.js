// board.js — Knox's Board Game (the January 2027 event).
//
// Knox races Rook the raccoon to space 50. The rules live in api/_board.js
// (Dec 9: somewhat hard, but anyone can join any time with the same chance):
// studying earns rolls (the first question, deck, quiz or sim Knox builds of a
// day, then 10 more for a second); Rook moves 2½ a day from when you start, faster if you join late
// (he finishes by Feb 7) and then you start with catch-up rolls; back after
// missed days = a bonus roll; sleds slide you ahead, thin ice
// slides you back; Rook grabs gifts he reaches first; land exactly on 50; if
// Rook wins he takes back the board gifts you haven't used. The server rolls the die and gives the
// prizes; this file only shows the board (and plays a pretend one for ?board=demo).
//
//   window.knoxBoard.open()    — open the board (sidebar card, the roll notice)
//   window.knoxBoard.active()  — true while the event is on
//   window.knoxBoard.earned()  — a question, deck, quiz or sim earned a roll (the server says so)
//   ?board=demo                — a pretend board to try it (nothing is saved)
(function () {
  const START = '2027-01-01', PLAY_UNTIL = '2027-02-07';
  const onPreview = /preview|localhost|127\.0\.0\.1/.test(location.hostname);
  let demo = new URLSearchParams(location.search).get('board') === 'demo';
  try { if (demo) sessionStorage.setItem('knoxBoardDemo', '1'); else demo = sessionStorage.getItem('knoxBoardDemo') === '1'; } catch (e) {}
  const pad = n => String(n).padStart(2, '0');
  const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const onNext = location.hostname === 'next.knoxknowsapp.com'; // the Ambassador Update Center plays it early too (its own save)
  const active = () => demo || onPreview || onNext || (localDay() >= START && localDay() <= PLAY_UNTIL);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = n => window.KI ? window.KI(n) : '';
  const reduced = () => document.documentElement.classList.contains('knox-reduce-motion');
  const wait = ms => new Promise(r => setTimeout(r, reduced() ? Math.min(ms, 60) : ms));

  // ── Data ─────────────────────────────────────────────────────────────
  let state = null, wrap = null, rolling = false, lastFocus = null;
  function demoState() {
    const gifts = [[5, 'A Boost', 'boost'], [11, 'A Flame Shield', 'shield'], [17, 'A Rush Hour', 'alarm'], [25, 'A Boost + a Flame Shield', 'gift'],
      [30, 'A Rush Hour', 'alarm'], [36, 'A Flame Shield', 'shield'], [42, 'A Boost', 'boost'], [50, 'A Rush Hour + the Finish badge', 'star']]
      .map(([n, label, icon]) => ({ n, label, icon, got: false, rook: false }));
    return { event: { name: "Knox's Board Game" }, open: true, earning: true, spaces: 50, sleds: { 8: 13, 21: 26, 33: 38, 44: 48 },
      ice: { 15: 10, 28: 22, 39: 31, 47: 41 }, pos: 0, rook: 0, rolls: 2, nextRollIn: 10, gifts, started: false,
      beatRookPrize: { label: '3 days of Mega Knox', icon: 'gem' }, finished: false, beatRook: false, rookWon: null, rolled: 0,
      rookPerDay: 2.5, rookDays: 0, perDay: 2, moreForSecond: 10, catchUpNow: 0, demo: true, demoWon: { boost: 0, rush: 0, shields: 0 } };
  }
  // A pretend roll for ?board=demo (same rules as the server). Each roll counts
  // as a day (a student who asks a few questions a day), so Rook moves 2½ after it.
  const DEMO_GIVES = { boost: { boost: 1 }, shield: { shields: 1 }, alarm: { rush: 1 }, gift: { boost: 1, shields: 1 }, star: { rush: 1 } };
  function demoRoll() {
    const s = state, dice = 1 + Math.floor(Math.random() * 6), from = s.pos, path = [], reach = from + dice;
    if (!s.started) { s.started = true; s.rookDays = 1; s.rook = Math.floor(s.rookPerDay); }
    for (let p = from + 1; p <= Math.min(s.spaces, reach); p++) path.push(p);
    let to = reach, bounce = null, sled = null, ice = null;
    if (reach > s.spaces) { to = s.spaces - (reach - s.spaces); for (let p = s.spaces - 1; p >= to; p--) path.push(p); bounce = { over: reach - s.spaces, to }; }
    if (s.sleds[to]) { sled = { from: to, to: s.sleds[to] }; to = s.sleds[to]; }
    else if (s.ice[to] && !bounce) { ice = { from: to, to: s.ice[to] }; to = s.ice[to]; } // (as the server: no thin ice after a bounce)
    const finishedNow = to >= s.spaces && !s.finished;
    const passedTo = Math.max(sled ? to : 0, finishedNow ? s.spaces : Math.min(reach, s.spaces - 1));
    const passed = s.gifts.filter(g => g.n > from && g.n <= passedTo && !g.got);
    const prizes = [], grabbed = [];
    for (const g of passed) {
      if (g.n <= s.rook) { if (g.n !== s.spaces) grabbed.push({ label: g.label, icon: g.icon }); continue; }
      g.got = true; prizes.push({ label: g.label, icon: g.icon });
      for (const [k, v] of Object.entries(DEMO_GIVES[g.icon] || {})) s.demoWon[k] += v;
    }
    const beatRookNow = finishedNow && s.rook < s.spaces && !s.rookWon;
    if (beatRookNow) prizes.push(s.beatRookPrize);
    Object.assign(s, { pos: to, rolled: s.rolled + 1, finished: s.finished || finishedNow, beatRook: s.beatRook || beatRookNow });
    // A new pretend day after each roll: Rook moves, grabs gifts, maybe wins.
    const rookFrom = s.rook;
    if (!s.finished) { s.rookDays += 1; s.rook = Math.min(s.spaces, Math.floor(s.rookDays * s.rookPerDay)); }
    s.gifts.forEach(g => { g.rook = !g.got && g.n <= s.rook; });
    if (s.rook >= s.spaces && !s.finished && !s.rookWon) s.rookWon = { took: { ...s.demoWon } };
    s.rolls = s.rolls - 1 || 2;
    return { ...s, dice, from, to, path, sled, iceRide: ice, bounce, prizes, grabbed, finishedNow, beatRookNow, rookFrom };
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
  // rollSeq: a board read that started before a roll never undoes that roll.
  let rollSeq = 0;
  async function load() { const seq = rollSeq; const s = demo ? (state?.demo ? state : demoState()) : await api('GET'); if (seq === rollSeq || !state) state = s; paintPill(); return state; }
  // The purple board game button beside the study bar: your rolls ready (solid when you can roll).
  // It shows right away from your last visit (saved on this device), then the server's answer
  // updates it (user, Dec 8: it used to take a few seconds to appear).
  // The board opens instantly too (user, Dec 8: no loading screen): your last board is saved
  // on this device and shown at once; the server's answer replaces it a moment later.
  const SAVE_KEY = 'knoxBoardState.v1';
  const savedBoard = () => { try { const c = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); return c && c.uid === window.currentUser?.uid && c.host === location.hostname && c.state ? c.state : null; } catch (e) { return null; } };
  function paintPill() {
    const pill = document.getElementById('brdPill'); if (!pill) return;
    const s = state || (!demo && savedBoard());
    const show = !!s && active() && (!!window.currentUser || demo);
    pill.hidden = !show; if (!show) return;
    const ready = s.rolls > 0 && !s.finished;
    pill.querySelector('.brd-pill-ic').innerHTML = ic('die');
    // Rolls waiting: a red count on the corner, like December's blind bags (user, Dec 10: "don't
    // darken the dice"). The box stays light purple; no rolls (or finished) = no badge.
    pill.querySelector('.brd-pill-n').textContent = ready ? (s.rolls > 9 ? '9+' : String(s.rolls)) : '';
    pill.classList.toggle('ready', ready);
    pill.title = s.finished ? "Knox's Board Game — you finished!" : `Knox's Board Game — ${s.rolls} roll${s.rolls === 1 ? '' : 's'} ready`;
    pill.setAttribute('aria-label', pill.title);
    if (state && !state.demo && window.currentUser) try { localStorage.setItem(SAVE_KEY, JSON.stringify({ uid: window.currentUser.uid, host: location.hostname, state })); } catch (e) {}
  }

  // ── The board: 50 spaces in 5 rows of 10, winding up from the bottom left ──
  const COLS = 10;
  function cellOf(n) {
    const r = Math.floor((n - 1) / COLS), c = (n - 1) % COLS;
    return { row: 5 - r, col: (r % 2 === 0 ? c : COLS - 1 - c) + 1 };
  }
  function tile(n, s) {
    const { row, col } = cellOf(n), gift = s.gifts.find(g => g.n === n), sledTo = s.sleds[n], iceTo = s.ice?.[n];
    const landing = Object.values(s.sleds).includes(n);
    const took = gift?.rook && !gift.got && n !== s.spaces;
    const kind = n === s.spaces ? 'finish' : gift ? `gift g-${gift.icon}` : sledTo ? 'sled' : iceTo ? 'ice' : landing ? 'landing' : '';
    const inner = n === s.spaces ? ic('flag') + '<i class="exact">exact</i>'
      : gift ? (gift.got ? '<span class="brd-check" aria-hidden="true">✓</span>' : took ? ic('rook') : ic(gift.icon))
      : sledTo ? ic('sled') + `<i>→${sledTo}</i>` : iceTo ? ic('snowflake') + `<i>←${iceTo}</i>` : '';
    const label = `Space ${n}` + (n === s.spaces ? ': the finish (land exactly on it)' : gift ? `: ${gift.label}${gift.got ? ' (won)' : took ? ' (Rook took it)' : ''}` : sledTo ? `: sled to space ${sledTo}` : iceTo ? `: thin ice, back to space ${iceTo}` : '');
    return `<div class="brd-tile ${kind}${gift?.got ? ' got' : ''}${took ? ' took' : ''}" data-n="${n}" style="grid-row:${row};grid-column:${col}" title="${esc(label)}"><span class="brd-n">${n}</span>${inner}</div>`;
  }
  const lead = s => {
    if (s.finished) return s.beatRook ? 'You beat Rook!' : 'You finished the board!';
    if (s.rookWon) return 'Rook won the race.';
    if (!s.started) return s.catchUpNow ? `Start now: +${s.catchUpNow} catch-up rolls!` : 'Rook starts when you do!';
    const d = s.pos - s.rook;
    return d > 0 ? `You're ahead by ${d}!` : d < 0 ? `Rook is ahead by ${-d} — study to catch up!` : 'Neck and neck!';
  };
  function rollHelp(s) {
    if (!s.earning) return 'The event is over: use any rolls you saved before February 7.';
    if (s.nextRollIn === 0) return `You've earned today's ${s.perDay} rolls. More tomorrow!`;
    // Anything that uses Knox's AI counts (user, Dec 10): questions, decks, Quiz Me, sims Knox builds.
    return s.nextRollIn === 1 && s.rolls === 0 ? 'Ask Knox a question or make a deck to earn a roll.' : `Study ${s.nextRollIn} more time${s.nextRollIn === 1 ? '' : 's'} today for another roll: a question, a deck, a quiz or a sim.`;
  }
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const dieFace = n => `<span class="brd-pips">${Array.from({ length: 9 }, (_, k) => `<i${PIPS[n].includes(k + 1) ? ' class="on"' : ''}></i>`).join('')}</span>`;

  // Rook's pace in words: 2.5 → "2½", 2.94 → "about 3", 5 → "5".
  const speedText = n => { const h = Math.round((Number(n) || 2.5) * 2) / 2; return (h === n ? '' : 'about ') + String(h).replace('.5', '½'); };
  // The rules (api/_board.js has the same ones).
  function rulesList(s) {
    const rules = [
      ['die', `<b>Study to earn rolls.</b> Anything you do with Knox’s AI counts: a question, a deck, Quiz Me or a sim Knox builds. The first each day earns a roll, and ${s.moreForSecond} more that day earn a second.`],
      ['rook', `<b>Rook starts when you do,</b> so it's never too late to join. He moves ${speedText(s.rookPerDay)} spaces a day.`],
      ['clock', `<b>Joining late?</b> Rook has to finish by February 7, so he hurries, but you start with catch-up rolls to keep up.${s.started ? '' : s.catchUpNow ? ` Start today: +${s.catchUpNow}.` : ''} Missed a few days? Your first question back earns a bonus roll.`],
      ['sled', `<b>Sleds slide you ahead.</b> Thin ice ${ic('snowflake')} slides you back.`],
      ['gift', `<b>Pass a gift to win it,</b> but Rook grabs any gift he reaches first.`],
      ['flag', `<b>Land exactly on ${s.spaces} to finish.</b> Roll too high and you bounce back (but never onto thin ice).`],
      ['trophy', `<b>Beat Rook for ${esc(s.beatRookPrize.label)}.</b> If Rook gets there first, he takes back the board gifts you haven't used, so use them!`],
    ];
    return `<ol class="brd-rules">${rules.map(([icon, text]) => `<li><span class="brd-rule-ic">${ic(icon)}</span><span>${text}</span></li>`).join('')}</ol>`;
  }
  const tookText = t => {
    const parts = [t?.boost && `${t.boost} Boost${t.boost === 1 ? '' : 's'}`, t?.rush && `${t.rush} Rush Hour${t.rush === 1 ? '' : 's'}`, t?.shields && `${t.shields} Flame Shield${t.shields === 1 ? '' : 's'}`].filter(Boolean);
    return parts.length ? `He took back ${parts.join(', ')}.` : "You'd already used your board gifts, so he got nothing!";
  };
  let showRules = false;
  function rulesScreen(s) {
    return `
      <div class="brd-head">
        <span class="brd-badge">${ic('die')} January event</span>
        <h2 id="brdTitle">How to <span>beat Rook.</span></h2>
      </div>
      ${rulesList(s)}
      <button type="button" class="brd-roll-btn brd-rules-go" data-rules-done>${s.rolled || s.pos ? 'Back to the board' : "Let's play"}</button>`;
  }

  function render() {
    if (!wrap) return;
    if (showRules) { wrap.querySelector('.ff-body').innerHTML = rulesScreen(state); return; }
    const s = state, body = wrap.querySelector('.ff-body');
    const tiles = Array.from({ length: s.spaces }, (_, k) => tile(k + 1, s)).join('');
    const canRoll = s.rolls > 0 && !s.finished && s.open;
    body.innerHTML = `
      <div class="brd-head">
        <div class="brd-head-row"><span class="brd-badge">${ic('die')} January event</span><button type="button" class="brd-rules-btn" data-rules>${ic('book')} How to play</button></div>
        <h2 id="brdTitle">Race Rook to <span>the finish.</span></h2>
        <p>Study to earn dice rolls. Beat Rook to space ${s.spaces} for <b>${esc(s.beatRookPrize.label)}</b>. If he wins, he takes back your board gifts!</p>
      </div>
      <div class="brd-score">
        <div class="brd-who you"><span class="brd-face">${ic('fox')}</span><span><small>You</small><b>${s.pos ? 'Space ' + s.pos : 'Start'}</b></span></div>
        <div class="brd-lead${s.pos >= s.rook ? ' ahead' : ''}">${esc(lead(s))}</div>
        <div class="brd-who rook"><span><small>Rook</small><b>${s.rook ? 'Space ' + s.rook : 'Start'}</b></span><span class="brd-face">${ic('rook')}</span></div>
      </div>
      ${s.rookWon && !s.beatRook ? `<div class="brd-rookwon">${ic('rook')}<span><b>Rook reached ${s.spaces} first.</b> ${esc(tookText(s.rookWon.took))} You can still finish for the Finish badge.</span></div>` : ''}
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
          <small>${s.finished ? (s.beatRook ? 'Your prizes are on your account.' : 'Nice finish! The Finish badge is yours.') : esc(rollHelp(s))}</small>
        </div>
      </div>
      <p class="brd-gifts-title">Gifts on the board</p>
      <div class="brd-gifts">${s.gifts.map(g => `<span class="brd-gift${g.got ? ' got' : g.rook ? ' took' : ''}" title="${esc(g.label)}">${ic(g.icon)}<b>${g.n}</b><small>${esc(g.label)}</small>${g.got ? '<em>Won</em>' : g.rook ? '<em class="rk">Rook took it</em>' : ''}</span>`).join('')}
        <span class="brd-gift big${s.beatRook ? ' got' : ''}">${ic(s.beatRookPrize.icon)}<b>Beat Rook</b><small>${esc(s.beatRookPrize.label)}</small>${s.beatRook ? '<em>Won</em>' : ''}</span></div>
      <p class="brd-gifts-title">Rules</p>
      ${rulesList(s)}
      ${s.demo ? '<p class="brd-how"><em>Demo: nothing is saved, and each roll counts as a day.</em></p>' : ''}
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
    rolling = true; rollSeq++;
    wrap.querySelectorAll('[data-roll]').forEach(b => { b.disabled = true; });
    const die = wrap.querySelector('.brd-die');
    die.classList.add('spin');
    const shuffle = setInterval(() => { die.innerHTML = dieFace(1 + Math.floor(Math.random() * 6)); }, 80);
    let r;
    try { r = demo ? demoRoll() : await api('POST', { board: 'roll', localDay: localDay() }); }
    catch (e) { clearInterval(shuffle); die.classList.remove('spin'); rolling = false; toast(e.message); render(); return; }
    if (r.rookWonNow) { // Rook got to 50 before this roll: nothing rolled; show what happened.
      clearInterval(shuffle); die.classList.remove('spin'); rolling = false;
      state = r; render(); paintPill(); toast(`Rook reached the finish first! ${tookText(r.rookWon?.took)}`, 6000);
      window.updateUsageIndicator?.(); return;
    }
    if (r.catchUpGiven) toast(`Welcome to the race! +${r.catchUpGiven} catch-up roll${r.catchUpGiven === 1 ? '' : 's'} for joining late.`, 4200);
    await wait(500);
    clearInterval(shuffle); die.classList.remove('spin');
    die.innerHTML = dieFace(r.dice);
    window.knoxSound?.play?.('flip');
    await wait(450);
    // Hop space by space, then the sled ride.
    for (const n of r.path) { state.pos = n; place('you', n); await wait(210); }
    if (r.bounce) { toast(`Too high! You needed exactly ${r.dice - r.bounce.over} — bounced back to ${r.bounce.to}.`); await wait(700); }
    if (r.sled) { toast(`Sled ride! Space ${r.sled.from} → ${r.sled.to}`); await wait(250); state.pos = r.sled.to; place('you', r.sled.to); await wait(500); }
    if (r.iceRide) { toast(`Thin ice! You slid back from ${r.iceRide.from} to ${r.iceRide.to}.`); await wait(250); state.pos = r.iceRide.to; place('you', r.iceRide.to); await wait(600); }
    if (r.demo && r.rook !== r.rookFrom) { state.rook = r.rook; place('rook', r.rook); await wait(400); }
    state = { ...r, lastDice: r.dice };
    rolling = false;
    render(); paintPill();
    const grabbed = r.grabbed?.length ? `Rook already grabbed ${r.grabbed.map(g => g.label.replace(/^A /, 'the ')).join(' and ')}!` : '';
    if (r.prizes?.length) celebrate(r);
    else if (r.finishedNow) toast('You finished the board! The Finish badge is yours.', 5200);
    else if (grabbed) toast(grabbed, 4200);
    else if (r.rookWon && !state.beatRook && r.demo && !r.finishedNow && r.rook >= r.spaces && r.rookFrom < r.spaces) toast(`Rook reached the finish first! ${tookText(r.rookWon.took)}`, 6000);
    else if (!r.bounce && !r.iceRide && !r.sled) toast(`You rolled a ${r.dice}!`);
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
    // Mid-sentence after "You won": "A Boost" reads "a Boost".
    const won = head === 'You won';
    toast(`${head} ${r.prizes.map(p => won ? p.label.replace(/^A /, 'a ') : p.label).join(' + ')}`, 5200);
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
      if (e.target.closest('[data-rules]')) { showRules = true; render(); wrap.querySelector('.ff-card').scrollTop = 0; }
      if (e.target.closest('[data-rules-done]')) { showRules = false; try { localStorage.setItem('knoxBoardRules', '1'); } catch (e2) {} render(); }
      if (e.target.closest('[data-test-rolls]')) api('POST', { board: 'testRolls', localDay: localDay() }).then(d => { state = d; render(); paintPill(); toast('Preview: 3 rolls added.'); }, e2 => toast(e2.message));
    });
    document.addEventListener('keydown', onKey, true);
    addEventListener('resize', onResize);
    document.body.append(wrap);
    const card = wrap.querySelector('.ff-card'); card.tabIndex = -1; card.focus({ preventScroll: true });
    showRules = false; try { showRules = !localStorage.getItem('knoxBoardRules'); } catch (e2) {}
    // Show the board you already have right away (read at sign-in, or saved from last time).
    const had = !demo && !state ? savedBoard() : null;
    if (had) state = had;
    if (state) render();
    try { if (!demo || !state) { await load(); if (wrap && !rolling) render(); } }
    catch (e) { if (wrap && e.name !== 'AbortError' && !state) wrap.querySelector('.ff-body').innerHTML = `<p class="brd-error">${esc(e.message)}</p>`; }
  }

  // A question earned a roll: say so, with a button straight to the board.
  function earned(d = {}) {
    if (!active()) return;
    const n = Math.max(1, Math.floor(Number(d.boardRolls)) || 1), late = Number(d.boardCatchUp) || 0;
    if (state && !state.demo) { state.rolls = Math.min(10, state.rolls + n); if (late) { state.started = true; state.catchUpNow = 0; } if (wrap) render(); paintPill(); }
    let el = document.getElementById('brdEarned');
    if (!el) {
      el = document.createElement('button'); el.type = 'button'; el.id = 'brdEarned'; el.className = 'brd-earned';
      el.addEventListener('click', () => { el.classList.remove('show'); open(); });
      document.body.append(el);
    }
    const head = late ? `Welcome to the race! +${n} rolls` : d.boardComeback ? `Welcome back! +${n} rolls` : n > 1 ? `You earned ${n} dice rolls!` : 'You earned a dice roll!';
    const sub = late ? `Including ${late} catch-up roll${late === 1 ? '' : 's'} for joining late` : d.boardComeback ? 'A bonus roll for coming back' : 'Tap to roll on the board';
    el.innerHTML = `${ic('die')}<span><b>${esc(head)}</b><small>${esc(sub)}</small></span>`;
    // Top center of the page area beside the sidebar (user, Dec 10: it sat at the bottom, off
    // center, over the end of the answer). The same spot after a question, a deck, a quiz or a sim.
    const col = document.getElementById('mainColumn')?.getBoundingClientRect();
    const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
    el.style.setProperty('--brd-x', col && col.width ? Math.round((col.left + col.width / 2) / z) + 'px' : '50%');
    // Below the Winter tip at the top of the home screen, or a Flashcards message ("Knox made 8
    // cards…"), when one shows there: never over it.
    const place = () => {
      const tip = [...document.querySelectorAll('.fall-tip, .fc-toast.show')].map(t => t.getBoundingClientRect()).filter(t => t.height && t.bottom > 0 && t.top < 80).sort((a, b) => b.bottom - a.bottom)[0];
      el.style.setProperty('--brd-top', tip ? Math.round(tip.bottom / z + 10) + 'px' : '16px');
    };
    // Not over the open study bar panel (its × is right there): it waits until that closes.
    const busy = () => document.getElementById('usageInfoModal')?.classList.contains('open');
    const show = tries => {
      if (busy() && tries > 0) { el._t = setTimeout(() => show(tries - 1), 700); return; }
      if (busy()) return;
      place(); requestAnimationFrame(() => el.classList.add('show'));
      el._t = setTimeout(() => el.classList.remove('show'), 7000);
    };
    clearTimeout(el._t); el._t = setTimeout(() => show(60), 300); // a deck's own message lands first
  }

  // The Ambassador Update Center's Private only settings (app.html): 3 more rolls on its own board.
  async function addTestRolls() { const d = await api('POST', { board: 'testRolls', localDay: localDay() }); state = d; if (wrap) render(); paintPill(); return d; }
  window.knoxBoard = { open, active, earned, close, addTestRolls };
  // Signed in during the event: read the board quietly so the button shows your rolls.
  addEventListener('knox-auth-changed', () => {
    state = demo ? state : null; close(); paintPill();
    if (window.currentUser && active() && !demo) setTimeout(() => { if (window.currentUser && !state) load().catch(() => {}); }, 150);
  });
  if (demo) addEventListener('load', () => { load().catch(() => {}); });
  if (demo && new URLSearchParams(location.search).get('board') === 'demo') addEventListener('load', () => setTimeout(open, 600));
})();
