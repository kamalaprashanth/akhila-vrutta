/* What kite.js does, without Firebase, so it can be tested alone: the lock on the secret, and the day's figures with one sign-in. */
const crypto = require("node:crypto");

function seal(secret, lock) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", lock, iv), ct = Buffer.concat([c.update(secret, "utf8"), c.final()]); return { iv: iv.toString("base64"), ct: ct.toString("base64"), tag: c.getAuthTag().toString("base64") }; }
function open(x, lock) { const d = crypto.createDecipheriv("aes-256-gcm", lock, Buffer.from(x.iv, "base64")); d.setAuthTag(Buffer.from(x.tag, "base64")); return Buffer.concat([d.update(Buffer.from(x.ct, "base64")), d.final()]).toString("utf8"); }

const paise = (v) => Math.round((+v || 0) * 100);
/** The day's shares, one line for each share and side; intraday and other segments are left out. */
function lines(trades, day, isin) {
  const m = new Map();
  for (const t of trades || []) {
    const q = +(t.quantity ?? t.filled) || 0, p = +t.average_price || 0; if (!/^(NSE|BSE)$/.test(t.exchange) || t.product !== "CNC" || !(q > 0) || !(p > 0)) continue;
    if (!String(t.fill_timestamp || t.exchange_timestamp || "").startsWith(day)) continue;
    const side = t.transaction_type === "SELL" ? "sell" : "buy", k = `${side}:${t.tradingsymbol}`, x = m.get(k) || { sym: String(t.tradingsymbol), isin: isin(String(t.tradingsymbol)), ex: t.exchange, side, q: 0, amt: 0 };
    x.q += q; x.amt += q * p * 100; m.set(k, x);
  }
  return [...m.values()].map((x) => ({ ...x, amt: Math.round(x.amt) }));
}
/** Everything for the app, with one sign-in. `ask`: fetch, or a stand-in in the tests. */
async function today({ key, secret, token, day, isin, ask = fetch, api = "https://api.kite.trade" }) {
  const H = { "X-Kite-Version": "3" }, get = async (path, o = {}) => {
    const r = await ask(api + path, { ...o, headers: { ...H, ...o.headers }, signal: AbortSignal.timeout(20000) }), j = await r.json().catch(() => ({}));
    if (!r.ok || j.status !== "success") { const e = new Error(j.error_type || `HTTP ${r.status}`); e.kind = j.error_type || ""; throw e; } return j.data;
  };
  const s = await get("/session/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ api_key: key, request_token: token, checksum: crypto.createHash("sha256").update(key + token + secret).digest("hex") }).toString() });
  const A = { Authorization: `token ${key}:${s.access_token}` };
  try {
    const [trades, m] = await Promise.all([get("/trades", { headers: A }), get("/user/margins/equity", { headers: A })]), L = lines(trades, day, isin);
    let chg = null;
    if (L.length) chg = await get("/charges/orders", { method: "POST", headers: { ...A, "Content-Type": "application/json" }, body: JSON.stringify(L.map((x, i) => ({ order_id: String(i + 1), exchange: x.ex, tradingsymbol: x.sym, transaction_type: x.side.toUpperCase(), variety: "regular", product: "CNC", order_type: "MARKET", quantity: x.q, average_price: x.amt / 100 / x.q }))) }).then((c) => paise((c || []).reduce((a, x) => a + (+(x.charges && x.charges.total) || 0), 0)), () => null);
    return { d: day, lines: L, chg, payin: paise(m.available && m.available.intraday_payin), live: paise(m.available && m.available.live_balance) };
  } finally { await ask(`${api}/session/token?${new URLSearchParams({ api_key: key, access_token: s.access_token })}`, { method: "DELETE", headers: H, signal: AbortSignal.timeout(8000) }).catch(() => {}); }
}

module.exports = { seal, open, lines, today };
