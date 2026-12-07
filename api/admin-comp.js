// /api/admin-comp.js — Knox Knows "Comped Knox Plus" manager (admin only)
//
//   GET  → list every user currently given free Knox Plus
//   POST { action: 'grant',  email, note? } → give free Knox Plus
//   POST { action: 'revoke', uid }          → take it back
//   POST { action: 'gift-codes', gift: '3d'|'7d'|'1m'|'3m'|'12m' (mega-… for Mega Knox), count, uses?, note? }  (uses = people per code)
//        → make Knox Plus gift codes (giveaways; see api/_gifts.js)
//   POST { action: 'flame-codes', flame: 'slime'|'galaxy', count, uses?, note? }  (uses = people per code)
//        → make codes that unlock a flame look (giveaways)
//   ?route=private   → the private version: access list, Publish, publish history (api/_private.js)
//   GET from the daily Vercel cron (vercel.json) → catch up the publish history (api/_private.js)
//
// A comped user is stored as plan 'super' (what the rest of the app treats
// as Knox Plus) plus comped: true. The webhook keeps Knox Plus for comped users
// if a paid subscription of theirs ends, and revoking never removes Knox Plus
// that someone is actually paying for.
//
// Same lock as /api/admin-stats: the ADMIN_UID account with a verified email.

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { ADMIN_GIFTS, FLAME_GIFTS, createGiftCodes, formatCode } from "./_gifts.js";
import { MEGA_PLAN, PLUS_PLAN } from "./_plans.js";
import { privateGate, privateAdmin, isCronCall, checkLive } from "./_private.js";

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

const PAID_PLANS = ["super", "max", "plus"];
const LIVE_SUBSCRIPTION = ["active", "trialing", "past_due"];
const hasLiveSubscription = d => !!d.stripeSubscription && LIVE_SUBSCRIPTION.includes(d.planStatus);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (await privateGate(req, res)) return;
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  // The daily check for anything that went live without the Publish button (api/_private.js).
  if (isCronCall(req)) {
    try { return await checkLive(req, res, { db }); }
    catch (err) { console.error("Publish history check:", err?.status, err?.message); return res.status(500).json({ error: "Could not check what went live." }); }
  }

  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return res.status(401).json({ error: "Unauthorized" });
  let decoded;
  try { decoded = await adminAuth.verifyIdToken(authHeader.slice(7)); }
  catch { return res.status(401).json({ error: "Unauthorized" }); }

  const ADMIN_UID = (process.env.ADMIN_UID || "").trim();
  if (!ADMIN_UID) return res.status(503).json({ error: "Admin access is not configured." });
  if (decoded.uid !== ADMIN_UID || decoded.email_verified !== true) {
    return res.status(403).json({ error: "Forbidden" });
  }

  // Private version: who can see it, what's waiting, Publish, publish history.
  if (req.query?.route === "private") {
    try { return await privateAdmin(req, res, { db, auth: adminAuth, adminUid: decoded.uid }); }
    catch (err) { console.error("Private version admin error:", err); return res.status(500).json({ error: "Something went wrong. Please try again." }); }
  }

  try {
    if (req.method === "GET") return res.status(200).json({ comped: await listComped() });

    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (body.action === "grant") return await grant(res, body, decoded.uid);
    if (body.action === "revoke") return await revoke(res, body);
    if (body.action === "gift-codes") {
      const g = Object.hasOwn(ADMIN_GIFTS, body.gift) ? ADMIN_GIFTS[body.gift] : null;
      const count = Math.floor(Number(body.count) || 1);
      if (!g || count < 1 || count > 50) return res.status(400).json({ error: "Choose 3 days, 7 days, 1, 3 or 12 months and 1–50 codes." });
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
      const maxUses = Math.floor(Number(body.uses) || 1);
      if (maxUses < 1 || maxUses > 100000) return res.status(400).json({ error: "Each code can be used by 1 to 100,000 people." });
      const codes = await createGiftCodes(db, { days: g.days, tier: g.tier, maxUses, uses: 0, count, source: "admin", gift: body.gift, note, createdBy: decoded.uid });
      return res.status(200).json({ codes: codes.map(formatCode), label: `${g.name} · ${g.label}` + (maxUses > 1 ? ` · up to ${maxUses.toLocaleString("en-US")} people each` : "") });
    }
    if (body.action === "flame-codes") {
      const f = Object.hasOwn(FLAME_GIFTS, body.flame) ? FLAME_GIFTS[body.flame] : null;
      const count = Math.floor(Number(body.count) || 1);
      if (!f || count < 1 || count > 50) return res.status(400).json({ error: "Choose the Slime or Galaxy Flame and 1–50 codes." });
      const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
      // How many different people can use each code (1 = a normal one-time code).
      const maxUses = Math.floor(Number(body.uses) || 1);
      if (maxUses < 1 || maxUses > 100000) return res.status(400).json({ error: "Each code can be used by 1 to 100,000 people." });
      const codes = await createGiftCodes(db, { days: 0, flame: body.flame, maxUses, uses: 0, count, source: "admin", gift: "flame-" + body.flame, note, createdBy: decoded.uid });
      return res.status(200).json({ codes: codes.map(formatCode), label: maxUses > 1 ? `${f.name} · up to ${maxUses.toLocaleString("en-US")} people each` : f.name });
    }
    return res.status(400).json({ error: "Unknown action." });
  } catch (err) {
    console.error("Admin comp error:", err);
    return res.status(500).json({ error: "Could not update Comped Knox Plus. Please try again." });
  }
}

async function listComped() {
  const snap = await db.collection("users").where("comped", "==", true).get();
  const rows = snap.docs.map(d => ({ uid: d.id, ...d.data() }));
  // Emails and names live in Firebase Auth, not the user doc.
  const accounts = new Map();
  for (let i = 0; i < rows.length; i += 100) {
    const batch = await adminAuth.getUsers(rows.slice(i, i + 100).map(r => ({ uid: r.uid })));
    batch.users.forEach(u => accounts.set(u.uid, u));
  }
  return rows
    .map(r => ({
      uid: r.uid,
      email: accounts.get(r.uid)?.email || null,
      name: accounts.get(r.uid)?.displayName || null,
      compedAt: r.compedAt || null,
      note: r.compedNote || "",
      tier: r.compedTier === "mega" ? "mega" : "plus",
      ambassador: r.ambassador === true,
      alsoPaying: hasLiveSubscription(r),
    }))
    .sort((a, b) => String(b.compedAt || "").localeCompare(String(a.compedAt || "")));
}

async function grant(res, body, adminUid) {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const note  = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
  // 'plus' | 'mega' | 'ambassador' (Knox Ambassadors get Mega Knox).
  const kind  = ["plus", "mega", "ambassador"].includes(body.tier) ? body.tier : "plus";
  const tier  = kind === "plus" ? "plus" : "mega";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  let account;
  try { account = await adminAuth.getUserByEmail(email); }
  catch (err) {
    if (err.code === "auth/user-not-found") {
      return res.status(404).json({ error: "No Knox account uses that email yet. They need to sign up first." });
    }
    throw err;
  }

  const ref = db.collection("users").doc(account.uid);
  const already = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const d = snap.exists ? snap.data() : {};
    if (d.comped === true && (d.compedTier || "plus") === tier && (d.ambassador === true) === (kind === "ambassador")) return true;
    const paying = hasLiveSubscription(d);
    tx.set(ref, {
      comped: true,
      compedTier: tier,
      ambassador: kind === "ambassador",
      compedAt: d.comped === true ? d.compedAt || new Date().toISOString() : new Date().toISOString(),
      compedBy: adminUid,
      compedNote: note || d.compedNote || "",
      // Someone who pays keeps their subscription's plan value; compedTier
      // still makes a Mega comp count as Mega (api/_plans.js).
      plan: PAID_PLANS.includes(d.plan) && paying ? d.plan : (tier === "mega" ? MEGA_PLAN : PLUS_PLAN),
      planStatus: paying ? d.planStatus : "comped",
    }, { merge: true });
    return false;
  });
  console.log(`✓ Comped ${kind} ${already ? "already active" : "granted"}: uid=${account.uid}`);
  return res.status(200).json({ ok: true, already, uid: account.uid, email: account.email });
}

async function revoke(res, body) {
  const uid = typeof body.uid === "string" ? body.uid.trim() : "";
  if (!uid || uid.length > 128) return res.status(400).json({ error: "Missing user." });

  const ref = db.collection("users").doc(uid);
  const result = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().comped !== true) return "not-comped";
    const d = snap.data();
    const update = { comped: false, compedTier: null, ambassador: false, compedRevokedAt: new Date().toISOString() };
    // Someone who also pays keeps the Knox Plus they're paying for.
    if (!hasLiveSubscription(d)) Object.assign(update, { plan: "free", planStatus: "none" });
    tx.set(ref, update, { merge: true });
    return hasLiveSubscription(d) ? "kept-paid" : "revoked";
  });
  if (result === "not-comped") return res.status(404).json({ error: "That user doesn't have Comped Knox Plus." });
  console.log(`✓ Comped Knox Plus removed: uid=${uid} (${result})`);
  return res.status(200).json({ ok: true, result });
}
