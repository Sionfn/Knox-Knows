import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADVENT_START, ADVENT_END } from '../api/_streak.js';

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('Advent Calendar runs December 1–25 and study days unlock doors', () => {
  assert.equal(ADVENT_START, '2026-12-01');
  assert.equal(ADVENT_END, '2026-12-25');
  const streak = src('api/_streak.js');
  assert.match(streak, /update\.advent = \{ \.\.\.adv, days: \[\.\.\.days\]\.sort\(\) \}/);
  assert.match(streak, /savedDays\.filter\(inAdvent\)\.forEach/); // a Flame Shield keeps that day's door
});

test('opening a door is checked on the server: real door, its date, studied, not opened twice', () => {
  const s = src('api/flame-fest.js');
  assert.match(s, /body\.advent === "open"/);
  assert.match(s, /n < 1 \|\| n > 25/);
  assert.match(s, /day > addDays\(now, 1\)/);
  assert.match(s, /if \(door\.opened\) return/);
  assert.match(s, /if \(!door\.studied\) return/);
  assert.match(s, /"frost", "ruby"/);
});

test('the calendar has a treat for every door and the new flames have looks', () => {
  const a = src('advent.js');
  const treats = a.slice(a.indexOf('const TREATS = ['), a.indexOf('];', a.indexOf('const TREATS = [')));
  assert.equal((treats.match(/^    '/gm) || []).length, 25);
  const css = src('flamefest.css');
  // Drawn and animated (Dec 1): snow drifts around Frost; Ruby is a cut gem with glints.
  const ff = src('flamefest.js');
  assert.match(ff, /look === 'frost'\) \{ if \(!el\.querySelector\('\.frost-flame'\)\)/);
  assert.match(ff, /look === 'ruby'\) \{ if \(!el\.querySelector\('\.ruby-flame'\)\)/);
  assert.match(css, /@keyframes frostFall/);
  assert.match(css, /@keyframes rubyGlint/);
});

test('blind bags: earned behind every Advent door and every 10 questions (3 a day), opened and traded on the server', () => {
  const ff = src('api/flame-fest.js'), streak = src('api/_streak.js'), ask = src('api/ask.js');
  assert.match(ff, /const bags = \(base\.gives\.bag \|\| 0\) \+ 1;/); // every door has its own bag
  assert.match(ff, /return \{ gives: \{ \.\.\.base\.gives, bag: bags \}/);
  assert.match(ff, /if \(st\.dupes < 3\) return/);
  assert.match(streak, /const BAG_EVERY = 10, BAGS_PER_DAY = 3;/);
  assert.match(ask, /await countQuestionForBags\(db, uid, localDay\)/);
  const bags = src('bags.js');
  for (const id of ['elf', 'snowman', 'reindeer', 'gingerbread', 'cocoa', 'sweater', 'skater', 'caroler', 'snowball', 'santa', 'nutcracker', 'golden']) assert.match(bags, new RegExp(`\\b${id}: \\(\\) => S\\(`));
});

test('blind bags: the published odds are the real odds (Golden Knox 1 in 100), and the bags screen shows them', () => {
  const ff = src('api/flame-fest.js');
  const start = ff.indexOf('function pickFigure');
  const code = ff.slice(ff.indexOf('const BAG_SERIES'), ff.indexOf('function bagStatus')) + ff.slice(start, ff.indexOf('\n}\n', start) + 2);
  const { pickFigure, RARITY_ODDS } = new Function(code + '; return { pickFigure, RARITY_ODDS };')();
  assert.deepEqual(RARITY_ODDS, { common: 64, rare: 25, epic: 10, secret: 1 });
  const seq = vals => { let i = 0; return () => vals[i++]; };
  assert.equal(pickFigure({}, seq([.995, 0])).id, 'golden'); // the top 1%
  assert.equal(pickFigure({}, seq([.985, 0])).rarity, 'epic');
  assert.equal(pickFigure({}, seq([.70, 0])).rarity, 'rare');
  assert.equal(pickFigure({}, seq([.10, .99])).rarity, 'common');
  assert.equal(pickFigure({ santa: 1 }, seq([.95, 0])).id, 'nutcracker'); // missing ones before duplicates
  assert.equal(pickFigure({ golden: 1 }, seq([.995, .5])).id, 'golden'); // the only secret
  let golden = 0; const N = 200000;
  for (let i = 0; i < N; i++) if (pickFigure({}).id === 'golden') golden++;
  assert.ok(golden / N > .007 && golden / N < .013, `golden rate ${golden / N}`);
  const bags = src('bags.js');
  assert.match(bags, /const ODDS = \{ common: 64, rare: 25, epic: 10, secret: 1 \};/);
  assert.match(bags, /<em>\$\{ODDS\[k\]\}%<\/em>/);
  assert.match(bags, /\$\{oddsHtml\(\)\}/);
});

test('blind bags: opened, traded and claimed on the server (no step rewards any more)', () => {
  const ff = src('api/flame-fest.js'), bags = src('bags.js');
  assert.match(ff, /\["open", "trade", "claim", "reward"\]\.includes\(body\.bags\)/);
  assert.doesNotMatch(ff, /\["eleven", 11, null, "11\/12", 50, 4\]/);
  assert.match(ff, /if \(!st\.complete\) return \{ error: "Collect all 12 figures to claim the reward\."/);
  assert.match(bags, /data-claim/);
  assert.doesNotMatch(bags + ff, /halfOff/);
});

test('Advent prizes per plan (Dec 1): Free bonus questions, Knox Plus photo credits, door 25 gives Free a Knox Plus week', () => {
  const ff = src('api/flame-fest.js');
  const code = ff.slice(ff.indexOf('const BIG = {'), ff.indexOf('\n};\n', ff.indexOf('const adventPrize')) + 3);
  const { adventPrize } = new Function(code + '; return { adventPrize };')();
  assert.deepEqual(adventPrize(1, 'free'), { gives: { bonus: 5, bag: 1 }, label: '+5 bonus questions + 🛍️ Blind bag' });
  assert.deepEqual(adventPrize(2, 'plus'), { gives: { photo: 10, bag: 1 }, label: '+10 photo credits + 🛍️ Blind bag' });
  assert.deepEqual(adventPrize(3, 'mega').gives, { bag: 1 });
  assert.equal(adventPrize(13, 'plus').gives.photo, 20);
  assert.equal(adventPrize(24, 'plus').gives.photo, 30);
  assert.deepEqual(adventPrize(25, 'free').gives, { plusDays: 7, bag: 1 });
  assert.equal(adventPrize(25, 'plus').gives.megaDays, 7);
  assert.equal(adventPrize(25, 'mega').gives.gift, 7);
  // Photo credits go to the Knox Plus bank; the Plus week from door 25 uses credits (earlier Plus time stays unlimited).
  assert.match(ff, /if \(g\.photo\) \{[\s\S]*?tx\.set\(plusBankRef, \{ balance: balance \+ g\.photo/);
  assert.match(ff, /plusLegacyChecked: true, plusLegacyUntil: kept, plusGiftLegacyUntil: kept/);
});

test('blind bags (Dec 1): only all 12 earns a reward: 2 weeks of Mega Knox (or 2 weeks to gift) and the Golden Flame', () => {
  const ff = src('api/flame-fest.js'), bags = src('bags.js');
  assert.match(ff, /const BAG_REWARDS = \[\]\.map/);
  assert.match(ff, /const BAG_COMPLETE_DAYS = 14;/);
  assert.match(ff, /days: BAG_COMPLETE_DAYS,/);
  assert.match(ff, /BAG_COMPLETE_DAYS \* DAY_MS/);
  assert.match(bags, /const DEMO_REWARDS = \[\];/);
  assert.match(bags, /Collect all 12 to win<\/b><small>2 weeks of Mega Knox \(or 2 weeks to gift a friend if you already have Mega\) \+ the Golden Flame/);
  assert.doesNotMatch(bags + ff, /30 days of Mega/);
});

test('December extras: Free saves up to 30, half-price and unlimited 24-hour passes, 3-bag doors', async () => {
  const { bankMax, passesOf, halfCharge, DECEMBER_FREE_MAX } = await import('../api/_december.js');
  assert.equal(DECEMBER_FREE_MAX, 30);
  const free = { max: 100, doc: 'bank' }, plus = { max: 200, doc: 'plusBank' };
  assert.equal(bankMax(free, Date.parse('2026-12-03T12:00:00Z')), 30);
  assert.equal(bankMax(free, Date.parse('2027-01-02T12:00:00Z')), 100);
  assert.equal(bankMax(plus, Date.parse('2026-12-10T12:00:00Z')), 200);
  // Half price: a photo costs 1; typed questions alternate 0, 1, 0…
  assert.deepEqual(halfCharge(2, false), { charge: 1, carry: false });
  assert.deepEqual(halfCharge(1, false), { charge: 0, carry: true });
  assert.deepEqual(halfCharge(1, true), { charge: 1, carry: false });
  const now = Date.parse('2026-12-16T12:00:00Z');
  assert.deepEqual(passesOf({ adventPass: { unlimitedUntil: now + 1000 } }, now), { half: false, unlimited: true, halfUntil: 0, unlimitedUntil: now + 1000 });
  const ff = src('api/flame-fest.js');
  const code = ff.slice(ff.indexOf('const BIG = {'), ff.indexOf('\n};\n', ff.indexOf('const adventPrize')) + 3);
  const { adventPrize } = new Function(code + '; return { adventPrize };')();
  assert.deepEqual(adventPrize(4, 'free').gives, { halfDay: 1, bag: 1 });
  assert.deepEqual(adventPrize(16, 'plus').gives, { unlimitedDay: 1, bag: 1 });
  assert.deepEqual(adventPrize(16, 'mega'), { gives: { bag: 2 }, label: '🛍️ 2 blind bags' });
  for (const n of [9, 19, 23]) for (const t of ['free', 'plus', 'mega']) assert.deepEqual(adventPrize(n, t), { gives: { bag: 3 }, label: '🛍️ 3 blind bags' });
  const ask = src('api/ask.js');
  assert.match(ask, /if \(pass\.unlimited && \(bankName === 'plus' \|\| cost <= 1\)\) tier = 'paid';/);
  assert.match(ask, /charge: \{ kind: bankName \|\| 'free', cost: charge \}/); // refunds give back exactly what was taken
});

test('the practice calendar shows your own plan\'s prizes (same as the server)', () => {
  const a = src('advent.js');
  assert.match(a, /const tier = \['plus', 'mega'\]\.includes\(window\.userTier\) \? window\.userTier : 'free';/);
  assert.match(a, /mega: \{ 4: '🛍️ 2 blind bags', 6: '🛡️🛡️ 2 Flame Shields'/);
  assert.match(a, /25: '🎁 A Mega Knox week to gift a friend'/);
});

test('December refills: days before December stop at 20; only December refills save up to 30', async () => {
  const { refill } = await import('../api/_december.js');
  const bank = { max: 100, regen: 5, doc: 'bank' }, D = 86400000;
  const nov20 = Date.parse('2026-11-20T08:00:00Z');
  assert.equal(refill(20, nov20, 12, bank, D), 20 + 5 * 1); // 11 pre-December days add nothing at 20; 1 December day adds 5
  assert.equal(refill(28, Date.parse('2026-12-03T08:00:00Z'), 3, bank, D), 35);
  assert.equal(refill(45, nov20, 3, bank, D), 45); // bonus balances are never lowered
});

test('Every Free credit top-up uses the same December refill (Flashcards, Knox builds it, bonus questions)', async () => {
  const { freeBankNow } = await import('../api/_december.js');
  const D = 864e5, bank = { regen: 5, max: 20, start: 10, doc: 'bank' }, dec3 = Date.parse('2026-12-03T20:00:00Z');
  // At 25 with a day waiting: the refill counts (December saves up to 30), not capped back at 20.
  assert.deepEqual(freeBankNow({ balance: 25, lastRegenAt: dec3 - D - 3600e3 }, dec3, bank, D), { balance: 30, lastRegenAt: dec3 - 3600e3 });
  // A brand-new bank starts at 10, now.
  assert.deepEqual(freeBankNow(null, dec3, bank, D), { balance: 10, lastRegenAt: dec3 });
  const fs = await import('node:fs/promises');
  for (const f of ['api/generate-flashcards.js', 'api/_sim-build.js']) {
    const src = await fs.readFile(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(src, /freeBankNow\(/, f + ' tops up Free credits with the shared refill');
    assert.doesNotMatch(src, /Math\.min\(FREE_MAX_BALANCE/, f + ' no longer caps the refill at 20 in December');
  }
  // Advent / Flame Fest bonus questions: the waiting refill first, then the bonus on top.
  const ff = await fs.readFile(new URL('../api/flame-fest.js', import.meta.url), 'utf8');
  assert.equal((ff.match(/cur\.balance \+ g\.bonus/g) || []).length, 3);
  assert.doesNotMatch(ff, /balance: balance \+ g\.bonus/);
});
