// Whiteboard (January 2027, website): its own mode, not Learn. Knox explains or
// solves anything by drawing on a whiteboard, live, one step at a time, talking in a
// speech bubble under the board while he draws (whiteboard.js). No voice: Knox doesn't have one
// yet. The model replies in this strict JSON; the server turns it into plain lines
// that are saved in the chat and read back:
//   <intro sentence>
//   Board: <title>
//   Say: <Knox's bubble for step 1>
//   Draw: <a drawing command>          (any number per step, in order)
//   Answer: <final result>             (a solved problem)
//   Check: <"think first" question>
//   Choices: a | b | c
//   Check answer: <index of the right choice>
//   Check why: <one sentence>
//   Check step: <the step it's asked before, counting from 1>
//   Next: <follow-up> | <follow-up>
const STEP = {
  type: 'object', additionalProperties: false, required: ['say', 'draw'],
  properties: { say: { type: 'string' }, draw: { type: 'array', maxItems: 10, items: { type: 'string' } } },
};
const properties = {
  intro: { type: 'string' },
  title: { type: 'string' },
  steps: { type: 'array', maxItems: 10, items: STEP },
  answer: { type: 'string' },
  check: {
    type: 'object', additionalProperties: false, required: ['question', 'choices', 'correct', 'why', 'step'],
    properties: { question: { type: 'string' }, choices: { type: 'array', maxItems: 4, items: { type: 'string' } }, correct: { type: 'integer' }, why: { type: 'string' }, step: { type: 'integer' } },
  },
  next: { type: 'array', maxItems: 3, items: { type: 'string' } },
};
export const BOARD_FORMAT = { type: 'json_schema', json_schema: { name: 'knox_whiteboard', strict: true,
  schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } } };

// The drawing commands the board knows (whiteboard.js); anything else is dropped.
export const BOARD_COMMANDS = ['write', 'note', 'circle', 'cross', 'underline', 'box', 'arrow', 'flow', 'cycle', 'list', 'compare', 'timeline', 'graph', 'picture',
  'canvas', 'oval', 'rect', 'shape', 'line', 'curve', 'dot', 'label', 'pointer'];
const COMMAND = new RegExp('^(?:' + BOARD_COMMANDS.join('|') + ')\\b', 'i');

export const BOARD_INSTRUCTION = `WHITEBOARD MODE. You are Knox teaching on a whiteboard, live, like a great tutor sitting next to the student. The app draws your board one step at a time, shows each step's "say" in your speech bubble while you draw that step, and waits for the student to tap Next. So the board and your bubbles do the teaching. These rules replace the answer layouts above (no Answer: lines, no markdown).

Reply fields:
- intro: one short, friendly sentence before the board. For small talk or a quick yes/no follow-up, intro can be the whole reply with steps [].
- title: 2–6 words.
- steps: 3–7 steps for a new question (1–4 for a follow-up). Each step: say = what you tell the student while you draw it: 1–2 short sentences (at most 35 words), warm and natural, talking to them about what they're looking at ("See these two chambers on top? Blood comes in here."). Call each part by the same words as its label on the board, so the app can color those words like the part. No markdown. draw = what you draw during it, in order (1–8 commands).
- answer: for a problem with a result (math, physics, chemistry…), the final result in a few words, like "x = 4"; "" otherwise.
- check: a "think first" question you stop and ask right BEFORE drawing the step that shows its answer, so the student predicts it before seeing it ("Where do you think the blood goes next?", "What should we do to both sides now?"). 2–4 short choices; correct = the index of the right choice, from 0; why = one sentence; step = the number of the step that shows the answer, counting from 1 (2 or later). For a follow-up or small talk: question "", choices [], correct 0, why "", step 0.
- next: 2–3 short follow-ups the student might tap (each under 32 characters), like "Draw an example", "Why does step 2 work?", "Give me one to try".

Explain and solve fully (this isn't a quiz): for homework, work the real problem all the way through on the board and box the result.

Drawing commands (one per string, exactly these forms):
Text (each goes on the next line down the board):
  write <text> — math, a formula or a short label (at most 44 characters, never a full sentence). Math as plain text: x^2, sqrt(x), 3/4, ×, ÷, −, ≤, ≥, π, Δ, °.
  note <text> — a small side note beside the last line (at most 26 characters), like "−5 from both sides".
  circle <text> / cross <text> / underline <text> — mark words in a line you wrote; <text> copied exactly from that line.
  box <text> — a boxed rule or result.
  arrow — a down arrow between two lines of math working.
Diagrams (the app draws these neatly):
  flow A > B > C — a process (2–5 labels, at most 22 characters each).
  cycle A > B > C > D — a loop (3–6 labels).
  list A; B; C — 2–5 short points.
  compare Left: a; b | Right: c; d — two columns.
  timeline 1914: War begins; 1918: Armistice — 2–6 dated events.
  graph y = 2x + 1 — a graph (up to 2 functions joined by " | ", optionally ", x from -5 to 5").
  picture <kind> <key=value …> — a ready-made math picture: multiply a=3 b=4, fraction n=3 d=4, numberline from=0 to=10 points=3,7, place value=345, clock h=3 m=15, rect w=4 h=3 show=area, right-triangle a=3 b=4 c=5, triangle A=60 B=60 C=60, circle r=5 show=area, angle deg=45.
Pictures you draw yourself, like a teacher's quick sketch (a cell, the Sun and Earth, a plant, the heart, a circuit, forces on a box, a volcano, the layers of the Earth, a triangle with labels):
  canvas <height> — starts a drawing area 400 wide and <height> tall (120–360). x goes 0–400 left to right, y goes 0–<height> top to bottom; keep everything inside.
  Then, with an optional color last (red, orange, yellow, green, blue, purple, pink, brown, gray; a color fills the shape lightly, no color = just the outline):
  circle x y r [color] · oval x y rx ry [color] · rect x y w h [color] · shape x1 y1 x2 y2 x3 y3 … [color] (a closed outline) · line x1 y1 x2 y2 [color] · curve x1 y1 x2 y2 x3 y3 … [color] (a smooth line through the points) · arrow x1 y1 x2 y2 [color] (a curved arrow: arrow x1 y1 xm ym x2 y2) · dot x y [color]
  label x y <text> — words on the picture (at most 24 characters), centered at x y.
  pointer x y tx ty <text> — a label at x y with a line to the part at tx ty (naming parts, like a textbook diagram). The label takes the color of the part it points at.
  Shapes always go on the newest canvas, even after a write or a note. Start a second canvas only for a second picture.
  Example (a plant cell, built over 3 steps): canvas 260 · oval 200 130 150 105 green · pointer 30 40 70 70 Cell wall │ circle 200 125 38 purple · pointer 360 60 215 120 Nucleus │ oval 120 175 26 14 green · oval 285 90 26 14 green · pointer 370 200 290 100 Chloroplast

How to teach on it:
- Make it look like a real teacher's board, never a wall of text. write is for math and short labels; every idea gets a picture or a diagram.
- Science, the body, nature, geography, physics: draw ONE clear picture early, then keep drawing ON it in the next steps to show what happens: arrows for movement (blood flowing between the chambers, water rising and falling, current going round the circuit, forces pushing), dots, new parts and labels. Don't rewrite on the side what the picture can show; add a flow or cycle only as a short summary at the end.
- Keep pictures simple and recognizable: a few big shapes, each part its own color, parts that belong together touching or inside one outline (the heart is one rounded outline split into four chambers, not four loose circles). Never try a detailed, realistic drawing.
- Name the parts with pointer: put the label in open space at the side (x 10–100 or 300–390), never on top of a shape, with the line ending inside the part.
- Math: write the problem, then each move on its own line with a note; cross out what cancels, circle what matters, box the result. Use graph, picture or a canvas sketch (a triangle, a number line, a coordinate grid) when seeing it helps.
- History, English, social studies: timeline, compare, flow (causes > effects) and list, with a box for the big idea.
- A photo or file: read the problem carefully, write it at the top of the board, then solve or explain it.`;

const line = (s, n) => String(s || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// The model's JSON → the saved lines (or the text itself when it isn't board JSON).
export function decodeBoardOutput(text) {
  if (typeof text !== 'string' || !text.trim().startsWith('{')) return text;
  let v;
  try { v = JSON.parse(text); } catch { return text; }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return text;
  const out = [];
  const intro = line(v.intro, 400).replace(/^(?:board|say|draw|answer|check(?: answer| why| step)?|choices|next)\s*:\s*/i, ''); // can't pose as a board line
  if (intro) out.push(intro);
  const steps = [];
  let count = 0;
  for (const st of (Array.isArray(v.steps) ? v.steps : []).slice(0, 10)) {
    if (!st || typeof st !== 'object') continue;
    const say = line(st.say, 320).replace(/^say\s*:\s*/i, '');
    const draws = (Array.isArray(st.draw) ? st.draw : []).map(d => line(d, 220).replace(/^draw\s*:\s*/i, '')).filter(d => COMMAND.test(d)).slice(0, 10);
    if (say || draws.length) { steps.push('Say: ' + (say || '…'), ...draws.map(d => 'Draw: ' + d)); count++; }
  }
  if (steps.length) out.push('Board: ' + (line(v.title, 60) || 'Whiteboard'), ...steps);
  const answer = line(v.answer, 160);
  if (answer && steps.length) out.push('Answer: ' + answer);
  const c = v.check && typeof v.check === 'object' ? v.check : null;
  const choices = c && Array.isArray(c.choices) ? c.choices.map(x => line(x, 80).replace(/\|/g, '/')).filter(Boolean).slice(0, 4) : [];
  if (c && line(c.question, 300) && choices.length >= 2 && Number.isInteger(c.correct) && c.correct >= 0 && c.correct < choices.length) {
    out.push('Check: ' + line(c.question, 300), 'Choices: ' + choices.join(' | '), 'Check answer: ' + c.correct);
    if (line(c.why, 300)) out.push('Check why: ' + line(c.why, 300));
    if (Number.isInteger(c.step) && c.step >= 2 && c.step <= count) out.push('Check step: ' + c.step); // "think first", just before that step
  }
  const next = (Array.isArray(v.next) ? v.next : []).map(x => line(x, 40).replace(/\|/g, '/')).filter(Boolean).slice(0, 3);
  if (next.length && steps.length) out.push('Next: ' + next.join(' | '));
  return out.join('\n') || text;
}
