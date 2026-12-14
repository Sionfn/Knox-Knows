// whiteboard.js — Whiteboard (January 2027, website only). Its own mode, in the
// sidebar's "··· More" (sidebar-tools.js): Knox explains or solves anything by
// drawing on a whiteboard, live, with what he's explaining as a caption under the
// board (the idea of Knowunity's, Gauth's and Solvely's whiteboards). No voice: Knox
// doesn't have one yet (user, Dec 14: the browser's voice sounded too robotic).
// Chats save as type "board".
//
// The server (api/_whiteboard.js) saves a reply as lines:
//   <one-sentence intro>
//   Board: Plant cells
//   Say: First, the cell wall: a stiff outer layer.     (the caption while step 1 is drawn)
//   Draw: canvas 260                                    (a picture Knox sketches…)
//   Draw: oval 200 130 150 105 green
//   Draw: pointer 30 40 70 70 Cell wall                 (…and labels)
//   Draw: write 6CO2 + 6H2O → C6H12O6 + 6O2              (or writes, circles, boxes, graphs…)
//   Answer: x = 4
//   Check: Which part makes food?  Choices: Wall | Chloroplast  Check answer: 1  Check why: …
//   Next: Draw an animal cell | Quiz me
// render(text) builds the finished board; play(row) makes Knox draw it live.
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const motionOK = () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) {} return null; };

  // The handwriting font loads the first time a board shows.
  let fontAdded = false;
  function font() {
    if (fontAdded) return; fontAdded = true;
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Patrick+Hand&display=swap';
    document.head.append(l);
    document.fonts?.load?.('22px "Patrick Hand"').then(() => fitLabels(), () => {});
  }
  // Knox's math drawings (card-draw.js, the same as flashcards) load when a board needs one.
  let drawLoading = null;
  function ensureDraw() {
    if (globalThis.KnoxDraw) return Promise.resolve();
    return drawLoading || (drawLoading = new Promise(res => {
      const s = document.createElement('script'); s.src = '/card-draw.js'; s.onload = s.onerror = () => res(); document.head.append(s);
    }));
  }
  function fillPictures() {
    document.querySelectorAll('.wbd-pic[data-pic]:not(.ready)').forEach(el => {
      let spec = null; try { spec = JSON.parse(el.dataset.pic); } catch (_) {}
      const svg = spec && globalThis.KnoxDraw ? globalThis.KnoxDraw.svg(spec) : '';
      if (!svg) { el.remove(); return; }
      el.innerHTML = svg; el.classList.add('ready');
    });
  }

  // ── Reading a reply ──
  const KEY = /^(board|say|draw|answer|check answer|check why|check|choices|next)\s*:\s*(.*)$/i;
  function parse(text) {
    const out = { intro: [], title: '', steps: [], answer: '', check: null, next: [] };
    const ck = { q: '', choices: [], correct: -1, why: '' };
    let on = false;
    for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
      const line = raw.replace(/\*\*/g, '').trim(); if (!line) continue;
      const m = KEY.exec(line);
      if (!m || (!on && m[1].toLowerCase() !== 'board')) { if (!on) out.intro.push(line); continue; }
      const k = m[1].toLowerCase(), v = m[2].trim();
      if (k === 'board') { if (on) continue; on = true; out.title = cut(v, 60) || 'Whiteboard'; }
      else if (k === 'say') { if (out.steps.length < 10) out.steps.push({ say: cut(v, 320), draw: [] }); }
      else if (k === 'draw') {
        if (!out.steps.length) out.steps.push({ say: '', draw: [] });
        const st = out.steps[out.steps.length - 1]; if (st.draw.length < 10) st.draw.push(v.slice(0, 220));
      }
      else if (k === 'answer') out.answer = cut(v, 120);
      else if (k === 'check') ck.q = cut(v, 300);
      else if (k === 'choices') ck.choices = v.split('|').map(x => cut(x, 80)).filter(Boolean).slice(0, 4);
      else if (k === 'check answer') ck.correct = parseInt(v, 10);
      else if (k === 'check why') ck.why = cut(v, 300);
      else if (k === 'next') out.next = v.split('|').map(x => cut(x, 40)).filter(Boolean).slice(0, 3);
    }
    if (!on || !out.steps.length) return null;
    if (ck.q && ck.choices.length >= 2 && ck.correct >= 0 && ck.correct < ck.choices.length) out.check = ck;
    out.intro = cut(out.intro.join(' '), 400);
    return out;
  }

  // ── Commands → blocks (each drawn part gets its turn, in order) ──
  const TEXT = ['write', 'note', 'circle', 'cross', 'underline', 'box', 'arrow', 'flow', 'cycle', 'list', 'compare', 'timeline', 'graph', 'picture'];
  const SHAPE = ['circle', 'oval', 'rect', 'shape', 'line', 'curve', 'arrow', 'dot', 'label', 'pointer'];
  const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'brown', 'gray', 'grey', 'black', 'white'];
  function command(raw) {
    const m = /^\s*([a-z-]+)\b\s*(.*)$/i.exec(String(raw || ''));
    if (!m) return null;
    const k = m[1].toLowerCase(), a = m[2].trim();
    if (k === 'canvas') return { k, a, sketch: true };
    // "circle 200 120 60" is a shape; "circle 2x = 8" marks words on the board.
    if (SHAPE.includes(k) && (!TEXT.includes(k) || args(a, k).n.length >= (k === 'arrow' ? 4 : 3))) return { k, a, sketch: true };
    return TEXT.includes(k) ? { k, a } : null;
  }
  // "120 80, 30 red" → numbers [120, 80, 30], color red, and any words after the numbers.
  function args(a, k) {
    const toks = String(a).trim().split(/\s+/).filter(Boolean), n = [];
    let i = 0;
    for (; i < toks.length; i++) {
      const parts = toks[i].replace(/^[(\[]+|[)\],;]+$/g, '').split(',').filter(Boolean);
      if (!parts.length || !parts.every(p => /^-?\d+(?:\.\d+)?$/.test(p))) break;
      n.push(...parts.map(Number));
    }
    const rest = toks.slice(i);
    let color = '';
    const last = rest[rest.length - 1]?.toLowerCase().replace(/[.,;]+$/, '');
    if (last && COLORS.includes(last) && (rest.length > 1 || !['label', 'pointer'].includes(k))) { color = last === 'grey' ? 'gray' : last; rest.pop(); }
    return { n, color, text: rest.join(' ') };
  }
  function shapeItem(k, { n, color, text }, s, id) {
    const pts = []; for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
    const it = { k, color, s };
    if (k === 'circle' && n.length >= 3) Object.assign(it, { x: n[0], y: n[1], rx: Math.abs(n[2]), ry: Math.abs(n[2]) });
    else if (k === 'oval' && n.length >= 4) Object.assign(it, { x: n[0], y: n[1], rx: Math.abs(n[2]), ry: Math.abs(n[3]) });
    else if (k === 'rect' && n.length >= 4) Object.assign(it, { x: Math.min(n[0], n[0] + n[2]), y: Math.min(n[1], n[1] + n[3]), w: Math.abs(n[2]), h: Math.abs(n[3]) });
    else if (k === 'shape' && pts.length >= 3) it.pts = pts.slice(0, 16);
    else if ((k === 'line' || k === 'curve') && pts.length >= 2) it.pts = pts.slice(0, 16);
    else if (k === 'arrow' && pts.length >= 2) it.pts = pts.slice(0, 3);
    else if (k === 'dot' && n.length >= 2) Object.assign(it, { x: n[0], y: n[1] });
    else if (k === 'label' && n.length >= 2 && text) Object.assign(it, { x: n[0], y: n[1], text: cut(text, 30) });
    else if (k === 'pointer' && n.length >= 4 && text) Object.assign(it, { x: n[0], y: n[1], tx: n[2], ty: n[3], text: cut(text, 30), ln: id() });
    else return null;
    it.id = id();
    return it;
  }
  const same = s => s.replace(/[−–]/g, '-').toLowerCase(); // 1:1 characters, so places line up
  function spotIn(line, want) {
    const text = same(line.text), w = same(want);
    for (let at = text.indexOf(w); at >= 0; at = text.indexOf(w, at + 1))
      if (!line.marks.some(m => at < m.at + m.len && m.at < at + w.length)) return at;
    return -1;
  }
  // "picture multiply a=3 b=4" → { type: 'multiply', a: '3', b: '4' } (card-draw.js checks it).
  function pictureSpec(a) {
    const [type, ...pairs] = a.split(/\s+/);
    if (!type || type === 'icon') return null;
    const out = { type: type.toLowerCase() };
    for (const p of pairs) {
      const m = /^([a-z0-9]+)=(.+)$/i.exec(p); if (!m) continue;
      out[m[1]] = /^(points|jump)$/i.test(m[1]) ? m[2].split(',').map(Number).filter(Number.isFinite) : m[2];
    }
    return out;
  }
  function model(b) {
    const blocks = []; let n = 0, last = null, sk = null;
    const id = () => n++;
    blocks.push({ t: 'title', text: b.title, s: 0, tx: id(), ul: id() });
    b.steps.forEach((st, s) => (st.draw || []).forEach(raw => {
      const c = command(raw); if (!c) return;
      const a = c.a;
      if (c.sketch) {
        if (c.k === 'canvas') { const h = parseFloat(a); blocks.push(sk = { t: 'sketch', h: clamp(Number.isFinite(h) ? h : 240, 100, 420), items: [] }); return; }
        if (!sk) blocks.push(sk = { t: 'sketch', h: 240, items: [] });
        const it = shapeItem(c.k, args(a, c.k), s, id); if (it && sk.items.length < 40) sk.items.push(it);
        return;
      }
      if (c.k === 'write') { if (a) blocks.push(last = { t: 'line', text: cut(a, 64), s, id: id(), marks: [], note: null }); return; }
      if (c.k === 'note') {
        if (!a) return;
        if (last && !last.note) last.note = { text: cut(a, 40), s, id: id() };
        else blocks.push(last = { t: 'line', text: cut(a, 64), s, id: id(), marks: [], note: null, small: true });
        return;
      }
      if (c.k === 'circle' || c.k === 'cross' || c.k === 'underline') {
        const want = a.replace(/^["“'‘]+|["”'’]+$/g, '').trim(); if (!want) return;
        for (let i = blocks.length - 1; i >= 0; i--) {
          const bl = blocks[i]; if (bl.t !== 'line' || bl.small) continue;
          const at = spotIn(bl, want);
          if (at >= 0) { bl.marks.push({ k: c.k, at, len: want.length, s, id: id() }); return; }
        }
        return;
      }
      last = null;
      if (c.k === 'box') { if (a) blocks.push({ t: 'box', text: cut(a, 64), s, tx: id(), fr: id() }); }
      else if (c.k === 'arrow') blocks.push({ t: 'arrow', s, id: id() });
      else if (c.k === 'flow' || c.k === 'cycle') {
        const items = a.split(/\s*(?:->|→|>)\s*/).map(x => cut(x, 28)).filter(Boolean).slice(0, c.k === 'flow' ? 5 : 6);
        if (items.length >= (c.k === 'flow' ? 2 : 3)) blocks.push({ t: c.k, s, items: items.map(text => c.k === 'flow' ? { text, fr: id(), tx: id(), ar: id() } : { text, tx: id(), ar: id() }) });
      } else if (c.k === 'list') {
        const items = a.split(/\s*;\s*/).map(x => cut(x, 60)).filter(Boolean).slice(0, 6);
        if (items.length) blocks.push({ t: 'list', s, items: items.map(text => ({ text, id: id() })) });
      } else if (c.k === 'compare') {
        const cols = a.split('|').map(x => /^([^:]{1,30}):\s*(.*)$/.exec(x.trim())).filter(Boolean).slice(0, 2)
          .map(m => ({ title: cut(m[1], 30), items: m[2].split(/\s*;\s*/).map(y => cut(y, 50)).filter(Boolean).slice(0, 5) }));
        if (cols.length === 2) blocks.push({ t: 'compare', s, cols: cols.map((col, i) => ({ dv: i ? id() : null, title: col.title, ti: id(), ul: id(), items: col.items.map(text => ({ text, id: id() })) })) });
        else { const items = a.split(/\s*[;|]\s*/).map(x => cut(x, 60)).filter(Boolean).slice(0, 6); if (items.length) blocks.push({ t: 'list', s, items: items.map(text => ({ text, id: id() })) }); }
      } else if (c.k === 'timeline') {
        const items = a.split(/\s*;\s*/).map(x => /^([^:]{1,24}):\s*(.+)$/.exec(x)).filter(Boolean).slice(0, 7).map(m => ({ when: cut(m[1], 24), text: cut(m[2], 60), id: id() }));
        if (items.length) blocks.push({ t: 'timeline', s, line: id(), items });
      } else if (c.k === 'graph') { if (a && window.learnGraphHtml) blocks.push({ t: 'graph', s, spec: a.slice(0, 200), id: id() }); }
      else if (c.k === 'picture') { const spec = pictureSpec(a); if (spec) blocks.push({ t: 'picture', s, spec, id: id() }); }
    }));
    if (b.answer) blocks.push({ t: 'answer', text: b.answer, s: b.steps.length - 1, tx: id(), fr: id() });
    return blocks.filter(bl => bl.t !== 'sketch' || bl.items.length);
  }

  // ── Drawing it (the finished board; the player hides parts and draws them in) ──
  const U = (id, s, k, ms) => ' data-u="' + id + '" data-s="' + s + '" data-k="' + k + '"' + (ms ? ' data-d="' + Math.round(ms) + '"' : '');
  const MARK = { circle: 'M52 4C80 2 98 11 97 21C96 33 72 38 46 37C18 36 2 29 3 19C4 9 24 3 60 5', cross: 'M6 35L94 5', underline: 'M2 6C30 3 70 8 98 4' };
  const FRAME = 'M4 6C30 3 70 4 96 5C97 35 96 70 95 95C70 97 30 96 5 95C3 70 4 35 6 4';
  const ink = (d, id, s, cls, vb, ms) => '<svg class="wbd-ink ' + cls + '" viewBox="' + vb + '" preserveAspectRatio="none" aria-hidden="true"' + U(id, s, 'ink', ms) + '><path pathLength="1" d="' + d + '"/></svg>';
  const ARROW_DOWN = 'M15 3C16 14 14 25 15 36M7 28L15 37L23 28', ARROW_RIGHT = 'M3 10C14 9 26 11 36 10M29 4L37 10L29 16';
  function lineHtml(b) {
    let h = '', i = 0;
    for (const m of b.marks.slice().sort((x, y) => x.at - y.at)) {
      h += esc(b.text.slice(i, m.at)) + '<span class="wbd-mk wbd-mk-' + m.k + '">' + esc(b.text.slice(m.at, m.at + m.len)) +
        ink(MARK[m.k], m.id, m.s, 'wbd-mk-ink', m.k === 'underline' ? '0 0 100 10' : '0 0 100 40', m.k === 'underline' ? 320 : 480) + '</span>';
      i = m.at + m.len;
    }
    h += esc(b.text.slice(i));
    return '<div class="wbd-line' + (b.small ? ' small' : '') + '"><span class="wbd-w"' + U(b.id, b.s, 'text') + '>' + h + '</span>' +
      (b.note ? '<span class="wbd-note"' + U(b.note.id, b.note.s, 'text') + '>' + esc(b.note.text) + '</span>' : '') + '</div>';
  }
  function cycleHtml(b) {
    const N = b.items.length, W = 200, H = 120, cx = 100, cy = 60, rx = 72, ry = 42;
    const ang = i => -Math.PI / 2 + i * 2 * Math.PI / N, pt = a => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
    const gap = N <= 4 ? 0.5 : 0.34, f = v => v.toFixed(1);
    let arcs = '', labels = '';
    b.items.forEach((it, i) => {
      const [x, y] = pt(ang(i));
      labels += '<span class="wbd-cl" style="left:' + f(x / W * 100) + '%;top:' + f(y / H * 100) + '%"><span class="wbd-tx"' + U(it.tx, b.s, 'text') + '>' + esc(it.text) + '</span></span>';
      const a0 = ang(i) + gap, a1 = ang(i + 1) - gap;
      let d = '';
      for (let k = 0; k <= 16; k++) { const [px, py] = pt(a0 + (a1 - a0) * k / 16); d += (k ? 'L' : 'M') + f(px) + ' ' + f(py); }
      const [ex, ey] = pt(a1), [bx, by] = pt(a1 - 0.08), L = Math.hypot(ex - bx, ey - by) || 1, nx = (ex - bx) / L, ny = (ey - by) / L;
      d += 'M' + f(ex - nx * 7 - ny * 4.5) + ' ' + f(ey - ny * 7 + nx * 4.5) + 'L' + f(ex) + ' ' + f(ey) + 'L' + f(ex - nx * 7 + ny * 4.5) + ' ' + f(ey - ny * 7 - nx * 4.5);
      arcs += '<path pathLength="1" d="' + d + '"' + U(it.ar, b.s, 'ink', 420) + '/>';
    });
    return '<div class="wbd-cycle"><svg class="wbd-ink wbd-arcs" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true">' + arcs + '</svg>' + labels + '</div>';
  }

  // Pictures Knox sketches: hand-drawn shapes on a 400-wide canvas, filled lightly in a color.
  const f1 = v => String(Math.round(v * 10) / 10);
  const P2 = (x, y) => f1(x) + ' ' + f1(y);
  function rng(seed) { let x = (seed * 7919 + 104729) % 233280; return () => (x = (x * 9301 + 49297) % 233280) / 233280; }
  function loop(cx, cy, rx, ry, seed) { // an ellipse the way a hand draws it: a little wobble, a little overlap
    const r = rng(seed), a0 = -2.2 + r() * 0.8, ph = r() * 6.28, amp = 0.015 + r() * 0.012, N = 44, span = Math.PI * 2 + 0.3;
    let d = '';
    for (let i = 0; i <= N; i++) {
      const a = a0 + span * i / N, k = 1 + amp * Math.sin(2 * a + ph) - 0.025 * i / N;
      d += (i ? 'L' : 'M') + P2(cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a));
    }
    return d;
  }
  function stroke(pts, seed, closed) { // straight-ish sides with a slight bow
    const r = rng(seed), all = closed ? [...pts, pts[0]] : pts;
    let d = 'M' + P2(...all[0]);
    for (let i = 1; i < all.length; i++) {
      const [x1, y1] = all[i - 1], [x2, y2] = all[i], L = Math.hypot(x2 - x1, y2 - y1) || 1, bow = (r() - 0.5) * Math.min(5, L * 0.035);
      d += 'Q' + P2((x1 + x2) / 2 - (y2 - y1) / L * bow, (y1 + y2) / 2 + (x2 - x1) / L * bow) + ' ' + P2(x2, y2);
    }
    if (closed && all.length > 2) { const [x0, y0] = pts[0], [x1, y1] = pts[1]; d += 'L' + P2(x0 + (x1 - x0) * 0.06, y0 + (y1 - y0) * 0.06); }
    return d;
  }
  function smooth(pts) { // a curve through every point (Catmull-Rom)
    if (pts.length < 3) return 'M' + P2(...pts[0]) + 'L' + P2(...pts[1]);
    let d = 'M' + P2(...pts[0]);
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      d += 'C' + P2(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6) + ' ' + P2(p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6) + ' ' + P2(...p2);
    }
    return d;
  }
  function head(from, to, size = 11) {
    const L = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, ux = (to[0] - from[0]) / L, uy = (to[1] - from[1]) / L;
    return 'M' + P2(to[0] - ux * size - uy * size * 0.6, to[1] - uy * size + ux * size * 0.6) + 'L' + P2(...to) + 'L' + P2(to[0] - ux * size + uy * size * 0.6, to[1] - uy * size - ux * size * 0.6);
  }
  const lenOf = pts => pts.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
  function sketchHtml(b) {
    const W = 400;
    let maxY = 0;
    for (const it of b.items) {
      const ys = it.pts ? it.pts.map(p => p[1]) : it.k === 'rect' ? [it.y + it.h] : it.k === 'pointer' ? [it.y + 12, it.ty] : [it.y + (it.ry || 12)];
      for (const y of ys) if (y <= b.h + 90) maxY = Math.max(maxY, y); // a little past the edge grows it; a stray point is pulled in
    }
    const H = Math.round(clamp(Math.max(b.h, maxY + 12), 100, 480));
    const X = v => clamp(v, 3, W - 3), Y = v => clamp(v, 3, H - 3), pt = p => [X(p[0]), Y(p[1])];
    let svg = '', labels = '';
    const g = (it, line, fill, ms) => '<g class="sk' + (it.color ? ' c-' + it.color : '') + '"' + U(it.id, it.s, 'shape', ms) + '>' +
      (fill && it.color ? '<path class="sk-f" d="' + fill + '"/>' : '') + '<path class="sk-l" pathLength="1" d="' + line + '"/></g>';
    const label = (it, x, y) => {
      const pct = (v, of) => (clamp(v, 0, of) / of * 100).toFixed(2) + '%';
      labels += '<span class="wbd-skl" data-x="' + f1(X(x)) + '" style="left:' + pct(X(x), W) + ';top:' + pct(Y(y), H) + '"><span class="wbd-tx' + (it.color ? ' c-' + it.color : '') + '"' + U(it.id, it.s, 'text') + '>' + esc(it.text) + '</span></span>';
    };
    for (const it of b.items) {
      if (it.k === 'circle' || it.k === 'oval') {
        const cx = X(it.x), cy = Y(it.y), rx = clamp(it.rx, 2, W / 2), ry = clamp(it.ry, 2, H / 2);
        const fill = 'M' + P2(cx - rx, cy) + 'a' + P2(rx, ry) + ' 0 1 0 ' + P2(2 * rx, 0) + 'a' + P2(rx, ry) + ' 0 1 0 ' + P2(-2 * rx, 0) + 'Z';
        svg += g(it, loop(cx, cy, rx, ry, it.id + 1), fill, clamp(320 + Math.PI * (rx + ry) * 1.3, 450, 1400));
      } else if (it.k === 'rect') {
        const x = X(it.x), y = Y(it.y), x2 = X(it.x + it.w), y2 = Y(it.y + it.h), c = [[x, y], [x2, y], [x2, y2], [x, y2]];
        svg += g(it, stroke(c, it.id + 1, true), 'M' + c.map(p => P2(...p)).join('L') + 'Z', clamp(300 + (x2 - x + y2 - y) * 2.2, 450, 1400));
      } else if (it.k === 'shape') {
        const c = it.pts.map(pt);
        svg += g(it, stroke(c, it.id + 1, true), 'M' + c.map(p => P2(...p)).join('L') + 'Z', clamp(300 + lenOf([...c, c[0]]) * 1.2, 450, 1500));
      } else if (it.k === 'line' || it.k === 'curve') {
        const c = it.pts.map(pt);
        svg += g(it, it.k === 'curve' ? smooth(c) : stroke(c, it.id + 1, false), '', clamp(250 + lenOf(c) * 1.3, 350, 1400));
      } else if (it.k === 'arrow') {
        const c = it.pts.map(pt), d = c.length === 3 ? smooth(c) : stroke(c, it.id + 1, false);
        svg += g(it, d + head(c[c.length - 2], c[c.length - 1]), '', clamp(250 + lenOf(c) * 1.3, 380, 1200));
      } else if (it.k === 'dot') {
        svg += '<circle class="sk-dot' + (it.color ? ' c-' + it.color : '') + '" cx="' + f1(X(it.x)) + '" cy="' + f1(Y(it.y)) + '" r="4.5"' + U(it.id, it.s, 'fade', 200) + '/>';
      } else if (it.k === 'label') label(it, it.x, it.y);
      else if (it.k === 'pointer') {
        const a = [X(it.x), Y(it.y)], t = [X(it.tx), Y(it.ty)];
        svg += '<g class="sk sk-ptr"' + U(it.ln, it.s, 'shape', clamp(220 + lenOf([a, t]) * 1.2, 320, 900)) + '><path class="sk-l" pathLength="1" d="' + stroke([a, t], it.ln + 1, false) +
          'M' + P2(t[0] + 3, t[1]) + 'a3 3 0 1 0 -6 0a3 3 0 1 0 6 0"/></g>';
        label(it, it.x, it.y);
      }
    }
    return '<div class="wbd-skrow"><div class="wbd-sk" style="aspect-ratio:' + W + ' / ' + H + '"><svg class="wbd-skv" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + svg + '</svg>' + labels + '</div></div>';
  }
  // Labels sit where Knox put them, nudged in so none hangs off the picture.
  function fitLabels(root) {
    (root || document).querySelectorAll('.wbd-sk').forEach(sk => {
      const W = sk.clientWidth; if (!W) return;
      sk.querySelectorAll('.wbd-skl').forEach(l => {
        const w = l.offsetWidth, x = +l.dataset.x / 400 * W;
        l.style.left = clamp(x - w / 2, 2, Math.max(2, W - w - 2)).toFixed(1) + 'px';
        l.classList.add('fit');
      });
      if (!sk._wbro && window.ResizeObserver) { sk._wbro = new ResizeObserver(() => fitLabels(sk.parentElement)); sk._wbro.observe(sk); }
    });
  }

  const listHtml = (items, s) => '<ul class="wbd-list">' + items.map(it => '<li><span class="wbd-tx"' + U(it.id, s, 'text') + '><i class="wbd-dot"></i>' + esc(it.text) + '</span></li>').join('') + '</ul>';
  function blockHtml(b) {
    if (b.t === 'title') return '<div class="wbd-title"><span class="wbd-tx"' + U(b.tx, b.s, 'text') + '>' + esc(b.text) + '</span>' + ink(MARK.underline, b.ul, b.s, 'wbd-ul', '0 0 100 10', 380) + '</div>';
    if (b.t === 'line') return lineHtml(b);
    if (b.t === 'sketch') return sketchHtml(b);
    if (b.t === 'box') return '<div class="wbd-boxrow"><div class="wbd-box"><span class="wbd-tx"' + U(b.tx, b.s, 'text') + '>' + esc(b.text) + '</span>' + ink(FRAME, b.fr, b.s, 'wbd-frame', '0 0 100 100', 560) + '</div></div>';
    if (b.t === 'answer') return '<div class="wbd-boxrow"><div class="wbd-box wbd-ans"><span class="wbd-tx"' + U(b.tx, b.s, 'text') + '><b>Answer:</b> ' + esc(b.text) + '</span>' + ink(FRAME, b.fr, b.s, 'wbd-frame', '0 0 100 100', 620) + '</div></div>';
    if (b.t === 'arrow') return '<div class="wbd-arrow">' + ink(ARROW_DOWN, b.id, b.s, 'wbd-darr', '0 0 30 40', 380) + '</div>';
    if (b.t === 'flow') return '<div class="wbd-flow">' + b.items.map((it, i) => '<div class="wbd-fbox">' + ink(FRAME, it.fr, b.s, 'wbd-frame', '0 0 100 100', 420) +
      '<span class="wbd-tx"' + U(it.tx, b.s, 'text') + '>' + esc(it.text) + '</span></div>' + (i < b.items.length - 1 ? ink(ARROW_RIGHT, it.ar, b.s, 'wbd-rarr', '0 0 40 20', 300) : '')).join('') + '</div>';
    if (b.t === 'cycle') return cycleHtml(b);
    if (b.t === 'list') return listHtml(b.items, b.s);
    if (b.t === 'compare') return '<div class="wbd-cmp">' + b.cols.map((col, i) => '<div class="wbd-col c' + i + '">' + (col.dv !== null ? ink('M5 2L5 98', col.dv, b.s, 'wbd-dv', '0 0 10 100', 360) : '') + '<div class="wbd-ch"><span class="wbd-tx"' + U(col.ti, b.s, 'text') + '>' + esc(col.title) + '</span>' +
      ink(MARK.underline, col.ul, b.s, 'wbd-ul', '0 0 100 10', 300) + '</div>' + listHtml(col.items, b.s) + '</div>').join('') + '</div>';
    if (b.t === 'timeline') return '<div class="wbd-tl">' + ink('M5 1L5 99', b.line, b.s, 'wbd-tline', '0 0 10 100', 520) + '<ol>' +
      b.items.map(it => '<li><span class="wbd-tx"' + U(it.id, b.s, 'text') + '><i class="wbd-tdot"></i><b>' + esc(it.when) + '</b> ' + esc(it.text) + '</span></li>').join('') + '</ol></div>';
    if (b.t === 'graph') { const gr = window.learnGraphHtml?.(b.spec) || ''; return gr ? '<div class="wbd-graph"' + U(b.id, b.s, 'graph', 1700) + '>' + gr + '</div>' : ''; }
    if (b.t === 'picture') {
      const D = globalThis.KnoxDraw, svg = D ? D.svg(b.spec) : '';
      if (D && !svg) return '';
      if (!D) ensureDraw().then(fillPictures);
      return '<div class="wbd-picrow"><div class="wbd-pic' + (svg ? ' ready' : '') + '"' + U(b.id, b.s, 'fade', 450) + (svg ? '' : ' data-pic="' + esc(JSON.stringify(b.spec)) + '"') + '>' + svg + '</div></div>';
    }
    return '';
  }

  const SV = (body, extra = '') => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + extra + '>' + body + '</svg>';
  const I = {
    board: SV('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 12c1.5-3 3-3 4 0s2.5 3 4-1"/><path d="M8 20l2-4M16 20l-2-4"/>', ' stroke-width="2"'),
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg>',
    replay: SV('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
    skip: SV('<path d="m5 5 7 7-7 7"/><path d="m13 5 7 7-7 7"/>'),
    pencil: SV('<path d="M4 20l4-1 11-11-3-3L5 16l-1 4Z"/><path d="m14 6 3 3"/>'),
    lasso: SV('<path d="M12 4c5 0 9 2.4 9 5.6S17 15 12 15 3 12.8 3 9.6 7 4 12 4Z"/><path d="M7 14.2c-.6 1.6 0 3.3 1.6 3.8 1.2.4 1.8 1.4 1.4 3"/>'),
    full: SV('<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
    pdf: SV('<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>'),
    follow: SV('<path d="M12 5v14"/><path d="m6 13 6 6 6-6"/>'),
    check: SV('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'),
    ask: SV('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12Z"/><path d="M9.6 9.5a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.4"/><path d="M12 17h.01"/>'),
    camera: SV('<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.5"/>'),
    // The marker is the color of the ink it's drawing with (whiteboard.css: --pen).
    pen: '<svg viewBox="0 0 28 28" aria-hidden="true"><g transform="rotate(45 14 14)"><rect class="pb" x="10" y="-3" width="8" height="19" rx="2.5" stroke-width="1.5"/><rect class="pc" x="10" y="-3" width="8" height="5" rx="2"/><path class="pw" d="M10.5 16h7l-1.6 6h-3.8Z" stroke-width="1.3" stroke-linejoin="round"/><path class="pn" d="M12.3 22h3.4l-.9 4.2h-1.6Z"/></g></svg>',
  };
  const SPEEDS = [1, 1.25, 1.5, 0.75];
  const speed = () => { const v = +store('knoxBoardSpeed'); return SPEEDS.includes(v) ? v : 1; };
  const speedLabel = v => (v === 1 ? '1' : String(v)) + '×';

  // The whole reply: Knox's line, the board, the answer, a quick check and what to ask next.
  function render(text) {
    const b = parse(text); if (!b) return '';
    font();
    const blocks = model(b);
    const body = blocks.map(blockHtml).join('');
    if (!body) return '';
    const N = b.steps.length, btn = (a, label, icon, extra = '') => '<button type="button" class="wbd-b" data-a="' + a + '" aria-label="' + label + '" title="' + label + '"' + extra + '>' + icon + '</button>';
    const check = b.check ? '<div class="wbx-check" data-correct="' + b.check.correct + '"><div class="wbx-check-h">' + I.check + 'Quick check</div><p class="wbx-check-q">' + esc(b.check.q) + '</p>' +
      '<div class="wbx-choices">' + b.check.choices.map((c, i) => '<button type="button" data-ch="' + i + '"><span class="wbx-ch-l">' + 'ABCD'[i] + '</span>' + esc(c) + '</button>').join('') + '</div>' +
      '<p class="wbx-why" hidden><b></b> ' + esc(b.check.why) + '</p></div>' : '';
    return '<div class="wbx">' +
      (b.intro ? '<p class="wbx-intro">' + esc(b.intro) + '</p>' : '') +
      '<figure class="wbd" role="group" aria-label="Whiteboard: ' + esc(b.title) + '">' +
        '<div class="wbd-surface">' + body + '<span class="wbd-pen" aria-hidden="true">' + I.pen + '</span></div>' +
        '<div class="wbd-bar">' +
          '<div class="wbd-cap" aria-live="polite"><span class="wbd-cap-n"></span><p class="wbd-cap-t"></p></div>' +
          '<div class="wbd-row">' + btn('play', 'Play it again', I.replay) +
            '<div class="wbd-prog">' + b.steps.map((st, i) => '<button type="button" class="wbd-seg" data-step="' + i + '" aria-label="Step ' + (i + 1) + ' of ' + N + '" title="Step ' + (i + 1) + ': ' + esc(cut(st.say, 90)) + '"><i></i></button>').join('') + '</div>' +
            btn('skip', 'Show the whole board', I.skip) +
            '<button type="button" class="wbd-b wbd-speed" data-a="speed" aria-label="Speed" title="Speed">' + speedLabel(speed()) + '</button>' +
            btn('lasso', 'Circle a part to ask about it', I.lasso, ' aria-pressed="false"') +
            btn('full', 'Full screen', I.full) + btn('pdf', 'Save as PDF', I.pdf) +
          '</div>' +
          '<button type="button" class="wbd-follow" data-a="follow" hidden>' + I.follow + 'Follow Knox</button>' +
        '</div>' +
      '</figure>' + check +
      (b.next.length ? '<div class="wbx-next">' + b.next.map(x => '<button type="button" data-next="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' : '') +
      '<details class="wbx-said"><summary>What Knox said</summary><ol>' + b.steps.map((st, i) => '<li><button type="button" class="wbd-st" data-step="' + i + '" title="Play from here">' + esc(st.say) + '</button></li>').join('') + '</ol></details>' +
    '</div>';
  }
  // Plain text for Copy and Save: what Knox said, and the words on the board.
  function text(answer) {
    const b = parse(answer); if (!b) return String(answer || '');
    const out = [];
    if (b.intro) out.push(b.intro, '');
    out.push('Whiteboard: ' + b.title);
    b.steps.forEach((st, i) => {
      out.push((i + 1) + '. ' + st.say);
      st.draw.forEach(raw => {
        const c = command(raw); if (!c || !c.a) return;
        if (c.sketch) { if (c.k === 'label' || c.k === 'pointer') { const t = args(c.a, c.k).text; if (t) out.push('   (picture) ' + t); } return; }
        if (['write', 'note', 'box', 'list', 'compare', 'timeline'].includes(c.k)) out.push('   ' + c.a);
        else if (c.k === 'flow' || c.k === 'cycle') out.push('   ' + c.a.split(/\s*(?:->|→|>)\s*/).join(' → ') + (c.k === 'cycle' ? ' → (back to the start)' : ''));
        else if (c.k === 'graph') out.push('   Graph: ' + c.a);
      });
    });
    if (b.answer) out.push('', 'Answer: ' + b.answer);
    if (b.check) out.push('', 'Quick check: ' + b.check.q, ...b.check.choices.map((c, i) => '   ' + 'ABCD'[i] + ') ' + c));
    return out.join('\n');
  }

  // ── The player: Knox draws one step at a time, its caption underneath ──
  let current = null;
  const inkPaths = el => el.tagName.toLowerCase() === 'path' ? [el] : [...el.querySelectorAll('path')];
  function player(fig) {
    if (fig._wbd) return fig._wbd;
    fig.querySelectorAll('.wbd-graph .lg-curves path').forEach(p => p.setAttribute('pathLength', '1'));
    const P = {
      fig, wrap: fig.closest('.wbx') || fig, surface: fig.querySelector('.wbd-surface'), pen: fig.querySelector('.wbd-pen'), cap: fig.querySelector('.wbd-cap'),
      units: [...fig.querySelectorAll('[data-u]')].map(el => ({ el, id: +el.dataset.u, s: +el.dataset.s, k: el.dataset.k, d: +el.dataset.d || 0 })).sort((a, b) => a.id - b.id),
      segs: [...fig.querySelectorAll('.wbd-seg')],
      steps: [...(fig.closest('.wbx') || fig).querySelectorAll('.wbx-said .wbd-st')].map(b => ({ say: b.textContent || '' })),
      time: 0, total: 0, cur: -1, playing: false, follow: true,
    };
    while (P.steps.length < P.segs.length) P.steps.push({ say: '' });
    return (fig._wbd = P);
  }
  function schedule(P) {
    const fast = !motionOK();
    let t = 0;
    P.steps.forEach((st, s) => {
      st.start = t;
      let c = t + 250;
      P.units.filter(u => u.s === s).forEach(u => {
        u.dur = fast ? 0 : u.k === 'text' ? clamp(240 + 34 * (u.el.textContent || '').length, 380, 1600) : u.d || 400;
        u.start = c; c += u.dur + (fast ? 0 : 150);
      });
      const read = clamp(900 + 55 * st.say.length, 1800, 9000); // time to read the caption
      st.end = Math.max(c + 500, t + read);
      t = st.end;
    });
    P.units.filter(u => !(u.s < P.steps.length)).forEach(u => { u.start = 0; u.dur = 0; });
    P.total = t;
  }
  // A drawn line stretched to fit its box (preserveAspectRatio none) draws unevenly in some
  // browsers. Before Knox draws one, its viewBox becomes its real size in pixels and the
  // path is scaled to match, so it draws evenly everywhere. (Sketches keep their shape.)
  function fitSvg(svg) {
    if (!svg || !svg.classList?.contains('wbd-ink')) return;
    const w = svg.clientWidth, h = svg.clientHeight; if (!w || !h) return;
    const vb = (svg.dataset.vb || (svg.dataset.vb = svg.getAttribute('viewBox'))).split(/\s+/).map(Number);
    const sx = w / vb[2], sy = h / vb[3];
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.querySelectorAll('path').forEach(path => {
      const d = path.dataset.o || (path.dataset.o = path.getAttribute('d'));
      let i = 0; // these paths are only M, L and C with x y pairs
      path.setAttribute('d', d.replace(/-?\d*\.?\d+/g, n => ((i++ % 2 ? (+n - vb[1]) * sy : (+n - vb[0]) * sx)).toFixed(1)));
    });
  }
  const dash = (path, q) => { path.style.strokeDasharray = q < 1 ? '1' : ''; path.style.strokeDashoffset = q < 1 ? String(1 - q) : ''; };
  function paint(u, p) {
    const el = u.el, st = el.style;
    st.visibility = p > 0 ? '' : 'hidden';
    if (u.k === 'text') st.clipPath = p > 0 && p < 1 ? 'inset(-0.4em ' + ((1 - p) * 100).toFixed(2) + '% -0.4em -0.4em)' : '';
    else if (u.k === 'ink') inkPaths(el).forEach(path => dash(path, p));
    else if (u.k === 'shape') {
      const line = el.querySelector('.sk-l'), fill = el.querySelector('.sk-f');
      if (line) dash(line, clamp(p / 0.8));
      if (fill) fill.style.opacity = p < 1 ? String(clamp((p - 0.75) / 0.25)) : '';
    }
    else if (u.k === 'fade') st.opacity = p < 1 ? String(p) : '';
    else if (u.k === 'graph') {
      st.opacity = p < 0.25 ? String(p / 0.25) : '';
      el.querySelectorAll('.lg-curves path').forEach(path => dash(path, clamp((p - 0.25) / 0.75)));
    }
  }
  function clean(P) {
    P.units.forEach(u => {
      u.p = undefined; const st = u.el.style; st.visibility = st.clipPath = st.opacity = '';
      u.el.querySelectorAll('path').forEach(p => { p.style.strokeDasharray = p.style.strokeDashoffset = p.style.opacity = ''; });
      if (u.el.tagName.toLowerCase() === 'path') u.el.style.strokeDasharray = u.el.style.strokeDashoffset = '';
    });
  }
  // Where Knox's pen is: along the words he's writing, or on the line he's drawing.
  function penAt(P, u, p) {
    const sr = P.surface.getBoundingClientRect(), k = sr.width / (P.surface.offsetWidth || 1) || 1;
    const rel = (x, y) => [(x - sr.left) / k, (y - sr.top) / k];
    if (u.k === 'ink' || u.k === 'graph' || u.k === 'shape') {
      const path = u.k === 'graph' ? u.el.querySelector('.lg-curves path') : u.k === 'shape' ? u.el.querySelector('.sk-l') : inkPaths(u.el)[0];
      const q = u.k === 'graph' ? clamp((p - 0.25) / 0.75) : u.k === 'shape' ? clamp(p / 0.8) : p;
      const svg = path?.ownerSVGElement, vb = svg?.viewBox?.baseVal;
      if (path && vb && vb.width) {
        const r = svg.getBoundingClientRect(); if (!r.width && !r.height) return null; // not shown (a phone's compare divider)
        const pt = path.getPointAtLength(path.getTotalLength() * q);
        return rel(r.left + (pt.x - vb.x) / vb.width * r.width, r.top + (pt.y - vb.y) / vb.height * r.height);
      }
    }
    const r = u.el.getBoundingClientRect(); if (!r.width && !r.height) return null;
    return rel(r.left + r.width * p, r.bottom - r.height * 0.32);
  }
  function render_(P) {
    let active = null;
    for (const u of P.units) {
      const p = u.dur ? clamp((P.time - u.start) / u.dur) : P.time >= u.start ? 1 : 0;
      if (p > 0 && p < 1) active = { u, p };
      if (p !== u.p) { u.p = p; paint(u, p); }
    }
    let cur = 0;
    P.steps.forEach((st, i) => { if (P.time >= st.start) cur = i; });
    if (cur !== P.cur) setStep(P, cur);
    P.segs.forEach((seg, i) => {
      const st = P.steps[i], v = !st ? 0 : P.time >= st.end ? 1 : P.time <= st.start ? 0 : (P.time - st.start) / (st.end - st.start);
      seg.style.setProperty('--p', v.toFixed(3));
    });
    if (active) {
      if (active.u !== P.drawing) {
        P.drawing = active.u;
        if (active.u.k === 'ink') fitSvg(active.u.el.ownerSVGElement || active.u.el);
        inkColor(P, active.u);
        follow(P, active.u.el);
      }
      const at = penAt(P, active.u, active.p);
      if (at) { const [x, y] = at; P.pen.style.transform = 'translate(' + (x - 4).toFixed(1) + 'px,' + (y - 24).toFixed(1) + 'px)'; P.pen.classList.add('on'); }
    }
  }
  // Knox picks up the marker in the color he's about to draw with (a picture keeps the last one).
  function inkColor(P, u) {
    let c = '';
    if (u.k === 'graph') { const path = u.el.querySelector('.lg-curves path'); c = path ? getComputedStyle(path).stroke : ''; }
    else if (u.k === 'shape') { const path = u.el.querySelector('.sk-l'); c = path ? getComputedStyle(path).stroke : ''; }
    else if (u.k !== 'fade') c = getComputedStyle(u.el).color;
    if (c && c !== 'none') P.pen.style.setProperty('--pen', c);
  }
  function setStep(P, i) {
    P.cur = i;
    const st = P.steps[i]; if (!st) return;
    P.cap.querySelector('.wbd-cap-n').textContent = (i + 1) + ' / ' + P.steps.length;
    P.cap.querySelector('.wbd-cap-t').textContent = st.say;
  }
  // Keep what Knox is drawing in view, until the student scrolls on their own ("Follow Knox" comes back).
  function scroller(el) {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement;
  }
  function follow(P, el, force) {
    if (!P.follow && !force) return;
    const sc = P.scroller || (P.scroller = scroller(P.fig)); if (!sc || !el) return;
    const z = (sc.getBoundingClientRect().height / (sc.clientHeight || 1)) || 1;
    const r = el.getBoundingClientRect(), isDoc = sc === document.scrollingElement, sr = isDoc ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect();
    const bar = P.fig.querySelector('.wbd-bar')?.offsetHeight || 0;
    const below = r.bottom + 24 + bar * z - sr.bottom, above = sr.top + 16 - r.top;
    const by = below > 0 ? Math.min(below, r.top - sr.top - 16) : above > 0 ? -above : 0;
    if (by) sc.scrollBy({ top: by / z, behavior: motionOK() ? 'smooth' : 'auto' });
  }
  function watchScroll(P, on) {
    const sc = P.scroller || (P.scroller = scroller(P.fig)); if (!sc) return;
    const target = sc === document.scrollingElement ? window : sc;
    if (P.offScroll) { ['wheel', 'touchmove'].forEach(ev => target.removeEventListener(ev, P.offScroll)); P.offScroll = null; }
    if (!on) return;
    P.offScroll = () => { if (P.playing && P.follow) { P.follow = false; P.fig.querySelector('.wbd-follow').hidden = false; } };
    ['wheel', 'touchmove'].forEach(ev => target.addEventListener(ev, P.offScroll, { passive: true }));
  }
  function frame(P, now) {
    P.raf = 0;
    if (!P.playing) return;
    if (!P.fig.isConnected) { finish(P); return; }
    const dt = (P.last ? Math.min(80, now - P.last) : 16) * P.speed; P.last = now;
    let t = P.time + dt;
    P.time = Math.min(P.total, t);
    render_(P);
    if (P.time >= P.total) { finish(P); return; }
    P.raf = requestAnimationFrame(n => frame(P, n));
  }
  function setPlayButton(P) {
    const b = P.fig.querySelector('[data-a="play"]'); if (!b) return;
    const on = P.fig.classList.contains('wbd-on'), label = !on ? 'Play it again' : P.playing ? 'Pause' : 'Play';
    b.innerHTML = !on ? I.replay : P.playing ? I.pause : I.play;
    b.setAttribute('aria-label', label); b.title = label;
  }
  function play(P, from = 0) {
    if (current && current !== P) finish(current);
    current = P;
    lasso(P, false);
    P.speed = speed();
    schedule(P);
    P.time = P.steps[from]?.start || 0; P.cur = -1; P.drawing = null; P.playing = true; P.last = 0; P.follow = true;
    P.fig.querySelector('.wbd-follow').hidden = true;
    P.pen.style.removeProperty('--pen');
    P.units.forEach(u => { u.p = undefined; });
    P.fig.querySelectorAll('svg.wbd-ink').forEach(fitSvg);
    P.fig.classList.add('wbd-on'); P.fig.classList.remove('wbd-paused'); P.wrap.classList.add('wbx-playing');
    setPlayButton(P);
    render_(P);
    watchScroll(P, true);
    cancelAnimationFrame(P.raf); P.raf = requestAnimationFrame(n => frame(P, n));
  }
  function pause(P) {
    if (!P.playing) return;
    P.playing = false; cancelAnimationFrame(P.raf); P.raf = 0;
    P.fig.classList.add('wbd-paused'); setPlayButton(P);
  }
  function resume(P) {
    if (P.playing || !P.fig.classList.contains('wbd-on')) return;
    P.playing = true; P.last = 0;
    P.fig.classList.remove('wbd-paused'); setPlayButton(P);
    P.raf = requestAnimationFrame(n => frame(P, n));
  }
  function finish(P) {
    cancelAnimationFrame(P.raf); P.raf = 0; P.playing = false;
    if (current === P) current = null;
    clean(P); P.pen.classList.remove('on'); P.pen.style.transform = '';
    P.fig.classList.remove('wbd-on', 'wbd-paused'); P.wrap.classList.remove('wbx-playing');
    P.fig.querySelector('.wbd-follow').hidden = true;
    P.segs.forEach(seg => seg.style.removeProperty('--p'));
    watchScroll(P, false);
    setPlayButton(P);
  }

  // A new reply: Knox draws it (old boards and reduced motion show it finished).
  function autoplay(root) {
    const fig = root?.querySelector?.('.wbd');
    if (!fig) return;
    fitLabels(fig);
    if (!motionOK() || fig._wbd) return;
    const P = player(fig);
    const go = () => { if (!P.started && fig.isConnected) { P.started = true; fitLabels(fig); play(P, 0); } };
    Promise.race([document.fonts?.load?.('22px "Patrick Hand"'), new Promise(r => setTimeout(r, 1200))]).then(go, go);
  }

  // ── Circle it: the student circles a part of the board, and asks about just that ──
  function lasso(P, on) {
    const b = P.fig.querySelector('[data-a="lasso"]');
    P.fig.classList.toggle('wbd-lassoing', on);
    if (b) b.setAttribute('aria-pressed', String(on));
    P.fig.querySelector('.wbd-lasso')?.remove();
    P.fig.querySelector('.wbd-pop')?.remove();
    if (!on) return;
    if (P.fig.classList.contains('wbd-on')) finish(P);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'wbd-lasso');
    P.surface.append(svg);
    let pts = null, path = null;
    const at = e => { const r = P.surface.getBoundingClientRect(), k = r.width / (P.surface.offsetWidth || 1) || 1; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
    svg.addEventListener('pointerdown', e => {
      e.preventDefault(); svg.setPointerCapture?.(e.pointerId);
      P.fig.querySelector('.wbd-pop')?.remove();
      svg.innerHTML = ''; pts = [at(e)];
      path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); svg.append(path);
    });
    svg.addEventListener('pointermove', e => {
      if (!pts) return;
      const p = at(e), q = pts[pts.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 3) return;
      pts.push(p); path.setAttribute('d', 'M' + pts.map(v => v.map(n => n.toFixed(1)).join(' ')).join('L'));
    });
    const done = () => {
      if (!pts) return;
      const loop = pts; pts = null;
      if (loop.length < 4) { svg.innerHTML = ''; return; }
      const xs = loop.map(p => p[0]), ys = loop.map(p => p[1]);
      const box = { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
      const sr = P.surface.getBoundingClientRect(), k = sr.width / (P.surface.offsetWidth || 1) || 1;
      const inside = (x, y) => { let c = false; for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) { const [xi, yi] = loop[i], [xj, yj] = loop[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
      const words = [];
      P.surface.querySelectorAll('[data-k="text"]').forEach(el => {
        const r = el.getBoundingClientRect(), x = (r.left + r.width / 2 - sr.left) / k, y = (r.top + r.height / 2 - sr.top) / k;
        const hit = inside(x, y) || (x > box.l && x < box.r && y > box.t && y < box.b && r.width / k < (box.r - box.l) * 1.6);
        const t = el.textContent.replace(/\s+/g, ' ').trim();
        if (hit && t && !words.includes(t)) words.push(t);
      });
      ask(P, words.join(' / '), [(box.l + box.r) / 2, box.b]);
    };
    svg.addEventListener('pointerup', done); svg.addEventListener('pointercancel', done);
  }
  // "Ask Knox about this" under what was circled or tapped.
  function ask(P, what, [x, y]) {
    P.fig.querySelector('.wbd-pop')?.remove();
    const pop = document.createElement('div');
    pop.className = 'wbd-pop';
    const shown = cut(what, 90);
    pop.innerHTML = (shown ? '<span class="wbd-pop-t">“' + esc(shown) + '”</span>' : '<span class="wbd-pop-t">This part of the picture</span>') +
      '<button type="button" class="wbd-pop-go" data-a="ask">' + I.ask + 'Ask Knox about this</button><button type="button" class="wbd-pop-x" data-a="unpop" aria-label="Close">×</button>';
    pop.dataset.what = cut(what, 240);
    P.surface.append(pop);
    const w = pop.offsetWidth, W = P.surface.clientWidth;
    pop.style.left = clamp(x - w / 2, 6, Math.max(6, W - w - 6)) + 'px';
    pop.style.top = (y + 10) + 'px';
  }
  function sendAsk(P, what) {
    if (window._appAskBusy) return;
    lasso(P, false);
    const q = what ? 'On the board, I don’t get this part: “' + what + '”. Can you explain it another way?' : 'I circled part of the picture on the board. Can you explain that part another way?';
    window.appSetQuestion?.(q);
    window.appHandleAsk?.();
  }

  // Save as PDF: the finished board on its own page, then the browser's print (Save as PDF).
  function savePdf(P) {
    finish(P);
    const w = window.open('', '_blank'); if (!w) return;
    const styles = [...document.querySelectorAll('link[rel="stylesheet"], style')].map(n => n.outerHTML).join('');
    const title = P.fig.getAttribute('aria-label')?.replace(/^Whiteboard: /, '') || 'Whiteboard';
    const copy = P.wrap.cloneNode(true);
    copy.querySelectorAll('.wbd-bar, .wbx-next, .wbd-pen, .wbd-pop, .wbd-lasso, .wbx-said').forEach(n => n.remove());
    copy.querySelectorAll('.wbd-skl').forEach(l => { l.classList.remove('fit'); l.style.left = (+l.dataset.x / 4).toFixed(2) + '%'; });
    w.document.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + esc(title) + ' · Knox Knows</title>' + styles +
      '<style>html,body{height:auto!important;overflow:visible!important;background:#fff!important}body{margin:0;padding:24px}.wbx{max-width:820px;margin:0 auto}.wbx-check button{pointer-events:none}@page{margin:14mm}</style></head>' +
      '<body class="knox-board-mode wbx-print">' + copy.outerHTML + '</body></html>');
    w.document.close();
    const go = () => { try { w.focus(); w.print(); } catch (_) {} };
    (w.document.fonts?.ready || Promise.resolve()).then(() => setTimeout(go, 250), go);
  }

  document.addEventListener('click', e => {
    const wrap = e.target.closest('.wbx'); if (!wrap) return;
    const fig = wrap.querySelector('.wbd'); if (!fig) return;
    const P = player(fig);
    const ch = e.target.closest('.wbx-choices [data-ch]');
    if (ch) { // the quick check
      const box = ch.closest('.wbx-check'); if (box.classList.contains('done')) return;
      const right = +box.dataset.correct, pick = +ch.dataset.ch;
      box.classList.add('done', pick === right ? 'right' : 'wrong');
      box.querySelectorAll('[data-ch]').forEach(b => { b.disabled = true; b.classList.toggle('is-right', +b.dataset.ch === right); b.classList.toggle('is-wrong', b === ch && pick !== right); });
      const why = box.querySelector('.wbx-why'); why.hidden = false; why.querySelector('b').textContent = pick === right ? 'Yes!' : 'Not quite.';
      return;
    }
    const nx = e.target.closest('[data-next]');
    if (nx) { if (!window._appAskBusy && !wrap.classList.contains('wbx-old')) { window.appSetQuestion?.(nx.dataset.next); window.appHandleAsk?.(); } return; }
    const st = e.target.closest('.wbd-st, .wbd-seg');
    if (st) { play(P, +st.dataset.step || 0); return; }
    const b = e.target.closest('[data-a]');
    if (!b) { // tap a line on a finished board → ask about it
      const t = !fig.classList.contains('wbd-on') && !fig.classList.contains('wbd-lassoing') && e.target.closest('.wbd-surface [data-k="text"]');
      if (t) {
        const sr = P.surface.getBoundingClientRect(), r = t.getBoundingClientRect(), k = sr.width / (P.surface.offsetWidth || 1) || 1;
        ask(P, t.textContent.replace(/\s+/g, ' ').trim(), [(r.left + r.width / 2 - sr.left) / k, (r.bottom - sr.top) / k]);
      } else if (!e.target.closest('.wbd-pop, .wbd-lasso')) P.fig.querySelector('.wbd-pop')?.remove();
      return;
    }
    const a = b.dataset.a;
    if (a === 'play') { if (!fig.classList.contains('wbd-on')) play(P, 0); else if (P.playing) pause(P); else resume(P); }
    else if (a === 'skip') finish(P);
    else if (a === 'speed') {
      const v = SPEEDS[(SPEEDS.indexOf(speed()) + 1) % SPEEDS.length];
      store('knoxBoardSpeed', String(v));
      document.querySelectorAll('.wbd-speed').forEach(x => { x.textContent = speedLabel(v); });
      if (current) current.speed = v;
    } else if (a === 'lasso') lasso(P, !fig.classList.contains('wbd-lassoing'));
    else if (a === 'follow') { P.follow = true; b.hidden = true; follow(P, P.drawing?.el, true); }
    else if (a === 'full') { if (document.fullscreenElement === fig) document.exitFullscreen?.(); else fig.requestFullscreen?.().catch(() => {}); }
    else if (a === 'pdf') savePdf(P);
    else if (a === 'ask') sendAsk(P, b.closest('.wbd-pop')?.dataset.what || '');
    else if (a === 'unpop') { b.closest('.wbd-pop')?.remove(); if (fig.classList.contains('wbd-lassoing')) fig.querySelector('.wbd-lasso').innerHTML = ''; }
  });
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const lassoing = document.querySelector('.wbd.wbd-lassoing'); if (lassoing) { lasso(player(lassoing), false); return; }
    if (current?.playing && document.fullscreenElement !== current.fig) pause(current);
  });

  // Only the newest reply asks what's next; a cleared chat stops the board.
  function settle() {
    const thread = document.getElementById('chatThread'); if (!thread) return;
    const all = thread.querySelectorAll('.wbx'), latest = all[all.length - 1];
    all.forEach(w => w.classList.toggle('wbx-old', w !== latest));
    fitLabels(thread);
    if (current && !current.fig.isConnected) finish(current);
  }
  const thread = document.getElementById('chatThread');
  if (thread) new MutationObserver(settle).observe(thread, { childList: true });

  // While Knox thinks: the board is getting ready.
  const THINK = ['Grabbing the markers…', 'Planning the board…', 'Sketching it out…', 'Almost ready to draw…'];
  function thinking() {
    font();
    const id = 'wbt' + Math.random().toString(36).slice(2, 7);
    let n = 0, gone = 0;
    const tick = setInterval(() => {
      const el = document.getElementById(id);
      if (!el) { if (++gone > 2) clearInterval(tick); return; }
      el.textContent = THINK[++n % THINK.length];
    }, 2600);
    return '<div class="wbd-think"><span class="wbd-think-pen">' + I.pen + '</span><span class="wbd-think-line"></span><span class="wbd-think-t" id="' + id + '">' + THINK[0] + '</span></div>';
  }

  // ── Whiteboard mode: its own home screen, and Knox draws every answer ─────────
  const IDEAS = [
    'How does the heart pump blood?', 'Draw a plant cell and label it', 'Solve 3x − 7 = 11', 'What is the Pythagorean theorem?',
    'Why did World War 1 start?', 'How does a volcano erupt?', 'How do I find the area of a circle?', 'How does the water cycle work?',
    'Why does the Moon have phases?', 'How do I add 2/3 + 1/4?', 'How does a bill become a law?', 'What is a food web?',
    'How does a simple circuit work?', 'What are the parts of a story’s plot?', 'What causes the seasons?', 'How do I graph y = 2x + 1?',
    'Draw the layers of the Earth', 'How do plants make food?', 'What is a right triangle?', 'How does the digestive system work?',
  ];
  function homeHtml() {
    const pool = IDEAS.slice().sort(() => Math.random() - 0.5), picks = [pool.find(q => /\d/.test(q)), ...pool.filter(q => !/\d/.test(q)).slice(0, 3)].filter(Boolean);
    return '<div class="wbh-badge">' + I.board + 'Whiteboard</div>' +
      '<div class="wbh-board">' +
        '<h1 class="wbh-title"><span>What should I draw?</span><svg class="wbh-ul" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="' + MARK.underline + '"/></svg></h1>' +
        '<p class="wbh-sub">Ask about anything. Knox draws it out on the board and explains each step as he goes.</p>' +
        '<div class="wbh-ideas">' + picks.map((q, i) => '<button type="button" class="wbh-note n' + i + '" data-idea="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div>' +
        '<div class="wbh-tray" aria-hidden="true"><i class="m r"></i><i class="m b"></i><i class="m g"></i><i class="er"></i></div>' +
      '</div>' +
      '<ul class="wbh-how"><li>' + I.pencil + 'Watch it drawn step by step</li><li>' + I.lasso + 'Circle any part to ask about it</li><li>' + I.camera + 'Snap a problem, Knox works it out</li></ul>' +
      '<div class="wbh-recent" hidden><div class="wbh-recent-h">Your boards</div><div class="wbh-recent-list"></div></div>';
  }
  function recent() {
    const box = document.querySelector('#wbHome .wbh-recent'); if (!box) return;
    const rows = [...document.querySelectorAll('#sidebarHistoryList .sidebar-history-item.shi-board[data-conversation-id]')].slice(0, 3);
    box.hidden = !rows.length || !window.currentUser;
    const list = box.querySelector('.wbh-recent-list'); list.innerHTML = '';
    rows.forEach(r => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'wbh-old'; b.dataset.conv = r.dataset.conversationId;
      b.innerHTML = I.board + '<span></span>';
      b.querySelector('span').textContent = r.querySelector('.shi-text')?.textContent || 'Whiteboard'; // textContent → no XSS
      list.append(b);
    });
  }
  function home() {
    const ws = document.getElementById('welcomeScreen'); if (!ws) return;
    let h = document.getElementById('wbHome');
    if (!h) {
      h = document.createElement('div'); h.id = 'wbHome'; h.className = 'wbh';
      ws.prepend(h);
      h.addEventListener('click', e => {
        const idea = e.target.closest('[data-idea]');
        if (idea) { window.appSetQuestion?.(idea.dataset.idea); window.appHandleAsk?.(); return; }
        const old = e.target.closest('[data-conv]');
        if (old) window.openConversation?.(old.dataset.conv);
      });
    }
    font();
    h.innerHTML = homeHtml();
    recent(); setTimeout(recent, 1500);
  }
  let on = false;
  function mode(next) {
    next = !!next;
    window._boardModeActive = next;
    document.body.classList.toggle('knox-board-mode', next);
    if (next && !on) home();
    on = next;
  }
  window.openWhiteboard = function () {
    window.appStartNewChat?.(); // a fresh chat (it leaves any other mode)
    mode(true);
    document.querySelectorAll('.sidebar-quicknav-link').forEach(el => el.classList.toggle('sidebar-nav-active', (el.dataset.nav || el.dataset.mobileNav) === 'board'));
    if (!window.matchMedia?.('(hover: none)').matches) document.getElementById('appChatInput')?.focus();
  };

  // The sidebar button (sidebar-tools.js keeps it under ··· More unless you pick it).
  const NAV_ICON = '<span class="sq-icon" aria-hidden="true">' + I.board + '</span>';
  function addButtons() {
    document.querySelectorAll('.sidebar-quicknav').forEach(nav => {
      if (nav.querySelector(':scope > .wb-nav')) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'sidebar-quicknav-link wb-nav'; b.dataset.nav = 'board'; b.setAttribute('aria-label', 'Whiteboard');
      b.innerHTML = NAV_ICON + '<span class="sidebar-collapsible">Whiteboard</span>';
      b.addEventListener('click', () => { window.openWhiteboard(); window.closeMobileHistory?.(); });
      nav.append(b);
    });
  }

  window.knoxWhiteboard = { render, text, parse, model, play: autoplay, thinking, mode };
  addButtons();
  if (window.__knoxOpenBoardWhenReady) { window.__knoxOpenBoardWhenReady = false; window.openWhiteboard(); }
})();
