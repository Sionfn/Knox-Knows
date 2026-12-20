import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../landing.js', import.meta.url), 'utf8');

function setup({ reduced = false, block = false, phone = false, iphone = false, fetched = null } = {}) {
  const video = Object.assign(new EventTarget(), {
    style: {},
    attributes: new Map(),
    paused: true,
    attempts: 0,
    blocked: block,
    srcAttr: '/media/landing/web-ask.mp4',
    currentTime: 0,
    readyState: 4,
    loads: 0,
    getAttribute(name) { return name === 'poster' ? '/media/landing/web-ask.jpg' : name === 'src' ? this.srcAttr : null; },
    setAttribute(name, value) { if (name === 'src') this.srcAttr = value; else this.attributes.set(name, value); },
    removeAttribute(name) { if (name === 'src') this.srcAttr = null; },
    load() { this.loads++; this.readyState = 0; },
    play() {
      this.attempts++;
      if (this.blocked) return Promise.reject(new Error('Autoplay blocked'));
      this.paused = false;
      this.dispatchEvent(new Event('playing'));
      return Promise.resolve();
    },
    pause() {
      if (this.paused) return;
      this.paused = true;
    },
  });
  const frame = Object.assign(new EventTarget(), {
    preview: null,
    appendChild(img) { this.preview = img; },
  });
  video.parentElement = frame;
  const document = Object.assign(new EventTarget(), {
    // Knox's own Reduce motion setting is a class on <html> (not the system setting).
    documentElement: { classList: { contains: name => reduced && name === 'knox-reduce-motion' } },
    hidden: false,
    querySelectorAll(selector) { return selector.includes('video') ? [video] : []; },
    getElementById() { return null; },
    createElement(tag) {
      return {
        appendChild(child) { this[child.tag] = child; child.parentNode = this; },
        tag,
        remove() { if (tag === 'picture') frame.preview = null; this.parentNode = null; },
      };
    },
  });
  let intersect, warm, near;
  class IntersectionObserver {
    constructor(callback, options = {}) {
      const notify = ratio => callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
      if (options.rootMargin === '150% 0px') near = notify;
      else if (options.rootMargin) {
        assert.equal(options.rootMargin, '96px 0px');
        warm = notify;
      }
      else intersect = notify;
    }
    observe(element) { assert.equal(element, video); }
  }
  const window = Object.assign(new EventTarget(), { IntersectionObserver, matchMedia: phone ? () => ({ matches: true }) : true });
  const timers = new Map();
  let nextTimer = 1;
  const context = {
    setTimeout(fn) { timers.set(nextTimer, fn); return nextTimer++; },
    clearTimeout(id) { timers.delete(id); },
    document, window, IntersectionObserver, matchMedia: () => ({ matches: reduced }),
  };
  if (fetched) context.fetch = url => { fetched.push(url); return Promise.resolve(); };
  if (iphone) context.navigator = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)', maxTouchPoints: 5 };
  runInNewContext(script, context);
  return { video, frame, document, window, intersect, warm, near, timers };
}

test('recordings start inline before entering view and stop outside the nearby zone', () => {
  const { video, document, intersect, warm } = setup();
  warm(0);
  assert.equal(video.attempts, 0);
  warm(1);
  assert.equal(video.attempts, 1);
  assert.equal(video.paused, false);
  assert.equal(video.muted, true);
  assert.equal(video.playsInline, true);
  assert.ok(video.attributes.has('webkit-playsinline'));
  assert.equal(video.style.backgroundImage, 'url("/media/landing/web-ask.jpg")');
  intersect(0.001);
  assert.equal(video.attempts, 1);
  intersect(0);
  assert.equal(video.paused, false);
  warm(0);
  assert.equal(video.paused, true);
  warm(1);
  assert.equal(video.paused, false);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(video.paused, true);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(video.paused, false);
});

test('autoplay retries as soon as the video enters view if the early attempt was blocked', async () => {
  const { video, frame, intersect, warm } = setup({ block: true });
  warm(1);
  await Promise.resolve();
  assert.equal(video.paused, true);
  assert.equal(frame.preview.img.src, '/media/landing/previews/web-ask.avif');
  video.blocked = false;
  intersect(0.001);
  assert.equal(video.paused, false);
  assert.equal(frame.preview, null);
});

test('a blocked nearby recording shows a looping preview even with reduced motion', async () => {
  const { frame, warm } = setup({ reduced: true, block: true });
  warm(1);
  await Promise.resolve();
  assert.equal(frame.preview.img.src, '/media/landing/previews/web-ask.avif');
  assert.equal(frame.preview.source.type, 'video/mp4');
  assert.equal(frame.preview.source.srcset, '/media/landing/web-ask.mp4');
  frame.preview.img.onerror();
  frame.preview.img.onerror();
  assert.equal(frame.preview.img.src, '/media/landing/previews/web-ask.webp');
  warm(0);
  assert.equal(frame.preview, null);
});

test('buffering gets a preview until playback resumes', () => {
  const { frame, video, warm, timers } = setup();
  warm(1);
  video.dispatchEvent(new Event('waiting'));
  assert.equal(timers.size, 1);
  timers.values().next().value();
  assert.ok(frame.preview);
  video.dispatchEvent(new Event('playing'));
  assert.equal(frame.preview, null);
});

test('late autoplay rejection after leaving the section never displays a preview', async () => {
  const { frame, warm } = setup({ block: true });
  warm(1);
  warm(0);
  await Promise.resolve();
  assert.equal(frame.preview, null);
});

test('all landing recordings use muted inline loops without native controls', () => {
  const markup = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const tags = [...markup.matchAll(/<video class="kl-rec"[^>]*>/g), ...script.matchAll(/<video class="kl-rec"[^>]*>/g)];
  assert.equal(tags.length, 11);
  for (const [tag] of tags) {
    for (const attr of ['muted', 'playsinline', 'loop']) assert.match(tag, new RegExp(' ' + attr + '\\b'));
    assert.doesNotMatch(tag, / controls\b/);
  }
});

test('January: the study bar and Board Game sections have real recordings, the widget looks like the iPhone widget', () => {
  const markup = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../landing.css', import.meta.url), 'utf8');
  // Study bar sits right before the plans; the Board Game right after Streaks.
  assert.ok(markup.indexOf('id="study-bar"') < markup.indexOf('id="pricing"'));
  assert.ok(markup.indexOf('id="streaks"') < markup.indexOf('id="board-game"') && markup.indexOf('id="board-game"') < markup.indexOf('id="subjects"'));
  for (const clip of ['web-bar', 'web-board']) {
    assert.match(markup, new RegExp('<div class="kl-rec-stage">[\\s\\S]{0,400}poster="/media/landing/' + clip + '\\.jpg" src="/media/landing/' + clip + '\\.mp4"'));
    for (const file of [clip + '.mp4', clip + '.jpg', 'previews/' + clip + '.webp']) {
      const url = new URL('../media/landing/' + file, import.meta.url);
      assert.ok(existsSync(url), file);
      assert.ok(statSync(url).size < 2.5e6, file + ' stays small');
    }
  }
  // The Whiteboard sits between Learn and Flashcards (and in "How Knox works"), with its own recording.
  assert.ok(markup.indexOf('id="learn"') < markup.indexOf('id="whiteboard"') && markup.indexOf('id="whiteboard"') < markup.indexOf('id="flashcards"'));
  assert.match(markup, /<section id="whiteboard" class="kl-section kl-feature m-red">[\s\S]*?href="\/app\?open=board"[\s\S]*?<div class="kl-rec-stage">[\s\S]{0,500}poster="\/media\/landing\/web-whiteboard\.jpg" src="\/media\/landing\/web-whiteboard\.mp4"/);
  assert.match(markup, /href="#whiteboard" onclick="smoothScroll\('whiteboard',event\)"><i><svg><use href="#kli-board"\/><\/svg><\/i>Whiteboard<\/a>/);
  assert.match(css, /#whiteboard\.kl-section \{ background:#FFF2F2;/);
  for (const file of ['web-whiteboard.mp4', 'web-whiteboard.jpg', 'previews/web-whiteboard.webp']) {
    const url = new URL('../media/landing/' + file, import.meta.url);
    assert.ok(existsSync(url), file);
    assert.ok(statSync(url).size < 2.5e6, file + ' stays small');
  }
  const mp4 = readFileSync(new URL('../media/landing/web-whiteboard.mp4', import.meta.url));
  assert.ok(mp4.indexOf('moov') > 0 && mp4.indexOf('moov') < mp4.indexOf('mdat'), 'the Whiteboard clip streams (moov first)');
  // The Board Game section only shows during the event (and on the preview / Update Center).
  assert.match(markup, /k >= 20270101 && k <= 20270207/);
  assert.match(markup, /getElementById\('board-game'\)[^;]*;[^}]*remove\(\)/);
  // Boost and Rush Hour cards in the app's own colors.
  assert.match(css, /\.kl-bar-card \{ --c:#EC4899; --cd:#D63F8C;/);
  assert.match(css, /\.kl-bar-card\.kb-rush \{ --c:#F2B705; --cd:#C99404;/);
  // The streak widget is the real iPhone widget: orange, white flame tile, "Done today ✓".
  assert.match(script, /class="kw-brand"[\s\S]*class="kw-tile"[\s\S]*class="kw-note">Done today ✓/);
  assert.match(css, /\.kl-widget \{[^}]*background:#FF6B00/);
  // The 7-day money back chip has a green bottom edge; the footer links the iPhone app.
  assert.match(css, /#pricing \.mb-chip \{[^}]*box-shadow:0 4px 0 #A9DE84/);
  assert.match(markup, /<a href="#get-the-app" data-appstore aria-label="Get the Knox Knows iPhone app"[^>]*class="ft-social"/);
});

test('on phones a recording that leaves the screen lets go of its video and picks up where it was', () => {
  const { video, warm, near } = setup({ phone: true });
  warm(1);
  assert.equal(video.paused, false);
  video.currentTime = 4.2;
  warm(0); near(0);
  assert.equal(video.paused, true);
  assert.equal(video.srcAttr, null, 'released while far off screen');
  assert.equal(video.loads, 1);
  warm(1);
  assert.equal(video.srcAttr, '/media/landing/web-ask.mp4', 'loaded again on the way back');
  assert.equal(video.paused, false);
  video.currentTime = 0;
  video.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(video.currentTime, 4.2, 'same spot as before');
});

test('on computers recordings keep their video when they leave the screen', () => {
  const { video, warm } = setup();
  warm(1); warm(0);
  assert.equal(video.paused, true);
  assert.equal(video.srcAttr, '/media/landing/web-ask.mp4');
  assert.equal(video.loads, 0);
});

test('on phones a recording a little way off screen only pauses, so scrolling back is instant', () => {
  const { video, warm, near } = setup({ phone: true });
  near(1); warm(1);
  assert.equal(video.paused, false);
  video.currentTime = 3;
  warm(0);
  assert.equal(video.paused, true);
  assert.equal(video.srcAttr, '/media/landing/web-ask.mp4', 'kept while it is close');
  assert.equal(video.loads, 0);
  warm(1);
  assert.equal(video.paused, false);
  assert.equal(video.loads, 0, 'no reload on the way back');
  warm(0); near(0);
  assert.equal(video.srcAttr, null, 'let go once it is far away');
});

test('on phones a blocked recording keeps its preview close by and downloads the next one early', async () => {
  const fetched = [];
  const { frame, warm, near } = setup({ phone: true, block: true, fetched });
  near(1); warm(1);
  await Promise.resolve();
  const preview = frame.preview;
  assert.ok(preview, 'preview shown when autoplay is blocked');
  preview.img.onload();
  warm(0);
  assert.equal(frame.preview, preview, 'kept (hidden) just off screen');
  assert.equal(preview.style?.display ?? 'none', 'none');
  warm(1);
  await Promise.resolve();
  assert.equal(frame.preview, preview, 'the same preview comes straight back');
  near(0); near(1);
  assert.deepEqual(fetched, ['/media/landing/previews/web-ask.avif'], 'the preview downloads before it scrolls into view');
});

test('recordings try again as soon as the loading screen lifts', () => {
  const { video, window, warm } = setup();
  video.blocked = true;
  warm(1);
  assert.equal(video.paused, true);
  video.blocked = false;
  window.dispatchEvent(new Event('knox-landing-shown'));
  assert.equal(video.paused, false);
});

test('the hero tour starts downloading while the page loads', () => {
  const markup = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const hero = markup.match(/<video class="kl-rec" id="klTourVideo"[^>]*>/)[0];
  assert.match(hero, / autoplay\b/);
  assert.match(hero, / preload="auto"/);
  assert.match(markup, /document\.body\.classList\.remove\('landing-loading', 'landing-loading-slow'\);\s*\/\/[^\n]*\n\s*window\.dispatchEvent\(new Event\('knox-landing-shown'\)\);/);
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const media = vercel.headers.find(rule => rule.source === '/media/(.*)');
  assert.match(media.headers.find(h => h.key === 'Cache-Control').value, /max-age=86400/);
});

test('on phones the first check on page load keeps a video that is just below the screen', () => {
  const { video, warm, intersect } = setup({ phone: true });
  warm(0); intersect(0);
  assert.equal(video.srcAttr, '/media/landing/web-ask.mp4');
  assert.equal(video.loads, 0);
});

test('the hero tour starts a screen early (on phones it sits just below the first screen)', () => {
  assert.match(script, /\}, '100% 0px'\); \/\/ On phones the tour sits just below the first screen/);
  assert.match(script, /rootMargin: \(clipsOnly \? '' : lead\) \|\| '96px 0px'/);
});

// iPhones (Dec 9 2026): Low Power Mode blocks video, a tap on a tour step froze
// it, and leaving Safari and coming back jumped to step 1 or flashed black.
// There the recordings always play as clips in a picture, never as a video.
test('on iPhones recordings play as clips, never as a video, and never download the video', () => {
  const fetched = [];
  const { video, frame, warm, near, intersect } = setup({ phone: true, iphone: true, fetched });
  assert.equal(video.srcAttr, null);
  assert.equal(video.preload, 'none');
  near(1);
  assert.deepEqual(fetched, ['/media/landing/web-ask.mp4']); // ready before it shows
  warm(1); intersect(1);
  assert.equal(video.attempts, 0);
  assert.equal(frame.preview.source.srcset, '/media/landing/web-ask.mp4');
  assert.equal(frame.preview.img.src, '/media/landing/previews/web-ask.avif');
});

test('on iPhones leaving Safari and coming back keeps the clip exactly where it was', () => {
  const { frame, document, warm } = setup({ phone: true, iphone: true });
  warm(1);
  const shown = frame.preview;
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frame.preview, shown);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(frame.preview, shown);
});

test('on iPhones a clip just off screen stays, and far away it is let go of', () => {
  const { frame, warm, near } = setup({ phone: true, iphone: true });
  near(1); warm(1);
  const shown = frame.preview;
  warm(0);
  assert.equal(frame.preview, shown);
  near(0);
  assert.equal(frame.preview, null);
  near(1); warm(1);
  assert.ok(frame.preview);
});

test('Android phones and computers keep the video', () => {
  assert.equal(setup({ phone: true }).video.srcAttr, '/media/landing/web-ask.mp4');
  const { video, warm } = setup({ iphone: true });
  warm(1);
  assert.equal(video.paused, false);
});

test('on iPhones a tapped tour step swaps the clip in place, with no jump back to step 1', () => {
  assert.match(script, /stop\.jump = function \(t\) \{\s*var k = stepAt\(t\);/);
  assert.match(script, /var chapter = clipsOnly \? clipStep : stepAt\(tv\.currentTime \|\| 0\);/);
  assert.match(script, /clipStep = k;\s*playTour\(starts\[k\] \+ 0\.02\);\s*mark\(k\);\s*if \(!playTour\.clipsOnly && !raf\) tick\(\);/);
  // Another app or the lock screen pauses the step instead of skipping ahead.
  assert.match(script, /if \(document\.hidden\) \{ if \(!away\) \{ away = performance\.now\(\); clearTimeout\(timer\); \} \}/);
});

// The Board Game clip (Dec 8) had its index pointing at the wrong bytes, so Safari and iPhones
// couldn't play it (user, Dec 20: "the board game needs a recording"). Every landing MP4's first
// chunk must start exactly where its video data starts, with every chunk inside it.
test('every landing recording is a playable MP4 (its index points into its own video data)', () => {
  const dir = new URL('../media/landing/', import.meta.url), C = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl']);
  const files = [...readdirSync(dir).map(f => 'media/landing/' + f), ...readdirSync(new URL('previews/', dir)).map(f => 'media/landing/previews/' + f)].filter(f => f.endsWith('.mp4'));
  assert.ok(files.length >= 8, 'found the recordings');
  for (const f of files) {
    const b = readFileSync(new URL('../' + f, import.meta.url)), atoms = [];
    const walk = (s, e) => { for (let i = s; i < e;) { let n = b.readUInt32BE(i), h = 8; const t = b.toString('latin1', i + 4, i + 8); if (n === 1) { n = Number(b.readBigUInt64BE(i + 8)); h = 16; } if (!n) n = e - i; atoms.push({ t, i, n, h }); if (C.has(t)) walk(i + h, i + n); i += n; } };
    walk(0, b.length);
    const top = atoms.filter(a => ['ftyp', 'moov', 'mdat'].includes(a.t)).map(a => a.t);
    assert.deepEqual(top.slice(0, 3), ['ftyp', 'moov', 'mdat'], f + ': the index comes first, so it streams');
    const mdat = atoms.find(a => a.t === 'mdat'), start = mdat.i + mdat.h, end = mdat.i + mdat.n;
    for (const a of atoms.filter(x => x.t === 'stco' || x.t === 'co64')) {
      const count = b.readUInt32BE(a.i + 12), size = a.t === 'stco' ? 4 : 8;
      const offs = Array.from({ length: count }, (_, k) => size === 4 ? b.readUInt32BE(a.i + 16 + k * 4) : Number(b.readBigUInt64BE(a.i + 16 + k * 8)));
      assert.ok(offs.some(o => o === start), f + ': a chunk starts where the video data starts');
      assert.ok(offs.every(o => o >= start && o < end), f + ': every chunk is inside the video data');
    }
  }
});
