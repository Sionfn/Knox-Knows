// The Terms say Knox is for 13 and up, so the landing speaks to middle school through college
// (user, Dec 15: kid accounts under 13 come later, with a parent's OK and a lawyer's review).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('the landing says middle school to college, not K-12 or elementary', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../landing.js', import.meta.url), 'utf8');
  assert.ok(!/K-12|elementary/i.test(html), 'no K-12 or Elementary on the landing');
  assert.ok(!/^\s*elementary:/m.test(js), 'no Elementary sample questions');
  assert.match(html, /<span class="kl-eyebrow">Middle school to college<\/span>/);
  assert.match(html, /<button class="on" data-grade="middle" role="tab">Middle school<\/button>/);
  assert.match(readFileSync(new URL('../terms.html', import.meta.url), 'utf8'), /at least <strong>13 years old<\/strong>/);
});
