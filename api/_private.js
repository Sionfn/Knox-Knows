// api/_private.js — the private version of Knox Knows, and publishing it.
//
// The private version is the next update (e.g. jan-1-update) built with the
// live site's real settings and real accounts, at https://next.knoxknowsapp.com
// (~/Library/Caches/knox-build/deploy-private.sh). Only the owner (ADMIN_UID)
// and the people on its access list (config/privateVersion) can use it:
// privateGate runs first in every API there and refuses everyone else.
//
// Admin panel (admin-comp.js, owner only):
//   GET  ?route=private → the access list, which update the private version is,
//        what's waiting to go live, its test results, and the publish history
//   POST { action: 'private-add', email } / { action: 'private-remove', uid }
//   POST { action: 'publish', sha } → moves the live site (GitHub main) to
//        exactly the commit the private version was built from; Vercel then
//        deploys it like any other publish.
// Tests: deploy-private.sh runs every test before it puts a version up and
// writes the result into private-version.json; only a tested version can be
// published.
// Publish history (config/publishLog): the Publish button saves what went live
// and emails the owner a plain-English summary right away. Anything that went
// live another way (pushed to GitHub main by Claude or Codex) is caught up
// whenever the admin panel opens, and once a day (vercel.json cron → checkLive).
//
// Publishing needs GITHUB_PUBLISH_TOKEN in Vercel (Production): a fine-grained
// GitHub token for this one repository with Contents: read and write.

import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { isPrivateBuild } from "./_private-flag.js";

export { isPrivateBuild };
export const PRIVATE_HOST = "next.knoxknowsapp.com";
export const PRIVATE_URL = `https://${PRIVATE_HOST}`;
const SUMMARY_MODEL = "gpt-6-luna";
const MAX_MEMBERS = 200, MAX_HISTORY = 30, MAX_TITLES = 40;
const repo = () => process.env.GITHUB_REPO || "Sionfn/Knox-Knows";
const ownerUid = () => (process.env.ADMIN_UID || "").trim();
const accessRef = db => db.collection("config").doc("privateVersion");
const logRef = db => db.collection("config").doc("publishLog");
const SHA = /^[0-9a-f]{40}$/;

// ── Who can use the private version ──────────────────────────────────────
let accessCache = null; // { at, members } — short, so removing someone works within seconds
export async function canUsePrivate(db, uid, now = Date.now()) {
  if (!uid) return false;
  if (uid === ownerUid()) return true;
  if (!accessCache || now - accessCache.at > 10000) {
    const snap = await accessRef(db).get();
    accessCache = { at: now, members: snap.exists ? snap.data().members || {} : {} };
  }
  return Object.hasOwn(accessCache.members, uid);
}

// First thing in every API. On the live site it does nothing. On the private
// version it answers ?route=private-check (private-gate.js asks it) and turns
// away anyone who isn't the owner or on the list. True = it already answered.
export async function privateGate(req, res) {
  if (!isPrivateBuild()) return false;
  res.setHeader?.("Cache-Control", "no-store");
  const header = req.headers?.authorization || "";
  let uid = null;
  if (header.startsWith("Bearer ")) {
    try { uid = (await getAuth().verifyIdToken(header.slice(7))).uid; } catch {}
  }
  let allowed;
  try { allowed = await canUsePrivate(getFirestore(), uid); }
  catch (err) {
    console.error("Private version access check:", err?.message);
    res.status(503).json({ error: "Knox is busy right now. Please try again in a moment." });
    return true;
  }
  if (req.query?.route === "private-check") {
    res.status(200).json({ private: true, signedIn: !!uid, allowed, owner: !!uid && uid === ownerUid() });
    return true;
  }
  if (allowed) return false;
  res.status(403).json({ error: "This is a private version of Knox Knows. Ask the owner for access.", private: true });
  return true;
}

// ── GitHub ───────────────────────────────────────────────────────────────
async function github(path, { method = "GET", body } = {}) {
  const token = process.env.GITHUB_PUBLISH_TOKEN;
  if (!token) throw Object.assign(new Error("Publishing isn't set up yet (the GitHub key is missing)."), { noToken: true });
  const r = await fetch(`https://api.github.com/repos/${repo()}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "knox-admin", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.message || `GitHub ${r.status}`), { status: r.status });
  return data;
}
const titleOf = m => String(m || "").split("\n")[0].trim().slice(0, 200);
const isMerge = m => /^Merge (branch|remote-tracking branch|pull request|commit)\b/.test(String(m || ""));
// Changes from a GitHub compare ({ sha, commit: { message } }), merges left out.
function changesOf(list) {
  return (Array.isArray(list) ? list : []).map(c => ({ sha: String(c?.sha || ""), message: String(c?.commit?.message ?? "") }))
    .filter(c => c.message && !isMerge(c.message))
    .map(c => ({ sha: c.sha.slice(0, 40), title: titleOf(c.message), body: c.message.split("\n").slice(1).join("\n").trim().slice(0, 1200) }));
}

// What the private version was built from, and its test result (deploy-private.sh writes it).
async function privateVersion() {
  try {
    // Vercel's sign-in screen covers the private version for the server too; the invite secret gets past it.
    const r = await fetch(`${PRIVATE_URL}/private-version.json`, { cache: "no-store", headers: bypassHeaders(), signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const v = await r.json();
    if (!SHA.test(v?.sha || "")) return null;
    const tests = v.tests && typeof v.tests === "object" ? { passed: v.tests.passed === true, count: Math.max(0, Math.floor(Number(v.tests.count) || 0)) } : null;
    return { branch: String(v.branch || "").slice(0, 100), sha: v.sha, builtAt: typeof v.builtAt === "string" ? v.builtAt.slice(0, 40) : null, tests };
  } catch { return null; }
}

// What publishing the private version would put live, and whether it can.
// (full = every change with its details, for the summary; not sent to the page.)
async function waiting(version) {
  const cmp = await github(`/compare/main...${version.sha}`);
  const ahead = Number(cmp.ahead_by) || 0, missing = Number(cmp.behind_by) || 0;
  const tests = version.tests?.passed ? "passed" : version.tests ? "failed" : "untested";
  let reason = null;
  if (!ahead) reason = "Nothing new: the live site already has everything in the private version.";
  else if (missing) reason = `The live site has ${missing} change${missing === 1 ? "" : "s"} the private version doesn't have yet. Update the private version first, so publishing doesn't undo anything that's live.`;
  else if (tests !== "passed") reason = "This private version went up without its tests passing, so it can't be published. Put it up again with the private version script.";
  const full = changesOf(cmp.commits).slice(-80);
  return { ahead, missing, tests, testCount: version.tests?.count || 0, live: SHA.test(cmp.base_commit?.sha || "") ? cmp.base_commit.sha : null, changes: full.map(c => ({ sha: c.sha.slice(0, 7), title: c.title })).slice(-60), canPublish: !reason, reason, full };
}

// The link the owner sends to people on the list. Vercel's own sign-in screen
// covers next.knoxknowsapp.com (it isn't the live site's domain); this link's
// bypass secret (Vercel → Deployment Protection → "Private Version Invites",
// copied into KNOX_PRIVATE_INVITE) gets them past it with a cookie, and then
// the list above decides who gets in. Delete that secret in Vercel to cancel
// every invite link at once.
const inviteSecret = () => { const s = (process.env.KNOX_PRIVATE_INVITE || "").trim(); return s.length === 32 ? s : ""; };
const bypassHeaders = () => inviteSecret() ? { "x-vercel-protection-bypass": inviteSecret() } : {};
function inviteLink() {
  const secret = inviteSecret();
  return secret ? `${PRIVATE_URL}/app?x-vercel-protection-bypass=${encodeURIComponent(secret)}&x-vercel-set-bypass-cookie=true` : null;
}

// ── Admin panel (admin-comp.js; the owner is already checked) ────────────
export async function privateAdmin(req, res, { db, auth, adminUid }) {
  if (req.method === "GET") {
    // Anything that went live without the button gets into the history (and the owner's email) first.
    try { await catchUp(db); } catch (err) { console.error("Publish history catch-up:", err?.status, err?.message); }
    const [snap, version, log] = await Promise.all([accessRef(db).get(), privateVersion(), logRef(db).get()]);
    const members = Object.entries(snap.exists ? snap.data().members || {} : {})
      .map(([uid, m]) => ({ uid, email: m?.email || null, name: m?.name || null, addedAt: m?.addedAt || null }))
      .sort((a, b) => String(b.addedAt || "").localeCompare(String(a.addedAt || "")));
    const github = !!process.env.GITHUB_PUBLISH_TOKEN;
    let next = null, githubError = null;
    if (github && version) {
      try { next = await waiting(version); }
      catch (err) {
        console.error("Private version check:", err?.status, err?.message);
        githubError = err?.status === 401 ? "GitHub says the publishing key is wrong or expired. Make a new one and paste it into GITHUB_PUBLISH_TOKEN in Vercel, then redeploy."
          : [403, 404].includes(err?.status) ? "GitHub didn't accept the publishing key. Check that it can read and write this repository."
          : "Couldn't reach GitHub right now. Try Refresh in a minute.";
      }
    }
    const history = (log.exists && Array.isArray(log.data().entries) ? log.data().entries : []).slice(0, 20);
    if (next) delete next.full;
    return res.status(200).json({ url: PRIVATE_URL, inviteLink: inviteLink(), members, version, github, githubError, waiting: next, history });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (body.action === "private-add") {
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ error: "Enter a valid email address." });
    let account;
    try { account = await auth.getUserByEmail(email); }
    catch (err) {
      if (err.code === "auth/user-not-found") return res.status(404).json({ error: "No Knox account uses that email yet. They need to sign up first." });
      throw err;
    }
    if (account.uid === adminUid) return res.status(200).json({ ok: true, already: true, owner: true, email: account.email });
    const result = await db.runTransaction(async tx => {
      const snap = await tx.get(accessRef(db));
      const members = { ...(snap.exists ? snap.data().members || {} : {}) };
      if (members[account.uid]) return "already";
      if (Object.keys(members).length >= MAX_MEMBERS) return "full";
      members[account.uid] = { email: account.email || email, name: String(account.displayName || "").slice(0, 100), addedAt: new Date().toISOString() };
      tx.set(accessRef(db), { members, updatedAt: new Date().toISOString() });
      return "added";
    });
    if (result === "full") return res.status(400).json({ error: `The private version can have up to ${MAX_MEMBERS} people.` });
    accessCache = null;
    return res.status(200).json({ ok: true, already: result === "already", email: account.email || email });
  }
  if (body.action === "private-remove") {
    const uid = typeof body.uid === "string" ? body.uid.trim() : "";
    if (!uid || uid.length > 128) return res.status(400).json({ error: "Missing person." });
    const removed = await db.runTransaction(async tx => {
      const snap = await tx.get(accessRef(db));
      const members = { ...(snap.exists ? snap.data().members || {} : {}) };
      if (!members[uid]) return false;
      delete members[uid];
      tx.set(accessRef(db), { members, updatedAt: new Date().toISOString() }); // a full write, so the person is really gone
      return true;
    });
    accessCache = null;
    return removed ? res.status(200).json({ ok: true }) : res.status(404).json({ error: "That person isn't on the list." });
  }
  if (body.action === "publish") return publish(res, { db, body, adminUid });
  return res.status(400).json({ error: "Unknown action." });
}

async function publish(res, { db, body, adminUid }) {
  const sha = typeof body.sha === "string" && SHA.test(body.sha) ? body.sha : "";
  if (!sha) return res.status(400).json({ error: "Refresh the page and try again." });
  if (!process.env.GITHUB_PUBLISH_TOKEN) return res.status(503).json({ error: "Publishing isn't set up yet: the GitHub key needs to be added in Vercel." });
  const version = await privateVersion();
  if (!version || version.sha !== sha) return res.status(409).json({ error: "The private version changed since this page loaded. Refresh and check it again first." });
  let check;
  try { check = await waiting(version); }
  catch (err) { console.error("Publish check:", err?.status, err?.message); return res.status(502).json({ error: "Couldn't reach GitHub to check this version. Try again in a minute." }); }
  if (!check.canPublish) return res.status(409).json({ error: check.reason });
  // The history is up to date first, then it remembers this one was the button.
  try { await catchUp(db); } catch (err) { console.error("Publish history catch-up:", err?.status, err?.message); }
  await logRef(db).set({ lastButton: { sha, at: new Date().toISOString(), by: adminUid } }, { merge: true });
  try {
    // A fast-forward only: the live site becomes exactly what was checked on the private version.
    await github("/git/refs/heads/main", { method: "PATCH", body: { sha, force: false } });
  } catch (err) {
    console.error("Publish failed:", err?.status, err?.message);
    return res.status(err?.status === 422 ? 409 : 502).json({ error: err?.status === 422 ? "The live site changed while publishing. Refresh and check it again." : "GitHub didn't accept the publish. Nothing went live — try again in a minute." });
  }
  console.log(`✓ Published ${sha.slice(0, 7)} (${check.ahead} changes) from the admin panel`);
  // Save it to the publish history and email the owner what went live.
  let entry = null;
  try { entry = await record(db, { before: check.live, after: sha, by: "Publish button", changes: check.full }); }
  catch (err) { console.error("Publish history:", err?.message); }
  return res.status(200).json({ published: true, sha, count: check.ahead, changes: check.changes, summary: entry?.summary || [], emailed: !!entry?.emailed });
}

// ── What went live: the publish history ──────────────────────────────────
const SUMMARY_PROMPT = `You write the "what just went live" note for the owner of Knox Knows, a study website and app for students. You get the list of code changes that were just published to the real website. Write 1 to 8 short bullet points in plain, friendly English that someone who doesn't code understands: what changed for students, parents or the owner (new features, fixes, how things look or work). Combine small related changes, leave out changes that are only tests or code cleanup, and never use file names, code words or emojis. Each bullet is one sentence.`;
async function summarize(changes) {
  const fallback = changes.map(c => c.title).filter(Boolean).slice(0, 12);
  if (!changes.length || !process.env.OPENAI_API_KEY) return fallback;
  try {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: SUMMARY_MODEL, max_completion_tokens: 2000,
        response_format: { type: "json_schema", json_schema: { name: "published", strict: true, schema: { type: "object", additionalProperties: false, required: ["changes"], properties: { changes: { type: "array", items: { type: "string" } } } } } },
        messages: [
          { role: "system", content: SUMMARY_PROMPT },
          { role: "user", content: changes.map(c => `- ${c.title}${c.body ? "\n  " + c.body.replace(/\s+/g, " ").slice(0, 600) : ""}`).join("\n").slice(0, 14000) },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) return fallback;
    const parsed = JSON.parse((await r.json()).choices?.[0]?.message?.content || "{}");
    const out = (Array.isArray(parsed.changes) ? parsed.changes : []).map(x => String(x).replace(/\s+/g, " ").trim().slice(0, 240)).filter(Boolean).slice(0, 12);
    return out.length ? out : fallback;
  } catch { return fallback; }
}

const escapeHtml = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
async function emailOwner(entry) {
  const to = (process.env.ADMIN_EMAIL || "").trim(), key = process.env.RESEND_API_KEY;
  if (!to || !key) return false;
  const from = process.env.EMAIL_FROM || "support@knoxknowsapp.com";
  const when = new Date(entry.publishedAt).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" });
  const items = entry.summary.length ? entry.summary : ["Small behind-the-scenes changes."];
  const html = `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;max-width:560px;margin:0 auto;color:#1d1a22">
    <h2 style="margin:0 0 4px">✅ Published to Knox Knows</h2>
    <p style="margin:0 0 16px;color:#6b6472">${escapeHtml(when)} · ${escapeHtml(entry.by)} · ${entry.count} change${entry.count === 1 ? "" : "s"}</p>
    <p style="margin:0 0 8px;font-weight:700">What went live:</p>
    <ul style="margin:0 0 18px;padding-left:20px;line-height:1.6">${items.map(i => `<li>${escapeHtml(i)}</li>`).join("")}</ul>
    <p style="margin:0;color:#6b6472;font-size:13px">See every publish in the admin panel: https://www.knoxknowsapp.com/admin</p></div>`;
  const text = `Published to Knox Knows — ${when} (${entry.by}, ${entry.count} change${entry.count === 1 ? "" : "s"})\n\nWhat went live:\n${items.map(i => `- ${i}`).join("\n")}\n\nEvery publish is in the admin panel: https://www.knoxknowsapp.com/admin`;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: `Knox Knows <${from}>`, to: [to], subject: `✅ Published to Knox Knows · ${when}`, html, text }),
      signal: AbortSignal.timeout(10000),
    });
    return r.ok;
  } catch { return false; }
}

// Saves one publish (live went from `before` to `after`) to the history, once,
// then summarizes it and emails the owner. null = it was already saved.
async function record(db, { before = null, after, by, changes, summary = null }) {
  const ref = logRef(db);
  const entry = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const d = snap.exists ? snap.data() : {};
    const entries = Array.isArray(d.entries) ? d.entries : [];
    if (d.lastSha === after || entries.some(e => e.sha === after)) return null;
    const e = { sha: after, before: before || d.lastSha || null, publishedAt: new Date().toISOString(), by, count: changes.length, changes: changes.map(c => c.title).slice(-MAX_TITLES), summary: summary || [] };
    tx.set(ref, { lastSha: after, entries: [e, ...entries].slice(0, MAX_HISTORY) }, { merge: true });
    return e;
  });
  if (!entry) return null;
  if (!entry.summary.length) {
    entry.summary = await summarize(changes);
    await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const entries = snap.exists && Array.isArray(snap.data().entries) ? snap.data().entries : [];
      tx.set(ref, { entries: entries.map(e => e.sha === after ? { ...e, summary: entry.summary } : e) }, { merge: true });
    });
  }
  entry.emailed = await emailOwner(entry);
  console.log(`✓ Publish ${after.slice(0, 7)} saved (${entry.count} changes, ${by}, emailed: ${entry.emailed})`);
  return entry;
}

// Whatever is on GitHub main now (= what's live, or about to be in a minute)
// but not in the history yet: saved and emailed. The first time it only notes
// where the live site is.
export async function catchUp(db) {
  if (!process.env.GITHUB_PUBLISH_TOKEN) return null;
  const ref = logRef(db);
  const [head, snap] = await Promise.all([github("/git/ref/heads/main"), ref.get()]);
  const live = head?.object?.sha;
  if (!SHA.test(live || "")) return null;
  const d = snap.exists ? snap.data() : {};
  if (d.lastSha === live) return null;
  if (!d.lastSha) { await ref.set({ lastSha: live }, { merge: true }); return null; }
  const cmp = await github(`/compare/${d.lastSha}...${live}`);
  const back = !(Number(cmp.ahead_by) > 0) && Number(cmp.behind_by) > 0;
  return record(db, {
    before: d.lastSha, after: live,
    by: d.lastButton?.sha === live ? "Publish button" : "Pushed to GitHub",
    changes: back ? [] : changesOf(cmp.commits).slice(-80),
    summary: back ? ["The live site went back to an earlier version."] : null,
  });
}

// GET /api/admin-comp from the daily Vercel cron (vercel.json): catch up the
// publish history even on days the admin panel isn't opened.
export const isCronCall = req => req.method === "GET" && !req.query?.route &&
  (process.env.CRON_SECRET ? req.headers?.authorization === `Bearer ${process.env.CRON_SECRET}` : /^vercel-cron\//.test(req.headers?.["user-agent"] || ""));
export async function checkLive(req, res, { db }) {
  // At most every 10 minutes, whoever calls it.
  const ref = logRef(db), now = Date.now();
  const go = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const at = Date.parse((snap.exists && snap.data().checkedAt) || "") || 0;
    if (now - at < 600000) return false;
    tx.set(ref, { checkedAt: new Date(now).toISOString() }, { merge: true });
    return true;
  });
  if (!go) return res.status(200).json({ checked: false });
  const entry = await catchUp(db);
  return res.status(200).json({ checked: true, recorded: !!entry });
}
