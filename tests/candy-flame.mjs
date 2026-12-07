import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CANDY_START, candyOn, hasSlime, discordFlames, linkUpdate, unlinkUpdate } from '../api/_discord-flame.js';

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const BEFORE = Date.parse('2026-12-08T20:00:00Z'), AFTER = Date.parse('2026-12-12T20:00:00Z');
const live = fn => { const v = process.env.VERCEL_ENV; delete process.env.VERCEL_ENV; try { return fn(); } finally { if (v === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = v; } };

test('the Candy Cane takes over at midnight Pacific, Friday Dec 11', () => live(() => {
  assert.equal(new Date(CANDY_START).toISOString(), '2026-12-11T08:00:00.000Z');
  assert.equal(candyOn(CANDY_START - 1), false);
  assert.equal(candyOn(CANDY_START), true);
}));

test('students linked before Dec 11 keep Slime and get the Candy Cane too', () => live(() => {
  const old = { discordId: 'd1' }; // links from before December have no date
  assert.deepEqual(discordFlames(old, BEFORE), ['slime']);
  assert.deepEqual(discordFlames(old, AFTER), ['slime', 'candy']);
  const dec8 = { discordId: 'd2', discordLinkedAt: new Date(BEFORE).toISOString() };
  assert.deepEqual(discordFlames(dec8, AFTER), ['slime', 'candy']);
}));

test('new links from Dec 11 get only the Candy Cane, and it goes on their streak', () => live(() => {
  const { update, slime, candy } = linkUpdate({}, 'd3', AFTER);
  assert.equal(slime, false); assert.equal(candy, true);
  assert.equal(update.flameStyle, 'candy');
  assert.equal(update.slimeEarned, undefined);
  assert.deepEqual(discordFlames({ ...update }, AFTER), ['candy']);
  // Before Dec 11 a first link still turns on the Slime Flame.
  const early = linkUpdate({}, 'd4', BEFORE);
  assert.equal(early.update.flameStyle, 'slime'); assert.equal(early.update.slimeEarned, true);
}));

test('unlinking turns the Discord flames off; relinking later brings Slime back', () => live(() => {
  const user = { discordId: 'd5', flameStyle: 'slime' };
  const off = unlinkUpdate(user, AFTER);
  assert.deepEqual(off, { slimeEarned: true, flameStyle: 'classic' });
  const unlinked = { ...off };
  assert.deepEqual(discordFlames(unlinked, AFTER), []);
  const { update } = linkUpdate(unlinked, 'd5', AFTER);
  assert.deepEqual(discordFlames({ ...unlinked, ...update }, AFTER), ['slime', 'candy']);
  // A legacy member re-running /link after Dec 11 keeps Slime.
  const again = linkUpdate({ discordId: 'd6' }, 'd6', AFTER).update;
  assert.equal(again.slimeEarned, true);
  assert.equal(again.flameStyle, undefined, 'not a first link: their flame choice stays');
  assert.ok(hasSlime({ discordId: 'd6', ...again }));
  // A Slime code they redeemed stays on after unlinking.
  assert.deepEqual(unlinkUpdate({ discordId: 'd7', flameStyle: 'slime', flameStyles: ['slime'] }, AFTER), { slimeEarned: true });
}));

test('the Candy Cane Flame is wired into the site, the landing page and the bot', () => {
  const fest = src('api/flame-fest.js'), link = src('api/_discord-link.js'), ff = src('flamefest.js'), css = src('flamefest.css'), app = src('app.html'), index = src('index.html'), bot = src('discord-bot/src/ask.js');
  assert.match(fest, /"ruby", "candy"\]/);
  assert.match(fest, /\.\.\.discordFlames\(data\)/);
  assert.match(link, /linkUpdate\(user, discordId\)/);
  assert.match(link, /unlinkUpdate\(user\)/);
  assert.match(ff, /const CANDY = '<svg class="candy-flame"/);
  assert.match(ff, /candy: 'legendary'/);
  assert.match(css, /@keyframes candyTwist/);
  assert.match(app, /if \(data\.candy\)/);
  assert.match(app, /window\.knoxDiscordFlame\?\.\(\)/);
  assert.match(index, /data-dflame="candy"/);
  assert.match(bot, /CANDY_START = Date\.parse\('2026-12-11T08:00:00Z'\)/);
});
