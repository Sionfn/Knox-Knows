// /api/me.js — Knox Knows
// Lightweight "who am I" endpoint for the browser extension (and anything
// else that needs the user's current plan + rolling usage in one call).
// Verifies the Firebase ID token, then reads the user doc + rolling usage log.

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import crypto from "crypto";
import { tierOf, MEGA_PLAN, BANKS, plusUsesCredits, plusLegacyUntil, FAIR_USE } from "./_plans.js";
import { resolvePlusRollover } from "./_plus-rollover.js";
import discordLink from "./_discord-link.js";
import testerPlan from "./_tester-plan.js";
import support from "./_support.js";
import { learnReviewRoute } from "./_learn-review.js";
import transcribe from "./_transcribe.js";
import notes from "./_notes.js";
import shareDeck from "./_share-deck.js";
import family from "./_family.js";
import invite from "./_invite.js";
import simBuild from "./_sim-build.js";
import simCommunity from "./_sim-community.js";
import deckCommunity from "./_deck-community.js";
import communityAdmin from "./_community-admin.js";
import memoryRoute from "./_memory.js";
import { videoRoute } from "./_video.js";
import { bankMax, refill } from "./_december.js";
import { barOn, barRead, barAction, barGrantRush, barGrantBoost, TEST_HOLD_MAX } from "./_bar.js";
import { privateGate } from "./_private.js";
import { isPrivateBuild } from "./_private-flag.js";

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
const db = getFirestore();

// Must match api/ask.js's checkAndIncrementUsage exactly, or the displayed
// "credits left" will disagree with what actually happens when you ask.
// This endpoint only READS the balance — it never deducts — so it doesn't
// need to know about per-action costs (a photo now costs more credits than
// a text question; see PHOTO_CREDIT_COST in ask.js). The regen/cap numbers
// below are what matter for display and are unaffected by that weighting.
const FREE_DAILY_REGEN      = 20;
const FREE_MAX_BALANCE      = 100;
const FREE_STARTING_BALANCE = 50;
const oneDayMs = () => 24 * 60 * 60 * 1000;

// Guests: must match api/ask.js (GUEST_QUESTION_LIMIT per day in
// guestUsage/<ip hash>/log/question, GUEST_HARD_LIMIT requests per hour in
// requestBudgets/g_<ip hash>) so the free-question pill never promises a
// question the server would refuse.
const GUEST_QUESTION_LIMIT = 3;
const GUEST_HOURLY_LIMIT   = 3;
const HOUR_MS              = 60 * 60 * 1000;
function guestIpHash(req) {
  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.headers["x-real-ip"] || req.socket?.remoteAddress || "unknown";
  return crypto.createHash("sha256").update(String(ip)).digest("hex");
}
async function guestStatus(req) {
  const ipHash = guestIpHash(req);
  const now = Date.now();
  const [questions, budget] = await Promise.all([
    db.collection("guestUsage").doc(ipHash).collection("log").doc("question").get(),
    db.collection("requestBudgets").doc("g_" + ipHash).get(),
  ]);
  const usedToday = (questions.exists ? questions.data().log || [] : []).filter(ts => now - ts < oneDayMs()).length;
  const b = budget.exists ? budget.data() : {};
  const hourActive = Number.isFinite(b.startedAt) && now - b.startedAt < HOUR_MS;
  const usedThisHour = hourActive ? (b.count || 0) : 0;
  return { guest: true, canAsk: usedToday < GUEST_QUESTION_LIMIT && usedThisHour < GUEST_HOURLY_LIMIT };
}

function planTier(plan) {
  // Paid allowlist — anything not explicitly a paid plan is free, so a
  // missing/blank plan can never accidentally unlock Knox Plus limits.
  return (plan === 'super' || plan === 'max' || plan === 'plus') ? 'paid' : 'free';
}

// UTC day key — used only for streak freshness, unrelated to usage now
function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

// Local-day helper for streak freshness (best-effort; the client also checks)
function daysBetween(aKey, bKey) {
  const a = new Date(aKey + "T00:00:00Z");
  const b = new Date(bKey + "T00:00:00Z");
  return Math.round((b - a) / 86400000);
}

export default async function handler(req, res) {
  if (await privateGate(req, res)) return; // the private version: only its list gets in (api/_private.js)
  if (req.query?.route === 'learn-review') return learnReviewRoute(req, res, { db, auth: adminAuth });
  // /api/discord-link is rewritten here (see api/_discord-link.js).
  if (req.query?.route === "discord-link") return discordLink(req, res);
  // Preview site only: testers pick their own plan (see api/_tester-plan.js).
  if (req.query?.route === "tester-plan") return testerPlan(req, res);
  // Knox Support chat + the team's inbox (see api/_support.js).
  if (req.query?.route === "support") return support(req, res);
  // Talk to Knox: a short recording becomes text (see api/_transcribe.js).
  if (req.query?.route === "transcribe") return transcribe(req, res, { db, auth: adminAuth });
  // The Binder's notes (see api/_notes.js).
  if (req.query?.route === "notes") return notes(req, res);
  // The Family plan: invite, join, remove, leave (see api/_family.js).
  if (req.query?.route === "family") return family(req, res, { db, auth: adminAuth });
  // Invite friends: your link, and a new account claiming one (see api/_invite.js).
  if (req.query?.route === "invite") return invite(req, res, { db, auth: adminAuth });
  // Simulation Lab: "Knox builds it" (simlab.js; api/_sim-build.js).
  if (req.query?.route === "sim-build") return simBuild(req, res, { db, auth: adminAuth });
  if (req.query?.route === "sim-community") return simCommunity(req, res, { db, auth: adminAuth });
  if (req.query?.route === "deck-community") return deckCommunity(req, res, { db, auth: adminAuth });
  if (req.query?.route === "community-admin") return communityAdmin(req, res, { db, auth: adminAuth });
  // Flashcard decks shared by link (see api/_share-deck.js).
  if (req.query?.route === "share-deck") return shareDeck(req, res);
  // The iPhone app opening the website signed in as the same account (see api/_handoff.js).
  if (req.query?.route === "handoff" || req.query?.route === "handoff-redeem") {
    const { default: handoff } = await import("./_handoff.js");
    return handoff(req, res, { db, auth: adminAuth });
  }
  // Plans bought in the iPhone app (see api/_apple.js).
  if (req.query?.route === "apple" || req.query?.route === "apple-notify") {
    const { default: apple } = await import("./_apple.js");
    return apple(req, res, { db, auth: adminAuth });
  }
  if (req.query?.route === "bar") return barRoute(req, res);
  // Knox remembers you: About me + the notes Knox keeps (see api/_memory.js).
  if (req.query?.route === "memory") return memoryRoute(req, res, { db, auth: adminAuth });
  // "Watch a video on this" under an Ask Knox answer finds the video (see api/_video.js).
  if (req.query?.route === "video") return videoRoute(req, res, { db, auth: adminAuth });
  res.setHeader('Cache-Control', 'no-store');
  // ── CORS for the extension (chrome-extension:// origin) ──
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  // ── Verify token ──
  const authHeader = req.headers.authorization || "";
  // Signed out: report only whether this visitor can ask right now (no
  // personal data), so the guest pill matches what the server will allow.
  if (!authHeader) {
    try { return res.status(200).json(await guestStatus(req)); }
    catch (e) { return res.status(503).json({ error: "Usage service is temporarily unavailable." }); }
  }
  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(authHeader.slice(7));
  } catch (e) {
    return res.status(401).json({ error: "Unauthorized — invalid token." });
  }
  const uid = decoded.uid;

  try {
    const userRef = db.collection("users").doc(uid);
    const userSnap = await userRef.get();
    const now = Date.now();
    let userData = userSnap.exists ? userSnap.data() : {};
    // Free / Knox Plus / Mega Knox, including comps and gift or Flame Fest
    // time (api/_plans.js). Mega is plan 'max' (paid everywhere, extension too).
    const planTierName = tierOf(userData, now);
    if (planTierName === "plus") userData = await resolvePlusRollover(db, userRef, userData, now);
    const plan     = planTierName === "mega" ? MEGA_PLAN : planTierName === "plus" ? (planTier(userData.plan) === "paid" && userData.plan !== MEGA_PLAN ? userData.plan : "plus") : "free";
    const tier     = planTier(plan);

    let used, limit, remaining, resetInMs, bar = null;
    const barTier = barOn(now) ? barTierOf(planTierName, userData, now) : null;

    const plusCredits = planTierName === "plus" && plusUsesCredits(userData, now);
    const legacyUntil = planTierName === "plus" ? plusLegacyUntil(userData) : 0;
    if (barTier) {
      // January: the study bar. The old fields stay for older apps: "about N questions left".
      bar = await barRead(db, uid, barTier, now);
      remaining = bar.estimate.questions;
      limit = Math.floor(bar.cap / 5);
      used = Math.max(0, limit - remaining);
      resetInMs = bar.resetsAt ? Math.max(0, bar.resetsAt - now) : 0;
    } else if (tier === "paid" && !plusCredits) {
      const usageSnap = await userRef.collection("usage").doc("rolling").get();
      const log    = usageSnap.exists ? (usageSnap.data().log || []) : [];
      // Fair use (FAIR_USE in api/_plans.js): the app shows these plans as unlimited; the
      // numbers here are only the 10-minute burst count (the day line stays hidden).
      const breakUntil = usageSnap.exists ? Number(usageSnap.data().breakUntil) || 0 : 0;
      const recent = log.filter(ts => now - ts < FAIR_USE.burstWindowMs);
      used      = recent.length;
      limit     = FAIR_USE.burst;
      remaining = breakUntil > now ? 0 : Math.max(0, limit - used);
      resetInMs = breakUntil > now ? breakUntil - now
        : recent.length > 0 ? Math.max(0, FAIR_USE.burstWindowMs - (now - Math.min(...recent))) : 0;
    } else {
      // Free — read the daily bank. If it doesn't exist yet (the user
      // hasn't asked a real question via ask.js, which is what normally
      // creates it), CREATE it right here with a real, persisted timestamp
      // — using the server's own write access, since the browser must never
      // be able to set its own balance/lastRegenAt (that would let anyone
      // grant themselves free questions from DevTools). Without this,
      // every page load with no existing record would invent a fresh
      // "starts now" countdown, which is why the timer looked like it kept
      // resetting to 24h — it genuinely was, because nothing was ever saved.
      const bank = BANKS[plusCredits ? "plus" : "free"];
      const max = bankMax(bank, now); // Free saves up to 30 in December
      const bankRef = userRef.collection("usage").doc(bank.doc);
      // The read and any regeneration must be atomic with /api/ask's spend;
      // otherwise a simultaneous page refresh can overwrite a new charge.
      const { balance, lastRegenAt } = await db.runTransaction(async tx => {
        const bankSnap = await tx.get(bankRef);
        if (!bankSnap.exists) {
          tx.set(bankRef, { balance: bank.start, lastRegenAt: now, updatedAt: new Date().toISOString() });
          return { balance: bank.start, lastRegenAt: now };
        }
        const d = bankSnap.data();
        let balance = typeof d.balance === 'number' ? d.balance : bank.start;
        let lastRegenAt = d.lastRegenAt || now;
        const daysElapsed = Math.floor((now - lastRegenAt) / oneDayMs());
        if (daysElapsed > 0) {
          balance = refill(balance, lastRegenAt, daysElapsed, bank, oneDayMs()); // keeps bonus questions; pre-December days stop at 20
          lastRegenAt += daysElapsed * oneDayMs();
          tx.set(bankRef, { balance, lastRegenAt, updatedAt: new Date().toISOString() }, { merge: true });
        }
        return { balance, lastRegenAt };
      });
      remaining = balance;
      limit     = max;
      used      = Math.max(0, limit - balance);
      resetInMs = balance < limit ? Math.max(0, (lastRegenAt + oneDayMs()) - now) : 0;
    }

    // streak freshness
    let streak = userData.streakCount || 0;
    let studiedToday = false;
    if (userData.streakLastDay) {
      const gap = daysBetween(userData.streakLastDay, todayKey());
      // Days are the student's local dates, up to a day off UTC either way.
      if (gap > 2) streak = 0;            // broken
      else if (gap <= 0) studiedToday = true;
    }

    return res.status(200).json({
      uid,
      email: decoded.email || userData.email || null,
      name: userData.displayName || decoded.name || null,
      plan,
      tier: planTierName, // 'free' | 'plus' | 'mega'
      planStatus: userData.planStatus || "none",
      trialDenied: userData.trialDenied || null, // a repeat free trial was refused (see webhook.js)
      bar, // the study bar (null when credits or unlimited)
      usage: { used, limit, remaining, resetInMs, isDailyBank: bar ? barTier === "free" : (tier === "free" || plusCredits), plusCredits: bar ? false : plusCredits, regen: plusCredits ? BANKS.plus.regen : BANKS.free.regen,
        // Plus from before Dec 1: photos stay unlimited until this time (the app says so).
        plusLegacyUntil: legacyUntil > now ? legacyUntil : 0 },
      streak,
      studiedToday,
    });
  } catch (e) {
    console.error("/api/me error:", e.message);
    return res.status(500).json({ error: "Could not load account." });
  }
}

// The study bar's plan: Free has one bar, Knox Plus (since Dec 1) 5 bars' worth;
// Mega Knox and Plus from before Dec 1 (until it renews) have none.
function barTierOf(planTierName, userData, now) {
  if (planTierName === "free") return "free";
  if (planTierName === "plus" && plusUsesCredits(userData, now)) return "plus";
  return null;
}

// POST /api/me?route=bar { action: 'boost' | 'rush' } — use a Boost or start a Rush Hour.
async function barRoute(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const h = req.headers.authorization || "";
  if (!h.startsWith("Bearer ")) return res.status(401).json({ error: "Sign in first." });
  let decoded;
  try { decoded = await adminAuth.verifyIdToken(h.slice(7)); } catch { return res.status(401).json({ error: "Your sign-in expired. Sign in again." }); }
  const now = Date.now();
  if (!barOn(now)) return res.status(404).json({ error: "The study bar isn't on yet." });
  try {
    const userRef = db.collection("users").doc(decoded.uid);
    let userData = (await userRef.get()).data() || {};
    const planTierName = tierOf(userData, now);
    if (planTierName === "plus") userData = await resolvePlusRollover(db, userRef, userData, now);
    const barTier = barTierOf(planTierName, userData, now);
    const action = req.body?.action;
    // The private preview (test accounts) and the Ambassador Update Center (its Private only
    // settings, any plan): add a Rush Hour or a Boost to try them. The Update Center has no cap.
    if ((action === "testRush" || action === "testBoost") && (process.env.VERCEL_ENV === "preview" || isPrivateBuild())) {
      const cap = isPrivateBuild() ? TEST_HOLD_MAX : undefined;
      if (action === "testRush") await barGrantRush(db, decoded.uid, 1, now, cap); else await barGrantBoost(db, decoded.uid, 1, now, cap);
      const bar = await barRead(db, decoded.uid, barTier || "free", now);
      return res.status(200).json({ ok: true, bar: barTier ? bar : null, boosts: bar.boosts, rush: bar.rush });
    }
    if (!barTier) return res.status(400).json({ error: "Your plan has no study bar — it's unlimited." });
    const out = await barAction(db, decoded.uid, barTier, action === "boost" || action === "rush" ? action : "", now);
    return res.status(out.error ? 409 : 200).json(out);
  } catch (err) {
    console.error("Study bar action failed:", err?.message);
    return res.status(503).json({ error: "That didn't go through. Please try again." });
  }
}
