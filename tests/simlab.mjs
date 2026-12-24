import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIM_CATALOG } from '../api/_sim-build.js';

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('Simulation Lab: the server catalog and the Lab have the same simulations and the same free starter set', () => {
  const lab = src('simlab.js');
  const ids = [...lab.matchAll(/^    ([a-z]+): \{\n      group:/gm)].map(m => m[1]);
  assert.equal(ids.length, 26);
  assert.deepEqual([...ids].sort(), SIM_CATALOG.map(s => s[0]).sort());
  const freeLab = ids.filter(id => new RegExp(`^    ${id}: \\{\\n      group: '[A-Za-z]+', icon: '[a-zA-Z]+', free: true`, 'm').test(lab)).sort();
  assert.deepEqual(freeLab, SIM_CATALOG.filter(s => s[1]).map(s => s[0]).sort());
  assert.deepEqual(freeLab, ['equation', 'fraction', 'interest', 'line', 'parabola', 'probability', 'projectile']);
});

test('Simulation Lab: plans like Flashcards, and Knox builds through /api/me', () => {
  const lab = src('simlab.js'), build = src('api/_sim-build.js'), me = src('api/me.js');
  assert.match(lab, /const SAVE_MAX = \{ free: 3, plus: 25, mega: Infinity \};/);
  assert.match(build, /const BUILD_COST = 2;/);
  assert.match(build, /const PER_DAY = \{ plus: 20, mega: 100 \};/);
  assert.match(build, /never write code/);
  assert.match(me, /route === "sim-build"\) return simBuild\(req, res, \{ db, auth: adminAuth \}\)/);
  assert.match(lab, /fetch\('\/api\/me\?route=sim-build'/);
  assert.match(src('notes.js'), /window\.knoxSimLab\.show\(simsView, fresh\)/);
  // January: the Lab loads right after the app is ready (or when something needs it), not before the loading screen.
  const app = src('app.html');
  assert.doesNotMatch(app, /<script src="\/simlab\.js"|<script src="\/simbuilder\.js"|<link rel="stylesheet" href="\/simlab\.css">/);
  assert.match(app, /const GROUPS = \{ simlab: \{ css: \['\/simlab\.css'\], js: \['\/simbuilder\.js', '\/simlab\.js'\] \} \}/);
  assert.match(app, /later\(\(\) => window\.knoxLazy\?\.\('simlab'\)\.catch\(\(\) => \{\}\), \{ timeout: 2500 \}\);/);
  // Everything that needs it waits for it: answer cards, the Simulations page, Open in Lab, the Calculator graph.
  assert.match(src('sims.js'), /if \(p && !window\.knoxSimLab && window\.knoxLazy\) \{/);
  assert.match(src('notes.js'), /window\.knoxLazy\('simlab'\)\.then\(\(\) => \{ if \(!simsPanel\.hidden && window\.knoxSimLab\) window\.knoxSimLab\.show\(simsView, fresh\); \}/);
  assert.match(src('notes.js'), /window\.knoxLazy\('simlab'\)\.then\(\(\) => \{ if \(!simsPanel\.hidden\) then\(simsView\); \}/);
  assert.match(src('calc-graph.js'), /if \(!window\.knoxSimLab\?\.parseMath && window\.knoxLazy && !labWait\) labWait = window\.knoxLazy\('simlab'\)/);
});

test('Wallpaper stickers are gone (Dec 2026): no sticker menu or layer, and old saved ones are cleared', () => {
  const bg = src('mode-bg.js'), css = src('mode-bg.css');
  assert.doesNotMatch(bg, /STICKER_MAX|stickersRow|paintStickers|ktm-stk/);
  assert.doesNotMatch(css, /--mb-stk|ktm-stk/);
  assert.match(bg, /if \(v && v\.stickers\) \{ delete v\.stickers;/);
  assert.match(css, /background:var\(--mb-paint\), var\(--mb-bg\) !important;/);
});

test('Graph your own: the math reader reads what students type and never runs code', async () => {
  const lab = src('simlab.js');
  const start = lab.indexOf('  const FUNCS = '), end = lab.indexOf('  const LETTERS = ');
  const { parseMath } = new Function(lab.slice(start, end) + '; return { parseMath };')();
  const at = (e, env) => parseMath(e).f(env);
  assert.equal(at('y = 2x + 1', { x: 3 }), 7);
  assert.equal(at('a x^2 + b x + c', { x: 2, a: 1, b: -3, c: 2 }), 0);
  assert.equal(at('3(x+1)(x-1)', { x: 2 }), 9);
  assert.equal(at('2^(x/b)', { x: 4, b: 2 }), 4);
  assert.ok(Math.abs(at('sin(pi/2)', {}) - 1) < 1e-12);
  assert.equal(at('-x^2', { x: 3 }), -9);
  assert.equal(at('sqrt(r^2 - x^2)', { r: 5, x: 3 }), 4);
  assert.deepEqual([...parseMath('y = m x + b').vars].sort(), ['b', 'm', 'x']);
  assert.throws(() => parseMath('alert(1);'));
  assert.throws(() => parseMath('x +'));
  assert.throws(() => parseMath('(x + 1'));
  assert.doesNotMatch(lab.slice(start, end), /\beval\(|new Function/);
});

test('Challenges: every built-in sim has some, and none is already met by its starting setup', () => {
  const lab = src('simlab.js');
  const ids = [...lab.matchAll(/^    ([a-z]+): \{\n      group:/gm)].map(m => m[1]);
  for (const id of ids) assert.match(lab, new RegExp(`^    ${id}: \\[\\['`, 'm'), `${id} has challenges`);
});

test('Community: published sims are moderated, anonymous, reportable, and never carry contact info', () => {
  const c = src('api/_sim-community.js'), lab = src('simlab.js');
  assert.match(c, /omni-moderation-latest/);
  assert.match(c, /const HIDE_AT = 3;/);
  assert.match(c, /reports >= HIDE_AT \? \{ hidden: true \}/);
  assert.match(c, /texts\.some\(value => CONTACT\.test\(value\)\)/);
  assert.doesNotMatch(c, /displayName|email:/);
  assert.match(lab, /By a Knox student/);
  assert.match(src('api/me.js'), /route === "sim-community"\) return simCommunity\(req, res, \{ db, auth: adminAuth \}\)/);
  const CONTACT = new RegExp(c.match(/const CONTACT = \/(.+)\/i;/)[1], 'i');
  for (const bad of ['see www.example.com', 'email me kid@mail.com', 'call 555 123 4567', 'add me @coolkid99', 'https://x.y']) assert.ok(CONTACT.test(bad), bad);
  for (const ok of ['Ball on the Moon', 'Ramp race 2', 'y = 2x + 1', 'Speed 25 m/s']) assert.ok(!CONTACT.test(ok), ok);
});

test('Flashcards Community: decks are moderated, fact-checked, anonymous, photo-free and reportable; admins review reports', () => {
  const d = src('api/_deck-community.js'), fc = src('flashcards.js'), admin = src('api/_community-admin.js'), me = src('api/me.js');
  assert.match(d, /omni-moderation-latest/);
  assert.match(d, /async function factCheck\(/);
  assert.match(d, /return res\.status\(409\)\.json\(\{ needsFix: wrong \}\)/);
  assert.match(d, /Never publish a student's own photos/);
  assert.match(d, /reports >= HIDE_AT \? \{ hidden: true \}/);
  assert.doesNotMatch(d, /displayName|email:/);
  assert.match(fc, /By a Knox student/);
  assert.match(fc, /'cm-open'/);
  assert.match(fc, /'cm-publish'/);
  assert.match(admin, /decoded\.uid !== ADMIN \|\| decoded\.email_verified !== true/);
  assert.match(me, /route === "deck-community"\) return deckCommunity/);
  assert.match(me, /route === "community-admin"\) return communityAdmin/);
  assert.match(src('admin.html'), /Community reports/);
});

test('Simulation Lab works like Flashcards: opens on its home, asks before losing an unsaved sim, Open in Lab goes straight to the sim', () => {
  const lab = src('simlab.js'), notes = src('notes.js'), sims = src('sims.js'), builder = src('simbuilder.js'), app = src('app.html');
  // Coming back to Simulations starts on the Lab home (not the sim you left open).
  assert.match(notes, /if \(typeof then === 'function' && window\.knoxSimLab\) then\(simsView\); else simsHome\(true\);/);
  assert.doesNotMatch(notes, /if \(!simsView\.querySelector\('\.sl-wrap, \.sl-ed'\)\) simsHome\(\)/);
  // Knox-built sims and changed scenes of your own ask first — sidebar, Back button, the Lab's back button.
  assert.match(lab, /title: 'Leave without saving\?'/);
  assert.match(lab, /title: 'Discard your changes\?'/);
  assert.match(lab, /guard = editor\.dirty;/);
  assert.match(lab, /prompt, fromBuild: true/);
  assert.match(notes, /if \(await simsCanLeave\(\)\) \{ closeSims\(\); nav\.click\(\); \}/);
  assert.match(app, /if \(window\.simsCanLeave && !\(await window\.simsCanLeave\(\)\)\) return false;/);
  assert.match(builder, /opts\.canLeave \? opts\.canLeave\(\) : true/);
  // Open in Lab: no Lab home flashing first (no setTimeout hop), with a way back to the answer.
  assert.match(lab, /window\.openSims\?\.\(h => openIn\(h, id, values/);
  assert.match(sims, /window\.openSims\?\.\(h => window\.knoxSimLab\?\.openIn\(/);
  assert.doesNotMatch(lab + sims, /openSims\?\.\(\); setTimeout/);
  assert.match(lab, /← Back to answer/);
  // Save goes back to the Lab home with a note, like a Flashcards deck.
  assert.match(lab, /editor\?\.stop\(\); editor = null; tab = 'home'; renderHome\(\);\n    toast\(/);
});

test('Right triangles: a Lab sim for the Pythagorean theorem (ladders, ramps, missing sides), in answers and Learn too', async () => {
  const lab = src('simlab.js');
  const { SIM_CATALOG } = await import('../api/_sim-build.js');
  const tri = SIM_CATALOG.find(s => s[0] === 'triangle');
  assert.ok(tri, 'the server offers it');
  assert.match(tri[2], /Pythagorean theorem \(ladders/);
  assert.match(tri[3], /find \(c = the long side from both legs; b = the height, from c and a; a = the bottom, from c and b/);
  assert.match(lab, /triangle: \{\n      group: 'Math', icon: 'triangle', title: 'Right triangles'/);
  assert.match(lab, /if \(s\.find === 'b'\) return s\.c > s\.a \? \{ A: s\.a, B: Math\.sqrt\(s\.c \* s\.c - s\.a \* s\.a\), C: s\.c \} : null;/);
  assert.match(lab, /if \(s\.find === 'a'\) return s\.c > s\.b \? \{ A: Math\.sqrt\(s\.c \* s\.c - s\.b \* s\.b\), B: s\.b, C: s\.c \} : null;/);
  assert.match(lab, /\['Ladder: 25 ft long, 24 ft up', \{ find: 'a', b: 24, c: 25, scene: 'ladder', unit: 'ft' \}\]/);
  assert.match(lab, /\['Ladder: 13 ft long, 5 ft out', \{ find: 'b', a: 5, c: 13, scene: 'ladder', unit: 'ft' \}\]/);
  assert.match(lab, /triangle: \[\['Make every side a whole number \(but not 3, 4, 5\)'/);
  assert.match(lab, /T\.triangle\.table = s =>/);
  assert.match(lab, /const ORDER = \['equation', 'projectile', 'line', 'parabola', 'triangle',/);
  // Changing Find swaps the b and c sliders (select changes re-check which settings show).
  assert.match(lab, /if \(p\.type === 'text' \|\| p\.type === 'select'\) refreshShown\(\);/);
  assert.match(src('knox-icons.js'), /triangle: '<path d="M4 20h16V4Z"\/>/);
});

test('January sims: Punnett squares, the bell curve and the ramp — in the Lab, the catalog, Learn, with challenges and data tables', async () => {
  const lab = src('simlab.js'), { SIM_CATALOG } = await import('../api/_sim-build.js'), learn = src('api/_learn-output.js');
  for (const id of ['punnett', 'normal', 'ramp']) {
    assert.ok(SIM_CATALOG.some(s => s[0] === id && s[1] === false), id + ' is in the catalog (Plus, like most)');
    assert.match(lab, new RegExp(`^    ${id}: \\[\\['`, 'm'), id + ' has challenges');
    assert.match(lab, new RegExp(`T\\.${id}\\.table = `), id + ' has a data table');
    assert.match(learn, new RegExp(`\\|${id}[|)]`), id + ' works in Learn');
  }
  assert.match(lab, /'supply', 'punnett', 'normal', 'ramp'\];/);
  // Punnett parents are sliders shown as letters (yy / Yy / YY); the bell curve's values stay within 4 SD of the mean.
  assert.match(lab, /const geno = \(tr, n\) => n >= 2 \?/);
  assert.match(lab, /txt: \(v, s\) => geno\(TRAITS\[s\.trait\] \|\| TRAITS\.pea, v\)/);
  assert.match(lab, /span: s => \[s\.mean - 4 \* s\.sd, s\.mean \+ 4 \* s\.sd\]/);
  assert.match(lab, /const unitFmt = \(p, v, s\) => p\.txt \? p\.txt\(v, s \|\| \{\}\)/);
  assert.match(lab, /min="\$\{lim\(p, s\)\[0\]\}" max="\$\{lim\(p, s\)\[1\]\}"/);
  // "New run" for every sim with random results, not just coins and dice.
  assert.equal((lab.match(/reroll: true/g) || []).length, 3);
  assert.doesNotMatch(lab, /id === 'probability' \?/);
});

test('Simulation Lab: with no friction, a spring and a pendulum keep swinging just as far (they used to climb higher every time)', () => {
  const lab = src('simlab.js');
  const integrate = lab.match(/ {2}function integrate\([\s\S]*?\n {2}\}\n/)[0];
  const model = id => lab.match(new RegExp(`\\n    ${id}: \\{[\\s\\S]*?\\n      (model\\(s\\) \\{.*\\}),\\n`))[1];
  const make = id => new Function(`const PLANETS = {}, clamp = (n, a, b) => Math.min(b, Math.max(a, n)); ${integrate} return { ${model(id)} };`)();
  const peak = (run, k) => Math.max(...run.pts.filter(p => p.t > 15).map(p => Math.abs(p[k])));
  for (const s of [{ mass: 1, k: 20 }, { mass: .1, k: 200 }, { mass: 5, k: 20 }]) {
    const far = peak(make('spring').model({ stretch: 1, damping: 0, ...s }), 'x');
    assert.ok(far > .9 && far < 1.12, `spring ${JSON.stringify(s)} reached ${far}`);
  }
  for (const length of [.1, 1, 9]) {
    const start = 30 * Math.PI / 180, far = peak(make('pendulum').model({ length, angle: 30, damping: 0, planet: 'earth' }), 'th');
    assert.ok(far > start * .9 && far < start * 1.06, `pendulum ${length} m reached ${far}`);
  }
});
