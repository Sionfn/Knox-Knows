// /api/webhook.js — Knox Knows
// Listens for Stripe events and saves the user's plan to Firestore.
// Also sends transactional emails (purchase confirmation, refund/cancellation)
// via Resend, using the same minimal house style as the welcome email so
// all Knox emails look consistent and land in the Primary inbox.

import Stripe from "stripe";
import crypto from 'crypto';
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { GIFTS, newGiftCode, formatCode, giftEmail } from "./_gifts.js";
import { MEGA_PLAN, PLUS_PLAN, compedPlan, megaPrices, familyPrices, isFamilyPrice } from "./_plans.js";
import { syncFamily, familyUntilOf } from "./_family.js";
import { privateGate } from './_private.js';
import { barOn } from './_bar.js';

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId:   process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey:  process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
}

const db     = getFirestore();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// Map Stripe price IDs → plan names.
//
// IMPORTANT: After each price reset, we keep ALL old price IDs in this map
// alongside the new ones. Why? Stripe protects existing subscribers — they
// stay on the price they originally signed up for. The webhook will keep
// receiving events for those old prices for as long as those customers stay
// subscribed, and every entry here must resolve to a valid plan name.
// Deleting an old entry = existing customers losing access on their next
// billing cycle. Never remove, only add.
const PRICE_TO_PLAN = {
  // OLDEST prices (early 2026 — grandfathered)
  "price_1TTqUyCqlxC7aoKR0C9AM3sX": "super",  // Super Monthly $9.99 (old)
  "price_1TTqW6CqlxC7aoKR8nzCDAF3": "super",  // Super Yearly $79.99 (old)
  "price_1TTqWZCqlxC7aoKRESZls3vU": "max",    // Max Monthly $19.99 (old)
  "price_1TTqXnCqlxC7aoKRsOSwHFBy": "max",    // Max Yearly $149.99 (old)
  // MID prices (mid-2026 — grandfathered)
  "price_1Tb16gCqlxC7aoKRxPv4z4BP": "super",  // Super Monthly $7.99
  "price_1Tb17FCqlxC7aoKRIE0BZaWg": "super",  // Super Yearly $59.99
  "price_1Tb17fCqlxC7aoKRgQ3uxxlK": "max",    // Max Monthly $14.99
  "price_1Tb17zCqlxC7aoKRNOYaO73B": "max",    // Max Yearly $119.99
  // CURRENT prices (Sept 2026 reset — one plan: Knox Plus)
  "price_1UBcoACqlxC7aoKRR3DFKNhJ": "super",  // Knox Plus Monthly $9.99
  "price_1UBcpYCqlxC7aoKR7FUFZ0e2": "super",  // Knox Plus Yearly  $79.99
};
// Mega Knox's current prices (env vars, made in the Stripe dashboard).
for (const id of Object.values(megaPrices())) if (id) PRICE_TO_PLAN[id] = MEGA_PLAN;
// The Family plan is Knox Plus for the payer (plus family: true) and their members.
for (const id of Object.values(familyPrices())) if (id) PRICE_TO_PLAN[id] = PLUS_PLAN;

export const config = { api: { bodyParser: false } };

async function getRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end",  () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

// Human-readable plan details used in emails. Both legacy Stripe plan values
// ('super' and 'max') map to the same Knox Plus display since we consolidated
// into one paid tier — existing subscribers keep their old price IDs but
// see the unified brand name in every email going forward.
const PLAN_NAMES = {
  super: { name: "Knox Plus", get perks() { return barOn() ? "a study bar 5 times the size of Free's, up to 2 photos per message, bigger flashcard decks and faster support" : "unlimited typed questions, 50 photo and file credits a day (saving up to 200), and faster support"; } },
  family: { name: "Knox Family plan", perks: "Knox Plus for you and up to 3 more students. Invite them from Account & Plan on knoxknowsapp.com" },
  max:   { name: "Mega Knox", perks: "unlimited questions, the biggest flashcard decks you can customize, early access to new features, the highest limits everywhere, and a direct line to me on Discord" },
};

// ── Shared email shell ──────────────────────────────────────────────────────
// Identical wrapper used by every Knox email (welcome, purchase, refund) so
// they all look the same. `bodyHtml` is the inner content (a series of <p>s).
function knoxEmailShell(bodyHtml) {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;font-size:16px;line-height:1.65;">
  <div style="max-width:560px;margin:0 auto;padding:32px 24px;">
    <div style="text-align:center;margin-bottom:28px;">
      <img src="https://knoxknowsapp.com/knox-logo-square.jpg" alt="Knox Knows" width="48" height="48" style="border-radius:12px;display:inline-block;">
    </div>
    ${bodyHtml}
    <p style="margin:28px 0 0;color:#9CA3AF;font-size:12px;line-height:1.6;border-top:1px solid #E5E7EB;padding-top:18px;">
      You're receiving this because you have a Knox Knows account.<br>
      <a href="https://knoxknowsapp.com" style="color:#9CA3AF;">knoxknowsapp.com</a> &middot;
      <a href="https://knoxknowsapp.com/privacy.html" style="color:#9CA3AF;">Privacy</a> &middot;
      <a href="https://knoxknowsapp.com/terms.html" style="color:#9CA3AF;">Terms</a>
    </p>
  </div>
</body>
</html>`;
}

// Generic email sender (Resend) — used for both purchase and refund emails.
// Switched from SendGrid to Resend: SendGrid's post-trial "free" plan sends 0
// emails, while Resend is free for 3,000/month. Same from/reply-to identity.
async function sendEmail(email, subject, textBody, htmlBody, label) {
  // Build a durable outbox payload; enqueue atomically with the billing write.
  return { from: `Sion at Knox Knows <${process.env.EMAIL_FROM || 'support@knoxknowsapp.com'}>`,
    to: email ? [email] : [], reply_to: 'support@knoxknowsapp.com', subject, html: htmlBody, text: textBody };
}

async function deliverNotification(claim, eventId) {
  const snap = await claim.ref.get();
  const data = snap.exists ? snap.data() : {};
  if (!data.notification || data.notificationSent) return;
  if (!data.notification.to?.[0]) {
    const email = await resolveEmail({ customer: data.notificationCustomer });
    if (!email) throw new Error('Billing notification recipient unavailable; retry required');
    data.notification.to = [email];
    await claim.ref.set({ notification: data.notification }, { merge: true });
  }
  if (!process.env.RESEND_API_KEY) throw new Error('RESEND_API_KEY missing; notification remains pending');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': `knox-billing-${eventId}` },
    body: JSON.stringify(data.notification),
  });
  if (!r.ok) throw new Error(`Billing notification failed (${r.status || 'provider error'})`);
  await claim.ref.set({ notificationSent: true, notificationSentAt: new Date().toISOString() }, { merge: true });
}

// ── Purchase confirmation email ─────────────────────────────────────────────
async function sendPurchaseEmail(email, plan) {
  const p = PLAN_NAMES[plan];
  if (!p) return;

  const textBody = `Hey,

Your ${p.name} subscription is active — thanks for upgrading.

Starting now you've got ${p.perks}.

Keep using Knox at https://knoxknowsapp.com. To manage or cancel your subscription anytime, open the account menu in the top-right of the site and choose Manage Billing.

If anything looks off, just reply to this email — it comes straight to me.

— Sion
Knox Knows`;

  const htmlBody = knoxEmailShell(`
    <p style="margin:0 0 16px;">Hey,</p>
    <p style="margin:0 0 16px;">Your <strong>${p.name}</strong> subscription is active — thanks for upgrading.</p>
    <p style="margin:0 0 16px;">Starting now you've got ${p.perks}.</p>
    <p style="margin:0 0 16px;">Keep using Knox at <a href="https://knoxknowsapp.com" style="color:#FF6B00;font-weight:600;">knoxknowsapp.com</a>. To manage or cancel your subscription anytime, open the account menu in the top-right of the site and choose <strong>Manage Billing</strong>.</p>
    <p style="margin:0 0 16px;">If anything looks off, just reply to this email — it comes straight to me.</p>
    <p style="margin:0 0 2px;">— Sion</p>
    <p style="margin:0;color:#6B7280;font-size:14px;">Knox Knows</p>
  `);

  return sendEmail(email, `Your ${p.name} subscription is active`, textBody, htmlBody, "Purchase");
}

// What Free gives you, for the goodbye emails: the study bar from Jan 1.
const freeLine = () => barOn() ? "its study bar, which fills back up 5 hours after you start" : "20 credits a day (save up to 100)";

// ── Refund / cancellation email ─────────────────────────────────────────────
// Sent when a subscription ends (cancelled by the user, or refunded). Tone is
// warm and no-hard-feelings — we want them to feel fine about coming back.
async function sendRefundEmail(email, plan) {
  const p = PLAN_NAMES[plan] || { name: "your plan" };

  const textBody = `Hey,

Your ${p.name} subscription has been cancelled and you won't be charged again.

Your account is still here — you're back on the free plan with ${freeLine()}, so you can keep using Knox anytime.

If this was a mistake, or there was something about Knox that didn't work for you, just reply to this email and let me know. I read every message personally, and I'd genuinely like to hear what happened.

Thanks for giving Knox Knows a try.

— Sion
Knox Knows`;

  const htmlBody = knoxEmailShell(`
    <p style="margin:0 0 16px;">Hey,</p>
    <p style="margin:0 0 16px;">Your <strong>${p.name}</strong> subscription has been cancelled and you won't be charged again.</p>
    <p style="margin:0 0 16px;">Your account is still here — you're back on the free plan with ${freeLine()}, so you can keep using Knox anytime.</p>
    <p style="margin:0 0 16px;">If this was a mistake, or there was something about Knox that didn't work for you, just reply to this email and let me know. I read every message personally, and I'd genuinely like to hear what happened.</p>
    <p style="margin:0 0 16px;">Thanks for giving Knox Knows a try.</p>
    <p style="margin:0 0 2px;">— Sion</p>
    <p style="margin:0;color:#6B7280;font-size:14px;">Knox Knows</p>
  `);

  return sendEmail(email, `Your ${p.name} subscription has been cancelled`, textBody, htmlBody, "Refund");
}

// ── Cancellation confirmed (scheduled) email ────────────────────────────────
// Cancelling in the billing portal usually doesn't end the subscription right
// away: Stripe marks it to cancel at the end of the trial/billing period, so
// `customer.subscription.deleted` (and its email) only arrives on that later
// date. Without this, someone who cancels hears nothing until then.
function formatEndDate(unixSeconds) {
  if (!unixSeconds) return null;
  return new Date(unixSeconds * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}
async function sendCancelScheduledEmail(email, plan, { trial, endsAt }) {
  const p = PLAN_NAMES[plan] || { name: "Knox Plus" };
  const end = formatEndDate(endsAt);
  const what = trial ? `free trial of ${p.name}` : `${p.name} subscription`;
  const charge = trial ? "You won't be charged." : "You won't be charged again.";
  const keep = end ? `You can keep using ${p.name} until ${end}. After that` : "When it ends";

  const textBody = `Hey,

You've cancelled your ${what}. ${charge}

${keep}, you'll be back on the free plan with ${freeLine()}, so you can keep using Knox anytime.

Changed your mind? Open the account menu on knoxknowsapp.com and choose Manage Billing to keep your plan.

If something about Knox didn't work for you, just reply to this email — I read every message personally.

— Sion
Knox Knows`;

  const htmlBody = knoxEmailShell(`
    <p style="margin:0 0 16px;">Hey,</p>
    <p style="margin:0 0 16px;">You've cancelled your <strong>${what}</strong>. ${charge}</p>
    <p style="margin:0 0 16px;">${keep}, you'll be back on the free plan with ${freeLine()}, so you can keep using Knox anytime.</p>
    <p style="margin:0 0 16px;">Changed your mind? Open the account menu on <a href="https://knoxknowsapp.com" style="color:#FF6B00;font-weight:600;">knoxknowsapp.com</a> and choose <strong>Manage Billing</strong> to keep your plan.</p>
    <p style="margin:0 0 16px;">If something about Knox didn't work for you, just reply to this email — I read every message personally.</p>
    <p style="margin:0 0 2px;">— Sion</p>
    <p style="margin:0;color:#6B7280;font-size:14px;">Knox Knows</p>
  `);

  const subject = trial ? `Your ${p.name} trial is cancelled` : `Your ${p.name} subscription is cancelled`;
  return sendEmail(email, subject, textBody, htmlBody, "Cancel scheduled");
}
const isCancelScheduled = s => !!s && (s.cancel_at_period_end === true || !!s.cancel_at);

// ── Idempotency check ──────────────────────────────────────────────────────
// Stripe occasionally retries webhooks. Without idempotency we'd send
// duplicate emails and run duplicate Firestore writes. Returns true if we've
// already processed this event ID, false otherwise (and marks it as seen).
async function claimEvent(eventId) {
  const ref = db.collection("webhookEvents").doc(eventId);
  const claimId = crypto.randomUUID();
  const state = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (snap.exists && snap.data().status === 'done') return 'done';
    if (snap.exists && snap.data().status === 'processing' && Date.now() - snap.data().claimedAt < 120000) return 'processing';
    tx.set(ref, { status: 'processing', claimedAt: Date.now(), claimId }, { merge: true });
    return 'claimed';
  });
  return { state, ref, claimId };
}

async function finishEvent(claim, success) {
  await db.runTransaction(async tx => {
    const snap = await tx.get(claim.ref);
    if (!snap.exists || snap.data().claimId !== claim.claimId) return;
    if (success) tx.set(claim.ref, { status: 'done', processedAt: new Date().toISOString() }, { merge: true });
    else tx.set(claim.ref, { status: 'failed', failedAt: new Date().toISOString() }, { merge: true });
  });
}

// Newer Stripe API versions (2025-03-31 "basil" onward, including this
// account's "dahlia") moved an invoice's subscription id from
// `invoice.subscription` to `invoice.parent.subscription_details.subscription`.
// Read both so renewal / failed-payment events work on any API version.
function invoiceSubscriptionId(invoice) {
  const sub = invoice?.subscription ?? invoice?.parent?.subscription_details?.subscription;
  return typeof sub === 'string' ? sub : sub?.id || null;
}

async function currentSubscription(subscription) {
  return stripe.subscriptions.retrieve(subscription.id);
}

async function applyActiveSubscription(uid, subscription, options = {}) {
  const plan = PRICE_TO_PLAN[subscription.items?.data?.[0]?.price?.id];
  if (!plan || !['active', 'trialing'].includes(subscription.status)) return false;
  const ref = db.collection('users').doc(uid);
  const family = isFamilyPrice(subscription.items?.data?.[0]?.price?.id);
  const applied = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const existing = snap.exists ? snap.data() : {};
    // A delayed checkout event must never replace a different subscription.
    // Its deletion event will clear the old ID before a replacement is applied.
    if (existing.stripeSubscription && existing.stripeSubscription !== subscription.id) return false;
    if (existing.stripeCustomerId && existing.stripeCustomerId !== subscription.customer) return false;
    // Once a subscription has been cancelled, a stale/out-of-order active
    // event for THAT SAME subscription id must not resurrect it. Without
    // this guard, `subscription.deleted` clears stripeSubscription to null,
    // then a straggler `subscription.updated` or `invoice.payment_succeeded`
    // passes the null-short-circuited guard above and writes planStatus:
    // 'active' again — silently re-granting Knox Plus after cancellation.
    // Only a fresh checkout (options.checkout) is allowed to re-activate,
    // and only after the subscription id has been cleared.
    if (!options.checkout && existing.planStatus === 'cancelled' && !existing.stripeSubscription) return false;
    tx.set(ref, {
      plan, planStatus: subscription.status, family,
      stripeCustomerId: subscription.customer,
      stripeSubscription: subscription.id,
      ...(options.checkout ? { planActivatedAt: new Date().toISOString() } : { planRenewedAt: new Date().toISOString() }),
    }, { merge: true });
    if (options.notification) tx.set(options.eventRef, { notification: options.notification, notificationCustomer: subscription.customer }, { merge: true });
    return true;
  });
  // Family plan: members' access follows this subscription (0 once it's no longer Family).
  if (applied) await syncFamily(db, uid, family ? familyUntilOf(subscription) : 0).catch(err => console.error('Family sync failed:', uid, err.message));
  return applied;
}

// True when this trial's card already started a trial on a different account.
// Otherwise records the card (by Stripe's card fingerprint, never the number).
async function repeatTrialCard(uid, subscription) {
  let fingerprint = null;
  try {
    const sub = await stripe.subscriptions.retrieve(subscription.id, { expand: ['default_payment_method'] });
    fingerprint = sub.default_payment_method?.card?.fingerprint || null;
  } catch (e) { console.error('Trial card lookup failed:', e.message); }
  if (!fingerprint) return false; // no card to compare (e.g. Link): allow
  const ref = db.collection('trialCards').doc(fingerprint);
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (snap.exists && snap.data().uid !== uid) return true;
    if (!snap.exists) tx.set(ref, { uid, subscriptionId: subscription.id, at: new Date().toISOString() });
    return false;
  });
}

// Resolve uid from a subscription object — checks metadata first, then
// looks up the customer's metadata.
async function resolveUid(subscription) {
  if (subscription.metadata?.uid) return subscription.metadata.uid;
  try {
    const customer = await stripe.customers.retrieve(subscription.customer);
    if (customer.metadata?.uid) return customer.metadata.uid;
  } catch (e) { /* fall through */ }
  return null;
}

// Resolve the customer's email address from a subscription's customer ID.
async function resolveEmail(subscription) {
  try {
    const customer = await stripe.customers.retrieve(subscription.customer);
    return customer.email || null;
  } catch (e) {
    return null;
  }
}

export default async function handler(req, res) {
  if (await privateGate(req, res)) return; // the private version: only its list gets in (api/_private.js)
  if (req.method !== "POST") return res.status(405).end();
  if (process.env.VERCEL_ENV === 'preview') return res.status(403).end();

  const sig     = req.headers["stripe-signature"];
  const rawBody = await getRawBody(req);
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      rawBody,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error("Webhook signature failed:", err.message);
    return res.status(400).json({ error: `Webhook error: ${err.message}` });
  }

  // ── Idempotency: skip events we've already handled ──────────────────────
  let claim;
  try { claim = await claimEvent(event.id); }
  catch (err) { console.error('Webhook claim failed:', err); return res.status(500).json({ error: 'Could not process webhook' }); }
  if (claim.state === 'done') {
    console.log(`Skipping duplicate event: ${event.id}`);
    return res.status(200).json({ received: true, duplicate: true });
  }
  if (claim.state === 'processing') return res.status(503).json({ error: 'Event is being processed' });

  // ── Handle events ─────────────────────────────────────────────────────────
  try {
    const saved = await claim.ref.get();
    // A failed notification retries delivery only, never an old billing change.
    if (saved.data()?.notification) {
      await deliverNotification(claim, event.id);
      await finishEvent(claim, true);
      return res.status(200).json({ received: true });
    }
    switch (event.type) {

      // Payment succeeded — activate plan
      // A gift paid with a slower method (e.g. a bank debit) finishes later.
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object;
        if (session.metadata?.kind === "gift") await fulfillGift(session, claim);
        break;
      }
      case "checkout.session.completed": {
        const session       = event.data.object;
        const uid           = session.metadata?.uid;
        const verifiedEmail = session.metadata?.email || session.customer_email;
        if (session.metadata?.kind === "gift") { await fulfillGift(session, claim); break; }
        if (!uid) break;

        // Get the price ID from the subscription
        if (!session.subscription) break;
        const subscription = await stripe.subscriptions.retrieve(session.subscription);
        // One free trial per card: a card that already started a trial on
        // another account gets this new subscription cancelled (never charged).
        if (subscription.status === 'trialing' && await repeatTrialCard(uid, subscription)) {
          await stripe.subscriptions.cancel(subscription.id, {}, { idempotencyKey: `knox-repeat-trial-${subscription.id}` });
          await db.collection('users').doc(uid).set({ trialDenied: new Date().toISOString() }, { merge: true });
          console.log(`✗ Repeat trial cancelled: uid=${uid} sub=${subscription.id}`);
          break;
        }
        const purchasePlan = PRICE_TO_PLAN[subscription.items.data[0]?.price?.id];
        const notification = ['active', 'trialing'].includes(subscription.status) && purchasePlan
          ? await sendPurchaseEmail(verifiedEmail || await resolveEmail(subscription), isFamilyPrice(subscription.items.data[0]?.price?.id) ? 'family' : purchasePlan) : null;
        const activated = await applyActiveSubscription(uid, subscription, { checkout: true, notification, eventRef: claim.ref });
        if (!activated) {
          if (['active', 'trialing'].includes(subscription.status)) {
            await db.collection('billingReview').doc(session.id || event.id).set({
              uid, subscriptionId: subscription.id, customerId: subscription.customer,
              eventId: event.id, reason: 'Checkout subscription could not be reconciled',
              createdAt: new Date().toISOString(), resolved: false,
            }, { merge: true });
            console.error('BILLING_REVIEW_REQUIRED', event.id, subscription.id);
          }
          break;
        }
        const plan = PRICE_TO_PLAN[subscription.items.data[0]?.price?.id];

        console.log(`✓ Plan activated: uid=${uid} plan=${plan}`);
        // Send purchase confirmation email
        break;
      }

      // Subscription renewed — keep plan active
      case "invoice.payment_succeeded": {
        const invoice = event.data.object;
        if (invoice.billing_reason === "subscription_create") break; // already handled above

        const subscriptionId = invoiceSubscriptionId(invoice);
        if (!subscriptionId) break;
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const uid          = await resolveUid(subscription);
        if (uid && await applyActiveSubscription(uid, subscription)) {
          const plan = PRICE_TO_PLAN[subscription.items.data[0]?.price?.id];
          console.log(`✓ Plan renewed: uid=${uid} plan=${plan}`);
        }
        break;
      }

      // Plan changed via customer portal (Super → Max, monthly → yearly, etc.)
      case "customer.subscription.updated": {
        const subscription = await currentSubscription(event.data.object);
        const uid          = await resolveUid(subscription);
        if (uid && ['unpaid', 'paused', 'incomplete', 'incomplete_expired', 'canceled'].includes(subscription.status)) {
          // These states confer no paid access. past_due intentionally retains
          // the existing retry grace period; active/trialing restore access.
          const ref = db.collection('users').doc(uid);
          const paused = await db.runTransaction(async tx => {
            const snap = await tx.get(ref);
            if (!snap.exists || snap.data().stripeSubscription !== subscription.id) return false;
            // Comped users keep their free Knox Plus when a paid subscription stops.
            const comped = snap.data().comped === true;
            tx.set(ref, comped ? { plan: compedPlan(snap.data()), planStatus: 'comped' } : { plan: 'free', planStatus: subscription.status }, { merge: true });
            return true;
          });
          if (paused) {
            console.log(`⚠ Subscription ${subscription.status}: uid=${uid} — paid access removed`);
            await ref.set({ family: false }, { merge: true });
            await syncFamily(db, uid, 0).catch(err => console.error('Family end failed:', uid, err.message));
          }
          break;
        }
        if (uid && await applyActiveSubscription(uid, subscription)) {
          const plan = PRICE_TO_PLAN[subscription.items.data[0]?.price?.id];
          console.log(`✓ Plan updated: uid=${uid} plan=${plan} status=${subscription.status}`);

          // Cancellation just scheduled (or undone) in the billing portal.
          // Compare against this event's previous values so ordinary renewals
          // and plan changes never trigger it, and only email if it's still
          // scheduled now (they may have undone it a moment later).
          const prev = event.data.previous_attributes || {};
          const changed = 'cancel_at_period_end' in prev || 'cancel_at' in prev;
          const wasScheduled = isCancelScheduled({ ...event.data.object, ...prev });
          const ref = db.collection('users').doc(uid);
          if (changed && !wasScheduled && isCancelScheduled(subscription)) {
            const notification = await sendCancelScheduledEmail(await resolveEmail(subscription), plan, {
              trial: subscription.status === 'trialing',
              endsAt: subscription.cancel_at || subscription.trial_end || subscription.items?.data?.[0]?.current_period_end || subscription.current_period_end,
            });
            // One confirmation per subscription, even if Stripe retries.
            await db.runTransaction(async tx => {
              const snap = await tx.get(ref);
              if (snap.exists && snap.data().cancelNoticeFor === subscription.id) return false;
              tx.set(ref, { cancelNoticeFor: subscription.id, cancelScheduledAt: new Date().toISOString() }, { merge: true });
              tx.set(claim.ref, { notification, notificationCustomer: subscription.customer }, { merge: true });
              return true;
            });
          } else if (changed && wasScheduled && !isCancelScheduled(subscription)) {
            // They kept their plan — a future cancellation should email again.
            await ref.set({ cancelNoticeFor: null }, { merge: true });
            console.log(`✓ Cancellation undone: uid=${uid}`);
          }
        }
        break;
      }

      // Subscription cancelled — downgrade to free + send cancellation email.
      // Only fires when the subscription is actually gone (after retry period).
      case "customer.subscription.deleted": {
        const subscription = event.data.object;
        const uid          = await resolveUid(subscription);
        const email        = await resolveEmail(subscription);
        const priceId      = subscription.items.data[0]?.price?.id;
        const plan         = PRICE_TO_PLAN[priceId]; // the plan they had

        if (uid) {
          const ref = db.collection('users').doc(uid);
          const notification = await sendRefundEmail(email, plan);
          const cancelled = await db.runTransaction(async tx => {
            const snap = await tx.get(ref);
            if (!snap.exists || snap.data().stripeSubscription !== subscription.id) return false;
            // Comped users keep their free Knox Plus when a paid subscription ends.
            const comped = snap.data().comped === true;
            if (snap.data().cancelNoticeFor !== subscription.id) {
              tx.set(claim.ref, { notification, notificationCustomer: subscription.customer }, { merge: true });
            }
            tx.set(ref, {
              plan: comped ? compedPlan(snap.data()) : 'free',
              planStatus: comped ? 'comped' : 'cancelled',
              cancelledAt: new Date().toISOString(), stripeSubscription: null,
              cancelNoticeFor: null,
            }, { merge: true });
            // Already told them when they cancelled (with the end date)?
            return { noticed: snap.data().cancelNoticeFor === subscription.id };
          });
          if (cancelled) {
            console.log(`✓ Plan cancelled: uid=${uid}`);
            await ref.set({ family: false }, { merge: true });
            await syncFamily(db, uid, 0).catch(err => console.error('Family end failed:', uid, err.message));
            // Immediate cancels, refunds and failed payments still get this
            // email; a cancellation already confirmed earlier doesn't get a second.
          }
        }
        break;
      }

      // Explicit refund issued from the Stripe dashboard. We log this for
      // visibility but DON'T send an email here — if the refund also cancels
      // the subscription, customer.subscription.deleted fires and sends the
      // cancellation email. Emailing here too would double-send. If you ever
      // refund WITHOUT cancelling, handle that case manually.
      case "charge.refunded": {
        const charge = event.data.object;
        // A refunded gift: its code stops working (if nobody has used it yet).
        if (charge.metadata?.kind === "gift" || charge.payment_intent) {
          const cancelled = await cancelRefundedGift(charge.payment_intent?.id || charge.payment_intent);
          if (cancelled) { console.log(`✓ Gift refunded: code ${cancelled} cancelled`); break; }
        }
        console.log(`✓ Charge refunded: ${charge.id} (cancellation email handled by subscription.deleted)`);
        break;
      }

      // Payment failed — DO NOT downgrade. Stripe retries failed payments
      // for ~3 weeks. We just mark the status; access continues until
      // customer.subscription.deleted fires (after final retry fails).
      case "invoice.payment_failed": {
        const invoice = event.data.object;
        const subscriptionId = invoiceSubscriptionId(invoice);
        if (!subscriptionId) break;

        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const uid          = await resolveUid(subscription);

        if (uid) {
          const ref = db.collection('users').doc(uid);
          const updated = await db.runTransaction(async tx => {
            const snap = await tx.get(ref);
            if (!snap.exists || snap.data().stripeSubscription !== subscription.id || !['past_due', 'unpaid'].includes(subscription.status)) return false;
            tx.set(ref, { planStatus: 'past_due' }, { merge: true });
            return true;
          });
          if (!updated) break;
          console.log(`⚠ Payment failed: uid=${uid} — marked past_due, access continues`);
        }
        break;
      }

      default:
        // Ignore other events
        break;
    }
    await deliverNotification(claim, event.id);
  } catch (err) {
    console.error("Webhook handler error:", err.message);
    try { await finishEvent(claim, false); } catch (releaseError) { console.error('Webhook release failed:', releaseError); }
    return res.status(500).json({ error: "Internal error" });
  }

  try { await finishEvent(claim, true); }
  catch (err) { console.error('Webhook completion failed:', err); return res.status(500).json({ error: 'Could not finish webhook' }); }
  res.status(200).json({ received: true });
}

// ── Gift codes (one-time payments; see api/_gifts.js) ──────────────────────
// The code comes from the checkout id plus a server secret, so running this
// twice for the same payment can never make two codes.
async function fulfillGift(session, claim) {
  const g = GIFTS[session.metadata?.gift];
  if (!g || session.payment_status !== "paid") return;
  const code = newGiftCode(`${session.id}:${process.env.STRIPE_WEBHOOK_SECRET || ""}`);
  const giftRef = db.collection("giftCodes").doc(code);
  const uid = session.metadata?.uid || null;
  const email = session.metadata?.email || session.customer_details?.email || session.customer_email || null;
  const paymentIntent = session.payment_intent?.id || session.payment_intent || null;
  const created = await db.runTransaction(async tx => {
    const [gift, user] = await Promise.all([tx.get(giftRef), uid ? tx.get(db.collection("users").doc(uid)) : null]);
    if (gift.exists) return false;
    const at = new Date().toISOString();
    tx.set(giftRef, { days: g.days, tier: g.tier, gift: session.metadata.gift, source: "purchase", buyerUid: uid, buyerEmail: email,
      sessionId: session.id, paymentIntent, createdAt: at, redeemedBy: null });
    if (paymentIntent) tx.set(db.collection("giftPayments").doc(paymentIntent), { code });
    if (uid) {
      // So the buyer can always find their codes under "Redeem a code".
      const bought = Array.isArray(user?.data()?.giftsBought) ? user.data().giftsBought : [];
      tx.set(db.collection("users").doc(uid), { giftsBought: [...bought, { code: formatCode(code), label: `${g.name} · ${g.label}`, boughtAt: at }].slice(-50) }, { merge: true });
    }
    return true;
  });
  // Already made by an earlier try: still send the email if that try stopped
  // before it was queued (the code is the same every time, and a second
  // completion event for one purchase doesn't happen).
  if (!email || (!created && (await giftRef.get()).data()?.emailQueued)) return;
  const { subject, text, html } = giftEmail({ code, label: g.label, name: g.name, appUrl: (process.env.APP_URL || "https://knoxknowsapp.com").replace(/\/$/, "") });
  await claim.ref.set({ notification: await sendEmail(email, subject, text, html, "gift") }, { merge: true });
  await giftRef.set({ emailQueued: true }, { merge: true });
  console.log(`✓ Gift code created for ${uid || email}: ${g.label}`);
}

async function cancelRefundedGift(paymentIntent) {
  if (!paymentIntent) return null;
  const link = await db.collection("giftPayments").doc(paymentIntent).get();
  if (!link.exists) return null;
  const code = link.data().code;
  const giftRef = db.collection("giftCodes").doc(code);
  return db.runTransaction(async tx => {
    const gift = await tx.get(giftRef);
    if (!gift.exists) return null;
    if (gift.data().redeemedBy) {
      // Already used: leave the Knox Plus time alone, but flag it for a look.
      tx.set(db.collection("billingReview").doc("gift-" + code), { code, paymentIntent, reason: "Refunded gift was already redeemed", createdAt: new Date().toISOString(), resolved: false });
      return code;
    }
    tx.set(giftRef, { disabled: true, disabledReason: "refunded", disabledAt: new Date().toISOString() }, { merge: true });
    return code;
  });
}
