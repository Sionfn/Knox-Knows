import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('blind bags: the real Christmas scene in every look, the real pack on the counter, the tear starts where you press', () => {
  const js = src('bags3d.js'), css = src('bags3d.css');
  assert.match(js, /const root = document\.documentElement, xmas = true, night = root\.getAttribute\('data-theme'\) === 'dark';/);
  assert.match(css, /\.kb3-stage\.is-xmas \.xmas-deco \{ display: block;/);
  assert.match(css, /\.kb3-stage\.is-night \.xmas-night-sky \{ display: block;/);
  assert.match(js, /<img class="kb3-left-pack" src="\$\{packPic\}" alt="">/);
  assert.doesNotMatch(js, /KI\('bag'/, 'no bag icon on the counter');
  assert.match(js, /side = x > \(line\.x1 \+ line\.x2\) \/ 2 \? -1 : 1;/);
  assert.match(js, /stage\.classList\.toggle\('dir-left', side < 0\)/);
  assert.match(js, /peelStrip\(vf, dir \|\| side\)/);
});

test('badges never show a ? cursor; the landing keeps its colors in Dark; no snow over Pricing and FAQ small print; Family is 4 students', () => {
  const app = src('app.html'), landing = src('landing.css'), theme = src('theme.js'), index = src('index.html');
  assert.doesNotMatch(app, /\.kbadge[^}]*cursor: help/);
  assert.doesNotMatch(src('advent.css'), /cursor: help/);
  for (const [id, c] of [['#ask', '#FF6B00'], ['#learn', '#A560F2'], ['#flashcards', '#58CC02'], ['#streaks', '#FF4B4B']]) assert.match(landing, new RegExp(`html\\[data-theme="dark"\\] ${id}\\.kl-section \\{ background: color-mix\\(in srgb, ${c}`));
  assert.match(landing, /html\[data-theme="dark"\] #pricing\.kl-pricing \{ background: color-mix\(in srgb, #1CB0F6/);
  assert.match(theme, /section\.kl-section:not\(#home\):not\(\.kl-final\):not\(#pricing\):not\(#faq\)/);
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
  assert.doesNotMatch(src('advent.js'), /Anywhere on Earth/);
});

test('Nov 30 polish: Knox-look Support (no Beta), Simulations banner like Flashcards, real pack everywhere, still tear, December What’s new', () => {
  const sw = src('support-widget.js'), sc = src('support-widget.css');
  assert.doesNotMatch(sw, /ks-beta|\(beta\)|👋/);
  assert.doesNotMatch(sc, /gradient/);
  assert.match(src('simlab.js'), /Your next “Whoa!” starts here\./);
  assert.match(src('bags.js'), /bagPicUrl = '\/bags\/knox-pack\.webp'/);
  assert.match(src('advent.js'), /\/\^🛍\/u\.test\(e\) \? PACK : e/);
  assert.match(src('bags3d.js'), /const lean = tearing \|\| pressed \? 0 : 1;/);
  const tour = src('tour.js');
  assert.match(tour, /knoxWhatsNewDec2026/);
  assert.match(tour, /today\(\) >= '2026-12-01' && today\(\) <= '2026-12-31'/);
  assert.doesNotMatch(tour, /kt-emoji" aria-hidden="true">[^<$]/, 'no emoji icons in the tour');
});

test('Advent Calendar: plain Knox door tiles (red / green / gold), the preview demo opens all 25, the pack fits, opens at once', () => {
  const js = src('advent.js'), css = src('advent.css');
  assert.match(js, /const doorColor = n => n === 25 \? 'gold' : n % 2 \? 'red' : 'green';/);
  assert.match(js, /const rb = doorColor\(d\.n\);/);
  // The prize card takes its door's color; a red card gets a green button.
  assert.match(js, /adv-reveal-card rv-\$\{doorColor\(d\.n\)\}/);
  assert.match(src('advent.css'), /\.adv-reveal-card\.rv-red > \.adv-btn \{ background: #1FA45A;/);
  // The preview's practice calendar ends at midnight Dec 1 even in an open tab, and says so up top.
  assert.match(js, /const endPractice = \(\) => \{ if \(demo && !forcedDemo && season\(\)\)/);
  assert.match(js, /Practice calendar:<\/b> try every door here, but nothing is saved/);
  assert.match(js, /opened = \[\]; \/\/ the preview: every door closed and ready to open/);
  assert.match(js, /await Promise\.all\(\[load\(\), refreshBags\(had\)\]\)/);
  assert.match(js, /render\(\); \/\/ right away: the doors we already have, or the calendar's shape while they load/);
  assert.match(js, /setTimeout\(\(\) => \{ if \(wrap === screen\) window\.knoxBagStage\?\.preload\?\.\(\); \}, 700\)/, 'three.js loads after the calendar is up');
  assert.match(src('bags.js'), /loadBagPic\(\)\?\.catch\(\(\) => \{\}\); \/\/ in the background/, 'the bag picture never holds up the calendar');
  assert.doesNotMatch(js, /🛍️ Open/);
  assert.match(css, /\.adv-reveal-prize \.adv-pack \{ height: 76px; \}/);
  assert.match(css, /\.adv-bagbtns \{ display: flex; flex-direction: column; align-items: stretch; gap: 12px; \}/);
  assert.doesNotMatch(css, /adv-ribbon/);
});

test('Dec 1 last pass: Knox buttons (no Yay), bag count on the Advent square, a Christmas drawing on every door, no profile badges, owner-only walkthrough button, updated tour, sidebar icons on page badges', () => {
  const adv = src('advent.js'), css = src('advent.css'), app = src('app.html'), tour = src('tour.js');
  for (const f of ['advent.js', 'bags.js', 'bags3d.js']) assert.doesNotMatch(src(f), /Yay/, f);
  assert.doesNotMatch(adv, /'[^'\n]*\$\{PACK\}[^'\n]*'/, 'no ${PACK} inside a plain string');
  assert.doesNotMatch(adv, /data-bag>/, 'the prize card has one button');
  assert.match(adv, />\$\{fresh \? 'Back to my calendar' : 'Close'\}</);
  assert.equal((adv.match(/^    '<[^\n]*', \/\/ [a-z ]+$/gm) || []).length, 11, '11 Christmas drawings');
  assert.match(adv, /\$\{deco\(d\.n\)\}\$\{inner\}/);
  assert.match(adv, /addEventListener\('knox-studied'/);
  assert.match(app, /dispatchEvent\(new Event\('knox-studied'\)\)/);
  assert.match(adv, /dot\.className = 'adv-count'/);
  assert.match(css, /\.adv-count \{ position: absolute;[^}]*background: #E5383B/);
  assert.match(app, /c\.classList\.contains\('sidebar-mega-card'\) \? 14000 : c\.classList\.contains\('adv-has-count'\) \? 10000 : 6000/, 'every card rotates; Mega stays longest');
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
  assert.match(js, /\['white', 'Plain'\][^\n]*\n\s+dark:\s+\[\['classic', 'Classic'\], \['dark', 'Plain'\]/);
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

test('phones: light Knox top bars (app and landing), 2×2 topics, Advent count on the menu button, no Chrome extension card in the phone menu, one-line Learn banner, no Mega gradients', () => {
  const app = src('app.html'), index = src('index.html');
  assert.match(app, /#appHeader \{ background: var\(--surface\); border-bottom: 2px solid var\(--border\);/);
  assert.match(index, /#main-header \{ background: var\(--surface\); border-bottom: 2px solid var\(--border\);/);
  for (const f of [app, index]) assert.match(f, /<meta name="theme-color" content="#FFFFFF">/);
  assert.match(app, /\.suggestion-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); gap: 10px; \}/);
  assert.match(src('app.html'), /#appHeader #adventPill:not\(\[hidden\]\) \{ width: 36px;/, 'the Advent gift tile is in the phone top bar');
  assert.match(src('app.html'), /body:not\(\.app-guest\) #appHeader #darkModeToggle \{ display: none; \}/);
  assert.match(src('theme.js'), /window\.knoxOpenLook = function/);
  const drawer = app.slice(app.indexOf('id="mobileHistoryList"'), app.indexOf('id="drawerAccountBtn"'));
  assert.doesNotMatch(drawer, /chromewebstore/, 'no Chrome extension card on phones');
  assert.doesNotMatch(drawer, /sidebar-advent-card|sidebar-discord-card/, 'no promo cards in the phone menu (Dec 2)');
  assert.match(app, /#learnModeBar \.lmb-more \{ display: none; \}/);
  assert.doesNotMatch(app, /linear-gradient/);
});

test('several photos in one message: Free 1, Plus 2, Mega 5 (app + server), a clear "can’t add more" note, plan cards and pricing say so; tidy prize card; gift after Pricing; App Store hover', () => {
  const app = src('app.html'), ask = src('api/ask.js'), index = src('index.html');
  assert.match(app, /const PHOTOS_PER_MESSAGE = \{ free: 1, plus: 2, mega: 5 \};/);
  assert.match(app, /You can’t add any more photos/);
  assert.match(app, /pages:\s+sendPages\?\.length \? sendPages : undefined/);
  assert.match(app, /<input type="file" id="appFileInput" multiple /);
  assert.match(ask, /const extraAllowed = \{ free: 0, plus: 1, mega: 4 \}\[tier\] \?\? 0;/);
  assert.match(ask, /\.\.\.extraPages\.map\(p => \(\{ type: "image_url"/);
  assert.match(app, /<li><strong>Up to 5 photos in one message<\/strong>/);
  assert.match(index, /Photos in one message<small>/);
  assert.ok(index.indexOf('id="gift-christmas"') > index.indexOf('<section id="pricing"'), 'the gift section comes after Pricing');
  assert.match(src('advent.js'), /class="adv-prizes"/);
  assert.match(src('landing.css'), /\.kl-store:hover, \.kl-app \.kl-store:hover, html\[data-theme="dark"\] \.kl-store:hover \{/);
});

test('Advent opens instantly (demo made at once, real calendars from this tab’s copy), Background tabs take you there, Quiz me icon is a test paper, Christmas thinking dots', () => {
  const adv = src('advent.js');
  assert.match(adv, /if \(!state\) state = demo \? demoState\(\) : readCache\('doors'\);/);
  assert.match(adv, /setTimeout\(prefetch, 900\)/);
  assert.match(src('mode-bg.js'), /window\._knoxKeepLookMenu = true;/);
  assert.match(src('theme.js'), /if \(window\._knoxKeepLookMenu\) return;/);
  assert.match(src('knox-icons.js'), /quiz: '<rect x="4" y="2\.5" width="16" height="19" rx="3"\/><path d="M8 7\.5h8M8 11\.5h5"\/>/);
  assert.match(src('christmas.css'), /html\.knox-christmas \.thinking-dot:nth-child\(1\), html\.knox-christmas \.fc-dots span:nth-child\(1\) \{ background: #E5383B; \}/);
});

test('answers: only line-starting labels are blue (key words dark bold); Ask Knox answers land at their start, Learn stays at the bottom', () => {
  const app = src('app.html');
  assert.match(app, /' class="kx-label"'/);
  assert.match(app, /\.msg-knox-bubble strong \{ color: var\(--text\); font-weight: 800; \}\n    \.msg-knox-bubble strong\.kx-label \{ color: var\(--blue-dark\); \}/);
  assert.match(app, /function scrollToAnswer\(row\)/);
  assert.match(app, /if \(learn \|\| t\.scrollHeight - top <= t\.clientHeight\) \{ t\.scrollTop = t\.scrollHeight; return; \}/);
});

test('Back to answer wears Ask/Learn color; tour pack fits; no hover lift that flashes; chat never slides sideways', () => {
  assert.match(src('simlab.js'), /'ghost sl-back-ans'/);
  assert.match(src('simlab.css'), /\.sl-back-ans\[data-from="learn"\] \{ background: var\(--purple-light\);/);
  assert.match(src('tour.css'), /\.kt-icon img\[src\*="knox-pack"\] \{ width: auto; height: 34px;/);
  assert.doesNotMatch(src('tour.css'), /\.kt-main:hover \{ transform/);
  assert.doesNotMatch(src('advent.css'), /\.adv-door\.is-ready:hover \{ transform/);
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
  assert.match(index, /<span id="kpPlusPhotos">50 credits a day for photos and files \(save up to 200\), 2 photos per message<\/span>/);
  assert.match(index, /<span class="pt-text plus">50 credits a day\*<\/span>/);
  assert.match(app, /<span class="ui-tag">Unlimited typed questions<\/span><\/div><\/div>\n        \$\{passBanner\('plus'\)\}\n        <div class="ui-big"><b>\$\{st\.left\}<\/b>/);
  assert.match(src('sidebar-tools.css'), /#mobileHistoryDrawer \.sq-edit \{ display:none; \}/);
});

test('Christmas night landing uses the Christmas light colors, made dark, and moonlit snow caps', () => {
  const x = src('christmas.css');
  assert.match(x, /html\.knox-christmas\[data-theme="dark"\] \.kl-app \{ background: color-mix\(in srgb, #FF8A2B 11%, var\(--cream\)\); \}/, 'the iPhone panel is the dark version of light mode’s peach');
  assert.match(x, /html\.knox-christmas\[data-theme="dark"\] #learn\.kl-section::before \{ background: rgba\(165, 96, 242, \.19\); \}/);
  assert.match(x, /fill='%23D9E5F1'/);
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
  for (const page of [app, index]) {
    assert.match(page, /20 credits\/day, up to /);
    assert.match(page, /window\.knoxFreeCap = \(\) => 100;/);
  }
  assert.equal((index.match(/<span data-free-cap>100<\/span>/g) || []).length, 4);
});

test('Dec 6: Knox has its own Reduce motion switch (gaming tweaks / Low Power Mode no longer freeze animations); recordings are trimmed 2px (Windows black line)', async () => {
  const { readdirSync } = await import('node:fs');
  const files = readdirSync(new URL('../', import.meta.url)).filter(f => /\.(css|js|html)$/.test(f));
  for (const f of files) assert.doesNotMatch(src(f), /prefers-reduced-motion/, f + ' follows the computer motion setting');
  const app = src('app.html');
  assert.match(app, /<b>Reduce motion<\/b>/);
  assert.match(app, /localStorage\.setItem\('knoxReduceMotion', v \? '1' : '0'\)/);
  for (const f of ['app.html', 'index.html', 'terms.html', 'privacy.html', 'refund.html', 'updates.html', 'reviews.html', 'deck.html'])
    assert.match(src(f), /localStorage\.getItem\('knoxReduceMotion'\)\s*===\s*'1'\)\s*document\.documentElement\.classList\.add\('knox-reduce-motion'\)/, f);
  assert.match(app, /html\.knox-reduce-motion \*, html\.knox-reduce-motion \*::before, html\.knox-reduce-motion \*::after \{ animation-duration: 0\.01ms !important;/);
  assert.match(src('bags3d.js'), /classList\.contains\('knox-reduce-motion'\)/);
  assert.match(src('landing.css'), /\.kl-rec \{ position:absolute; inset:-2px; width:calc\(100% \+ 4px\); height:calc\(100% \+ 4px\);/);
});
