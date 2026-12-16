// Whiteboard (January 2027, website): its own mode. Knox explains or solves anything by
// drawing on a whiteboard, live, talking in one speech bubble under the board. The server (api/_whiteboard.js, api/ask.js),
// the page's board and player (whiteboard.js) and its wiring (app.html, sidebar-tools.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { BOARD_FORMAT, BOARD_COMMANDS, BOARD_INSTRUCTION, BOARD_PICS, WANTED_PICS, boardWish, decodeBoardOutput } from '../api/_whiteboard.js';

const src = f => readFileSync(f, 'utf8');
const reply = over => JSON.stringify({
  intro: 'Let me draw it for you.', title: 'Plant cells',
  steps: [
    { say: 'First, the cell wall.', draw: ['canvas 260', 'oval 200 130 150 105 green', 'pointer 30 40 70 70 Cell wall'] },
    { say: 'Say: Then the nucleus.', draw: ['Draw: circle 200 125 38 purple', 'label 200 125 Nucleus', 'run rm -rf /', 'write 6CO2 + 6H2O → sugar'] },
    { say: '', draw: [] },
  ],
  answer: '', check: { question: 'Which part makes food?', choices: ['Cell wall', 'Chloroplast | stem', 'Nucleus'], correct: 1, why: 'It holds chlorophyll.', step: 2 },
  next: ['Draw an animal cell', 'Quiz me'], ...over,
});

test('the server: Whiteboard has its own strict reply, saved as Board / Say / Draw lines', () => {
  const schema = BOARD_FORMAT.json_schema.schema;
  assert.ok(BOARD_FORMAT.json_schema.strict && schema.additionalProperties === false);
  assert.deepEqual(schema.required, ['intro', 'title', 'steps', 'answer', 'check', 'sim', 'wish', 'next']);
  assert.ok(!schema.properties.goals && !schema.properties.part, 'no lesson plan or progress: it isn’t Learn');
  assert.deepEqual(schema.properties.check.required, ['question', 'choices', 'correct', 'why', 'step'], '"think first": the step it’s asked before');
  for (const k of ['write', 'circle', 'flow', 'graph', 'picture', 'canvas', 'oval', 'pointer', 'curve', 'label']) assert.ok(BOARD_COMMANDS.includes(k), k);
  assert.match(BOARD_INSTRUCTION, /canvas <height>/);
  assert.match(BOARD_INSTRUCTION, /pointer x y tx ty <text>/);

  const lines = decodeBoardOutput(reply({})).split('\n');
  assert.deepEqual(lines, [
    'Let me draw it for you.', 'Board: Plant cells',
    'Say: First, the cell wall.', 'Draw: canvas 260', 'Draw: oval 200 130 150 105 green', 'Draw: pointer 30 40 70 70 Cell wall',
    'Say: Then the nucleus.', 'Draw: circle 200 125 38 purple', 'Draw: label 200 125 Nucleus', 'Draw: write 6CO2 + 6H2O → sugar',
    'Check: Which part makes food?', 'Choices: Cell wall | Chloroplast / stem | Nucleus', 'Check answer: 1', 'Check why: It holds chlorophyll.', 'Check step: 2',
    'Next: Draw an animal cell | Quiz me',
  ]);
  // "Think first" can only come before a later step that's really there (the empty third step isn't).
  for (const step of [0, 1, 3, 9]) assert.ok(!/^Check step:/m.test(decodeBoardOutput(reply({ check: { question: 'Q?', choices: ['a', 'b'], correct: 0, why: '', step } }))), String(step));
  // A solved problem gets its answer; a check whose answer isn't one of the choices is dropped.
  const solved = decodeBoardOutput(reply({ answer: 'x = 4', check: { question: 'Q?', choices: ['a', 'b'], correct: 5, why: '' } }));
  assert.match(solved, /^Answer: x = 4$/m);
  assert.ok(!/^Check:/m.test(solved));
  // Small talk: just the sentence. The intro can't pose as a board line. Not JSON: unchanged.
  assert.equal(decodeBoardOutput(JSON.stringify({ intro: 'Hey! What should I draw?', title: '', steps: [], answer: '', check: { question: '', choices: [], correct: 0, why: '', step: 0 }, next: ['x'] })), 'Hey! What should I draw?');
  assert.ok(!/^Board: fake/m.test(decodeBoardOutput(reply({ intro: 'Board: fake\nSay: hi' }))));
  assert.ok(!/^Check step: fake/m.test(decodeBoardOutput(reply({ intro: 'Check step: fake' }))));
  assert.equal(decodeBoardOutput('Just text'), 'Just text');
});

test('ask.js: Whiteboard is its own mode (board: true), never a Learn lesson', () => {
  const ask = src('api/ask.js');
  assert.match(ask, /import \{ BOARD_FORMAT, BOARD_INSTRUCTION, decodeBoardOutput, boardWish \} from '\.\/_whiteboard\.js';/);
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
  assert.match(ask, /!asksForDrawing && !lessonTap && !looksLikeSchoolwork/);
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
  vm.runInContext(src('whiteboard-pics.js'), ctx);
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
  assert.ok(html.startsWith('<div class="wbx"><p class="wbx-intro">Here’s how I’d &lt;b&gt;draw&lt;/b&gt; it.</p><button type="button" class="wbx-fold" aria-expanded="false">'));
  assert.match(html, /<span class="wbx-fold-o">Open<\/span><\/button><figure class="wbd"/);
  assert.ok(!/<img(?! class="wbd-av")|<script|<b>equations|<b>draw|<Sun>|<i>13/.test(html), 'model text is escaped');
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
  const sketch = html.match(/<div class="wbd-sk" style="aspect-ratio:400 \/ (\d+);--skr:([\d.]+);width:min\(100%, 600px, calc\(46vh \/ var\(--kz, 1\) \* var\(--skr\)\)\)">([\s\S]*?)<\/div><\/div>/);
  assert.ok(sketch, 'a sketched picture, sized so it and Knox’s bubble fit on one screen');
  assert.equal(+sketch[1], 152, 'the canvas grows to fit what was drawn (the line at y=140)');
  assert.equal(sketch[2], (400 / 152).toFixed(3));
  sketch[2] = sketch[3];
  const shapes = [...sketch[2].matchAll(/<g class="sk([^"]*)" data-u="\d+" data-s="2" data-k="shape"/g)].map(m => m[1].trim());
  assert.deepEqual(shapes, ['c-yellow', '', 'c-red', 'sk-ptr', 'c-blue', 'c-green', ''], 'circle, rect, arrow, pointer line, shape, curve, line (bad ones dropped)');
  assert.match(sketch[2], /<g class="sk c-yellow"[^>]*><path class="sk-f" d="M140 75a60 60 0 1 0 120 0a60 60 0 1 0 -120 0Z"\/><path class="sk-l" pathLength="1"/);
  // Labels wear the color of the part they name, and run away from what they point at.
  assert.match(sketch[2], /<span class="wbd-skl al-s" data-x="360" style="left:90\.00%;top:19\.74%"><span class="wbd-tx c-yellow"[^>]*>The &lt;Sun&gt;<\/span>/);
  assert.match(sketch[2], /<span class="wbd-skl al-c" data-x="200"[^>]*><span class="wbd-tx c-yellow"[^>]*>Hot</);
  assert.match(sketch[2], /<circle class="sk-dot" cx="300" cy="149"/, 'kept on the canvas');
  for (const kind of ['wbd-box', 'wbd-darr', 'wbd-flow', 'wbd-cycle', 'wbd-list', 'wbd-cmp', 'wbd-dv', 'wbd-tl', 'wbd-graph', 'wbd-pic']) assert.ok(html.includes(kind), kind);
  assert.match(html, /<div class="wbd-box wbd-ans"><span class="wbd-tx" data-u="\d+" data-s="4" data-k="text"><b>Answer:<\/b> x = 4<\/span>/, 'the answer is drawn last');
  // Knox talks in ONE bubble docked under the board (user, Dec 14: the bubbles piled up and the
  // board got too tall): a page per step, Next always in the same spot, ‹ › to go back after.
  const said = [...html.matchAll(/data-say="(\d+)"/g)].map(m => +m[1]);
  assert.deepEqual(said, [0, 1, 2, 3, 4], 'one page per step, in order');
  const at = re => html.search(re);
  assert.ok(at(/wbd-ans/) < at(/class="wbd-dock"/) && at(/class="wbd-dock"/) < at(/data-say="0"/), 'all of them under the board, not between its parts');
  assert.ok(at(/data-say="4"/) < at(/class="wbd-bar"/), 'right above the controls');
  assert.equal((html.match(/class="wbd-talk"/g) || []).length, 1, 'one bubble');
  assert.match(html, /<p class="wbd-pg" data-say="3">More kinds &lt;script&gt;<\/p><p class="wbd-pg on" data-say="4">/, 'the last thing he said shows on a finished board');
  assert.equal((html.match(/class="wbd-go"/g) || []).length, 1, 'one Next');
  assert.match(html, /data-a="prev"[^>]*>[\s\S]*?data-a="fwd"[^>]*disabled>/);
  // The player bar: a segment per step, Auto, and the controls. No speed, no caption, no voice.
  assert.equal((html.match(/class="wbd-seg"/g) || []).length, 5);
  for (const a of ['play', 'auto', 'skip', 'lasso', 'full', 'pdf', 'follow']) assert.match(html, new RegExp('data-a="' + a + '"'), a);
  assert.ok(!/data-a="voice"|wbd-cap|wbd-st\b|wbd-said/.test(html), 'no voice, caption or "What Knox said" list (that\'s only in the PDF)');
  assert.match(html, /data-a="speed"/, 'speed is back (user, Dec 15: "1x 1.5x 2x")');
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
  assert.ok(!/wbd-q\b/.test(html), 'a check without a step stays the quick check at the end');
  // Not a board (small talk): the page shows it as a normal reply.
  assert.equal(w.knoxWhiteboard.render('Hey! What should I draw?'), '');
  assert.equal(w.knoxWhiteboard.parse('Say: hi\nDraw: write x'), null, 'Say and Draw only count after a Board line');
});

const CELL = [
  'Let’s draw a plant cell.', 'Board: Plant cells',
  'Say: This green outline is the cell wall, and it keeps the cell stiff.', 'Draw: canvas 260', 'Draw: oval 200 130 150 105 green', 'Draw: pointer 30 40 70 70 Cell wall',
  'Say: The nucleus is the boss: it holds the instructions.', 'Draw: circle 200 125 38 purple', 'Draw: pointer 360 60 215 120 Nucleus',
  'Say: Chloroplasts make food from sunlight.', 'Draw: oval 120 175 26 14 green', 'Draw: pointer 130 180 120 175 Chloroplast',
  'Check: Which part do you think makes the food?', 'Choices: Nucleus | Chloroplast', 'Check answer: 1', 'Check why: They hold chlorophyll.', 'Check step: 3',
  'Next: Draw an animal cell',
].join('\n');

test('whiteboard.js: one picture built over the steps, Knox’s bubble under it, color-matched words, and "Think first"', () => {
  const { w } = loadBoard();
  const html = w.knoxWhiteboard.render(CELL);
  // One picture across three steps, and Knox's bubble under it.
  assert.equal((html.match(/class="wbd-skrow"/g) || []).length, 1);
  const pic = html.indexOf('class="wbd-skrow"');
  assert.ok([0, 1, 2].every(s => html.indexOf('data-say="' + s + '"') > pic));
  // Words in his bubble wear the color of the part they name (plural too), and point at its label.
  const ref = name => html.match(new RegExp('data-u="(\\d+)" data-s="\\d" data-k="text">' + name + '<'))[1];
  assert.match(html, new RegExp('<b class="wbd-kw c-green" data-ref="' + ref('Cell wall') + '">cell wall</b>'));
  assert.match(html, new RegExp('<b class="wbd-kw c-purple" data-ref="' + ref('Nucleus') + '">nucleus</b>'));
  assert.match(html, /<b class="wbd-kw c-green" data-ref="\d+">Chloroplasts<\/b> make food/);
  // A label Knox put on top of the part it names moves out beside it.
  assert.match(html, /<span class="wbd-skl al-s" data-x="158"[^>]*><span class="wbd-tx c-green"[^>]*>Chloroplast</, 'out to the right of the chloroplast (94–146), not on top of it');
  assert.match(html, /<span class="wbd-skl al-e" data-x="30"[^>]*>/, 'a label left of its part ends at its point');
  // "Think first": a page of his bubble between step 2 and step 3, not a quick check at the end.
  assert.match(html, /<div class="wbd-pg wbd-q" data-think="2" data-correct="1">/);
  assert.ok(html.indexOf('data-say="1"') < html.indexOf('data-think="2"') && html.indexOf('data-think="2"') < html.indexOf('data-say="2"'));
  assert.match(html, /Think first<\/span><p>Which part do you think makes the food\?<\/p><div class="wbd-q-ch"><button type="button" data-ch="0">Nucleus<\/button><button type="button" data-ch="1">Chloroplast<\/button>/);
  assert.match(html, /data-a="showme">Just show me<\/button><\/div><p class="wbd-pg on" data-say="2">/);
  assert.match(src('whiteboard.js'), /if \(P\.go\) P\.go\.disabled = think && !canGo\(P\);/, 'Next once you’ve answered');
  assert.ok(!/wbx-check/.test(html));
  const text = w.knoxWhiteboard.text(CELL);
  assert.match(text, /\n2\. The nucleus[^\n]*\n {3}\(picture\) Nucleus\n {3}Think first: Which part do you think makes the food\? \(Nucleus \/ Chloroplast\)\n3\. Chloroplasts/);
  assert.ok(!/Quick check/.test(text));
  // "Check step" outside the board's steps: back to a quick check at the end.
  for (const n of [1, 4]) {
    const b = w.knoxWhiteboard.parse(CELL.replace('Check step: 3', 'Check step: ' + n));
    assert.equal(b.check.at, -1, String(n));
  }
});

const HEART = [
  'Let’s follow the blood.', 'Board: How the heart works',
  'Say: Blood from the body comes into the right atrium first.', 'Draw: diagram the heart', 'Draw: part Right atrium', 'Draw: part from the body',
  'Say: Then the right ventricles push it to the lungs.', 'Draw: part right ventricles', 'Draw: part Right atrium', 'Draw: part a spaceship',
  'Say: Done.', 'Draw: diagram heart', 'Draw: part Aorta',
].join('\n');

test('whiteboard.js: real pictures (user, Dec 15: "it always shapes"): drawn from the library, parts drawn and labeled when Knox names them', () => {
  const { w } = loadBoard();
  const html = w.knoxWhiteboard.render(HEART);
  // One real picture (asking for it twice doesn't draw it twice), no sketch.
  assert.equal((html.match(/class="wbd-sk wbd-dg" data-pic="heart"/g) || []).length, 1);
  assert.ok(!/wbd-skv"[^>]*>(?!<g transform)/.test(html), 'scaled into the middle of the board');
  const part = n => { const i = w.KnoxPics.heart.parts.findIndex(p => p.n === n); return html.match(new RegExp('<g class="sk[^"]*"( data-u="\\d+" data-s="\\d+" data-k="\\w+"[^>]*)>', 'g'))[i]; };
  // Parts nobody names come with the picture (step 1); a part is drawn in the step that names it,
  // and lights up again when it's named later.
  assert.match(part('Heart muscle'), /data-s="0"/);
  assert.match(part('Left ventricle'), /data-s="0"/);
  assert.match(part('Right atrium'), /data-s="0"[^>]*data-lit="1"/);
  assert.match(part('Right ventricle'), /data-s="1"/, '"right ventricles" is the Right ventricle');
  assert.match(part('Aorta'), /data-s="2"/, 'asking for the heart again keeps drawing on the same one');
  // Labels only for what he named, in their part's color; unknown parts are skipped.
  const labels = [...html.matchAll(/<span class="wbd-skl al-(\w)"[^>]*><span class="wbd-tx c-(\w+)" data-u="\d+" data-s="(\d)" data-k="text">([^<]+)</g)].map(m => [m[4], m[2], +m[3], m[1]]);
  assert.deepEqual(labels.sort(), [['Aorta', 'red', 2, 's'], ['From the body', 'blue', 0, 'e'], ['Right atrium', 'blue', 0, 'e'], ['Right ventricle', 'blue', 1, 'e']]);
  assert.ok(!/spaceship/i.test(html.replace(/<div class="wbd-dock">[\s\S]*$/, '')));
  // His words color like the part they name, each part on its own ("pulmonary artery to the lungs"
  // is two parts; "light-sensing" isn't the Light).
  assert.match(html, /into the <b class="wbd-kw c-blue" data-ref="\d+">right atrium<\/b> first/);
  const two = w.knoxWhiteboard.render('Board: H\nSay: Up the pulmonary artery to the lungs.\nDraw: diagram heart\nDraw: part Pulmonary artery\nDraw: part To the lungs');
  assert.match(two, /<b class="wbd-kw c-blue" data-ref="\d+">pulmonary artery<\/b> <b class="wbd-kw c-blue" data-ref="\d+">to the lungs<\/b>/);
  const eye = w.knoxWhiteboard.render('Board: E\nSay: No light-sensing cells, but light gets in.\nDraw: diagram eye\nDraw: part Light');
  assert.match(eye, /No light-sensing cells, but <b class="wbd-kw c-yellow" data-ref="\d+">light<\/b> gets in/);
  // Copy and Save name the picture and its parts.
  const text = w.knoxWhiteboard.text(HEART);
  assert.match(text, /\(picture\) The heart\n {3}\(picture\) Right atrium/);
  // An unknown picture draws nothing, and its parts are skipped.
  const none = w.knoxWhiteboard.render('Board: X\nSay: Hi\nDraw: diagram spaceship\nDraw: part Engine\nDraw: write E = mc^2');
  assert.ok(!/wbd-dg|Engine/.test(none.replace(/<div class="wbd-dock">[\s\S]*$/, '')) && /E = mc²/.test(none));
});

test('whiteboard.js: the result is boxed once, "Think first" comes before its answer is on the board, and sketches lose their empty top', () => {
  const { w } = loadBoard();
  // The AI often boxes the result and also sends it as the answer: one Answer box, where he boxed it.
  for (const [box, answer] of [['x = 5', 'x = 5'], ['20 cm^2', '20 cm²'], ['A = 20 cm^2', '20 cm²']]) {
    const html = w.knoxWhiteboard.render('Board: Solve\nSay: One\nDraw: write 3x = 15\nSay: Two\nDraw: box ' + box + '\nDraw: write check\nAnswer: ' + answer);
    assert.equal((html.match(/class="wbd-box[ "]/g) || []).length, 1, box);
    assert.match(html, /<div class="wbd-box wbd-ans"><span class="wbd-tx" data-u="\d+" data-s="1" data-k="text"><b>Answer:<\/b> /);
    assert.ok(html.indexOf('wbd-ans') < html.indexOf('>check<'), 'in its place, before what comes after it');
  }
  const pw = w.knoxWhiteboard.render('Board: P\nSay: S\nDraw: write A = 20 cm^2\nDraw: write (x+1)^2 = x^2 + 2x + 1\nDraw: write 2^10 = 1024\nDraw: graph y = x^2');
  assert.match(pw, />A = 20 cm²</); assert.match(pw, />\(x\+1\)² = x² \+ 2x \+ 1</); assert.match(pw, />2\^10 = 1024</, 'other powers stay as written');
  assert.match(pw, /<figure class="learn-graph">y = x\^2<\/figure>/, 'graphs keep the ^');
  const other = w.knoxWhiteboard.render('Board: Solve\nSay: One\nDraw: box Area = base × height ÷ 2\nAnswer: 20 cm²');
  assert.equal((other.match(/class="wbd-box[ "]/g) || []).length, 2, 'a boxed rule stays, and the answer gets its own box');
  // The volcano board asked "what bursts out?" after the lava and ash were already labeled.
  const volcano = ['Board: How volcanoes erupt', 'Say: One', 'Draw: diagram volcano', 'Draw: part Magma chamber', 'Say: Two', 'Draw: part Main vent',
    'Say: Three', 'Draw: part Lava', 'Draw: part Ash cloud', 'Say: Four', 'Draw: part Layers of ash and lava',
    'Check: What can burst out?', 'Choices: Only water | Lava, gases, and ash', 'Check answer: 1', 'Check why: Gas pushes it out.', 'Check step: 4'].join('\n');
  const pages = h => [...h.matchAll(/class="wbd-pg[^"]*" data-(say|think)/g)].map(m => m[1]);
  assert.deepEqual(pages(w.knoxWhiteboard.render(volcano)), ['say', 'say', 'think', 'say', 'say'], 'asked before step 3, where the lava and ash appear');
  assert.deepEqual(pages(w.knoxWhiteboard.render(volcano.replace('Check step: 4', 'Check step: 3'))), ['say', 'say', 'think', 'say', 'say'], 'already right: stays');
  // Parts labeled from the start are the setting, not the answer (the real mitosis board).
  const mitosis = ['Board: Mitosis', 'Say: One', 'Draw: diagram mitosis', 'Draw: part Chromosomes', 'Draw: part Prophase', 'Say: Two', 'Draw: part Metaphase',
    'Say: Three', 'Draw: part Spindle fibers', 'Say: Four', 'Draw: part Anaphase',
    'Check: What happens during anaphase?', 'Choices: They line up | Chromosome copies move to opposite ends', 'Check answer: 1', 'Check step: 4'].join('\n');
  assert.deepEqual(pages(w.knoxWhiteboard.render(mitosis)), ['say', 'say', 'say', 'think', 'say']);
  // A triangle drawn low on a 240 canvas: the blank top is cut off.
  const tri = w.knoxWhiteboard.render('Board: T\nSay: S\nDraw: canvas 240\nDraw: shape 90 190 310 190 190 70 blue\nDraw: label 200 210 base = 8 cm');
  const vb = tri.match(/class="wbd-skv" viewBox="0 (\d+) 400 (\d+)"/);
  assert.ok(vb && +vb[1] >= 50 && +vb[1] + +vb[2] === 240, 'viewBox starts near the drawing: ' + (vb && vb[0]));
  assert.match(tri, /aspect-ratio:400 \/ \d+;--skr:/);
  const full = w.knoxWhiteboard.render('Board: T\nSay: S\nDraw: canvas 240\nDraw: circle 200 40 30 red\nDraw: circle 200 190 30 blue');
  assert.match(full, /viewBox="0 0 400 240"/, 'nothing to cut');
});

test('whiteboard.js: code keeps its indentation and its ** and ^, and a written result boxed again is boxed once', () => {
  const { w } = loadBoard();
  const html = w.knoxWhiteboard.render(['Board: Loops', 'Say: One', 'Draw: code for n in range(3):', 'Draw: code print(n ** 2)', 'Draw: code print("done")',
    'Draw: code if x:', 'Draw: code         y = x ^ 1', 'Draw: underline range(3)', 'Draw: note runs 3 times', 'Say: Two', 'Draw: write Output: 0, 1, 4', 'Draw: box Output: 0, 1, 4'].join('\n'));
  const lines = [...html.matchAll(/<div class="wbd-line code"><span class="wbd-w"[^>]*>([\s\S]*?)<\/span>(?:<span class="wbd-note|<\/div>)/g)].map(m => m[1].replace(/<span class="wbd-mk[^>]*>([^<]*)<svg[\s\S]*?<\/svg><\/span>/g, '$1'));
  assert.deepEqual(lines, ['for n in range(3):', '    print(n ** 2)', 'print(&quot;done&quot;)', 'if x:', '        y = x ^ 1'], 'a line after ":" is indented even when he forgets; ** and ^ stay');
  assert.match(html, /wbd-mk-underline">range\(3\)/);
  assert.match(html, /class="wbd-note"[^>]*>runs 3 times/);
  assert.equal((html.match(/Output: 0, 1, 4/g) || []).length, 1, 'boxed once');
  assert.match(html, /<div class="wbd-box"><span class="wbd-tx" data-u="\d+" data-s="1" data-k="text">Output: 0, 1, 4/);
  assert.match(w.knoxWhiteboard.text(['Board: L', 'Say: S', 'Draw: code for n in range(3):'].join('\n')), /for n in range\(3\):/);
  // The server keeps the spaces in front of a line of code (it squeezes them everywhere else).
  const out = decodeBoardOutput(JSON.stringify({ intro: '', title: 'L', steps: [{ say: 'S', draw: ['code for n in range(3):', 'code     print(n)', 'write a   b'] }], answer: '', check: { question: '', choices: [], correct: 0, why: '', step: 0 }, next: [] }));
  assert.match(out, /Draw: code for n in range\(3\):\nDraw: code     print\(n\)\nDraw: write a b/);
  assert.match(BOARD_INSTRUCTION, /code <one line of code> — code, in a code font\. Keep its real indentation/);
  assert.match(BOARD_INSTRUCTION, /Each timeline date is exact and different/);
  assert.match(BOARD_INSTRUCTION, /English, writing: write the example itself on the board/);
  assert.match(BOARD_INSTRUCTION, /Anything that repeats \(a loop\) is a cycle, not a flow/);
  assert.ok(!/a pulley, a magnet/.test(BOARD_INSTRUCTION), 'the magnet is a real picture now');
});

test('whiteboard.js: a lesson that keeps going shows its part, Keep going (free) or Lesson complete, a sim to try, and folds when a newer board comes', () => {
  const { w } = loadBoard();
  const base = ['Board: The heart', 'Say: One', 'Draw: diagram heart', 'Draw: part Aorta', 'Sim: seasons | tilt=23.5', 'Next: What the valves do | Quiz me on the heart'];
  const part2 = w.knoxWhiteboard.render([...base, 'Lesson: 2/5'].join('\n'));
  assert.match(part2, /<div class="wbx wbx-lesson">/);
  assert.match(part2, /<div class="wbx-part"><span class="wbx-dots" aria-hidden="true"><i class="on"><\/i><i class="on"><\/i><i><\/i><i><\/i><i><\/i><\/span>Part 2 of 5<\/div>/);
  assert.match(part2, /<div class="wbx-more" data-tap="free">/);
  assert.match(part2, /<b>Keep going<\/b><span class="wbx-more-n">[\s\S]*?Part 3 of 5<\/span>/);
  assert.match(part2, /data-next="What the valves do"/);
  assert.match(part2, /Free: it’s part of this lesson\. Or ask your own question below\./);
  assert.match(part2, /<div class="wbx-sim"><div class="knox-sim" data-sim="seasons \| tilt=23\.5"><\/div><\/div>/);
  assert.match(part2, /<button type="button" class="wbx-fold" aria-expanded="false">[\s\S]*?<b>Part 2<\/b> The heart<\/span><span class="wbx-fold-o">Open<\/span>/);
  const done = w.knoxWhiteboard.render([...base, 'Lesson: 5/5'].join('\n'));
  assert.match(done, /<div class="wbx-more done" data-tap="new">/); assert.match(done, /Lesson complete!/); assert.match(done, /5 of 5 parts/);
  assert.match(done, /Each one starts a new lesson, which counts like any question\./);
  const side = w.knoxWhiteboard.render([...base, 'Lesson: 2/5 + #6f1c2b8e-3d4a-4b5c-8d9e-0a1b2c3d4e5f'].join('\n'));
  assert.ok(!/class="wbx-part"/.test(side), 'a typed question mid-lesson isn\'t a part');
  assert.match(side, /data-tap="free"[\s\S]*Part 3 of 5/, 'its next steps still continue the lesson');
  const guest = w.knoxWhiteboard.render(base.join('\n'));
  assert.ok(!/wbx-more|wbx-part|wbx-lesson/.test(guest)); assert.match(guest, /<div class="wbx-next"><button type="button" data-next="What the valves do">/);
  assert.ok(!/Lesson|Sim:/.test(w.knoxWhiteboard.text([...base, 'Lesson: 2/5'].join('\n'))), 'Copy leaves the markers out');
  const js = src('whiteboard.js'), css = src('whiteboard.css'), app = src('app.html');
  assert.match(js, /window\._boardLessonTap = nx\.closest\('\.wbx-more'\)\?\.dataset\.tap \|\| null;/);
  assert.match(js, /window\._boardLessonId = window\.crypto\?\.randomUUID\?\.\(\) \|\| null;/);
  assert.match(css, /\.wbx-old:not\(\.wbx-open\) > :is\(\.wbd, \.wbx-check, \.wbx-sim, \.wbx-part\) \{ display:none; \}/);
  assert.match(app, /boardLessonId: requestBoardLessonId \|\| undefined, lessonTap: lessonTap \|\| undefined, renewLesson: renewLesson \|\| undefined,/);
  assert.ok(!/boardLessonId: context/.test(app), 'the chat itself can\'t hold more fields (firestore.rules)');
  assert.match(app, /window\._boardLessonId = boardChat \? \(snaps\.docs\.map\(s => \/\^Lesson: \\d\.\*#\(\[0-9a-f-\]\{36\}\)\\s\*\$\/m\.exec/);
  const rules = src('firestore.rules'); assert.ok(!/boardLessons/.test(rules) && !/=\*\*/.test(rules), 'lesson records stay server-only (no rule lets the browser write them)');
  assert.match(app, /data\.boardLessonExpired/);
  assert.match(app, /if \(lessonTap && input\?\.value === q\) \{ input\.value = '';/, 'a tapped step that ran out doesn\'t leave its text in the box');
  // The server keeps only real sims.
  const dec = v => decodeBoardOutput(JSON.stringify({ intro: '', title: 'T', steps: [{ say: 'S', draw: ['write x'] }], answer: '', check: { question: '', choices: [], correct: 0, why: '', step: 0 }, sim: v, next: [] }));
  assert.match(dec('wave | wavelength=2'), /^Sim: wave \| wavelength=2$/m);
  assert.ok(!/Sim:/.test(dec('spaceship | x=1')) && !/Sim:/.test(dec('')));
  assert.ok('sim' in BOARD_FORMAT.json_schema.schema.properties && BOARD_FORMAT.json_schema.schema.required.includes('sim'));
});

test('whiteboard.js: a flow drawn again a step later grows the one on the board instead of a copy under it', () => {
  const { w } = loadBoard();
  const html = w.knoxWhiteboard.render([
    'Board: How bees make honey',
    'Say: One', 'Draw: flow Flower nectar > Honey stomach',
    'Say: Two', 'Draw: flow Flower nectar > Honey stomach > Nectar + enzymes',
    'Say: Three', 'Draw: flow Flower nectar > Honey stomach > Nectar + enzymes',
    'Say: Four', 'Draw: flow Nectar + enzymes > Fanning > Thick honey',
    'Say: Five', 'Draw: flow Thick honey > Beeswax cap',
    'Say: Six', 'Draw: flow Wax > Comb',
  ].join('\n'));
  const flows = html.split('<div class="wbd-flow">').slice(1);
  assert.equal(flows.length, 2, 'one honey flow, plus the new one that doesn\'t carry on from it');
  const boxes = [...flows[0].matchAll(/<span class="wbd-tx" data-u="\d+" data-s="(\d)" data-k="text"(?: data-lit="([\d,]+)")?>([^<]+)</g)].map(m => [m[3], +m[1], m[2] || '']);
  assert.deepEqual(boxes, [['Flower nectar', 0, '2'], ['Honey stomach', 0, '1,2'], ['Nectar + enzymes', 1, '2,3'], ['Fanning', 3, ''], ['Thick honey', 3, '4'], ['Beeswax cap', 4, '']]);
  // Each new box's arrow comes with it.
  assert.deepEqual([...flows[0].matchAll(/wbd-rarr"[^>]*data-s="(\d)"/g)].map(m => +m[1]), [0, 1, 3, 3, 4]);
  assert.match(BOARD_INSTRUCTION, /draw the flow once and grow it/);
  // A whole process grown a step at a time keeps its last box (7 of them here).
  const long = w.knoxWhiteboard.render('Board: Honey\nSay: 1\nDraw: flow Nectar > Honey stomach > Hive\nSay: 2\nDraw: flow Hive > Enzymes added > Honeycomb cells\nSay: 3\nDraw: flow Honeycomb cells > Water evaporates > Thick honey\nSay: 4\nDraw: flow Thick honey > Beeswax cap');
  assert.equal((long.match(/class="wbd-fbox"/g) || []).length, 8);
  assert.match(long, /data-s="3" data-k="text">Beeswax cap</);
});

test('whiteboard-pics.js: every picture draws, its paths are plain, and the AI gets the same names', () => {
  const { w } = loadBoard();
  const P = w.KnoxPics;
  assert.ok(Object.keys(P).length >= 20, 'about 20 real pictures');
  const plain = t => t.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  for (const [key, pic] of Object.entries(P)) {
    const names = new Set();
    for (const pt of pic.parts) {
      for (const d of [pt.d, pt.l]) if (d) assert.match(d, /^M[MLCZ0-9 .\-]*$/, key + ': ' + pt.n + ' (absolute M L C Z only, so the board can size it)');
      assert.ok(pt.n.length <= 24, pt.n);
      assert.ok(!names.has(plain(pt.n)), key + ': ' + pt.n + ' twice'); names.add(plain(pt.n));
      if (pt.t) assert.ok(pt.t.length === 2 && pt.t.every(Number.isFinite), key + ': ' + pt.n);
    }
    // Name every part (a few per step, like the AI): it draws, with a label for each named part.
    const lines = ['Board: ' + pic.name, 'Say: One', 'Draw: diagram ' + key];
    pic.parts.forEach((pt, i) => { if (i % 8 === 7) lines.push('Say: More'); lines.push('Draw: part ' + pt.n); });
    const html = w.knoxWhiteboard.render(lines.join('\n'));
    assert.match(html, new RegExp('data-pic="' + key + '"'), key);
    assert.equal((html.match(/class="wbd-skl /g) || []).length, pic.parts.filter(pt => pt.t).length, key + ' labels');
    assert.ok(!/NaN|undefined/.test(html), key);
  }
  // The server's list for the AI = the pictures and their labeled parts.
  const seen = new Set();
  for (const [name, parts] of Object.entries(BOARD_PICS)) {
    const html = w.knoxWhiteboard.render('Board: T\nSay: S\nDraw: diagram ' + name);
    const key = (html.match(/data-pic="(\w+)"/) || [])[1];
    assert.ok(key, name + ' is a picture');
    seen.add(key);
    assert.deepEqual(parts, [...P[key].parts.filter(pt => pt.t).map(pt => pt.n)], name);
  }
  assert.deepEqual([...seen].sort(), Object.keys(P).sort(), 'every picture is offered to the AI');
  // Tap a labeled part on a finished board: one line about it (Dec 15).
  for (const [key, pic] of Object.entries(P)) for (const pt of pic.parts) if (pt.t) assert.ok(pt.f && pt.f.length <= 110, key + ': ' + pt.n + ' has a short fact');
  const tap = w.knoxWhiteboard.render('Board: H\nSay: S\nDraw: diagram heart\nDraw: part Left ventricle');
  assert.match(tap, /<span class="wbd-skl al-\w" data-x="[\d.]+" data-fact="Pumps blood to the whole body, so it has the thickest, strongest wall\."/);
  assert.match(src('whiteboard.js'), /if \(fact\) \{ \/\/ a part of a real picture: what it is, then ask more/);
  assert.match(src('whiteboard.css'), /\.wbd-pop-fact \{/);
  assert.ok(BOARD_COMMANDS.includes('diagram') && BOARD_COMMANDS.includes('part'));
  assert.match(BOARD_INSTRUCTION, /diagram <name>[\s\S]*part <part name>[\s\S]*\n {2}heart: Vena cava, Pulmonary veins/);
  assert.match(BOARD_INSTRUCTION, /Don't sketch it \(sketches of real things look wrong\)/);
  assert.match(BOARD_INSTRUCTION, /The picture is the whole board: draw only diagram and part/);
  assert.match(BOARD_INSTRUCTION, /A follow-up about a picture you already drew [^\n]*draw that picture again \(diagram heart\) and name only the parts you're talking about now/);
  assert.equal(decodeBoardOutput(JSON.stringify({ intro: '', title: 'H', steps: [{ say: 'Look.', draw: ['diagram heart', 'part Aorta'] }], answer: '', check: { question: '', choices: [], correct: 0, why: '', step: 0 }, next: [] })),
    'Board: H\nSay: Look.\nDraw: diagram heart\nDraw: part Aorta');
  // The page loads the pictures before the board.
  assert.match(src('app.html'), /<script src="\/whiteboard-pics\.js\?v=\d+" defer><\/script>\n<script src="\/whiteboard\.js\?v=\d+" defer><\/script>/);
});

test('pictures students needed: a fixed list of topics Knox can wish for, none of them a picture we already have', () => {
  const schema = BOARD_FORMAT.json_schema.schema;
  assert.deepEqual(schema.properties.wish.enum, ['none', ...WANTED_PICS], 'Knox can only pick from the list');
  assert.ok(WANTED_PICS.length >= 90 && WANTED_PICS.length <= 120, 'about 100: ' + WANTED_PICS.length);
  assert.equal(new Set(WANTED_PICS.map(t => t.toLowerCase())).size, WANTED_PICS.length, 'no topic twice');
  for (const t of WANTED_PICS) assert.ok(/^[A-Za-z0-9 ]{3,30}$/.test(t), t);
  // Drew one of these? Take it off the list: a topic we have a picture for (by any of its names) fails here.
  const { w } = loadBoard();
  const plain = t => t.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/^(the|a|an) /, '').trim();
  const have = new Set(Object.entries(w.KnoxPics).flatMap(([k, p]) => [k, p.name, ...(p.also || [])].map(plain)));
  for (const k of Object.keys(BOARD_PICS)) have.add(plain(k));
  for (const t of WANTED_PICS) assert.ok(!have.has(plain(t)) && !have.has(plain(t).replace(/s$/, '')), t + ' already has a picture');
  assert.match(BOARD_INSTRUCTION, /- wish: "none", unless/);

  const raw = over => reply({ sim: '', wish: 'kidney', ...over });
  const check = over => boardWish(raw(over), decodeBoardOutput(raw(over)));
  assert.equal(check(), 'kidney', 'no picture drawn: the wish counts');
  assert.equal(check({ steps: [{ say: 'Here.', draw: ['diagram heart', 'part Aorta'] }] }), null, 'drew a real picture');
  assert.equal(check({ wish: 'none' }), null);
  assert.equal(check({ wish: 'my homework' }), null, 'only list topics');
  assert.equal(check({ steps: [] }), null, 'small talk is no board');
  assert.equal(boardWish('not json', 'Board: x'), null);
  assert.ok(!/wish|kidney/i.test(decodeBoardOutput(raw())), 'never shown or saved with the answer');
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
  // No voice (user, Dec 14: the browser's voice sounds like AI, and Knox doesn't have one yet),
  // and no caption under the board: Knox talks in his speech bubble, waits for Next (or Auto), and
  // stops once a board to ask what comes next.
  assert.ok(!/speechSynthesis|SpeechSynthesisUtterance|knoxBoardVoice/.test(wb));
  const reminder = src('api/ask.js').match(/const BOARD_REMINDER = [^\n]+/)[0];
  assert.ok(!/out loud|spoken|caption/i.test(BOARD_INSTRUCTION + reminder));
  assert.match(BOARD_INSTRUCTION, /shows each step's "say" in your speech bubble while you draw that step/);
  assert.match(BOARD_INSTRUCTION, /name a part or two in each step/);
  assert.match(reminder, /speech bubble/);
  assert.match(wb, /const autoOn = \(\) => store\('knoxBoardAuto'\) === '1';/);
  assert.match(wb, /if \(!P\.auto\) for \(let s = 0; s < P\.steps\.length - 1; s\+\+\) add\(P\.steps\[s\]\.drawn \+ 250, 'step', s\);/);
  assert.match(wb, /add\(P\.steps\[P\.qAt\]\.start, 'think', P\.qAt\)/, '"Think first" stops the board even with Auto on');
  // While he explains a part (or you flip back to it), it stays bright and the rest fades back.
  assert.match(css, /\.wbd:is\(\.wbd-on, \.wbd-review\) \.wbd-surface \[data-u\]:not\(\.wbd-now\) \{ opacity:\.3; \}/);
  // His bubble and the controls stay on screen while the board scrolls; Next skips ahead while he draws.
  assert.match(css, /\.wbd-dock \{ position:sticky; bottom:0;/);
  assert.match(wb, /else if \(a === 'next'\) \{ if \(canGo\(P\)\) release\(P\); else skipStep\(P\); \}/);
  // The marker is the color of the ink it's drawing with (user, Dec 13).
  assert.match(wb, /P\.pen\.style\.setProperty\('--pen', c\)/);
  assert.match(css, /\.wbd-pen \.pb \{ fill:var\(--pen\);/);
  // The Knox look (user, Dec 14: "it doesn't look Knox"): Knox's own reply card and avatar in
  // Whiteboard red, red question bubbles, Nunito, flat colors; no handwriting font, sticky notes,
  // glows, gradients or bobbing.
  assert.match(css, /\.msg-knox-bubble:has\(> \.wbx\)[^{]*\{ --knox-stripe:var\(--red\); --knox-ledge:#C62828; \}/);
  assert.match(css, /body\.knox-board-mode \.msg-user-bubble \{ background:var\(--red\);/);
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/Patrick|msg-knox-avatar|msg-knox-label|gradient|text-shadow|glow|wbh-|wbHome|learnModeBar|knox-learn-mode/i.test(rules));
  assert.ok(!/Patrick|fonts\.googleapis|wbd-think/.test(wb));
  // Its home screen is Ask Knox's and Learn's (user, Dec 14): no page of its own, no topic cards.
  assert.ok(!/wbHome|homeHtml|IDEAS|data-idea/.test(wb));
  assert.match(wb, /'\.welcome-title': 'What should I<br><span class="welcome-accent">draw today\?<\/span>'/);
  assert.match(wb, /if \(next && !window\._currentConversationId\) window\.knoxMemory\?\.home\(\);/);
  assert.match(app, /if \(window\._boardModeActive && !window\._learnModeActive\) return \[\['pencil', 'Planning the board…'\]/);
});

test('a picture stays above Knox\'s bubble: followed as one thing, and again when the bubble grows', () => {
  const js = readFileSync(new URL('../whiteboard.js', import.meta.url), 'utf8');
  assert.match(js, /el = el\?\.closest\?\.\('\.wbd-sk'\) \|\| el;\n    if \(el\) P\.seen = el;/);
  assert.match(js, /new ResizeObserver\(\(\) => \{ if \(fig\.classList\.contains\('wbd-on'\) && P\.seen\) follow\(P, P\.seen\); \}\)\.observe\(dock\)/);
  assert.match(js, /if \(P\.seen\) follow\(P, P\.seen\); \/\/ what he asks about stays in view/);
  assert.match(js, /P\.follow = true; P\.seen = null;/);
});

// User, Dec 15: "prob have a faster option like 1x 1.5x 2x etc".
test('Whiteboard speed: one button cycles 1×, 1.5×, 2×, kept on the device, and speeds up the drawing', () => {
  const js = readFileSync(new URL('../whiteboard.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../whiteboard.css', import.meta.url), 'utf8');
  assert.match(js, /const SPEEDS = \[1, 1\.5, 2\];/);
  assert.match(js, /let speed = SPEEDS\.includes\(\+store\('knoxBoardSpeed'\)\) \? \+store\('knoxBoardSpeed'\) : 1;/);
  assert.match(js, /<\/i>Auto<\/button>' \+ speedBtn\(\) \+/);
  assert.match(js, /const dt = \(P\.last \? Math\.min\(80, now - P\.last\) : 16\) \* speed;/);
  assert.match(js, /3000 \/ speed\);/, "Auto's wait on Think first goes faster too");
  assert.match(js, /speed = SPEEDS\[\(SPEEDS\.indexOf\(speed\) \+ 1\) % SPEEDS\.length\];\n\s+store\('knoxBoardSpeed', String\(speed\)\);/);
  assert.match(css, /\.wbd-speed \{ width:auto; min-width:40px;/);
});

test('the circle-to-ask button says what it does (user, Dec 16)', () => {
  const js = readFileSync(new URL('../whiteboard.js', import.meta.url), 'utf8');
  assert.match(js, /class="wbd-b wbd-ask" data-a="lasso" aria-pressed="false" title="Circle a part of the board to ask about it">' \+ I\.lasso \+ '<span>Circle to ask<\/span><\/button>/);
  assert.match(readFileSync(new URL('../whiteboard.css', import.meta.url), 'utf8'), /\.wbd-ask \{ width:auto; display:inline-flex;/);
});
