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

test("auto-link: a buy added with + settles that month's planned buy of the same instrument, once (9 Dec 2026)", async () => {
  const { paidMap: pm, planned: pl } = await import("../../app/modules/money/calc/plan.ts");
  const recurring = [
    { id: "bel", name: "TESTCO", type: "investment", amount: 100000, freq: "monthly", start: "2026-11", day: 3, accountId: "h", instrument: "TESTCO", invType: "Stock" },
    { id: "nx", name: "NXST-RR", type: "investment", amount: 100000, freq: "monthly", start: "2026-11", day: 3, accountId: "h", instrument: "Nexus Select Trust", invType: "Stock" },
  ];
  const txns = [
    { id: "t1", type: "investment", date: "2026-12-03", accountId: "kite", amount: 126000, instrument: "TESTCO", units: 3 },
    { id: "t2", type: "investment", date: "2026-12-04", accountId: "kite", amount: 50000, instrument: "bel" },
    { id: "t3", type: "investment", date: "2026-12-03", accountId: "kite", amount: 112200, instrument: "NXST" },
  ];
  const d = new MoneyData({ accounts: [], txns, recurring, categories: [] } as never, "2026-12-09");
  const m = pm(d);
  assert.equal(m.get("r:bel|2026-12")?.id, "t1", "the first TESTCO buy settles December's TESTCO");
  assert.equal(m.get("r:nx|2026-12"), undefined, "NXST isn't the plan's Nexus Select Trust holding");
  assert.equal(m.get("r:bel|2027-01"), undefined, "only its own month");
  const d2 = new MoneyData({ accounts: [], txns: [...txns, { id: "t0", type: "investment", date: "2026-12-03", accountId: "h", amount: 100000, instrument: "TESTCO", link: "r:bel|2026-12" }], recurring, categories: [] } as never, "2026-12-09");
  assert.equal(pm(d2).get("r:bel|2026-12")?.id, "t0", "a buy marked from the plan wins");
  void pl;
});

test("a stock buy's suggested charges: about 0.119% (9 Dec 2026)", async () => {
  const { stockCharges } = await import("../../app/modules/money/calc/plan.ts");
  assert.equal(stockCharges(100000), 119);          // ₹1,000 → ₹1.19
  assert.equal(stockCharges(112200), 133);          // ₹1,122.00 → ₹1.33
});
