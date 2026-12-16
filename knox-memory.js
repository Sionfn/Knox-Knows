// knox-memory.js — Knox remembers you (January 2027; the server side is api/_memory.js).
//
//  - "Hey Maya!" on the Ask Knox, Learn and Whiteboard home screens (About me name,
//    else the first name on the account).
//  - Knox says hi on the home screen, one message at a time, and a "Pick up" button
//    for the newest chat of that kind from the last week (window._knoxRecentChats,
//    filled by History).
//  - "Knox will remember: …" under an answer when Knox saved a note, with Undo.
//  - Account & Plan → Knox memory: About me (name, grade, how I learn best, subjects), the
//    on/off switch, and every note to edit or delete.
(function () {
  if (window.knoxMemory) return;
  const GRADES = [['', 'Not set'], ['6', '6th grade'], ['7', '7th grade'], ['8', '8th grade'], ['9', '9th grade'],
    ['10', '10th grade'], ['11', '11th grade'], ['12', '12th grade'], ['college', 'College']];
  const WAYS = [['visual', 'Pictures & diagrams'], ['steps', 'Step by step'], ['examples', 'Real-life examples'], ['short', 'Short & simple']];
  const SUBJECTS = [['math', 'Math'], ['science', 'Science'], ['english', 'English'], ['history', 'History'], ['languages', 'Languages'], ['coding', 'Coding']];
  const NOTE_MAX = 140;
  const WEEK = 7 * 864e5;
  const ARROW = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const PENCIL = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = n => (window.KI ? window.KI(n) : '');

  let mem = null, memUid = null, loading = null, memTried = null; // memTried: the uid whose memory finished loading (or failed)
  const mine = () => (mem && window.currentUser && memUid === window.currentUser.uid ? mem : null);

  async function call(action, extra = {}) {
    const u = window.currentUser;
    if (!u) throw new Error('Sign in so Knox can remember you.');
    const r = await fetch('/api/me?route=memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await u.getIdToken() },
      body: JSON.stringify({ action, ...extra }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.memory) throw new Error(d.error || 'That didn’t save. Please try again.');
    if (window.currentUser?.uid === u.uid) { mem = d.memory; memUid = u.uid; changed(); }
    return d;
  }

  function load() {
    const u = window.currentUser;
    if (!u) { mem = null; memUid = null; changed(); return Promise.resolve(null); }
    if (mine()) return Promise.resolve(mem);
    if (loading && loading.uid === u.uid) return loading.p;
    const p = call('get').then(() => mem).catch(() => null).finally(() => { if (loading?.p === p) loading = null; memTried = u.uid; advance(); });
    loading = { uid: u.uid, p };
    return p;
  }

  function changed() { home(); dispatchEvent(new CustomEvent('knox-memory')); }

  // What Knox calls you: About me, else the first word of the account's name.
  function name() {
    const u = window.currentUser;
    if (!u) return '';
    if (mine()?.about.name) return mem.about.name;
    const first = String(u.displayName || '').trim().split(/\s+/)[0] || '';
    return /^[\p{L}\p{M}][\p{L}\p{M}'.-]{0,23}$/u.test(first) ? first : '';
  }

  // ── The home screen's greeting: the time, the day and the person (user, Dec 13:
  // "like Claude: Good afternoon… fully customized for the day, the time and the person").
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  // The soonest test, quiz or exam in Knox's notes that hasn't happened yet (within a week):
  // { what: 'chemistry test', days: 0 (today) | 1 (tomorrow) | …, day: 'Friday' }.
  function upcomingTest(now) {
    const m = mine();
    if (!m || m.off) return null;
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let best = null;
    for (const n of m.notes) {
      const kind = /\b(test|exam|quiz|final|midterm)s?\b/i.exec(n.text);
      const d = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})(?:,? (\d{4}))?/i.exec(n.text);
      if (!kind || !d) continue;
      const said = new Date(n.at || now), month = MONTHS.indexOf(d[1].toLowerCase());
      let date = new Date(d[3] ? +d[3] : said.getFullYear(), month, +d[2]);
      if (!d[3] && date < new Date(said.getFullYear(), said.getMonth(), said.getDate())) date = new Date(said.getFullYear() + 1, month, +d[2]); // "Jan 5", said in December
      const days = Math.round((date - today) / 864e5);
      if (days < 0 || days > 6 || (best && best.days <= days)) continue;
      const before = /(\w+)\s+(?:test|exam|quiz|final|midterm)s?\b/i.exec(n.text);
      const subject = before && !/^(a|an|the|big|has|have|my|next|unit|chapter|on|for)$/i.test(before[1]) ? before[1] + ' ' : '';
      best = { what: subject + kind[1].toLowerCase(), days, day: DAYS[date.getDay()] };
    }
    return best;
  }
  const streak = () => Number(document.getElementById('streakCount')?.textContent) || 0;
  // One of a few ways to say it, the same all through this part of the day (not a new one on every click).
  const pick = (list, now) => list[(now.getDate() * 7 + Math.floor(now.getHours() / 6)) % list.length];
  // Which home screen this is: Ask Knox, Learn, or Whiteboard (whiteboard.js, Jan 2027).
  // (true / false still mean Learn / Ask Knox.)
  const modeNow = () => (window._learnModeActive ? 'learn' : window._boardModeActive ? 'board' : 'ask');
  const asMode = m => (m === true ? 'learn' : m === false ? 'ask' : m || modeNow());

  function greeting(now = new Date()) {
    const n = name(), mode = modeNow(), learn = mode === 'learn', board = mode === 'board', signedIn = !!window.currentUser;
    const h = now.getHours(), dow = now.getDay(), you = n ? ', ' + n : '';
    const weekend = dow === 0 || dow === 6;
    const test = signedIn ? upcomingTest(now) : null;
    let title, accent;
    if (now.getMonth() === 0 && now.getDate() === 1) { title = 'Happy New Year' + you + '!'; accent = learn ? 'Learn something new?' : board ? 'Let’s draw something new.' : 'Fresh year, fresh start.'; }
    else if (h >= 22 || h < 5) { title = 'Up late' + you + '?'; accent = learn ? pick(['One quick lesson?', 'Let’s learn it fast.'], now) : board ? pick(['One quick drawing?', 'Let’s draw it out.'], now) : pick(['Let’s knock it out.', 'Let’s get it done.'], now); }
    else if (h < 12) {
      title = (dow === 5 ? 'Happy Friday' : weekend ? 'Happy ' + DAYS[dow] : 'Good morning') + you;
      accent = dow === 1 ? 'New week, fresh start.' : weekend ? 'Weekend study session?' : dow === 5 ? 'Let’s finish the week strong.'
        : learn ? 'What should we learn first?' : board ? 'What should I draw first?' : pick(['What’s first today?', 'What are we tackling today?'], now);
    } else if (h < 17) {
      title = (weekend ? 'Happy ' + DAYS[dow] : 'Good afternoon') + you;
      accent = weekend ? 'Weekend study session?' : dow === 5 ? 'Happy Friday! What’s up?'
        : learn ? 'What do you want to learn?' : board ? 'What should I draw today?' : pick(['Homework time?', 'What are we tackling today?'], now);
    } else {
      title = 'Good evening' + you;
      accent = dow === 0 ? 'Ready for Monday?' : dow === 5 || dow === 6 ? 'Studying tonight? Respect.'
        : learn ? 'What do you want to learn?' : board ? 'What should I draw tonight?' : pick(['What’s on tonight?', 'What are we tackling tonight?'], now);
    }
    if (test && test.days === 0) accent = 'Test day. You’ve got this!';
    else if (test && test.days === 1) accent = 'Big test tomorrow?';
    // What Knox can say about the person, most important first (a test coming up, a
    // streak, how they learn): his first messages on the home screen.
    const about = [];
    if (signedIn) {
      const how = mine()?.about.learn || [], days = streak();
      if (test) about.push(test.days === 0 ? `Good luck on your ${test.what} today! Want a quick review first?`
        : test.days === 1 ? `Your ${test.what} is tomorrow. Want to review together?`
        : `Your ${test.what} is on ${test.day}. A little review each day really helps.`);
      if (days >= 30) about.push(`${days} days in a row! That’s seriously impressive.`);
      else if (days >= 7) about.push(`${[8, 11, 18].includes(days) ? 'An' : 'A'} ${days}-day streak! You’re on a roll.`); // "an 8", "an 11", "an 18"
      else if (days >= 2) about.push(`You’re on a ${days}-day streak. Keep it going!`);
      if (how.includes('visual')) about.push('I’ll keep it visual, with diagrams, graphs and pictures.');
      else if (how.includes('steps')) about.push('Step by step, just how you like it.');
      else if (how.includes('examples')) about.push('With real-life examples, just how you like it.');
      else if (how.includes('short')) about.push('Short and simple, just how you like it.');
    }
    return { title, accent, about };
  }

  function greet() {
    const title = document.querySelector('#welcomeScreen .welcome-title'), subEl = document.querySelector('#welcomeScreen .welcome-sub');
    if (!title) return;
    const g = greeting();
    title.classList.add('kmem-hey');
    title.innerHTML = esc(g.title) + '<br><span class="welcome-accent">' + esc(g.accent) + '</span>';
    // The line under it says what this mode does, like every other tab (what Knox knows
    // about you is in his bubble). Guests keep the one their mode set (with "Sign up free…").
    const mode = modeNow();
    if (subEl && window.currentUser) subEl.textContent = mode === 'learn'
      ? 'I’ll guide you to the answer instead of just handing it over. Ask about anything you want to actually understand.'
      : mode === 'board' ? 'Ask about anything. I’ll draw it out step by step and explain each part as I go.'
      : 'Ask anything, snap a photo of your homework, or upload a file.';
  }
  // A new part of the day while the page stays open: the greeting follows.
  setInterval(() => { if (document.visibilityState === 'visible') greet(); }, 5 * 60000);

  // ── Home layout: on the home screen the greeting and the ask box sit together
  // (knox-memory.css); after the first message the box glides down to the bottom.
  function syncHome() {
    const ws = document.getElementById('welcomeScreen');
    const home = !!ws && ws.style.display !== 'none' && ws.offsetParent !== null;
    document.body.classList.toggle('knox-home', home);
    fitHome();
    if (!home) noteVisit();
    if (!home && shown) { hideHello(); setTimeout(noteVisit, 2000); } // next time the home screen appears, Knox says hi again
  }
  let homeQueued = false;
  const queueHome = () => { if (homeQueued) return; homeQueued = true; requestAnimationFrame(() => { homeQueued = false; syncHome(); }); };
  function watchHome() {
    const ws = document.getElementById('welcomeScreen');
    if (!ws) return;
    const mo = new MutationObserver(queueHome);
    [ws, document.getElementById('chatThread'), document.getElementById('chatAndInput'), document.getElementById('appLayout'), document.getElementById('chatColumn'), document.body]
      .filter(Boolean).forEach(el => mo.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] }));
    addEventListener('resize', queueHome);
    if (window.ResizeObserver) new ResizeObserver(() => { fitAvatar(); fitHome(); }).observe(ws); // the window or the sidebar changed size
    // What's above the box changing size (Knox's hello, Learn's review card opening) fits it again.
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => queueFit()); ['kmemSays', 'kmemPick', 'learnReviewPanel'].forEach(id => { const el = document.getElementById(id); if (el) ro.observe(el); }); }
    syncHome();
  }
  // Short windows: the ask box sits a little above the middle (knox-memory.css); when what's above
  // it doesn't fit, it comes down just enough (to 16px from the bottom at most), so nothing is cut
  // off and nothing scrolls. Only on a computer (phones scroll the home as before).
  const roomy = () => !!window.matchMedia?.('(min-width: 901px), (min-width: 769px) and (hover: hover) and (pointer: fine)').matches;
  let fitQueued = false;
  const queueFit = () => { if (fitQueued) return; fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fitHome(); }); };
  function fitHome() {
    const ws = document.getElementById('welcomeScreen'), box = document.getElementById('inputOuter');
    if (!ws || !box) return;
    const had = box.style.getPropertyValue('--home-give');
    if (!document.body.classList.contains('knox-home') || !roomy()) { if (had) box.style.removeProperty('--home-give'); return; }
    // Measured with the box where it usually sits; the move is instant (the glide is for the first message).
    const glide = box.style.transition;
    box.style.transition = 'none';
    box.style.removeProperty('--home-give');
    const over = Math.ceil(ws.scrollHeight - ws.clientHeight);
    if (over > 0) box.style.setProperty('--home-give', over + 'px');
    void box.offsetHeight;
    box.style.transition = glide;
  }

  const ago = ms => {
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
    const d = Math.round(h / 24);
    return d === 1 ? 'yesterday' : d + ' days ago';
  };
  const chatTitle = t => { const s = (t === '[image]' ? 'Photo question' : String(t || 'Untitled').replace(/^🎓\s*/u, '')) || 'Untitled'; return window.knoxShowTitle ? window.knoxShowTitle(s) : s; }; // old titles cut mid-word get a "…" (app.html)

  // ── Knox says hi (user, Dec 13: "the 3 dots and Knox starts talking… or something
  // funny"; "too many messages"; "I don't wanna think about this again").
  // Every time an Ask Knox, Learn or Whiteboard home screen appears, Knox (drawn like his real
  // answers) types one message at a time in a single bubble: first something about you
  // (a test coming up, your streak, how you learn) or a hello, then fun facts, jokes and
  // tips, about one every 10 seconds, then a last line and he rests. The space for the
  // bubble fits the longest line he could say, so nothing on the screen moves while he
  // talks. He pauses while the mouse is over him, there's something in the box or the
  // tab is hidden; typing stops him. He waits until the loading screen and any tour are
  // gone. Reduce motion: one line, no dots, no rotation.
  // Your newest chat from the last week is a separate "Pick up" button just above the
  // box (not one of Knox's messages), so it's always in the same place.
  // Everything here is written in this file, not made by the AI: instant, free, never odd.
  const FUN = [
    'Fun fact: octopuses have three hearts.',
    'Fun fact: honey never spoils. 3,000-year-old honey has been found still good to eat.',
    'Fun fact: a day on Venus is longer than its whole year.',
    'Fun fact: bananas are berries, but strawberries aren’t.',
    'Fun fact: sharks have been around longer than trees.',
    'Fun fact: a group of flamingos is called a flamboyance.',
    'Fun fact: wombat poop is shaped like little cubes.',
    'Fun fact: Oxford University is older than the Aztec Empire.',
    'Fun fact: lightning is about five times hotter than the surface of the sun.',
    'Fun fact: your brain uses 20% of your energy. So studying is exercise, right?',
    'Why was the math book sad? It had too many problems.',
    'I’d tell you a chemistry joke, but I’m not sure I’d get a reaction.',
    'Parallel lines have so much in common. Shame they’ll never meet.',
    'Why was the equal sign so humble? It knew it wasn’t less than or greater than anyone.',
    'What do you call a fox who’s great at math? A calcu-fox. I’ll see myself out.',
    'Why did the student eat his homework? The teacher said it was a piece of cake.',
    'Why are fish so smart? They live in schools.',
    'What did the triangle say to the circle? You’re pointless.',
    'Why did the scarecrow win an award? He was outstanding in his field.',
    'I was going to tell you a joke about pizza, but it’s a little cheesy.',
    'Why don’t scientists trust atoms? They make up everything.',
    'What’s a math teacher’s favorite place? Times Square.',
    'Why did the music teacher need a ladder? To reach the high notes.',
    'Why is the obtuse angle always upset? It’s never right.',
    'What did the pencil say to the paper? I dot my i’s on you.',
    'How does the ocean say hi? It waves.',
    'Why did the student bring a ladder to school? She wanted to go to high school.',
  ];
  // The jokes (not the facts): the first fun line is always one of these.
  const isJoke = line => !/^Fun fact:/.test(line);
  // Little tips about what Knox can do.
  const TIPS = {
    ask: [
      'Tip: snap a photo of your homework with the + button and I’ll walk you through it.',
      'Tip: tap the mic and just say your question out loud.',
      'Tip: in Learn, I guide you step by step instead of just giving the answer.',
      'Tip: the Calculator can graph equations too.',
      'Tip: Flashcards can turn any topic into a study deck.',
    ],
    learn: [
      'Tip: stuck? Ask me for a hint instead of the answer.',
      'Tip: say “quiz me” and I’ll check what you know.',
      'Tip: snap a photo of a worksheet and we’ll work through it together.',
      'Tip: ask me to explain it another way if it doesn’t click.',
    ],
    // Whiteboard has no topic cards (like Ask Knox and Learn), so some tips are things to ask.
    board: [
      'Tip: tap Next when you’re ready, or turn on Auto and I’ll keep going.',
      'Tip: circle any part of the board you’re stuck on, and I’ll explain just that part.',
      'Tip: snap a photo of a problem and I’ll solve it on the board.',
      'Tip: save any board as a PDF to study from later.',
      'Try asking me: how does a volcano erupt?',
      'Try asking me: draw a plant cell and label it.',
      'Try asking me: solve 3x − 7 = 11.',
      'Try asking me: why does the Moon have phases?',
      'Try asking me: how does the heart pump blood?',
      'Try asking me: why did World War 1 start?',
    ],
  };
  const GUEST_HI = { ask: 'Hi, I’m Knox! Ask me anything, or snap a photo of your homework.', learn: 'Hi, I’m Knox! In Learn, I guide you step by step so you really get it.',
    board: 'Hi, I’m Knox! Ask me anything and I’ll draw it out on the board, step by step.' };
  const LAST = { ask: 'Okay, I’ll stop talking now. Ask me anything below!', learn: 'Okay, I’ll stop talking now. Tell me what you want to learn below!',
    board: 'Okay, I’ll stop talking now. Tell me what to draw below!' };
  const DOTS = '<div class="thinking-row kmem-dots" aria-hidden="true"><div class="thinking-dot"></div><div class="thinking-dot"></div><div class="thinking-dot"></div></div>';
  const HISTORY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>';
  const CLOSE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const motion = () => !document.documentElement.classList.contains('knox-reduce-motion');
  // The pace (user: "a message once every 10 seconds"): dots, the line, ~8.5s to read it.
  const FIRST_DOTS = 1200, NEXT_DOTS = 1200, HOLD = 8500, FADE = 300, MORE = 7;
  const PAGE_AT = Date.now();
  const visited = new Set(); // chats opened on this page load: no "Pick up" for a chat you were just in
  let shown = null; // what's on screen: { key, mode, since, clearAt, started, lines, at }
  let waitTimer = 0;

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  // Everything Knox will say this time, in order: about you (or hello), then fun facts,
  // jokes and tips mixed (fun, tip, fun, fun, tip…; no repeats), then a last line.
  function lines(which) {
    const mode = asMode(which), out = [];
    if (!window.currentUser) out.push(GUEST_HI[mode]);
    else {
      const about = greeting().about, n = name();
      out.push(...(about.length ? about : [(n ? 'Hey ' + n + '!' : 'Hey!') + ' Good to see you.']));
    }
    const fun = shuffle(FUN), tips = shuffle(TIPS[mode]);
    const joke = fun.findIndex(isJoke); // a joke first (user, Dec 13: the jokes are the fun part)
    if (joke > 0) fun.unshift(fun.splice(joke, 1)[0]);
    for (let i = 0; i < MORE && (fun.length || tips.length); i++) {
      const tipTurn = i % 5 === 1 || i % 5 === 4;
      out.push((tipTurn && tips.length) || !fun.length ? tips.shift() : fun.shift());
    }
    out.push(LAST[mode]);
    return out;
  }

  // The chat to pick up: your newest Ask Knox (or Learn, or Whiteboard) chat from the last
  // week, unless you were just in it (this visit) or hid it with ×.
  const hiddenKey = uid => 'knox-pickup-hidden:' + uid;
  const kindOf = c => (c.type === 'learn' ? 'learn' : c.type === 'board' ? 'board' : 'ask');
  function pickup(which) {
    const u = window.currentUser, chats = window._knoxRecentChats, mode = asMode(which);
    if (!u || !chats || chats.uid !== u.uid) return null;
    const c = chats.list.find(x => kindOf(x) === mode && !x.deleting && x.at);
    if (!c || Date.now() - c.at > WEEK || c.at > PAGE_AT || visited.has(c.id)) return null;
    try { if (localStorage.getItem(hiddenKey(u.uid)) === c.id) return null; } catch (e) {}
    return { id: c.id, title: chatTitle(c.title), at: c.at };
  }
  // Note the chat that's open, if any (so coming back home doesn't offer it again).
  function noteVisit() { const id = window._currentConversationId; if (id) visited.add(id); }

  function showPick(animate) {
    const el = document.getElementById('kmemPick');
    if (!el) return;
    const s = shown, c = s ? pickup(s.mode) : null;
    const same = c && !el.hidden && el.dataset.id === c.id && !el.classList.contains('closed');
    if (same) return;
    if (!c) return closePick(el, animate);
    el.dataset.id = c.id;
    el.classList.toggle('learn', s.mode === 'learn');
    el.classList.toggle('board', s.mode === 'board');
    el.innerHTML = '<div class="kmem-pick-in"><div class="kmem-pick-pill"><button type="button" class="kmem-pick-go">' +
      '<span class="kmem-pick-ic">' + HISTORY + '</span><span class="kmem-pick-lead">Pick up</span>' +
      '<b class="kmem-pick-title"></b><span class="kmem-pick-when">' + ago(c.at) + '</span>' + ARROW + '</button>' +
      '<button type="button" class="kmem-pick-x" aria-label="Hide this" title="Hide">' + CLOSE + '</button></div></div>';
    el.querySelector('.kmem-pick-title').textContent = c.title;
    el.querySelector('.kmem-pick-go').setAttribute('aria-label', 'Pick up where you left off: ' + c.title + ', ' + ago(c.at));
    el.querySelector('.kmem-pick-go').onclick = () => { visited.add(c.id); window.openConversation?.(c.id); };
    el.querySelector('.kmem-pick-x').onclick = () => {
      try { localStorage.setItem(hiddenKey(window.currentUser?.uid), c.id); } catch (e) {}
      closePick(el, true);
      document.getElementById('appChatInput')?.focus();
    };
    el.hidden = false;
    // It opens smoothly, so the greeting above glides up to make room instead of jumping.
    if (animate && motion()) { el.classList.add('closed'); void el.offsetHeight; }
    el.classList.remove('closed');
  }
  function closePick(el, animate) {
    if (el.hidden) return;
    if (!animate || !motion()) { el.hidden = true; el.innerHTML = ''; el.classList.remove('closed'); return; }
    el.classList.add('closed');
    setTimeout(() => { if (el.classList.contains('closed')) { el.hidden = true; el.innerHTML = ''; } }, 400);
  }

  function hideHello() {
    const box = document.getElementById('kmemSays'), pick = document.getElementById('kmemPick');
    shown = null;
    clearTimeout(waitTimer);
    if (box) { stopTimers(box); box.hidden = true; box.innerHTML = ''; }
    if (pick) { pick.hidden = true; pick.innerHTML = ''; pick.classList.remove('closed'); }
    document.getElementById('welcomeScreen')?.classList.remove('kmem-says-on');
  }
  function stopTimers(box) { (box._timers || []).forEach(clearTimeout); box._timers = []; }
  const later = (box, ms, fn) => { (box._timers ||= []).push(setTimeout(fn, ms)); };

  // Drawn like Knox's real answers: the 40px avatar beside, KNOX above, then his bubble,
  // which lines up with the ask box (the avatar hangs to the left when there's room).
  // The sizer is an invisible copy of the bubble holding every line he might say, on top
  // of each other: it keeps the space as tall as the longest one, at any width.
  function frame(mode) {
    const all = [...new Set([GUEST_HI[mode], LAST[mode], ...FUN, ...TIPS[mode]])];
    return '<div class="kmem-hello-body"><div class="kmem-hello-label">' +
      '<span class="kmem-avatar"><img src="/knox-logo-square.jpg?v=fox3" alt="" onerror="this.style.display=\'none\'"></span>Knox</div>' +
      '<div class="kmem-stage"><div class="kmem-hello-bubble kmem-sizer" aria-hidden="true">' +
        all.map(t => '<p class="kmem-hello-text">' + esc(t) + '</p>').join('') + '</div>' +
      '<div class="kmem-hello-bubble kmem-say typing">' + DOTS + '<p class="kmem-hello-text"></p></div></div></div>';
  }
  // Lines about you can be longer than the written ones: make room for them too.
  function sizeFor(box, list) {
    const sizer = box.querySelector('.kmem-sizer');
    if (!sizer) return;
    const have = new Set([...sizer.children].map(p => p.textContent));
    list.filter(t => !have.has(t)).forEach(t => { const p = document.createElement('p'); p.className = 'kmem-hello-text'; p.textContent = t; sizer.appendChild(p); });
  }
  // The avatar hangs to the left of the bubble when there's room; else it moves inside.
  function fitAvatar() {
    const box = document.getElementById('kmemSays'), ws = document.getElementById('welcomeScreen');
    if (!box || !ws || box.hidden) return;
    box.classList.remove('kmem-inside');
    const r = box.getBoundingClientRect(), w = ws.getBoundingClientRect(), k = r.width / (box.offsetWidth || 1) || 1;
    box.classList.toggle('kmem-inside', (r.left - w.left) / k < 62);
  }

  const paused = box => document.visibilityState !== 'visible' || document.body.classList.contains('kt-open') ||
    box._hover || !!document.getElementById('appChatInput')?.value.trim();
  // Knox says line s.at: the dots in his card turn into the words.
  function say(box, s) {
    const el = box.querySelector('.kmem-say');
    if (!el) return;
    el.querySelector('p').textContent = s.lines[s.at];
    el.classList.remove('typing', 'leaving');
    if (s.quiet || !motion() || s.at >= s.lines.length - 1) return; // that was the last line: Knox rests
    later(box, HOLD, () => next(box, s));
  }
  // The next line: the words fade, and Knox types again in the same card.
  function next(box, s) {
    if (shown !== s || s.quiet) return;
    if (paused(box)) return later(box, 1000, () => next(box, s)); // reading, typing or away
    const el = box.querySelector('.kmem-say');
    if (!el) return;
    el.classList.add('leaving');
    later(box, FADE, () => {
      s.at++;
      el.classList.replace('leaving', 'typing');
      later(box, NEXT_DOTS, () => say(box, s));
    });
  }
  // Knox starts talking (his dots have been showing since the home screen appeared).
  function talk(box, s) {
    s.lines = lines(s.mode);
    s.at = 0;
    sizeFor(box, s.lines);
    if (s.quiet || !motion()) s.lines = [s.lines[0]];
    say(box, s);
  }
  // Typing in the box: Knox finishes his line at once and stops there.
  function finishNow() {
    const box = document.getElementById('kmemSays'), s = shown;
    if (!box || box.hidden || !s || s.quiet) return;
    s.quiet = true;
    stopTimers(box);
    if (s.lines) say(box, s); // else he hasn't started: he'll say just his first line
  }
  document.addEventListener('input', e => { if (e.target?.id === 'appChatInput') finishNow(); }, true);

  // Knox talks once the screen can be seen (no loading screen or tour on top, the tab in
  // front) and he knows you: memory and recent chats loaded (or a moment passed).
  const stageClear = () => !document.body.classList.contains('app-auth-pending') && !document.body.classList.contains('kt-open') && document.visibilityState === 'visible';
  function advance() {
    const s = shown;
    if (!s || s.started) return;
    clearTimeout(waitTimer);
    if (!stageClear()) { s.clearAt = 0; waitTimer = setTimeout(advance, 250); return; }
    s.clearAt ||= Date.now();
    const u = window.currentUser, waited = Date.now() - s.since;
    const ready = !u || waited > 4000 || ((mine() || memTried === u.uid) && (window._knoxRecentChats?.uid === u.uid || waited > 2500));
    if (!ready) { waitTimer = setTimeout(advance, 250); return; }
    s.started = true;
    waitTimer = setTimeout(() => {
      const box = document.getElementById('kmemSays');
      if (shown === s && box) talk(box, s);
    }, motion() && !s.quiet ? Math.max(0, FIRST_DOTS - (Date.now() - s.clearAt)) : 0);
  }

  function sayHi() {
    const box = document.getElementById('kmemSays'), ws = document.getElementById('welcomeScreen');
    if (!box || !ws) return;
    const u = window.currentUser, mode = modeNow();
    const key = (u ? u.uid : 'guest') + ':' + mode;
    if (window._currentConversationId || ws.style.display === 'none') return;
    if (shown?.key === key) { showPick(stageClear()); return advance(); } // already here (or still typing)
    hideHello();
    shown = { key, mode, since: Date.now(), clearAt: 0, started: false };
    box.hidden = false;
    box.classList.toggle('learn', mode === 'learn');
    box.classList.toggle('board', mode === 'board');
    ws.classList.add('kmem-says-on');
    if (!box._watched) { // reading Knox's message (mouse over it) pauses him
      box._watched = true;
      box.addEventListener('pointerenter', () => { box._hover = true; });
      box.addEventListener('pointerleave', () => { box._hover = false; });
    }
    // Knox starts typing straight away and talks once he knows what to say.
    box.innerHTML = frame(mode);
    fitAvatar();
    showPick(false); // "Pick up" is there from the start (if the chats are known already)
    advance();
  }

  function home() { greet(); sayHi(); }

  // History loaded (or changed): remember the newest chats for the "Pick up" button.
  function recent(uid, list) {
    window._knoxRecentChats = { uid, list };
    advance();
    if (shown) showPick(stageClear()); // glides in if the home screen is already showing
  }

  // Under an answer: what Knox just saved, with Undo and a way to see everything.
  function remembered(row, note) {
    const content = row?.querySelector('.msg-knox-content');
    if (!content || !note?.id || !note.text) return;
    const m = mine();
    if (m && !m.notes.some(n => n.id === note.id)) m.notes.push(note);
    const chip = document.createElement('div');
    chip.className = 'kmem-chip';
    chip.setAttribute('role', 'status');
    chip.innerHTML = '<span class="kmem-chip-ic" aria-hidden="true">' + icon('brain') + '</span>' +
      '<span class="kmem-chip-copy">Knox will remember: <b></b></span>' +
      '<button type="button" class="kmem-undo">Undo</button><button type="button" class="kmem-manage">See all</button>';
    chip.querySelector('b').textContent = note.text;
    const copy = chip.querySelector('.kmem-chip-copy'), undo = chip.querySelector('.kmem-undo');
    undo.onclick = async () => {
      undo.disabled = true;
      try { await call('forget', { id: note.id }); copy.textContent = 'Okay, Knox won’t remember that.'; undo.remove(); }
      catch (err) { copy.textContent = err.message; undo.disabled = false; }
    };
    chip.querySelector('.kmem-manage').onclick = () => window.openAppSettings?.('memory');
    content.appendChild(chip);
  }

  // Account & Plan → Knox memory.
  function section() {
    const u = window.currentUser;
    const wrap = document.createElement('div');
    wrap.className = 'settings-answers kmem-settings';
    wrap.id = 'settingsMemory';
    wrap.innerHTML = '<span class="settings-label">Knox memory</span>' +
      '<label class="sa-row"><span class="sa-copy"><b>What should Knox call you?</b><small>Knox greets you and talks to you by this name.</small></span>' +
        '<input class="kmem-name" maxlength="24" autocomplete="off" spellcheck="false" aria-label="What should Knox call you?"></label>' +
      '<label class="sa-row"><span class="sa-copy"><b>Grade</b><small>So explanations fit your level.</small></span><select class="kmem-grade kx-select" aria-label="Grade"></select></label>' +
      '<div class="sa-row kmem-ways-row"><span class="sa-copy"><b>I learn best with</b><small>Pick any. Knox explains that way from now on.</small></span>' +
        '<div class="sa-size kmem-ways" role="group" aria-label="I learn best with"></div></div>' +
      '<div class="sa-row kmem-ways-row"><span class="sa-copy"><b>I want help with</b><small>Pick any. Knox keeps these subjects in mind.</small></span>' +
        '<div class="sa-size kmem-ways kmem-subjects" role="group" aria-label="I want help with"></div></div>' +
      '<div class="sa-row"><span class="sa-copy"><b>Let Knox remember things</b><small>When you mention a test date, a class or how you learn, Knox saves a short note and tells you. Undo it anytime.</small></span>' +
        '<button type="button" class="sa-switch kmem-on" role="switch" aria-label="Let Knox remember things"><span></span></button></div>' +
      '<div class="kmem-box"><div class="kmem-box-head"><b>What Knox remembers</b><button type="button" class="kmem-clear">Forget everything</button></div>' +
        '<p class="kmem-off-note">Memory is off: Knox isn’t saving or using these notes.</p>' +
        '<ul class="kmem-list"></ul>' +
        '<form class="kmem-add"><input maxlength="' + NOTE_MAX + '" placeholder="Add a note, like “Bio test on Jan 16”" aria-label="Add something for Knox to remember"><button type="submit">Add</button></form></div>' +
      '<p class="kmem-msg" role="status" aria-live="polite"></p>';
    const $ = s => wrap.querySelector(s);
    const nameIn = $('.kmem-name'), gradeSel = $('.kmem-grade'), ways = $('.kmem-ways:not(.kmem-subjects)'), subj = $('.kmem-subjects'), sw = $('.kmem-on'),
      list = $('.kmem-list'), msg = $('.kmem-msg'), clear = $('.kmem-clear'), addForm = $('.kmem-add'), addIn = $('.kmem-add input');
    const first = String(u?.displayName || '').trim().split(/\s+/)[0];
    nameIn.placeholder = first && first.length <= 24 ? first : 'Your first name or nickname';
    GRADES.forEach(([v, label]) => { const o = document.createElement('option'); o.value = v; o.textContent = label; gradeSel.appendChild(o); });
    ways.innerHTML = WAYS.map(([v, label]) => '<button type="button" data-way="' + v + '" aria-pressed="false">' + esc(label) + '</button>').join('');
    subj.innerHTML = SUBJECTS.map(([v, label]) => '<button type="button" data-subject="' + v + '" aria-pressed="false">' + esc(label) + '</button>').join('');
    const say = t => { msg.textContent = t; };

    const saveAbout = async () => {
      const learn = [...ways.querySelectorAll('button[aria-pressed="true"]')].map(b => b.dataset.way);
      say('Saving…');
      const subjects = [...subj.querySelectorAll('button[aria-pressed="true"]')].map(b => b.dataset.subject);
      try { await call('about', { name: nameIn.value.trim(), grade: gradeSel.value, learn, subjects }); say('Saved. Knox uses this from your next question.'); }
      catch (err) { say(err.message); }
    };
    nameIn.addEventListener('change', saveAbout);
    nameIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); nameIn.blur(); } });
    gradeSel.addEventListener('change', saveAbout);
    [ways, subj].forEach(g => g.querySelectorAll('button').forEach(b => b.onclick = () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); saveAbout(); }));
    sw.onclick = async () => {
      const off = sw.getAttribute('aria-checked') === 'true';
      sw.disabled = true;
      try { await call('off', { off }); say(off ? 'Memory is off. Turn it back on anytime.' : 'Memory is on.'); }
      catch (err) { say(err.message); }
      sw.disabled = false;
    };
    let clearTimer = 0;
    clear.onclick = async () => {
      if (!clear.classList.contains('sure')) {
        clear.classList.add('sure'); clear.textContent = 'Tap again to forget all';
        clearTimeout(clearTimer); clearTimer = setTimeout(() => { clear.classList.remove('sure'); clear.textContent = 'Forget everything'; }, 4000);
        return;
      }
      clearTimeout(clearTimer); clear.classList.remove('sure'); clear.textContent = 'Forget everything';
      try { await call('forgetAll'); say('Knox forgot everything it had noted. Your About me stays.'); } catch (err) { say(err.message); }
    };
    addForm.onsubmit = async e => {
      e.preventDefault();
      const text = addIn.value.trim();
      if (!text) return;
      try { const d = await call('add', { text }); addIn.value = ''; say(d.note ? 'Added.' : 'Knox already remembers that.'); }
      catch (err) { say(err.message); }
    };

    function editNote(li, n) {
      if (li.querySelector('input')) return;
      const span = li.querySelector('.kmem-note-text'), input = document.createElement('input');
      input.value = n.text; input.maxLength = NOTE_MAX; input.setAttribute('aria-label', 'Edit this note');
      span.replaceWith(input); input.focus(); input.select();
      let done = false;
      const finish = async save => {
        if (done) return; done = true;
        const text = input.value.replace(/\s+/g, ' ').trim();
        input.replaceWith(span);
        if (!save || !text || text === n.text) return;
        span.textContent = text;
        try { await call('edit', { id: n.id, text }); say('Saved.'); } catch (err) { span.textContent = n.text; say(err.message); }
      };
      input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } };
      input.onblur = () => finish(true);
    }

    function render() {
      const m = mine();
      wrap.classList.toggle('off', !!m?.off);
      if (!m) { list.innerHTML = '<li class="kmem-empty">Loading…</li>'; sw.setAttribute('aria-checked', 'true'); return; }
      if (document.activeElement !== nameIn) nameIn.value = m.about.name;
      gradeSel.value = m.about.grade;
      window.knoxSelect?.refresh?.(wrap);
      ways.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(m.about.learn.includes(b.dataset.way))));
      subj.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String((m.about.subjects || []).includes(b.dataset.subject))));
      sw.setAttribute('aria-checked', String(!m.off));
      clear.hidden = !m.notes.length;
      list.innerHTML = '';
      if (!m.notes.length) {
        list.innerHTML = '<li class="kmem-empty">Nothing yet. Tell Knox about a test, a class or how you learn, and it shows up here.</li>';
        return;
      }
      [...m.notes].reverse().forEach(n => {
        const li = document.createElement('li');
        li.innerHTML = '<span class="kmem-note-text"></span><button type="button" class="kmem-edit" aria-label="Edit this note" title="Edit">' + PENCIL + '</button>' +
          '<button type="button" class="kmem-del" aria-label="Delete this note" title="Delete">×</button>';
        li.querySelector('.kmem-note-text').textContent = n.text;
        li.querySelector('.kmem-edit').onclick = () => editNote(li, n);
        li.querySelector('.kmem-del').onclick = async e => {
          e.currentTarget.disabled = true;
          try { await call('forget', { id: n.id }); say('Deleted.'); } catch (err) { say(err.message); e.currentTarget.disabled = false; }
        };
        list.appendChild(li);
      });
    }
    // Stays current while Account & Plan is open (an Undo, a new note, another tab's change).
    // (render keeps a name being typed; a note being edited holds the list until it's saved.)
    const onChange = () => { if (!wrap.isConnected) { removeEventListener('knox-memory', onChange); return; } if (!list.querySelector('input')) render(); };
    addEventListener('knox-memory', onChange);
    render();
    load().then(render);
    return wrap;
  }

  addEventListener('knox-auth-changed', () => {
    mem = null; memUid = null; window._knoxRecentChats = null;
    hideHello();
    home();
    if (window.currentUser) load();
  });

  // The welcome tour's quick questions (tour.js → api/_memory.js 'signup').
  const signup = answers => call('signup', answers);
  window.knoxMemory = { load, name, greet, greeting, lines, pickup, home, recent, remembered, section, signup, get: mine };
  // (started last: the home watcher uses Knox's hello state, declared above.)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchHome); else watchHome();
  if (window.currentUser) load(); else home();
})();
