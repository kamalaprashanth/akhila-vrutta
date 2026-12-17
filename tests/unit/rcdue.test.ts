// Records Due (step 5, approved mockup 17 Dec 2026): by a date, an age, or every so often; on the Dashboard when due. Made-up sample.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addMonths, dobOf, dueText, nextDue, recordNotes, upcoming, type Due, type Reader } from "../../app/modules/records/data.ts";

const store = (cols: Record<string, Array<Record<string, unknown>>>): Reader => ({
  all: (c) => (cols[c] ?? []) as never, get: (c, id) => (cols[c] ?? []).find((x) => x.id === id) as never,
});
const r = store({
  rcNames: [{ id: "kid", name: "Kid" }],
  rcHeads: [{ id: "hd", who: "kid", title: "About", kind: "details" }, { id: "hu", who: "kid", title: "Due", kind: "due" }],
  rcFields: [{ id: "fb", head: "hd", label: "Date of birth", type: "date" }],
  rcVals: [{ id: "v", field: "fb", v: "2021-12-20", date: "2026-01-01" }],
  rcDue: [
    { id: "a", head: "hu", label: "Shot A", how: "age", age: 60 },
    { id: "b", head: "hu", label: "Check B", how: "every", every: 12, from: "2025-12-01" },
    { id: "c", head: "hu", label: "Done C", how: "date", date: "2026-12-01", done: ["2026-12-02"] },
  ],
});

test("months: end of month clamps", () => {
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2024-02-29", 12), "2025-02-28");
  assert.equal(addMonths("2026-11-15", 3), "2027-02-15");
});

test("due: from the date of birth, from the last time done, done once", () => {
  const dob = dobOf(r, "kid"), d = (id: string) => r.get<Due>("rcDue", id)!;
  assert.equal(dob, "2021-12-20");
  assert.equal(nextDue(d("a"), dob), "2026-12-20");
  assert.equal(nextDue(d("a"), null), null);
  assert.equal(nextDue(d("b"), dob), "2026-12-01");
  assert.equal(nextDue({ ...d("b"), done: ["2026-12-03"] }, dob), "2027-12-03");
  assert.equal(nextDue(d("c"), dob), null);
  assert.deepEqual(dueText(d("b"), "2026-12-01", "2026-12-11"), { text: "overdue 10 days", late: true });
  assert.deepEqual(dueText(d("a"), "2026-12-20", "2026-12-11"), { text: "in 9 days", late: false });
  assert.deepEqual(dueText(d("a"), "2031-12-20", "2026-12-11"), { text: "at 5 yrs · Dec 2031", late: false });
  assert.deepEqual(dueText(d("c"), null, "2026-12-11"), { text: "done 2 Dec", late: false });
});

test("due: in what's coming up (Dashboard, Calendar) and a 9 am phone reminder that names nothing", () => {
  const u = upcoming(r, "2026-12-11").filter((x) => x.key.startsWith("rd:"));
  assert.deepEqual(u.map((x) => [x.key, x.date, x.late]), [["rd:b", "2026-12-01", true], ["rd:a", "2026-12-20", false]].sort((a, b) => String(a[1]).localeCompare(String(b[1]))));
  const n = recordNotes(r, new Date(2026, 11, 14, 10), 7);
  assert.deepEqual(n.map((x) => [x.at.getDate(), x.at.getHours(), x.title]), [[20, 9, "Something is due today in Records"]]);
});

test("episode: readings first → last; the same amount each time shows its times", async () => {
  const { epSummary, epLines } = await import("../../app/modules/records/data.ts");
  const e = { id: "e", head: "h", title: "Fever", date: "2026-12-10", ep: 1 as const, log: [
    { at: "2026-12-10T08:00", what: "Temp", v: 101.2, unit: "°F" }, { at: "2026-12-10T21:00", what: "Temp", v: 99.1, unit: "°F" },
    { at: "2026-12-10T14:00", what: "Syrup", v: 5, unit: "ml" }, { at: "2026-12-10T08:15", what: "Syrup", v: 5, unit: "ml" },
    { at: "2026-12-11T07:00", what: "Rest" },
  ] };
  assert.deepEqual(epSummary(e, "2026-12-11"), [["Temp", "101.2 → 99.1°F · 2 readings"], ["Syrup", "5 ml · 8:15am, 2pm"], ["Rest", "7am"]]);
  assert.deepEqual(epLines(e, "2026-12-11")[0], ["10 Dec 8am", "Temp 101.2°F"]);
});

test("read values: only the names go with the text; the reply is matched by name, numbers only", async () => {
  const { parseRead, readPrompt } = await import("../../app/modules/records/data.ts");
  const fs = [{ id: "a", head: "h", label: "HbA1c", type: "number", unit: "%" }, { id: "b", head: "h", label: "Fasting sugar", type: "number", unit: "mg/dL" }] as never[];
  const p = readPrompt(fs, "report text");
  assert.ok(p.includes("- HbA1c (%)") && p.includes("- Fasting sugar (mg/dL)") && p.endsWith("report text"));
  const got = parseRead('Sure:\n```json\n{"hba1c": 6.2, "Fasting Sugar (mg/dL)": "104", "Other": 3, "x": null}\n```', fs);
  assert.deepEqual([...got], [["a", 6.2], ["b", 104]]);
  assert.equal(parseRead("no json here", fs).size, 0);
});
