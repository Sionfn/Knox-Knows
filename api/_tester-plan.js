// api/_tester-plan.js — "Pick your plan" for testers.
// Served by api/me.js (?route=tester-plan) to stay within Vercel's function
// limit; files starting with "_" aren't deployed as functions of their own.
//
// Preview (knoxknowspreview.vercel.app, the separate test Firebase project):
// every signed-in tester really switches their test account between Free,
// Knox Plus and Mega Knox, so the server's limits match what they're testing.
//
// Private version (https://next.knoxknowsapp.com, real accounts): the owner and
// the people on its list try a plan there with `privateTestPlan`, which only the
// private version reads (tierOf in api/_plans.js). Their real plan, comps, gift
// time and billing aren't touched, and the live site never reads it. api/me.js
// runs privateGate first, so only the owner and the list get this far.
//
// On the live site it reports { available: false } and refuses to change anything.
//
//   GET  → { available, private }
//   POST { tier: 'free' | 'plus' | 'mega' } → { tier, real, trying }
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { MEGA_PLAN, PLUS_PLAN, TEST_TIERS, tierOf } from "./_plans.js";
import { isPrivateBuild } from "./_private-flag.js";

const TEST_PROJECT = "knox-knows-private-test";
export const testerPlansAvailable = () =>
  process.env.VERCEL_ENV === "preview" && process.env.FIREBASE_PROJECT_ID === TEST_PROJECT;

export default async function testerPlan(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const onPrivate = isPrivateBuild();
  if (req.method === "GET") return res.status(200).json({ available: testerPlansAvailable() || onPrivate, private: onPrivate });
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!testerPlansAvailable() && !onPrivate) return res.status(403).json({ error: "Plan switching is only for the preview site." });

  const auth = req.headers.authorization || "";
  if (!auth.startsWith("Bearer ")) return res.status(401).json({ error: "Sign in first." });
  let uid;
  try { uid = (await getAuth().verifyIdToken(auth.slice(7))).uid; }
  catch { return res.status(401).json({ error: "Please sign in again." }); }

  const tier = req.body?.tier;
  if (!TEST_TIERS.includes(tier)) return res.status(400).json({ error: "Pick Free, Plus or Mega." });
  const ref = getFirestore().collection("users").doc(uid);

  if (onPrivate) {
    // Picking your real plan goes back to it; anything else is tried on this site only.
    const snap = await ref.get();
    const real = tierOf({ ...(snap.exists ? snap.data() : {}), privateTestPlan: null });
    await ref.set({ privateTestPlan: tier === real ? FieldValue.delete() : tier }, { merge: true });
    return res.status(200).json({ tier, real, trying: tier !== real });
  }

  // Preview: set the plan itself and clear anything else that grants one (comps,
  // gift or Flame Fest time), so the test account is exactly the plan picked.
  await ref.set({
    plan: tier === "mega" ? MEGA_PLAN : tier === "plus" ? PLUS_PLAN : "free",
    comped: false,
    compedTier: FieldValue.delete(),
    plusUntil: FieldValue.delete(),
    megaUntil: FieldValue.delete(),
    testerPlan: tier,
  }, { merge: true });
  return res.status(200).json({ tier });
}
