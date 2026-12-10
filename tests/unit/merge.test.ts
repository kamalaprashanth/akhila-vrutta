// Merging the same person added twice (owner's decision, 10 Dec 2026): papers, files and health records move over.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergePlan, type Reader } from "../../app/modules/documents/data.ts";
import type { Rec } from "../../app/core/store.ts";

const reader = (cols: Record<string, Rec[]>): Reader => ({
  all: <T extends Rec>(c: string) => (cols[c] ?? []) as T[],
  get: <T extends Rec>(c: string, id: string) => (cols[c] ?? []).find((x) => x.id === id) as T | undefined,
});

test("everything of the duplicate moves to the kept person, and the duplicate goes", () => {
  const r = reader({
    docOwners: [{ id: "a", name: "KP", rel: "me", group: "people" }, { id: "b", name: "KP", rel: "me", group: "people" }],
    docs: [{ id: "d1", owner: { c: "docOwners", id: "b" } }, { id: "d2", owner: { c: "docOwners", id: "a" } }, { id: "d3", owner: { c: "props", id: "b" } }],
    files: [{ id: "f1", owner: { c: "docOwners", id: "b" } }],
    hlReadings: [{ id: "h1", person: "b" }, { id: "h2", person: "a" }],
    hlProfiles: [{ id: "b", height: 172 }],
  });
  const ops = mergePlan(r, "b", "a");
  const by = (c: string, id: string) => ops.find((o) => o.c === c && o.id === id);
  assert.deepEqual((by("docs", "d1")!.r as unknown as { owner: unknown }).owner, { c: "docOwners", id: "a" });
  assert.equal(by("docs", "d2"), undefined);   // already the kept person's
  assert.equal(by("docs", "d3"), undefined);   // a property's paper with the same id is someone else's
  assert.deepEqual((by("files", "f1")!.r as unknown as { owner: unknown }).owner, { c: "docOwners", id: "a" });
  assert.equal((by("hlReadings", "h1")!.r as unknown as { person: string }).person, "a");
  assert.equal((by("hlProfiles", "a")!.r as unknown as { height: number }).height, 172);
  assert.deepEqual(ops[ops.length - 1], { c: "docOwners", id: "b", r: null });
  assert.deepEqual(mergePlan(r, "a", "a"), []);
});
