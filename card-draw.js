// Knox drawings for flashcards (January). Make with Knox gives a math card a
// picture Knox draws itself — dots for 7 × 8, a fraction bar, a number line, a
// clock, a graph — so it always shows the card's real numbers, unlike a photo
// or an AI image. A card with no real picture gets a tile with one of Knox's
// own icons (never system emoji), so every card has a picture. A card stores only a few numbers
// ({type:"multiply",a:7,b:8}); this file checks them and draws the SVG.
// A plain script (deck.html) and a module (flashcards.js, tests): it sets
// globalThis.KnoxDraw. api/_draw.js has the same checks for the server
// (tests/flashcard-drawings.mjs keeps the two in step).
(function () {
  // ── Checks (same as api/_draw.js) ─────────────────────────────────────────
  const asNum = v => typeof v === "string" && /^\s*[-−]?\d+(\.\d+)?\s*$/.test(v) ? Number(v.replace("−", "-")) : v;
  const int = (v, lo, hi) => { v = asNum(v); return Number.isInteger(v) && v >= lo && v <= hi ? v : null; };
  const num = (v, lo, hi) => { v = asNum(v); return typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 100) / 100 : null; };
  const label = (v, max = 8) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e6 ? String(Math.round(v * 100) / 100)
    : typeof v === "string" && v.trim() && v.trim().length <= max && !/[\u0000-\u001f<>]/.test(v) ? v.trim() : null;
  const pick = (v, list) => list.includes(v) ? v : list[0];
  const ICON_NAMES = "apple atom ball bolt book brain bulb calc camera cap chart clock cloud coin columns compass crown device dna doc drop eye factory fish flag flame flask gear globe heart house leaf lock magnet mail map mask math moon mountain music note palette paw pencil people person pin planet rocket ruler scales search shield ship speech star sun swords target thermometer tree vote wave".split(" ");
  const TYPES = ["add", "subtract", "multiply", "divide", "fraction", "percent", "numberline", "place", "clock", "rect", "right-triangle", "triangle", "circle", "angle", "line", "parabola", "icon"];
  function cleanDraw(d) {
    if (!d || typeof d !== "object" || Array.isArray(d) || !TYPES.includes(d.type)) return null;
    const t = d.type, out = { type: t };
    const need = (...vals) => vals.every(v => v !== null) ? out : null;
    if (t === "add") { out.a = int(d.a, 0, 20); out.b = int(d.b, 0, 20); return need(out.a, out.b); }
    if (t === "subtract") { out.a = int(d.a, 0, 20); out.b = out.a === null ? null : int(d.b, 0, out.a); return need(out.a, out.b); }
    if (t === "multiply") { out.a = int(d.a, 1, 12); out.b = int(d.b, 1, 12); return need(out.a, out.b); }
    if (t === "divide") { out.a = int(d.a, 1, 100); out.b = int(d.b, 1, 10); return need(out.a, out.b) && Math.floor(out.a / out.b) <= 12 ? out : null; }
    if (t === "fraction") {
      out.n = int(d.n, 0, 36); out.d = int(d.d, 1, 12);
      if (out.n === null || out.d === null) return null;
      if (d.n2 != null || d.d2 != null) {
        out.n2 = int(d.n2, 0, 12); out.d2 = int(d.d2, 1, 12);
        return out.n2 !== null && out.d2 !== null && out.n <= out.d && out.n2 <= out.d2 ? out : null;
      }
      return out.n <= out.d * 3 ? out : null;
    }
    if (t === "percent") { out.p = int(d.p, 0, 100); return need(out.p); }
    if (t === "numberline") {
      out.from = int(d.from, -100, 100); out.to = int(d.to, -100, 100);
      if (out.from === null || out.to === null || out.to <= out.from || out.to - out.from > 100) return null;
      const inside = v => { const x = num(v, out.from, out.to); return x === null ? null : Math.round(x * 2) / 2; };
      const points = (Array.isArray(d.points) ? d.points : []).map(inside).filter(v => v !== null).slice(0, 4);
      if (points.length) out.points = [...new Set(points)];
      if (Array.isArray(d.jump) && d.jump.length === 2) { const j = d.jump.map(inside); if (j[0] !== null && j[1] !== null && j[0] !== j[1]) out.jump = j; }
      return out;
    }
    if (t === "place") { out.value = int(d.value, 1, 999); return need(out.value); }
    if (t === "clock") { out.h = int(d.h, 1, 12); out.m = int(d.m ?? 0, 0, 59); return need(out.h, out.m); }
    if (t === "rect") { out.w = num(d.w, 0.1, 1000); out.h = num(d.h, 0.1, 1000); out.show = pick(d.show, ["area", "perimeter"]); return need(out.w, out.h); }
    if (t === "right-triangle") { out.a = label(d.a ?? "a"); out.b = label(d.b ?? "b"); out.c = label(d.c ?? "c"); return need(out.a, out.b, out.c); }
    if (t === "triangle") { out.A = label(d.A ?? ""); out.B = label(d.B ?? ""); out.C = label(d.C ?? ""); if (!d.A && !d.B && !d.C) return null; out.A ??= ""; out.B ??= ""; out.C ??= ""; return out; }
    if (t === "circle") { out.r = label(d.r ?? "r"); out.show = pick(d.show, ["radius", "diameter", "area", "circumference"]); return need(out.r); }
    if (t === "angle") { out.deg = int(d.deg, 1, 180); return need(out.deg); }
    if (t === "line") { out.m = num(d.m, -10, 10); out.b = num(d.b ?? 0, -10, 10); return need(out.m, out.b); }
    if (t === "parabola") { out.a = num(d.a, -5, 5); out.b = num(d.b ?? 0, -20, 20); out.c = num(d.c ?? 0, -20, 20); return out.a ? need(out.b, out.c) : null; }
    if (t === "icon") {
      const icon = typeof d.icon === "string" ? d.icon.trim().toLowerCase() : "";
      let text = typeof d.text === "string" ? d.text.replace(/\s+/g, " ").trim() : "";
      if (text.length > 40) { const cut = text.lastIndexOf(" ", 39); text = text.slice(0, cut > 10 ? cut : 39).replace(/[\s,;:.·–—-]+$/, "") + "…"; }
      if (!ICON_NAMES.includes(icon) || !text || /[\u0000-\u001f<>]/.test(text)) return null;
      out.icon = icon; out.text = text; return out;
    }
    return null;
  }

  // ── Drawing ───────────────────────────────────────────────────────────────
  // Knox's flat colors with a darker edge; no gradients or glows.
  const K = { ink: "#3C3C3C", soft: "#777", line: "#E5E5E5", grid: "#EFEAE3",
    blue: "#1CB0F6", blueD: "#0A85C2", blueL: "#D7F2FD", orange: "#FF6B00", orangeD: "#CC5500", orangeL: "#FFE0C2",
    green: "#58CC02", greenD: "#46A302", greenL: "#D7FFB8", purple: "#CE82FF", purpleD: "#7C3AED", purpleL: "#F3E8FF",
    red: "#FF4B4B", yellowL: "#FFF4C2", cream: "#FFF8F0" };
  const W = 320, H = 180;
  // Knox's own icons for the tile (never system emoji): the line style of
  // knox-icons.js, drawn big. Some are copied from it, the rest are new.
  const ICONS = {
    apple: ["green", '<path d="M12 7c-1.5-1-5-1.4-6.6 1.5C3.6 11.8 6 20 9 20c1 0 1.8-.6 3-.6s2 .6 3 .6c3 0 5.4-8.2 3.6-11.5C17 5.6 13.5 6 12 7Z"/><path d="M12 7c0-2 1-4 3-4"/>'],
    atom: ["orange", '<circle cx="12" cy="12" r="1.6" fill="currentColor"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/>'],
    ball: ["orange", '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5v19M5.3 5.3a9.5 9.5 0 0 1 0 13.4M18.7 5.3a9.5 9.5 0 0 0 0 13.4"/>'],
    bolt: ["orange", '<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>'],
    book: ["purple", '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2Z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7Z"/>'],
    brain: ["orange", '<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/>'],
    bulb: ["orange", '<path d="M9 18h6M10 22h4"/><path d="M15.1 14c.2-1 .7-1.7 1.4-2.5A5 5 0 1 0 7.5 11.5c.7.8 1.2 1.5 1.4 2.5"/>'],
    calc: ["orange", '<rect x="5" y="2" width="14" height="20" rx="4"/><path d="M9 7h6M9 12h.01M15 12h.01M9 17h.01M15 17h.01"/>'],
    camera: ["orange", '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/>'],
    cap: ["purple", '<path d="M22 10 12 5 2 10l10 5 10-5Z"/><path d="M6 12v5c3 3 9 3 12 0v-5M22 10v6"/>'],
    chart: ["orange", '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>'],
    clock: ["orange", '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'],
    cloud: ["blue", '<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9Z"/>'],
    coin: ["orange", '<circle cx="12" cy="12" r="9.5"/><path d="M15 9.2c-.6-1-1.7-1.5-3-1.5-1.8 0-3 .9-3 2.1 0 2.9 6 1.5 6 4.4 0 1.3-1.3 2.1-3 2.1-1.4 0-2.6-.6-3.1-1.6M12 6v1.7M12 16.3V18"/>'],
    columns: ["purple", '<path d="M3 21h18M5 18h14M6 18v-7M10 18v-7M14 18v-7M18 18v-7M3 11h18L12 4Z"/>'],
    compass: ["blue", '<circle cx="12" cy="12" r="9.5"/><path d="m15.5 8.5-2 5-5 2 2-5Z"/>'],
    crown: ["purple", '<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5Z"/><path d="M5 19h14"/>'],
    device: ["orange", '<rect x="2.5" y="4" width="19" height="13" rx="2.5"/><path d="M8 21h8M12 17v4"/>'],
    dna: ["orange", '<path d="M2 15c6.7-6 13.3 0 20-6M9 22c1.8-7-3.5-13.4 1-20M15 2c-1.8 7 3.5 13.4-1 20"/><path d="m17 6-2.5-2.5M14 8l-1-1M7 18l2.5 2.5M3.5 14.5l.5.5M20 9l.5.5M6.5 12.5l1 1M16.5 10.5l1 1M10 16l1.5 1.5"/>'],
    doc: ["purple", '<path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7Z"/><path d="M14 2v5h5M9 13h6M9 17h4"/>'],
    drop: ["blue", '<path d="M12 2.5s7 7.2 7 12a7 7 0 0 1-14 0c0-4.8 7-12 7-12Z"/><path d="M9 15a3 3 0 0 0 3 3"/>'],
    eye: ["orange", '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'],
    factory: ["orange", '<path d="M2 21h20M3 21V11l5 3v-3l5 3v-3l5 3V4h3v17"/><path d="M7 18h2M12 18h2"/>'],
    fish: ["green", '<path d="M6 12c2.5-3.5 5.5-5 8.5-5S20 9 22 12c-2 3-4.5 5-7.5 5S8.5 15.5 6 12Z"/><path d="M6 12 2 8v8Z"/><circle cx="17" cy="11" r=".9" fill="currentColor"/>'],
    flag: ["purple", '<path d="M5 21V4"/><path d="M5 4h13l-3 4.5 3 4.5H5"/>'],
    flame: ["orange", '<path d="M12 2c1 3.2 5.5 5.6 5.5 11a5.5 5.5 0 0 1-11 0c0-2.6 1.3-4.4 2.6-5.6.2 1.7 1 2.8 2.1 3.2C10.6 7.8 11 4.6 12 2Z"/>'],
    flask: ["orange", '<path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/><path d="M7 15h10"/>'],
    gear: ["orange", '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>'],
    globe: ["blue", '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>'],
    heart: ["orange", '<path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z"/>'],
    house: ["purple", '<path d="M3 11 12 3l9 8"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>'],
    leaf: ["green", '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.4 5-6"/>'],
    lock: ["orange", '<rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'],
    magnet: ["orange", '<path d="M5 3v9a7 7 0 0 0 14 0V3h-4v9a3 3 0 0 1-6 0V3Z"/><path d="M5 7h4M15 7h4"/>'],
    mail: ["orange", '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/>'],
    map: ["blue", '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3Z"/><path d="M9 3v15M15 6v15"/>'],
    mask: ["purple", '<path d="M4 5c5 1.5 11 1.5 16 0v6a8 8 0 0 1-16 0Z"/><path d="M7.5 10h2.5M14 10h2.5M9 15a4 4 0 0 0 6 0"/>'],
    math: ["orange", '<path d="M4 20 20 4v16Z"/><path d="M20 14h-3M20 17h-2M14 20v-3M11 20v-2"/>'],
    moon: ["blue", '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>'],
    mountain: ["green", '<path d="M2 20 9 7l4.5 7 2.5-3.5L22 20Z"/><path d="m6.8 11 2.2 1.5 2-1.5"/>'],
    music: ["purple", '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'],
    note: ["purple", '<path d="M12 20h9"/><path d="M16.4 3.6a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'],
    palette: ["purple", '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.3A4.7 4.7 0 0 0 21 9.8C21 6 17 3 12 3Z"/><circle cx="7.5" cy="10.5" r="1.3" fill="currentColor"/><circle cx="10.5" cy="7" r="1.3" fill="currentColor"/><circle cx="15" cy="7.5" r="1.3" fill="currentColor"/>'],
    paw: ["green", '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.8 1.2 2 2 0 0 0-2.4-1.2A3.5 3.5 0 0 1 3.4 12 5 5 0 0 1 9 10Z"/>'],
    pencil: ["purple", '<path d="M16.4 3.6a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/><path d="m15 5 4 4"/>'],
    people: ["purple", '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 14.1A5 5 0 0 1 21.5 19"/>'],
    person: ["purple", '<circle cx="12" cy="7" r="4"/><path d="M4 21v-1a8 8 0 0 1 16 0v1"/>'],
    pin: ["orange", '<path d="M20 10c0 5.5-8 12-8 12s-8-6.5-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>'],
    planet: ["blue", '<circle cx="12" cy="12" r="6"/><ellipse cx="12" cy="12" rx="11" ry="3.6" transform="rotate(-20 12 12)"/>'],
    rocket: ["blue", '<path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1Z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.9A12.9 12.9 0 0 1 22 2c0 2.7-.8 7.5-6 11a22.4 22.4 0 0 1-4 2Z"/><path d="M9 12H4s.6-3 2-4c1.6-1.1 5 0 5 0M12 15v5s3-.6 4-2c1.1-1.6 0-5 0-5"/>'],
    ruler: ["orange", '<rect x="2" y="8" width="20" height="8" rx="1.5"/><path d="M6 8v3M10 8v4M14 8v3M18 8v4"/>'],
    scales: ["purple", '<path d="M12 3v18M7 21h10M4 7h16M12 3l-1 4h2Z"/><path d="M4 7 1.5 14a2.5 2.5 0 0 0 5 0Z"/><path d="M20 7l-2.5 7a2.5 2.5 0 0 0 5 0Z"/>'],
    search: ["orange", '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'],
    shield: ["purple", '<path d="M12 2.5 4 5.5v6c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10v-6Z"/><path d="m9 12 2 2 4-4"/>'],
    ship: ["blue", '<path d="M3 17h18l-2.5 4h-13Z"/><path d="M12 3v14"/><path d="M12 4l7 10h-7M12 7l-5 7h5"/>'],
    speech: ["purple", '<path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.2A8.5 8.5 0 1 1 21 11.5Z"/><circle cx="8.3" cy="11.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="12.3" cy="11.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="16.3" cy="11.5" r="1.1" fill="currentColor" stroke="none"/>'],
    star: ["orange", '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/>'],
    sun: ["orange", '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'],
    swords: ["purple", '<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2"/>'],
    target: ["orange", '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>'],
    thermometer: ["orange", '<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0Z"/><path d="M12 16V9"/>'],
    tree: ["green", '<path d="M12 2.5 6 10.5h3l-4 6.5h14l-4-6.5h3Z"/><path d="M12 17v4.5"/>'],
    vote: ["purple", '<path d="M4 12h16v9H4Z"/><path d="M8 12V4h8v8"/><path d="m10 8 1.5 1.5L14 7"/>'],
    wave: ["blue", '<path d="M2 9c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/><path d="M2 16c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/>'],
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const r1 = v => Math.round(v * 10) / 10;
  const fmt = v => { const s = String(Math.round(Math.abs(v) * 100) / 100); return v < 0 ? "−" + s : s; };
  const text = (x, y, s, size = 16, o = {}) => `<text x="${r1(x)}" y="${r1(y)}" font-size="${size}" font-weight="${o.w || 800}" fill="${o.fill || K.ink}" text-anchor="${o.anchor || "middle"}"${o.mid ? ' dominant-baseline="central"' : ""}>${esc(s)}</text>`;
  const dot = (x, y, r, fill, edge) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="${fill}" stroke="${edge}" stroke-width="2"/>`;
  const box = (x, y, w, h, fill, edge, o = {}) => `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="${o.rx ?? 8}" fill="${fill}" stroke="${edge}" stroke-width="${o.sw ?? 2}"/>`;
  const seg = (x1, y1, x2, y2, color, w = 2, o = "") => `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"${o}/>`;
  const arrowHead = (x, y, angle, color, size = 9) => {
    const p = a => `${r1(x + size * Math.cos(a))},${r1(y + size * Math.sin(a))}`;
    return `<path d="M${r1(x)},${r1(y)} L${p(angle + Math.PI * 0.85)} L${p(angle - Math.PI * 0.85)} Z" fill="${color}"/>`;
  };

  // Rows of five, like a ten frame.
  function dotGroup(n, cx, top, fill, edge, cell = 22, crossFrom = Infinity) {
    let out = "";
    const cols = Math.min(5, Math.max(1, n)), x0 = cx - (cols * cell) / 2 + cell / 2;
    for (let i = 0; i < n; i++) {
      const x = x0 + (i % 5) * cell, y = top + Math.floor(i / 5) * cell + cell / 2;
      if (i >= crossFrom) out += dot(x, y, cell * 0.36, "#fff", K.line) + seg(x - 6, y - 6, x + 6, y + 6, K.red, 3) + seg(x - 6, y + 6, x + 6, y - 6, K.red, 3);
      else out += dot(x, y, cell * 0.36, fill, edge);
    }
    return out;
  }
  function dotGrid(rows, cols, left, top, width, height, fill, edge, rowBoxes = false) {
    const cell = Math.min(width / cols, height / rows, 26);
    const x0 = left + (width - cols * cell) / 2, y0 = top + (height - rows * cell) / 2;
    let out = "";
    for (let r = 0; r < rows; r++) {
      if (rowBoxes) out += box(x0 - 3, y0 + r * cell + 1.5, cols * cell + 6, cell - 3, K.blueL, K.blue, { rx: (cell - 3) / 2, sw: 1.5 });
      for (let c = 0; c < cols; c++) out += dot(x0 + c * cell + cell / 2, y0 + r * cell + cell / 2, cell * (rowBoxes ? 0.3 : 0.36), fill, edge);
    }
    return out;
  }
  const fractionText = (x, y, n, d, color) => text(x, y - 6, String(n), 20, { fill: color }) + seg(x - 13, y + 1, x + 13, y + 1, color, 3) + text(x, y + 24, String(d), 20, { fill: color });

  const DRAW = {
    add(d) {
      const rows = Math.max(1, Math.ceil(Math.max(d.a, d.b) / 5)), h = rows * 22 + 16, top = Math.max(10, 70 - h / 2);
      return box(18, top, 122, h, K.blueL, K.blue) + dotGroup(d.a, 79, top + 8, K.blue, K.blueD) +
        text(160, top + h / 2, "+", 30, { mid: true }) +
        box(180, top, 122, h, K.orangeL, K.orange) + dotGroup(d.b, 241, top + 8, K.orange, K.orangeD) +
        text(160, 162, `${d.a} + ${d.b} = ${d.a + d.b}`, 24);
    },
    subtract(d) {
      const rows = Math.max(1, Math.ceil(d.a / 5)), h = rows * 24 + 16, top = Math.max(10, 70 - h / 2);
      return box(96, top, 128, h, K.blueL, K.blue) + dotGroup(d.a, 160, top + 8, K.blue, K.blueD, 24, d.a - d.b) +
        text(160, 162, `${d.a} − ${d.b} = ${d.a - d.b}`, 24);
    },
    multiply(d) {
      return dotGrid(d.a, d.b, 20, 8, 280, 116, K.blue, K.blueD) +
        text(160, 150, `${d.a} × ${d.b} = ${d.a * d.b}`, 22) + text(160, 171, `${d.a} row${d.a === 1 ? "" : "s"} of ${d.b}`, 13, { fill: K.soft, w: 700 });
    },
    divide(d) {
      const q = Math.floor(d.a / d.b), r = d.a % d.b, rows = d.b + (r ? 1 : 0), cols = Math.max(q, r, 1);
      const cell = Math.min(280 / cols, 116 / rows, 26), x0 = 20 + (280 - cols * cell) / 2, y0 = 8 + (116 - rows * cell) / 2;
      let out = "";
      for (let g = 0; g < d.b; g++) {
        out += box(x0 - 3, y0 + g * cell + 1.5, Math.max(q, 1) * cell + 6, cell - 3, K.blueL, K.blue, { rx: (cell - 3) / 2, sw: 1.5 });
        for (let c = 0; c < q; c++) out += dot(x0 + c * cell + cell / 2, y0 + g * cell + cell / 2, cell * 0.3, K.blue, K.blueD);
      }
      for (let c = 0; c < r; c++) out += dot(x0 + c * cell + cell / 2, y0 + d.b * cell + cell / 2, cell * 0.3, K.orange, K.orangeD);
      return out + text(160, 150, `${d.a} ÷ ${d.b} = ${q}${r ? ` R ${r}` : ""}`, 22) +
        text(160, 171, `${d.b} equal group${d.b === 1 ? "" : "s"} of ${q}${r ? `, ${r} left over` : ""}`, 13, { fill: K.soft, w: 700 });
    },
    fraction(d) {
      const bar = (y, h, n, den, fill, edge) => {
        let out = box(70, y, 230, h, "#fff", K.ink, { rx: 6, sw: 2.5 });
        const w = 230 / den;
        for (let i = 0; i < den; i++) {
          if (i < n) out += `<rect x="${r1(70 + i * w + 1.5)}" y="${r1(y + 1.5)}" width="${r1(w - 3)}" height="${r1(h - 3)}" rx="4" fill="${fill}" stroke="${edge}" stroke-width="1.5"/>`;
          if (i) out += seg(70 + i * w, y, 70 + i * w, y + h, K.ink, 2);
        }
        return out;
      };
      if (d.n2 != null) {
        const a = d.n * d.d2, b = d.n2 * d.d, sign = a === b ? "=" : a > b ? ">" : "<";
        return fractionText(36, 40, d.n, d.d, K.orangeD) + bar(26, 38, d.n, d.d, K.orange, K.orangeD) +
          fractionText(36, 98, d.n2, d.d2, K.greenD) + bar(84, 38, d.n2, d.d2, K.green, K.greenD) +
          text(185, 160, `${d.n}/${d.d} ${sign} ${d.n2}/${d.d2}`, 22);
      }
      const wholes = Math.max(1, Math.ceil(d.n / d.d)), h = wholes === 1 ? 46 : wholes === 2 ? 36 : 28, gap = 10;
      const top = 70 - (wholes * h + (wholes - 1) * gap) / 2;
      let out = fractionText(36, 64, d.n, d.d, K.orangeD);
      for (let i = 0; i < wholes; i++) out += bar(top + i * (h + gap), h, Math.min(d.d, d.n - i * d.d), d.d, K.orange, K.orangeD);
      const whole = Math.floor(d.n / d.d), left = d.n % d.d;
      return out + text(185, 160, d.n <= d.d ? `${d.n} of ${d.d} equal parts` : `${d.n}/${d.d} = ${whole}${left ? ` and ${left}/${d.d}` : ""}`, 18);
    },
    percent(d) {
      let out = box(26, 16, 140, 140, "#fff", K.ink, { rx: 6, sw: 2.5 });
      for (let i = 0; i < 100; i++) {
        const x = 31 + (i % 10) * 13, y = 21 + Math.floor(i / 10) * 13;
        out += `<rect x="${x}" y="${y}" width="11" height="11" rx="2" fill="${i < d.p ? K.orange : K.cream}" stroke="${i < d.p ? K.orangeD : K.line}" stroke-width="1"/>`;
      }
      return out + text(244, 88, `${d.p}%`, 42) + text(244, 116, `${d.p} out of 100`, 14, { fill: K.soft, w: 700 });
    },
    numberline(d) {
      const span = d.to - d.from, x = v => 30 + ((v - d.from) / span) * 260, y = 116;
      const step = [1, 2, 5, 10, 20, 25].find(s => span / s <= 10) || 25;
      let out = seg(18, y, 302, y, K.ink, 3) + arrowHead(306, y, 0, K.ink) + arrowHead(14, y, Math.PI, K.ink);
      for (let v = d.from; v <= d.to; v++) {
        const major = (v - d.from) % step === 0 || v === d.to || v === 0;
        if (span <= 20 || major) out += seg(x(v), y - (major ? 8 : 5), x(v), y + (major ? 8 : 5), K.ink, major ? 2.5 : 1.5);
        if (major && (v === d.to || d.to - v >= step / 2 || v === d.from)) out += text(x(v), y + 28, fmt(v), 13, { w: 800, fill: v === 0 ? K.ink : K.soft });
      }
      if (d.jump) {
        const [s, e] = d.jump, xs = x(s), xe = x(e), lift = Math.min(70, 26 + Math.abs(xe - xs) / 3);
        const mid = (xs + xe) / 2, top = y - lift * 1.35;
        out += `<path d="M${r1(xs)},${y - 4} Q${r1(mid)},${r1(top)} ${r1(xe)},${y - 4}" fill="none" stroke="${K.orange}" stroke-width="3.5" stroke-linecap="round"/>`;
        out += arrowHead(xe, y - 4, Math.atan2(y - 4 - top, xe - mid), K.orange, 11);
        out += text(mid, (y - 4 + top) / 2 - 14, (e > s ? "+" : "−") + fmt(Math.abs(e - s)), 18, { fill: K.orangeD });
        out += dot(xs, y, 7, K.blue, K.blueD);
      }
      for (const p of d.points || []) out += dot(x(p), y, 8, K.orange, K.orangeD) + (d.jump ? "" : text(x(p), y - 20, fmt(p), 17, { fill: K.orangeD }));
      return out;
    },
    place(d) {
      const hs = Math.floor(d.value / 100), ts = Math.floor(d.value / 10) % 10, os = d.value % 10;
      let out = text(160, 26, `${d.value} = ${[hs * 100, ts * 10, os].filter(Boolean).join(" + ")}`, 20);
      for (let i = 0; i < hs; i++) {
        const x = 14 + (i % 3) * 32, y = 44 + Math.floor(i / 3) * 32;
        out += box(x, y, 28, 28, K.blueL, K.blueD, { rx: 3, sw: 2 });
        for (let k = 1; k < 5; k++) out += seg(x + k * 5.6, y + 2, x + k * 5.6, y + 26, K.blue, 0.8) + seg(x + 2, y + k * 5.6, x + 26, y + k * 5.6, K.blue, 0.8);
      }
      for (let i = 0; i < ts; i++) {
        const x = 124 + i * 11;
        out += box(x, 44, 8, 92, K.greenL, K.greenD, { rx: 2, sw: 2 });
        for (let k = 1; k < 10; k++) out += seg(x + 1, 44 + k * 9.2, x + 7, 44 + k * 9.2, K.green, 1);
      }
      for (let i = 0; i < os; i++) out += box(250 + (i % 3) * 19, 44 + Math.floor(i / 3) * 19, 14, 14, K.orangeL, K.orangeD, { rx: 2, sw: 2 });
      const tag = (n, one, many) => `${n} ${n === 1 ? one : many}`;
      return out + text(62, 162, tag(hs, "hundred", "hundreds"), 13, { fill: K.blueD }) + text(173, 162, tag(ts, "ten", "tens"), 13, { fill: K.greenD }) + text(278, 162, tag(os, "one", "ones"), 13, { fill: K.orangeD });
    },
    clock(d) {
      const cx = 98, cy = 90, R = 74;
      let out = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${K.cream}" stroke="${K.ink}" stroke-width="4"/>`;
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2 - Math.PI / 2, big = i % 5 === 0, r0 = R - (big ? 10 : 6);
        out += seg(cx + r0 * Math.cos(a), cy + r0 * Math.sin(a), cx + (R - 3) * Math.cos(a), cy + (R - 3) * Math.sin(a), big ? K.ink : K.soft, big ? 2.5 : 1);
      }
      for (let h = 1; h <= 12; h++) { const a = (h / 12) * Math.PI * 2 - Math.PI / 2; out += text(cx + 51 * Math.cos(a), cy + 51 * Math.sin(a), String(h), 14, { mid: true }); }
      const hand = (turn, len, color, w) => { const a = turn * Math.PI * 2 - Math.PI / 2; return seg(cx, cy, cx + len * Math.cos(a), cy + len * Math.sin(a), color, w); };
      out += hand(d.m / 60, 56, K.orange, 4.5) + hand(((d.h % 12) + d.m / 60) / 12, 36, K.blueD, 7) + dot(cx, cy, 5, K.ink, K.ink); // the short hand on top
      const time = `${d.h}:${String(d.m).padStart(2, "0")}`;
      const say = d.m === 0 ? `${d.h} o’clock` : d.m === 30 ? `half past ${d.h}` : d.m === 15 ? `quarter past ${d.h}` : d.m === 45 ? `quarter to ${d.h % 12 + 1}` : `${d.m} min after ${d.h}`;
      return out + text(244, 92, time, 38) + text(244, 120, say, 13, { fill: K.soft, w: 700 });
    },
    rect(d) {
      let ratio = Math.min(3.2, Math.max(0.4, d.w / d.h));
      const maxW = 160, maxH = 120, w = Math.min(maxW, maxH * ratio), h = w / ratio, x0 = 42 + (maxW - w) / 2, y0 = 18 + (maxH - h) / 2;
      const grid = Number.isInteger(d.w) && Number.isInteger(d.h) && d.w <= 12 && d.h <= 12 && Math.abs(d.w / d.h - w / h) < 0.01;
      const area = d.show === "area";
      let out = box(x0, y0, w, h, area ? K.blueL : "#fff", area ? K.blueD : K.orange, { rx: 3, sw: area ? 3 : 6 });
      if (grid && area) {
        for (let i = 1; i < d.w; i++) out += seg(x0 + (i * w) / d.w, y0, x0 + (i * w) / d.w, y0 + h, K.blue, 1.2);
        for (let i = 1; i < d.h; i++) out += seg(x0, y0 + (i * h) / d.h, x0 + w, y0 + (i * h) / d.h, K.blue, 1.2);
      }
      out += text(x0 + w / 2, y0 + h + 22, fmt(d.w), 16) + text(x0 - 12, y0 + h / 2, fmt(d.h), 16, { anchor: "end", mid: true });
      const result = area ? fmt(Math.round(d.w * d.h * 100) / 100) : fmt(Math.round(2 * (d.w + d.h) * 100) / 100);
      return out + text(262, 62, area ? "Area" : "Perimeter", 14, { fill: K.soft, w: 700 }) +
        text(262, 90, area ? `${fmt(d.w)} × ${fmt(d.h)}` : `2 × (${fmt(d.w)} + ${fmt(d.h)})`, area ? 18 : 14) + text(262, 120, `= ${result}`, 24);
    },
    "right-triangle"(d) {
      const a = parseFloat(d.a), b = parseFloat(d.b);
      let ratio = a > 0 && b > 0 && /^\d+(\.\d+)?$/.test(d.a) && /^\d+(\.\d+)?$/.test(d.b) ? b / a : 4 / 3;
      ratio = Math.min(2.6, Math.max(0.6, ratio));
      const bh = Math.min(120, 200 / ratio), bw = bh * ratio, x0 = 160 - bw / 2 + 10, y0 = 140;
      const P = [[x0, y0], [x0 + bw, y0], [x0, y0 - bh]];
      let out = `<path d="M${P.map(p => p.map(r1).join(",")).join(" L")} Z" fill="${K.blueL}" stroke="${K.blueD}" stroke-width="3" stroke-linejoin="round"/>`;
      out += `<path d="M${r1(x0)},${r1(y0 - 14)} L${r1(x0 + 14)},${r1(y0 - 14)} L${r1(x0 + 14)},${r1(y0)}" fill="none" stroke="${K.blueD}" stroke-width="2"/>`;
      const hyp = Math.hypot(bw, bh), nx = bh / hyp, ny = bw / hyp; // points away from the right angle
      return out + text(x0 - 12, y0 - bh / 2, d.a, 18, { anchor: "end", mid: true }) + text(x0 + bw / 2, y0 + 24, d.b, 18) +
        text(x0 + bw / 2 + nx * 18, y0 - bh / 2 - ny * 18, d.c, 18, { anchor: "start", mid: true, fill: K.orangeD });
    },
    triangle(d) {
      const P = [[60, 146], [272, 146], [140, 22]];
      let out = `<path d="M${P.map(p => p.join(",")).join(" L")} Z" fill="${K.greenL}" stroke="${K.greenD}" stroke-width="3" stroke-linejoin="round"/>`;
      const labels = [d.A, d.B, d.C];
      P.forEach((p, i) => {
        if (!labels[i]) return;
        const q = P[(i + 1) % 3], s = P[(i + 2) % 3], u = v => { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; };
        const a = u([q[0] - p[0], q[1] - p[1]]), b = u([s[0] - p[0], s[1] - p[1]]), mid = u([a[0] + b[0], a[1] + b[1]]), R = 22;
        const sweep = a[0] * b[1] - a[1] * b[0] > 0 ? 1 : 0;
        out += `<path d="M${r1(p[0] + a[0] * R)},${r1(p[1] + a[1] * R)} A${R},${R} 0 0 ${sweep} ${r1(p[0] + b[0] * R)},${r1(p[1] + b[1] * R)}" fill="none" stroke="${K.greenD}" stroke-width="2"/>`;
        out += text(p[0] + mid[0] * 46, p[1] + mid[1] * 46, labels[i], 15, { mid: true });
      });
      return out;
    },
    circle(d) {
      const cx = 160, cy = 86, R = 68;
      let out = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${d.show === "area" ? K.orangeL : "#fff"}" stroke="${d.show === "circumference" ? K.orange : K.ink}" stroke-width="${d.show === "circumference" ? 7 : 3}"/>`;
      if (d.show === "diameter") out += seg(cx - R, cy, cx + R, cy, K.blueD, 4) + text(cx, cy - 12, d.r, 18, { fill: K.blueD });
      else out += seg(cx, cy, cx + R, cy, K.blueD, 4) + text(cx + R / 2, cy - 12, d.r, 18, { fill: K.blueD });
      out += dot(cx, cy, 4.5, K.ink, K.ink);
      const say = { radius: "radius", diameter: "diameter", area: "area = π × r²", circumference: "circumference = 2 × π × r" }[d.show];
      return out + text(160, 174, say, 15, { fill: K.soft, w: 700 });
    },
    angle(d) {
      const wide = d.deg > 100, vx = wide ? 190 : 70, vy = 132, L = wide ? 112 : 200, L2 = wide ? 112 : 112;
      const a = -d.deg * Math.PI / 180, ex = vx + L2 * Math.cos(a), ey = vy + L2 * Math.sin(a);
      let out = seg(vx, vy, vx + L, vy, K.ink, 4) + seg(vx, vy, ex, ey, K.ink, 4);
      if (d.deg === 90) out += `<path d="M${vx + 18},${vy} L${vx + 18},${vy - 18} L${vx},${vy - 18}" fill="none" stroke="${K.orange}" stroke-width="3"/>`;
      else out += `<path d="M${vx + 30},${vy} A30,30 0 ${d.deg > 180 ? 1 : 0} 0 ${r1(vx + 30 * Math.cos(a))},${r1(vy + 30 * Math.sin(a))}" fill="none" stroke="${K.orange}" stroke-width="3.5"/>`;
      const mid = a / 2, lr = d.deg < 30 ? 70 : 52;
      out += text(vx + lr * Math.cos(mid), vy + lr * Math.sin(mid), `${d.deg}°`, 17, { mid: true, fill: K.orangeD }) + dot(vx, vy, 5, K.ink, K.ink);
      const kind = d.deg < 90 ? "acute angle" : d.deg === 90 ? "right angle" : d.deg < 180 ? "obtuse angle" : "straight angle";
      return out + text(160, 168, kind, 15, { fill: K.soft, w: 700 });
    },
    line(d) { return graph(x => d.m * x + d.b, { ranges: lineRange(d), extra: slopeSteps(d) }) + text(250, 66, "y = " + poly(0, d.m, d.b), 17) + text(250, 96, `slope ${fmt(d.m)}`, 14, { fill: K.greenD, w: 800 }) + text(250, 118, `y-intercept ${fmt(d.b)}`, 14, { fill: K.orangeD, w: 800 }); },
    parabola(d) {
      const xv = -d.b / (2 * d.a), yv = d.c - (d.b * d.b) / (4 * d.a);
      const xr = [Math.floor(Math.min(-1, xv - 4)), Math.ceil(Math.max(1, xv + 4))];
      const yr = d.a > 0 ? [Math.floor(Math.min(-1, yv - 1)), Math.ceil(Math.max(1, yv + 8))] : [Math.floor(Math.min(-1, yv - 8)), Math.ceil(Math.max(1, yv + 1))];
      return graph(x => d.a * x * x + d.b * x + d.c, { ranges: [xr, yr], vertex: [xv, yv] }) + text(250, 72, "y = " + poly(d.a, d.b, d.c), 15) +
        text(250, 102, `vertex (${fmt(Math.round(xv * 100) / 100)}, ${fmt(Math.round(yv * 100) / 100)})`, 13, { fill: K.orangeD, w: 800 });
    },
    icon(d) {
      const [hue, body] = ICONS[d.icon], fill = K[hue + "L"], edge = K[hue], dark = K[hue + "D"];
      let lines = [d.text];
      if (d.text.length > 24) { const cut = d.text.lastIndexOf(" ", Math.ceil(d.text.length / 2) + 4); if (cut > 0) lines = [d.text.slice(0, cut), d.text.slice(cut + 1)]; }
      const size = lines.length > 1 ? 16 : 19;
      return box(12, 14, 296, 150, edge, edge, { rx: 18 }) + box(12, 10, 296, 150, fill, edge, { rx: 18 }) +
        `<svg x="122" y="${lines.length > 1 ? 18 : 24}" width="76" height="76" viewBox="0 0 24 24" fill="none" stroke="${dark}" color="${dark}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>` +
        lines.map((l, i) => text(160, (lines.length > 1 ? 120 : 134) + i * 21, l, size)).join("");
    },
  };
  // y = ax² + bx + c, written the way a student would.
  function poly(a, b, c) {
    const term = (k, v, first) => { if (!k) return ""; const s = Math.abs(k) === 1 && v ? v : fmt(Math.abs(k)) + v; return first ? (k < 0 ? "−" : "") + s : (k < 0 ? " − " : " + ") + s; };
    const parts = [a ? term(a, "x²", true) : "", b ? term(b, "x", !a) : "", c ? term(c, "", !a && !b) : ""].join("");
    return parts || "0";
  }
  function lineRange(d) {
    const R = Math.min(12, Math.max(5, Math.ceil(Math.abs(d.b)) + 2));
    return [[-R, R], [-R, R]];
  }
  // The slope as a staircase step from the y-intercept: run 1 (or 2–4 so the rise is whole).
  function slopeSteps(d) {
    const run = [1, 2, 3, 4].find(k => Number.isInteger(Math.round(d.m * k * 100) / 100)) || 1;
    return { from: [0, d.b], run, rise: d.m * run };
  }
  function graph(f, o) {
    const [[x0, x1], [y0, y1]] = o.ranges, L = 22, T = 12, S = 156;
    const px = x => L + ((x - x0) / (x1 - x0)) * S, py = y => T + S - ((y - y0) / (y1 - y0)) * S;
    let out = `<rect x="${L}" y="${T}" width="${S}" height="${S}" rx="4" fill="#fff" stroke="${K.line}" stroke-width="1.5"/>`;
    const stepX = (x1 - x0) > 16 ? 2 : 1, stepY = (y1 - y0) > 16 ? Math.ceil((y1 - y0) / 16) : 1;
    for (let x = Math.ceil(x0 / stepX) * stepX; x <= x1; x += stepX) if (x !== 0) out += seg(px(x), T, px(x), T + S, K.grid, 1);
    for (let y = Math.ceil(y0 / stepY) * stepY; y <= y1; y += stepY) if (y !== 0) out += seg(L, py(y), L + S, py(y), K.grid, 1);
    if (x0 <= 0 && x1 >= 0) out += seg(px(0), T, px(0), T + S, K.soft, 1.8);
    if (y0 <= 0 && y1 >= 0) out += seg(L, py(0), L + S, py(0), K.soft, 1.8);
    // The curve, cut where it leaves the box.
    let path = "", pen = false;
    for (let i = 0; i <= 160; i++) {
      const x = x0 + ((x1 - x0) * i) / 160, y = f(x);
      if (y >= y0 && y <= y1) { path += `${pen ? "L" : "M"}${r1(px(x))},${r1(py(y))} `; pen = true; } else pen = false;
    }
    out += `<path d="${path.trim()}" fill="none" stroke="${K.blue}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (o.extra) {
      const { from: [fx, fy], run, rise } = o.extra, inside = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
      if (rise && inside(fx + run, fy) && inside(fx + run, fy + rise))
        out += seg(px(fx), py(fy), px(fx + run), py(fy), K.green, 3, ' stroke-dasharray="5 4"') + seg(px(fx + run), py(fy), px(fx + run), py(fy + rise), K.green, 3, ' stroke-dasharray="5 4"');
      if (inside(fx, fy)) out += dot(px(fx), py(fy), 5.5, K.orange, K.orangeD);
    }
    if (o.vertex && o.vertex[0] >= x0 && o.vertex[0] <= x1 && o.vertex[1] >= y0 && o.vertex[1] <= y1) out += dot(px(o.vertex[0]), py(o.vertex[1]), 5.5, K.orange, K.orangeD);
    return out;
  }

  function describeDraw(d) {
    switch (d.type) {
      case "add": return `${d.a} dots and ${d.b} dots make ${d.a + d.b}`;
      case "subtract": return `${d.a} dots with ${d.b} crossed out leaves ${d.a - d.b}`;
      case "multiply": return `${d.a} rows of ${d.b} dots make ${d.a * d.b}`;
      case "divide": return `${d.a} dots in ${d.b} equal groups of ${Math.floor(d.a / d.b)}${d.a % d.b ? `, ${d.a % d.b} left over` : ""}`;
      case "fraction": return d.n2 != null ? `Fraction bars for ${d.n}/${d.d} and ${d.n2}/${d.d2}` : `Fraction bar with ${d.n} of ${d.d} parts shaded`;
      case "percent": return `${d.p} of 100 squares shaded: ${d.p}%`;
      case "numberline": return `Number line from ${d.from} to ${d.to}${d.jump ? `, jumping from ${d.jump[0]} to ${d.jump[1]}` : ""}${d.points ? `, marking ${d.points.join(", ")}` : ""}`;
      case "place": return `${d.value} in hundreds, tens and ones blocks`;
      case "clock": return `Clock showing ${d.h}:${String(d.m).padStart(2, "0")}`;
      case "rect": return `Rectangle ${d.w} by ${d.h}, showing its ${d.show}`;
      case "right-triangle": return `Right triangle with sides ${d.a}, ${d.b} and ${d.c}`;
      case "triangle": return `Triangle with angles ${[d.A, d.B, d.C].filter(Boolean).join(", ")}`;
      case "circle": return `Circle showing its ${d.show}, ${d.r}`;
      case "angle": return `A ${d.deg} degree angle`;
      case "line": return `Graph of the line y = ${poly(0, d.m, d.b)}`;
      case "parabola": return `Graph of y = ${poly(d.a, d.b, d.c)}`;
      case "icon": return d.text;
    }
    return "";
  }
  // → an <svg> string, or "" if the drawing isn't one Knox knows.
  function drawSvg(value) {
    const d = cleanDraw(value);
    if (!d) return "";
    return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(describeDraw(d))}" font-family="inherit">${DRAW[d.type](d)}</svg>`;
  }
  globalThis.KnoxDraw = { clean: cleanDraw, svg: drawSvg, describe: d => { const c = cleanDraw(d); return c ? describeDraw(c) : ""; } };
})();
