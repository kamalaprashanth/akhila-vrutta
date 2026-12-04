// The private space (4 Dec 2026): its secret word matches however it's typed; its PIN check is slow and salted;
// it is never in a backup.
import "../../app/core/features.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { __test } from "../../app/core/private.ts";
import { BACKED_UP } from "../../app/core/backup.ts";
import { PRIVATE } from "../../app/core/store.ts";

test("the secret word matches with any capitals and spaces", async () => {
  assert.equal(__test.normWord("  Mango   RAIN "), "mango rain");
  assert.equal(await __test.wordHash("Mango Rain"), await __test.wordHash("mango  rain "));
  assert.notEqual(await __test.wordHash("mango rain"), await __test.wordHash("mango rains"));
});
test("the PIN is kept only as a salted, slow hash", async () => {
  const a = await __test.pinHash("123456", "c2FsdHNhbHRzYWx0c2FsdA=="), b = await __test.pinHash("123456", "b3RoZXJzYWx0b3RoZXJzYQ==");
  assert.notEqual(a, b);
  assert.equal(a, await __test.pinHash("123456", "c2FsdHNhbHRzYWx0c2FsdA=="));
  assert.ok(!a.includes("123456"));
});
test("the private space is never in a backup", () => {
  assert.ok(!BACKED_UP().includes(PRIVATE));
});
