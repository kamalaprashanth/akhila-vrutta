// The phone's Back (Phase 4, 23 Dec 2026): the page's own arrow, then Home, then close.
import { test } from "node:test";
import assert from "node:assert/strict";
import { backTo } from "../../app/core/native.ts";
test("Back: up, Home, close", () => {
  assert.equal(backTo("#/money/loan", "#/money/accounts", "#/today"), "#/money/accounts");
  assert.equal(backTo("#/money/accounts", "", "#/today"), "#/today");
  assert.equal(backTo("#/settings/bk", "#/settings", "#/today"), "#/settings");
  for (const h of ["#/today", "", "#/"]) assert.equal(backTo(h, "", "#/today"), "");
});
