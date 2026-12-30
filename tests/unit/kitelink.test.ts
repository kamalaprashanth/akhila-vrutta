// HDFC → Kite wallet → stock, and each dividend with its stock (30 Dec 2026). Made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { balances } from "../../app/modules/money/calc/accounts.ts";
import { MoneyData, type Rec } from "../../app/modules/money/calc/data.ts";
import { holdingSum } from "../../app/modules/money/calc/invest.ts";
import { kiteRec, take } from "../../app/modules/money/calc/kite.ts";
import { allDivs, directs, kiteSays, links, linkOlder, looseDivs, olders, pathOf, paysOf, stepOf, viaWallet } from "../../app/modules/money/calc/kitelink.ts";
import { divRows, takeDivs } from "../../app/modules/money/calc/kitediv.ts";
import { fifo } from "../../app/modules/money/calc/gains.ts";
import { taxYear } from "../../app/modules/money/calc/tax.ts";
import { unclassified } from "../../app/modules/money/paise.ts";
const AA = "INE000A01011", BB = "INE000B01022", NOW = "2026-12-29";
const buy = (d: string, sym: string, isin: string, q: number, amt: number, o: object = {}) => ({ k: "buy", d, sym, isin, q, amt, ...o });
const EV = { o1: buy("2026-09-08", "ALPHA", AA, 2, 70000, { no: true }), o2: buy("2026-09-08", "BETA", BB, 5, 45000, { no: true }), n1: buy("2026-10-15", "ALPHA", AA, 3, 111000, { no: true }), n2: buy("2026-10-16", "ALPHA", AA, 1, 38000, { no: true }), n3: buy("2026-10-15", "BETA", BB, 10, 92000, { no: true, tx: "i2", own: true }), d1: buy("2026-12-10", "ALPHA", AA, 4, 160000, { tx: "k1" }), d2: buy("2026-12-10", "BETA", BB, 7, 63000, { tx: "k2" }) };
const T = [
  { id: "x1", type: "expense", date: "2026-09-08", amount: 120000, accountId: "h", categoryId: "st", hist: true },
  { id: "i1", type: "investment", date: "2026-10-15", amount: 150000, units: 4, accountId: "h", instrument: "Alpha Ltd", invType: "Stock" }, { id: "i2", type: "investment", date: "2026-10-15", amount: 90000, units: 10, accountId: "h", instrument: "Beta Foods", invType: "Stock" },
  { id: "t1", type: "transfer", date: "2026-12-10", amount: 230000, accountId: "h", toAccountId: "w" }, { id: "k1", type: "investment", date: "2026-12-10", amount: 160000, units: 4, accountId: "w", instrument: "Alpha Ltd", invType: "Stock" }, { id: "k2", type: "investment", date: "2026-12-10", amount: 63000, units: 7, accountId: "w", instrument: "Beta Foods", invType: "Stock" },
  { id: "v1", type: "income", date: "2026-08-20", amount: 24000, accountId: "h", categoryId: "st", hist: true }, { id: "v2", type: "income", date: "2026-07-20", amount: 5000, accountId: "h", categoryId: "st", note: "Beta", hist: true }, { id: "v3", type: "income", date: "2026-07-25", amount: 700, accountId: "h", categoryId: "st", hist: true }];
const K = { id: "kite", wallet: "w", bank: "h", start: "2026-12-10", ev: EV, led: {}, units: {} };
const base = { categories: [{ id: "dv", name: "Dividends", kind: "income" }, { id: "st", name: "Stocks" }], accounts: [{ id: "h", name: "HDFC", type: "bank", opening: 1000000 }, { id: "w", name: "Kite", type: "wallet", opening: 5000 }], settings: [K, { id: "kdiv", list: { a: { d: "2026-07-16", isin: AA, sym: "ALPHA", q: 30, amt: 24000 } }, fys: {} }], txns: T,
  holdings: [{ id: "a", type: "Stock", name: "Alpha Ltd", instrument: "Alpha Ltd", platform: "Kite", px: `stk:${AA}`, openUnits: 30, openInvested: 900000, inclTo: "2026-11-01", price: 400 }, { id: "b", type: "Stock", name: "Beta Foods", instrument: "Beta Foods", platform: "Kite", px: `stk:${BB}`, openUnits: 15, openInvested: 130000, inclTo: "2026-11-01", price: 90 }] };
const mk = (o: object = {}) => new MoneyData({ ...structuredClone(base), ...o } as never, NOW);
const put = (d: MoneyData, L: { c: string; r: Rec }[]): MoneyData => new MoneyData(Object.fromEntries(Object.keys(base).map((c) => { const m = new Map(d.all(c).map((r) => [r.id, r])); for (const x of L) if (x.c === c) m.set(x.r.id, x.r); return [c, [...m.values()]]; })) as never, NOW);
let n = 0; const id = () => `new${++n}`, B = (d: MoneyData) => [balances(d).get("h"), balances(d).get("w")], H = (d: MoneyData) => d.live("holdings").map((h) => { const x = holdingSum(d, h as never); return [x.units, x.inv]; });

test("what's linked by itself, and what is asked", () => {
  const d = mk(), L = links(d); assert.deepEqual([L.direct.length, L.older.length, L.loose.length], [1, 1, 2]); assert.deepEqual(L.loose.map((x) => [x.t.id, x.pick.map((p) => p.h.id)]), [["v3", []], ["v2", ["b"]]]); assert.deepEqual([L.buys.n, L.buys.amt, L.moves.n, L.divs.n], [2, 223000, 1, 1]); assert.equal(L.all, L.done + L.ask);
  assert.deepEqual(directs(d)[0]!.E.map(([k]) => k).sort(), ["n1", "n2", "n3"]); assert.equal(olders(d)[0]!.spent, 115000);
});
test("purchases put through the wallet: Kite's figures, and no balance or holding changes; Undo", () => {
  const d = mk(), F = viaWallet(d, directs(d)[0]!, id)!; assert.deepEqual([F.hdfc, F.opening], [0, 1000]); const a = put(d, F.ops); assert.deepEqual(B(a), B(d)); assert.deepEqual(H(a), H(d)); assert.equal(links(a).direct.length, 0);
  const W = a.live<{ id: string; type?: string; accountId?: string; date?: string; amount?: number; src?: string; instrument?: string }>("txns").filter((t) => t.type === "investment" && t.accountId === "w" && t.date! < "2026-12-01"); assert.deepEqual(W.map((t) => t.amount).sort(), [111000, 38000, 92000].sort()); assert.ok(W.every((t) => !t.src));
  const P = pathOf(a, "n1")!; assert.equal(P.pay?.amount, 240000); assert.deepEqual(P.sibs.map(([k]) => k).sort(), ["n2", "n3"]); const back = put(a, F.back); assert.deepEqual(B(back), B(d)); assert.equal(links(back).direct.length, 1);
});
test("with the Funds statement the transfer is Kite's own, and the bank's balance stays", () => {
  const d = mk({ settings: [{ ...K, ev: { ...EV, in1: { k: "in", d: "2026-10-14", amt: 245000, no: true } } }] }), F = viaWallet(d, directs(d)[0]!, id)!, a = put(d, F.ops); assert.equal(F.hdfc, 5000); assert.deepEqual(F.moves, [{ d: "2026-10-14", amt: 245000 }]); assert.equal(B(a)[0], B(d)[0], "his bank balance is right as it is"); assert.equal(B(a)[1], B(d)[1]);
});
test("a Funds statement after that sets the starting balance with the older steps counted", () => {
  const d = mk(), a = put(d, viaWallet(d, directs(d)[0]!, id)!.ops), l = (day: string, text: string, dr: number, cr: number, bal: number) => ({ d: day, text, dr, cr, bal, ref: "" });
  const R = take(a, kiteRec(a)!, { trades: [], shares: [], led: [l("2026-12-01", "Opening", 0, 0, 7000), l("2026-12-10", "Funds added", 0, 230000, 237000), l("2026-12-11", "Net settlement for Equity", 223000, 0, 14000)] } as never, id), b = put(a, R.ops); assert.equal(balances(b).get("w"), 14000); assert.equal(R.added.length, 0);
});
test("one older payment for several shares: linked, nothing else changes", () => {
  const d = mk(), r = linkOlder(kiteRec(d)!, olders(d)[0]!), a = mk({ settings: [r, base.settings[1]] }); assert.deepEqual(B(a), B(d)); assert.equal(olders(a).length, 0); assert.equal(links(a).pays.steps, 2); assert.equal(pathOf(a, "o1")!.pay?.id, "x1"); assert.deepEqual(kiteSays(a, "x1"), ["Linked to Kite", "Paid for Alpha Ltd, Beta Foods"]); assert.deepEqual(unclassified("settings", r), []);
});
test("dividends kept under Stocks: on the stock's page and in tax, once; his answer wins", () => {
  const d = mk(), of = (x: MoneyData) => Object.fromEntries(allDivs(x).map((v) => [v.t.id, v.hid])); assert.equal(of(d).v1, "a"); assert.equal(of(d).v3, undefined); assert.deepEqual(kiteSays(d, "v1"), ["Matches Kite", "₹8 a share, 30 shares"]);
  const no = mk({ txns: T.map((t) => (t.id === "v3" ? { ...t, divOf: "" } : t.id === "v2" ? { ...t, divOf: "b" } : t)) }); assert.equal(looseDivs(no).length, 0); assert.equal(of(no).v3, undefined); assert.equal(of(no).v2, "b"); assert.equal(taxYear(no, 2026, () => 0).indDiv, 29000);
});
test("a step of a stock's history, and where its money came from", () => {
  const d = mk(), h = d.byId("holdings", "a") as never; assert.equal(stepOf(d, h, "buy", "2026-12-10", 4, "k1"), "d1"); assert.equal(stepOf(d, h, "buy", "2020-01-01", 4, ""), ""); const P = pathOf(d, "d1")!; assert.equal(P.pay?.id, "t1"); assert.deepEqual(P.sibs.map(([k]) => k), ["d2"]); assert.deepEqual(kiteSays(d, "k1"), ["Matches Kite", "4 shares at ₹400"]);
});
test("the same statement twice in one go counts once; charges left twice by an older version go", () => {
  const l = (day: string, text: string, dr: number, cr: number, bal: number) => ({ d: day, text, dr, cr, bal, ref: "" }), one = [l("2026-12-01", "Demat charges for a quarter", 5000, 0, 9000), l("2026-12-10", "Funds added", 0, 230000, 239000), l("2026-12-10", "Net settlement for Equity", 223400, 0, 15600)];
  const d = mk({ settings: [{ ...K, ev: { ...EV, "fee:2026-12-01:5000": { k: "chg", d: "2026-12-01", amt: 5000, sym: "x", no: true }, "fee:2026-12-01:5000:1": { k: "chg", d: "2026-12-01", amt: 5000, sym: "x", no: true } } }] }), R = take(d, kiteRec(d)!, { trades: [], shares: [], led: [...one, ...one] } as never, id), b = put(d, R.ops);
  assert.equal(R.rec.ev["fee:2026-12-01:5000:1"], undefined); assert.ok(R.rec.ev["fee:2026-12-01:5000"]); assert.equal(R.rec.ev["chg:2026-12-10"]?.amt, 400); assert.equal(R.rec.bill!["2026-12-10"], -223400); assert.equal(balances(b).get("w"), 15600);
});
test("an older payment that Kite's statement has to the rupee is linked by itself", () => {
  const d = mk({ settings: [{ ...K, ev: { ...EV, inA: { k: "in", d: "2026-09-08", amt: 120000, no: true } } }, base.settings[1]] }); assert.equal(olders(d).length, 0); assert.deepEqual(paysOf(d).x1?.sort(), ["inA", "o1", "o2"]); assert.equal(pathOf(d, "o2")!.sibs.length, 1); assert.equal(links(d).pays.steps, 2);
});
const divs = (list: object, txns: object[], holdings: object[] = base.holdings) => mk({ settings: [{ id: "kdiv", list, fys: {} }], txns, holdings });
test("a dividend file without ISINs still finds the stock, also with Zerodha's marks on the symbol", () => {
  const H = [{ ...base.holdings[0]!, name: "ALPHA", instrument: "ALPHA" }, { ...base.holdings[1]!, name: "BETA (Kite)", instrument: "Beta Foods" }], q = (sym: string, amt: number) => ({ d: "2026-07-16", isin: "", sym, q: 10, amt });
  const d = divs({ a: q("ALPHA#", 24000), b: q("BETA6", 5100) }, [{ ...T[6]! }, { ...T[7]!, amount: 5100, note: "" }], H); assert.deepEqual(allDivs(d).map((x) => [x.t.id, x.hid]), [["v1", "a"], ["v2", "b"]]); assert.equal(looseDivs(d).length, 0);
  const r = takeDivs({ id: "kdiv", list: { a: q("ALPHA#", 24000) }, fys: {} } as never, [{ ...q("ALPHA#", 24000), isin: AA }], NOW); assert.deepEqual([r.added.length, Object.keys(r.rec.list).length, r.rec.list.a!.isin], [0, 1, AA]);
});
test("several that came as one older entry: found when only one way adds up, on each stock's page, taxed once", () => {
  const x = (sym: string, isin: string, d: string, amt: number) => ({ d, isin, sym, q: 1, amt }), D = { a: x("ALPHA", AA, "2026-07-16", 3100), b: x("BETA", BB, "2026-07-18", 4700) }, lump = { id: "l1", type: "income", date: "2026-08-20", amount: 7800, accountId: "h", categoryId: "dv", hist: true };
  const d = divs(D, [lump]); assert.deepEqual(divRows(d).map((r) => [r.state, r.part, r.tx?.id]), [["in", true, "l1"], ["in", true, "l1"]]); assert.equal(taxYear(d, 2026, () => 0).indDiv, 7800); assert.equal(looseDivs(d).length, 0);
  assert.ok(divRows(divs(D, [{ ...lump, amount: 9000 }])).every((r) => !r.tx)); assert.ok(divRows(divs({ ...D, c: x("BETA", BB, "2026-07-20", 4700) }, [lump])).every((r) => !r.tx), "two ways: not guessed");
});
test("a business split off takes its part of the cost, for shares held that day only", () => {
  const o = [{ d: "2025-01-06", keep: 0.8, to: "X" }], b = (d: string, q: number, p: number, side = "buy") => ({ d, side, q, p, src: "broker", id: d + side }) as never;
  const f = fifo([b("2024-01-01", 2, 10000), b("2024-06-01", 1, 11000, "sell"), b("2025-01-06", 1, 9000), b("2025-02-01", 1, 9500)], o); assert.deepEqual(f.open.map((l) => l.p), [8000, 9000, 9500]); assert.equal(f.sold[0]!.cost, 10000); assert.equal(fifo([b("2024-01-01", 1, 10000), b("2025-03-01", 1, 9000, "sell")], o).sold[0]!.cost, 8000);
});
test("a dividend matched by hand to a bigger entry is a part of it", () => {
  const d = divs({ a: { d: "2026-07-16", isin: AA, sym: "ALPHA", q: 1, amt: 3100, pin: "l1" } }, [{ id: "l1", type: "income", date: "2026-08-20", amount: 7800, accountId: "h", categoryId: "dv" }]), r = divRows(d)[0]!; assert.deepEqual([r.state, r.part, r.tds], ["in", true, 0]); assert.equal(taxYear(d, 2026, () => 0).indDiv, 7800);
});
