// api/_board-lesson.js — Whiteboard lessons that keep going (January 2027, website).
//
// A Whiteboard question starts a lesson. When a board ends, Knox offers 2–3 next
// steps ("Keep going"); tapping one draws the next part of the same lesson. Usage
// works like Learn, the other mode that teaches over several turns:
//
//   part 1 (your question)            uses the study bar like any question
//   parts 2–5 (a "Keep going" tap)    free: part of the lesson (like Learn's replies)
//   your own typed question           uses the bar like any question; the lesson goes on
//   after part 5, or 2 hours          the lesson is done: a new topic is a new lesson
//
// Only the exact next steps Knox offered on the latest board are free, and each
// only once, so a free part can't be used to ask something else. Part 5 is a
// wrap-up of the whole lesson, and its next steps start new lessons.
//
// Stored in users/{uid}/boardLessons/{lessonId} (server only): createdAt, parts
// (lesson parts drawn), offered (Knox's latest next steps), titles (each part).

export const LESSON_PARTS = 5;
export const LESSON_MS = 2 * 60 * 60 * 1000;
export const LESSON_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

const norm = s => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/\s+/g, ' ').trim();
const lessonRef = (db, uid, id) => db.collection('users').doc(uid).collection('boardLessons').doc(id);

// Before the answer. tap = 'free' when the app offered this as a free next part.
// → { free, part, fresh, expired, titles }
//   free: this part doesn't use the bar (parts was counted, offered cleared)
//   part: the part this board is (a typed question mid-lesson keeps the current part)
//   fresh: a new lesson starts with this board (part 1)
//   expired: the app offered a free part, but the lesson ran out of time first
export async function takeLessonPart(db, uid, id, question, { tap = null, renew = false, now = Date.now() } = {}) {
  if (!db || !uid || !LESSON_ID.test(id || '')) return null;
  const ref = lessonRef(db, uid, id);
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { free: false, part: 1, fresh: true, titles: [] };
    const d = snap.data() || {}, parts = Number(d.parts) || 0, titles = Array.isArray(d.titles) ? d.titles : [];
    const over = now - (Number(d.createdAt) || 0) > LESSON_MS, full = parts >= LESSON_PARTS;
    const raw = Array.isArray(d.offered) ? d.offered : [], offered = raw.map(norm);
    if (!over && !full && question && offered.includes(norm(question))) {
      tx.update(ref, { parts: parts + 1, offered: [] });
      return { free: true, part: parts + 1, fresh: false, titles, offered: raw };
    }
    if (over || full) {
      // Out of time, though the app still showed the step as free: ask first (like Learn).
      if (over && !full && tap === 'free' && !renew) return { free: false, part: 1, fresh: true, expired: true, titles };
      return { free: false, part: 1, fresh: true, titles: [] };
    }
    return { free: false, part: parts, fresh: false, titles };
  });
}

// A free part whose answer failed: give it back (and its next steps, so the tap still works).
export async function refundLessonPart(db, uid, id, offered) {
  const ref = lessonRef(db, uid, id);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (snap.exists && (Number(snap.data().parts) || 0) > 1) tx.update(ref, { parts: snap.data().parts - 1, ...(offered ? { offered } : {}) });
  });
}

// The board's title and next steps, from the saved lines (api/_whiteboard.js decodeBoardOutput).
export function boardBits(answer) {
  const text = String(answer || '');
  const title = (/^Board:\s*(.+)$/m.exec(text)?.[1] || '').trim().slice(0, 60);
  const next = (/^Next:\s*(.+)$/m.exec(text)?.[1] || '').split('|').map(s => s.trim().slice(0, 40)).filter(Boolean).slice(0, 3);
  return { title, next };
}

// After the answer: remember this board's next steps (the only free taps) and its title.
export async function saveLessonPart(db, uid, id, taken, answer, now = Date.now()) {
  const { title, next } = boardBits(answer);
  const ref = lessonRef(db, uid, id);
  // A wrap-up's next steps start new lessons: nothing more is free in this one.
  const offered = taken.part >= LESSON_PARTS ? [] : next;
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (taken.fresh || !snap.exists) { tx.set(ref, { createdAt: now, parts: 1, offered, titles: title ? [title] : [] }); return; }
    const titles = Array.isArray(snap.data().titles) ? snap.data().titles : [];
    tx.update(ref, { offered, ...(taken.free && title ? { titles: [...titles, title].slice(-LESSON_PARTS) } : {}) });
  });
}

// The admin dashboard's lesson counter for this board (api/ask.js adds 1 to it on
// stats/{day}): a new lesson, the part a Keep going tap reached, or a typed question
// mid-lesson. Only totals: never who, or what was asked.
export function lessonStatField(taken) {
  if (!taken) return null;
  if (taken.fresh) return 'lessonStarts';
  if (taken.free) return 'lessonPart' + Math.min(Math.max(Number(taken.part) || 2, 2), LESSON_PARTS);
  return 'lessonTyped';
}

// What Knox hears about the lesson (api/ask.js adds it to a board's prompt).
export function lessonInstruction(taken, choice) {
  if (!taken) return '';
  const so = taken.titles?.length ? ' The parts so far: ' + taken.titles.map((t, i) => (i + 1) + '. ' + t).join('; ') + '.' : '';
  if (taken.fresh) return 'This board starts a Whiteboard lesson that keeps going, up to ' + LESSON_PARTS + ' parts. Explain this question fully on this board. ' +
    'For next, give 2–3 choices for the next part of this lesson, each a short tap that goes deeper or wider on this topic (like "What the valves do", "Trace one drop of blood", "Quiz me on the heart").';
  if (!taken.free) return 'This is a question in the middle of a Whiteboard lesson (part ' + taken.part + ' of ' + LESSON_PARTS + ').' + so +
    ' Answer it on this board. For next, give 2–3 choices that continue the lesson.';
  if (taken.part >= LESSON_PARTS) return 'This is the last part (' + taken.part + ' of ' + LESSON_PARTS + ') of a Whiteboard lesson.' + so +
    ' The student picked "' + String(choice).slice(0, 60) + '". Make this board a wrap-up: pull the whole lesson together on one board (the key idea from each part, ' +
    'reusing the same picture if there was one), and a check that uses what they learned. For next, give 2–3 new topics to learn next (each starts a new lesson).';
  return 'This is part ' + taken.part + ' of ' + LESSON_PARTS + ' of a Whiteboard lesson that keeps going.' + so +
    ' The student picked "' + String(choice).slice(0, 60) + '" from your choices: teach just that, building on the boards before (if it\'s about the same picture, draw it again and name only the new parts). ' +
    'Don\'t repeat what earlier parts already showed, and leave sim "" if that sim was already in this lesson. For next, give 2–3 choices for the next part, each a short tap (one can be "Quiz me on this").';
}
