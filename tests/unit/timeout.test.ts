// The time limit on things that might never answer (2 Dec 2026: the first unlock on a fresh phone install waited
// forever for the cloud).
import { test } from "node:test";
import assert from "node:assert/strict";
import { TimedOut, withTimeout } from "../../app/core/timeout.ts";

test("an answer in time comes through", async () => {
  assert.equal(await withTimeout(Promise.resolve(7), 50, "x"), 7);
});
test("no answer: a TimedOut error naming what didn't answer", async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 30, "The cloud"), (e: unknown) => e instanceof TimedOut && /The cloud didn't answer/.test((e as Error).message));
});
test("a failure in time is passed on as it is", async () => {
  await assert.rejects(withTimeout(Promise.reject(new Error("denied")), 50, "x"), /denied/);
});
