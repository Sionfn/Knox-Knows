import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SPACES, SLEDS, GIFT_SPACES, BOARD_START, boardStart, boardOpen, boardEarning, rookPos, boardOf,
  countQuestion, nextRollIn, moveBy, giftFor, beatRookPrize, boardStatus,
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

test('Rook moves 2 spaces a day and stops at the finish', () => live(() => {
  assert.equal(rookPos('2027-01-01'), 2);
  assert.equal(rookPos('2027-01-10'), 20);
  assert.equal(rookPos('2027-01-25'), 50);
  assert.equal(rookPos('2027-01-31'), 50);
}));

test('the first roll is free; the first question of a day earns a roll, 5 more earn a second, then no more that day', () => {
  let b = boardOf({});
  assert.equal(b.rolls, 1);
  let r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, true); b = r.board; assert.equal(b.rolls, 2);
  for (let q = 2; q <= 5; q++) { r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, false); b = r.board; }
  assert.equal(nextRollIn(b, '2027-01-03'), 1);
  r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, true); b = r.board; assert.equal(b.rolls, 3);
  for (let q = 7; q <= 30; q++) { r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, false); b = r.board; }
  assert.equal(nextRollIn(b, '2027-01-03'), 0);
  r = countQuestion(b, '2027-01-04'); assert.equal(r.earned, true); // a new day
});

test('moving: hop space by space, sleds slide you ahead, passing a gift wins it', () => {
  const b = { ...boardOf({}), pos: 5, got: { 5: 'x' } };
  const m = moveBy(b, 3);
  assert.deepEqual(m.path, [6, 7, 8]);
  assert.deepEqual(m.sled, { from: 8, to: 13 });
  assert.equal(m.to, 13);
  assert.deepEqual(m.gifts, [11]); // the sled carried Knox over the gift on 11
  assert.equal(moveBy({ ...b, pos: 47 }, 6).to, SPACES); // never past the finish
  assert.equal(moveBy({ ...b, pos: 47 }, 6).finished, true);
  for (const [from, to] of Object.entries(SLEDS)) { assert.ok(+to > +from); assert.ok(!GIFT_SPACES.includes(+from)); }
});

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
  const s = boardStatus({ board: { pos: 12, rolls: 2, got: { 5: 'x', 11: 'y' } } }, '2027-01-05', 'free', true);
  assert.equal(s.pos, 12); assert.equal(s.rook, 10); assert.equal(s.rolls, 2);
  assert.equal(s.gifts.find(g => g.n === 11).got, true);
  assert.equal(s.gifts.find(g => g.n === 17).got, false);
  assert.ok(!('gives' in JSON.parse(JSON.stringify(s.gifts[0]))));
}));

test('wired up: ask.js counts questions, flame-fest.js rolls on the server, the app has the board', () => {
  const ask = src('api/ask.js'), ff = src('api/flame-fest.js'), app = src('app.html'), board = src('board.js');
  assert.match(ask, /boardRoll = await countQuestionForBoard\(db, uid, localDay\)/);
  assert.match(ask, /\.\.\.\(boardRoll \? \{ boardRoll: true \} : \{\}\)/);
  assert.match(ff, /body\.board === "roll"/);
  assert.match(ff, /const dice = 1 \+ Math\.floor\(Math\.random\(\) \* 6\)/); // the server rolls, never the browser
  assert.match(ff, /if \(b\.rolls < 1 && !tester\)/);
  assert.match(ff, /body\.board === "testRolls"[\s\S]{0,120}VERCEL_ENV !== "preview"/);
  assert.match(app, /<script src="\/board\.js" defer><\/script>/);
  assert.match(app, /class="sidebar-extension-card sidebar-board-card"/);
  assert.match(app, /window\.knoxBoard\?\.earned\?\.\(\)/);
  assert.match(app, /id: 'beatRook', set: 'jan'/);
  assert.match(board, /api\('POST', \{ board: 'roll'/);
});
