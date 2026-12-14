// Whiteboard (January 2027, website): its own mode. Knox explains or solves anything by
// drawing on a whiteboard, live, out loud. The server (api/_whiteboard.js, api/ask.js),
// the page's board and player (whiteboard.js) and its wiring (app.html, sidebar-tools.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { BOARD_FORMAT, BOARD_COMMANDS, BOARD_INSTRUCTION, decodeBoardOutput } from '../api/_whiteboard.js';

const src = f => readFileSync(f, 'utf8');
const reply = over => JSON.stringify({
  intro: 'Let me draw it for you.', title: 'Plant cells',
  steps: [
    { say: 'First, the cell wall.', draw: ['canvas 260', 'oval 200 130 150 105 green', 'pointer 30 40 70 70 Cell wall'] },
    { say: 'Say: Then the nucleus.', draw: ['Draw: circle 200 125 38 purple', 'label 200 125 Nucleus', 'run rm -rf /', 'write 6CO2 + 6H2O → sugar'] },
    { say: '', draw: [] },
  ],
  answer: '', check: { question: 'Which part makes food?', choices: ['Cell wall', 'Chloroplast | stem', 'Nucleus'], correct: 1, why: 'It holds chlorophyll.' },
  next: ['Draw an animal cell', 'Quiz me'], ...over,
});

test('the server: Whiteboard has its own strict reply, saved as Board / Say / Draw lines', () => {
  const schema = BOARD_FORMAT.json_schema.schema;
  assert.ok(BOARD_FORMAT.json_schema.strict && schema.additionalProperties === false);
  assert.deepEqual(schema.required, ['intro', 'title', 'steps', 'answer', 'check', 'next']);
  assert.ok(!schema.properties.goals && !schema.properties.part, 'no lesson plan or progress: it isn’t Learn');
  for (const k of ['write', 'circle', 'flow', 'graph', 'picture', 'canvas', 'oval', 'pointer', 'curve', 'label']) assert.ok(BOARD_COMMANDS.includes(k), k);
  assert.match(BOARD_INSTRUCTION, /canvas <height>/);
  assert.match(BOARD_INSTRUCTION, /pointer x y tx ty <text>/);

  const lines = decodeBoardOutput(reply({})).split('\n');
  assert.deepEqual(lines, [
    'Let me draw it for you.', 'Board: Plant cells',
    'Say: First, the cell wall.', 'Draw: canvas 260', 'Draw: oval 200 130 150 105 green', 'Draw: pointer 30 40 70 70 Cell wall',
    'Say: Then the nucleus.', 'Draw: circle 200 125 38 purple', 'Draw: label 200 125 Nucleus', 'Draw: write 6CO2 + 6H2O → sugar',
    'Check: Which part makes food?', 'Choices: Cell wall | Chloroplast / stem | Nucleus', 'Check answer: 1', 'Check why: It holds chlorophyll.',
    'Next: Draw an animal cell | Quiz me',
  ]);
  // A solved problem gets its answer; a check whose answer isn't one of the choices is dropped.
  const solved = decodeBoardOutput(reply({ answer: 'x = 4', check: { question: 'Q?', choices: ['a', 'b'], correct: 5, why: '' } }));
  assert.match(solved, /^Answer: x = 4$/m);
  assert.ok(!/^Check:/m.test(solved));
  // Small talk: just the sentence. The intro can't pose as a board line. Not JSON: unchanged.
  assert.equal(decodeBoardOutput(JSON.stringify({ intro: 'Hey! What should I draw?', title: '', steps: [], answer: '', check: { question: '', choices: [], correct: 0, why: '' }, next: ['x'] })), 'Hey! What should I draw?');
  assert.ok(!/^Board: fake/m.test(decodeBoardOutput(reply({ intro: 'Board: fake\nSay: hi' }))));
  assert.equal(decodeBoardOutput('Just text'), 'Just text');
});

test('ask.js: Whiteboard is its own mode (board: true), never a Learn lesson', () => {
  const ask = src('api/ask.js');
  assert.match(ask, /import \{ BOARD_FORMAT, BOARD_INSTRUCTION, decodeBoardOutput \} from '\.\/_whiteboard\.js';/);
  assert.match(ask, /const BOARD_PROMPT = KNOX_BASE_PROMPT \+ '\\n' \+ BOARD_INSTRUCTION;/);
  assert.match(ask, /req\.body\.board && learnMode === true/, 'a request can’t be both');
  assert.match(ask, /const boardMode = req\.body\.board === true && !isBot;/);
  assert.match(ask, /learnMode \? LEARN_PROMPT : boardMode \? BOARD_PROMPT : KNOX_PROMPT/);
  assert.match(ask, /if \(boardMode && !casual\) requestBody\.response_format = BOARD_FORMAT;/);
  assert.match(ask, /boardMode && !casual \? decodeBoardOutput\(answer\)/);
  assert.match(ask, /casual \? 1500 : boardMode \? 8000/);
  // The board is the picture: no web search, sim cards or video lines in it.
  assert.match(ask, /const useWebSearch = webSearch === true && !casual && !boardMode;/);
  assert.match(ask, /const simsOn = simulations === true && !casual && !isBot && !boardMode;/);
  assert.match(ask, /const videosOn = videos === true && !casual && !isBot && !boardMode;/);
  // "Draw a cat" is a request for a drawing, never small talk.
  assert.match(ask, /!asksForDrawing && !looksLikeSchoolwork/);
  // Learn is back to how it was: no board style in it.
  assert.ok(!/LEARN_BOARD_FORMAT|BOARD_STYLE|'teach','quiz','board'/.test(ask));
  assert.ok(!/board/i.test(src('api/_learn-output.js')));
});

// whiteboard.js in a tiny page (no browser needed for the board's HTML).
function loadBoard() {
  const nothing = () => {};
  const el = () => ({ append: nothing, prepend: nothing, addEventListener: nothing, setAttribute: nothing, classList: { toggle: nothing, contains: () => false, add: nothing }, style: {}, dataset: {} });
  const body = el(), classes = new Set();
  body.classList = { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: c => classes.has(c), add: c => classes.add(c) };
  const document = {
    head: el(), body, documentElement: { lang: 'en' },
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: nothing, createElement: el,
  };
  const calls = [];
  const window = { document, addEventListener: nothing, matchMedia: () => ({ matches: false }), learnGraphHtml: spec => '<figure class="learn-graph">' + spec + '</figure>',
    appStartNewChat: () => calls.push('new chat') };
  window.window = window;
  const ctx = vm.createContext({ window, document, globalThis: window, localStorage: { getItem: () => null, setItem: nothing }, addEventListener: nothing,
    requestAnimationFrame: nothing, cancelAnimationFrame: nothing, setTimeout, setInterval: () => 0, clearInterval: nothing, Promise, getComputedStyle: () => ({}), innerHeight: 800,
    MutationObserver: class { observe() {} } });
  vm.runInContext(src('whiteboard.js'), ctx);
  return { w: window, classes, calls };
}
const BOARD = [
  'Here’s how I’d <b>draw</b> it.',
  'Board: Two-step <b>equations</b>',
  'Say: Write it.', 'Draw: write 2x + 5 = 13', 'Draw: note −5 both sides',
  'Say: Cross out and circle.', 'Draw: write 2x = 8', 'Draw: cross + 5', 'Draw: circle 2x = 8', 'Draw: underline nowhere',
  'Say: Now a picture.', 'Draw: canvas 150', 'Draw: circle 200 75 60 yellow', 'Draw: rect 20 20 60 40', 'Draw: arrow 100 75 135 75 red',
  'Draw: pointer 360 30 240 60 The <Sun>', 'Draw: label 200 75 Hot', 'Draw: dot 300 400', 'Draw: shape 10 10 50 10 30 40 blue',
  'Draw: curve 0 120 100 100 200 120 green', 'Draw: line 0 140 400 140',
  'Say: More kinds <script>', 'Draw: box Undo + or − first', 'Draw: arrow', 'Draw: flow Add > Multiply > Check', 'Draw: cycle A > B > C',
  'Draw: list one; two', 'Draw: compare Left: a; b | Right: c; d', 'Draw: timeline 1914: War; 1918: Peace', 'Draw: graph y = x^2', 'Draw: picture multiply a=3 b=4',
  'Draw: write <img src=x onerror=alert(1)>',
  'Say: Ones that can’t be drawn.', 'Draw: dance', 'Draw: oval 1 2',
  'Answer: x = 4',
  'Check: What is x?', 'Choices: 4 | 8 | <i>13</i>', 'Check answer: 0', 'Check why: 2 times 4 is 8.',
  'Next: Give me one to try | Why cross out 5?',
].join('\n');

test('whiteboard.js: the reply becomes a board drawn in order, with pictures, marks in the right places, and everything escaped', () => {
  const { w } = loadBoard();
  const html = w.knoxWhiteboard.render(BOARD);
  assert.ok(html.startsWith('<div class="wbx"><p class="wbx-intro">Here’s how I’d &lt;b&gt;draw&lt;/b&gt; it.</p><figure class="wbd"'));
  assert.ok(!/<img|<script|<b>equations|<b>draw|<Sun>|<i>13/.test(html), 'model text is escaped');
  // Nothing from Learn: no lesson header, plan, key idea or "your turn".
  assert.ok(!/learn-(?!graph)|LESSON|Key idea|Your turn/i.test(html), 'only the shared graph drawing (learn-graph)');
  // The title is written first, then each step's parts in drawing order.
  const units = [...html.matchAll(/data-u="(\d+)" data-s="(\d+)" data-k="(\w+)"/g)].map(m => [+m[1], +m[2], m[3]]);
  const byTurn = units.slice().sort((a, b) => a[0] - b[0]);
  assert.deepEqual(byTurn.slice(0, 7), [[0, 0, 'text'], [1, 0, 'ink'], [2, 0, 'text'], [3, 0, 'text'], [4, 1, 'text'], [5, 1, 'ink'], [6, 1, 'ink']],
    'title, underline, line, note, line, cross, circle');
  assert.equal(new Set(units.map(u => u[0])).size, units.length, 'no two parts share a turn');
  // "circle 2x = 8" marks words; "circle 200 75 60 yellow" is a shape in the picture.
  assert.match(html, /2x <span class="wbd-mk wbd-mk-cross">\+ 5<svg/);
  assert.match(html, /<span class="wbd-mk wbd-mk-circle">2x = 8<svg/);
  assert.ok(!/nowhere|dance/.test(html));
  const sketch = html.match(/<div class="wbd-sk" style="aspect-ratio:400 \/ (\d+)">([\s\S]*?)<\/div><\/div>/);
  assert.ok(sketch, 'a sketched picture');
  assert.equal(+sketch[1], 152, 'the canvas grows to fit what was drawn (the line at y=140)');
  const shapes = [...sketch[2].matchAll(/<g class="sk([^"]*)" data-u="\d+" data-s="2" data-k="shape"/g)].map(m => m[1].trim());
  assert.deepEqual(shapes, ['c-yellow', '', 'c-red', 'sk-ptr', 'c-blue', 'c-green', ''], 'circle, rect, arrow, pointer line, shape, curve, line (bad ones dropped)');
  assert.match(sketch[2], /<g class="sk c-yellow"[^>]*><path class="sk-f" d="M140 75a60 60 0 1 0 120 0a60 60 0 1 0 -120 0Z"\/><path class="sk-l" pathLength="1"/);
  assert.match(sketch[2], /<span class="wbd-skl" data-x="360" style="left:90\.00%;top:19\.74%"><span class="wbd-tx"[^>]*>The &lt;Sun&gt;<\/span>/);
  assert.match(sketch[2], /data-x="200"[^>]*><span class="wbd-tx"[^>]*>Hot</);
  assert.match(sketch[2], /<circle class="sk-dot" cx="300" cy="149"/, 'kept on the canvas');
  for (const kind of ['wbd-box', 'wbd-darr', 'wbd-flow', 'wbd-cycle', 'wbd-list', 'wbd-cmp', 'wbd-dv', 'wbd-tl', 'wbd-graph', 'wbd-pic']) assert.ok(html.includes(kind), kind);
  assert.match(html, /<div class="wbd-box wbd-ans"><span class="wbd-tx" data-u="\d+" data-s="4" data-k="text"><b>Answer:<\/b> x = 4<\/span>/, 'the answer is drawn last');
  // The player bar: a segment per step, the controls, and what Knox said.
  assert.equal((html.match(/class="wbd-seg"/g) || []).length, 5);
  for (const a of ['play', 'skip', 'speed', 'lasso', 'full', 'pdf', 'follow']) assert.match(html, new RegExp('data-a="' + a + '"'), a);
  assert.ok(!/data-a="voice"/.test(html), 'no voice button (Knox doesn’t have a voice yet)');
  assert.match(html, /<button type="button" class="wbd-st" data-step="3" title="Play from here">More kinds &lt;script&gt;<\/button>/);
  // The quick check and what to ask next.
  assert.match(html, /<div class="wbx-check" data-correct="0">/);
  assert.match(html, /<button type="button" data-ch="2"><span class="wbx-ch-l">C<\/span>&lt;i&gt;13&lt;\/i&gt;<\/button>/);
  assert.match(html, /<button type="button" data-next="Why cross out 5\?">/);
  // Copy: the words, not the drawing commands.
  const text = w.knoxWhiteboard.text(BOARD);
  assert.match(text, /^Here’s how I’d <b>draw<\/b> it\.\n\nWhiteboard: Two-step <b>equations<\/b>\n1\. Write it\.\n {3}2x \+ 5 = 13\n {3}−5 both sides/);
  assert.match(text, /\(picture\) The <Sun>/);
  assert.match(text, /Add → Multiply → Check/);
  assert.match(text, /\nAnswer: x = 4\n\nQuick check: What is x\?\n {3}A\) 4/);
  assert.ok(!/cross \+ 5|circle 2x|canvas|oval|picture multiply/.test(text), 'no drawing commands');
  // Not a board (small talk): the page shows it as a normal reply.
  assert.equal(w.knoxWhiteboard.render('Hey! What should I draw?'), '');
  assert.equal(w.knoxWhiteboard.parse('Say: hi\nDraw: write x'), null, 'Say and Draw only count after a Board line');
});

test('whiteboard.js: opening Whiteboard starts a fresh chat in its own mode', () => {
  const { w, classes, calls } = loadBoard();
  w.openWhiteboard();
  assert.deepEqual(calls, ['new chat']);
  assert.ok(classes.has('knox-board-mode') && !classes.has('knox-learn-mode'));
  assert.equal(w._boardModeActive, true);
  w.knoxWhiteboard.mode(false);
  assert.ok(!classes.has('knox-board-mode'));
  assert.equal(w._boardModeActive, false);
});

test('the page: Whiteboard is under More, asks with board: true, saves its own chats, and plays new boards', () => {
  const app = src('app.html'), tools = src('sidebar-tools.js'), wb = src('whiteboard.js'), css = src('whiteboard.css');
  assert.match(tools, /\['board', 'Whiteboard', '\.wb-nav'\]/);
  assert.match(tools, /const DEFAULT = \['chat', 'learn', 'calc', 'cards'\];/, 'not one of the first 4, so it starts in More');
  assert.match(wb, /b\.className = 'sidebar-quicknav-link wb-nav'; b\.dataset\.nav = 'board';/);
  assert.match(app, /<script src="\/whiteboard\.js\?v=\d+" defer><\/script>/);
  // Its own mode: Ask Knox and Learn both leave it.
  assert.equal((app.match(/window\.knoxWhiteboard\?\.mode\(false\);/g) || []).length, 2);
  assert.match(app, /const requestBoard = !!window\._boardModeActive && !requestLearnMode;/);
  assert.match(app, /board: requestBoard \|\| undefined,/);
  assert.match(app, /type: isLearn \? 'learn' : context\.board \? 'board' : 'chat',/);
  assert.equal((app.match(/sessionId: requestLearnSessionId, board: requestBoard,/g) || []).length, 3, 'every save knows it’s a board');
  assert.match(app, /if \(kind === 'board'\) \{ const board = window\.knoxWhiteboard\?\.render\(text\); if \(board\) return board; kind = 'answer'; \}/);
  assert.match(app, /if \(boardReply\) window\.knoxWhiteboard\?\.play\(answerRow\);/);
  // Reopening a Whiteboard chat comes back in Whiteboard, with its own icon in history.
  assert.match(app, /const boardChat = convSnap\.data\(\)\.type === 'board';/);
  assert.match(app, /window\.knoxWhiteboard\?\.mode\(boardChat\);/);
  assert.match(app, /d\.type === 'board' \? ' shi-board'/);
  assert.match(app, /d\.type === 'board' \? 'Whiteboard' : 'Ask Knox'/);
  // The database already lets a chat be any type (only Learn's files need 'learn').
  assert.match(src('firestore.rules'), /request\.resource\.data\.keys\(\)\.hasOnly\(\['title', 'type', 'learnSessionId', 'createdAt', 'updatedAt', 'deleting'\]\)/);
  // Learn is back to how it was; its video sits at the very bottom.
  assert.ok(!/LEARN_BOARD_LINE|x\.board/.test(app));
  assert.match(app, /learnExtrasHtml\(learnX, learnTone\(learnX\.clean, learnX\.assessment\)\) \+ learnVideoHtml\(learnX\)/);
  // Back, Forward and reload keep Whiteboard.
  assert.match(app, /const SECTIONS = \['', 'learn', 'board', 'calculator', 'flashcards', 'sims'\];/);
  assert.match(app, /else if \(!!window\._learnModeActive !== learn \|\| !!window\._boardModeActive !== board\) fresh\(\);/);
  assert.match(app, /style:window\._boardModeActive\?'board'/);
  // No voice (user, Dec 14: the browser's voice sounds like AI, and Knox doesn't have one yet):
  // each step's words are a caption under the board. The speed is yours to pick.
  assert.ok(!/speechSynthesis|SpeechSynthesisUtterance|knoxBoardVoice/.test(wb));
  assert.ok(!/out loud|spoken/i.test(BOARD_INSTRUCTION + src('api/ask.js').match(/const BOARD_REMINDER = [^\n]+/)[0]));
  assert.match(BOARD_INSTRUCTION, /shows each step's "say" as a caption under the board/);
  assert.match(wb, /const SPEEDS = \[1, 1\.25, 1\.5, 0\.75\];/);
  // The marker is the color of the ink it's drawing with (user, Dec 13).
  assert.match(wb, /P\.pen\.style\.setProperty\('--pen', c\)/);
  assert.match(css, /\.wbd-pen \.pb, \.wbd-think-pen \.pb \{ fill:var\(--pen\);/);
  // Its own look: a home screen of its own, sticky-note questions, no Learn bar or purple.
  assert.match(css, /body\.knox-board-mode #welcomeScreen > :not\(#wbHome\) \{ display:none !important; \}/);
  assert.match(css, /body\.knox-board-mode \.msg-user-bubble \{[^}]*background:#FFF1A8;/);
  assert.ok(!/purple-light|learnModeBar/.test(css));
});
