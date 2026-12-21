// Arrows in equations: \left and \right (big brackets) must not eat the front of
// \rightarrow, \leftarrow or \rightleftharpoons (answers read "2H₂ + O₂ arrow 2H₂O").
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { memoryPrompt, memoryOf } from '../api/_memory.js';

const cut = (file, from, last) => {
  const s = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const a = s.indexOf(from), f = s.indexOf('function ' + last, a);
  return s.slice(a, s.indexOf('\n}\n', f) + 3);
};
const answer = new Function(cut('api/ask.js', '// ── LaTeX → plain-text', 'cleanLatexAnswer') + ';return cleanLatexAnswer')();
const paste = new Function(cut('app.html', 'const KNOWN_LATEX_COMMANDS', 'cleanPastedMath') + ';return { looksLikeLatex, cleanPastedMath }')();

const EXAMPLES = [
  ['2H_2 + O_2 \\rightarrow 2H_2O', '2H₂ + O₂ → 2H₂O'],
  ['N_2 + 3H_2 \\rightleftharpoons 2NH_3', 'N₂ + 3H₂ ⇌ 2NH₃'],
  ['A \\longrightarrow B', 'A → B'],
  ['x \\leftarrow y', 'x ← y'],
  ['A \\Leftrightarrow B', 'A ⇔ B'],
  ['CaCO_3 \\xrightarrow{heat} CaO + CO_2', 'CaCO₃ (heat) → CaO + CO₂'],
  ['\\left(x + 1\\right)', '(x + 1)'],
  ['\\left. x \\right|', ' x |'],
];

test('arrows stay arrows in Knox\'s answers, and big brackets still work', () => {
  for (const [tex, plain] of EXAMPLES) assert.equal(answer('$$' + tex + '$$'), plain, tex);
});

test('the paste box cleans them the same way', () => {
  for (const [tex, plain] of EXAMPLES) assert.equal(paste.cleanPastedMath(tex).trim(), plain.trim(), tex);
  assert.ok(paste.looksLikeLatex('N_2 \\rightleftharpoons NH_3'));
});

test('visual learners never get asked for a table (no answer page can draw one)', () => {
  const p = memoryPrompt(memoryOf({ memory: { about: { learn: ['visual'] } } }), '2027-01-12');
  assert.match(p, /side-by-side list \(never a Markdown table/);
});
