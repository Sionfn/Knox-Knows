// whiteboard.js — Whiteboard (January 2027, website only). Its own mode, in the
// sidebar's "··· More" (sidebar-tools.js): Knox explains or solves anything by
// drawing on the board, one step at a time. It looks like the rest of Knox (his
// reply card in Whiteboard red, Nunito, flat Knox colors), and he talks in one speech
// bubble under the board (user, Dec 14: the caption felt weak, then the bubbles piled up;
// no voice, Knox doesn't have one yet). Real pictures come from whiteboard-pics.js:
//   - what he's talking about stays bright and the rest of the board fades back,
//   - words in his bubble wear the color of the part of the picture they name,
//   - each step waits for Next (Auto keeps going on its own),
//   - once a board, he stops to ask what you think comes next, then draws it.
// Chats save as type "board".
//
// The server (api/_whiteboard.js) saves a reply as lines:
//   <one-sentence intro>
//   Board: Plant cells
//   Say: First, the cell wall: a stiff outer layer.     (Knox's bubble for step 1)
//   Draw: diagram plant cell                            (a real picture from whiteboard-pics.js…)
//   Draw: part Cell wall                                (…and the part he's talking about, labeled)
//   Draw: canvas 260 · oval 200 130 150 105 green       (or a quick sketch for simple things)
//   Draw: write 6CO2 + 6H2O → C6H12O6 + 6O2              (or writes, circles, boxes, graphs…)
//   Answer: x = 4
//   Check: Which part makes food?  Choices: Wall | Chloroplast  Check answer: 1  Check why: …
//   Check step: 3                                       ("Think first", asked just before step 3)
//   Next: Draw an animal cell | Quiz me
// render(text) builds the finished board; play(row) makes Knox draw it live.
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const pow = t => String(t || '').replace(/([\p{L}\p{N})\]])\^([23])(?![\d.])/gu, (m, x, d) => x + (d === '2' ? '²' : '³'));
  const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const motionOK = () => !document.documentElement.classList.contains('knox-reduce-motion'); // Knox's own Reduce motion setting, not the computer's (like the rest of the app)
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) {} return null; };
  const FOX = '/knox-logo-square.jpg?v=fox2';
  const ki = name => (window.KI ? window.KI(name, { tint: false }) : '');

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
  const KEY = /^(board|say|draw|answer|check answer|check why|check step|check|choices|next|sim|lesson)\s*:\s*(.*)$/i;
  function parse(text) {
    const out = { intro: [], title: '', steps: [], answer: '', check: null, next: [], sim: '', lesson: null };
    const ck = { q: '', choices: [], correct: -1, why: '', at: -1 };
    let on = false;
    for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
      const line = (/^\s*draw\s*:\s*code\b/i.test(raw) ? raw : raw.replace(/\*\*/g, '')).trim(); if (!line) continue; // ** is markdown bold, but code means it
      const m = KEY.exec(line);
      if (!m || (!on && m[1].toLowerCase() !== 'board')) { if (!on) out.intro.push(line); continue; }
      const k = m[1].toLowerCase(), v = m[2].trim();
      if (k === 'board') { if (on) continue; on = true; out.title = cut(v, 60) || 'Whiteboard'; }
      else if (k === 'say') { if (out.steps.length < 10) out.steps.push({ say: v === '…' ? '' : cut(v, 320), draw: [] }); }
      else if (k === 'draw') {
        if (!out.steps.length) out.steps.push({ say: '', draw: [] });
        const st = out.steps[out.steps.length - 1]; if (st.draw.length < 10) st.draw.push(v.slice(0, 220));
      }
      else if (k === 'answer') out.answer = cut(pow(v), 120);
      else if (k === 'check') ck.q = cut(v, 300);
      else if (k === 'choices') ck.choices = v.split('|').map(x => cut(x, 80)).filter(Boolean).slice(0, 4);
      else if (k === 'check answer') ck.correct = parseInt(v, 10);
      else if (k === 'check why') ck.why = cut(v, 300);
      else if (k === 'check step') ck.at = parseInt(v, 10) - 1; // saved counting from 1
      else if (k === 'next') out.next = v.split('|').map(x => cut(x, 40)).filter(Boolean).slice(0, 3);
      else if (k === 'sim') out.sim = v.slice(0, 200); // a Simulation Lab sim to try after the board (sims.js builds it)
      else if (k === 'lesson') { const m = /^(\d+)\s*\/\s*(\d+)\s*(\+)?/.exec(v); if (m && +m[2] >= 1 && +m[2] <= 9) out.lesson = { part: Math.min(+m[1], +m[2]), max: +m[2], side: !!m[3] }; }
    }
    if (!on || !out.steps.length) return null;
    if (ck.q && ck.choices.length >= 2 && ck.correct >= 0 && ck.correct < ck.choices.length) {
      if (!(ck.at >= 1 && ck.at < out.steps.length)) ck.at = -1; // not before a later step: a quick check after the board
      out.check = ck;
    }
    out.intro = cut(out.intro.join(' '), 400);
    return out;
  }

  // ── Commands → blocks (each drawn part gets its turn, in order) ──
  const TEXT = ['write', 'code', 'note', 'circle', 'cross', 'underline', 'box', 'arrow', 'flow', 'cycle', 'list', 'compare', 'timeline', 'graph', 'picture'];
  const SHAPE = ['circle', 'oval', 'rect', 'shape', 'line', 'curve', 'arrow', 'dot', 'label', 'pointer'];
  const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'brown', 'gray', 'grey', 'black', 'white'];
  function command(raw) {
    const m = /^\s*([a-z-]+)\b\s*(.*)$/i.exec(String(raw || ''));
    if (!m) return null;
    const k = m[1].toLowerCase(), a = m[2].trim();
    if (k === 'code') return a ? { k, a: String(raw).replace(/^\s*code ?/i, '').replace(/\t/g, '    ').trimEnd() } : null; // keeps its indentation
    if (k === 'canvas') return { k, a, sketch: true };
    if (k === 'diagram' || k === 'part') return a ? { k, a, dg: true } : null;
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
  // ── Real pictures (whiteboard-pics.js): "diagram heart" draws it; "part Left ventricle" draws
  // that part (if it isn't there yet), lights it up and labels it, in the step that names it.
  // Parts nobody names are drawn with the picture. Knox never places them by numbers, so the
  // picture always looks right and the labels land on the right part. ──
  const plain = t => String(t || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/^(the|a|an) /, '').trim();
  const sing = t => t.replace(/([a-z]{3}[^s ])s$/, '$1'); // "veins" = "vein" (both sides go through it)
  function findPic(name) {
    const pics = globalThis.KnoxPics || {}, want = sing(plain(name));
    for (const [key, pic] of Object.entries(pics)) if ([key, pic.name, ...(pic.also || [])].some(x => sing(plain(x)) === want)) return { key, pic };
    return null;
  }
  function findPart(pic, name) {
    const want = sing(plain(name));
    return pic.parts.findIndex(pt => [pt.n, ...(pt.also || [])].some(x => sing(plain(x)) === want));
  }
  function model(b) {
    const blocks = []; let n = 0, last = null, sk = null;
    const id = () => n++;
    // Which parts each picture names, and where: a named part is drawn when it's named.
    const named = [];
    { let cur = null; const byKey = {};
      b.steps.forEach((st, s) => (st.draw || []).forEach(raw => {
        const c = command(raw); if (!c?.dg) return;
        if (c.k === 'diagram') { const f = findPic(c.a); named.push(cur = f ? (byKey[f.key] ||= Object.assign(new Set(), { pic: f.pic })) : null); return; }
        if (cur) { const i = findPart(cur.pic, c.a); if (i >= 0 && !cur.pic.parts[i].b) cur.add(i); }
      })); }
    let dg = null, dgs = 0;
    blocks.push({ t: 'title', text: b.title, s: 0, tx: id(), ul: id() });
    b.steps.forEach((st, s) => (st.draw || []).forEach(raw => {
      const c = command(raw); if (!c) return;
      const a = ['graph', 'picture', 'code'].includes(c.k) ? c.a : pow(c.a); // cm^2 → cm² (graphs and code read the ^ themselves)
      if (c.dg) {
        if (c.k === 'diagram') {
          const f = findPic(a), later = named[dgs++];
          dg = f && blocks.find(bl => bl.t === 'diagram' && bl.key === f.key) || null; // the same picture again: keep drawing on it
          if (!f || dg) return;
          blocks.push(dg = { t: 'diagram', key: f.key, pic: f.pic, s, parts: f.pic.parts.map(() => null), labels: [] });
          f.pic.parts.forEach((pt, i) => { if (!later.has(i)) dg.parts[i] = { s, id: id(), lit: [] }; });
          last = sk = null;
          return;
        }
        if (!dg) return;
        const i = findPart(dg.pic, a); if (i < 0) return;
        if (!dg.parts[i]) dg.parts[i] = { s, id: id(), lit: [] };
        else if (dg.parts[i].s !== s && !dg.parts[i].lit.includes(s)) dg.parts[i].lit.push(s);
        const pt = dg.pic.parts[i];
        if (pt.t && !dg.labels.some(l => l.i === i)) dg.labels.push({ i, s, ln: id(), id: id(), text: pt.n, kc: pt.c || '' });
        return;
      }
      if (c.sketch) {
        if (c.k === 'canvas') { const h = parseFloat(a); blocks.push(sk = { t: 'sketch', s, h: clamp(Number.isFinite(h) ? h : 240, 100, 420), items: [] }); return; }
        if (!sk) blocks.push(sk = { t: 'sketch', s, h: 240, items: [] });
        const it = shapeItem(c.k, args(a, c.k), s, id); if (it && sk.items.length < 40) sk.items.push(it);
        return;
      }
      if (c.k === 'write') { if (a) blocks.push(last = { t: 'line', text: cut(a, 64), s, id: id(), marks: [], note: null }); return; }
      if (c.k === 'code') { // one line of code: a code font, its indentation kept (and a line after a ":" is always indented)
        let ind = Math.min(a.length - a.trimStart().length, 24);
        const prev = last && last.code ? last : null, pi = prev ? prev.text.length - prev.text.trimStart().length : 0;
        if (prev && /:\s*(#.*)?$/.test(prev.text) && ind <= pi) ind = pi + 4;
        if (a.trim()) blocks.push(last = { t: 'line', code: true, text: ' '.repeat(ind) + cut(a, 80 - ind), s, id: id(), marks: [], note: null });
        return;
      }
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
      // "write Output: 0, 1, 2" then "box Output: 0, 1, 2": box the line he wrote, not a copy under it.
      const same = t => t.toLowerCase().replace(/\s+/g, '').replace(/\.$/, '');
      if (c.k === 'box' && a && last && last.t === 'line' && !last.code && !last.small && same(last.text) === same(a)) { blocks[blocks.indexOf(last)] = { t: 'box', text: cut(a, 64), s: last.s, tx: id(), fr: id() }; last = null; return; }
      last = null;
      if (c.k === 'box') { if (a) blocks.push({ t: 'box', text: cut(a, 64), s, tx: id(), fr: id() }); }
      else if (c.k === 'arrow') blocks.push({ t: 'arrow', s, id: id() });
      else if (c.k === 'flow' || c.k === 'cycle') {
        const items = a.split(/\s*(?:->|→|>)\s*/).map(x => cut(x, 28)).filter(Boolean).slice(0, c.k === 'flow' ? 5 : 6);
        // The same process again, a step later, usually with a box or two more (the AI redraws it
        // that way): grow the flow already on the board instead of drawing a copy under it.
        const prev = c.k === 'flow' && [...blocks].reverse().find(bl => bl.t === 'flow'), key = t => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
        const have = prev ? prev.items.map(it => key(it.text)) : [];
        const j = items.map(key).reduce((m, t, i) => have.includes(t) ? i : m, -1), all = items.every(t => have.includes(key(t)));
        if (prev && (all || (j >= 0 && key(items[j]) === have[have.length - 1]))) { // all of it again, or it carries on from its last box
          const light = i => { const it = prev.items[have.indexOf(key(items[i]))]; if (it.s !== s && !it.lit.includes(s)) it.lit.push(s); };
          if (all) items.forEach((_, i) => light(i)); else light(j);
          for (const text of items.slice(j + 1)) if (prev.items.length < 10 && !prev.items.some(it => key(it.text) === key(text))) prev.items.push({ text, s, lit: [], fr: id(), tx: id(), ar: id() });
          return;
        }
        if (items.length >= (c.k === 'flow' ? 2 : 3)) blocks.push({ t: c.k, s, items: items.map(text => c.k === 'flow' ? { text, s, lit: [], fr: id(), tx: id(), ar: id() } : { text, tx: id(), ar: id() }) });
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
    if (b.answer) { // boxed once: if he already boxed the result, that box becomes the Answer
      const same = t => t.toLowerCase().replace(/\^2/g, '²').replace(/\^3/g, '³').replace(/\s+/g, '').replace(/\.$/, ''), want = same(b.answer);
      const box = [...blocks].reverse().find(bl => bl.t === 'box' && (same(bl.text) === want || same(bl.text).endsWith('=' + want)));
      if (box) { box.t = 'answer'; box.text = b.answer; } else blocks.push({ t: 'answer', text: b.answer, s: b.steps.length - 1, tx: id(), fr: id() });
    }
    // "Think first" comes before the step that shows its answer: if the right choice names a part
    // of the picture that's labeled before then, ask it just before that part. (Parts labeled
    // from the start are just the setting, like the chromosomes in mitosis: they don't count.)
    const ck = b.check;
    if (ck && ck.at > 0) {
      const right = (ck.choices[ck.correct] || '').toLowerCase();
      let last = -1;
      for (const bl of blocks) if (bl.t === 'diagram') for (const l of bl.labels) {
        for (const t of [l.text, ...(bl.pic.parts[l.i].also || [])]) {
          const k = t.toLowerCase(), at = right.indexOf(k);
          if (k.length >= 3 && at >= 0 && !/[\p{L}\p{N}]/u.test(right[at - 1] || '') && !/[\p{L}\p{N}]/u.test(right[at + k.length] || '')) { last = Math.max(last, l.s); break; }
        }
      }
      if (last >= 1 && last < ck.at) ck.at = last;
    }
    const out = blocks.filter(bl => (bl.t !== 'sketch' || bl.items.length));
    out.forEach(bl => { if (bl.t === 'sketch') layout(bl); });
    return out;
  }

  // Labels on a picture: never on top of the part they name (a label Knox put there moves
  // out beside it), the words run away from what they point at, and each one wears the
  // color of the part it names (so does that word in Knox's bubble).
  const CLOSED = ['circle', 'oval', 'rect', 'shape'];
  function bbox(it) {
    if (it.k === 'circle' || it.k === 'oval') return { l: it.x - it.rx, r: it.x + it.rx, t: it.y - it.ry, b: it.y + it.ry };
    if (it.k === 'rect') return { l: it.x, r: it.x + it.w, t: it.y, b: it.y + it.h };
    const xs = it.pts.map(p => p[0]), ys = it.pts.map(p => p[1]);
    return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
  }
  const inBox = (q, x, y, m = 0) => x > q.l - m && x < q.r + m && y > q.t - m && y < q.b + m;
  function layout(sk) {
    const shapes = sk.items.filter(it => CLOSED.includes(it.k)).map(it => ({ it, q: bbox(it) }));
    const under = (x, y) => { for (let i = shapes.length - 1; i >= 0; i--) if (inBox(shapes[i].q, x, y)) return shapes[i]; return null; };
    for (const it of sk.items) {
      if (it.k === 'label') { it.al = 'c'; it.kc = it.color || under(it.x, it.y)?.it.color || ''; continue; }
      if (it.k !== 'pointer') continue;
      const part = under(it.tx, it.ty);
      it.kc = it.color || part?.it.color || '';
      if (part && inBox(part.q, it.x, it.y, 4)) it.x = clamp(it.x >= (part.q.l + part.q.r) / 2 ? part.q.r + 12 : part.q.l - 12, 4, 396);
      const dx = it.x - it.tx;
      it.al = dx > 6 ? 's' : dx < -6 ? 'e' : 'c';
    }
  }

  // ── Drawing it (the finished board; the player hides parts and draws them in) ──
  const U = (id, s, k, ms, lit) => ' data-u="' + id + '" data-s="' + s + '" data-k="' + k + '"' + (ms ? ' data-d="' + Math.round(ms) + '"' : '') + (lit?.length ? ' data-lit="' + lit.join(',') + '"' : '');
  const MARK = { circle: 'M52 4C80 2 98 11 97 21C96 33 72 38 46 37C18 36 2 29 3 19C4 9 24 3 60 5', cross: 'M6 35L94 5', underline: 'M2 6C30 3 70 8 98 4' };
  const FRAME = 'M4 6C30 3 70 4 96 5C97 35 96 70 95 95C70 97 30 96 5 95C3 70 4 35 6 4';
  const ink = (d, id, s, cls, vb, ms, lit) => '<svg class="wbd-ink ' + cls + '" viewBox="' + vb + '" preserveAspectRatio="none" aria-hidden="true"' + U(id, s, 'ink', ms, lit) + '><path pathLength="1" d="' + d + '"/></svg>';
  const ARROW_DOWN = 'M15 3C16 14 14 25 15 36M7 28L15 37L23 28', ARROW_RIGHT = 'M3 10C14 9 26 11 36 10M29 4L37 10L29 16';
  function lineHtml(b) {
    let h = '', i = 0;
    for (const m of b.marks.slice().sort((x, y) => x.at - y.at)) {
      h += esc(b.text.slice(i, m.at)) + '<span class="wbd-mk wbd-mk-' + m.k + '">' + esc(b.text.slice(m.at, m.at + m.len)) +
        ink(MARK[m.k], m.id, m.s, 'wbd-mk-ink', m.k === 'underline' ? '0 0 100 10' : '0 0 100 40', m.k === 'underline' ? 320 : 480) + '</span>';
      i = m.at + m.len;
    }
    h += esc(b.text.slice(i));
    return '<div class="wbd-line' + (b.small ? ' small' : '') + (b.code ? ' code' : '') + '"><span class="wbd-w"' + U(b.id, b.s, 'text') + '>' + h + '</span>' +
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

  // Pictures Knox sketches: hand-drawn shapes on a 400-wide canvas, filled flat in a light Knox color.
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
    // Empty space above the drawing is trimmed off, so the board stays short (Dec 15: a triangle
    // drawn low on its canvas left a third of it blank).
    let minY = H;
    for (const it of b.items) {
      const ys = it.pts ? it.pts.map(p => p[1]) : it.k === 'rect' ? [it.y] : it.k === 'pointer' ? [it.y - 12, it.ty] : it.k === 'label' ? [it.y - 12] : [it.y - (it.ry || 6)];
      for (const y of ys) minY = Math.min(minY, Y(y));
    }
    const top = minY - 14 > 24 ? Math.round(Math.min(minY - 14, H - 100)) : 0, Hv = H - top;
    let svg = '', labels = '';
    const g = (it, line, fill, ms) => '<g class="sk' + (it.color ? ' c-' + it.color : '') + '"' + U(it.id, it.s, 'shape', ms) + '>' +
      (fill && it.color ? '<path class="sk-f" d="' + fill + '"/>' : '') + '<path class="sk-l" pathLength="1" d="' + line + '"/></g>';
    const label = (it, x, y) => {
      const pct = (v, of) => (clamp(v, 0, of) / of * 100).toFixed(2) + '%';
      labels += '<span class="wbd-skl al-' + (it.al || 'c') + '" data-x="' + f1(X(x)) + '" style="left:' + pct(X(x), W) + ';top:' + pct(Y(y) - top, Hv) + '"><span class="wbd-tx' + (it.kc ? ' c-' + it.kc : '') + '"' + U(it.id, it.s, 'text') + '>' + esc(it.text) + '</span></span>';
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
    // Sized so the picture and Knox's bubble fit on one screen together (at most ~46% of the window's height).
    return '<div class="wbd-skrow"><div class="wbd-sk" style="aspect-ratio:' + W + ' / ' + Hv + ';--skr:' + (W / Hv).toFixed(3) + ';width:min(100%, 600px, calc(46vh / var(--kz, 1) * var(--skr)))"><svg class="wbd-skv" viewBox="0 ' + top + ' ' + W + ' ' + Hv + '" aria-hidden="true">' + svg + '</svg>' + labels + '</div></div>';
  }
  // A real picture: scaled into the middle of the board, its parts in drawing order (back to
  // front), and the labels Knox has named stacked at the sides (or above and below a wide
  // picture), each with a line to its part. Pictures use only M L C Q Z (absolute), so their
  // numbers come in x y pairs.
  const nums = d => (String(d || '').match(/-?\d*\.?\d+/g) || []).map(Number);
  const pathLen = d => { const n = nums(d); let t = 0; for (let i = 2; i + 1 < n.length; i += 2) t += Math.min(80, Math.hypot(n[i] - n[i - 2], n[i + 1] - n[i - 1])); return t; };
  function picBox(pic) {
    if (pic._box) return pic._box;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const pt of pic.parts) for (const d of [pt.d, pt.l]) { const n = nums(d); for (let i = 0; i + 1 < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); } }
    return (pic._box = [x0, y0, x1, y1]);
  }
  function spread(v, gap, lo, hi) { // keep the order, at least `gap` apart, inside lo..hi
    for (let i = 1; i < v.length; i++) v[i] = Math.max(v[i], v[i - 1] + gap);
    if (v.length && v[v.length - 1] > hi) { v[v.length - 1] = hi; for (let i = v.length - 2; i >= 0; i--) v[i] = Math.min(v[i], v[i + 1] - gap); }
    if (v.length && v[0] < lo) { v[0] = lo; for (let i = 1; i < v.length; i++) v[i] = Math.max(v[i], v[i - 1] + gap); }
    return v;
  }
  function diagramHtml(b) {
    const pic = b.pic, W = 400, wide = !!pic.wide, [x0, y0, x1, y1] = picBox(pic), dw = (x1 - x0) || 1, dh = (y1 - y0) || 1;
    const [mw, mh] = pic.fit || (wide ? [350, 230] : [212, 290]), fs = Math.min(mw / dw, mh / dh), pad = wide ? 34 : 14; // (fit: its own size, for a long, low one)
    const H = Math.round(dh * fs + pad * 2), fx = 200 - (x0 + dw / 2) * fs, fy = pad - y0 * fs, r = v => Math.round(v * 1000) / 1000;
    const L = 200 - dw * fs / 2 - 8, R = 200 + dw * fs / 2 + 8;
    let svg = '', lines = '', labels = '';
    pic.parts.forEach((pt, i) => {
      const at = b.parts[i]; if (!at) return;
      const line = (pt.o === 0 ? '' : pt.d || '') + (pt.l || '');
      const ms = pt.ms || clamp(300 + pathLen(line) * 1.1 * fs, 420, 1500);
      svg += '<g class="sk' + (pt.c ? ' c-' + pt.c : '') + (pt.w ? ' sk-w' + pt.w : '') + (pt.a ? ' sk-arrow' : '') + '"' + U(at.id, at.s, line ? 'shape' : 'fade', line ? ms : 350) + (at.lit.length ? ' data-lit="' + at.lit.join(',') + '"' : '') + '>' +
        (pt.d ? '<path class="sk-f" d="' + pt.d + '"/>' : '') + (line ? '<path class="sk-l" pathLength="1" d="' + line + '"/>' : '') + '</g>';
    });
    const sides = { l: [], r: [], t: [], b: [] };
    for (const l of b.labels) {
      const pt = pic.parts[l.i], tx = pt.t[0] * fs + fx, ty = pt.t[1] * fs + fy;
      sides[pt.s || (wide ? (ty < H / 2 ? 't' : 'b') : (tx < 200 ? 'l' : 'r'))].push({ l, tx, ty });
    }
    const put = (it, x, y, al, sx, sy) => {
      lines += '<g class="sk sk-ptr"' + U(it.l.ln, it.l.s, 'shape', clamp(220 + Math.hypot(sx - it.tx, sy - it.ty) * 1.2, 300, 800)) + '><path class="sk-l" pathLength="1" d="M' + P2(sx, sy) + 'L' + P2(it.tx, it.ty) +
        'M' + P2(it.tx + 3, it.ty) + 'a3 3 0 1 0 -6 0a3 3 0 1 0 6 0"/></g>';
      const fact = b.pic.parts[it.l.i].f; // tap the label on a finished board: a line about that part
      labels += '<span class="wbd-skl al-' + al + '" data-x="' + f1(x) + '"' + (fact ? ' data-fact="' + esc(fact) + '"' : '') + ' style="left:' + (x / W * 100).toFixed(2) + '%;top:' + (y / H * 100).toFixed(2) + '%"><span class="wbd-tx' + (it.l.kc ? ' c-' + it.l.kc : '') + '"' + U(it.l.id, it.l.s, 'text') + '>' + esc(it.l.text) + '</span></span>';
    };
    for (const k of ['l', 'r']) {
      const v = sides[k].sort((a, c) => a.ty - c.ty), ys = spread(v.map(it => it.ty), 19, 9, H - 9);
      v.forEach((it, i) => put(it, k === 'l' ? L : R, ys[i], k === 'l' ? 'e' : 's', k === 'l' ? L : R, ys[i]));
    }
    for (const k of ['t', 'b']) {
      const v = sides[k].sort((a, c) => a.tx - c.tx), y = k === 't' ? 13 : H - 13, half = it => it.l.text.length * 3.1 + 5; // about half a label's width
      const xs = v.map(it => clamp(it.tx, half(it), W - half(it)));
      for (let i = 1; i < v.length; i++) xs[i] = Math.max(xs[i], xs[i - 1] + half(v[i - 1]) + half(v[i]));
      for (let i = v.length - 1; i >= 0; i--) xs[i] = Math.min(xs[i], i === v.length - 1 ? W - half(v[i]) : xs[i + 1] - half(v[i]) - half(v[i + 1]));
      v.forEach((it, i) => put(it, xs[i], y, 'c', xs[i], k === 't' ? y + 8 : y - 8));
    }
    return '<div class="wbd-skrow"><div class="wbd-sk wbd-dg" data-pic="' + esc(b.key) + '" style="aspect-ratio:' + W + ' / ' + H + ';--skr:' + (W / H).toFixed(3) + ';width:min(100%, 600px, calc(46vh / var(--kz, 1) * var(--skr)))"><svg class="wbd-skv" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><g transform="translate(' + r(fx) + ' ' + r(fy) + ') scale(' + r(fs) + ')">' + svg + '</g>' + lines + '</svg>' + labels + '</div></div>';
  }
  // Labels sit where Knox put them (starting at, ending at or centered on the point),
  // nudged in so none hangs off the picture.
  function fitLabels(root) {
    (root || document).querySelectorAll('.wbd-sk').forEach(sk => {
      const W = sk.clientWidth; if (!W) return;
      sk.querySelectorAll('.wbd-skl').forEach(l => {
        const w = l.offsetWidth, x = +l.dataset.x / 400 * W, al = l.classList.contains('al-s') ? 's' : l.classList.contains('al-e') ? 'e' : 'c';
        const want = al === 's' ? x + 4 : al === 'e' ? x - w - 4 : x - w / 2;
        l.style.left = clamp(want, 2, Math.max(2, W - w - 2)).toFixed(1) + 'px';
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
    if (b.t === 'diagram') return diagramHtml(b);
    if (b.t === 'box') return '<div class="wbd-boxrow"><div class="wbd-box"><span class="wbd-tx"' + U(b.tx, b.s, 'text') + '>' + esc(b.text) + '</span>' + ink(FRAME, b.fr, b.s, 'wbd-frame', '0 0 100 100', 560) + '</div></div>';
    if (b.t === 'answer') return '<div class="wbd-boxrow"><div class="wbd-box wbd-ans"><span class="wbd-tx"' + U(b.tx, b.s, 'text') + '><b>Answer:</b> ' + esc(b.text) + '</span>' + ink(FRAME, b.fr, b.s, 'wbd-frame', '0 0 100 100', 620) + '</div></div>';
    if (b.t === 'arrow') return '<div class="wbd-arrow">' + ink(ARROW_DOWN, b.id, b.s, 'wbd-darr', '0 0 30 40', 380) + '</div>';
    if (b.t === 'flow') return '<div class="wbd-flow">' + b.items.map((it, i) => '<div class="wbd-fbox">' + ink(FRAME, it.fr, it.s, 'wbd-frame', '0 0 100 100', 420, it.lit) +
      '<span class="wbd-tx"' + U(it.tx, it.s, 'text', 0, it.lit) + '>' + esc(it.text) + '</span></div>' + (i < b.items.length - 1 ? ink(ARROW_RIGHT, it.ar, b.items[i + 1].s, 'wbd-rarr', '0 0 40 20', 300) : '')).join('') + '</div>';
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

  // The words on the picture, so Knox's bubble can color them like the part they name.
  function sayKeys(blocks) {
    const keys = [];
    blocks.forEach(bl => {
      if (bl.t === 'sketch') bl.items.forEach(it => { if ((it.k === 'label' || it.k === 'pointer') && it.text.length >= 3) keys.push({ text: it.text.toLowerCase(), kc: it.kc || '', ref: it.id }); });
      if (bl.t === 'diagram') bl.labels.forEach(l => { for (const t of [l.text, ...(bl.pic.parts[l.i].also || [])]) if (t.length >= 3) keys.push({ text: t.toLowerCase(), kc: l.kc, ref: l.id }); });
    });
    return keys.sort((a, b) => b.text.length - a.text.length);
  }
  const wordChar = c => !!c && /[\p{L}\p{N}]/u.test(c);
  function sayHtml(say, keys) {
    const low = say.toLowerCase(), hits = [];
    for (const k of keys) {
      for (let at = low.indexOf(k.text); at >= 0; at = low.indexOf(k.text, at + 1)) {
        let end = at + k.text.length;
        if (low[end] === 's' && !wordChar(low[end + 1])) end++; // "chloroplasts"
        if (wordChar(low[at - 1]) || wordChar(low[end]) || (low[end] === '-' && wordChar(low[end + 1])) || (low[at - 1] === '-' && wordChar(low[at - 2])) || hits.some(h => at < h.end && h.at < end)) continue;
        hits.push({ at, end, k });
      }
    }
    hits.sort((a, b) => a.at - b.at);
    let h = '', i = 0;
    for (const x of hits) {
      h += esc(say.slice(i, x.at)) + '<b class="wbd-kw' + (x.k.kc ? ' c-' + x.k.kc : '') + '" data-ref="' + x.k.ref + '">' + esc(say.slice(x.at, x.end)) + '</b>';
      i = x.end;
    }
    return h + esc(say.slice(i));
  }

  const SV = (body, extra = '') => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + extra + '>' + body + '</svg>';
  const I = {
    board: SV('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 12c1.5-3 3-3 4 0s2.5 3 4-1"/><path d="M8 20l2-4M16 20l-2-4"/>', ' stroke-width="2"'),
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg>',
    replay: SV('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
    skip: SV('<path d="m5 5 7 7-7 7"/><path d="m13 5 7 7-7 7"/>'),
    next: SV('<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>', ' stroke-width="2.6"'),
    left: SV('<path d="m15 6-6 6 6 6"/>', ' stroke-width="2.6"'),
    right: SV('<path d="m9 6 6 6-6 6"/>', ' stroke-width="2.6"'),
    lasso: SV('<path d="M12 4c5 0 9 2.4 9 5.6S17 15 12 15 3 12.8 3 9.6 7 4 12 4Z"/><path d="M7 14.2c-.6 1.6 0 3.3 1.6 3.8 1.2.4 1.8 1.4 1.4 3"/>'),
    full: SV('<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
    pdf: SV('<path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/>'),
    follow: SV('<path d="M12 5v14"/><path d="m6 13 6 6 6-6"/>'),
    check: SV('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'),
    ask: SV('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12Z"/><path d="M9.6 9.5a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.4"/><path d="M12 17h.01"/>'),
    // The marker is the color of the ink it's drawing with (whiteboard.css: --pen).
    pen: '<svg viewBox="0 0 28 28" aria-hidden="true"><g transform="rotate(45 14 14)"><rect class="pb" x="10" y="-3" width="8" height="19" rx="2.5" stroke-width="1.5"/><rect class="pc" x="10" y="-3" width="8" height="5" rx="2"/><path class="pw" d="M10.5 16h7l-1.6 6h-3.8Z" stroke-width="1.3" stroke-linejoin="round"/><path class="pn" d="M12.3 22h3.4l-.9 4.2h-1.6Z"/></g></svg>',
  };
  // Auto: Knox keeps going on his own instead of waiting for Next (remembered on this device).
  const autoOn = () => store('knoxBoardAuto') === '1';
  // Speed (user, Dec 15: "a faster option like 1x 1.5x 2x"): one button, tap for the next speed.
  // Kept on this device. The drawing, Knox's lines and Auto's waits all go that much faster.
  const SPEEDS = [1, 1.5, 2];
  let speed = SPEEDS.includes(+store('knoxBoardSpeed')) ? +store('knoxBoardSpeed') : 1;
  const speedBtn = () => '<button type="button" class="wbd-b wbd-speed" data-a="speed" aria-pressed="' + (speed !== 1) + '" aria-label="Speed ' + speed + 'x" title="Speed: tap to go faster or back to normal">' + speed + '×</button>';

  // "Think first": one page of Knox's bubble, just before the step that shows the answer.
  function thinkHtml(c) {
    return '<div class="wbd-pg wbd-q" data-think="' + c.at + '" data-correct="' + c.correct + '">' +
      '<span class="wbd-q-h">' + ki('bulb') + 'Think first</span><p>' + esc(c.q) + '</p>' +
      '<div class="wbd-q-ch">' + c.choices.map((x, i) => '<button type="button" data-ch="' + i + '">' + esc(x) + '</button>').join('') + '</div>' +
      '<p class="wbd-q-why" hidden><b></b> ' + esc(c.why) + '</p>' +
      '<button type="button" class="wbd-skipq" data-a="showme">Just show me</button></div>';
  }

  // The whole reply: Knox's line, then the board, and what to ask next. Knox talks in ONE
  // bubble docked under the board (user, Dec 14: the bubbles piled up and the board got too
  // tall to follow): a page per step, one at a time, with Next always in the same place.
  // On a finished board, ‹ › flips back through what he said.
  function render(text) {
    const b = parse(text); if (!b) return '';
    const blocks = model(b), keys = sayKeys(blocks), N = b.steps.length;
    const think = b.check && b.check.at > 0 ? b.check : null;
    const body = blocks.map(blockHtml).join('');
    let pages = '';
    b.steps.forEach((st, i) => {
      if (think && i === think.at) pages += thinkHtml(think);
      pages += '<p class="wbd-pg' + (i === N - 1 ? ' on' : '') + '" data-say="' + i + '">' + (st.say ? sayHtml(st.say, keys) : '…') + '</p>';
    });
    const talk = '<div class="wbd-talk"><img class="wbd-av" src="' + FOX + '" alt=""><div class="wbd-say-b">' +
      '<div class="wbd-pages" aria-live="polite">' + pages + '</div>' +
      '<div class="wbd-talk-go">' +
        '<button type="button" class="wbd-arr" data-a="prev" aria-label="What Knox said before" title="Back"' + (N > 1 ? '' : ' disabled') + '>' + I.left + '</button>' +
        '<button type="button" class="wbd-arr" data-a="fwd" aria-label="What Knox said next" title="Next" disabled>' + I.right + '</button>' +
        '<button type="button" class="wbd-go" data-a="next">Next' + I.next + '</button>' +
      '</div></div></div>';
    const btn = (a, label, icon, extra = '') => '<button type="button" class="wbd-b" data-a="' + a + '" aria-label="' + label + '" title="' + label + '"' + extra + '>' + icon + '</button>';
    const check = b.check && !think ? '<div class="wbx-check" data-correct="' + b.check.correct + '"><div class="wbx-check-h">' + I.check + 'Quick check</div><p class="wbx-check-q">' + esc(b.check.q) + '</p>' +
      '<div class="wbx-choices">' + b.check.choices.map((c, i) => '<button type="button" data-ch="' + i + '"><span class="wbx-ch-l">' + 'ABCD'[i] + '</span>' + esc(c) + '</button>').join('') + '</div>' +
      '<p class="wbx-why" hidden><b></b> ' + esc(b.check.why) + '</p></div>' : '';
    const L = b.lesson && !b.lesson.side ? b.lesson : null;
    return '<div class="wbx' + (b.lesson ? ' wbx-lesson' : '') + '">' +
      (b.intro ? '<p class="wbx-intro">' + esc(b.intro) + '</p>' : '') +
      // A newer board folds this one up to a row: open it again any time.
      '<button type="button" class="wbx-fold" aria-expanded="false">' + I.board + '<span class="wbx-fold-t">' + (L ? '<b>Part ' + L.part + '</b> ' : '') + esc(b.title) + '</span><span class="wbx-fold-o">Open</span></button>' +
      (L ? '<div class="wbx-part">' + dots(L) + 'Part ' + L.part + ' of ' + L.max + '</div>' : '') +
      '<figure class="wbd" role="group" aria-label="Whiteboard: ' + esc(b.title) + '">' +
        '<div class="wbd-surface">' + body + '<span class="wbd-pen" aria-hidden="true">' + I.pen + '</span></div>' +
        '<div class="wbd-dock">' + talk + '<div class="wbd-bar"><div class="wbd-row">' + btn('play', 'Play it again', I.replay) +
          '<div class="wbd-prog">' + b.steps.map((st, i) => '<button type="button" class="wbd-seg" data-step="' + i + '" aria-label="Step ' + (i + 1) + ' of ' + N + '" title="Step ' + (i + 1) + (st.say ? ': ' + esc(cut(st.say, 90)) : '') + '"><i></i></button>').join('') + '</div>' +
          '<button type="button" class="wbd-b wbd-auto" data-a="auto" aria-pressed="' + autoOn() + '" title="Auto: Knox keeps going without waiting for Next"><i></i>Auto</button>' + speedBtn() +
          btn('skip', 'Show the whole board', I.skip) +
          // The best button had no words, so students missed it (user, Dec 16): it says what it does.
          '<button type="button" class="wbd-b wbd-ask" data-a="lasso" aria-pressed="false" title="Circle a part of the board to ask about it">' + I.lasso + '<span>Circle to ask</span></button>' +
          btn('full', 'Full screen', I.full) + btn('pdf', 'Save as PDF', I.pdf) +
        '</div></div><button type="button" class="wbd-follow" data-a="follow" hidden>' + I.follow + 'Follow Knox</button></div>' +
      '</figure>' + check + simHtml(b.sim) + moreHtml(b) +
    '</div>';
  }
  // ── A lesson that keeps going (api/_board-lesson.js): after the board, Knox's next steps. ──
  const dots = L => '<span class="wbx-dots" aria-hidden="true">' + Array.from({ length: L.max }, (_, i) => '<i' + (i < L.part ? ' class="on"' : '') + '></i>').join('') + '</span>';
  const chips = next => '<div class="wbx-next">' + next.map(x => '<button type="button" data-next="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>';
  function moreHtml(b) {
    if (!b.next.length) return '';
    const L = b.lesson; if (!L) return chips(b.next); // no lesson (a guest): plain follow-ups, as before
    const free = L.part < L.max;
    return '<div class="wbx-more' + (free ? '' : ' done') + '" data-tap="' + (free ? 'free' : 'new') + '">' +
      '<div class="wbx-more-h">' + (free ? ki('rocket') + '<b>Keep going</b>' : ki('trophy') + '<b>Lesson complete!</b>') +
        '<span class="wbx-more-n">' + dots(L) + (free ? 'Part ' + (L.part + 1) + ' of ' + L.max : L.max + ' of ' + L.max + ' parts') + '</span></div>' +
      '<p class="wbx-more-p">' + (free ? 'What should we look at next?' : 'Nice work! What do you want to learn next?') + '</p>' +
      chips(b.next) +
      '<p class="wbx-more-f">' + (free ? 'Free: it’s part of this lesson. Or ask your own question below.' : 'Each one starts a new lesson, which counts like any question.') + '</p>' +
    '</div>';
  }
  const simHtml = spec => spec ? '<div class="wbx-sim"><div class="knox-sim" data-sim="' + esc(spec) + '"></div></div>' : ''; // the card says "Try it yourself" (sims.js)

  // Plain text for Copy and Save: what Knox said, and the words on the board.
  function text(answer) {
    const b = parse(answer); if (!b) return String(answer || '');
    const out = [];
    if (b.intro) out.push(b.intro, '');
    out.push('Whiteboard: ' + b.title);
    b.steps.forEach((st, i) => {
      if (b.check && b.check.at === i) out.push('   Think first: ' + b.check.q + ' (' + b.check.choices.join(' / ') + ')');
      out.push((i + 1) + '. ' + (st.say || '…'));
      st.draw.forEach(raw => {
        const c = command(raw); if (!c || !c.a) return;
        if (c.sketch) { if (c.k === 'label' || c.k === 'pointer') { const t = args(c.a, c.k).text; if (t) out.push('   (picture) ' + t); } return; }
        if (c.dg) { out.push('   (picture) ' + (c.k === 'diagram' ? findPic(c.a)?.pic.name || c.a : c.a)); return; }
        if (['write', 'code', 'note', 'box', 'list', 'compare', 'timeline'].includes(c.k)) out.push('   ' + c.a);
        else if (c.k === 'flow' || c.k === 'cycle') out.push('   ' + c.a.split(/\s*(?:->|→|>)\s*/).join(' → ') + (c.k === 'cycle' ? ' → (back to the start)' : ''));
        else if (c.k === 'graph') out.push('   Graph: ' + c.a);
      });
    });
    if (b.answer) out.push('', 'Answer: ' + b.answer);
    if (b.check && b.check.at < 0) out.push('', 'Quick check: ' + b.check.q, ...b.check.choices.map((c, i) => '   ' + 'ABCD'[i] + ') ' + c));
    return out.join('\n');
  }

  // ── The player: Knox draws one step at a time and talks in his bubble ──
  let current = null;
  const inkPaths = el => el.tagName.toLowerCase() === 'path' ? [el] : [...el.querySelectorAll('path')];
  function player(fig) {
    if (fig._wbd) return fig._wbd;
    fig.querySelectorAll('.wbd-graph .lg-curves path').forEach(p => p.setAttribute('pathLength', '1'));
    const segs = [...fig.querySelectorAll('.wbd-seg')], says = segs.map((_, s) => fig.querySelector('.wbd-pg[data-say="' + s + '"]'));
    const P = {
      fig, wrap: fig.closest('.wbx') || fig, surface: fig.querySelector('.wbd-surface'), pen: fig.querySelector('.wbd-pen'),
      units: [...fig.querySelectorAll('.wbd-surface [data-u]')].map(el => ({ el, id: +el.dataset.u, s: +el.dataset.s, k: el.dataset.k, d: +el.dataset.d || 0, lit: (el.dataset.lit || '').split(',').filter(Boolean).map(Number) })).sort((a, b) => a.id - b.id),
      segs, says, pages: [...fig.querySelectorAll('.wbd-pg')], steps: says.map(el => ({ say: el?.textContent || '' })), go: fig.querySelector('.wbd-go'),
      q: fig.querySelector('.wbd-q'), time: 0, total: 0, cur: -1, playing: false, follow: true, hold: null,
    };
    P.qAt = P.q ? +P.q.dataset.think : -1;
    // His bubble got taller (the Think-first question, a longer line): keep the picture above it.
    const dock = fig.querySelector('.wbd-dock');
    if (dock && window.ResizeObserver) new ResizeObserver(() => { if (fig.classList.contains('wbd-on') && P.seen) follow(P, P.seen); }).observe(dock);
    return (fig._wbd = P);
  }
  function schedule(P) {
    const fast = !motionOK();
    let t = 0;
    P.steps.forEach((st, s) => {
      st.start = t;
      let c = t + (fast ? 0 : 350);
      P.units.filter(u => u.s === s).forEach(u => {
        u.dur = fast ? 0 : u.k === 'text' ? clamp(240 + 34 * (u.el.textContent || '').length, 380, 1600) : u.d || 400;
        u.start = c; c += u.dur + (fast ? 0 : 150);
      });
      st.drawn = c;
      st.end = Math.max(c + 700, t + clamp(1000 + 50 * st.say.length, 2200, 10000)); // Auto: time to read the bubble
      t = st.end;
    });
    P.units.filter(u => !(u.s < P.steps.length)).forEach(u => { u.start = 0; u.dur = 0; });
    P.total = t;
  }
  // Where the board stops by itself between `from` and `to`: before "Think first", and
  // (without Auto) after each step is drawn, until Next.
  function stopAt(P, from, to) {
    let best = null;
    const add = (t, k, s) => { if (t >= from && t <= to && (!best || t < best.t)) best = { t, k, s }; };
    if (P.q && !P.q.classList.contains('done') && P.steps[P.qAt]) add(P.steps[P.qAt].start, 'think', P.qAt);
    if (!P.auto) for (let s = 0; s < P.steps.length - 1; s++) add(P.steps[s].drawn + 250, 'step', s);
    return best;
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
      u.el.classList.remove('wbd-now');
      u.el.querySelectorAll('path').forEach(p => { p.style.strokeDasharray = p.style.strokeDashoffset = p.style.opacity = ''; });
      if (u.el.tagName.toLowerCase() === 'path') u.el.style.strokeDasharray = u.el.style.strokeDashoffset = '';
    });
    // At rest: Knox's bubble shows the last thing he said, and nothing is dimmed.
    P.fig.classList.remove('wbd-review'); P.segs.forEach(seg => seg.classList.remove('rv'));
    if (P.go) P.go.disabled = false;
    showPage(P, P.says[P.says.length - 1]);
  }
  // One page of Knox's bubble at a time (‹ › can't go past the ends).
  function showPage(P, el) {
    P.pages.forEach(pg => pg.classList.toggle('on', pg === el));
    const i = P.pages.indexOf(el), [back, fwd] = P.fig.querySelectorAll('.wbd-arr');
    if (back) back.disabled = i <= 0;
    if (fwd) fwd.disabled = i < 0 || i >= P.pages.length - 1;
  }
  // The parts of the board Knox is talking about stay bright; the rest fades back.
  const lightStep = (P, s) => P.units.forEach(u => u.el.classList.toggle('wbd-now', u.s === s || u.lit.includes(s))); // (a part of a real picture lights up again when he names it)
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
        if (path.closest('.wbd-dg') && path.getScreenCTM()) { const o = new DOMPoint(pt.x, pt.y).matrixTransform(path.getScreenCTM()); return rel(o.x, o.y); } // a real picture is scaled to fit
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
      const st = P.steps[i], end = st && (P.auto ? st.end : st.drawn + 250);
      const v = !st ? 0 : P.time >= end ? 1 : P.time <= st.start ? 0 : (P.time - st.start) / (end - st.start);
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
  // What Knox is saying now (or "Think first"), what's bright on the board, and whether Next can go.
  function talk(P) {
    const think = P.hold === 'think';
    showPage(P, think ? P.q : P.says[P.cur]);
    lightStep(P, think ? P.qAt - 1 : P.cur); // "Think first": what he just drew stays bright (you need it to answer)
    if (P.go) P.go.disabled = think && !canGo(P);
  }
  function setStep(P, i) {
    P.cur = i;
    talk(P);
  }
  // On a finished board, ‹ › flip back through what Knox said; the part he's talking about lights up.
  function flip(P, by) {
    if (P.fig.classList.contains('wbd-on')) return;
    const at = P.pages.findIndex(pg => pg.classList.contains('on')), el = P.pages[clamp(at + by, 0, P.pages.length - 1)];
    if (!el) return;
    const s = el === P.q ? P.qAt - 1 : +el.dataset.say;
    P.fig.classList.add('wbd-review');
    showPage(P, el); lightStep(P, s);
    P.segs.forEach((seg, i) => seg.classList.toggle('rv', i === s));
  }
  // Keep what Knox is drawing in view above his bubble, until the student scrolls on their own ("Follow Knox" comes back).
  function scroller(el) {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement;
  }
  // A picture counts as one thing: all of it stays above the bubble, not just the part being drawn
  // (user, Dec 15: his bubble and the Think-first question covered the bottom of the heart). It's at
  // most 46% of the window tall (.wbd-sk), so it fits above the bubble.
  function follow(P, el, force) {
    if (!P.follow && !force) return;
    el = el?.closest?.('.wbd-sk') || el;
    if (el) P.seen = el;
    const sc = P.scroller || (P.scroller = scroller(P.fig)); if (!sc || !el) return;
    const z = (sc.getBoundingClientRect().height / (sc.clientHeight || 1)) || 1;
    const isDoc = sc === document.scrollingElement, sr = isDoc ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect();
    const bar = P.fig.querySelector('.wbd-dock')?.offsetHeight || 0; // Knox's bubble and the controls, stuck to the bottom
    const { top, bottom } = el.getBoundingClientRect();
    const below = bottom + 24 + bar * z - sr.bottom, above = sr.top + 16 - top;
    const by = below > 0 ? Math.min(below, top - sr.top - 16) : above > 0 ? -above : 0;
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
    const dt = (P.last ? Math.min(80, now - P.last) : 16) * speed; P.last = now;
    const to = Math.min(P.total, P.time + dt), stop = stopAt(P, P.time, to);
    P.time = stop ? stop.t : to;
    render_(P);
    if (stop) { hold(P, stop); return; }
    const last = P.steps[P.steps.length - 1];
    if (P.time >= P.total || (!P.auto && P.time >= last.drawn + 900)) { finish(P); return; }
    P.raf = requestAnimationFrame(n => frame(P, n));
  }
  // Knox waits: for Next after a step, or for your answer to "Think first".
  function hold(P, stop) {
    P.playing = false; cancelAnimationFrame(P.raf); P.raf = 0;
    P.hold = stop.k; P.holdStep = stop.s;
    P.pen.classList.remove('on');
    P.fig.classList.add('wbd-hold');
    talk(P); setPlayButton(P);
    if (P.seen) follow(P, P.seen); // what he asks about stays in view
  }
  // Next goes on after a step, or after you've answered "Think first".
  const canGo = P => P.hold === 'step' || (P.hold === 'think' && P.q.classList.contains('done'));
  function release(P) {
    if (!P.hold) return;
    if (P.hold === 'step' && P.steps[P.holdStep + 1]) P.time = P.steps[P.holdStep + 1].start;
    P.hold = null; P.fig.classList.remove('wbd-hold');
    P.playing = true; P.last = 0;
    talk(P); setPlayButton(P);
    cancelAnimationFrame(P.raf); P.raf = requestAnimationFrame(n => frame(P, n));
  }
  // Next while Knox is still drawing: this step appears at once and he goes on to the next.
  function skipStep(P) {
    if (!P.fig.classList.contains('wbd-on') || P.hold) return;
    if (P.cur >= P.steps.length - 1) { finish(P); return; }
    P.time = P.steps[P.cur + 1].start; P.last = 0;
    if (!P.playing) { P.playing = true; P.fig.classList.remove('wbd-paused'); setPlayButton(P); }
    cancelAnimationFrame(P.raf); P.raf = requestAnimationFrame(n => frame(P, n));
  }
  function setPlayButton(P) {
    const b = P.fig.querySelector('[data-a="play"]'); if (!b) return;
    const on = P.fig.classList.contains('wbd-on'), label = !on ? 'Play it again' : canGo(P) ? 'Next' : P.playing ? 'Pause' : 'Play';
    b.innerHTML = !on ? I.replay : P.playing ? I.pause : I.play;
    b.setAttribute('aria-label', label); b.title = label;
  }
  function play(P, from = 0) {
    if (current && current !== P) finish(current);
    current = P;
    lasso(P, false);
    P.auto = autoOn();
    schedule(P);
    P.time = P.steps[from]?.start || 0; P.cur = -1; P.drawing = null; P.playing = true; P.hold = null; P.last = 0; P.follow = true; P.seen = null;
    P.fig.querySelector('.wbd-follow').hidden = true;
    P.pen.style.removeProperty('--pen');
    P.units.forEach(u => { u.p = undefined; });
    P.fig.querySelectorAll('svg.wbd-ink').forEach(fitSvg);
    P.fig.classList.add('wbd-on'); P.fig.classList.remove('wbd-paused', 'wbd-hold', 'wbd-review'); P.wrap.classList.add('wbx-playing');
    P.segs.forEach(seg => seg.classList.remove('rv'));
    render_(P);
    setPlayButton(P);
    watchScroll(P, true);
    cancelAnimationFrame(P.raf); P.raf = requestAnimationFrame(n => frame(P, n));
  }
  function pause(P) {
    if (!P.playing) return;
    P.playing = false; cancelAnimationFrame(P.raf); P.raf = 0;
    P.fig.classList.add('wbd-paused'); setPlayButton(P);
  }
  function resume(P) {
    if (P.hold) { if (canGo(P)) release(P); return; }
    if (P.playing || !P.fig.classList.contains('wbd-on')) return;
    P.playing = true; P.last = 0;
    P.fig.classList.remove('wbd-paused'); setPlayButton(P);
    P.raf = requestAnimationFrame(n => frame(P, n));
  }
  function finish(P) {
    cancelAnimationFrame(P.raf); P.raf = 0; P.playing = false; P.hold = null;
    if (current === P) current = null;
    clean(P); P.pen.classList.remove('on'); P.pen.style.transform = '';
    P.fig.classList.remove('wbd-on', 'wbd-paused', 'wbd-hold'); P.wrap.classList.remove('wbx-playing');
    P.fig.querySelector('.wbd-follow').hidden = true;
    P.segs.forEach(seg => seg.style.removeProperty('--p'));
    watchScroll(P, false);
    setPlayButton(P);
  }
  // "Think first": the student picks, Knox says if it's right (Next when you've read it; Auto
  // goes on by itself a few seconds later), then draws it. "Just show me" goes straight on.
  function think(P, btn) {
    const box = P.q; if (!box || box.classList.contains('done')) return;
    const right = +box.dataset.correct, pick = btn ? +btn.dataset.ch : -1;
    box.classList.add('done', !btn ? 'skipped' : pick === right ? 'right' : 'wrong');
    box.querySelectorAll('[data-ch]').forEach(b => { b.disabled = true; b.classList.toggle('is-right', +b.dataset.ch === right); b.classList.toggle('is-wrong', b === btn && pick !== right); });
    if (btn) { const why = box.querySelector('.wbd-q-why'); why.hidden = false; why.querySelector('b').textContent = pick === right ? 'Yes!' : 'Not quite.'; }
    if (P.hold !== 'think') return;
    if (!btn) { release(P); return; }
    talk(P); setPlayButton(P); // Next lights up once you've read why
    if (P.auto) setTimeout(() => { if (P.hold === 'think') release(P); }, 3000 / speed);
  }

  // A new reply: Knox draws it (old boards and reduced motion show it finished).
  function autoplay(root) {
    const fig = root?.querySelector?.('.wbd');
    if (!fig) return;
    fitLabels(fig);
    if (!motionOK() || fig._wbd) return;
    const P = player(fig);
    requestAnimationFrame(() => { if (!P.started && fig.isConnected) { P.started = true; fitLabels(fig); play(P, 0); } });
  }
  document.fonts?.ready?.then(() => fitLabels(), () => {});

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
  function ask(P, what, [x, y], el) {
    P.fig.querySelector('.wbd-pop')?.remove();
    const pop = document.createElement('div');
    pop.className = 'wbd-pop';
    const shown = cut(what, 90), fact = el?.closest('.wbd-skl')?.dataset.fact, kc = (el?.className.match(/\bc-\w+/) || [''])[0];
    const go = '<button type="button" class="wbd-pop-go" data-a="ask">' + I.ask + 'Ask Knox about this</button>', x_ = '<button type="button" class="wbd-pop-x" data-a="unpop" aria-label="Close">×</button>';
    if (fact) { // a part of a real picture: what it is, then ask more
      pop.classList.add('wbd-pop-fact');
      pop.innerHTML = '<p class="wbd-pop-f"><b class="' + kc + '">' + esc(shown) + '</b>' + esc(fact) + '</p>' + x_ + '<div class="wbd-pop-row">' + go + '</div>';
    } else pop.innerHTML = (shown ? '<span class="wbd-pop-t">“' + esc(shown) + '”</span>' : '<span class="wbd-pop-t">This part of the picture</span>') + go + x_;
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
    copy.querySelectorAll('.wbx-next, .wbd-pen, .wbd-pop, .wbd-lasso').forEach(n => n.remove());
    // Knox's bubble becomes the list of everything he said, under the board.
    const said = document.createElement('div');
    said.className = 'wbd-said';
    said.innerHTML = '<b>What Knox said</b><ol>' + P.says.map(el => '<li>' + (el?.innerHTML || '') + '</li>').join('') + '</ol>';
    copy.querySelector('.wbd-dock')?.replaceWith(said);
    copy.querySelectorAll('.wbd-skl').forEach(l => { l.classList.remove('fit'); l.style.left = (+l.dataset.x / 4).toFixed(2) + '%'; });
    w.document.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + esc(title) + ' · Knox Knows</title>' + styles +
      '<style>html,body{height:auto!important;overflow:visible!important;background:#fff!important}body{margin:0;padding:24px}.wbx{max-width:820px;margin:0 auto}.wbd-q button,.wbx-check button{pointer-events:none}@page{margin:14mm}</style></head>' +
      '<body class="knox-board-mode wbx-print">' + copy.outerHTML + '</body></html>');
    w.document.close();
    const go = () => { try { w.focus(); w.print(); } catch (_) {} };
    (w.document.fonts?.ready || Promise.resolve()).then(() => setTimeout(go, 250), go);
  }

  document.addEventListener('click', e => {
    const wrap = e.target.closest('.wbx'); if (!wrap) return;
    const fold = e.target.closest('.wbx-fold');
    if (fold) { // an older board, folded up: open it again (or fold it back)
      const open = !wrap.classList.contains('wbx-open');
      wrap.classList.toggle('wbx-open', open); fold.setAttribute('aria-expanded', String(open)); fold.querySelector('.wbx-fold-o').textContent = open ? 'Close' : 'Open';
      if (open) fitLabels(wrap);
      return;
    }
    const fig = wrap.querySelector('.wbd'); if (!fig) return;
    const P = player(fig);
    const qc = e.target.closest('.wbd-q [data-ch]');
    if (qc) { think(P, qc); return; }
    const ch = e.target.closest('.wbx-choices [data-ch]');
    if (ch) { // the quick check (a board without "Think first")
      const box = ch.closest('.wbx-check'); if (box.classList.contains('done')) return;
      const right = +box.dataset.correct, pick = +ch.dataset.ch;
      box.classList.add('done', pick === right ? 'right' : 'wrong');
      box.querySelectorAll('[data-ch]').forEach(b => { b.disabled = true; b.classList.toggle('is-right', +b.dataset.ch === right); b.classList.toggle('is-wrong', b === ch && pick !== right); });
      const why = box.querySelector('.wbx-why'); why.hidden = false; why.querySelector('b').textContent = pick === right ? 'Yes!' : 'Not quite.';
      return;
    }
    const nx = e.target.closest('[data-next]');
    if (nx) {
      if (!window._appAskBusy && !wrap.classList.contains('wbx-old')) {
        window._boardLessonTap = nx.closest('.wbx-more')?.dataset.tap || null; // the app sends it with the question (api/_board-lesson.js)
        window.appSetQuestion?.(nx.dataset.next); window.appHandleAsk?.();
      }
      return;
    }
    const st = e.target.closest('.wbd-seg');
    if (st) { play(P, +st.dataset.step || 0); return; }
    const b = e.target.closest('[data-a]');
    if (!b) { // tap a line on a finished board → ask about it
      const t = !fig.classList.contains('wbd-on') && !fig.classList.contains('wbd-lassoing') && e.target.closest('.wbd-surface [data-k="text"]');
      if (t) {
        const sr = P.surface.getBoundingClientRect(), r = t.getBoundingClientRect(), k = sr.width / (P.surface.offsetWidth || 1) || 1;
        ask(P, t.textContent.replace(/\s+/g, ' ').trim(), [(r.left + r.width / 2 - sr.left) / k, (r.bottom - sr.top) / k], t);
      } else if (!e.target.closest('.wbd-pop, .wbd-lasso')) P.fig.querySelector('.wbd-pop')?.remove();
      return;
    }
    const a = b.dataset.a;
    if (a === 'play') { if (!fig.classList.contains('wbd-on')) play(P, 0); else if (P.playing) pause(P); else resume(P); }
    else if (a === 'next') { if (canGo(P)) release(P); else skipStep(P); }
    else if (a === 'prev' || a === 'fwd') flip(P, a === 'prev' ? -1 : 1);
    else if (a === 'showme') think(P, null);
    else if (a === 'auto') {
      const on = !autoOn();
      store('knoxBoardAuto', on ? '1' : '0');
      document.querySelectorAll('.wbd-auto').forEach(x => x.setAttribute('aria-pressed', String(on)));
      if (current) { current.auto = on; if (on && canGo(current)) release(current); }
    }
    else if (a === 'speed') {
      speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
      store('knoxBoardSpeed', String(speed));
      document.querySelectorAll('.wbd-speed').forEach(x => { x.textContent = speed + '×'; x.setAttribute('aria-label', 'Speed ' + speed + 'x'); x.setAttribute('aria-pressed', String(speed !== 1)); });
    }
    else if (a === 'skip') finish(P);
    else if (a === 'lasso') lasso(P, !fig.classList.contains('wbd-lassoing'));
    else if (a === 'follow') { P.follow = true; b.hidden = true; follow(P, P.drawing?.el || P.units.filter(u => u.s === P.cur).pop()?.el, true); }
    else if (a === 'full') { if (document.fullscreenElement === fig) document.exitFullscreen?.(); else fig.requestFullscreen?.().catch(() => {}); }
    else if (a === 'pdf') savePdf(P);
    else if (a === 'ask') sendAsk(P, b.closest('.wbd-pop')?.dataset.what || '');
    else if (a === 'unpop') { b.closest('.wbd-pop')?.remove(); if (fig.classList.contains('wbd-lassoing')) fig.querySelector('.wbd-lasso').innerHTML = ''; }
  });
  // A colored word in Knox's bubble lights up the label it names on the picture.
  const lit = (e, on) => {
    const kw = e.target.closest?.('.wbd-kw'); if (!kw) return;
    kw.closest('.wbd')?.querySelector('.wbd-surface [data-u="' + kw.dataset.ref + '"]')?.classList.toggle('wbd-lit', on);
  };
  document.addEventListener('mouseover', e => lit(e, true));
  document.addEventListener('mouseout', e => lit(e, false));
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

  // While Knox thinks: the usual dots, with a note that he's planning the board.
  function thinking() {
    return '<div class="thinking-row"><div class="thinking-dot"></div><div class="thinking-dot"></div><div class="thinking-dot"></div>' +
      '<span class="thinking-note" role="status">' + ki('pencil') + '<span>Planning the board…</span></span></div>';
  }

  // ── Whiteboard mode: Knox draws every answer. Its home screen is the same one as Ask Knox
  // and Learn (user, Dec 14): the greeting, Knox saying hi with Whiteboard tips and things to
  // ask, and "Pick up" for your newest Whiteboard chat (knox-memory.js), in Whiteboard red. ──
  const WELCOME = {
    '.welcome-badge': I.board.replace('<svg ', '<svg class="bdg-ic wb-bdg" ') + 'Knox Whiteboard', // like Knox Calculator, Knox Flashcards
    '.welcome-title': 'What should I<br><span class="welcome-accent">draw today?</span>',
    '.welcome-sub': 'Ask about anything. I’ll draw it out step by step and explain each part as I go.',
  };
  let on = false, saved = null;
  function mode(next) {
    next = !!next;
    window._boardModeActive = next;
    document.body.classList.toggle('knox-board-mode', next);
    const els = Object.keys(WELCOME).map(q => document.querySelector('#welcomeScreen ' + q));
    if (next && !on) { saved = els.map(el => el?.innerHTML); els.forEach((el, i) => { if (el) el.innerHTML = Object.values(WELCOME)[i]; }); }
    // Leaving: put back what was there, unless Ask Knox or Learn already put in their own.
    else if (!next && on && saved && els[0]?.querySelector('.wb-bdg')) els.forEach((el, i) => { if (el && saved[i] != null) el.innerHTML = saved[i]; });
    on = next;
    if (next && !window._currentConversationId) window.knoxMemory?.home(); // "Hey Maya!" + Whiteboard's own hello
  }
  window.openWhiteboard = function () {
    window.appStartNewChat?.(); // a fresh chat (it leaves any other mode)
    mode(true);
    window._boardLessonId = window.crypto?.randomUUID?.() || null; // this chat's lesson (api/_board-lesson.js)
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

  window.knoxWhiteboard = { render, text, parse, model, play: autoplay, thinking, mode, fitLabels };
  addButtons();
  if (window.__knoxOpenBoardWhenReady) { window.__knoxOpenBoardWhenReady = false; window.openWhiteboard(); }
})();
