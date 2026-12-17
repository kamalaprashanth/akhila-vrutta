// Parking (17 Dec 2026): earnings count to the Tuesday the money comes back, and only what the main account can
// spare until then is offered. A made-up sample.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { backBy, monthSetAside, parkEarns } from "../../app/modules/money/calc/reserve.ts";

test("back by: the Tuesday on or before the bill, never before today", () => {
  assert.equal(backBy("2026-12-26", "2026-12-17"), "2026-12-22");   // Sat → Tue
  assert.equal(backBy("2026-12-28", "2026-12-17"), "2026-12-22");   // Mon → Tue before
  assert.equal(backBy("2026-12-22", "2026-12-17"), "2026-12-22");   // a Tuesday itself
  assert.equal(backBy("2026-12-18", "2026-12-17"), "2026-12-17");   // its Tuesday has passed: today
});

const data = (mainOpening: number) => new MoneyData({
  accounts: [
    { id: "hd", name: "HDFC", type: "bank", main: true, opening: mainOpening, openDate: "2026-01-01" },
    { id: "sl", name: "Slice", type: "bank", reserve: true, park: true, rate: 6, opening: 0, openDate: "2026-01-01" },
  ],
  recurring: [{ id: "rent", name: "Rent", type: "expense", budget: true, park: true, amount: 3150000, freq: "monthly", start: "2026-12", day: 26, accountId: "hd" }],
} as never, "2026-12-17");

test("earnings: to the Tuesday (₹26), not the due date (₹48)", () => {
  const m = monthSetAside(data(10000000))!;
  const lines = [...m.park!.cards, ...m.park!.budgets];
  assert.equal(Math.round(parkEarns(data(10000000), lines) / 100), 26);
});

test("room: a main account that can't spare it gets no bill to park", () => {
  const poor = monthSetAside(data(61475))!, rich = monthSetAside(data(10000000))!;
  assert.equal(poor.fits.size, 0);
  assert.ok(poor.room < 3150000);
  assert.equal(poor.firstBack, "2026-12-22");
  assert.equal(rich.fits.size, 1);
});
