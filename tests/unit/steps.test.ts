// A budget's amount from a month on (approved 9 Dec 2026): earlier months keep theirs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { amountIn, planned, stepsLabel } from "../../app/modules/money/calc/plan.ts";
import { parseOldExport } from "../../app/modules/money/import.ts";

const mt = { id: "m", name: "Maintenance", type: "expense", budget: true, amount: 2500000, freq: "monthly", start: "2026-11", day: 31, ov: { "2026-11": 0 }, steps: { "2027-01": 4000000 } };

test("the amount in each month", () => {
  assert.equal(amountIn(mt, "2026-11"), 2500000);
  assert.equal(amountIn(mt, "2026-12"), 2500000);
  assert.equal(amountIn(mt, "2027-01"), 4000000);
  assert.equal(amountIn(mt, "2027-08"), 4000000);
  assert.equal(amountIn({ ...mt, steps: { ...mt.steps, "2027-06": 4500000 } }, "2027-08"), 4500000);
  assert.equal(stepsLabel(mt, "2026-12", (p) => `₹${p / 100}`, (m) => m), "₹25000 until 2026-12 · ₹40000 from 2027-01");
  assert.equal(stepsLabel(mt, "2027-02", (p) => `₹${p / 100}`, (m) => m), "");
});

test("December keeps ₹25,000 (and stays in the plan), January plans ₹40,000; a month's own change still wins", () => {
  const d = new MoneyData({ accounts: [], txns: [], recurring: [mt], categories: [] } as never, "2026-12-09");
  assert.equal(planned(d, "2026-12").find((i) => i.id === "m")!.budget, 2500000);
  assert.equal(planned(d, "2027-01").find((i) => i.id === "m")!.budget, 4000000);
  assert.equal(planned(d, "2026-11").find((i) => i.id === "m"), undefined, "November still skipped");
  const d2 = new MoneyData({ accounts: [], txns: [], recurring: [{ ...mt, ov: { "2027-02": 3000000 } }], categories: [] } as never, "2026-12-09");
  assert.equal(planned(d2, "2027-02").find((i) => i.id === "m")!.budget, 3000000);
});

test("files show steps in rupees and read them back", () => {
  const r = parseOldExport({ app: "KP Money Planner", partsRupees: true, data: { schema: 1, recurring: [{ ...mt, amount: 25000, ov: { "2026-11": 0 }, steps: { "2027-01": 40000 } }] } });
  const x = r.records.recurring![0] as unknown as { amount: number; steps: Record<string, number> };
  assert.equal(x.amount, 2500000);
  assert.deepEqual(x.steps, { "2027-01": 4000000 });
});
