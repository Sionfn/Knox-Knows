// api/_plans.js — Knox's plans, shared by every API route.
// Files starting with "_" aren't deployed as their own Vercel functions.
//
//   free  — daily credits
//   plus  — Knox Plus ($9.99/mo, $79.99/yr). Stored as plan 'super' (or the
//           older 'plus').
//   mega  — Mega Knox ($12.99/mo, $99.99/yr). Stored as plan 'max' — the old
//           top tier's value, which every older check (and the Chrome
//           extension) already treats as paid.
//
// Comped accounts carry the same plan values (plus `comped: true`; Knox
// Ambassadors also `ambassador: true`). Gift codes and Flame Fest add
// time-limited Plus (`plusUntil`) or Mega (`megaUntil`), in ms. App Store
// subscriptions set appleTier + appleUntil (api/_apple.js).
//
// Family plan (Dec 2026): Knox Plus for the payer and up to 3 more students
// ($19.99/mo, $149/yr). The payer is stored like Knox Plus (plan 'super') with
// `family: true`; each member gets `familyUntil` (ms, the payer's paid-through
// date plus a few days, refreshed on every renewal) and `familyOwner`. Only the
// server writes these (api/_family.js, api/webhook.js).
import { isPrivateBuild } from "./_private-flag.js";

export const MEGA_PLAN = "max";
export const PLUS_PLAN = "super";
export const FAMILY_PLAN = "family";   // the checkout choice; stored as PLUS_PLAN + family: true
export const FAMILY_SEATS = 4;         // the payer + 3 members

export function activeAppleTier(d, now = Date.now()) {
  const legacy = Number(d?.appleUntil) > now ? d?.appleTier : null;
  if (Number(d?.appleMegaUntil) > now || legacy === "mega") return "mega";
  if (Number(d?.applePlusUntil) > now || legacy === "plus") return "plus";
  return null;
}

// The private version only (https://next.knoxknowsapp.com): a tester's "Try a plan"
// pick (api/_tester-plan.js) stands in for their plan there. The live site never
// reads it, and nothing real (plan, comps, billing) changes.
export const TEST_TIERS = ["free", "plus", "mega"];
export const privateTestTier = d => isPrivateBuild() && TEST_TIERS.includes(d?.privateTestPlan) ? d.privateTestPlan : null;

export function tierOf(d, now = Date.now()) {
  const test = privateTestTier(d);
  if (test) return test;
  const apple = activeAppleTier(d, now);
  if (d?.plan === MEGA_PLAN || Number(d?.megaUntil) > now || (d?.comped === true && d?.compedTier === "mega") || apple === "mega") return "mega";
  if (d?.plan === "super" || d?.plan === "plus" || d?.comped === true || Number(d?.plusUntil) > now || Number(d?.familyUntil) > now || apple === "plus") return "plus";
  return "free";
}
export const isPaidTier = tier => tier === "plus" || tier === "mega";

// What each plan gets where the plans differ (questions are unlimited on both
// paid plans; same AI for everyone).
// Hidden fair use on Mega Knox and on Knox Plus without the study bar (user, Dec 9 2026).
// - perDay: 300 questions a day, starting over at the student's own midnight. The heaviest
//   real student asks about 40 a day, so nobody studying notices. Past it, the day isn't over:
//   the slow lane allows one question every 5 minutes until midnight, so "unlimited" stays
//   true and a student cramming late can keep going, while a shared or scripted account
//   gets very little more (worst case about 300 + 12 an hour).
// - burst: 40 questions inside 10 minutes (no one reads answers that fast) means a 10-minute
//   break, so a script is stopped in minutes instead of spending the whole day's 300.
// Small talk and Learn replies don't count.
export const FAIR_USE = { perDay: 300, slowGapMs: 5 * 60 * 1000, burst: 40, burstWindowMs: 10 * 60 * 1000, breakMs: 10 * 60 * 1000 };

export const LIMITS = {
  free: { deckCards: 10, deckPhotos: 5,  decksPerDay: 40,  docChars: 30000, learnTurns: 20 },
  // In January the fair-use path only reaches Plus from before Dec 1 (until it renews; yearly
  // plans can run most of 2027); newer Plus uses the study bar instead.
  plus: { deckCards: 15, deckPhotos: 5,  decksPerDay: 40,  docChars: 30000, askPerDay: FAIR_USE.perDay, learnTurns: 30 },
  mega: { deckCards: 40, deckPhotos: 10, decksPerDay: 100, docChars: 60000, askPerDay: FAIR_USE.perDay, learnTurns: 50 },
};

// Daily credit banks. Free and Knox Plus earn credits every 24 hours and save
// unused ones for up to 4 days' worth; Mega Knox is unlimited (fair-use only).
// A typed question costs 1, a photo or file 2; replies inside a Learn lesson are free.
export const BANKS = {
  free: { regen: 20, max: 100, start: 50, doc: "bank" },
  plus: { regen: 50, max: 200, start: 50, doc: "plusBank" },
};
// Keep the remaining pre-cutoff paid period or gift time. These can overlap,
// so each source has its own cutoff and cannot reset another source's window.
export const PLUS_CREDITS_START = Date.parse("2026-12-01T08:00:00Z");
export const plusCreditsOn = (now = Date.now()) => now >= PLUS_CREDITS_START || process.env.VERCEL_ENV === "preview";

export function giftPlusLegacyUntil(d) {
  const until = Number(d?.plusUntil) || 0;
  // Compatibility with gift time already recorded by the first preview build.
  const old = d?.plusLegacyChecked ? (d.stripeSubscription ? 0 : d.plusLegacyUntil) : until;
  return Math.min(until, Number(d?.plusGiftLegacyUntil ?? old) || 0);
}

export function applePlusUntil(d) {
  return Math.max(Number(d?.applePlusUntil) || 0, d?.appleTier === "plus" ? Number(d.appleUntil) || 0 : 0);
}

export function applePlusLegacyEnd(chains) {
  const periods = Object.values(chains || {});
  return Math.max(0, ...periods.filter(p => p.tier === "plus" &&
    (!p.purchaseDate || p.purchaseDate < PLUS_CREDITS_START)).map(p => Number(p.until) || 0));
}

export function stripePlusPeriodPending(d) {
  return !!d?.stripeSubscription && (d.plan === PLUS_PLAN || d.plan === "plus") &&
    d.plusStripeLegacy?.subscriptionId !== d.stripeSubscription;
}

export function plusLegacyUntil(d) {
  const appleUntil = applePlusUntil(d);
  const stripeUntil = d?.stripeSubscription && d.plusStripeLegacy?.subscriptionId === d.stripeSubscription &&
    (d.plan === PLUS_PLAN || d.plan === "plus") ? Number(d.plusStripeLegacy.until) || 0 : 0;
  return Math.max(giftPlusLegacyUntil(d), Math.min(appleUntil, Number(d?.applePlusLegacyUntil ?? appleUntil) || 0), stripeUntil);
}

export function plusUsesCredits(d, now = Date.now()) {
  // Protect existing Stripe subscribers while the provider check is unavailable.
  return plusCreditsOn(now) && !stripePlusPeriodPending(d) && plusLegacyUntil(d) <= now;
}

// The plan value a comped account falls back to when a subscription of theirs ends.
export const compedPlan = d => d?.compedTier === "mega" ? MEGA_PLAN : PLUS_PLAN;

// Stripe prices for Mega Knox live in Vercel env vars (made in the Stripe
// dashboard): STRIPE_PRICE_MEGA_MONTHLY and STRIPE_PRICE_MEGA_YEARLY.
export const megaPrices = () => ({
  monthly: (process.env.STRIPE_PRICE_MEGA_MONTHLY || "").trim(),
  yearly:  (process.env.STRIPE_PRICE_MEGA_YEARLY  || "").trim(),
});

// Family plan prices (env vars, made in the Stripe dashboard):
// STRIPE_PRICE_FAMILY_MONTHLY ($19.99/mo) and STRIPE_PRICE_FAMILY_YEARLY ($149/yr).
export const familyPrices = () => ({
  monthly: (process.env.STRIPE_PRICE_FAMILY_MONTHLY || "").trim(),
  yearly:  (process.env.STRIPE_PRICE_FAMILY_YEARLY  || "").trim(),
});
export const isFamilyPrice = id => !!id && Object.values(familyPrices()).includes(id);
