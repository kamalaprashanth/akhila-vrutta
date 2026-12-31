import test from "node:test";
import assert from "node:assert/strict";
import { profitSplit, type HoldGains } from "../../app/modules/money/calc/gains.ts";
const g = (lots: { q: number; u: number; p: number }[], price: number, fx: number, undated = 0): HoldGains => ({ kind: "us", h: { fx }, price, undated, lots }) as unknown as HoldGains;
test("a US stock's profit: the share price's part and the dollar's part add up to it", () => {
  // 2 shares at $150 and ₹85, now $182 and ₹90 (the approved drawing's figures)
  const P = profitSplit(g([{ q: 0.75, u: 150, p: 150 * 85 * 100 }, { q: 1.25, u: 150, p: 150 * 85 * 100 }], 182 * 90 * 100, 90))!;
  assert.equal(P.price, 544000); assert.equal(P.dollar, 182000); assert.equal(P.price + P.dollar, 726000); assert.equal(P.paidRate, 85); assert.equal(P.paidUsd, 150);
});
test("no split without every purchase's own dollar price", () => { assert.equal(profitSplit(g([{ q: 1, u: 0, p: 1000 }], 2000, 90)), null); assert.equal(profitSplit(g([{ q: 1, u: 10, p: 85000 }], 90000, 90, 1)), null); });
