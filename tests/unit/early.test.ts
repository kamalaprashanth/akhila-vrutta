// Salary in early, and entries dated ahead (owner's choice, 29 Dec 2026). January's salary reaches the bank on
// 29 December: it stays dated the 29th (the bank's day) with "Counts for: January". December's month-end and its
// carry-over leave it out, January counts it as income once. An entry dated after today doesn't move today's balance.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { expMonth, forYmOf, monthActuals } from "../../app/modules/money/calc/accounts.ts";
import { aheadIn, balancesToday, earlyIn, forecast, monthEndBalance } from "../../app/modules/money/calc/forecast.ts";
import { autoEntries } from "../../app/modules/money/ui/auto.ts";

const accounts = [{ id: "h", name: "HDFC", type: "bank", main: true, opening: 10000000 }];   // ₹1,00,000
const sal = { id: "sal", type: "income", accountId: "h", date: "2026-12-29", amount: 15000000, forYm: "2027-01", categoryId: "c" };
const rent = { id: "rent", type: "expense", accountId: "h", date: "2026-12-10", amount: 3000000, categoryId: "e" };
const D = (txns: object[], today: string) => new MoneyData({ accounts, txns, payers: [], categories: [{ id: "c", name: "Salary", kind: "income" }, { id: "e", name: "Rent", kind: "expense" }] } as never, today);

test("an income counts for a later month only when it's set and later than its date", () => {
  assert.equal(forYmOf(sal as never), "2027-01");
  assert.equal(forYmOf({ ...sal, forYm: "2026-12" } as never), null);
  assert.equal(forYmOf({ ...sal, type: "expense" } as never), null);
  assert.equal(forYmOf({ ...sal, forYm: "junk" } as never), null);
  const d = D([sal], "2026-12-30");
  assert.equal(expMonth(d, sal as never), "2027-01");
});

test("it's in the bank today, but December's income and month-end leave it out", () => {
  const d = D([sal, rent], "2026-12-30");
  assert.equal(balancesToday(d).get("h"), 10000000 - 3000000 + 15000000);   // the bank has it
  assert.equal(monthActuals(d, "2026-12").income, 0);
  assert.equal(monthActuals(d, "2027-01").income, 15000000);
  assert.equal(earlyIn(d, "h", "2026-12"), 15000000);
  assert.equal(monthEndBalance(d, "h", "2026-12"), 7000000);   // ₹70,000: what December itself left
  assert.equal(forecast(d, 2).months[0]!.bal, 7000000);
  assert.equal(forecast(d, 2).months[1]!.bal, 22000000);       // in January it's there
});

test("December's carry-over is ₹70,000, so January's income isn't counted twice", () => {
  const d = D([sal, rent], "2027-01-02");
  const ops = autoEntries(d, 0, true), out = ops.find((o) => o.r.id === "carry-out-h-2026-12")?.r as { carry?: number } | undefined;
  assert.equal(out?.carry, 7000000);
  const d2 = D([sal, rent, ...ops.filter((o) => o.c === "txns").map((o) => o.r)], "2027-01-02");
  // January: ₹70,000 carried in + ₹1,50,000 salary = what the bank holds
  assert.equal(monthActuals(d2, "2027-01").income, 7000000 + 15000000);
  assert.equal(balancesToday(d2).get("h"), 22000000);
});

test("an entry dated after today doesn't move today's balance; it counts in its own month", () => {
  const ahead = { id: "fut", type: "income", accountId: "h", date: "2027-01-01", amount: 15000000, categoryId: "c" };
  const d = D([ahead, rent], "2026-12-30");
  assert.equal(balancesToday(d).get("h"), 7000000);
  assert.equal(aheadIn(d, "h", "2026-12"), 15000000);
  assert.equal(forecast(d, 2).months[0]!.bal, 7000000);
  assert.equal(forecast(d, 2).months[1]!.bal, 22000000);
});

test("nothing changes for ordinary entries", () => {
  const d = D([rent, { ...sal, forYm: undefined, date: "2026-12-01" }], "2026-12-30");
  assert.equal(aheadIn(d, "h", "2026-12"), 0);
  assert.equal(monthEndBalance(d, "h", "2026-12"), 22000000);
  assert.equal(monthActuals(d, "2026-12").income, 15000000);
});
