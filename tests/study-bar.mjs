import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BAR_START, barOn, WINDOW_MS, CAPACITY, RUSH_MS, RUSH_SAFETY, KINDS,
  kindOf, unitsFor, weekKey, barState, barReport, barReserve, barSettle, barRefund,
  barRead, barAction, barGrantRush, barGrantBoost, emptyMessage, barTierFor, HOLD_MAX, BOOSTS_MAX, RUSH_MAX,
} from '../api/_bar.js';

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// A tiny in-memory Firestore: enough for runTransaction + get/set on one doc path.
function fakeDb() {
  const docs = new Map();
  const ref = path => ({
    path,
    collection: c => ({ doc: d => ref(`${path}/${c}/${d}`) }),
  });
  return {
    docs,
    collection: c => ({ doc: d => ref(`${c}/${d}`) }),
    runTransaction: async fn => fn({
      get: async r => ({ exists: docs.has(r.path), data: () => structuredClone(docs.get(r.path)) }),
      set: (r, v) => docs.set(r.path, structuredClone(v)),
    }),
  };
}
const T0 = Date.parse('2027-01-05T18:00:00Z'); // a Tuesday

test('the bar turns on Jan 1 on the live site (and always in the private preview)', () => {
  const saved = process.env.VERCEL_ENV, savedFlag = process.env.KNOX_BAR;
  delete process.env.VERCEL_ENV; delete process.env.KNOX_BAR;
  try {
    assert.equal(barOn(BAR_START - 1), false);
    assert.equal(barOn(BAR_START), true);
    process.env.VERCEL_ENV = 'preview';
    assert.equal(barOn(BAR_START - 1e9), true);
  } finally {
    if (saved === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = saved;
    if (savedFlag === undefined) delete process.env.KNOX_BAR; else process.env.KNOX_BAR = savedFlag;
  }
});

test('Free gets one bar, Knox Plus 5 bars, Mega none', () => {
  assert.equal(CAPACITY.plus, 5 * CAPACITY.free);
  assert.equal(barTierFor({}, T0), 'free');
  assert.equal(barTierFor({ plan: 'max' }, T0), null);
});

test('what kind of question it is', () => {
  assert.equal(kindOf({}), 'typed');
  assert.equal(kindOf({ images: 1 }), 'photo');
  assert.equal(kindOf({ images: 3 }), 'worksheet');
  assert.equal(kindOf({ doc: true }), 'file');
});

test('costs stay inside each range; quick questions barely move the bar; search adds 2', () => {
  assert.equal(unitsFor('typed', { outputTokens: 40 }), 1);
  assert.ok(unitsFor('typed', { outputTokens: 450 }) >= 4 && unitsFor('typed', { outputTokens: 450 }) <= 6);
  assert.equal(unitsFor('typed', { outputTokens: 50000 }), 8);
  assert.equal(unitsFor('photo', { outputTokens: 0 }), 6);
  assert.equal(unitsFor('photo', { outputTokens: 99999 }), 9);
  assert.equal(unitsFor('worksheet', { outputTokens: 0, images: 2 }), 10);
  assert.equal(unitsFor('worksheet', { outputTokens: 99999, images: 5 }), 15);
  assert.equal(unitsFor('file', { docChars: 1e7, outputTokens: 1e6 }), 12);
  assert.equal(unitsFor('deck'), 10);
  assert.equal(unitsFor('deckNotes'), 12);
  assert.equal(unitsFor('quiz'), 3);
  assert.equal(unitsFor('sim'), 6);
  assert.equal(unitsFor('typed', { outputTokens: 40, searched: true }), 3);
  // old chat history counts only lightly
  assert.ok(unitsFor('typed', { outputTokens: 100, historyChars: 20000 }) <= 3);
});

test('weeks start on Monday (Pacific)', () => {
  assert.equal(weekKey(Date.parse('2027-01-04T09:00:00Z')), '2027-01-04'); // Mon 1am Pacific
  assert.equal(weekKey(Date.parse('2027-01-04T07:00:00Z')), '2026-12-28'); // still Sunday in Pacific
  assert.equal(weekKey(T0), '2027-01-04');
});

test('a new bar is full with 2 Boosts; a finished window refills; a new week adds 2 (up to 4)', () => {
  const s = barState(null, T0);
  assert.equal(s.used, 0); assert.equal(s.boosts, 2); assert.equal(s.rush, 0);
  const mid = barState({ used: 60, windowStart: T0, boosts: 1, boostWeek: weekKey(T0) }, T0 + WINDOW_MS - 1);
  assert.equal(mid.used, 60);
  const after = barState({ used: 60, windowStart: T0, boosts: 1, boostWeek: weekKey(T0) }, T0 + WINDOW_MS);
  assert.equal(after.used, 0); assert.equal(after.windowStart, 0);
  const nextWeek = barState({ boosts: 3, boostWeek: '2026-12-28' }, T0);
  assert.equal(nextWeek.boosts, 4); // capped
});

test('the report: percent, refill time, a Boost any time the bar is not full', () => {
  const r = barReport({ used: 40, windowStart: T0, boosts: 2, rush: 1, rushUntil: 0 }, 'free', T0);
  assert.equal(r.pct, 60); assert.equal(r.left, 60);
  assert.deepEqual(r.estimate, { questions: 12, photos: 8 });
  assert.equal(r.resetsAt, T0 + WINDOW_MS);
  assert.equal(r.canBoost, true);
  assert.equal(barReport({ used: 0, windowStart: 0, boosts: 2 }, 'free', T0).canBoost, false); // full: nothing to refill
  assert.equal(barReport({ used: 3, windowStart: T0, boosts: 0 }, 'free', T0).canBoost, false);
  assert.equal(barReport({ used: 50, windowStart: T0, boosts: 2 }, 'plus', T0).pct, 90);
});

test('reserve → settle uses the real amount; the window starts with the first question', async () => {
  const db = fakeDb();
  const r = await barReserve(db, 'u1', 'free', 'typed', T0);
  assert.equal(r.allowed, true); assert.equal(r.charge.reserved, KINDS.typed.reserve);
  assert.equal(r.bar.resetsAt, T0 + WINDOW_MS);
  const bar = await barSettle(db, 'u1', r.charge, 2, T0 + 1000);
  assert.equal(bar.used, 2);
  assert.equal(db.docs.get('users/u1/usage/studyBar').used, 2);
});

test('any bar left = the question goes through, then the bar is empty (finishing up)', async () => {
  const db = fakeDb();
  db.docs.set('users/u1/usage/studyBar', { used: 99, windowStart: T0, boosts: 0, boostWeek: weekKey(T0) });
  const r = await barReserve(db, 'u1', 'free', 'photo', T0 + 1);
  assert.equal(r.allowed, true); assert.equal(r.charge.reserved, 1);
  const bar = await barSettle(db, 'u1', r.charge, 12, T0 + 2);
  assert.equal(bar.used, 100); assert.equal(bar.pct, 0);
  const no = await barReserve(db, 'u1', 'free', 'typed', T0 + 3);
  assert.equal(no.allowed, false);
  assert.match(emptyMessage(no.bar, 'free', T0 + 3), /refills completely in 5h\. Invite a friend[^]*Mega Knox/); // never "4h 60m"; no Boosts left, so no "or use a Boost"
  assert.match(emptyMessage(no.bar, 'free', T0 + WINDOW_MS - 90 * 60000), /in 1h 30m\./);
  assert.match(emptyMessage(no.bar, 'free', T0 + WINDOW_MS - 20 * 1000), /in 1m\./);
  assert.match(emptyMessage(no.bar, 'free', T0 + 3), /Mega Knox has no bar at all/); // Free points to Mega (3-day free trial)
});

test('a failed answer gives its bite back', async () => {
  const db = fakeDb();
  const r = await barReserve(db, 'u1', 'free', 'worksheet', T0);
  await barRefund(db, 'u1', r.charge, T0 + 1);
  const saved = db.docs.get('users/u1/usage/studyBar');
  assert.equal(saved.used, 0); assert.equal(saved.windowStart, 0);
});

test('a Boost refills the bar now, any time it is not full (user, Dec 2)', async () => {
  const db = fakeDb();
  db.docs.set('users/u1/usage/studyBar', { used: 0, windowStart: 0, boosts: 2, boostWeek: weekKey(T0) });
  const full = await barAction(db, 'u1', 'free', 'boost', T0 + 1);
  assert.match(full.error, /already full/);
  db.docs.set('users/u1/usage/studyBar', { used: 10, windowStart: T0, boosts: 2, boostWeek: weekKey(T0) });
  assert.equal((await barAction(db, 'u1', 'free', 'boost', T0 + 1)).ok, true); // 90% left: still fine
  db.docs.set('users/u1/usage/studyBar', { used: 70, windowStart: T0, boosts: 2, boostWeek: weekKey(T0) });
  const ok = await barAction(db, 'u1', 'free', 'boost', T0 + 1);
  assert.equal(ok.ok, true); assert.equal(ok.bar.pct, 100); assert.equal(ok.bar.boosts, 1); assert.equal(ok.bar.resetsAt, 0);
});

test('Rush Hour: earned, saved up to 3, an hour where nothing uses the bar, with a hidden safety limit', async () => {
  const db = fakeDb();
  const none = await barAction(db, 'u1', 'free', 'rush', T0);
  assert.match(none.error, /7-day streak/);
  await barGrantRush(db, 'u1', 5, T0);
  assert.equal(db.docs.get('users/u1/usage/studyBar').rush, 3);
  const go = await barAction(db, 'u1', 'free', 'rush', T0);
  assert.equal(go.ok, true); assert.equal(go.bar.rushUntil, T0 + RUSH_MS); assert.equal(go.bar.rush, 2);
  const again = await barAction(db, 'u1', 'free', 'rush', T0 + 1);
  assert.match(again.error, /already running/);
  const q = await barReserve(db, 'u1', 'free', 'worksheet', T0 + 2);
  assert.equal(q.allowed, true); assert.equal(q.charge.rush, true);
  assert.equal(await barSettle(db, 'u1', q.charge, 20, T0 + 3), null);
  assert.equal(db.docs.get('users/u1/usage/studyBar').used, 0);
  db.docs.set('users/u1/usage/studyBar', { ...db.docs.get('users/u1/usage/studyBar'), rushCount: RUSH_SAFETY });
  assert.equal((await barReserve(db, 'u1', 'free', 'typed', T0 + 4)).rushLimit, true);
  // after the hour, the bar counts again
  const later = await barReserve(db, 'u1', 'free', 'typed', T0 + RUSH_MS + 1);
  assert.equal(later.charge.rush, undefined); assert.equal(later.charge.reserved, 5);
});

test('reading the bar saves a new week of Boosts', async () => {
  const db = fakeDb();
  db.docs.set('users/u1/usage/studyBar', { used: 0, boosts: 0, boostWeek: '2026-12-28' });
  const r = await barRead(db, 'u1', 'plus', T0);
  assert.equal(r.boosts, 2); assert.equal(r.cap, 500);
  assert.equal(db.docs.get('users/u1/usage/studyBar').boostWeek, '2027-01-04');
});

test('every place that uses AI is wired to the bar, and the app shows it', () => {
  const ask = src('api/ask.js'), me = src('api/me.js'), fc = src('api/generate-flashcards.js'), sim = src('api/_sim-build.js'), streak = src('api/_streak.js'), app = src('app.html');
  assert.match(ask, /barReserve\(/); assert.match(ask, /barSettle\(/); assert.match(ask, /charge\.kind === ['"]bar['"]/);
  assert.match(me, /route === ['"]bar['"]|route=bar|"bar"/); assert.match(me, /barAction\(/);
  assert.match(fc, /barReserve\(db, uid, barTier, photos\.length \|\| doc \? "deckNotes" : "deck"\)/);
  assert.match(fc, /barReserve\(db, uid, barTier, "quiz"\)/);
  assert.match(sim, /barReserve\(db, uid, barTier, "sim"\)/);
  assert.match(streak, /barGrantRush\(/);
  assert.match(app, /href="\/study-bar\.css(\?v=[^"]*)?"/);
  assert.match(app, /window\.knoxBarAction = async function/);
  assert.match(app, /const barLeft = t => \{ const mins = Math\.max\(1, Math\.round\(/); // (a clock one second behind once made a fresh Rush Hour say "1h 1m")
  assert.match(app, /fetch\('\/api\/me\?route=bar'/);
  assert.match(app, /if \(data\.bar\) \{ window\._knoxBar = \{ \.\.\.data\.bar, uid \}; paintBar\(\); return; \}/);
  // The user asked (Dec 2): never show "about N more questions" — only the bar.
  assert.doesNotMatch(app, /more questions or|estimate\.questions|estimate\.photos/);
  // User (Dec 2): saved Boosts / Rush Hours show as dots on the bar's corner; the panel has
  // the counts, and using one always asks first. User (Dec 8): the dots really work — tap
  // the rocket to use a Boost, the clock to start a Rush Hour; none saved = it says how to get one.
  assert.match(app, /<span id="barDots" class="bar-dots" hidden><button type="button" class="bd-dot bd-boost" onclick="knoxBarAction\('boost'\)"/);
  assert.match(app, /<button type="button" class="bd-dot bd-rush" onclick="knoxBarAction\('rush'\)"/);
  assert.match(app, /const none = have < 1 \|\| running, full = !none && boost && !b\.canBoost, left = have - 1;/);
  assert.match(app, /\$\{full \|\| none \? '<button type="button" class="ub-confirm-yes" data-no>OK<\/button>'/);
  assert.doesNotMatch(src('study-bar.css'), /\.bar-dots \{[^}]*pointer-events: none/);
  assert.match(app, /if \(\(action === 'boost' \|\| action === 'rush'\) && !\(await barConfirm\(action\)\)\) return;/);
  assert.match(app, /<button id="brdPill" type="button" onclick="window\.knoxBoard\?\.open\(\)" hidden>/);
  // Knox's own icons: the pink Boost rocket and the gold Rush Hour clock.
  const icons = src('knox-icons.js');
  assert.match(icons, /boost: FILL\(/); assert.match(icons, /alarm: FILL\(/);
  assert.match(app, /kic\('boost'\)/); assert.match(app, /kic\('alarm'\)/);
});

test('board game prizes are kept even past the usual caps (they used to vanish at 4 Boosts / 3 Rush Hours)', async () => {
  const db = fakeDb(), uid = 'u';
  await barGrantBoost(db, uid, 2, T0);               // 2 to start + 2 = the usual cap
  await barGrantBoost(db, uid, 1, T0);               // a normal grant still stops at 4
  assert.equal((await barRead(db, uid, 'free', T0)).boosts, BOOSTS_MAX);
  await barGrantBoost(db, uid, 2, T0, HOLD_MAX);     // board prizes go past it
  assert.equal((await barRead(db, uid, 'free', T0)).boosts, 6);
  const nextMonday = T0 + 6 * 86400000;
  assert.equal((await barRead(db, uid, 'free', nextMonday)).boosts, 6); // the weekly refill never takes any away
  await barGrantRush(db, uid, 5, T0, HOLD_MAX);
  assert.equal((await barRead(db, uid, 'free', nextMonday)).rush, 5);
  await barGrantRush(db, uid, 1, T0);                // a streak Rush Hour past 3 isn't added…
  assert.equal((await barRead(db, uid, 'free', nextMonday)).rush, 5); // …but never removes any either
  assert.ok(RUSH_MAX < 5);
});

test('guests see a study bar their one free question uses up, not a "1 free question" coin (Jan)', () => {
  const app = readFileSync(new URL('../app.html', import.meta.url), 'utf8');
  const guest = app.slice(app.indexOf('function paintGuestBar('), app.indexOf('function paintBar('));
  assert.match(guest, /const pct = left > 0 \? 100 : 0/);
  assert.match(guest, /usage\.classList\.add\('ub-on'\)/);
  assert.match(guest, /class="ub-meter"/);
  assert.match(guest, /countPct\(num, pct, '%'\)/, 'it slides and counts down when the question is used');
  assert.match(guest, /openAuthModal\?\.\('signup'\)/);
  assert.equal((app.match(/(?<!function )paintGuestBar\((?:left|0)\)/g) || []).length, 3, 'every guest pill path draws the bar');
  assert.doesNotMatch(app, /'1 free question'|'Sign up for more'/);
  assert.match(app, /id="guestCta">\s*<p>You've used your free question! <strong>Sign up free<\/strong> for your own study bar/);
});

// User, Dec 10: "the usage bars look different, it should have 1 look", the flame and bar
// boxes light orange / light blue like the dice box, and "don't darken the dice, show a
// notification like the blind bags".
test('the sidebar boxes share one look, every bar is the gray-white one, and rolls show as a red count', () => {
  const css = readFileSync(new URL('../study-bar.css', import.meta.url), 'utf8');
  const board = readFileSync(new URL('../board.js', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../app.html', import.meta.url), 'utf8');
  assert.match(css, /#sidebarControlsSlot #headerUsage\.ub-on \{ --bx: #1CB0F6; --bxd: #0A85C2; \}/);
  assert.match(css, /#sidebarControlsSlot #headerUsage\.ub-on\.ub-plus \{ --bx: #58CC02;/);
  assert.match(css, /#sidebarControlsSlot #headerUsage\.ub-on\.danger \{ --bx: #FF4B4B;/);
  assert.match(css, /#sidebarControlsSlot #streakPill \{ --bx: #FF6B00; --bxd: #CC5500; \}/);
  assert.match(css, /border: 1\.5px solid var\(--bx\) !important;\s+background: color-mix\(in srgb, var\(--bx\) 12%, var\(--surface\)\) !important;/);
  // Dec 13: every bar is the gray-white one (a full bar still reads as a bar), filled in the plan's color.
  assert.match(css, /#sidebarControlsSlot #headerUsage\.ub-on \.ub-meter \{ height: 10px; box-shadow: none; \}/);
  assert.doesNotMatch(css, /\.ub-meter \{\s+height: 10px; background: color-mix\(in srgb, var\(--bx\)/);
  assert.match(css, /\.ub-track \{[^}]*background: color-mix\(in srgb, var\(--text\) 9%, var\(--surface\)\);[^}]*border: 2px solid color-mix\(in srgb, var\(--text\) 24%, var\(--surface\)\);/);
  assert.match(css, /#headerUsage \.ub-meter \{[^}]*background: color-mix\(in srgb, currentColor 16%, transparent\);/);
  assert.match(css, /\.ub-track\.low \{ --p: #FF4B4B;/);
  assert.match(app, /<div class="ub-track\$\{!rush && b\.pct <= 10 \? ' low' : ''\}"/);
  // The dice box never darkens: a red count on its corner instead.
  assert.doesNotMatch(css, /#brdPill\.ready \{/);
  assert.match(css, /#brdPill \.brd-pill-n \{ position: absolute; top: -8px; right: -9px;[^}]*background: #E5383B; color: #fff;/);
  assert.match(css, /#brdPill \.brd-pill-n:empty \{ display: none; \}/);
  assert.match(board, /pill\.querySelector\('\.brd-pill-n'\)\.textContent = ready \? \(s\.rolls > 9 \? '9\+' : String\(s\.rolls\)\) : '';/);
});

test('a January pop-up\'s X takes the pop-up\'s own color, never the look\'s (Winter showed light blue)', () => {
  const css = readFileSync(new URL('../january.css', import.meta.url), 'utf8');
  assert.match(css, /\.kn-x:hover \{ background: var\(--kn-light\); color: var\(--kn-dark\); \}/);
  assert.doesNotMatch(css, /\.kn-x:hover \{ background: var\(--cream-warm\)/);
});

test('missed Mondays accumulate to four and a nonempty Plus bar stays visibly positive', () => {
  const saved = { boostWeek: weekKey(T0), boosts: 0 };
  assert.equal(barState(saved, T0 + 21 * 86400000).boosts, 4);
  assert.equal(barState({ ...saved, boosts: 6 }, T0 + 21 * 86400000).boosts, 6);
  assert.equal(barReport({ ...barState(null, T0), used: 499 }, 'plus', T0).pct, 0.2);
});

// User, Dec 13 (small windows): the photo touched the name, and every pill hovered orange.
test('small-window header: room between photo and name; each pill hovers in its own color', () => {
  const app = readFileSync(new URL('../app.html', import.meta.url), 'utf8');
  assert.match(app, /@media \(min-width: 481px\) \{ #appHeader #appAccountBtn:has\(#appAccountName:not\(:empty\)\) \{ gap: 9px; padding-right: 13px; \} \}/);
  assert.match(app, /#appHeader #streakPill:hover \{ border-color: #FF6B00; \}/);
  assert.match(app, /#appHeader #headerUsage:hover \{ border-color: #1CB0F6; \}/);
  assert.match(app, /#appHeader #headerUsage\.ub-plus:hover \{ border-color: #58CC02; \}/);
  assert.match(app, /#appHeader #appAccountBtn:hover \{ border-color: var\(--text-light\); \}/);
});
