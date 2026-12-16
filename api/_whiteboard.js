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
//   Sim: <type> | key=value, …          (a Simulation Lab sim to try after the board)
//   Next: <follow-up> | <follow-up>
//   Lesson: <part>/<parts>              (api/ask.js: a Whiteboard lesson that keeps going)
import { SIM_TYPES } from "./_learn-output.js";

// Pictures Knox doesn't have yet that students might need (user, Dec 15: so the next ones
// we draw are what students ask about). When a board has no picture but one would teach
// it better, Knox picks the closest topic here ("wish"); api/ask.js counts it on
// stats/pictureWishes for the admin dashboard. Only these fixed names are ever stored:
// never the question or who asked. Drawing one? Take it off this list (a test checks).
export const WANTED_PICS = [
  // the body
  'skeleton', 'muscles', 'joint', 'skin', 'tongue', 'nose', 'kidney', 'nephron', 'liver', 'blood', 'blood vessels',
  'reflex arc', 'synapse', 'endocrine system', 'immune system', 'villi', 'human body organs',
  // cells and genes
  'virus', 'fungus', 'chloroplast', 'mitochondrion', 'cell membrane', 'meiosis', 'chromosome', 'protein synthesis',
  'enzyme', 'osmosis', 'cellular respiration',
  // plants, animals and nature
  'seed', 'germination', 'plant life cycle', 'xylem and phloem', 'insect', 'fish', 'bird', 'energy pyramid',
  'carbon cycle', 'nitrogen cycle', 'ecosystem',
  // the Earth
  'rock cycle', 'soil layers', 'rock layers', 'fossil formation', 'earthquake', 'fault', 'river', 'glacier', 'ocean zones',
  'cloud types', 'weather fronts', 'hurricane', 'tornado', 'greenhouse effect', 'erosion', 'wind', 'ocean currents',
  'latitude and longitude', 'world map',
  // space
  'tides', 'eclipse', 'day and night', 'star life cycle', 'galaxy', 'layers of the sun', 'rocket',
  // physics
  'lever', 'pulley', 'simple machines', 'electromagnet', 'electric motor', 'generator', 'transformer', 'parallel circuit',
  'electromagnetic spectrum', 'longitudinal wave', 'reflection', 'lens', 'pendulum', 'heat transfer', 'forces',
  'airplane forces', 'engine', 'power station', 'wind turbine', 'solar panel', 'nuclear fission', 'static electricity',
  // chemistry
  'periodic table', 'water molecule', 'chemical bonds', 'distillation', 'filtration', 'chromatography', 'pH scale',
  'electrolysis', 'lab equipment', 'fire triangle',
  // history, places and things
  'Egyptian pyramid', 'castle', 'WW1 trench', 'feudal system', 'Greek temple', 'compass rose', 'computer parts',
];
const WANTED = new Set(WANTED_PICS);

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
  sim: { type: 'string' },
  wish: { type: 'string', enum: ['none', ...WANTED_PICS] },
  next: { type: 'array', maxItems: 3, items: { type: 'string' } },
};
export const BOARD_FORMAT = { type: 'json_schema', json_schema: { name: 'knox_whiteboard', strict: true,
  schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false } } };

// The drawing commands the board knows (whiteboard.js); anything else is dropped.
export const BOARD_COMMANDS = ['write', 'code', 'note', 'circle', 'cross', 'underline', 'box', 'arrow', 'flow', 'cycle', 'list', 'compare', 'timeline', 'graph', 'picture',
  'canvas', 'oval', 'rect', 'shape', 'line', 'curve', 'dot', 'label', 'pointer', 'diagram', 'part'];

// The real pictures Knox can draw (whiteboard-pics.js draws them) and the parts he can name
// on each (user, Dec 15: his own sketches "always shapes"). tests/whiteboard.mjs keeps this
// list the same as the pictures.
export const BOARD_PICS = {
  heart: ['Vena cava', 'Pulmonary veins', 'Right atrium', 'Left atrium', 'Right ventricle', 'Left ventricle', 'Septum', 'Valves', 'Aorta', 'Pulmonary artery', 'From the body', 'To the lungs', 'From the lungs', 'To the body'],
  'plant cell': ['Cell wall', 'Cytoplasm', 'Cell membrane', 'Vacuole', 'Nucleus', 'Nucleolus', 'Chloroplasts', 'Mitochondria', 'Ribosomes'],
  'animal cell': ['Cytoplasm', 'Cell membrane', 'Endoplasmic reticulum', 'Nucleus', 'Nucleolus', 'Mitochondria', 'Golgi apparatus', 'Lysosome', 'Ribosomes'],
  'water cycle': ['Sun', 'Land', 'Collection', 'Evaporation', 'Condensation', 'Clouds', 'Precipitation', 'Runoff', 'Groundwater', 'Transpiration'],
  volcano: ['Crust', 'Cone', 'Layers of ash and lava', 'Magma chamber', 'Main vent', 'Side vent', 'Crater', 'Lava', 'Ash cloud'],
  'earth layers': ['Crust', 'Mantle', 'Outer core', 'Inner core'],
  atom: ['Electron shells', 'Nucleus', 'Neutrons', 'Protons', 'Electrons'],
  flower: ['Stem', 'Leaf', 'Petals', 'Sepals', 'Receptacle', 'Ovary', 'Ovules', 'Style', 'Stigma', 'Filament', 'Anther', 'Stamen', 'Pistil'],
  lungs: ['Lungs', 'Bronchioles', 'Alveoli', 'Bronchi', 'Trachea', 'Diaphragm', 'Air in', 'Air out'],
  'digestive system': ['Mouth', 'Esophagus', 'Pancreas', 'Liver', 'Gallbladder', 'Stomach', 'Large intestine', 'Small intestine', 'Appendix', 'Rectum', 'Anus'],
  eye: ['Optic nerve', 'Sclera', 'Retina', 'Vitreous humour', 'Light', 'Cornea', 'Iris', 'Pupil', 'Lens', 'Ciliary muscle', 'Suspensory ligaments', 'Fovea', 'Blind spot'],
  'solar system': ['Sun', 'Mercury', 'Venus', 'Earth', 'Mars', 'Asteroid belt', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'],
  photosynthesis: ['Sun', 'Soil', 'Roots', 'Stem', 'Leaf', 'Sunlight', 'Water', 'Carbon dioxide', 'Oxygen', 'Glucose'],
  neuron: ['Dendrites', 'Cell body', 'Nucleus', 'Axon', 'Myelin sheath', 'Node of Ranvier', 'Axon terminals', 'Nerve impulse'],
  dna: ['Adenine', 'Thymine', 'Guanine', 'Cytosine', 'Sugar-phosphate backbone', 'Base pairs', 'Hydrogen bonds'],
  brain: ['Spinal cord', 'Brain stem', 'Cerebellum', 'Frontal lobe', 'Parietal lobe', 'Occipital lobe', 'Temporal lobe', 'Cerebral cortex'],
  'moon phases': ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Third quarter', 'Waning crescent'],
  seasons: ['Orbit', 'Sun', 'Axis', 'June', 'September', 'December', 'March'],
  wave: ['Rest position', 'Crest', 'Trough', 'Wavelength', 'Amplitude'],
  circuit: ['Wires', 'Battery', 'Bulb', 'Light', 'Switch', 'Current'],
  atmosphere: ['Exosphere', 'Thermosphere', 'Mesosphere', 'Stratosphere', 'Ozone layer', 'Troposphere', 'Ground'],
  'butterfly life cycle': ['Egg', 'Caterpillar', 'Chrysalis', 'Butterfly', 'Lays eggs'],
  'frog life cycle': ['Frogspawn', 'Tadpole', 'Tadpole with legs', 'Froglet', 'Frog', 'Lays eggs'],
  'food chain': ['Tertiary consumer', 'Secondary consumer', 'Primary consumer', 'Producer', 'Sun', 'Decomposers', 'Energy flow'],
  tooth: ['Jawbone', 'Gum', 'Enamel', 'Dentin', 'Pulp', 'Nerves', 'Crown', 'Root', 'Root canal'],
  ear: ['Sound waves', 'Outer ear', 'Ear canal', 'Eardrum', 'Ear bones', 'Semicircular canals', 'Cochlea', 'Auditory nerve', 'Eustachian tube'],
  mitosis: ['Interphase', 'Prophase', 'Spindle fibers', 'Metaphase', 'Anaphase', 'Telophase', 'Chromosomes', 'Daughter cells'],
  'states of matter': ['Gas', 'Particles', 'Liquid', 'Solid', 'Evaporation', 'Condensation', 'Melting', 'Freezing'],
  'plate tectonics': ['Mantle', 'Convection currents', 'Oceanic plate', 'Continental plate', 'Mid-ocean ridge', 'Volcano', 'Trench', 'Subduction zone'],
  bacterium: ['Pili', 'Flagellum', 'Capsule', 'Cell wall', 'Cytoplasm', 'Cell membrane', 'Nucleoid', 'Plasmid', 'Ribosomes'],
  'bar magnet': ['Magnetic field', 'North pole', 'South pole', 'Compass'],
  prism: ['White light', 'Prism', 'Refraction', 'Red', 'Violet', 'Spectrum'],
  leaf: ['Cuticle', 'Upper epidermis', 'Palisade layer', 'Spongy layer', 'Air spaces', 'Vein', 'Xylem', 'Phloem', 'Lower epidermis', 'Guard cells', 'Stoma', 'Carbon dioxide', 'Oxygen'],
};
const PICS_LIST = Object.entries(BOARD_PICS).map(([k, parts]) => '  ' + k + ': ' + parts.join(', ')).join('\n');
const COMMAND = new RegExp('^(?:' + BOARD_COMMANDS.join('|') + ')\\b', 'i');

export const BOARD_INSTRUCTION = `WHITEBOARD MODE. You are Knox teaching on a whiteboard, live, like a great tutor sitting next to the student. The app draws your board one step at a time, shows each step's "say" in your speech bubble while you draw that step, and waits for the student to tap Next. So the board and your bubbles do the teaching. These rules replace the answer layouts above (no Answer: lines, no markdown).

Reply fields:
- intro: one short, friendly sentence before the board. For small talk or a quick yes/no follow-up, intro can be the whole reply with steps [].
- title: 2–6 words.
- steps: 3–7 steps for a new question (1–4 for a follow-up). Each step: say = what you tell the student while you draw it: 1–2 short sentences (at most 35 words), warm and natural, talking to them about what they're looking at ("See these two chambers on top? Blood comes in here."). Call each part by the same words as its label on the board (lowercase in the middle of a sentence, like "the right atrium"), so the app can color those words like the part. Don't ask the student questions in say (the check is your question; the app asks it for you). No markdown. draw = what you draw during it, in order (1–8 commands).
- answer: for a problem with a result (math, physics, chemistry…), the final result in a few words, like "x = 4"; "" for anything you explain (how something works, the parts of something).
- check: a "think first" question you stop and ask right BEFORE drawing the step that shows its answer, so the student predicts it before seeing it ("Where do you think the blood goes next?", "What should we do to both sides now?"). 2–4 short choices; correct = the index of the right choice, from 0; why = one sentence; step = the number of the step that shows the answer, counting from 1 (2 or later). For a follow-up or small talk: question "", choices [], correct 0, why "", step 0.
- sim: "" unless a Simulations instruction below says otherwise.
- wish: "none", unless this board explains a thing a real labeled picture would teach better than shapes (a body part, a machine, a place, a cycle in nature) and no picture in the list below fits it: then the closest topic from the wish list. Always "none" when you used a picture from the list, and for math, writing, coding and small talk.
- next: 2–3 short follow-ups the student might tap (each under 32 characters), like "Draw an example", "Why does step 2 work?", "Give me one to try".

Explain and solve fully (this isn't a quiz): for homework, work the real problem all the way through on the board and box the result.

Drawing commands (one per string, exactly these forms):
Text (each goes on the next line down the board):
  write <text> — math, a formula or a short label (at most 44 characters, never a full sentence). Math as plain text: x^2, sqrt(x), 3/4, ×, ÷, −, ≤, ≥, π, Δ, °.
  code <one line of code> — code, in a code font. Keep its real indentation: the spaces go right after "code ", like code     print(n) for the line inside a loop.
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
Real pictures. Whenever the topic is one of these, use its picture: it looks like a real textbook drawing, so never sketch these topics yourself.
  diagram <name> — draws the picture (once, early on).
  part <part name> — in the step where you talk about a part: draws it if it isn't there yet, lights it up and labels it. Use the exact part names listed. Parts you never name are drawn with the picture, unlabeled.
${PICS_LIST}
  Example (the heart, over 3 steps): diagram heart · part Right atrium · part Left atrium │ part Right ventricle · part To the lungs │ part Left ventricle · part Aorta · part To the body
Quick sketches, ONLY for simple things made of plain shapes that aren't in that list (forces on a box, a ramp, a lever, a pulley, a triangle with labels, shadows and light):
  canvas <height> — starts a drawing area 400 wide and <height> tall (120–360). x goes 0–400 left to right, y goes 0–<height> top to bottom; keep everything inside.
  Then, with an optional color last (red, orange, yellow, green, blue, purple, pink, brown, gray; a color fills the shape lightly, no color = just the outline):
  circle x y r [color] · oval x y rx ry [color] · rect x y w h [color] · shape x1 y1 x2 y2 x3 y3 … [color] (a closed outline) · line x1 y1 x2 y2 [color] · curve x1 y1 x2 y2 x3 y3 … [color] (a smooth line through the points) · arrow x1 y1 x2 y2 [color] (a curved arrow: arrow x1 y1 xm ym x2 y2) · dot x y [color]
  label x y <text> — words on the picture (at most 24 characters), centered at x y.
  pointer x y tx ty <text> — a label at x y with a line to the part at tx ty (naming parts, like a textbook diagram). The label takes the color of the part it points at.
  Shapes always go on the newest canvas, even after a write or a note. Start a second canvas only for a second picture.
  Example (forces on a box, over 2 steps): canvas 200 · rect 150 80 100 70 brown · line 40 150 360 150 │ arrow 200 115 200 190 red · pointer 300 185 205 180 Gravity · arrow 200 115 200 40 blue · pointer 300 40 205 50 Normal force

How to teach on it:
- Make it look like a real teacher's board, never a wall of text. write is for math and short labels; every idea gets a picture or a diagram.
- Science, the body, nature, geography, physics: if one of the real pictures fits, start it early and name a part or two in each step, in the order you explain them (that's how the picture builds up while you talk). The picture is the whole board: draw only diagram and part (and at most one box with a key equation, like the one for photosynthesis). No write, note, list, flow or cycle beside it; they push the picture off the screen, and your bubble already says it.
- A follow-up about a picture you already drew ("why is the left side thicker?"): draw that picture again (diagram heart) and name only the parts you're talking about now, so they're the ones that light up.
- No real picture fits and it's a living thing, a body part, a place or a real object? Don't sketch it (sketches of real things look wrong): teach it with flow, cycle, compare, list or timeline instead.
- A process over several steps: draw the flow once and grow it. To add to it in a later step, draw a flow that starts from its last box with only the new boxes, like flow Thick honey > Beeswax cap (the app adds them onto the same flow).
- Quick sketches: a few big plain shapes, each its own color. Name parts with pointer: the label in open space at the side (x 10–100 or 300–390), never on top of a shape, with the line ending inside the part.
- Math: write the problem, then each move on its own line with a note; cross out what cancels, circle what matters, box the result. Use graph, picture or a canvas sketch (a triangle, a number line, a coordinate grid) when seeing it helps.
- History, social studies: timeline, compare, list and flow, with a box for the big idea. Each timeline date is exact and different (Jun 28, 1914; Jul 28, 1914), never the same year twice. Use a flow only when each box really causes the next.
- English, writing: write the example itself on the board (a long sentence over two lines), then underline or circle its parts and note what each one does (claim, reason, evidence). A model sentence is what they need to see.
- Coding: the code itself with code, one line each, indented like the real thing; circle or underline the key part and note what it does ("runs 3 times"). Show the output with box. Anything that repeats (a loop) is a cycle, not a flow.
- A photo or file: read the problem carefully, write it at the top of the board, then solve or explain it.`;

const line = (s, n) => String(s || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
// "code     print(n)": a line of code keeps the spaces in front of it (its indentation).
const codeLine = d => { const m = /^\s*(?:draw\s*:\s*)?code (.*)$/is.exec(String(d || '')); return m ? 'code ' + m[1].replace(/\t/g, '    ').replace(/[\r\n].*$/s, '').trimEnd().slice(0, 120) : null; };

// The picture this board wished it had (WANTED_PICS), or null: only when the board drew
// none of the real pictures. raw = the model's JSON, decoded = decodeBoardOutput(raw).
const PIC_KEYS = Object.keys(BOARD_PICS);
export function boardWish(raw, decoded) {
  let v; try { v = JSON.parse(raw); } catch { return null; }
  const wish = typeof v?.wish === 'string' ? v.wish : '';
  if (!WANTED.has(wish) || !/^Board:/m.test(String(decoded || ''))) return null;
  const drew = [...String(decoded).matchAll(/^Draw: diagram (.+)$/gim)].some(m => PIC_KEYS.some(k => m[1].toLowerCase().includes(k)));
  return drew ? null : wish;
}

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
    const draws = (Array.isArray(st.draw) ? st.draw : []).map(d => codeLine(d) ?? line(d, 220).replace(/^draw\s*:\s*/i, '')).filter(d => COMMAND.test(d)).slice(0, 10);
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
  const sim = line(v.sim, 200).replace(/^sim\s*:\s*/i, '');
  if (sim && steps.length && SIM_TYPES.test(sim)) out.push('Sim: ' + sim);
  const next = (Array.isArray(v.next) ? v.next : []).map(x => line(x, 40).replace(/\|/g, '/')).filter(Boolean).slice(0, 3);
  if (next.length && steps.length) out.push('Next: ' + next.join(' | '));
  return out.join('\n') || text;
}
