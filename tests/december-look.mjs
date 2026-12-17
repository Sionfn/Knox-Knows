import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('badges never show a ? cursor; the landing keeps its colors in Dark; Family is 4 students', () => {
  const app = src('app.html'), landing = src('landing.css'), index = src('index.html');
  assert.doesNotMatch(app, /\.kbadge[^}]*cursor: help/);
  for (const [id, c] of [['#ask', '#FF6B00'], ['#learn', '#A560F2'], ['#flashcards', '#58CC02'], ['#streaks', '#FF4B4B']]) assert.match(landing, new RegExp(`html\\[data-theme="dark"\\] ${id}\\.kl-section \\{ background: color-mix\\(in srgb, ${c}`));
  assert.match(landing, /html\[data-theme="dark"\] #pricing\.kl-pricing \{ background: color-mix\(in srgb, #1CB0F6/);
  for (const html of [index, app]) assert.equal((html.match(/<svg class="kk-ic kk-family"[^]*?<\/svg>/)[0].match(/<circle /g) || []).length, 4, 'four students');
});

test('launch fixes from the Codex audit: Coming soon App Store, keyboard-safe sign-in, tour waits for the Advent Calendar, Learn input', () => {
  const landing = src('landing.js'), index = src('index.html'), app = src('app.html'), tour = src('tour.js');
  // The iPhone app is live (Dec 2): every App Store button links to it, no "Coming soon" left.
  assert.match(landing, /var APP_STORE_URL = 'https:\/\/apps\.apple\.com\/app\/id6833644500';/);
  assert.doesNotMatch(index, /[Cc]oming soon/);
  assert.match(index, /if \(e\.target\.closest\?\.\('button, a'\)\) return;/);
  for (const page of [index, app]) assert.match(page, /Keep Tab \/ Shift\+Tab inside the open sign-in dialog/);
  assert.match(tour, /\.adv-wrap, \.kb-wrap, \.kb3-stage/);
  assert.match(app, /input\.placeholder = learn \? \(home \? \(narrow \? 'Learn about…' : 'What do you want to learn\?'\)/);
});

test('Nov 30 polish: Knox-look Support (no Beta), Simulations banner like Flashcards, real pack everywhere, still tear, December What’s new', () => {
  const sw = src('support-widget.js'), sc = src('support-widget.css');
  assert.doesNotMatch(sw, /ks-beta|\(beta\)|👋/);
  assert.doesNotMatch(sc, /gradient/);
  assert.match(src('simlab.js'), /Your next “Whoa!” starts here\./);
  const tour = src('tour.js');
  assert.match(tour, /knoxWhatsNewDec2026/);
  assert.match(tour, /today\(\) >= '2026-12-01' && today\(\) <= '2026-12-31'/);
  assert.doesNotMatch(tour, /kt-emoji" aria-hidden="true">[^<$]/, 'no emoji icons in the tour');
});

test('Dec 1 last pass: knox-studied event, every promo card rotates (Mega longest), no profile badges, owner-only walkthrough button, updated tour, sidebar icons on page badges', () => {
  const app = src('app.html'), tour = src('tour.js');
  assert.match(app, /dispatchEvent\(new Event\('knox-studied'\)\)/);
  assert.match(app, /c\.classList\.contains\('sidebar-mega-card'\) \? 14000 : c\.classList\.contains\('sidebar-board-card'\) \? 10000 : 6000/, 'every card rotates; Mega stays longest');
  // Badges came back (Dec 1) as simple Knox tiles, with a Christmas 2026 set; never the old game emblems.
  assert.doesNotMatch(app, /kbadge|knoxBadgeEmblem/);
  assert.match(app, /window\.knoxBadgeTile = \(b, size = ''\) =>/);
  for (const id of ['advent', 'advent25', 'xmasday', 'collector', 'golden', 'joined', 'founder', 's3', 's7', 's30', 's100', 'discord', 'flamefest']) assert.match(app, new RegExp(`\\{ id: '${id}', set: '(xmas|knox)'`));
  assert.match(app, /id="ddEarnedBadges"/);
  assert.match(app, /el\.appendChild\(window\.knoxBadgesSection\(\)\)/);
  // The owner's "December update walkthrough" box is gone from the account menu (user, Dec 2).
  assert.doesNotMatch(app, /ddOwnerPreview|See the December update walkthrough/);
  assert.match(tour, /title: 'Simulations',/);
  assert.match(tour, /'Basic, scientific and graphing\./);
  assert.doesNotMatch(app, /kb-fox-wrap"><img/, 'Ask Knox badge uses its sidebar icon');
  assert.match(src('simlab.js'), /head\(`<svg class="bdg-ic"[^`]*<path d="M5 17c3-9 11-9 14 0"\/>/);
});

test('Appearance backgrounds: one per part, one pick for Light and Dark, Use for all of Knox, same names in both looks', () => {
  const js = src('mode-bg.js');
  assert.match(js, /const TWO_SCREENS = \{\};/);
  assert.match(js, /for \(const th of k === 'custom' \? \[t\] : \['light', 'dark'\]\)/);
  assert.match(js, /Use for all of Knox/);
  assert.doesNotMatch(js, /'Ember'|'Galaxy'|\['dark', 'Dark'\]|Each part keeps its own/);
  assert.match(js, /\['white', 'Plain'\][^\n]*\n\s+dark:\s+\[\['classic', 'Knox'\], \['og', 'OG'\], \['dark', 'Plain'\]/);
});

test('Knox look (user, Dec 16): the real logo peeks up big, half in, in front of the circles, and his eyes follow the mouse; the circles alone are "OG"', () => {
  const js = src('knox-look.js'), css = src('knox-look.css'), bg = src('mode-bg.js'), bgCss = src('mode-bg.css'), app = src('app.html'), winter = src('winter.css');
  // "Knox" is the default background (saved as 'classic', so everyone gets it), "OG" right next to it.
  assert.match(bg, /light: \[\['classic', 'Knox'\], \['og', 'OG'\], \['white', 'Plain'\]/);
  assert.match(bg, /return valid\(t, k\) \? k : 'classic';/);
  // OG paints exactly the old circles, in Light, Dark and Winter.
  assert.match(bgCss, /\[data-mb="classic"\], \[data-mb="og"\] \{ --mb-bg:var\(--cream\);/);
  assert.match(bgCss, /html\[data-theme="dark"\] :is\(\[data-mb="classic"\], \[data-mb="og"\]\) \{ --mb-c1:color-mix/);
  assert.match(winter, /html\.knox-winter :is\(\[data-mb="classic"\], \[data-mb="og"\]\)/);
  // Knox keeps the circles ("maybe add the circles back"); the user's own logo, with only the pupils drawn on top (so they can move).
  assert.doesNotMatch(css, /--mb-paint/);
  assert.ok(existsSync(new URL('../knox-face.webp', import.meta.url)), 'the logo file');
  assert.match(js, /<image href="\/knox-face\.webp\?v=\d+"/);
  assert.match(js, /class="kx-pupil"/);
  assert.match(js, /addEventListener\('pointermove'/);
  assert.match(js, /ev\.target\.id === 'appChatInput'/, 'looks at the ask box while you type');
  assert.match(js, /host\.insertAdjacentHTML\('afterbegin', PEEK\)/);
  assert.match(js, /classList\.toggle\('kx-none', !w\)/, 'left out when there is no room');
  assert.match(css, /html:not\(\.knox-winter\):not\(\.knox-seasonal\) body\[data-mb="classic"\] #welcomeScreen > \.kx-deco \{/);
  assert.match(css, /:not\(\.kx-deco\):not\(\.fall-tip\) \{ position: relative; z-index: 1; \}/, 'the Winter tip stays at the top');
  assert.match(css, /\.kx-peek \{ position: absolute; left: 84px; bottom: calc\(var\(--kx-w, 180px\) \* -0\.123\);/, 'bottom left, in front of the circle, down to his smile');
  assert.match(js, /const SHOW = 0\.88;/); assert.match(js, /for \(let t = 300; t >= 130; t -= 10\)/, 'big ("shouldnt he be bigger")');
  assert.doesNotMatch(css, /#inputOuter|margin-bottom/, 'the home sits exactly where OG has it ("it moves everything up")');
  assert.match(css, /\.ktm-sw\[data-mb="classic"\] \.ktm-sw-art::after \{ content: ''; position: absolute;[^}]*url\("\/knox-face\.webp/, 'the swatch: the circles with Knox in front');
  // Knox look: flat, no glows, gradients or bobbing.
  assert.doesNotMatch(js + css, /gradient|blur\(|drop-shadow|@keyframes|animation/);
  assert.match(app, /<link rel="stylesheet" href="\/knox-look\.css\?v=\d+">/);
  assert.match(app, /<script src="\/knox-look\.js\?v=\d+" defer><\/script>/);
});

test('Dec 1 audit fixes: projectile sim lands exactly (matches the answer), Check label centered, citations orange, white look icon on the phone header, landing Sims icon yellow', () => {
  const sim = src('simlab.js'), app = src('app.html');
  assert.match(sim, /function integrate\(init, step, tEnd, dt = 1 \/ 240, stop, edge\)/);
  assert.match(sim, /\}, 600, 1 \/ 240, p => p\.y < 0, p => p\.y\);/);
  assert.match(app, /\.knox-check \{ display: flex; align-items: center;/);
  assert.match(app, /\.knox-citation \{[^}]*border: 2px solid var\(--orange\)/);
  assert.match(app, /#appHeader \{ background: var\(--surface\); border-bottom: 2px solid var\(--border\);/, 'the phone top bar is the light Knox bar');
  assert.match(src('index.html'), /<span class="kl-pill-ic is-sims">/);
  assert.match(src('landing.css'), /\.kl-pill \.kl-pill-ic\.is-sims \{ background:#FFF4CC; color:#B98500;/);
});

test('Explain it uses the Learn book (not a gold bulb on purple); no home-screen web app mode', () => {
  for (const f of ['calc.js', 'calc-graph.js']) { assert.doesNotMatch(src(f), /💡 Explain it/, f); assert.match(src(f), /<svg class="kc-learn-ic"[^]*?<\/svg>Explain it/, f); }
  for (const f of ['app.html', 'index.html']) { assert.doesNotMatch(src(f), /web-app-capable|rel="manifest"/, f); }
  for (const f of ['app.html', 'index.html', 'deck.html']) assert.match(src(f), /<script src="\/no-webapp\.js"><\/script>/, f);
  assert.match(src('no-webapp.js'), /navigator\.standalone === true \|\| mm\('\(display-mode: standalone\)'\)/);
  assert.doesNotMatch(src('no-webapp.js'), /mm\('\(display-mode: (fullscreen|minimal-ui)\)'\)/, 'a full-screen browser window is never blocked');
  assert.match(src('no-webapp.js'), /if \(cap && cap\.isNativePlatform && cap\.isNativePlatform\(\)\) return;/, 'the real iPhone app is never blocked');
});

test('narrow computer windows keep the desktop layout, zoomed; phones and tablets keep the phone layout; the landing page is untouched', () => {
  const fit = src('desktop-fit.js'), app = src('app.html');
  assert.match(fit, /var DESK = '\(min-width: 901px\), \(min-width: 769px\) and \(hover: hover\) and \(pointer: fine\)';/);
  assert.match(fit, /if \(narrowOK && desk && innerWidth < REF_WIDTH\) z = Math\.min\(z, innerWidth \/ REF_WIDTH\);/);
  assert.match(app, /<script src="\/desktop-fit\.js" data-narrow="desktop"><\/script>/);
  assert.match(src('index.html'), /<script src="\/desktop-fit\.js"><\/script>/, 'the landing page keeps its own phone layout');
  assert.doesNotMatch(app, /innerWidth > 900/);
  assert.doesNotMatch(app, /@media \(max-width: 900px\) \{/);
  assert.match(app, /@media \(min-width: 901px\), \(min-width: 769px\) and \(hover: hover\) and \(pointer: fine\) \{/);
  for (const [f, w] of [['calc.css', 820], ['simlab.css', 860]]) assert.match(src(f), new RegExp(`@media \\(max-width: 768px\\), \\(max-width: ${w}px\\) and \\(hover: none\\)`), f);
});

test('Knox icons, not phone emoji: Quiz me and its games, example chips, fox, Sims note, celebrations; quiz score counts at once; links copy safely; deck links span Quiz me', () => {
  const ki = src('knox-icons.js'), fc = src('flashcards.js'), app = src('app.html');
  for (const k of ["'❓': 'quiz'", "'🔤': 'choices'", "'🧩': 'match'", "'🦊': 'fox'", "'💻': 'device'", "'⏱': 'clock'", "'🔎': 'search'", "'🙋': 'person'"]) assert.ok(ki.includes(k), k);
  assert.doesNotMatch(fc, /🎯|class="no-ki"|fc-examples no-ki/);
  assert.match(fc, /tally\.textContent=quiz\.right\+' right'/);
  assert.match(fc, /await window\.knoxCopyLink\(url,/);
  assert.match(src('simlab.js'), /await window\.knoxCopyLink\(url,/);
  assert.match(src('simlab.js'), /💻 Your sims save on this device/);
  assert.match(app, /window\.knoxCopyLink = async function \(url, onCopied\)/);
  assert.doesNotMatch(app, /celebrations keep real emoji|class="no-ki">🎉/);
  assert.doesNotMatch(app, /linear-gradient\(135deg,#FF6B00,#FF9500\)/, 'the streak toast is flat Knox orange');
  assert.match(src('flashcards.css'), /\.fc-deck \.fc-deck-more \{ display: flex; justify-content: space-between;/);
});

test('Flashcards pop-ups (on the page body) bring their own button colors', () => {
  assert.match(src('flashcards.css'), /\.fc-modal \{ --fc-acc:var\(--green\); --fc-acc-dark:var\(--green-dark\); --fc-acc-light:var\(--green-light\);/);
});

test('phones: light Knox top bars (app and landing), 2×2 topics, no Chrome extension card in the phone menu, one-line Learn banner, no Mega gradients', () => {
  const app = src('app.html'), index = src('index.html');
  assert.match(app, /#appHeader \{ background: var\(--surface\); border-bottom: 2px solid var\(--border\);/);
  assert.match(index, /#main-header \{ background: var\(--surface\); border-bottom: 2px solid var\(--border\);/);
  for (const f of [app, index]) assert.match(f, /<meta name="theme-color" content="#FFFFFF">/);
  assert.match(app, /\.suggestion-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); gap: 10px; \}/);
  assert.match(src('app.html'), /body:not\(\.app-guest\) #appHeader #darkModeToggle \{ display: none; \}/);
  assert.match(src('theme.js'), /window\.knoxOpenLook = function/);
  const drawer = app.slice(app.indexOf('id="mobileHistoryList"'), app.indexOf('id="drawerAccountBtn"'));
  assert.doesNotMatch(drawer, /chromewebstore/, 'no Chrome extension card on phones');
  assert.doesNotMatch(drawer, /sidebar-advent-card|sidebar-discord-card/, 'no promo cards in the phone menu (Dec 2)');
  assert.match(app, /#learnModeBar \.lmb-more \{ display: none; \}/);
  assert.doesNotMatch(app, /linear-gradient/);
});

test('several photos in one message: Free 1, Plus 2, Mega 5 (app + server), a clear "can’t add more" note, plan cards and pricing say so; App Store hover', () => {
  const app = src('app.html'), ask = src('api/ask.js'), index = src('index.html');
  assert.match(app, /const PHOTOS_PER_MESSAGE = \{ free: 1, plus: 2, mega: 5 \};/);
  assert.match(app, /You can’t add any more photos/);
  assert.match(app, /pages:\s+sendPages\?\.length \? sendPages : undefined/);
  assert.match(app, /<input type="file" id="appFileInput" multiple /);
  assert.match(ask, /const extraAllowed = \{ free: 0, plus: 1, mega: 4 \}\[tier\] \?\? 0;/);
  assert.match(ask, /\.\.\.extraPages\.map\(p => \(\{ type: "image_url"/);
  assert.match(app, /<li><strong>Up to 5 photos in one message<\/strong>/);
  assert.match(index, /Photos in one message<small>/);
  assert.match(src('landing.css'), /\.kl-store:hover, \.kl-app \.kl-store:hover, html\[data-theme="dark"\] \.kl-store:hover \{/);
});

test('Background tabs take you there, Quiz me icon is a test paper', () => {
  assert.match(src('mode-bg.js'), /window\._knoxKeepLookMenu = true;/);
  assert.match(src('theme.js'), /if \(window\._knoxKeepLookMenu\) return;/);
  assert.match(src('knox-icons.js'), /quiz: '<rect x="4" y="2\.5" width="16" height="19" rx="3"\/><path d="M8 7\.5h8M8 11\.5h5"\/>/);
});

test('answers: only line-starting labels are blue (key words dark bold); Ask Knox answers land at their start, Learn stays at the bottom', () => {
  const app = src('app.html');
  assert.match(app, /' class="kx-label"'/);
  assert.match(app, /\.msg-knox-bubble strong \{ color: var\(--text\); font-weight: 800; \}\n    \.msg-knox-bubble strong\.kx-label \{ color: var\(--blue-dark\); \}/);
  assert.match(app, /function scrollToAnswer\(row\)/);
  assert.match(app, /if \(learn \|\| t\.scrollHeight - top <= t\.clientHeight\) \{ t\.scrollTop = t\.scrollHeight; return; \}/);
});

test('Back to answer wears Ask/Learn color; no hover lift that flashes; chat never slides sideways', () => {
  assert.match(src('simlab.js'), /'ghost sl-back-ans'/);
  assert.match(src('simlab.css'), /\.sl-back-ans\[data-from="learn"\] \{ background: var\(--purple-light\);/);
  assert.doesNotMatch(src('tour.css'), /\.kt-main:hover \{ transform/);
  assert.match(src('app.html'), /overflow-x: hidden;\n    \}\n    \.msg-knox-bubble, \.msg-user-bubble \{ max-width: 100%; overflow-wrap: anywhere; \}/);
});

test('Learn mode mentions use Learn’s book icon; the sidebar folds itself in smaller windows', () => {
  assert.match(src('knox-icons.js'), /'🎓': 'learn',/);
  assert.match(src('app.html'), /const narrow = desk && innerWidth \/ \(window\.knoxZoom \|\| 1\) < 1100;/);
  assert.match(src('app.html'), /window\._knoxSidebarManual\?\.\(\);/);
});

test('Knox Plus credits ship Dec 1: 50 a day, save up to 200, typed questions unlimited; earlier Plus stays unlimited until renewal; pricing and plan card say so', () => {
  const plans = src('api/_plans.js'), me = src('api/me.js'), ask = src('api/ask.js'), index = src('index.html'), app = src('app.html');
  assert.match(plans, /plus: \{ regen: 50, max: 200, start: 50, doc: "plusBank" \}/);
  assert.match(me, /resolvePlusRollover\(db, userRef, userData, now\)/);
  assert.match(ask, /const usePlusBank = tier === "plus" && !!\(image \|\| doc\)/);
  assert.match(ask, /PHOTO_CREDIT_COST \* \(1 \+ \(Array\.isArray\(pages\) \? pages\.length : 0\)\)/);
  assert.match(src('api/redeem.js'), /field === 'plusUntil' && plusCreditsOn\(\) \? \{ plusGiftLegacyUntil: giftPlusLegacyUntil\(data\) \}/);
  // January: the pricing talks about the study bar (Plus = 5× the Free bar), not credits.
  assert.match(index, /<span id="kpPlusQuestions">5× the Free study bar\*<\/span>/);
  assert.match(index, /<span class="pt-text plus">5× the bar\*<\/span>/);
  assert.match(app, /<span class="ui-tag">Unlimited typed questions<\/span><\/div><\/div>\n        \$\{passBanner\('plus'\)\}\n        <div class="ui-big"><b>\$\{st\.left\}<\/b>/);
  assert.match(src('sidebar-tools.css'), /#mobileHistoryDrawer \.sq-edit \{ display:none; \}/);
});

test('Dark mode landing is Light’s colors made dark (Dark only)', () => {
  const l = src('landing.css');
  assert.match(l, /html\[data-theme="dark"\]:not\(\.knox-christmas\) \.kl-app \{ background: color-mix\(in srgb, #FF8A2B 11%, var\(--cream\)\); \}/);
  assert.match(l, /html\[data-theme="dark"\]:not\(\.knox-christmas\) #streaks\.kl-section::before \{ background: rgba\(255, 75, 75, \.16\); \}/);
});

test('What’s New has the full December 1 entry (incl. the Plus credits change); info pages use the light Knox top bar', () => {
  const u = src('updates.html');
  const dec = u.slice(u.indexOf('version-badge">v1.6'), u.indexOf('version-badge">v1.5'));
  for (const t of ['The Simulation Lab', 'Graph anything', 'The Knox Advent Calendar', 'Knox’s Christmas blind bags', 'Christmas looks', 'Answers that check the web', 'Several photos in one message', 'Flashcards: Quiz me', 'Flashcards: Community and share links', 'Knox Plus: unlimited typed questions + 50 photo credits a day', 'Knox for iPhone is coming']) assert.ok(dec.includes(t), t);
  assert.match(dec, /stays fully unlimited until your next renewal/);
  assert.match(src('legal-theme.css'), /header \{ background:#FFFFFF !important; border-bottom:2px solid #E5E5E5 !important;/);
});

test('Dec 2 phone audit: profile menus scroll to Sign out, phone pair centered, two flames a row, no Chrome card on phones, iPhone app is out', () => {
  const app = src('app.html'), index = src('index.html'), l = src('landing.css');
  const ddApp = app.slice(app.indexOf('#appAccountDropdown {'), app.indexOf('}', app.indexOf('#appAccountDropdown {')));
  assert.match(ddApp, /overflow-y: auto/);
  const ddLanding = index.slice(index.indexOf('.account-dropdown {'), index.indexOf('}', index.indexOf('.account-dropdown {')));
  assert.match(ddLanding, /max-height: calc\(100dvh/); assert.match(ddLanding, /overflow-y: auto/);
  assert.match(l, /\.kl-app-phones \{ height:470px; transform:scale\(\.76\); \}/);
  assert.match(l, /\.kl-app-phones \.kl-phone\.back \{ transform:translateX\(-80px\)/);
  assert.match(l, /\.kl-app-phones \.kl-phone\.front \{ transform:translateX\(68px\)/);
  assert.match(index, /threshold: 0\.05, rootMargin: '0px 0px 25% 0px'/);
  assert.match(l, /\.kl-flames \{ display:grid; grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(l, /\.kl-platform\[href\*="chromewebstore"\] \{ display:none; \}/);
  assert.match(app, /\.sa-row:has\(\.sa-size\) \.sa-copy \{ flex-basis: 100%; \}/);
  assert.doesNotMatch(index, /soon on iPhone/);
  // Phone browsers' top strip is white in the app too (like the landing page and the top bars).
  assert.match(app, /\(display-mode: browser\) \{\n      html, body \{ background: var\(--surface\) !important; \}/);
  assert.match(l, /#home\.kl-hero \{ position:relative; overflow:hidden; background:var\(--surface\);/);
  assert.match(index, /\(display-mode: browser\) \{\n      html, body \{ background: var\(--surface\) !important; \}/);
  // Free saves up to 100 credits until the study bar starts (same as the live site).
  assert.match(index, /window\.knoxFreeCap = \(\) => 100;/);
  assert.equal((index.match(/<span data-free-cap>/g) || []).length, 0); // January: no more credit caps on the landing
  assert.match(index, /tag: 'Study bar, refills every 5 hours' }/); // January: the plan card shows the study bar
});

test('January: pricing, FAQ, Terms and Privacy describe the study bar, not credits', () => {
  const index = src('index.html'), terms = src('terms.html'), priv = src('privacy.html');
  for (const old of ['10 credits to start', '50 credits a day', '5 more every day', '5 free/day']) assert.ok(!index.includes(old), old);
  assert.match(index, /A study bar that refills every 5 hours\*/);
  assert.match(terms, /<strong>The study bar\.<\/strong>/);
  assert.match(terms, /Last updated: January 2027/);
  assert.match(priv, /how much of your study bar you've used/);
});

test('January: Winter and Winter night looks (same scene; night = Winter made dark), Dark has no glows', () => {
  const theme = src('theme.js'), w = src('winter.css'), app = src('app.html'), index = src('index.html'), mb = src('mode-bg.css'), sea = src('seasonal.css');
  assert.match(theme, /\{ id: 'winter', ki: 'snowDay'/);
  assert.match(theme, /\{ id: 'winter-night', ki: 'snowNight'/);
  assert.match(theme, /const winterSeason = \(\) => new Date\(\)\.getMonth\(\) <= 1/);
  for (const page of [app, index]) { assert.match(page, /href="\/winter\.css(\?v=[^"]*)?"/); assert.match(page, /classList\.add\('knox-winter'\)/); }
  assert.ok(!/moon|star/i.test(w.slice(w.indexOf('Winter night ('))), 'Winter night adds no moon or stars');
  assert.ok(!/0 0 \d+px/.test(w), 'nothing glows in the Winter looks');
  assert.match(mb, /html\[data-theme="dark"\] body\[data-mb\] \{ --mb-glow:1px; \}/);
  assert.match(sea, /\.welcome-accent,\nhtml\[data-theme="dark"\]:not\(\.knox-seasonal\) \.hero-accent \{ text-shadow: none; \}/);
  assert.ok(!/0 0 26px color-mix\(in srgb, var\(--bdg\)/.test(app), 'Dark badges are flat');
});

test('January: small sidebar shows the study bar (rings above it for Boosts / Rush Hours) and board game; Winter keeps Ask Knox orange', () => {
  const sb = src('study-bar.css'), w = src('winter.css'), theme = src('theme.js');
  // Small sidebar: the usage box keeps its size; two rings above it (filled when a Boost / Rush Hour is saved).
  assert.match(sb, /\.bd-dot \.kk-ic \{ width: 12px; height: 12px; filter: grayscale\(1\); opacity: \.45; \}/); // none saved = grey, icon still there
  assert.ok(!/W_ICICLES/.test(src('theme.js')), 'no icicles');
  assert.ok(!/#headerUsage \{ box-shadow: 0 0 0 2px/.test(sb), 'no ring around the box');
  assert.match(src('app.html'), /bd\.classList\.toggle\('on', boost\); rd\.classList\.toggle\('on', rush\);/);
  assert.ok(!/#darkModeToggle \{ display: flex !important/.test(sb), 'Appearance stays in the profile menu, not the small sidebar');
  assert.match(sb, /#sidebarControlsSlot #streakPill #streakFlame \{ font-size: 16px; \}/, 'flame box reads as big as the rest');
  assert.match(sb, /#sidebarControlsSlot #streakPill\.dim \{ opacity: 1; \}/, 'the flame box itself never fades');
  assert.ok(!/--orange:\s*#1CB0F6/.test(w), 'Ask Knox is not Calculator blue in Winter');
  assert.ok(!/mitten/i.test(theme + w), 'no mittens');
  assert.match(theme, /const W_CLOUDS = /);
});

// Audit, Dec 15: Fall is off (fallSeason() is false), so its hidden scenery isn't built on every
// visit any more, and the Fall-only files don't load. The "Fall is resting" note still works.
test('the hidden Fall scenery is only built in Fall, and its files no longer load', () => {
  const theme = src('theme.js');
  assert.match(theme, /const fallSeason = \(\) => false;/);
  assert.match(theme, /if \(fallSeason\(\)\) \{ decorate\(\); arrangeHarvest\(\); \} winterDecorate\(\);/);
  for (const page of ['app.html', 'index.html']) {
    const h = src(page);
    assert.ok(!/pumpkin-patch\.(js|css)|\/harvest\.css/.test(h), page + ' loads a Fall-only file');
    assert.match(h, /\/seasonal\.css\?v=flat-dark-2/, page + ' still loads seasonal.css (theme menu)');
  }
  assert.match(src('seasonal.css'), /\.fall-rest-note \{ position:fixed;/);
});

test('Ask home: Knox\'s hello fits inside the ask box\'s edges, and answer sims wear the Simulations icon (user, Dec 16)', () => {
  const css = src('knox-memory.css'), js = src('knox-memory.js'), lab = src('simlab.js');
  // "this is right in the middle right idk why it looks weird": the avatar hung past the box's left edge.
  assert.match(css, /\.kmem-hello \{ position: relative; box-sizing: border-box; width: 100%; max-width: 720px; padding-left: 58px;/);
  assert.match(css, /\.kmem-avatar \{ position: absolute; left: -58px;/, 'into the 58px the box keeps for it');
  assert.doesNotMatch(css + js, /kmem-inside|fitAvatar/);
  // "shouldnt this be the sims logo": every "Try it yourself" card, Lab sims too.
  assert.match(lab, /<span class="ksim-badge" aria-hidden="true">\$\{ki\('sim', false\)\}<\/span><span><b>Try it yourself<\/b>/);
  assert.match(src('sims.js'), /<span class="ksim-badge" aria-hidden="true">\$\{window\.KI \? window\.KI\('sim', \{ tint: false \}\) : ''\}/);
});

test('Knox\'s hello lines fit on one line in the ask box\'s width (user, Dec 16: "did the speech bubble get bigger?")', () => {
  const js = src('knox-memory.js'), part = js.slice(js.indexOf('const FUN = ['), js.indexOf('const DOTS'));
  const lines = [...part.matchAll(/'([^'\n]{12,})'/g)].map(m => m[1]);
  assert.ok(lines.length > 40, 'found his lines');
  for (const t of lines) assert.ok(t.length <= 78, `${t.length}: ${t}`);
});
