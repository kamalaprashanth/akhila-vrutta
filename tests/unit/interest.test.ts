// Bank interest (approved 9 Dec 2026): a line a day for a daily account, an estimate on the credit day for a
// quarterly one, and what's still to come in the month's plan.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { interestToMake, closing } from "../../app/modules/money/calc/interest.ts";
import { planned } from "../../app/modules/money/calc/plan.ts";

const cats = [{ id: "ci", name: "Interest", kind: "income" }];
const slice = { id: "s", name: "Slice", type: "bank", opening: 3650000, rate: 6, credit: "daily", intAuto: true, intFrom: "2026-12-05" };
const hdfc = { id: "h", name: "HDFC", type: "bank", main: true, opening: 3650000, rate: 3.65, credit: "quarterly", intAuto: true, intFrom: "2026-12-05" };
const md = (accounts: unknown[], txns: unknown[], today: string) => new MoneyData({ accounts, txns, categories: cats } as never, today);

test("daily: one line for each finished day since recording was turned on, on that day's closing balance", () => {
  const r = interestToMake(md([slice], [], "2026-12-08"), new Set());
  assert.deepEqual(r.map((t) => [t.id, t.date, t.amount, t.categoryId]), [
    ["int-s-2026-12-05", "2026-12-05", 600, "ci"], ["int-s-2026-12-06", "2026-12-06", 600, "ci"], ["int-s-2026-12-07", "2026-12-07", 600, "ci"]]);
  // made once: a day already there (or deleted) isn't made again
  assert.equal(interestToMake(md([slice], [], "2026-12-08"), new Set(["int-s-2026-12-05", "int-s-2026-12-06", "int-s-2026-12-07"])).length, 0);
  // a move in on the 6th earns from the 6th
  const r2 = interestToMake(md([slice], [{ id: "t", type: "income", accountId: "s", amount: 3650000, date: "2026-12-06" }], "2026-12-07"), new Set());
  assert.deepEqual(r2.map((t) => t.amount), [600, 1200]);
});

test("quarterly: one estimate for the whole quarter on its last day, made the day after", () => {
  assert.equal(interestToMake(md([hdfc], [], "2026-12-31"), new Set()).length, 0);
  const r = interestToMake(md([hdfc], [], "2027-01-01"), new Set());
  assert.equal(r.length, 1);
  assert.equal(r[0]!.id, "int-h-2026-12");
  assert.equal(r[0]!.date, "2026-12-31");
  assert.equal(r[0]!.amount, 92 * 365);   // 92 days of ₹36,500 at 3.65% = ₹3.65 a day
  assert.ok(r[0]!.est && /Oct–Dec/.test(String(r[0]!.note)));
});

test("plan: what's still to come this month, and the next quarter's credit", () => {
  const d = md([slice, hdfc], [], "2026-12-08");
  const it = planned(d, "2026-12").filter((x) => x.src === "i");
  const s = it.find((x) => x.id === "s")!, h = it.find((x) => x.id === "h")!;
  assert.equal(s.amount, 24 * 600);       // 8 to 31 Dec
  assert.equal(s.type, "income");
  assert.equal(h.amount, 92 * 365);
  assert.equal(planned(d, "2027-01").filter((x) => x.src === "i" && x.id === "h").length, 0, "no HDFC credit in January");
});

test("closing balances leave out carry-overs", () => {
  const tx = [{ id: "co", type: "carry", dir: "out", accountId: "h", carry: 100000, amount: 100000, date: "2026-11-30" },
    { id: "ci2", type: "carry", dir: "in", accountId: "h", carry: 100000, amount: 100000, date: "2026-12-01" }];
  const c = closing(md([hdfc], tx, "2026-12-08"), "h", "2026-11-29", "2026-12-01");
  assert.deepEqual([...c.values()], [3650000, 3650000, 3650000]);
});
