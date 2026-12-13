import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import invite, { rewardInvite, INVITES_PER_MONTH } from '../api/_invite.js';
import { HOLD_MAX } from '../api/_bar.js';

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// In-memory Firestore with merge sets (enough for _invite.js and the bar grants).
function fakeDb() {
  const docs = new Map();
  const ref = path => ({ path, collection: c => ({ doc: d => ref(`${path}/${c}/${d}`) }) });
  const merge = (a, b) => {
    const out = { ...(a || {}) };
    for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' ? merge(out[k], v) : v;
    return out;
  };
  const snap = r => ({ exists: docs.has(r.path), data: () => docs.has(r.path) ? structuredClone(docs.get(r.path)) : undefined });
  return {
    docs,
    collection: c => ({ doc: d => ({ ...ref(`${c}/${d}`), get: async () => snap(ref(`${c}/${d}`)) }) }),
    runTransaction: async fn => fn({
      get: async r => snap(r),
      set: (r, v, o) => docs.set(r.path, structuredClone(o?.merge ? merge(docs.get(r.path), v) : v)),
    }),
  };
}
const T0 = Date.parse('2027-01-12T18:00:00Z');
const res = () => { const r = { code: 0, body: null, setHeader() {}, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; };
const auth = (uid, createdMsAgo = 3600e3) => ({
  verifyIdToken: async t => ({ uid: t }),
  getUser: async () => ({ metadata: { creationTime: new Date(Date.now() - createdMsAgo).toUTCString() } }),
});
const bar = (db, uid) => db.docs.get(`users/${uid}/usage/studyBar`) || {};

test('a friend\'s first real answer gives them a Boost and the inviter a Rush Hour, once', async () => {
  const db = fakeDb();
  db.docs.set('users/friend', { invitedBy: 'owner', inviteRewarded: false });
  const won = await rewardInvite(db, 'friend', T0);
  assert.deepEqual(won, { owner: 'owner', ownerGets: true });
  assert.equal(db.docs.get('users/friend').inviteRewarded, true);
  assert.deepEqual(db.docs.get('users/owner').invites, { month: '2027-01', count: 1, total: 1, awarded: 1 });
  assert.ok(bar(db, 'friend').boosts >= 1);
  assert.ok(bar(db, 'owner').rush >= 1);
  const rushBefore = bar(db, 'owner').rush, boostsBefore = bar(db, 'friend').boosts;
  assert.equal(await rewardInvite(db, 'friend', T0 + 1000), null, 'only once per friend');
  assert.equal(bar(db, 'owner').rush, rushBefore);
  assert.equal(bar(db, 'friend').boosts, boostsBefore);
});

test('nothing happens for students who were not invited', async () => {
  const db = fakeDb();
  db.docs.set('users/solo', { plan: 'free' });
  assert.equal(await rewardInvite(db, 'solo', T0), null);
  assert.equal(db.docs.has('users/solo/usage/studyBar'), false);
});

test('the inviter earns up to 5 Rush Hours a month; friends still get their Boost', async () => {
  const db = fakeDb();
  for (let i = 0; i < INVITES_PER_MONTH + 2; i++) {
    db.docs.set(`users/f${i}`, { invitedBy: 'owner', inviteRewarded: false });
    await rewardInvite(db, `f${i}`, T0 + i);
    assert.ok(bar(db, `f${i}`).boosts >= 1, 'every friend gets a Boost');
  }
  assert.equal(INVITES_PER_MONTH, 5);
  assert.deepEqual(db.docs.get('users/owner').invites, { month: '2027-01', count: 5, total: 7, awarded: 5 });
  assert.ok(bar(db, 'owner').rush <= HOLD_MAX);
  // A new month starts the count again.
  db.docs.set('users/feb', { invitedBy: 'owner', inviteRewarded: false });
  const won = await rewardInvite(db, 'feb', Date.parse('2027-02-03T18:00:00Z'));
  assert.equal(won.ownerGets, true);
  assert.deepEqual(db.docs.get('users/owner').invites, { month: '2027-02', count: 1, total: 8, awarded: 6 });
});

test('the invite link is made once, only when asked for', async () => {
  const db = fakeDb();
  let r = res();
  await invite({ method: 'GET', headers: { authorization: 'Bearer me' }, query: {} }, r, { db, auth: auth('me') });
  assert.equal(r.code, 200);
  assert.equal(r.body.code, '', 'looking at the bar panel does not make a code');
  assert.equal(r.body.max, 5);
  r = res();
  await invite({ method: 'GET', headers: { authorization: 'Bearer me' }, query: { make: '1' } }, r, { db, auth: auth('me') });
  assert.match(r.body.code, /^[A-Za-z0-9]{8}$/);
  assert.equal(db.docs.get(`inviteCodes/${r.body.code}`).owner, 'me');
  const first = r.body.code;
  r = res();
  await invite({ method: 'GET', headers: { authorization: 'Bearer me' }, query: { make: '1' } }, r, { db, auth: auth('me') });
  assert.equal(r.body.code, first, 'same link every time');
  r = res();
  await invite({ method: 'GET', headers: {}, query: {} }, r, { db, auth: auth('me') });
  assert.equal(r.code, 401);
});

test('only a new account can claim a friend\'s invite, and never its own', async () => {
  const db = fakeDb();
  db.docs.set('inviteCodes/ABCD2345', { owner: 'owner' });
  const claim = async (uid, code, age) => { const r = res(); await invite({ method: 'POST', headers: { authorization: 'Bearer ' + uid }, body: { code } }, r, { db, auth: auth(uid, age) }); return r; };
  let r = await claim('old', 'ABCD2345', 10 * 864e5);
  assert.equal(r.code, 409); assert.equal(r.body.old, true);
  assert.equal(db.docs.get('users/old'), undefined);
  r = await claim('owner', 'ABCD2345');
  assert.equal(r.code, 409);
  r = await claim('new', 'nope');
  assert.equal(r.code, 400);
  r = await claim('new', 'ZZZZ2345');
  assert.equal(r.code, 404);
  r = await claim('new', 'ABCD2345');
  assert.equal(r.code, 200);
  assert.equal(db.docs.get('users/new').invitedBy, 'owner');
  assert.equal(db.docs.get('users/new').inviteRewarded, false);
  db.docs.set('inviteCodes/WXYZ2345', { owner: 'other' });
  r = await claim('new', 'WXYZ2345');
  assert.equal(r.body.already, true);
  assert.equal(db.docs.get('users/new').invitedBy, 'owner', 'the first invite sticks');
});

test('invites are wired into asking, the app, and the landing page', () => {
  const ask = src('api/ask.js'), me = src('api/me.js'), app = src('app.html'), jan = src('january.js'), index = src('index.html'), rules = src('firestore.rules');
  assert.match(ask, /userData\?\.invitedBy && userData\.inviteRewarded === false[^]*rewardInvite\(db, uid\)/);
  assert.match(ask, /inviteBonus \? \{ inviteBonus: true \}/);
  assert.match(me, /route === "invite"\) return invite\(/);
  assert.match(app, /class="bst-box inv"/);
  assert.match(app, /data\.inviteBonus && window\.currentUser\?\.uid === requestUid/);
  assert.match(jan, /\/\?invite=\$\{/);
  assert.match(index, /knoxInvite/);
  // Invite fields stay server-only.
  assert.match(rules, /return \['lastActiveAt', 'firstSeenAt'\];/);
  assert.doesNotMatch(rules, /inviteCodes/);
});

test('several files stay separate: pill, sent message and saved chats', () => {
  const app = src('app.html');
  assert.match(app, /MAX_DOCS_PER_MESSAGE = 5/);
  assert.match(app, /function combineDocs\(/);
  assert.match(app, /===== File: /);
  assert.match(app, /window\.knoxAppendSentFiles = \(bubble, names\)/);
  assert.match(app, /\(window\._appDoc\.files \|\| \[window\._appDoc\]\)\.map\(f => f\.name\)/);
  assert.match(app, /sentDocs\[1\]\.split\(' · '\)/);
  assert.match(app, /e\.dataTransfer\.files/);
  const re = /^📄 (.+?)(?: — ([\s\S]*))?$/;
  assert.deepEqual(re.exec('📄 a.pdf · b.docx — sum these\nup').slice(1), ['a.pdf · b.docx', 'sum these\nup']);
  assert.deepEqual(re.exec('📄 a.pdf · b.docx').slice(1, 2), ['a.pdf · b.docx']);
});

test('guide and notification buttons stay inside their cards', () => {
  const tour = src('tour.js'), css = src('january.css');
  // Long tours: dots on top, buttons on their own row when they don't fit.
  assert.match(tour, /fd\.offsetWidth \+ fb\.offsetWidth \+ 10 > foot\.clientWidth\) foot\.classList\.add\('kt-wide'\)/);
  // A part cut off by the bar panel's scroll is brought fully into view first.
  assert.match(tour, /if \(seen && !fullyShown\(seen\)\) \{ seen\.scrollIntoView\(\{ block: 'center' \}\)/);
  // Three notification buttons: the third gets its own row.
  assert.match(css, /\.kn-btns \{ display: flex; flex-wrap: wrap;/);
  assert.match(css, /\.kn-btns > \.kn-btn:nth-child\(3\) \{ flex-basis: 100%; \}/);
  assert.match(css, /\.kn-btn \{ flex: 1 1 0; min-width: 0;/);
});

test('preview and private version show the January guide, never December\'s', () => {
  const tour = src('tour.js');
  assert.match(tour, /const news = older && !onPreview && today\(\) >= '2026-12-01'/);
  assert.match(tour, /const jan = older && \(\(today\(\) >= '2027-01-01' && today\(\) <= '2027-01-31'\) \|\| onPreview\)/);
});

test('a failed bar read leaves an invite claim pending and the next answer grants both rewards once', async () => {
  const db = fakeDb();
  db.docs.set('users/f', { invitedBy: 'owner', inviteRewarded: false });
  const run = db.runTransaction;
  db.runTransaction = fn => run(tx => fn({ ...tx, get: ref => {
    if (ref.path === 'users/owner/usage/studyBar') throw Error('temporarily offline');
    return tx.get(ref);
  }}));
  await assert.rejects(rewardInvite(db, 'f', T0), /offline/);
  assert.equal(db.docs.get('users/f').inviteRewarded, false);
  assert.equal(db.docs.size, 1);
  db.runTransaction = run;
  assert.ok(await rewardInvite(db, 'f', T0));
  assert.equal(await rewardInvite(db, 'f', T0), null);
  assert.equal(bar(db, 'f').boosts, 3);
  assert.equal(bar(db, 'owner').rush, 1);
});
