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

test('entry routing opens the app and preserves logo visits and existing deep links', () => {
  const source = landing.match(/<script id="knox-entry-route">([\s\S]*?)<\/script>/)[1];
  const cases = [
    ['/', '/app'],
    ['/?utm_source=search', '/app?utm_source=search'],
    ['/index.html', '/app'],
    ['/about', null],
    ['/about#pricing', null],
    ['/?from=app', '/about?from=app'],
    ['/#pricing', '/about#pricing'],
    ['/?payment=success', '/about?payment=success'],
    ['/?payment=cancelled', '/about?payment=cancelled'],
    ['/?action=login', '/about?action=login'],
  ];
  for (const [path, expected] of cases) {
    const url = new URL(path, 'https://knox.example');
    let destination = null;
    runInNewContext(source, {
      URLSearchParams,
      location: { pathname: url.pathname, search: url.search, hash: url.hash, replace(value) { destination = value; } },
    });
    assert.equal(destination, expected, path);
  }
});

test('phones: pop-ups fit between Safari\'s bars, nothing stretches, and loading screens never wait forever', () => {
  const block = html.slice(html.indexOf("/* Phones (Dec 9 2026): pop-ups fit between Safari's bars"));
  assert.match(block, /\.usage-info-overlay, \.modal-backdrop, \.ff-modal, \.adv-wrap, \.kb-wrap \{\s*padding: 14px 14px calc\(64px \+ env\(safe-area-inset-bottom\)\);\s*overscroll-behavior: none;/);
  assert.match(block, /\.usage-info-card, \.auth-card, \.settings-card, \.ff-card \{ max-height: 100%; overscroll-behavior: none; \}/);
  assert.match(block, /\.adv-card, \.kb-card \{ max-height: calc\(100dvh - 78px - env\(safe-area-inset-bottom\)\); overscroll-behavior: none; \}/);
  assert.match(block, /#mobileHistoryDrawer \.drawer-panel \{ overscroll-behavior: none; \}/);
  assert.match(block, /#mobileHistoryDrawer \.xmas-lights \.xb \{ animation: none; \}/);
  assert.match(block, /html:has\(#mobileHistoryDrawer\.open\) #welcomeScreen \.xmas-deco \* \{ animation-play-state: paused !important; \}/);
  assert.match(block, /#welcomeScreen \{ overscroll-behavior: none; \}/);
  assert.match(html, /list\.scrollHeight - Math\.max\(400, list\.clientHeight\)\) loadMoreSidebarHistory\(\)/);
  const theme = readFileSync(new URL('../theme.js', import.meta.url), 'utf8');
  const xmas = readFileSync(new URL('../christmas.css', import.meta.url), 'utf8');
  assert.match(theme, /function fitXmasScene\(\)/);
  assert.match(xmas, /#welcomeScreen > \.xmas-deco \{ bottom: auto !important; height: var\(--xm-page-h, 100%\) !important; \}/);
  // The block comes after every event stylesheet, so it wins.
  assert.ok(html.indexOf("/* Phones (Dec 9 2026): pop-ups fit") > html.indexOf('<link rel="stylesheet" href="/bags.css">'));
  assert.match(landing, /html, body \{ overscroll-behavior-y: none; \}/);
  assert.match(landing, /await Promise\.race\(\[fetchAndSetPlan\(user\.uid\), new Promise\(r => setTimeout\(r, 5000\)\)\]\);/);
  const ret = readFileSync(new URL('../landing-return.js', import.meta.url), 'utf8');
  assert.match(ret, /window\.addEventListener\('load', done, \{ once: true \}\); setTimeout\(done, 1500\);/);
  assert.match(landing, /landing\.js\?v=recordings-7/);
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
test('phones: both menus keep their header pinned, list the same tools, and the lights never cover a row', () => {
  const landingMenu = landing.slice(landing.indexOf('<div class="ln-nav">'), landing.indexOf('<div class="ln-section">On this page</div>'));
  const tools = [...landingMenu.matchAll(/<span>([^<]+)<\/span>\s*<\/a>/g)].map(m => m[1]);
  assert.deepEqual(tools, ['Ask Knox', 'Learn', 'Calculator', 'Flashcards']);
  assert.match(landingMenu, /href="\/app\?open=flashcards"/);
  assert.match(landing, /#mobileNav \.ln-top \{[^}]*position:sticky; top:0; z-index:2; background:var\(--surface\);/);
  assert.match(landing, /overflow-y:auto; overscroll-behavior:none;/);
  assert.match(landing, /html\.knox-christmas #mobileNav \.ln-nav \{ padding-top:36px; \}/);
  assert.match(html, /#mobileHistoryDrawer \.sidebar-top \{ height: 68px; position: sticky; top: 0; z-index: 3; background: var\(--surface\); \}/);
  assert.match(html, /html\.knox-christmas #mobileHistoryDrawer \.sidebar-quicknav \{ padding-top: 36px; \}/);
  const theme = readFileSync(new URL('../theme.js', import.meta.url), 'utf8');
  assert.match(theme, /querySelectorAll\('\.sidebar-top, #mobileNav \.ln-top'\)\.forEach\(el => addLights\(el, true\)\)/);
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
