// api/_bar.js — the study bar (January 2027 update; replaces question credits).
//
// One bar per account. Everything that uses AI takes a bite out of it, sized by
// how much work the AI really did (within a range per kind, so nothing jumps).
// Numbers are "% of the Free bar"; Knox Plus has 5 Free bars' worth; Mega Knox
// has no bar.
//
//   free (no AI or not real work): small talk, calculator, graphing, playing
//     sims, studying flashcards, Community, replies inside a Learn lesson,
//     Keep going in a Whiteboard lesson (parts 2–5, api/_board-lesson.js)
//   typed question          1–8   (quick 1–3, with steps 4–6, long up to 8)
//   one photo / snip        6–9
//   worksheet / several     10–15
//   PDF / Word / PowerPoint 6–12
//   web search              +2
//   flashcard deck          10 (12 from photos or notes)
//   Quiz me choices         3 (once per deck)
//   Knox builds a sim       6
//
// Final numbers (Dec 6, 2026): a photo is a typed question plus a little for
// reading the picture, so one Free bar covers a whole homework session of
// photos (about 11–16), and a Boost covers a second one.
//
// The bar refills completely 5 hours after the first use of a session (nothing
// counts down while it's full). If any bar is left, a question always goes
// through. Boosts: 2 every Monday (save up to 4) — a Boost refills the bar now,
// any time it isn't already full (the app asks first). Rush Hour: earned (save up to 3); for 60 minutes
// nothing uses the bar (a hidden safety limit stops bots).
//
// Stored in users/{uid}/usage/studyBar (server only; the browser never writes it). The
// Ambassador Update Center keeps its own, usage/barNext, so nothing tried there carries over
// to the real site. (Until Dec 7 the Update Center saved to usage/bar; nothing reads that now.)

import { tierOf, plusUsesCredits } from "./_plans.js";
import { isPrivateBuild } from "./_private-flag.js";

export const BAR_START = Date.parse("2027-01-01T08:00:00Z"); // midnight Pacific, Jan 1
// On in the private preview (Vercel preview deploys), on the private version
// (next.knoxknowsapp.com, api/_private.js) and from Jan 1 on the live site.
export const barOn = (now = Date.now()) =>
  process.env.VERCEL_ENV === "preview" || process.env.KNOX_BAR === "1" || isPrivateBuild() || now >= BAR_START;

export const WINDOW_MS = 5 * 60 * 60 * 1000;
export const CAPACITY = { free: 100, plus: 500 };
export const BOOSTS_PER_WEEK = 2, BOOSTS_MAX = 4;
export const RUSH_MS = 60 * 60 * 1000, RUSH_MAX = 3, RUSH_SAFETY = 120; // uses per Rush Hour
// Prizes (Knox's Board Game) can go past the usual caps, up to this many saved.
export const HOLD_MAX = 10;
// The Ambassador Update Center only: its Private only settings add as many as you like (for trying them).
export const TEST_HOLD_MAX = 999;
const holdMax = () => isPrivateBuild() ? TEST_HOLD_MAX : HOLD_MAX;
export const KINDS = {
  typed:     { min: 1,  max: 8,  reserve: 5 },
  photo:     { min: 6,  max: 9,  reserve: 7 },
  worksheet: { min: 10, max: 15, reserve: 12 },
  file:      { min: 6,  max: 12, reserve: 9 },
  deck:      { min: 10, max: 10, reserve: 10 },
  deckNotes: { min: 12, max: 12, reserve: 12 },
  quiz:      { min: 3,  max: 3,  reserve: 3 },
  sim:       { min: 6,  max: 6,  reserve: 6 },
};
export const SEARCH_EXTRA = 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Which bar an account uses: Free one bar, Knox Plus (since Dec 1) 5 bars' worth;
// Mega Knox and Plus from before Dec 1 (until it renews) have none (null).
export function barTierFor(userData, now = Date.now()) {
  if (!barOn(now)) return null;
  const t = tierOf(userData || {}, now);
  return t === "free" ? "free" : t === "plus" && plusUsesCredits(userData || {}, now) ? "plus" : null;
}

// Which kind of question this is (Ask Knox and a Learn lesson's first message).
export const kindOf = ({ images = 0, doc = false } = {}) =>
  images > 1 ? "worksheet" : images === 1 ? "photo" : doc ? "file" : "typed";

// How much of the bar an answer really used. Counts the student's part: the
// answer Knox wrote (by far the biggest), what they sent, and old chat history
// only lightly (re-reading earlier messages shouldn't make later ones pricey).
// Knox's own instructions don't count.
export function unitsFor(kind, { outputTokens = 0, questionChars = 0, historyChars = 0, docChars = 0, images = 0, searched = false } = {}) {
  const k = KINDS[kind] || KINDS.typed;
  const out = Math.max(0, Number(outputTokens) || 0);
  const said = (Number(questionChars) || 0) / 4 * 0.2 + (Number(historyChars) || 0) / 4 * 0.03;
  let u;
  if (kind === "typed") u = (out + said) / 85;                                  // ~100 tokens → 1, ~450 → 5, ~700+ → 8
  else if (kind === "photo") u = 6 + (out + said) / 300;                        // ~300 → 7, ~600 → 8, ~900+ → 9
  else if (kind === "worksheet") u = 7 + 1.5 * Math.max(2, images) + (out + said) / 400;
  else if (kind === "file") u = 6 + (Number(docChars) || 0) / 6000 + (out + said) / 400;
  else u = k.reserve;
  return clamp(Math.round(u), k.min, k.max) + (searched ? SEARCH_EXTRA : 0);
}

// The Monday that starts this week (Pacific time), as a key like "2026-12-28".
export function weekKey(now = Date.now()) {
  const d = new Date(now - 8 * 3600e3); // Pacific (good enough for a weekly gift)
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)).toISOString().slice(0, 10);
}

// The bar as of now: a finished 5-hour window refills it; a new week adds 2 Boosts;
// a finished Rush Hour ends.
export function barState(saved, now = Date.now()) {
  const n = v => Number.isFinite(Number(v)) ? Number(v) : 0;
  const s = {
    used: Math.max(0, n(saved?.used)), windowStart: n(saved?.windowStart),
    boosts: saved && Number.isFinite(Number(saved.boosts)) ? n(saved.boosts) : BOOSTS_PER_WEEK,
    boostWeek: typeof saved?.boostWeek === "string" ? saved.boostWeek : "",
    rush: clamp(n(saved?.rush), 0, holdMax()), rushUntil: n(saved?.rushUntil), rushCount: n(saved?.rushCount),
  };
  if (s.windowStart && now - s.windowStart >= WINDOW_MS) { s.used = 0; s.windowStart = 0; }
  if (!s.used) s.windowStart = 0;
  const wk = weekKey(now);
  if (s.boostWeek !== wk) {
    if (s.boostWeek) {
      const weeks = Math.floor((Date.parse(wk) - Date.parse(s.boostWeek)) / (7 * 86400000));
      if (weeks > 0) s.boosts = Math.max(s.boosts, Math.min(BOOSTS_MAX, s.boosts + weeks * BOOSTS_PER_WEEK));
    } // a brand-new bar starts with 2; prizes above 4 are kept
    s.boostWeek = wk;
  }
  s.boosts = clamp(s.boosts, 0, holdMax());
  if (s.rushUntil && s.rushUntil <= now) { s.rushUntil = 0; s.rushCount = 0; }
  return s;
}
export const rushOn = (s, now = Date.now()) => s.rushUntil > now;

// What the app shows: how full, when it refills, about how many more, Boosts and Rush Hours.
export function barReport(s, tier, now = Date.now()) {
  const cap = CAPACITY[tier] || CAPACITY.free, left = Math.max(0, cap - s.used);
  return {
    on: true, tier, cap, used: Math.min(cap, s.used), left, pct: left > 0 && left * 100 < cap ? Math.round(1000 * left / cap) / 10 : Math.round(100 * left / cap),
    resetsAt: s.used > 0 && s.windowStart ? s.windowStart + WINDOW_MS : 0,
    estimate: { questions: Math.floor(left / 5), photos: Math.floor(left / 7.5) },
    boosts: s.boosts, boostsMax: BOOSTS_MAX, canBoost: s.boosts > 0 && s.used > 0,
    rush: s.rush, rushMax: RUSH_MAX, rushUntil: rushOn(s, now) ? s.rushUntil : 0,
  };
}

export const barDoc = () => isPrivateBuild() ? "barNext" : "studyBar";
export const barRef = (db, uid) => db.collection("users").doc(uid).collection("usage").doc(barDoc());
const save = (tx, ref, s) => tx.set(ref, { ...s, updatedAt: new Date().toISOString() });

// Before an answer: take its usual bite now (so two tabs can't both spend the
// last bit), settled to the real amount afterwards. Rush Hour takes nothing.
export async function barReserve(db, uid, tier, kind, now = Date.now()) {
  const ref = barRef(db, uid), cap = CAPACITY[tier] || CAPACITY.free;
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref), s = barState(snap.exists ? snap.data() : null, now);
    if (rushOn(s, now)) {
      if (s.rushCount >= RUSH_SAFETY) { save(tx, ref, s); return { allowed: false, rushLimit: true, bar: barReport(s, tier, now) }; }
      s.rushCount += 1; save(tx, ref, s);
      return { allowed: true, charge: { kind: "bar", tier, reserved: 0, windowStart: s.windowStart, rush: true }, bar: barReport(s, tier, now) };
    }
    if (s.used >= cap) { save(tx, ref, s); return { allowed: false, bar: barReport(s, tier, now) }; }
    const reserved = Math.min(cap - s.used, (KINDS[kind] || KINDS.typed).reserve);
    if (!s.windowStart) s.windowStart = now;
    s.used += reserved; save(tx, ref, s);
    return { allowed: true, charge: { kind: "bar", tier, reserved, windowStart: s.windowStart }, bar: barReport(s, tier, now) };
  });
}

// After a usable answer: swap the usual bite for what it really used (never
// past an empty bar — if any bar was left, the question goes through).
export async function barSettle(db, uid, charge, units, now = Date.now()) {
  if (!charge || charge.rush) return null;
  const ref = barRef(db, uid), cap = CAPACITY[charge.tier] || CAPACITY.free;
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref), s = barState(snap.exists ? snap.data() : null, now);
    if (s.windowStart === charge.windowStart) { s.used = Math.max(0, Math.min(cap, s.used - charge.reserved + Math.max(0, units))); save(tx, ref, s); }
    return barReport(s, charge.tier, now);
  });
}

// A failed answer gives its bite back.
export async function barRefund(db, uid, charge, now = Date.now()) {
  if (!charge) return;
  const ref = barRef(db, uid);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref), s = barState(snap.exists ? snap.data() : null, now);
    if (charge.rush) { s.rushCount = Math.max(0, s.rushCount - 1); save(tx, ref, s); return; }
    if (s.windowStart === charge.windowStart) { s.used = Math.max(0, s.used - charge.reserved); if (!s.used) s.windowStart = 0; save(tx, ref, s); }
  });
}

// For /api/me: the bar right now (saves a new week's Boosts or a finished window).
export async function barRead(db, uid, tier, now = Date.now()) {
  const ref = barRef(db, uid);
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref), raw = snap.exists ? snap.data() : null, s = barState(raw, now);
    if (!raw || raw.used !== s.used || raw.boosts !== s.boosts || raw.boostWeek !== s.boostWeek || raw.rushUntil !== s.rushUntil) save(tx, ref, s);
    return barReport(s, tier, now);
  });
}

// The student's buttons: use a Boost (refill now) or start a Rush Hour.
export async function barAction(db, uid, tier, action, now = Date.now()) {
  const ref = barRef(db, uid), cap = CAPACITY[tier] || CAPACITY.free;
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref), s = barState(snap.exists ? snap.data() : null, now);
    if (action === "boost") {
      if (s.boosts < 1) return { error: "You don't have a Boost right now. New ones come every Monday.", bar: barReport(s, tier, now) };
      if (s.used <= 0) return { error: "Your bar is already full — save your Boost for later.", bar: barReport(s, tier, now) };
      s.boosts -= 1; s.used = 0; s.windowStart = 0;
    } else if (action === "rush") {
      if (rushOn(s, now)) return { error: "A Rush Hour is already running.", bar: barReport(s, tier, now) };
      if (s.rush < 1) return { error: "You don't have a Rush Hour yet. Earn one with a 7-day streak.", bar: barReport(s, tier, now) };
      s.rush -= 1; s.rushUntil = now + RUSH_MS; s.rushCount = 0;
    } else return { error: "Unknown action.", bar: barReport(s, tier, now) };
    save(tx, ref, s);
    return { ok: true, bar: barReport(s, tier, now) };
  });
}

// Include the bar balance in the same transaction as the event that earned it.
export function savePrize(tx, ref, snapshot, boosts, rush, now) {
  const s = barState(snapshot.data(), now);
  const before = s.rush + s.boosts;
  s.boosts = Math.max(s.boosts, Math.min(HOLD_MAX, s.boosts + boosts));
  s.rush = Math.max(s.rush, Math.min(HOLD_MAX, s.rush + rush));
  save(tx, ref, s);
  return s.rush + s.boosts > before;
}

// Earned Rush Hours (a 7-day streak, events…), up to RUSH_MAX saved (board prizes: HOLD_MAX).
export async function barGrantRush(db, uid, count = 1, now = Date.now(), cap = RUSH_MAX) {
  const ref = barRef(db, uid);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref), s = barState(snap.exists ? snap.data() : null, now);
    s.rush = Math.max(s.rush, Math.min(cap, s.rush + count)); save(tx, ref, s);
  });
}

// Earned Boosts, up to BOOSTS_MAX saved (Knox's Board Game prizes: HOLD_MAX).
export async function barGrantBoost(db, uid, count = 1, now = Date.now(), cap = BOOSTS_MAX) {
  const ref = barRef(db, uid);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref), s = barState(snap.exists ? snap.data() : null, now);
    s.boosts = Math.max(s.boosts, Math.min(cap, s.boosts + count)); save(tx, ref, s);
  });
}

// The message when the bar is empty.
export function emptyMessage(bar, tier, now = Date.now()) {
  const mins = Math.max(1, Math.ceil(((bar?.resetsAt || 0) - now) / 60000)), h = Math.floor(mins / 60), m = mins % 60;
  const when = bar?.resetsAt ? `in ${h ? `${h}h` : ""}${h && m ? " " : ""}${m || !h ? `${m}m` : ""}` : "soon";
  const extra = [bar?.canBoost ? "use a Boost to refill it now" : "", bar?.rush ? "start a Rush Hour" : ""].filter(Boolean).join(", or ");
  return `Your study bar is empty. It refills completely ${when}${extra ? ` — or ${extra}` : ""}.` +
    (extra ? "" : " Invite a friend: when they join Knox, you get a free Rush Hour.") + " Mega Knox has no bar at all.";
}
