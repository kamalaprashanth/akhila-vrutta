// The round + goes away while scrolling down (Phase 4, 23 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { plusAway } from "../../app/core/phone.ts";
test("down hides it, up brings it back, a tiny move changes nothing", () => {
  assert.equal(plusAway(200, 100, 1000, false), true); assert.equal(plusAway(150, 200, 1000, true), false);
  assert.equal(plusAway(204, 200, 1000, true), true); assert.equal(plusAway(204, 200, 1000, false), false);
});
test("it's there at the top and at the end of the page", () => { assert.equal(plusAway(10, 0, 1000, true), false); assert.equal(plusAway(998, 900, 1000, true), false); });
