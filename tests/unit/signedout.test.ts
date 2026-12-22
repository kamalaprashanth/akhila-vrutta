// Signed out while open (approved mockup, 22 Dec 2026): the red line's words.
import { test } from "node:test";
import assert from "node:assert/strict";
globalThis.window ??= globalThis as never;
const { outText } = await import("../../app/core/syncline.ts");

test("says it isn't syncing and how old what's shown is", () => {
  const now = new Date(2026, 11, 22, 15, 0).getTime();
  assert.equal(outText(new Date(2026, 11, 18, 9, 0).getTime(), now), "Signed out · not syncing · showing 18 Dec");
  assert.equal(outText(new Date(2026, 11, 22, 9, 5).getTime(), now), "Signed out · not syncing · showing 9:05am");
  assert.equal(outText(0, now), "Signed out · not syncing");
});
