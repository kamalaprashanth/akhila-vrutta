import { test } from "node:test";
import assert from "node:assert/strict";
import { openText, outText, syncState } from "../../app/core/syncline.ts";
import { notOpened, syncWords } from "../../app/orbit/messages.ts";

test("the new design's words for the line under the title", () => {
  const now = new Date(2026, 11, 20, 12).getTime(), at = new Date(2026, 11, 20, 10, 42).getTime(), old = new Date(2026, 11, 18).getTime();
  assert.equal(syncWords(syncState(3, now - 20_000, true, now)!.text), "Saving 3 changes");
  assert.equal(syncWords(syncState(1, now - 20_000, false, now)!.text), "No internet. 1 change saved on this device");
  assert.equal(syncWords(syncState(1, now - 2 * 3600_000, true, now)!.text), "Not synced for 2 hours. Pull down to try now");
  assert.equal(syncWords(openText(2000, at, true, now)!.text), "Updating. Showing what was here at 10:42 am");
  assert.equal(syncWords(openText(2000, old, false, now)!.text), "No internet. Showing what was here on 18 Dec");
  assert.equal(syncWords(outText(0, now)), "Signed out, so not syncing");
  assert.match(notOpened("<b>x</b>"), /&lt;b&gt;x&lt;\/b&gt; could not be opened/);
});
