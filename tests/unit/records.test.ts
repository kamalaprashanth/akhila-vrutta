import { test } from "node:test";
import assert from "node:assert/strict";
import { copyPlan, leftNow, outside, recordNotes, timeline, upcoming, yearsSince, type Reader } from "../../app/modules/records/data.ts";
import { textPdf } from "../../app/modules/records/pdf.ts";

const store = (d: Record<string, Record<string, unknown>[]>): Reader => ({
  all: (c) => (d[c] ?? []) as never[],
  get: (c, id) => (d[c] ?? []).find((x) => x.id === id) as never,
});
const r = store({
  rcNames: [{ id: "me", name: "Me" }],
  rcHeads: [{ id: "h1", who: "me", title: "Visits", kind: "events" }, { id: "h2", who: "me", title: "Daily", kind: "routine" }, { id: "h3", who: "me", title: "Numbers", kind: "values" }],
  rcEvents: [{ id: "e1", head: "h1", title: "Review", date: "2026-12-02", next: "2026-12-15", nextWhat: "Follow-up" }, { id: "e0", head: "h1", title: "First", date: "2026-11-01", next: "2026-11-20" }],
  rcItems: [{ id: "i1", head: "h2", label: "Item A", slots: ["Morning", "Night"], from: "2026-12-01", left: 10, leftOn: "2026-12-01", alert: 5, habit: "hb" }],
  habitLog: [{ id: "hb_1", h: "hb", d: "2026-12-05", v: 2 }, { id: "hb_2", h: "hb", d: "2026-12-06", v: 2 }, { id: "hb_3", h: "hb", d: "2026-12-07", v: 1 }],
  rcFields: [{ id: "f1", head: "h3", label: "A", type: "number", hist: 1, lo: 4, hi: 5.6 }],
  rcVals: [{ id: "v1", field: "f1", v: 6.1, date: "2026-12-02" }],
});

test("Records: what's coming up goes to Home, Calendar and the phone's reminders, with nothing on the lock screen about it", () => {
  const u = upcoming(r, "2026-12-11");
  assert.deepEqual(u.map((x) => x.key), ["rl:i1", "rn:e1"]);   // 5 left (10 − 5 ticked) reaches the reminder at 5; e0's next step was followed by a later entry
  assert.equal(u[1]!.title, "Follow-up");
  assert.equal(u[1]!.href, "#/records/me/e/e1");
  const notes = recordNotes(r, new Date(2026, 11, 11, 10));
  assert.equal(notes.length, 1);
  assert.equal(notes[0]!.at.getDate(), 15);
  assert.ok(!/Follow|Review|Item/.test(notes[0]!.title));
});
test("Records: count left, ranges, years, the timeline, copying headings", () => {
  assert.equal(leftNow(r, r.get("rcItems", "i1")!, "2026-12-11"), 5);
  assert.equal(outside(r.get("rcFields", "f1")!, 6.1), "high");
  assert.equal(outside(r.get("rcFields", "f1")!, 3), "low");
  assert.equal(outside(r.get("rcFields", "f1")!, 5), "");
  assert.equal(yearsSince("1988-03-04", "2026-03-03"), 37);
  assert.equal(yearsSince("1988-03-04", "2026-03-04"), 38);
  const tl = timeline(r, "me");
  assert.deepEqual(tl.map((l) => l.date), [...tl.map((l) => l.date)].sort().reverse());
  let n = 0;
  const ops = copyPlan(r, "me", "dad", () => `n${++n}`);
  assert.equal(ops.filter((o) => o.c === "rcHeads").length, 3);
  assert.ok(ops.every((o) => o.c !== "rcVals" && o.c !== "rcEvents"));
  assert.ok(ops.filter((o) => o.c === "rcFields").every((o) => ops.some((h) => h.c === "rcHeads" && h.r.id === (o.r as unknown as { head: string }).head)));
});
test("Records: the Summary's PDF is a real PDF, ₹ written as Rs", () => {
  const b = textPdf("Me · summary", "As of 11 Dec", [["Weight", "78.4 kg"], ["Amount", "₹800 (paid)"], ["Long", "word ".repeat(1500)]]);
  const s = Buffer.from(b).toString("latin1");
  assert.ok(s.startsWith("%PDF-1.4") && s.trimEnd().endsWith("%%EOF"));
  assert.ok(s.includes("Rs 800 \\(paid\\)"));
  assert.ok(/\/Count [2-9]/.test(s));   // long text runs onto another page
});
