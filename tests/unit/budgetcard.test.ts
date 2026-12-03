// Card spends tagged to a budget count in the month the card's bill is paid (owner's decision, 4 Dec 2026).
// Before, a November swipe used November's Maintenance and then December's bill took the same money again, so the
// month the bill was paid went negative.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { budgetSpent, planned } from "../../app/modules/money/calc/plan.ts";

const accounts = [
  { id: "hdfc", name: "HDFC", type: "bank", main: true, opening: 0, openDate: "2026-01-01" },
  { id: "sbi", name: "SBI Cashback", type: "card", stmtDay: 20, dueDay: 8, payFrom: "hdfc", opening: 0, openDate: "2026-01-01" },
];
const recurring = [{ id: "mnt", name: "Maintenance", type: "expense", amount: 2500000, freq: "monthly", day: 31, accountId: "hdfc", budget: true, start: "2026-11" }];
const D = (txns: object[], today = "2026-12-01") => new MoneyData({ accounts, recurring, txns, categories: [], payers: [] } as never, today);

test("a card swipe counts toward the budget of the month its bill is paid", () => {
  const d = D([{ id: "g1", type: "expense", accountId: "sbi", date: "2026-11-25", amount: 1200000, budgetId: "mnt" }]);
  // 25 Nov is after the 20 Nov statement: billed 20 Dec, paid 8 Jan
  assert.equal(budgetSpent(d, "mnt", "2026-11"), 0);
  assert.equal(budgetSpent(d, "mnt", "2026-12"), 0);
  assert.equal(budgetSpent(d, "mnt", "2027-01"), 1200000);
});
test("a bank spend still counts in its own month", () => {
  const d = D([{ id: "g2", type: "expense", accountId: "hdfc", date: "2026-12-02", amount: 300000, budgetId: "mnt" }], "2026-12-03");
  assert.equal(budgetSpent(d, "mnt", "2026-12"), 300000);
});
test("in the month the bill is paid, Maintenance plans only what the tagged swipes left", () => {
  const d = D([{ id: "g3", type: "expense", accountId: "sbi", date: "2026-11-10", amount: 1800000, budgetId: "mnt" }]);
  // 10 Nov: statement 20 Nov, due 8 Dec, so December's Maintenance has ₹7,000 left
  const m = planned(d, "2026-12").find((r) => r.id === "mnt")!;
  assert.equal(m.amount, 700000);
});
test("tagged swipes over the budget: Maintenance is used up and the bill counts in full", () => {
  const d = D([{ id: "g4", type: "expense", accountId: "sbi", date: "2026-11-10", amount: 3000000, budgetId: "mnt" }]);
  assert.equal(planned(d, "2026-12").find((r) => r.id === "mnt")!.amount, 0);
});
