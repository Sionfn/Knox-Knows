import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
// The Lab's equation reader (simlab.js parseMath), and the grapher on top of it.
const lab = src('simlab.js');
const reader = lab.slice(lab.indexOf('  const FUNCS = {'), lab.indexOf('  const LETTERS ='));
const context = { window: {}, Math, Number, Object, Set, String, Array, JSON };
runInNewContext(`${reader}\nwindow.knoxSimLab = { parseMath };`, context);
runInNewContext(src('calc-graph.js'), context);
const G = context.window.KnoxGraph;
const plain = v => JSON.parse(JSON.stringify(v)); // arrays made in the sandbox → normal arrays
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

test('Graph mode reads equations like a student writes them', () => {
  const f = (t, x, env = {}) => { const c = G.compile(t); assert.ok(!c.error, t + ': ' + c?.error); return c.m.f({ x, ...env }); };
  assert.equal(f('y = 2x + 1', 3), 7);
  assert.equal(f('y = x² − 3', 2), 1);
  assert.equal(f('f(x) = √(x)', 9), 3);
  assert.equal(f('y = 2(x+1) sqrt(x)', 4), 20);
  assert.equal(f('y = a sin(bx)', Math.PI / 2, { a: 2, b: 1 }), 2, '"a sin(bx)" is a × sin(bx)');
  assert.ok(near(f('y = asin(x)', 1), Math.PI / 2), '"asin" is still arcsine');
  assert.deepEqual(plain([...G.compile('y = ax^2 + bx + c').vars].sort()), ['a', 'b', 'c', 'x']);
  assert.equal(G.compile('x = 3').kind, 'x');
  assert.match(G.compile('y = 3 = x').error, /one = sign/);
  assert.match(G.compile('y = 2x +').error, /missing/);
  assert.equal(G.compile('   '), null);
});

test('special points: intercepts, highs and lows, crossings — never an asymptote', () => {
  const pts = plain(G.specialPoints(x => x * x - 4, -10, 10).map(p => `${p.kind} (${p.x}, ${p.y})`));
  assert.deepEqual(pts, ['y-intercept · low point (0, -4)', 'x-intercept (-2, 0)', 'x-intercept (2, 0)']);
  const cross = G.specialPoints(x => 2 * x + 1, -10, 10, [{ kind: 'y', f: x => x * x - 3 }]).filter(p => p.kind === 'crossing');
  assert.equal(cross.length, 2);
  assert.ok(near(cross[0].x, 1 - Math.sqrt(5), 1e-5) && near(cross[1].x, 1 + Math.sqrt(5), 1e-5), 'crossings at 1 ± √5');
  const tan = G.specialPoints(Math.tan, -2, 2).filter(p => p.kind.includes('x-intercept'));
  assert.deepEqual(plain(tan.map(p => p.x)), [0], 'tan crosses at 0, not at its asymptotes ±π/2');
  assert.equal(G.specialPoints(x => 1 / x, -5, 5).filter(p => p.kind.includes('x-intercept')).length, 0);
  const vert = G.specialPoints(x => x * x, -5, 5, [{ kind: 'x', at: 3 }]).find(p => p.kind === 'crossing');
  assert.deepEqual([vert.x, vert.y], [3, 9]);
  const sinPts = G.specialPoints(Math.sin, 0, 7);
  assert.ok(sinPts.some(p => p.kind === 'high point' && near(p.x, Math.PI / 2, 1e-5) && p.y === 1));
});

test('special points include off-grid tangencies and reject a near miss', () => {
  const tangent = x => (x - .123) ** 2;
  const points = G.specialPoints(tangent, -10, 10, [{ kind: 'y', f: () => 0 }]);
  const at = points.find(p => p.x === .123 && p.y === 0);
  assert.equal(at.kind, 'x-intercept · low point · crossing');
  assert.ok(!G.specialPoints(x => tangent(x) + .0001, -10, 10).some(p => p.kind.includes('x-intercept')));
});

test('the Calculator has a Graph mode, wired to Ask Knox, Learn and Learn graphs', () => {
  const calc = src('calc.js'), app = src('app.html'), css = src('calc.css');
  assert.match(calc, /<button type="button" class="kc-mode" data-mode="graph">Graph<\/button>/);
  assert.match(calc, /if \(st\.mode === 'graph'\) return; \/\/ the grapher has its own keys/);
  assert.match(calc, /window\.KnoxGraph\.mount\(box, \{ send: sendText \}\)/);
  assert.match(calc, /graph\(list\) \{ st\.mode = 'graph';/);
  assert.ok(app.indexOf('<script src="/calc-graph.js"></script>') < app.indexOf('<script src="/calc.js"></script>'), 'the grapher loads before the calculator');
  assert.match(app, /class="lg-open" data-graph="/);
  assert.match(app, /window\.KnoxCalc\.graph\(list\)/);
  assert.match(lab, /window\.knoxSimLab = \{[^}]*parseMath/);
  assert.match(css, /\.kc-wrap \.kc-screen\[hidden\]/);
  // The whole Graph card fits the window (no page wiggle), and the equation boxes have room between them.
  assert.match(css, /--kg-h: clamp\(260px, calc\(100vh \/ var\(--kz, 1\) - 322px\), 640px\)/);
  assert.match(css, /\.kg-stage \{ position: relative; min-width: 0; height: var\(--kg-h\);/);
  assert.match(css, /\.kg-rows \{ display: flex; flex-direction: column; gap: 10px; \}/);
  assert.match(css, /@media \(max-width: 768px\), \(max-width: 820px\) and \(hover: none\)[^{]*\{\n  \.kg \{ grid-template-columns: minmax\(0, 1fr\); \}/);
});

test('Graph mode has a full screen view (Jan): button, F key, Esc goes back first, hide the equations', () => {
  const g = src('calc-graph.js'), css = src('calc.css');
  assert.match(g, /data-act="big" aria-pressed="false" aria-label="Full screen"/);
  assert.match(g, /data-act="panel"/);
  assert.match(g, /e\.key === 'f' \|\| e\.key === 'F'/);
  // Esc leaves full screen before the app's Esc closes the whole Calculator (capture phase).
  assert.match(g, /if \(e\.key !== 'Escape' \|\| !big[^\n]*\n\s*e\.preventDefault\(\); e\.stopImmediatePropagation\(\); setBig\(false\);[^\n]*\n[^\n]*\n\s*\}, true\);/);
  assert.match(g, /function show\(\) \{ if \(!host\) return; if \(big\) setBig\(false\);/, 'opening the Calculator again starts at the usual size');
  assert.match(g, /if \(what && big\) setBig\(false\);/, 'Ask Knox / Explain it go back to the chat at the usual size');
  assert.equal(typeof G.fullScreen, 'function');
  assert.equal(G.isFullScreen, false);
  assert.match(css, /\.kg\.kg-big \{\s*position: fixed; inset: 0; z-index: 4000;/);
  assert.match(css, /\.kg\.kg-big\.kg-nopanel \.kg-side \{ display: none; \}/);
  assert.match(css, /env\(safe-area-inset-top\)/);
  assert.match(css, /#calcModal \.kc-wrap:has\(\.kg-big\) { z-index: auto; }/, 'above the phone top bar');
});
