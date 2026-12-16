// January: Knox draws math pictures itself, and any card with no real
// picture gets a tile with one of Knox's own icons, so every Make with Knox
// card has a picture. card-draw.js (browser) and api/_draw.js (server) must
// agree on what a drawing is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as server from '../api/_draw.js';
import { validateDeck } from '../flashcards-core.js';
await import('../card-draw.js');
const { clean, svg } = globalThis.KnoxDraw;
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const GOOD = [
  { type: 'add', a: 3, b: 4 }, { type: 'subtract', a: 9, b: 4 }, { type: 'multiply', a: 7, b: 8 }, { type: 'divide', a: 56, b: 8 }, { type: 'divide', a: 14, b: 4 },
  { type: 'fraction', n: 3, d: 4 }, { type: 'fraction', n: 7, d: 4 }, { type: 'fraction', n: 1, d: 2, n2: 2, d2: 4 }, { type: 'percent', p: 25 },
  { type: 'numberline', from: 0, to: 10, points: [3], jump: [3, 7] }, { type: 'numberline', from: -50, to: 50, points: [-20] }, { type: 'place', value: 345 },
  { type: 'clock', h: 3, m: 15 }, { type: 'rect', w: 4, h: 3 }, { type: 'rect', w: 6, h: 2.5, show: 'perimeter' }, { type: 'right-triangle', a: 3, b: 4, c: 5 },
  { type: 'triangle', A: '60°', B: '60°', C: '60°' }, { type: 'circle', r: '5 cm', show: 'diameter' }, { type: 'angle', deg: 135 },
  { type: 'line', m: 2, b: 1 }, { type: 'parabola', a: 1, b: -4, c: 3 }, { type: 'icon', icon: 'leaf', text: 'plants turn light into food' },
];
const BAD = [
  null, 'x', [], { type: 'nope' }, { type: 'add', a: 21, b: 1 }, { type: 'add', a: 2.5, b: 1 }, { type: 'subtract', a: 3, b: 4 }, { type: 'multiply', a: 13, b: 2 },
  { type: 'divide', a: 100, b: 2 }, { type: 'fraction', n: 5, d: 0 }, { type: 'fraction', n: 3, d: 2, n2: 1, d2: 2 }, { type: 'percent', p: 101 },
  { type: 'numberline', from: 5, to: 5 }, { type: 'numberline', from: 0, to: 200 }, { type: 'place', value: 1000 }, { type: 'clock', h: 13, m: 0 },
  { type: 'angle', deg: 0 }, { type: 'line', m: 11, b: 0 }, { type: 'parabola', a: 0, b: 1, c: 1 }, { type: 'triangle' },
  { type: 'right-triangle', a: '<script>', b: 4, c: 5 }, { type: 'circle', r: 'a very long label' },
  { type: 'icon', icon: 'microscope', text: 'look closely' }, { type: 'icon', icon: 'leaf', text: '' }, { type: 'icon', emoji: '🦁', text: 'brave as a lion' },
];

test('the browser and the server agree on every drawing, good or bad', () => {
  for (const d of [...GOOD, ...BAD, { type: 'add', a: '3', b: '4' }, { type: 'line', m: '−2', b: 0 }, { type: 'icon', icon: 'LEAF', text: 'x'.repeat(60) }, { type: 'multiply', a: 2, b: 3, extra: '<b>' }])
    assert.deepEqual(clean(d), server.cleanDraw(d), JSON.stringify(d));
  for (const d of GOOD) assert.ok(clean(d), JSON.stringify(d));
  for (const d of BAD) assert.equal(clean(d), null, JSON.stringify(d));
  assert.deepEqual(clean({ type: 'multiply', a: 2, b: 3, extra: '<b>' }), { type: 'multiply', a: 2, b: 3 }, 'only known fields are kept');
  assert.equal(clean({ type: 'icon', icon: 'leaf', text: 'x '.repeat(30) }).text.length <= 41, true, 'long words are cut short');
});

test('every drawing is a self-contained SVG: Knox colors, no scripts, links, gradients or emoji', () => {
  for (const d of GOOD) {
    const out = svg(d);
    assert.match(out, /^<svg viewBox="0 0 320 180" [^>]*role="img" aria-label="[^"]+"/, d.type);
    assert.doesNotMatch(out, /<script|\son\w+=|href|url\(|Gradient|filter|undefined/i, d.type);
    assert.doesNotMatch(out, /NaN|Infinity/, d.type);
    assert.doesNotMatch(out, /\p{Extended_Pictographic}/u, `${d.type}: Knox's own icons, never system emoji`);
  }
  for (const d of BAD) assert.equal(svg(d), '');
  assert.match(svg({ type: 'icon', icon: 'speech', text: 'Tom & "Jerry"' }), /Tom &amp; &quot;Jerry&quot;/, 'words are escaped');
  assert.match(svg({ type: 'multiply', a: 7, b: 8 }), /7 × 8 = 56/);
  assert.match(svg({ type: 'divide', a: 14, b: 4 }), /14 ÷ 4 = 3 R 2/);
  assert.match(svg({ type: 'fraction', n: 1, d: 2, n2: 2, d2: 4 }), /1\/2 = 2\/4/);
  assert.match(svg({ type: 'parabola', a: 1, b: -4, c: 3 }), /y = x² − 4x \+ 3/);
  assert.match(svg({ type: 'clock', h: 3, m: 15 }), /3:15/);
  assert.equal((svg({ type: 'multiply', a: 7, b: 8 }).match(/<circle/g) || []).length, 56, 'one dot for every one of 7 × 8');
});

test('plain arithmetic always gets a drawing, and the tile falls back to a light bulb', () => {
  assert.deepEqual(server.guessDraw('7 × 8'), { type: 'multiply', a: 7, b: 8 });
  assert.deepEqual(server.guessDraw('What is 12 ÷ 3?'), { type: 'divide', a: 12, b: 3 });
  assert.deepEqual(server.guessDraw('9 - 4 = ?'), { type: 'subtract', a: 9, b: 4 });
  assert.deepEqual(server.guessDraw('3/4'), { type: 'fraction', n: 3, d: 4 });
  for (const no of ['100 + 3', 'Solve 2x + 3 = 7', 'What is a verb?', '13 × 13']) assert.equal(server.guessDraw(no), null, no);
  assert.deepEqual(server.iconDraw({ icon: 'atom', text: 'tiny parts of matter' }, {}), { type: 'icon', icon: 'atom', text: 'tiny parts of matter' });
  assert.deepEqual(server.iconDraw({ icon: 'microscope', text: 'look closely' }, {}), { type: 'icon', icon: 'bulb', text: 'look closely' });
  assert.deepEqual(server.iconDraw(null, { front: 'Is the sun a star?', back: 'True. It is a medium-sized star.' }), { type: 'icon', icon: 'bulb', text: 'It is a medium-sized star' });
});

test('Make with Knox: math cards skip the photo search, and every card leaves with a picture', async () => {
  const source = read('api/generate-flashcards.js');
  const helper = source.slice(source.indexOf('const WIKI_HEADERS'), source.indexOf('export default async function handler'));
  const asked = [];
  const ctx = { console, AbortSignal, ...server, LIMITS: { mega: { deckCards: 40 } }, process: { env: {} },
    fetch: async raw => { const u = new URL(raw); asked.push(u.searchParams.get('titles') || u.searchParams.get('srsearch') || ''); return { ok: true, json: async () => ({}) }; } };
  runInNewContext(helper, ctx);
  const cards = [
    { front: 'What is 7 × 8?', back: '56', imageTitle: 'Multiplication', draw: { type: 'multiply', a: 7, b: 8 }, icon: { icon: 'math', text: 'seven eights' } },
    { front: 'What is a simile?', back: 'A comparison using like or as.', imageTitle: 'Simile', icon: { icon: 'speech', text: 'compares using like or as' } },
    { front: 'Is zero even?', back: 'True. Zero is even.', imageTitle: 'Parity of zero' },
  ];
  await ctx.addPictures(cards, Date.now() + 2000);
  ctx.finishPictures(cards);
  assert.ok(!asked.some(t => /Multiplication/.test(t)), 'no Wikipedia lookup for a card Knox draws');
  assert.deepEqual(cards.map(c => c.draw?.type), ['multiply', 'icon', 'icon']);
  assert.deepEqual(cards[1].draw, { type: 'icon', icon: 'speech', text: 'compares using like or as' });
  assert.deepEqual(cards[2].draw, { type: 'icon', icon: 'bulb', text: 'Zero is even' });
  assert.ok(cards.every(c => !('icon' in c) && !('imageTitle' in c)), 'only the drawing goes to the browser');
  // A real picture wins over a drawing, and the two never travel together.
  const photo = [{ front: 'Q', back: 'A', image: 'https://upload.wikimedia.org/x.png', draw: { type: 'icon', icon: 'leaf', text: 'x' } }];
  ctx.finishPictures(photo);
  assert.equal(photo[0].draw, undefined);
  assert.match(source, /Math drawings: Knox draws some math itself/);
  assert.match(source, /\$\{ICONS\.join\(", "\)\}/, 'the AI picks from Knox’s icon list');
  assert.match(source, /delete c\.draw; delete c\.icon;/, 'no drawings when the student turns pictures off');
});

test('decks, share links, Community and the deck page keep drawings; a photo replaces one', () => {
  const deck = validateDeck({ title: 'Math', cards: [
    { front: '7 × 8', back: '56', draw: { type: 'multiply', a: 7, b: 8 } },
    { front: 'Q', back: 'A', image: 'https://upload.wikimedia.org/x.png', draw: { type: 'add', a: 1, b: 1 } },
    { front: 'Q2', back: 'A2', draw: { type: 'add', a: 99, b: 1 } },
  ] });
  assert.deepEqual(deck.cards.map(c => c.draw), [{ type: 'multiply', a: 7, b: 8 }, undefined, undefined]);
  assert.match(read('api/_share-deck.js'), /const draw = cleanDraw\(c\.draw\)/);
  assert.match(read('api/_deck-community.js'), /c\.draw\?\.text/, 'icon words are checked before publishing');
  const page = read('deck.html');
  assert.match(page, /<script src="\/card-draw\.js"><\/script>/);
  assert.match(page, /KnoxDraw\.svg\(c\.draw\)/);
  const app = read('flashcards.js');
  assert.equal((app.match(/drawHtml\(c,'fc-(card|quiz)-img'\)/g) || []).length, 2, 'card back and Quiz Me');
  assert.match(app, /function imageTile\(c,i\)/);
  assert.match(app, /delete c\.draw;const tile=/, 'changing a math card’s numbers drops its drawing');
  assert.match(app, /c\.image=r\.thumb;c\.imageCredit=r\.credit\.slice\(0,200\);delete c\.draw;/, 'picking a photo replaces the drawing');
  assert.match(read('flashcards-core.js'), /^import '\.\/card-draw\.js';/m, 'the app gets the drawings through the deck code');
});

test('Knox look: flat pop-ups and tokens, plan-colored usage scrollbar, no blue ring on the grade buttons', () => {
  const blur = /box-shadow:[^;}]*\d+px \d+px \d+px/;
  const rule = (file, sel) => { const css = read(file), i = css.indexOf(sel + ' {') >= 0 ? css.indexOf(sel + ' {') : css.indexOf(sel + '{'); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  for (const [file, sel] of [['board.css', '.brd-earned'], ['board.css', '.brd-token'], ['board.css', '.brd-token.rook'], ['flashcards.css', '.fc-toast'], ['flamefest.css', '.ff-toast'], ['flamefest.css', '.ff-float']]) {
    assert.doesNotMatch(rule(file, sel), blur, `${sel}: only a flat edge`);
    assert.doesNotMatch(rule(file, sel), /gradient/, `${sel}: flat color`);
  }
  assert.match(read('study-bar.css'), /\.usage-info-card\.ub-card \{ --sbc: var\(--p, var\(--orange\)\); \}/);
  // Quiz Me: Next question scrolls into view with its bottom edge showing, not flush with the window.
  assert.match(read('flashcards.css'), /#fcQuizAfter, #fcQuizAfter \+ \.fc-tip \{ scroll-margin-bottom:20px; \}/);
  assert.match(read('flashcards.js'), /hint=after\.nextElementSibling\?\.classList\.contains\('fc-tip'\)\?after\.nextElementSibling:after;\n  hint\.scrollIntoView\(\{block:'nearest'/);
  // "The answer is 3:15." but never "…NADH.." for a full-sentence answer.
  const answerLine = new Function('esc', read('flashcards.js').match(/const answerLine=(a=>\{[^\n]+\};)/)[1].replace(/;$/, '').replace(/^/, 'return '))(x => x);
  assert.equal(answerLine('3:15'), 'The answer is <b>3:15</b>.');
  assert.equal(answerLine('Per glucose, this makes 2 NADH.'), 'The answer: <b>Per glucose, this makes 2 NADH.</b>');
  assert.equal(answerLine('Is it "yes?"'), 'The answer: <b>Is it "yes?"</b>');
  // One frame for every picture: photo, math drawing or icon tile.
  for (const sel of ['.fc-card-img', '.fc-quiz-img']) assert.match(rule('flashcards.css', sel), /aspect-ratio:16\/9;.*background:#fff;.*border:2px solid var\(--border\)/, sel);
  assert.match(read('deck.html'), /\.item img, \.item \.draw \{[^}]*aspect-ratio:16\/9;[^}]*border:2px solid var\(--border\)/);
  assert.doesNotMatch(svg({ type: 'icon', icon: 'leaf', text: 'plants make food' }), /<rect/, 'an icon tile has no colored box of its own');
  assert.match(read('flashcards.css'), /#flashcardsPanel \.fc-grade:focus-visible \{ outline:none;/);
  assert.match(read('flashcards.js'), /const guest=\(\)=>!window\.currentUser, onBar=\(\)=>!!window\._knoxBar\|\|guest\(\)/, 'signed-out visitors see study-bar wording, not credits');
});

// User, Dec 13: "ppl dont know if quiz me was already made or need to make it".
test('Quiz me says whether the quiz is made, and what making it costs', () => {
  const js = readFileSync(new URL('../flashcards.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../flashcards.css', import.meta.url), 'utf8');
  assert.match(js, /const quizNeed=d=>d\.cards\.filter\(c=>!isTF\(c\)&&!\(Array\.isArray\(c\.wrong\)&&c\.wrong\.length>=3\)\)\.length;/);
  assert.match(js, /'❓ Quiz me'\+\(quizReady\(d\)\?'<span class="fc-ready-tag">Ready<\/span>':''\)/);
  assert.match(js, /tag\('ready','✓ Ready','Free to play, starts right away'\)/);
  assert.match(js, /tag\('new','Not made yet',`Knox makes it once\$\{cost\?` \(\$\{cost\}\)`:''\}`\)/);
  assert.match(js, /tag\('new',`Made for \$\{total-need\} of \$\{total\}`,cost\?`New ones use \$\{cost\}`:'Knox makes the rest once'\)/, 'no bar (Mega): no "new ones use free"');
  assert.match(js, /<span class="fc-way-text">\$\{ok\?text:why\}<\/span>\$\{ok\?status:''\}<\/button>/, 'the status is its own strip at the bottom of the card');
  assert.match(css, /\.fc-quiz-ways \.fc-quiz-status \{ align-self:stretch;/);
  assert.match(css, /\.fc-deck-name \{ max-height: 2\.5em; overflow-y: auto;/, 'long deck names scroll inside two lines');
  assert.match(css, /\.fc-deck-actions \{ margin-top: auto; \}/, 'deck buttons line up across a row');
  assert.match(js, /b\.tier==='plus'\?'under 1% of your bar':`about \$\{3\*Math\.ceil\(Math\.min\(need,quizCount\)\/QUIZ_CHUNK\)\}% of your bar`/);
  assert.match(js, /if\(st\)st\.outerHTML=quizStatus\(quizDeck\(\)\);/); // the cost follows the question count
  assert.match(css, /\.fc-quiz-status\.ready \{/);
});
