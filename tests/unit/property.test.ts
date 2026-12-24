// Property: what it cost, who paid, what's owed (24 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { fundsOf, propCalc, propCats, propFundNeed, propItems, propNwAt, propPlanDue, type Property } from "../../app/modules/money/calc/properties.ts";

const near = (a: number, b: number, by = 1): void => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const make = (p: object, items: object[], more: object = {}, today = "2026-12-24") => new MoneyData({ props: [{ id: "p", name: "Flat", ...p }], propItems: items.map((i) => ({ prop: "p", ...i })), ...more } as never, today);
const P = (d: MoneyData): Property => d.byId<Property>("props", "p")!;
const cat = (d: MoneyData, g: string): string => propCats(d).find((c) => c.g === g && !c.f)!.k;
const CATS = new MoneyData({} as never, "2026-12-24"), price = cat(CATS, "price"), govt = cat(CATS, "govt");

test("cost: typed-in and linked entries, a refund takes off, and an entry since deleted counts for nothing", () => {
  const d = make({}, [{ id: "1", cat: price, amt: 10000000, date: "2026-01-01" }, { id: "2", cat: govt, txnId: "t" }, { id: "3", cat: price, txnId: "r" }, { id: "4", cat: price, txnId: "gone" }],
    { txns: [{ id: "t", type: "expense", amount: 500000, date: "2026-02-01" }, { id: "r", type: "income", amount: 100000, date: "2026-03-01" }] });
  const x = propCalc(d, P(d));
  assert.equal(x.cost, 10400000); assert.equal(x.price, 9900000); assert.equal(x.mine, 10400000); assert.equal(x.owed, 0);
  assert.equal(propItems(d, P(d)).find((i) => i.id === "4")!.gone, true);
});
test("an old linked entry edited: the property follows it", () => {
  const txn = { id: "t", type: "expense", amount: 500000, date: "2024-02-01" };
  const before = make({}, [{ id: "2", cat: govt, txnId: "t" }], { txns: [txn] }), after = make({}, [{ id: "2", cat: govt, txnId: "t" }], { txns: [{ ...txn, amount: 750000, date: "2024-01-15" }] });
  assert.equal(propCalc(before, P(before)).cost, 500000); assert.equal(propCalc(after, P(after)).cost, 750000);
  assert.equal(propItems(after, P(after))[0]!.date, "2024-01-15");
});
test("money from loans: split, never more than the expense", () => {
  assert.deepEqual(fundsOf({ id: "x", type: "expense", amount: 1000, funds: [{ loan: "A", amt: 700 }, { loan: "B", amt: 700 }] } as never).map((f) => [f.loan, f.amt]), [["A", 700], ["B", 300]]);
  assert.deepEqual(fundsOf({ id: "x", type: "expense", amount: 1000, fundLoan: "A", fundAmt: 5000 } as never).map((f) => f.amt), [1000]);
  assert.deepEqual(fundsOf({ id: "x", type: "income", amount: 1000, fundLoan: "A" } as never), []);
});
test("a family loan paid half: its share is owed and its repayments are your money", () => {
  const d = make({}, [{ id: "1", cat: price, amt: 10000000, date: "2026-01-01", funds: [{ loan: "L", amt: 5000000 }] }],
    { loans: [{ id: "L", name: "Amma", lender: "Amma", kind: "family" }], txns: [{ id: "b", type: "loan", loanId: "L", act: "borrow", amount: 5000000, date: "2026-01-01" }, { id: "r", type: "loan", loanId: "L", act: "repay", amount: 1000000, date: "2026-02-01" }] });
  const x = propCalc(d, P(d));
  assert.equal(x.mine, 5000000); near(x.owed, 4000000); near(x.own, 6000000); near(x.own + x.owed, x.cost); assert.deepEqual(x.owedBy.map((o) => [o.name, o.bank]), [["Amma", false]]);
});
test("the bank loan's EMIs: own + owed = cost + interest on every day of the month, before and after the EMI", () => {
  const more = { loans: [{ id: "H", name: "Home", lender: "HDFC", kind: "emi", principal: 80000000, rate: 9, tenure: 120, start: "2026-02", day: 5 }], txns: [] };
  const own = (today: string) => { const d = make({ loanId: "H" }, [{ id: "1", cat: price, amt: 100000000, date: "2026-01-01", funds: [{ loan: "H", amt: 80000000 }] }], more, today); return propCalc(d, P(d)); };
  for (const [day, n] of [["2026-12-01", 10], ["2026-12-04", 10], ["2026-12-05", 10], ["2026-12-24", 10], ["2026-12-31", 10], ["2027-01-01", 11]] as const) {
    const x = own(day); assert.equal(x.I.est.length, n, day); near(x.I.estInt + x.I.estPrin, x.I.est.reduce((a, r) => a + r.emi, 0), 1);
    assert.equal(x.bankPaid, 80000000); assert.equal(x.mine, 20000000); near(x.own + x.owed, x.cost + x.interest, 1);
  }
  const all = own("2026-01-15"), later = own("2026-12-24"); near(all.I.estInt + all.I.toCome, later.I.estInt + later.I.toCome, 1);
});
test("net worth: before registration only the price paid by that day; after it, the current value", () => {
  const items = [{ id: "1", cat: price, amt: 1000000, date: "2026-01-01" }, { id: "2", cat: price, amt: 2000000, date: "2026-06-01" }, { id: "3", cat: govt, amt: 50000, date: "2026-01-01" }];
  const d = make({ nw: true, status: "booked" }, items); assert.equal(propNwAt(d, P(d)), 3000000); assert.equal(propNwAt(d, P(d), "2026-03-01"), 1000000);
  const r = make({ nw: true, status: "registered", since: "2026-08-01", cur: 9000000, value: 7000000 }, items); assert.equal(propNwAt(r, P(r)), 9000000); assert.equal(propNwAt(r, P(r), "2026-03-01"), 1000000);
  const off = make({ status: "registered", cur: 9000000 }, items); assert.equal(propNwAt(off, P(off)), 0);
});
test("the payment plan: what you still need, what's due, and TDS after a paid demand", () => {
  const d = make({ value: 10000000, fund: { ltv: 80 }, plan: [{ id: "a", name: "Slab", who: "split", amt: 4000000, gst: 200000, when: "2027-01-10", youAmt: 900000 }, { id: "b", name: "Maintenance", who: "you", amt: 300000, gst: 54000, when: "2027-02-10" },
    { id: "c", name: "Done", who: "you", amt: 500000, done: true, tds: true, paidOn: "2026-12-05" }] }, [{ id: "1", cat: price, amt: 1500000, date: "2026-01-01" }]);
  assert.equal(propFundNeed(d, P(d)), 500000 + 354000);   // your 20% is ₹20,000 of which ₹15,000 is paid
  assert.deepEqual(propPlanDue(d, P(d)).map((x) => [x.key, x.amount, x.date]), [["pp:p|a", 900000, "2027-01-10"], ["pp:p|b", 354000, "2027-02-10"], ["pt:p|c", 5000, "2027-01-30"]]);
});
