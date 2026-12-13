// The sidebar Discord card (user, Dec 13): "Your Candy Cane Flame is unlocked" ran under the
// card's arrow, because the sidebar never wraps text. Lines stay short, and a long one stops with "…".
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const app = readFileSync(new URL('../app.html', import.meta.url), 'utf8');

test('Discord card lines fit next to the arrow', () => {
  assert.match(app, /linked \? `\$\{name\} is yours` : 'Then type \/link to unlock it';/);
  assert.match(app, /<span>Then type \/link to unlock it<\/span>/);
  assert.doesNotMatch(app, /is unlocked`|Join, then type \/link to unlock it/);
  // "Candy Cane Flame is yours" is the longest line; it has to fit the card's text room (~150px at 11px).
  assert.ok('Candy Cane Flame is yours'.length <= 28 && 'Then type /link to unlock it'.length <= 28);
  assert.match(app, /\.sidebar-extension-copy strong, \.sidebar-extension-copy span \{ overflow: hidden; text-overflow: ellipsis; \}/);
});
