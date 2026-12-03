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
      this.dispatchEvent(new Event('pause'));
    },
  });
  const button = Object.assign(new EventTarget(), { setAttribute() {} });
  video.parentElement = { appendChild(child) { assert.equal(child, button); } };
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    querySelectorAll(selector) { return selector.includes('video') ? [video] : []; },
    getElementById() { return null; },
    createElement() { return button; },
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
    setTimeout, clearTimeout,
  });
  return { video, button, document, intersect };
}

test('recordings stay inline and play again when they return to view', () => {
  const { video, button, document, intersect } = setup();
  assert.equal(video.muted, true);
  assert.equal(video.playsInline, true);
  assert.ok(video.attributes.has('webkit-playsinline'));
  assert.equal(video.style.backgroundImage, 'url("/media/landing/web-ask.jpg")');
  intersect(0.05);
  assert.equal(video.attempts, 0);
  intersect(0.5);
  assert.equal(video.paused, false);
  assert.equal(button.hidden, true);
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

test('an autoplay rejection offers tap to play, while a stale rejection stays hidden', async () => {
  const { video, button, intersect } = setup({ block: true });
  intersect(1);
  intersect(0);
  await Promise.resolve();
  assert.equal(button.hidden, true);

  intersect(1);
  await Promise.resolve();
  assert.equal(button.hidden, false);
  video.blocked = false;
  button.dispatchEvent(new Event('click'));
  assert.equal(video.paused, false);
  assert.equal(button.hidden, true);
});

test('reduced motion keeps demos still until the viewer presses Play', () => {
  const { video, button, intersect } = setup({ reduced: true });
  intersect(1);
  assert.equal(video.attempts, 0);
  assert.equal(button.hidden, false);
  button.dispatchEvent(new Event('click'));
  assert.equal(video.paused, false);
});
