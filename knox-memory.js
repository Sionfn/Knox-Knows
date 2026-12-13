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
    // The line under it: the person first (a test coming up, a streak, how they learn).
    let sub = '';
    if (signedIn) {
      const how = mine()?.about.learn || [];
      if (test) sub = test.days === 0 ? `Good luck on your ${test.what} today! Want a quick review first?`
        : test.days === 1 ? `Your ${test.what} is tomorrow. Want to review together?`
        : `Your ${test.what} is on ${test.day}. A little review each day really helps.`;
      else if (streak() >= 2) sub = `You’re on a ${streak()}-day streak. Keep it going!`;
      else if (how.includes('visual')) sub = 'I’ll keep it visual, with diagrams, graphs and pictures.';
      else if (how.includes('steps')) sub = 'Step by step, just how you like it.';
      else if (how.includes('examples')) sub = 'With real-life examples, just how you like it.';
      else if (how.includes('short')) sub = 'Short and simple, just how you like it.';
    }
    return { title, accent, sub };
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
  // conversations… or something funny"). Every time an Ask Knox or Learn home screen
  // appears, Knox types, then sends two short messages that stay: something about you
  // (a test coming up, your streak, how you learn) or a fun fact / joke, and your newest
  // chat from the last week to pick back up (offered once per page load). Guests get a
  // hello and a fun one. Knox waits until the loading screen and any tour are gone. The
  // ask box never moves (the space is kept before the text arrives), and typing skips to
  // the end. The fun lines are written here, not made by the AI: instant, free, never odd.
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
  const DOTS = '<div class="thinking-row kmem-dots" aria-hidden="true"><div class="thinking-dot"></div><div class="thinking-dot"></div><div class="thinking-dot"></div></div>';
  const motion = () => !document.documentElement.classList.contains('knox-reduce-motion');
  const FIRST_DOTS = 1100, NEXT_GAP = 600, NEXT_DOTS = 1300; // a calm typing pace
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

  // What Knox says: two short messages.
  function script(learn = !!window._learnModeActive) {
    const u = window.currentUser, fun = FUN[Math.floor(Math.random() * FUN.length)];
    if (!u) return [{ text: learn ? 'Hi, I’m Knox! In Learn, I guide you step by step so you really get it.' : 'Hi, I’m Knox! Ask me anything, or snap a photo of your homework.' }, { text: fun }];
    const chats = window._knoxRecentChats;
    const pick = chats && chats.uid === u.uid ? chats.list.find(c => (c.type === 'learn') === learn && !c.deleting && c.at && Date.now() - c.at < WEEK && !offered.has(c.id)) : null;
    const about = greeting().sub, n = name();
    const first = about ? { text: about } : pick ? { text: fun } : { text: (n ? 'Hey ' + n + '!' : 'Hey!') + ' Quick one before we start:' };
    const second = pick ? { text: whenLine(pick.at, !about), chat: { id: pick.id, title: chatTitle(pick.title), at: pick.at } } : { text: fun };
    return [first, second];
  }

  function hideHello() {
    const box = document.getElementById('kmemSays');
    shown = null;
    clearTimeout(waitTimer);
    if (box) { stopTimers(box); box.hidden = true; box.innerHTML = ''; box.style.height = ''; box.classList.remove('sizing'); }
    document.getElementById('welcomeScreen')?.classList.remove('kmem-says-on');
  }
  function stopTimers(box) { (box._timers || []).forEach(clearTimeout); box._timers = []; }
  const later = (box, ms, fn) => { (box._timers ||= []).push(setTimeout(fn, ms)); };
  // One column as wide as the ask box: Knox's avatar and name, then his messages.
  const frame = body => '<div class="kmem-hello-head"><img class="kmem-avatar" src="/knox-logo-square.jpg" alt="" onerror="this.style.visibility=\'hidden\'">' +
    '<span class="kmem-hello-label">Knox</span></div><div class="kmem-hello-body" aria-live="polite">' + body + '</div>';
  function bubble(m, learn) {
    let h = '<div class="kmem-hello-bubble kmem-say">' + DOTS + '<p class="kmem-hello-text">' + esc(m.text) + '</p>';
    if (m.chat) h += '<p class="kmem-hello-chat"><b></b><i>' + (learn ? 'Learn' : 'Ask Knox') + ' · ' + ago(m.chat.at) + '</i></p>' +
      '<div class="kmem-hello-actions"><button type="button" class="kmem-go">Let’s continue' + ARROW + '</button>' +
        '<button type="button" class="kmem-new">Something new</button></div>';
    return h + '</div>';
  }
  // Keep the space while Knox types (so nothing jumps), growing smoothly from `from` to the final size.
  function hold(box, from) {
    const to = box.offsetHeight;
    if (!motion() || Math.abs(to - from) < 2) { box.style.height = to + 'px'; return; }
    box.style.height = from + 'px';
    box.classList.add('sizing');
    void box.offsetHeight;
    box.style.height = to + 'px';
  }
  function release(box) { box.style.height = ''; box.classList.remove('sizing'); }
  // Typing in the box skips straight to the end.
  function finishNow() {
    const box = document.getElementById('kmemSays');
    if (!box || box.hidden || !shown?.started) return;
    stopTimers(box);
    box.querySelectorAll('.kmem-say').forEach(s => s.classList.remove('wait', 'typing'));
    release(box);
  }
  document.addEventListener('input', e => { if (e.target?.id === 'appChatInput') finishNow(); }, true);

  function render(box, msgs, learn, animate) {
    const from = box.offsetHeight;
    stopTimers(box);
    release(box);
    box.innerHTML = frame(msgs.map(m => bubble(m, learn)).join(''));
    const says = [...box.querySelectorAll('.kmem-say')];
    msgs.forEach((m, i) => {
      const s = says[i];
      if (!m.chat) return;
      offered.add(m.chat.id);
      s.querySelector('.kmem-hello-chat b').textContent = m.chat.title;
      s.querySelector('.kmem-go').onclick = () => window.openConversation?.(m.chat.id);
      s.querySelector('.kmem-new').onclick = () => {
        // Knox answers and the box is ready to type in.
        const before = box.offsetHeight;
        s.innerHTML = DOTS + '<p class="kmem-hello-text">' + esc(learn ? 'Sounds good! Tell me what you want to learn below.' : 'Sounds good! Ask me anything below.') + '</p>';
        if (motion()) { hold(box, before); s.classList.add('typing'); later(box, 700, () => { s.classList.remove('typing'); release(box); }); }
        document.getElementById('appChatInput')?.focus();
      };
    });
    if (!animate) return;
    // The first message's dots already played while Knox got ready; the next one types too.
    hold(box, from);
    says.slice(1).forEach(s => s.classList.add('wait'));
    let t = NEXT_GAP;
    says.slice(1).forEach(s => {
      later(box, t, () => { s.classList.remove('wait'); s.classList.add('typing'); });
      t += NEXT_DOTS;
      later(box, t, () => s.classList.remove('typing'));
      t += 300;
    });
    later(box, t, () => release(box));
  }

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
      if (shown === s && box) render(box, script(s.learn), s.learn, motion());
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
    shown = { key, learn, since: Date.now(), clearAt: 0, started: false };
    box.hidden = false;
    box.classList.toggle('learn', learn);
    ws.classList.add('kmem-says-on');
    // Knox starts typing straight away and talks once he knows what to say.
    box.innerHTML = frame('<div class="kmem-hello-bubble kmem-say typing">' + DOTS + '</div>');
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

  window.knoxMemory = { load, name, greet, greeting, script, home, recent, remembered, section, get: mine };
  // (started last: the home watcher uses Knox's hello state, declared above.)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchHome); else watchHome();
  if (window.currentUser) load(); else home();
})();
