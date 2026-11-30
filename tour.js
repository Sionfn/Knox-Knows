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
//                               (the owner's profile menu has a button for it)
//   ?tour=1                   — always run it (for trying it out)
(function () {
  if (window.knoxTour) return;
  const DAY = 864e5;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const seenKey = () => 'knoxTour.' + (window.currentUser?.uid || 'guest');
  const seen = () => { try { return localStorage.getItem(seenKey()) === '1'; } catch (e) { return false; } };
  const markSeen = () => { try { localStorage.setItem(seenKey(), '1'); } catch (e) {} };
  const newsKey = () => 'knoxWhatsNewDec2026.' + (window.currentUser?.uid || 'guest');
  const newsSeen = () => { try { return localStorage.getItem(newsKey()) === '1'; } catch (e) { return false; } };
  const pad2 = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  // checked: sign-in is known and we've decided whether to show anything, so
  // Flame Fest's popup (which waits on pending()) never jumps in first.
  let waiting = false, running = false, checked = false;

  const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden'; };
  // A sidebar tool you hid lives under "More", so point there instead.
  // On phones the sidebar lives in the menu (☰): point at the menu button.
  const pick = sel => [...document.querySelectorAll(sel)].find(visible) || (sel.includes('sidebar-quicknav-link') ? [...document.querySelectorAll('#rightSidebar .sq-more, #mobileHistoryBtn')].find(visible) : null) || null;
  const phone = () => !(window.knoxDeskLayout ? window.knoxDeskLayout() : innerWidth > 900);
  const kIcon = name => window.KI ? `<span class="kt-emoji" aria-hidden="true">${window.KI(name, { tint: false })}</span>` : '';
  const PACK = '<img src="/bags/knox-pack.webp" alt="" style="object-fit:contain">';
  const navIcon = nav => { const i = document.querySelector(`.sidebar-quicknav-link${nav} .sq-icon`); return i ? i.outerHTML : ''; };

  function steps(name) {
    const tier = window.userTier;
    const paid = tier === 'plus' || tier === 'mega' || tier === 'paid';
    const plan = tier === 'mega' ? '💎 Mega Knox' : '⚡ Knox Plus';
    const fest = window.knoxAdvent?.active?.() ? ' This month, studying also opens a door on your Advent Calendar.'
      : window.knoxFlameFest?.active?.() ? ' This month, studying also lights your Flame Fest calendar for rewards.' : '';
    return [
      { color: 'orange', icon: '<img src="/knox-logo-square.jpg" alt="">', title: `Hi ${esc(name)}! I’m Knox`,
        text: 'Your study buddy for every subject. Let me show you around. It takes about 30 seconds.',
        next: 'Show me around', skip: 'Skip for now' },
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
      { color: 'orange', target: '#sidebarControlsSlot .account-status-row, #headerUsage', icon: kIcon('flame'), title: paid ? 'Your plan and streak' : 'Your questions and streak',
        text: (paid ? `You’re on ${plan}, so ask as much as you like.` : 'The coin shows how many questions you have. You start with 10, and get 5 more every day (you can save up to 20).') + ' Study every day to grow your streak.' + fest },
      { color: 'orange', icon: kIcon('party'), title: 'You’re all set!',
        text: 'Need help later? Open your profile menu and choose Help & support, or Show me around to see this again.',
        next: 'Ask my first question', done: true },
    ];
  }

  // The December 1 update, for students who already use Knox (shown once, Dec 1–31).
  function whatsNewSteps(name) {
    const advent = !!window.knoxAdvent?.active?.();
    return [
      { color: 'orange', icon: '<img src="/knox-logo-square.jpg" alt="">', title: name === 'there' ? 'The December update is here!' : `The December update is here, ${esc(name)}!`,
        text: 'Simulations, a graphing calculator, an Advent Calendar and a lot more. It takes about 30 seconds.',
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
      { color: 'red', target: '#darkModeToggle', icon: kIcon('tree'), title: 'Christmas mode',
        text: 'Red, green and a little snow. Pick Christmas or Christmas night from the look button all December.' },
      advent
        ? { color: 'red', icon: PACK, title: 'Open the Advent Calendar', // centered: the sidebar card rotates
            text: 'Study each day to open that day’s door: bonus questions, Flame Shields, new flame looks and a Knox blind bag behind every door. Collect all 12 figures!',
            next: 'Open my calendar', skip: 'Done', finish: () => window.knoxAdvent?.open() }
        : { color: 'orange', icon: kIcon('party'), title: 'That’s the big stuff!',
            text: 'See the full list any time on the What’s new page.',
            next: 'See everything new', skip: 'Done', finish: () => { location.href = '/updates'; } },
    ];
  }

  function start(opts = {}) {
    if (running) return;
    running = true; waiting = false;
    const first = (opts.name || window.currentUser?.displayName || '').split(' ')[0] || 'there';
    const news = opts.kind === 'news';
    if (news) { try { localStorage.setItem(newsKey(), '1'); } catch (e) {} } else markSeen();
    const list = news ? whatsNewSteps(first) : steps(first);
    // The app (and the website's home-screen version) has a tab bar instead of the sidebar.
    if (window.knoxAppShell) for (const step of list) {
      if (step.target?.includes('data-nav="learn"')) step.target = '.knox-app-tabs [data-tab="learn"]';
      if (step.target?.includes('.fc-nav')) step.target = '.knox-app-tabs [data-tab="flashcards"]';
      if (step.target?.includes('data-nav="calculator"')) { step.target = '.knox-app-tabs [data-tab="home"]'; step.text = 'Calculator lives on Home and beside your typing area. Work out the numbers, then tap Explain it to learn why.'; }
      if (step.target === '#inputOuter') step.target = '.knox-app-tabs [data-tab="chat"]';
      if (step.target?.includes('#sidebarControlsSlot') || step.target?.includes('#appUpgradeBtn')) { step.target = '.knox-app-tabs [data-tab="home"]'; if (step.title !== 'Meet Mega Knox') step.text = 'Tap your picture at the top of Home for your account, plan, progress and badges. Choose your favorite look there too.'; }
      if (step.title === 'You’re all set!') step.text = 'Tap your picture on Home for settings, your streak, appearance and Help & support. The orange camera button snaps a question from anywhere.';
      if (window.knoxNativeApp) {
        delete step.extra;
        if (step.title === 'Meet Mega Knox') step.text = 'Your Knox plan follows your account. Sign in with the same account you use on your other devices.';
        if (step.finish && step.id !== 'fest') step.finish = () => window.Capacitor.Plugins.Browser.open({ url: 'https://www.knoxknowsapp.com/updates' });
      } else if (step.finish && step.id !== 'fest') step.finish = () => window.knoxOpenPage?.('/updates');
    }
    let i = 0, spot = null;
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
      if (spot) { spot.remove(); spot = null; }
      layer.classList.toggle('kt-dim', !target);
      card.style.left = card.style.top = '';
      card.classList.toggle('kt-center', !target);
      if (!target) return;
      // Short laptops zoom the whole page (desktop-fit.js): work in its CSS pixels.
      const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1, b = target.getBoundingClientRect();
      const r = { left: b.left / z, top: b.top / z, right: b.right / z, bottom: b.bottom / z, width: b.width / z, height: b.height / z }, pad = 6;
      const W = innerWidth / z, H = innerHeight / z;
      spot = document.createElement('div');
      spot.className = 'kt-spot';
      Object.assign(spot.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
      layer.prepend(spot);
      // Beside the lit-up part when there's room (the sidebar), otherwise above or below it.
      const w = card.offsetWidth, h = card.offsetHeight, gap = 16;
      let x, y;
      if (r.right + pad + gap + w <= W - 12) { x = r.right + pad + gap; y = r.top + r.height / 2 - h / 2; }
      else { x = r.left + r.width / 2 - w / 2; y = r.top - pad - gap - h >= 12 ? r.top - pad - gap - h : r.bottom + pad + gap; }
      card.style.left = Math.max(12, Math.min(x, W - w - 12)) + 'px';
      card.style.top = Math.max(12, Math.min(y, H - h - 12)) + 'px';
    }
    function render() {
      const s = list[i], last = i === list.length - 1;
      layer.dataset.color = s.color;
      const dots = list.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('');
      card.innerHTML = `<button type="button" class="kt-x" aria-label="Close the tour">×</button>
        <div class="kt-head"><span class="kt-icon">${s.icon || ''}</span><h2 id="ktTitle">${s.title}</h2></div>
        <p>${esc(s.text)}</p>
        ${i === 0 && opts.welcomeEmail ? '<p class="kt-fine">We also sent a welcome email from support@knoxknowsapp.com.</p>' : ''}
        <div class="kt-foot${s.next ? ' kt-wide' : ''}"><div class="kt-dots" aria-label="Step ${i + 1} of ${list.length}">${dots}</div>
          <div class="kt-btns">${s.skip ? `<button type="button" class="kt-btn kt-ghost" data-act="end">${s.skip}</button>` : s.extra ? `<button type="button" class="kt-btn kt-ghost" data-act="extra">${esc(s.extra.label)}</button>` : i > 0 && !last ? '<button type="button" class="kt-btn kt-ghost" data-act="back">Back</button>' : ''}
          <button type="button" class="kt-btn kt-main" data-act="${last ? 'finish' : 'next'}">${s.next || 'Next'}</button></div></div>`;
      place();
      card.focus({ preventScroll: true });
      // Reached the Flame Fest step: the separate Flame Fest popup would repeat it.
      if (s.id === 'fest') { try { localStorage.setItem('knoxFlameFestIntro2026.' + (window.currentUser?.uid || 'guest'), '1'); } catch (e) {} }
    }
    function end(finish) {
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
      else if (e.key === 'ArrowRight' && i < list.length - 1) { i++; render(); }
      else if (e.key === 'ArrowLeft' && i > 0) { i--; render(); }
      else if (e.key === 'Tab') { // keep focus inside the card
        const b = [...card.querySelectorAll('button')], f = b[0], l = b[b.length - 1];
        if (e.shiftKey && (document.activeElement === f || document.activeElement === card)) { e.preventDefault(); l.focus(); }
        else if (!e.shiftKey && document.activeElement === l) { e.preventDefault(); f.focus(); }
      }
    }
    card.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('kt-x') || b.dataset.act === 'end') end(false);
      else if (b.dataset.act === 'back') { i--; render(); }
      else if (b.dataset.act === 'next') { i++; render(); }
      else if (b.dataset.act === 'extra') end(list[i].extra.run);
      else if (b.dataset.act === 'finish') end(list[i].finish || true);
    });
    addEventListener('resize', place);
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
    const news = !forced && !(made && Date.now() - made < 3 * DAY) && today() >= '2026-12-01' && today() <= '2026-12-31' && !newsSeen();
    if (!isNew && !news) return;
    if (!forced && /[?&]open=/.test(location.search)) return; // came here for something specific
    whenReady(news ? { kind: 'news' } : {});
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
      if (!busy()) return start(opts);
      if (++tries < 600) setTimeout(check, 500); else { waiting = false; dispatchEvent(new Event('knox-tour-done')); } // waits up to 5 minutes for the calendar etc. to close
    })();
  }
  addEventListener('knox-auth-changed', () => setTimeout(() => {
    maybeStart(); checked = true;
    if (!waiting && !running) dispatchEvent(new Event('knox-tour-done'));
  }, 900));

  // welcome: a brand-new sign-up (the welcome email note), replacing any check already waiting.
  window.knoxTour = { start, welcome: opts => whenReady(opts), whatsNew: () => start({ kind: 'news' }), pending: () => !checked || waiting || running };
})();
