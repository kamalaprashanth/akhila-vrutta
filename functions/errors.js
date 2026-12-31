/* Error reports (review 3 Dec 2026): when the app breaks on someone's phone or browser, what broke reaches the
   app's owner, never anyone's data. The app sends only an error's message and where in the code it happened;
   long numbers and email addresses are blanked here as well. The same error is counted, not stored again. */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const crypto = require("node:crypto");

const REGION = "asia-south1";
const scrub = (s, n) => String(s ?? "").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "@").replace(/\d{4,}/g, "#").slice(0, n);

module.exports = ({ OWNER_UID, genuine = () => {} }) => {
  const logError = onCall({ region: REGION, memory: "256MiB", maxInstances: 2 }, async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
    genuine(req);
    const d = req.data || {};
    const msg = scrub(d.msg, 300), where = scrub(d.where, 200), stack = scrub(d.stack, 1500);
    if (!msg) return { ok: false };
    const plat = d.plat === "android" ? "android" : "web", ver = String(d.ver ?? "").replace(/[^\w.-]/g, "").slice(0, 20), page = scrub(d.page, 40);
    const db = getFirestore();
    // a few hundred kinds at most: past that, new kinds wait until the owner clears the list
    const known = await db.doc(`errors/${crypto.createHash("sha256").update(`${plat}|${msg}|${where}`).digest("hex").slice(0, 32)}`).get();
    if (!known.exists && (await db.collection("errors").count().get()).data().count >= 300) return { ok: false };
    const id = crypto.createHash("sha256").update(`${plat}|${msg}|${where}`).digest("hex").slice(0, 32);
    const who = crypto.createHash("sha256").update(req.auth.uid).digest("hex").slice(0, 12);
    await db.doc(`errors/${id}`).set({
      msg, where, stack, plat, ver, page, n: FieldValue.increment(1), last: FieldValue.serverTimestamp(),
      who: FieldValue.arrayUnion(who),
      // marked as fixed (approved 31 Dec 2026), and it still happens on a version other than the one it was fixed for: open again
      ...(known.exists && known.data().fixed && known.data().fixedVer !== ver ? { fixed: FieldValue.delete(), back: true } : {}),
    }, { merge: true });
    return { ok: true };
  });

  const adminErrors = onCall({ region: REGION, memory: "256MiB", maxInstances: 1 }, async (req) => {
    if (!req.auth || req.auth.uid !== OWNER_UID.value()) throw new HttpsError("permission-denied", "Only the app's owner can do this.");
    const db = getFirestore();
    if (req.data && req.data.clear) {
      const all = await db.collection("errors").get();
      await Promise.all(all.docs.map((d) => d.ref.delete()));
      return { ok: true, errors: [] };
    }
    if (req.data && (req.data.fixed || req.data.open)) {
      const id = String(req.data.fixed || req.data.open);
      if (!/^[0-9a-f]{32}$/.test(id)) throw new HttpsError("invalid-argument", "Which error?");
      const ref = db.doc(`errors/${id}`), was = await ref.get();
      if (!was.exists) throw new HttpsError("not-found", "It isn't in the list any more.");
      await ref.set(req.data.fixed ? { fixed: FieldValue.serverTimestamp(), fixedVer: was.data().ver || "", back: FieldValue.delete() } : { fixed: FieldValue.delete(), fixedVer: FieldValue.delete() }, { merge: true });
    }
    const snap = await db.collection("errors").orderBy("last", "desc").limit(30).get();
    return { errors: snap.docs.map((x) => { const e = x.data(); return { id: x.id, fixed: e.fixed?.toMillis?.() ?? 0, back: !!e.back, msg: e.msg, where: e.where, plat: e.plat, ver: e.ver, page: e.page, n: e.n || 1, people: (e.who || []).length, last: e.last?.toMillis?.() ?? 0 }; }) };
  });

  return { logError, adminErrors };
};
