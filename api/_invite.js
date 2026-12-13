// api/_invite.js — Invite friends (January 2027).
//
// Every student has an invite link (knoxknowsapp.com/?invite=CODE). A friend
// who makes a NEW account from it (within 3 days of signing up) and then gets
// their first real answer from Knox earns:
//   • the inviter: a Rush Hour (up to 5 rewarded friends a month)
//   • the friend:  a Boost
// Rewards land once per friend account, only after a real question (so a pile
// of empty accounts earns nothing), and can be saved past the usual caps like
// board prizes (HOLD_MAX) so none are lost.
//
//   inviteCodes/{code}  { owner, createdAt }                     (server only)
//   users/{owner}       inviteCode, invites: { month, count, total }
//   users/{friend}      invitedBy, invitedAt, inviteRewarded (false → true)
// None of these fields can be written by the browser (firestore.rules).
//
// GET  /api/me?route=invite          → { code, count, max, total } (code "" until made)
// GET  /api/me?route=invite&make=1   → the same, making this student's link the first time
// POST /api/me?route=invite { code } → a new account claims a friend's invite
import { barRef, savePrize } from "./_bar.js";

export const INVITES_PER_MONTH = 5;
const NEW_ACCOUNT_MS = 3 * 864e5;
const CODE = /^[A-Za-z0-9]{8}$/;
const newCode = () => { const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"; return [...globalThis.crypto.getRandomValues(new Uint8Array(8))].map(b => a[b % a.length]).join(""); };
const monthOf = now => new Date(now - 8 * 3600e3).toISOString().slice(0, 7); // Pacific, like the weekly Boosts

// After a friend's first real answer (api/ask.js): give out the rewards, once.
export async function rewardInvite(db, friendUid, now = Date.now()) {
  const users = db.collection("users"), fref = users.doc(friendUid), month = monthOf(now);
  return db.runTransaction(async tx => {
    const f = (await tx.get(fref)).data() || {};
    if (!f.invitedBy || f.inviteRewarded !== false) return null;
    const oref = users.doc(f.invitedBy), o = (await tx.get(oref)).data() || {};
    const inv = o.invites?.month === month ? o.invites : { month, count: 0, total: Number(o.invites?.total) || 0 };
    const eligible = (Number(inv.count) || 0) < INVITES_PER_MONTH;
    const friendBar = barRef(db, friendUid), ownerBar = barRef(db, f.invitedBy);
    const [friendState, ownerState] = await Promise.all([tx.get(friendBar), eligible ? tx.get(ownerBar) : null]);
    savePrize(tx, friendBar, friendState, 1, 0, now);
    const ownerGets = eligible && savePrize(tx, ownerBar, ownerState, 0, 1, now);
    tx.set(fref, { inviteRewarded: true, inviteRewardedAt: new Date(now).toISOString() }, { merge: true });
    tx.set(oref, { invites: { month, count: (Number(inv.count) || 0) + (ownerGets ? 1 : 0), total: (Number(inv.total) || 0) + 1, awarded: (Number(o.invites?.awarded) || 0) + Number(ownerGets) } }, { merge: true });
    return { owner: f.invitedBy, ownerGets };
  });

}

export default async function invite(req, res, { db, auth }) {
  res.setHeader("Cache-Control", "no-store");
  const h = req.headers.authorization || "";
  if (!h.startsWith("Bearer ")) return res.status(401).json({ error: "Sign in first." });
  let me;
  try { me = (await auth.verifyIdToken(h.slice(7))).uid; } catch { return res.status(401).json({ error: "Please sign in again." }); }
  const users = db.collection("users"), codes = db.collection("inviteCodes"), now = Date.now();
  try {
    if (req.method === "GET") {
      const ref = users.doc(me);
      let d = (await ref.get()).data() || {};
      let code = CODE.test(d.inviteCode || "") ? d.inviteCode : "";
      if (!code && req.query?.make === "1") { // first time: make this student's link
        for (let i = 0; i < 4 && !code; i++) {
          const c = newCode();
          code = await db.runTransaction(async tx => {
            const current = (await tx.get(ref)).data()?.inviteCode;
            if (CODE.test(current || "")) return current;
            if ((await tx.get(codes.doc(c))).exists) return "";
            tx.set(codes.doc(c), { owner: me, createdAt: new Date(now).toISOString() });
            tx.set(ref, { inviteCode: c }, { merge: true });
            return c;
          });
        }
        if (!code) return res.status(503).json({ error: "Couldn't make your invite link. Try again." });
      }
      const inv = d.invites?.month === monthOf(now) ? d.invites : { count: 0, total: Number(d.invites?.total) || 0 };
      return res.status(200).json({ code, awarded: Number(d.invites?.awarded) || 0, count: Number(inv.count) || 0, max: INVITES_PER_MONTH, total: Number(inv.total) || 0 });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
    const code = String(req.body?.code || "");
    if (!CODE.test(code)) return res.status(400).json({ error: "That invite link isn't right." });
    const made = Date.parse((await auth.getUser(me)).metadata?.creationTime || "");
    if (!Number.isFinite(made)) return res.status(503).json({ error: "Couldn't confirm the account age. Try again." });
    if (now - made > NEW_ACCOUNT_MS) return res.status(409).json({ error: "Invites are for new accounts.", old: true });
    const out = await db.runTransaction(async tx => {
      const inv = await tx.get(codes.doc(code));
      if (!inv.exists) return { status: 404, error: "That invite link isn't right." };
      const owner = inv.data().owner;
      if (owner === me) return { status: 409, error: "That's your own invite link." };
      const ref = users.doc(me), d = (await tx.get(ref)).data() || {};
      if (d.invitedBy) return { status: 200, ok: true, already: true };
      tx.set(ref, { invitedBy: owner, invitedAt: new Date(now).toISOString(), inviteRewarded: false }, { merge: true });
      return { status: 200, ok: true };
    });
    return res.status(out.status).json(out.error ? { error: out.error } : { ok: true, already: !!out.already });
  } catch (err) {
    console.error("Invite failed:", err?.message);
    return res.status(503).json({ error: "That didn't go through. Please try again." });
  }
}
