// Count money coming in here as income (approved 16 Dec 2026): an account set not to keeps its interest in its
// balance but out of income and the savings figures. A made-up sample.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { monthFigures } from "../../app/modules/money/calc/insights.ts";
import { monthActuals, balances } from "../../app/modules/money/calc/accounts.ts";

const data = (noIncome: boolean) => new MoneyData({
  accounts: [{ id: "hd", name: "HDFC", type: "bank", opening: 0 }, { id: "sl", name: "Slice", type: "bank", opening: 0, ...(noIncome ? { noIncome: true } : {}) }],
  categories: [{ id: "ci", name: "Salary", kind: "income" }, { id: "cs", name: "Savings Account", kind: "income" }],
  txns: [
    { id: "t1", type: "income", date: "2026-12-01", amount: 10000000, accountId: "hd", categoryId: "ci" },
    { id: "t2", type: "income", date: "2026-12-09", amount: 9668, accountId: "sl", categoryId: "cs" },
  ],
} as never, "2026-12-16");

test("an account set not to count as income: left out of income, kept in its balance", () => {
  const on = monthFigures(data(false), "2026-12"), off = monthFigures(data(true), "2026-12");
  assert.equal(on.income - off.income, 9668);
  assert.equal(off.outside, 9668);
  assert.deepEqual(off.outAcc, ["sl"]);
  assert.equal(monthActuals(data(true), "2026-12").income, 10000000);
  assert.equal(balances(data(true)).get("sl"), 9668);
});
