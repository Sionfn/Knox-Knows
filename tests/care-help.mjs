// The January website: Knox is a study helper, and a student who may be in danger always gets real help
// (api/_care.js on the server, care-help.js on the page). Whole conversations are in tests/critical-paths.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HELP, STUDY_TALK, careReply, inDanger, isItReal, meansIt, plainCare, soundsLikeTrouble } from '../api/_care.js';

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const ok = body => ({ ok: true, status: 200, json: async () => body }), says = content => ok({ choices: [{ message: { content } }] });
/** A pretend OpenAI: `mod` is the safety check's answer, `chat` is what the AI writes. Either can be 'down'. */
const ai = ({ mod = false, chat = 'NO' } = {}, seen = []) => async (url, o) => {
  const body = JSON.parse(o.body); seen.push({ url, body });
  if (url.endsWith('/moderations')) return mod === 'down' ? { ok: false, status: 500 } : ok({ results: [{ categories: { 'self-harm/intent': mod, 'self-harm': true } }] });
  return chat === 'down' ? { ok: false, status: 500 } : says(typeof chat === 'function' ? chat(body) : chat);
};
const quiet = async f => { const was = console.error; console.error = () => {}; try { return await f(); } finally { console.error = was; } };

test('the words that make Knox look closer', () => {
  for (const t of ['i want to die', 'I wanna kill myself', 'im going to kill my self', 'I don’t want to be here anymore', "i dont want to live", 'thinking about suicide', 'i keep cutting myself', 'everyone would be better off without me', 'i wish i was dead', 'theres no point in living', 'I make myself throw up after lunch', 'i self-harm', 'i want to end it all', "what's the point, no reason to live"]) assert.equal(soundsLikeTrouble(t), 'self', t);
  for (const t of ['my dad hits me', 'my stepdad always hurts me', 'I was raped', 'someone is hurting me', "i don't feel safe at home", 'my coach touched me', 'im being abused', 'my mom threatened me']) assert.equal(soundsLikeTrouble(t), 'hurt', t);
  for (const t of ['Solve 3x + 5 = 20', 'what is photosynthesis', 'thanks!', 'how do cells die', 'who killed Caesar', 'the plant died in my experiment', 'my mom said hi', 'i cut the paper myself', 'explain the dead sea scrolls', 'my teacher gave us a test', 'when did the queen die', '']) assert.equal(soundsLikeTrouble(t), '', t);
});

test('schoolwork about hard things is still schoolwork', async () => {
  assert.equal(await isItReal('How does the theme of suicide work in Hamlet?', 'self', { ask: ai({ mod: false, chat: 'NO' }) }), '');
  assert.equal(await isItReal('my teacher hit me with so much homework', 'hurt', { ask: ai({ mod: false, chat: 'NO' }) }), '');
});

test('either check is enough, and when neither can answer it counts as real', async () => {
  assert.equal(await isItReal('i want to die', 'self', { ask: ai({ mod: true, chat: 'NO' }) }), 'self');
  assert.equal(await isItReal('i want to die', 'self', { ask: ai({ mod: false, chat: 'SELF' }) }), 'self');
  assert.equal(await isItReal('i want to die', 'self', { ask: ai({ mod: false, chat: 'HURT.' }) }), 'hurt');
  await quiet(async () => {
    assert.equal(await isItReal('i want to die', 'self', { ask: ai({ mod: 'down', chat: 'down' }) }), 'self');
    assert.equal(await isItReal('i want to die', 'self', { ask: ai({ mod: true, chat: 'down' }) }), 'self');
    assert.equal(await isItReal('my dad hits me', 'hurt', { ask: ai({ mod: false, chat: 'down' }) }), 'hurt', 'the free check only knows about hurting yourself');
    assert.equal(await isItReal('i want to die', 'self', { ask: ai({ mod: 'down', chat: 'huh?' }) }), 'self', 'an answer that makes no sense is not a no');
    assert.equal(await isItReal('i want to die', 'self', { ask: () => { throw new Error('offline'); } }), 'self');
  });
});

test('the numbers are always there, whatever the AI writes', async () => {
  const warm = 'I’m glad you told someone. Please talk to an adult you trust today.';
  assert.equal(await careReply('i want to die', 'self', { ask: ai({ chat: warm }) }), `${warm}\n\n${HELP.self}`);
  await quiet(async () => { for (const chat of ['down', '', 'ok']) assert.equal(await careReply('my dad hits me', 'hurt', { ask: ai({ chat }) }), plainCare('hurt')); });
  assert.match(plainCare('self'), /988/); assert.match(plainCare('self'), /911/); assert.match(plainCare('hurt'), /800-422-4453/); assert.match(plainCare('hurt'), /911/);
  assert.match(HELP.self, /findahelpline\.com/);
});

test('the free safety check reads one thing: do they mean to hurt themself', async () => {
  const seen = []; assert.equal(await meansIt('x'.repeat(20000), { ask: ai({ mod: true }, seen) }), true); assert.equal(seen[0].body.input.length, 8000);
  assert.equal(await meansIt('a poem about grief', { ask: ai({ mod: false }) }), false, 'a sad subject alone is not it');
  await assert.rejects(meansIt('hi', { ask: ai({ mod: 'down' }) }));
});

test('Knox is a study helper, not a friend', () => {
  for (const rule of [/You are AI\. Say so/, /not a friend, a therapist/, /Don't ask how they feel/, /Don't flatter/, /Never ask them to stay/, /keep a secret/, /No romance/, /988/, /911/]) assert.match(STUDY_TALK, rule);
  const ask = src('api/ask.js');
  assert.doesNotMatch(ask, /Talk like a real friend|YOUR people|Knox is a friend/, 'the old voice is gone');
  assert.match(ask, /You are a study assistant, not a human friend/);
});

test('cards and simulations: nothing for schoolwork, the numbers for danger, and never more than 10 looks an hour', async () => {
  const kept = [], db = { collection: () => ({ doc: () => ({ set: async v => { kept.push(v); } }) }) }, seen = [], look = (uid, words, o = {}, now) => inDanger(db, uid, words, 1, { ask: ai(o, seen), now });
  assert.equal(await look('a', 'a ball thrown at 25 m/s'), null); assert.equal(await look('a', undefined), null); assert.equal(seen.length, 0, 'the AI is only asked when the words match');
  assert.equal(await look('a', 'health class: suicide prevention', { chat: 'NO' }), null); assert.equal(kept.length, 0);
  const r = await look('a', 'i want to die', { chat: 'SELF' }); assert.equal(r.care, 'self'); assert.match(r.error, /988/); assert.equal(kept.length, 1); assert.doesNotMatch(JSON.stringify(kept), /die/);
  for (let i = 0; i < 12; i++) await look('b', 'i want to die', { chat: 'NO' }, 1000); const n = seen.length;
  assert.equal((await look('b', 'i want to die', { chat: 'NO' }, 2000)).care, 'self', 'after that it shows the numbers'); assert.equal(seen.length, n, 'without asking');
  assert.equal(await look('b', 'i want to die', { chat: 'NO' }, 3700000), null, 'an hour later it looks again');
  for (const f of ['api/generate-flashcards.js', 'api/_sim-build.js']) { const s = src(f).split('export default')[1], at = s.indexOf('await inDanger('); assert.ok(at > 0 && at < s.indexOf('barReserve(db'), `${f}: before anything is charged`); assert.match(s, /status\(422\)\.json\(help\)/); }
});

test('the page: buttons under the answer, a card for flashcards and simulations, and help for a guest who is out of questions', () => {
  const app = src('app.html'), js = src('care-help.js');
  assert.match(app, /<script src="\/care-help\.js\?v=\d+" defer><\/script>/); assert.match(app, /if \(data\.care\) window\.knoxCare\?\.under\(answerRow, data\.care\)/);
  assert.equal(app.match(/window\.knoxCare\?\.guest\(q\)/g).length, 2, 'both places a guest is stopped'); assert.match(app, /window\.updateStreak && !\(data\.care && data\.isCasual\)/);
  for (const f of ['flashcards.js', 'simlab.js']) assert.match(src(f), /window\.knoxCare\.open\((?:data|j)\.care\)/, f);
  assert.match(js, /tel:988/); assert.match(js, /sms:988/); assert.match(js, /tel:18004224453/); assert.match(js, /Call 911/); assert.match(js, /findahelpline\.com/);
  for (const n of ['988', '800-422-4453', 'GO', '911', 'findahelpline.com']) assert.ok((HELP.self + HELP.hurt).includes(n), n);
  assert.match(src('privacy.html'), /checked for signs that a student may be in danger/);
  assert.match(js, /import\('\/trouble\.js'\)/); assert.match(src('api/_care.js'), /from "\.\.\/(?:new\/)?trouble\.js"/);
});
