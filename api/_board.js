// api/_board.js — Knox's Board Game (the January 2027 event).
//
// Knox races Rook the raccoon along a 50-space board. Studying earns dice
// rolls: the first real question of a day earns one, and 5 more that day earn
// a second (2 a day at most). Rook moves 2 spaces every day whatever happens,
// so the way to beat him is to keep studying. Gifts sit on the board; passing
// one (or a sled ride over it) wins it. Reaching space 50 finishes the game;
// getting there before Rook wins the grand prize.
//
// Sled spaces (it's January): land exactly on one and slide ahead.
//
// Stored in users/{uid}.board (server only; the browser never writes it):
//   { pos, rolls, day, qToday, rollsToday, got: { [space]: iso }, finishedAt, beatRook, rolled }
// Rolls and prizes are decided here (api/flame-fest.js routes them); the app
// only shows them.

import { studyDay } from "./_streak.js";

export const SPACES = 50, ROOK_PER_DAY = 2, ROLLS_PER_DAY = 2, MORE_FOR_SECOND = 5, MAX_SAVED_ROLLS = 10;
export const BOARD_START = "2027-01-01", BOARD_END = "2027-01-31", BOARD_PLAY_UNTIL = "2027-02-07";
// The private preview (Vercel preview deploys) plays it now, from Dec 2.
const PREVIEW_START = "2026-12-02";
const onPreview = () => process.env.VERCEL_ENV === "preview" || process.env.KNOX_BOARD === "1";
export const boardStart = () => onPreview() ? PREVIEW_START : BOARD_START;
export const boardOpen = day => day >= boardStart() && day <= BOARD_PLAY_UNTIL; // can roll (a week to finish after Jan 31)
export const boardEarning = day => day >= boardStart() && day <= BOARD_END;     // studying earns rolls

// Land exactly on a sled and slide ahead.
export const SLEDS = { 8: 13, 21: 26, 33: 38, 44: 48 };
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

// Rook: 2 spaces every day of the event (on space 2 on day 1).
export function rookPos(day) {
  const n = Math.floor((Date.parse(day + "T00:00:00Z") - Date.parse(boardStart() + "T00:00:00Z")) / 86400000) + 1;
  return Math.max(0, Math.min(SPACES, n * ROOK_PER_DAY));
}

export function boardOf(data) {
  const b = data?.board && typeof data.board === "object" ? data.board : null;
  const n = v => Math.max(0, Math.floor(Number(v) || 0));
  return {
    pos: Math.min(SPACES, n(b?.pos)),
    rolls: b ? Math.min(MAX_SAVED_ROLLS, n(b.rolls)) : 1, // your first roll is free
    day: typeof b?.day === "string" ? b.day : "",
    qToday: n(b?.qToday), rollsToday: n(b?.rollsToday),
    got: b?.got && typeof b.got === "object" ? { ...b.got } : {},
    finishedAt: typeof b?.finishedAt === "string" ? b.finishedAt : "",
    beatRook: b?.beatRook === true, rolled: n(b?.rolled),
  };
}

// A real question (Ask Knox or Learn) during the event. Returns the new board
// and whether it earned a roll.
export function countQuestion(board, day) {
  const b = { ...board };
  if (b.day !== day) { b.day = day; b.qToday = 0; b.rollsToday = 0; }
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

// Move by a die roll: the spaces Knox hops through, a sled ride, the gifts
// passed on the way, and whether this roll finished the game.
export function moveBy(board, dice) {
  const from = board.pos, path = [];
  let to = Math.min(SPACES, from + dice);
  for (let p = from + 1; p <= to; p++) path.push(p);
  let sled = null;
  if (SLEDS[to]) { sled = { from: to, to: SLEDS[to] }; to = SLEDS[to]; }
  const gifts = GIFT_SPACES.filter(n => n > from && n <= to && !board.got[n]);
  return { from, to, path, sled, gifts, finished: to >= SPACES && !board.finishedAt };
}

export function boardStatus(data, day, tier, hasBar) {
  const b = boardOf(data), rook = rookPos(day);
  return {
    event: { name: "Knox's Board Game", start: boardStart(), end: BOARD_END, playUntil: BOARD_PLAY_UNTIL },
    open: boardOpen(day), earning: boardEarning(day), day,
    spaces: SPACES, sleds: SLEDS, pos: b.pos, rook, rolls: b.rolls,
    nextRollIn: boardEarning(day) ? nextRollIn(b, day) : 0,
    gifts: GIFT_SPACES.map(n => ({ n, ...giftFor(n, hasBar), got: !!b.got[n], gives: undefined })),
    beatRookPrize: (({ label, icon }) => ({ label, icon }))(beatRookPrize(tier)),
    finished: !!b.finishedAt, beatRook: b.beatRook, rolled: b.rolled,
    rookPerDay: ROOK_PER_DAY, perDay: ROLLS_PER_DAY, moreForSecond: MORE_FOR_SECOND,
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
    tx.set(ref, { board: { ...(snap.exists && snap.data().board && typeof snap.data().board === "object" ? snap.data().board : {}), ...board } }, { merge: true });
    return earned;
  });
}
