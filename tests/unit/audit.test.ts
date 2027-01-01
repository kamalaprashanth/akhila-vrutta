// What the check of every page found (1 Jan 2027): changed amounts, an old card bill's own date, whole paise, interest by kind, Back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { holdingSum } from "../../app/modules/money/calc/invest.ts";
import { monthlyOf, monthlySips, regularList } from "../../app/modules/money/calc/planfig.ts";
import { cardBills } from "../../app/modules/money/calc/plan.ts";
import { bigBills } from "../../app/modules/money/calc/reserve.ts";
import { interestYear } from "../../app/modules/money/calc/tax.ts";
import { mainMonth } from "../../app/modules/money/calc/today.ts";
import { stepFor } from "../../app/core/steps.ts";

const D = (x: object, day = "2027-01-01"): MoneyData => new MoneyData({ accounts: [], txns: [], recurring: [], categories: [], holdings: [], loans: [], ...x } as never, day);

test("a regular item whose amount changed counts at this month's amount, everywhere it's added up", () => {
  const recurring = [
    { id: "m", name: "Upkeep", type: "expense", budget: true, amount: 2500000, freq: "monthly", start: "2026-11", day: 31, steps: { "2027-01": 4000000 } },
    { id: "s", name: "Fund", type: "investment", amount: 100000, freq: "monthly", start: "2026-11", day: 3, steps: { "2027-01": 300000 } },
    { id: "y", name: "Cover", type: "expense", amount: 1200000, freq: "yearly", start: "2026-06", day: 9, steps: { "2027-06": 1500000 } },
  ];
  const now = regularList(D({ recurring })), before = regularList(D({ recurring }, "2026-12-31")), of = (l: typeof now, id: string) => l.groups.find((g) => g.id === id)!.month;
  assert.equal(of(now, "budgets"), 4000000); assert.equal(of(before, "budgets"), 2500000);
  assert.equal(monthlySips(D({ recurring })), 300000);
  assert.equal(now.out, 4000000 + 300000 + 100000, "the yearly one still at today's ₹12,000 a year");
  assert.equal(monthlyOf(recurring[2] as never, "2027-06"), 125000);
  assert.equal(bigBills(D({ recurring }))[0]!.amt, 1500000, "the next big bill at what it will be when it's due");
});

test("a card bill left from last month keeps the day it was really due", () => {
  const accounts = [{ id: "b", name: "Bank", type: "bank", main: true, opening: 1000000 }, { id: "c", name: "Card", type: "card", stmtDay: 5, dueDay: 26, opening: 0 }];
  const d = D({ accounts, txns: [{ id: "t", type: "expense", amount: 25000, date: "2026-12-01", accountId: "c" }] }), bill = cardBills(d, "2027-01").find((b) => b.key.includes("2026-12"))!;
  assert.equal(bill.amount, 25000); assert.equal(bill.dueOn, "2026-12-26"); assert.equal(bill.day, 1, "still planned for now");
});

test("holdings are in whole paise, so a list and its total agree", () => {
  const holdings = [1.337, 2.771, 0.019].map((u, i) => ({ id: `h${i}`, name: `F${i}`, type: "Mutual Fund", openUnits: u, openInvested: 100, price: 91.2347 })), d = D({ holdings });
  for (const h of holdings) assert.ok(Number.isInteger(holdingSum(d, h as never).value));
});

test("interest from bonds has its own line, apart from the bank's", () => {
  const categories = [{ id: "i", name: "Interest", type: "income" }, { id: "b", name: "Bonds", parentId: "i", type: "income" }, { id: "s", name: "Savings Account", parentId: "i", type: "income" }];
  const t = (id: string, categoryId: string, amount: number) => ({ id, type: "income", date: "2026-10-05", accountId: "a", categoryId, amount }), rows = interestYear(D({ accounts: [{ id: "a", name: "Bank", type: "bank" }], categories, txns: [t("1", "b", 7000), t("2", "s", 300), t("3", "i", 50)] }), 2026);
  assert.deepEqual(rows.map((r) => [r.of ?? "", r.got]), [["Bonds", 7000], ["", 350]]);
});

test("what the month began with is part of what it had", () => {
  const d = D({ accounts: [{ id: "a", name: "Bank", type: "bank", main: true, opening: 500000 }], txns: [{ id: "1", type: "income", date: "2027-01-01", accountId: "a", amount: 200000 }] }), m = mainMonth(d, "2027-01")!;
  assert.equal(m.start, 500000); assert.equal(m.in, 700000);
});

test("the arrow returns to where the page was opened from, but never back down", () => {
  assert.equal(stepFor("#/money/insights", "#/money/card", "#/money/home").mvFrom, "#/money/insights");
  assert.equal(stepFor("#/money/loan", "#/money/accounts", "#/money/accounts").mvFrom, undefined, "going up to the list, as after deleting a loan");
  assert.equal(stepFor("", "#/money/card", "").mvFrom, undefined, "opened straight from its address");
});
