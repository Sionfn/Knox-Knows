import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SourceTextModule, createContext, runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../app.html', import.meta.url), 'utf8');
const landing = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const extension = readFileSync(new URL('../extension-auth.html', import.meta.url), 'utf8');

test('chat scroll area reaches the main column edge while messages stay centered', () => {
  const rule = html.match(/#chatThread\s*\{([^}]+)\}/)?.[1] || '';
  assert.match(rule, /overflow-y:\s*auto/);
  assert.match(rule, /width:\s*100%/);
  assert.match(rule, /padding:\s*24px max\(24px, calc\(\(100% - 900px\) \/ 2\)\) 12px/);
  assert.doesNotMatch(rule, /max-width|margin:\s*0 auto/);
});

test('first paint is covered until auth, plan, usage, history and streak resolve', () => {
  assert.match(html, /<body class="app-auth-pending">/);
  assert.match(html, /\.app-auth-pending #appShell\s*\{ visibility: hidden; \}/);
  assert.match(html, /<div id="appLoading" role="status" aria-live="polite">/);
  assert.match(html, /await updatePlanUI\(\)/);
  // Plan, chats and streak load together, and the loading screen waits at most ACCOUNT_WAIT_MS for them.
  assert.match(html, /const account = Promise\.all\(\[fetchPlan\(user\.uid\), loadSidebarHistory\(\), loadStreak\(user\.uid\)\]\);/);
  assert.match(html, /const ACCOUNT_WAIT_MS = 5000, RESTORE_WAIT_MS = 4000;/);
  assert.match(html, /await Promise\.race\(\[account\.then\(\(\) => true\), new Promise\(r => setTimeout\(r, ACCOUNT_WAIT_MS, false\)\)\]\)/);
  assert.match(html, /if \(inTime\) afterAccount\(\); else account\.then\(afterAccount, \(\) => \{\}\);/);
  assert.match(html, /await Promise\.race\(\[window\.knoxRestoreSection\?\.\(\), new Promise\(r => setTimeout\(r, RESTORE_WAIT_MS\)\)\]\);/);
  assert.match(html, /if \(loadVersion === authLoadVersion\)\s*\{[\s\S]*?window\.finishAppLoading\(\)/);
});

test('all inline app scripts parse', () => {
  for (const page of [html, landing, extension]) {
    const scripts = [...page.matchAll(/<script(?:\s+type="module")?>([\s\S]*?)<\/script>/g)];
    assert.ok(scripts.length > 0);
    for (const [, source] of scripts) {
      new SourceTextModule(source, { context: createContext({}) });
    }
  }
});

test('landing and extension auth hide incomplete first paint, with a retry state', () => {
  assert.match(landing, /<body class="landing-loading">/);
  assert.match(landing, /<div id="landingLoading" role="status" aria-live="polite">/);
  assert.match(landing, /landingResolvedUid !== \(user\?\.uid \|\| null\)/);
  assert.match(landing, /if \(loadVersion === landingAuthVersion\)[\s\S]*?window\.finishLandingLoading\(\)/);
  assert.match(landing, /id="appFab" href="\/app"/);
  assert.match(extension, /<body class="extension-loading">/);
  assert.match(extension, /window\.finishExtensionLoading\(\)/);
});

test('entry routing: new devices see the landing first, members open the app, deep links keep their place (Jan 2027)', () => {
  const source = landing.match(/<script id="knox-entry-route">([\s\S]*?)<\/script>/)[1];
  // [path, where a device that has never signed in goes, where a member's device goes]
  const cases = [
    ['/', '/about', '/app'],
    ['/?utm_source=search', '/about?utm_source=search', '/app?utm_source=search'],
    ['/?utm_source=tiktok&fbclid=x', '/about?utm_source=tiktok&fbclid=x', '/app?utm_source=tiktok&fbclid=x'],
    ['/index.html', '/about', '/app'],
    ['/about', null, null],
    ['/about#pricing', null, null],
    ['/?invite=AbCd1234', '/app?invite=AbCd1234', '/app?invite=AbCd1234'],
    ['/?from=app', '/about?from=app', '/about?from=app'],
    ['/#pricing', '/about#pricing', '/about#pricing'],
    ['/?payment=success', '/about?payment=success', '/about?payment=success'],
    ['/?payment=cancelled', '/about?payment=cancelled', '/about?payment=cancelled'],
    ['/?action=login', '/about?action=login', '/about?action=login'],
  ];
  const store = init => { const m = new Map(Object.entries(init)); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
  for (const [path, fresh, member] of cases) {
    for (const [who, expected] of [['new', fresh], ['member', member]]) {
      const url = new URL(path, 'https://knox.example');
      let destination = null;
      const session = store({});
      runInNewContext(source, {
        URLSearchParams, sessionStorage: session,
        localStorage: store(who === 'member' ? { knoxSignedInHere: '1' } : {}),
        location: { pathname: url.pathname, search: url.search, hash: url.hash, replace(value) { destination = value; } },
      });
      assert.equal(destination, expected, who + ' ' + path);
      // Only a plain home visit by a new device is marked, so a signed-in member from before the update is handed on.
      assert.equal(session.m.get('knoxFromHome') === '1', who === 'new' && fresh === '/about' + url.search && !url.hash && !/from=|payment=|action=/.test(url.search), who + ' mark ' + path);
    }
  }
  const app = readFileSync(new URL('../app.html', import.meta.url), 'utf8');
  assert.match(app, /onAuthStateChanged\(auth, async \(user\) => \{\n    const loadVersion = \+\+authLoadVersion;\n[^\n]*\n    if \(user\) try \{ localStorage\.setItem\('knoxSignedInHere', '1'\); \} catch \(e\) \{\}/);
  assert.match(landing, /if \(user && fromHome && !sessionStorage\.getItem\('pendingCheckout'\)\) \{\n\s+setTimeout\(\(\) => location\.replace\('\/app'\), Math\.max\(0, MIN_LOADING_MS - /);
});

test('January loading screens: Knox card (orange border, darker edge, no glow), a flat loading bar, winter flakes behind the card only', () => {
  for (const [f, P] of [['app.html', 'app-loading'], ['index.html', 'landing-loading']]) {
    const html = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(html, new RegExp(`\\.${P}-content \\{ position: relative; min-width: 230px; border-color: var\\(--orange\\) !important; box-shadow: 0 6px 0 var\\(--orange-dark\\) !important; \\}`), f);
    assert.match(html, new RegExp(`\\.${P}-spinner::after \\{[^}]*background: var\\(--orange\\); animation: ${P}-bar`), f);
    assert.match(html, new RegExp(`html\\.knox-reduce-motion \\.${P}-spinner::after \\{ animation: none; width: 100%; \\}`), f);
    // Snow only in winter, only in the background — nothing on the card (user, Dec 2026).
    assert.match(html, new RegExp(`\\.${P}-flakes \\{ display: none; \\}`), f);
    assert.match(html, new RegExp(`html\\.knox-winter-season \\.${P}-flakes \\{ display: block;`), f);
    assert.match(html, /if \(winterOn\) document\.documentElement\.classList\.add\('knox-winter-season'\);/, f);
    assert.doesNotMatch(html, new RegExp(`${P}-snow`), f);
    assert.match(html, new RegExp(`<div class="${P}-flakes" aria-hidden="true">(<i></i>){12}</div>\\s*<div class="${P}-content">`), f);
  }
});

test('Flashcards: edit boxes can’t be dragged bigger; they grow with the text instead', () => {
  const css = readFileSync(new URL('../flashcards.css', import.meta.url), 'utf8'), js = readFileSync(new URL('../flashcards.js', import.meta.url), 'utf8');
  assert.match(css, /#flashcardsPanel \.fc-textarea \{ resize:none; field-sizing:content; min-height:92px; max-height:320px;/);
  assert.doesNotMatch(css, /resize:\s*vertical/);
  assert.match(js, /if\(!window\.CSS\?\.supports\?\.\('field-sizing','content'\)\)/);
});

test('Snow while you chat: Winter snow keeps falling behind the conversation, with a switch in Appearance', () => {
  const theme = readFileSync(new URL('../theme.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../winter.css', import.meta.url), 'utf8');
  assert.match(theme, /const CHAT_SNOW = 'knoxChatSnow';/);
  assert.match(theme, /localStorage\.getItem\(CHAT_SNOW\) !== '0'/, 'on unless turned off');
  assert.match(theme, /role="menuitemcheckbox" class="ktm-snow"/);
  assert.match(theme, /snow\.hidden = !isWinter\(\)/, 'the switch only shows in the Winter looks');
  assert.match(theme, /class="wn-chat-snow" aria-hidden="true"/);
  // Behind the answers, never over the calculator (or its full screen graph), the Learn bar or the sign-up banner.
  assert.match(css, /#chatColumn:has\(> #chatThread:not\(\.hidden\)\):not\(:has\(> #calcModal\.open\)\) > \.wn-chat-snow \{ display: block;[^}]*pointer-events: none;/);
  assert.match(css, /> :is\(#chatThread, #learnModeBar, #guestCta\) \{ position: relative; \}/);
  assert.match(css, /\.wn-chat-snow \.wn-flake \{ width: calc\(var\(--s\) \* 1\.7\)/, 'bigger flakes');
  // Its own class: .ktm-sw is the Background swatches' (mode-bg.css).
  assert.doesNotMatch(css, /\.ktm-sw\b/);
});

test('Ask Knox "Photo or file" shows a file, not a camera (it takes photos, PDFs, Word and PowerPoint)', () => {
  const html = readFileSync(new URL('../app.html', import.meta.url), 'utf8');
  const btn = html.match(/aria-label="Upload a photo, PDF, Word or PowerPoint file"><span class="cb-ic cb-gold">(<svg[^]*?<\/svg>)/)[1];
  assert.match(btn, /class="upload-file-ic"/);
  assert.doesNotMatch(btn, /<circle/);
});

test('Ask Knox bar matches the iPhone app: + · text · mic · send, and + holds photo, file and calculator', () => {
  const html = readFileSync(new URL('../app.html', import.meta.url), 'utf8');
  const bar = html.slice(html.indexOf('<div class="input-box" id="inputBox">'), html.indexOf('<p class="input-disclaimer">'));
  const order = ['id="appPlusBtn"', 'id="appChatInput"', 'id="appMicBtn"', 'id="appSendBtn"'].map(s => bar.indexOf(s));
  assert.ok(order.every(i => i > 0) && order.every((v, i) => !i || v > order[i - 1]), 'left to right: + · text · mic · send');
  assert.match(bar, /id="appPlusBtn"[^>]*aria-haspopup="menu" aria-expanded="false" aria-controls="appPlusMenu"/);
  const menu = bar.slice(bar.indexOf('id="appPlusMenu"'), bar.indexOf('<textarea'));
  assert.deepEqual([...menu.matchAll(/data-cb="(\w+)"/g)].map(m => m[1]), ['camera', 'file', 'calc', 'review']); // review: Learn only, hidden elsewhere
  assert.deepEqual([...menu.matchAll(/<b>([^<]+)<\/b>/g)].map(m => m[1]), ['Take a photo', 'Photo or file', 'Calculator', 'Review from your lessons']);
  // Each row its own color: camera orange, file gold, calculator blue, Learn's Review purple.
  assert.deepEqual([...menu.matchAll(/class="cb-ic (cb-\w+)"/g)].map(m => m[1]), ['cb-orange', 'cb-gold', 'cb-blue', 'cb-purple']);
  // No loose icons left beside the text: the old calculator and upload buttons are gone.
  assert.doesNotMatch(bar, /calc-btn|onclick="openCalc\(\)"|onclick="document\.getElementById\('appFileInput'\)\.click\(\)"/);
  // The mic starts hidden; chatbar.js shows it only where dictation works.
  assert.match(bar, /id="appMicBtn" class="input-icon-btn cb-mic" aria-label="Talk instead of typing" aria-pressed="false" hidden>/);
  // "Take a photo" opens the camera, and both pickers attach the same way.
  assert.match(bar, /<input type="file" id="appCameraInput" accept="image\/\*" capture="environment"/);
  assert.match(html, /\['appFileInput', 'appCameraInput'\]\.forEach\(id => \{\s*\$\(id\)\?\.addEventListener\('change'/);
  assert.match(html, /<link rel="stylesheet" href="\/chatbar\.css\?v=3">/);
  assert.match(html, /<script src="\/chatbar\.js\?v=2" defer><\/script>/);
});

test('Ask Knox bar script: menu works by tap and keyboard, mic only where it works and never keeps listening', () => {
  const js = readFileSync(new URL('../chatbar.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../chatbar.css', import.meta.url), 'utf8');
  // Camera only on phones and tablets; computers would just open the file picker twice.
  assert.match(js, /matchMedia\('\(hover: none\) and \(pointer: coarse\)'\)/);
  assert.match(js, /cam\.hidden = !touch\.matches/);
  // Picks run inside the tap so the browser allows the picker; calculator uses the app's own opener.
  assert.match(js, /if \(it\.dataset\.cb === 'camera'\) \$\('appCameraInput'\)\?\.click\(\);\s*else if \(it\.dataset\.cb === 'file'\) \$\('appFileInput'\)\?\.click\(\);\s*else if \(it\.dataset\.cb === 'calc'\) window\.openCalc\?\.\(\);/);
  for (const key of ['Escape', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab']) assert.match(js, new RegExp(`e\\.key === '${key}'`));
  assert.match(js, /document\.addEventListener\('pointerdown', e => \{\s*if \(!menu\.hidden && !menu\.contains\(e\.target\) && !plus\.contains\(e\.target\)\) closeMenu\(\);/);
  // Mic: the browser's own dictation (no AI cost), hidden in Firefox and Brave.
  assert.match(js, /const SR = window\.SpeechRecognition \|\| window\.webkitSpeechRecognition;/);
  assert.match(js, /const works = !!SR && !navigator\.brave;/);
  assert.match(js, /if \(mic && works\) mic\.hidden = false;/);
  // Stops on its own after 7 quiet seconds, when you leave the tab, and before a question is sent.
  assert.match(js, /quiet = setTimeout\(\(\) => stopVoice\(false\), 7000\)/);
  assert.match(js, /visibilitychange', \(\) => \{ if \(document\.hidden\) stopVoice\(true\); \}/);
  assert.match(js, /e\.target\.closest\?\.\('#appSendBtn'\)\) stopVoice\(true\)/);
  assert.match(js, /if \(drop\) \{ r\.onresult = null; finish\(\); \}/);
  // A browser that can't do it stops offering the mic.
  assert.match(js, /err === 'service-not-allowed' \|\| err === 'language-not-supported'\) \{\s*if \(mic\) mic\.hidden = true;/);
  // Knox look: flat red while listening, no motion with Knox's Reduce motion on, no sticky hover on phones.
  assert.match(css, /\.cb-mic\.is-on, \.cb-mic\.is-on:hover \{[^}]*background: var\(--red\);/);
  assert.match(css, /html\.knox-reduce-motion \.cb-mic\.is-on \{ animation: none; \}/);
  assert.match(css, /@media \(hover: none\) \{\s*\.cb-plus:not\(\[aria-expanded="true"\]\):hover/);
  assert.doesNotMatch(css, /0 0 \d+px[^;]*(orange|purple|red|blue)/, 'no colored glows');
});

test('Candy Cane Flame 3D peek: still stripes (no tearing), no sway, a plain red edge behind, no stacked haze', () => {
  const css = readFileSync(new URL('../flamefest.css', import.meta.url), 'utf8');
  assert.match(css, /\.fp-layer \.candy-flame \{ filter: none; will-change: auto; \}/);
  assert.match(css, /\.fp-layer \.candy-flame :is\(\.candy-body, \.candy-stripes\) \{ animation: none; \}/);
  assert.match(css, /\.fp-layer\.fp-depth \.candy-flame :is\(\.candy-stripes, \.cs, ellipse, circle\) \{ display: none; \}/);
  // The small flame still twists and sways.
  assert.match(css, /\.candy-flame \.candy-stripes \{ animation: candyTwist 1\.5s linear infinite; \}/);
});

test('3D peek: Candy Cane and Frost hop like the other flames (whole layer, so the stripes stay clean)', () => {
  const css = readFileSync(new URL('../flamefest.css', import.meta.url), 'utf8');
  assert.match(css, /\.fp-layer:has\(:is\(\.flame-candy, \.flame-frost\)\) \{ transform-origin: 50% 92%; animation: fpHop 1\.1s ease-in-out infinite; \}/);
  assert.match(css, /@keyframes fpHop \{ 0%, 100% \{ scale: 1 1; \} 25% \{ scale: \.97 1\.05; \}/);
  assert.match(css, /html\.knox-reduce-motion \.fp-layer:has\(:is\(\.flame-candy, \.flame-frost\)\) \{ animation: none; \}/);
  // Same beat as the fire flicker the other flames use.
  assert.match(css, /\.fp-layer \.knox-flame > svg \{ transform-origin: 50% 92%; animation: fpFlicker 1\.1s ease-in-out infinite; \}/);
});

test('Winter: nothing on the Learn home sits on the hills, sled or snowman (the review card moved to the banner, Dec 16)', () => {
  const css = readFileSync(new URL('../winter.css', import.meta.url), 'utf8'), js = readFileSync(new URL('../theme.js', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /has-learn-review/);
  assert.match(css, /html\.knox-winter #welcomeScreen > \.wn-deco \{ bottom: auto !important; height: var\(--wn-page-h, 100%\) !important; \}/);
  assert.match(js, /function fitWinterScene\(\) \{[\s\S]*?ws\.style\.removeProperty\('--wn-page-h'\);[\s\S]*?if \(h > ws\.clientHeight \+ 1\) ws\.style\.setProperty\('--wn-page-h', h \+ 'px'\);/);
  // Every part of the welcome screen (the review panel included) is watched, so the scene follows it.
  assert.match(js, /winterFitRO\.observe\(host\);\s*for \(const el of host\.children\) if \(!el\.classList\.contains\('wn-deco'\)\) winterFitRO\.observe\(el\);/);
  assert.doesNotMatch(js, /!ws\.classList\.contains\('has-learn-review'\)\) return;/);
});

test('Tour "where it lives" chips use Knox\'s pin icon, not the system pin emoji', () => {
  const tour = readFileSync(new URL('../tour.js', import.meta.url), 'utf8'), icons = readFileSync(new URL('../knox-icons.js', import.meta.url), 'utf8');
  assert.match(tour, /<div class="kt-where">\$\{window\.KI \? window\.KI\('pin'\) : ''\}\$\{esc\(s\.where\)\}<\/div>/);
  assert.doesNotMatch(tour, /📍|📌/);
  assert.match(icons, /pin: '<path d="M20 10c0 5\.5-8 12-8 12s-8-6\.5-8-12a8 8 0 0 1 16 0Z"\/><circle cx="12" cy="10" r="3"\/>'/);
  assert.match(icons, /'📍': 'pin', '📌': 'pin'/, 'any pin emoji elsewhere swaps to the Knox pin too');
});

test('Under an answer: just Copy, thumbs up and thumbs down (the Mega worksheet button came off)', () => {
  const fn = html.match(/function buildMessageActionsHtml\(fbId, showFeedback\) \{[\s\S]*?\n  \}/)?.[0] || '';
  assert.match(fn, /fb-copy/); assert.match(fn, /fb-up/); assert.match(fn, /fb-down/);
  assert.doesNotMatch(fn, /fb-make|fb-sep|appMakeWorksheet/);
  assert.doesNotMatch(html, /src="\/knox-make\.js|href="\/knox-make\.css/, 'the worksheet window is not loaded');
  assert.doesNotMatch(readFileSync(new URL('../updates.html', import.meta.url), 'utf8'), /printable worksheets|Mega Knox worksheets/);
});

test('Flames and the study bar open at once from a copy kept on this device (per account), then refresh quietly', () => {
  const ff = readFileSync(new URL('../flamefest.js', import.meta.url), 'utf8');
  assert.match(ff, /const savedFlames = \(\) => \{ if \(demo \|\| testMode\) return null;[^\n]*c\.uid === window\.currentUser\?\.uid && c\.host === location\.hostname/);
  assert.match(ff, /state = saved; saveFlames\(\);/, 'saved after every load');
  assert.match(ff, /if \(state\) \{ applyFlameStyle\(state\.flameStyle\); saveFlames\(\); \}/, 'and after a claim or a new look');
  assert.match(ff, /applyFlameStyle\('classic'\); state = window\.currentUser \? savedFlames\(\) : null; \}\);/, 'a new sign-in starts from its own copy');
  assert.match(ff, /addEventListener\('knox-auth-changed', \(\) => \{ if \(window\.currentUser && !state\) setTimeout/, 'no copy yet: loaded ahead, any time of year');
  assert.match(ff, /if \(!state\) await load\(\); else if \(!demo\) \{ const was = JSON\.stringify\(state\); loadQuietly\(\)/, 'opening refreshes the copy quietly');
  assert.match(html, /if \(window\._knoxBar\?\.uid !== uid && window\.userTier !== 'mega'\) \{ const kept = savedBar\(uid\); if \(kept\) window\._knoxBar = kept; \}/);
  assert.match(html, /if \(b\.resetsAt && b\.resetsAt <= Date\.now\(\)\) return \{ \.\.\.b, used: 0, left: b\.cap, pct: 100, resetsAt: 0, canBoost: false \};/, 'a refill while away shows full');
  assert.match(html, /window\._knoxBar = null; forgetBar\(\);/, 'no bar on this plan: nothing kept');
});

test('January notes and legal pages cover everything in the update', () => {
  const up = readFileSync(new URL('../updates.html', import.meta.url), 'utf8'), terms = readFileSync(new URL('../terms.html', import.meta.url), 'utf8'), privacy = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
  const jan = up.slice(up.indexOf('January 1, 2027'), up.indexOf('December 1, 2026'));
  for (const s of ['Your free question shows as a bar too', 'your flames and study bar show up right away', 'flashcard edit boxes grow as you type', 'A new Ask Knox bar', 'Knox only gets the words, never your voice', 'Snow while you chat', '3 new simulations', 'Full screen graphing', 'through February 7'])
    assert.ok(jan.includes(s), s);
  assert.match(terms, /Last updated: January 2027/);
  assert.match(terms, /Flame Fest, the Knox Advent Calendar or Knox's Board Game \(for example, a week of Mega Knox, or 3 days of Mega Knox for beating Rook\)/);
  assert.match(terms, /multiple accounts \(including inviting your own accounts\)/);
  assert.match(terms, /A hidden safety limit applies on Knox Plus and Mega Knox and during a Rush Hour to stop bots and abuse; normal studying never reaches it, and an account that does is slowed down or asked to take a short break rather than cut off\./, 'Plus and Mega fair use');
  assert.match(privacy, /Voice typing &amp; camera \(optional\)<\/span> — the microphone button in the Ask Knox bar uses your browser's own dictation[^<]*Knox never receives or stores your voice, only the text you choose to send/);
  assert.match(privacy, /Last updated: January 2027/);
  assert.match(privacy, /<span class="highlight">Invites<\/span>/);
  assert.match(privacy, /Quick loading<\/span> — a copy of your study bar, your Flames and Board Game progress and your Learn review topics/);
  // The iPhone app and what's bought in it are on all three pages (Dec 23).
  assert.match(privacy, /<span class="highlight">iPhone app<\/span>/); assert.match(privacy, /handled by Stripe on the website and by Apple in the iPhone app/); assert.match(privacy, /apple\.com\/legal\/privacy/);
  assert.doesNotMatch(privacy, /entirely by Stripe|all payment processing/);
  const refund = readFileSync(new URL('../refund.html', import.meta.url), 'utf8'); assert.match(terms, /Plans bought in the iPhone app/); assert.match(refund, /reportaproblem\.apple\.com/);
  assert.deepEqual([...refund.matchAll(/section-num">(\d+)</g)].map(m => Number(m[1])), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.doesNotMatch(privacy, /daily question count|seasonal one like Christmas|your Knox Plus perks/);
});

test('phones: pop-ups fit between Safari\'s bars, nothing stretches, and loading screens never wait forever', () => {
  const block = html.slice(html.indexOf("/* Phones (Dec 9 2026): pop-ups fit between Safari's bars"));
  assert.match(block, /\.usage-info-overlay, \.modal-backdrop, \.ff-modal, \.adv-wrap, \.kb-wrap \{\s*padding: 14px 14px calc\(64px \+ env\(safe-area-inset-bottom\)\);\s*overscroll-behavior: none;/);
  assert.match(block, /\.usage-info-card, \.auth-card, \.settings-card, \.ff-card \{ max-height: 100%; overscroll-behavior: none; \}/);
  assert.match(block, /\.adv-card, \.kb-card \{ max-height: calc\(100dvh - 78px - env\(safe-area-inset-bottom\)\); overscroll-behavior: none; \}/);
  assert.match(block, /#mobileHistoryDrawer \.drawer-panel \{ overscroll-behavior: none; \}/);
  assert.match(block, /#mobileHistoryDrawer \.xmas-lights \.xb \{ animation: none; \}/);
  assert.match(block, /html:has\(#mobileHistoryDrawer\.open\) #welcomeScreen :is\(\.xmas-deco, \.wn-deco\) \* \{ animation-play-state: paused !important; \}/);
  assert.match(block, /#welcomeScreen \{ overscroll-behavior: none; \}/);
  assert.match(html, /list\.scrollHeight - Math\.max\(400, list\.clientHeight\)\) loadMoreSidebarHistory\(\)/);
  const theme = readFileSync(new URL('../theme.js', import.meta.url), 'utf8');
  const winter = readFileSync(new URL('../winter.css', import.meta.url), 'utf8');
  assert.match(theme, /function fitWinterScene\(\)/);
  assert.match(winter, /html\.knox-winter #welcomeScreen > \.wn-deco \{ bottom: auto !important; height: var\(--wn-page-h, 100%\) !important; \}/);
  // The block comes after every event stylesheet, so it wins.
  assert.ok(html.indexOf("/* Phones (Dec 9 2026): pop-ups fit") > html.indexOf('<link rel="stylesheet" href="/bags.css">'));
  assert.match(landing, /html, body \{ overscroll-behavior-y: none; \}/);
  assert.match(landing, /await Promise\.race\(\[fetchAndSetPlan\(user\.uid\), new Promise\(r => setTimeout\(r, 5000\)\)\]\);/);
  const ret = readFileSync(new URL('../landing-return.js', import.meta.url), 'utf8');
  assert.match(ret, /window\.addEventListener\('load', done, \{ once: true \}\); setTimeout\(done, 1500\);/);
  assert.match(landing, /landing\.js\?v=jan-rec-1/);
});

test('phones: the landing top bar has Open Knox, and its Log in card fits between Safari\'s bars', () => {
  assert.match(landing, /<a href="\/app" class="header-app-btn" id="headerOpenKnox"><img [^>]*>Open Knox<\/a>/);
  const block = landing.slice(landing.indexOf('/* Phones: "Open Knox" in the top bar'));
  assert.match(block, /\.header-app-btn \{ display: none; \}\s*@media \(max-width: 640px\) \{/);
  assert.match(block, /#main-header \.header-logo \{ display: none; \}/);
  assert.match(landing, /\.login-modal \{ padding: 14px 14px calc\(64px \+ env\(safe-area-inset-bottom\)\); overscroll-behavior: none; \}/);
  assert.match(landing, /\.login-modal \.login-panel \{ max-height: 100%; overscroll-behavior: none; \}/);
  // Both come after the older phone rules, so they win.
  assert.ok(landing.indexOf('/* Phones: "Open Knox" in the top bar') > landing.indexOf('.header-open-knox { display:none; }'));
  assert.match(landing, /id="proBadge" aria-label="Upgrade"/);
});

// Dec 9 2026 (phone screenshots): the landing menu's header scrolled away, it had no
// Flashcards, and the app menu's Christmas lights covered "Your tools".
test('phones: both menus keep their header pinned, list the same tools (January has no Christmas lights)', () => {
  const landingMenu = landing.slice(landing.indexOf('<div class="ln-nav">'), landing.indexOf('<div class="ln-section">On this page</div>'));
  const tools = [...landingMenu.matchAll(/<span>([^<]+)<\/span>\s*<\/a>/g)].map(m => m[1]);
  assert.deepEqual(tools, ['Ask Knox', 'Learn', 'Calculator', 'Flashcards']);
  assert.match(landingMenu, /href="\/app\?open=flashcards"/);
  assert.match(landing, /#mobileNav \.ln-top \{[^}]*position:sticky; top:0; z-index:2; background:var\(--surface\);/);
  assert.match(landing, /overflow-y:auto; overscroll-behavior:none;/);
  assert.doesNotMatch(landing + html, /knox-christmas[^{]*(ln-nav|sidebar-quicknav) \{ padding-top/);
  assert.match(html, /#mobileHistoryDrawer \.sidebar-top \{ height: 68px; position: sticky; top: 0; z-index: 3; background: var\(--surface\); \}/);
  // A finger that starts a scroll on a row leaves it "hovered" on phones; only the open page may stay colored.
  assert.match(landing, /@media \(hover: none\) \{ #mobileNav \.ln-link:not\(\.ln-active\):hover \{ background:transparent; color:var\(--text-light\); \} \}/);
  assert.match(html, /@media \(hover: none\) \{\s*#mobileHistoryDrawer \.sidebar-quicknav-link:not\(\.sidebar-nav-active\):hover \{ background: transparent; color: var\(--text-light\); \}/);
});

test('phones: the landing footer never runs off the right edge (402px iPhones had the support email cut off)', () => {
  const phone = landing.slice(landing.indexOf('@media (max-width:640px) {'), landing.indexOf('/* Small phones */'));
  assert.match(phone, /\.rg-footer \{ grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) !important; gap:20px; \}/);
  assert.match(phone, /\.rg-footer > :first-child, \.rg-footer > :last-child \{ grid-column:1 \/ -1; \}/);
  assert.match(phone, /\.rg-footer a\[href\^="mailto:"\] \{ overflow-wrap:anywhere; \}/);
  // Brand first and Connect (with the email) last, so those two get the full width.
  const footer = landing.slice(landing.indexOf('<div class="rg-footer">'), landing.indexOf('</footer>'));
  const order = [...footer.matchAll(/<!-- (Brand|Product|Legal|Connect) -->/g)].map(m => m[1]);
  assert.deepEqual(order, ['Brand', 'Product', 'Legal', 'Connect']);
  assert.match(footer.slice(footer.indexOf('<!-- Connect -->')), /mailto:support@knoxknowsapp\.com/);
});

test('January: emails, guest messages and Knox Support describe the study bar from Jan 1 and the live Free credits before it', () => {
  const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const welcome = read('api/send-welcome-email.js'), hook = read('api/webhook.js'), ask = read('api/ask.js'), plans = read('api/_plans.js'), support = read('api/_support.js');
  assert.match(welcome, /import \{ barOn \} from '\.\/_bar\.js';/);
  assert.match(welcome, /You get a free study bar that fills back up 5 hours after you start, plus 2 Boosts every Monday/);
  assert.match(hook, /const freeLine = \(\) => barOn\(\) \? "its study bar, which fills back up 5 hours after you start" : "20 credits a day \(save up to 100\)";/);
  assert.equal((hook.match(/the free plan with \$\{freeLine\(\)\}/g) || []).length, 4);
  assert.match(hook, /get perks\(\) \{ return barOn\(\) \? "a study bar 5 times the size of Free's/);
  assert.match(ask, /const signupPitch = \(\) => barOn\(\)\n  \? "Sign up free for your own study bar\./);
  assert.equal((ask.match(/signupPitch\(\)/g) || []).length, 3);
  // Before the bar starts, January gives Free the same credits as the live site.
  assert.match(plans, /free: \{ regen: 20, max: 100, start: 50, doc: "bank" \}/);
  assert.match(support, /^- Free plan: starts with 50 credits, 20 more come back each day \(save up to 100\)/m);
  assert.match(support, /- The Ask Knox bar: tap \+ to add a photo/);
  for (const [name, s] of [['welcome', welcome], ['webhook', hook], ['ask', ask]])
    assert.doesNotMatch(s, /10 free questions|10 questions to start|5 free questions a day/, name);
});

test('the slow-answer note says what Knox is doing (with a Knox icon, never emoji) and scrolls into view unless you scrolled up', () => {
  const at = html.indexOf('const waitNotes = (() => {');
  const code = html.slice(at, at + 2600);
  assert.ok(at > 0);
  for (const [icon, text] of [['doc', 'Reading your file…'], ['camera', 'Reading your photo…'], ['math', 'Working through the math…'], ['pencil', 'Reading your writing…'], ['fox', 'Knox is working it out…']])
    assert.ok(code.includes(`'${icon}', `) && code.includes(text), text);
  assert.doesNotMatch(code, /🦊|searching the web/i, 'no emoji; web search is the AI\'s choice, never claimed');
  assert.match(code, /window\.KI\(icon, \{ tint: false \}\)/);
  assert.match(code, /atEnd = t && t\.scrollHeight - t\.scrollTop - t\.clientHeight < 140;/);
  assert.match(code, /if \(atEnd\) t\.scrollTo\(\{ top: t\.scrollHeight, behavior: matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches \? 'auto' : 'smooth' \}\);/);
  // What counts as math.
  const MATHY = new Function(html.match(/const MATHY = (\/.+\/i);/)[0].replace('const MATHY = ', 'return '))();
  for (const q of ['What is 7 times 8?', 'solve 2x + 3 = 11', 'x^2 - 4', 'find the area of a circle', '3/4 + 1/2']) assert.ok(MATHY.test(q), q);
  for (const q of ['Who won World War 1?', 'What is photosynthesis?', 'Write a thesis about Hamlet']) assert.ok(!MATHY.test(q), q);
});

test('January updates card (user, Dec 16): grouped, honest tags (Changed for things that are just different), and it matches what shipped', () => {
  const page = readFileSync(new URL('../updates.html', import.meta.url), 'utf8');
  const a = page.indexOf('January 1, 2027'), card = page.slice(a, page.indexOf('<div class="version-card">', a));
  assert.deepEqual([...card.matchAll(/<h3 class="change-group">([^<]+)<\/h3>/g)].map(m => m[1]), ['Ask Knox', 'Your study bar', 'New ways to study', 'Looks', 'Everything else']);
  assert.match(page, /\.tag-changed +\{ background:#F5EDFF; color:#7C3AED; \}/);
  assert.match(readFileSync(new URL('../legal-theme.css', import.meta.url), 'utf8'), /html\[data-theme="dark"\] \.tag-changed/);
  for (const t of ['Your study bar 🪙', 'A simpler home screen', 'Dark mode', 'Knox on Discord uses your bar', 'December wrapped up', 'Updated Terms and Privacy Policy', 'Review in Learn'])
    assert.match(card, new RegExp('tag-changed">Changed</span>\\s*<span class="change-text"><strong>' + t.replace(/[.*+?()[\]]/g, '\\$&')), t);
  assert.match(card, /<strong>Faster answers<\/strong> Knox’s answer now shows up while he writes it/);
  assert.match(card, /Knox adds a “Draw it out on the Whiteboard” button under his answer/);
  assert.doesNotMatch(card, /Watch a video on this/);
  assert.match(card, /speed him up to 1\.5x or 2x/);
  assert.match(card, /from Wikimedia Commons, free to use and credited/);
  assert.doesNotMatch(card, /museum, NASA|Pick up|January guide|Know when a quiz is ready|A heads-up when it matters/);
  assert.match(readFileSync(new URL('../api/_support.js', import.meta.url), 'utf8'), /Knox puts a "Draw it out on the Whiteboard" button under his Ask Knox answer/);
});
