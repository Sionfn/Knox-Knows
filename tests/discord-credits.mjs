// The Discord bot uses the same Knox credits as the website: a linked member
// asks as their Knox account. These checks read api/ask.js, like sims.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const ask = readFileSync(new URL('../api/ask.js', import.meta.url), 'utf8');

test('a linked Discord member asks as their Knox account (same credits, plan and streak)', () => {
  // Only for bot requests, found through the /link record and checked both ways.
  assert.match(ask, /const botMember = isBot && typeof req\.body\?\.discordUserId === 'string'/);
  assert.match(ask, /collection\("discordAccounts"\)\.doc\(botMember\)/);
  assert.match(ask, /user\.data\(\)\.discordId === botMember/);
  // Website sign-ins are untouched: the lookup only fills uid for the bot.
  assert.ok(ask.indexOf('const botMember') > ask.indexOf('decoded.uid'));
  assert.ok(ask.indexOf('const botMember') < ask.indexOf('const isGuest = !uid && !isBot;'));
});

test('bot lesson replies and Teach me this are free; everything else is charged like the website', () => {
  assert.match(ask, /const botFree = isBot && \(req\.body\.alreadyPaid === true \|\| \(learnMode && Array\.isArray\(history\) && history\.length > 0\)\);/);
  assert.match(ask, /if \(!isLearnFollowUp && !lessonFree && !botFree\) \{/); // (lessonFree: a Whiteboard lesson's Keep going, website only)
  assert.match(ask, /typeof req\.body\.alreadyPaid !== 'boolean'/);
});

test('the bot hears how many credits are left, and a linked question is counted once', () => {
  assert.match(ask, /if \(isBot\) creditsLeft = usage\.charge\?\.kind === 'free' \? usage\.remaining : null;/);
  assert.match(ask, /\.\.\.\(isBot \? \{ discord: \{ linked: !!uid, tier,/);
  assert.match(ask, /if \(isBot && !uid && !casual\) keeping\.push\(recordDailyUsage\(null\)\);/);
});
