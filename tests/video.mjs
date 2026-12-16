// Knox finds a YouTube video (January 2027): api/_video.js, its use in api/ask.js
// and the card in app.html.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { seconds, pickVideo, videoLine, resolveVideos, historyVideoLines, findVideo, normalQuery, videoRoute } from '../api/_video.js';

const item = (id, over = {}) => ({
  id,
  snippet: { title: 'How Photosynthesis Works', channelTitle: 'Some Channel', liveBroadcastContent: 'none', ...over.snippet },
  contentDetails: { duration: 'PT6M10S', contentRating: {}, ...over.contentDetails },
  status: { embeddable: true, privacyStatus: 'public', uploadStatus: 'processed', ...over.status },
  statistics: { viewCount: '250000', ...over.statistics },
});
// The website's parser for the line (app.html), so both ends always agree.
const app = readFileSync('app.html', 'utf8');
const parseFound = new Function(app.match(/function parseFoundVideo\(value\) \{[\s\S]*?\n\}/)[0] + '; return parseFoundVideo;')();

test('YouTube times, and the line Knox\'s answer gets (the website reads it back exactly)', () => {
  assert.equal(seconds('PT8M32S'), 512);
  assert.equal(seconds('PT1H2M3S'), 3723);
  assert.equal(seconds('PT45S'), 45);
  assert.equal(seconds('nope'), 0);
  const v = { id: 'abcDEF12345', title: 'Photosynthesis', channel: 'Khan Academy', seconds: 512 };
  assert.equal(videoLine(v), 'Video: Photosynthesis — Khan Academy · 8:32 · youtu.be/abcDEF12345');
  assert.deepEqual(parseFound(videoLine(v).slice(7)), { title: 'Photosynthesis', channel: 'Khan Academy', len: '8:32', id: 'abcDEF12345' });
  // Titles with the line's own separators (or HTML bits) can't break it.
  const odd = pickVideo([item('zzzzzzzzzzz', { snippet: { title: 'Cells — Part 1 · Intro | <b>Biology</b> &amp; more\nnow', channelTitle: 'Khan Academy' } })]);
  assert.equal(odd.title, 'Cells - Part 1 - Intro - b Biology /b & more now');
  assert.ok(parseFound(videoLine(odd).slice(7)), 'still reads back');
  assert.equal(parseFound('Photosynthesis — Khan Academy · 8:32 · youtu.be/short'), null, 'a real 11-letter video ID only');
});

test('only a good video: public, plays on other sites, not age-restricted or live, 1–25 minutes; teaching channels first', () => {
  const bad = [
    item('aaaaaaaaaaa', { status: { embeddable: false } }),
    item('bbbbbbbbbbb', { contentDetails: { contentRating: { ytRating: 'ytAgeRestricted' } } }),
    item('ccccccccccc', { contentDetails: { duration: 'PT40S' } }),          // a Short
    item('ddddddddddd', { contentDetails: { duration: 'PT1H5M' } }),         // too long
    item('eeeeeeeeeee', { snippet: { liveBroadcastContent: 'live' } }),
    item('fffffffffff', { status: { privacyStatus: 'unlisted' } }),
    item('ggggggggggg', { statistics: { viewCount: '900' } }),               // unknown channel, hardly watched
  ];
  assert.equal(pickVideo(bad), null);
  const best = pickVideo([...bad, item('hhhhhhhhhhh', { statistics: { viewCount: '3000000' } }), item('iiiiiiiiiii', { snippet: { channelTitle: 'Khan Academy' }, statistics: { viewCount: '40000' } })]);
  assert.equal(best.id, 'iiiiiiiiiii', 'a teaching channel beats a popular unknown one');
  assert.equal(best.channel, 'Khan Academy');
  assert.equal(pickVideo([item('jjjjjjjjjjj', { snippet: { channelTitle: 'Tiny Channel' }, statistics: { viewCount: '900' } }), item('kkkkkkkkkkk', { snippet: { channelTitle: 'Amoeba Sisters' }, statistics: { viewCount: '900' } })]).id,
    'kkkkkkkkkkk', 'a teaching channel counts even with few views');
  // Little-kids videos go last for Knox's (mostly teen) students, unless the search asks for kids (seen on the preview, Dec 13)
  const kid = item('lllllllllll', { snippet: { title: 'The Water Cycle - Learn Videos For Kids', channelTitle: 'Peekaboo Kidz' }, statistics: { viewCount: '9000000' } });
  const teen = item('mmmmmmmmmmm', { snippet: { title: 'The water cycle explained', channelTitle: 'Some Teacher' }, statistics: { viewCount: '60000' } });
  assert.equal(pickVideo([kid, teen], 'how the water cycle works').id, 'mmmmmmmmmmm');
  assert.equal(pickVideo([kid, teen], 'water cycle for kids').id, 'lllllllllll');
  assert.equal(pickVideo([kid]).id, 'lllllllllll', 'still better than nothing');
  const song = item('nnnnnnnnnnn', { snippet: { title: 'The Water Cycle Song', channelTitle: 'Hopscotch Songs' }, statistics: { viewCount: '9000000' } });
  assert.equal(pickVideo([song, teen], 'how the water cycle works').id, 'mmmmmmmmmmm', 'a kids’ song goes last too (Dec 13)');
  assert.equal(pickVideo([song, teen], 'water cycle song').id, 'nnnnnnnnnnn');
});

test('the answer: Knox\'s search becomes one real video; a link the AI wrote is never kept', async () => {
  const v = { id: 'abcDEF12345', title: 'Photosynthesis', channel: 'Khan Academy', seconds: 512 };
  const asked = [];
  const find = async q => { asked.push(q); return v; };
  const out = await resolveVideos('Plants make food from light.\n\nVideo: how photosynthesis works for students', find);
  assert.equal(out.answer, 'Plants make food from light.\n\n' + videoLine(v));
  assert.deepEqual(asked, ['how photosynthesis works for students']);
  // Made-up links go, and only one video per answer.
  const two = await resolveVideos('Hi\nVideo: https://youtu.be/xxxxxxxxxxx\nVideo: cell division\nVideo: mitosis', find);
  assert.equal(two.answer, 'Hi\n\n' + videoLine(v));
  assert.deepEqual(asked, ['how photosynthesis works for students', 'cell division']);
  // Nothing good found: Ask Knox shows nothing; Learn keeps its "search YouTube" link.
  const none = async () => null;
  assert.equal((await resolveVideos('Text\n\nVideo: obscure thing', none)).answer, 'Text');
  assert.equal((await resolveVideos('Text\nVideo: obscure thing', none, { keepUnfound: true })).answer, 'Text\nVideo: obscure thing');
  assert.equal((await resolveVideos('No video here', find)).answer, 'No video here');
  // Sent back as history: just the title, never the ID.
  assert.equal(historyVideoLines('Answer\n' + videoLine(v)), 'Answer\nVideo: Photosynthesis');
  assert.equal(normalQuery('  "How Vaccines   Work."  '), 'how vaccines work');
});

// A tiny Firestore stand-in.
function fakeDb() {
  const docs = new Map();
  return { docs, collection: c => ({ doc: id => ({
    get: async () => ({ exists: docs.has(c + '/' + id), data: () => docs.get(c + '/' + id) }),
    set: async v => { docs.set(c + '/' + id, v); },
  }) }) };
}
function fakeYouTube(results) {
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(String(url));
    if (results === 403) return { ok: false, status: 403, json: async () => ({}) };
    if (String(url).includes('/search?')) return { ok: true, json: async () => ({ items: results.map(r => ({ id: { videoId: r.id } })) }) };
    return { ok: true, json: async () => ({ items: results }) };
  };
  return calls;
}

test('"Watch a video on this": Ask Knox only offers the video; tapping finds it (user, Dec 16)', async () => {
  const ask = readFileSync('api/ask.js', 'utf8'), me = readFileSync('api/me.js', 'utf8');
  // The answer never waits on YouTube: Ask Knox keeps Knox's search as an offer. Learn, and a
  // student who asked for a video, still get it right away.
  assert.match(ask, /const videoNow = learnMode \|\| askedForVideo\(question\);/);
  assert.match(ask, /resolveVideos\(answer, q => videoNow && left > 8000 \? findVideo\(/);
  let looked = 0;
  const offered = await resolveVideos('Hearts pump.\n\nVideo: how the heart pumps blood', async () => { looked++; return null; }, { keepUnfound: true });
  assert.equal(offered.answer, 'Hearts pump.\n\nVideo: how the heart pumps blood');
  // The lookup rides in /api/me (the site is at Vercel's 12-function limit).
  assert.match(me, /if \(req\.query\?\.route === "video"\) return videoRoute\(req, res, \{ db, auth: adminAuth \}\);/);

  // The page: an offer line becomes the button; a found line stays a card; Copy leaves both out.
  const isOffer = new Function(app.match(/function isVideoOffer\(value\) \{.*\}/)[0] + '; return isVideoOffer;')();
  assert.equal(isOffer('how the heart pumps blood'), true);
  assert.equal(isOffer('https://youtu.be/abcDEF12345'), false, 'never a link');
  assert.equal(isOffer('<b>x</b> cells'), false);
  assert.equal(isOffer('hi'), false);
  assert.match(app, /if \(!videoCard\) videoCard = v \? videoCardHtml\(v\) : offer \? videoOfferHtml\(value\) : '';/);
  assert.match(app, /parseFoundVideo\(v\) \|\| isVideoOffer\(v\) \? '' : m/, 'Copy and 👍/👎 leave the offer out');
  assert.match(app, /fetch\('\/api\/me\?route=video', \{ method: 'POST'/);
  assert.match(app, /offer\.replaceWith\(card\);\s*card\.click\(\); \/\/ opens it right away in the video popup/);

  // The route itself.
  const realFetch = globalThis.fetch, realKey = process.env.YOUTUBE_API_KEY;
  try {
    process.env.YOUTUBE_API_KEY = 'test-key';
    const db = fakeDb(), calls = fakeYouTube([item('abcDEF12345', { snippet: { channelTitle: 'TED-Ed', title: 'How the heart works' } })]);
    const auth = { verifyIdToken: async t => { if (t !== 'good') throw new Error('bad'); return { uid: 'u9' }; } };
    const call = async (body, token, method = 'POST') => {
      const out = { status: 0, json: null };
      const res = { setHeader() {}, status(c) { out.status = c; return this; }, json(j) { out.json = j; return this; } };
      await videoRoute({ method, body, headers: token ? { authorization: 'Bearer ' + token } : {} }, res, { db, auth });
      return out;
    };
    assert.equal((await call({ q: 'heart' }, null, 'GET')).status, 405);
    assert.equal((await call({ q: 'hi' })).status, 400);
    assert.equal((await call({ q: 'https://youtu.be/abcDEF12345' })).status, 400, 'never a link');
    assert.equal((await call({ q: 'how the heart pumps' }, 'nope')).status, 401);
    assert.deepEqual((await call({ q: 'how the heart pumps' })).json, { video: null, reason: 'guest' }, 'a guest never starts a new search');
    assert.equal(calls.length, 0);
    const found = await call({ q: 'How the heart pumps', language: 'en' }, 'good');
    assert.deepEqual(found, { status: 200, json: { video: { id: 'abcDEF12345', title: 'How the heart works', channel: 'TED-Ed', len: '6:10' } } });
    assert.equal(calls.length, 2);
    assert.deepEqual((await call({ q: 'how the heart pumps' })).json.video.id, 'abcDEF12345', 'saved: a guest gets it now');
    assert.equal(calls.length, 2, 'no new YouTube call');
    for (let i = 0; i < 7; i++) await call({ q: 'tap number ' + i }, 'good');
    assert.deepEqual((await call({ q: 'one tap too many' }, 'good')).json, { video: null, reason: 'limit' }, '8 new searches a day per student');
    const none = fakeYouTube([]);
    assert.deepEqual((await call({ q: 'nothing on this', language: 'es' }, 'good')).json, { video: null, reason: 'limit' });
    assert.equal(none.length, 0);
  } finally {
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env.YOUTUBE_API_KEY; else process.env.YOUTUBE_API_KEY = realKey;
  }
});

test('finding: saved per search, guests get saved ones only, 8 new searches a day per student, quiet on errors', async () => {
  const realFetch = globalThis.fetch, realKey = process.env.YOUTUBE_API_KEY;
  try {
    process.env.YOUTUBE_API_KEY = 'test-key';
    const db = fakeDb(), calls = fakeYouTube([item('abcDEF12345', { snippet: { channelTitle: 'CrashCourse' } })]);
    assert.equal(await findVideo(db, 'photosynthesis', { uid: null }), null, 'a guest never starts a new search');
    assert.equal(calls.length, 0);
    const v = await findVideo(db, 'Photosynthesis', { uid: 'u1' });
    assert.equal(v.id, 'abcDEF12345');
    assert.equal(calls.length, 2, 'one search + one details call');
    assert.match(calls[0], /safeSearch=strict/);
    assert.match(calls[0], /videoEmbeddable=true/);
    assert.deepEqual(await findVideo(db, 'photosynthesis ', { uid: null }), v, 'saved: guests get it too, no new call');
    assert.equal(calls.length, 2);
    for (let i = 0; i < 7; i++) await findVideo(db, 'topic number ' + i, { uid: 'u1' });
    const before = calls.length;
    assert.equal(await findVideo(db, 'one too many', { uid: 'u1' }), null, '8 new searches a day');
    assert.equal(calls.length, before);
    assert.ok(await findVideo(db, 'one too many', { uid: 'u2' }), 'another student still can');

    const quota = fakeYouTube(403);
    assert.equal(await findVideo(fakeDb(), 'quota gone', { uid: 'u3' }), null);
    assert.equal(await findVideo(fakeDb(), 'still gone', { uid: 'u3' }), null);
    assert.equal(quota.length, 1, 'after "quota used up", it waits before asking again');
    delete process.env.YOUTUBE_API_KEY;
    assert.equal(await findVideo(fakeDb(), 'no key', { uid: 'u1' }), null, 'no key: no videos, no errors');
  } finally {
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env.YOUTUBE_API_KEY; else process.env.YOUTUBE_API_KEY = realKey;
  }
});

test('wiring: only the website asks for videos; Learn keeps its link when nothing is found; the card plays in Knox', () => {
  const ask = readFileSync('api/ask.js', 'utf8');
  assert.match(ask, /if \(videos != null && typeof videos !== 'boolean'\) return res\.status\(400\)/);
  assert.match(ask, /const videosOn = videos === true && !casual && !isBot && !boardMode;/); // not in Whiteboard: the board is the picture
  assert.match(ask, /if \(videosOn && !learnMode\) messages\.splice\(messages\.length - 1, 0, \{ role: 'system', content: VIDEO_INSTRUCTION \}\);/);
  assert.match(ask, /\{ keepUnfound: learnMode \|\| !videoNow \}/);
  assert.match(ask, /historyVideoLines\(msg\.content\.replace\(SOURCES_TAIL, ''\)\)/, 'history never carries video IDs');
  assert.match(ask, /const video = null;/, 'the old video field stays empty (older apps)');
  assert.match(ask, /else if \(videosOn && opensLearnChat\) messages\.splice\(messages\.length - 1, 0, \{ role: 'system', content: LEARN_VIDEO_START \}\);/, 'Learn: a helpful video at the start of a lesson');
  assert.match(ask, /answer \+= uid\s*\? '[^']*Try asking again in a bit\.'\s*: '[^']*Make a free account and I can look up videos for you\.'/, 'guests are not told to "try again" (they only get saved videos)');
  assert.match(app, /videos: true, \/\/ Jan: Knox may add one real YouTube video/);
  assert.match(app, /'https:\/\/www\.youtube-nocookie\.com\/embed\/' \+ id \+ '\?autoplay=1&rel=0&playsinline=1'/);
  assert.match(app, /if \(!\/\^\[\\w-\]\{11\}\$\/\.test\(id \|\| ''\)\) return;/, 'only real video IDs play');
  assert.match(app, /x\.found \? videoCardHtml\(x\.found, true\) : x\.video \?/, 'Learn: the found video, else the old search link');
  assert.match(app, /window\.knoxNoVideoLines\(answer\.replace/, 'Copy leaves the video line out');
  assert.doesNotMatch(app, /renderVideoCard|knox-video-card/, 'the old unused card is gone');
});

test('the video card is easy to click and easy to close (user, Dec 16)', () => {
  assert.match(app, /return '<button type="button" class="kv-video' \+ \(learn \? ' kv-learn' : ''\) \+ '"/, 'the whole card is one button');
  assert.doesNotMatch(app, /<button type="button" class="kv-video-thumb"/, 'no button inside the button');
  assert.match(app, /const card = e\.target\.closest\?\.\('\.kv-video'\); if \(!card\) return;/, 'a click anywhere on the card plays it');
  assert.match(app, /pop\.className = 'kv-pop';/, 'it plays big, in a popup');
  assert.match(app, /aria-label="Close video"/, 'a ✕ button');
  assert.match(app, /if \(!ev\.target\.closest\('\.kv-pop-card'\) \|\| ev\.target\.closest\('\.kv-pop-close'\)\) window\.closeVideoPopup\(\);/, '✕ or a click outside the video closes it');
  assert.match(app, /if \(e\.key === 'Escape'\) \{\s*if \(window\.closeVideoPopup\?\.\(\)\) return;/, 'Esc closes it first');
  assert.match(app, /const pop = document\.querySelector\('\.kv-pop'\); if \(!pop\) return false;\s*pop\.remove\(\);/, 'closing removes the player, so the video stops');
  assert.match(app, /\.kv-pop-card \{ width: min\(960px, 100%, calc\(\(100dvh \/ var\(--kz, 1\) - 170px\) \* 16 \/ 9\)\);/, 'the player always fits the screen, zoomed laptops too');
  assert.doesNotMatch(app, /kv-video\.playing|kv-video-frame/, 'the old in-answer player is gone');
});
