import { test } from "node:test";
import assert from "node:assert/strict";
import { dayCost, summarise, usd, type UsageDay } from "../../app/core/usage.ts";

const day = (d: string, reads: number, writes = 0, deletes = 0, calls = 0): UsageDay => ({ day: d, reads, writes, deletes, calls });

test("Firebase usage: nothing to pay within the free daily allowance", () => {
  assert.equal(dayCost(day("2026-12-01", 50_000, 20_000, 20_000)), 0);
  // past it: 100,000 reads over = $0.03; 100,000 writes over = $0.09; 100,000 deletes over = $0.01
  assert.ok(Math.abs(dayCost(day("2026-12-01", 150_000, 120_000, 120_000)) - 0.13) < 1e-9);
});

test("Firebase usage: so far this month, the forecast at the last 7 days' pace, and the busiest day", () => {
  const days: UsageDay[] = [day("2026-11-30", 150_000)];   // last month counts towards the pace, not the total
  for (let d = 1; d <= 12; d++) days.push(day(`2026-12-${String(d).padStart(2, "0")}`, d === 12 ? 10_000 : 150_000, 1000, 0, 100));
  const s = summarise({ at: 0, month: "2026-12", days, ai: null, err: "", errCode: "" });
  assert.equal(s.days.length, 12);
  assert.ok(Math.abs(s.soFar - 11 * 0.03) < 1e-9);            // 11 days 100,000 reads over; today is within
  assert.equal(s.daysLeft, 19);
  assert.ok(Math.abs(s.forecast - (11 * 0.03 + 19 * 0.03)) < 1e-9);
  assert.equal(s.busiest.reads?.day, "2026-12-01");
  assert.equal(s.overFree, 11);
  assert.equal(s.calls, 1200);
  assert.equal(usd(0), "$0");
  assert.equal(usd(0.004), "under $0.01");
  assert.equal(usd(0.6), "$0.60");
});
