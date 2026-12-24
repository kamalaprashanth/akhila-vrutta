// Investments, worked out by hand (24 Dec 2026: the least-tested money sums got their own checks).
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { epfCalc, epfInfo, holdingFor, holdingSum, invTypeOf, netWorth, npsCalc, npsKey, ppfCalc, ppfInfo, type Holding } from "../../app/modules/money/calc/invest.ts";

const near = (a: number, b: number, by = 1): void => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const buy = (id: string, instrument: string, amount: number, date: string, more = {}) => ({ id, type: "investment", instrument, amount, date, ...more });
const data = (h: object, txns: object[] = [], today = "2026-12-24") => new MoneyData({ holdings: [{ id: "h", ...h }], txns } as never, today);
const H = (d: MoneyData): Holding => d.byId<Holding>("holdings", "h")!;

test("a fund: units × price, what went in, and the gain; charges and buys before the start are handled", () => {
  const d = data({ type: "Mutual Fund", name: "Flexi", openInvested: 1000000, openUnits: 100, inclTo: "2026-01-31", price: 150, priceDate: "2026-12-23" },
    [buy("a", "flexi", 500000, "2026-01-10", { units: 50 }), buy("b", "Flexi ", 280000, "2026-06-10", { units: 20 }), buy("c", "Other", 900000, "2026-06-10", { units: 9 })]);
  const x = holdingSum(d, H(d));
  assert.equal(x.units, 120); assert.equal(x.inv, 1280000); assert.equal(x.value, 1800000); assert.equal(x.gain, 520000);
  near(x.pct, 40.625, 1e-9); assert.equal(x.lastBuy, "2026-06-10"); assert.equal(x.age, 1);
});
test("a buy with no units yet counts at what was paid, until the units are updated", () => {
  const h = { type: "Stock", name: "ABC", openInvested: 100000, openUnits: 10, price: 200, unitsAsOf: "2026-06-30" };
  const d = data(h, [buy("a", "ABC", 50000, "2026-07-10")]);
  assert.equal(holdingSum(d, H(d)).atCost, 50000); assert.equal(holdingSum(d, H(d)).value, 250000);
  const later = data({ ...h, openUnits: 12, unitsAsOf: "2026-07-31" }, [buy("a", "ABC", 50000, "2026-07-10")]);
  assert.equal(holdingSum(later, H(later)).value, 240000);
});
test("US shares: dollars × the rate; without a rate it says so rather than guess", () => {
  const h = { type: "US Stocks", ccy: "USD", name: "VOO", openInvested: 4000000, openUnits: 2, price: 500, fx: 84 };
  const d = data(h), x = holdingSum(d, H(d));
  assert.equal(x.usdValue, 1000); assert.equal(x.value, 8400000); assert.equal(x.fxMissing, false);
  const n = data({ ...h, fx: 0 }); assert.equal(holdingSum(n, H(n)).fxMissing, true);
});
test("a value typed in (FD, chit): the value itself; nothing invested has no percentage", () => {
  const d = data({ type: "FD", name: "FD", value: 700000, valueDate: "2026-12-01" }), x = holdingSum(d, H(d));
  assert.equal(x.value, 700000); assert.equal(x.pct, 0); assert.equal(x.asOf, "2026-12-01");
});
test("which holding and type an entry belongs to", () => {
  const d = new MoneyData({ holdings: [{ id: "h", type: "Gold", name: "SGB" }], recurring: [{ id: "r", invType: "PPF" }], txns: [] } as never, "2026-12-24");
  assert.equal(holdingFor(d, " sgb")?.id, "h");
  assert.equal(invTypeOf(d, { id: "1", instrument: "SGB" } as never), "Gold");
  assert.equal(invTypeOf(d, { id: "1", link: "r:r|2026-12" } as never), "PPF");
  assert.equal(invTypeOf(d, { id: "1", instrument: "none" } as never), null);
});

const ppf = { type: "PPF", name: "PPF", rate: 7.2, yearly: 1200000, ppf: { opened: "2019-05-01", stmtDate: "2026-04-01",
  rows: [{ k: "dep", d: "2019-05-03", amt: 10000000 }, { k: "int", d: "2026-03-31", amt: 2000000 }] } };
test("PPF: the balance, and interest on the lowest balance between the 5th and the month's end", () => {
  // ₹1,20,000 to start; ₹10,000 on 3 June (counts for June), ₹10,000 on 10 July (counts from August)
  const d = data(ppf, [buy("j", "PPF", 1000000, "2026-06-03"), buy("k", "PPF", 1000000, "2026-07-10")], "2026-09-15"), x = ppfCalc(d, H(d))!;
  assert.equal(x.bal, 14000000); assert.equal(x.dep, 12000000); assert.equal(x.int, 2000000);
  // Apr, May on 1.2 lakh; Jun, Jul on 1.3 lakh; Aug on 1.4 lakh, at 0.6% a month
  near(x.accrued, (2 * 12000000 + 2 * 13000000 + 14000000) * 0.006, 0.01);
  assert.equal(x.idx, 8); assert.equal(x.matures, "2035-04-01");
  assert.equal(x.wdOk, true); assert.equal(x.wdMax, 5000000);   // half of the lower: ₹1,00,000 four years ago
  assert.equal(x.loanOk, false); assert.equal(holdingSum(d, H(d)).value, 14000000);
  assert.ok(x.mv! > x.bal + 8 * 1200000);
});
test("PPF without a statement: the years left and the maturity year", () => {
  const d = data({ type: "PPF", name: "PPF", rate: 10, value: 1000000, opened: "2024-06-01", yearly: 0 }, []), x = ppfInfo(d, H(d), holdingSum(d, H(d)));
  assert.equal(x.idx, 3); assert.equal(x.yrsLeft, 13); near(x.mv!, 1000000 * 1.1 ** 13, 1); assert.equal(x.loanOk, true); assert.equal(x.wdOk, false);
  const no = data({ type: "PPF", name: "PPF", value: 5 }); assert.deepEqual(ppfInfo(no, H(no), holdingSum(no, H(no))), { r: 0.071, bal: 5 });
});

const cont = (wm: string, d: string) => ({ k: "cont", wm, d, wage: 5000000, epsw: 1500000, emp: 600000, er: 475000, eps: 125000 });
const book = (close?: number[]) => ({ type: "EPF", name: "EPF", epf: { rate: 8.4, dob: "1990-06-15", expected: true, books: { ACC1: { est: "X", fys: { 2026: { ob: [10000000, 8000000, 1000000], rows: [cont("2026-04", "2026-05-12"), cont("2026-05", "2026-06-12")], ...(close ? { close } : {}) } } } } } });
test("EPF: the passbook adds up, months not loaded yet are expected, and interest builds month by month", () => {
  const d = data(book([11200000, 8950000]), [], "2026-08-20"), x = epfCalc(d, H(d))!;
  assert.equal(x.epfBal, 18000000 + 2 * 1075000); assert.equal(x.epsBal, 1250000); assert.deepEqual(x.issues, []);
  assert.deepEqual(x.expected.map((e) => e.wm), ["2026-06", "2026-07"]);
  assert.equal(x.value, 18000000 + 4 * 1075000);
  // each month on its opening balance, 0.7% a month: Apr and May 1.8 lakh, June one more month in, July two
  near(x.accrued, (18000000 * 2 + (18000000 + 1075000) + (18000000 + 2150000)) * 0.007, 0.01);
  assert.equal(x.retYm, "2048-06"); assert.ok(x.corpus! > x.value); assert.equal(x.svcNow, 4);
  const bad = data(book([1, 2]), [], "2026-08-20"); assert.match(epfCalc(bad, H(bad))!.issues[0]!, /doesn't add up/);
});
test("EPF: a withdrawal by hand comes off; an entry the passbook now covers isn't counted twice", () => {
  const b = book() as { epf: Record<string, unknown> };
  b.epf.manual = [{ id: "w", k: "wd", d: "2026-07-01", emp: 1000000, er: 0, eps: 0 }, { id: "c", k: "cont", wm: "2026-05", d: "2026-06-12", emp: 600000, er: 475000, eps: 125000 }];
  const d = data(b, [], "2026-07-05"), x = epfCalc(d, H(d))!;
  assert.equal(x.epfBal, 18000000 + 2150000 - 1000000); assert.equal(x.wd, 1000000); assert.equal(x.manualOld.length, 1);
});
test("EPF without a passbook: a year's interest, and what can be taken out after a year", () => {
  const d = data({ type: "EPF", name: "EPF", rate: 8, value: 10000000, epfEmp: 100000, epfEr: 50000, joined: "2025-12" }), x = epfInfo(d, H(d), holdingSum(d, H(d)));
  assert.equal(x.mon, 150000); assert.equal(x.int, 800000); assert.equal(x.svc, 12); assert.equal(x.can, true); assert.ok(x.p10 > x.p5);
});
test("NPS: each scheme's units × price, its share, this year's money in, and 60/40 at retirement", () => {
  const d = data({ type: "NPS", name: "NPS", yearly: 1200000, unitsAsOf: "2026-12-24", npsMode: "units", nps: { dob: "1990-06-15" }, npsLines: [{ nm: "SCHEME E - TIER I", units: 1000, price: 60 }, { nm: "SCHEME G - TIER I", units: 1000, price: 20 }] },
    [buy("a", "NPS", 500000, "2026-05-01"), buy("b", "NPS", 700000, "2026-02-01")]);
  assert.equal(npsKey({ nm: "scheme c" } as never), "C");
  const x = npsCalc(d, H(d));
  assert.deepEqual(x.lines.map((l) => [l.key, l.value, l.pct]), [["E", 6000000, 75], ["G", 2000000, 25]]);
  assert.equal(x.fyIn, 500000); assert.equal(x.retYm, "2050-06"); near(x.lump! + x.annuity!, x.corpus!, 1); near(x.lump!, x.corpus! * 0.6, 1);
  near(x.ret, 0.75 * 0.1 + 0.1 * 0.08 + 0.15 * 0.075, 1e-9);
});
test("net worth is banks + investments + property − cards − loans", () => {
  const d = new MoneyData({ accounts: [{ id: "m", name: "HDFC", type: "bank", opening: 10000000, main: true }, { id: "s", name: "Slice", type: "bank", opening: 5000000 }],
    holdings: [{ id: "h", type: "FD", name: "FD", value: 700000 }], loans: [{ id: "L", name: "Amma", kind: "family" }], props: [{ id: "p", name: "Flat", nw: true, status: "registered", cur: 90000000 }],
    txns: [{ id: "b", type: "loan", loanId: "L", act: "borrow", amount: 3000000, date: "2026-01-05" }] } as never, "2026-12-24");
  const n = netWorth(d);
  near(n.total, n.banks + n.inv + n.prop - n.cards - n.loans); assert.equal(n.inv, 700000); assert.equal(n.prop, 90000000); assert.equal(n.loans, 3000000);
});
