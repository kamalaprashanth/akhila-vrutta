// Money figures fixed after the Phase 1 review (approved 23 Dec 2026). Made-up samples.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { balances, cardInfo, stmtFor } from "../../app/modules/money/calc/accounts.ts";
import { cardBills } from "../../app/modules/money/calc/plan.ts";
import { forecast } from "../../app/modules/money/calc/forecast.ts";
import { monthFigures, spendByCat } from "../../app/modules/money/calc/insights.ts";
import { interestPlanned } from "../../app/modules/money/calc/interest.ts";
import { formatINR, formatShort } from "../../app/core/money.ts";

Object.assign(globalThis, { window: globalThis, document: { addEventListener() {}, getElementById: () => null, querySelector: () => null, createElement: () => ({}) } });
const { expenseTree } = await import("../../app/modules/money/calc/months.ts");

const rs = (x: number): number => Math.round(x * 100);
type R = Record<string, unknown> & { id: string };
const D = (c: Record<string, R[]>, today: string): MoneyData => new MoneyData(c as never, today);
const bank: R = { id: "h", name: "HDFC", type: "bank", main: true, opening: rs(100000) };
const card: R = { id: "c", name: "Card", type: "card", stmtDay: 6, dueDay: 26, payFrom: "h", opening: 0 };
const buy = (id: string, date: string, amount: number, x: object = {}): R => ({ id, type: "expense", accountId: "c", date, amount: rs(amount), ...x });
const pay = (id: string, date: string, amount: number): R => ({ id, type: "transfer", accountId: "h", toAccountId: "c", date, amount: rs(amount) });
const bills = (d: MoneyData, ym: string): number[] => cardBills(d, ym).filter((x) => !x.paidC).map((x) => x.amount / 100);
const end = (d: MoneyData, n = 1): number => forecast(d, n).months[n - 1]!.bal / 100;

test("a card's dues are taken off the forecast once", () => {
  const d = D({ accounts: [bank, card], txns: [buy("1", "2026-11-20", 20000), buy("2", "2026-12-08", 3000)] }, "2026-12-10");
  assert.equal(forecast(d, 2).start, rs(100000));
  assert.equal(end(d), 80000); assert.equal(end(d, 2), 77000);
});

test("an unpaid statement isn't counted again in the next one, in the same month or the one after", () => {
  const d = D({ accounts: [bank, card], txns: [buy("1", "2026-10-20", 1000), buy("2", "2026-11-20", 500)] }, "2026-12-22");
  assert.deepEqual(bills(d, "2026-12"), [1000, 500]);
  assert.equal(end(d), 98500);
  const p = D({ accounts: [bank, card], txns: [buy("1", "2026-10-20", 1000), buy("2", "2026-11-20", 500), pay("3", "2026-12-20", 1000)] }, "2026-12-22");
  assert.deepEqual(bills(p, "2026-12"), [500]);
  const late = { ...card, stmtDay: 22, dueDay: 12 }, l = D({ accounts: [bank, late], txns: [buy("1", "2026-11-10", 1000), buy("2", "2026-12-10", 500)] }, "2026-12-23");
  assert.deepEqual([bills(l, "2026-12"), bills(l, "2027-01")], [[1000], [500]]);
  assert.equal(end(l, 2), 98500);
});

test("after a refund, paying what's owed leaves nothing due; before paying, the bill still shows whole", () => {
  const tx = [buy("1", "2026-11-20", 18500), buy("2", "2026-12-15", -1200)], info = (t: R[], today: string) => { const d = D({ accounts: [bank, card], txns: t }, today); return cardInfo(d, d.byId("accounts", "c")!)!; };
  assert.equal(info(tx, "2026-12-22").dueLeft, rs(18500));
  const paid = [...tx, pay("3", "2026-12-26", 17300)];
  assert.equal(info(paid, "2026-12-27").dueLeft, 0);
  assert.deepEqual(bills(D({ accounts: [bank, card], txns: paid }, "2027-01-08"), "2027-01"), []);
  assert.deepEqual(bills(D({ accounts: [bank, card], txns: [...paid, buy("4", "2026-12-28", 5000)] }, "2027-01-08"), "2027-01"), [5000]);
  assert.equal(info([buy("1", "2026-11-20", 1000), buy("2", "2026-12-15", -1000)], "2026-12-22").dueLeft, 0);
});

test("next month's bill paid early is counted once, in the forecast and in Insights", () => {
  const rent = { id: "rent", name: "Rent", type: "expense", amount: rs(20000), freq: "monthly", start: "2026-01", day: 2, accountId: "h" };
  const d = D({ accounts: [bank], recurring: [rent], txns: [{ ...buy("a", "2026-12-02", 20000), accountId: "h", link: "r:rent|2026-12" }, { ...buy("b", "2026-12-30", 20000), accountId: "h", link: "r:rent|2027-01" }] }, "2026-12-30");
  assert.equal(balances(d).get("h"), rs(60000)); assert.equal(end(d, 2), 60000);
  assert.equal(monthFigures(d, "2026-12").expense, rs(40000)); assert.equal(monthFigures(d, "2027-01").expense, 0);
});

test("a big bill paid with savings moved into Big bills counts as spending when paid, up to what was moved", () => {
  const mk = (txns: R[], today: string, moved = 90000): MoneyData => D({ accounts: [bank, { id: "s", name: "Slice", type: "bank", reserve: true, opening: rs(300000), reserveStart: 0, atomMoves: [{ id: "m", date: "2026-12-21", from: "", to: "bb", amt: rs(moved) }] }],
    categories: [{ id: "ins", name: "Insurance", kind: "expense" }], recurring: [{ id: "i", name: "Health", type: "expense", amount: rs(120000), freq: "yearly", start: "2027-01", categoryId: "ins" }], txns }, today);
  const paid = { id: "p", type: "expense", accountId: "s", date: "2027-01-10", amount: rs(120000), pot: "reserve", link: "r:i|2027-01", categoryId: "ins" };
  const before = mk([], "2026-12-22"), after = mk([paid], "2027-02-15");
  assert.equal(monthFigures(before, "2026-12").expense, 0);
  assert.equal(monthFigures(before, "2027-01").expense, rs(90000), "planned: the part from savings");
  assert.equal(monthFigures(after, "2027-01").expense, rs(90000), "paid: the same");
  assert.equal(monthFigures(after, "2027-01").byCat.get("ins"), rs(90000));
  assert.equal(monthFigures(mk([paid], "2027-02-15", 200000), "2027-01").expense, rs(120000), "never more than the bill");
  for (const [d, m] of [[before, "2027-01"], [after, "2027-01"]] as const) assert.equal(expenseTree(d, m).reduce((x, [, g]) => x + g.total, 0), rs(90000), "the other breakdown agrees");
  assert.equal(spendByCat(after).get("ins") ?? 0, 0, "not part of a usual month (emergency fund)");
});

test("a loan repayment counts as spending before and after it's paid", () => {
  const l = { id: "l", name: "Dad", kind: "family", plans: [{ id: "p1", amount: rs(10000), freq: "monthly", start: "2026-12" }] }, b = { id: "b", type: "loan", loanId: "l", act: "borrow", amount: rs(50000), date: "2026-11-05", accountId: "h" };
  const r = { id: "r", type: "loan", loanId: "l", act: "repay", amount: rs(10000), date: "2026-12-22", accountId: "h", link: "p:l:p1|2026-12" };
  for (const [t, today] of [[[b], "2026-12-22"], [[b, r], "2026-12-22"], [[b, r], "2027-01-05"]] as const) {
    const d = D({ accounts: [bank], loans: [l], txns: [...t] }, today);
    assert.equal(monthFigures(d, "2026-12").byCat.get("repay"), rs(10000)); assert.equal(monthFigures(d, "2026-12").expense, rs(10000));
    assert.equal(expenseTree(d, "2026-12").reduce((x, [, g]) => x + g.total, 0), rs(10000));
  }
});

test("interest counts an opening balance dated inside the period, from its day", () => {
  const q = (o: string): number => { const d = D({ accounts: [{ id: "q", name: "Q", type: "bank", opening: rs(100000), rate: 3, credit: "quarterly", ...(o ? { openingDate: o } : {}) }] }, "2026-12-22"); return interestPlanned(d, d.byId("accounts", "q") as never, "2026-12")!.amount; };
  assert.equal(q(""), 75616);
  assert.ok(Math.abs(q("2026-11-10") - (rs(100000) * 0.03 * 52) / 365) < 2, String(q("2026-11-10")));   // 10 Nov to 31 Dec
});

test("a statement day of 31 in a 30-day month", () => {
  const c = { ...card, stmtDay: 31, dueDay: 20 }, d = D({ accounts: [bank, c], txns: [buy("1", "2027-04-10", 5000)] }, "2027-04-30"), i = cardInfo(d, c as never)!;
  assert.equal(i.stmt, stmtFor(c as never, "2027-04-10")); assert.equal(i.billed, rs(5000)); assert.equal(i.next, "2027-05-31");
});

test("no −₹0, and 1 crore instead of 100 lakh", () => {
  assert.equal(formatINR(-0.3), "₹0"); assert.equal(formatINR(-0.4, { paise: true }), "₹0.00"); assert.equal(formatINR(-50), "−₹0.50"); assert.equal(formatINR(-rs(5)), "−₹5");
  assert.equal(formatShort(rs(9999999)), "₹1 crore"); assert.equal(formatShort(rs(9940000)), "₹99.4 lakh");
});
