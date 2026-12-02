import test from 'node:test';
import assert from 'node:assert/strict';
import handoff, { HANDOFF_TTL_MS } from '../api/_handoff.js';

const NOW = 1_800_000_000_000;
function setup() {
  const data = new Map();
  const db = {
    collection: c => ({ doc: k => ({ path: c + '/' + k, async set(v) { data.set(c + '/' + k, v); } }) }),
    async runTransaction(fn) {
      return fn({
        async get(r) { return { exists: data.has(r.path), data: () => data.get(r.path) }; },
        delete(r) { data.delete(r.path); },
      });
    },
  };
  const auth = {
    async verifyIdToken(t) { if (t !== 'good') throw Error('bad'); return { uid: 'amy' }; },
    async createCustomToken(uid) { return 'custom-' + uid; },
  };
  return { db, auth, data };
}
function call(fn, req) {
  return new Promise(resolve => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); } };
    fn(req, res);
  });
}
const code = 'A'.repeat(32);

test('the app gets a one-time code; the website trades it once for the same account', async () => {
  const s = setup();
  const a = await call((req, res) => handoff(req, res, { ...s, now: NOW, newCode: () => code }), { method: 'POST', query: { route: 'handoff' }, headers: { authorization: 'Bearer good' } });
  assert.equal(a.code, 200); assert.equal(a.body.code, code);
  assert.ok(![...s.data.keys()].some(k => k.includes(code)), 'only a hash is stored');
  const b = await call((req, res) => handoff(req, res, { ...s, now: NOW + 1000 }), { method: 'POST', query: { route: 'handoff-redeem' }, body: { code } });
  assert.deepEqual([b.code, b.body.uid, b.body.customToken], [200, 'amy', 'custom-amy']);
  const again = await call((req, res) => handoff(req, res, { ...s, now: NOW + 2000 }), { method: 'POST', query: { route: 'handoff-redeem' }, body: { code } });
  assert.equal(again.code, 400);
});

test('expired codes, bad codes and missing sign-in are refused', async () => {
  const s = setup();
  const noAuth = await call((req, res) => handoff(req, res, { ...s, now: NOW }), { method: 'POST', query: { route: 'handoff' }, headers: {} });
  assert.equal(noAuth.code, 401);
  const badAuth = await call((req, res) => handoff(req, res, { ...s, now: NOW }), { method: 'POST', query: { route: 'handoff' }, headers: { authorization: 'Bearer nope' } });
  assert.equal(badAuth.code, 401);
  await call((req, res) => handoff(req, res, { ...s, now: NOW, newCode: () => code }), { method: 'POST', query: { route: 'handoff' }, headers: { authorization: 'Bearer good' } });
  const late = await call((req, res) => handoff(req, res, { ...s, now: NOW + HANDOFF_TTL_MS + 1 }), { method: 'POST', query: { route: 'handoff-redeem' }, body: { code } });
  assert.equal(late.code, 400);
  assert.equal(s.data.size, 0, 'an expired code is removed too');
  const junk = await call((req, res) => handoff(req, res, { ...s, now: NOW }), { method: 'POST', query: { route: 'handoff-redeem' }, body: { code: '../x' } });
  assert.equal(junk.code, 400);
  const get = await call((req, res) => handoff(req, res, { ...s, now: NOW }), { method: 'GET', query: { route: 'handoff' }, headers: {} });
  assert.equal(get.code, 405);
});

// ── The page side (/app-handoff.js): retries, waits, cleans the address ──
import { appHandoff } from '../app-handoff.js';
import { readFileSync } from 'node:fs';

function page(search) {
  globalThis.location = { search, pathname: '/about', hash: '#pricing' };
  const seen = [];
  globalThis.history = { state: null, replaceState(_s, _t, url) { seen.push(url); } };
  return seen;
}
const fakeAuth = (uid = null) => {
  const a = { currentUser: uid ? { uid } : null, signed: [], async authStateReady() {} };
  return a;
};
const signIn = async (a, token) => { a.signed.push(token); a.currentUser = { uid: token.replace('custom-', '') }; };
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const noWait = async () => {};

test('page handoff: no code does nothing', () => {
  page('?plan=mega');
  assert.equal(appHandoff(fakeAuth(), signIn, { fetchImpl: () => assert.fail('no fetch') }), null);
});

test('page handoff: signs in, and the code leaves the address bar at once', async () => {
  const urls = page('?plan=mega&handoff=' + code);
  const a = fakeAuth();
  const done = appHandoff(a, signIn, { fetchImpl: async () => reply(200, { uid: 'amy', customToken: 'custom-amy' }), wait: noWait });
  assert.deepEqual(urls, ['/about?plan=mega#pricing']);
  assert.equal(await done, true);
  assert.deepEqual(a.signed, ['custom-amy']);
});

test('page handoff: a waking server (503 or offline) gets a second try', async () => {
  for (const first of [() => reply(503, {}), () => { throw new TypeError('Load failed'); }]) {
    page('?handoff=' + code);
    const a = fakeAuth(); let calls = 0;
    const done = appHandoff(a, signIn, { fetchImpl: async () => (++calls === 1 ? first() : reply(200, { uid: 'amy', customToken: 'custom-amy' })), wait: noWait });
    assert.equal(await done, true);
    assert.equal(calls, 2);
  }
});

test('page handoff: a used or expired code stops (no retry), twice failing gives up', async () => {
  page('?handoff=' + code);
  let calls = 0;
  assert.equal(await appHandoff(fakeAuth(), signIn, { fetchImpl: async () => { calls++; return reply(400, { error: 'That link has expired.' }); }, wait: noWait }), false);
  assert.equal(calls, 1);
  page('?handoff=' + code);
  calls = 0;
  const warn = console.warn; console.warn = () => {};
  assert.equal(await appHandoff(fakeAuth(), signIn, { fetchImpl: async () => { calls++; return reply(503, {}); }, wait: noWait }), false);
  console.warn = warn;
  assert.equal(calls, 2);
});

test('page handoff: already signed in as that account → no second sign-in', async () => {
  page('?handoff=' + code);
  const a = fakeAuth('amy');
  assert.equal(await appHandoff(a, signIn, { fetchImpl: async () => reply(200, { uid: 'amy', customToken: 'custom-amy' }), wait: noWait }), true);
  assert.deepEqual(a.signed, []);
});

test('page handoff: the landing and the study app wait for it before showing "signed out"', () => {
  for (const [file, version] of [['index.html', 'landingAuthVersion'], ['app.html', 'authLoadVersion']]) {
    const html = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.match(html, /import \{ appHandoff \} from ["']\/app-handoff\.js["']/, file);
    assert.match(html, /const appHandoffDone = appHandoff\(auth, signInWithCustomToken\);/, file);
    assert.ok(html.includes(`if (appHandoffDone && await appHandoffDone && loadVersion !== ${version}) return;`), file);
    assert.doesNotMatch(html, /fetch\('\/api\/me\?route=handoff-redeem'/, file + ' uses the shared helper');
  }
});
