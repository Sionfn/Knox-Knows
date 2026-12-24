/* simlab.js — the Simulation Lab (the sidebar's Simulations page; notes.js
   mounts it in #simsPanel).

   Three parts:
     • Knox builds it — describe what you want to see; Knox picks one of the
       built-in simulations below and fills in its settings
       (/api/me?route=sim-build, api/_sim-build.js). The model never writes code.
     • Playground — every simulation, with its sliders plus "More settings"
       (gravity by planet, air resistance, trails, speed, grid, labels…).
     • My sims — what you saved, on this device.

   Plans, like Flashcards:
     Free      6 starter sims, basic sliders, Knox builds for 2 credits, 3 saved
     ⚡ Plus   every sim and setting, 20 Knox builds a day, 25 saved
     💎 Mega   100 Knox builds a day, unlimited saves, Compare (a ghost run)

   window.knoxSimLab = { show(host), open(type, values, meta) } */
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ki = (name, tint) => window.KI ? window.KI(name, tint === false ? { tint: false } : undefined) : '';
  const fill = html => (window.KI?.fill || (x => x))(html);
  const fmt = (n, dp = 2) => { if (!Number.isFinite(n)) return '—'; const r = Math.round(n * 10 ** dp) / 10 ** dp; return (Object.is(r, -0) ? 0 : r).toLocaleString('en-US', { maximumFractionDigits: dp }); };
  const money = n => '$' + Math.round(n).toLocaleString('en-US');
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  // ── Plans ────────────────────────────────────────────────────────────────
  // Testing: ?simlab=free|plus|mega on the preview or localhost.
  const testTier = (() => { try { const p = new URLSearchParams(location.search).get('simlab'); return /localhost|127\.0\.0\.1|knoxknowspreview/.test(location.hostname) && ['free', 'plus', 'mega'].includes(p) ? p : null; } catch (_) { return null; } })();
  const tier = () => testTier || (window.userTier === 'mega' ? 'mega' : window.userTier === 'plus' ? 'plus' : 'free');
  const paid = () => tier() !== 'free';
  const SAVE_MAX = { free: 3, plus: 25, mega: Infinity };
  // Play-bar icons (drawn here, so no system emoji ever shows).
  const PI = {
    play: '<svg class="sl-pi" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.6v14.8a1 1 0 0 0 1.5.86l11.8-7.4a1 1 0 0 0 0-1.72L8.5 3.74A1 1 0 0 0 7 4.6Z" fill="currentColor"/></svg>',
    pause: '<svg class="sl-pi" viewBox="0 0 24 24" aria-hidden="true"><rect x="5.5" y="4" width="4.6" height="16" rx="1.6" fill="currentColor"/><rect x="13.9" y="4" width="4.6" height="16" rx="1.6" fill="currentColor"/></svg>',
    restart: '<svg class="sl-pi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path d="M3.5 3.5v5h5"/></svg>',
    full: '<svg class="sl-pi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>',
    dice: '<svg class="sl-pi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4.5"/><path d="M8.2 8.2h.01M15.8 8.2h.01M12 12h.01M8.2 15.8h.01M15.8 15.8h.01" stroke-width="3.4"/></svg>',
  };
  const tag = t => t === 'mega' ? '<span class="fc-plus-tag mega">💎 Mega</span>' : '<span class="fc-plus-tag">⚡ Plus</span>';

  // ── Shared bits ──────────────────────────────────────────────────────────
  const PLANETS = { earth: [9.81, 'Earth'], moon: [1.62, 'Moon'], mars: [3.71, 'Mars'], jupiter: [24.79, 'Jupiter'], sun: [274, 'The Sun'], pluto: [0.62, 'Pluto'] };
  const planetOpts = Object.entries(PLANETS).map(([k, [g, n]]) => [k, `${n} (${g} m/s²)`]);
  const ITEMS = { soccer: ['Soccer ball', '#FFFFFF', '#3C3C3C', 9], basketball: ['Basketball', '#FF8A3D', '#B84A00', 10], football: ['Football', '#A0622D', '#6B3E1E', 9], baseball: ['Baseball', '#FFFFFF', '#E5383B', 7], tennis: ['Tennis ball', '#D7F25C', '#8AA516', 7], golf: ['Golf ball', '#FFFFFF', '#9A9A9A', 6], rocket: ['Rocket', '#E5383B', '#8A1F22', 9], arrow: ['Arrow', '#A0622D', '#6B3E1E', 6], cannonball: ['Cannonball', '#3C3C3C', '#111111', 10], rock: ['Rock', '#8C8C8C', '#5A5A5A', 9], water: ['Water drop', '#1CB0F6', '#0A85C2', 7], apple: ['Apple', '#E5383B', '#8A1F22', 8], frisbee: ['Frisbee', '#CE82FF', '#7C3AED', 9] };
  const itemOpts = Object.entries(ITEMS).map(([k, v]) => [k, v[0]]);
  const DROPS = { ball: ['Ball', .01, '#FF8A3D'], rock: ['Rock', .002, '#8C8C8C'], apple: ['Apple', .006, '#E5383B'], skydiver: ['Skydiver', .004, '#1CB0F6'], feather: ['Feather', 1.5, '#FFE7A8'] };
  const MOVERS = ['car', 'runner', 'person', 'train', 'bike', 'plane', 'boat', 'dog', 'bus', 'truck'];
  // Punnett squares (January): [name, letter, dominant look, recessive look,
  // dominant color, recessive color, in-between look, in-between color].
  // "In between" is for incomplete dominance (red × white snapdragons → pink).
  const TRAITS = {
    pea: ['Pea color', 'Y', 'yellow', 'green', '#FFC800', '#1FA45A', 'yellow-green', '#A8CF3A'],
    shape: ['Pea shape', 'R', 'round', 'wrinkled', '#FF8A3D', '#A560F2', 'half-wrinkled', '#D2759A'],
    height: ['Plant height', 'T', 'tall', 'short', '#1CB0F6', '#FF8A3D', 'medium', '#8FA0A8'],
    flower: ['Flower color', 'F', 'red', 'white', '#E5383B', '#D9D2C8', 'pink', '#FF8FB8'],
    fur: ['Fur color', 'B', 'black', 'brown', '#3C3C3C', '#A0622D', 'dark brown', '#6E4A2F'],
  };
  const TRAIT_OPTS = Object.entries(TRAITS).map(([k, v]) => [k, `${v[0]} (${v[2]} / ${v[3]})`]);
  // 2 dominant copies → YY, 1 → Yy, 0 → yy.
  const geno = (tr, n) => n >= 2 ? tr[1] + tr[1] : n === 1 ? tr[1] + tr[1].toLowerCase() : tr[1].toLowerCase().repeat(2);
  const trait2Of = s => s.trait2 !== s.trait && TRAITS[s.trait2] ? s.trait2 : s.trait === 'shape' ? 'pea' : 'shape';
  const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  // The bell curve (January). With a lean (skew) it's a skew-normal, shifted and
  // stretched so the mean and SD stay exactly what the sliders say.
  const erf = x => { const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + .3275911 * a); return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-a * a)); };
  const Phi = z => .5 * (1 + erf(z / Math.SQRT2));
  function bell(s) {
    const a = s.skew || 0, d = a / Math.sqrt(1 + a * a), w = s.sd / Math.sqrt(1 - 2 * d * d / Math.PI), xi = s.mean - w * d * Math.sqrt(2 / Math.PI);
    const pdf = x => { const z = (x - xi) / w; return 2 / w * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * Phi(a * z); };
    let cdf = x => Phi((x - s.mean) / s.sd), median = s.mean;
    if (a) { // no neat formula when it leans: add up the area in small slices
      const lo = s.mean - 7 * s.sd, hi = s.mean + 7 * s.sd, M = 1400, dx = (hi - lo) / M, cum = [0];
      for (let i = 1; i <= M; i++) cum.push(cum[i - 1] + (pdf(lo + (i - 1) * dx) + pdf(lo + i * dx)) / 2 * dx);
      const tot = cum[M] || 1;
      cdf = x => { if (x <= lo) return 0; if (x >= hi) return 1; const f = (x - lo) / dx, i = Math.floor(f); return (cum[i] + (cum[Math.min(M, i + 1)] - cum[i]) * (f - i)) / tot; };
      const i = cum.findIndex(v => v / tot >= .5), p0 = cum[i - 1] / tot, p1 = cum[i] / tot; median = lo + (i - 1 + (.5 - p0) / ((p1 - p0) || 1)) * dx;
    }
    // A random value (Box–Muller, plus the lean).
    const draw1 = R => { const u = Math.sqrt(-2 * Math.log(1 - R())), v = 2 * Math.PI * R(), z0 = u * Math.cos(v), z1 = u * Math.sin(v); return xi + w * (d * Math.abs(z0) + Math.sqrt(1 - d * d) * z1); };
    return { pdf, cdf, median, draw1 };
  }
  // A box on a ramp (January): every force, and whether friction can hold it.
  function rampForces(s) {
    const gv = (PLANETS[s.planet] || PLANETS.earth)[0], th = s.angle * Math.PI / 180, W = s.mass * gv, along = W * Math.sin(th), N = W * Math.cos(th), fmax = s.mu * N;
    const drive = along - s.push, moves = Math.abs(drive) > fmax + 1e-9, dir = moves ? Math.sign(drive) : 0; // + = down the ramp
    const fr = moves ? -dir * fmax : -drive, a = moves ? (Math.abs(drive) - fmax) / s.mass : 0, T = a > 0 ? Math.sqrt(2 * s.len / a) : Infinity;
    return { gv, th, W, along, N, fmax, drive, moves, dir, fr, a, T, crit: Math.atan(s.mu) * 180 / Math.PI };
  }

  // A nice 1/2/5 step whose labels are at least `minPx` apart (small cards get fewer labels).
  const labelStep = (pxPerUnit, minPx = 44) => { if (!(pxPerUnit > 0)) return 1; let st = 10 ** Math.floor(Math.log10(minPx / pxPerUnit)); for (const m of [1, 2, 5, 10]) if (st * m * pxPerUnit >= minPx) return st * m; return st * 10; };
  // A chart in world coordinates.
  function chart(g, c, x0, x1, y0, y1, pad = 34, axisX) {
    const L = pad + 8, R = c.w - 14, T = 14, B = c.h - pad;
    const X = x => L + (x - x0) / (x1 - x0) * (R - L), Y = y => B - (y - y0) / (y1 - y0) * (B - T);
    return {
      X, Y, L, R, T, B,
      axes(xl = '', yl = '', ticks = true) {
        if (c.ghost) return;
        g.save(); g.lineWidth = 1; g.font = '700 11px Nunito, system-ui, sans-serif'; g.fillStyle = c.light;
        const step = r => { const raw = r / 8, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
        const sx = step(x1 - x0), sy = step(y1 - y0);
        if (c.s.grid !== false) {
          g.strokeStyle = c.grid;
          for (let x = Math.ceil(x0 / sx) * sx; x <= x1 + 1e-9; x += sx) { g.beginPath(); g.moveTo(X(x), T); g.lineTo(X(x), B); g.stroke(); }
          for (let y = Math.ceil(y0 / sy) * sy; y <= y1 + 1e-9; y += sy) { g.beginPath(); g.moveTo(L, Y(y)); g.lineTo(R, Y(y)); g.stroke(); }
        }
        g.strokeStyle = c.axis; g.lineWidth = 2;
        const ax = axisX ?? clamp(0, x0, x1), ay = clamp(0, y0, y1);
        g.beginPath(); g.moveTo(L, Y(ay)); g.lineTo(R, Y(ay)); g.moveTo(X(ax), T); g.lineTo(X(ax), B); g.stroke();
        if (ticks && c.s.labels !== false) {
          g.textAlign = 'center'; g.textBaseline = 'top';
          for (let x = Math.ceil(x0 / sx) * sx; x <= x1 + 1e-9; x += sx) if (Math.abs(x) > 1e-9) g.fillText(fmt(x), X(x), Math.min(B + 4, Y(ay) + 4));
          g.textAlign = 'right'; g.textBaseline = 'middle';
          for (let y = Math.ceil(y0 / sy) * sy; y <= y1 + 1e-9; y += sy) if (Math.abs(y) > 1e-9) g.fillText(fmt(y), Math.max(L - 4, X(ax) - 4), Y(y));
          g.font = '800 12px Nunito, system-ui, sans-serif'; g.fillStyle = c.text;
          if (xl) { g.textAlign = 'right'; g.textBaseline = 'bottom'; g.fillText(xl, R, c.h - 4); }
          if (yl) { g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(yl, L + 4, 2); }
        }
        g.restore();
      },
      plot(f, col, w = 3, from = x0, to = x1) {
        g.save(); g.strokeStyle = col; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath();
        let started = false;
        for (let i = 0; i <= 400; i++) { const x = from + (to - from) * i / 400, y = f(x); if (!Number.isFinite(y) || y < y0 - (y1 - y0) || y > y1 + (y1 - y0)) { started = false; continue; } started ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)); started = true; }
        g.stroke(); g.restore();
      },
      dot(x, y, col, r = 7) { if (x < x0 || x > x1 || y < y0 || y > y1) return; ball(g, X(x), Y(y), col, '#FFFFFF', r); },
    };
  }
  function ball(g, x, y, col, edge, r = 9) { g.save(); g.fillStyle = col; g.strokeStyle = edge; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke(); g.restore(); }
  function label(g, c, text, x, y, col, align = 'center', size = 12) { if (c.s.labels === false || c.ghost) return; g.save(); g.font = `800 ${size}px Nunito, system-ui, sans-serif`; g.fillStyle = col || c.text; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(text, x, y); g.restore(); }
  function arrow(g, x1, y1, x2, y2, col) { const a = Math.atan2(y2 - y1, x2 - x1), L = Math.hypot(x2 - x1, y2 - y1); if (L < 4) return; g.save(); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - 10 * Math.cos(a - .45), y2 - 10 * Math.sin(a - .45)); g.lineTo(x2 - 10 * Math.cos(a + .45), y2 - 10 * Math.sin(a + .45)); g.closePath(); g.fill(); g.restore(); }
  function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  // Precomputed motion: run step(state, dt) to tEnd; at(t) reads it back.
  // edge (optional): a value that is 0 exactly where the run stops (like the
  // height for a ball hitting the ground). The last step is pulled back to that
  // point, so the readout matches the math (35.3 m, not one step past it).
  function integrate(init, step, tEnd, dt = 1 / 240, stop, edge) {
    const pts = [{ t: 0, ...init }]; let st = { ...init }, t = 0;
    while (t < tEnd) {
      const prev = st; st = step(st, dt, t); t += dt;
      if (stop && stop(st)) {
        if (edge) { const a = edge(prev), b = edge(st), f = a === b ? 1 : clamp(a / (a - b), 0, 1); const mid = {}; for (const k in st) mid[k] = typeof st[k] === 'number' ? prev[k] + (st[k] - prev[k]) * f : st[k]; st = mid; t = t - dt + dt * f; }
        pts.push({ t, ...st }); break;
      }
      pts.push({ t, ...st });
    }
    return { pts, end: t, at(tt) { const i = clamp(Math.round(tt / dt), 0, pts.length - 1); return pts[i]; } };
  }
  const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a);
  // A seeded random, so "Roll again" makes a new run and replays stay the same.
  const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  // ── A safe math reader (for "Graph your own"): turns what a student types
  // into a tree and evaluates it — never eval(), never code.
  const FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp, floor: Math.floor, ceil: Math.ceil, round: Math.round };
  // Degrees (the Calculator's Graph mode can read sin, cos and tan in degrees).
  const D = Math.PI / 180, DEG_FUNCS = { sin: v => Math.sin(v * D), cos: v => Math.cos(v * D), tan: v => Math.tan(v * D), asin: v => Math.asin(v) / D, acos: v => Math.acos(v) / D, atan: v => Math.atan(v) / D };
  function parseMath(src, opts = {}) {
    const text = String(src || '').replace(/\s+/g, '').replace(/^y=/i, '').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/²/g, '^2').replace(/³/g, '^3').replace(/π/g, 'pi');
    if (!text) throw new Error('Type an equation, like y = 2x + 1');
    const toks = []; let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (/[0-9.]/.test(ch)) { let j = i; while (j < text.length && /[0-9.]/.test(text[j])) j++; const n = Number(text.slice(i, j)); if (!Number.isFinite(n)) throw new Error('That number looks off: ' + text.slice(i, j)); toks.push({ t: 'n', v: n }); i = j; }
      else if (/[a-z]/i.test(ch)) { let j = i; while (j < text.length && /[a-z]/i.test(text[j])) j++; const w = text.slice(i, j).toLowerCase();
        // A known function or constant, else single letters (so "ax" is a·x).
        let k = 0; while (k < w.length) { const f = Object.keys(FUNCS).concat(['pi']).sort((a, b) => b.length - a.length).find(fn => w.startsWith(fn, k)); if (f) { toks.push(f === 'pi' ? { t: 'n', v: Math.PI } : { t: 'f', v: f }); k += f.length; } else { toks.push(w[k] === 'e' ? { t: 'n', v: Math.E } : { t: 'v', v: w[k] }); k++; } }
        i = j; }
      else if ('+-*/^(),'.includes(ch)) { toks.push({ t: ch }); i++; }
      else throw new Error(`Knox can’t read “${ch}” — use numbers, x, letters, + − × ÷ ^ and ( )`);
    }
    // Implied multiplication: 2x, 3(x+1), x(x-1), (x+1)(x-1), 2sin(x).
    const out = [];
    toks.forEach((tk, k) => { const prev = out[out.length - 1]; if (prev && (prev.t === 'n' || prev.t === 'v' || prev.t === ')') && (tk.t === 'n' || tk.t === 'v' || tk.t === 'f' || tk.t === '(')) out.push({ t: '*' }); out.push(tk); });
    let p = 0; const peek = () => out[p], eat = t => { if (out[p]?.t !== t) throw new Error(t === ')' ? 'A “(” is missing its “)”' : 'Something is missing near the end'); p++; };
    const expr = () => { let n = term(); while (peek()?.t === '+' || peek()?.t === '-') { const op = out[p++].t, r = term(); n = { op, a: n, b: r }; } return n; };
    const term = () => { let n = unary(); while (peek()?.t === '*' || peek()?.t === '/') { const op = out[p++].t, r = unary(); n = { op, a: n, b: r }; } return n; };
    const unary = () => { if (peek()?.t === '-') { p++; return { op: 'neg', a: unary() }; } if (peek()?.t === '+') { p++; return unary(); } return power(); };
    const power = () => { const b = atom(); if (peek()?.t === '^') { p++; return { op: '^', a: b, b: unary() }; } return b; };
    const atom = () => {
      const tk = out[p++]; if (!tk) throw new Error('Something is missing near the end');
      if (tk.t === 'n') return { n: tk.v };
      if (tk.t === 'v') return { v: tk.v };
      if (tk.t === 'f') { if (peek()?.t !== '(') { const a = atom(); return { f: tk.v, a }; } p++; const a = expr(); eat(')'); return { f: tk.v, a }; }
      if (tk.t === '(') { const a = expr(); eat(')'); return a; }
      throw new Error('Knox can’t read that part: “' + (tk.t) + '”');
    };
    const tree = expr(); if (p < out.length) throw new Error('Knox couldn’t read the end of that equation');
    const vars = new Set(); (function walk(n) { if (!n) return; if (n.v) vars.add(n.v); walk(n.a); walk(n.b); })(tree);
    const fn = name => (opts.deg && DEG_FUNCS[name]) || FUNCS[name];
    const ev = (n, env) => n.n != null ? n.n : n.v ? (env[n.v] ?? 0) : n.f ? fn(n.f)(ev(n.a, env)) : n.op === 'neg' ? -ev(n.a, env)
      : n.op === '+' ? ev(n.a, env) + ev(n.b, env) : n.op === '-' ? ev(n.a, env) - ev(n.b, env) : n.op === '*' ? ev(n.a, env) * ev(n.b, env) : n.op === '/' ? ev(n.a, env) / ev(n.b, env) : Math.pow(ev(n.a, env), ev(n.b, env));
    return { vars, f: env => ev(tree, env) };
  }
  const LETTERS = 'abcdfghjkmnpqrstuvw'.split(''); // slider letters (x is the input; e is 2.718…)
  const text = (k, label, v, more = false) => ({ k, label, type: 'text', v, more });
  const range = (k, label, min, max, step, v, unit = '', more = false) => ({ k, label, type: 'range', min, max, step, v, unit, more });
  const toggle = (k, label, v = false, more = true) => ({ k, label, type: 'toggle', v, more });
  const select = (k, label, options, v, more = true) => ({ k, label, type: 'select', options, v, more });

  // ── The simulations ──────────────────────────────────────────────────────
  // group, icon (Knox icon), free (in the starter set), anim (has Play),
  // loop (repeats), params, presets, draw(g, s, c, t) → the readout.
  const T = {
    equation: {
      group: 'Math', icon: 'pencil', free: true, title: 'Graph your own', blurb: 'Type any equation — letters become sliders', anim: true, loop: true,
      params: [text('eq', 'Your equation (y = …)', 'y = a x^2 + b x + c'), text('eq2', 'A second equation (optional)', ''), text('eq3', 'A third equation (optional)', ''),
        ...LETTERS.map(L => ({ ...range('p_' + L, `Slider ${L}`, -10, 10, .1, L === 'a' ? 1 : L === 'c' ? -2 : 0), show: s => [s.eq, s.eq2, s.eq3].some(e => { try { return parseMath(e).vars.has(L); } catch (_) { return false; } }) })),
        range('xmax', 'How far x goes (±)', 1, 100, 1, 10, '', true), toggle('fity', 'Fit y to the graph', true), range('ymax', 'How far y goes (±) when not fitting', 1, 200, 1, 10, '', true),
        toggle('roots', 'Mark where it crosses the x-axis', true), toggle('meet', 'Mark where the two graphs meet', true), toggle('trace', 'A dot traces the graph when playing', true)],
      presets: [['Parabola', { eq: 'y = a x^2 + b x + c', p_a: 1, p_b: 0, p_c: -4 }], ['Wave', { eq: 'y = a sin(b x) + c', p_a: 3, p_b: 1, p_c: 0 }], ['Line vs curve', { eq: 'y = m x + b', eq2: 'y = x^2 - 3', p_m: 2, p_b: 1 }], ['Exponential', { eq: 'y = a * 2^(x/b)', p_a: 1, p_b: 1 }], ['Circle-ish', { eq: 'y = sqrt(r^2 - x^2)', eq2: 'y = -sqrt(r^2 - x^2)', p_r: 5 }]],
      duration: () => 6,
      draw(g, s, c, t) {
        const env = Object.fromEntries(LETTERS.map(L => [L, s['p_' + L]])), cols = [c.blue, c.red, c.purple];
        const fs = []; let err = '';
        for (const e of [s.eq, s.eq2, s.eq3]) { if (!String(e || '').trim()) continue; try { const m = parseMath(e); fs.push(x => m.f({ ...env, x })); } catch (ex) { err = err || ex.message; } }
        const X = s.xmax; let Y = s.ymax;
        if (s.fity && fs.length) {
          // Fit y to the interesting points — where the graphs turn, cross each other or
          // the axes — not to the far ends, which would squash the middle flat (x³ − 3x).
          const N = 400, xs = Array.from({ length: N + 1 }, (_, i) => -X + 2 * X * i / N), ys = fs.map(f => xs.map(x => f(x)));
          const keys = [], all = [];
          ys.forEach((row, j) => {
            const f0 = fs[j](0); if (Number.isFinite(f0)) keys.push(Math.abs(f0));
            row.forEach((y, i) => { if (!Number.isFinite(y)) return; all.push(Math.abs(y)); const a = row[i - 1], d = row[i + 1];
              if (i > 0 && i < N && Number.isFinite(a) && Number.isFinite(d) && ((y > a && y >= d) || (y < a && y <= d))) keys.push(Math.abs(y)); });
          });
          for (let j = 0; j < ys.length; j++) for (let k = j + 1; k < ys.length; k++) for (let i = 1; i <= N; i++) { const d0 = ys[j][i - 1] - ys[k][i - 1], d1 = ys[j][i] - ys[k][i]; if (Number.isFinite(d0) && Number.isFinite(d1) && d0 * d1 <= 0) keys.push(Math.abs(ys[j][i])); }
          if (all.length) {
            all.sort((p, q) => p - q);
            const full = all[all.length - 1] * 1.2, turnsOrMeets = keys.length > fs.length;
            Y = clamp(Math.min(full, turnsOrMeets ? Math.max(...keys) * 2.5 : all[Math.floor(all.length * .75)] * 1.2), 1, 1e6);
          }
        }
        const ch = chart(g, c, -X, X, -Y, Y); ch.axes('x', 'y');
        fs.forEach((f, i) => ch.plot(f, c.ghost ? c.light : cols[i]));
        if (err) return err;
        if (!fs.length) return 'Type an equation above, like y = 2x + 1 — every letter besides x becomes a slider.';
        const zeros = (f, from, to) => { const out = []; let px = from, py = f(px); for (let i = 1; i <= 800; i++) { const x = from + (to - from) * i / 800, y = f(x); if (Number.isFinite(py) && Number.isFinite(y) && (py === 0 || py * y < 0) && Math.abs(y - py) < Y) { let a = px, b = x; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; (f(a) * f(m) <= 0) ? b = m : a = m; } out.push((a + b) / 2); } px = x; py = y; } return out.slice(0, 6); };
        let out = '';
        if (s.roots) { const r = zeros(fs[0], -X, X); r.forEach(x => ch.dot(x, 0, c.green, 6)); out += r.length ? `Crosses the x-axis at x = ${r.map(v => fmt(v)).join(', ')}` : 'Doesn’t cross the x-axis here'; }
        if (fs[1] && s.meet) {
          // Every pair of graphs: where each two meet (three equations → up to three pairs).
          const pts = [];
          for (let j = 0; j < fs.length; j++) for (let k = j + 1; k < fs.length; k++) zeros(x => fs[j](x) - fs[k](x), -X, X).forEach(x => pts.push([x, fs[j](x)]));
          pts.forEach(([x, y]) => ch.dot(x, y, c.orange, 8));
          out += (out ? ' · ' : '') + (pts.length ? `The graphs meet at ${pts.slice(0, 6).map(([x, y]) => `(${fmt(x)}, ${fmt(y)})`).join(', ')}${pts.length > 6 ? ' …' : ''}` : fs.length > 2 ? 'The graphs don’t meet here' : 'The two graphs don’t meet here');
        }
        if (s.trace && t != null) { const x = -X + 2 * X * (t / 6); ch.dot(x, fs[0](x), c.orange, 7); out += ` · tracing x = ${fmt(x, 1)}, y = ${fmt(fs[0](x))}`; }
        const used = LETTERS.filter(L => [s.eq, s.eq2, s.eq3].some(e => { try { return parseMath(e).vars.has(L); } catch (_) { return false; } }));
        return (used.length ? used.map(L => `${L} = ${fmt(s['p_' + L])}`).join(', ') + ' · ' : '') + out;
      },
    },
    line: {
      group: 'Math', icon: 'chart', free: true, title: 'Lines', blurb: 'Slope and the y-intercept',
      params: [range('m', 'Slope (m)', -10, 10, .5, 2), range('b', 'Y-intercept (b)', -20, 20, 1, 1),
        toggle('tri', 'Show the slope triangle', true), toggle('second', 'Add a second line'), range('m2', 'Second slope', -10, 10, .5, -1, '', true), range('b2', 'Second intercept', -20, 20, 1, 5, '', true),
        range('zoom', 'Zoom (how far the axes go)', 5, 50, 5, 10, '', true)],
      presets: [['Steep', { m: 4, b: 0 }], ['Flat', { m: 0, b: 3 }], ['Going down', { m: -2, b: 6 }], ['Two lines crossing', { m: 1, b: -2, second: 1, m2: -1, b2: 4 }]],
      draw(g, s, c) {
        const Z = s.zoom, ch = chart(g, c, -Z, Z, -Z, Z); ch.axes('x', 'y');
        ch.plot(x => s.m * x + s.b, c.ghost ? c.light : c.blue);
        if (s.tri && !c.ghost && Math.abs(s.m) > 1e-9) { g.save(); g.setLineDash([6, 5]); g.strokeStyle = c.orange; g.lineWidth = 2.5; const xA = 1, xB = 2; g.beginPath(); g.moveTo(ch.X(xA), ch.Y(s.m * xA + s.b)); g.lineTo(ch.X(xB), ch.Y(s.m * xA + s.b)); g.lineTo(ch.X(xB), ch.Y(s.m * xB + s.b)); g.stroke(); g.restore(); label(g, c, 'run 1', ch.X(1.5), ch.Y(s.m + s.b) + (s.m > 0 ? 12 : -12), c.orange); label(g, c, `rise ${fmt(s.m)}`, ch.X(2) + 30, ch.Y(s.m * 1.5 + s.b), c.orange); }
        ch.dot(0, s.b, c.orange);
        let out = `y = ${fmt(s.m)}x ${s.b < 0 ? '−' : '+'} ${fmt(Math.abs(s.b))} · crosses the y-axis at ${fmt(s.b)}${s.m ? ` and the x-axis at ${fmt(-s.b / s.m)}` : ' (flat: it never crosses the x-axis unless b is 0)'}`;
        if (s.second) {
          ch.plot(x => s.m2 * x + s.b2, c.red);
          if (s.m !== s.m2) { const x = (s.b2 - s.b) / (s.m - s.m2), y = s.m * x + s.b; ch.dot(x, y, c.green, 8); out += ` · the lines cross at (${fmt(x)}, ${fmt(y)})`; }
          else out += s.b === s.b2 ? ' · same line twice!' : ' · same slope, so they never cross (parallel)';
        }
        return out;
      },
    },
    parabola: {
      group: 'Math', icon: 'math', free: true, title: 'Parabolas', blurb: 'Vertex, roots and the axis',
      params: [range('a', 'a (opens up or down)', -5, 5, .25, 1), range('b', 'b', -20, 20, 1, 0), range('c', 'c', -20, 20, 1, -4),
        toggle('vertex', 'Show the vertex', true), toggle('roots', 'Show the x-intercepts', true), toggle('axis', 'Show the axis of symmetry', true), range('zoom', 'Zoom', 5, 50, 5, 10, '', true)],
      presets: [['Two roots', { a: 1, b: 0, c: -4 }], ['One root', { a: 1, b: -4, c: 4 }], ['No roots', { a: 1, b: 0, c: 3 }], ['Upside down', { a: -1, b: 2, c: 3 }]],
      draw(g, s, c) {
        const Z = s.zoom, ch = chart(g, c, -Z, Z, -Z, Z); ch.axes('x', 'y');
        ch.plot(x => s.a * x * x + s.b * x + s.c, c.ghost ? c.light : c.purple);
        if (!s.a) return 'a = 0 makes it a straight line, not a parabola. Move a away from 0.';
        const vx = -s.b / (2 * s.a), vy = s.a * vx * vx + s.b * vx + s.c, disc = s.b * s.b - 4 * s.a * s.c;
        if (s.axis && !c.ghost) { g.save(); g.setLineDash([5, 5]); g.strokeStyle = c.light; g.lineWidth = 2; g.beginPath(); g.moveTo(ch.X(vx), ch.T); g.lineTo(ch.X(vx), ch.B); g.stroke(); g.restore(); }
        if (s.vertex) ch.dot(vx, vy, c.orange, 8);
        const roots = disc < 0 ? [] : disc === 0 ? [vx] : [(-s.b - Math.sqrt(disc)) / (2 * s.a), (-s.b + Math.sqrt(disc)) / (2 * s.a)];
        if (s.roots) roots.forEach(r => ch.dot(r, 0, c.green, 7));
        return `Vertex (${fmt(vx)}, ${fmt(vy)}) · opens ${s.a > 0 ? 'up' : 'down'} · discriminant b² − 4ac = ${fmt(disc)} → ${roots.length === 0 ? 'no x-intercepts' : roots.length === 1 ? `one x-intercept at ${fmt(roots[0])}` : `x-intercepts at ${fmt(roots[0])} and ${fmt(roots[1])}`}`;
      },
    },
    sine: {
      group: 'Math', icon: 'spark', title: 'Waves (sine)', blurb: 'Amplitude, period and phase', anim: true, loop: true,
      params: [range('amp', 'Amplitude (A)', 0, 10, .5, 3), range('freq', 'Frequency (B)', .1, 5, .1, 1), range('phase', 'Phase shift (C, degrees)', -180, 180, 5, 0), range('shift', 'Up/down shift (D)', -10, 10, .5, 0),
        toggle('cosine', 'Compare with cosine'), toggle('rider', 'A dot rides the wave', true)],
      presets: [['Tall wave', { amp: 8, freq: 1 }], ['Fast wave', { amp: 3, freq: 3 }], ['Shifted', { amp: 3, freq: 1, phase: 90, shift: 2 }]],
      duration: () => 6,
      draw(g, s, c, t) {
        const top = Math.max(2, s.amp + Math.abs(s.shift)) * 1.25, ch = chart(g, c, -2 * Math.PI, 2 * Math.PI, -top, top); ch.axes('x (radians)', 'y');
        const f = x => s.amp * Math.sin(s.freq * x + s.phase * Math.PI / 180) + s.shift;
        ch.plot(f, c.ghost ? c.light : c.blue);
        if (s.cosine) ch.plot(x => s.amp * Math.cos(s.freq * x + s.phase * Math.PI / 180) + s.shift, c.red, 2);
        if (s.rider && t != null) { const x = -2 * Math.PI + (t / 6) * 4 * Math.PI; ch.dot(x, f(x), c.orange, 8); }
        const period = 2 * Math.PI / s.freq;
        return `y = ${fmt(s.amp)} sin(${fmt(s.freq)}x ${s.phase < 0 ? '−' : '+'} ${fmt(Math.abs(s.phase))}°) ${s.shift < 0 ? '−' : '+'} ${fmt(Math.abs(s.shift))} · amplitude ${fmt(s.amp)} · period ${fmt(period)} (${fmt(360 / s.freq)}°) · goes from ${fmt(s.shift - s.amp)} to ${fmt(s.shift + s.amp)}`;
      },
    },
    exponential: {
      group: 'Math', icon: 'rocket', title: 'Growth & decay', blurb: 'Exponential vs straight-line', anim: true,
      params: [range('start', 'Starting amount', 1, 10000, 1, 100), range('rate', 'Change each step (%)', -50, 100, 1, 10), range('steps', 'Number of steps', 1, 60, 1, 20),
        toggle('linear', 'Compare with straight-line growth', true), toggle('points', 'Show each step', true)],
      presets: [['Doubling', { start: 1, rate: 100, steps: 10 }], ['Bacteria', { start: 50, rate: 30, steps: 24 }], ['Half-life', { start: 1000, rate: -50, steps: 10 }]],
      duration: s => 3,
      draw(g, s, c, t) {
        const r = s.rate / 100, f = n => s.start * Math.pow(1 + r, n), lin = n => s.start + s.start * r * n;
        const show = t == null ? s.steps : clamp(t / 3, 0, 1) * s.steps;
        const ymax = Math.max(f(0), f(s.steps), s.linear ? lin(s.steps) : 0) * 1.1, ymin = Math.min(0, s.linear ? lin(s.steps) : 0);
        const pad = s.steps * .03, ch = chart(g, c, -pad, s.steps, ymin, ymax, 42, -pad); ch.axes('steps', 'amount'); // a little room so the first dot clears the amount labels
        if (s.linear) ch.plot(lin, c.green, 2, 0, show);
        ch.plot(f, c.ghost ? c.light : c.orange, 3, 0, show);
        if (s.points && !c.ghost) for (let n = 0; n <= Math.floor(show); n++) ch.dot(n, f(n), c.orange, 4);
        const twice = r > 0 ? Math.log(2) / Math.log(1 + r) : r < 0 ? Math.log(.5) / Math.log(1 + r) : Infinity;
        return `After ${s.steps} steps: ${fmt(f(s.steps), 1)} (started at ${fmt(s.start)}) · ${r > 0 ? `doubles about every ${fmt(twice, 1)} steps` : r < 0 ? `halves about every ${fmt(twice, 1)} steps` : 'no change'}${s.linear ? ` · straight-line growth would reach ${fmt(lin(s.steps), 1)}` : ''}`;
      },
    },
    triangle: {
      group: 'Math', icon: 'triangle', title: 'Right triangles', blurb: 'The Pythagorean theorem: ladders, ramps and missing sides',
      params: [select('find', 'Find', [['c', 'The long side (c)'], ['b', 'The height (b)'], ['a', 'The bottom (a)']], 'c', false),
        { ...range('a', 'Leg a (along the bottom)', .5, 50, .5, 5), show: s => s.find !== 'a' },
        { ...range('b', 'Leg b (going up)', .5, 50, .5, 12), show: s => s.find !== 'b' },
        { ...range('c', 'Long side c (hypotenuse)', .5, 80, .5, 13), show: s => s.find !== 'c' },
        select('scene', 'Picture', [['triangle', 'A triangle'], ['ladder', 'A ladder on a wall'], ['ramp', 'A ramp']], 'triangle', false),
        select('unit', 'Units', [['', 'No units'], ['ft', 'Feet (ft)'], ['m', 'Meters (m)'], ['in', 'Inches (in)'], ['cm', 'Centimeters (cm)'], ['mi', 'Miles (mi)'], ['km', 'Kilometers (km)']], '', false),
        toggle('squares', 'Show the squares on each side (a² + b² = c²)'), toggle('angles', 'Show the angles')],
      presets: [['Ladder: 13 ft long, 5 ft out', { find: 'b', a: 5, c: 13, scene: 'ladder', unit: 'ft' }], ['Ladder: 25 ft long, 24 ft up', { find: 'a', b: 24, c: 25, scene: 'ladder', unit: 'ft' }], ['3, 4, 5', { find: 'c', a: 3, b: 4, scene: 'triangle', unit: '' }], ['Ramp: 12 ft along, 5 ft up', { find: 'c', a: 12, b: 5, scene: 'ramp', unit: 'ft' }], ['Walk 6 km east, 8 km north', { find: 'c', a: 6, b: 8, scene: 'triangle', unit: 'km' }]],
      // The three sides: a and b are the legs, C the long side. null when c isn't longer than a.
      solve(s) {
        if (s.find === 'b') return s.c > s.a ? { A: s.a, B: Math.sqrt(s.c * s.c - s.a * s.a), C: s.c } : null;
        if (s.find === 'a') return s.c > s.b ? { A: Math.sqrt(s.c * s.c - s.b * s.b), B: s.b, C: s.c } : null;
        return { A: s.a, B: s.b, C: Math.hypot(s.a, s.b) };
      },
      draw(g, s, c) {
        if (c.ghost) return '';
        const u = s.unit ? ' ' + s.unit : '', t = this.solve(s);
        const leg = s.find === 'a' ? 'b' : 'a';
        if (!t) { label(g, c, `The long side has to be longer than leg ${leg}`, c.w / 2, c.h / 2, c.red, 'center', 15); return `The long side (c) has to be longer than leg ${leg} — make c bigger or ${leg} smaller.`; }
        const { A, B, C } = t, findB = s.find === 'b', findA = s.find === 'a', exact = v => Math.abs(v - Math.round(v * 100) / 100) < 1e-9;
        // World: right angle R at (0,0), foot F at (−A,0), top P at (0,B). The c square sits outside the long side.
        const nx = -B, ny = A, sqA = [[-A, 0], [0, 0], [0, -A], [-A, -A]], sqB = [[0, 0], [0, B], [B, B], [B, 0]], sqC = [[-A, 0], [0, B], [nx, B + ny], [-A + nx, ny]];
        const pts = [[-A, 0], [0, 0], [0, B]];
        if (s.squares) pts.push(...sqA, ...sqB, ...sqC);
        if (s.scene !== 'triangle') pts.push([-A * 1.18, 0], [Math.max(A, B) * .12, 0], [0, B * 1.1]);
        const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        const pad = 36, k = Math.min((c.w - 2 * pad) / (x1 - x0 || 1), (c.h - 2 * pad) / (y1 - y0 || 1));
        const ox = (c.w - (x1 - x0) * k) / 2, oy = (c.h - (y1 - y0) * k) / 2;
        const X = x => ox + (x - x0) * k, Y = y => c.h - oy - (y - y0) * k;
        const path = (poly, fill, stroke, lw = 2.5) => { g.beginPath(); poly.forEach(([x, y], i) => i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); } };
        // A grid of whole units (or a nice step), lined up with the corner.
        if (s.grid && Number.isFinite(k) && k > 0) { const step = [.5, 1, 2, 5, 10, 20, 50, 100].find(v => v * k >= 18) || 100, sp = step * k; g.save(); g.strokeStyle = c.grid; g.lineWidth = 1; g.beginPath(); for (let x = X(0) % sp; x < c.w; x += sp) { g.moveTo(x, 0); g.lineTo(x, c.h); } for (let y = Y(0) % sp; y < c.h; y += sp) { g.moveTo(0, y); g.lineTo(c.w, y); } g.stroke(); g.restore(); }
        g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
        if (s.squares) { g.globalAlpha = .16; path(sqA, c.blue); path(sqB, c.red); path(sqC, c.orange); g.globalAlpha = 1; path(sqA, null, c.blue, 2); path(sqB, null, c.red, 2); path(sqC, null, c.orange, 2); }
        const ground = () => { g.fillStyle = c.ground; g.fillRect(0, Y(0), c.w, c.h - Y(0)); g.strokeStyle = c.axis; g.lineWidth = 2; g.beginPath(); g.moveTo(0, Y(0)); g.lineTo(c.w, Y(0)); g.stroke(); };
        if (s.scene === 'ramp') ground();
        const dark = document.documentElement.getAttribute('data-theme') === 'dark';
        if (s.scene === 'ladder') {
          const ww = Math.max(12, Math.min(26, k * .8));
          if (s.squares) path([[-A, 0], [0, 0], [0, B]], null, c.light, 1.5);
          const fx = X(-A), fy = Y(0), px = X(0), py = Y(B), L = Math.hypot(px - fx, py - fy), ux = (px - fx) / L, uy = (py - fy) / L, off = 6;
          g.strokeStyle = '#A0622D'; g.lineWidth = 4;
          for (const side of [-1, 1]) { g.beginPath(); g.moveTo(fx - uy * off * side, fy + ux * off * side); g.lineTo(px - uy * off * side, py + ux * off * side); g.stroke(); }
          const rungs = clamp(Math.round(L / 20), 3, 40); g.lineWidth = 3;
          for (let i = 1; i < rungs; i++) { const qx = fx + ux * L * i / rungs, qy = fy + uy * L * i / rungs; g.beginPath(); g.moveTo(qx - uy * off, qy + ux * off); g.lineTo(qx + uy * off, qy - ux * off); g.stroke(); }
          // The ground and wall go on top, so the ladder leans on the wall instead of poking into it.
          ground(); g.fillStyle = dark ? '#4B5563' : '#D3D7DE'; g.fillRect(X(0), Y(B * 1.1), ww, Y(0) - Y(B * 1.1)); g.strokeStyle = dark ? '#6B7280' : '#AEB4BE'; g.lineWidth = 2; g.strokeRect(X(0), Y(B * 1.1), ww, Y(0) - Y(B * 1.1));
        } else if (s.scene === 'ramp') {
          path([[-A, 0], [0, 0], [0, B]], c.cliff, c.axis, 2.5);
          const m = .55, cx = X(-A + A * m), cy = Y(B * m), ang = Math.atan2(B, A), bs = clamp(k * Math.min(A, B) * .18, 12, 34);
          g.save(); g.translate(cx, cy); g.rotate(-ang); g.fillStyle = c.orange; g.strokeStyle = '#B84A00'; g.lineWidth = 2; g.fillRect(-bs / 2, -bs, bs, bs); g.strokeRect(-bs / 2, -bs, bs, bs); g.restore();
        } else path([[-A, 0], [0, 0], [0, B]], s.squares ? null : 'rgba(255,107,0,.14)', c.text, 3);
        // The right-angle box.
        const q = Math.min(14, A * k * .3, B * k * .3); g.strokeStyle = c.text; g.lineWidth = 2; g.beginPath(); g.moveTo(X(0) - q, Y(0)); g.lineTo(X(0) - q, Y(0) - q); g.lineTo(X(0), Y(0) - q); g.stroke();
        // The angles at the two sharp corners.
        const th = Math.atan2(B, A), deg = th * 180 / Math.PI;
        if (s.angles) {
          g.strokeStyle = c.purple; g.lineWidth = 2.5; const r = clamp(Math.min(A, C) * k * .22, 14, 34);
          // Each label sits on the angle's middle line, farther out when the angle is narrow.
          const mark = (vx, vy, a1, a2, txt) => { g.beginPath(); g.arc(vx, vy, r, a1, a2); g.stroke(); const mid = (a1 + a2) / 2, d = clamp(17 / Math.tan(Math.abs(a2 - a1) / 2), r + 12, r + 70); label(g, c, txt, vx + d * Math.cos(mid), vy + d * Math.sin(mid), c.purple); };
          mark(X(-A), Y(0), -th, 0, fmt(deg, 1) + '°');
          mark(X(0), Y(B), Math.PI / 2, Math.PI - th, fmt(90 - deg, 1) + '°');
        }
        g.restore();
        // Side labels: the side you're finding is orange.
        const side = (txt, x, y, found, align = 'center') => label(g, c, txt, x, y, found ? c.orange : c.text, align, found ? 15 : 13);
        if (s.squares) {
          side(`a² = ${fmt(A * A)}`, X(-A / 2), Y(-A / 2), findA); side(`b² = ${fmt(B * B)}`, X(B / 2), Y(B / 2), findB); side(`c² = ${fmt(C * C)}`, X(-A / 2 + nx / 2), Y(B / 2 + ny / 2), !findB && !findA);
        } else {
          side(`a = ${fmt(A)}${u}`, X(-A / 2), Y(0) + 16, findA);
          side(`b = ${fmt(B)}${u}`, X(0) + (s.scene === 'ladder' ? Math.max(12, Math.min(26, k * .8)) + 8 : 10), Y(B / 2), findB, 'left');
          const L = Math.hypot(A, B), mx = X(-A / 2) + (-B / L) * 18, my = Y(B / 2) - (A / L) * 18;
          side(`c = ${fmt(C)}${u}`, mx, my, !findB && !findA, 'right');
        }
        const r2 = v => fmt(v, 2);
        const math = findB
          ? `b² = c² − a² = ${r2(C)}² − ${r2(A)}² = ${r2(C * C)} − ${r2(A * A)} = ${r2(B * B)}, so b = √${r2(B * B)} ${exact(B) ? '=' : '≈'} ${r2(B)}${u}`
          : findA ? `a² = c² − b² = ${r2(C)}² − ${r2(B)}² = ${r2(C * C)} − ${r2(B * B)} = ${r2(A * A)}, so a = √${r2(A * A)} ${exact(A) ? '=' : '≈'} ${r2(A)}${u}`
          : `a² + b² = c²: ${r2(A)}² + ${r2(B)}² = ${r2(A * A)} + ${r2(B * B)} = ${r2(C * C)}, so c = √${r2(C * C)} ${exact(C) ? '=' : '≈'} ${r2(C)}${u}`;
        const lead = s.scene === 'ladder' ? (findB ? `The ladder reaches ${r2(B)}${u} up the wall. ` : findA ? `The foot of the ladder is ${r2(A)}${u} from the wall. ` : `The ladder has to be ${r2(C)}${u} long. `)
          : s.scene === 'ramp' ? (findB ? `The ramp rises ${r2(B)}${u}. ` : findA ? `The ramp runs ${r2(A)}${u} along the ground. ` : `The ramp is ${r2(C)}${u} long. `) : '';
        const whole = [A, B, C].every(v => Math.abs(v - Math.round(v)) < 1e-9) ? ` · ${[A, B].sort((x, y) => x - y).map(v => fmt(v)).join(', ')}, ${fmt(C)} is a Pythagorean triple — all whole numbers` : '';
        return lead + math + whole + (s.angles ? ` · angles ${fmt(deg, 1)}°, ${fmt(90 - deg, 1)}° and 90°` : '');
      },
    },
    fraction: {
      group: 'Math', icon: 'calc', free: true, title: 'Fractions', blurb: 'Pictures, decimals and percents',
      params: [range('n', 'Top (numerator)', 0, 24, 1, 3), range('d', 'Bottom (denominator)', 1, 24, 1, 4),
        select('shape', 'Draw it as', [['pie', 'A pie'], ['bar', 'A bar']], 'pie'), toggle('compare', 'Compare with a second fraction'), range('n2', 'Second top', 0, 24, 1, 2, '', true), range('d2', 'Second bottom', 1, 24, 1, 3, '', true)],
      presets: [['One half', { n: 1, d: 2 }], ['Three quarters', { n: 3, d: 4 }], ['More than 1', { n: 7, d: 4 }], ['Which is bigger?', { n: 2, d: 3, compare: 1, n2: 3, d2: 5 }]],
      draw(g, s, c) {
        if (c.ghost) return '';
        const one = (n, d, cx, cy, size, col) => {
          const wholes = Math.max(1, Math.ceil(n / d));
          for (let w = 0; w < Math.min(wholes, 3); w++) {
            const filled = clamp(n - w * d, 0, d), ox = cx + (w - (Math.min(wholes, 3) - 1) / 2) * (size * 2.3);
            if (s.shape === 'bar') {
              const W = size * 2, H = size * .7, x = ox - W / 2, y = cy - H / 2;
              for (let i = 0; i < d; i++) { g.fillStyle = i < filled ? col : c.surface; g.strokeStyle = c.axis; g.lineWidth = 2; g.fillRect(x + i * W / d, y, W / d, H); g.strokeRect(x + i * W / d, y, W / d, H); }
            } else {
              for (let i = 0; i < d; i++) { const a0 = -Math.PI / 2 + i * 2 * Math.PI / d, a1 = a0 + 2 * Math.PI / d; g.beginPath(); g.moveTo(ox, cy); g.arc(ox, cy, size, a0, a1); g.closePath(); g.fillStyle = i < filled ? col : c.surface; g.fill(); g.strokeStyle = c.axis; g.lineWidth = 2; g.stroke(); }
            }
          }
        };
        const size = Math.min(c.h * .3, c.w * (s.compare ? .1 : .16));
        if (s.compare) { one(s.n, s.d, c.w * .28, c.h * .5, size, c.orange); one(s.n2, s.d2, c.w * .72, c.h * .5, size, c.blue); label(g, c, `${s.n}/${s.d}`, c.w * .28, c.h - 18, c.orange, 'center', 16); label(g, c, `${s.n2}/${s.d2}`, c.w * .72, c.h - 18, c.blue, 'center', 16); }
        else { one(s.n, s.d, c.w / 2, c.h * .47, size, c.orange); label(g, c, `${s.n}/${s.d}`, c.w / 2, c.h - 18, c.orange, 'center', 16); }
        const k = gcd(s.n, s.d) || 1, simple = k > 1 ? ` = ${s.n / k}/${s.d / k}` : '';
        let out = `${s.n}/${s.d}${simple} = ${fmt(s.n / s.d, 3)} = ${fmt(s.n / s.d * 100, 1)}%${s.n > s.d ? ` = ${Math.floor(s.n / s.d)} and ${s.n % s.d}/${s.d}` : ''}`;
        if (s.compare) { const a = s.n / s.d, b = s.n2 / s.d2; out += ` · ${s.n}/${s.d} ${a > b ? '>' : a < b ? '<' : '='} ${s.n2}/${s.d2} (${fmt(b * 100, 1)}%)`; }
        return out;
      },
    },
    unitcircle: {
      group: 'Math', icon: 'globe', title: 'Unit circle', blurb: 'Sine, cosine and tangent', anim: true, loop: true,
      params: [range('angle', 'Angle (degrees)', 0, 360, 1, 30), toggle('spin', 'Spin around when playing', true), toggle('tan', 'Show tangent')],
      presets: [['30°', { angle: 30 }], ['45°', { angle: 45 }], ['60°', { angle: 60 }], ['135°', { angle: 135 }], ['270°', { angle: 270 }]],
      duration: () => 8,
      draw(g, s, c, t) {
        const deg = s.spin && t != null ? (s.angle + t / 8 * 360) % 360 : s.angle, a = deg * Math.PI / 180;
        const R = Math.min(c.w, c.h) * .36, cx = c.w / 2, cy = c.h / 2;
        if (!c.ghost) { g.save(); g.strokeStyle = c.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - R * 1.3, cy); g.lineTo(cx + R * 1.3, cy); g.moveTo(cx, cy - R * 1.3); g.lineTo(cx, cy + R * 1.3); g.stroke(); g.strokeStyle = c.axis; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke(); g.restore(); }
        const px = cx + R * Math.cos(a), py = cy - R * Math.sin(a);
        g.save(); g.strokeStyle = c.ghost ? c.light : c.text; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(px, py); g.stroke();
        g.strokeStyle = c.blue; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(px, cy); g.stroke();
        g.strokeStyle = c.red; g.beginPath(); g.moveTo(px, cy); g.lineTo(px, py); g.stroke();
        g.strokeStyle = c.orange; g.lineWidth = 2.5; g.beginPath(); g.arc(cx, cy, R * .22, 0, -a, true); g.stroke();
        if (s.tan && Math.abs(Math.cos(a)) > .05) { g.strokeStyle = c.purple; g.lineWidth = 3; const ty = cy - R * Math.tan(a); g.beginPath(); g.moveTo(cx + R, cy); g.lineTo(cx + R, clamp(ty, 0, c.h)); g.stroke(); }
        g.restore(); ball(g, px, py, c.orange, '#FFFFFF', 8);
        label(g, c, `cos ${fmt(Math.cos(a))}`, (cx + px) / 2, cy + (Math.sin(a) >= 0 ? 16 : -16), c.blue);
        label(g, c, `sin ${fmt(Math.sin(a))}`, px + (Math.cos(a) >= 0 ? 34 : -34), (cy + py) / 2, c.red);
        const tn = Math.abs(Math.cos(a)) < 1e-9 ? 'undefined' : fmt(Math.tan(a));
        return `${fmt(deg, 0)}° = ${fmt(a, 3)} radians · cos = ${fmt(Math.cos(a), 3)} (blue) · sin = ${fmt(Math.sin(a), 3)} (red) · tan = ${tn}`;
      },
    },
    projectile: {
      group: 'Physics', icon: 'target', free: true, title: 'Launch something', blurb: 'Angle, speed, gravity and air', anim: true,
      params: [range('speed', 'Launch speed', 1, 80, 1, 20, 'm/s'), range('angle', 'Angle', 0, 90, 1, 45, '°'),
        range('height', 'Launch height (a cliff)', 0, 200, 1, 0, 'm', true), select('planet', 'Gravity', planetOpts, 'earth'), toggle('drag', 'Air resistance'), select('item', 'What is launched', itemOpts, 'soccer'),
        toggle('trail', 'Show the whole path', true), toggle('vectors', 'Show speed arrows'), toggle('peak', 'Mark the highest point', true)],
      presets: [['Best angle (45°)', { speed: 20, angle: 45 }], ['Off a cliff', { speed: 15, angle: 20, height: 40 }], ['On the Moon', { speed: 20, angle: 45, planet: 'moon' }], ['Cannon with air', { speed: 60, angle: 35, drag: 1, item: 'cannonball' }]],
      model(s) {
        const gr = PLANETS[s.planet]?.[0] || 9.81, k = s.drag ? .02 : 0, a = s.angle * Math.PI / 180;
        return integrate({ x: 0, y: s.height, vx: s.speed * Math.cos(a), vy: s.speed * Math.sin(a) }, (p, dt) => {
          const v = Math.hypot(p.vx, p.vy), ax = -k * v * p.vx, ay = -gr - k * v * p.vy;
          return { x: p.x + p.vx * dt + ax * dt * dt / 2, y: p.y + p.vy * dt + ay * dt * dt / 2, vx: p.vx + ax * dt, vy: p.vy + ay * dt }; // exact for a steady pull
        }, 600, 1 / 240, p => p.y < 0, p => p.y);
      },
      duration(s) { return this.model(s).end; },
      draw(g, s, c, t) {
        const m = this.model(s), pts = m.pts, maxX = Math.max(...pts.map(p => p.x), 1), maxY = Math.max(...pts.map(p => p.y), 1);
        const sc = Math.min((c.w - 70) / maxX, (c.h - 60) / maxY), X = x => 40 + x * sc, Y = y => c.h - 28 - y * sc;
        if (!c.ghost) {
          g.fillStyle = c.ground; g.fillRect(0, Y(0), c.w, c.h - Y(0));
          if (s.height > 0) { g.fillStyle = c.cliff; g.fillRect(0, Y(s.height), X(0), Y(0) - Y(s.height)); }
          if (c.s.grid !== false) { g.save(); g.strokeStyle = c.grid; g.lineWidth = 1; const step = labelStep(Math.abs(X(1) - X(0)), 46); for (let x = 0; x <= maxX + 1e-9; x += step) { g.beginPath(); g.moveTo(X(x), Y(0)); g.lineTo(X(x), 8); g.stroke(); label(g, c, fmt(x, step < 1 ? 1 : 0) + ' m', X(x), Y(0) + 12, c.light, 'center', 10); } g.restore(); }
        }
        const now = t == null ? m.end : Math.min(t, m.end), p = m.at(now);
        g.save(); g.strokeStyle = c.ghost ? c.light : c.orange; g.lineWidth = 2.5; g.setLineDash(s.trail ? [] : [2, 6]); g.beginPath();
        for (const q of pts) { if (!s.trail && q.t > now) break; q === pts[0] ? g.moveTo(X(q.x), Y(q.y)) : g.lineTo(X(q.x), Y(q.y)); }
        g.stroke(); g.restore();
        const peak = pts.reduce((a, b) => b.y > a.y ? b : a, pts[0]);
        if (s.peak && !c.ghost) { ball(g, X(peak.x), Y(peak.y), c.green, '#FFFFFF', 5); label(g, c, `top ${fmt(peak.y, 1)} m`, X(peak.x), Y(peak.y) - 14, c.green); }
        const it = ITEMS[s.item] || ITEMS.soccer;
        if (s.vectors && !c.ghost) { arrow(g, X(p.x), Y(p.y), X(p.x) + p.vx * 2.2, Y(p.y), c.blue); arrow(g, X(p.x), Y(p.y), X(p.x), Y(p.y) - p.vy * 2.2, c.red); }
        ball(g, X(p.x), Y(Math.max(0, p.y)), c.ghost ? c.light : it[1], it[2], it[3]);
        const land = pts[pts.length - 1], vLand = Math.hypot(land.vx, land.vy);
        return `${it[0]} on ${PLANETS[s.planet]?.[1] || 'Earth'}: flies ${fmt(m.end, 2)} s, lands ${fmt(land.x, 1)} m away, highest point ${fmt(peak.y, 1)} m, hits the ground at ${fmt(vLand, 1)} m/s${s.drag ? ' (air slows it down)' : ''}${t != null && now < m.end ? ` · now: ${fmt(now, 1)} s` : ''}`;
      },
    },
    freefall: {
      group: 'Physics', icon: 'apple', title: 'Drop it', blurb: 'Free fall, gravity and air', anim: true,
      params: [range('height', 'Drop height', 1, 500, 1, 50, 'm'), select('planet', 'Gravity', planetOpts, 'earth'), toggle('drag', 'Air resistance', true), select('item', 'What is dropped', Object.entries(DROPS).map(([k, v]) => [k, v[0]]), 'ball'), toggle('graph', 'Graph the speed', true)],
      presets: [['Feather vs air', { item: 'feather', drag: 1, height: 10 }], ['Feather on the Moon (no air)', { item: 'feather', drag: 0, planet: 'moon', height: 10 }], ['Skydiver', { item: 'skydiver', drag: 1, height: 500 }]],
      model(s) {
        const gr = PLANETS[s.planet]?.[0] || 9.81, k = s.drag ? (DROPS[s.item] || DROPS.ball)[1] : 0;
        return integrate({ y: s.height, v: 0 }, (p, dt) => ({ y: p.y - p.v * dt, v: p.v + (gr - k * p.v * p.v) * dt }), 400, 1 / 240, p => p.y <= 0);
      },
      duration(s) { return this.model(s).end; },
      draw(g, s, c, t) {
        const m = this.model(s), now = t == null ? m.end : Math.min(t, m.end), p = m.at(now), it = DROPS[s.item] || DROPS.ball;
        const top = 24, bot = c.h - 30, Y = y => bot - y / s.height * (bot - top), tx = s.graph ? c.w * .28 : c.w / 2;
        if (!c.ghost) { g.fillStyle = c.ground; g.fillRect(0, bot, c.w, c.h - bot); g.fillStyle = c.cliff; g.fillRect(tx - 60, top - 6, 46, bot - top + 6); label(g, c, `${fmt(s.height, 0)} m`, tx - 37, top - 14, c.text); }
        ball(g, tx, Y(Math.max(0, p.y)), c.ghost ? c.light : it[2], '#5A5A5A', 10);
        if (s.graph && !c.ghost) {
          const vmax = Math.max(...m.pts.map(q => q.v), 1), gx = c.w * .48, gw = c.w * .48, gy = 24, gh = c.h - 60;
          g.save(); g.strokeStyle = c.axis; g.lineWidth = 2; g.strokeRect(gx, gy, gw, gh); g.strokeStyle = c.orange; g.lineWidth = 3; g.beginPath();
          for (const q of m.pts) { if (q.t > now) break; const x = gx + q.t / m.end * gw, y = gy + gh - q.v / vmax * gh; q === m.pts[0] ? g.moveTo(x, y) : g.lineTo(x, y); }
          g.stroke(); g.restore(); label(g, c, 'speed', gx + 4, gy + 10, c.text, 'left'); label(g, c, 'time →', gx + gw - 4, gy + gh + 12, c.light, 'right');
        }
        const vEnd = m.pts[m.pts.length - 1].v, gr = PLANETS[s.planet]?.[0] || 9.81, term = s.drag ? Math.sqrt(gr / it[1]) : Infinity;
        return `${it[0]} from ${fmt(s.height, 0)} m on ${PLANETS[s.planet]?.[1]}: lands in ${fmt(m.end, 2)} s at ${fmt(vEnd, 1)} m/s (${fmt(vEnd * 3.6, 0)} km/h)${s.drag ? ` · top speed with air ≈ ${fmt(term, 1)} m/s` : ' · no air, so everything falls the same'}${t != null && now < m.end ? ` · now ${fmt(p.v, 1)} m/s` : ''}`;
      },
    },
    pendulum: {
      group: 'Physics', icon: 'clock', title: 'Pendulum', blurb: 'Length, gravity and the swing', anim: true, loop: true,
      params: [range('length', 'String length', .1, 20, .1, 2, 'm'), range('angle', 'Start angle', 1, 80, 1, 30, '°'), select('planet', 'Gravity', planetOpts, 'earth'), range('damping', 'Friction (slows it down)', 0, 1, .05, 0, '', true), toggle('trace', 'Show the swing path', true)],
      presets: [['Grandfather clock', { length: 1, angle: 10 }], ['Long swing', { length: 10, angle: 30 }], ['On Jupiter', { length: 2, planet: 'jupiter' }]],
      model(s) { const gr = PLANETS[s.planet]?.[0] || 9.81; return integrate({ th: s.angle * Math.PI / 180, w: 0 }, (p, dt) => { const w = p.w + (-(gr / s.length) * Math.sin(p.th) - s.damping * p.w) * dt; return { th: p.th + w * dt, w }; }, 20, 1 / 240); },
      duration: () => 20,
      draw(g, s, c, t) {
        const m = this.model(s), p = m.at(t == null ? 0 : t % 20), ox = c.w / 2, oy = 24, L = c.h - 70;
        const bx = ox + L * Math.sin(p.th), by = oy + L * Math.cos(p.th);
        if (!c.ghost) { g.fillStyle = c.axis; g.fillRect(ox - 60, oy - 8, 120, 8); if (s.trace) { g.save(); g.strokeStyle = c.grid; g.lineWidth = 2; g.setLineDash([4, 6]); g.beginPath(); g.arc(ox, oy, L, Math.PI / 2 - s.angle * Math.PI / 180, Math.PI / 2 + s.angle * Math.PI / 180); g.stroke(); g.restore(); } }
        g.save(); g.strokeStyle = c.ghost ? c.light : c.text; g.lineWidth = 2.5; g.beginPath(); g.moveTo(ox, oy); g.lineTo(bx, by); g.stroke(); g.restore();
        ball(g, bx, by, c.ghost ? c.light : c.yellow, '#B98500', 16);
        const gr = PLANETS[s.planet]?.[0] || 9.81, T0 = 2 * Math.PI * Math.sqrt(s.length / gr);
        return `One full swing takes about ${fmt(T0, 2)} s (T = 2π√(L/g)) · longer string = slower · stronger gravity = faster${s.damping ? ' · friction makes the swings smaller' : ''}`;
      },
    },
    spring: {
      group: 'Physics', icon: 'bolt', title: 'Spring & mass', blurb: 'Hooke’s law and bouncing', anim: true, loop: true,
      params: [range('mass', 'Mass', .1, 20, .1, 1, 'kg'), range('k', 'Spring stiffness (k)', 1, 200, 1, 20, 'N/m'), range('stretch', 'Start stretch', -2, 2, .1, 1, 'm'), range('damping', 'Friction', 0, 1, .05, 0, '', true), toggle('graph', 'Graph the position', true)],
      presets: [['Soft spring', { k: 5 }], ['Stiff spring', { k: 150 }], ['Heavy', { mass: 15, k: 20 }], ['With friction', { damping: .4 }]],
      model(s) { return integrate({ x: s.stretch, v: 0 }, (p, dt) => { const v = p.v + (-(s.k / s.mass) * p.x - s.damping * p.v) * dt; return { x: p.x + v * dt, v }; }, 20, 1 / 240); },
      duration: () => 20,
      draw(g, s, c, t) {
        const m = this.model(s), now = t == null ? 0 : t % 20, p = m.at(now), cx = s.graph ? c.w * .25 : c.w / 2, rest = c.h * .45, sc = (c.h * .4) / 2.2;
        const by = rest + p.x * sc;
        if (!c.ghost) { g.fillStyle = c.axis; g.fillRect(cx - 50, 10, 100, 8); g.save(); g.setLineDash([4, 5]); g.strokeStyle = c.light; g.beginPath(); g.moveTo(cx - 70, rest + 22); g.lineTo(cx + 70, rest + 22); g.stroke(); g.restore(); label(g, c, 'rest', cx + 74, rest + 22, c.light, 'left', 11); }
        g.save(); g.strokeStyle = c.ghost ? c.light : c.text; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx, 18);
        const coils = 12; for (let i = 1; i <= coils; i++) g.lineTo(cx + (i % 2 ? 14 : -14), 18 + (by - 18) * i / (coils + 1)); g.lineTo(cx, by); g.stroke(); g.restore();
        g.save(); g.fillStyle = c.ghost ? c.light : c.blue; g.strokeStyle = '#0A85C2'; g.lineWidth = 2.5; const bs = 24 + Math.min(20, s.mass * 2); rr(g, cx - bs / 2, by, bs, bs, 6); g.fill(); g.stroke(); g.restore();
        if (s.graph && !c.ghost) {
          const gx = c.w * .48, gw = c.w * .48, gy = 20, gh = c.h - 50, span = 10, t0 = Math.max(0, now - span);
          g.save(); g.strokeStyle = c.axis; g.lineWidth = 1.5; g.strokeRect(gx, gy, gw, gh); g.beginPath(); g.moveTo(gx, gy + gh / 2); g.lineTo(gx + gw, gy + gh / 2); g.stroke();
          g.strokeStyle = c.orange; g.lineWidth = 3; g.beginPath(); let first = true;
          for (let tt = t0; tt <= now; tt += 1 / 60) { const q = m.at(tt), x = gx + (tt - t0) / span * gw, y = gy + gh / 2 + q.x / 2.2 * gh / 2; first ? g.moveTo(x, y) : g.lineTo(x, y); first = false; }
          g.stroke(); g.restore(); label(g, c, 'position over time', gx + 6, gy + 10, c.text, 'left', 11);
        }
        const T0 = 2 * Math.PI * Math.sqrt(s.mass / s.k);
        return `One bounce takes ${fmt(T0, 2)} s (T = 2π√(m/k)) · spring force F = −kx = ${fmt(-s.k * p.x, 1)} N right now · heavier = slower, stiffer = faster`;
      },
    },
    motion: {
      group: 'Physics', icon: 'clock', title: 'Catch-up race', blurb: 'When does B catch A?', anim: true,
      params: [range('a', 'A’s speed', 1, 150, 1, 60), range('b', 'B’s speed', 1, 150, 1, 75), range('head', 'A’s head start', 0, 300, 1, 30),
        select('unit', 'Distance in', [['mi', 'miles'], ['km', 'kilometers'], ['m', 'meters'], ['ft', 'feet']], 'mi'), select('time', 'Time in', [['h', 'hours'], ['min', 'minutes'], ['s', 'seconds']], 'h'), select('who', 'Who is ahead (A)', MOVERS.map(m => [m, m[0].toUpperCase() + m.slice(1)]), 'car'), select('who2', 'Who is chasing (B)', [['', 'Same as A'], ...MOVERS.map(m => [m, m[0].toUpperCase() + m.slice(1)])], '')],
      presets: [['Cars on a highway', { a: 55, b: 70, head: 30 }], ['Runners', { a: 6, b: 8, head: 1, unit: 'mi' }], ['Never catches up', { a: 70, b: 60, head: 10 }]],
      duration: () => 4,
      draw(g, s, c, t) {
        const catchT = s.b > s.a ? s.head / (s.b - s.a) : Infinity, end = Number.isFinite(catchT) ? catchT * 1.3 : 4, now = t == null ? end : t / 4 * end;
        const pa = s.head + s.a * now, pb = s.b * now, far = Math.max(s.head + s.a * end, s.b * end, 1), L = 30, W = c.w - 70;
        const lane = (y, pos, col, name) => { if (!c.ghost) { g.fillStyle = c.grid; g.fillRect(L, y - 3, W, 6); } ball(g, L + W * pos / far, y, c.ghost ? c.light : col, '#FFFFFF', 12); label(g, c, name, L + W * pos / far, y - 22, col); };
        lane(c.h * .35, pa, c.orange, 'A'); lane(c.h * .68, pb, c.blue, 'B');
        if (Number.isFinite(catchT) && now >= catchT && !c.ghost) { const x = L + W * (s.head + s.a * catchT) / far; g.save(); g.setLineDash([5, 5]); g.strokeStyle = c.green; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, 12); g.lineTo(x, c.h - 12); g.stroke(); g.restore(); label(g, c, 'caught up!', x, c.h - 10, c.green); }
        const name = w => w ? w[0].toUpperCase() + w.slice(1) : '', who = name(s.who), who2 = name(s.who2 || s.who); // a bike ahead, a car chasing
        return `${who} A starts ${fmt(s.head)} ${s.unit} ahead going ${fmt(s.a)} ${s.unit}/${s.time}; ${who2} B chases at ${fmt(s.b)} · ${Number.isFinite(catchT) ? `B catches up after ${fmt(catchT, 2)} ${s.time}${s.time === 'h' && catchT < 1 ? ` (${fmt(catchT * 60, 0)} min)` : s.time === 'min' && catchT < 1 ? ` (${fmt(catchT * 60, 0)} s)` : ''}, ${fmt(s.b * catchT, 1)} ${s.unit} from the start (gap ÷ speed difference = ${fmt(s.head)} ÷ ${fmt(s.b - s.a)})` : 'B is not faster, so B never catches up'}`;
      },
    },
    ohm: {
      group: 'Physics', icon: 'bulb', title: 'Circuits (Ohm’s law)', blurb: 'Volts, amps and ohms', anim: true, loop: true,
      params: [range('volts', 'Battery voltage', 0, 24, .5, 9, 'V'), range('ohms', 'Each bulb’s resistance', 1, 1000, 1, 30, 'Ω'), range('bulbs', 'Bulbs in a row (series)', 1, 4, 1, 1)],
      presets: [['AA battery', { volts: 1.5, ohms: 5 }], ['Car battery', { volts: 12, ohms: 6 }], ['Many bulbs', { volts: 9, ohms: 10, bulbs: 4 }]],
      duration: () => 4,
      draw(g, s, c, t) {
        const R = s.ohms * s.bulbs, I = s.volts / R, P = I * I * s.ohms;
        const x0 = c.w * .15, x1 = c.w * .85, y0 = c.h * .2, y1 = c.h * .8;
        if (!c.ghost) {
          g.save(); g.strokeStyle = c.axis; g.lineWidth = 4; g.strokeRect(x0, y0, x1 - x0, y1 - y0);
          g.fillStyle = c.surface; g.fillRect(x0 - 16, (y0 + y1) / 2 - 30, 32, 60); g.strokeRect(x0 - 16, (y0 + y1) / 2 - 30, 32, 60); g.fillStyle = c.text; g.fillRect(x0 - 8, (y0 + y1) / 2 - 36, 16, 6);
          label(g, c, `${fmt(s.volts, 1)} V`, x0 + 34, (y0 + y1) / 2, c.text, 'left');
          for (let i = 0; i < s.bulbs; i++) {
            const bx = x0 + (x1 - x0) * (i + 1) / (s.bulbs + 1), glow = clamp(P / 2, 0, 1);
            const gr = g.createRadialGradient(bx, y0, 2, bx, y0, 40); gr.addColorStop(0, `rgba(255,200,0,${.8 * glow})`); gr.addColorStop(1, 'rgba(255,200,0,0)');
            g.fillStyle = gr; g.beginPath(); g.arc(bx, y0, 40, 0, Math.PI * 2); g.fill();
            ball(g, bx, y0, glow > .05 ? `rgb(255,${200 + 55 * (1 - glow)},${80 * (1 - glow)})` : c.surface, c.axis, 13);
          }
          // Current: dots moving around the loop, faster with more amps.
          if (t != null && I > 0) { const per = 2 * ((x1 - x0) + (y1 - y0)), sp = clamp(I * 600, 30, 900); for (let k = 0; k < 14; k++) { let d = ((t * sp) + k * per / 14) % per; let px, py; if (d < x1 - x0) { px = x0 + d; py = y0; } else if ((d -= x1 - x0) < y1 - y0) { px = x1; py = y0 + d; } else if ((d -= y1 - y0) < x1 - x0) { px = x1 - d; py = y1; } else { d -= x1 - x0; px = x0; py = y1 - d; } ball(g, px, py, c.blue, '#FFFFFF', 4); } }
          g.restore();
        }
        return `Current I = V ÷ R = ${fmt(s.volts, 1)} V ÷ ${fmt(R)} Ω = ${fmt(I, 3)} A (${fmt(I * 1000, 0)} mA) · each bulb uses ${fmt(P, 2)} W · more bulbs in a row = more resistance = dimmer`;
      },
    },
    interest: {
      group: 'Money', icon: 'coin', free: true, title: 'Interest', blurb: 'Saving, compounding, adding monthly',
      params: [range('p', 'Starting amount', 0, 100000, 100, 1000, '$'), range('r', 'Interest rate (per year)', 0, 30, .5, 5, '%'), range('t', 'Years', 1, 50, 1, 10),
        range('add', 'Added every month', 0, 5000, 25, 0, '$', true), select('every', 'Interest is added', [['year', 'every year'], ['month', 'every month'], ['day', 'every day']], 'year'), toggle('simple', 'Compare with simple interest', true)],
      presets: [['Save $50 a month', { p: 0, add: 50, r: 7, t: 30 }], ['Credit card debt', { p: 2000, r: 24, t: 5 }], ['Start young (50 years)', { p: 1000, r: 8, t: 50 }]],
      draw(g, s, c) {
        const n = { year: 1, month: 12, day: 365 }[s.every] || 1, r = s.r / 100;
        // Month by month: add this month's money, then grow it at the plan's
        // compounding (once a year, every month, or daily rolled into the month).
        const bal = [s.p], simple = [s.p]; let b = s.p;
        const monthly = n === 12 ? r / 12 : n === 365 ? Math.pow(1 + r / 365, 365 / 12) - 1 : 0;
        for (let y = 1; y <= s.t; y++) {
          for (let m = 0; m < 12; m++) { b += s.add; if (monthly) b *= 1 + monthly; }
          if (!monthly) b *= 1 + r;
          bal.push(b); simple.push(s.p + s.p * r * y + s.add * 12 * y);
        }
        // Bars sit in slots around each year, so the first one stays clear of the dollar labels.
        const top = Math.max(...bal, ...(s.simple ? simple : [0]), 1) * 1.1, ch = chart(g, c, -.6, s.t + .6, 0, top, 46, -.6), at = (arr, y) => arr[clamp(Math.round(y), 0, s.t)];
        ch.axes('years', 'dollars');
        if (!c.ghost) { const bw = Math.max(2, (ch.R - ch.L) / (s.t + 1) * .7); bal.forEach((v, y) => { g.fillStyle = c.green; g.fillRect(ch.X(y) - bw / 2, ch.Y(v), bw, ch.Y(0) - ch.Y(v)); }); }
        else ch.plot(y => at(bal, y), c.light, 3);
        if (s.simple) ch.plot(y => at(simple, y), c.orange, 3);
        const end = bal[bal.length - 1], putIn = s.p + s.add * 12 * s.t;
        return `After ${s.t} years: ${money(end)} (you put in ${money(putIn)}, interest earned ${money(end - putIn)})${s.simple ? ` · simple interest would give ${money(simple[simple.length - 1])}` : ''} · compounding ${s.every === 'year' ? 'once a year' : s.every === 'month' ? 'every month' : 'every day'}`;
      },
    },
    probability: {
      group: 'Chance', icon: 'coin', free: true, title: 'Coins & dice', blurb: 'Do results match the odds?', anim: true, reroll: true,
      params: [select('kind', 'Flip or roll', [['coin', 'A coin'], ['die', 'One die'], ['twodice', 'Two dice (add them)']], 'coin', false), range('trials', 'How many times', 10, 5000, 10, 100),
        toggle('expect', 'Show what to expect', true), select('pace', 'Speed', [['fast', 'Fast'], ['slow', 'Slow, one at a time']], 'fast')],
      presets: [['10 coin flips', { kind: 'coin', trials: 10 }], ['1000 coin flips', { kind: 'coin', trials: 1000 }], ['Two dice ×500', { kind: 'twodice', trials: 500 }]],
      duration: s => s.pace === 'slow' ? Math.min(30, s.trials * .25) : 3,
      draw(g, s, c, t) {
        const sides = s.kind === 'coin' ? 2 : 6, faces = s.kind === 'twodice' ? 11 : sides, R = rng(c.seed || 7);
        const done = t == null ? s.trials : Math.floor(clamp(t / this.duration(s), 0, 1) * s.trials), count = Array(faces).fill(0);
        for (let i = 0; i < done; i++) { const r1 = Math.floor(R() * sides); if (s.kind === 'twodice') count[r1 + Math.floor(R() * 6)]++; else count[r1]++; }
        const name = i => s.kind === 'coin' ? (i ? 'Tails' : 'Heads') : s.kind === 'die' ? String(i + 1) : String(i + 2);
        const prob = i => s.kind === 'twodice' ? (6 - Math.abs(i - 5)) / 36 : 1 / sides;
        const top = Math.max(...count, ...count.map((_, i) => prob(i) * s.trials)) * 1.15 || 1, L = 30, W = c.w - 50, B = c.h - 30, H = B - 20, bw = W / faces;
        if (!c.ghost) count.forEach((n, i) => {
          g.fillStyle = [c.orange, c.blue, c.green, c.purple, c.red, c.yellow][i % 6]; g.fillRect(L + i * bw + bw * .15, B - n / top * H, bw * .7, n / top * H);
          if (s.expect) { g.save(); g.setLineDash([5, 4]); g.strokeStyle = c.text; g.lineWidth = 2; const ey = B - prob(i) * s.trials / top * H; g.beginPath(); g.moveTo(L + i * bw + 4, ey); g.lineTo(L + (i + 1) * bw - 4, ey); g.stroke(); g.restore(); }
          const above = Math.min(B - n / top * H, s.expect ? B - prob(i) * s.trials / top * H : Infinity); // above the bar or the expected line, whichever is higher
          label(g, c, name(i), L + i * bw + bw / 2, B + 12, c.text, 'center', 11); if (n) label(g, c, String(n), L + i * bw + bw / 2, above - 9, c.light, 'center', 10);
        });
        const best = count.indexOf(Math.max(...count));
        return `${done} of ${s.trials} ${s.kind === 'coin' ? 'flips' : 'rolls'} · ${count.map((n, i) => `${name(i)}: ${done ? fmt(n / done * 100, 1) : 0}%`).slice(0, 6).join(', ')}${faces > 6 ? '…' : ''} · expected ${s.kind === 'twodice' ? '7 is the most likely sum (6 of 36 ways)' : `${fmt(100 / sides, 1)}% each`}${done ? ` · most so far: ${name(best)}` : ''} · more tries get closer to the odds`;
      },
    },
    population: {
      group: 'Biology', icon: 'leaf', title: 'Population growth', blurb: 'Exponential vs carrying capacity', anim: true,
      params: [range('start', 'Starting population', 1, 1000, 1, 10), range('rate', 'Growth per generation', 1, 100, 1, 30, '%'), range('capacity', 'Carrying capacity (food & space)', 10, 10000, 10, 1000), range('years', 'Generations', 5, 100, 1, 40),
        toggle('logistic', 'Limited by food & space', true), toggle('both', 'Show unlimited growth too', true)],
      presets: [['Rabbits', { start: 2, rate: 60, capacity: 2000, years: 30 }], ['Slow growth', { rate: 5, years: 100 }]],
      duration: () => 4,
      draw(g, s, c, t) {
        const r = s.rate / 100, K = s.capacity, logi = [s.start], expo = [s.start];
        for (let y = 1; y <= s.years; y++) { const p = logi[y - 1]; logi.push(p + r * p * (1 - p / K)); expo.push(expo[y - 1] * (1 + r)); }
        const main = s.logistic ? logi : expo, show = t == null ? s.years : clamp(t / 4, 0, 1) * s.years;
        const top = Math.max(K * 1.15, ...(s.logistic ? logi : expo).map(v => v * 1.1));
        const ch = chart(g, c, 0, s.years, 0, Math.min(top, K * 3), 48); ch.axes('generations', 'population');
        if (s.logistic && !c.ghost) { g.save(); g.setLineDash([6, 5]); g.strokeStyle = c.red; g.lineWidth = 2; g.beginPath(); g.moveTo(ch.L, ch.Y(K)); g.lineTo(ch.R, ch.Y(K)); g.stroke(); g.restore(); label(g, c, 'carrying capacity', ch.R - 4, ch.Y(K) - 10, c.red, 'right', 11); }
        if (s.both && s.logistic) ch.plot(y => { const i = Math.floor(y), f = y - i; return expo[i] + ((expo[i + 1] ?? expo[i]) - expo[i]) * f; }, c.light, 2, 0, show); // smooth, like the main curve
        ch.plot(y => { const i = Math.floor(y), f = y - i; return main[i] + ((main[i + 1] ?? main[i]) - main[i]) * f; }, c.ghost ? c.light : c.green, 3, 0, show);
        const half = logi.findIndex(v => v >= K / 2);
        return `After ${s.years} generations: ${fmt(main[main.length - 1], 0)}${s.logistic ? ` (levels off near ${fmt(K)})${half > 0 ? ` · reaches half of it at generation ${half}` : ''}` : ' (no limit, so it keeps exploding)'}${s.both && s.logistic ? ` · unlimited growth would be ${fmt(expo[expo.length - 1], 0)}` : ''}`;
      },
    },
    gas: {
      group: 'Chemistry', icon: 'flask', title: 'Gas laws', blurb: 'Pressure, volume and temperature', anim: true, loop: true,
      params: [range('temp', 'Temperature', 50, 1000, 10, 300, 'K'), range('vol', 'Volume', 1, 50, .5, 25, 'L'), range('mol', 'Amount of gas', .1, 5, .1, 1, 'mol'), toggle('celsius', 'Show °C too', true), toggle('graph', 'Graph pressure vs volume', true)],
      presets: [['Squeeze it', { vol: 5 }], ['Heat it up', { temp: 800 }], ['Freezing cold', { temp: 100 }]],
      duration: () => 10,
      draw(g, s, c, t) {
        const P = s.mol * 8.314 * s.temp / s.vol, boxW = (c.w * (s.graph ? .5 : .85)) * clamp(s.vol / 50, .15, 1), x0 = 20, y0 = 20, H = c.h - 50;
        if (!c.ghost) { g.save(); g.strokeStyle = c.axis; g.lineWidth = 3; g.strokeRect(x0, y0, boxW, H); g.fillStyle = c.axis; g.fillRect(x0 + boxW, y0 - 6, 8, H + 12); g.restore(); }
        const R = rng(42), n = Math.round(clamp(s.mol * 18, 3, 90)), sp = Math.sqrt(s.temp) * 9, tt = t || 0;
        for (let i = 0; i < n; i++) { const vx = (R() - .5) * sp, vy = (R() - .5) * sp, bx = (R() * boxW + vx * tt) % (2 * boxW), by = (R() * H + vy * tt) % (2 * H); const px = Math.abs(bx < 0 ? bx + 2 * boxW : bx), py = Math.abs(by < 0 ? by + 2 * H : by); ball(g, x0 + (px > boxW ? 2 * boxW - px : px), y0 + (py > H ? 2 * H - py : py), c.ghost ? c.light : c.blue, '#FFFFFF', 4); }
        label(g, c, `${fmt(s.vol, 1)} L`, x0 + boxW / 2, c.h - 16, c.text);
        if (s.graph && !c.ghost) { const gx = c.w * .58, gw = c.w * .38, gy = 20, gh = c.h - 60, pmax = s.mol * 8.314 * s.temp / 1; g.save(); g.strokeStyle = c.axis; g.lineWidth = 2; g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx, gy + gh); g.lineTo(gx + gw, gy + gh); g.stroke(); g.strokeStyle = c.purple; g.lineWidth = 3; g.beginPath(); for (let v = 1; v <= 50; v += .5) { const px = gx + v / 50 * gw, py = gy + gh - clamp((s.mol * 8.314 * s.temp / v) / Math.min(pmax, 2000), 0, 1) * gh; v === 1 ? g.moveTo(px, py) : g.lineTo(px, py); } g.stroke(); g.restore(); ball(g, gx + s.vol / 50 * gw, gy + gh - clamp(P / Math.min(pmax, 2000), 0, 1) * gh, c.orange, '#FFFFFF', 6); label(g, c, 'pressure', gx + 4, gy - 6, c.text, 'left', 11); label(g, c, 'volume →', gx + gw, gy + gh + 14, c.light, 'right', 11); }
        return `PV = nRT → pressure = ${fmt(P, 1)} kPa (${fmt(P / 101.325, 2)} atm) at ${fmt(s.temp)} K${s.celsius ? ` (${fmt(s.temp - 273.15, 0)} °C)` : ''} · smaller volume or hotter gas = more pressure (the dots hit the walls more)`;
      },
    },
    ph: {
      group: 'Chemistry', icon: 'flask', title: 'Acids & bases (pH)', blurb: 'Mix them and watch the pH',
      params: [range('va', 'Acid added', 0, 100, 1, 50, 'mL'), range('ca', 'Acid strength', .01, 1, .01, .1, 'M'), range('vb', 'Base added', 0, 100, 1, 20, 'mL'), range('cb', 'Base strength', .01, 1, .01, .1, 'M'), select('ind', 'Indicator colors', [['universal', 'Universal indicator'], ['phenol', 'Phenolphthalein (pink above 8.2)'], ['litmus', 'Litmus']], 'universal')],
      presets: [['Neutralize it', { va: 50, ca: .1, vb: 50, cb: .1 }], ['Strong acid', { va: 50, ca: 1, vb: 0 }], ['Lots of base', { va: 10, vb: 90, cb: .5 }]],
      draw(g, s, c) {
        const H = s.va * s.ca / 1000, OH = s.vb * s.cb / 1000, V = (s.va + s.vb) / 1000 || 1e-9;
        let pH = 7; if (H > OH) pH = -Math.log10((H - OH) / V); else if (OH > H) pH = 14 + Math.log10((OH - H) / V); if (s.va + s.vb === 0) pH = 7;
        pH = clamp(pH, 0, 14);
        const uni = ['#E5383B', '#F05A2B', '#F7871B', '#FBB117', '#FFD21E', '#C9DE24', '#7CC93A', '#2FB44E', '#1AA690', '#1CB0F6', '#2B6CE0', '#4B4FD8', '#6A3FC9', '#7C3AED', '#6B21A8'];
        const col = s.ind === 'phenol' ? (pH >= 8.2 ? '#FF6FB5' : '#F4F6F8') : s.ind === 'litmus' ? (pH < 5 ? '#E5383B' : pH > 8 ? '#2B6CE0' : '#A560F2') : uni[Math.round(pH)];
        if (!c.ghost) {
          const bx = c.w * .18, bw = c.w * .3, by = 30, bh = c.h - 80, lvl = clamp((s.va + s.vb) / 200, 0, 1) * bh;
          g.save(); g.fillStyle = col; g.fillRect(bx + 3, by + bh - lvl, bw - 6, lvl); g.strokeStyle = c.axis; g.lineWidth = 3; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx, by + bh); g.lineTo(bx + bw, by + bh); g.lineTo(bx + bw, by); g.stroke(); g.restore();
          label(g, c, `${fmt(s.va + s.vb, 0)} mL`, bx + bw / 2, by + bh + 16, c.text);
          const sx = c.w * .58, sw = c.w * .36, sy = c.h * .45; uni.forEach((u, i) => { g.fillStyle = u; g.fillRect(sx + i * sw / 15, sy, sw / 15 + 1, 24); });
          for (const v of [0, 7, 14]) label(g, c, String(v), sx + v / 14 * sw, sy + 38, c.light, 'center', 11);
          const mx = sx + pH / 14 * sw; g.fillStyle = c.text; g.beginPath(); g.moveTo(mx, sy - 2); g.lineTo(mx - 8, sy - 14); g.lineTo(mx + 8, sy - 14); g.closePath(); g.fill(); label(g, c, `pH ${fmt(pH, 2)}`, mx, sy - 26, c.text, 'center', 14);
          label(g, c, 'acid', sx, sy - 10, c.red, 'left', 11); label(g, c, 'base', sx + sw, sy - 10, c.blue, 'right', 11);
        }
        return `pH ${fmt(pH, 2)} — ${pH < 6.95 ? 'acidic' : pH > 7.05 ? 'basic' : 'neutral'} · acid ${fmt(H * 1000, 2)} mmol vs base ${fmt(OH * 1000, 2)} mmol · ${Math.abs(H - OH) < 1e-12 ? 'they cancel out exactly' : H > OH ? 'extra acid left over' : 'extra base left over'}`;
      },
    },
    wave: {
      group: 'Physics', icon: 'spark', title: 'Waves & sound', blurb: 'Wavelength, frequency, adding waves', anim: true, loop: true,
      params: [range('amp', 'Amplitude (loudness)', .1, 3, .1, 1), range('freq', 'Frequency', .2, 5, .1, 1, 'Hz'), range('speed', 'Wave speed', .5, 10, .5, 4, 'm/s'),
        toggle('two', 'Add a second wave (interference)'), range('amp2', 'Second amplitude', .1, 3, .1, 1, '', true), range('freq2', 'Second frequency', .2, 5, .1, 1.2, 'Hz', true), toggle('flip', 'Flip the second wave upside down')],
      presets: [['Long waves', { freq: .5 }], ['Beats', { two: 1, freq: 1, freq2: 1.2 }], ['Cancel out', { two: 1, freq: 1, freq2: 1, flip: 1 }]],
      duration: () => 8,
      draw(g, s, c, t) {
        const tt = t || 0, lam = s.speed / s.freq, X = 10, top = (s.amp + (s.two ? s.amp2 : 0)) * 1.3 + .5;
        const ch = chart(g, c, 0, X, -top, top); ch.axes('distance (m)', '');
        const w1 = x => s.amp * Math.sin(2 * Math.PI * (x / lam - s.freq * tt)), w2 = x => (s.flip ? -1 : 1) * s.amp2 * Math.sin(2 * Math.PI * (x / (s.speed / s.freq2) - s.freq2 * tt));
        if (s.two) { ch.plot(w1, c.blue, 1.5); ch.plot(w2, c.red, 1.5); ch.plot(x => w1(x) + w2(x), c.ghost ? c.light : c.purple, 3.5); } else ch.plot(w1, c.ghost ? c.light : c.blue, 3.5);
        if (!c.ghost && !s.two && lam < X) { const y = -top * .8; g.save(); g.strokeStyle = c.orange; g.lineWidth = 2; g.beginPath(); g.moveTo(ch.X(0), ch.Y(y)); g.lineTo(ch.X(lam), ch.Y(y)); g.stroke(); g.restore(); label(g, c, `wavelength ${fmt(lam, 2)} m`, ch.X(lam / 2), ch.Y(y) - 10, c.orange); }
        return `Wavelength λ = speed ÷ frequency = ${fmt(s.speed)} ÷ ${fmt(s.freq)} = ${fmt(lam, 2)} m · period ${fmt(1 / s.freq, 2)} s${s.two ? ` · the purple wave is the two added together${s.flip && s.freq === s.freq2 && s.amp === s.amp2 ? ' — they cancel out (destructive interference)' : s.freq !== s.freq2 ? ` — beats ${fmt(Math.abs(s.freq - s.freq2), 2)} times a second` : ''}` : ''}`;
      },
    },
    orbit: {
      group: 'Physics', icon: 'globe', title: 'Orbits', blurb: 'Gravity, speed and the shape of an orbit', anim: true,
      params: [range('star', 'Star’s mass (Suns)', .1, 5, .1, 1), range('dist', 'Planet’s distance', .3, 5, .1, 2, 'AU'), range('speed', 'Planet’s speed (× a circle orbit)', .2, 1.6, .02, .8), toggle('trail', 'Show the path', true)],
      presets: [['Earth', { star: 1, dist: 1, speed: 1 }], ['Comet', { dist: 4, speed: .4 }], ['Escape!', { speed: 1.5 }]],
      model(s) { const GM = 4 * Math.PI * Math.PI * s.star, v = Math.sqrt(GM / s.dist) * s.speed; return integrate({ x: s.dist, y: 0, vx: 0, vy: v }, (p, dt) => { const r = Math.hypot(p.x, p.y), a = -GM / (r * r * r); const vx = p.vx + a * p.x * dt, vy = p.vy + a * p.y * dt; return { x: p.x + vx * dt, y: p.y + vy * dt, vx, vy }; }, 20, 1 / 2000, p => Math.hypot(p.x, p.y) < .05 || Math.hypot(p.x, p.y) > 30); },
      duration(s) { return Math.min(20, this.model(s).end); },
      draw(g, s, c, t) {
        const m = this.model(s), now = t == null ? 0 : t, p = m.at(now), cx = c.w / 2, cy = c.h / 2, R = Math.min(c.w, c.h) / 2 - 16, sc = R / Math.max(6, s.dist * 1.3);
        if (!c.ghost) { const gr = g.createRadialGradient(cx, cy, 2, cx, cy, 26); gr.addColorStop(0, '#FFF3B0'); gr.addColorStop(1, 'rgba(255,200,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, 26, 0, Math.PI * 2); g.fill(); ball(g, cx, cy, '#FFC800', '#D9A300', 6 + s.star * 3); }
        if (s.trail) { g.save(); g.strokeStyle = c.ghost ? c.light : c.blue; g.lineWidth = 2; g.globalAlpha = .6; g.beginPath(); for (const q of m.pts) { if (q.t > Math.max(now, .001) && t != null) break; const x = cx + q.x * sc, y = cy - q.y * sc; q === m.pts[0] ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); g.restore(); }
        ball(g, cx + p.x * sc, cy - p.y * sc, c.ghost ? c.light : c.blue, '#FFFFFF', 7);
        const esc_ = s.speed >= Math.SQRT2, a = s.dist / (2 - s.speed * s.speed), period = esc_ ? Infinity : Math.sqrt(a * a * a / s.star);
        return esc_ ? `Too fast — the planet escapes the star (escape speed is √2 ≈ 1.41× a circle orbit)` : `One orbit takes about ${fmt(period, 2)} years (Kepler: T² = a³ ÷ M) · ${near(s.speed, 1, .02) ? 'a circle' : s.speed < 1 ? 'an oval that swings in close' : 'an oval that swings out far'}${t != null ? ` · ${fmt(now, 1)} years in` : ''}`;
      },
    },
    seasons: {
      group: 'Earth', icon: 'sun', title: 'Seasons & daylight', blurb: 'Tilt, latitude and the sun', anim: true, loop: true,
      params: [range('lat', 'Your latitude', -90, 90, 1, 40, '°'), range('day', 'Day of the year', 1, 365, 1, 80), range('tilt', 'Earth’s tilt', 0, 45, .5, 23.5, '°'), toggle('spin', 'Run through the year when playing', true)],
      presets: [['Summer solstice', { day: 172 }], ['Winter solstice', { day: 355 }], ['Equator', { lat: 0 }], ['North Pole', { lat: 89 }], ['No tilt', { tilt: 0 }]],
      duration: () => 12,
      draw(g, s, c, t) {
        const day = s.spin && t != null ? ((s.day - 1 + t / 12 * 365) % 365) + 1 : s.day, dec = s.tilt * Math.sin(2 * Math.PI * (284 + day) / 365), L = s.lat * Math.PI / 180, D = dec * Math.PI / 180;
        const noon = 90 - Math.abs(s.lat - dec), cosH = -Math.tan(L) * Math.tan(D), hours = cosH <= -1 ? 24 : cosH >= 1 ? 0 : 2 * Math.acos(cosH) * 180 / Math.PI / 15;
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], date = new Date(2026, 0, Math.round(day)), dname = `${months[date.getMonth()]} ${date.getDate()}`;
        if (!c.ghost) {
          // The sky: the sun's height at noon over the horizon.
          const hx = c.w * .3, hy = c.h - 40, R = Math.min(c.w * .26, c.h - 70);
          g.save(); g.fillStyle = c.ground; g.fillRect(0, hy, c.w * .6, c.h - hy); g.strokeStyle = c.grid; g.lineWidth = 2; g.setLineDash([4, 5]); g.beginPath(); g.arc(hx, hy, R, Math.PI, 0); g.stroke(); g.restore();
          const a = clamp(noon, -10, 90) * Math.PI / 180, sx = hx + R * Math.cos(Math.PI - a) * (noon >= 0 ? 1 : 1), sy = hy - R * Math.sin(a);
          if (noon > 0) ball(g, sx, sy, '#FFC800', '#D9A300', 14); else label(g, c, 'the sun doesn’t rise', hx, hy - 30, c.light);
          label(g, c, `noon sun ${fmt(Math.max(noon, 0), 1)}° high`, hx, hy + 18, c.text);
          // Earth with its tilt.
          const ex = c.w * .78, ey = c.h * .45, er = Math.min(c.w * .14, c.h * .32);
          g.save(); g.translate(ex, ey); g.rotate(-dec * Math.PI / 180 * 0 + s.tilt * Math.PI / 180 * Math.cos(2 * Math.PI * (day - 172) / 365)); g.fillStyle = '#1CB0F6'; g.beginPath(); g.arc(0, 0, er, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#0A85C2'; g.lineWidth = 2; g.stroke(); g.strokeStyle = c.text; g.beginPath(); g.moveTo(0, -er - 12); g.lineTo(0, er + 12); g.stroke(); const ly = -er * Math.sin(L); g.strokeStyle = '#FFC800'; g.lineWidth = 3; g.beginPath(); g.moveTo(-er * Math.cos(L), ly); g.lineTo(er * Math.cos(L), ly); g.stroke(); g.restore();
          label(g, c, 'sunlight →', ex - er - 40, ey - er - 6, '#D9A300', 'center', 11);
        }
        return `${dname} at ${fmt(Math.abs(s.lat), 0)}°${s.lat >= 0 ? 'N' : 'S'}: ${fmt(hours, 1)} hours of daylight, noon sun ${fmt(Math.max(noon, 0), 1)}° above the horizon · the sun is overhead at ${fmt(Math.abs(dec), 1)}°${dec >= 0 ? 'N' : 'S'} today · ${s.tilt === 0 ? 'no tilt = no seasons!' : 'tilt makes the seasons'}`;
      },
    },
    supply: {
      group: 'Money', icon: 'tag', title: 'Supply & demand', blurb: 'Where price settles',
      params: [range('d0', 'Demand: price when no one buys', 20, 200, 1, 120, '$'), range('ds', 'Demand: how fast buyers drop off', .2, 3, .1, 1), range('s0', 'Supply: lowest price sellers take', 0, 100, 1, 20, '$'), range('ss', 'Supply: how fast sellers add', .2, 3, .1, 1),
        range('ceil', 'Price limit (a ceiling, 0 = none)', 0, 200, 1, 0, '$', true), toggle('area', 'Shade the money spent', true)],
      presets: [['Popular new toy', { d0: 180 }], ['Cheaper to make', { s0: 0, ss: .5 }], ['Price limit', { ceil: 50 }]],
      draw(g, s, c) {
        const qmax = 120, pmax = 200, ch = chart(g, c, 0, qmax, 0, pmax, 44); ch.axes('quantity', 'price ($)');
        const D = q => s.d0 - s.ds * q, S = q => s.s0 + s.ss * q, q = clamp((s.d0 - s.s0) / (s.ds + s.ss), 0, qmax), p = D(q);
        if (s.area && !c.ghost && q > 0) { g.save(); g.fillStyle = 'rgba(31,164,90,.15)'; g.fillRect(ch.X(0), ch.Y(p), ch.X(q) - ch.X(0), ch.Y(0) - ch.Y(p)); g.restore(); }
        ch.plot(D, c.ghost ? c.light : c.blue); ch.plot(S, c.ghost ? c.light : c.orange);
        label(g, c, 'demand', ch.X(Math.min(qmax * .85, s.d0 / s.ds * .8)), ch.Y(D(Math.min(qmax * .85, s.d0 / s.ds * .8))) - 12, c.blue);
        label(g, c, 'supply', ch.X(qmax * .8), ch.Y(Math.min(pmax, S(qmax * .8))) - 12, c.orange);
        ch.dot(q, p, c.green, 8);
        let out = `They meet at $${fmt(p, 2)} with ${fmt(q, 1)} sold · money spent $${fmt(p * q, 0)}`;
        if (s.ceil > 0 && s.ceil < p) { const qs = clamp((s.ceil - s.s0) / s.ss, 0, qmax), qd = clamp((s.d0 - s.ceil) / s.ds, 0, qmax); if (!c.ghost) { g.save(); g.strokeStyle = c.red; g.lineWidth = 2.5; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(ch.L, ch.Y(s.ceil)); g.lineTo(ch.R, ch.Y(s.ceil)); g.stroke(); g.restore(); } out += ` · with a $${fmt(s.ceil)} limit, buyers want ${fmt(qd, 1)} but sellers make only ${fmt(qs, 1)}: a shortage of ${fmt(qd - qs, 1)}`; }
        return out;
      },
    },
    punnett: {
      group: 'Biology', icon: 'dna', title: 'Punnett squares', blurb: 'Two parents’ genes: what are the odds?', anim: true, reroll: true,
      params: [select('trait', 'Trait', TRAIT_OPTS, 'pea', false),
        { ...range('p1', 'Parent 1', 0, 2, 1, 1), txt: (v, s) => geno(TRAITS[s.trait] || TRAITS.pea, v) },
        { ...range('p2', 'Parent 2', 0, 2, 1, 1), txt: (v, s) => geno(TRAITS[s.trait] || TRAITS.pea, v) },
        range('kids', 'Offspring to breed', 4, 400, 4, 16),
        toggle('blend', 'Incomplete dominance (one of each looks in between, like pink flowers)', false, false),
        toggle('two', 'Add a second trait (a 4 × 4 square)', false, false),
        select('trait2', 'Second trait', TRAIT_OPTS, 'shape'),
        { ...range('q1', 'Parent 1, second trait', 0, 2, 1, 1, '', true), txt: (v, s) => geno(TRAITS[trait2Of(s)], v), show: s => s.two },
        { ...range('q2', 'Parent 2, second trait', 0, 2, 1, 1, '', true), txt: (v, s) => geno(TRAITS[trait2Of(s)], v), show: s => s.two }],
      presets: [['Mendel’s peas (Yy × Yy)', { trait: 'pea', p1: 1, p2: 1 }], ['Test cross (Yy × yy)', { trait: 'pea', p1: 1, p2: 0 }], ['Pink snapdragons', { trait: 'flower', blend: true, p1: 1, p2: 1 }], ['Two traits (9 : 3 : 3 : 1)', { trait: 'pea', two: true, trait2: 'shape', p1: 1, p2: 1, q1: 1, q2: 1 }]],
      duration: s => clamp(s.kids * .04, 1.5, 8),
      // Every box of the square: its genotype and its look (0 dominant, 1 recessive, 2 in between) for each trait.
      cross(s) {
        const A = TRAITS[s.trait] || TRAITS.pea, B = s.two ? TRAITS[trait2Of(s)] : null;
        const al = (tr, n) => n >= 2 ? [tr[1], tr[1]] : n === 1 ? [tr[1], tr[1].toLowerCase()] : [tr[1].toLowerCase(), tr[1].toLowerCase()];
        const gam = (n, m) => B ? al(A, n).flatMap(x => al(B, m).map(y => x + y)) : al(A, n);
        const g1 = gam(s.p1, s.q1), g2 = gam(s.p2, s.q2), pair = (x, y) => x <= y ? x + y : y + x, up = ch => ch !== ch.toLowerCase();
        const look = (x, y) => { const n = up(x) + up(y); return n === 0 ? 1 : n === 1 && s.blend ? 2 : 0; };
        const box = (x, y) => ({ text: B ? pair(x[0], y[0]) + pair(x[1], y[1]) : pair(x, y), looks: B ? [look(x[0], y[0]), look(x[1], y[1])] : [look(x, y)] });
        const name = l => l.map((k, i) => (i ? B : A)[[2, 3, 6][k]]).join(' & '), color = (tr, k) => tr[[4, 5, 7][k]];
        return { A, B, g1, g2, box, name, color };
      },
      draw(g, s, c, t) {
        const X = this.cross(s), { A, B, g1, g2 } = X, N = g1.length, R = rng(c.seed || 7);
        const cross = B ? `${geno(A, s.p1)}${geno(B, s.q1)} × ${geno(A, s.p2)}${geno(B, s.q2)}` : `${geno(A, s.p1)} × ${geno(A, s.p2)}`;
        // Count the looks in the square (each box is an equal chance).
        const kinds = new Map(), genos = new Map();
        for (const x of g1) for (const y of g2) { const b = X.box(x, y), k = b.looks.join('-'); kinds.set(k, (kinds.get(k) || 0) + 1); genos.set(b.text, (genos.get(b.text) || 0) + 1); }
        const rank = k => k.split('-').map(n => [0, 2, 1][n]).join(''), order = [...kinds.keys()].sort((p, q) => rank(p).localeCompare(rank(q))), total = N * N;
        // Breed the offspring: one random copy of each gene from each parent.
        const done = t == null ? s.kids : Math.floor(clamp(t / this.duration(s), 0, 1) * s.kids), bred = new Map();
        for (let i = 0; i < done; i++) { const b = X.box(g1[Math.floor(R() * N)], g2[Math.floor(R() * N)]).looks.join('-'); bred.set(b, (bred.get(b) || 0) + 1); }
        const swatch = (x, y, r, key) => { const ks = key.split('-').map(Number); g.save(); if (c.ghost) { g.fillStyle = c.light; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.restore(); return; }
          ks.forEach((k, i) => { g.fillStyle = X.color(i ? B : A, k); g.beginPath(); if (ks.length === 1) g.arc(x, y, r, 0, Math.PI * 2); else { g.moveTo(x, y); g.arc(x, y, r, i ? -Math.PI / 2 : Math.PI / 2, i ? Math.PI / 2 : Math.PI * 1.5); } g.fill(); });
          g.strokeStyle = c.axis; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); g.restore(); };
        // The square: parent 1's copies down the side, parent 2's across the top.
        // On a phone-sized card the square is centered on its own (the odds are in the readout).
        const narrow = c.w < 420, side = Math.max(60, Math.min(c.h - 20, narrow ? c.w - 20 : c.w * .46)), hs = side * (B ? .13 : .18), cell = (side - hs) / N, gx = narrow ? (c.w - side - hs * .5) / 2 : 10, gy = (c.h - side) / 2;
        const fs = clamp(cell * (B ? .22 : .3), 9, 24);
        if (!c.ghost) {
          g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = `900 ${Math.round(fs * .8)}px Nunito, system-ui, sans-serif`; g.fillStyle = c.light; g.fillText('×', gx + hs / 2, gy + hs / 2);
          for (let i = 0; i < N; i++) {
            g.font = `900 ${Math.round(fs)}px Nunito, system-ui, sans-serif`;
            g.fillStyle = c.orange; g.fillText(g1[i], gx + hs / 2, gy + hs + cell * (i + .5));
            g.fillStyle = c.blue; g.fillText(g2[i], gx + hs + cell * (i + .5), gy + hs / 2);
          }
          for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
            const b = X.box(g1[i], g2[j]), x = gx + hs + cell * j, y = gy + hs + cell * i;
            b.looks.forEach((k, n) => { g.globalAlpha = .38; g.fillStyle = X.color(n ? B : A, k); g.fillRect(x + (B ? n * cell / 2 : 0), y, B ? cell / 2 : cell, cell); });
            g.globalAlpha = 1; g.strokeStyle = c.axis; g.lineWidth = 1.5; g.strokeRect(x, y, cell, cell);
            g.fillStyle = c.text; g.font = `900 ${Math.round(fs)}px Nunito, system-ui, sans-serif`; g.fillText(b.text, x + cell / 2, y + cell / 2 + 1);
          }
          g.restore();
        }
        // Beside it: each look's chance, and how the bred babies came out.
        const px = gx + side + 20, pw = c.w - px - 14, rows = order.slice(0, 6), fz = clamp(Math.round(c.h / 24), 11, 15), top0 = gy + fz + 22, rh = clamp((c.h - top0 - 26) / Math.max(rows.length, 1), 22, 58);
        if (!narrow && pw >= 110) {
          label(g, c, cross, px, gy + 10, c.text, 'left', fz + 5);
          rows.forEach((k, i) => {
            const y = top0 + i * rh, exp = kinds.get(k) / total, got = done ? (bred.get(k) || 0) / done : 0;
            swatch(px + fz * .7, y + 6, fz * .65, k);
            label(g, c, `${X.name(k.split('-').map(Number))} · ${fmt(exp * 100, 1)}%`, px + fz * 1.7, y + 6, c.text, 'left', fz);
            if (!c.ghost && rh >= 26) {
              const by = y + fz + 6, bw = pw - 4, bh = fz > 12 ? 10 : 8;
              g.save(); g.fillStyle = c.grid; rr(g, px, by, bw, bh, bh / 2); g.fill();
              if (got) { g.fillStyle = X.color(A, Number(k.split('-')[0])); rr(g, px, by, Math.max(bh, bw * got), bh, bh / 2); g.fill(); }
              g.strokeStyle = c.text; g.lineWidth = 2; g.beginPath(); g.moveTo(px + bw * exp, by - 4); g.lineTo(px + bw * exp, by + bh + 4); g.stroke(); g.restore();
            }
          });
          if (done) label(g, c, `${done} bred · bar = how they came out, line = the odds`, px, Math.min(c.h - 10, top0 + rows.length * rh + 4), c.light, 'left', Math.max(10, fz - 2));
        }
        const ratio = (() => { const n = order.map(k => kinds.get(k)), d = n.reduce(gcd); return n.map(v => v / d).join(' : '); })();
        const gRatio = B ? '' : ` → ${[...genos.keys()].sort().map(k => `${genos.get(k)} ${k}`).join(' : ')}`;
        return `${cross}${gRatio} · looks: ${order.map(k => `${fmt(kinds.get(k) / total * 100, 1)}% ${X.name(k.split('-').map(Number))}`).join(', ')}${order.length > 1 ? ` (${ratio})` : ''}${done ? ` · ${done} bred: ${order.map(k => `${bred.get(k) || 0} ${X.name(k.split('-').map(Number))}`).join(', ')}` : ''} · each box is a 1 in ${total} chance — more offspring get closer to the odds`;
      },
    },
    normal: {
      group: 'Chance', icon: 'chart', title: 'Bell curve', blurb: 'Mean, spread, z-scores and the 68–95–99.7 rule', anim: true, reroll: true,
      params: [range('mean', 'Average (mean)', -100, 1600, .1, 70), range('sd', 'Spread (standard deviation)', .1, 400, .1, 10),
        select('shade', 'Shade', [['1sd', 'Within 1 SD (about 68%)'], ['2sd', 'Within 2 SD (about 95%)'], ['3sd', 'Within 3 SD (about 99.7%)'], ['below', 'Below a value'], ['above', 'Above a value'], ['between', 'Between two values'], ['none', 'Nothing']], '1sd', false),
        { ...range('x1', 'Value', -2000, 3200, .1, 85), span: s => [s.mean - 4 * s.sd, s.mean + 4 * s.sd], show: s => ['below', 'above', 'between'].includes(s.shade) },
        { ...range('x2', 'Second value', -2000, 3200, .1, 95), span: s => [s.mean - 4 * s.sd, s.mean + 4 * s.sd], show: s => s.shade === 'between' },
        range('n', 'Random sample (people)', 0, 2000, 10, 200),
        range('skew', 'Lean (skew): − tail to the left, + tail to the right', -6, 6, .5, 0, '', true),
        toggle('hist', 'Show the sample as bars', true), toggle('marks', 'Mark each standard deviation', true)],
      presets: [['Test scores', { mean: 75, sd: 8, shade: 'above', x1: 90 }], ['IQ scores', { mean: 100, sd: 15, shade: '2sd' }], ['Heights (cm)', { mean: 170, sd: 7, shade: 'between', x1: 160, x2: 180 }], ['Incomes (lean right)', { mean: 60, sd: 25, skew: 4, shade: 'none' }]],
      duration: s => s.n ? clamp(s.n / 250, 1.5, 6) : 1,
      // The shaded part: [from, to] and the share of everyone inside it.
      area(s, b = bell(s)) {
        const k = { '1sd': 1, '2sd': 2, '3sd': 3 }[s.shade], lo = s.mean - 9 * s.sd, hi = s.mean + 9 * s.sd;
        const [p, q] = k ? [s.mean - k * s.sd, s.mean + k * s.sd] : s.shade === 'below' ? [lo, s.x1] : s.shade === 'above' ? [s.x1, hi] : s.shade === 'between' ? [Math.min(s.x1, s.x2), Math.max(s.x1, s.x2)] : [0, 0];
        return { from: p, to: q, share: s.shade === 'none' ? 0 : b.cdf(q) - b.cdf(p) };
      },
      draw(g, s, c, t) {
        const b = bell(s), A = this.area(s, b), x0 = s.mean - 4 * s.sd, x1 = s.mean + 4 * s.sd, L = 14, Rx = c.w - 14, T = 28, B = c.h - 28;
        const X = x => L + (x - x0) / (x1 - x0) * (Rx - L);
        // The sample: n random people, sorted into bars half an SD wide.
        const done = t == null ? s.n : Math.floor(clamp(t / this.duration(s), 0, 1) * s.n), R = rng(c.seed || 7), bw = s.sd / 2, bins = Array(16).fill(0), vals = [];
        for (let i = 0; i < done; i++) { const v = b.draw1(R); vals.push(v); const k = Math.floor((v - x0) / bw); if (k >= 0 && k < 16) bins[k]++; }
        let top = 0; for (let i = 0; i <= 200; i++) top = Math.max(top, b.pdf(x0 + (x1 - x0) * i / 200));
        if (s.hist && done) top = Math.max(top, ...bins.map(n => n / (done * bw)));
        const Y = y => B - y / (top * 1.12) * (B - T);
        // Shading under the curve.
        if (s.shade !== 'none' && !c.ghost) {
          const p = clamp(A.from, x0, x1), q = clamp(A.to, x0, x1);
          if (q > p) { g.save(); g.fillStyle = s.shade === 'above' || s.shade === 'below' || s.shade === 'between' ? 'rgba(255,107,0,.22)' : 'rgba(28,176,246,.22)'; g.beginPath(); g.moveTo(X(p), B); for (let i = 0; i <= 120; i++) { const x = p + (q - p) * i / 120; g.lineTo(X(x), Y(b.pdf(x))); } g.lineTo(X(q), B); g.closePath(); g.fill(); g.restore(); }
        }
        if (s.hist && done && !c.ghost) { g.save(); g.fillStyle = 'rgba(165,96,242,.28)'; g.strokeStyle = 'rgba(165,96,242,.55)'; g.lineWidth = 1; bins.forEach((n, i) => { if (!n) return; const h = n / (done * bw), xa = X(x0 + i * bw) + 1, xb = X(x0 + (i + 1) * bw) - 1; g.fillRect(xa, Y(h), xb - xa, B - Y(h)); g.strokeRect(xa, Y(h), xb - xa, B - Y(h)); }); g.restore(); }
        // The axis, the SD marks and the numbers under them.
        g.save(); g.strokeStyle = c.axis; g.lineWidth = 2; g.beginPath(); g.moveTo(L, B); g.lineTo(Rx, B); g.stroke(); g.restore();
        const ticks = s.marks ? [-3, -2, -1, 0, 1, 2, 3] : [-2, 0, 2];
        for (const k of ticks) {
          const x = X(s.mean + k * s.sd);
          if (s.marks && k && !c.ghost) { g.save(); g.setLineDash([4, 5]); g.strokeStyle = c.grid; g.lineWidth = 2; g.beginPath(); g.moveTo(x, T); g.lineTo(x, B); g.stroke(); g.restore(); label(g, c, `${k > 0 ? '+' : '−'}${Math.abs(k)} SD`, x, T - 8, c.light, 'center', 10); }
          if (c.w > 360 || k % 2 === 0 || !s.marks) label(g, c, fmt(s.mean + k * s.sd, 1), x, B + 12, k ? c.light : c.text, 'center', 11);
        }
        // The curve, the mean (and the median when it leans), the value lines.
        g.save(); g.strokeStyle = c.ghost ? c.light : c.purple; g.lineWidth = 3.5; g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i <= 300; i++) { const x = x0 + (x1 - x0) * i / 300; i ? g.lineTo(X(x), Y(b.pdf(x))) : g.moveTo(X(x), Y(b.pdf(x))); } g.stroke(); g.restore();
        if (!c.ghost) {
          g.save(); g.strokeStyle = c.text; g.lineWidth = 2; g.beginPath(); g.moveTo(X(s.mean), T + 6); g.lineTo(X(s.mean), B); g.stroke(); g.restore();
          if (s.skew) { g.save(); g.setLineDash([6, 4]); g.strokeStyle = c.green; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X(b.median), T + 6); g.lineTo(X(b.median), B); g.stroke(); g.restore();
            const right = b.median < s.mean; label(g, c, 'median', X(b.median) + (right ? -4 : 4), T + 12, c.green, right ? 'right' : 'left', 11); label(g, c, 'mean', X(s.mean) + (right ? 4 : -4), T + 12, c.text, right ? 'left' : 'right', 11); }
          for (const [k, on] of [['x1', ['below', 'above', 'between'].includes(s.shade)], ['x2', s.shade === 'between']]) if (on && s[k] >= x0 && s[k] <= x1) { g.save(); g.strokeStyle = c.orange; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X(s[k]), T + 6); g.lineTo(X(s[k]), B); g.stroke(); g.restore(); const right = X(s[k]) > c.w - 70; label(g, c, fmt(s[k], 1), X(s[k]) + (right ? -5 : 5), T + 14, c.orange, right ? 'right' : 'left', 12); }
          if (s.shade !== 'none' && A.share > 0) { const mid = clamp((Math.max(A.from, x0) + Math.min(A.to, x1)) / 2, x0, x1); label(g, c, `${fmt(A.share * 100, 1)}%`, X(mid), Math.max(T + 26, Y(b.pdf(mid)) - 14), s.shade.endsWith('sd') ? c.blue : c.orange, 'center', 15); }
        }
        // The readout.
        const pct = v => fmt(v * 100, 1) + '%', z = v => fmt((v - s.mean) / s.sd, 2);
        let out = `Mean ${fmt(s.mean, 1)}, SD ${fmt(s.sd, 1)}`;
        if (s.shade.endsWith('sd')) out += ` · ${pct(A.share)} of values are within ${s.shade[0]} SD (${fmt(A.from, 1)} to ${fmt(A.to, 1)})`;
        else if (s.shade === 'below') out += ` · ${pct(A.share)} are below ${fmt(s.x1, 1)} (z = ${z(s.x1)}), so it's about the ${ordinal(clamp(Math.round(A.share * 100), 1, 99))} percentile`;
        else if (s.shade === 'above') out += ` · ${pct(A.share)} are above ${fmt(s.x1, 1)} (z = ${z(s.x1)})`;
        else if (s.shade === 'between') out += ` · ${pct(A.share)} are between ${fmt(A.from, 1)} and ${fmt(A.to, 1)} (z = ${z(A.from)} to ${z(A.to)})`;
        if (s.skew) out += ` · it leans ${s.skew > 0 ? 'right' : 'left'}: the long tail pulls the mean ${s.skew > 0 ? 'up' : 'down'} to ${fmt(s.mean, 1)}, but the median is ${fmt(b.median, 1)}`;
        if (done > 1) { const m = vals.reduce((p, v) => p + v, 0) / done, sd = Math.sqrt(vals.reduce((p, v) => p + (v - m) ** 2, 0) / (done - 1)); out += ` · random sample of ${done}: mean ${fmt(m, 1)}, SD ${fmt(sd, 1)}`; }
        return out;
      },
    },
    ramp: {
      group: 'Physics', icon: 'up', title: 'Ramp & friction', blurb: 'Forces on a slope: will it slide?', anim: true,
      params: [range('angle', 'Ramp angle', 0, 80, 1, 30, '°'), range('mass', 'Mass', .1, 100, .1, 5, 'kg'), range('mu', 'Friction', 0, 1.5, .01, .2), range('push', 'Push up the ramp', 0, 1000, 1, 0, 'N'),
        range('len', 'Ramp length', 1, 50, .5, 10, 'm', true), select('planet', 'Planet', planetOpts, 'earth'),
        toggle('fbd', 'Show the force arrows', true), toggle('split', 'Split gravity into two parts (along and into the ramp)', true)],
      presets: [['Icy hill (μ = 0.05)', { angle: 20, mu: .05 }], ['Sticky ramp (stays put)', { angle: 25, mu: .6 }], ['Push a crate up', { angle: 20, mass: 40, mu: .3, push: 300 }], ['On the Moon', { planet: 'moon', angle: 35, mu: .1 }]],
      duration(s) { const f = rampForces(s); return f.moves ? clamp(f.T, .6, 12) : 2; },
      draw(g, s, c, t) {
        const f = rampForces(s), th = f.th, cos = Math.cos(th), sin = Math.sin(th);
        // The ramp, as big as fits: from the top-left corner down to the bottom right.
        const big = clamp(Math.min(c.w, c.h) * .26, 34, 100), pl = 26, pr = 26, pt = s.fbd ? Math.round(big * .45 + 16) : 30, pb = s.fbd ? Math.round(big * .85 + 24) : 28, W = c.w - pl - pr, H = c.h - pt - pb, k = Math.min(W / Math.max(cos, .05), H / Math.max(sin, .05));
        const x0 = pl + (W - k * cos) / 2, yb = pt + H, P0 = [x0, yb - k * sin], P1 = [x0 + k * cos, yb];
        if (!c.ghost) {
          g.save(); g.fillStyle = c.ground; g.fillRect(0, yb, c.w, c.h - yb); g.strokeStyle = c.axis; g.lineWidth = 2; g.beginPath(); g.moveTo(0, yb); g.lineTo(c.w, yb); g.stroke();
          g.fillStyle = c.cliff; g.beginPath(); g.moveTo(P0[0], P0[1]); g.lineTo(P1[0], P1[1]); g.lineTo(x0, yb); g.closePath(); g.fill(); g.stroke();
          if (s.angle > 0) { const r = Math.min(34, k * cos * .3); g.beginPath(); g.arc(P1[0], P1[1], r, Math.PI, Math.PI + th); g.stroke(); label(g, c, `${fmt(s.angle, 0)}°`, P1[0] - (r + 16) * Math.cos(th / 2), P1[1] - (r + 10) * Math.sin(th / 2) - 2, c.text, 'center', 12); }
          g.restore();
        }
        // Where the box is: it starts at the top (sliding down) or the bottom (pushed up).
        const now = t == null ? 0 : t, went = f.moves ? clamp(.5 * f.a * now * now / s.len, 0, 1) : 0, d = !f.moves ? .5 : f.dir > 0 ? .3 + .42 * went : .72 - .42 * went; // clear of both ends, so the arrows fit
        const bs = clamp(Math.min(c.w, c.h) * .14, 22, 46), n = [sin, -cos], u = [cos, sin], C = [P0[0] + u[0] * d * k + n[0] * bs / 2, P0[1] + u[1] * d * k + n[1] * bs / 2];
        g.save(); g.translate(C[0], C[1]); g.rotate(th); g.fillStyle = c.ghost ? c.light : '#FF8A3D'; g.strokeStyle = c.ghost ? c.light : '#B84A00'; g.lineWidth = 2.5; rr(g, -bs / 2, -bs / 2, bs, bs, 5); g.fill(); g.stroke(); g.restore();
        if (bs >= 30 && !s.fbd) label(g, c, `${fmt(s.mass, 1)} kg`, C[0], C[1], '#FFFFFF', 'center', 10);
        // The forces, drawn to scale from the middle of the box.
        if (s.fbd && !c.ghost) {
          const sc = big / Math.max(f.W, s.push, 1e-9), at = (v, len) => { const px = Math.sign(len) * Math.max(Math.abs(len) * sc, len ? 16 : 0); return [C[0] + v[0] * px, C[1] + v[1] * px]; };
          const tag = (p, text, col, dx = 0, dy = 0) => label(g, c, text, clamp(p[0] + dx, 40, c.w - 40), clamp(p[1] + dy, 8, c.h - 8), col, 'center', 11); // kept inside the picture
          if (s.split && f.W > 0) { g.save(); g.setLineDash([5, 4]); g.globalAlpha = .6; const a1 = at(u, f.along), a2 = at([-n[0], -n[1]], f.N); arrow(g, C[0], C[1], a1[0], a1[1], c.red); arrow(g, C[0], C[1], a2[0], a2[1], c.red); g.restore();
            if (f.along * sc > 26) tag(at(u, f.along), 'mg sin θ', c.red, 14, 10); if (f.N * sc > 26 && s.angle >= 12) tag(at([-n[0], -n[1]], f.N), 'mg cos θ', c.red, -26, 6); }
          const w = at([0, 1], f.W); arrow(g, C[0], C[1], w[0], w[1], c.red); tag(w, `gravity ${fmt(f.W, 1)} N`, c.red, 0, 10);
          if (f.N * sc > 4) { const p = at(n, f.N); arrow(g, C[0], C[1], p[0], p[1], c.blue); tag(p, `normal ${fmt(f.N, 1)} N`, c.blue, 0, -10); }
          if (Math.abs(f.fr) * sc > 4) { const p = at(u, f.fr); arrow(g, C[0], C[1], p[0], p[1], c.green); const sg = Math.sign(f.fr); tag(p, `friction ${fmt(Math.abs(f.fr), 1)} N`, c.green, sg * u[0] * (bs / 2 + 44), sg * u[1] * (bs / 2 + 44) - 12); } // clear of the box
          if (s.push * sc > 4) { const p = at([-u[0], -u[1]], s.push); arrow(g, C[0], C[1], p[0], p[1], c.purple); tag(p, `push ${fmt(s.push, 0)} N`, c.purple, -8, -12); }
        }
        const head = `Gravity ${fmt(f.W, 1)} N: ${fmt(f.along, 1)} N along the ramp, ${fmt(f.N, 1)} N into it (so the normal force is ${fmt(f.N, 1)} N) · friction can hold up to μN = ${fmt(f.fmax, 1)} N`;
        if (!f.moves) return `${head} · it stays put${s.push ? ' (the push, gravity and friction balance)' : ''} · ${s.push ? '' : `with μ = ${fmt(s.mu)} it starts to slide above ${fmt(f.crit, 1)}° (where tan θ = μ)`}`.replace(/ · $/, '');
        const v = f.a * Math.min(now, f.T);
        return `${head} · it ${f.dir > 0 ? 'slides down' : 'speeds up the ramp'}: a = net force ÷ mass = ${fmt(f.a, 2)} m/s² · it covers the ${fmt(s.len, 1)} m ramp in ${fmt(f.T, 2)} s, reaching ${fmt(f.a * f.T, 2)} m/s${t != null && now < f.T ? ` (now ${fmt(v, 2)} m/s)` : ''}`;
      },
    },
  };
  // ── Data tables (copy into a spreadsheet for a lab report) ──
  const every = (m, n = 25) => { const out = [], step = Math.max(m.end / n, 1 / 60); for (let t = 0; t <= m.end + 1e-9; t += step) out.push(m.at(t)); return out; };
  T.projectile.table = function (s) { return { head: ['Time (s)', 'Distance (m)', 'Height (m)', 'Speed (m/s)'], rows: every(this.model(s)).map(p => [fmt(p.t, 2), fmt(p.x, 2), fmt(Math.max(0, p.y), 2), fmt(Math.hypot(p.vx, p.vy), 2)]) }; };
  T.freefall.table = function (s) { return { head: ['Time (s)', 'Height (m)', 'Speed (m/s)'], rows: every(this.model(s)).map(p => [fmt(p.t, 2), fmt(Math.max(0, p.y), 2), fmt(p.v, 2)]) }; };
  T.pendulum.table = function (s) { const m = this.model(s); m.end = Math.min(10, m.end); return { head: ['Time (s)', 'Angle (°)', 'Swing speed (°/s)'], rows: every(m, 40).map(p => [fmt(p.t, 2), fmt(p.th * 180 / Math.PI, 1), fmt(p.w * 180 / Math.PI, 1)]) }; };
  T.spring.table = function (s) { const m = this.model(s); m.end = Math.min(10, m.end); return { head: ['Time (s)', 'Position (m)', 'Speed (m/s)', 'Spring force (N)'], rows: every(m, 40).map(p => [fmt(p.t, 2), fmt(p.x, 3), fmt(p.v, 3), fmt(-s.k * p.x, 2)]) }; };
  T.interest.table = function (s) { const r = s.r / 100, n = { year: 1, month: 12, day: 365 }[s.every] || 1, monthly = n === 12 ? r / 12 : n === 365 ? Math.pow(1 + r / 365, 365 / 12) - 1 : 0, rows = [[0, money(s.p), money(s.p), money(s.p)]]; let b = s.p; for (let y = 1; y <= s.t; y++) { for (let m = 0; m < 12; m++) { b += s.add; if (monthly) b *= 1 + monthly; } if (!monthly) b *= 1 + r; rows.push([y, money(s.p + s.add * 12 * y), money(b), money(s.p + s.p * r * y + s.add * 12 * y)]); } return { head: ['Year', 'Put in', 'Compound balance', 'Simple balance'], rows }; };
  T.exponential.table = s => ({ head: ['Step', 'Amount', 'Straight-line'], rows: Array.from({ length: s.steps + 1 }, (_, n) => [n, fmt(s.start * Math.pow(1 + s.rate / 100, n), 2), fmt(s.start + s.start * s.rate / 100 * n, 2)]) });
  T.triangle.table = s => { const u = s.unit ? ` (${s.unit})` : '', rows = [];
    if (s.find === 'b') for (let i = 1; i <= 12; i++) { const a = s.c * i / 13; rows.push([fmt(a, 2), fmt(Math.sqrt(s.c * s.c - a * a), 2), fmt(s.c, 2)]); } // slide the foot out: how high now?
    else if (s.find === 'a') for (let i = 1; i <= 12; i++) { const b = s.c * i / 13; rows.push([fmt(Math.sqrt(s.c * s.c - b * b), 2), fmt(b, 2), fmt(s.c, 2)]); } // higher up the wall: how far out?
    else for (let i = 1; i <= 12; i++) { const b = s.b * i / 6; rows.push([fmt(s.a, 2), fmt(b, 2), fmt(Math.hypot(s.a, b), 2)]); }
    return { head: ['Leg a' + u, 'Leg b' + u, 'Long side c' + u], rows }; };
  T.population.table = s => { const r = s.rate / 100, rows = [[0, fmt(s.start, 0), fmt(s.start, 0)]]; let p = s.start, e = s.start; for (let y = 1; y <= s.years; y++) { p += r * p * (1 - p / s.capacity); e *= 1 + r; rows.push([y, fmt(p, 0), fmt(e, 0)]); } return { head: ['Generation', 'With food & space limits', 'Unlimited'], rows }; };
  T.punnett.table = function (s) { const X = this.cross(s), cnt = new Map(), look = new Map(); for (const x of X.g1) for (const y of X.g2) { const b = X.box(x, y); cnt.set(b.text, (cnt.get(b.text) || 0) + 1); look.set(b.text, X.name(b.looks)); } const tot = X.g1.length * X.g2.length; return { head: ['Genotype', `Boxes (of ${tot})`, 'Chance', 'Looks'], rows: [...cnt.keys()].sort().map(k => [k, cnt.get(k), fmt(cnt.get(k) / tot * 100, 2) + '%', look.get(k)]) }; };
  T.normal.table = s => { const b = bell(s), rows = []; for (let i = -6; i <= 6; i++) { const z = i / 2, v = s.mean + z * s.sd; rows.push([fmt(v, 2), fmt(z, 1), fmt(b.cdf(v) * 100, 2) + '%', fmt((1 - b.cdf(v)) * 100, 2) + '%']); } return { head: ['Value', 'z-score', 'Below it', 'Above it'], rows }; };
  T.ramp.table = s => { const rows = []; for (let a = 0; a <= 80; a += 5) { const f = rampForces({ ...s, angle: a }); rows.push([a, fmt(f.along, 2), fmt(f.fmax, 2), f.moves ? (f.dir > 0 ? '' : '−') + fmt(f.a, 2) : '0 (stays put)']); } return { head: ['Angle (°)', 'Gravity along the ramp (N)', 'Friction can hold (N)', 'Acceleration down the ramp (m/s²)'], rows }; };
  T.motion.table = s => { const catchT = s.b > s.a ? s.head / (s.b - s.a) : 4, end = catchT * 1.3, rows = []; for (let i = 0; i <= 20; i++) { const t = end * i / 20; rows.push([fmt(t, 2), fmt(s.head + s.a * t, 2), fmt(s.b * t, 2), fmt(s.head + s.a * t - s.b * t, 2)]); } return { head: [`Time (${s.time})`, `A (${s.unit})`, `B (${s.unit})`, 'Gap'], rows }; };

  // ── Challenges: goals checked live as you move things (done ones are kept on this device).
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const rootsOf = (f, X = 10) => { const out = []; let px = -X, py = f(px); for (let i = 1; i <= 400; i++) { const x = -X + 2 * X * i / 400, y = f(x); if (Number.isFinite(py) && Number.isFinite(y) && py * y <= 0 && py !== y) out.push(px - py * (x - px) / (y - py)); px = x; py = y; } return out; };
  const CHALLENGES = {
    equation: [['Make your graph cross the x-axis at x = 3', s => { try { const m = parseMath(s.eq), env = Object.fromEntries(LETTERS.map(L => [L, s['p_' + L]])); return rootsOf(x => m.f({ ...env, x }), s.xmax).some(r => near(r, 3, .05)); } catch (_) { return false; } }],
      ['Graph two equations that meet at exactly one point', s => { try { if (!s.eq2.trim()) return false; const a = parseMath(s.eq), b = parseMath(s.eq2), env = Object.fromEntries(LETTERS.map(L => [L, s['p_' + L]])); return rootsOf(x => a.f({ ...env, x }) - b.f({ ...env, x }), s.xmax).length === 1; } catch (_) { return false; } }]],
    line: [['Make a line that goes through (2, 7)', s => near(s.m * 2 + s.b, 7, .01)], ['Make a line parallel to y = 3x − 1 (but not the same line)', s => s.m === 3 && s.b !== -1], ['Turn on a second line and make them cross at (1, 4)', s => s.second && s.m !== s.m2 && near(s.m + s.b, 4, .01) && near(s.m2 + s.b2, 4, .01)]],
    parabola: [['Put the vertex at (2, −1)', s => s.a && near(-s.b / (2 * s.a), 2, .01) && near(s.c - s.b * s.b / (4 * s.a), -1, .01)], ['Make a parabola with no x-intercepts that opens up', s => s.a > 0 && s.b * s.b - 4 * s.a * s.c < 0], ['Make it open down and cross at x = −1 and x = 3', s => s.a < 0 && rootsOf(x => s.a * x * x + s.b * x + s.c).length === 2 && rootsOf(x => s.a * x * x + s.b * x + s.c).every(r => near(r, -1, .05) || near(r, 3, .05))]],
    sine: [['Make the period 4π (one wave every 12.57 units)', s => near(s.freq, .5, .001)], ['Make the wave go from −1 up to 5', s => near(s.shift - s.amp, -1, .01) && near(s.shift + s.amp, 5, .01)]],
    exponential: [['Make the amount double about every 4 steps', s => s.rate > 0 && near(Math.log(2) / Math.log(1 + s.rate / 100), 4, .3)], ['Shrink 1000 to under 10 in 10 steps', s => s.start >= 1000 && s.start * Math.pow(1 + s.rate / 100, s.steps) < 10 && s.steps <= 10]],
    triangle: [['Make every side a whole number (but not 3, 4, 5)', s => { const t = T.triangle.solve(s); return !!t && [t.A, t.B, t.C].every(v => Math.abs(v - Math.round(v)) < 1e-9) && !(Math.round(t.C) === 5 && Math.round(t.A * t.B) === 12); }],
      ['Make a 10 ft ladder reach 8 ft up the wall', s => { const t = T.triangle.solve(s); return !!t && near(t.C, 10, .01) && near(t.B, 8, .01); }],
      ['Make the long side exactly twice as long as one leg', s => { const t = T.triangle.solve(s); return !!t && (near(t.C, 2 * t.A, .01) || near(t.C, 2 * t.B, .01)); }]],
    fraction: [['Make a fraction equal to 40%', s => near(s.n / s.d, .4, 1e-9)], ['Make a fraction equal to 2/3 with a bottom of 9', s => s.n === 6 && s.d === 9], ['Make a fraction bigger than 1', s => s.n > s.d]],
    unitcircle: [['Find an angle where sine and cosine are equal', s => near(Math.sin(s.angle * Math.PI / 180), Math.cos(s.angle * Math.PI / 180), .01)], ['Find an angle where cosine is −1', s => near(Math.cos(s.angle * Math.PI / 180), -1, 1e-6)]],
    projectile: [['Land exactly 30 m away (±0.5 m)', s => { const m = T.projectile.model(s), p = m.pts[m.pts.length - 1]; return near(p.x, 30, .5); }], ['Reach a height of 20 m', s => T.projectile.model(s).pts.some(p => p.y >= 20)], ['On the Moon, land 100 m away (±2 m)', s => s.planet === 'moon' && near(T.projectile.model(s).pts.slice(-1)[0].x, 100, 2)]],
    freefall: [['On Earth with no air, find a drop that takes 3 s', s => s.planet === 'earth' && !s.drag && near(T.freefall.model(s).end, 3, .06)], ['Make something land slower than 10 m/s from 50 m or higher', s => s.height >= 50 && T.freefall.model(s).pts.slice(-1)[0].v < 10]],
    pendulum: [['Make one full swing take 2 s on Earth', s => s.planet === 'earth' && near(2 * Math.PI * Math.sqrt(s.length / 9.81), 2, .03)], ['Make a 1 m pendulum swing faster than 1 s', s => s.length === 1 && 2 * Math.PI * Math.sqrt(1 / PLANETS[s.planet][0]) < 1]],
    spring: [['Make one bounce take exactly 1 s', s => near(2 * Math.PI * Math.sqrt(s.mass / s.k), 1, .02)], ['Use a 5 kg mass and still bounce faster than 1 s', s => s.mass >= 5 && 2 * Math.PI * Math.sqrt(s.mass / s.k) < 1]],
    motion: [['Make B catch A after exactly 3 hours', s => s.time === 'h' && s.b > s.a && near(s.head / (s.b - s.a), 3, .01)], ['Make B never catch up', s => s.b <= s.a && s.head > 0]],
    ohm: [['Make exactly 0.5 A flow', s => near(s.volts / (s.ohms * s.bulbs), .5, .001)], ['Light 4 bulbs with a 12 V battery and at least 0.1 A', s => s.bulbs === 4 && s.volts === 12 && s.volts / (s.ohms * 4) >= .1]],
    interest: [['Grow $1,000 into $5,000 (no monthly adds)', s => s.p === 1000 && s.add === 0 && s.p * Math.pow(1 + s.r / 100, s.t) >= 5000], ['Reach $100,000 in 30 years or less', s => { const r = s.r / 100; let b = s.p; for (let y = 0; y < s.t; y++) { b += s.add * 12; b *= 1 + r; } return s.t <= 30 && b >= 100000; }]],
    gas: [['Make the pressure exactly 200 kPa (±2)', s => near(s.mol * 8.314 * s.temp / s.vol, 200, 2)], ['Keep 300 K and 1 mol but go above 500 kPa', s => s.temp === 300 && near(s.mol, 1, 1e-9) && 8.314 * 300 / s.vol > 500]],
    ph: [['Make it exactly neutral (pH 7)', s => { const H = s.va * s.ca, OH = s.vb * s.cb; return s.va + s.vb > 0 && Math.abs(H - OH) < 1e-9; }], ['Make the pH about 3 (±0.1)', s => { const H = s.va * s.ca / 1000, OH = s.vb * s.cb / 1000, V = (s.va + s.vb) / 1000; return H > OH && near(-Math.log10((H - OH) / V), 3, .1); }]],
    wave: [['Make a wavelength of exactly 2 m', s => near(s.speed / s.freq, 2, .01)], ['Add a second wave that cancels the first one out', s => s.two && s.flip && s.freq === s.freq2 && s.amp === s.amp2]],
    orbit: [['Make an orbit that takes 1 year', s => s.speed < Math.SQRT2 && near(Math.sqrt(Math.pow(s.dist / (2 - s.speed * s.speed), 3) / s.star), 1, .03)], ['Make the planet escape the star', s => s.speed >= Math.SQRT2]],
    seasons: [['Find a place and day where the noon sun is straight overhead', s => near(90 - Math.abs(s.lat - s.tilt * Math.sin(2 * Math.PI * (284 + s.day) / 365)), 90, .6)], ['Find a day with 24 hours of daylight', s => { const D = s.tilt * Math.sin(2 * Math.PI * (284 + s.day) / 365) * Math.PI / 180; return -Math.tan(s.lat * Math.PI / 180) * Math.tan(D) <= -1; }]],
    supply: [['Make the price settle at $50 (±1)', s => near(s.d0 - s.ds * (s.d0 - s.s0) / (s.ds + s.ss), 50, 1)], ['Make more than 80 sell', s => (s.d0 - s.s0) / (s.ds + s.ss) > 80]],
    punnett: [['Make every offspring show the dominant look, with one parent carrying a recessive copy', s => !s.two && !s.blend && Math.max(s.p1, s.p2) === 2 && Math.min(s.p1, s.p2) < 2],
      ['Find a cross that gives a 1 : 1 ratio of looks', s => !s.two && !s.blend && s.p1 + s.p2 === 1],
      ['Turn on incomplete dominance and get a 1 : 2 : 1 ratio of looks', s => !s.two && s.blend && s.p1 === 1 && s.p2 === 1],
      ['Get Mendel’s famous 9 : 3 : 3 : 1 with two traits', s => s.two && !s.blend && s.p1 === 1 && s.p2 === 1 && s.q1 === 1 && s.q2 === 1]],
    normal: [['Find the score only 2.5% of people beat', s => s.shade === 'above' && near(T.normal.area(s).share, .025, .002)],
      ['Make a test where 95% of students score between 60 and 100', s => near(bell(s).cdf(100) - bell(s).cdf(60), .95, .005)],
      ['Make the median land below the mean', s => bell(s).median < s.mean - s.sd * .02]],
    ramp: [['With μ = 0.3 and no push, find the steepest angle where the box stays put', s => near(s.mu, .3, 1e-9) && !s.push && Math.tan(s.angle * D) <= .3 && Math.tan((s.angle + 1) * D) > .3],
      ['On Earth with no friction, make it slide at half of g (4.9 m/s²)', s => s.planet === 'earth' && !s.mu && !s.push && near(9.81 * Math.sin(s.angle * D), 4.905, .01)],
      ['With no friction, push a 10 kg box so it stays still on a 30° ramp (±1 N)', s => !s.mu && near(s.mass, 10, 1e-9) && s.angle === 30 && near(s.push, 10 * (PLANETS[s.planet] || PLANETS.earth)[0] * .5, 1)]],
    probability: [['Flip a coin 1000 times or more', s => s.kind === 'coin' && s.trials >= 1000], ['Roll two dice 500 times and look for the most common sum', s => s.kind === 'twodice' && s.trials >= 500]],
    population: [['Make it reach half its capacity by generation 10', s => { const r = s.rate / 100; let p = s.start; for (let y = 1; y <= 10; y++) p += r * p * (1 - p / s.capacity); return s.logistic && p >= s.capacity / 2; }], ['Turn off the limit and pass 1,000,000', s => !s.logistic && s.start * Math.pow(1 + s.rate / 100, s.years) > 1e6]],
  };
  const DONE_KEY = 'knoxSimChallenges.v1';
  const doneSet = () => { try { return new Set(JSON.parse(localStorage.getItem(DONE_KEY) || '[]')); } catch (_) { return new Set(); } };
  const markDone = id => { const d = doneSet(); d.add(id); try { localStorage.setItem(DONE_KEY, JSON.stringify([...d])); } catch (_) {} };

  const GROUPS = ['Math', 'Physics', 'Chemistry', 'Earth', 'Money', 'Chance', 'Biology'];
  const ORDER = ['equation', 'projectile', 'line', 'parabola', 'triangle', 'fraction', 'interest', 'probability', 'freefall', 'pendulum', 'spring', 'motion', 'ohm', 'sine', 'exponential', 'unitcircle', 'population', 'gas', 'ph', 'wave', 'orbit', 'seasons', 'supply', 'punnett', 'normal', 'ramp'];
  const COMMON = [range('speedx', 'Playback speed', .25, 3, .25, 1, '×', true), toggle('grid', 'Show the grid', true), toggle('labels', 'Show labels and numbers', true)];
  const paramsOf = id => [...T[id].params, ...COMMON.filter(p => p.k !== 'speedx' || T[id].anim)];
  const defaults = id => Object.fromEntries(paramsOf(id).map(p => [p.k, p.v]));
  function cleanValues(id, vals) {
    const s = defaults(id);
    for (const p of paramsOf(id)) {
      const v = vals?.[p.k]; if (v == null) continue;
      if (p.type === 'range') { const n = Number(v); if (Number.isFinite(n)) s[p.k] = clamp(Math.round(n / p.step) * p.step, p.min, p.max); }
      else if (p.type === 'text') s[p.k] = String(v).slice(0, 200);
      else if (p.type === 'toggle') s[p.k] = v === true || v === 1 || v === '1' || v === 'true';
      else if (p.type === 'select' && p.options.some(o => o[0] === String(v))) s[p.k] = String(v);
    }
    // A second line/fraction the builder filled in should show.
    if (id === 'line' && (vals?.m2 != null || vals?.b2 != null) && vals?.second == null) s.second = true;
    if (id === 'fraction' && (vals?.n2 != null || vals?.d2 != null) && vals?.compare == null) s.compare = true;
    return s;
  }
  const canUse = id => T[id].free || paid();
  // txt: a range shown as words (Punnett: 0/1/2 → yy/Yy/YY). span: a range whose ends follow other settings (the bell curve's values stay within 4 SD).
  const lim = (p, s) => { if (!p.span) return [p.min, p.max]; const q = v => clamp(Math.round(v / p.step) * p.step, p.min, p.max); return p.span(s).map(q); };
  const unitFmt = (p, v, s) => p.txt ? p.txt(v, s || {}) : p.unit === '$' ? '$' + fmt(v) : fmt(v) + (p.unit ? (/^[°%×]/.test(p.unit) ? '' : ' ') + p.unit : '');

  // ── Saved sims (this device, per account) ────────────────────────────────
  const saveKey = () => 'knoxSimLab.v1:' + (window.currentUser?.uid || 'guest');
  const readSaved = () => { try { const v = JSON.parse(localStorage.getItem(saveKey()) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
  const writeSaved = list => { try { localStorage.setItem(saveKey(), JSON.stringify(list)); return true; } catch (_) { return false; } };

  // ── The page ─────────────────────────────────────────────────────────────
  // Knox builds it settings (like Flashcards' Make with Knox options).
  const buildOpts = { kind: 'auto', level: 'Any', steps: false, compare: false };
  const LEVELS = ['Any', 'Elementary', 'Middle school', 'High school', 'College'];
  const planTag = t => t === 'mega' ? '<span class="fc-plus-tag mega">💎 Mega</span>' : '<span class="fc-plus-tag">⚡ Plus</span>';
  let pendingUpsell = null; // a plan note that stays while you're on the page
  let host = null, tab = 'home', editor = null, buildBusy = false, buildMsg = '', lastPrompt = '', buildCtl = null;
  const EXAMPLES = ['A soccer ball kicked at 25 m/s off a 30 m cliff', 'Dropping a feather and a rock on the Moon', 'Saving $50 a month at 7% for 30 years', 'Rolling two dice 1000 times', 'Where y = 2x + 1 and y = -x + 7 cross', 'A 3 m pendulum on Mars', 'How fast rabbits grow with limited food', 'Crossing two Yy pea plants', 'Test scores with a mean of 75 and SD of 8', 'A 10 kg box on a 30° ramp with friction'];
  // Like Flashcards: coming back to Simulations starts on the Lab home (fresh),
  // and anything you'd lose — a sim Knox just built, or your own scene with
  // changes — asks before you leave it.
  let guard = null, fromCard = null; // guard() → true while leaving would lose something
  const unsaved = () => { try { return !!guard?.(); } catch (_) { return false; } };
  async function okToLeave(kind = 'leave') {
    if (!unsaved()) return true;
    const active = editor, owner = saveKey();
    const yes = await ask(kind === 'back'
      ? { title: 'Discard your changes?', body: 'Your simulation has changes that aren’t saved yet. If you go back now, they’ll be lost.', ok: 'Discard', cancel: 'Keep editing', danger: true }
      : { title: 'Leave without saving?', body: 'Your simulation has changes that aren’t saved yet. If you leave now, they’ll be lost.', ok: 'Leave', cancel: 'Keep editing', danger: true });
    if (!yes || active !== editor || owner !== saveKey()) return false;
    guard = null;
    return true;
  }
  function show(h, fresh) {
    host = h; editor?.stop(); editor = null; closeMenu();
    if (fresh) { tab = 'home'; pendingUpsell = null; buildMsg = ''; if (buildBusy) { buildCtl?.abort(); buildCtl = null; buildBusy = false; } }
    renderHome(); openPendingShare();
  }
  // Open in Lab (from an Ask Knox or Learn answer): straight to the sim — no
  // Lab home flashing first — with a way back to the answer.
  function openIn(h, id, vals, meta = {}, card = null) {
    host = h; editor?.stop(); editor = null; closeMenu();
    tab = 'home'; pendingUpsell = null; if (buildBusy) { buildCtl?.abort(); buildCtl = null; buildBusy = false; }
    if (!T[id]) { renderHome(); return; }
    fromCard = card; open(id, vals, meta);
  }
  function close() {
    editor?.stop(); editor = null; guard = null; fromCard = null; pub = null;
    buildCtl?.abort(); buildCtl = null; buildBusy = false;
    closeMenu();
  }
  async function backToAnswer() {
    const card = fromCard, active = editor;
    if (!await okToLeave('back') || editor !== active) return;
    close();
    if (history.state?.knoxSection === 'sims') history.back();
    else {
      window.closeSims?.();
      document.querySelectorAll('.sidebar-quicknav-link').forEach(el => el.classList.toggle('sidebar-nav-active', (el.dataset.nav || el.dataset.mobileNav) === (window._learnModeActive ? 'learn' : 'chat')));
    }
    setTimeout(() => { if (card?.isConnected) card.scrollIntoView({ block: 'center' }); }, 90);
  }
  function costLine() {
    const t = tier();
    return t === 'mega' ? '💎 Mega Knox — up to 100 Knox builds a day, every simulation and setting, unlimited saves and Compare runs.'
      : t === 'plus' && window._knoxBar ? '⚡ Knox Plus — each Knox build uses about 1% of your study bar, every simulation and setting, 25 saves. 💎 Mega Knox has no bar and adds Compare runs.'
      : t === 'plus' ? '⚡ Knox Plus — up to 20 Knox builds a day, every simulation and setting, 25 saves. 💎 Mega Knox adds 100 builds a day and Compare runs.'
      : window._knoxBar ? 'Free — each Knox build uses 6% of your study bar; the 6 starter simulations; 3 saves. ⚡ Knox Plus unlocks every simulation and setting.'
      : 'Free — each Knox build uses 6% of your study bar and the 6 starter simulations; 3 saves. ⚡ Knox Plus unlocks every simulation and setting and 20 builds a day.';
  }
  // ── Pieces shared with Flashcards (flashcards.css): the header, way cards,
  // deck cards, boxes, chips and buttons — so the Lab looks like the rest of Knox.
  const FLAV = { Math: 'blue', Physics: 'orange', Chemistry: 'purple', Earth: 'green', Money: 'green', Chance: 'purple', Biology: 'green' };
  const flavorOf = type => type === 'custom' ? 'orange' : FLAV[T[type]?.group] || 'orange';
  const iconOf = type => type === 'custom' ? 'pencil' : T[type]?.icon || 'sliders';
  const kindOf = type => type === 'custom' ? 'Made from scratch' : T[type]?.title || 'Simulation';
  const B = (label, attrs = '', cls = '') => `<button type="button" class="fc-btn ${cls}" ${attrs}>${label}</button>`;
  const head = (badge, title, sub) => `<header class="fc-head"><div class="fc-badges"><span class="fc-badge">${badge}</span></div><h1 class="fc-title" tabindex="-1">${title}</h1>${sub ? `<p class="fc-sub">${sub}</p>` : ''}</header>`;
  const topbar = (left, right = '') => `<div class="fc-topbar sl-topbar">${left}${right ? `<div class="fc-topbar-right">${right}</div>` : '<span></span>'}</div>`;
  const backBtn = B('← Simulation Lab', 'data-tab="home"', 'ghost');
  const backLabel = () => tab === 'community' ? '← Community' : tab === 'build' ? '← Knox builds it' : '← Simulation Lab';
  const accentLast = t => { const w = esc(t).trim().split(/\s+/); return w.length > 1 ? `${w.slice(0, -1).join(' ')} <span class="accent">${w[w.length - 1]}</span>` : `<span class="accent">${w[0]}</span>`; };
  const pick = (attrs, flavor, icon, title, sub, extra = '', tags = '') => `<button type="button" class="sl-pick" data-flavor="${flavor}" ${attrs}><span class="sl-pick-circle" aria-hidden="true">${ki(icon, false)}</span><span class="sl-pick-text"><b>${title}</b><small>${sub}</small>${tags ? `<span class="sl-pick-tags">${tags}</span>` : ''}</span>${extra}</button>`;
  // Knox's own simulations wear this sticker in Community (student ones say "By a Knox student").
  const KNOX_STICKER = '<span class="sl-knox"><img src="/knox-logo-square.jpg?v=fox3" alt="">Made by Knox</span>';
  const chipB = (label, attrs, on) => `<button type="button" class="fc-chip${on ? ' on' : ''}" ${attrs}>${label}</button>`;
  const searchBox = (id, label, ph, val) => `<div class="fc-search-wrap sl-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input class="sl-input" id="${id}" type="search" aria-label="${label}" placeholder="${ph}" value="${esc(val)}"></div>`;
  const empty = (title, text, btn = '') => `<div class="fc-empty"><h2>${title}</h2><p class="fc-sub">${text}</p>${btn ? `<div class="fc-toolbar" style="margin-top:14px">${btn}</div>` : ''}</div>`;

  // Knox's own pop-up (the Flashcards one): a question, an optional name box, two buttons.
  function ask({ title, body = '', input = null, ok = 'OK', cancel = 'Cancel', danger = false }) {
    return new Promise(resolve => {
      const prev = document.activeElement, wrap = document.createElement('div');
      wrap.className = 'fc-modal sl-modal'; wrap.dataset.way = host?.closest('#simsPanel')?.dataset.way || ''; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'slModalTitle');
      wrap.innerHTML = `<div class="fc-modal-card"><img src="/knox-logo-square.jpg?v=fox3" alt=""><h2 id="slModalTitle">${esc(title)}</h2>${body ? `<p>${esc(body)}</p>` : ''}
        ${input != null ? `<input class="sl-input sl-modal-input" type="text" maxlength="40" value="${esc(input)}" aria-label="Name">` : ''}
        <div class="fc-modal-actions"><button type="button" class="fc-btn" data-r="0">${esc(cancel)}</button><button type="button" class="fc-btn ${danger ? 'danger-solid' : 'primary'}" data-r="1">${esc(ok)}</button></div></div>`;
      const field = wrap.querySelector('.sl-modal-input');
      const done = v => { wrap.remove(); document.removeEventListener('keydown', onKey, true); prev?.focus?.({ preventScroll: true }); resolve(v); };
      const yes = () => { if (field && !field.value.trim()) { field.focus(); return; } done(field ? field.value.trim().slice(0, 40) : true); };
      const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); done(null); } else if (e.key === 'Enter' && field && document.activeElement === field) { e.preventDefault(); yes(); } };
      wrap.addEventListener('click', e => { const r = e.target.closest('[data-r]'); if (r) r.dataset.r === '1' ? yes() : done(null); else if (e.target === wrap) done(null); });
      document.addEventListener('keydown', onKey, true);
      document.body.append(wrap);
      (field || wrap.querySelector('[data-r="1"]')).focus(); if (field) field.select();
    });
  }

  function renderHome(keepScroll) {
    if (!host) return;
    editor?.stop(); editor = null; guard = null; fromCard = null;
    const top = host.scrollTop;
    const saved = readSaved();
    if (!['home', 'build', 'community'].includes(tab)) tab = tab === 'play' ? 'community' : 'home';
    let html;
    if (tab === 'build' && buildBusy) {
      html = `<div class="fc-wrap center sl-wrap"><div class="fc-loading"><img src="/knox-logo-square.jpg?v=fox3" alt=""><h2>Knox is building your simulation…</h2><p class="fc-sub">This usually takes 5–20 seconds.</p><div class="fc-dots"><span></span><span></span><span></span></div><div class="fc-toolbar" style="margin-top:18px">${B('Cancel', 'data-build-cancel', 'ghost small')}</div></div></div>`;
    } else if (tab === 'build') {
      html = `<div class="fc-wrap sl-wrap">${head(`${ki('spark', false)} Knox builds it`, `Tell Knox what you want to <span class="accent">see.</span>`, 'Knox picks the right simulation and fills in your numbers. You can change everything after.')}
        ${topbar(backBtn)}
        <div class="fc-make sl-box">
          <label class="fc-field-label" for="slPrompt">What do you want to see?</label>
          <textarea id="slPrompt" class="sl-input sl-textarea" maxlength="500" placeholder="e.g. A basketball thrown at 8 m/s at 50° from 2 m up — does it reach a hoop 5 m away?">${esc(lastPrompt)}</textarea>
          <span class="fc-field-label sl-label-gap">Try one</span>
          <div class="fc-chips fc-examples">${EXAMPLES.map(e => chipB(esc(e), `data-example="${esc(e)}"`)).join('')}</div>
          <div class="fc-make-opts">
            <div><span class="fc-field-label">What kind?</span><div class="fc-chips">${[['auto', 'Let Knox pick'], ['ready', 'Ready-made'], ['scratch', 'From scratch']].map(([v, l]) => v === 'scratch' && !paid() ? chipB(`${l} ${planTag('plus')}`, 'data-upgrade title="Knox Plus builds scenes from scratch"') : chipB(l, `data-bopt="kind" data-v="${v}"`, buildOpts.kind === v)).join('')}</div></div>
            <div><span class="fc-field-label">Grade level</span><div class="fc-chips">${LEVELS.map(l => l !== 'Any' && !paid() ? chipB(`${l} ${planTag('plus')}`, 'data-upgrade title="Knox Plus picks a grade level"') : chipB(l, `data-bopt="level" data-v="${l}"`, buildOpts.level === l)).join('')}</div></div>
          </div>
          ${[['steps', 'Step-by-step explanation', 'Knox works it out with your numbers, one step at a time.'], ['compare', 'Compare two setups', 'Knox adds a second run to compare — like Earth vs the Moon.']].map(([k, t, sub]) => tier() === 'mega'
            ? `<label class="fc-switch"><input type="checkbox" data-bswitch="${k}"${buildOpts[k] ? ' checked' : ''}><span class="fc-switch-track" aria-hidden="true"></span><span><b>${t}</b><small>${sub}</small></span></label>`
            : `<button type="button" class="fc-switch sl-switch-locked" data-upgrade><span class="fc-switch-track" aria-hidden="true"></span><span><b>${t} ${planTag('mega')}</b><small>${sub}</small></span></button>`).join('')}
          ${buildMsg ? `<p class="sl-msg" role="status">${buildMsg}</p>` : ''}
          <div class="fc-toolbar" style="margin-top:20px">${B(`${ki('spark', false)} Build it${tier() === 'free' ? (window._knoxBar ? ' · 6% of your bar' : ' · 2 credits') : ''}`, 'data-build', 'primary')}</div>
          <p class="fc-note" style="margin-top:14px">Knox can make mistakes — check the numbers before you use them for homework.</p>
        </div>
        <p class="fc-note">${costLine()}</p></div>`;
    } else if (tab === 'community') {
      if (!community.loaded && !community.busy && !community.error) loadCommunity();
      const groupOf = x => x.type === 'custom' ? 'Made from scratch' : T[x.type]?.group || '';
      const q = community.q.trim().toLowerCase(), filtering = !!q || community.group !== 'All', done = doneSet();
      const knox = ORDER.filter(id => (community.group === 'All' || T[id].group === community.group) && (!q || (T[id].title + ' ' + T[id].blurb + ' ' + T[id].group).toLowerCase().includes(q)));
      const knoxShown = filtering || community.allKnox ? knox : knox.slice(0, matchMedia('(max-width: 720px)').matches ? 4 : 9);
      const shown = community.list.filter(x => (community.group === 'All' || groupOf(x) === community.group) && (!q || (x.title + ' ' + (x.desc || '') + ' ' + (T[x.type]?.title || '')).toLowerCase().includes(q)));
      const sorts = [['new', 'Newest'], ['played', 'Most played'], ['top', 'Most liked']];
      const knoxCard = id => { const n = (CHALLENGES[id] || []).length, got = (CHALLENGES[id] || []).filter((_, i) => done.has(id + i)).length;
        return pick(`data-open="${id}"`, flavorOf(id), T[id].icon, esc(T[id].title), esc(T[id].blurb) + (got ? ` · ${got}/${n} challenges done` : ` · ${n} challenges`), canUse(id) ? '' : tag('plus'), KNOX_STICKER); };
      const studentCard = x => pick(`data-csim="${x.id}"`, flavorOf(x.type), iconOf(x.type), esc(x.title), esc(x.desc || (x.type === 'custom' ? 'Made from scratch' : T[x.type]?.title || '')), '',
        `<span class="sl-by">${x.mine ? 'Yours' : 'By a Knox student'} · ${x.plays} play${x.plays === 1 ? '' : 's'} · ♥ ${x.likes}</span>`);
      html = `<div class="fc-wrap sl-wrap">${head(`${ki('globe', false)} Community`, `Sims from <span class="accent">everyone.</span>`, 'Knox’s own simulations — each with challenges — and ones Knox students made. Play any of them.')}
        ${topbar(backBtn)}
        <div class="fc-cm">
        <div class="sl-filter-row">${searchBox('slCmSearch', 'Search simulations', 'Search — e.g. moon, pendulum, savings…', community.q)}<select class="sl-input sl-select kx-select" data-kx="pill" id="slCmGroup" aria-label="Subject"><option value="All">Every subject</option>${[...GROUPS, 'Made from scratch'].map(g => `<option${community.group === g ? ' selected' : ''}>${g}</option>`).join('')}</select></div>
        ${community.note ? `<p class="sl-msg" role="status">${esc(community.note)}</p>` : ''}
        ${community.group === 'Made from scratch' ? '' : `<section class="sl-cm-sec"><div class="sl-sec-head"><h2>Made by Knox</h2><span class="fc-pill">${knox.length}</span></div>
          ${knox.length ? `<div class="sl-picks">${knoxShown.map(knoxCard).join('')}</div>${knoxShown.length < knox.length ? `<div class="fc-toolbar" style="margin-top:16px">${B(`Show all ${knox.length}`, 'data-allknox', 'small')}</div>` : ''}` : empty('None of Knox’s match that', 'Try a different word or subject.')}</section>`}
        <section class="sl-cm-sec"><div class="sl-sec-head"><h2>Made by students</h2><div class="fc-chips">${sorts.map(([v, l]) => chipB(l, `data-csort="${v}"`, community.sort === v)).join('')}</div></div>
        ${community.error && !community.busy ? empty('Student sims didn’t load', esc(community.error), B('Try again', 'data-cretry', 'primary small'))
          : shown.length ? `<div class="sl-picks">${shown.map(studentCard).join('')}</div>`
          : community.list.length ? empty('No student sims match that', 'Try a different word or subject.')
          : empty('No student sims yet', 'Be the first: open a simulation, set it up, and press Publish.')}</section>
        <p class="fc-note">Student sims are checked for school-friendly words, and names are never shown. See something wrong? Open it and press Report — 3 reports take it down until we check it.</p></div></div>`;
    } else {
      // Home: the ways in (like Flashcards), then your saved sims as cards (like decks).
      const way = (t, flavor, icon, title, text) => `<button type="button" class="fc-way" data-tab="${t}" data-flavor="${flavor}"><span class="fc-way-icon" aria-hidden="true">${ki(icon, false)}</span><b>${title}</b><span>${text}</span></button>`;
      const max = SAVE_MAX[tier()];
      html = `<div class="fc-wrap center sl-wrap">${head(`<svg class="bdg-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 20h18"/><path d="M5 17c3-9 11-9 14 0"/><circle cx="12" cy="9" r="2.2"/></svg> Simulation Lab`, 'Play with<br><span class="accent">math &amp; science.</span>', 'Have Knox build one, make your own, or play one from Community — then move the sliders and watch what happens.')}
        <div class="fc-ways${saved.length ? ' has-decks' : ''}">
          ${way('build', 'orange', 'spark', 'Knox builds it', 'Describe what you want to see, and Knox sets it up with your numbers.')}
          ${way('make', 'green', 'pencil', 'Make your own', 'Build one from scratch with balls, ramps, springs, targets, sliders and graphs.').replace('data-tab="make"', 'data-make="empty"')}
          ${way('community', 'blue', 'globe', 'Community', `${ORDER.length} simulations made by Knox, with challenges — and ones students made.`)}
        </div>
        <div class="fc-toolbar fc-toolbar-quiet">${B(`${PI.dice} Surprise me`, 'data-surprise', 'ghost small')}</div>
        <p class="fc-sync-note">💻 Your sims save on this device${max === Infinity ? '' : ` · ${saved.length} of ${max} saved`}.</p>
        ${saved.length ? `<section class="sl-cm-sec sl-mine"><div class="sl-sec-head"><h2>My sims</h2><span class="fc-pill">${saved.length}</span></div>
            <div class="sl-picks">${saved.map((x, i) => `<div class="sl-card-wrap">${pick(`data-saved="${i}"`, flavorOf(x.type), iconOf(x.type), esc(x.title), `${esc(kindOf(x.type))} · ${new Date(x.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`)}
              <span class="sl-menu-wrap sl-dots-wrap"><button type="button" class="sl-dots" data-menu="saved" data-i="${i}" aria-haspopup="menu" aria-expanded="false" aria-label="More for ${esc(x.title)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></svg></button></span></div>`).join('')}</div></section>`
          : `<div class="fc-empty fc-empty-start sl-start"><img src="/knox-logo-square.jpg?v=fox3" alt=""><div><h2>Your next “Whoa!” starts here.</h2><p class="fc-sub">Pick a way to make your first simulation above, or tap Surprise me to see one in action.</p></div></div>`}
        <p class="fc-note">Sims stay in this browser. Copy a link or publish one to Community to keep it somewhere else too.</p>
        </div>`;
    }
    setWay(tab === 'build' ? 'build' : tab === 'community' ? 'community' : '');
    host.innerHTML = fill(html);
    window.knoxSelect?.enhance(host);
    if (pendingUpsell) upsell(...pendingUpsell);
    host.scrollTop = keepScroll ? top : 0;
  }
  // Like Flashcards: a page you reach from a way card wears that card's color
  // (Knox builds it orange, Make your own green, Community blue); the rest is Lab yellow.
  function setWay(way) { const panel = host?.closest('#simsPanel'); if (panel) panel.dataset.way = way; }

  async function build() {
    const box = $('#slPrompt', host), prompt = (box?.value || '').trim(); lastPrompt = prompt;
    if (prompt.length < 3) { buildMsg = 'Tell Knox what you want to see first.'; renderHome(); return; }
    const user = window.currentUser;
    if (!user?.getIdToken) { window.openAuthModal?.('signup'); buildMsg = 'Sign in so Knox can build it for you.'; renderHome(); return; }
    // The Flashcards loading screen while Knox builds it (Cancel stops waiting).
    const ctl = new AbortController(); buildCtl = ctl;
    buildBusy = true; buildMsg = ''; renderHome();
    try {
      const r = await fetch('/api/me?route=sim-build', { method: 'POST', signal: ctl.signal, headers: { Authorization: 'Bearer ' + await user.getIdToken(), 'Content-Type': 'application/json' }, body: JSON.stringify({ localDay: dayKey(), prompt, kind: buildOpts.kind, level: buildOpts.level === 'Any' ? '' : buildOpts.level, steps: buildOpts.steps, compare: buildOpts.compare }) });
      const j = await r.json().catch(() => ({}));
      if (buildCtl !== ctl || tab !== 'build') return; // cancelled, or you went somewhere else
      if (j.care && window.knoxCare) { buildBusy = false; renderHome(); window.knoxCare.open(j.care); return; } // real help instead (care-help.js)
      if (r.ok && j.boardRoll) window.knoxBoard?.earned?.(j); // Knox's Board Game: a sim Knox builds counts as studying
      if (r.ok && j.sim?.type === 'custom' && j.sim.scene) { buildBusy = false; if (typeof j.creditsLeft === 'number' || j.bar) window.knoxRefreshPlan?.(); openBuilder(j.sim.scene, { explain: j.sim.explain, steps: j.sim.steps, fromBuild: true }); return; }
      if (!r.ok || !j.sim || !T[j.sim.type]) throw Object.assign(new Error(j.error || 'Knox couldn’t build that one. Try saying it another way.'), { upgrade: j.upgrade });
      buildBusy = false;
      if (typeof j.creditsLeft === 'number' || j.bar) window.knoxRefreshPlan?.();
      open(j.sim.type, j.sim.values, { title: j.sim.title, explain: j.sim.explain, prompt, fromBuild: true, steps: j.sim.steps, compare: j.sim.compare ? { values: j.sim.compare, label: j.sim.compareLabel } : null });
    } catch (e) {
      if (buildCtl !== ctl || e.name === 'AbortError') return;
      buildBusy = false; buildMsg = esc(e.message) + (e.upgrade && !window.knoxNativeApp ? ' <button type="button" class="sl-link" data-upgrade>See plans</button>' : ''); renderHome();
    }
  }

  // The student's own day (Knox's Board Game counts rolls per study day, api/_board.js).
  function dayKey(t = new Date()) { return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }

  // ── Community (api/_sim-community.js) ────────────────────────────────────
  const community = { sort: 'new', group: 'All', q: '', list: [], loaded: false, busy: false, error: '', note: '', allKnox: false };
  async function communityApi(method, body, query = '') {
    const u = window.currentUser, headers = {};
    if (u?.getIdToken) headers.Authorization = 'Bearer ' + await u.getIdToken();
    if (body) headers['Content-Type'] = 'application/json';
    const r = await fetch('/api/me?route=sim-community' + query, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'The Community is busy right now. Please try again.');
    return j;
  }
  async function loadCommunity() {
    community.busy = true; community.error = ''; if (tab === 'community') renderHome(true);
    try { community.list = (await communityApi('GET', null, '&sort=' + community.sort)).sims || []; community.loaded = true; }
    catch (e) { community.error = e.message; }
    community.busy = false; if (tab === 'community' && !editor) renderHome(true);
  }
  // Sorting re-orders what's on screen right away, then quietly fetches that sort's list.
  function sortCommunity() { const k = community.sort === 'top' ? 'likes' : community.sort === 'played' ? 'plays' : 'createdAt'; community.list = [...community.list].sort((a, b) => (b[k] || 0) - (a[k] || 0)); }
  async function refreshCommunity() {
    const sort = community.sort;
    try {
      const list = (await communityApi('GET', null, '&sort=' + sort)).sims || [];
      if (community.sort !== sort) return;
      const same = list.length === community.list.length && list.every((x, i) => x.id === community.list[i].id && x.plays === community.list[i].plays && x.likes === community.list[i].likes);
      community.list = list; community.loaded = true; community.error = '';
      if (!same && tab === 'community' && !editor && !pub) renderHome(true);
    } catch (_) {}
  }
  async function openCommunity(id) {
    try {
      const { sim } = await communityApi('GET', null, '&id=' + encodeURIComponent(id));
      communityApi('POST', { action: 'play', id }).catch(() => {});
      const meta = { title: sim.title, community: { id, liked: sim.liked, likes: sim.likes, mine: sim.mine }, explain: sim.desc };
      if (sim.type === 'custom') openBuilder(sim.values, meta); else open(sim.type, sim.values, meta);
    } catch (e) { community.note = e.message; tab = 'community'; renderHome(true); }
  }
  // Publish: a small form over the page (title, a short description, a promise).
  // Publish to Community: its own page, like Flashcards' (not a pop-up).
  let pub = null;
  function publishSim(item, back) {
    if (!window.currentUser) { window.openAuthModal?.('signup'); return; }
    const needsSave = unsaved(), card = fromCard;
    editor?.stop(); editor = null;
    guard = needsSave ? () => true : null;
    pub = { item, back: () => { fromCard = card; back(); } };
    setWay('');
    host.innerHTML = fill(`<div class="fc-wrap sl-wrap">${head(`${ki('globe', false)} Publish to Community`, `Share <span class="accent">${esc(item.title || 'your sim')}</span> with everyone.`, 'Anyone can find it in Community and play it. Your name is never shown.')}
      ${topbar(B('← Back', 'data-pub-back', 'ghost'))}
      <div class="fc-make sl-box">
        <label class="fc-field-label" for="slPubTitle">Title</label>
        <input id="slPubTitle" type="text" class="sl-input" maxlength="40" value="${esc(item.title || '')}">
        <label class="fc-field-label" for="slPubDesc" style="margin-top:16px">What should people try? <span class="sl-opt">(optional)</span></label>
        <textarea id="slPubDesc" class="sl-input sl-textarea" rows="2" maxlength="200" placeholder="e.g. Can you get the ball into the hoop on the Moon?"></textarea>
        <label class="fc-switch"><input type="checkbox" id="slPubOk"><span class="fc-switch-track" aria-hidden="true"></span><span><b>It’s school-friendly</b><small>No bad words, and no personal info — no names, links or phone numbers.</small></span></label>
        <p class="sl-msg" id="slPubMsg" hidden></p>
        <div class="fc-toolbar" style="margin-top:20px">${B(`${ki('globe', false)} Publish`, 'data-pub-go', 'primary')}</div>
        <p class="fc-note" style="margin-top:14px">Knox checks the words first, so this takes a few seconds · up to 10 a day.</p>
      </div></div>`);
    host.scrollTop = 0;
  }
  async function publishGo(b) {
    if (!pub) return;
    const msg = $('#slPubMsg', host), say = t => { msg.textContent = t; msg.hidden = false; };
    if (!$('#slPubOk', host)?.checked) { say('Turn on “It’s school-friendly” first.'); return; }
    b.disabled = true; b.textContent = 'Checking…'; msg.hidden = true;
    const current = pub;
    try {
      await communityApi('POST', { action: 'publish', sim: { type: current.item.type, values: current.item.values, title: $('#slPubTitle', host).value, desc: $('#slPubDesc', host).value } });
      community.loaded = false;
      if (pub !== current) return;
      pub = null;
      if (unsaved()) current.back();
      else { community.sort = 'new'; tab = 'community'; renderHome(); }
      toast('Published! It’s in Community now.');
    } catch (err) { if (pub === current) { say(err.message); b.disabled = false; b.innerHTML = fill(`${ki('globe', false)} Publish`); } }
  }

  // Small Knox menus (the dropdown's look) for Share and a sim card's ⋯.
  function closeMenu() { host?.querySelectorAll('.sl-menu').forEach(m => { const w = m.parentElement; w?.classList.remove('is-open'); w?.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', 'false'); m.remove(); }); }
  function openMenu(btn, items) {
    const wrap = btn.closest('.sl-menu-wrap'); if (!wrap) return;
    const was = wrap.classList.contains('is-open'); closeMenu(); if (was) return;
    const m = document.createElement('div'); m.className = 'kx-menu sl-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = fill(items.filter(Boolean).map(([label, attrs, cls = '']) => `<button type="button" class="kx-opt ${cls}" role="menuitem" ${attrs}><span>${label}</span></button>`).join(''));
    wrap.append(m); wrap.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true');
    const box = host.getBoundingClientRect(), r = m.getBoundingClientRect(); if (r.bottom > box.bottom - 8) m.classList.add('up');
    m.querySelector('.kx-opt')?.focus({ preventScroll: true });
  }
  document.addEventListener('pointerdown', e => { if (host && !e.target.closest('.sl-menu-wrap')) closeMenu(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && host?.querySelector('.sl-menu')) { const t = host.querySelector('.sl-menu-wrap.is-open [aria-expanded]'); closeMenu(); t?.focus(); } });

  // Mega "Step-by-step explanation": Knox's working, under the picture.
  const stepsBox = steps => Array.isArray(steps) && steps.length ? `<div class="sl-steps"><span class="fc-field-label">How Knox worked it out</span><ol>${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>` : '';
  const communityFoot = c => c ? `<div class="fc-cm-foot sl-cm-foot"><span class="fc-pill">${c.mine ? 'Yours' : 'By a Knox student'}</span><span class="sl-flex"></span>${B(`♥ ${c.likes}`, `data-clike="${c.id}"`, 'ghost small' + (c.liked ? ' on' : ''))}${c.mine ? B('Take it down', `data-cdown="${c.id}"`, 'ghost small danger') : B('Report', `data-creport="${c.id}"`, 'ghost small danger')}</div>` : '';
  async function communityAction(b) {
    try {
      if (b.dataset.clike) { const r = await communityApi('POST', { action: 'like', id: b.dataset.clike }); b.innerHTML = fill(`♥ ${r.likes}`); b.classList.toggle('on', r.liked); community.loaded = false; }
      else if (b.dataset.creport) { if (!await ask({ title: 'Report this simulation?', body: 'Tell us if it has something that isn’t school-friendly. 3 reports take it down until a person checks it.', ok: 'Report', danger: true })) return; await communityApi('POST', { action: 'report', id: b.dataset.creport, reason: 'student report' }); b.textContent = 'Reported — thanks'; b.disabled = true; }
      else if (b.dataset.cdown) { if (!await ask({ title: 'Take it down?', body: 'It leaves Community sims. It stays on your Lab home if you saved it.', ok: 'Take it down', danger: true })) return; await communityApi('POST', { action: 'unpublish', id: b.dataset.cdown }); b.textContent = 'Taken down'; b.disabled = true; community.loaded = false; }
    } catch (e) { if (!window.currentUser) window.openAuthModal?.('signup'); else upsellNote(e.message); }
  }
  const upsellNote = text => { host?.querySelector('.sl-upsell')?.remove(); const bar = host?.querySelector('.sl-topbar'); bar?.insertAdjacentHTML('afterend', `<div class="sl-note sl-upsell" role="status"><p>${esc(text)}</p><button type="button" class="sl-x" data-close-upsell aria-label="Close">✕</button></div>`); };


  // ── Make your own (simbuilder.js) ────────────────────────────────────────
  const STARTERS = {
    blank: () => window.knoxSimBuilder.blank(),
    empty: () => ({ title: 'My simulation', world: { planet: 'earth', air: 0, bounce: .5, friction: .3, width: 40 }, objects: [] }),
    ramp: () => ({ title: 'Ramp race', world: { planet: 'earth', air: 0, bounce: .3, friction: .2, width: 40 }, objects: [
      // A fair race: both start 4 m up, roll down a steep or a gentle ramp, then the same 4 m to the Finish wall in the middle.
      // (The ramps never overlap, so neither ball can get stuck under the other ramp.)
      { id: 'r1', kind: 'ramp', x: 11.23, y: 4, len: 6.22, angle: -40, color: '#1CB0F6', name: 'Steep ramp' }, { id: 'r2', kind: 'ramp', x: 24, y: 0, len: 15.45, angle: 15, color: '#A560F2', name: 'Gentle ramp' },
      { id: 'a', kind: 'ball', x: 11.8, y: 4.4, r: .6, mass: 1, color: '#FF6B00', name: 'Ball A' }, { id: 'b', kind: 'ball', x: 38.3, y: 4.5, r: .6, mass: 1, color: '#1FA45A', name: 'Ball B' },
      { id: 'w', kind: 'wall', x: 20, len: 4, color: '#3C3C3C', name: 'Finish' }], sliders: [{ obj: 'r1', prop: 'angle', min: -70, max: -20 }], graphs: [{ obj: 'a', prop: 'speed' }, { obj: 'b', prop: 'speed' }] }),
    spring: () => ({ title: 'Bouncy spring', world: { planet: 'earth', air: .1, bounce: .5, friction: .3, width: 20 }, objects: [
      { id: 's', kind: 'spring', x: 10, y: 14, k: 40, rest: 4, to: 'm', color: '#A560F2', name: 'Spring' }, { id: 'm', kind: 'box', x: 10, y: 6, w: 1.4, mass: 2, color: '#1CB0F6', name: 'Block' }],
      sliders: [{ obj: 's', prop: 'k', min: 5, max: 200 }, { obj: 'm', prop: 'mass', min: .5, max: 10 }], graphs: [{ obj: 'm', prop: 'y' }] }),
    crash: () => ({ title: 'Collisions', world: { planet: 'space', air: 0, bounce: .9, friction: 0, width: 40 }, objects: [
      { id: 'h', kind: 'ball', x: 6, y: 8, r: 1.4, mass: 10, speed: 8, dir: 0, color: '#E5383B', name: 'Heavy' }, { id: 'l', kind: 'ball', x: 26, y: 8, r: .7, mass: 1, speed: 0, dir: 0, color: '#FFC800', name: 'Light' }],
      sliders: [{ obj: 'h', prop: 'mass', min: .5, max: 50 }], graphs: [{ obj: 'l', prop: 'speed' }] }),
  };
  function openBuilder(scene, meta = {}) {
    if (!window.knoxSimBuilder) return;
    editor?.stop();
    setWay('make');
    const b = window.knoxSimBuilder.mount(host, scene, {
      tier: tier(), explain: meta.explain, backLabel: backLabel(),
      examples: meta.examples ? [['blank', 'Hit the target'], ['ramp', 'Ramp race'], ['spring', 'Bouncy spring'], ['crash', 'Collisions']] : null,
      onExample: id => openBuilder(STARTERS[id]?.()),
      canLeave: () => okToLeave('back'),
      onBack: () => { editor = null; renderHome(); },
      onSave: sc => saveSim({ type: 'custom', values: sc, title: sc.title }, meta),
      onShare: (sc, btn) => shareSim({ type: 'custom', values: sc, title: sc.title }, btn),
      // Someone else's Community sim isn't yours to publish again (Save keeps a copy).
      onPublish: meta.community && !meta.community.mine ? null : sc => publishSim({ type: 'custom', values: sc, title: sc.title }, () => openBuilder(sc, { ...meta, fromBuild: unsaved() })),
      extraFoot: stepsBox(meta.steps) + communityFoot(meta.community),
    });
    editor = { stop: b.stop, click: () => {} };
    // Your own scene: changed since it opened (or Knox just built it) → unsaved.
    // Someone else's Community scene is only being played with.
    const snap = JSON.stringify(b.scene());
    guard = meta.community && !meta.community.mine ? (meta.fromBuild ? () => true : null) : () => !!meta.fromBuild || JSON.stringify(b.scene()) !== snap;
  }

  // ── The editor ───────────────────────────────────────────────────────────
  function open(id, vals, meta = {}) {
    if (!T[id]) return;
    if (!canUse(id) && !meta.fromAnswer) { tab = 'community'; pendingUpsell = ['plus', `${T[id].title} is in ⚡ Knox Plus — every simulation and all the settings.`]; renderHome(); return; }
    editor?.stop(); setWay(''); pendingUpsell = null;
    editor = makeEditor(id, cleanValues(id, vals), meta);
    guard = editor.dirty;
  }
  // Share: the whole setup travels inside the link (squeezed when the browser
  // can), so nothing is stored on a server. Opening it shows the same setup.
  const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = str => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function encodeSim(item) {
    const raw = new TextEncoder().encode(JSON.stringify({ t: item.type, v: item.values, n: item.title }));
    if (window.CompressionStream) { const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); return 'z' + b64u(z); }
    return 'j' + b64u(raw);
  }
  async function decodeSim(code) {
    let bytes = unb64u(code.slice(1));
    if (code[0] === 'z') bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    const o = JSON.parse(new TextDecoder().decode(bytes));
    return { type: String(o.t), values: o.v, title: String(o.n || '').slice(0, 40) };
  }
  async function shareSim(item, btn) {
    try {
      const code = await encodeSim(item), url = `${location.origin}/app?open=sims&sim=${code}`;
      if (url.length > 7000) throw new Error('too long');
      if (navigator.share && /Mobi|Android|iPhone|iPad/.test(navigator.userAgent)) await navigator.share({ title: item.title || 'Knox simulation', url }).catch(() => {});
      else { await window.knoxCopyLink(url, () => toast('Link copied — send it to anyone.')); return; }
      toast('Link shared.');
    } catch (_) { toast('Couldn’t share that one.'); }
  }
  // A shared link: open it once the Lab is on screen.
  let pendingShare = (() => { try { return new URLSearchParams(location.search).get('sim') || ''; } catch (_) { return ''; } })();
  let pendingCommunity = (() => { try { return new URLSearchParams(location.search).get('csim') || ''; } catch (_) { return ''; } })();
  async function openPendingShare() {
    if (pendingCommunity) { const id = pendingCommunity; pendingCommunity = ''; tab = 'community'; openCommunity(id); return; }
    if (!pendingShare) return; const code = pendingShare; pendingShare = '';
    try { history.replaceState(null, '', location.pathname + location.search.replace(/([?&])sim=[^&]*&?/, '$1').replace(/[?&]$/, '')); } catch (_) {}
    try { const it = await decodeSim(code); if (it.type === 'custom') openBuilder(it.values); else if (T[it.type]) open(it.type, it.values, { title: it.title }); } catch (_) { renderHome(); upsell('plus', 'That simulation link didn’t work — ask for a new one.'); }
  }
  // Save (like a Flashcards deck): a new sim gets a name, one you opened from
  // the home is updated in place; then back to the Lab home with a "Saved" note.
  async function saveSim(item, meta = {}) {
    const owner = saveKey(), active = editor;
    const list = readSaved(), i = meta.savedAt ? list.findIndex(x => x.at === meta.savedAt) : -1, max = SAVE_MAX[tier()];
    if (i < 0 && list.length >= max) { upsell(tier() === 'plus' ? 'mega' : 'plus', `You’ve saved ${max} — that’s the limit on your plan. Delete one on the Simulation Lab home, or upgrade to save more.`); return null; }
    let name = (item.title || '').trim().slice(0, 40) || 'My simulation';
    if (i < 0) { name = await ask({ title: 'Save this simulation', body: 'Give it a name — it shows up on your Simulation Lab home.', input: name, ok: 'Save' }); if (!name) return null; }
    if (owner !== saveKey() || active !== editor) return null;
    const now = readSaved(), j = i < 0 ? -1 : now.findIndex(x => x.at === meta.savedAt);
    if (j < 0 && now.length >= SAVE_MAX[tier()]) { toast('Your plan’s save limit has been reached.', false); return null; }
    const entry = { type: item.type, values: item.type === 'custom' ? { ...item.values, title: name } : item.values, title: name, at: j >= 0 ? now[j].at : Date.now() };
    if (j >= 0) now.splice(j, 1);
    now.unshift(entry);
    if (!writeSaved(now)) { toast('This browser couldn’t save your simulation. Keep it open and try freeing up space, or copy its link.', false); return null; }
    editor?.stop(); editor = null; tab = 'home'; renderHome();
    toast(j >= 0 ? 'Saved your changes.' : `Saved “${name}”. Open it here any time.`);
    return name;
  }
  let toastEl = null, toastTimer = 0;
  function toast(text, ok = true) {
    const panel = host?.parentElement; if (!panel) return;
    if (!toastEl || !toastEl.isConnected) { toastEl = document.createElement('div'); toastEl.className = 'fc-toast'; toastEl.setAttribute('role', 'status'); toastEl.addEventListener('click', () => toastEl.classList.remove('show')); panel.append(toastEl); }
    toastEl.textContent = text; toastEl.className = 'fc-toast show' + (ok ? ' ok' : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl?.classList.remove('show'), 3500);
  }

  function upsell(level, text) {
    host?.querySelector('.sl-upsell')?.remove();
    const html = fill(`<div class="sl-note sl-upsell" role="status">${level === 'mega' ? '💎' : '⚡'}<p>${text}</p>${window.knoxNativeApp ? '' : B('See plans', 'data-upgrade', 'primary small')}<button type="button" class="sl-x" data-close-upsell aria-label="Close">✕</button></div>`);
    const bar = host?.querySelector('.sl-topbar');
    if (bar) bar.insertAdjacentHTML('afterend', html); else host?.querySelector('.sl-wrap, .sl-ed')?.insertAdjacentHTML('afterbegin', html);
  }


  // The drawing colors for the current look (light, dark, Christmas…).
  function simColors() {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    return { orange: css('--orange') || '#FF6B00', blue: '#1CB0F6', purple: '#A560F2', green: '#1FA45A', red: '#E5383B', yellow: '#FFC800',
      text: css('--text') || '#3C3C3C', light: css('--text-light') || '#8A8A8A', surface: css('--surface') || '#FFFFFF', axis: dark ? '#7F8FA6' : '#9A8F86',
      grid: dark ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.07)', ground: dark ? '#2A3A2E' : '#DDF4E6', cliff: dark ? '#4A3B30' : '#D9C3AE' };
  }

  // ── A Lab sim inside an Ask Knox or Learn answer (sims.js hands the card here) ──
  // Its badge is Simulations' own icon (user: "shouldnt this be the sims logo"), like sims.js's cards.
  // The real Simulation Lab drawing with its main sliders, Play and Reset, and
  // "Open in Lab", which opens this exact sim (and numbers) in Simulations.
  function mini(el, id, vals, meta = {}) {
    if (!T[id]) return false;
    const def = T[id], s = cleanValues(id, vals), start = { ...s };
    const sliders = paramsOf(id).filter(p => p.type === 'range' && !p.more && p.k !== 'speedx' && (!p.show || p.show(s))).slice(0, 4);
    el.innerHTML = fill(`<div class="ksim-head"><span class="ksim-badge" aria-hidden="true">${ki('sim', false)}</span><span><b>Try it yourself</b><small>${esc(meta.title || def.title)}</small></span></div>
      <canvas class="ksim-canvas" role="img"></canvas><p class="ksim-readout" aria-live="polite"></p>
      ${sliders.length ? `<div class="ksim-controls">${sliders.map(p => `<label class="ksim-slider"><span><span>${esc(p.label)}</span><b data-out="${p.k}"></b></span><input type="range" min="${lim(p, s)[0]}" max="${lim(p, s)[1]}" step="${p.step}" value="${s[p.k]}" data-k="${p.k}"></label>`).join('')}</div>` : ''}
      <div class="ksim-actions">${def.anim ? `<button type="button" class="ksim-play">${PI.play} Play</button>` : ''}${def.reroll ? `<button type="button" class="ksim-reset ksim-reroll">${PI.dice} New run</button>` : ''}<button type="button" class="ksim-reset ksim-back">${PI.restart} Reset</button><button type="button" class="ksim-lab">Open in Lab →</button></div>`);
    const canvas = el.querySelector('canvas'), g = canvas.getContext('2d'), out = el.querySelector('.ksim-readout'), playBtn = el.querySelector('.ksim-play');
    let seed = (Math.random() * 1e9) | 0;
    let t = def.anim ? 0 : null, playing = false, raf = 0, last = 0;
    const dur = () => def.duration ? def.duration.call(def, s) : 4;
    // Open on the finished picture (a whole population curve, all the coin flips…);
    // Play replays it from the start. Swinging/looping sims start at the beginning.
    const done = () => def.anim && !def.loop ? dur() : def.anim ? 0 : null;
    t = done();
    function draw() {
      const w = canvas.clientWidth || 320, h = Math.round(Math.min(300, Math.max(200, w * .5))), d = Math.min(2, devicePixelRatio || 1);
      canvas.style.height = h + 'px';
      if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
      let text = '';
      try { text = def.draw.call(def, g, s, { w, h, s, seed, ...simColors() }, t) || ''; } catch (_) { text = 'That setup can’t be drawn — try different numbers.'; }
      out.textContent = text; canvas.setAttribute('aria-label', def.title + '. ' + text);
      for (const p of sliders) { const o = el.querySelector(`[data-out="${p.k}"]`); if (o) o.textContent = unitFmt(p, s[p.k], s); const i = el.querySelector(`[data-k="${p.k}"]`), [lo, hi] = lim(p, s); if (!i) continue; if (p.span) { i.min = lo; i.max = hi; i.value = s[p.k]; } i.style.setProperty('--p', clamp(100 * (s[p.k] - lo) / ((hi - lo) || 1), 0, 100) + '%'); }
    }
    function frame(now) {
      if (!el.isConnected) { playing = false; return; }
      const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt * (s.speedx || 1);
      if (t >= dur()) { if (def.loop) t %= dur(); else { t = dur(); setPlaying(false); draw(); return; } }
      draw(); raf = requestAnimationFrame(frame);
    }
    function setPlaying(on) {
      playing = on; cancelAnimationFrame(raf);
      if (playBtn) playBtn.innerHTML = on ? `${PI.pause} Pause` : `${PI.play} Play`;
      if (on) { if (t >= dur() && !def.loop) t = 0; last = performance.now(); raf = requestAnimationFrame(frame); }
    }
    el.addEventListener('input', e => { const k = e.target.dataset?.k; if (!k) return; s[k] = Number(e.target.value); if (def.anim && !def.loop && !playing) t = dur(); draw(); });
    playBtn?.addEventListener('click', () => setPlaying(!playing));
    el.querySelector('.ksim-reroll')?.addEventListener('click', () => { seed = (Math.random() * 1e9) | 0; t = 0; setPlaying(true); });
    el.querySelector('.ksim-back').addEventListener('click', () => { Object.assign(s, start); for (const p of sliders) { const i = el.querySelector(`[data-k="${p.k}"]`); if (i) i.value = s[p.k]; } setPlaying(false); t = done(); draw(); });
    el.querySelector('.ksim-lab').addEventListener('click', () => { setPlaying(false); const values = { ...s }; window.openSims?.(h => openIn(h, id, values, { title: meta.title || def.title, fromAnswer: true }, el)); });
    new ResizeObserver(() => { if (!playing && el.isConnected) draw(); }).observe(canvas);
    draw();
    return true;
  }

  function makeEditor(id, s, meta) {
    const def = T[id], params = paramsOf(id), basic = params.filter(p => !p.more), more = params.filter(p => p.more);
    let t = def.anim ? 0 : null, playing = false, raf = 0, last = 0, ghost = null, seed = (Math.random() * 1e9) | 0, title = meta.title || def.title, moreOpen = paid();
    // Mega "Compare two setups": Knox's second run starts faded behind yours.
    let ghostLabel = 'your saved setup';
    if (meta.compare?.values && tier() === 'mega') { ghost = cleanValues(id, { ...s, ...meta.compare.values }); ghostLabel = meta.compare.label || 'the second setup'; }
    const ctl = p => {
      const v = s[p.k], lock = p.more && !paid();
      if (p.type === 'text') return `<label class="sl-field sl-text${lock ? ' locked' : ''}"><span>${esc(p.label)}</span><input type="text" data-k="${p.k}" value="${esc(v)}" spellcheck="false" autocomplete="off" maxlength="200"${lock ? ' disabled' : ''}></label>`;
      const hide = p.show && !p.show(s) ? ' hidden' : '';
      if (p.type === 'toggle') return `<label class="sl-toggle${lock ? ' locked' : ''}"><input type="checkbox" data-k="${p.k}"${v ? ' checked' : ''}${lock ? ' disabled' : ''}><span class="sl-sw" aria-hidden="true"></span><span>${esc(p.label)}</span></label>`;
      if (p.type === 'select') return `<label class="sl-field${lock ? ' locked' : ''}"><span>${esc(p.label)}</span><select class="kx-select" data-k="${p.k}"${lock ? ' disabled' : ''}>${p.options.map(([o, n]) => `<option value="${o}"${o === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
      return `<label class="sl-field${lock ? ' locked' : ''}"${hide}><span>${esc(p.label)} <output data-out="${p.k}">${esc(unitFmt(p, v, s))}</output></span><input type="range" data-k="${p.k}" min="${lim(p, s)[0]}" max="${lim(p, s)[1]}" step="${p.step}" value="${v}"${lock ? ' disabled' : ''}></label>`;
    };
    const presets = def.presets || [];
    const shareBtn = `<span class="sl-menu-wrap">${B(`Share <svg class="sl-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`, `data-menu="share"${meta.community ? ' data-nopub="1"' : ''} aria-haspopup="menu" aria-expanded="false"`, 'small')}</span>`;
    host.innerHTML = fill(`<div class="fc-wrap sl-ed">
      ${head(`${ki(def.icon, false)} ${esc(def.group)}`, accentLast(title), meta.explain ? esc(meta.explain) : `${esc(def.blurb)} — move the sliders and watch what happens.`)}
      ${topbar(fromCard ? `<span class="sl-backs">${B('← Back to answer', `data-answer data-from="${fromCard.closest?.('.msg-knox-bubble')?.querySelector('.knox-response-heading.learn') || document.body.classList.contains('knox-learn-mode') ? 'learn' : 'ask'}"`, 'ghost sl-back-ans')}${B(backLabel(), 'data-back', 'ghost')}</span>` : B(backLabel(), 'data-back', 'ghost'), `${shareBtn}${B('Save', 'data-save', 'primary small')}`)}
      <div class="sl-main">
        <div class="sl-stage sl-box"><canvas class="sl-canvas" aria-label="${esc(def.title)} simulation"></canvas>
          <div class="sl-play">${def.anim ? `${B(`${PI.play} Play`, 'data-play', 'primary small sl-playbtn')}${B(`${PI.restart} Restart`, 'data-restart', 'small')}` : ''}${def.reroll ? B(`${PI.dice} New run`, 'data-reroll', 'small') : ''}${B('Randomize', 'data-random', 'small')}${B('Reset', 'data-reset', 'small')}${def.table ? B('Data table', 'data-table', 'small') : ''}${B(`<span>Compare</span>${tier() === 'mega' ? '' : '<span class="fc-plus-tag mega" title="Mega Knox">💎 Mega</span>'}`, `data-compare aria-pressed="${!!ghost}"`, 'small' + (tier() === 'mega' ? '' : ' locked') + (ghost ? ' sl-on' : ''))}</div>
          ${B(PI.full, 'data-full aria-label="Full screen" title="Full screen"', 'small sl-icon-btn sl-full')}
          <p class="sl-readout" aria-live="polite"></p><div class="sb-table" hidden></div></div>
        <div class="sl-controls sl-box">
          <div class="sl-sec"><span class="fc-field-label">Settings</span><div class="sl-group">${basic.map(ctl).join('')}</div></div>
          ${more.length ? `<button type="button" class="sl-more${moreOpen ? ' open' : ''}" data-more aria-expanded="${moreOpen}"><span>More settings</span>${paid() ? '' : tag('plus')}<svg class="sl-more-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
          <div class="sl-group sl-more-box"${moreOpen ? '' : ' hidden'}>${more.map(ctl).join('')}</div>` : ''}
          <div class="sl-pair">${presets.length ? `<div class="sl-sec"><span class="fc-field-label">Try one</span><div class="fc-chips">${presets.map(([n], i) => chipB(esc(n), `data-preset="${i}"`)).join('')}</div></div>` : ''}
          ${CHALLENGES[id] ? `<div class="sl-sec"><span class="fc-field-label">Challenges</span><div class="sl-chal">${CHALLENGES[id].map(([txt], i) => `<div class="sl-chal-row${doneSet().has(id + i) ? ' done' : ''}" data-ch="${i}"><span class="sl-chal-box" aria-hidden="true"></span><span>${esc(txt)}</span></div>`).join('')}</div></div>` : ''}</div>
          ${stepsBox(meta.steps)}
          ${communityFoot(meta.community)}
        </div>
      </div>
      <p class="fc-note">Tip: double-click a setting’s name to put it back where it started.</p></div>`);
    window.knoxSelect?.enhance(host);
    host.scrollTop = 0;
    const canvas = $('.sl-canvas', host), g = canvas.getContext('2d'), readout = $('.sl-readout', host);
    const colors = simColors;
    function size() { const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(2, devicePixelRatio || 1); canvas.width = w * d; canvas.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); }
    function draw() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (w < 1 || h < 1) return;
      const c = { w, h, s, seed, ...colors() };
      g.clearRect(0, 0, c.w, c.h);
      let text = '';
      try {
        if (ghost) { g.save(); g.globalAlpha = .4; def.draw.call(def, g, ghost, { ...c, s: ghost, ghost: true }, t); g.restore(); }
        text = def.draw.call(def, g, s, c, t);
      } catch (e) { text = 'That setup can’t be drawn — try different numbers.'; }
      readout.textContent = (ghost ? `Faded = ${ghostLabel} · ` : '') + (text || '');
      checkChallenges();
    }
    // A challenge you meet lights up with confetti (once).
    let chTimer = 0;
    function checkChallenges() {
      clearTimeout(chTimer);
      chTimer = setTimeout(() => (CHALLENGES[id] || []).forEach(([, ok], i) => {
        const row = host.querySelector(`.sl-chal-row[data-ch="${i}"]`); if (!row) return;
        let met = false; try { met = !!ok(s); } catch (_) {}
        row.classList.toggle('now', met);
        if (met && !row.classList.contains('done')) { row.classList.add('done'); markDone(id + i); celebrate(); }
      }), 250);
    }
    function celebrate() {
      window.knoxSound?.fx?.fanfare?.(false);
      const st = host.querySelector('.sl-stage'); if (!st) return;
      const c = document.createElement('div'); c.className = 'sb-confetti'; c.innerHTML = Array.from({ length: 30 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--c:${['#FF6B00', '#1CB0F6', '#1FA45A', '#A560F2', '#E5383B', '#FFC800'][i % 6]};--d:${.9 + (i % 5) * .2}s"></i>`).join('');
      st.append(c); setTimeout(() => c.remove(), 2200);
    }
    const dur = () => def.duration ? def.duration.call(def, s) : 4;
    function frame(now) {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      t += dt * (s.speedx || 1);
      if (t >= dur()) { if (def.loop) t %= dur(); else { t = dur(); setPlaying(false); draw(); return; } }
      draw(); raf = requestAnimationFrame(frame);
    }
    function setPlaying(on) {
      playing = on; cancelAnimationFrame(raf);
      const b = $('[data-play]', host); if (b) b.innerHTML = on ? `${PI.pause} Pause` : `${PI.play} Play`;
      if (on) { if (t >= dur() && !def.loop) t = 0; last = performance.now(); raf = requestAnimationFrame(frame); }
    }
    function syncControls() {
      for (const p of params) {
        const el = host.querySelector(`[data-k="${p.k}"]`); if (!el) continue;
        if (p.type === 'toggle') el.checked = !!s[p.k]; else { if (p.span) [el.min, el.max] = lim(p, s); el.value = s[p.k]; }
        const o = host.querySelector(`[data-out="${p.k}"]`); if (o) o.textContent = unitFmt(p, s[p.k], s);
      }
      window.knoxSelect?.refresh(host);
      refreshShown();
    }
    function refreshShown() { for (const q of params) if (q.show) { const el = host.querySelector(`[data-k="${q.k}"]`)?.closest('.sl-field'); if (el) el.hidden = !q.show(s); } }
    const onInput = e => {
      const k = e.target.dataset.k; if (!k) return;
      const p = params.find(x => x.k === k);
      s[k] = p.type === 'toggle' ? e.target.checked : p.type === 'select' || p.type === 'text' ? e.target.value : Number(e.target.value);
      if (p.type === 'text' || p.type === 'select') refreshShown(); // e.g. Right triangles: Find → b swaps the c slider in
      const o = host.querySelector(`[data-out="${k}"]`); if (o) o.textContent = unitFmt(p, s[k], s);
      // Ranges that follow this setting (their ends or their words), like the bell curve's values or a Punnett parent's letters.
      for (const q of params) if (q.k !== k && q.type === 'range' && (q.span || q.txt)) { const el = host.querySelector(`[data-k="${q.k}"]`); if (el && q.span) { [el.min, el.max] = lim(q, s); el.value = s[q.k]; } const oq = host.querySelector(`[data-out="${q.k}"]`); if (oq) oq.textContent = unitFmt(q, s[q.k], s); }
      if (def.anim && !playing && k !== 'speedx') t = def.loop ? t : dur(); // the new result right away
      draw();
    };
    host.addEventListener('input', onInput); host.addEventListener('change', onInput);
    const onDbl = e => { const f = e.target.closest('.sl-field'); const el = f?.querySelector('[data-k]'); if (!el) return; const p = params.find(x => x.k === el.dataset.k); if (!p || p.type === 'text') return; s[p.k] = p.v; syncControls(); draw(); };
    host.addEventListener('dblclick', onDbl);
    const ro = new ResizeObserver(() => { size(); draw(); }); ro.observe(canvas);
    size(); draw();
    if (def.anim) setPlaying(true);
    const baseline = JSON.stringify(s);
    const ed = {
      dirty: () => (!meta.community || meta.community.mine) && (!!meta.fromBuild || JSON.stringify(s) !== baseline),
      stop() { clearTimeout(chTimer); cancelAnimationFrame(raf); ro.disconnect(); host.removeEventListener('input', onInput); host.removeEventListener('change', onInput); host.removeEventListener('dblclick', onDbl); },
      click(b) {
        if (b.matches('[data-play]')) setPlaying(!playing);
        else if (b.matches('[data-restart]')) { t = 0; setPlaying(true); }
        else if (b.matches('[data-reroll]')) { seed = (Math.random() * 1e9) | 0; t = 0; setPlaying(true); }
        else if (b.matches('[data-reset]')) { Object.assign(s, defaults(id)); syncControls(); t = def.anim ? 0 : null; draw(); if (def.anim) setPlaying(true); }
        else if (b.matches('[data-random]')) { for (const p of basic) if (p.type === 'range' && (!p.show || p.show(s))) { const [lo, hi] = lim(p, s); s[p.k] = clamp(Math.round((lo + Math.random() * (hi - lo)) / p.step) * p.step, lo, hi); } syncControls(); t = def.anim ? 0 : null; draw(); if (def.anim) setPlaying(true); }
        else if (b.matches('[data-preset]') && !paid() && Object.keys(def.presets[+b.dataset.preset][1]).some(k => more.some(p => p.k === k))) { upsell('plus', 'That one uses More settings (other planets, air, cliffs…) — they come with ⚡ Knox Plus.'); }
        else if (b.matches('[data-preset]')) { Object.assign(s, defaults(id), cleanValues(id, def.presets[+b.dataset.preset][1])); syncControls(); t = def.anim ? 0 : null; draw(); if (def.anim) setPlaying(true); }
        else if (b.matches('[data-more]')) {
          if (!paid()) { upsell('plus', 'More settings — gravity on other planets, air resistance, trails, speed and more — come with ⚡ Knox Plus.'); }
          moreOpen = !moreOpen; b.classList.toggle('open', moreOpen); b.setAttribute('aria-expanded', String(moreOpen)); const box = $('.sl-more-box', host); if (box) box.hidden = !moreOpen;
        }
        else if (b.matches('[data-compare]')) {
          if (tier() !== 'mega') { upsell('mega', 'Compare keeps a faded copy of one setup while you change the other — a 💎 Mega Knox tool.'); return; }
          ghost = ghost ? null : { ...s }; ghostLabel = 'your saved setup'; b.classList.toggle('sl-on', !!ghost); b.setAttribute('aria-pressed', String(!!ghost)); draw();
        }
        else if (b.matches('[data-save]')) saveSim({ type: id, values: { ...s }, title }, meta);
        else if (b.matches('[data-ask]')) {
          const desc = params.filter(p => !['grid', 'labels', 'speedx', 'trail', 'vectors', 'peak', 'graph', 'trace', 'points', 'rider', 'tri', 'vertex', 'roots', 'axis', 'expect', 'pace', 'both'].includes(p.k))
            .map(p => `${p.label}: ${p.type === 'toggle' ? (s[p.k] ? 'on' : 'off') : p.type === 'select' ? (p.options.find(o => o[0] === s[p.k])?.[1] || s[p.k]) : fmt(s[p.k]) + (p.unit ? ' ' + p.unit : '')}`).join(', ');
          const q = `I'm playing with the "${def.title}" simulation (${desc}). It shows: ${readout.textContent}. Can you explain what's happening and why?`;
          // A new Ask Knox chat with the question ready to send.
          okToLeave().then(ok => {
            if (!ok || editor !== ed) return;
            document.querySelector('.sidebar-quicknav-link[data-nav="chat"]')?.click();
            window.closeSims?.();
            setTimeout(() => { const input = document.getElementById('appChatInput'); if (input) { input.value = q; input.dispatchEvent(new Event('input', { bubbles: true })); input.focus(); } }, 120);
          });
        }
        else if (b.matches('[data-back]')) okToLeave('back').then(ok => { if (ok) { ed.stop(); editor = null; renderHome(); } });
        else if (b.matches('[data-answer]')) backToAnswer();
        else if (b.matches('[data-publish]')) { const values = { ...s }, m = { ...meta, title, fromBuild: ed.dirty() }; publishSim({ type: id, values, title }, () => { tab = tab === 'community' ? 'home' : tab; open(id, values, m); }); }
        else if (b.matches('[data-share]')) shareSim({ type: id, values: { ...s }, title }, b);
        else if (b.matches('[data-full]')) { const st = $('.sl-stage', host); if (document.fullscreenElement) document.exitFullscreen?.(); else st.requestFullscreen?.().catch(() => {}); }
        else if (b.matches('[data-table]')) {
          const box = $('.sl-stage .sb-table', host); if (!box.hidden) { box.hidden = true; return; }
          const { head, rows } = def.table.call(def, s);
          box.innerHTML = `<div class="sb-table-top"><button type="button" class="fc-btn small" data-copy-table>Copy for a spreadsheet</button></div><table><thead><tr>${head.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`; box.hidden = false;
        }
        else if (b.matches('[data-copy-table]')) { const { head, rows } = def.table.call(def, s); navigator.clipboard?.writeText([head, ...rows].map(r => r.join('\t')).join('\n')).then(() => { b.textContent = 'Copied ✓'; }, () => { b.textContent = 'Couldn’t copy'; }); }
      },
    };
    return ed;
  }

  // One click handler for the whole page (home and editor).
  document.addEventListener('click', e => {
    if (!host || !host.contains(e.target)) return;
    const b = e.target.closest('button'); if (!b) return;
    if (b.matches('[data-close-upsell]')) { pendingUpsell = null; b.closest('.sl-upsell')?.remove(); return; }
    if (b.matches('[data-upgrade]')) { window.goToPricing?.(); return; }
    if (b.dataset.clike || b.dataset.creport || b.dataset.cdown) { communityAction(b); return; }
    if (b.closest('.sl-menu')) setTimeout(closeMenu); // a menu item: do it, then close the menu
    if (b.dataset.menu === 'share') { const inBuilder = !!b.closest('.sb'); openMenu(b, [['🔗 Copy a link', inBuilder ? 'data-sb="share"' : 'data-share'], b.dataset.nopub ? null : ['🌍 Publish to Community', inBuilder ? 'data-sb="publish"' : 'data-publish']]); return; }
    if (b.dataset.menu === 'saved') { const i = b.dataset.i; openMenu(b, [['🔗 Copy a link', `data-share-saved="${i}"`], ['🌍 Publish to Community', `data-publish-saved="${i}"`], ['✏️ Rename', `data-rename="${i}"`], ['🗑️ Delete', `data-unsave="${i}"`, 'sl-danger']]); return; }
    if (b.matches('[data-pub-back]')) { const p = pub; pub = null; p?.back?.(); return; }
    if (b.matches('[data-pub-go]')) { publishGo(b); return; }
    if (b.dataset.publishSaved != null) { const x = readSaved()[+b.dataset.publishSaved]; if (x) publishSim(x, () => { tab = 'home'; renderHome(); }); return; }
    if (editor) { editor.click(b); return; }
    if (b.dataset.tab) { pub = null; pendingUpsell = null; if (buildBusy) { buildCtl?.abort(); buildCtl = null; buildBusy = false; } tab = b.dataset.tab; buildMsg = ''; community.note = ''; renderHome(); return; }
    if (b.matches('[data-allknox]')) { community.allKnox = true; renderHome(true); return; }
    if (b.dataset.csort) { community.sort = b.dataset.csort; sortCommunity(); renderHome(true); refreshCommunity(); return; }
    if (b.matches('[data-cretry]')) { community.error = ''; loadCommunity(); return; }
    if (b.dataset.csim) { openCommunity(b.dataset.csim); return; }
    if (b.dataset.example) { const box = $('#slPrompt', host); if (box) { box.value = b.dataset.example; lastPrompt = box.value; box.focus(); } return; }
    if (b.dataset.bopt) { buildOpts[b.dataset.bopt] = b.dataset.v; lastPrompt = $('#slPrompt', host)?.value || lastPrompt; renderHome(true); return; }
    if (b.matches('[data-build]')) { build(); return; }
    if (b.matches('[data-build-cancel]')) { buildCtl?.abort(); buildCtl = null; buildBusy = false; renderHome(); $('#slPrompt', host)?.focus(); return; }
    if (b.dataset.open) { open(b.dataset.open); return; }
    if (b.dataset.saved != null) { const x = readSaved()[+b.dataset.saved]; if (x) x.type === 'custom' ? openBuilder(x.values, { savedAt: x.at }) : open(x.type, x.values, { title: x.title, savedAt: x.at }); return; }
    if (b.dataset.make) { openBuilder(STARTERS[b.dataset.make]?.(), { examples: b.dataset.make === 'empty' }); return; }
    if (b.dataset.unsave != null || b.dataset.rename != null) {
      const owner = saveKey(), removing = b.dataset.unsave != null;
      const saved = readSaved()[+(removing ? b.dataset.unsave : b.dataset.rename)];
      if (!saved) return;
      const prompt = removing
        ? { title: `Delete “${saved.title}”?`, body: 'It’s removed from this device. This can’t be undone.', ok: 'Delete', danger: true }
        : { title: 'Rename', input: saved.title, ok: 'Save' };
      ask(prompt).then(answer => {
        if (!answer || saveKey() !== owner) return;
        const list = readSaved(), at = list.findIndex(x => x.at === saved.at);
        if (at < 0) return;
        if (removing) list.splice(at, 1);
        else {
          const item = list[at];
          item.title = answer;
          if (item.type === 'custom') item.values.title = answer;
        }
        if (!writeSaved(list)) { toast('This browser couldn’t update your saved simulations.', false); return; }
        renderHome(true);
      });
      return;
    }
    if (b.dataset.shareSaved != null) { const x = readSaved()[+b.dataset.shareSaved]; if (x) shareSim(x, b); return; }
    if (b.matches('[data-surprise]')) { const ids = ORDER.filter(canUse); open(ids[Math.floor(Math.random() * ids.length)]); return; }
  });
  document.addEventListener('keydown', e => { if (host && e.target.id === 'slPrompt' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) build(); });
  document.addEventListener('change', e => { if (host && e.target.dataset?.bswitch) { buildOpts[e.target.dataset.bswitch] = e.target.checked; return; } if (host && e.target.id === 'slCmGroup') { community.group = e.target.value; renderHome(true); } });
  // Community search filters as you type (the box keeps its focus and place).
  document.addEventListener('input', e => {
    if (!host || e.target.id !== 'slCmSearch') return;
    community.q = e.target.value.slice(0, 60); const at = e.target.selectionStart;
    renderHome(true); const box = $('#slCmSearch', host); if (box) { box.focus(); try { box.setSelectionRange(at, at); } catch (_) {} }
  });
  window.addEventListener('knox-plan-changed', () => { if (host && !editor && host.isConnected) renderHome(); });

  window.knoxSimLab = { show, close, open: (type, values, meta) => open(type, values, meta), openIn, parseMath, unsaved, canLeave: () => okToLeave('leave'), mini, templates: Object.keys(T), cleanValues };
})();
