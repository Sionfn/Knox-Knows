// The Terms say Knox is for 13 and up, so the landing speaks to middle school through college
// (user, Dec 15: kid accounts under 13 come later, with a parent's OK and a lawyer's review).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('the landing says from the basics to college, speaks to parents about younger kids, and has no Elementary grade', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../landing.js', import.meta.url), 'utf8');
  // Level, not age (user, Dec 15): "the basics", and one line for parents. No Elementary grade or "K-12".
  assert.ok(!/K-12/i.test(html), 'no K-12 on the landing');
  assert.deepEqual(html.match(/elementary/gi), ['elementary'], 'elementary only in the line for parents');
  assert.match(html, /<b style="color:var\(--text\)">Helping a younger kid\?<\/b> Parents use Knox to explain elementary homework too\.<\/p>/);
  assert.ok(!/^\s*elementary:/m.test(js), 'no Elementary sample questions');
  assert.match(html, /<span class="kl-eyebrow">From the basics to college<\/span>/);
  assert.match(html, /<button class="on" data-grade="middle" role="tab">Middle school<\/button>/);
  assert.match(readFileSync(new URL('../terms.html', import.meta.url), 'utf8'), /at least <strong>13 years old<\/strong>/);
});
