import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SPACES, SLEDS, ICE, GIFT_SPACES, BOARD_START, boardStart, boardOpen, boardEarning, rookPos, skippedDays, boardOf,
  countQuestion, nextRollIn, moveBy, giftFor, beatRookPrize, boardStatus, rookWinDue, rookTakes, catchUpFor, startBoard,
  boardRollFields,
} from '../api/_board.js';

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const live = fn => { const v = process.env.VERCEL_ENV, k = process.env.KNOX_BOARD; delete process.env.VERCEL_ENV; delete process.env.KNOX_BOARD; try { return fn(); } finally { if (v !== undefined) process.env.VERCEL_ENV = v; if (k !== undefined) process.env.KNOX_BOARD = k; } };

test('the board game runs Jan 1 – Feb 7 on the live site (studying earns rolls the whole time), and now on the preview', () => {
  live(() => {
    assert.equal(boardStart(), BOARD_START);
    assert.equal(boardEarning('2026-12-31'), false);
    assert.equal(boardEarning('2027-01-01'), true);
    assert.equal(boardEarning('2027-02-07'), true, 'late joiners need the time');
    assert.equal(boardEarning('2027-02-08'), false);
    assert.equal(boardOpen('2027-02-07'), true);
    assert.equal(boardOpen('2027-02-08'), false);
  });
  const v = process.env.VERCEL_ENV; process.env.VERCEL_ENV = 'preview';
  try { assert.equal(boardEarning('2026-12-10'), true); } finally { if (v === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = v; }
});

test('Rook starts when you do: 2½ spaces a day, missed days don\'t speed him up, he hurries only to finish by Feb 7', () => live(() => {
  const b = { ...boardOf({}), start: '2027-01-10', studyDays: 1, day: '2027-01-10' };
  assert.equal(rookPos(boardOf({}), '2027-01-20'), 0);          // not started yet
  assert.equal(rookPos(b, '2027-01-10'), 2);                    // day 1
  assert.equal(rookPos(b, '2027-01-11'), 5);                    // 5 every 2 days
  assert.equal(rookPos({ ...b, studyDays: 3, day: '2027-01-12' }, '2027-01-12'), 7); // studied every day
  assert.equal(skippedDays(b, '2027-01-12'), 1);
  assert.equal(rookPos(b, '2027-01-12'), 7, 'skipping a day costs a day, nothing more');
  assert.equal(rookPos(b, '2027-01-29'), SPACES, 'a 20-day race');
  // Joined Jan 29 (10 days left): he moves 5 a day and still finishes by Feb 7.
  const late = { ...b, start: '2027-01-29' };
  assert.equal(rookPos(late, '2027-01-29'), 5); assert.equal(rookPos(late, '2027-02-07'), SPACES); assert.ok(rookPos(late, '2027-02-06') < SPACES);
}));

test('anyone can join late: catch-up rolls (1 per 3 days open, up to 8), a welcome-back roll, nothing after finishing', () => live(() => {
  // Only a start with fewer than 20 days left gets catch-up rolls (4 for every 5 days short, up to 9).
  assert.deepEqual(['2027-01-01', '2027-01-15', '2027-01-19', '2027-01-22', '2027-01-25', '2027-01-29', '2027-02-05'].map(catchUpFor), [0, 0, 0, 2, 5, 8, 9]);
  // A student who finds the game on Jan 29: the free roll + 8 catch-up + today's roll.
  let r = countQuestion(boardOf({}), '2027-01-29');
  assert.equal(r.catchUp, 8); assert.equal(r.earned, 1); assert.equal(r.board.rolls, 10); assert.equal(r.board.start, '2027-01-29');
  assert.equal(rookPos(r.board, '2027-01-29'), 5, 'Rook starts with them, not on Jan 1');
  // Rolling first (the free roll) starts it too, with the same catch-up.
  const b = boardOf({}); assert.equal(startBoard(b, '2027-01-25'), 5); assert.equal(b.rolls, 6); assert.equal(startBoard(b, '2027-01-26'), 0);
  // Back after missing days: the first question back earns 2.
  let s = countQuestion(boardOf({}), '2027-01-01').board;
  r = countQuestion(s, '2027-01-02'); assert.equal(r.earned, 1); assert.equal(r.comeback, false); s = r.board;
  r = countQuestion(s, '2027-01-05'); assert.equal(r.earned, 2); assert.equal(r.comeback, true); s = r.board;
  r = countQuestion(s, '2027-01-05'); assert.equal(r.earned, 0);
  // Saved rolls stay capped at 10.
  r = countQuestion({ ...boardOf({}), rolls: 4 }, '2027-02-05'); assert.equal(r.board.rolls, 10);
  // Finished: no more rolls to announce.
  r = countQuestion({ ...s, pos: 50, finishedAt: 'x' }, '2027-01-06'); assert.equal(r.earned, 0); assert.equal(r.board.rolls, s.rolls);
  assert.equal(nextRollIn({ ...s, finishedAt: 'x' }, '2027-01-06'), 0);
}));

test('the first roll is free; the first question of a day earns a roll, 10 more earn a second, then no more that day', () => {
  let b = boardOf({});
  assert.equal(b.rolls, 1);
  let r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, 1); b = r.board; assert.equal(b.rolls, 2);
  assert.equal(b.start, '2027-01-03'); assert.equal(b.studyDays, 1);
  for (let q = 2; q <= 10; q++) { r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, 0); b = r.board; }
  assert.equal(nextRollIn(b, '2027-01-03'), 1);
  r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, 1); b = r.board; assert.equal(b.rolls, 3);
  for (let q = 12; q <= 40; q++) { r = countQuestion(b, '2027-01-03'); assert.equal(r.earned, 0); b = r.board; }
  assert.equal(nextRollIn(b, '2027-01-03'), 0);
  r = countQuestion(b, '2027-01-04'); assert.equal(r.earned, 1); // a new day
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
  const safe = moveBy({ ...b, pos: 48 }, 5); // 48 → 50 → back to 47: thin ice there, but not after a bounce
  assert.equal(safe.to, 47); assert.equal(safe.ice, null); assert.deepEqual(safe.bounce, { over: 3, to: 47 });
  assert.deepEqual(moveBy({ ...b, pos: 45 }, 2).ice, { from: 47, to: 41 }, 'walking onto it still slides you back');
  assert.equal(moveBy({ ...b, pos: 46 }, 4).finished, true);
  assert.equal(moveBy({ ...b, pos: 46 }, 3).ice, null);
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
  assert.equal(s.pos, 12); assert.equal(s.rook, 12); assert.equal(s.rolls, 2);
  assert.equal(s.rookPerDay, 2.5); assert.equal(s.rookHurries, false);
  assert.equal(s.gifts.find(g => g.n === 11).got, true);
  assert.equal(s.gifts.find(g => g.n === 17).got, false);
  const late = boardStatus({ board: { pos: 12, got: {}, start: '2027-01-01', studyDays: 7, day: '2027-01-07' } }, '2027-01-07', 'free', true);
  assert.equal(late.rook, 17); assert.equal(late.gifts.find(g => g.n === 17).rook, true); // Rook passed 17 first
  assert.ok(late.ice[15]);
  assert.ok(!('gives' in JSON.parse(JSON.stringify(s.gifts[0]))));
}));

test('wired up: ask.js counts questions, flame-fest.js rolls on the server, the app has the board', () => {
  const ask = src('api/ask.js'), ff = src('api/flame-fest.js'), app = src('app.html'), board = src('board.js');
  assert.match(ask, /countQuestionForBoard\(db, uid, localDay\)\.then\(r => \{ boardRoll = r; \}/); // alongside the other bookkeeping (Dec 16)
  assert.match(ask, /\.\.\.\(boardRoll \? \{ boardRoll: true, boardRolls: boardRoll\.rolls,/);
  assert.match(ff, /const catchUp = startBoard\(b, day\);/);
  assert.match(ff, /body\.board === "roll"/);
  assert.match(ff, /const dice = 1 \+ Math\.floor\(Math\.random\(\) \* 6\)/); // the server rolls, never the browser
  assert.match(ff, /if \(b\.rolls < 1 && !tester\)/);
  assert.match(ff, /const move = moveBy\(b, dice, rook\)/);           // Rook grabs gifts he reached first
  assert.match(ff, /async function rookWins\(db, userRef, day\)/);     // …and takes back board gifts when he wins
  assert.match(ff, /if \(rookWinDue\(boardOf\(d\), day\)\) d = await rookWins/);
  assert.match(ff, /body\.board === "testRolls"[\s\S]{0,120}VERCEL_ENV !== "preview"/);
  assert.match(app, /<script src="\/board\.js" defer><\/script>/);
  assert.match(app, /class="sidebar-extension-card sidebar-board-card"/);
  assert.match(app, /window\.knoxBoard\?\.earned\?\.\(data\)/);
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

test('How to play is a real button, and the roll notice drops in at the top center of the page area (never over the answer or the Ask box)', () => {
  const board = src('board.js'), css = src('board.css');
  assert.match(board, /<button type="button" class="brd-rules-btn" data-rules>\$\{ic\('book'\)\} How to play<\/button>/);
  assert.match(css, /\.brd-rules-btn \{[^}]*background: var\(--brd\); border: 2px solid var\(--brd-d\); box-shadow: 0 3px 0 var\(--brd-d\); color: #fff;/);
  // Centered on #mainColumn (the page beside the sidebar), not the whole window (user, Dec 10).
  assert.match(board, /const col = document\.getElementById\('mainColumn'\)\?\.getBoundingClientRect\(\);/);
  assert.match(board, /el\.style\.setProperty\('--brd-x', col && col\.width \? Math\.round\(\(col\.left \+ col\.width \/ 2\) \/ z\) \+ 'px' : '50%'\)/);
  assert.match(css, /\.brd-earned \{\s*position: fixed; left: var\(--brd-x, 50%\); top: var\(--brd-top, 16px\);/);
  assert.match(board, /el\.style\.setProperty\('--brd-top', tip \? Math\.round\(tip\.bottom \/ z \+ 10\) \+ 'px' : '16px'\)/);
  assert.match(board, /querySelectorAll\('\.fall-tip, \.fc-toast\.show'\)/); // under a Flashcards message too, not on it
  assert.doesNotMatch(board + css, /--brd-above/);
  // The notice says what kind of rolls these are.
  assert.match(board, /Welcome to the race! \+\$\{n\} rolls/); assert.match(board, /Welcome back! \+\$\{n\} rolls/);
});

// User, Dec 10: "anything that takes credit" should earn rolls, not only Ask Knox.
test('a deck, Quiz Me and a sim Knox builds earn rolls like a question (once per action), and the app shows the notice', async () => {
  const fc = src('api/generate-flashcards.js'), sim = src('api/_sim-build.js'), app = src('flashcards.js'), lab = src('simlab.js');
  assert.match(fc, /import \{ boardRollFields \} from "\.\/_board\.js";/);
  assert.match(fc, /\.\.\.await boardRollFields\(db, uid, body\.localDay\) \}\);/);                       // a deck
  assert.match(fc, /\.\.\.\(quiz\.board === false \? \{\} : await boardRollFields\(db, uid, localDay\)\)/); // a quiz, once
  assert.equal((sim.match(/boardRollFields\(db, uid, req\.body\?\.localDay\)/g) || []).length, 2);          // both kinds of sim
  assert.match(app, /board:n===0/);                                     // a quiz sent in parts counts once
  assert.equal((app.match(/localDay:studyDay\(\)/g) || []).length, 3); // sample deck, a deck, a quiz
  assert.equal((app.match(/boardRoll\((data|j)\)/g) || []).length, 3);
  assert.match(lab, /localDay: dayKey\(\)/);
  assert.match(lab, /if \(r\.ok && j\.boardRoll\) window\.knoxBoard\?\.earned\?\.\(j\);/);
  // The rules everywhere say so.
  assert.match(src('board.js'), /Anything you do with Knox’s AI counts: a question, a deck, Quiz Me or a sim Knox builds\./);
  assert.match(src('updates.html'), /a question, a deck, Quiz Me or a sim Knox builds/);
  assert.match(src('index.html'), /Questions, decks, quizzes and sims all count/);

  // The same counting as a question: the first action of a day earns a roll; a failure never breaks the deck.
  const docs = new Map();
  const db = { collection: () => ({ doc: id => ({ id }) }), runTransaction: async fn => fn({
    get: async ref => ({ exists: docs.has(ref.id), data: () => docs.get(ref.id) }),
    set: (ref, v) => docs.set(ref.id, { ...(docs.get(ref.id) || {}), ...v }) }) };
  const env = process.env.KNOX_BOARD; process.env.KNOX_BOARD = '1'; // the preview's board (open now)
  try {
    const first = await boardRollFields(db, 'maya');
    assert.equal(first.boardRoll, true); assert.ok(first.boardRolls >= 1);
    assert.deepEqual(await boardRollFields(db, 'maya'), {}, 'the second action of the day is counted, not rewarded');
    assert.deepEqual(await boardRollFields({ collection: () => ({ doc: () => ({}) }), runTransaction: async () => { throw new Error('down'); } }, 'maya'), {});
  } finally { if (env === undefined) delete process.env.KNOX_BOARD; else process.env.KNOX_BOARD = env; }
});

test('the deck button says what a deck really costs: 10% of the Free bar, 12% from photos or notes, about 2% on Plus', () => {
  const app = src('flashcards.js');
  assert.match(app, /barCost=\(notes=false\)=>window\._knoxBar\?\.tier==='plus'\?'about 2% of your bar':notes\?'12% of your bar':'10% of your bar'/);
  assert.match(app, /Make my deck · \$\{barCost\(makeOpts\.files\.length>0\)\}/);
  const bar = src('api/_bar.js');
  assert.match(bar, /deck:\s+\{ min: 10, max: 10, reserve: 10 \}/);       // the same whatever the deck's size
  assert.match(bar, /deckNotes: \{ min: 12, max: 12, reserve: 12 \}/);
});

// User, Dec 13: the board's X was Flame Fest orange, and the study bar pop-up used a different X.
test('the big pop-ups share one X, and its hover color is the card\'s own', () => {
  const ff = src('flamefest.css'), css = src('board.css'), app = src('app.html');
  assert.match(ff, /\.ff-x:hover \{[^}]*color: var\(--x, var\(--orange\)\); \}/);
  assert.match(css, /\.brd-card \.ff-x \{ --x: var\(--brd\); \}/);
  assert.match(app, /\.usage-info-close \{\s+position: absolute; top: 14px; right: 14px;\s+width: 38px; height: 38px; border-radius: 12px;\s+border: 2px solid var\(--border\); background: var\(--surface\); box-shadow: 0 3px 0 var\(--border\);/);
  assert.match(app, /\.ui-card \.usage-info-close:hover \{ color: var\(--p\); \}/);
  assert.doesNotMatch(app, /class="usage-info-close"[^>]*>✕<\/button>/);
});

// Audit, Dec 15: after Flame Fest (Nov), the flame window shouldn't say "Flame Fest" while it loads.
test('the flame window says "Your flame" once Flame Fest is over, and guide titles never leave the 🎉 alone', () => {
  const ff = readFileSync(new URL('../flamefest.js', import.meta.url), 'utf8');
  assert.equal((ff.match(/\(active\(\) \? 'Flame Fest' : 'Your flame'\)|\$\{active\(\) \? 'Flame Fest' : 'Your flame'\}/g) || []).length, 2, 'loading and error titles');
  assert.match(ff, /aria-label="Close">×<\/button>/);
  assert.match(ff, /data\.error \|\| 'Knox is busy right now\. Please try again\.'/);
  assert.match(readFileSync(new URL('../tour.css', import.meta.url), 'utf8'), /\.kt-card h2 \{[^}]*text-wrap: balance;/);
});
