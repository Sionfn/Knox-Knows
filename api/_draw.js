// Knox drawings on flashcards (January): the server's copy of the checks in
// card-draw.js (which also draws them). A card stores a few numbers, like
// {type:"multiply",a:7,b:8}; anything else is dropped. Keep the two in step:
// tests/flashcard-drawings.mjs runs both on the same input.
const asNum = v => typeof v === "string" && /^\s*[-−]?\d+(\.\d+)?\s*$/.test(v) ? Number(v.replace("−", "-")) : v;
const int = (v, lo, hi) => { v = asNum(v); return Number.isInteger(v) && v >= lo && v <= hi ? v : null; };
const num = (v, lo, hi) => { v = asNum(v); return typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 100) / 100 : null; };
const label = (v, max = 8) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e6 ? String(Math.round(v * 100) / 100)
  : typeof v === "string" && v.trim() && v.trim().length <= max && !/[\u0000-\u001f<>]/.test(v) ? v.trim() : null;
const pick = (v, list) => list.includes(v) ? v : list[0];
const ICON_NAMES = "apple atom ball bolt book brain bulb calc camera cap chart clock cloud coin columns compass crown device dna doc drop eye factory fish flag flame flask gear globe heart house leaf lock magnet mail map mask math moon mountain music note palette paw pencil people person pin planet rocket ruler scales search shield ship speech star sun swords target thermometer tree vote wave".split(" ");
const TYPES = ["add", "subtract", "multiply", "divide", "fraction", "percent", "numberline", "place", "clock", "rect", "right-triangle", "triangle", "circle", "angle", "line", "parabola", "icon"];
export function cleanDraw(d) {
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

// Math drawings show the card's own numbers, so those cards skip the photo
// search. An "icon" tile is only the last resort.
export const isMathDraw = d => !!d && d.type !== "icon";

// Plain arithmetic Knox can always draw, even if the AI left "draw" out:
// "7 × 8", "What is 12 ÷ 3?", "9 - 4 = ?".
export function guessDraw(front) {
  const m = String(front || "").match(/^\s*(?:what\s+is\s+|solve:?\s*|find:?\s*)?(\d{1,3})\s*([+\-−–×xX*÷\/])\s*(\d{1,3})\s*(?:=\s*(?:\?|_+)?)?\s*\??\s*$/i);
  if (!m) return null;
  const a = Number(m[1]), b = Number(m[3]), op = m[2];
  if (op === "+") return cleanDraw({ type: "add", a, b });
  if (/[-−–]/.test(op)) return cleanDraw({ type: "subtract", a, b });
  if (/[×xX*]/.test(op)) return cleanDraw({ type: "multiply", a, b });
  if (op === "/" && a < b) return cleanDraw({ type: "fraction", n: a, d: b });
  return cleanDraw({ type: "divide", a, b });
}

// The icon tile for a card with no real picture: Knox's own pick of icon and
// words, or a light bulb with the start of the answer.
export const ICONS = ICON_NAMES;
export function iconDraw(icon, card) {
  const own = icon && typeof icon === "object" ? icon : {};
  const short = String(card?.back || "").replace(/^(true|false)\.\s*/i, "").split(/(?<=[a-z0-9)])[.;:!?](\s|$)/i)[0];
  return cleanDraw({ type: "icon", icon: own.icon, text: own.text }) || cleanDraw({ type: "icon", icon: "bulb", text: own.text })
    || cleanDraw({ type: "icon", icon: "bulb", text: short || String(card?.front || "") });
}
