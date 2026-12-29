// The server's half of the Kite key (29 Dec 2026): the lock, one sign-in's figures, and that it only reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
const K = createRequire(import.meta.url)("../../functions/kite-core.js") as { seal(s: string, k: Buffer): { iv: string; ct: string; tag: string }; open(x: object, k: Buffer): string; today(o: object): Promise<Record<string, unknown>> };
const DAY = "2027-01-04", T = (o: object) => ({ exchange: "NSE", product: "CNC", transaction_type: "BUY", tradingsymbol: "ALPHA", quantity: 1, average_price: 400, fill_timestamp: `${DAY} 09:30:01`, ...o });
const kite = (over: Record<string, [number, object]> = {}) => { const asked: string[] = []; return { asked, ask: async (u: string, o: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
  const path = new URL(u).pathname, k = `${o.method ?? "GET"} ${path}`; asked.push(k); if (path !== "/session/token") assert.equal(o.headers?.Authorization, "token key00000:tok");
  const A: Record<string, [number, object]> = { "POST /session/token": [200, { access_token: "tok" }], "GET /trades": [200, [T({}), T({ quantity: 2, average_price: 401 }), T({ tradingsymbol: "BETA", transaction_type: "SELL", quantity: 5, average_price: 80.5 }), T({ product: "MIS" }), T({ fill_timestamp: "2027-01-03 10:00:00" }), T({ exchange: "NFO" })]],
    "GET /user/margins/equity": [200, { available: { intraday_payin: 3300, live_balance: 511.8 } }], "POST /charges/orders": [200, [{ charges: { total: 1.21 } }, { charges: { total: 14.3 } }]], "DELETE /session/token": [200, true as never], ...over };
  const [status, data] = A[k]!; return { ok: status < 400, status, json: async () => (status < 400 ? { status: "success", data } : { status: "error", ...data }) };
} }; };
const go = (f: ReturnType<typeof kite>) => K.today({ key: "key00000", secret: "sec00000", token: "req00000", day: DAY, isin: (s: string) => (s === "ALPHA" ? "INE000A01011" : ""), ask: f.ask, api: "https://kite.example" });
test("the secret opens only with the phone's lock", () => { const a = randomBytes(32), x = K.seal("s3cretvalue", a); assert.equal(K.open(x, a), "s3cretvalue"); assert.throws(() => K.open(x, randomBytes(32))); assert.ok(!JSON.stringify(x).includes("s3cret")); });
test("a day's shares in paise, charges, money in and what's left; the sign-in is ended", async () => {
  const f = kite(), r = await go(f); assert.deepEqual(r, { d: DAY, lines: [{ sym: "ALPHA", isin: "INE000A01011", ex: "NSE", side: "buy", q: 3, amt: 120200 }, { sym: "BETA", isin: "", ex: "NSE", side: "sell", q: 5, amt: 40250 }], chg: 1551, payin: 330000, live: 51180 });
  assert.equal(f.asked.at(-1), "DELETE /session/token");
});
test("no charges known: the shares still come; a refused sign-in says so, and is ended when it had begun", async () => {
  assert.equal((await go(kite({ "POST /charges/orders": [500, {}] }))).chg, null); await assert.rejects(go(kite({ "POST /session/token": [403, { error_type: "TokenException" }] })), (e: { kind?: string }) => e.kind === "TokenException");
  const f = kite({ "GET /trades": [403, { error_type: "PermissionException" }] }); await assert.rejects(go(f)); assert.equal(f.asked.at(-1), "DELETE /session/token");
});
test("it asks Kite for nothing that could place an order", () => { const s = readFileSync("functions/kite-core.js", "utf8") + readFileSync("functions/kite.js", "utf8"); assert.deepEqual([...new Set([...s.matchAll(/get\("(\/[^"]+)"/g)].map((m) => m[1]))].sort(), ["/charges/orders", "/session/token", "/trades", "/user/margins/equity"]); assert.doesNotMatch(s, /["'`]\/orders|\/gtt|\/alerts/); });
