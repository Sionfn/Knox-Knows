// tour.js — "Show me around": a short guided tour for new accounts, and a
// one-time "What's new" walkthrough of the December 1 update for everyone
// who already had an account (shown once, Dec 1–31).
//
// Starts on its own the first time a new account (made in the last 3 days)
// opens the app, and replaces the old one-card welcome after sign-up. Each
// step lights up one part of the app in that section's color. Anyone can
// replay it from the profile menu ("Show me around").
//
//   window.knoxTour.start()   — run the tour now
//   window.knoxTour.pending() — true while a tour is waiting or running
//                               (Flame Fest's popup waits for it)
//   window.knoxTour.whatsNew() — run the December "What's new" walkthrough now
//   window.knoxTour.january()  — run the January guide now (owner test buttons)
//   window.knoxTour.barGuide() — just the study bar part (the bar panel's
//                               "How it works" button)
//   ?tour=1                   — always run it (for trying it out)
//
// January 2027: the guide goes to each part for you. The spotlight slides
// from one spot to the next, a step can open what it's showing (the study bar
// panel, the profile menu, the look picker) and close it again, the pin chip says where
// that part lives so it's easy to find later, and a "tap" step lets the
// student press the lit-up part itself.
(function () {
  if (window.knoxTour) return;
  const DAY = 864e5;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const seenKey = () => 'knoxTour.' + (window.currentUser?.uid || 'guest');
  const seen = () => { try { return localStorage.getItem(seenKey()) === '1'; } catch (e) { return false; } };
  const markSeen = () => { try { localStorage.setItem(seenKey(), '1'); } catch (e) {} };
  const newsKey = () => 'knoxWhatsNewDec2026.' + (window.currentUser?.uid || 'guest');
  const newsSeen = () => { try { return localStorage.getItem(newsKey()) === '1'; } catch (e) { return false; } };
  const janKey = () => 'knoxWhatsNewJan2027.' + (window.currentUser?.uid || 'guest');
  const janSeen = () => { try { return localStorage.getItem(janKey()) === '1'; } catch (e) { return false; } };
  const onPreview = /preview|localhost|127\.0\.0\.1|^next\.knoxknowsapp\.com$/.test(location.hostname);
  // The welcome's quick questions (January 2027): new accounts, once, all optional. The name Knox
  // calls you, grade and subjects fill About me when it's empty; where they heard about Knox is
  // counted for the admin dashboard (api/_memory.js, action 'signup'). Grades match About me
  // (Knox Knows is 13+, terms.html). One question per screen, Knox asking in a speech bubble
  // (user, Dec 16: "make it personally too" and "keep the questions simple").
  const askKey = () => 'knoxSignupQs.' + (window.currentUser?.uid || 'guest');
  const asked = () => { try { return localStorage.getItem(askKey()) === '1'; } catch (e) { return false; } };
  const markAsked = () => { try { localStorage.setItem(askKey(), '1'); } catch (e) {} };
  const newAccount = () => { const made = Date.parse(window.currentUser?.metadata?.creationTime || ''); return !!made && Date.now() - made < 3 * DAY; };
  const QS = [
    { k: 'grade', one: true, q: 'What grade are you in?', opts: [['6', '6th'], ['7', '7th'], ['8', '8th'], ['9', '9th'], ['10', '10th'], ['11', '11th'], ['12', '12th'], ['college', 'College']] },
    { k: 'subjects', q: 'What do you want help with most?', hint: 'Pick any', opts: [['math', 'Math'], ['science', 'Science'], ['english', 'English'], ['history', 'History'], ['languages', 'Languages'], ['coding', 'Coding']] },
    { k: 'heard', one: true, q: 'How did you hear about Knox?', opts: [['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['friend', 'A friend'], ['google', 'Google'], ['discord', 'Discord'], ['teacher', 'A teacher'], ['other', 'Other']] },
  ];
  const NAME_OK = /^[\p{L}\p{M}][\p{L}\p{M}' .-]*$/u; // the same rule as About me (api/_memory.js)
  const okName = n => n.length <= 24 && NAME_OK.test(n);
  // force: the Update Center's "New member" and "Quick questions" buttons (try it on any account).
  // The name screen replaces the hello card, so its "Skip for now" skips the whole welcome.
  const askSteps = force => (window.currentUser && (force || (newAccount() && !asked())) ? [
    { color: 'orange', q: 'name', skip: 'Skip for now' },
    { color: 'orange', q: 'grade' },
    { color: 'orange', q: 'subjects' },
    { color: 'orange', q: 'heard' },
  ] : []);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const pad2 = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  // checked: sign-in is known and we've decided whether to show anything, so
  // Flame Fest's popup (which waits on pending()) never jumps in first.
  let waiting = false, running = false, checked = false;

  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden'; };
  // A sidebar tool you hid lives under "More", so point there instead.
  // On phones the sidebar lives in the menu (☰): point at the menu button.
  // Whole part on screen, not cut off by a scrolling panel (the invite box at the bar panel's bottom).
  const fullyShown = el => {
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) return false;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (!/auto|scroll|hidden/.test(getComputedStyle(p).overflowY)) continue;
      const b = p.getBoundingClientRect();
      if (r.top < b.top - 1 || r.bottom > b.bottom + 1) return false;
    }
    return true;
  };
  const pick = sel => [...document.querySelectorAll(sel)].find(visible) || (sel.includes('sidebar-quicknav-link') ? [...document.querySelectorAll('#rightSidebar .sq-more, #mobileHistoryBtn')].find(visible) : null) || null;
  const phone = () => !(window.knoxDeskLayout ? window.knoxDeskLayout() : innerWidth > 900);
  const kIcon = name => window.KI ? `<span class="kt-emoji" aria-hidden="true">${window.KI(name, { tint: false })}</span>` : '';
  const navIcon = nav => { const i = document.querySelector(`.sidebar-quicknav-link${nav} .sq-icon`); return i ? i.outerHTML : ''; };

  function steps(name, opts = {}) {
    const tier = window.userTier;
    const paid = tier === 'plus' || tier === 'mega' || tier === 'paid';
    const plan = tier === 'mega' ? '💎 Mega Knox' : '⚡ Knox Plus';
    const fest = window.knoxFlameFest?.active?.() ? ' This month, studying also lights your Flame Fest calendar for rewards.' : '';
    const vid = videoStep(false), ask = askSteps(opts.tryNew);
    return [
      // A brand-new account meets Knox on the first question ("Nice to meet you, …!") instead.
      ...(ask.length ? ask : [{ color: 'orange', icon: '<img src="/knox-logo-square.jpg?v=fox3" alt="">', title: `Hi ${esc(name)}! I’m Knox`,
        text: vid.length ? 'Your study buddy for every subject. Watch a quick video, then I’ll show you where everything is.' : 'Your study buddy for every subject. Let me show you around. It takes about 30 seconds.',
        next: 'Show me around', skip: 'Skip for now' }]),
      ...vid,
      { color: 'orange', target: '#inputOuter', icon: navIcon('[data-nav="chat"]'), title: 'Ask Knox',
        text: 'Ask about any subject. Type it, snap a photo of your homework, or upload a PDF or Word file. Knox walks you through it step by step, and adds a simulation you can play with when it helps.' },
      { color: 'purple', target: '.sidebar-quicknav-link[data-nav="learn"]', icon: navIcon('[data-nav="learn"]'), title: 'Learn',
        text: 'Want to really get it? Learn teaches a topic one small step at a time and checks your answers as you go. It never just hands you the answer.' },
      { color: 'green', target: '.sidebar-quicknav-link.fc-nav', icon: navIcon('.fc-nav'), title: 'Flashcards',
        text: 'Make a deck from any topic or your notes, quiz yourself with multiple choice, or add decks other students made. Knox brings cards back right when it’s time to review.' },
      { color: 'blue', target: '.sidebar-quicknav-link[data-nav="calculator"]', icon: navIcon('[data-nav="calculator"]'), title: 'Calculator',
        text: 'Basic, scientific and graphing. Type an equation to see its graph, or tap Explain it on any answer and Learn shows you why.' },
      { color: 'yellow', target: '.sidebar-quicknav-link.sims-nav', icon: navIcon('.sims-nav'), title: 'Simulations',
        text: 'Move sliders and watch math and science happen. Play ones Knox made, or have Knox build one from your words. ' + (phone() ? 'Find it in the menu, under More.' : 'Find it under More in the sidebar.') },
      // January on: the same study bar walkthrough as the January guide (new students need it most).
      ...(myBar() ? [
        ...barSteps({ fresh: true }),
        { color: 'orange', target: '#streakPill', optional: true, before: closeBar, where: sideWhere(), icon: kIcon('flame'), title: 'Your streak',
          text: 'Study every day to grow your streak. Every 7 days of streak earns you a Rush Hour.' + fest },
        ...boardStep(),
      ] : [
      { color: 'orange', target: '#sidebarControlsSlot .account-status-row, #headerUsage', icon: kIcon('flame'), title: paid ? 'Your plan and streak' : 'Your questions and streak',
        text: (paid ? `You’re on ${plan}, so ask as much as you like.` : 'Your study bar shows how much you have left. It refills every 5 hours, and a Boost refills it any time.') + ' Study every day to grow your streak.' + fest }]),
      { color: 'orange', icon: kIcon('party'), title: 'You’re all set!',
        text: 'Need help later? Open your profile menu and choose Help & support, or Show me around to see this again.',
        next: 'Ask my first question', done: true },
    ];
  }

  // The December 1 update, for students who already use Knox (shown once, Dec 1–31).
  function whatsNewSteps(name) {
    return [
      { color: 'orange', icon: '<img src="/knox-logo-square.jpg?v=fox3" alt="">', title: name === 'there' ? 'The December update is here!' : `The December update is here, ${esc(name)}!`,
        text: 'Simulations, a graphing calculator, better math and a lot more. It takes about 30 seconds.',
        next: 'Show me', skip: 'Later' },
      { color: 'orange', target: '#inputOuter', icon: navIcon('[data-nav="chat"]'), title: 'Answers you can play with',
        text: 'When it helps, Knox adds a hands-on simulation right in the answer. Move the sliders and watch what happens. Learn has them too.' },
      { color: 'yellow', target: '.sidebar-quicknav-link.sims-nav', icon: navIcon('.sims-nav'), title: 'The Simulation Lab',
        text: (phone() ? 'In the menu, under More: ' : 'Under More: ') + 'have Knox build a simulation from your words, make your own from scratch, or play 23 made by Knox, each with challenges.' },
      { color: 'blue', target: '.sidebar-quicknav-link[data-nav="calculator"]', icon: navIcon('[data-nav="calculator"]'), title: 'Graph anything',
        text: 'The Calculator has a new Graph mode: type equations, drag sliders, and tap the curve to see where it crosses, peaks and dips.' },
      { color: 'orange', target: '#inputOuter', icon: kIcon('globe'), title: 'Sources and better math',
        text: 'Knox checks the web when a question needs it and shows its sources, makes MLA/APA citations you can copy, and draws fractions, powers and roots like your textbook.' },
      { color: 'green', target: '.sidebar-quicknav-link.fc-nav', icon: navIcon('.fc-nav'), title: 'Flashcards: Quiz me and Community',
        text: 'Quiz yourself with multiple choice, add decks other students made, and share any deck with a link.' },
      { color: 'orange', icon: kIcon('party'), title: 'That’s the big stuff!',
        text: 'See the full list any time on the What’s new page.',
        next: 'See everything new', skip: 'Done', finish: () => { location.href = '/updates'; } },
    ];
  }

  // ── January 2027: the study bar, Boosts, Rush Hours, the Board Game, Winter ──
  const barOpen = () => !!document.getElementById('usageInfoModal')?.classList.contains('open');
  const openBar = async () => { if (!barOpen()) { window.openUsageInfo?.(); await wait(120); } };
  const closeBar = () => { if (barOpen()) window.closeUsageInfo?.(); };
  const ddOpen = () => document.getElementById('appAccountDropdown')?.style.display === 'block';
  const openProfile = async () => { if (!ddOpen()) { window.toggleUserDropdown?.(); await wait(80); } };
  const closeProfile = () => window.closeUserDropdown?.();
  const lookMenu = () => [...document.querySelectorAll('.knox-theme-menu')].find(m => !m.hidden && visible(m));
  const closeLook = () => { window._knoxKeepLookMenu = false; window.knoxCloseLook?.(); };
  function myBar() { return window._knoxBar && window._knoxBar.uid === window.currentUser?.uid ? window._knoxBar : null; }
  function sideWhere() { return phone() ? 'In the menu (☰), at the bottom' : 'Bottom of your sidebar'; }
  // The study bar walkthrough: the January guide, the new-account tour and the
  // bar panel's "How it works" all use it. fresh = a brand-new student (no
  // "replaces question credits"); barOnly = started from inside the bar panel.
  function barSteps(opts = {}) {
    const b = myBar(), plus = b?.tier === 'plus', side = sideWhere(), list = [];
    if (!b) {
      if (window.userTier === 'mega') list.push({ color: 'gold', target: '#headerUsage', optional: !opts.barOnly, where: side, icon: kIcon('gem'), title: 'No bar for you',
        text: opts.fresh ? 'Free and Knox Plus have a study bar that refills every 5 hours. Mega Knox has none, so ask as much as you like.' : 'Everyone else now has a study bar that refills every 5 hours. Mega Knox has none, so ask as much as you like.' });
      return list;
    }
    list.push(
        ...(opts.barOnly ? [] : [{ color: 'orange', target: '#headerUsage', before: closeBar, where: side, icon: kIcon('coin'), title: opts.fresh ? 'Your study bar' : 'Meet your study bar',
          text: (plus ? 'Knox Plus gets 5 times the Free bar. ' : '') + (opts.fresh ? '' : 'It replaces question credits. ') + 'Everything Knox does for you uses a little of it, sized by how big the job is. Quick questions barely move it.',
          tap: 'Open it', tapOnly: true }]),
        { color: 'orange', target: '#usageInfoModal .ub-big', prep: openBar, icon: kIcon('coin'), title: 'How much is left',
          text: 'Your bar fills all the way back up 5 hours after your first question. And if any bar is left, your question always goes through, even a big one.' },
        { color: 'pink', target: '#usageInfoModal .bst-box:not(.rh)', prep: openBar, icon: kIcon('boost'), title: 'Boosts',
          text: `Everyone gets 2 every Monday, and you can save up to 4. A Boost fills your whole bar right away, and Knox always asks first. You have ${b.boosts} right now.` },
        { color: 'yellow', target: '#usageInfoModal .bst-box.rh', prep: openBar, icon: kIcon('alarm'), title: 'Rush Hours',
          text: `For one hour nothing uses your bar, photos included. Earn one with every 7 days of streak, on the Board Game and by inviting friends. Save up to 3${b.rush ? `. You have ${b.rush}!` : '.'}` },
        { color: 'green', target: '#usageInfoModal .bst-box.inv', prep: openBar, optional: true, icon: kIcon('gift'), title: 'Invite friends',
          text: 'Send your link to a friend. When they join Knox and ask their first question, you get a Rush Hour and they get a Boost. Up to 5 friends a month.' },
        { color: 'green', target: '#usageInfoModal .ui-list', prep: openBar, icon: kIcon('check'), title: 'What uses it, and what’s free',
          text: (plus ? 'A photo uses about 1–2% of your bar and a whole worksheet 2–3%. ' : 'A photo uses about 6–9% of your bar and a whole worksheet 10–15%. ') + 'Small talk, the Calculator, playing simulations, studying flashcards, Community, replies inside a Learn lesson and Keep going in a Whiteboard lesson are always free.' },
        { color: 'pink', target: '#sidebarControlsSlot .bar-dots:not([hidden]), .bar-dots.has-any:not([hidden])', optional: true, before: closeBar, where: side, icon: kIcon('boost'), title: 'Saved ones at a glance',
          text: 'These circles light up when you have a Boost or a Rush Hour saved. Tap your bar any time to use one.' });
    if (window.knoxCostHintOn?.() !== false) list.push({ color: 'orange', target: '#inputOuter', before: closeBar, icon: kIcon('camera'), title: 'Know before you send',
      text: 'Add a photo or a file and Knox shows about how much of your bar it will use, right on it. Typed questions stay quick and clean.' });
    return list;
  }
  function boardStep() {
    return window.knoxBoard?.active?.() ? [{ color: 'purple', target: '#brdPill', optional: true, before: closeBar, where: sideWhere(), icon: kIcon('die'), title: 'Knox’s Board Game',
      text: 'Race Rook the raccoon to space 50! Studying earns rolls, sleds slide you ahead, thin ice slides you back, and gifts on the board include Boosts and Rush Hours. It runs until February 7.' }] : [];
  }
  // A one-minute edited video right after the first card: Knox answering
  // questions, reading a homework photo, the study bar going down, a Boost, a
  // Rush Hour (and for January the Board Game and Winter). Mega Knox has no
  // study bar, so it skips them.
  function videoStep(jan) {
    if (window.userTier === 'mega') return [];
    return [{ color: jan ? 'blue' : 'orange', video: jan ? 'january' : 'welcome', icon: kIcon('video'),
      title: jan ? 'The January update in a minute' : 'See Knox in action',
      text: jan ? 'The study bar, Boosts, Rush Hours, Knox’s Board Game and Winter.' : 'Questions, a homework photo, your study bar, Learn and Flashcards.',
      label: jan ? 'Video: the January update. Knox answers questions and a homework photo while the study bar goes down, then a Boost refills it, a Rush Hour starts, the Board Game rolls a Boost and the Winter look turns on.'
        : 'Video: Knox answers two questions and a homework photo while the study bar goes down, then a Boost refills it, and Learn, Flashcards and the Calculator open.' }];
  }
  function janSteps(name, opts = {}) {
    const b = myBar();
    const list = [];
    const vid = opts.barOnly ? [] : videoStep(true);
    if (!opts.barOnly) list.push({ color: 'orange', icon: '<img src="/knox-logo-square.jpg?v=fox3" alt="">',
      title: name === 'there' ? 'Happy New Year! 🎉' : `Happy New Year, ${esc(name)}! 🎉`,
      text: 'The January update is here: a new study bar, Boosts, Rush Hours, Knox’s Board Game and a snowy new look. ' + (vid.length ? 'Watch a quick video, then I’ll take you to each one.' : 'Let me take you to each one. It takes about a minute.'),
      next: 'Show me', skip: 'Later' }, ...vid);
    list.push(...barSteps(opts));
    if (opts.barOnly) {
      list.push({ color: 'orange', before: closeBar, icon: kIcon('party'), title: b ? 'That’s the study bar!' : 'That’s it!',
        text: b ? 'Tap your bar any time to see how much is left, use a Boost or start a Rush Hour.' : 'Ask away!', next: 'Got it', finish: () => {} });
      return list;
    }
    list.push(...boardStep());
    if (document.documentElement.classList.contains('knox-winter') || window.knoxWinterSeason?.() !== false) list.push(
      { color: 'blue', target: '#ddAppearance', prep: openProfile, before: closeBar, where: 'Your profile menu', icon: kIcon('snowDay'), title: 'A snowy new look',
        text: 'Winter and Winter night are new in Appearance: falling snow, a snowman and icy blue. Dark mode got calmer too.', tap: 'Open Appearance', tapOnly: true, leave: closeProfile },
      { color: 'blue', target: '.knox-theme-menu [data-mode="winter"]', optional: true, prep: async () => { if (!lookMenu()) { closeProfile(); window.knoxOpenLook?.(); await wait(150); } window._knoxKeepLookMenu = true; }, icon: kIcon('snowDay'), title: 'Try Winter',
        text: 'Tap it to switch, or pick Winter night for the dark version. You can change it back any time.', tap: 'Try Winter', leave: closeLook });
    list.push({ color: 'orange', before: () => { closeBar(); closeProfile(); closeLook(); }, icon: kIcon('party'), title: 'You’re all set for January! ❄️',
      text: 'Tap your study bar any time to use a Boost or start a Rush Hour. To see this again, open your bar and choose How it works.',
      next: 'Start studying', done: true, cheer: true,
      ...(window.knoxBoard?.active?.() ? { extra: { label: 'Play the board game', run: () => window.knoxBoard.open() } } : {}) });
    return list;
  }

  function start(opts = {}) {
    if (running) return;
    running = true; waiting = false;
    window.knoxJanuary?.hold?.();
    const first = (opts.name || window.currentUser?.displayName || '').split(' ')[0] || 'there';
    const news = opts.kind === 'news', jan = opts.kind === 'jan';
    if (jan) { if (!opts.barOnly) try { localStorage.setItem(janKey(), '1'); } catch (e) {} }
    else if (news) { try { localStorage.setItem(newsKey(), '1'); } catch (e) {} } else if (!opts.onlyAsk) markSeen();
    // Trying it from the Update Center: shown just like a brand-new member sees it, but nothing is saved.
    const trying = !!(opts.tryNew || opts.onlyAsk);
    const list = jan ? janSteps(first, opts) : news ? whatsNewSteps(first) : opts.onlyAsk ? askSteps(true).map((st, k, all) => k === all.length - 1 ? { ...st, next: 'Done' } : st) : steps(first, opts);
    let i = 0, spot = null, hit = null, gen = 0, dir = 1, curTarget = null;
    // The quick questions (kept while going back and forth). The name starts as what Knox calls them now.
    const prefill = window.knoxMemory?.name?.() || (first === 'there' ? '' : first);
    const answers = { name: prefill, grade: '', subjects: [], heard: '' };
    const picked = (g, v) => (g.one ? answers[g.k] === v : answers[g.k].includes(v));
    // Saved once, after the last question (or when the welcome closes early with real answers).
    let sent = false;
    function sendAnswers(early) {
      if (trying || sent) return;
      const nm = answers.name.trim(), name = okName(nm) ? nm : '';
      if (early && !(answers.grade || answers.heard || answers.subjects.length || (name && name !== prefill))) return;
      sent = true;
      markAsked();
      if (name || answers.grade || answers.heard || answers.subjects.length) window.knoxMemory?.signup?.({ ...answers, name, subjects: [...answers.subjects] })?.catch?.(() => {});
    }
    // What Knox says on each question screen: it uses your name and reacts to your last answer.
    function says(k) {
      const nm = answers.name.trim(), you = nm && okName(nm) ? `<span class="kt-you">${esc(nm)}</span>` : '';
      if (k === 'name') return { small: 'Hi, I’m Knox!', big: you ? `Nice to meet you, ${you}!` : 'What should I call you?' };
      // Says why: the grade sets the level of Knox's explanations (api/_memory.js memoryPrompt).
      if (k === 'grade') return { big: you ? `What grade are you in, ${you}?` : 'What grade are you in?', hint: 'So I can explain things at your level.' };
      if (k === 'subjects') {
        const g = QS[0].opts.find(o => o[0] === answers.grade);
        return { small: g ? (g[0] === 'college' ? 'College, nice!' : `${g[1]} grade, nice!`) : '', big: 'What do you want help with most?', hint: 'Pick as many as you like.' };
      }
      return { small: 'Last one!', big: 'How did you hear about Knox?' };
    }
    // Next, Skip, a pick or Enter on a question: on to the next screen.
    function advance() {
      if (list[i].q && !list[i + 1]?.q) sendAnswers();
      if (i < list.length - 1) go(i + 1); else end(list[i].finish || true);
    }
    const layer = document.createElement('div');
    layer.className = 'kt-layer';
    const card = document.createElement('div');
    card.className = 'kt-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'ktTitle');
    card.tabIndex = -1;
    layer.append(card);
    document.body.append(layer);
    document.body.classList.add('kt-open');

    function place() {
      const s = list[i];
      const target = s.target ? pick(s.target) : null;
      layer.classList.toggle('kt-dim', !target);
      card.style.left = card.style.top = '';
      card.classList.toggle('kt-center', !target);
      curTarget = target;
      if (spot) spot.classList.toggle('kt-gone', !target);
      if (hit) hit.hidden = !(target && s.tap);
      if (!target) return;
      // Short laptops zoom the whole page (desktop-fit.js): work in its CSS pixels.
      const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1, b = target.getBoundingClientRect();
      const r = { left: b.left / z, top: b.top / z, right: b.right / z, bottom: b.bottom / z, width: b.width / z, height: b.height / z }, pad = 6;
      const W = innerWidth / z, H = innerHeight / z;
      // One spotlight for the whole tour: it slides from the last spot to this one.
      if (!spot) { spot = document.createElement('div'); spot.className = 'kt-spot kt-gone'; layer.prepend(spot); spot.offsetWidth; }
      spot.classList.remove('kt-gone');
      spot.classList.toggle('kt-tapme', !!s.tap);
      const box = { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' };
      Object.assign(spot.style, box);
      // "Tap" steps: pressing the lit-up part itself works too.
      if (s.tap) {
        if (!hit) { hit = document.createElement('button'); hit.type = 'button'; hit.className = 'kt-hit'; hit.addEventListener('click', e => { e.stopPropagation(); tapIt(); }); layer.append(hit); }
        hit.setAttribute('aria-label', s.tap);
        hit.hidden = false; Object.assign(hit.style, box);
      }
      // Beside the lit-up part when there's room (the sidebar), otherwise above or below it.
      const w = card.offsetWidth, h = card.offsetHeight, gap = 16;
      let x, y;
      if (r.right + pad + gap + w <= W - 12) { x = r.right + pad + gap; y = r.top + r.height / 2 - h / 2; }
      else { x = r.left + r.width / 2 - w / 2; y = r.top - pad - gap - h >= 12 ? r.top - pad - gap - h : r.bottom + pad + gap; }
      card.style.left = Math.max(12, Math.min(x, W - w - 12)) + 'px';
      card.style.top = Math.max(12, Math.min(y, H - h - 12)) + 'px';
    }
    // Moving on: the step being left closes what it opened (its "leave").
    async function go(n) {
      const from = list[i], d = n > i ? 1 : -1;
      if (n < 0 || n >= list.length) return;
      if (from?.leave) try { from.leave(); } catch (e) {}
      i = n; dir = d;
      await render();
    }
    // Press the lit-up part (it may have just been hidden by a menu closing; it still works).
    async function tapIt() {
      const s = list[i], t = (s.target && pick(s.target)) || curTarget;
      if (t) { t.click(); window.knoxSound?.play?.('flip'); }
      await wait(s.tapOnly ? 260 : 200);
      if (i < list.length - 1) go(i + 1); else end(list[i].finish || true);
    }
    async function render() {
      const my = ++gen, s = list[i];
      // Get the part on screen first: open the panel or menu it lives in.
      try { s.before?.(); } catch (e) {}
      if (s.prep) { card.classList.add('kt-moving'); try { await s.prep(); } catch (e) {} }
      if (s.target) {
        for (let k = 0; k < 15 && !pick(s.target); k++) {
          // There but scrolled out of sight (the bar panel's lower half): bring it into view.
          const any = document.querySelector(s.target);
          if (any && any.getBoundingClientRect().width) any.scrollIntoView({ block: 'center' });
          await wait(100);
        }
        const seen = pick(s.target);
        if (seen && !fullyShown(seen)) { seen.scrollIntoView({ block: 'center' }); await wait(150); }
        if (my !== gen) return;
        card.classList.remove('kt-moving');
        // Not here for this student (no saved circles, the event is over…): skip it.
        if (!pick(s.target) && s.optional) { const n = i + dir; if (n >= 0 && n < list.length) { i = n; return render(); } }
      }
      if (my !== gen) return;
      card.classList.remove('kt-moving');
      draw();
    }
    // The video step: plays muted on its own (unless Reduce motion is on), a tap
    // pauses or plays, the thin bar shows how far along it is and jumps when tapped.
    let vidT = 0;
    function stopVideo() {
      cancelAnimationFrame(vidT);
      const v = card.querySelector('.kt-vid video');
      if (v) { v.pause(); v.removeAttribute('src'); try { v.load(); } catch (e) {} }
    }
    function wireVideo() {
      const box = card.querySelector('.kt-vid'), v = box?.querySelector('video');
      if (!v) return;
      const fill = box.querySelector('.kt-vid-bar i'), btn = box.querySelector('.kt-vid-play');
      const show = st => { box.dataset.state = st; btn.setAttribute('aria-label', st === 'ended' ? 'Watch again' : st === 'playing' ? 'Pause the video' : 'Play the video'); };
      const tick = () => { if (v.duration) fill.style.width = (v.currentTime / v.duration * 100).toFixed(2) + '%'; if (!v.paused) vidT = requestAnimationFrame(tick); };
      const play = () => { const p = v.play(); if (p?.catch) p.catch(() => show('paused')); };
      v.addEventListener('play', () => { show('playing'); cancelAnimationFrame(vidT); tick(); });
      v.addEventListener('pause', () => { if (!v.ended) show('paused'); tick(); });
      v.addEventListener('ended', () => { show('ended'); fill.style.width = '100%'; card.querySelector('.kt-main')?.classList.add('kt-ready'); });
      box.addEventListener('click', e => {
        e.stopPropagation();
        const bar = e.target.closest('.kt-vid-bar');
        if (bar && v.duration) { const r = bar.getBoundingClientRect(); v.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * v.duration; tick(); return; }
        if (v.paused || v.ended) play(); else v.pause();
      });
      show('paused');
      if (!document.documentElement.classList.contains('knox-reduce-motion')) play();
    }
    // A question screen: Knox's face, what he says in a bubble, then the name box or the answers.
    function question(k) {
      const say = says(k), g = QS.find(x => x.k === k);
      return `<div class="kt-say"><img class="kt-knox" src="/knox-face.webp?v=1" alt="">
          <div class="kt-bubble">${say.small ? `<small>${say.small}</small>` : ''}<h2 id="ktTitle">${say.big}</h2></div></div>
        ${k === 'name' ? `<input type="text" class="kt-name-in" value="${esc(answers.name)}" maxlength="24" autocomplete="given-name" spellcheck="false" aria-labelledby="ktTitle">
          <p class="kt-fine kt-name-note">This is what I’ll call you. You can change it any time in Account &amp; Plan.</p>`
        : `<div class="kt-chips kt-big${g.one ? '' : ' kt-multi'}" role="group" aria-labelledby="ktTitle" data-q="${g.k}">${g.opts.map(([v, l]) => `<button type="button" class="kt-chip" data-v="${v}" aria-pressed="${picked(g, v)}">${esc(l)}</button>`).join('')}</div>
          ${say.hint ? `<p class="kt-fine">${say.hint}</p>` : ''}`}`;
    }
    function draw() {
      const s = list[i], last = i === list.length - 1;
      stopVideo();
      layer.dataset.color = s.color;
      card.classList.toggle('kt-has-vid', !!s.video);
      card.classList.toggle('kt-has-q', !!s.q);
      const dots = list.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('');
      card.innerHTML = `<button type="button" class="kt-x" aria-label="Close the tour">×</button>
        ${s.where ? `<div class="kt-where">${window.KI ? window.KI('pin') : ''}${esc(s.where)}</div>` : ''}
        ${s.q ? question(s.q) : `<div class="kt-head"><span class="kt-icon">${s.icon || ''}</span><h2 id="ktTitle">${s.title}</h2></div>
        <p>${esc(s.text)}</p>`}
        ${s.video ? `<div class="kt-vid" data-state="paused">
          <video muted playsinline preload="auto" poster="/media/guides/${s.video}.jpg" src="/media/guides/${s.video}.mp4" aria-label="${esc(s.label || s.title)}"></video>
          <button type="button" class="kt-vid-play" aria-label="Play the video"><span aria-hidden="true"></span></button>
          <div class="kt-vid-bar" aria-hidden="true"><i></i></div></div>` : ''}
        ${s.q && trying ? '<p class="kt-fine">Just trying it: your answers aren’t saved.</p>' : ''}
        ${s === list.find(x => !x.q) && opts.welcomeEmail ? '<p class="kt-fine">We also sent a welcome email from support@knoxknowsapp.com.</p>' : ''}
        <div class="kt-foot${s.next ? ' kt-wide' : ''}"><div class="kt-dots" aria-label="Step ${i + 1} of ${list.length}">${dots}</div>
          <div class="kt-btns">${s.q && !s.skip ? '<button type="button" class="kt-btn kt-ghost" data-act="skipq">Skip</button>' : s.skip ? `<button type="button" class="kt-btn kt-ghost" data-act="end">${s.skip}</button>` : s.extra ? `<button type="button" class="kt-btn kt-ghost" data-act="extra">${esc(s.extra.label)}</button>` : s.tap && !s.tapOnly ? '<button type="button" class="kt-btn kt-ghost" data-act="next">Next</button>' : i > 0 && !last ? '<button type="button" class="kt-btn kt-ghost" data-act="back">Back</button>' : ''}
          ${s.tap ? `<button type="button" class="kt-btn kt-main" data-act="tap"><span class="kt-tap-ic" aria-hidden="true"></span>${esc(s.tap)}</button>` : `<button type="button" class="kt-btn kt-main" data-act="${last ? 'finish' : 'next'}">${s.next || 'Next'}</button>`}</div></div>`;
      // Long tours (many dots) + two buttons don't fit on one row: dots on top, buttons below.
      const foot = card.querySelector('.kt-foot'), fd = foot.querySelector('.kt-dots'), fb = foot.querySelector('.kt-btns');
      if (!foot.classList.contains('kt-wide') && fd.offsetWidth + fb.offsetWidth + 10 > foot.clientWidth) foot.classList.add('kt-wide');
      wireVideo();
      place();
      const nameIn = card.querySelector('.kt-name-in');
      if (nameIn) { nameIn.focus({ preventScroll: true }); nameIn.select(); } else card.focus({ preventScroll: true });
      // Reached the Flame Fest step: the separate Flame Fest popup would repeat it.
      if (s.id === 'fest') { try { localStorage.setItem('knoxFlameFestIntro2026.' + (window.currentUser?.uid || 'guest'), '1'); } catch (e) {} }
      if (s.cheer) cheer();
    }
    // The last January step: a little confetti and Knox's reward sound.
    function cheer() {
      window.knoxSound?.play?.('reward');
      if (document.documentElement.classList.contains('knox-reduce-motion')) return;
      const c = document.createElement('div'); c.className = 'kt-confetti'; c.setAttribute('aria-hidden', 'true');
      c.innerHTML = Array.from({ length: 36 }, (_, k) => `<i style="--x:${(k * 37) % 100}%;--c:${['#FF6B00', '#1CB0F6', '#1FA45A', '#A560F2', '#E23D93', '#FFC800'][k % 6]};--d:${1 + (k % 5) * .22}s;--r:${(k * 47) % 360}deg"></i>`).join('');
      layer.append(c); setTimeout(() => c.remove(), 2600);
    }
    let scrollT = 0;
    function onScroll() { cancelAnimationFrame(scrollT); scrollT = requestAnimationFrame(() => { if (running && card.isConnected) place(); }); }
    function end(finish) {
      gen++;
      stopVideo();
      if (list.some(x => x.q)) sendAnswers(true);
      removeEventListener('scroll', onScroll, true);
      const s = list[i];
      try { s?.leave?.(); } catch (e) {}
      if (list.some(x => x.prep || x.tap)) { closeLook(); closeBar(); closeProfile(); } // close what the tour opened
      removeEventListener('resize', place);
      document.removeEventListener('keydown', key, true);
      layer.remove();
      document.body.classList.remove('kt-open');
      running = false;
      dispatchEvent(new Event('knox-tour-done'));
      if (typeof finish === 'function') finish();
      else if (finish) { window.appStartNewChat?.(); setTimeout(() => document.getElementById('appChatInput')?.focus({ preventScroll: true }), 60); }
    }
    function key(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); }
      else if (e.target.classList?.contains('kt-name-in')) { if (e.key === 'Enter') { e.preventDefault(); nameNext(); } } // typing a name: arrows move in the box
      else if (e.key === 'ArrowRight' && i < list.length - 1) { if (list[i].tapOnly) tapIt(); else advance(); }
      else if (e.key === 'ArrowLeft' && i > 0) go(i - 1);
      else if (e.key === ' ' && list[i].video && !e.target.closest?.('button')) { e.preventDefault(); card.querySelector('.kt-vid')?.click(); } // Space: play / pause
      else if (e.key === 'Tab') { // keep focus inside the card
        const b = [...card.querySelectorAll('button, input')], f = b[0], l = b[b.length - 1];
        if (e.shiftKey && (document.activeElement === f || document.activeElement === card)) { e.preventDefault(); l.focus(); }
        else if (!e.shiftKey && document.activeElement === l) { e.preventDefault(); f.focus(); }
      }
    }
    card.addEventListener('click', e => {
      e.stopPropagation(); // the profile menu and look picker close on outside clicks
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('kt-chip')) { // a quick-question answer: one pick, or several for subjects (tap again to undo)
        const g = QS.find(q => q.k === b.parentElement.dataset.q), v = b.dataset.v;
        if (g.one) answers[g.k] = answers[g.k] === v ? '' : v; else answers[g.k] = picked(g, v) ? answers[g.k].filter(x => x !== v) : [...answers[g.k], v];
        b.parentElement.querySelectorAll('.kt-chip').forEach(c => c.setAttribute('aria-pressed', String(picked(g, c.dataset.v))));
        // One answer (grade, where you heard): picking it moves on by itself.
        if (g.one && answers[g.k]) { const at = i; setTimeout(() => { if (running && i === at) advance(); }, 280); }
        return;
      }
      if (b.classList.contains('kt-x') || b.dataset.act === 'end') end(false);
      else if (b.dataset.act === 'back') go(i - 1);
      else if (b.dataset.act === 'skipq') { const k = list[i].q; answers[k] = k === 'subjects' ? [] : ''; advance(); }
      else if (b.dataset.act === 'next') { if (list[i].q === 'name') nameNext(); else advance(); }
      else if (b.dataset.act === 'tap') tapIt();
      else if (b.dataset.act === 'extra') end(list[i].extra.run);
      else if (b.dataset.act === 'finish') { if (list[i].q) sendAnswers(); end(list[i].finish || true); }
    });
    // The name box: Knox's bubble says it back as you type ("Nice to meet you, …!").
    card.addEventListener('input', e => {
      if (!e.target.classList.contains('kt-name-in')) return;
      answers.name = e.target.value;
      const nm = answers.name.trim(), bad = !!nm && !okName(nm);
      card.querySelector('.kt-bubble h2').innerHTML = says('name').big;
      const note = card.querySelector('.kt-name-note');
      note.classList.toggle('kt-bad', bad);
      note.textContent = bad ? 'Just letters, please (spaces, - and ’ are fine too).' : 'This is what I’ll call you. You can change it any time in Account & Plan.';
    });
    function nameNext() {
      const nm = answers.name.trim();
      if (nm && !okName(nm)) { card.querySelector('.kt-name-in')?.focus(); return; }
      advance();
    }
    addEventListener('resize', place);
    addEventListener('scroll', onScroll, true); // the lit-up part moved (the bar panel scrolled)
    document.addEventListener('keydown', key, true);
    render();
  }

  // New accounts: wait until the app is on screen with nothing else open.
  // Includes the account loading screen: starting under it showed the tour on a blank page.
  // Also waits while the Advent Calendar, blind bags, the bag opening or a Knox pop-up is open.
  function busy() { return document.body.classList.contains('app-auth-pending') || [...document.querySelectorAll('.modal-backdrop, .ff-modal, .adv-wrap, .kb-wrap, .kb3-stage, .fc-modal, .sl-modal')].some(el => getComputedStyle(el).display !== 'none') || document.body.classList.contains('knox-flashcards'); }
  function maybeStart() {
    const u = window.currentUser;
    const forced = /[?&]tour=1\b/.test(location.search);
    if (!u || running || waiting) return;
    const made = Date.parse(u.metadata?.creationTime || '');
    const isNew = forced || (made && Date.now() - made < 3 * DAY && !seen());
    // Older accounts: once, during November, the "What's new" walkthrough instead.
    const older = !forced && !(made && Date.now() - made < 3 * DAY);
    // (Not on the preview / private version: they're the January site, so December's guide is over there.)
    const news = older && !onPreview && today() >= '2026-12-01' && today() <= '2026-12-31' && !newsSeen();
    // January: the January guide, once (on the private preview any time, to try it).
    const jan = older && ((today() >= '2027-01-01' && today() <= '2027-01-31') || onPreview) && !janSeen();
    if (!isNew && !news && !jan) return;
    if (!forced && /[?&]open=/.test(location.search)) return; // came here for something specific
    whenReady(jan ? { kind: 'jan' } : news ? { kind: 'news' } : {});
  }
  // Start once the app is on screen (not under the loading screen or sign-in box).
  let readyGen = 0;
  function whenReady(opts) {
    if (running) return;
    waiting = true;
    const gen = ++readyGen; // a newer request replaces this one
    let tries = 0;
    (function check() {
      if (!waiting || gen !== readyGen) return;
      // Give the study bar a moment to load (up to 4s): the tour's bar steps need it.
      if (!busy() && (window._knoxBar || window.userTier === 'mega' || tries >= 8)) return start(opts);
      if (++tries < 600) setTimeout(check, 500); else { waiting = false; dispatchEvent(new Event('knox-tour-done')); } // waits up to 5 minutes for the calendar etc. to close
    })();
  }
  addEventListener('knox-auth-changed', () => setTimeout(() => {
    maybeStart(); checked = true;
    if (!waiting && !running) dispatchEvent(new Event('knox-tour-done'));
  }, 900));

  // welcome: a brand-new sign-up (the welcome email note), replacing any check already waiting.
  window.knoxTour = { start, welcome: opts => whenReady(opts), whatsNew: () => start({ kind: 'news' }),
    january: () => start({ kind: 'jan' }), barGuide: () => start({ kind: 'jan', barOnly: true }),
    running: () => running, pending: () => !checked || waiting || running };
})();
