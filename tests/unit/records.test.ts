import { test } from "node:test";
import assert from "node:assert/strict";
import { copyPlan, hasCard, leftNow, outside, pinLines, recordNotes, timeline, upcoming, yearsSince, type Reader } from "../../app/modules/records/data.ts";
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
  // remind a day before too (17 Dec 2026): a second note at 9 the day before, still saying nothing private
  const r2 = store({ ...Object.fromEntries(["rcNames", "rcHeads", "rcItems", "habitLog"].map((c) => [c, r.all(c)])), rcEvents: [{ id: "e1", head: "h1", title: "Review", date: "2026-12-02", next: "2026-12-15", nextWhat: "Follow-up", early: 1 }] });
  const n2 = recordNotes(r2, new Date(2026, 11, 11, 10));
  assert.deepEqual(n2.map((x) => [x.at.getDate(), x.at.getHours(), x.title]), [[15, 9, "Something is due today in Records"], [14, 9, "Something is due tomorrow in Records"]]);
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

// approved mockups, 12 Dec 2026: the history says what changed; habits follow the item's times and icon
import { changesOf, habitFixes, type Item } from "../../app/modules/records/data.ts";
import { slotsOn, type Habit } from "../../app/modules/habits/data.ts";
const mk = (o: Partial<Item>): Item => ({ id: "i", head: "h", label: "Item A", slots: ["Morning", "Night"], from: "2026-12-02", ...o } as Item);
test("Records history: what changed, old → new", () => {
  const ch = changesOf(mk({}), mk({ label: "Item A 500", slots: ["Morning"], until: "2026-12-31", icon: "💊" }), "2026-12-12");
  assert.deepEqual(ch.map((c) => [c.k, c.a, c.b]), [["Renamed", "Item A", "Item A 500"], ["Times changed", "Morning, Night", "Morning only"], ["End date set", "none", "31 Dec"], ["Icon changed", "none", "💊"]]);
  assert.deepEqual(changesOf(mk({}), mk({}), "2026-12-12"), []);
});
test("Records › Habits: a linked habit gets the item's times and icon; a day ticked before counts its first times", () => {
  const store: Record<string, Record<string, unknown>[]> = {
    rcItems: [mk({ habit: "hb", icon: "💊", slots: ["Morning", "After lunch", "Night"] })],
    habits: [{ id: "hb", name: "Item A", kind: "amount", target: 3, unit: "times", start: "2026-12-02" }],
    habitLog: [{ id: "hb_2026-12-10", h: "hb", d: "2026-12-10", v: 2 }],
  };
  const r = { all: (c: string) => store[c] ?? [], get: (c: string, id: string) => (store[c] ?? []).find((x) => x.id === id) } as never;
  const fix = habitFixes(r);
  assert.equal(fix.length, 1);
  assert.deepEqual((fix[0]!.r as Habit).slots, ["Morning", "After lunch", "Night"]);
  assert.equal((fix[0]!.r as Habit).icon, "💊");
  store.habits = [fix[0]!.r as never];
  assert.equal(habitFixes(r).length, 0);
  assert.deepEqual(slotsOn(r, fix[0]!.r as Habit, "2026-12-10"), ["Morning", "After lunch"]);
});

test("pins: a detail follows its heading until it has its own choice", () => {
  const mk = (head: object, a: object, b: object) => store({ rcHeads: [{ id: "h", who: "me", title: "D", kind: "details", ...head }], rcFields: [{ id: "a", head: "h", label: "A", type: "text", order: 0, ...a }, { id: "b", head: "h", label: "B", type: "text", order: 1, ...b }], rcVals: [{ id: "va", field: "a", v: "1", date: "2026-12-01" }, { id: "vb", field: "b", v: "2", date: "2026-12-01" }] });
  const says = (r: Reader): string => { const h = r.get("rcHeads", "h") as never; return `${hasCard(r, h)}:${pinLines(r, h, "2026-12-10").map((x) => x[0]).join("")}`; };
  assert.equal(says(mk({}, {}, {})), "false:"); assert.equal(says(mk({ pin: 1 }, {}, {})), "true:AB");
  assert.equal(says(mk({}, { pin: 1 }, {})), "true:A"); assert.equal(says(mk({ pin: 1 }, { pin: 0 }, {})), "true:B"); assert.equal(says(mk({ pin: 1 }, { pin: 0 }, { pin: 0 })), "false:");
});
