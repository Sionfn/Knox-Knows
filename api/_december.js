// api/_december.js — December 2026 extras for questions and credits.
//
// • All December, Free saves up to 30 credits instead of 20 (a holiday bonus).
//   Anything saved above 20 stays afterwards until it's used (the regen never
//   lowers a balance).
// • The Advent Calendar's 24-hour passes (api/flame-fest.js, users/{uid}.adventPass):
//     door 4  — halfUntil:      everything that uses credits costs half
//               (photos 1 instead of 2; a typed question every other one)
//     door 16 — unlimitedUntil: Free gets unlimited typed questions (like Knox
//               Plus); Knox Plus gets unlimited photos and files (like Mega).
//               The usual Plus fair-use ceiling still applies.

export const DECEMBER_FREE_MAX = 30;
const DEC_START = Date.parse("2026-12-01T08:00:00Z"); // midnight Pacific, with the Plus credits switch
const DEC_END = Date.parse("2027-01-01T08:00:00Z");
export const inDecember = (now = Date.now()) => now >= DEC_START && now < DEC_END;

// The most a bank saves up to right now (Free: 30 in December).
export const bankMax = (bank, now = Date.now()) =>
  bank?.doc === "bank" && inDecember(now) ? Math.max(bank.max, DECEMBER_FREE_MAX) : bank.max;

// Daily refills for days that passed: days before December still stop at the
// normal cap (20), so an old unused balance never jumps to 30 at once — only
// refills from December on can save up past 20.
export function refill(balance, lastRegenAt, days, bank, dayMs) {
  const max = bankMax(bank, lastRegenAt + days * dayMs);
  const before = max > bank.max ? Math.max(0, Math.min(days, Math.floor((DEC_START - lastRegenAt) / dayMs))) : 0;
  let b = balance;
  if (before) b = Math.max(b, Math.min(bank.max, b + before * bank.regen));
  if (days - before) b = Math.max(b, Math.min(max, b + (days - before) * bank.regen));
  return b;
}

// A Free bank as of now: the saved balance plus any full days of refill, by the
// same rules everywhere (Ask Knox, /api/me, Flashcards, Knox builds it, and
// before Advent / Flame Fest bonus questions are added on top).
export function freeBankNow(saved, now, bank, dayMs) {
  let balance = typeof saved?.balance === "number" ? saved.balance : bank.start;
  let lastRegenAt = saved?.lastRegenAt || now;
  const days = Math.floor((now - lastRegenAt) / dayMs);
  if (days > 0) { balance = refill(balance, lastRegenAt, days, bank, dayMs); lastRegenAt += days * dayMs; }
  return { balance, lastRegenAt };
}

// The account's active Advent passes.
export function passesOf(user, now = Date.now()) {
  const p = user?.adventPass && typeof user.adventPass === "object" ? user.adventPass : {};
  return { half: Number(p.halfUntil) > now, unlimited: Number(p.unlimitedUntil) > now,
    halfUntil: Number(p.halfUntil) || 0, unlimitedUntil: Number(p.unlimitedUntil) || 0 };
}

// What a credit charge really costs during a half-price day. Odd costs carry the
// half to the next charge, so balances stay whole numbers: a typed question
// costs 0, then 1, then 0…; a photo always costs 1.
export function halfCharge(cost, carry) {
  const owed = cost / 2 + (carry ? 0.5 : 0);
  const charge = Math.floor(owed + 1e-9);
  return { charge, carry: owed - charge >= 0.5 };
}
