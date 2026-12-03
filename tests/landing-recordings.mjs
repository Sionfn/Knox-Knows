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
      return Promise.resolve();
    },
    pause() {
      if (this.paused) return;
      this.paused = true;
    },
  });
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    querySelectorAll(selector) { return selector.includes('video') ? [video] : []; },
    getElementById() { return null; },
    createElement() { assert.fail('Recordings should not insert playback controls'); },
  });
  let intersect;
  class IntersectionObserver {
    constructor(callback) {
      intersect = ratio => callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
    }
    observe(element) { assert.equal(element, video); }
  }
  const window = Object.assign(new EventTarget(), { IntersectionObserver, matchMedia: true });
  runInNewContext(script, {
    document, window, IntersectionObserver, matchMedia: () => ({ matches: reduced }),
  });
  return { video, document, intersect };
}

test('recordings stay inline and play again when they return to view', () => {
  const { video, document, intersect } = setup();
  assert.equal(video.muted, true);
  assert.equal(video.playsInline, true);
  assert.ok(video.attributes.has('webkit-playsinline'));
  assert.equal(video.style.backgroundImage, 'url("/media/landing/web-ask.jpg")');
  intersect(0.05);
  assert.equal(video.attempts, 0);
  intersect(0.5);
  assert.equal(video.paused, false);
  intersect(0.1);
  assert.equal(video.paused, true);
  intersect(0.5);
  assert.equal(video.paused, false);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(video.paused, true);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(video.paused, false);
});

test('autoplay can retry on reentry after the browser rejects playback', async () => {
  const { video, intersect } = setup({ block: true });
  intersect(1);
  await Promise.resolve();
  assert.equal(video.paused, true);
  intersect(0);
  video.blocked = false;
  intersect(1);
  assert.equal(video.paused, false);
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
