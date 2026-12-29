// Kite from Zerodha's emails and files (29 Dec 2026): reading each paper, and matching them with his entries. Everything is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error: a plain script, shared with the page test
import { ledRows, noteRows, shareRows } from "../android/kitepapers.mjs";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { holdGains, type GHold } from "../../app/modules/money/calc/gains.ts";
import { holdingSum } from "../../app/modules/money/calc/invest.ts";
import { unclassified } from "../../app/modules/money/paise.ts";
import { csvRows, guess, maskedRows, noPapers, readDeposit, readFunds, readLedger, readNote, readSettled, readShares, readSip, readTradebook, saleOf, take, unitsOff, walletCheck, type KiteRec, type Papers } from "../../app/modules/money/calc/kite.ts";

const AA = "INE000A01011", BB = "INE000B01022", DAY = "2026-12-03", REF = "600000000001", BUY = [[AA, "ALPHA", "B", 3, 400], [BB, "BETA", "B", 10, 80.5]];
test("a contract note: shares, trades and charges, only when its figures make each other", () => {
  const n = readNote(noteRows(DAY, BUY, 2.13))!; assert.equal(n.d, DAY); assert.equal(n.chg, 213);
  assert.deepEqual(n.lines, [{ isin: AA, sym: "ALPHA", side: "buy", q: 3, amt: 120000 }, { isin: BB, sym: "BETA", side: "buy", q: 10, amt: 80500 }]);
  assert.deepEqual(n.trades.map((t) => [t.sym, t.side, t.qty, t.price, t.note]), [["ALPHA", "buy", 3, 400, true], ["BETA", "buy", 10, 80.5, true]]);
  assert.equal(readNote(noteRows(DAY, BUY, 2.13, { broken: true })), null); assert.equal(readNote([[{ x: 1, v: "Hello" }]]), null);
  assert.equal(readNote(noteRows(DAY, [[AA, "ALPHA", "S", 2, 500]], 16))!.lines[0]!.side, "sell");
});
test("the wallet's and the shares' weekly statements", () => {
  const L = readLedger(ledRows([[DAY, "add", 2010, REF], [DAY, "bill", -2007.13]], 5))!; assert.deepEqual(L.map((l) => [l.d, l.cr - l.dr, l.bal, l.ref]), [[DAY, 201000, 201500, REF], [DAY, -200713, 787, ""]]);
  assert.equal(readLedger(ledRows([[DAY, "add", 2010, REF], [DAY, "bill", -2007.13]], 5, { broken: true })), null, "balances that don't follow");
  assert.deepEqual(readShares(shareRows([["2026-12-04", AA, "ALPHA LIMITED", 3, 13]])), [{ isin: AA, d: "2026-12-04", q: 13 }]);
});
test("the short emails", () => {
  assert.deepEqual(readDeposit("Hi, ₹3,300.00 has been deposited to Zerodha equity from account 0000 through UPI on 3 Dec 2026. Your transaction Reference number is 600000000001."), { d: DAY, amt: 330000, ref: REF, last4: "0000" });
  assert.equal(readSettled("We've transferred unused funds of Rs. 23.46 from your trading account back to your bank account"), 2346); assert.deepEqual(readSip("ALPHA NSE BUY · Qty 3 | #1 BETA NSE BUY · Qty 10"), [{ sym: "ALPHA", q: 3, side: "buy" }, { sym: "BETA", q: 10, side: "buy" }]);
});
const acc = [{ id: "h", name: "HDFC", type: "bank", opening: 5000000 }, { id: "k", name: "Kite", type: "wallet", opening: 0 }], hold = { id: "a", type: "Stock", name: "Alpha Ltd", instrument: "Alpha Ltd", platform: "Kite", px: `stk:${AA}`, openUnits: 10, openInvested: 300000, price: 450 };
const rec = (start = "2026-11-01"): KiteRec => ({ id: "kite", wallet: "k", bank: "h", start, ev: {}, led: {}, units: {} }), mk = (o: Record<string, object[]> = {}): MoneyData => new MoneyData({ accounts: acc, holdings: [hold], settings: [rec()], txns: [], ...o } as never, "2026-12-29");
const old = { id: "o", type: "transfer", date: "2026-11-01", amount: 100, accountId: "h", toAccountId: "k" };
const papers = (x: Partial<Papers> = {}): Papers => ({ ...noPapers(), notes: [readNote(noteRows(DAY, BUY, 2.13))!], dep: [{ d: DAY, amt: 201000, ref: REF }], ...x });
const led = readLedger(ledRows([[DAY, "add", 2010, REF], [DAY, "bill", -2007.13]], 1))!;
/** the papers taken, and his data after */
const go = (d: MoneyData, p: Papers) => { let n = 0; const t = take(d, d.byId<KiteRec>("settings", "kite")!, p, () => `n${++n}${d.live("txns").length}`), s: Record<string, object[]> = {}; for (const c of ["accounts", "holdings", "txns", "trades", "settings"]) { const m = new Map(d.all(c).map((r) => [r.id, r])); for (const o of [...t.ops, { c: "settings", r: t.rec }]) if (o.c === c) m.set(o.r.id, o.r as never); s[c] = [...m.values()]; } return { t, d: new MoneyData(s as never, "2026-12-29") }; };

test("nothing there yet: money in, both purchases and the charges are added; again adds nothing", () => {
  const { t, d } = go(mk({ txns: [old] }), papers({ led })); assert.equal(t.added.length, 4); assert.equal(t.asks.length, 0);
  const T = d.live("txns").filter((x) => x.id !== "o") as never as { type: string; amount: number; units?: number; instrument?: string; accountId: string }[];
  assert.deepEqual(T.map((x) => [x.type, x.amount, x.units]).sort(), [["expense", 213, undefined], ["investment", 120000, 3], ["investment", 80500, 10], ["transfer", 201000, undefined]].sort());
  assert.equal(holdingSum(d, d.byId<GHold>("holdings", "a")!).units, 13); assert.equal(d.live<GHold>("holdings").find((h) => h.name === "BETA")?.px, `stk:${BB}`);
  const w = walletCheck(d, d.byId<KiteRec>("settings", "kite")!)!; assert.deepEqual([w.kite, w.app, w.diff], [387, 387, 0]);
  const b = go(d, papers({ led })); assert.deepEqual([b.t.added, b.t.ops, b.t.matched], [[], [], []]);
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
  assert.equal(go(a.d, papers({ led })).t.added.length, 0);
});
test("the wallet's statement is the last word on charges", () => {
  const a = go(mk({ txns: [old] }), papers()), k = `chg:${DAY}`; assert.equal(a.t.rec.ev[k]!.amt, 213);
  const b = go(a.d, { ...noPapers(), led: readLedger(ledRows([[DAY, "add", 2010, REF], [DAY, "bill", -2007.2]], 1))! }), id = b.t.rec.ev[k]!.tx!; assert.equal((b.d.byId("txns", id) as never as { amount: number }).amount, 220); assert.equal(b.t.added.length, 0);
  assert.equal(go(b.d, papers()).t.rec.ev[k]!.amt, 220, "the same note again doesn't change it back");
});
test("money sent back: the notice first, the statement's line later, one entry", () => {
  const a = go(mk({ txns: [old] }), papers({ settled: [{ d: "2026-12-05", amt: 287 }] })); assert.equal(a.t.added.filter((k) => k.startsWith("out:")).length, 1);
  const b = go(a.d, { ...noPapers(), led: readLedger(ledRows([[DAY, "add", 2010, REF], [DAY, "bill", -2007.13], ["2026-12-04", "out", -2.87]], 1))! }); assert.equal(b.t.added.length, 0); assert.equal(Object.keys(b.t.rec.ev).filter((k) => k.startsWith("out:")).length, 1);
});
test("a sale: units go down, the profit is the oldest shares', long and short-term apart", () => {
  const tb = readTradebook(csvRows(`symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time\nALPHA,${AA},2025-06-02,NSE,EQ,EQ,buy,false,4,300,1,11,2025-06-02T10:00:00\nALPHA,${AA},2026-05-04,NSE,EQ,EQ,buy,false,6,300,2,12,2026-05-04T10:00:00\n`))!; assert.equal(tb.length, 2);
  const a = go(mk({ txns: [old], holdings: [{ ...hold, inclTo: "2026-10-31" }] }), { ...noPapers(), trades: tb }); assert.equal(a.d.live("trades").length, 2);
  const s = go(a.d, { ...noPapers(), notes: [readNote(noteRows("2026-12-10", [[AA, "ALPHA", "S", 5, 500]], 16))!] }), e = Object.values(s.t.rec.ev).find((x) => x.k === "sell")!;
  assert.equal(holdingSum(s.d, s.d.byId<GHold>("holdings", "a")!).units, 5); const x = saleOf(s.d, e)!; assert.deepEqual([x.paid, x.profit, x.ltq, x.stq, x.lt, x.st, x.short, x.undated], [150000, 100000, 4, 1, 80000, 20000, 0, 0]);
});
test("the same trade from an email and a Tradebook is one; profit counts it once", () => {
  const a = go(mk({ txns: [old] }), papers()), h = (d: MoneyData): number => holdGains(d, d.byId<GHold>("holdings", "a")!).units; assert.equal(h(a.d), 13);
  const b = go(a.d, { ...noPapers(), trades: readTradebook([["Symbol", "ISIN", "Trade Date", "Exchange", "Segment", "Trade Type", "Quantity", "Price", "Trade ID", "Order ID"], ["ALPHA", AA, DAY, "NSE", "EQ", "buy", 3, 400, "55500", "1200000010"]])! }); assert.equal(b.t.added.length, 0); assert.equal(b.d.live("trades").length, a.d.live("trades").length); assert.equal(h(b.d), 13);
});
test("units beside the statement, later purchases counted", () => {
  const a = go(mk({ txns: [old] }), papers({ shares: [{ isin: AA, d: "2026-12-04", q: 13 }] })), K = a.d.byId<KiteRec>("settings", "kite")!; assert.deepEqual(unitsOff(a.d, K), []); assert.deepEqual(unitsOff(a.d, { ...K, units: { [AA]: { d: "2026-12-04", q: 15, sym: "ALPHA" } } }).map((x) => [x.kite, x.app]), [[15, 13]]);
});
test("a funds statement in either order; the wallet and bank are found; the report has no figure", () => {
  const F = [["Particulars", "Posting Date", "Cost Center", "Voucher Type", "Debit", "Credit", "Net Balance"], ["Opening Balance", "", "", "", 0, 0, 1], [`Funds added using UPI with reference number ${REF}`, DAY, "", "", 0, 2010, 2011], ["Net settlement for Equity with settlement number: 1", DAY, "", "", 2007.13, 0, 3.87]];
  assert.equal(readFunds(F)!.at(-1)!.bal, 387); assert.equal(readFunds([F[0]!, F[3]!, F[2]!])!.at(-1)!.bal, 387); assert.equal(readFunds([["a"]]), null);
  assert.deepEqual(guess(mk({ txns: mine })), { wallet: "k", bank: "h" }); assert.doesNotMatch(maskedRows(noteRows(DAY, BUY, 2)), /SAMPLE|PERSON|ALPHA|ABCDE|\|[^|]*:[0-8]/);
});
const live = (o: object = {}): Papers => ({ ...noPapers(), live: { d: DAY, lines: [{ isin: "", sym: "ALPHA", side: "buy", q: 3, amt: 120000 }], chg: 90, payin: 201000, live: 81100, ...o } as never });
test("today from Kite's key, then the night's papers: the same entries, made final, never twice", () => {
  const a = go(mk({ txns: [old] }), live()), ev = a.t.rec.ev; assert.deepEqual(Object.keys(ev).sort(), [`buy:${DAY}:ALPHA`, `chg:${DAY}`, `in:${DAY}:now`]); assert.equal(ev[`chg:${DAY}`]!.est, true); assert.equal(a.t.added.length, 3);
  const more = go(a.d, live({ lines: [{ isin: "", sym: "ALPHA", side: "buy", q: 5, amt: 201000 }] })); assert.equal(more.t.added.length, 0); const tx = more.d.live("txns").find((t) => (t as never as { units?: number }).units) as never as { units: number; amount: number }; assert.deepEqual([tx.units, tx.amount], [5, 201000]);
  const b = go(a.d, papers({ notes: [readNote(noteRows(DAY, [BUY[0]], 1.02))!] })); assert.deepEqual(b.t.added, []); assert.deepEqual(Object.keys(b.t.rec.ev).sort(), [`buy:${DAY}:${AA}`, `chg:${DAY}`, `in:${REF}`]);
  assert.equal(b.t.rec.ev[`chg:${DAY}`]!.est, undefined); assert.equal((b.d.byId("txns", b.t.rec.ev[`chg:${DAY}`]!.tx!) as never as { amount: number }).amount, 102); assert.equal(b.d.live("txns").length, a.d.live("txns").length);
  assert.deepEqual(go(b.d, live()).t.ops, [], "asked again after the note: nothing changes");
});
test("today's money was two payments: each is one entry, the sum goes", () => {
  const a = go(mk({ txns: [old] }), live({ lines: [], chg: null })), b = go(a.d, { ...noPapers(), dep: [{ d: DAY, amt: 101000, ref: "r100001" }, { d: DAY, amt: 100000, ref: "r100002" }] });
  assert.deepEqual(b.d.live("txns").filter((t) => t.id !== "o").map((t) => (t as never as { amount: number }).amount).sort(), [100000, 101000]);
});
