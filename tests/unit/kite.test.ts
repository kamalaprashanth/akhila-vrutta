// Kite from Console's files and the owner's key (29 Dec 2026): reading each paper, and matching them with his entries. Everything is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error: a plain script, shared with the page test
import { ledRows, shareRows } from "../android/kitepapers.mjs";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { holdGains, type GHold } from "../../app/modules/money/calc/gains.ts";
import { holdingSum } from "../../app/modules/money/calc/invest.ts";
import { unclassified } from "../../app/modules/money/paise.ts";
import { addedFromKite, effectOf, takeBack, walletAfter } from "../../app/modules/money/calc/kiteadded.ts";
import { balances } from "../../app/modules/money/calc/accounts.ts";
import { csvRows, entryOf, guess, noPapers, readFunds, readLedger, readShares, readTradebook, saleOf, take, unitsOff, walletCheck, type KiteRec, type Papers } from "../../app/modules/money/calc/kite.ts";

const AA = "INE000A01011", BB = "INE000B01022", DAY = "2026-12-03", REF = "600000000001", BUY = [[AA, "ALPHA", "B", 3, 400], [BB, "BETA", "B", 10, 80.5]];
/** A Tradebook's rows of one day. */
const tb = (day: string, L: (string | number)[][]) => readTradebook([["Symbol", "ISIN", "Trade Date", "Exchange", "Segment", "Trade Type", "Quantity", "Price", "Trade ID", "Order ID"], ...L.map(([isin, sym, s, q, p], i) => [sym, isin, day, "NSE", "EQ", s === "S" ? "sell" : "buy", q, p, `5550${i}`, `120000001${i}`])])!;
test("the wallet's and the shares' weekly statements", () => {
  const L = readLedger(ledRows([[DAY, "add", 2010, REF], [DAY, "bill", -2007.13]], 5))!; assert.deepEqual(L.map((l) => [l.d, l.cr - l.dr, l.bal, l.ref]), [[DAY, 201000, 201500, REF], [DAY, -200713, 787, ""]]);
  assert.equal(readLedger(ledRows([[DAY, "add", 2010, REF], [DAY, "bill", -2007.13]], 5, { broken: true })), null, "balances that don't follow");
  assert.deepEqual(readShares(shareRows([["2026-12-04", AA, "ALPHA LIMITED", 3, 13]])), [{ isin: AA, d: "2026-12-04", q: 13 }]);
});
const acc = [{ id: "h", name: "HDFC", type: "bank", opening: 5000000 }, { id: "k", name: "Kite", type: "wallet", opening: 0 }], hold = { id: "a", type: "Stock", name: "Alpha Ltd", instrument: "Alpha Ltd", platform: "Kite", px: `stk:${AA}`, openUnits: 10, openInvested: 300000, price: 450 };
const rec = (start = "2026-11-01"): KiteRec => ({ id: "kite", wallet: "k", bank: "h", start, ev: {}, led: {}, units: {} }), mk = (o: Record<string, object[]> = {}): MoneyData => new MoneyData({ accounts: acc, holdings: [hold], settings: [rec()], txns: [], ...o } as never, "2026-12-29");
const old = { id: "o", type: "transfer", date: "2026-11-01", amount: 100, accountId: "h", toAccountId: "k" };
const papers = (x: Partial<Papers> = {}): Papers => ({ ...noPapers(), trades: tb(DAY, BUY), led, ...x });
const led = readLedger(ledRows([[DAY, "add", 2010, REF], [DAY, "bill", -2007.13]], 1))!;
/** the papers taken, and his data after */
const go = (d: MoneyData, p: Papers) => { let n = 0; const t = take(d, d.byId<KiteRec>("settings", "kite")!, p, () => `n${++n}${d.live("txns").length}`), s: Record<string, object[]> = {}; for (const c of ["accounts", "holdings", "txns", "trades", "settings"]) { const m = new Map(d.all(c).map((r) => [r.id, r])); for (const o of [...t.ops, { c: "settings", r: t.rec }]) if (o.c === c) m.set(o.r.id, o.r as never); s[c] = [...m.values()]; } return { t, d: new MoneyData(s as never, "2026-12-29") }; };

test("nothing there yet: money in, both purchases and the charges are added; again adds nothing", () => {
  const { t, d } = go(mk({ txns: [old] }), papers()); assert.equal(t.added.length, 4); assert.equal(t.asks.length, 0);
  const T = d.live("txns").filter((x) => x.id !== "o") as never as { type: string; amount: number; units?: number; instrument?: string; accountId: string }[];
  assert.deepEqual(T.map((x) => [x.type, x.amount, x.units]).sort(), [["expense", 213, undefined], ["investment", 120000, 3], ["investment", 80500, 10], ["transfer", 201000, undefined]].sort());
  assert.equal(holdingSum(d, d.byId<GHold>("holdings", "a")!).units, 13); assert.equal(d.live<GHold>("holdings").find((h) => h.name === "BETA")?.px, `stk:${BB}`);
  const w = walletCheck(d, d.byId<KiteRec>("settings", "kite")!)!; assert.deepEqual([w.kite, w.app, w.diff], [387, 387, 0]);
  const b = go(d, papers()); assert.deepEqual([b.t.added, b.t.ops, b.t.matched], [[], [], []]);
  assert.deepEqual(unclassified("settings", d.byId("settings", "kite")!), [], "every figure in the record is known to the money store");
});
const mine = [old, { id: "1", type: "transfer", date: DAY, amount: 201000, accountId: "h", toAccountId: "k" }, { id: "2", type: "investment", date: "2026-12-04", amount: 120000, units: 3, instrument: "Alpha Ltd", accountId: "k" }];
test("what he had already is matched, not added again; an entry without units gets them", () => {
  const { t, d } = go(mk({ txns: [...mine.slice(0, 2), { ...mine[2], units: undefined }] }), papers()); assert.equal(t.matched.length, 2); assert.equal(t.added.length, 2); assert.equal((d.byId("txns", "2") as never as { units: number }).units, 3);
});
test("nearly the same amount is asked, never added", () => {
  const { t } = go(mk({ txns: [old, { ...mine[1], amount: 200000 }] }), papers()); assert.deepEqual(t.asks.map((a) => [a.key, a.tx.id]), [[`in:${REF}`, "1"]]); assert.ok(!t.added.includes(`in:${REF}`)); assert.equal(t.rec.ask?.[`in:${REF}`], "1");
});
test("before the wallet's first day here nothing is added by itself; undone stays undone", () => {
  const d0 = mk({ settings: [rec("2026-12-10")] }), a = go(d0, papers()); assert.deepEqual([a.t.added, a.t.ops.filter((o) => o.c === "txns")], [[], []]); assert.ok(Object.values(a.t.rec.ev).every((e) => e.no));
  assert.equal(go(a.d, papers()).t.added.length, 0);
});
test("the Funds statement and the Tradebook in either order: the same charges; a corrected statement corrects the entry", () => {
  const k = `chg:${DAY}`, L = { ...noPapers(), led }, T = { ...noPapers(), trades: tb(DAY, BUY) }, a = go(go(mk({ txns: [old] }), L).d, T), b = go(go(mk({ txns: [old] }), T).d, L); for (const x of [a, b]) { assert.equal(x.t.rec.ev[k]!.amt, 213); assert.equal(walletCheck(x.d, x.d.byId<KiteRec>("settings", "kite")!)!.diff, 0); }
  const c = go(b.d, { ...noPapers(), led: readLedger(ledRows([[DAY, "add", 2010, REF], [DAY, "bill", -2007.2]], 1))! }); assert.equal((c.d.byId("txns", c.t.rec.ev[k]!.tx!) as never as { amount: number }).amount, 220); assert.equal(c.t.added.length, 0); assert.equal(go(c.d, T).t.rec.ev[k]!.amt, 220);
  assert.equal(go(go(mk({ txns: [old] }), L).d, { ...noPapers(), trades: tb(DAY, [BUY[0]!]) }).t.rec.ev[k], undefined, "a trade of the day is missing: its price isn't taken for charges");
});
test("money sent back is one entry", () => {
  const p = { ...noPapers(), led: readLedger(ledRows([[DAY, "add", 2010, REF], ["2026-12-04", "out", -2.87]], 1))! }, a = go(mk({ txns: [old] }), p); assert.equal(a.t.added.filter((k) => k.startsWith("out:")).length, 1); assert.equal(go(a.d, p).t.added.length, 0);
});
test("a sale: units go down, the profit is the oldest shares', long and short-term apart", () => {
  const T0 = readTradebook(csvRows(`symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time\nALPHA,${AA},2025-06-02,NSE,EQ,EQ,buy,false,4,300,1,11,2025-06-02T10:00:00\nALPHA,${AA},2026-05-04,NSE,EQ,EQ,buy,false,6,300,2,12,2026-05-04T10:00:00\n`))!; assert.equal(T0.length, 2);
  const a = go(mk({ txns: [old], holdings: [{ ...hold, inclTo: "2026-10-31" }] }), { ...noPapers(), trades: T0 }); assert.equal(a.d.live("trades").length, 2);
  const s = go(a.d, { ...noPapers(), trades: tb("2026-12-10", [[AA, "ALPHA", "S", 5, 500]]) }), e = Object.values(s.t.rec.ev).find((x) => x.k === "sell")!;
  assert.equal(holdingSum(s.d, s.d.byId<GHold>("holdings", "a")!).units, 5); const x = saleOf(s.d, e)!; assert.deepEqual([x.paid, x.profit, x.ltq, x.stq, x.lt, x.st, x.short, x.undated], [150000, 100000, 4, 1, 80000, 20000, 0, 0]);
});
test("the same trade from two files is one; profit counts it once", () => {
  const a = go(mk({ txns: [old] }), papers()), h = (d: MoneyData): number => holdGains(d, d.byId<GHold>("holdings", "a")!).units; assert.equal(h(a.d), 13);
  const b = go(a.d, { ...noPapers(), trades: readTradebook([["Symbol", "ISIN", "Trade Date", "Exchange", "Segment", "Trade Type", "Quantity", "Price", "Trade ID", "Order ID"], ["ALPHA", AA, DAY, "NSE", "EQ", "buy", 3, 400, "55500", "1200000010"]])! }); assert.equal(b.t.added.length, 0); assert.equal(b.d.live("trades").length, a.d.live("trades").length); assert.equal(h(b.d), 13);
});
test("units beside the statement, later purchases counted", () => {
  const a = go(mk({ txns: [old] }), papers({ shares: [{ isin: AA, d: "2026-12-04", q: 13 }] })), K = a.d.byId<KiteRec>("settings", "kite")!; assert.deepEqual(unitsOff(a.d, K), []); assert.deepEqual(unitsOff(a.d, { ...K, units: { [AA]: { d: "2026-12-04", q: 15, sym: "ALPHA" } } }).map((x) => [x.kite, x.app]), [[15, 13]]);
});
test("a funds statement in either order; the wallet and bank are found", () => {
  const F = [["Particulars", "Posting Date", "Cost Center", "Voucher Type", "Debit", "Credit", "Net Balance"], ["Opening Balance", "", "", "", 0, 0, 1], [`Funds added using UPI with reference number ${REF}`, DAY, "", "", 0, 2010, 2011], ["Net settlement for Equity with settlement number: 1", DAY, "", "", 2007.13, 0, 3.87]];
  assert.equal(readFunds(F)!.at(-1)!.bal, 387); assert.equal(readFunds([F[0]!, F[3]!, F[2]!])!.at(-1)!.bal, 387); assert.equal(readFunds([["a"]]), null);
  assert.deepEqual(guess(mk({ txns: mine })), { wallet: "k", bank: "h" });
});
const live = (o: object = {}): Papers => ({ ...noPapers(), live: { d: DAY, lines: [{ isin: "", sym: "ALPHA", side: "buy", q: 3, amt: 120000 }], chg: 90, payin: 201000, live: 81100, ...o } as never });
test("today from Kite's key, then Console's files: the same entries, made final, never twice", () => {
  const a = go(mk({ txns: [old] }), live()), ev = a.t.rec.ev; assert.deepEqual(Object.keys(ev).sort(), [`buy:${DAY}:ALPHA`, `chg:${DAY}`, `in:${DAY}:now`]); assert.equal(ev[`chg:${DAY}`]!.est, true); assert.equal(a.t.added.length, 3);
  const more = go(a.d, live({ lines: [{ isin: "", sym: "ALPHA", side: "buy", q: 5, amt: 201000 }] })); assert.equal(more.t.added.length, 0); const tx = more.d.live("txns").find((t) => (t as never as { units?: number }).units) as never as { units: number; amount: number }; assert.deepEqual([tx.units, tx.amount], [5, 201000]);
  const b = go(a.d, { ...noPapers(), trades: tb(DAY, [BUY[0]!]), led: readLedger(ledRows([[DAY, "add", 2010, REF], [DAY, "bill", -1201.02]], 1))! }); assert.deepEqual(b.t.added, []); assert.deepEqual(Object.keys(b.t.rec.ev).sort(), [`buy:${DAY}:${AA}`, `chg:${DAY}`, `in:${REF}`]);
  assert.equal(b.t.rec.ev[`chg:${DAY}`]!.est, undefined); assert.equal((b.d.byId("txns", b.t.rec.ev[`chg:${DAY}`]!.tx!) as never as { amount: number }).amount, 102); assert.equal(b.d.live("txns").length, a.d.live("txns").length);
  assert.deepEqual(go(b.d, live()).t.ops, [], "asked again after the files: nothing changes");
});
test("today's money was two payments: each is one entry, the sum goes", () => {
  const a = go(mk({ txns: [old] }), live({ lines: [], chg: null })), b = go(a.d, { ...noPapers(), led: readLedger(ledRows([[DAY, "add", 1010, "600000000021"], [DAY, "add", 1000, "600000000022"]], 1))! });
  assert.deepEqual(b.d.live("txns").filter((t) => t.id !== "o").map((t) => (t as never as { amount: number }).amount).sort(), [100000, 101000]);
});

/** d with these records in place */
const over = (d: MoneyData, ops: { c: string; r: object }[]): MoneyData => { const s: Record<string, object[]> = {}; for (const c of ["accounts", "holdings", "txns", "trades", "settings"]) { const m = new Map(d.all(c).map((r) => [r.id, r as object])); for (const o of ops) if (o.c === c) m.set((o.r as { id: string }).id, o.r); s[c] = [...m.values()]; } return new MoneyData(s as never); };
test("what was added from Kite: older steps and dividends are ticked, his own never shown, and taking them back restores the balances to the paisa", () => {
  const { d } = go(mk({ txns: [old] }), papers()), K = d.byId<KiteRec>("settings", "kite")!, was = balances(d);
  // three older steps he added by hand: the money, a share he holds and a new one; a dividend; and one dividend already marked
  const E1 = { "in:x": { k: "in", d: "2026-06-04", amt: 500000 }, [`buy:2026-05-19:${AA}`]: { k: "buy", d: "2026-05-19", amt: 240000, isin: AA, sym: "ALPHA", q: 2 }, "buy:2026-05-20:NEW": { k: "buy", d: "2026-05-20", amt: 10000, sym: "NEWCO", q: 1 } } as KiteRec["ev"], keys = Object.keys(E1);
  const nh = { id: "nh", type: "Stock", name: "NEWCO", instrument: "NEWCO", platform: "Kite", openUnits: 0, openInvested: 0, price: 100, priceDate: "2026-05-20" }, H = [undefined, d.byId<GHold>("holdings", "a"), nh as unknown as GHold], T = keys.map((k, i) => entryOf(d, K, E1[k]!, `x${i}`, H[i]));
  const bad = over(d, [...T.map((r) => ({ c: "txns", r })), { c: "holdings", r: nh }, { c: "txns", r: { id: "dv", type: "income", date: "2026-09-17", amount: 12000, accountId: "h", src: "kite", note: "Alpha dividend" } }, { c: "txns", r: { id: "dh", type: "income", date: "2026-09-18", amount: 9900, accountId: "h", src: "kite", hist: true } }, { c: "settings", r: { ...K, ev: { ...K.ev, ...Object.fromEntries(keys.map((k, i) => [k, { ...E1[k]!, tx: `x${i}`, no: false }])) } } }]);
  const A = addedFromKite(bad); assert.deepEqual(A.filter((x) => x.tick).map((x) => [x.id, x.group]).sort(), [["dv", "div"], ["x0", "old"], ["x1", "old"], ["x2", "old"]]); assert.equal(A.filter((x) => x.group === "app").length, 4); assert.ok(!A.some((x) => x.id === "o" || x.id === "dh"));
  const P = A.filter((x) => x.tick); assert.deepEqual(effectOf(bad, P).map((x) => [x.id, x.eff]), [["h", -488000], ["k", 250000]]); assert.equal(walletAfter(bad, P)!.diff, 0); assert.notEqual(walletAfter(bad, [])!.diff, 0);
  const R = takeBack(bad, P), fixed = over(bad, R.ops); assert.deepEqual([balances(fixed).get("h"), balances(fixed).get("k")], [was.get("h"), was.get("k")]); assert.deepEqual([R.out, R.kept], [3, 1]);
  assert.equal((fixed.byId("txns", "dv") as never as { hist: boolean }).hist, true); assert.ok(!fixed.live("holdings").some((h) => h.id === "nh"), "the holding made for it goes too"); assert.ok(fixed.live("holdings").some((h) => h.id === "a")); assert.ok(addedFromKite(fixed).every((x) => !x.tick));
  assert.equal(go(fixed, papers()).t.added.length, 0, "loading the files again doesn't bring them back");
  const undone = over(fixed, R.back); assert.deepEqual([...balances(undone)], [...balances(bad)]); assert.equal(addedFromKite(undone).length, A.length);
});
test("the same money typed another way is pointed out, never ticked", () => {
  const { d } = go(mk({ txns: [old, { id: "sp", type: "investment", date: "2026-12-02", amount: 201000, instrument: "Shares", accountId: "h", note: "zerodha" }] }), papers()), x = addedFromKite(d).find((a) => a.ev?.k === "in")!; assert.equal(x.twin?.id, "sp"); assert.equal(x.tick, false);
});
