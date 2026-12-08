import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SPACES, SLEDS, ICE, GIFT_SPACES, BOARD_START, boardStart, boardOpen, boardEarning, rookPos, skippedDays, boardOf,
  countQuestion, nextRollIn, moveBy, giftFor, beatRookPrize, boardStatus, rookWinDue, rookTakes,
} from '../api/_board.js';

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const live = fn => { const v = process.env.VERCEL_ENV, k = process.env.KNOX_BOARD; delete process.env.VERCEL_ENV; delete process.env.KNOX_BOARD; try { return fn(); } finally { if (v !== undefined) process.env.VERCEL_ENV = v; if (k !== undefined) process.env.KNOX_BOARD = k; } };

test('the board game runs in January on the live site (a week more to finish), and now on the preview', () => {
  live(() => {
    assert.equal(boardStart(), BOARD_START);
    assert.equal(boardEarning('2026-12-31'), false);
    assert.equal(boardEarning('2027-01-01'), true);
    assert.equal(boardEarning('2027-02-01'), false);
    assert.equal(boardOpen('2027-02-07'), true);
    assert.equal(boardOpen('2027-02-08'), false);
  });
  const v = process.env.VERCEL_ENV; process.env.VERCEL_ENV = 'preview';
  try { assert.equal(boardEarning('2026-12-10'), true); } finally { if (v === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = v; }
});

test('Rook starts when you do: 3 spaces a day, +2 for each day you skip, stops at the finish', () => live(() => {
  const b = { ...boardOf({}), start: '2027-01-10', studyDays: 1, day: '2027-01-10' };
  assert.equal(rookPos(boardOf({}), '2027-01-20'), 0);          // not started yet
  assert.equal(rookPos(b, '2027-01-10'), 3);                    // day 1
  assert.equal(rookPos({ ...b, studyDays: 3, day: '2027-01-12' }, '2027-01-12'), 9); // studied every day
  assert.equal(skippedDays(b, '2027-01-12'), 1);                // studied the 10th only; the 11th was skipped (today isn't over)
  assert.equal(rookPos(b, '2027-01-12'), 9 + 2);
  assert.equal(rookPos(b, '2027-01-31'), SPACES);
}));

test('the first roll is free; the first question of a day earns a roll, 10 more earn a second, then no more that day', () => {
  let b = boardOf({});
  assert.equal(b.rolls, 1);
  let r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, true); b = r.board; assert.equal(b.rolls, 2);
  assert.equal(b.start, '2027-01-03'); assert.equal(b.studyDays, 1);
  for (let q = 2; q <= 10; q++) { r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, false); b = r.board; }
  assert.equal(nextRollIn(b, '2027-01-03'), 1);
  r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, true); b = r.board; assert.equal(b.rolls, 3);
  for (let q = 12; q <= 40; q++) { r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, false); b = r.board; }
  assert.equal(nextRollIn(b, '2027-01-03'), 0);
  r = countQuestion(b, '2027-01-04'); assert.equal(r.earned, true); // a new day
  assert.equal(r.board.studyDays, 2); assert.equal(r.board.start, '2027-01-03');
});

test('moving: sleds slide you ahead, thin ice slides you back, land exactly on 50, Rook grabs gifts he reached first', () => {
  const b = { ...boardOf({}), pos: 5, got: { 5: 'x' } };
  const m = moveBy(b, 3);
  assert.deepEqual(m.path, [6, 7, 8]);
  assert.deepEqual(m.sled, { from: 8, to: 13 });
  assert.equal(m.to, 13);
  assert.deepEqual(m.gifts, [11]); // the sled carried Knox over the gift on 11
  const ice = moveBy({ ...b, pos: 12 }, 3);
  assert.deepEqual(ice.ice, { from: 15, to: 10 }); assert.equal(ice.to, 10);
  const bounce = moveBy({ ...b, pos: 46 }, 6); // needs 4: 46 → 50 → back 2 → 48
  assert.deepEqual(bounce.bounce, { over: 2, to: 48 }); assert.equal(bounce.to, 48); assert.equal(bounce.finished, false);
  assert.deepEqual(bounce.path, [47, 48, 49, 50, 49, 48]);
  assert.equal(moveBy({ ...b, pos: 46 }, 4).finished, true);
  assert.equal(moveBy({ ...b, pos: 46 }, 3).ice, null);
  const bounceIce = moveBy({ ...b, pos: 48 }, 5); // 48 → 50 → back to 47 (thin ice) → 41
  assert.equal(bounceIce.bounce.to, 47); assert.deepEqual(bounceIce.ice, { from: 47, to: 41 }); assert.equal(bounceIce.to, 41);
  const grab = moveBy({ ...b, pos: 14, got: {} }, 4, 20); // Rook is on 20: the Rush Hour on 17 is his
  assert.deepEqual(grab.gifts, []); assert.deepEqual(grab.grabbed, [17]);
  assert.deepEqual(moveBy({ ...b, pos: 46, got: {} }, 4, SPACES).grabbed, []); // finishing after Rook won: no "grabbed" message, still finished
  assert.equal(moveBy({ ...b, pos: 46, got: {} }, 4, SPACES).finished, true);
  for (const [from, to] of Object.entries({ ...SLEDS, ...ICE })) { assert.ok(!GIFT_SPACES.includes(+from)); assert.ok(!GIFT_SPACES.includes(+to)); }
});

test('if Rook wins he takes back only the board gifts you still have', () => live(() => {
  const b = { ...boardOf({}), start: '2027-01-01', studyDays: 31, day: '2027-01-31', pos: 30, won: { boost: 2, rush: 1, shields: 1 } };
  assert.equal(rookWinDue(b, '2027-01-31'), true);
  assert.equal(rookWinDue({ ...b, rookWon: { day: '2027-01-17' } }, '2027-01-31'), false);
  assert.equal(rookWinDue({ ...b, finishedAt: 'x' }, '2027-01-31'), false);
  assert.deepEqual(rookTakes(b, { boost: 1, rush: 3, shields: 0 }), { boost: 1, rush: 1, shields: 0 }); // used a Boost and the Shield already
}));

test('gifts: Boosts and Rush Hours with a study bar, Flame Shields for Mega; beating Rook gives Mega days (Mega: the Golden Flame)', () => {
  assert.deepEqual(giftFor(5, true).gives, { boost: 1 });
  assert.deepEqual(giftFor(5, false).gives, { shields: 1 });
  assert.deepEqual(giftFor(17, true).gives, { rush: 1 });
  assert.deepEqual(giftFor(25, false).gives, { shields: 2 });
  assert.equal(giftFor(6, true), null);
  assert.deepEqual(beatRookPrize('free').gives, { megaDays: 3 });
  assert.deepEqual(beatRookPrize('plus').gives, { megaDays: 3 });
  assert.deepEqual(beatRookPrize('mega').gives, { style: 'gold', shields: 2 });
});

test('the status the app shows', () => live(() => {
  const s = boardStatus({ board: { pos: 12, rolls: 2, got: { 5: 'x', 11: 'y' }, start: '2027-01-01', studyDays: 5, day: '2027-01-05' } }, '2027-01-05', 'free', true);
  assert.equal(s.pos, 12); assert.equal(s.rook, 15); assert.equal(s.rolls, 2);
  assert.equal(s.gifts.find(g => g.n === 11).got, true);
  assert.equal(s.gifts.find(g => g.n === 17).got, false);
  const late = boardStatus({ board: { pos: 12, got: {}, start: '2027-01-01', studyDays: 6, day: '2027-01-06' } }, '2027-01-06', 'free', true);
  assert.equal(late.rook, 18); assert.equal(late.gifts.find(g => g.n === 17).rook, true); // Rook passed 17 first
  assert.ok(late.ice[15]);
  assert.ok(!('gives' in JSON.parse(JSON.stringify(s.gifts[0]))));
}));

test('wired up: ask.js counts questions, flame-fest.js rolls on the server, the app has the board', () => {
  const ask = src('api/ask.js'), ff = src('api/flame-fest.js'), app = src('app.html'), board = src('board.js');
  assert.match(ask, /boardRoll = await countQuestionForBoard\(db, uid, localDay\)/);
  assert.match(ask, /\.\.\.\(boardRoll \? \{ boardRoll: true \} : \{\}\)/);
  assert.match(ff, /body\.board === "roll"/);
  assert.match(ff, /const dice = 1 \+ Math\.floor\(Math\.random\(\) \* 6\)/); // the server rolls, never the browser
  assert.match(ff, /if \(b\.rolls < 1 && !tester\)/);
  assert.match(ff, /const move = moveBy\(b, dice, rook\)/);           // Rook grabs gifts he reached first
  assert.match(ff, /async function rookWins\(db, userRef, day\)/);     // …and takes back board gifts when he wins
  assert.match(ff, /if \(rookWinDue\(boardOf\(d\), day\)\) d = await rookWins/);
  assert.match(ff, /body\.board === "testRolls"[\s\S]{0,120}VERCEL_ENV !== "preview"/);
  assert.match(app, /<script src="\/board\.js" defer><\/script>/);
  assert.match(app, /class="sidebar-extension-card sidebar-board-card"/);
  assert.match(app, /window\.knoxBoard\?\.earned\?\.\(\)/);
  assert.match(app, /id: 'beatRook', set: 'jan'/);
  assert.match(board, /api\('POST', \{ board: 'roll'/);
  assert.match(board, /function rulesList\(s\)/); // the rules, shown first time and under the board
  // The roll's slide-back is "iceRide": a field called "ice" would overwrite the board's map of ice spaces.
  assert.match(ff, /iceRide: move\.ice/); assert.doesNotMatch(ff, /[^a-zA-Z]ice: move\.ice/);
  assert.equal(board.match(/function demoRoll\(/g).length, 1);
});

test('the board opens instantly: the last board is saved per account and shown while the new one loads', () => {
  const board = src('board.js');
  assert.match(board, /const SAVE_KEY = 'knoxBoardState\.v1'/);
  assert.match(board, /c\.uid === window\.currentUser\?\.uid && c\.host === location\.hostname/); // never another account's board
  assert.match(board, /const had = !demo && !state \? savedBoard\(\) : null;\s+if \(had\) state = had;\s+if \(state\) render\(\);/);
  assert.match(board, /if \(seq === rollSeq \|\| !state\) state = s;/); // a slow load never undoes a roll
  // Scrolling cards get a slim pill in the card's color, with even spacing (mouse computers only).
  const sb = src('study-bar.css');
  assert.match(sb, /@media \(hover: hover\) and \(pointer: fine\) and \(min-width: 481px\) \{\s+\.ff-modal \.ff-card, \.usage-info-card\.ub-card \{ --sbc: var\(--orange\); scrollbar-gutter: stable; \}/);
  assert.match(sb, /\.ff-modal \.brd-card \{ --sbc: var\(--brd\); \}/);
  assert.match(sb, /\.ff-modal \.ff-card \{ padding-right: 8px; \}/);
  // "You won a Boost", not "You won A Boost".
  assert.match(board, /won \? p\.label\.replace\(\/\^A \/, 'a '\) : p\.label/);
});
