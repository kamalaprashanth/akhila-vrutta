/* Akhila Vrutta (moved from KP Money Planner unchanged) — "Ask Claude" for the money Advisor.
   The browser sends a short money summary and the question; this function checks that the caller is you,
   counts the day's questions, and forwards them to the Claude API with the key kept in Secret Manager.
   Nothing is stored except a per-day question count; prompts and answers are never logged. */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret, defineString, defineInt } = require("firebase-functions/params");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");

initializeApp();
const ANTHROPIC_API_KEY = defineSecret("ANTHROPIC_API_KEY");
const OWNER_UID = defineString("OWNER_UID", { description: "Your Firebase Auth UID (the same one as in config.js)" });
const CLAUDE_MODEL = defineString("CLAUDE_MODEL", { default: "claude-opus-5-5", description: "claude-opus-5-5 (deepest), claude-sonnet-5-5 or claude-haiku-5-5" });
const DAILY_LIMIT = defineInt("DAILY_LIMIT", { default: 40, description: "Most questions allowed per day" });

const MAX_TURNS = 20, MAX_CHARS = 450000;   /* the advisor sends ~24 months of transactions (≈150k characters) */
const istDay = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

function checkMessages(m) {
  if (!Array.isArray(m) || m.length < 1 || m.length > MAX_TURNS) return "Send 1 to 20 messages.";
  let chars = 0;
  for (let i = 0; i < m.length; i++) {
    const x = m[i];
    if (!x || typeof x.content !== "string" || !x.content.trim()) return "Each message needs text.";
    if (x.role !== (i % 2 === 0 ? "user" : "assistant")) return "Messages must alternate, starting and ending with you.";
    chars += x.content.length;
  }
  if (m.length % 2 === 0) return "The last message must be your question.";
  if (chars > MAX_CHARS) return "That's too much text; start a new chat.";
  return null;
}

async function countToday(uid, limit) {
  const ref = getFirestore().doc(`aiUsage/${uid}`), day = istDay();
  return getFirestore().runTransaction(async tx => {
    const s = await tx.get(ref), d = s.exists ? s.data() : {};
    const n = d.day === day ? (d.n || 0) : 0;
    if (n >= limit) return false;
    tx.set(ref, { day, n: n + 1, total: FieldValue.increment(1) }, { merge: true });
    return true;
  });
}

/* Who may use Claude: the owner, and accounts switched on by hand in aiAccess/{uid} ({ on: true }; written only
   from the Firebase console, never by the app). For a public release everyone else is off. */
async function aiAllowed(uid) {
  if (!uid) return false;
  if (uid === OWNER_UID.value()) return true;
  const s = await getFirestore().doc(`aiAccess/${uid}`).get();
  return s.exists && s.data().on === true;
}

/* Is Claude switched on for the signed-in account (the app shows the Advisor and "Read with Claude" only then),
   and is it the owner (who sees Admin). Called once after each unlock, so it also notes when the account was
   last used (for the owner's "active this week" count; nothing else about the account is kept). */
exports.aiStatus = onCall({ region: "asia-south1", memory: "256MiB", maxInstances: 4 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const uid = req.auth.uid;
  // and whether that was the Android app or the website (11 Dec 2026), for Admin › Accounts; nothing else
  const plat = req.data && (req.data.plat === "android" || req.data.plat === "web") ? req.data.plat : null;
  if (APP_CHECK.value() !== "enforce" || req.app) await getFirestore().doc(`seen/${uid}`).set({ at: FieldValue.serverTimestamp(), ...(plat ? { [plat]: FieldValue.serverTimestamp() } : {}) }, { merge: true }).catch(() => {});
  return { on: await aiAllowed(uid), owner: uid === OWNER_UID.value(), appCheck: !!req.app };
});

/* App Check: with APP_CHECK=enforce, calls from anything but the genuine app (no valid App Check token) are
   refused. "watch" lets them through (the emulator tests, and before enforcing). */
const APP_CHECK = defineString("APP_CHECK", { default: "watch", description: "enforce or watch" });
const genuine = (req) => { if (APP_CHECK.value() === "enforce" && !req.app) throw new HttpsError("failed-precondition", "This app couldn't prove it's the genuine Akhila Vrutta. Update it from Google Play, or reload the website."); };
const isOwner = (req) => { if (!req.auth || req.auth.uid !== OWNER_UID.value()) throw new HttpsError("permission-denied", "Only the app's owner can do that."); };
const UID_RE = /^[A-Za-z0-9_-]{6,128}$/;

/* Admin (owner only): how many accounts, how many used it this week, Claude questions today; counts only. */
exports.adminStats = onCall({ region: "asia-south1", memory: "256MiB", maxInstances: 1 }, async (req) => {
  isOwner(req); genuine(req);
  const db = getFirestore(), week = Timestamp.fromMillis(Date.now() - 7 * 864e5), day = istDay();
  const [users, active, usage] = await Promise.all([
    db.collection("users").count().get(),
    db.collection("seen").where("at", ">=", week).count().get(),
    db.collection("aiUsage").where("day", "==", day).get(),
  ]);
  const trash = (await db.doc("jobStatus/trash").get()).data();
  return { accounts: users.data().count, active: active.data().count, asksToday: usage.docs.reduce((n, d) => n + (d.data().n || 0), 0), trash: trash ? { at: trash.at?.toMillis?.() ?? 0, removed: trash.removed || 0, failed: trash.failed || 0 } : null };
});

/* Admin: who has Claude (a name only the owner sees, on/off, questions today). */
exports.adminAiList = onCall({ region: "asia-south1", memory: "256MiB", maxInstances: 1 }, async (req) => {
  isOwner(req); genuine(req);
  const db = getFirestore(), day = istDay(), snap = await db.collection("aiAccess").get();
  const out = [];
  for (const d of snap.docs) {
    const u = await db.doc(`aiUsage/${d.id}`).get(), ud = u.exists ? u.data() : {};
    out.push({ uid: d.id, name: d.data().name || "", on: d.data().on === true, today: ud.day === day ? ud.n || 0 : 0 });
  }
  return { people: out.sort((a, b) => a.name.localeCompare(b.name)) };
});
exports.adminAiSet = onCall({ region: "asia-south1", memory: "256MiB", maxInstances: 1 }, async (req) => {
  isOwner(req); genuine(req);
  const { uid, name, on, remove } = req.data || {};
  if (typeof uid !== "string" || !UID_RE.test(uid)) throw new HttpsError("invalid-argument", "That isn't a user ID.");
  if (uid === OWNER_UID.value()) throw new HttpsError("invalid-argument", "Claude is always on for you.");
  const ref = getFirestore().doc(`aiAccess/${uid}`);
  if (remove) { await ref.delete(); return { ok: true }; }
  await ref.set({ on: on !== false, name: typeof name === "string" ? name.slice(0, 40) : "" }, { merge: true });
  return { ok: true };
});

/* Admin › Accounts (approved mockup, 11 Dec 2026): everyone with an account: the name and email they signed up
   with, their plan, whether Claude is on, when they last opened the app. The owner's own email never comes back.
   Owner only; nothing is stored. */
exports.adminUsers = onCall({ region: "asia-south1", memory: "256MiB", maxInstances: 1 }, async (req) => {
  isOwner(req); genuine(req);
  const db = getFirestore(), owner = OWNER_UID.value(), users = [];
  let page;
  do { const r = await getAuth().listUsers(1000, page); users.push(...r.users); page = r.pageToken; } while (page && users.length < 5000);
  const ids = users.map((u) => u.uid), docs = async (c) => {
    const out = new Map();
    for (let i = 0; i < ids.length; i += 300) for (const d of await db.getAll(...ids.slice(i, i + 300).map((id) => db.doc(`${c}/${id}`)))) if (d.exists) out.set(d.id, d.data());
    return out;
  };
  const [ent, ai, seen] = ids.length ? await Promise.all([docs("entitlements"), docs("aiAccess"), docs("seen")]) : [new Map(), new Map(), new Map()];
  const people = users.map((u) => {
    const me = u.uid === owner, e = ent.get(u.uid) || {};
    return { uid: u.uid, you: me, name: u.displayName || "", email: me ? null : (u.email || null),
      plan: me ? "Everything" : e.family ? "Web + Family" : e.web ? "Web" : "Free", gift: e.gift || null, via: e.via || "",
      claude: me || ai.get(u.uid)?.on === true, android: !!seen.get(u.uid)?.android, web: !!seen.get(u.uid)?.web, seen: seen.get(u.uid)?.at?.toMillis?.() ?? (Date.parse(u.metadata.lastSignInTime || "") || 0) };
  });
  return { people: people.sort((a, b) => (b.you - a.you) || (b.seen - a.seen)) };
});

/* Deletes the caller's account: every home they own (all its records), their membership elsewhere, their
   account records, and their sign-in. The app deletes their encrypted files in their Google Drive first. */
exports.deleteAccount = onCall({ region: "asia-south1", memory: "512MiB", timeoutSeconds: 300, maxInstances: 2 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  if (!req.data || req.data.confirm !== "DELETE") throw new HttpsError("invalid-argument", "Type DELETE to confirm.");
  genuine(req);
  const uid = req.auth.uid, db = getFirestore();
  const homes = await db.collection("homes").where(`members.${uid}`, "in", ["owner", "member"]).get();
  for (const h of homes.docs) {
    const others = Object.keys(h.data().members || {}).filter((u) => u !== uid);
    // a private chat they started goes, with everyone in it (approved, 13 Dec 2026)
    const chat = !(await h.ref.collection("pvSpace").limit(1).get()).empty;
    // a family space with others in it isn't deleted with its owner: the next member becomes its owner (review #2)
    if (h.data().members[uid] === "owner" && others.length && !chat) await h.ref.update({ [`members.${uid}`]: FieldValue.delete(), [`members.${others.sort()[0]}`]: "owner" });
    else if (h.data().members[uid] === "owner") await db.recursiveDelete(h.ref);
    else {
      await h.ref.collection("keys").doc(uid).delete().catch(() => {});
      await h.ref.collection("pvRecv").doc(uid).delete().catch(() => {});
      await h.ref.update({ [`members.${uid}`]: FieldValue.delete() });
    }
  }
  for (const c of ["users", "aiAccess", "aiUsage", "priceWatch", "seen", "entitlements", "gifts", "pushTokens", "pubkeys", "lookups", "consents", "kiteKey"]) await db.doc(`${c}/${uid}`).delete().catch(() => {});
  // everything else that named them (approved, 13 Dec 2026): requests both ways, loans they shared (and their
  // place in loans shared with them), delivery receipts, and their purchases' records
  const gone = async (q) => { const s = await q.get().catch(() => null); if (s) for (const d of s.docs) await d.ref.delete().catch(() => {}); };
  await gone(db.collection("requests").where("from", "==", uid));
  await gone(db.collection("requests").where("to", "==", uid));
  await gone(db.collection("loanShares").where("owner", "==", uid));
  const seenIn = await db.collection("loanShares").where(`viewers.${uid}`, "==", true).get().catch(() => null);
  if (seenIn) for (const d of seenIn.docs) await d.ref.update({ [`viewers.${uid}`]: FieldValue.delete(), vname: FieldValue.delete() }).catch(() => {});
  await gone(db.collection("pushReceipts").where("uid", "==", uid));
  await gone(db.collection("purchases").where("uid", "==", uid));
  await getAuth().deleteUser(uid).catch(() => {});
  return { ok: true, homes: homes.size };
});

/* A family space's owner, alone in it, leaving: the space and everything in it go (review #10). */
exports.deleteFamilySpace = onCall({ region: "asia-south1", memory: "256MiB", timeoutSeconds: 120, maxInstances: 2 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  genuine(req);
  const home = req.data && req.data.home;
  if (typeof home !== "string" || !/^[A-Za-z0-9]{10,40}$/.test(home)) throw new HttpsError("invalid-argument", "That isn't a family space.");
  const db = getFirestore(), ref = db.doc(`homes/${home}`), d = (await ref.get()).data();
  const m = (d && d.members) || {};
  if (m[req.auth.uid] !== "owner" || Object.keys(m).length !== 1) throw new HttpsError("permission-denied", "Only its owner, alone in it, can delete a family space.");
  // never someone's own home (the one their account points to)
  const u = (await db.doc(`users/${req.auth.uid}`).get()).data();
  if (u && u.home === home) throw new HttpsError("permission-denied", "That's your own home, not a family space.");
  await db.recursiveDelete(ref);
  return { ok: true };
});

/* Storage cap (review #6): once a day each home's records are counted; a home over the cap (other than the
   app owner's) can't add more until it's back under it. Rules read homes/{home}.full. */
const CAP = defineInt("RECORD_CAP", { default: 50000, description: "Most records a home may keep (the owner's homes are exempt)" });
const { onSchedule } = require("firebase-functions/v2/scheduler");
async function homeSize(ref) {
  let n = 0;
  for (const c of await ref.listCollections()) n += (await c.count().get()).data().count;
  return n;
}
/* Pieces of files on their way between family phones (up to 600,000 characters each) are removed once copied;
   more than 500 waiting (about 300 MB) means something is wrong, so the home is treated as full too. */
const BLOBS_CAP = 500;
const blobCount = async (ref) => {
  const c = ref.collection("famBlobs");
  return (await c.count().get()).data().count - (await c.where("del", "==", true).count().get()).data().count;
};
/* Emptying the trash (re-review 3 Dec 2026): records trashed more than 90 days ago are removed for good, and file
   pieces already copied to every phone straight away. A device away longer than 60 days fetches again (store.ts). */
const TRASH_DAYS = 90;
async function emptyTrash(ref) {
  const cutoff = Date.now() - TRASH_DAYS * 864e5;
  let n = 0;
  for (const c of await ref.listCollections()) {
    if (c.id === "keys") continue;
    const snap = await c.where("del", "==", true).get();
    const old = snap.docs.filter((d) => c.id === "famBlobs" || (d.data().at?.toMillis?.() ?? 0) < cutoff);
    for (let i = 0; i < old.length; i += 400) {
      const b = ref.firestore.batch();
      old.slice(i, i + 400).forEach((d) => b.delete(d.ref));
      await b.commit();
    }
    n += old.length;
  }
  return n;
}
exports.capHomes = onSchedule({ schedule: "40 3 * * *", timeZone: "Asia/Kolkata", region: "asia-south1", memory: "512MiB", timeoutSeconds: 540, maxInstances: 1 }, async () => {
  const db = getFirestore();
  let removed = 0, failed = 0;
  for (const h of (await db.collection("homes").get()).docs) {
    await emptyTrash(h.ref).then((n) => { removed += n; }, (e) => { failed++; console.warn("emptyTrash", h.id, e.message); });
    if ((h.data().members || {})[OWNER_UID.value()]) continue;
    const full = (await homeSize(h.ref)) > CAP.value() || (await blobCount(h.ref)) > BLOBS_CAP;
    if (!!h.data().full !== full) await h.ref.update({ full });
  }
  const trimmed = await trimShared(db).catch((e) => { console.warn("trimShared", e.message); return 0; });
  if (trimmed) console.info(`trimShared: ${trimmed} removed`);
  // what last night's emptying did, for Settings › Admin
  await db.doc("jobStatus/trash").set({ at: FieldValue.serverTimestamp(), removed, failed });
});
/* Requests and shared loans live outside the homes, so the cap above doesn't count them (Phase 2 review, 23 Dec 2026):
   each account keeps its newest 50 requests (none older than 90 days) and its newest 100 shared loans. */
const { overLimit } = require("./trim-core");
const REQ_MAX = 50, REQ_DAYS = 90, SHARE_MAX = 100;
async function trimShared(db) {
  const old = async (c, who, max, days) => {
    const list = (await db.collection(c).select(who, "at").get()).docs.map((d) => ({ who: d.data()[who], at: d.data().at?.toMillis?.() ?? 0, ref: d.ref })), gone = overLimit(list, max, days);
    for (let i = 0; i < gone.length; i += 400) { const b = db.batch(); gone.slice(i, i + 400).forEach((r) => b.delete(r)); await b.commit(); }
    return gone.length;
  };
  return (await old("requests", "from", REQ_MAX, REQ_DAYS)) + (await old("loanShares", "owner", SHARE_MAX, 0));
}
exports._cap = { homeSize, emptyTrash, trimShared };

exports.askClaude = onCall(
  { region: "asia-south1", secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 300, memory: "256MiB", maxInstances: 2, concurrency: 4 },
  async (req) => {
    genuine(req);
    if (!req.auth || !(await aiAllowed(req.auth.uid))) throw new HttpsError("permission-denied", "This Google account isn't allowed to ask Claude.");
    const messages = req.data && req.data.messages;
    const bad = checkMessages(messages);
    if (bad) throw new HttpsError("invalid-argument", bad);
    if (!(await countToday(req.auth.uid, DAILY_LIMIT.value()))) throw new HttpsError("resource-exhausted", `You've asked ${DAILY_LIMIT.value()} questions today. Try again tomorrow.`);

    let r;
    try {
      r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": ANTHROPIC_API_KEY.value(), "anthropic-version": "2023-06-01", "content-type": "application/json" },
        /* the first message carries all the data: mark it for prompt caching so follow-ups re-read it at a tenth of the price */
        body: JSON.stringify({ model: CLAUDE_MODEL.value(), max_tokens: 3000, messages: messages.map((x, i) => ({ role: x.role, content: i === 0 && x.content.length > 4000 ? [{ type: "text", text: x.content, cache_control: { type: "ephemeral" } }] : x.content })) }),
        signal: AbortSignal.timeout(280000)
      });
    } catch (e) {
      throw new HttpsError("unavailable", "Couldn't reach Claude. Try again.");
    }
    const body = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = (body.error && body.error.message) || "";
      console.warn("Claude API error", r.status, body.error && body.error.type, msg.slice(0, 300));   // the API's own error text; never the prompt
      if (r.status === 401 || r.status === 403) throw new HttpsError("failed-precondition", "The Claude API key was rejected. Update the ANTHROPIC_API_KEY secret in Google Cloud Secret Manager.");
      if (/credit balance/i.test(msg)) throw new HttpsError("failed-precondition", "Your Claude API credits have run out. Add credits in the Claude Console.");
      if (r.status === 429) throw new HttpsError("resource-exhausted", "Claude is busy or your API spend limit was reached. Try again later.");
      if (r.status === 529 || r.status >= 500) throw new HttpsError("unavailable", "Claude is overloaded right now. Try again in a minute.");
      if (r.status === 404 || /model/i.test(msg)) throw new HttpsError("failed-precondition", `The model "${CLAUDE_MODEL.value()}" isn't available to your key.`);
      throw new HttpsError("failed-precondition", `Claude API said: ${msg.slice(0, 200) || "error " + r.status}`);
    }
    const text = (body.content || []).filter(b => b.type === "text").map(b => b.text).join("").trim();
    if (!text) { console.warn("Claude returned no text", body.stop_reason, (body.content || []).map(b => b.type).join(",")); throw new HttpsError("failed-precondition", `Claude returned no answer (${body.stop_reason || "unknown"}). Try again, or ask a shorter question.`); }
    // this month's questions and tokens, for Admin › Firebase usage (12 Dec 2026): counts only
    const u = body.usage || {};
    await getFirestore().doc(`aiMonth/${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit" }).format(new Date())}`).set({
      asks: FieldValue.increment(1), inTok: FieldValue.increment(u.input_tokens || 0), outTok: FieldValue.increment(u.output_tokens || 0),
      cacheRead: FieldValue.increment(u.cache_read_input_tokens || 0), cacheWrite: FieldValue.increment(u.cache_creation_input_tokens || 0),
    }, { merge: true }).catch(() => {});
    return { text, truncated: body.stop_reason === "max_tokens", model: body.model, usage: body.usage ? { in: body.usage.input_tokens, out: body.usage.output_tokens } : null };
  }
);
exports._test = { checkMessages, istDay };

/* daily official prices for mutual funds, NPS, Indian and US shares (README › Automatic prices) */
Object.assign(exports, require("./prices")(OWNER_UID));
Object.assign(exports, require("./kite")(OWNER_UID, genuine));
Object.assign(exports, require("./billing")({ OWNER_UID, genuine }));
Object.assign(exports, require("./errors")({ OWNER_UID, genuine }));
Object.assign(exports, require("./usage")({ OWNER_UID, genuine }));

/* Notifications on the phone (owner, 10 Dec 2026): each phone chooses Off, Badge only, or Notification with sound
   (pushTokens/{uid}.tokens holds "b:<token>" or "s:<token>"; Off keeps no token). The words are always the same,
   "Akhila Vrutta · You have a new update": never who, what or which chat. High priority, so Android delivers it
   at once (normal priority waited for the phone to wake, which is why it came late or not at all). */
const { getMessaging } = require("firebase-admin/messaging");
const NUDGE_GAP_MS = 3e3;   // was 10 s: a quick second message after the first was read got no notification
const UPDATE = "You have a new update";
async function pushTo(uid, key, rcpt) {
  const db = getFirestore(), ref = db.doc(`pushTokens/${uid}`);
  let toks = [];
  const go = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref), d = s.exists ? s.data() : null;
    if (!d || !Array.isArray(d.tokens) || !d.tokens.length) return null;
    toks = d.tokens.slice(0, 5);
    const last = (d.nudged && d.nudged[key] && d.nudged[key].toMillis && d.nudged[key].toMillis()) || 0;
    if (Date.now() - last < NUDGE_GAP_MS) return null;
    tx.set(ref, { nudged: { [key]: Timestamp.now() } }, { merge: true });
    return toks;
  });
  // a delivery receipt (12 Dec 2026): silent, every time (even within the gap), answered by the phone's app in the background
  if (rcpt && toks.length) await sendReceipt(uid, toks, rcpt).catch((e) => console.warn("receipt", e.message));
  if (!go) return 0;
  if (process.env.FUNCTIONS_EMULATOR === "true") return go.length;   // the emulators have no FCM: everything up to sending is tested
  let sent = 0;
  const dead = [];
  for (const mode of ["b", "s"]) {
    const list = go.filter((t) => (t.startsWith("s:") ? "s" : "b") === mode);
    if (!list.length) continue;
    const tokens = list.map((t) => t.replace(/^[bs]:/, ""));
    const r = await getMessaging().sendEachForMulticast({
      tokens,
      notification: { title: "Akhila Vrutta", body: UPDATE },
      android: mode === "s"
        ? { priority: "high", notification: { channelId: "pvalert", tag: "avupdate", notificationCount: 1, visibility: "private", defaultSound: true, defaultVibrateTimings: true } }
        : { priority: "high", notification: { channelId: "pvquiet", tag: "avupdate", notificationCount: 1, visibility: "secret", defaultSound: false, defaultVibrateTimings: false } },
    }).catch(() => null);
    if (!r) continue;
    sent += r.successCount;
    list.forEach((t, i) => { if (!r.responses[i].success && /not-registered|invalid-registration/.test((r.responses[i].error && r.responses[i].error.code) || "")) dead.push(t); });
  }
  if (dead.length) await ref.set({ tokens: FieldValue.arrayRemove(...dead) }, { merge: true });
  return sent;
}

/* Delivered ✓✓ when the notification reaches the phone (approved mockup, 12 Dec 2026): with each nudge, every other
   member's phones get a silent data message with a one-time code; their app (Android, even closed) sends the code
   back to pvRcpt, which notes "delivered up to <time of the sender's message>" in homes/{home}/pvRecv/{uid}: a time
   only, never who wrote what (the owner agreed it may be unencrypted). */
const crypto = require("node:crypto");
const RCPT_URL = () => `https://asia-south1-${process.env.GCLOUD_PROJECT || "akhila-vrutta"}.cloudfunctions.net/pvRcpt`;
async function sendReceipt(uid, toks, { home, upTo }) {
  // one record per person per chat, holding the last 20 codes (a phone on an older app never answers: nothing piles up)
  const code = crypto.randomBytes(18).toString("base64url"), key = `${home}_${uid}`, ref = getFirestore().doc(`pushReceipts/${key}`);
  await getFirestore().runTransaction(async (tx) => {
    const cur = ((await tx.get(ref)).data() || {}).codes || {};
    const keep = Object.entries(cur).sort((x, y) => y[1] - x[1]).slice(0, 19);
    tx.set(ref, { home, uid, codes: Object.fromEntries([...keep, [code, upTo]]) });
  });
  if (process.env.FUNCTIONS_EMULATOR === "true") return;   // no FCM here: the cloud tests send the code back themselves
  await getMessaging().sendEachForMulticast({ tokens: toks.map((t) => t.replace(/^[bs]:/, "")), data: { t: "rcpt", k: key, r: code, u: RCPT_URL() }, android: { priority: "high", ttl: 864e5 } });
}
const { onRequest } = require("firebase-functions/v2/https");
exports.pvRcpt = onRequest({ region: "asia-south1", memory: "256MiB", maxInstances: 4 }, async (req, res) => {
  const b = req.body || {}, key = String(b.k || ""), code = String(b.r || "");
  if (req.method !== "POST" || !/^[A-Za-z0-9_-]{20,40}$/.test(code) || !/^[A-Za-z0-9]{10,40}_[A-Za-z0-9_-]{6,128}$/.test(key)) { res.status(400).send("no"); return; }
  const db = getFirestore(), ref = db.doc(`pushReceipts/${key}`);
  const got = await db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    const upTo = d && d.codes ? d.codes[code] : undefined;
    if (!upTo) return null;
    // answered: this code and every older one go
    tx.set(ref, { ...d, codes: Object.fromEntries(Object.entries(d.codes).filter(([, t]) => t > upTo)) });
    return { home: d.home, uid: d.uid, upTo };
  });
  if (!got) { res.status(404).send("gone"); return; }
  const h = await db.doc(`homes/${got.home}`).get();
  if (!h.exists || !(h.data().members || {})[got.uid]) { res.status(404).send("gone"); return; }
  const rec = db.doc(`homes/${got.home}/pvRecv/${got.uid}`);
  await db.runTransaction(async (tx) => { const r = await tx.get(rec); if (!r.exists || (r.data().upTo || 0) < got.upTo) tx.set(rec, { upTo: got.upTo, at: FieldValue.serverTimestamp() }); });
  res.status(204).send("");
});

/* After someone writes in a private chat, their app calls this with the chat's id; the others get the update. */
exports.pvNudge = onCall({ region: "asia-south1", memory: "256MiB", maxInstances: 4 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  genuine(req);
  const home = req.data && req.data.home, at = Number(req.data && req.data.at) || 0;
  if (typeof home !== "string" || !/^[A-Za-z0-9]{10,40}$/.test(home)) throw new HttpsError("invalid-argument", "That isn't a chat.");
  const m = ((await getFirestore().doc(`homes/${home}`).get()).data() || {}).members || {};
  if (!m[req.auth.uid]) throw new HttpsError("permission-denied", "You're not in that chat.");
  // the time of the sender's newest message (their clock: the ticks compare it with their own messages' times)
  const rcpt = at > 1.7e12 && at < Date.now() + 864e5 ? { home, upTo: at } : null;
  let sent = 0;
  for (const uid of Object.keys(m).filter((u) => u !== req.auth.uid)) sent += await pushTo(uid, home, rcpt);
  return { sent };
});

/* A request was sent (a shared loan, a private chat): the person it's for gets the update. */
const NUDGES_A_DAY = 30;
exports.reqNudge = onCall({ region: "asia-south1", memory: "256MiB", maxInstances: 4 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  genuine(req);
  const id = req.data && req.data.id;
  if (typeof id !== "string" || !/^[A-Za-z0-9]{10,40}$/.test(id)) throw new HttpsError("invalid-argument", "That isn't a request.");
  const r = (await getFirestore().doc(`requests/${id}`).get()).data();
  if (!r || r.from !== req.auth.uid) throw new HttpsError("permission-denied", "That isn't your request.");
  // 30 request notifications a day per account (23 Dec 2026): past that the request is still there, without the ping
  const db = getFirestore(), ref = db.doc(`lookups/${req.auth.uid}`), day = istDay();
  const ok = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref), d = s.exists ? s.data() : {}, n = d.nday === day ? d.nudges || 0 : 0;
    if (n >= NUDGES_A_DAY) return false;
    tx.set(ref, { nday: day, nudges: n + 1 }, { merge: true });
    return true;
  });
  return { sent: ok ? await pushTo(r.to, `req:${id}`) : 0 };
});

/* A test notification to your own phones (private space › Settings › Send test). */
exports.pushTest = onCall({ region: "asia-south1", memory: "256MiB", maxInstances: 2 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  genuine(req);
  return { sent: await pushTo(req.auth.uid, "test") };
});

/* Finding someone by their sign-up email (a shared loan, a private chat): answers only their account id and name,
   and only if they use the app (they have a public key). Nothing is stored. 30 look-ups a day per account. */
const LOOKUPS_A_DAY = 30;
exports.whoIs = onCall({ region: "asia-south1", memory: "256MiB", maxInstances: 2 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  genuine(req);
  const email = String((req.data && req.data.email) || "").trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email)) throw new HttpsError("invalid-argument", "That isn't an email.");
  const db = getFirestore(), ref = db.doc(`lookups/${req.auth.uid}`), day = istDay();
  const ok = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref), d = s.exists ? s.data() : {}, n = d.day === day ? d.n || 0 : 0;
    if (n >= LOOKUPS_A_DAY) return false;
    tx.set(ref, { day, n: n + 1 }, { merge: true });
    return true;
  });
  if (!ok) throw new HttpsError("resource-exhausted", "That's enough looking up for today. Try again tomorrow.");
  const u = await getAuth().getUserByEmail(email).catch(() => null);
  if (!u) return null;
  // only people who let themselves be found (Settings › Privacy, off until switched on: approved, 13 Dec 2026);
  // the answer for everyone else is the same as for an email nobody uses
  const pk = await db.doc(`pubkeys/${u.uid}`).get();
  // the app's owner already sees everyone in Admin › Accounts, and gives Web & family by email
  if (!pk.exists || (pk.data().find !== true && req.auth.uid !== OWNER_UID.value())) return null;
  return { uid: u.uid, name: u.displayName || "Someone" };
});
