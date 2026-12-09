// /api/flame-fest.js — Flame Fest, Knox's November 2026 study event.
//
// Every day a student studies in November lights a flame on their calendar
// (api/ask.js saves the day in users/{uid}.flameFest.days, using the same
// day as the 🔥 streak). Lighting enough flames in a week, or in the whole
// month, unlocks a reward the student claims here.
//
// Free and Knox Plus members get different prizes for the same goals (a Knox Plus
// member has no use for bonus questions or a free Knox Plus week): see REWARDS.
//
// GET  → { event, plus, rewards, days, shielded, claimed, shields, flameStyle, flameStyles, plusUntil, giftCode }
// POST { claim: 'w1' | 'w2' | 'w3' | 'w4' | 'month' } → same shape, reward applied
// POST { style: 'classic' | 'purple' | 'blue' | 'gold' | 'slime' | 'diamond' | 'galaxy' | 'candy' } → pick an unlocked flame look
//   (🟢 Slime Flame: linked their Discord with /link through Dec 10; 🍬 Candy Cane: anyone linked from Dec 11, see api/_discord-flame.js)
// POST { studied: 'flashcards', localDay }             → a Flashcards review lights today's flame
//
// Tester (the ADMIN_UID account only, opened with ?flamefest=test): try every
// reward for real before November. Claims give both the free and the Knox Plus
// prizes and ignore the event dates.
// POST { test: 'fill' }            → light every November flame
// POST { test: 'miss', localDay }  → pretend yesterday was missed, so the next
//                                    question uses a 🛡️ Flame Shield
// POST { test: 'reset' }           → clear flames, claims, shields, flame looks
//                                    and the Flame Fest Knox Plus week
//
// Everything is checked and written here with the Admin SDK — the Firestore
// rules don't let the browser touch these fields.
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { newGiftCode } from "./_gifts.js";
import { MEGA_PLAN, BANKS, privateTestTier } from "./_plans.js";
import { passesOf, freeBankNow } from "./_december.js";
import { boardOf, boardStatus, boardOpen, moveBy, giftFor, beatRookPrize, rookPos, rookWinDue, rookTakes, startBoard, SPACES, boardField, rawBoard } from "./_board.js";
import { barTierFor, barGrantBoost, barGrantRush, barState, barDoc, HOLD_MAX } from "./_bar.js";
import { isPrivateBuild } from "./_private-flag.js";
import { advanceStudyStreak, studyDay, FLAME_FEST_START, FLAME_FEST_END, ADVENT_START, ADVENT_END, BAGS_START, BAGS_END } from "./_streak.js";
import { discordFlames } from "./_discord-flame.js";
import { privateGate } from "./_private.js";

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId:   process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey:  process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
}

const adminAuth = getAdminAuth();
const db        = getFirestore();

const EVENT = { name: "Flame Fest", start: FLAME_FEST_START, end: FLAME_FEST_END, claimUntil: "2026-12-07" };
// free / plus: what each kind of member gets for the same goal.
// What each plan gets for the same goal: Free gets bonus questions (Plus and
// Mega are already unlimited), Plus and Mega get more Flame Shields and flame
// looks, and Mega gets the exclusive 💎 Diamond Flame.
const REWARDS = [
  { id: "w1", name: "Spark",    start: "2026-11-01", end: "2026-11-07", need: 4,
    free: { gives: { bonus: 10 }, label: "+10 bonus questions" },
    plus: { gives: { style: "purple" }, label: "💜 Purple Flame" },
    mega: { gives: { style: "purple", shields: 1 }, label: "💜 Purple Flame + 🛡️ Flame Shield" }, },
  { id: "w2", name: "Kindling", start: "2026-11-08", end: "2026-11-14", need: 4,
    free: { gives: { shields: 1 }, label: "🛡️ Flame Shield" },
    plus: { gives: { shields: 2 }, label: "🛡️🛡️ 2 Flame Shields" },
    mega: { gives: { shields: 2, style: "diamond" }, label: "🛡️🛡️ 2 Flame Shields + 💎 Diamond Flame" }, },
  { id: "w3", name: "Blaze",    start: "2026-11-15", end: "2026-11-21", need: 4,
    free: { gives: { bonus: 10, style: "blue" }, label: "+10 bonus questions + 💙 Blue Flame" },
    plus: { gives: { shields: 1, style: "blue" }, label: "🛡️ Flame Shield + 💙 Blue Flame" },
    mega: { gives: { shields: 2, style: "blue" }, label: "🛡️🛡️ 2 Flame Shields + 💙 Blue Flame" }, },
  { id: "w4", name: "Bonfire",  start: "2026-11-22", end: "2026-11-28", need: 3,
    free: { gives: { shields: 1 }, label: "🛡️ Flame Shield" },
    plus: { gives: { shields: 2 }, label: "🛡️🛡️ 2 Flame Shields" },
    mega: { gives: { shields: 3 }, label: "🛡️🛡️🛡️ 3 Flame Shields" }, },
  { id: "month", name: "Phoenix", start: "2026-11-01", end: "2026-11-30", need: 20,
    free: { gives: { megaDays: 7, style: "gold" }, label: "7 days of Mega Knox + 🟡 Golden Flame" },
    plus: { gives: { megaDays: 14, style: "gold" }, label: "14 days of Mega Knox + 🟡 Golden Flame" },
    // Mega Knox members already have Mega: a week to gift a friend instead.
    mega: { gives: { gift: 7, style: "gold" }, label: "🎁 A Mega Knox week to gift a friend + 🟡 Golden Flame" }, },
];
const STYLES = ["classic", "purple", "blue", "gold", "slime", "diamond", "galaxy", "frost", "ruby", "candy"]; // ❄️ Frost and ❤️ Ruby come from the Advent Calendar; 🍬 Candy Cane from Discord (Dec 11 on)
// 🌌 Galaxy Flame: for students who subscribe on the website (Stripe). Theirs to keep
// once a website payment went through (an active subscription or a renewal).
const GALAXY_GIFTED = ["sion22comp@gmail.com"];
const webSupporter = data => data.galaxyFlame === true ||
  (typeof data.stripeCustomerId === "string" && !!data.stripeCustomerId &&
    ((data.planStatus === "active" && !!data.stripeSubscription) || !!data.planRenewedAt));
const GIFT_DAYS = 7;
// Which prizes a member gets: their real plan (paid or comped) — a gift or
// Flame Fest week still gets the free-member prizes. Mega is plan 'max', or a
// Mega comp (a paying Plus subscriber keeps plan 'super' with compedTier 'mega').
// Knox's Board Game: Rook reached space 50 first. Once, he takes back the board
// gifts the student hasn't used yet (Boosts / Rush Hours still saved on the bar,
// Flame Shields still unused) — never more than they won on the board.
async function rookWins(db, userRef, day) {
  const barRef = userRef.collection("usage").doc(barDoc());
  return db.runTransaction(async tx => {
    const [snap, barSnap] = await Promise.all([tx.get(userRef), tx.get(barRef)]);
    const data = snap.exists ? snap.data() : {}, b = boardOf(data);
    if (!rookWinDue(b, day)) return data;
    const bar = barState(barSnap.exists ? barSnap.data() : null);
    const shields = Math.max(0, Math.floor(Number(data.flameShields) || 0));
    const took = rookTakes(b, { boost: bar.boosts, rush: bar.rush, shields });
    const update = { [boardField()]: { ...rawBoard(data), rookWon: { day, at: new Date().toISOString(), took } } };
    // (The Ambassador Update Center never gave real Flame Shields, so it takes none back.)
    if (took.shields && !isPrivateBuild()) update.flameShields = shields - took.shields;
    tx.set(userRef, update, { merge: true });
    if (took.boost || took.rush) tx.set(barRef, { ...bar, boosts: bar.boosts - took.boost, rush: bar.rush - took.rush, updatedAt: new Date().toISOString() });
    return { ...data, ...update };
  });
}

function prizeTier(d) {
  const now = Date.now();
  const apple = Number(d?.appleUntil) > now ? d?.appleTier : null;
  if (d?.plan === MEGA_PLAN || (d?.comped === true && d?.compedTier === "mega") ||
      apple === "mega" || Number(d?.appleMegaUntil) > now) return "mega";
  if (["super", "plus"].includes(d?.plan) || d?.comped === true ||
      apple === "plus" || Number(d?.applePlusUntil) > now) return "plus";
  return "free";
}
// Knox's Board Game prizes: on the Ambassador Update Center, the plan you're trying there
// (its board prizes are only shown, never given for real). December's events keep prizeTier.
const boardTier = d => privateTestTier(d) || prizeTier(d);
const pick = (r, tier) => (tier === "mega" && r.mega) || (tier === "free" ? r.free : r.plus);
const DAY_MS = 86400000;

const utcDay = () => new Date().toISOString().slice(0, 10);
const flamesIn = (days, r) => days.filter(d => d >= r.start && d <= r.end).length;

const ALL_DAYS = Array.from({ length: 30 }, (_, k) => `2026-11-${String(k + 1).padStart(2, "0")}`);
const addDays = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * DAY_MS).toISOString().slice(0, 10);
const isTester = decoded => {
  const ADMIN_UID = (process.env.ADMIN_UID || "").trim();
  return !!ADMIN_UID && decoded.uid === ADMIN_UID && decoded.email_verified === true;
};

function status(data, tester = false) {
  const fest = data.flameFest && typeof data.flameFest === "object" ? data.flameFest : {};
  const days = Array.isArray(fest.days) ? fest.days.filter(d => typeof d === "string") : [];
  const tier = prizeTier(data), plus = tier !== "free";
  return {
    event: EVENT,
    plus,
    tier,
    // Always the prizes for the account's own plan — also for the tester, who
    // switches plans on the preview to try each plan's prizes.
    rewards: REWARDS.map(({ free, plus: p, mega, ...r }) => ({ ...r, label: pick({ free, plus: p, mega }, tier).label, flames: flamesIn(days, r) })),
    days,
    shielded: Array.isArray(fest.shielded) ? fest.shielded : [],
    claimed: fest.claimed && typeof fest.claimed === "object" ? fest.claimed : {},
    shields: Math.max(0, Math.floor(Number(data.flameShields) || 0)),
    flameStyle: STYLES.includes(data.flameStyle) ? data.flameStyle : "classic",
    flameStyles: [...new Set(["classic", ...(Array.isArray(data.flameStyles) ? data.flameStyles.filter(s => STYLES.includes(s) && s !== "classic") : []), ...discordFlames(data), ...(webSupporter(data) ? ["galaxy"] : [])])],
    plusUntil: Number(data.plusUntil) || 0,
    megaUntil: Number(data.megaUntil) || 0,
    giftCode: typeof fest.giftCode === "string" ? fest.giftCode : "",
    giftRedeemed: !!data.giftRedeemedAt,
    ...(tester ? { tester: true } : {}),
  };
}

// ── Advent Calendar (December 2026) ─────────────────────────────────────────
// 25 doors, Dec 1–25. Studying on a day (or a Flame Shield covering it)
// unlocks that day's door; opening it gives its surprise. Doors stay
// openable until Dec 31. Free members mostly get bonus questions; Knox Plus gets
// photo credits instead (its typed questions are already unlimited); Mega
// (unlimited) gets Flame Shields and looks on the big doors.
// GET ?event=advent → { event, tier, doors: [{ n, day, studied, opened, label }], shields, flameStyle, flameStyles, giftCode }
// POST { advent: 'open', door: n } → same, plus { opened: n }
const ADVENT = { name: "Advent Calendar", start: ADVENT_START, end: ADVENT_END, openUntil: "2026-12-31", closesAt: "2027-01-01T12:00:00Z" };
const adventDay = n => `2026-12-${String(n).padStart(2, "0")}`;
const BIG = {
  // Door 4: a half-price day; door 16 (finals week): an unlimited day — 24 hours from opening (api/_december.js).
  4:  { free: { gives: { halfDay: 1 }, label: "⏰ Half-price questions for 24 hours" }, plus: { gives: { halfDay: 1 }, label: "⏰ Half-price photos for 24 hours" }, mega: { gives: { bag: 1 }, label: "🛍️ 2 blind bags" } },
  // Doors 9, 19 and 23: no credits, a pile of bags instead (3 with the door's own).
  9:  { all: { gives: { bag: 2 }, label: "🛍️ 3 blind bags" } },
  16: { free: { gives: { unlimitedDay: 1 }, label: "⚡ Unlimited questions for 24 hours" }, plus: { gives: { unlimitedDay: 1 }, label: "⚡ Unlimited photos for 24 hours" }, mega: { gives: { bag: 1 }, label: "🛍️ 2 blind bags" } },
  19: { all: { gives: { bag: 2 }, label: "🛍️ 3 blind bags" } },
  23: { all: { gives: { bag: 2 }, label: "🛍️ 3 blind bags" } },
  6:  { free: { gives: { shields: 1 }, label: "🛡️ Flame Shield" }, plus: { gives: { shields: 1 }, label: "🛡️ Flame Shield" }, mega: { gives: { shields: 2 }, label: "🛡️🛡️ 2 Flame Shields" } },
  7:  { all: { gives: { style: "frost" }, label: "❄️ Frost Flame" } },
  13: { free: { gives: { bonus: 10, shields: 1 }, label: "+10 bonus questions + 🛡️ Flame Shield" }, plus: { gives: { photo: 20, shields: 2 }, label: "+20 photo credits + 🛡️🛡️ 2 Flame Shields" }, mega: { gives: { shields: 2 }, label: "🛡️🛡️ 2 Flame Shields" } },
  17: { all: { gives: { style: "ruby" }, label: "❤️ Ruby Flame" } },
  20: { free: { gives: { shields: 1 }, label: "🛡️ Flame Shield" }, plus: { gives: { shields: 2 }, label: "🛡️🛡️ 2 Flame Shields" }, mega: { gives: { shields: 2 }, label: "🛡️🛡️ 2 Flame Shields" } },
  24: { free: { gives: { bonus: 15, shields: 1 }, label: "+15 bonus questions + 🛡️ Flame Shield" }, plus: { gives: { photo: 30, shields: 3 }, label: "+30 photo credits + 🛡️🛡️🛡️ 3 Flame Shields" }, mega: { gives: { shields: 3 }, label: "🛡️🛡️🛡️ 3 Flame Shields" } },
  25: { free: { gives: { plusDays: 7 }, label: "🎁 A week of Knox Plus" }, plus: { gives: { megaDays: 7 }, label: "🎁 7 days of Mega Knox" },
        mega: { gives: { gift: 7 }, label: "🎁 A Mega Knox week to gift a friend" } },
};
// The small doors: Free gets bonus questions, Knox Plus gets photo credits (a
// photo is 2, so +10 = 5 photos); Mega gets the treat (a winter fact or study
// tip, shown by the app) — it's already unlimited.
// Every door also holds a Knox blind bag (the only way to get them).
const adventPrize = (n, tier) => {
  const b = BIG[n];
  const base = b ? (b.all || (tier === "mega" && b.mega) || (tier === "free" ? b.free : b.plus))
    : tier === "free" ? { gives: { bonus: 5 }, label: "+5 bonus questions" }
    : tier === "plus" ? { gives: { photo: 10 }, label: "+10 photo credits" } : { gives: {}, label: "" };
  const bags = (base.gives.bag || 0) + 1; // every door has its own bag; some add more
  return { gives: { ...base.gives, bag: bags }, label: bags > 1 ? base.label : base.label ? base.label + " + 🛍️ Blind bag" : "🛍️ A Knox blind bag" };
};
function adventStatus(data, tester = false) {
  const adv = data.advent && typeof data.advent === "object" ? data.advent : {};
  const days = new Set(Array.isArray(adv.days) ? adv.days : []);
  const opened = adv.opened && typeof adv.opened === "object" ? adv.opened : {};
  const tier = prizeTier(data), base = status(data);
  return {
    event: ADVENT, tier,
    doors: Array.from({ length: 25 }, (_, k) => { const n = k + 1, day = adventDay(n); return { n, day, studied: tester || days.has(day), opened: !!opened[n], label: adventPrize(n, tier).label }; }),
    shields: base.shields, flameStyle: base.flameStyle, flameStyles: base.flameStyles,
    giftCode: typeof adv.giftCode === "string" ? adv.giftCode : "", megaUntil: base.megaUntil,
    // Active 24-hour passes from doors 4 and 16 (the app shows them on the credits pill).
    passes: (({ halfUntil, unlimitedUntil }) => ({ halfUntil, unlimitedUntil }))(passesOf(data)),
    ...(tester ? { tester: true } : {}),
  };
}

// ── Blind bags, Series 1 "Knox's Christmas" (Dec 2026 – Jan 2027) ──────────
// Bags are earned, never sold: one behind every Advent Calendar door, one for
// every 10 questions asked in December (up to 3 a day, api/_streak.js), or 3
// duplicates traded in for a new one.
// Odds favor figures you don't have yet; ✨ Golden Knox drops only once you
// have 8 of the other 11 (and is certain when it's the last one missing).
// Collect all 12: 2 weeks of Mega Knox (2 Mega weeks to gift if already Mega),
// the Collector badge (knoxBags.collector) and the 🟡 Golden Flame. That's the
// only collecting reward (user, Dec 1): no steps for 1, 3, 6, 9 or 11 figures.
// GET ?event=bags → { series, unopened, got, dupes, complete, claimed, giftCode }
// POST { bags: 'open' | 'trade' | 'claim' }
const BAG_SERIES = [
  ["elf", "Elf Knox", "common"], ["snowman", "Snowman Knox", "common"], ["reindeer", "Reindeer Knox", "common"],
  ["gingerbread", "Gingerbread Knox", "common"], ["cocoa", "Hot Cocoa Knox", "common"], ["sweater", "Ugly Sweater Knox", "common"],
  ["skater", "Ice Skater Knox", "rare"], ["caroler", "Caroler Knox", "rare"], ["snowball", "Snowball Knox", "rare"],
  ["santa", "Santa Knox", "epic"], ["nutcracker", "Nutcracker Knox", "epic"], ["golden", "Golden Knox", "secret"],
].map(([id, name, rarity]) => ({ id, name, rarity }));
// The odds per bag, shown on the bags screen (bags.js ODDS matches): Golden Knox is 1 in 100.
const RARITY_ODDS = { common: 64, rare: 25, epic: 10, secret: 1 };
// Collection rewards: a prize at 1, 3, 6, 9 and 11 of the 12 figures (plus the
// collect-all reward at 12). Free gets bonus credits; Plus and Mega get Flame Shields.
const BAG_COMPLETE_DAYS = 14; // all 12 figures: 2 weeks of Mega Knox (or 2 weeks to gift)
const BAG_REWARDS = [].map(([id, need, set, title, free, shields]) => {
  const shieldReward = { gives: { shields }, label: shields > 1 ? `🛡️ ${shields} Flame Shields` : "🛡️ Flame Shield" };
  return { id, need, set, title, free: { gives: { bonus: free }, label: `+${free} bonus credits` },
    plus: shieldReward, mega: shieldReward };
});
function bagRewards(got, claimed, tier) {
  const owned = BAG_SERIES.filter(c => got[c.id]).length;
  return BAG_REWARDS.map(r => {
    const set = r.set ? BAG_SERIES.filter(c => c.rarity === r.set) : null;
    const have = set ? set.filter(c => got[c.id]).length : owned, need = set ? set.length : r.need;
    return { id: r.id, title: r.title, label: pick(r, tier).label, have: Math.min(have, need), need, ready: have >= need, claimed: !!claimed?.[r.id] };
  });
}
function bagStatus(data) {
  const kb = data.knoxBags && typeof data.knoxBags === "object" ? data.knoxBags : {};
  const got = {};
  for (const c of BAG_SERIES) { const n = Math.max(0, Math.floor(Number(kb.got?.[c.id]) || 0)); if (n) got[c.id] = n; }
  return {
    series: { name: "Knox's Christmas", start: BAGS_START, end: BAGS_END, figures: BAG_SERIES, odds: RARITY_ODDS },
    unopened: Math.max(0, Math.floor(Number(kb.unopened) || 0)), got,
    dupes: Object.values(got).reduce((t, n) => t + n - 1, 0),
    complete: BAG_SERIES.every(c => got[c.id]), claimed: !!kb.claimed, giftCode: typeof kb.giftCode === "string" ? kb.giftCode : "",
    questions: Math.max(0, Number(kb.questions) || 0) % 10, // toward the next bag
    rewards: bagRewards(got, kb.rewards, prizeTier(data)),
  };
}
// 1) Roll the rarity at exactly the published odds. 2) Within that rarity, a
// figure you're missing comes before any duplicate (also shown on the screen).
function pickFigure(got, rand = Math.random) {
  let r = rand() * 100, rarity = "common";
  for (const [k, pct] of Object.entries(RARITY_ODDS)) { r -= pct; if (r < 0) { rarity = k; break; } }
  const pool = BAG_SERIES.filter(c => c.rarity === rarity), missing = pool.filter(c => !got[c.id]);
  const from = missing.length ? missing : pool;
  return from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
}

export default async function handler(req, res) {
  if (await privateGate(req, res)) return; // the private version: only its list gets in (api/_private.js)
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return res.status(401).json({ error: "Sign in to join Flame Fest." });
  let decoded;
  try { decoded = await adminAuth.verifyIdToken(authHeader.slice(7)); }
  catch { return res.status(401).json({ error: "Please sign in again." }); }
  const uid = decoded.uid;
  // Tester mode only when the page asks for it (?flamefest=test sends this
  // header), so the admin account is a normal account everywhere else,
  // including the Chrome extension.
  const tester = isTester(decoded) && String(req.headers["x-knox-flame-test"] || "") === "1";
  const userRef = db.collection("users").doc(uid);
  // The owner's account has the 🌌 Galaxy Flame (given by hand; verified email only).
  if (decoded.email_verified === true && GALAXY_GIFTED.includes(String(decoded.email || "").toLowerCase())) {
    await userRef.set({ galaxyFlame: true }, { merge: true }).catch(() => {});
  }
  // testerReady: false when this deployment has no ADMIN_UID (so ?flamefest=test
  // can say why tester mode is missing).
  const testerReady = !!(process.env.ADMIN_UID || "").trim();
  const send = (data, extra = {}) => res.status(200).json({ ...status(data, tester), ...(testerReady ? {} : { testerReady }), ...extra });

  try {
    if (req.method === "GET") {
      const snap = await userRef.get();
      if (req.query?.event === "advent") return res.status(200).json(adventStatus(snap.exists ? snap.data() : {}, tester));
      if (req.query?.event === "board") {
        const day = studyDay(req.query.day);
        let d = snap.exists ? snap.data() : {};
        if (rookWinDue(boardOf(d), day)) d = await rookWins(db, userRef, day);
        return res.status(200).json({ ...boardStatus(d, day, boardTier(d), !!barTierFor(d)), ...(tester ? { tester: true, rolls: 99 } : {}) });
      }
      if (req.query?.event === "bags") return res.status(200).json({ ...bagStatus(snap.exists ? snap.data() : {}), ...(tester ? { unlimited: true, unopened: 99 } : {}) });
      return send(snap.exists ? snap.data() : {});
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};

    // Blind bags: open one, trade 3 duplicates, or the complete-set reward.
    if (["open", "trade", "claim", "reward"].includes(body.bags)) {
      const giftCode = body.bags === "claim" ? newGiftCode().slice(0, 8) : "";
      const giftRef = giftCode ? db.collection("giftCodes").doc(giftCode) : null;
      const out = await db.runTransaction(async tx => {
        const bankRef = userRef.collection("usage").doc("bank");
        const [snap, taken] = await Promise.all([tx.get(userRef), giftRef ? tx.get(giftRef) : null]);
        const data = snap.exists ? snap.data() : {};
        const st = bagStatus(data), kb = data.knoxBags && typeof data.knoxBags === "object" ? data.knoxBags : {};
        let next = { ...kb, got: { ...st.got }, unopened: st.unopened }, extra = {}, result = {};
        if (body.bags === "open") {
          // Tester mode (the admin account with ?flamefest=test): unlimited bags.
          if (!st.unopened && !tester) return { error: "You don't have a bag to open yet. Keep studying to earn one!", code: 403 };
          const fig = pickFigure(st.got);
          next.unopened = tester ? st.unopened : st.unopened - 1;
          next.got[fig.id] = (st.got[fig.id] || 0) + 1;
          result = { figure: fig.id, isNew: !st.got[fig.id] };
        } else if (body.bags === "reward") {
          // A step on the collection ladder.
          const r = BAG_REWARDS.find(x => x.id === body.reward), row = st.rewards.find(x => x.id === body.reward);
          if (!r || !row) return { error: "That reward doesn't exist.", code: 400 };
          if (row.claimed) return { error: "You already claimed this reward.", code: 409 };
          if (!row.ready) return { error: "Keep collecting to unlock this reward.", code: 403 };
          const g = pick(r, prizeTier(data)).gives, now = Date.now();
          next.rewards = { ...(kb.rewards || {}), [r.id]: new Date().toISOString() };
          const base = status(data);
          if (g.shields) extra.flameShields = base.shields + g.shields;
          if (g.megaDays) extra.megaUntil = Math.max(now, Number(data.megaUntil) || 0) + g.megaDays * DAY_MS;
          if (g.bonus) {
            // Today's refill first, then the bonus on top (so a waiting refill is never lost).
            const bank = await tx.get(bankRef);
            const cur = freeBankNow(bank.exists ? bank.data() : null, now, BANKS.free, DAY_MS);
            tx.set(bankRef, { balance: cur.balance + g.bonus, lastRegenAt: cur.lastRegenAt, updatedAt: new Date().toISOString() }, { merge: true });
          }
          result = { reward: r.id, label: row.label };
        } else if (body.bags === "trade") {
          if (st.dupes < 3) return { error: "Trading needs 3 duplicates.", code: 403 };
          let left = 3;
          for (const c of [...BAG_SERIES].reverse()) while (left && next.got[c.id] > 1) { next.got[c.id]--; left--; }
          next.unopened = st.unopened + 1;
        } else {
          if (!st.complete) return { error: "Collect all 12 figures to claim the reward.", code: 403 };
          if (st.claimed) return { error: "You already claimed the collector reward.", code: 409 };
          next.claimed = new Date().toISOString(); next.collector = true;
          const styles = status(data).flameStyles;
          extra.flameStyles = [...new Set([...styles.filter(x => x !== "classic"), "gold"])];
          if (prizeTier(data) === "mega") {
            if (taken?.exists) return { error: "Please try again.", code: 503 };
            tx.set(giftRef, { source: "blindbags", tier: "mega", from: uid, days: BAG_COMPLETE_DAYS, createdAt: new Date().toISOString(), redeemedBy: null });
            next.giftCode = giftCode;
          } else extra.megaUntil = Math.max(Date.now(), Number(data.megaUntil) || 0) + BAG_COMPLETE_DAYS * DAY_MS;
        }
        tx.set(userRef, { knoxBags: next, ...extra }, { merge: true });
        return { data: { ...data, knoxBags: next, ...extra }, result };
      });
      if (out.error) return res.status(out.code).json({ error: out.error });
      return res.status(200).json({ ...bagStatus(out.data), ...out.result, ...(tester ? { unlimited: true, unopened: 99 } : {}) });
    }

    // The private preview (test accounts) and the Ambassador Update Center (Private only settings,
    // its own board): 3 more rolls to try the board.
    if (body.board === "testRolls") {
      if (process.env.VERCEL_ENV !== "preview" && !isPrivateBuild()) return res.status(404).json({ error: "Not here." });
      const day = studyDay(body.localDay);
      const out = await db.runTransaction(async tx => {
        const snap = await tx.get(userRef), data = snap.exists ? snap.data() : {}, b = boardOf(data);
        const update = { [boardField()]: { ...rawBoard(data), ...b, rolls: Math.min(10, b.rolls + 3) } };
        tx.set(userRef, update, { merge: true });
        return { ...data, ...update };
      });
      return res.status(200).json(boardStatus(out, day, boardTier(out), !!barTierFor(out)));
    }

    // Knox's Board Game (January): roll the die. Rolls are earned by studying
    // (api/_board.js); the server rolls, moves Knox and gives the gifts passed.
    if (body.board === "roll") {
      const day = studyDay(body.localDay);
      if (!tester && !boardOpen(day)) return res.status(410).json({ error: "Knox's Board Game isn't on right now." });
      const out = await db.runTransaction(async tx => {
        const snap = await tx.get(userRef);
        const data = snap.exists ? snap.data() : {};
        const b = boardOf(data), tier = boardTier(data), hasBar = !!barTierFor(data), st = status(data);
        if (b.pos >= SPACES) return { error: "You already finished the board!", code: 409 };
        if (b.rolls < 1 && !tester) return { error: "No rolls yet. Ask Knox a question to earn one!", code: 403 };
        if (rookWinDue(b, day)) return { rookWinFirst: true };
        const catchUp = startBoard(b, day); // Rook starts when you do (late joiners get catch-up rolls)
        const rook = rookPos(b, day);
        const dice = 1 + Math.floor(Math.random() * 6);
        const move = moveBy(b, dice, rook);
        const grant = { shields: 0, boost: 0, rush: 0, megaDays: 0, style: "" };
        const prizes = [];
        const add = (g, label, icon) => { for (const k of ["shields", "boost", "rush", "megaDays"]) grant[k] += g[k] || 0; if (g.style) grant.style = g.style; prizes.push({ label, icon }); };
        const got = { ...b.got }, when = new Date().toISOString();
        for (const n of move.gifts) { const g = giftFor(n, hasBar); add(g.gives, g.label, g.icon); got[n] = when; }
        // What Rook can take back if he wins (board gifts only, never the grand prize).
        const won = { boost: b.won.boost + grant.boost, rush: b.won.rush + grant.rush, shields: b.won.shields + grant.shields };
        let beat = false;
        if (move.finished && rook < SPACES) { beat = true; const p = beatRookPrize(tier); add(p.gives, p.label, p.icon); }
        const grabbed = move.grabbed.map(n => giftFor(n, hasBar)).map(g => ({ label: g.label, icon: g.icon }));
        const board = { ...rawBoard(data), ...b, pos: move.to, rolls: tester ? b.rolls : b.rolls - 1, got, won, rolled: b.rolled + 1, lastRoll: { dice, at: when },
          ...(move.finished ? { finishedAt: when, beatRook: beat } : {}) };
        const update = { [boardField()]: board };
        // The Ambassador Update Center shows these prizes but doesn't give them to the real
        // account (Flame Shields, flame styles, Mega days), so nothing carries over. Boosts and
        // Rush Hours go on its own study bar (api/_bar.js).
        const real = !isPrivateBuild();
        if (real && grant.shields) update.flameShields = st.shields + grant.shields;
        if (real && grant.style) { update.flameStyles = [...new Set([...st.flameStyles.filter(s => s !== "classic"), grant.style])]; update.flameStyle = grant.style; }
        if (real && grant.megaDays) update.megaUntil = Math.max(Date.now(), st.megaUntil) + grant.megaDays * DAY_MS;
        tx.set(userRef, update, { merge: true });
        return { data: { ...data, ...update }, tier, hasBar, grant, result: { dice, from: move.from, to: move.to, path: move.path, sled: move.sled, iceRide: move.ice, bounce: move.bounce, prizes, grabbed, finishedNow: move.finished, beatRookNow: beat, ...(catchUp ? { catchUpGiven: catchUp } : {}) } };
      });
      // Rook reached 50 before this roll: settle that first (he takes back the
      // board gifts), then show the board — the student can still roll to finish.
      if (out.rookWinFirst) {
        const d = await rookWins(db, userRef, day);
        return res.status(200).json({ ...boardStatus(d, day, boardTier(d), !!barTierFor(d)), rookWonNow: true });
      }
      if (out.error) return res.status(out.code).json({ error: out.error });
      // Boosts and Rush Hours live on the study bar (their own record).
      try { if (out.grant.boost) await barGrantBoost(db, uid, out.grant.boost, Date.now(), HOLD_MAX); if (out.grant.rush) await barGrantRush(db, uid, out.grant.rush, Date.now(), HOLD_MAX); }
      catch (err) { console.error("Board game bar prize failed:", err?.message); }
      return res.status(200).json({ ...boardStatus(out.data, day, out.tier, out.hasBar), ...out.result, ...(tester ? { tester: true, rolls: 99 } : {}) });
    }

    // Advent Calendar: open a door.
    if (body.advent === "open") {
      const n = Number(body.door);
      if (!Number.isInteger(n) || n < 1 || n > 25) return res.status(400).json({ error: "That door doesn't exist." });
      const day = adventDay(n), now = utcDay();
      if (!tester && Date.now() >= Date.parse(ADVENT.closesAt)) return res.status(410).json({ error: "The Advent Calendar has closed." });
      // The day's own date (a day of slack for time zones).
      if (!tester && day > addDays(now, 1)) return res.status(403).json({ error: `Door ${n} opens on December ${n}.` });
      const bankRef = userRef.collection("usage").doc("bank");
      const plusBankRef = userRef.collection("usage").doc(BANKS.plus.doc);
      const giftCode = n === 25 ? newGiftCode().slice(0, 8) : "";
      const giftRef = giftCode ? db.collection("giftCodes").doc(giftCode) : null;
      const out = await db.runTransaction(async tx => {
        const [snap, bank, plusBank, taken] = await Promise.all([tx.get(userRef), tx.get(bankRef), tx.get(plusBankRef), giftRef ? tx.get(giftRef) : null]);
        const data = snap.exists ? snap.data() : {};
        const st = adventStatus(data, tester), door = st.doors[n - 1];
        if (door.opened) return { error: "You already opened this door.", code: 409 };
        if (!door.studied) return { error: `Study on December ${n} to open this door.`, code: 403 };
        const g = { ...adventPrize(n, st.tier).gives };
        const adv = data.advent && typeof data.advent === "object" ? data.advent : {};
        const update = { advent: { ...adv, opened: { ...(adv.opened || {}), [n]: new Date().toISOString() } } };
        if (g.gift && taken?.exists) return { error: "The Advent Calendar is busy right now. Please try again.", code: 503 };
        if (g.gift) {
          tx.set(giftRef, { source: "advent", tier: "mega", from: uid, days: g.gift, createdAt: new Date().toISOString(), redeemedBy: null });
          update.advent.giftCode = giftCode;
        }
        if (g.shields) update.flameShields = st.shields + g.shields;
        if (g.style) { update.flameStyles = [...new Set([...st.flameStyles.filter(s => s !== "classic"), g.style])]; update.flameStyle = g.style; }
        if (g.megaDays) update.megaUntil = Math.max(Date.now(), st.megaUntil) + g.megaDays * DAY_MS;
        if (g.halfDay || g.unlimitedDay) { // a 24-hour pass, starting now
          const pass = data.adventPass && typeof data.adventPass === "object" ? data.adventPass : {};
          update.adventPass = { ...pass, ...(g.halfDay ? { halfUntil: Date.now() + DAY_MS } : {}), ...(g.unlimitedDay ? { unlimitedUntil: Date.now() + DAY_MS } : {}) };
        }
        if (g.plusDays) {
          // A week of Knox Plus (door 25, Free). It's new Plus time, so it uses photo
          // credits; any Plus time from before Dec 1 keeps its unlimited photos.
          const prior = Number(data.plusUntil) || 0;
          const kept = data.plusLegacyChecked ? Number(data.plusLegacyUntil) || 0 : prior > Date.now() ? prior : 0;
          update.plusUntil = Math.max(Date.now(), prior) + g.plusDays * DAY_MS;
          Object.assign(update, { plusLegacyChecked: true, plusLegacyUntil: kept, plusGiftLegacyUntil: kept });
        }
        if (g.bag) { const kb = data.knoxBags && typeof data.knoxBags === "object" ? data.knoxBags : {}; update.knoxBags = { ...kb, unopened: Math.max(0, Number(kb.unopened) || 0) + g.bag }; }
        if (g.bonus) {
          // Today's refill first, then the bonus questions on top. Adding the bonus to
          // the old balance used to swallow a refill that was waiting (the bonus pushed
          // the balance to the cap, so the day's refill added nothing).
          const cur = freeBankNow(bank.exists ? bank.data() : null, Date.now(), BANKS.free, DAY_MS);
          tx.set(bankRef, { balance: cur.balance + g.bonus, lastRegenAt: cur.lastRegenAt, updatedAt: new Date().toISOString() }, { merge: true });
        }
        if (g.photo) { // Knox Plus: photo credits (saved even past the usual 200 cap)
          const b = plusBank.exists ? plusBank.data() : {};
          const balance = typeof b.balance === "number" ? b.balance : BANKS.plus.start;
          tx.set(plusBankRef, { balance: balance + g.photo, lastRegenAt: b.lastRegenAt || Date.now(), updatedAt: new Date().toISOString() }, { merge: true });
        }
        tx.set(userRef, update, { merge: true });
        return { data: { ...data, ...update } };
      });
      if (out.error) return res.status(out.code).json({ error: out.error });
      return res.status(200).json({ ...adventStatus(out.data, tester), opened: n });
    }

    // A Flashcards review session lights today's flame (and keeps the streak),
    // the same as asking Knox a question.
    if (body.studied === "flashcards") {
      await advanceStudyStreak(db, uid, body.localDay, { earnsAdvent: false });
      const snap = await userRef.get();
      return send(snap.exists ? snap.data() : {});
    }

    if (body.test != null) {
      if (!tester) return res.status(403).json({ error: "Tester mode is only for the Knox admin account." });
      const out = await db.runTransaction(async tx => {
        const snap = await tx.get(userRef);
        const data = snap.exists ? snap.data() : {};
        const fest = data.flameFest && typeof data.flameFest === "object" ? data.flameFest : {};
        let update;
        if (body.test === "fill") {
          update = { flameFest: { ...fest, days: ALL_DAYS } };
        } else if (body.test === "miss") {
          if (!status(data).shields) return { error: "Claim a reward with a 🛡️ Flame Shield first." };
          const today = /^\d{4}-\d{2}-\d{2}$/.test(body.localDay) ? body.localDay : utcDay();
          // Last studied two days ago → yesterday was missed. The next question
          // (or Flashcards review) spends one shield and keeps the streak.
          update = { streakLastDay: addDays(today, -2), streakCount: Math.max(1, Number(data.streakCount) || 0) };
        } else if (body.test === "slime") {
          // The Slime Flame without Discord (the preview's test accounts can't
          // /link): unlock it and turn it on, like linking does.
          update = { flameStyles: [...new Set([...(Array.isArray(data.flameStyles) ? data.flameStyles : []), "slime"])], flameStyle: "slime" };
        } else if (body.test === "candy") {
          // The Candy Cane Flame without Discord (preview test accounts can't /link).
          update = { flameStyles: [...new Set([...(Array.isArray(data.flameStyles) ? data.flameStyles : []), "candy"])], flameStyle: "candy" };
        } else if (body.test === "reset") {
          update = { flameFest: {}, flameShields: 0, flameStyles: [], flameStyle: "classic", plusUntil: 0, megaUntil: 0 };
        } else return { error: "Unknown test." };
        tx.set(userRef, update, { merge: true });
        return { data: { ...data, ...update } };
      });
      if (out.error) return res.status(400).json({ error: out.error });
      return send(out.data);
    }


    // Pick a flame look you've unlocked.
    if (body.style != null) {
      if (!STYLES.includes(body.style)) return res.status(400).json({ error: "That flame look doesn't exist." });
      const out = await db.runTransaction(async tx => {
        const snap = await tx.get(userRef);
        const data = snap.exists ? snap.data() : {};
        if (!status(data).flameStyles.includes(body.style)) return { error: "Unlock that flame first (Flame Fest or the Advent Calendar)." };
        tx.set(userRef, { flameStyle: body.style }, { merge: true });
        return { data: { ...data, flameStyle: body.style } };
      });
      if (out.error) return res.status(403).json({ error: out.error });
      return send(out.data);
    }

    // Claim a reward.
    const reward = REWARDS.find(r => r.id === body.claim);
    if (!reward) return res.status(400).json({ error: "That reward doesn't exist." });
    if (!tester && utcDay() > EVENT.claimUntil) return res.status(410).json({ error: "Flame Fest rewards could be claimed until December 7." });
    const bankRef = userRef.collection("usage").doc("bank");
    // An 8-character friend link code, from the gift-card alphabet (no 0/O, 1/I).
    const giftCode = reward.id === "month" ? newGiftCode().slice(0, 8) : "";
    const giftRef = giftCode ? db.collection("giftCodes").doc(giftCode) : null;
    const out = await db.runTransaction(async tx => {
      const [snap, bank, taken] = await Promise.all([tx.get(userRef), tx.get(bankRef), giftRef ? tx.get(giftRef) : null]);
      const data = snap.exists ? snap.data() : {};
      const now = status(data);
      if (now.claimed[reward.id]) return { error: "You already claimed this reward.", code: 409 };
      const flames = flamesIn(now.days, reward);
      if (flames < reward.need) return { error: `Light ${reward.need - flames} more flame${reward.need - flames === 1 ? "" : "s"} to unlock this reward.`, code: 403 };

      // The prize for the account's own plan (the tester picks a plan on the
      // preview to try each plan's prizes; tester mode only lifts the dates).
      const g = { ...pick(reward, now.tier).gives };
      const fest = data.flameFest && typeof data.flameFest === "object" ? data.flameFest : {};
      const update = { flameFest: { ...fest, claimed: { ...now.claimed, [reward.id]: new Date().toISOString() } } };
      if (g.gift && taken?.exists) return { error: "Flame Fest is busy right now. Please try again.", code: 503 };
      if (g.gift) {
        // A one-time link: /redeem?code=CODE gives a friend a free Mega Knox week
        // (redeemed in api/redeem.js, like any Knox gift code).
        tx.set(giftRef, { source: "flamefest", tier: "mega", from: uid, days: g.gift, createdAt: new Date().toISOString(), redeemedBy: null });
        update.flameFest.giftCode = giftCode;
      }
      if (g.shields) update.flameShields = now.shields + g.shields;
      if (g.style) {
        update.flameStyles = [...new Set([...now.flameStyles.filter(s => s !== "classic"), ...(g.styles || [g.style])])];
        update.flameStyle = g.style; // show the new flame right away
      }
      if (g.megaDays) update.megaUntil = Math.max(Date.now(), now.megaUntil) + g.megaDays * DAY_MS;
      if (g.bonus) {
        // Bonus questions go into the free daily bank and may sit above its
        // usual cap (ask.js never trims a balance down when it regenerates).
        // (Today's refill first, so a waiting refill is never lost.)
        const cur = freeBankNow(bank.exists ? bank.data() : null, Date.now(), BANKS.free, DAY_MS);
        tx.set(bankRef, { balance: cur.balance + g.bonus, lastRegenAt: cur.lastRegenAt, updatedAt: new Date().toISOString() }, { merge: true });
      }
      tx.set(userRef, update, { merge: true });
      return { data: { ...data, ...update } };
    });
    if (out.error) return res.status(out.code).json({ error: out.error });
    return send(out.data, { justClaimed: reward.id });
  } catch (err) {
    console.error("Flame Fest error:", err?.message);
    return res.status(503).json({ error: "Flame Fest is busy right now. Please try again in a moment." });
  }
}
