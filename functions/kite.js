/* Today's trades from Kite with the owner's own key (owner's yes, 29 Dec 2026, mockups 64 to 67). Owner only, and only reading: the four
   addresses below are all this file ever asks Kite for. No order can be placed from here.
   Zerodha: the API secret mustn't be in a phone app. It is kept here locked with a key that only his phone has (`lock`, sent with each
   ask), so neither the server nor the phone can use it alone. Each sign-in is his own, on Kite's page; its token is used once, ended at
   once, and never kept or logged. Nothing Kite answers is stored here. */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const C = require("./prices-core");
const K = require("./kite-core");

const API = () => (process.env.FUNCTIONS_EMULATOR === "true" && process.env.KITE_API) || "https://api.kite.trade";
const KEY_RE = /^[A-Za-z0-9]{8,40}$/, istDay = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

module.exports = (OWNER_UID, genuine) => ({ kiteKey: onCall({ region: "asia-south1", memory: "256MiB", timeoutSeconds: 90, maxInstances: 1 }, async (req) => {
  if (!req.auth || req.auth.uid !== OWNER_UID.value()) throw new HttpsError("permission-denied", "This isn't switched on for your account."); genuine(req);
  const x = req.data || {}, db = getFirestore(), ref = db.doc(`kiteKey/${req.auth.uid}`);
  if (x.what === "forget") { await ref.delete(); return { ok: true }; }
  const lock = Buffer.from(String(x.lock || ""), "base64"); if (lock.length !== 32) throw new HttpsError("invalid-argument", "lock");
  if (x.what === "save") {
    if (!KEY_RE.test(x.key) || !KEY_RE.test(x.secret)) throw new HttpsError("invalid-argument", "key");
    await ref.set({ key: x.key, ...K.seal(x.secret, lock), at: FieldValue.serverTimestamp() }); return { ok: true };
  }
  if (x.what !== "today" || !/^[A-Za-z0-9]{8,64}$/.test(x.token)) throw new HttpsError("invalid-argument", "what");
  const k = (await ref.get()).data(); if (!k) throw new HttpsError("not-found", "nokey");
  let secret; try { secret = K.open(k, lock); } catch { throw new HttpsError("not-found", "nokey"); }
  const names = (await db.doc("priceNames/stk").get()).data(), by = new Map(); if (names && names.gz) for (const l of C.unpack(names.gz).split("\n")) { const f = l.split("\t"); if (f[2]) by.set(f[2], f[0]); }
  try { return await K.today({ api: API(), key: k.key, secret, token: x.token, day: istDay(), isin: (s) => by.get(s.replace(/-[A-Z]{1,2}$/, "")) || "" }); }
  catch (e) { console.warn("kite", e.kind || e.message); throw new HttpsError("failed-precondition", e.kind === "TokenException" || e.kind === "InputException" ? "token" : e.kind === "PermissionException" ? "plan" : "kite"); }
}) });
