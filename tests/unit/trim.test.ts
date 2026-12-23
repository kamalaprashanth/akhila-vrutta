// Requests and shared loans are kept to a limit per account (Phase 2 review, 23 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { overLimit } = createRequire(import.meta.url)("../../functions/trim-core.js") as { overLimit(l: { who: string; at: number; ref: string }[], max: number, days: number, now?: number): string[] };

test("each account keeps its newest; old ones go by age; nobody else's are touched", () => {
  const D = 864e5, now = 100 * D, list = [{ who: "a", at: now - 95 * D, ref: "a-old" }, { who: "a", at: now - 3 * D, ref: "a1" }, { who: "a", at: now - 1 * D, ref: "a3" }, { who: "a", at: now - 2 * D, ref: "a2" }, { who: "b", at: now, ref: "b1" }];
  assert.deepEqual(overLimit(list, 2, 90, now).sort(), ["a-old", "a1"]);
  assert.deepEqual(overLimit(list, 4, 0, now), []);
});
