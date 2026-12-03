import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../landing.js', import.meta.url), 'utf8');

function setup({ reduced = false, block = false } = {}) {
  const video = Object.assign(new EventTarget(), {
    style: {},
    attributes: new Map(),
    paused: true,
    attempts: 0,
    blocked: block,
    getAttribute(name) { return name === 'poster' ? '/media/landing/web-ask.jpg' : null; },
    setAttribute(name, value) { this.attributes.set(name, value); },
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
    attributes: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); },
    removeAttribute(name) { this.attributes.delete(name); },
  });
  video.parentElement = frame;
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    querySelectorAll(selector) { return selector.includes('video') ? [video] : []; },
    getElementById() { return null; },
    createElement() { assert.fail('Recordings should not insert playback controls'); },
  });
  let intersect, warm;
  class IntersectionObserver {
    constructor(callback, options = {}) {
      const notify = ratio => callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
      if (options.rootMargin) {
        assert.equal(options.rootMargin, '320px 0px');
        warm = notify;
      }
      else intersect = notify;
    }
    observe(element) { assert.equal(element, video); }
  }
  const window = Object.assign(new EventTarget(), { IntersectionObserver, matchMedia: true });
  runInNewContext(script, {
    document, window, IntersectionObserver, matchMedia: () => ({ matches: reduced }),
  });
  return { video, frame, document, intersect, warm };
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
  assert.equal(frame.attributes.get('role'), 'button');
  video.blocked = false;
  intersect(0.001);
  assert.equal(video.paused, false);
});

test('the frame itself can start inline playback when autoplay is blocked', async () => {
  const { video, frame, intersect } = setup({ block: true });
  intersect(1);
  await Promise.resolve();
  video.blocked = false;
  frame.dispatchEvent(new Event('click'));
  assert.equal(video.paused, false);
  assert.equal(frame.attributes.has('role'), false);
});

test('reduced motion leaves recordings on their poster', () => {
  const { video, intersect } = setup({ reduced: true });
  intersect(1);
  assert.equal(video.attempts, 0);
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
