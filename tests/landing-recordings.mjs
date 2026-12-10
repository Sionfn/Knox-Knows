import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  assert.equal(tags.length, 8);
  for (const [tag] of tags) {
    for (const attr of ['muted', 'playsinline', 'loop']) assert.match(tag, new RegExp(' ' + attr + '\\b'));
    assert.doesNotMatch(tag, / controls\b/);
  }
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
