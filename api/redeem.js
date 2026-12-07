// /api/redeem.js — use a Knox Plus or Mega Knox gift code.
//
// GET           → { gifts: [codes you bought], plusUntil }
// POST { code } → adds the gift's days of Knox Plus (plusUntil) or Mega Knox
//                 (megaUntil) to your account; codes without a tier are Plus
//
// Works for bought gift cards (KNOX-XXXX-XXXX-XXXX), codes made on the admin
// page, and Flame Fest friend links (8 characters). Gift Knox Plus is time-limited
// Knox Plus (users/{uid}.plusUntil) — no subscription, nothing renews. Someone who
// already has Knox Plus (paid or comped) is asked to keep the code for later.
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { normalizeCode } from "./_gifts.js";
import { giftPlusLegacyUntil, MEGA_PLAN, plusCreditsOn } from "./_plans.js";
import { hasSlime } from "./_discord-flame.js";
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

const DAY_MS = 86400000;
const TRIES_PER_HOUR = 10; // stops anyone guessing codes
// The plan someone pays for (or was comped) — gift time doesn't count here.
const ownTier = d => d?.plan === MEGA_PLAN || (d?.comped === true && d?.compedTier === "mega") ? "mega" : (["super", "plus"].includes(d?.plan) || d?.comped === true) ? "plus" : "free";

export default async function handler(req, res) {
  if (await privateGate(req, res)) return; // the private version: only its list gets in (api/_private.js)
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return res.status(401).json({ error: "Sign in to use a gift code." });
  let uid;
  try { uid = (await adminAuth.verifyIdToken(authHeader.slice(7))).uid; }
  catch { return res.status(401).json({ error: "Please sign in again." }); }
  const userRef = db.collection("users").doc(uid);

  try {
    if (req.method === "GET") {
      const snap = await userRef.get();
      const data = snap.exists ? snap.data() : {};
      return res.status(200).json({ gifts: Array.isArray(data.giftsBought) ? data.giftsBought : [], plusUntil: Number(data.plusUntil) || 0 });
    }

    // Limit tries (a wrong code counts too) before looking anything up.
    const triesRef = userRef.collection("usage").doc("redeem");
    const allowed = await db.runTransaction(async tx => {
      const snap = await tx.get(triesRef);
      const now = Date.now(), d = snap.exists ? snap.data() : {};
      const fresh = !d.windowStart || now - d.windowStart > 3600000;
      const count = fresh ? 0 : d.count || 0;
      if (count >= TRIES_PER_HOUR) return false;
      tx.set(triesRef, { windowStart: fresh ? now : d.windowStart, count: count + 1 });
      return true;
    });
    if (!allowed) return res.status(429).json({ error: "Too many tries — please wait an hour and try again." });

    const code = normalizeCode(req.body?.code);
    if (!code) return res.status(400).json({ error: "That doesn't look like a Knox gift code. Check it and try again." });
    const giftRef = db.collection("giftCodes").doc(code);
    const out = await db.runTransaction(async tx => {
      const [gift, snap] = await Promise.all([tx.get(giftRef), tx.get(userRef)]);
      const data = snap.exists ? snap.data() : {};
      if (!gift.exists) return { error: "That code isn't valid. Check it and try again.", code: 404 };
      const g = gift.data();
      if (g.disabled) return { error: "This gift code was canceled. Ask the person who gave it to you.", code: 410 };
      // Admin codes can be made for many people (maxUses): each person once,
      // until it's used up. Other codes (bought gifts, Flame Fest links) are one person.
      const maxUses = Math.max(1, Math.floor(Number(g.maxUses) || 1)), uses = Math.max(0, Math.floor(Number(g.uses) || 0));
      const redeemerRef = giftRef.collection("redeemers").doc(uid);
      const mine = await tx.get(redeemerRef);
      if (mine.exists || g.redeemedBy === uid) return { error: "You already used this code.", code: 409 };
      if (g.redeemedBy || uses >= maxUses) return { error: maxUses > 1 ? "This code has been used by everyone it was for." : "This code was already used.", code: 409 };
      const at = new Date().toISOString(), used = uses + 1;
      const markUsed = () => {
        tx.set(redeemerRef, { at });
        tx.set(giftRef, { uses: used, ...(used >= maxUses ? { redeemedBy: uid, redeemedAt: at } : { lastRedeemedAt: at }) }, { merge: true });
      };
      // A flame code unlocks a flame look (any plan) and turns it on.
      if (g.flame === "slime" || g.flame === "galaxy") {
        const styles = Array.isArray(data.flameStyles) ? data.flameStyles : [];
        const has = styles.includes(g.flame) || (g.flame === "slime" && hasSlime(data)) ||
          (g.flame === "galaxy" && data.galaxyFlame === true);
        if (has) return { error: `You already have the ${g.flame === "slime" ? "🟢 Slime" : "🌌 Galaxy"} Flame! Give this code to a friend.`, code: 409 };
        markUsed();
        tx.set(userRef, { flameStyles: [...new Set([...styles, g.flame])], flameStyle: g.flame }, { merge: true });
        return { flame: g.flame };
      }
      const flameLink = g.source === "flamefest";
      if (flameLink && g.from === uid) return { error: "That's your own gift — send the link to a friend!", code: 400 };
      // A Plus gift needs a free account; a Mega gift works for free and Plus.
      const giftTier = g.tier === "mega" ? "mega" : "plus", own = ownTier(data);
      if (own === "mega" || (giftTier === "plus" && own === "plus")) {
        return { error: `You already have ${own === "mega" ? "Mega Knox" : "Knox Plus"}! Save this code for later, or give it to a friend — it never expires.`, code: 409 };
      }
      if (flameLink && data.giftRedeemedAt) return { error: "You've already used a Flame Fest gift.", code: 409 };
      const days = Math.max(1, Math.min(400, Number(g.days) || 7));
      const field = giftTier === "mega" ? "megaUntil" : "plusUntil";
      const until = Math.max(Date.now(), Number(data[field]) || 0) + days * DAY_MS; // stacks with time left
      markUsed();
      // Plus gift time redeemed after the switch to credits uses credits (only earlier Plus time stays unlimited).
      tx.set(userRef, { [field]: until, ...(flameLink ? { giftRedeemedAt: at } : {}), ...(field === 'plusUntil' && plusCreditsOn() ? { plusGiftLegacyUntil: giftPlusLegacyUntil(data) } : {}) }, { merge: true });
      return { until, days, tier: giftTier };
    });
    if (out.error) return res.status(out.code).json({ error: out.error });
    if (out.flame) return res.status(200).json({ redeemed: true, flame: out.flame });
    return res.status(200).json({ redeemed: true, days: out.days, tier: out.tier, until: out.until, plusUntil: out.until });
  } catch (err) {
    console.error("Redeem error:", err?.message);
    return res.status(503).json({ error: "Couldn't check that code right now. Please try again in a moment." });
  }
}
