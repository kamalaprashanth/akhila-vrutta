import { test } from "node:test";
import assert from "node:assert/strict";
import { CHUNK, ctLen, pieces, pool, chunkAad } from "../../app/core/pvmedia.ts";

test("a private photo or video is cut into 900 KB pieces, each sealed on its own (11 Dec 2026)", async () => {
  assert.equal(pieces(1), 1);
  assert.equal(pieces(CHUNK), 1);
  assert.equal(pieces(CHUNK + 1), 2);
  assert.equal(pieces(100 * 1048576), 114);
  const size = 2 * CHUNK + 5;
  assert.deepEqual([0, 1, 2].map((i) => ctLen(size, i)), [CHUNK + 16, CHUNK + 16, 5 + 16]);
  assert.notEqual(chunkAad("pv/a", 0), chunkAad("pv/a", 1));
  let live = 0, most = 0;
  const seen: number[] = [];
  await pool(20, async (i) => { live++; most = Math.max(most, live); await new Promise((r) => setTimeout(r, 5)); seen.push(i); live--; });
  assert.equal(most, 6);
  assert.deepEqual([...seen].sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i));
  await assert.rejects(pool(5, async (i) => { if (i === 2) throw new Error("piece 2"); }), /piece 2/);
});

test("a piece count comes from the item's ivs, not the relay (which is 0 once everyone has a copy)", async () => {
  const { count } = await import("../../app/core/pvmedia.ts");
  assert.equal(count({ id: "a", size: 10, fam: 0, ivs: ["x", "y"], v: 2 }), 2);
  assert.equal(count({ id: "a", size: 10, fam: 3 }), 3);
});

test("Drive only (12 Dec 2026): a piece is fetched from the sender's Drive file by its own byte range", async () => {
  const { pieceAt } = await import("../../app/core/pvmedia.ts");
  const size = 2 * CHUNK + 5;
  // the pieces lie back to back in the Drive file
  assert.equal(pieceAt(0), 0);
  assert.equal(pieceAt(1), ctLen(size, 0));
  assert.equal(pieceAt(2), ctLen(size, 0) + ctLen(size, 1));
  assert.equal(pieceAt(2) + ctLen(size, 2), [0, 1, 2].reduce((s, i) => s + ctLen(size, i), 0));
});
