// whiteboard.js — Whiteboard (January 2027, website only). A Learn lesson Knox
// teaches by drawing live. It lives in the sidebar's "··· More" (sidebar-tools.js),
// and it is Learn with learnStyle "board" (body.knox-board-mode).
//
// The server's board field (api/_learn-output.js) is saved in the answer as lines:
//   Board: Two-step equations
//   Say: First, write the equation.
//   Draw: write 2x + 5 = 13
//   Draw: note −5 both sides
// app.html's parseLearnExtras turns them into { title, steps: [{ say, draw: [] }] } and
// knoxWhiteboard.html(board) draws the finished board. A new reply plays it: Knox's
// pen draws each step while its words show under the board (Read aloud can say them).
// Old lessons open finished; Replay (or tapping a step) plays them again.
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
  const motionOK = () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const KINDS = ['write', 'note', 'circle', 'cross', 'underline', 'box', 'arrow', 'flow', 'cycle', 'list', 'compare', 'timeline', 'graph', 'picture'];

  // The handwriting font loads the first time a board shows.
  let fontAdded = false;
  function font() {
    if (fontAdded) return; fontAdded = true;
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Patrick+Hand&display=swap';
    document.head.append(l);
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

  // ── The board's commands → blocks (each drawn part gets its turn, in order) ──
  function command(raw) {
    const m = /^\s*([a-z-]+)\b\s*(.*)$/i.exec(String(raw || ''));
    if (!m) return null;
    const k = m[1].toLowerCase();
    return KINDS.includes(k) ? { k, a: m[2].trim() } : null;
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
  function model(board) {
    const blocks = []; let n = 0, last = null;
    const id = () => n++;
    board.steps.forEach((st, s) => (st.draw || []).forEach(raw => {
      const c = command(raw); if (!c) return;
      const a = c.a;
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
          const b = blocks[i]; if (b.t !== 'line' || b.small) continue;
          const at = spotIn(b, want);
          if (at >= 0) { b.marks.push({ k: c.k, at, len: want.length, s, id: id() }); return; }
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
    return blocks;
  }

  // ── Drawing it (the finished board; the player hides parts and draws them in) ──
  const U = (id, s, k, ms) => ' data-u="' + id + '" data-s="' + s + '" data-k="' + k + '"' + (ms ? ' data-d="' + ms + '"' : '');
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
  const listHtml = (items, s) => '<ul class="wbd-list">' + items.map(it => '<li><span class="wbd-tx"' + U(it.id, s, 'text') + '><i class="wbd-dot"></i>' + esc(it.text) + '</span></li>').join('') + '</ul>';
  function blockHtml(b) {
    if (b.t === 'line') return lineHtml(b);
    if (b.t === 'box') return '<div class="wbd-boxrow"><div class="wbd-box"><span class="wbd-tx"' + U(b.tx, b.s, 'text') + '>' + esc(b.text) + '</span>' + ink(FRAME, b.fr, b.s, 'wbd-frame', '0 0 100 100', 560) + '</div></div>';
    if (b.t === 'arrow') return '<div class="wbd-arrow">' + ink(ARROW_DOWN, b.id, b.s, 'wbd-darr', '0 0 30 40', 380) + '</div>';
    if (b.t === 'flow') return '<div class="wbd-flow">' + b.items.map((it, i) => '<div class="wbd-fbox">' + ink(FRAME, it.fr, b.s, 'wbd-frame', '0 0 100 100', 420) +
      '<span class="wbd-tx"' + U(it.tx, b.s, 'text') + '>' + esc(it.text) + '</span></div>' + (i < b.items.length - 1 ? ink(ARROW_RIGHT, it.ar, b.s, 'wbd-rarr', '0 0 40 20', 300) : '')).join('') + '</div>';
    if (b.t === 'cycle') return cycleHtml(b);
    if (b.t === 'list') return listHtml(b.items, b.s);
    if (b.t === 'compare') return '<div class="wbd-cmp">' + b.cols.map((col, i) => '<div class="wbd-col c' + i + '">' + (col.dv !== null ? ink('M5 2L5 98', col.dv, b.s, 'wbd-dv', '0 0 10 100', 360) : '') + '<div class="wbd-ch"><span class="wbd-tx"' + U(col.ti, b.s, 'text') + '>' + esc(col.title) + '</span>' +
      ink(MARK.underline, col.ul, b.s, 'wbd-ul', '0 0 100 10', 300) + '</div>' + listHtml(col.items, b.s) + '</div>').join('') + '</div>';
    if (b.t === 'timeline') return '<div class="wbd-tl">' + ink('M5 1L5 99', b.line, b.s, 'wbd-tline', '0 0 10 100', 520) + '<ol>' +
      b.items.map(it => '<li><span class="wbd-tx"' + U(it.id, b.s, 'text') + '><i class="wbd-tdot"></i><b>' + esc(it.when) + '</b> ' + esc(it.text) + '</span></li>').join('') + '</ol></div>';
    if (b.t === 'graph') { const g = window.learnGraphHtml?.(b.spec) || ''; return g ? '<div class="wbd-graph"' + U(b.id, b.s, 'graph', 1700) + '>' + g + '</div>' : ''; }
    if (b.t === 'picture') {
      const D = globalThis.KnoxDraw, svg = D ? D.svg(b.spec) : '';
      if (D && !svg) return '';
      if (!D) ensureDraw().then(fillPictures);
      return '<div class="wbd-picrow"><div class="wbd-pic' + (svg ? ' ready' : '') + '"' + U(b.id, b.s, 'fade', 450) + (svg ? '' : ' data-pic="' + esc(JSON.stringify(b.spec)) + '"') + '>' + svg + '</div></div>';
    }
    return '';
  }
  const I = {
    board: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 12c1.5-3 3-3 4 0s2.5 3 4-1"/><path d="M8 20l2-4M16 20l-2-4"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg>',
    all: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 5 7 7-7 7"/><path d="m13 5 7 7-7 7"/></svg>',
    replay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    voice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path class="wbd-wave" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>',
    // The marker is the color of the ink it's drawing with (whiteboard.css: --pen).
    pen: '<svg viewBox="0 0 28 28" aria-hidden="true"><g transform="rotate(45 14 14)"><rect class="pb" x="10" y="-3" width="8" height="19" rx="2.5" stroke-width="1.5"/><rect class="pc" x="10" y="-3" width="8" height="5" rx="2"/><path class="pw" d="M10.5 16h7l-1.6 6h-3.8Z" stroke-width="1.3" stroke-linejoin="round"/><path class="pn" d="M12.3 22h3.4l-.9 4.2h-1.6Z"/></g></svg>',
  };
  const voiceOn = () => { try { return localStorage.getItem('knoxBoardVoice') === '1'; } catch (_) { return false; } };
  function html(board) {
    if (!board || !Array.isArray(board.steps) || !board.steps.length) return '';
    font();
    const steps = board.steps.slice(0, 8);
    const body = model({ steps }).map(blockHtml).join('');
    if (!body) return '';
    const title = cut(board.title || 'Whiteboard', 60), btn = (a, label, icon, extra = '') => '<button type="button" class="wbd-b" data-a="' + a + '" aria-label="' + label + '" title="' + label + '"' + extra + '>' + icon + '</button>';
    return '<figure class="wbd" role="group" aria-label="Whiteboard: ' + esc(title) + '">' +
      '<div class="wbd-head"><span class="wbd-badge">' + I.board + 'Whiteboard</span><b class="wbd-title">' + esc(title) + '</b><span class="wbd-ctl">' +
        btn('play', 'Pause', I.pause) + btn('all', 'Show the whole board', I.all) + btn('replay', 'Play it again', I.replay) +
        btn('voice', 'Read aloud', I.voice, ' aria-pressed="' + voiceOn() + '"') + btn('full', 'Full screen', I.full) + '</span></div>' +
      '<div class="wbd-surface">' + body + '<span class="wbd-pen" aria-hidden="true">' + I.pen + '</span></div>' +
      '<div class="wbd-now" aria-live="polite"><span class="wbd-now-n"></span><p class="wbd-now-t"></p><button type="button" class="wbd-huh" data-huh>I don’t get this</button></div>' +
      '<ol class="wbd-steps">' + steps.map((st, i) => '<li data-step="' + i + '"><button type="button" class="wbd-st" title="Play from here"><span class="wbd-st-n">' + (i + 1) + '</span><span class="wbd-st-t">' + esc(st.say || '') + '</span></button>' +
        '<button type="button" class="wbd-huh" data-huh="' + i + '" aria-label="I don’t get step ' + (i + 1) + '" title="I don’t get this step">?</button></li>').join('') + '</ol>' +
      '</figure>';
  }
  // Plain text for Copy: the steps Knox said and the words on the board.
  function text(board) {
    if (!board?.steps?.length) return '';
    const out = ['Whiteboard: ' + (board.title || '')];
    board.steps.forEach((st, i) => {
      out.push((i + 1) + '. ' + (st.say || ''));
      (st.draw || []).forEach(raw => {
        const c = command(raw); if (!c || !c.a) return;
        if (['write', 'note', 'box', 'list', 'compare', 'timeline'].includes(c.k)) out.push('   ' + c.a);
        else if (c.k === 'flow' || c.k === 'cycle') out.push('   ' + c.a.split(/\s*(?:->|→|>)\s*/).join(' → ') + (c.k === 'cycle' ? ' → (back to the start)' : ''));
        else if (c.k === 'graph') out.push('   Graph: ' + c.a);
      });
    });
    return out.join('\n');
  }

  // ── The player: Knox draws one step at a time ──
  let current = null;
  function inkPaths(el) { return el.tagName.toLowerCase() === 'path' ? [el] : [...el.querySelectorAll('path')]; }
  function player(fig) {
    if (fig._wbd) return fig._wbd;
    fig.querySelectorAll('.wbd-graph .lg-curves path').forEach(p => p.setAttribute('pathLength', '1'));
    const P = {
      fig, surface: fig.querySelector('.wbd-surface'), pen: fig.querySelector('.wbd-pen'), now: fig.querySelector('.wbd-now'),
      units: [...fig.querySelectorAll('[data-u]')].map(el => ({ el, id: +el.dataset.u, s: +el.dataset.s, k: el.dataset.k, d: +el.dataset.d || 0 })).sort((a, b) => a.id - b.id),
      steps: [...fig.querySelectorAll('.wbd-steps > li')].map(li => ({ li, say: li.querySelector('.wbd-st-t')?.textContent || '' })),
      time: 0, total: 0, cur: -1, playing: false, follow: true,
    };
    return (fig._wbd = P);
  }
  function schedule(P) {
    const fast = !motionOK();
    let t = 0;
    P.steps.forEach((st, s) => {
      st.start = t;
      let c = t + 200;
      P.units.filter(u => u.s === s).forEach(u => {
        u.dur = fast ? 0 : u.k === 'text' ? clamp(240 + 30 * (u.el.textContent || '').length, 380, 1500) : u.d || 400;
        u.start = c; c += u.dur + (fast ? 0 : 160);
      });
      const read = clamp(900 + 52 * st.say.length, 1800, 8000);
      st.end = Math.max(c + 600, t + read);
      t = st.end;
    });
    P.units.filter(u => !(u.s < P.steps.length)).forEach(u => { u.start = 0; u.dur = 0; });
    P.total = t;
  }
  // A drawn line is stretched to fit its box (preserveAspectRatio none), which throws off
  // "draw it in" in some browsers. Before Knox draws one, its viewBox becomes its real size
  // in pixels and the path is scaled to match, so it draws evenly everywhere.
  function fitSvg(svg) {
    if (!svg || !svg.classList?.contains('wbd-ink')) return;
    const w = svg.clientWidth, h = svg.clientHeight; if (!w || !h) return;
    const vb = (svg.dataset.vb || (svg.dataset.vb = svg.getAttribute('viewBox'))).split(/\s+/).map(Number);
    const sx = w / vb[2], sy = h / vb[3];
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.querySelectorAll('path').forEach(path => {
      const d = path.dataset.o || (path.dataset.o = path.getAttribute('d'));
      let i = 0; // the paths here are only M, L and C with x y pairs
      path.setAttribute('d', d.replace(/-?\d*\.?\d+/g, n => ((i++ % 2 ? (+n - vb[1]) * sy : (+n - vb[0]) * sx)).toFixed(1)));
    });
  }
  function paint(u, p) {
    const el = u.el, st = el.style;
    st.visibility = p > 0 ? '' : 'hidden';
    if (u.k === 'text') st.clipPath = p > 0 && p < 1 ? 'inset(-0.4em ' + ((1 - p) * 100).toFixed(2) + '% -0.4em -0.4em)' : '';
    else if (u.k === 'ink') inkPaths(el).forEach(path => { path.style.strokeDasharray = p < 1 ? '1' : ''; path.style.strokeDashoffset = p < 1 ? String(1 - p) : ''; });
    else if (u.k === 'fade') st.opacity = p < 1 ? String(p) : '';
    else if (u.k === 'graph') {
      st.opacity = p < 0.25 ? String(p / 0.25) : '';
      el.querySelectorAll('.lg-curves path').forEach(path => { const q = clamp((p - 0.25) / 0.75); path.style.strokeDasharray = q < 1 ? '1' : ''; path.style.strokeDashoffset = q < 1 ? String(1 - q) : ''; });
    }
  }
  function clean(P) {
    const plain = p => { p.style.strokeDasharray = p.style.strokeDashoffset = ''; };
    P.units.forEach(u => { u.p = undefined; const st = u.el.style; st.visibility = st.clipPath = st.opacity = ''; inkPaths(u.el).forEach(plain); u.el.querySelectorAll('.lg-curves path').forEach(plain); });
  }
  // Where Knox's pen is: along the words it's writing, or on the line it's drawing.
  function penAt(P, u, p) {
    const sr = P.surface.getBoundingClientRect(), k = sr.width / (P.surface.offsetWidth || 1) || 1;
    const rel = (x, y) => [(x - sr.left) / k, (y - sr.top) / k];
    if (u.k === 'ink' || u.k === 'graph') {
      const path = u.k === 'graph' ? u.el.querySelector('.lg-curves path') : inkPaths(u.el)[0], q = u.k === 'graph' ? clamp((p - 0.25) / 0.75) : p;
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
  function render(P) {
    let active = null;
    for (const u of P.units) {
      const p = u.dur ? clamp((P.time - u.start) / u.dur) : P.time >= u.start ? 1 : 0;
      if (p > 0 && p < 1) active = { u, p };
      if (p !== u.p) { u.p = p; paint(u, p); }
    }
    let cur = 0;
    P.steps.forEach((st, i) => { if (P.time >= st.start) cur = i; });
    if (cur !== P.cur) setStep(P, cur);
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
    else if (u.k !== 'fade') c = getComputedStyle(u.el).color;
    if (c && c !== 'none') P.pen.style.setProperty('--pen', c);
  }
  function setStep(P, i) {
    P.cur = i;
    const st = P.steps[i]; if (!st) return;
    P.now.querySelector('.wbd-now-n').textContent = (i + 1) + ' / ' + P.steps.length;
    P.now.querySelector('.wbd-now-t').textContent = st.say;
    P.now.querySelector('[data-huh]').dataset.huh = String(i);
    P.steps.forEach((s, j) => { s.li.classList.toggle('done', j < i); s.li.classList.toggle('now', j === i); });
    speak(P, st.say);
  }
  // Keep what Knox is drawing in view, until the student scrolls on their own.
  function scroller(el) {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement;
  }
  function follow(P, el) {
    if (!P.follow) return;
    const sc = P.scroller || (P.scroller = scroller(P.fig)); if (!sc) return;
    const r = el.getBoundingClientRect(), isDoc = sc === document.scrollingElement, sr = isDoc ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect();
    const over = r.bottom + 28 + (P.now.offsetHeight || 0) - sr.bottom;
    if (over > 0) sc.scrollBy({ top: Math.max(0, Math.min(over, r.top - sr.top - 16)), behavior: motionOK() ? 'smooth' : 'auto' });
  }
  function stopFollowing(P) {
    const sc = P.scroller || (P.scroller = scroller(P.fig)); if (!sc) return;
    const off = () => { P.follow = false; };
    const target = sc === document.scrollingElement ? window : sc;
    ['wheel', 'touchmove'].forEach(ev => target.addEventListener(ev, off, { passive: true, once: true }));
  }
  // Read aloud (the browser's own voice; off unless the student turns it on).
  function speak(P, say) {
    const ss = window.speechSynthesis;
    P.speaking = false;
    if (!ss || !voiceOn() || !P.playing || !say) return;
    ss.cancel();
    const u = new SpeechSynthesisUtterance(say), token = P.voiceToken = {};
    u.rate = 1.02;
    const lang = document.documentElement.lang; if (lang) u.lang = lang;
    u.onend = u.onerror = () => { if (P.voiceToken === token) P.speaking = false; };
    P.speaking = true; ss.speak(u);
    setTimeout(() => { if (P.voiceToken === token) P.speaking = false; }, 25000); // never wait forever
  }
  function quiet(P) { P.voiceToken = null; P.speaking = false; try { window.speechSynthesis?.cancel(); } catch (_) {} }
  function frame(P, now) {
    P.raf = 0;
    if (!P.playing) return;
    if (!P.fig.isConnected) { finish(P); return; }
    const dt = P.last ? Math.min(80, now - P.last) : 16; P.last = now;
    let t = P.time + dt;
    const st = P.steps[P.cur];
    if (P.speaking && st && t >= st.end - 1) t = Math.max(P.time, st.end - 1); // Knox finishes saying it first
    P.time = Math.min(P.total, t);
    render(P);
    if (P.time >= P.total) { finish(P); return; }
    P.raf = requestAnimationFrame(n => frame(P, n));
  }
  function setPlayButton(P) {
    const b = P.fig.querySelector('[data-a="play"]'); if (!b) return;
    const paused = !P.playing;
    b.innerHTML = paused ? I.play : I.pause;
    b.setAttribute('aria-label', paused ? 'Play' : 'Pause'); b.title = paused ? 'Play' : 'Pause';
  }
  function play(P, from = 0) {
    if (current && current !== P) finish(current);
    current = P;
    schedule(P);
    P.time = P.steps[from]?.start || 0; P.cur = -1; P.drawing = null; P.playing = true; P.last = 0; P.follow = true;
    P.pen.style.removeProperty('--pen');
    P.units.forEach(u => { u.p = undefined; });
    P.fig.querySelectorAll('svg.wbd-ink').forEach(fitSvg);
    P.fig.classList.add('wbd-on'); P.fig.classList.remove('wbd-paused');
    setPlayButton(P);
    render(P);
    stopFollowing(P);
    cancelAnimationFrame(P.raf); P.raf = requestAnimationFrame(n => frame(P, n));
  }
  function pause(P) {
    if (!P.playing) return;
    P.playing = false; cancelAnimationFrame(P.raf); P.raf = 0;
    try { window.speechSynthesis?.pause(); } catch (_) {}
    P.fig.classList.add('wbd-paused'); setPlayButton(P);
  }
  function resume(P) {
    if (P.playing || !P.fig.classList.contains('wbd-on')) return;
    P.playing = true; P.last = 0;
    try { window.speechSynthesis?.resume(); } catch (_) {}
    P.fig.classList.remove('wbd-paused'); setPlayButton(P);
    P.raf = requestAnimationFrame(n => frame(P, n));
  }
  function finish(P) {
    cancelAnimationFrame(P.raf); P.raf = 0; P.playing = false;
    if (current === P) { current = null; quiet(P); }
    clean(P); P.pen.classList.remove('on'); P.pen.style.transform = '';
    P.fig.classList.remove('wbd-on', 'wbd-paused');
    P.steps.forEach(s => s.li.classList.remove('done', 'now'));
    setPlayButton(P);
  }

  // A new reply: play its board (old lessons and reduced motion show it finished).
  function autoplay(root) {
    const fig = root?.querySelector?.('.wbd');
    if (!fig || !motionOK() || fig._wbd) return;
    const P = player(fig);
    const go = () => { if (!P.started && fig.isConnected) { P.started = true; play(P, 0); } };
    Promise.race([document.fonts?.load?.('22px "Patrick Hand"'), new Promise(r => setTimeout(r, 1200))]).then(go, go);
  }

  document.addEventListener('click', e => {
    const fig = e.target.closest('.wbd'); if (!fig) return;
    const P = player(fig);
    const huh = e.target.closest('[data-huh]');
    if (huh) {
      if (window._appAskBusy || fig.classList.contains('wbd-old')) return;
      const i = +huh.dataset.huh || 0, say = P.steps[i]?.say || '';
      finish(P);
      window.appSetQuestion?.('I don’t get step ' + (i + 1) + ' on the board' + (say ? ' (“' + cut(say, 120) + '”)' : '') + '. Can you show it another way?');
      window.appHandleAsk?.();
      return;
    }
    const stepBtn = e.target.closest('.wbd-st');
    if (stepBtn) { play(P, +stepBtn.closest('li').dataset.step || 0); return; }
    const b = e.target.closest('.wbd-b'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'play') { if (P.playing) pause(P); else resume(P); }
    else if (a === 'all') finish(P);
    else if (a === 'replay') play(P, 0);
    else if (a === 'voice') {
      const on = !voiceOn();
      try { localStorage.setItem('knoxBoardVoice', on ? '1' : '0'); } catch (_) {}
      document.querySelectorAll('.wbd-b[data-a="voice"]').forEach(x => x.setAttribute('aria-pressed', String(on)));
      if (!on) { if (current) quiet(current); }
      else if (current?.playing) speak(current, current.steps[current.cur]?.say);
    } else if (a === 'full') {
      if (document.fullscreenElement === fig) document.exitFullscreen?.();
      else fig.requestFullscreen?.().catch(() => {});
    }
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && current?.playing && document.fullscreenElement !== current.fig) pause(current); });

  // Only the newest reply's board can ask "I don't get this"; a cleared chat stops the board.
  function settle() {
    const thread = document.getElementById('chatThread'); if (!thread) return;
    const bubbles = thread.querySelectorAll('.msg-knox-bubble'), latest = bubbles[bubbles.length - 1];
    thread.querySelectorAll('.wbd').forEach(f => f.classList.toggle('wbd-old', !latest || !latest.contains(f)));
    if (current && !current.fig.isConnected) finish(current);
  }
  const thread = document.getElementById('chatThread');
  if (thread) new MutationObserver(settle).observe(thread, { childList: true, subtree: true });

  window.knoxWhiteboard = { html, text, play: autoplay, model };

  // ── Whiteboard mode: Learn with learnStyle "board" ─────────────────────────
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
      new MutationObserver(navSwap).observe(nav, { attributes: true, subtree: true, attributeFilter: ['class'] });
    });
  }
  const isBoard = () => document.body.classList.contains('knox-board-mode');
  // Learn's code lights up the Learn button; in Whiteboard, Whiteboard's lights up instead.
  function navSwap() {
    document.querySelectorAll('.sidebar-quicknav').forEach(nav => {
      const wb = nav.querySelector(':scope > .wb-nav'); if (!wb) return;
      const learn = nav.querySelector(':scope > [data-nav="learn"], :scope > [data-mobile-nav="learn"]');
      if (isBoard() && learn?.classList.contains('sidebar-nav-active')) { learn.classList.remove('sidebar-nav-active'); wb.classList.add('sidebar-nav-active'); }
      else if (!isBoard() && wb.classList.contains('sidebar-nav-active')) { wb.classList.remove('sidebar-nav-active'); if (window._learnModeActive) learn?.classList.add('sidebar-nav-active'); }
    });
  }
  let barHtml = null;
  function learnBar(on) {
    const t = document.querySelector('#learnModeBar .lmb-text'); if (!t) return;
    if (barHtml === null) barHtml = t.innerHTML;
    t.innerHTML = on ? '<span class="wb-bar-ic">' + I.board + '</span>Whiteboard<span class="lmb-more">&nbsp;— Knox teaches by drawing, step by step</span>' : barHtml;
  }
  function welcome() {
    const badge = document.querySelector('#welcomeScreen .welcome-badge'), sub = document.querySelector('#welcomeScreen .welcome-sub');
    if (badge) badge.innerHTML = I.board.replace('<svg ', '<svg class="bdg-ic" ') + ' Whiteboard';
    if (sub && !window.currentUser) sub.textContent = 'Tell me what you want to learn, and I’ll teach it by drawing on the board, step by step. Sign up free to start a lesson.';
  }
  let on = false;
  function sync() {
    const next = !!window._learnModeActive && window._learnStyle === 'board';
    document.body.classList.toggle('knox-board-mode', next);
    navSwap();
    if (next === on) return;
    on = next;
    learnBar(next);
    if (next) welcome();
    window.knoxMemory?.greet?.();
  }
  // _learnStyle and _learnModeActive are plain globals app.html sets; follow them.
  for (const key of ['_learnStyle', '_learnModeActive']) {
    let value = window[key];
    try { Object.defineProperty(window, key, { configurable: true, get: () => value, set(v) { value = v; sync(); } }); } catch (_) {}
  }
  window.openWhiteboard = function () {
    window.openLearnMode?.();
    window._learnStyle = 'board';
    if (window.knoxMemory?.greet) window.knoxMemory.greet();
  };
  addButtons();
  sync();
  if (window.__knoxOpenBoardWhenReady) { window.__knoxOpenBoardWhenReady = false; window.openWhiteboard(); }
})();
