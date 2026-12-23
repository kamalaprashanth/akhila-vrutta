// Records: noting with times, amounts, planned checks, skipped and not noted, the day and the average day
// (approved mockups, 22 Dec 2026). Made-up sample; general words only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { afterNotes, avgDay, dayRows, lastAmt, moveTime, timeUses, valsOf, hm, type Reader } from "../../app/modules/records/data.ts";

const store = (cols: Record<string, Array<Record<string, unknown>>>): Reader => ({
  all: (c) => (cols[c] ?? []) as never, get: (c, id) => (cols[c] ?? []).find((x) => x.id === id) as never,
});
const base = () => ({
  rcNames: [{ id: "p", name: "Pa" }],
  rcHeads: [{ id: "hr", who: "p", title: "Doses", kind: "routine" }, { id: "hm", who: "p", title: "Meals", kind: "routine" }, { id: "hv", who: "p", title: "Checks", kind: "values" }],
  rcItems: [
    { id: "dose", head: "hr", label: "Dose B", slots: ["Breakfast", "Lunch", "Dinner"], from: "2026-12-01", amt: "u" },
    { id: "meal", head: "hm", label: "Meal", slots: ["Breakfast", "Lunch", "Dinner"], from: "2026-12-01", with: { Lunch: { parts: [{ item: "dose", slot: "Lunch" }], ask: "chk" } } },
    { id: "pill", head: "hr", label: "Pill", slots: ["Morning"], from: "2026-12-01" },
  ],
  rcFields: [{ id: "chk", head: "hv", label: "Level", type: "number", unit: "mg", hist: 1, lo: 80, hi: 180, plan: ["Early", "After lunch"], planFrom: "2026-12-20", after: { "After lunch": { item: "meal", slot: "Lunch", mins: 120 } } }],
  rcTakes: [
    { id: "t1", item: "dose", slot: "Lunch", date: "2026-12-22", at: "12:55", amt: 8 },
    { id: "t2", item: "meal", slot: "Lunch", date: "2026-12-22", at: "13:00" },
    { id: "t3", item: "dose", slot: "Breakfast", date: "2026-12-21", at: "08:35", amt: 6 },
    { id: "t4", item: "dose", slot: "Lunch", date: "2026-12-21", at: "13:10", amt: 10 },
  ],
  rcVals: [
    { id: "v1", field: "chk", v: 142, date: "2026-12-22", at: "07:30", slot: "Early" },
    { id: "v2", field: "chk", v: "", date: "2026-12-21", slot: "After lunch", skip: "Not at home" },
    { id: "v3", field: "chk", v: 198, date: "2026-12-21", at: "15:00", slot: "After lunch" },
    { id: "v4", field: "chk", v: 240, date: "2026-12-21", at: "17:40" },
  ],
});

test("skipped checks aren't values: charts and latest leave them out", () => {
  assert.deepEqual(valsOf(store(base()), "chk").map((v) => v.id).sort(), ["v1", "v3", "v4"]);
});

test("a day: noted by time; planned not noted is due today, missed before; the pill (no amount, not linked) stays out", () => {
  const rows = dayRows(store(base()), "p", "2026-12-22", "2026-12-22");
  assert.deepEqual(rows.filter((x) => x.at != null).map((x) => `${hm(x.at!)} ${x.label} ${x.slot} ${x.text}`), ["7:30am Level Early 142 mg", "12:55pm Dose B Lunch 8 u", "1pm Meal Lunch done"]);
  assert.ok(rows.some((x) => x.slot === "After lunch" && x.state === "due"));
  assert.ok(!rows.some((x) => x.label === "Pill"));
  const y = dayRows(store(base()), "p", "2026-12-21", "2026-12-22");
  assert.equal(y.find((x) => x.label === "Level" && x.slot === "Early")!.state, "missed");
  assert.equal(y.find((x) => x.id === "v2")!.state, "skip");
  assert.equal(y.find((x) => x.id === "v3")!.off, "hi");
  assert.equal(y.find((x) => x.id === "v4")!.slot, "Extra");
});

test("the average day counts readings only; skipped and not noted are counted apart", () => {
  const a = avgDay(store(base()), "p", "2026-12-16", "2026-12-22", "2026-12-22");
  const al = a.checks.find((c) => c.slot === "After lunch")!;
  assert.equal(al.n, 1); assert.equal(al.avg, 198); assert.equal(al.skipped, 1); assert.equal(al.missed, 1);   // 20th not noted; 22nd still due
  const early = a.checks.find((c) => c.slot === "Early")!;
  assert.equal(early.missed, 2);   // 20th and 21st
  const lunch = a.takes.find((t) => t.item === "dose" && t.slot === "Lunch")!;
  assert.equal(lunch.at, 783);   // 12:55 and 1:10 → 1:02:30, rounded assert.equal(lunch.amt, 9);
  assert.equal(a.planned, 5); assert.equal(a.noted, 2);
});

test("last amount for a time, else any time", () => {
  const r = store(base());
  assert.equal(lastAmt(r, "dose", "Lunch"), 8);
  assert.equal(lastAmt(r, "dose", "Dinner"), 8);
  assert.equal(lastAmt(r, "meal", "Lunch"), null);
});

test("remind 2 hours after the meal was noted, until the check is noted", () => {
  const ns = afterNotes(store(base()), new Date(2026, 11, 22, 13, 30));
  assert.equal(ns.length, 1);
  assert.equal(ns[0]!.at.getHours(), 15); assert.equal(ns[0]!.title, "Pa: After lunch");
  const done = base(); done.rcVals.push({ id: "v5", field: "chk", v: 170, date: "2026-12-22", at: "15:05", slot: "After lunch" });
  assert.equal(afterNotes(store(done), new Date(2026, 11, 22, 13, 30)).length, 0);
});

test("a reminder that falls after midnight is still there when the app is opened after midnight", () => {
  const b = base(); b.rcTakes.push({ id: "t9", item: "meal", slot: "Lunch", date: "2026-12-21", at: "22:45" } as never); b.rcVals = b.rcVals.filter((v) => v.date !== "2026-12-21");
  b.rcTakes = b.rcTakes.filter((t) => t.id !== "t2");
  const ns = afterNotes(store(b), new Date(2026, 11, 22, 0, 10));
  assert.equal(ns.length, 1);
  assert.equal(ns[0]!.at.getTime(), new Date(2026, 11, 22, 0, 45).getTime());
});

test("a renamed time takes its reminder, entries and links along; a dropped one stops them", () => {
  const r = store(base()), meal = r.get("rcItems", "meal") as never as { slots: string[] };
  assert.deepEqual(timeUses(r, "meal", "Lunch"), { past: 1, after: [{ name: "After lunch", mins: 120 }], parts: [] });
  assert.deepEqual(timeUses(r, "dose", "Lunch").parts, ["Meal"]);
  const x = { ...meal, slots: ["Breakfast", "Midday", "Dinner"] } as never, ops = moveTime(r, x, meal as never, "Lunch", "Midday");
  assert.equal((ops.find((o) => o.c === "rcFields")!.r as never as { after: Record<string, { slot: string }> }).after["After lunch"]!.slot, "Midday");
  assert.equal((ops.find((o) => o.c === "rcTakes")!.r as never as { slot: string }).slot, "Midday");
  const d = r.get("rcItems", "dose") as never, gone = moveTime(r, d, d, "Lunch", null);
  assert.deepEqual(gone.map((o) => [o.c, (o.r as { with?: { Lunch?: { ask?: string; parts?: unknown } } }).with]), [["rcItems", { Lunch: { ask: "chk" } }]]);
});
