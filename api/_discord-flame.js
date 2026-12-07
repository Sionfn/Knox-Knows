// api/_discord-flame.js — the flame you get for linking the Knox Discord (/link).
//
//   🟢 Slime Flame       linked through Thursday Dec 10, 2026 (Pacific). Theirs to keep.
//   🍬 Candy Cane Flame  takes over Friday Dec 11: new links get it, and everyone
//                        already linked gets it too (they keep their Slime).
//
// Both come from a linked Discord (unlinking turns them off, /link turns them
// back on). users/{uid}: discordLinkedAt (when they last linked; links from
// before Dec 2026 have none) and slimeEarned (they had the Slime Flame, so a
// later unlink + relink keeps it). Server only (firestore.rules).
export const CANDY_START = Date.parse("2026-12-11T08:00:00Z"); // Fri Dec 11, 12:00 AM Pacific
export const candyOn = (now = Date.now()) => now >= CANDY_START || process.env.VERCEL_ENV === "preview";

const linked = d => typeof d?.discordId === "string" && !!d.discordId;
const linkedAt = d => Date.parse(d?.discordLinkedAt || "") || 0;

// Slime: linked before the Candy Cane took over (or earned it on an earlier link).
export const hasSlime = d => linked(d) && (d.slimeEarned === true || !linkedAt(d) || linkedAt(d) < CANDY_START);

export const discordFlames = (d, now = Date.now()) =>
  [...(hasSlime(d) ? ["slime"] : []), ...(linked(d) && candyOn(now) ? ["candy"] : [])];

// What a /link writes on the user doc (and which flame it turns on).
export function linkUpdate(user, discordId, now = Date.now()) {
  const first = !linked(user), candy = candyOn(now);
  const keepSlime = hasSlime(user) || user?.slimeEarned === true || now < CANDY_START;
  return {
    update: { discordId, discordLinkedAt: new Date(now).toISOString(), ...(keepSlime ? { slimeEarned: true } : {}), ...(first ? { flameStyle: candy ? "candy" : "slime" } : {}) },
    slime: first && !candy,
    candy: first && candy,
  };
}

// What an unlink writes: the Discord flames turn off (a flame they also own
// another way, like a Slime code, stays on).
export function unlinkUpdate(user, now = Date.now()) {
  const owned = Array.isArray(user?.flameStyles) ? user.flameStyles : [];
  const off = discordFlames(user, now).includes(user?.flameStyle) && !owned.includes(user.flameStyle);
  return { ...(hasSlime(user) ? { slimeEarned: true } : {}), ...(off ? { flameStyle: "classic" } : {}) };
}
