// knox-memory.js — Knox remembers you (January 2027; the server side is api/_memory.js).
//
//  - "Hey Maya!" on the Ask Knox and Learn home screens (About me name, else the
//    first name on the account).
//  - "Pick up where you left off": the newest Ask Knox / Learn chat from the last
//    week, one click back into it (window._knoxRecentChats, filled by History).
//  - "Knox will remember: …" under an answer when Knox saved a note, with Undo.
//  - Account & Plan → Knox memory: About me (name, grade, how I learn best), the
//    on/off switch, and every note to edit or delete.
(function () {
  if (window.knoxMemory) return;
  const GRADES = [['', 'Not set'], ['6', '6th grade'], ['7', '7th grade'], ['8', '8th grade'], ['9', '9th grade'],
    ['10', '10th grade'], ['11', '11th grade'], ['12', '12th grade'], ['college', 'College']];
  const WAYS = [['visual', 'Pictures & diagrams'], ['steps', 'Step by step'], ['examples', 'Real-life examples'], ['short', 'Short & simple']];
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

  function greeting(now = new Date()) {
    const n = name(), learn = !!window._learnModeActive, signedIn = !!window.currentUser;
    const h = now.getHours(), dow = now.getDay(), you = n ? ', ' + n : '';
    const weekend = dow === 0 || dow === 6;
    const test = signedIn ? upcomingTest(now) : null;
    let title, accent;
    if (now.getMonth() === 0 && now.getDate() === 1) { title = 'Happy New Year' + you + '!'; accent = learn ? 'Learn something new?' : 'Fresh year, fresh start.'; }
    else if (h >= 22 || h < 5) { title = 'Up late' + you + '?'; accent = learn ? pick(['One quick lesson?', 'Let’s learn it fast.'], now) : pick(['Let’s knock it out.', 'Let’s get it done.'], now); }
    else if (h < 12) {
      title = (dow === 5 ? 'Happy Friday' : weekend ? 'Happy ' + DAYS[dow] : 'Good morning') + you;
      accent = dow === 1 ? 'New week, fresh start.' : weekend ? 'Weekend study session?' : dow === 5 ? 'Let’s finish the week strong.'
        : learn ? 'What should we learn first?' : pick(['What’s first today?', 'What are we tackling today?'], now);
    } else if (h < 17) {
      title = (weekend ? 'Happy ' + DAYS[dow] : 'Good afternoon') + you;
      accent = weekend ? 'Weekend study session?' : dow === 5 ? 'Happy Friday! What’s up?'
        : learn ? 'What do you want to learn?' : pick(['Homework time?', 'What are we tackling today?'], now);
    } else {
      title = 'Good evening' + you;
      accent = dow === 0 ? 'Ready for Monday?' : dow === 5 || dow === 6 ? 'Studying tonight? Respect.'
        : learn ? 'What do you want to learn?' : pick(['What’s on tonight?', 'What are we tackling tonight?'], now);
    }
    if (test && test.days === 0) accent = 'Test day. You’ve got this!';
    else if (test && test.days === 1) accent = 'Big test tomorrow?';
    // What Knox can say about the person, most important first (a test coming up, a
    // streak, how they learn); the first one is also the line under the greeting.
    const about = [];
    if (signedIn) {
      const how = mine()?.about.learn || [], days = streak();
      if (test) about.push(test.days === 0 ? `Good luck on your ${test.what} today! Want a quick review first?`
        : test.days === 1 ? `Your ${test.what} is tomorrow. Want to review together?`
        : `Your ${test.what} is on ${test.day}. A little review each day really helps.`);
      if (days >= 30) about.push(`${days} days in a row! That’s seriously impressive.`);
      else if (days >= 7) about.push(`A ${days}-day streak! You’re on a roll.`);
      else if (days >= 2) about.push(`You’re on a ${days}-day streak. Keep it going!`);
      if (how.includes('visual')) about.push('I’ll keep it visual, with diagrams, graphs and pictures.');
      else if (how.includes('steps')) about.push('Step by step, just how you like it.');
      else if (how.includes('examples')) about.push('With real-life examples, just how you like it.');
      else if (how.includes('short')) about.push('Short and simple, just how you like it.');
    }
    return { title, accent, sub: about[0] || '', about };
  }

  function greet() {
    const title = document.querySelector('#welcomeScreen .welcome-title'), subEl = document.querySelector('#welcomeScreen .welcome-sub');
    if (!title) return;
    const g = greeting();
    title.classList.add('kmem-hey');
    title.innerHTML = esc(g.title) + '<br><span class="welcome-accent">' + esc(g.accent) + '</span>';
    if (subEl && window.currentUser) subEl.textContent = g.sub || (window._learnModeActive
      ? 'I’ll guide you to the answer instead of just handing it over. Ask about anything you want to actually understand.'
      : 'Ask anything, snap a photo of your homework, or upload a file.');
  }
  // A new part of the day while the page stays open: the greeting follows.
  setInterval(() => { if (document.visibilityState === 'visible') greet(); }, 5 * 60000);

  // ── Home layout: on the home screen the greeting and the ask box sit together
  // (knox-memory.css); after the first message the box glides down to the bottom.
  function syncHome() {
    const ws = document.getElementById('welcomeScreen');
    const home = !!ws && ws.style.display !== 'none' && ws.offsetParent !== null;
    document.body.classList.toggle('knox-home', home);
    if (!home && shown) hideHello(); // next time the home screen appears, Knox says hi again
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
    if (window.ResizeObserver) new ResizeObserver(() => refit()).observe(ws); // the window or the sidebar changed size
    syncHome();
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
  const chatTitle = t => (t === '[image]' ? 'Photo question' : String(t || 'Untitled').replace(/^🎓\s*/u, '')) || 'Untitled';

  // ── Knox says hi (user, Dec 13: "the 3 dots and Knox starts talking about recent
  // conversations… or something funny… remove the first message then add the new one
  // with dots"). Every time an Ask Knox or Learn home screen appears, Knox types three
  // short messages, drawn like his real answers: something about you (a test coming up,
  // your streak, how you learn) or a hello, your newest chat from the last week to pick
  // back up (offered once per page load; it stays put), and a fun one. Then he keeps
  // going for a bit: about every 9 seconds the oldest message fades, the rest slide up
  // and a new one types in (fun facts, jokes, tips; no repeats, up to 8). He pauses while
  // you hover over his messages, have something in the box or the tab is hidden; typing
  // stops him. He waits until the loading screen and any tour are gone. The ask box never
  // moves. The lines are written here, not made by the AI: instant, free, never odd.
  const FUN = [
    'Fun fact: octopuses have three hearts.',
    'Fun fact: honey never spoils. Archaeologists have found 3,000-year-old honey that was still good to eat.',
    'Fun fact: a day on Venus is longer than its whole year.',
    'Fun fact: bananas are berries, but strawberries aren’t.',
    'Fun fact: sharks have been around longer than trees.',
    'Fun fact: a group of flamingos is called a flamboyance.',
    'Fun fact: wombat poop is shaped like little cubes.',
    'Fun fact: Oxford University is older than the Aztec Empire.',
    'Fun fact: lightning is about five times hotter than the surface of the sun.',
    'Fun fact: your brain uses about 20% of your body’s energy. So studying counts as exercise, right?',
    'Why was the math book sad? It had too many problems.',
    'I’d tell you a chemistry joke, but I’m not sure I’d get a reaction.',
    'Parallel lines have so much in common. Shame they’ll never meet.',
    'Why was the equal sign so humble? It knew it wasn’t less than or greater than anyone.',
    'What do you call a fox who’s great at math? A calcu-fox. I’ll see myself out.',
  ];
  // Little tips about what Knox can do (the third message when there's no chat to pick up).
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
  };
  const DOTS = '<div class="thinking-row kmem-dots" aria-hidden="true"><div class="thinking-dot"></div><div class="thinking-dot"></div><div class="thinking-dot"></div></div>';
  const motion = () => !document.documentElement.classList.contains('knox-reduce-motion');
  // A calm pace (user, Dec 13: "slow it down… a message every 10 seconds"): the first
  // three come a couple of seconds apart, then a new one about every 9 seconds.
  const FIRST_DOTS = 1200, INTRO_GAP = 1800, NEXT_DOTS = 1300, ROTATE_EVERY = 9000, MAX_MORE = 8;
  const offered = new Set(); // chats Knox already offered to pick up on this page load
  let shown = null; // what's on screen: { key, learn, since, clearAt, started }
  let waitTimer = 0;

  // "Want to pick up where we left off yesterday?" — when that chat was.
  function whenLine(at, anyway) {
    const now = new Date(), d = new Date(at);
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString() === d.toDateString();
    const q = d.toDateString() === now.toDateString() ? 'want to keep going on this from earlier?'
      : yesterday ? 'want to pick up where we left off yesterday?' : 'want to pick up where we left off on ' + DAYS[d.getDay()] + '?';
    return anyway ? 'Anyway, ' + q : q[0].toUpperCase() + q.slice(1);
  }

  // What Knox says first: three short messages.
  function script(learn = !!window._learnModeActive) {
    const u = window.currentUser, any = list => list[Math.floor(Math.random() * list.length)];
    const fun = any(FUN), tip = any(TIPS[learn ? 'learn' : 'ask']);
    if (!u) return [{ text: learn ? 'Hi, I’m Knox! In Learn, I guide you step by step so you really get it.' : 'Hi, I’m Knox! Ask me anything, or snap a photo of your homework.' }, { text: fun }, { text: tip }];
    const chats = window._knoxRecentChats;
    const pick = chats && chats.uid === u.uid ? chats.list.find(c => (c.type === 'learn') === learn && !c.deleting && c.at && Date.now() - c.at < WEEK && !offered.has(c.id)) : null;
    const about = greeting().about, n = name(), hey = n ? 'Hey ' + n + '!' : 'Hey!';
    const first = { text: about[0] || hey + (pick ? ' Good to see you.' : ' Quick one before we start:') };
    if (pick) return [first, { text: whenLine(pick.at, false), chat: { id: pick.id, title: chatTitle(pick.title), at: pick.at } }, { text: about[1] || fun }];
    return about[1] ? [first, { text: about[1] }, { text: fun }] : [first, { text: fun }, { text: tip }];
  }
  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  // What Knox says after that: more about you, then fun ones and tips (two fun, one tip), no repeats.
  function moreLines(intro, learn = !!window._learnModeActive) {
    const used = new Set(intro.map(m => m.text));
    const out = window.currentUser ? greeting().about.filter(t => !used.has(t)) : [];
    const fun = shuffle(FUN.filter(t => !used.has(t))), tips = shuffle(TIPS[learn ? 'learn' : 'ask'].filter(t => !used.has(t)));
    while (out.length < MAX_MORE && (fun.length || tips.length)) {
      if (fun.length) out.push(fun.shift());
      if (fun.length) out.push(fun.shift());
      if (tips.length) out.push(tips.shift());
    }
    return out.slice(0, MAX_MORE).map(text => ({ text }));
  }

  function hideHello() {
    const box = document.getElementById('kmemSays');
    shown = null;
    clearTimeout(waitTimer);
    if (box) { stopTimers(box); box.hidden = true; box.innerHTML = ''; box.style.height = ''; box._minH = 0; box.classList.remove('sizing'); }
    document.getElementById('welcomeScreen')?.classList.remove('kmem-says-on');
  }
  function stopTimers(box) { (box._timers || []).forEach(clearTimeout); box._timers = []; }
  const later = (box, ms, fn) => { (box._timers ||= []).push(setTimeout(fn, ms)); };
  // Drawn like Knox's real answers: the 40px avatar beside, KNOX above, then the bubbles,
  // which line up with the ask box (the avatar hangs to the left when there's room).
  const frame = body => '<div class="kmem-hello-body" aria-live="polite"><div class="kmem-hello-label">' +
    '<span class="kmem-avatar"><img src="/knox-logo-square.jpg" alt="" onerror="this.style.display=\'none\'"></span>Knox</div>' + body + '</div>';
  function bubble(m, learn) {
    let h = '<div class="kmem-hello-bubble kmem-say">' + DOTS + '<p class="kmem-hello-text">' + esc(m.text) + '</p>';
    if (m.chat) h += '<p class="kmem-hello-chat"><b></b><i>' + (learn ? 'Learn' : 'Ask Knox') + ' · ' + ago(m.chat.at) + '</i></p>' +
      '<div class="kmem-hello-actions"><button type="button" class="kmem-go">Let’s continue' + ARROW + '</button>' +
        '<button type="button" class="kmem-new">Something new</button></div>';
    return h + '</div>';
  }
  function bubbleEl(m, s, box) {
    const t = document.createElement('template');
    t.innerHTML = bubble(m, s.learn);
    const el = t.content.firstElementChild;
    if (!m.chat) return el;
    // The chat to pick up stays put while the other messages come and go.
    el.classList.add('kmem-pin');
    offered.add(m.chat.id);
    el.querySelector('.kmem-hello-chat b').textContent = m.chat.title;
    el.querySelector('.kmem-go').onclick = () => window.openConversation?.(m.chat.id);
    el.querySelector('.kmem-new').onclick = () => {
      // Knox answers and the box is ready to type in.
      change(box, () => {
        el.classList.remove('kmem-pin');
        el.innerHTML = DOTS + '<p class="kmem-hello-text">' + esc(s.learn ? 'Sounds good! Tell me what you want to learn below.' : 'Sounds good! Ask me anything below.') + '</p>';
      });
      document.getElementById('appChatInput')?.focus();
    };
    return el;
  }
  // Change the messages smoothly: the others glide to their new places (newest at the
  // bottom, by the box), and the space only grows, so the greeting above stays still.
  function change(box, mutate, reset) {
    const body = box.querySelector('.kmem-hello-body');
    if (!body) return mutate();
    const before = new Map([...body.children].map(el => [el, el.offsetTop]));
    const prevH = box.offsetHeight;
    box.style.height = '';
    if (reset) box._minH = 0;
    mutate();
    const to = Math.max(box.offsetHeight, box._minH || 0);
    box._minH = to;
    if (!motion() || Math.abs(to - prevH) < 1) box.style.height = to + 'px';
    else {
      box.style.height = prevH + 'px';
      box.classList.add('sizing');
      void box.offsetHeight;
      box.style.height = to + 'px';
      clearTimeout(box._sz);
      box._sz = setTimeout(() => box.classList.remove('sizing'), 400);
    }
    if (!motion()) return;
    const moved = [];
    for (const el of body.children) {
      if (!before.has(el)) continue;
      const dy = before.get(el) - el.offsetTop;
      if (Math.abs(dy) < 1) continue;
      el.style.transition = 'none';
      el.style.transform = 'translateY(' + dy + 'px)';
      moved.push(el);
    }
    if (!moved.length) return;
    void body.offsetHeight;
    moved.forEach(el => { el.style.transition = 'transform .4s cubic-bezier(.2,.8,.2,1)'; el.style.transform = ''; });
  }
  // The avatar hangs to the left of the messages when there's room; else it moves inside.
  function fitAvatar() {
    const box = document.getElementById('kmemSays'), ws = document.getElementById('welcomeScreen');
    if (!box || !ws || box.hidden) return;
    box.classList.remove('kmem-inside');
    const r = box.getBoundingClientRect(), w = ws.getBoundingClientRect(), k = r.width / (box.offsetWidth || 1) || 1;
    box.classList.toggle('kmem-inside', (r.left - w.left) / k < 58);
  }
  // The window or sidebar changed size: fit the avatar and measure the space again.
  function refit() {
    fitAvatar();
    const box = document.getElementById('kmemSays');
    if (box && !box.hidden && box.style.height) { box.style.height = ''; box._minH = box.offsetHeight; box.style.height = box._minH + 'px'; }
  }

  const messages = body => [...body.querySelectorAll('.kmem-say')];
  // Make room: at most s.max messages (the oldest that isn't the pinned chat goes first).
  function trim(body, s, adding) {
    let list = messages(body);
    while (list.length + adding > s.max) {
      const old = list.find(x => !x.classList.contains('kmem-pin'));
      if (!old) break;
      old.remove();
      list = list.filter(x => x !== old);
    }
  }
  // A short screen: two messages at a time instead of three, so nothing hides behind the box.
  // (Measured from the layout, not scrollHeight: the messages' slide offsets would count.)
  function overflowing(ws) {
    const cs = getComputedStyle(ws);
    let h = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    for (const el of ws.children) {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.position === 'absolute' || st.position === 'fixed') continue;
      h += el.offsetHeight + parseFloat(st.marginTop) + parseFloat(st.marginBottom);
    }
    return h > ws.clientHeight + 1;
  }
  function fits(box, s) {
    const ws = document.getElementById('welcomeScreen');
    if (s.max <= 2 || !ws || !overflowing(ws)) return;
    s.max = 2;
    change(box, () => trim(box.querySelector('.kmem-hello-body'), s, 0), true);
  }
  // Knox types a message: dots at the bottom first, then the words.
  function typeIn(box, s, m) {
    const body = box.querySelector('.kmem-hello-body');
    if (!body || shown !== s) return;
    const el = bubbleEl(m, s, box);
    if (motion()) el.classList.add('typing');
    change(box, () => { trim(body, s, 1); body.appendChild(el); });
    if (!motion()) return fits(box, s);
    later(box, NEXT_DOTS, () => { change(box, () => el.classList.remove('typing')); fits(box, s); });
  }
  const paused = box => document.visibilityState !== 'visible' || document.body.classList.contains('kt-open') ||
    box._hover || !!document.getElementById('appChatInput')?.value.trim();
  function rotate(box, s) {
    if (shown !== s || !s.more.length) return; // said everything: Knox rests
    if (paused(box)) return later(box, 1000, () => rotate(box, s));
    const body = box.querySelector('.kmem-hello-body');
    const list = messages(body), old = list.length >= s.max && list.find(x => !x.classList.contains('kmem-pin'));
    if (old) old.classList.add('leaving');
    later(box, old ? 300 : 0, () => {
      typeIn(box, s, s.more.shift());
      later(box, NEXT_DOTS + ROTATE_EVERY, () => rotate(box, s));
    });
  }
  // Knox starts talking: the waiting dots become his first message, the next two follow.
  function talk(box, s) {
    const body = box.querySelector('.kmem-hello-body');
    const intro = script(s.learn);
    s.more = moreLines(intro, s.learn);
    s.pending = intro.slice(1);
    const first = bubbleEl(intro[0], s, box);
    change(box, () => { body.querySelector('.kmem-say')?.remove(); body.appendChild(first); }, true);
    fitAvatar();
    if (!motion()) { s.pending.splice(0).forEach(m => typeIn(box, s, m)); s.more = []; return; }
    let t = 0;
    intro.slice(1).forEach(m => {
      t += INTRO_GAP;
      later(box, t, () => { s.pending.shift(); typeIn(box, s, m); });
      t += NEXT_DOTS;
    });
    later(box, t + ROTATE_EVERY, () => rotate(box, s));
  }
  // Typing in the box: Knox finishes what he was saying at once and stops there.
  function finishNow() {
    const box = document.getElementById('kmemSays'), s = shown;
    if (!box || box.hidden || !s?.started || s.quiet) return;
    s.quiet = true;
    clearTimeout(waitTimer);
    stopTimers(box);
    s.more = [];
    const body = box.querySelector('.kmem-hello-body');
    if (!body) return;
    change(box, () => {
      body.querySelectorAll('.kmem-say.leaving').forEach(x => x.remove());
      body.querySelectorAll('.kmem-say.typing').forEach(x => x.classList.remove('typing'));
      (s.pending || []).splice(0).forEach(m => { trim(body, s, 1); body.appendChild(bubbleEl(m, s, box)); });
    }, true);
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
    }, motion() ? Math.max(0, FIRST_DOTS - (Date.now() - s.clearAt)) : 0);
  }

  function sayHi() {
    const box = document.getElementById('kmemSays'), ws = document.getElementById('welcomeScreen');
    if (!box || !ws) return;
    const u = window.currentUser, learn = !!window._learnModeActive;
    const key = (u ? u.uid : 'guest') + ':' + (learn ? 'learn' : 'ask');
    if (window._currentConversationId || ws.style.display === 'none') return;
    if (shown?.key === key) return advance(); // already here (or still typing)
    hideHello();
    shown = { key, learn, since: Date.now(), clearAt: 0, started: false, max: 3, more: [], pending: [] };
    box.hidden = false;
    box.classList.toggle('learn', learn);
    ws.classList.add('kmem-says-on');
    if (!box._watched) { // reading Knox's messages (mouse over them) pauses him
      box._watched = true;
      box.addEventListener('pointerenter', () => { box._hover = true; });
      box.addEventListener('pointerleave', () => { box._hover = false; });
    }
    // Knox starts typing straight away and talks once he knows what to say.
    box.innerHTML = frame('<div class="kmem-hello-bubble kmem-say typing">' + DOTS + '</div>');
    fitAvatar();
    advance();
  }

  function home() { greet(); sayHi(); }

  // History loaded: remember the newest chats for the Continue card.
  function recent(uid, list) {
    window._knoxRecentChats = { uid, list };
    advance();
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
      '<div class="sa-row"><span class="sa-copy"><b>Let Knox remember things</b><small>When you mention a test date, a class or how you learn, Knox saves a short note and tells you. Undo it anytime.</small></span>' +
        '<button type="button" class="sa-switch kmem-on" role="switch" aria-label="Let Knox remember things"><span></span></button></div>' +
      '<div class="kmem-box"><div class="kmem-box-head"><b>What Knox remembers</b><button type="button" class="kmem-clear">Forget everything</button></div>' +
        '<p class="kmem-off-note">Memory is off: Knox isn’t saving or using these notes.</p>' +
        '<ul class="kmem-list"></ul>' +
        '<form class="kmem-add"><input maxlength="' + NOTE_MAX + '" placeholder="Add a note, like “Bio test on Jan 16”" aria-label="Add something for Knox to remember"><button type="submit">Add</button></form></div>' +
      '<p class="kmem-msg" role="status" aria-live="polite"></p>';
    const $ = s => wrap.querySelector(s);
    const nameIn = $('.kmem-name'), gradeSel = $('.kmem-grade'), ways = $('.kmem-ways'), sw = $('.kmem-on'),
      list = $('.kmem-list'), msg = $('.kmem-msg'), clear = $('.kmem-clear'), addForm = $('.kmem-add'), addIn = $('.kmem-add input');
    const first = String(u?.displayName || '').trim().split(/\s+/)[0];
    nameIn.placeholder = first && first.length <= 24 ? first : 'Your first name or nickname';
    GRADES.forEach(([v, label]) => { const o = document.createElement('option'); o.value = v; o.textContent = label; gradeSel.appendChild(o); });
    ways.innerHTML = WAYS.map(([v, label]) => '<button type="button" data-way="' + v + '" aria-pressed="false">' + esc(label) + '</button>').join('');
    const say = t => { msg.textContent = t; };

    const saveAbout = async () => {
      const learn = [...ways.querySelectorAll('button[aria-pressed="true"]')].map(b => b.dataset.way);
      say('Saving…');
      try { await call('about', { name: nameIn.value.trim(), grade: gradeSel.value, learn }); say('Saved. Knox uses this from your next question.'); }
      catch (err) { say(err.message); }
    };
    nameIn.addEventListener('change', saveAbout);
    nameIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); nameIn.blur(); } });
    gradeSel.addEventListener('change', saveAbout);
    ways.querySelectorAll('button').forEach(b => b.onclick = () => { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); saveAbout(); });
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

  window.knoxMemory = { load, name, greet, greeting, script, moreLines, home, recent, remembered, section, get: mine };
  // (started last: the home watcher uses Knox's hello state, declared above.)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchHome); else watchHome();
  if (window.currentUser) load(); else home();
})();
