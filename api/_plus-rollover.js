import Stripe from "stripe";
import { applePlusLegacyEnd, applePlusUntil, plusCreditsOn, PLUS_CREDITS_START, stripePlusPeriodPending } from "./_plans.js";

export async function resolvePlusRollover(db, userRef, user, now) {
  if (!plusCreditsOn(now)) return user;

  // An older server may have saved the signed periods without projecting the
  // cutoff onto the user record yet. Use the verified period data when present.
  if (applePlusUntil(user) > now && user.applePlusLegacyUntil == null) {
    try {
      const chains = (await db.collection("appleEntitlements").doc(userRef.id).get()).data()?.chains;
      if (Object.keys(chains || {}).length) user = { ...user, applePlusLegacyUntil: applePlusLegacyEnd(chains) };
    } catch (error) {
      console.warn("App Store Plus period unavailable:", error.message);
    }
  }

  if (!stripePlusPeriodPending(user) || !process.env.STRIPE_SECRET_KEY) return user;
  try {
    const subscriptionId = user.stripeSubscription;
    const sub = await new Stripe(process.env.STRIPE_SECRET_KEY).subscriptions.retrieve(subscriptionId);
    const item = sub.items?.data?.[0];
    const start = Number(item?.current_period_start ?? sub.current_period_start) * 1000;
    const end = Number(item?.current_period_end ?? sub.current_period_end) * 1000;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0 || end <= start) return user;
    const started = Number(sub.start_date) * 1000;
    const period = { subscriptionId, until: start < PLUS_CREDITS_START && !(started >= PLUS_CREDITS_START) ? end : 0 };
    const saved = await db.runTransaction(async tx => {
      const fresh = (await tx.get(userRef)).data();
      if (fresh?.stripeSubscription !== subscriptionId) return null;
      if (!stripePlusPeriodPending(fresh)) return fresh.plusStripeLegacy;
      tx.set(userRef, { plusStripeLegacy: period }, { merge: true });
      return period;
    });
    if (saved) user = { ...user, plusStripeLegacy: saved };
  } catch (error) {
    console.warn("Stripe Plus period unavailable:", error.message);
  }
  return user;
}
