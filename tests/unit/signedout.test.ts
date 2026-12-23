// Signed out while open (approved mockup, 22 Dec 2026): the red line's words.
import { test } from "node:test";
import assert from "node:assert/strict";
globalThis.window ??= globalThis as never;
const { openText, outText } = await import("../../app/core/syncline.ts");

test("says it isn't syncing and how old what's shown is", () => {
  const now = new Date(2026, 11, 22, 15, 0).getTime();
  assert.equal(outText(new Date(2026, 11, 18, 9, 0).getTime(), now), "Signed out · not syncing · showing 18 Dec");
  assert.equal(outText(new Date(2026, 11, 22, 9, 5).getTime(), now), "Signed out · not syncing · showing 9:05am");
  assert.equal(outText(0, now), "Signed out · not syncing");
});

test("opened before the cloud answered (23 Dec 2026): nothing for a second, then Updating…; no internet says so", () => {
  const now = new Date(2026, 11, 23, 11, 0).getTime(), from = new Date(2026, 11, 23, 10, 42).getTime();
  assert.equal(openText(900, from, true, now), null);
  assert.deepEqual(openText(1100, from, true, now), { kind: "sync", text: "Updating… · showing 10:42am" });
  assert.deepEqual(openText(100, from, false, now), { kind: "wait", text: "No internet · showing 10:42am" });
  assert.equal(openText(5000, new Date(2026, 11, 20).getTime(), true, now)!.text, "Updating… · showing 20 Dec");
  assert.equal(openText(5000, 0, true, now)!.text, "Updating…");
});
