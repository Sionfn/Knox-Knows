// api/_video.js — Knox finds a YouTube video (January 2027, website).
//
// Knox ends an answer with "Video: <a short YouTube search>" when watching would
// really help (api/ask.js asks the website's Ask Knox and Learn for it). In Ask Knox
// that line stays as an offer: a "Watch a video on this" button that finds the video
// only when tapped (videoRoute below; user, Dec 16). Learn, and a student who asked for
// a video, get it right away: the search becomes ONE real, checked video, written as
//   Video: <title> — <channel> · 8:32 · youtu.be/<id>
// which the website draws as a card that opens the video (app.html), and older
// apps still show as a readable "watch a video" line.
//
//  - Real search, never a link the AI made up: YouTube Data API v3 (YOUTUBE_API_KEY).
//  - Checked: public, can play on other sites, not age-restricted, not live,
//    1–25 minutes; good teaching channels first, then well-watched videos.
//  - Saved per search for 30 days (Firestore videoCache), so a topic costs YouTube
//    quota once. New searches: 8 a day per student; guests get saved ones only.
//    (YouTube's free quota is about 100 searches a day; ask Google for more as Knox grows.)
//  - Never slows an answer much: 4 seconds at most, and any failure = no video.
import { createHash } from 'node:crypto';

const API = 'https://www.googleapis.com/youtube/v3/';
const DAY_LIMIT = 8;
const KEEP_FOUND = 30 * 864e5, KEEP_MISSING = 3 * 864e5;
// Channels that teach well (names as YouTube shows them, compared loosely).
const TRUSTED = ['khan academy', 'crashcourse', 'ted-ed', 'amoeba sisters', 'the organic chemistry tutor',
  'professor dave explains', 'math antics', '3blue1brown', 'bozeman science', 'kurzgesagt – in a nutshell', 'scishow',
  'minutephysics', 'national geographic', 'pbs eons', 'eddie woo', 'numberphile', 'fuseschool - global education', 'tyler dewitt',
  'heimler\'s history', 'simple history', 'mometrix academy', 'mathispower4u', 'patrickjmt',
  'the infographics show', 'ninja nerd', 'domain of science', 'mark rober', 'veritasium', 'smarter every day', 'oversimplified',
  'history matters', 'extra history', 'tom scott', 'step up to the mic'];
const trusted = name => TRUSTED.includes(String(name || '').toLowerCase().replace(/\s+/g, ' ').trim());

// "PT8M32S" → 512 (seconds).
export function seconds(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(iso || ''));
  return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0;
}
const clock = s => (s >= 3600 ? Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') : Math.floor(s / 60)) + ':' + String(s % 60).padStart(2, '0');
// Plain one-line text: no line breaks, no separators the line format uses, no HTML-ish bits.
const plainText = (s, max) => String(s || '').replace(/&(amp|quot|#39|lt|gt);/g, (m, e) => ({ amp: '&', quot: '"', '#39': "'", lt: '', gt: '' }[e]))
  .replace(/[\r\n\t<>]+/g, ' ').replace(/\s*[·—|]\s*/g, ' - ').replace(/\s+/g, ' ').trim().slice(0, max).trim();

export const normalQuery = q => String(q || '').replace(/\s+/g, ' ').trim().replace(/^["“'`]+|["”'`.]+$/g, '').trim().toLowerCase().slice(0, 80);

// The best video from YouTube's details, or null. (Exported for the tests.)
// Made for little kids (most Knox students are teens): ranked last unless the search asks for it.
const KIDS = /\b(for kids|kids|kidz|children|preschool|kindergarten|nursery|toddlers?|cartoons? for|songs?|sing-?along|rhymes?)\b/i;
export function pickVideo(items, query = '') {
  const kidsOk = KIDS.test(query);
  const ok = (items || []).map((v, rank) => ({ v, rank, s: seconds(v.contentDetails?.duration) })).filter(({ v, s }) =>
    v?.id && /^[\w-]{11}$/.test(v.id) && v.status?.embeddable !== false && v.status?.privacyStatus === 'public' &&
    v.status?.uploadStatus !== 'rejected' && v.contentDetails?.contentRating?.ytRating !== 'ytAgeRestricted' &&
    (v.snippet?.liveBroadcastContent || 'none') === 'none' && s >= 60 && s <= 25 * 60);
  const score = ({ v, rank, s }) => {
    const views = Number(v.statistics?.viewCount) || 0, good = trusted(v.snippet?.channelTitle);
    if (!good && views < 5000) return -Infinity; // unknown channel, hardly watched: skip
    const kids = !kidsOk && KIDS.test((v.snippet?.title || '') + ' ' + (v.snippet?.channelTitle || ''));
    return (good ? 3 : 0) + (s >= 120 && s <= 15 * 60 ? 1.5 : 0) + Math.min(3, Math.log10(views + 1) / 2) - rank * 0.2 - (kids ? 4 : 0);
  };
  const best = ok.map(x => ({ ...x, score: score(x) })).filter(x => x.score > -Infinity).sort((a, b) => b.score - a.score)[0];
  if (!best) return null;
  return { id: best.v.id, title: plainText(best.v.snippet?.title, 100) || 'Video', channel: plainText(best.v.snippet?.channelTitle, 40) || 'YouTube', seconds: best.s };
}

// The line the answer gets ("Video: Title — Channel · 8:32 · youtu.be/ID").
export const videoLine = v => `Video: ${v.title} — ${v.channel} · ${clock(v.seconds)} · youtu.be/${v.id}`;

async function youtube(path, params, signal) {
  const url = API + path + '?' + new URLSearchParams({ ...params, key: process.env.YOUTUBE_API_KEY });
  const r = await fetch(url, { signal });
  if (!r.ok) throw Object.assign(new Error('YouTube ' + r.status), { status: r.status });
  return r.json();
}

let quotaOutUntil = 0; // YouTube said "quota used up": don't ask again for a while (this server copy)

// One checked video for a search, or null. db: Firestore; uid: the student (null = guest).
// onSkip(why) says why there's none without looking: 'guest', 'limit' or 'busy'.
export async function findVideo(db, query, { uid = null, language = 'en', timeoutMs = 4000, onSkip = () => {} } = {}) {
  const q = normalQuery(query);
  if (q.length < 3 || !process.env.YOUTUBE_API_KEY) return null;
  // v2 (Dec 13): picks before the little-kids rule aren't reused.
  const key = createHash('sha256').update('v3:' + language + ':' + q).digest('hex').slice(0, 40);
  const cacheRef = db.collection('videoCache').doc(key);
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const cached = await cacheRef.get();
    if (cached.exists) {
      const c = cached.data();
      if (Date.now() - (c.at || 0) < (c.video ? KEEP_FOUND : KEEP_MISSING)) return c.video || null;
    }
    if (!uid) { onSkip('guest'); return null; } // guests: saved videos only
    if (Date.now() < quotaOutUntil) { onSkip('busy'); return null; }
    // A few new searches a day per student (the shared YouTube quota is small).
    const today = new Date().toISOString().slice(0, 10);
    const useRef = db.collection('videoSearches').doc(uid);
    const use = (await useRef.get()).data() || {};
    const used = use.day === today ? use.n || 0 : 0;
    if (used >= DAY_LIMIT) { onSkip('limit'); return null; }
    await useRef.set({ day: today, n: used + 1 });

    const found = await youtube('search', { part: 'id', type: 'video', q, maxResults: '8', safeSearch: 'strict', videoEmbeddable: 'true',
      relevanceLanguage: /^[a-z]{2}$/.test(language) ? language : 'en' }, signal);
    const ids = (found.items || []).map(i => i.id?.videoId).filter(id => /^[\w-]{11}$/.test(id || ''));
    let video = null;
    if (ids.length) {
      const details = await youtube('videos', { part: 'snippet,contentDetails,status,statistics', id: ids.join(',') }, signal);
      const order = new Map(ids.map((id, i) => [id, i]));
      video = pickVideo((details.items || []).sort((a, b) => order.get(a.id) - order.get(b.id)), q);
    }
    await cacheRef.set({ q, language, video, at: Date.now() });
    return video;
  } catch (err) {
    if (err?.status === 403) quotaOutUntil = Date.now() + 30 * 60000;
    console.error('Video search skipped:', err?.message);
    onSkip('busy');
    return null;
  }
}

// POST /api/me?route=video { q, language } — the "Watch a video on this" button under an
// Ask Knox answer (app.html; user, Dec 16). Knox only offers a video in the answer, so the
// answer never waits on YouTube, and the small daily YouTube allowance goes to students who
// tap. A guest gets a saved video only; a signed-in student's taps count toward DAY_LIMIT.
export async function videoRoute(req, res, { db, auth }) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const q = typeof body.q === 'string' && body.q.length <= 120 ? body.q : '';
  if (normalQuery(q).length < 3 || isFoundLine(q)) return res.status(400).json({ error: 'Invalid request.' });
  const language = typeof body.language === 'string' && /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(body.language) ? body.language : 'en';
  let uid = null;
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) {
    try { uid = (await auth.verifyIdToken(h.slice(7))).uid; }
    catch { return res.status(401).json({ error: 'Please sign in again.' }); }
  }
  let reason = null;
  const video = await findVideo(db, q, { uid, language, timeoutMs: 6000, onSkip: why => { reason = why; } });
  return res.status(200).json(video
    ? { video: { id: video.id, title: video.title, channel: video.channel, len: clock(video.seconds) } }
    : { video: null, reason: reason || 'none' });
}

// Video lines in Knox's reply. Knox writes a search ("Video: how vaccines work"); a
// line that already looks like a found video was copied by the model, so it goes.
const VIDEO_LINE = /^[ \t]*(?:[-*•][ \t]+)?(?:\*\*)?Video:(?:\*\*)?[ \t]*([^\n]*?)[ \t]*$/gim;
export const isFoundLine = value => /youtu\.?be|https?:|www\./i.test(value);

// Swap Knox's video searches for real videos (at most one per answer). keep: what to do
// with a search that found nothing (Learn keeps it as a "search YouTube" link).
export async function resolveVideos(answer, find, { keepUnfound = false } = {}) {
  const lines = [...String(answer).matchAll(VIDEO_LINE)];
  if (!lines.length) return { answer, video: null };
  const first = lines.find(m => m[1] && !isFoundLine(m[1]));
  const video = first ? await find(first[1]) : null;
  let used = false;
  const out = String(answer).replace(VIDEO_LINE, (line, value) => {
    if (used || !value || isFoundLine(value) || normalQuery(value).length < 3) return '';
    used = true;
    if (video) return videoLine(video);
    return keepUnfound ? 'Video: ' + plainText(value, 80) : '';
  }).replace(/\n{3,}/g, '\n\n').trim();
  return { answer: out, video };
}

// Earlier answers sent back as chat history: just the video's title, so Knox knows
// he already showed one (and never sees an ID to copy).
export const historyVideoLines = text => String(text).replace(VIDEO_LINE, (line, value) => {
  const m = /^(.*?) — .* · [\d:]+ · youtu\.be\/[\w-]{11}$/.exec(value);
  return m ? 'Video: ' + m[1] : line;
});
