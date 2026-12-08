// api/_board.js — Knox's Board Game (the January 2027 event).
//
// Knox races Rook the raccoon along a 50-space board. THE RULES (made harder
// on Dec 2 after a playtest — the first version was won in about a week by
// anyone who studied, even only on weekends):
//
//   1. Studying earns dice rolls: the first question of a day earns one, and
//      10 more that day earn a second (2 a day at most). Your first roll is free.
//   2. Rook starts when you do and moves 3 spaces every day — plus 2 more for
//      every day you skip.
//   3. Sleds slide you ahead; thin ice slides you back.
//   4. Rook grabs any gift he reaches before you.
//   5. Land exactly on 50 to finish; roll too high and you bounce back.
//   6. Beat Rook to 50 for the grand prize. If Rook gets there first, he wins
//      and takes back the gifts you won on the board that you haven't used.
//      (You can still finish for the Finish badge.)
//
// Stored in users/{uid}.board (server only; the browser never writes it); the Ambassador
// Update Center keeps its own, users/{uid}.boardNext, so nothing played there carries over:
//   { pos, rolls, day, qToday, rollsToday, start, studyDays, got: { [space]: iso },
//     won: { boost, rush, shields }, finishedAt, beatRook, rookWon, rolled }
// Rolls and prizes are decided here (api/flame-fest.js routes them); the app
// only shows them.

import { studyDay } from "./_streak.js";
import { isPrivateBuild } from "./_private-flag.js";

export const SPACES = 50, ROLLS_PER_DAY = 2, MORE_FOR_SECOND = 10, MAX_SAVED_ROLLS = 10;
export const ROOK_PER_DAY = 3, ROOK_PER_SKIP = 2;
export const BOARD_START = "2027-01-01", BOARD_END = "2027-01-31", BOARD_PLAY_UNTIL = "2027-02-07";
// The private preview (Vercel preview deploys) and the Ambassador Update Center play it now, from Dec 2.
const PREVIEW_START = "2026-12-02";
const onPreview = () => process.env.VERCEL_ENV === "preview" || process.env.KNOX_BOARD === "1" || isPrivateBuild();
// Where the board is saved on the user (see above), and what is saved there now.
export const boardField = () => isPrivateBuild() ? "boardNext" : "board";
export const rawBoard = data => { const r = data?.[boardField()]; return r && typeof r === "object" ? r : {}; };
export const boardStart = () => onPreview() ? PREVIEW_START : BOARD_START;
export const boardOpen = day => day >= boardStart() && day <= BOARD_PLAY_UNTIL; // can roll (a week to finish after Jan 31)
export const boardEarning = day => day >= boardStart() && day <= BOARD_END;     // studying earns rolls

// Land exactly on a sled and slide ahead; on thin ice and slide back.
export const SLEDS = { 8: 13, 21: 26, 33: 38, 44: 48 };
export const ICE = { 15: 10, 28: 22, 39: 31, 47: 41 };
// Gifts on the way. Accounts with a study bar get Boosts and Rush Hours; Mega
// Knox (no bar) gets Flame Shields in their place.
const GIFTS = {
  5:  { bar: { boost: 1 },             label: "A Boost",                   icon: "boost" },
  11: { all: { shields: 1 },           label: "A Flame Shield",            icon: "shield" },
  17: { bar: { rush: 1 },              label: "A Rush Hour",               icon: "alarm" },
  25: { bar: { boost: 1, shields: 1 }, label: "A Boost + a Flame Shield",  icon: "gift", noBar: { shields: 2 }, noBarLabel: "2 Flame Shields" },
  30: { bar: { rush: 1 },              label: "A Rush Hour",               icon: "alarm" },
  36: { all: { shields: 1 },           label: "A Flame Shield",            icon: "shield" },
  42: { bar: { boost: 1 },             label: "A Boost",                   icon: "boost" },
  50: { bar: { rush: 1 },              label: "A Rush Hour + the Finish badge", icon: "star", noBarLabel: "A Flame Shield + the Finish badge" },
};
export const GIFT_SPACES = Object.keys(GIFTS).map(Number);
// Beat Rook to space 50: 3 days of Mega Knox (Mega Knox members: the Golden Flame + 2 Flame Shields).
export const BEAT_ROOK = {
  free: { gives: { megaDays: 3 }, label: "3 days of Mega Knox", icon: "gem" },
  mega: { gives: { style: "gold", shields: 2 }, label: "The Golden Flame + 2 Flame Shields", icon: "flameGold" },
};

export function giftFor(n, hasBar) {
  const g = GIFTS[n]; if (!g) return null;
  if (g.all) return { gives: { ...g.all }, label: g.label, icon: g.icon };
  if (hasBar) return { gives: { ...g.bar }, label: g.label, icon: g.icon };
  // No bar: each Boost or Rush Hour becomes a Flame Shield.
  const shields = g.noBar?.shields ?? ((g.bar.boost || 0) + (g.bar.rush || 0) + (g.bar.shields || 0));
  return { gives: { shields }, label: g.noBarLabel || (shields > 1 ? `${shields} Flame Shields` : "A Flame Shield"), icon: "shield" };
}
export const beatRookPrize = tier => tier === "mega" ? BEAT_ROOK.mega : BEAT_ROOK.free;

const dayNum = day => Math.floor(Date.parse(day + "T00:00:00Z") / 86400000);

export function boardOf(data) {
  const r = data?.[boardField()], b = r && typeof r === "object" ? r : null;
  const n = v => Math.max(0, Math.floor(Number(v) || 0));
  const w = b?.won && typeof b.won === "object" ? b.won : {};
  return {
    pos: Math.min(SPACES, n(b?.pos)),
    rolls: b ? Math.min(MAX_SAVED_ROLLS, n(b.rolls)) : 1, // your first roll is free
    day: typeof b?.day === "string" ? b.day : "",
    qToday: n(b?.qToday), rollsToday: n(b?.rollsToday),
    start: typeof b?.start === "string" ? b.start : "",
    studyDays: n(b?.studyDays),
    got: b?.got && typeof b.got === "object" ? { ...b.got } : {},
    won: { boost: n(w.boost), rush: n(w.rush), shields: n(w.shields) },
    finishedAt: typeof b?.finishedAt === "string" ? b.finishedAt : "",
    beatRook: b?.beatRook === true,
    rookWon: b?.rookWon && typeof b.rookWon === "object" ? b.rookWon : null,
    rolled: n(b?.rolled),
  };
}

// Days you skipped since you started (today doesn't count until it's over).
export function skippedDays(board, day) {
  if (!board.start || day <= board.start) return 0;
  const before = board.studyDays - (board.day === day ? 1 : 0);
  return Math.max(0, dayNum(day) - dayNum(board.start) - before);
}
// Rook: starts when you do (your first question or roll), 3 spaces a day
// (3 on your first day), plus 2 for every day you skip. 0 before you start.
export function rookPos(board, day) {
  if (!board.start || day < board.start) return 0;
  const days = dayNum(day) - dayNum(board.start) + 1;
  return Math.min(SPACES, days * ROOK_PER_DAY + skippedDays(board, day) * ROOK_PER_SKIP);
}

// A real question (Ask Knox or Learn) during the event. Returns the new board
// and whether it earned a roll.
export function countQuestion(board, day) {
  const b = { ...board };
  if (!b.start) b.start = day;
  if (b.day !== day) { b.day = day; b.qToday = 0; b.rollsToday = 0; b.studyDays += 1; }
  b.qToday += 1;
  let earned = false;
  if (b.rollsToday < ROLLS_PER_DAY && (b.qToday === 1 || b.qToday === 1 + MORE_FOR_SECOND)) {
    b.rollsToday += 1; earned = true;
    b.rolls = Math.min(MAX_SAVED_ROLLS, b.rolls + 1);
  }
  return { board: b, earned };
}
// How many more questions today until the next roll (0 = none left today).
export function nextRollIn(board, day) {
  const q = board.day === day ? board.qToday : 0, r = board.day === day ? board.rollsToday : 0;
  if (r >= ROLLS_PER_DAY) return 0;
  return r === 0 ? 1 : Math.max(1, 1 + MORE_FOR_SECOND - q);
}

// Move by a die roll. Knox hops forward space by space; past 50 he bounces
// back (you need the exact number); then a sled or thin ice. Gifts passed on
// the way are won, unless Rook (on space `rook`) reached them first.
export function moveBy(board, dice, rook = 0) {
  const from = board.pos, path = [];
  const reach = from + dice;
  for (let p = from + 1; p <= Math.min(SPACES, reach); p++) path.push(p);
  let to = reach, bounce = null;
  if (reach > SPACES) {
    to = SPACES - (reach - SPACES);
    for (let p = SPACES - 1; p >= to; p--) path.push(p);
    bounce = { over: reach - SPACES, to };
  }
  const top = Math.min(SPACES, reach); // the furthest space reached
  let sled = null, ice = null;
  if (SLEDS[to]) { sled = { from: to, to: SLEDS[to] }; to = SLEDS[to]; }
  else if (ICE[to]) { ice = { from: to, to: ICE[to] }; to = ICE[to]; }
  const finished = to >= SPACES && !board.finishedAt;
  const passedTo = Math.max(sled ? to : 0, finished ? SPACES : Math.min(top, SPACES - 1));
  const passed = GIFT_SPACES.filter(n => n > from && n <= passedTo && !board.got[n]);
  // (Finishing after Rook won isn't a grab: the Finish badge is still yours.)
  const gifts = passed.filter(n => n > rook), grabbed = passed.filter(n => n <= rook && n !== SPACES);
  return { from, to, path, sled, ice, bounce, gifts, grabbed, finished };
}

// Rook reached 50 before you finished: he wins (once) and takes back the
// board gifts you haven't used. `have` = what's still saved: { boost, rush, shields }.
export const rookWinDue = (board, day) => !board.finishedAt && !board.rookWon && rookPos(board, day) >= SPACES;
export function rookTakes(board, have) {
  const t = k => Math.max(0, Math.min(board.won[k] || 0, have[k] || 0));
  return { boost: t("boost"), rush: t("rush"), shields: t("shields") };
}

export function boardStatus(data, day, tier, hasBar) {
  const b = boardOf(data), rook = rookPos(b, day);
  return {
    event: { name: "Knox's Board Game", start: boardStart(), end: BOARD_END, playUntil: BOARD_PLAY_UNTIL },
    open: boardOpen(day), earning: boardEarning(day), day,
    spaces: SPACES, sleds: SLEDS, ice: ICE, pos: b.pos, rook, rolls: b.rolls, started: !!b.start,
    nextRollIn: boardEarning(day) ? nextRollIn(b, day) : 0,
    gifts: GIFT_SPACES.map(n => ({ n, ...giftFor(n, hasBar), got: !!b.got[n], rook: !b.got[n] && n <= rook, gives: undefined })),
    beatRookPrize: (({ label, icon }) => ({ label, icon }))(beatRookPrize(tier)),
    finished: !!b.finishedAt, beatRook: b.beatRook, rookWon: b.rookWon, rolled: b.rolled,
    skipped: skippedDays(b, day),
    rookPerDay: ROOK_PER_DAY, rookPerSkip: ROOK_PER_SKIP, perDay: ROLLS_PER_DAY, moreForSecond: MORE_FOR_SECOND,
  };
}

// ask.js: a real question during the event counts toward today's rolls.
// Returns true when it earned a roll (the app then says so).
export async function countQuestionForBoard(db, uid, clientDay) {
  const day = studyDay(clientDay);
  if (!boardEarning(day)) return false;
  const ref = db.collection("users").doc(uid);
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const { board, earned } = countQuestion(boardOf(snap.exists ? snap.data() : {}), day);
    tx.set(ref, { [boardField()]: { ...rawBoard(snap.exists ? snap.data() : {}), ...board } }, { merge: true });
    return earned;
  });
}
