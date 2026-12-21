// 21 Dec 2026 (KP): Maintenance raised for December alone. The transaction form said "Used up · over by …" while
// Overview showed money left: the form read the usual amount, the plan the month's own. Made-up sample.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { activeBudgets, budgetIn, budgetSpent, planned } from "../../app/modules/money/calc/plan.ts";

const d = new MoneyData({
  accounts: [{ id: "hdfc", name: "HDFC", type: "bank", main: true, opening: 10000000, openDate: "2026-01-01" }],
  recurring: [
    { id: "m", name: "Maintenance", type: "expense", budget: true, amount: 2500000, freq: "monthly", start: "2026-11", steps: { "2027-01": 4000000 }, ov: { "2026-12": 3500000 } },
    { id: "c", name: "Cash", type: "expense", budget: true, amount: 400000, freq: "monthly", start: "2026-11", ov: { "2026-12": 0 } },
  ],
  txns: [{ id: "t", type: "expense", accountId: "hdfc", date: "2026-12-05", amount: 3160866, budgetId: "m" }],
}, "2026-12-21");

test("a budget's amount in a month: its own change first, then its steps, then the usual", () => {
  const m = d.byId("recurring", "m") as never;
  assert.equal(budgetIn(m, "2026-11"), 2500000);
  assert.equal(budgetIn(m, "2026-12"), 3500000);
  assert.equal(budgetIn(m, "2027-01"), 4000000);
  // the form's "left" agrees with the plan's (Overview's To confirm & budgets)
  const p = planned(d, "2026-12").find((i) => i.id === "m")!;
  assert.equal(budgetIn(m, "2026-12") - budgetSpent(d, "m", "2026-12"), (p as { budget: number }).budget - (p as { spent: number }).spent);
  assert.equal(budgetIn(m, "2026-12") - budgetSpent(d, "m", "2026-12"), 339134);
});

test("a budget skipped this month isn't offered in the form", () => {
  assert.deepEqual(activeBudgets(d, "2026-12").map((r) => r.id), ["m"]);
  assert.deepEqual(activeBudgets(d, "2027-01").map((r) => r.id).sort(), ["c", "m"]);
});
