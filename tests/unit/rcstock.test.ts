// Records routine stock (step 3, approved mockup 17 Dec 2026): how long the count lasts, refill date, skipped times. Made-up sample.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lastsTill, refillOn, skipped, stockLine, type Item, type Reader } from "../../app/modules/records/data.ts";

const store = (cols: Record<string, Array<Record<string, unknown>>>): Reader => ({
  all: (c) => (cols[c] ?? []) as never, get: (c, id) => (cols[c] ?? []).find((x) => x.id === id) as never,
});
const item = { id: "i1", head: "h", label: "Tablet", slots: ["Morning", "Night"], from: "2026-12-01", left: 20, leftOn: "2026-12-10", alert: 6, habit: "hb" } as Item;

test("lasts: the count left at its times a day, ticks since taken off; refill date when it reaches the reminder", () => {
  const r = store({ habitLog: [{ id: "a", h: "hb", d: "2026-12-10", v: 2 }, { id: "b", h: "hb", d: "2026-12-11", v: 2 }] });
  // 20 − 4 = 16 left, 2 a day: 8 days from the 12th → till the 19th; 6 left after 5 days → the 17th
  assert.equal(lastsTill(r, item, "2026-12-12"), "2026-12-19");
  assert.equal(stockLine(r, item, "2026-12-12"), "16 left · 8 days");
  assert.equal(refillOn(r, item, "2026-12-12"), "2026-12-17");
  assert.equal(lastsTill(r, { ...item, left: undefined } as Item, "2026-12-12"), null);
  assert.equal(stockLine(r, { ...item, stopped: "2026-12-11" } as Item, "2026-12-12"), "16 left");
});

test("skipped: this month, from the first tick, which times were missed; never today", () => {
  const r = store({ habitLog: [
    { id: "a", h: "hb", d: "2026-12-01", v: 2, s: ["Morning", "Night"] },
    { id: "b", h: "hb", d: "2026-12-02", v: 1, s: ["Night"] },
    { id: "c", h: "hb", d: "2026-12-04", v: 2, s: ["Morning", "Night"] },
  ] });
  assert.deepEqual(skipped(r, item, "2026-12-05"), [{ d: "2026-12-02", slots: ["Morning"] }, { d: "2026-12-03", slots: ["Morning", "Night"] }]);
  assert.deepEqual(skipped(r, { ...item, habit: undefined } as Item, "2026-12-05"), []);
  assert.deepEqual(skipped(r, item, "2027-01-02"), [{ d: "2027-01-01", slots: ["Morning", "Night"] }], "a new month starts again");
});
