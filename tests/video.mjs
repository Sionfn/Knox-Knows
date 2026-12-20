// Knox finds a YouTube video (January 2027): api/_video.js, its use in api/ask.js
// and the card in app.html.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { seconds, pickVideo, videoLine, resolveVideos, historyVideoLines, findVideo, normalQuery } from '../api/_video.js';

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

test('Ask Knox: no video button; "Draw it out on the Whiteboard" instead; a video only when asked (user, Dec 20)', async () => {
  const ask = readFileSync('api/ask.js', 'utf8'), me = readFileSync('api/me.js', 'utf8');
  // Videos "don't feel very Knox" in Ask Knox: Knox only looks one up when the student asks.
  assert.match(ask, /content: askedForVideo\(trimmedQuestion\) \? VIDEO_INSTRUCTION : BOARD_OFFER/);
  assert.match(ask, /const BOARD_OFFER = 'This app has a Whiteboard mode[^\n]*\n[^\n]*\n[^\n]*\n\s*'final line: "Board: <the question for the Whiteboard/);
  assert.match(ask, /const videoNow = learnMode \|\| askedForVideo\(question\);/);
  // A video search Knox writes anyway (not asked, not Learn) just goes.
  const gone = await resolveVideos('Hearts pump.\n\nVideo: how the heart pumps blood', async () => null, { keepUnfound: false });
  assert.equal(gone.answer, 'Hearts pump.');
  assert.doesNotMatch(me, /route === "video"|videoRoute/, 'no tap-to-find route any more');
  assert.doesNotMatch(app, /Watch a video on this|kv-offer|route=video/);

  // The page: a "Board:" line becomes the button; an old video search never shows; Copy leaves both out.
  const fns = new Function(app.match(/function boardLineRe\(\) \{.*\}/)[0] + app.match(/function boardOfferQuestion\(value\) \{.*\}/)[0] +
    app.match(/function isVideoOffer\(value\) \{.*\}/)[0] + '; return { boardOfferQuestion, boardLineRe };')();
  assert.equal(fns.boardOfferQuestion(' How does the heart pump blood? '), 'How does the heart pump blood?');
  assert.equal(fns.boardOfferQuestion('https://example.com'), '', 'never a link');
  assert.equal(fns.boardOfferQuestion('<b>x</b> cells'), '');
  assert.equal(fns.boardOfferQuestion('hi'), '');
  assert.deepEqual([...'Text.\n\n**Board:** How do cells divide?'.matchAll(fns.boardLineRe())].map(m => m[1]), ['How do cells divide?']);
  assert.match(app, /if \(v && !videoCard\) videoCard = videoCardHtml\(v\);\s*return v \|\| isVideoOffer\(value\) \? '' : m;/);
  assert.match(app, /if \(q && !videoCard\) videoCard = boardOfferHtml\(q\);/);
  assert.match(app, /<span>Draw it out on the Whiteboard<\/span><\/button>/);
  assert.match(app, /\.replace\(boardLineRe\(\), \(m, v\) => boardOfferQuestion\(v\) \? '' : m\)/, 'Copy and 👍/👎 leave the Board line out');
  // Tapping it: the Whiteboard, a new chat, and Knox draws that question.
  assert.match(app, /window\.openWhiteboard\(\);\s*window\.appSetQuestion\?\.\(offer\.dataset\.q\);\s*window\.appHandleAsk\?\.\(\);/);
  assert.match(app, /\.kb-offer:hover:not\(:disabled\) \{ border-color: var\(--red\); box-shadow: 0 3px 0 #C62828;/, 'Whiteboard red with its darker edge');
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
  assert.match(ask, /if \(videosOn && !learnMode\) messages\.splice\(messages\.length - 1, 0, \{ role: 'system', content: askedForVideo\(trimmedQuestion\) \? VIDEO_INSTRUCTION : BOARD_OFFER \}\);/);
  assert.match(ask, /\{ keepUnfound: learnMode \}/);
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
