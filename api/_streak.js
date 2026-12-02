// api/_streak.js — the 🔥 study streak, shared by api/ask.js (a real
// question or Learn step) and api/flame-fest.js (a Flashcards review).
// Files starting with "_" aren't deployed as their own Vercel functions.

// Only successful substantive answers count. Streak days follow the
// student's own calendar (the app sends its local YYYY-MM-DD) so a day starts
// at their midnight, not 5pm in California. The server only accepts a date
// within one day of real UTC time and never moves a streak backwards, so a
// changed browser clock or timezone can't farm extra days.
import { barOn, barGrantRush } from "./_bar.js";
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const utcDayKey = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);
export function studyDay(clientDay) {
  const utc = utcDayKey();
  if (typeof clientDay === 'string' && DAY_KEY.test(clientDay)) {
    const diff = (Date.parse(clientDay) - Date.parse(utc)) / 86400000;
    if (Math.abs(diff) <= 1) return clientDay;
  }
  return utc;
}
// Flame Fest (November 2026): every study day in the event is saved as a
// flame on the student's calendar (users/{uid}.flameFest.days); rewards are
// claimed in api/flame-fest.js (which imports these dates).
export const FLAME_FEST_START = '2026-11-01', FLAME_FEST_END = '2026-11-30';
const inFlameFest = day => day >= FLAME_FEST_START && day <= FLAME_FEST_END;
// Advent Calendar (December 2026): every study day Dec 1–25 unlocks that day's
// door (users/{uid}.advent.days); doors are opened in api/flame-fest.js.
export const ADVENT_START = '2026-12-01', ADVENT_END = '2026-12-25';
// Blind bags, Series 1 "Knox's Christmas": earned behind Advent Calendar doors
// and for every 10 questions asked in December (up to 3 bags a day), opened any time.
export const BAGS_START = '2026-12-01', BAGS_END = '2026-12-31';
const BAG_EVERY = 10, BAGS_PER_DAY = 3;
export async function countQuestionForBags(db, uid, clientDay) {
  const day = studyDay(clientDay);
  if (day < BAGS_START || day > BAGS_END) return;
  const ref = db.collection('users').doc(uid);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const kb = snap.exists && snap.data().knoxBags && typeof snap.data().knoxBags === 'object' ? snap.data().knoxBags : {};
    const sameDay = kb.qDay === day, todayBags = sameDay ? Math.max(0, Number(kb.qBags) || 0) : 0;
    if (todayBags >= BAGS_PER_DAY) return;
    const count = Math.max(0, Number(kb.questions) || 0) + 1;
    const earned = count % BAG_EVERY === 0;
    tx.set(ref, { knoxBags: { ...kb, questions: count, qDay: day, qBags: todayBags + (earned ? 1 : 0), unopened: Math.max(0, Number(kb.unopened) || 0) + (earned ? 1 : 0) } }, { merge: true });
  });
}
const inAdvent = day => day >= ADVENT_START && day <= ADVENT_END;
const addDays = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
export async function advanceStudyStreak(db, uid, clientDay, { earnsAdvent = true } = {}) {
  const ref = db.collection('users').doc(uid);
  const today = studyDay(clientDay);
  const advanced = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : {};
    const last = data.streakLastDay;
    // A review may already have lit today's streak. An Ask or Learn turn
    // can still earn today's Advent door without increasing the streak twice.
    if (last === today) {
      if (earnsAdvent && inAdvent(today)) {
        const adv = data.advent || {};
        const days = Array.isArray(adv.days) ? adv.days : [];
        if (!days.includes(today)) tx.set(ref, { advent: { ...adv, days: [...days, today].sort() } }, { merge: true });
      }
      return;
    }
    // A last day beyond tomorrow (UTC) can't be real — treat it as no streak.
    const lastValid = typeof last === 'string' && DAY_KEY.test(last) && last <= utcDayKey(1);
    if (lastValid && last > today) return; // never move a streak backwards
    const gap = lastValid ? (Date.parse(today) - Date.parse(last)) / 86400000 : NaN;
    const previous = Math.max(0, Number(data.streakCount) || 0);
    const shields = Math.max(0, Math.floor(Number(data.flameShields) || 0));
    // Flame Shields (Flame Fest rewards) each cover one missed day, so the
    // streak carries on; one shield per missed day, used automatically.
    const missed = gap >= 2 ? gap - 1 : 0;
    const shielded = missed > 0 && missed <= shields;
    const count = gap === 1 || shielded ? Math.min(10000, previous + 1) : 1;
    // bestStreak keeps the longest streak ever, so streak badges stay earned
    // after a streak ends (shown on the profile).
    const best = Math.max(Math.floor(Number(data.bestStreak) || 0), lastValid ? previous : 0, count);
    const update = { streakLastDay: today, streakCount: count, bestStreak: best };
    if (shielded) update.flameShields = shields - missed;
    const savedDays = shielded ? Array.from({ length: missed }, (_, k) => addDays(last, k + 1)) : [];
    if (inFlameFest(today) || savedDays.some(inFlameFest)) {
      const fest = data.flameFest && typeof data.flameFest === 'object' ? data.flameFest : {};
      const days = new Set(Array.isArray(fest.days) ? fest.days : []);
      if (inFlameFest(today)) days.add(today);
      const shieldDays = new Set(Array.isArray(fest.shielded) ? fest.shielded : []);
      savedDays.filter(inFlameFest).forEach(d => shieldDays.add(d));
      update.flameFest = { ...fest, days: [...days].sort(), shielded: [...shieldDays].sort() };
    }
    if ((earnsAdvent && inAdvent(today)) || savedDays.some(inAdvent)) {
      const adv = data.advent && typeof data.advent === 'object' ? data.advent : {};
      const days = new Set(Array.isArray(adv.days) ? adv.days : []);
      if (earnsAdvent && inAdvent(today)) days.add(today);
      savedDays.filter(inAdvent).forEach(d => days.add(d)); // a Flame Shield keeps that day's door too
      update.advent = { ...adv, days: [...days].sort() };
    }
    tx.set(ref, update, { merge: true });
    return count;
  });
  // January: every 7 days of streak earns a Rush Hour (an hour where nothing uses the study bar).
  if (advanced && advanced % 7 === 0 && barOn()) {
    try { await barGrantRush(db, uid); } catch (err) { console.error('Rush Hour grant failed:', err?.message); }
  }
  return advanced || null;
}
