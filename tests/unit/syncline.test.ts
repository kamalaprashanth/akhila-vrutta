// The sync state line (approved mockup, 18 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { syncState } from "../../app/core/syncline.ts";

test("sync line: hidden when sent; waiting offline; syncing on a slow network; stuck after half an hour", () => {
  const t = 1_000_000_000;
  assert.equal(syncState(0, 0, false, t), null);
  assert.deepEqual(syncState(2, t - 1000, false, t), { kind: "wait", text: "Waiting for network · 2 changes not sent yet" });
  assert.equal(syncState(1, t - 3000, true, t), null, "a quick save never flashes");
  assert.deepEqual(syncState(1, t - 15_000, true, t), { kind: "sync", text: "Syncing… 1 change" });
  assert.deepEqual(syncState(3, t - 2 * 3600_000, false, t), { kind: "stuck", text: "Not synced for 2 hours · pull down to try now" });
  assert.deepEqual(syncState(3, t - 40 * 60_000, true, t), { kind: "stuck", text: "Not synced for 40 min · pull down to try now" });
});
