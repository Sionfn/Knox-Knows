// advent.js — the Knox Advent Calendar (December 2026 study event).
//
// 25 doors, December 1–25. An Ask Knox answer or a Learn step unlocks that day’s
// door, and opening it gives its surprise: bonus questions, Flame Shields,
// the ❄️ Frost and ❤️ Ruby flames, and the big present behind door 25. Every
// door also has a little winter fact or study tip. The server
// (api/flame-fest.js, ?event=advent) keeps the doors and checks every open.
//
//   window.knoxAdvent.open()     — open the calendar (sidebar card, intro)
//   window.knoxAdvent.active()   — true in December (and on the preview)
//   ?advent=demo                 — a pretend December 9, for trying it early
//                                  (nothing is saved)
(function () {
  const pad = n => String(n).padStart(2, '0');
  const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  let demo = new URLSearchParams(location.search).get('advent') === 'demo';
  try { if (demo) sessionStorage.setItem('knoxAdventDemo', '1'); else demo = sessionStorage.getItem('knoxAdventDemo') === '1'; } catch (e) {}
  const preview = /preview|localhost|127\.0\.0\.1/.test(location.hostname);
  // Before December the preview shows the demo, so the calendar can be tried.
  const today = () => demo ? '2026-12-25' : localDay();
  const season = () => localDay() >= '2026-12-01' && Date.now() < Date.parse('2027-01-01T12:00:00Z');
  const forcedDemo = demo;
  if (preview && !season()) demo = true;
  // The preview's practice calendar ends at midnight on Dec 1, even in a tab opened before then.
  const endPractice = () => { if (demo && !forcedDemo && season()) { demo = false; state = null; bags = null; } };
  const active = () => demo || season();
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ki = html => window.KI?.fill ? window.KI.fill(html) : html;

  // A winter fact or study tip behind every door.
  const TREATS = [
    'Snowflakes have six sides because of how water molecules link up as they freeze.',
    'Study tip: explain today’s topic out loud as if you were teaching Knox. Gaps show up fast.',
    'Reindeer eyes turn from gold in summer to blue in winter to see better in the dark.',
    'Study tip: 25 minutes of focus, then a 5-minute break. Repeat. That’s the Pomodoro method.',
    'The first artificial Christmas trees were made in Germany from dyed goose feathers.',
    'Study tip: quiz yourself before you reread. Pulling an answer from memory makes it stick.',
    'The tradition of the Advent calendar started in Germany in the 1800s.',
    'Study tip: put your phone in another room while you study. Out of sight, out of mind.',
    'An average snowflake falls at about 3 miles per hour.',
    'Study tip: sleep is when your brain saves what you learned. Don’t trade it for cramming.',
    'Penguins live almost entirely in the Southern Hemisphere, so polar bears never meet them in the wild.',
    'Study tip: mix up topics when you practice. Switching subjects helps you remember both.',
    'Candy canes were around for centuries before they got their red stripes, in the early 1900s.',
    'Study tip: write a question on one side of a card and the answer on the other. Knox can help!',
    'The Arctic tern flies from the Arctic to Antarctica and back every year, the longest migration of any animal.',
    'Study tip: start with the hardest assignment while your brain is fresh.',
    'Most of the world’s fresh water is frozen in ice sheets and glaciers.',
    'Study tip: when you’re stuck, try drawing the problem. A quick sketch can unlock it.',
    'The largest snowflake ever reported was said to be 15 inches wide, in Montana in 1887.',
    'Study tip: review your notes the same day. A quick look now saves hours before a test.',
    'Hot chocolate goes back over 3,000 years, to cacao drinks in ancient Mesoamerica.',
    'Study tip: set one small goal for each study session, like “finish 10 flashcards.”',
    'A group of owls is called a parliament.',
    'Study tip: celebrate your streak. Small wins every day add up to big ones.',
    'Merry Christmas from Knox! Thanks for studying with us all month.',
  ];

  // ── Data ────────────────────────────────────────────────────────────────
  let state = null, error = '', busy = 0;
  let account = new AbortController();
  function demoState() {
    const studied = Array.from({ length: 25 }, (_, k) => k + 1), opened = []; // the preview: every door closed and ready to open
    // The same prizes as the server (api/flame-fest.js BIG / adventPrize), for your own plan.
    const tier = ['plus', 'mega'].includes(window.userTier) ? window.userTier : 'free';
    const PRIZES = {
      free: { 4: '⏰ Half-price questions for 24 hours', 6: '🛡️ Flame Shield', 13: '+10 bonus questions + 🛡️ Flame Shield', 16: '⚡ Unlimited questions for 24 hours', 20: '🛡️ Flame Shield', 24: '+15 bonus questions + 🛡️ Flame Shield', 25: '🎁 A week of Knox Plus', small: '+5 bonus questions' },
      plus: { 4: '⏰ Half-price photos for 24 hours', 6: '🛡️ Flame Shield', 13: '+20 photo credits + 🛡️🛡️ 2 Flame Shields', 16: '⚡ Unlimited photos for 24 hours', 20: '🛡️🛡️ 2 Flame Shields', 24: '+30 photo credits + 🛡️🛡️🛡️ 3 Flame Shields', 25: '🎁 7 days of Mega Knox', small: '+10 photo credits' },
      mega: { 4: '🛍️ 2 blind bags', 6: '🛡️🛡️ 2 Flame Shields', 13: '🛡️🛡️ 2 Flame Shields', 16: '🛍️ 2 blind bags', 20: '🛡️🛡️ 2 Flame Shields', 24: '🛡️🛡️🛡️ 3 Flame Shields', 25: '🎁 A Mega Knox week to gift a friend', small: '' },
    }[tier];
    const label = n => {
      if ([9, 19, 23].includes(n)) return '🛍️ 3 blind bags';
      const p = n === 7 ? '❄️ Frost Flame' : n === 17 ? '❤️ Ruby Flame' : PRIZES[n] || PRIZES.small;
      return !p ? '🛍️ A Knox blind bag' : /blind bags$/.test(p) ? p : p + ' + 🛍️ Blind bag';
    };
    return { demo: true, tier, shields: 1, giftCode: '', doors: Array.from({ length: 25 }, (_, k) => { const n = k + 1; return { n, day: `2026-12-${pad(n)}`, studied: studied.includes(n), opened: opened.includes(n), label: label(n) }; }) };
  }
  async function api(method, body, signal = account.signal) {
    const user = window.currentUser;
    if (!user?.getIdToken) throw new Error('Sign in to open your Advent Calendar.');
    const token = await user.getIdToken();
    signal.throwIfAborted();
    const test = (() => { try { return sessionStorage.getItem('knoxFlameTest') === '1'; } catch (e) { return false; } })();
    const r = await fetch('/api/flame-fest' + (method === 'GET' ? '?event=advent' : ''), {
      method, signal, headers: { 'Authorization': 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(test ? { 'X-Knox-Flame-Test': '1' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const j = await r.json().catch(() => ({}));
    signal.throwIfAborted();
    if (!r.ok) throw new Error(j.error || 'The Advent Calendar is busy right now. Please try again.');
    return j;
  }
  // The last doors and bags, kept for this tab: reopening the calendar (or
  // reloading the page) shows them at once, then quietly refreshes.
  const cacheKey = kind => 'knoxAdvent.' + kind + '.' + (window.currentUser?.uid || 'guest');
  const saveCache = (kind, v) => { try { if (v && !v.demo && window.currentUser) sessionStorage.setItem(cacheKey(kind), JSON.stringify(v)); } catch (e) {} };
  const readCache = kind => { try { return window.currentUser ? JSON.parse(sessionStorage.getItem(cacheKey(kind)) || 'null') : null; } catch (e) { return null; } };
  // Active 24-hour passes (doors 4 and 16) show on the credits pill.
  const notePasses = () => { if (!state?.passes) return; window._knoxPass = state.passes; window.updateUsageIndicator?.(); };
  // One request at a time, shared by the sidebar count and the calendar.
  let loading = null;
  function load() {
    endPractice();
    if (demo) { state = state?.demo ? state : demoState(); return Promise.resolve(); }
    if (loading) return loading;
    const signal = account.signal;
    error = '';
    const p = loading = api('GET', undefined, signal)
      .then(data => { if (!signal.aborted) { state = data; saveCache('doors', data); notePasses(); } }, e => { if (!signal.aborted) error = e.message; })
      .finally(() => { if (loading === p) loading = null; });
    return p;
  }

  // ── The calendar ─────────────────────────────────────────────────────────
  let wrap = null;
  // The look of each door: open, ready to open, today (study first), missed, or later.
  function doorState(d) {
    if (d.opened) return 'open';
    if (d.studied && d.day <= today()) return 'ready';
    if (d.day === today()) return 'today';
    if (d.day < today()) return 'missed';
    return 'later';
  }
  // The door's prize as one icon: its first emoji (bonus questions show the credits coin).
  // A blind bag prize shows the real Knox pack (not an emoji).
  const PACK = '<img class="adv-pack" src="/bags/knox-pack.webp" alt="" draggable="false">';
  const prizeIcon = label => {
    // The two flame prizes show the flame itself, in its color (not a snowflake or a heart).
    // The real animated flame (flamefest.js draws it): snow for Frost, a cut gem for Ruby.
    if (/Frost Flame/.test(label)) return '<span class="knox-flame" data-look="frost" aria-hidden="true">🔥</span>';
    if (/Ruby Flame/.test(label)) return '<span class="knox-flame" data-look="ruby" aria-hidden="true">🔥</span>';
    const e = (String(label).match(/\p{Extended_Pictographic}\uFE0F?/u) || ['🪙'])[0]; return /^🛍/u.test(e) ? PACK : e;
  };
  // A little Christmas drawing in the corner of every door (flat Knox colors, no emoji).
  const DECO = [
    '<g fill="none" stroke="#1CB0F6" stroke-width="2" stroke-linecap="round"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M9.6 4.6 12 6.6l2.4-2M9.6 19.4 12 17.4l2.4 2"/></g>', // snowflake
    '<ellipse cx="7.6" cy="14.5" rx="5.6" ry="3" transform="rotate(-35 7.6 14.5)" fill="#1FA45A" stroke="#157A41" stroke-width="1.4"/><ellipse cx="16.4" cy="14.5" rx="5.6" ry="3" transform="rotate(35 16.4 14.5)" fill="#1FA45A" stroke="#157A41" stroke-width="1.4"/><g fill="#E5383B" stroke="#B3202A" stroke-width="1.2"><circle cx="9.8" cy="10.6" r="2.3"/><circle cx="14.2" cy="10.6" r="2.3"/><circle cx="12" cy="7.4" r="2.3"/></g>', // holly
    '<path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9Z" fill="#FFD23F" stroke="#E0A100" stroke-width="1.5" stroke-linejoin="round"/>', // star
    '<path d="M12 2.8 16.8 9.5h-2.4L19 15.8H5l4.6-6.3H7.2Z" fill="#1FA45A" stroke="#157A41" stroke-width="1.4" stroke-linejoin="round"/><rect x="10.4" y="15.8" width="3.2" height="4.6" rx=".6" fill="#A0622D"/><circle cx="10.6" cy="12.6" r="1.1" fill="#E5383B"/><circle cx="13.8" cy="10.2" r="1.1" fill="#FFD23F"/>', // tree
    '<rect x="9.8" y="3" width="4.4" height="3.4" rx="1" fill="#F2B705" stroke="#B98500" stroke-width="1.2"/><circle cx="12" cy="14" r="7.2" fill="#E5383B" stroke="#B3202A" stroke-width="1.4"/><path d="M5.3 13.3c2.2 1.5 4.5 1.5 6.7 0s4.5-1.5 6.7 0" fill="none" stroke="#fff" stroke-width="1.7"/>', // ornament
    '<path d="M15 21V8.2a3.5 3.5 0 0 0-7 0" fill="none" stroke="#B3202A" stroke-width="4.8" stroke-linecap="round"/><path d="M15 21V8.2a3.5 3.5 0 0 0-7 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M15 21V8.2a3.5 3.5 0 0 0-7 0" fill="none" stroke="#E5383B" stroke-width="3" stroke-dasharray="2.2 2.2"/>', // candy cane
    '<path d="M12 4.2a5.6 5.6 0 0 0-5.6 5.6v4.1L4.4 17.2h15.2l-2-3.3V9.8A5.6 5.6 0 0 0 12 4.2Z" fill="#F2B705" stroke="#B98500" stroke-width="1.4" stroke-linejoin="round"/><circle cx="12" cy="19.3" r="2" fill="#B98500"/><circle cx="12" cy="3.6" r="1.4" fill="#E5383B"/>', // bell
    '<rect x="4" y="9.5" width="16" height="11" rx="2" fill="#E5383B" stroke="#B3202A" stroke-width="1.4"/><rect x="10.5" y="9.5" width="3" height="11" fill="#1FA45A"/><path d="M12 9.5c-1.8-3.8-6-4-6-1.6s4 1.6 6 1.6Zm0 0c1.8-3.8 6-4 6-1.6s-4 1.6-6 1.6Z" fill="#1FA45A" stroke="#157A41" stroke-width="1.2" stroke-linejoin="round"/>', // present
    '<path d="M9 7h7v8c0 1-.4 1.8-1.2 2.3l-3.6 2.7a3.2 3.2 0 0 1-4.3-4.7L9 13.4Z" fill="#E5383B" stroke="#B3202A" stroke-width="1.4" stroke-linejoin="round"/><rect x="8.2" y="3" width="8.6" height="4.6" rx="1.3" fill="#fff" stroke="#B9C9D8" stroke-width="1.3"/>', // stocking
    '<circle cx="12" cy="15.6" r="5.2" fill="#fff" stroke="#9DB4C8" stroke-width="1.4"/><circle cx="12" cy="7.4" r="3.7" fill="#fff" stroke="#9DB4C8" stroke-width="1.4"/><path d="M8.6 11h6.8" stroke="#E5383B" stroke-width="2.2" stroke-linecap="round"/><path d="M12.2 7.9h2.8" stroke="#FF6B00" stroke-width="1.7" stroke-linecap="round"/><circle cx="10.8" cy="6.5" r=".75" fill="#4B4B4B"/><circle cx="13.2" cy="6.5" r=".75" fill="#4B4B4B"/>', // snowman
    '<path d="M12 2.8a3 3 0 0 1 2.1 5.1H18a1.6 1.6 0 0 1 0 3.2h-3v2.3l2.6 4.6a1.6 1.6 0 0 1-2.8 1.6L12 15.5l-2.8 4.1a1.6 1.6 0 0 1-2.8-1.6L9 13.4v-2.3H6a1.6 1.6 0 0 1 0-3.2h3.9A3 3 0 0 1 12 2.8Z" fill="#C97B3C" stroke="#8B5A2B" stroke-width="1.3" stroke-linejoin="round"/><circle cx="12" cy="10.4" r=".85" fill="#fff"/><circle cx="12" cy="13" r=".85" fill="#fff"/>', // gingerbread
  ];
  const deco = n => `<svg class="adv-deco" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${DECO[n === 25 ? 2 : (n - 1) % DECO.length]}</svg>`;
  // Odd doors red, even doors green, door 25 gold — the prize card matches its door.
  const doorColor = n => n === 25 ? 'gold' : n % 2 ? 'red' : 'green';
  function door(d) {
    const s = doorState(d), big = d.n === 25;
    const inner = s === 'open' ? `<span class="adv-prize">${prizeIcon(d.label)}</span><span class="adv-n">${d.n}</span>`
      : s === 'ready' ? `<span class="adv-n">${d.n}</span><span class="adv-cta">Open!</span>`
      : s === 'today' ? `<span class="adv-n">${d.n}</span><span class="adv-cta">Study today</span>`
      : s === 'missed' ? `<span class="adv-n">${d.n}</span><span class="adv-cta">❄️ Missed</span>`
      : `<span class="adv-n">${d.n}</span>`;
    const name = s === 'open' ? `Door ${d.n}, opened: ${d.label}` : s === 'ready' ? `Door ${d.n}, ready to open` : s === 'today' ? `Door ${d.n}: study today to open it` : s === 'missed' ? `Door ${d.n}, missed` : `Door ${d.n}, opens December ${d.n}`;
    const rb = doorColor(d.n);
    return `<button type="button" class="adv-door is-${s} rb-${rb}${big ? ' is-big' : ''}" data-door="${d.n}" aria-label="${esc(name)}"${s === 'later' ? ' aria-disabled="true"' : ''}>${deco(d.n)}${inner}</button>`;
  }
  let shown = '';
  function paint(card, html) { if (html !== shown) { shown = html; card.innerHTML = html; } }
  function render() {
    if (!wrap) return;
    const card = wrap.querySelector('.adv-card');
    // Still loading: the calendar's own shape (25 plain doors), filled in when it arrives.
    if (!state && !error) { paint(card, ki(head() + `<div class="adv-meta"><span>Unwrapping your calendar…</span></div>${bagsPanel()}<div class="adv-grid is-loading">${Array.from({ length: 25 }, (_, k) => `<span class="adv-door is-later is-skel${k === 24 ? ' is-big' : ''}">${deco(k + 1)}<span class="adv-n">${k + 1}</span></span>`).join('')}</div>`)); return; }
    if (error && !state) { paint(card, head() + `<p class="adv-note">${esc(error)}</p><div class="adv-actions"><button type="button" class="adv-btn" data-retry>Try again</button></div>`); return; }
    const doors = state.doors, opened = doors.filter(d => d.opened).length;
    paint(card, ki(head() +
      (state.demo ? '<p class="adv-practice"><b>Practice calendar:</b> try every door here, but nothing is saved and no prizes are given.</p>' : '') +
      `<div class="adv-meta"><span><b>${opened}</b> of 25 opened</span><span>🛡️ <b>${state.shields || 0}</b> Flame Shield${state.shields === 1 ? '' : 's'}</span></div>` +
      bagsPanel() +
      `<div class="adv-grid">${doors.map(door).join('')}</div>` +
      (state.giftCode ? `<p class="adv-gift">🎁 Your Mega Knox week for a friend: <a href="/redeem?code=${esc(state.giftCode)}" target="_blank" rel="noopener">knoxknowsapp.com/redeem?code=${esc(state.giftCode)}</a></p>` : '') +
      `<p class="adv-note">Ask Knox a question or do a Learn step from December 1–25 to open that day’s door. Open your doors by December 31. Missed a day? A 🛡️ Flame Shield saves it.</p>`));
    window.knoxFlameFest?.applyFlameStyle?.(); // the Frost / Ruby flame prizes on opened doors
  }
  // Your blind bags live here: every door has one, and you tear them open
  // right on the calendar (the 3D bag, bags.js / bags3d.js).
  let bags = null;
  function bagsPanel() {
    if (!window.knoxBags) return '';
    const n = bags?.unlimited ? '∞' : bags?.unopened || 0, owned = bags ? Object.keys(bags.got || {}).length : 0;
    return `<div class="adv-bagbox${n ? ' has-bags' : ''}${bags ? '' : ' is-loading'}">
      <div class="adv-bagpic" aria-hidden="true"><img src="/bags/knox-pack.webp" alt="" draggable="false">${n ? `<b class="adv-bagn">${n === '∞' ? '∞' : n}</b>` : ''}</div>
      <div class="adv-bagcopy"><b>${!bags ? 'Your blind bags' : bags.unlimited ? 'Unlimited test bags!' : n ? `${n} blind bag${n === 1 ? '' : 's'} to open!` : 'No blind bags right now'}</b>
        <span>${bags ? `${owned} of 12 Knox’s Christmas figures collected. ` : ''}Every door has a bag inside, and you earn one for every 10 questions too.</span></div>
      <div class="adv-bagbtns"><button type="button" class="adv-btn adv-btn-bag" data-open-bag${n ? '' : ' disabled'}>${PACK}Open a bag</button><button type="button" class="adv-bags" data-bags>My collection</button></div>
    </div>`;
  }
  function refreshBags(fresh) {
    const signal = account.signal;
    return (window.knoxBags?.status?.(fresh) || Promise.resolve(null)).then(s => { if (!signal.aborted) { bags = s; saveCache('bags', s); render(); syncCount(); } }).catch(() => {});
  }
  // The pack art loads with the page, so it's ready the moment the calendar opens.
  try { new Image().src = '/bags/knox-pack.webp'; } catch (e) {}
  function openBagHere() {
    const screen = wrap;
    window.knoxBags?.openHere?.({
      done: s => {
        if (wrap !== screen) return;
        if (s) bags = s;
        render(); syncCount();
        wrap?.querySelector('[data-open-bag]:not([disabled]), .adv-x')?.focus();
      },
    });
  }
  const head = () => `<button type="button" class="adv-x" data-close aria-label="Close">✕</button><div class="adv-head"><span class="adv-badge">🎄 December event</span><h2 id="advTitle">Knox <span>Advent Calendar</span></h2><p>A surprise behind every door. Door 25 is the big present!</p></div>`;

  // The prize card after a door opens (or when you look at an opened one).
  function reveal(d, fresh) {
    const pop = document.createElement('div');
    pop.className = 'adv-reveal';
    // Each prize on its own row (icon + what it is), then the door's fact or study tip in its own box.
    const prizes = String(d.label).split(/\s\+\s/).map(x => x.trim()).filter(Boolean);
    // A 24-hour pass says it's on and when it ends.
    const passNote = item => {
      if (!/24 hours/.test(item)) return '';
      const until = /unlimited/i.test(item) ? state?.passes?.unlimitedUntil : state?.passes?.halfUntil;
      return until > Date.now() ? `<small>On now · ends ${esc(window.knoxPassEndText ? window.knoxPassEndText(until) : new Date(until).toLocaleString())}</small>` : '';
    };
    const row = item => {
      const bagItem = /blind bag/i.test(item);
      const text = item.replace(/\p{Extended_Pictographic}️?\s*/gu, '').trim();
      return `<li class="adv-prize-row${bagItem ? ' is-bag' : ''}"><span class="adv-prize-ic" aria-hidden="true">${bagItem ? PACK : prizeIcon(item)}</span><span class="adv-prize-txt"><b>${esc(bagItem ? (/\d/.test(text) ? text : 'A Knox blind bag') : text)}</b>${bagItem && fresh ? '<small>Waiting for you at the top of the calendar</small>' : passNote(item)}</span></li>`;
    };
    const treat = TREATS[d.n - 1], tip = /^Study tip:\s*/i.test(treat);
    pop.innerHTML = ki(`<div class="adv-reveal-card rv-${doorColor(d.n)}" role="dialog" aria-modal="true" aria-labelledby="advRevealT"><span class="adv-reveal-n">Door ${d.n}</span><h3 id="advRevealT">${fresh ? (prizes.length > 1 ? 'You got:' : 'You got') : 'Behind this door:'}</h3><ul class="adv-prizes">${prizes.map(row).join('')}</ul><div class="adv-fact"><span class="adv-fact-label">${tip ? 'Study tip' : d.n === 25 ? 'From Knox' : 'Winter fact'}</span><p>${esc(treat.replace(/^Study tip:\s*/i, '').replace(/^\w/, c => c.toUpperCase()))}</p></div><button type="button" class="adv-btn" data-done>${fresh ? 'Back to my calendar' : 'Close'}</button></div>`);
    const bag = fresh && /blind bag/i.test(d.label);
    const done = () => {
      pop.remove();
      // A new bag: point at the bag banner so it's easy to find.
      const box = bag && wrap?.querySelector('.adv-bagbox.has-bags');
      if (box) { box.classList.remove('adv-bag-new'); void box.offsetWidth; box.classList.add('adv-bag-new'); box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); box.querySelector('[data-open-bag]')?.focus({ preventScroll: true }); }
      else wrap?.querySelector(`[data-door="${d.n}"]`)?.focus();
    };
    window.knoxFlameFest?.applyFlameStyle?.(); // draws the Frost / Ruby flame prizes
    pop.addEventListener('click', e => { if (e.target === pop || e.target.closest('[data-done]')) done(); });
    pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); done(); } });
    wrap.append(pop);
    pop.querySelector('[data-done]').focus();
  }
  async function openDoor(n) {
    const d = state?.doors?.[n - 1]; if (!d || busy) return;
    const s = doorState(d);
    if (s === 'open') { reveal(d, false); return; }
    const btn = wrap.querySelector(`[data-door="${n}"]`);
    const nudge = t => { const note = wrap.querySelector('.adv-note'); if (note) { note.textContent = t; note.classList.add('adv-flash'); setTimeout(() => note.classList.remove('adv-flash'), 1200); } };
    if (s === 'later') { nudge(`Door ${n} opens on December ${n}. Come back then!`); return; }
    if (s === 'today') { nudge('Ask Knox a question or do a Learn step today, then come back to open this door.'); return; }
    if (s === 'missed') { nudge(`You didn’t study on December ${n}, so this door stays shut. A 🛡️ Flame Shield saves a missed day next time.`); return; }
    const screen = wrap, signal = account.signal;
    busy = n;
    btn?.classList.add('is-opening');
    try {
      if (demo) { await new Promise(r => setTimeout(r, 450)); d.opened = true; }
      else {
        const data = await api('POST', { advent: 'open', door: n }, signal);
        if (signal.aborted) return;
        state = data; saveCache('doors', data); notePasses();
        window.knoxRefreshPlan?.();
        window.loadStreak?.(window.currentUser?.uid); // new Flame Shields / flame look show at once
        window.knoxFlameFest?.applyFlameStyle?.(state.flameStyle);
      }
      if (signal.aborted || wrap !== screen) return;
      const fresh = state.doors[n - 1];
      render(); refreshBags(true); syncCount();
      reveal(fresh, true);
      window.knoxSound?.play('reward');
    } catch (e) {
      if (!signal.aborted && wrap === screen) { btn?.classList.remove('is-opening'); nudge(e.message); }
    } finally { if (!signal.aborted) busy = 0; }
  }

  // ── Open / close ─────────────────────────────────────────────────────────
  let lastFocus = null;
  async function open() {
    endPractice();
    if (!window.currentUser && !demo) { window.openAuthModal?.('signup'); return; }
    if (wrap) return;
    lastFocus = document.activeElement;
    wrap = document.createElement('div');
    wrap.className = 'adv-wrap';
    wrap.innerHTML = '<div class="adv-card" role="dialog" aria-modal="true" aria-labelledby="advTitle"></div>';
    wrap.addEventListener('click', e => {
      if (e.target === wrap || e.target.closest('[data-close]')) { close(); return; }
      if (e.target.closest('[data-retry]')) { load().then(render); return; }
      if (e.target.closest('[data-open-bag]')) { openBagHere(); return; }
      if (e.target.closest('[data-bags]')) { window.knoxBags?.open(); return; }
      const d = e.target.closest('[data-door]'); if (d) openDoor(+d.dataset.door);
    });
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    document.body.append(wrap);
    shown = '';
    // Never a loading flash when we can avoid it: the demo is made right here, and
    // a real calendar uses this tab's last copy while the fresh one loads.
    if (!state) state = demo ? demoState() : readCache('doors');
    if (!bags) bags = readCache('bags');
    render(); // right away: the doors we already have, or the calendar's shape while they load
    const screen = wrap, had = !!state;
    wrap.querySelector('.adv-door.is-ready, .adv-x')?.focus();
    // The 3D bag (three.js) loads once the calendar is on screen, so opening never stutters.
    setTimeout(() => { if (wrap === screen) window.knoxBagStage?.preload?.(); }, 700);
    await Promise.all([load(), refreshBags(had)]);
    if (wrap !== screen) return;
    render(); syncCount();
    if (!had) wrap.querySelector('.adv-door.is-ready, .adv-x')?.focus();
  }
  function close() { if (!wrap) return; wrap.remove(); wrap = null; shown = ''; lastFocus?.focus?.(); syncCount(); }
  addEventListener('knox-auth-changed', () => {
    account.abort();
    account = new AbortController();
    state = bags = null; loading = null;
    error = ''; busy = 0;
    close(); syncCards(); syncCount();
    setTimeout(prefetch, 900); // soon after sign-in, so the calendar is ready before it's opened
  });

  // ── Where it shows up ────────────────────────────────────────────────────
  // The promo cards (app.html) only show while the calendar is on.
  function syncCards() {
    document.querySelectorAll('.sidebar-advent-card').forEach(c => c.classList.toggle('adv-off', !active()));
    // The gift button beside the 🔥 in the sidebar: signed-in students, in December.
    const pill = document.getElementById('adventPill');
    if (pill) pill.hidden = !(active() && window.currentUser);
  }
  // A one-time "the calendar is open" note on the app's welcome screen.
  function intro() {
    if (!active() || !window.currentUser) return;
    let seen = false; try { seen = localStorage.getItem('knoxAdventIntro') === '1'; } catch (e) {}
    if (seen || document.querySelector('.adv-intro')) return;
    const ws = document.getElementById('welcomeScreen'), badge = ws?.querySelector('.welcome-badge');
    if (!badge) return;
    const el = document.createElement('div');
    el.className = 'fall-tip adv-intro';
    el.setAttribute('role', 'note');
    el.innerHTML = ki('<span aria-hidden="true">🎄</span><span class="ft-text"><span class="adv-intro-wide">The Knox Advent Calendar is open! Study each day to open a door.</span><span class="adv-intro-narrow">Study to open a door.</span></span><button type="button" class="ft-btn" aria-label="Open the Knox Advent Calendar"><span class="adv-intro-wide">Open it</span><span class="adv-intro-narrow">Advent</span></button><button type="button" class="ft-x" aria-label="Hide this note" title="Hide">×</button>');
    const hide = () => { el.remove(); try { localStorage.setItem('knoxAdventIntro', '1'); } catch (e) {} };
    el.querySelector('.ft-btn').addEventListener('click', () => { hide(); open(); });
    el.querySelector('.ft-x').addEventListener('click', hide);
    ws.querySelector('.fall-tip:not(.adv-intro)')?.remove(); // one tip at a time
    badge.before(el);
  }
  // ── "Something to open" count, like a phone app's badge ─────────────────
  // On the Advent square in the sidebar and phone menu, and the gift button:
  // doors ready to open + blind bags waiting. The card's line says which.
  function counts() {
    const doors = state ? state.doors.filter(d => doorState(d) === 'ready').length : 0;
    const b = bags && !bags.unlimited ? bags.unopened || 0 : 0;
    return { doors, bags: b, n: doors + b };
  }
  function syncCount() {
    const on = active() && !!window.currentUser, c = on ? counts() : { doors: 0, bags: 0, n: 0 };
    const text = c.n > 9 ? '9+' : String(c.n);
    const line = c.doors && c.bags ? `${c.doors === 1 ? 'A door' : c.doors + ' doors'} and ${c.bags} bag${c.bags === 1 ? '' : 's'} to open`
      : c.doors ? (c.doors === 1 ? 'A door is ready to open!' : `${c.doors} doors ready to open!`)
      : c.bags ? `${c.bags} blind bag${c.bags === 1 ? '' : 's'} to open!` : 'Open today’s door';
    const tag = (host, label) => {
      if (!host) return;
      let dot = host.querySelector('.adv-count');
      if (!c.n) { dot?.remove(); return; }
      if (!dot) { dot = document.createElement('b'); dot.className = 'adv-count'; dot.setAttribute('aria-hidden', 'true'); host.append(dot); }
      if (dot.textContent !== text) dot.textContent = text;
    };
    document.querySelectorAll('.sidebar-advent-card').forEach(card => {
      tag(card.querySelector('.adv-card-icon'));
      card.classList.toggle('adv-has-count', !!c.n);
      const sub = card.querySelector('.sidebar-extension-copy span');
      if (sub) sub.textContent = line;
      card.setAttribute('aria-label', 'Open the Knox Advent Calendar' + (c.n ? ` (${line.replace(/!$/, '')})` : ''));
      // Something new is waiting: show the Advent card once (the cards keep rotating after).
      const rot = card.closest('.sidebar-promo-rotator');
      if (c.n && c.n !== card._knoxShownFor && rot?.knoxShow && !card.classList.contains('is-active')) rot.knoxShow([...rot.querySelectorAll('.sidebar-extension-card')].indexOf(card));
      card._knoxShownFor = c.n;
    });
    const pill = document.getElementById('adventPill');
    tag(pill);
    // Phones without the gift button (signed out): the menu button carries the count instead.
    const menu = document.getElementById('mobileHistoryBtn');
    if (pill && !pill.hidden) menu?.querySelector('.adv-count')?.remove(); else tag(menu);
    pill?.setAttribute('aria-label', 'Open the Advent Calendar' + (c.n ? ` (${line.replace(/!$/, '')})` : ''));
  }
  // Signed in during December: check the doors and bags once, quietly, for the count.
  function prefetch() {
    if (!active() || !window.currentUser || wrap) return;
    const signal = account.signal;
    Promise.all([load(), refreshBags()]).then(() => { if (!signal.aborted) syncCount(); });
  }
  // After a question or a Learn step today's door (or a bag) may be ready.
  let studyTimer = 0;
  addEventListener('knox-studied', () => {
    if (!active() || !window.currentUser) return;
    clearTimeout(studyTimer);
    studyTimer = setTimeout(() => { const signal = account.signal; Promise.all([load(), refreshBags(true)]).then(() => { if (!signal.aborted) { render(); syncCount(); } }); }, 1200);
  });

  window.knoxAdvent = { open, active, close, count: () => counts().n };
  syncCards();
  addEventListener('knox-auth-changed', () => setTimeout(intro, 400));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { syncCards(); setTimeout(intro, 800); }); else setTimeout(intro, 800);
})();
