import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const bytes = f => readFileSync(new URL('../' + f, import.meta.url));
// Top-level MP4 boxes in order (moov before mdat = it starts playing before it's fully downloaded).
function boxes(buf) {
  const out = [];
  for (let i = 0; i < buf.length;) {
    let n = buf.readUInt32BE(i); const t = buf.toString('latin1', i + 4, i + 8);
    if (n === 1) n = Number(buf.readBigUInt64BE(i + 8));
    out.push(t); if (!n) break; i += n;
  }
  return out;
}

test('guide videos: both files and posters ship, start fast and stay small', () => {
  for (const name of ['welcome', 'january']) {
    const order = boxes(bytes(`media/guides/${name}.mp4`));
    assert.ok(order.indexOf('moov') > -1 && order.indexOf('moov') < order.indexOf('mdat'), `${name}.mp4 is fast start`);
    assert.ok(statSync(new URL(`../media/guides/${name}.mp4`, import.meta.url)).size < 16e6, `${name}.mp4 under 16 MB`);
    assert.ok(statSync(new URL(`../media/guides/${name}.jpg`, import.meta.url)).size < 300e3, `${name}.jpg poster`);
  }
});

test('the tour plays a video right after the first card (new members and January)', () => {
  const tour = src('tour.js'), css = src('tour.css');
  // New members: card 1, then the welcome video, then the tour.
  // (A brand-new account's quick questions come just before it: tests/memory.mjs.)
  assert.match(tour, /const vid = videoStep\(false\), ask = askSteps\(opts\.tryNew\);\n    return \[\n[^]*?\.\.\.\(ask\.length \? ask : \[\{ color: 'orange', icon: '<img src="\/knox-logo-square\.jpg\?v=fox3" alt="">', title: `Hi \$\{esc\(name\)\}! I’m Knox`,[^]*?next: 'Show me around', skip: 'Skip for now' \}\]\),\n      \.\.\.vid,/);
  // January: the announcement card, then the January video (not from the bar panel's "How it works").
  assert.match(tour, /const vid = opts\.barOnly \? \[\] : videoStep\(true\);/);
  assert.match(tour, /next: 'Show me', skip: 'Later' \}, \.\.\.vid\);/);
  assert.match(tour, /video: jan \? 'january' : 'welcome'/);
  // Mega Knox has no study bar, so no bar video.
  assert.match(tour, /function videoStep\(jan\) \{\n    if \(window\.userTier === 'mega'\) return \[\];/);
  // Muted + inline so it can start on its own; Reduce motion: it waits for a tap.
  assert.match(tour, /<video muted playsinline preload="auto" poster="\/media\/guides\/\$\{s\.video\}\.jpg" src="\/media\/guides\/\$\{s\.video\}\.mp4"/);
  assert.match(tour, /if \(!document\.documentElement\.classList\.contains\('knox-reduce-motion'\)\) play\(\);/);
  // Leaving the step or closing the tour stops the download.
  assert.match(tour, /function end\(finish\) \{\n      gen\+\+;\n      stopVideo\(\);/);
  assert.match(tour, /const s = list\[i\], last = i === list\.length - 1;\n      stopVideo\(\);/);
  assert.match(tour, /v\.pause\(\); v\.removeAttribute\('src'\);/);
  // Tap to pause/play, tap the bar to jump, Space works too; the main button pulses when it ends.
  assert.match(tour, /if \(v\.paused \|\| v\.ended\) play\(\); else v\.pause\(\);/);
  assert.match(tour, /e\.key === ' ' && list\[i\]\.video/);
  assert.match(tour, /classList\.add\('kt-ready'\)/);
  // Knox look: border + bottom edge, no gradients; fits short screens (desktop-fit zoom aware).
  assert.match(css, /\.kt-vid \{ position: relative;[^}]*border: 2px solid var\(--kt\); box-shadow: 0 4px 0 var\(--kt-dark\);/);
  assert.match(css, /\.kt-card\.kt-has-vid \{ width: min\(720px, calc\(100vw - 24px\), calc\(\(100dvh \/ var\(--kz, 1\) - 230px\) \* 1\.6 \+ 40px\)\); \}/);
  assert.match(css, /html\.knox-reduce-motion \.kt-main\.kt-ready/);
  assert.doesNotMatch(css.slice(css.indexOf('/* The video step')), /gradient/);
});

test('the study bar slides and counts when it changes (not a jump)', () => {
  const app = src('app.html'), css = src('study-bar.css');
  assert.match(app, /function countPct\(el, to, end\) \{/);
  assert.match(app, /if \(isNaN\(from\) \|\| from === to \|\| document\.documentElement\.classList\.contains\('knox-reduce-motion'\)\) \{ el\.textContent = to \+ end; return; \}/);
  // Same kind of pill as before: keep the elements so the width can slide.
  assert.match(app, /if \(!rush && fill && num && text\.dataset\.mode === mode\) \{ fill\.style\.width = b\.pct \+ '%'; countPct\(num, b\.pct, '%'\); \}/);
  assert.match(app, /<span class="ub-pct">\$\{b\.pct\}%<\/span>/);
  // The open bar panel (a Boost just filled it) slides from where it was.
  assert.match(app, /const was = modal\.classList\.contains\('open'\) \? modal\.querySelector\('\.ub-track i'\)\?\.style\.width : '';/);
  assert.match(css, /#headerUsage \.ub-meter i, \.ub-track i \{ transition: width \.75s cubic-bezier\(\.2,\.8,\.2,1\); \}/);
  assert.match(css, /html\.knox-reduce-motion #headerUsage \.ub-meter i, html\.knox-reduce-motion \.ub-track i \{ transition: none; \}/);
});

test('What’s new has the January update on top', () => {
  const up = src('updates.html');
  const jan = up.indexOf('January 1, 2027'), dec = up.indexOf('December 1, 2026');
  assert.ok(jan > 0 && jan < dec, 'January card comes before December');
  const card = up.slice(jan, dec);
  for (const s of ['Your study bar', 'Boosts', 'Rush Hours', 'Knox’s Board Game', 'Invite friends', 'Winter looks', 'Know before you send'])
    assert.ok(card.includes(s), s);
  assert.match(card, /2 new Boosts every Monday, and you can save up to 4/);
  assert.match(card, /for up to 5 friends a month/);
  assert.doesNotMatch(card, /credits? (a|per) day|photo credits/, 'January has no credits');
});

test('landing: the two January sections are colored panels with circles, and Plus is always bigger than Free', () => {
  const index = src('index.html'), css = src('landing.css'), js = src('landing.js');
  // Background rule: colored panels get circles, so no two plain panels touch.
  assert.match(index, /<section id="board-game" class="kl-section kl-feature flip m-purple">/);
  assert.match(index, /<section id="study-bar" class="kl-section kl-feature m-pink">/);
  assert.match(css, /#board-game\.kl-section \{ background:#F6F0FF; \}/);
  assert.match(css, /#study-bar\.kl-section \{ background:#FFF2F8; \}/);
  assert.match(css, /#board-game\.kl-section::before \{ background:#EADBFF; \}/);
  assert.match(css, /#study-bar\.kl-section::before \{ background:#FFDDEE; \}/);
  assert.match(css, /html\[data-theme="dark"\] #study-bar\.kl-section \{ background: color-mix/);
  // Section order: Streaks → Board Game → Every grade, Reviews → Study bar → Plans.
  const at = id => index.indexOf(`<section id="${id}"`);
  assert.ok(at('streaks') < at('board-game') && at('board-game') < at('subjects'));
  assert.ok(at('reviews') < at('study-bar') && at('study-bar') < at('pricing'));
  // Plans: stairs on tablet widths, width steps when stacked, heights kept a step apart.
  assert.match(css, /@media \(min-width:768px\) and \(max-width:900px\) \{\n  #pricing\.kl-pricing \.pt-cards \{ grid-template-columns:\.9fr 1fr 1\.16fr; align-items:end;/);
  assert.match(css, /#pricing\.kl-pricing \.pt-free \{ width:calc\(100% - 36px\); \}/);
  assert.match(js, /var f = free\.offsetHeight; if \(plus\.offsetHeight < f \+ STEP\) plus\.style\.minHeight = \(f \+ STEP\) \+ 'px';/);
  assert.match(js, /var p = plus\.offsetHeight; if \(mega\.offsetHeight < p \+ STEP\) mega\.style\.minHeight = \(p \+ STEP\) \+ 'px';/);
});
