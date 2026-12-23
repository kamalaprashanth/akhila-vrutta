/* Web & family: Google Play purchases, checked here (the app never decides by itself).
   verifyPurchase  the app sends a purchase's token; Google Play confirms it was paid, for this account, and it is
                   acknowledged (Google Play refunds purchases that are never acknowledged, within 3 days).
   webAccess       may this account use the website (and start a family space)?
   checkRefunds    once a day: purchases Google Play refunded or charged back stop counting.
   Google Play access: the functions' own service account, given access in Play Console › Users and permissions. */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { getFirestore, FieldValue, FieldPath } = require("firebase-admin/firestore");
const crypto = require("node:crypto");
const B = require("./billing-core");

const REGION = "asia-south1";
const PKG = "in.kp.akhilavrutta";
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`;
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
// the emulator tests buy with made-up tokens ("test-…"); never in the cloud
const emulated = () => process.env.FUNCTIONS_EMULATOR === "true";

async function playToken() {
  const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token?scopes=https://www.googleapis.com/auth/androidpublisher", { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`no Google Play access (${r.status})`);
  return (await r.json()).access_token;
}
async function play(path, method = "GET") {
  const r = await fetch(`${API}${path}`, { method, headers: { authorization: `Bearer ${await playToken()}`, "content-type": "application/json" }, ...(method === "POST" ? { body: "{}" } : {}), signal: AbortSignal.timeout(20000) });
  const t = await r.text();
  if (!r.ok) throw Object.assign(new Error(`Google Play said ${r.status}: ${t.slice(0, 300)}`), { status: r.status });
  return t ? JSON.parse(t) : {};
}

const mine = (db, uid) => db.collection("purchases").where("uid", "==", uid);
const UID_RE = /^[A-Za-z0-9_-]{6,128}$/;
/** An account's entitlement from its purchases and any gift, written for the rules and webAccess. */
async function recompute(db, uid) {
  const list = (await mine(db, uid).get()).docs.map((d) => d.data());
  const g = (await db.doc(`gifts/${uid}`).get()).data()?.plan;
  const e = B.withGift(B.entitlementFrom(list), g);
  await db.doc(`entitlements/${uid}`).set({ ...e, at: FieldValue.serverTimestamp() });
  return e;
}
async function hasFamily(db, uid) {
  const s = await db.doc(`entitlements/${uid}`).get();
  return s.exists && s.data().family === true;
}

module.exports = ({ OWNER_UID, genuine }) => {
  const OWNER = () => OWNER_UID.value();

  const verifyPurchase = onCall({ region: REGION, memory: "256MiB", maxInstances: 4 }, async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
    genuine(req);
    const { product, token } = req.data || {};
    if (!Object.hasOwn(B.PRODUCTS, product)) throw new HttpsError("invalid-argument", "That isn't something you can buy here.");
    if (typeof token !== "string" || token.length < 10 || token.length > 4096) throw new HttpsError("invalid-argument", "That isn't a purchase.");
    const uid = req.auth.uid, acct = sha(uid), test = emulated() && token.startsWith("test-");
    let pp;
    if (test) pp = { purchaseState: 0, acknowledgementState: 1, obfuscatedExternalAccountId: token.startsWith("test-other-") ? "someone-else" : acct, orderId: `TEST.${token}` };
    else {
      try { pp = await play(`/purchases/products/${encodeURIComponent(product)}/tokens/${encodeURIComponent(token)}`); }
      catch (e) {
        console.warn("verifyPurchase", e.message);
        if (e.status === 400 || e.status === 404 || e.status === 410) throw new HttpsError("not-found", "Google Play doesn't know this purchase.");
        throw new HttpsError("unavailable", "Couldn't check with Google Play just now. Your purchase is safe: try again in a minute (Settings › Web & family › Restore a purchase).");
      }
    }
    const why = B.checkPurchase(pp, acct);
    if (why) throw new HttpsError("failed-precondition", why);
    const db = getFirestore(), ref = db.doc(`purchases/${sha(token)}`), entRef = db.doc(`entitlements/${uid}`);
    const ent = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (s.exists && s.data().uid !== uid) throw new HttpsError("permission-denied", "This purchase belongs to another account.");
      const gift = (await tx.get(db.doc(`gifts/${uid}`))).data()?.plan;
      const others = (await tx.get(mine(db, uid))).docs.filter((d) => d.id !== ref.id).map((d) => d.data());
      if (B.PRODUCTS[product].needsWeb && !B.entitlementFrom(others).web) throw new HttpsError("failed-precondition", "Add Family is for accounts that already have Web. Google Play refunds this payment within 3 days.");
      const rec = { uid, product, order: String(pp.orderId || ""), voided: s.exists ? s.data().voided === true : false, at: s.exists ? s.data().at : FieldValue.serverTimestamp() };
      tx.set(ref, rec);
      const e = B.withGift(B.entitlementFrom([...others, rec]), gift);
      tx.set(entRef, { ...e, at: FieldValue.serverTimestamp() });
      return e;
    });
    if (!test && pp.acknowledgementState === 0) {
      await play(`/purchases/products/${encodeURIComponent(product)}/tokens/${encodeURIComponent(token)}:acknowledge`, "POST").catch((e) => console.warn("acknowledge", e.message));
    }
    return ent;
  });

  const webAccess = onCall({ region: REGION, memory: "256MiB", maxInstances: 4 }, async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
    genuine(req);
    const uid = req.auth.uid, db = getFirestore();
    const own = (await db.doc(`entitlements/${uid}`).get()).data();
    const homes = uid === OWNER() || own?.web ? [] : (await db.collection("homes").where(new FieldPath("members", uid), "==", "member").get()).docs.map((d) => d.data().members);
    return B.accessFor(uid, OWNER(), own, homes, (o) => hasFamily(db, o));
  });

  /** A purchase Google Play refunded: it stops counting, and the account's entitlement is worked out again. */
  async function revoke(db, id) {
    const ref = db.doc(`purchases/${id}`), s = await ref.get();
    if (!s.exists || s.data().voided === true) return false;
    await ref.update({ voided: true, voidedAt: FieldValue.serverTimestamp() });
    await recompute(db, s.data().uid);
    return true;
  }

  const checkRefunds = onSchedule({ schedule: "15 4 * * *", timeZone: "Asia/Kolkata", region: REGION, memory: "256MiB", timeoutSeconds: 300, maxInstances: 1 }, async () => {
    const db = getFirestore(), st = db.doc("billingStatus/voided"), now = Date.now();
    // Google Play keeps 30 days of refunds; a day of overlap each time (revoking twice changes nothing)
    const since = Math.max((await st.get()).data()?.since ?? 0, now - 29 * 864e5);
    let page = "", revoked = 0, seen = 0;
    do {
      const r = await play(`/purchases/voidedpurchases?startTime=${since}&endTime=${now}&maxResults=1000${page ? `&token=${encodeURIComponent(page)}` : ""}`);
      for (const v of r.voidedPurchases || []) { seen++; if (v.purchaseToken && (await revoke(db, sha(v.purchaseToken)))) revoked++; }
      page = r.tokenPagination?.nextPageToken || "";
    } while (page);
    await st.set({ since: now - 864e5, at: FieldValue.serverTimestamp(), seen, revoked });
  });

  /* Settings › Admin (only the app's owner): Web or Web + Family free, for family, friends and colleagues. */
  const ownerOnly = (req) => {
    if (!req.auth || req.auth.uid !== OWNER()) throw new HttpsError("permission-denied", "Only the app's owner can do this.");
    genuine(req);
  };
  const adminGiftList = onCall({ region: REGION, memory: "256MiB", maxInstances: 1 }, async (req) => {
    ownerOnly(req);
    const snap = await getFirestore().collection("gifts").get();
    return { people: snap.docs.map((d) => ({ uid: d.id, name: d.data().name || "", plan: d.data().plan, since: d.data().since?.toMillis?.() ?? 0 })).sort((a, b) => a.name.localeCompare(b.name)) };
  });
  const adminGiftSet = onCall({ region: REGION, memory: "256MiB", maxInstances: 1 }, async (req) => {
    ownerOnly(req);
    const { uid, name, plan, remove } = req.data || {};
    if (typeof uid !== "string" || !UID_RE.test(uid)) throw new HttpsError("invalid-argument", "That isn't a user ID.");
    if (uid === OWNER()) throw new HttpsError("invalid-argument", "You already have everything.");
    const db = getFirestore(), ref = db.doc(`gifts/${uid}`);
    if (remove) { await ref.delete(); await recompute(db, uid); return { ok: true }; }
    if (!B.GIFTS.includes(plan)) throw new HttpsError("invalid-argument", "Choose Web or Web + Family.");
    const old = await ref.get();
    await ref.set({ plan, name: typeof name === "string" ? name.trim().slice(0, 40) : "", since: old.exists ? old.data().since : FieldValue.serverTimestamp() });
    return { ok: true, ...(await recompute(db, uid)) };
  });

  return { verifyPurchase, webAccess, checkRefunds, adminGiftList, adminGiftSet };
};
