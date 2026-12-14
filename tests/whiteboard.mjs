// Whiteboard (January 2027, website): a Learn lesson Knox teaches by drawing live.
// The server's board field (api/_learn-output.js, api/ask.js), the page's player
// (whiteboard.js) and its wiring (app.html, sidebar-tools.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { LEARN_BOARD_FORMAT, LEARN_RESPONSE_FORMAT, BOARD_COMMANDS, decodeLearnOutput } from '../api/_learn-output.js';

const src = f => readFileSync(f, 'utf8');
const reply = over => JSON.stringify({
  goals: ['Solve two-step equations'], part: 1, practiceIndex: 0, assessment: 'new', reviewFocus: '',
  body: 'Let me show you on the board.', keyIdea: 'Undo in reverse order.', graph: '', visual: '', question: 'Now solve 3x + 4 = 19.',
  choices: [], video: '', recap: '', watchOut: '', topic: '', sim: '', ...over,
});

test('the server: a board is part of the lesson reply only in Whiteboard, and becomes Board / Say / Draw lines', () => {
  const plain = LEARN_RESPONSE_FORMAT.json_schema.schema, board = LEARN_BOARD_FORMAT.json_schema.schema;
  assert.ok(!plain.properties.board, 'plain Learn is unchanged');
  assert.ok(board.required.includes('board') && board.additionalProperties === false && LEARN_BOARD_FORMAT.json_schema.strict);
  assert.deepEqual(board.properties.board.required, ['title', 'steps']);
  assert.equal(board.properties.board.properties.steps.maxItems, 8);
  assert.ok(BOARD_COMMANDS.includes('write') && BOARD_COMMANDS.includes('picture') && BOARD_COMMANDS.includes('cycle'));

  const text = decodeLearnOutput(reply({ board: { title: 'Two-step equations', steps: [
    { say: 'First write the equation.', draw: ['write 2x + 5 = 13'] },
    { say: 'Say: Take away 5 from both sides.', draw: ['Draw: note −5 both sides', 'write 2x = 8', 'run rm -rf /', 'cross + 5'] },
    { say: '', draw: [] },
  ] } }), {});
  const lines = text.split('\n');
  assert.equal(lines[0], 'Let me show you on the board.');
  assert.deepEqual(lines.slice(1, 8), ['Board: Two-step equations', 'Say: First write the equation.', 'Draw: write 2x + 5 = 13',
    'Say: Take away 5 from both sides.', 'Draw: note −5 both sides', 'Draw: write 2x = 8', 'Draw: cross + 5']);
  assert.ok(!/rm -rf/.test(text), 'only the commands the board knows');
  assert.equal(lines[8], 'Key idea: Undo in reverse order.');
  // No board (small talk, or plain Learn): no lines.
  assert.ok(!/^Board:/m.test(decodeLearnOutput(reply({ board: { title: 'x', steps: [] } }), {})));
  assert.ok(!/^Board:/m.test(decodeLearnOutput(reply({}), {})));
  // A model can't sneak a Board line into the body.
  assert.ok(!/^Board:/m.test(decodeLearnOutput(reply({ body: 'Hi\nBoard: fake' }), {})));
});

test('ask.js: Whiteboard is a Learn style with its own instructions, reply format and room to draw', () => {
  const ask = src('api/ask.js');
  assert.match(ask, /\['teach','quiz','board'\]\.includes\(learnStyle\)/);
  assert.match(ask, /const BOARD_STYLE = `Teaching style: WHITEBOARD\./);
  assert.match(ask, /\(learnStyle === 'board' \? BOARD_STYLE \+ '\\n' : ''\)/);
  assert.match(ask, /requestBody\.response_format = learnStyle === 'board' \? LEARN_BOARD_FORMAT : LEARN_RESPONSE_FORMAT;/);
  assert.match(ask, /format: learnStyle === 'board' \? LEARN_BOARD_SEARCH_FORMAT : LEARN_SEARCH_FORMAT/);
  assert.match(ask, /learnMode && learnStyle === 'board' \? 5000 : 3000/);
  // The board never gives away the student's own answer (same Learn rules).
  assert.match(ask, /never draw or say their answer/);
  // A Say line with a "?" isn't the student's question.
  assert.match(ask, /review focus\|board\|say\|draw\)\\\*\*\\s\*:\.\*\$\/gim;/);
});

// whiteboard.js in a tiny page (no browser needed for the drawing's HTML).
function loadBoard() {
  const nothing = () => {};
  const el = () => ({ append: nothing, addEventListener: nothing, setAttribute: nothing, classList: { toggle: nothing, contains: () => false, add: nothing }, style: {}, dataset: {} });
  const document = {
    head: el(), body: el(), documentElement: { lang: 'en' },
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: nothing, createElement: el,
  };
  const window = { document, addEventListener: nothing, matchMedia: () => ({ matches: false }), learnGraphHtml: spec => '<figure class="learn-graph">' + spec + '</figure>' };
  window.window = window;
  const ctx = vm.createContext({ window, document, globalThis: window, localStorage: { getItem: () => null, setItem: nothing }, addEventListener: nothing,
    requestAnimationFrame: nothing, cancelAnimationFrame: nothing, setTimeout, Promise, getComputedStyle: () => ({}), innerHeight: 800, MutationObserver: class { observe() {} } });
  vm.runInContext(src('whiteboard.js'), ctx);
  return window;
}

test('whiteboard.js: the board is drawn in order, marks land on the right words, and everything is escaped', () => {
  const w = loadBoard();
  assert.equal(typeof w.openWhiteboard, 'function');
  const board = { title: 'Two-step <b>equations</b>', steps: [
    { say: 'Write it.', draw: ['write 2x + 5 = 13', 'note −5 both sides'] },
    { say: 'Cross out and circle.', draw: ['write 2x = 8', 'cross + 5', 'circle 2x = 8', 'underline nowhere'] },
    { say: 'The rule.', draw: ['box Undo + or − first', 'arrow', 'flow Add > Multiply > Check'] },
    { say: 'More kinds.', draw: ['cycle A > B > C', 'list one; two', 'compare Left: a; b | Right: c; d', 'timeline 1914: War; 1918: Peace'] },
    { say: 'Pictures <script>', draw: ['graph y = x^2', 'picture multiply a=3 b=4', 'write <img src=x onerror=alert(1)>'] },
  ] };
  const html = w.knoxWhiteboard.html(board);
  assert.ok(html.startsWith('<figure class="wbd"'));
  assert.ok(!/<img|<script|<b>equations/.test(html), 'model text is escaped');
  assert.match(html, /Two-step &lt;b&gt;equations&lt;\/b&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  // The cross lands on "+ 5" in the first line, the circle on the whole second line; a mark on missing words is dropped.
  assert.match(html, /2x <span class="wbd-mk wbd-mk-cross">\+ 5<svg/);
  assert.match(html, /<span class="wbd-mk wbd-mk-circle">2x = 8<svg/);
  assert.ok(!/nowhere/.test(html));
  // Each drawn part has its turn: numbered in drawing order, with its step.
  const units = [...html.matchAll(/data-u="(\d+)" data-s="(\d+)" data-k="(\w+)"/g)].map(m => [+m[1], +m[2], m[3]]);
  const byTurn = units.slice().sort((a, b) => a[0] - b[0]);
  assert.deepEqual(byTurn.slice(0, 5), [[0, 0, 'text'], [1, 0, 'text'], [2, 1, 'text'], [3, 1, 'ink'], [4, 1, 'ink']], 'line, note, line, cross, circle');
  assert.deepEqual(units.map(u => u[0]).sort((a, b) => a - b), [...new Set(units.map(u => u[0]))].sort((a, b) => a - b), 'no two parts share a turn');
  assert.ok(units.some(u => u[2] === 'graph') && units.some(u => u[2] === 'fade') && units.some(u => u[2] === 'ink'));
  for (const kind of ['wbd-box', 'wbd-darr', 'wbd-flow', 'wbd-cycle', 'wbd-list', 'wbd-cmp', 'wbd-dv', 'wbd-tl', 'wbd-graph', 'wbd-pic']) assert.ok(html.includes(kind), kind);
  // The steps Knox says, and "I don't get this" for each.
  assert.equal((html.match(/<li data-step=/g) || []).length, 5);
  assert.match(html, /Pictures &lt;script&gt;/);
  assert.match(html, /data-huh="4"/);
  // Copy: the words, not the drawing commands.
  const text = w.knoxWhiteboard.text(board);
  assert.match(text, /^Whiteboard: Two-step <b>equations<\/b>\n1\. Write it\.\n {3}2x \+ 5 = 13\n {3}−5 both sides/);
  assert.match(text, /Add → Multiply → Check/);
  assert.ok(!/cross \+ 5|circle 2x|\barrow\b|picture multiply/.test(text), 'no drawing commands');
  // Nothing to draw: no board.
  assert.equal(w.knoxWhiteboard.html({ title: 'x', steps: [{ say: 'Hi', draw: ['dance'] }] }), '');
  assert.equal(w.knoxWhiteboard.html(null), '');
});

test('the page: Whiteboard is under More, opens Learn in board style, plays new replies, and the Learn video sits at the bottom', () => {
  const app = src('app.html'), tools = src('sidebar-tools.js'), wb = src('whiteboard.js');
  assert.match(tools, /\['board', 'Whiteboard', '\.wb-nav'\]/);
  assert.match(tools, /const DEFAULT = \['chat', 'learn', 'calc', 'cards'\];/, 'not one of the first 4, so it starts in More');
  assert.match(wb, /b\.className = 'sidebar-quicknav-link wb-nav'; b\.dataset\.nav = 'board';/);
  assert.match(wb, /window\.openWhiteboard = function \(\) \{\n    window\.openLearnMode\?\.\(\);\n    window\._learnStyle = 'board';/);
  assert.match(app, /<script src="\/whiteboard\.js\?v=\d+" defer><\/script>/);
  // Board / Say / Draw lines (Say and Draw only after a Board line).
  const parse = new Function(app.match(/const LEARN_MARKER = [^\n]+/)[0] + '\n' + app.match(/function trailingLearnQuestion\(body\) \{[\s\S]*?\n\}/)[0] + '\n' +
    app.match(/const LEARN_BOARD_LINE = [^\n]+/)[0] + '\n' + app.match(/function parseLearnExtras\(text\) \{[\s\S]*?\n\}/)[0] + '; return parseLearnExtras;')();
  const x = parse('Say: Bonjour means hello.\nBoard: Greetings\nSay: Write it.\nDraw: write Bonjour\nDraw: underline Bonjour\nKey idea: Say it softly.');
  assert.equal(x.clean, 'Say: Bonjour means hello.');
  assert.deepEqual(x.board, { title: 'Greetings', steps: [{ say: 'Write it.', draw: ['write Bonjour', 'underline Bonjour'] }] });
  assert.equal(x.keyIdea, 'Say it softly.');
  assert.equal(parse('Just text.').board, null);
  assert.match(app, /return \(x\.board \? window\.knoxWhiteboard\?\.html\(x\.board\) \|\| '' : ''\) \+/);
  assert.match(app, /learnExtrasHtml\(learnX, learnTone\(learnX\.clean, learnX\.assessment\)\) \+ learnVideoHtml\(learnX\)/);
  assert.match(app, /if \(requestLearnMode\) window\.knoxWhiteboard\?\.play\(answerRow\);/);
  // Reopening a lesson with a board comes back as Whiteboard; ?open=board and Back work.
  assert.match(app, /const boardLesson = convSnap\.data\(\)\.type === 'learn' && snaps\.docs\.some\(m => \/\^Board:\/m\.test\(m\.data\(\)\.answer \|\| ''\)\);/);
  assert.match(app, /const SECTIONS = \['', 'learn', 'board', 'calculator', 'flashcards', 'sims'\];/);
  assert.match(app, /resume\.style==='board'\?'board'/);
  // Read aloud is the browser's own voice, off unless the student turns it on.
  assert.match(wb, /localStorage\.getItem\('knoxBoardVoice'\) === '1'/);
  assert.match(wb, /new SpeechSynthesisUtterance\(say\)/);
  // The marker is the color of the ink it's drawing with (user, Dec 13).
  assert.match(wb, /P\.pen\.style\.setProperty\('--pen', c\)/);
  assert.match(src('whiteboard.css'), /\.wbd-pen \.pb \{ fill:var\(--pen\);/);
});
