// The phone's text size (Phase 4, 23 Dec 2026): when rows stack, and how far bar labels may grow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fitFor } from "../../app/core/textsize.ts";
test("normal text is left alone on every phone", () => { for (const w of [320, 360, 393, 412, 480, 800]) assert.deepEqual(fitFor(1, w), { cap: 1, big: false }); });
test("larger text: rows stack once there's little room, wide screens don't", () => {
  assert.equal(fitFor(1.3, 393).big, true); assert.equal(fitFor(1.3, 480).big, false); assert.equal(fitFor(2, 393).big, true); assert.equal(fitFor(2, 800).big, false);
});
test("bar labels stop growing at 1.15", () => { assert.equal(fitFor(1.1, 393).cap, 1); for (const s of [1.3, 2]) assert.ok(Math.abs(fitFor(s, 393).cap * s - 1.15) < 0.002); });
test("a size that can't be read counts as normal", () => { assert.deepEqual(fitFor(NaN, 393), { cap: 1, big: false }); });
