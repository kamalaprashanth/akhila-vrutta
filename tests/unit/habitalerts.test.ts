// Habits on the phone (25 Dec 2026): each one's reminders, the nudge, the widgets' numbers, taps saved later, and the timer.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as H from "../../app/modules/habits/data.ts";
import * as A from "../../app/modules/habits/alerts.ts";
import * as T from "../../app/modules/habits/timer.ts";
import { householdNotes } from "../../app/modules/household/data.ts";
import type { Todo } from "../../app/modules/habits/todos.ts";

const D = "2026-12-24"; // a Thursday
const at = (n: number): string => H.addDays(D, n);
type Db = Record<string, { id: string }[]>;
const store = (db: Db): H.Reader => ({ all: ((c: string) => db[c] ?? []) as never, get: ((c: string, id: string) => (db[c] ?? []).find((x) => x.id === id)) as never });
const h = (id: string, x: Partial<H.Habit> = {}): H.Habit => ({ id, name: id, kind: "check", start: at(-20), ...x });
const log = (id: string, d: string, v: number, x: Partial<H.Log> = {}): H.Log => ({ id: `${id}_${d}`, h: id, d, v, ...x });
const run = (n: string, d: string): H.Log[] => [1, 2, 3, 4, 5].map((i) => log(n, H.addDays(d, -i), 1));
const td = (id: string, x: Partial<Todo> = {}): Todo => ({ id, list: "todo", text: id, added: at(-10), ...x });
const eight = { times: ["20:00"] };
const of = (p: A.Plan, key: string): string[] => p.alerts.filter((a) => a.key === key).map((a) => `${a.d.slice(8)} ${a.time}`);
const NO = { habitPrefs: [{ id: "prefs", nudge: "" }] };

test("a reminder as saved: real times once, in order; every weekday is the same as none named", () => {
  assert.deepEqual(A.cleanRemind({ times: ["20:00", "06:15", "20:00", "25:00", "7:00", ""], days: [6, 0, 0, 9] }), { times: ["06:15", "20:00"], days: [0, 6] });
  assert.deepEqual(A.cleanRemind({ times: ["06:00"], days: [0, 1, 2, 3, 4, 5, 6], loud: true, before: 2 }), { times: ["06:00"], loud: true, before: 2 }); assert.equal(A.cleanRemind({ times: [""] }), undefined); assert.equal(A.cleanRemind(undefined), undefined);
  assert.equal(A.cleanRemind({ times: Array.from({ length: 9 }, (_, i) => `0${i}:00`) })!.times.length, 6);
});
test("a reminder comes only when it's still wanted: not when done, on a day off, stopped, or on another day", () => {
  const p = (x: Partial<H.Habit>, logs: H.Log[] = []): string[] => of(A.phonePlan(store({ ...NO, habits: [h("a", { remind: eight, ...x })], habitLog: logs }), D), "h:a");
  assert.equal(p({}).length, 14); assert.equal(p({})[0], "24 20:00"); assert.equal(p({}, [log("a", D, 1)])[0], "25 20:00"); assert.equal(p({}, [log("a", D, 0, { off: "Travel" }), log("a", at(1), 0, { off: "Travel" })])[0], "26 20:00");
  assert.deepEqual(p({ stopped: at(1) }), ["24 20:00"]); assert.deepEqual(p({ days: [0] }), ["28 20:00", "04 20:00"]); assert.deepEqual(p({ remind: { times: ["06:00", "20:00"], days: [3] } }), ["24 06:00", "24 20:00", "31 06:00", "31 20:00"]);
  assert.equal(p({ start: at(10) }).length, 4); assert.deepEqual(p({ slots: ["Morning"] }), []); assert.deepEqual(p({ remind: undefined }), []);
  assert.equal(p({ kind: "amount", target: 8 }, [log("a", D, 7)])[0], "24 20:00"); assert.equal(p({ kind: "amount", target: 8 }, [log("a", D, 8)])[0], "25 20:00");
  const wk = { kind: "weekly" as const, target: 2 };   // Mon–Sun: 21 to 27
  assert.equal(p(wk, [log("a", at(-3), 1)])[0], "24 20:00"); assert.equal(p(wk, [log("a", at(-3), 1), log("a", at(-2), 1)])[0], "28 20:00", "the week's done: from Monday"); assert.equal(p(wk, [log("a", D, 1)])[0], "25 20:00");
  assert.equal(p({ kind: "avoid" })[0], "24 20:00"); assert.equal(p({ kind: "avoid" }, [log("a", D, 1)])[0], "25 20:00", "slipped: nothing more today");
});
test("its words: the days in a row, one waiting from before, one to avoid; Hide details names nothing", () => {
  const db: Db = { ...NO, habits: [h("Read", { remind: eight }), h("Lamp", { remind: { times: ["06:00"], loud: true }, kind: "steps", steps: [{ id: "a", t: "a" }], target: 1 }), h("Sugar", { kind: "avoid", start: at(-3), remind: eight }), h("Filter", { repeat: { k: "every", n: 7, from: at(-2) }, start: at(-2), late: true, remind: eight })], habitLog: run("Read", D) };
  const p = A.phonePlan(store(db), D), a = (k: string, n = 0): A.Alert => p.alerts.filter((x) => x.key === `h:${k}`)[n]!;
  assert.equal(a("Read").body, "Not done yet today. 5 days in a row so far."); assert.equal(a("Read", 1).body, "Not done yet today.", "tomorrow isn't known"); assert.deepEqual(a("Read").acts, ["done", "later", "off"]);
  assert.deepEqual(a("Lamp").acts, ["later", "off"], "steps are ticked in the app"); assert.equal(a("Lamp").loud, true); assert.equal(a("Read").loud, undefined);
  assert.match(a("Sugar").body, /^\d days without so far\.$/); assert.deepEqual(a("Sugar").acts, ["later"]); assert.equal(a("Filter").body, "Still waiting from before."); assert.equal(a("Filter").d, D);
  const q = A.phonePlan(store({ ...db, habitPrefs: [{ id: "prefs", nudge: "", hide: true } as never], hhItems: [td("Call the bank", { due: D, remind: eight })] }), D);
  assert.ok(q.alerts.length > 20); assert.ok(q.alerts.every((x) => /^A (habit|to-do) is waiting$/.test(x.title) && x.body === "Open Akhila Vrutta to see it.")); assert.ok(!/Read|Lamp|Sugar|Filter|bank/.test(JSON.stringify(q).replace(/"(h|t):[^"]*"/g, "")));
});
test("a to-do's: on its day and before, not once done; Household says it only when it has none of its own", () => {
  const db: Db = { ...NO, hhItems: [td("tax", { due: at(3), remind: { times: ["09:00"], before: 2 } }), td("done", { due: D, doneOn: D, remind: eight }), td("last", { due: at(1), by: true, remind: eight }), td("late", { due: at(-1), remind: eight }), td("rep", { rep: true, due: at(4), last: D, remind: eight }), td("plain", { due: at(1) })] }, p = A.phonePlan(store(db), D);
  assert.deepEqual(of(p, "t:tax"), ["25 09:00", "27 09:00"]); assert.equal(p.alerts.find((x) => x.key === "t:tax")!.body, "In 2 days."); assert.deepEqual(of(p, "t:done"), []); assert.deepEqual(of(p, "t:late"), []); assert.deepEqual(of(p, "t:rep"), ["28 20:00"]);
  assert.equal(p.alerts.find((x) => x.key === "t:last")!.body, "Today is the last day."); assert.equal(p.alerts.filter((x) => x.key === "t:tax")[1]!.body, "For today."); assert.deepEqual(p.alerts.find((x) => x.key === "t:tax")!.acts, ["done", "later"]);
  const said = householdNotes(store(db), new Date(2026, 11, 24, 7), 10).map((n) => n.title); assert.deepEqual(said.sort(), ["To do today: plain", "To do tomorrow: plain"]);
});
test("the nudge says what's left, and nothing when nothing is; the widgets get numbers and no names", () => {
  const db: Db = { habits: [h("Reading"), h("Waterr", { kind: "amount", target: 8 }), h("Sugarr", { kind: "avoid" }), h("Trip")], habitLog: [...run("Reading", D), log("Trip", D, 0, { off: "Travel" })], hhItems: [td("x", { due: D }), td("y", { due: at(2) }), td("z", { doneOn: at(-1) })] };
  const p = A.phonePlan(store(db), D), n = p.alerts.filter((x) => x.key === "nudge"); assert.equal(n.length, 14); assert.deepEqual([n[0]!.time, n[0]!.left], ["21:00", ["h:Reading", "h:Waterr"]]); assert.deepEqual(n[1]!.left, ["h:Reading", "h:Trip", "h:Waterr"]);
  assert.deepEqual(p.days[D], { due: 3, done: 1, left: ["h:Reading", "h:Waterr"], todos: ["t:x"], streak: Math.max(5, H.streak(H.logsOf(store(db)), db.habits![2] as H.Habit, D)) }); assert.deepEqual(p.days[at(2)]!.todos, ["t:x", "t:y"]); assert.equal(Object.keys(p.days).length, 14);
  assert.deepEqual([...p.open].sort(), ["h:Reading", "h:Sugarr", "h:Waterr", "t:x", "t:y"]);
  const all = A.phonePlan(store({ habits: [h("r")], habitLog: [log("r", D, 1)] }), D); assert.equal(all.alerts.filter((x) => x.key === "nudge")[0]!.d, at(1)); assert.deepEqual(all.open, []); assert.deepEqual([all.days[D]!.done, all.days[D]!.due], [1, 1]);
  const s = A.phonePlan(store({ habits: [h("r")], habitLog: run("r", D) }), D).days; assert.deepEqual([s[D]!.streak, s[at(1)]!.streak], [5, 0], "not done today: tomorrow it's broken");
});
test("taps while locked: saved once, never over something already there, and gone things are left alone", () => {
  const db: Db = { habits: [h("a"), h("w", { kind: "amount", target: 8 }), h("k", { kind: "weekly", target: 3 }), h("s", { kind: "steps", target: 1 }), h("v", { kind: "avoid" }), h("off"), h("st", { stopped: at(-1) })], habitLog: [log("w", D, 5, { note: "n", m: 3 }), log("off", D, 0, { note: "Fever" })], hhItems: [td("t", { due: D }), td("r", { rep: true, due: D, repeat: { k: "every", n: 3, from: D } }), td("d", { doneOn: D })] };
  let n = 0; const tap = (key: string, as: "done" | "off" = "done", d = D): A.Tap => ({ id: String(++n), key, d, as });
  const ops = A.tapOps(store(db), [tap("h:a"), tap("h:a"), tap("h:a", "off"), tap("h:w"), tap("h:k"), tap("h:s"), tap("h:v"), tap("h:off", "off"), tap("h:st"), tap("h:none"), tap("t:t"), tap("t:t"), tap("t:r"), tap("t:d"), tap("t:none"), tap("h:a", "done", "bad")]);
  assert.deepEqual(ops.map((o) => [o.c, o.r]), [["habitLog", { id: `a_${D}`, h: "a", d: D, v: 1 }], ["habitLog", { id: `w_${D}`, h: "w", d: D, v: 8, note: "n", m: 3 }], ["habitLog", { id: `k_${D}`, h: "k", d: D, v: 1 }], ["habitLog", { id: `off_${D}`, h: "off", d: D, v: 0, off: "Day off", note: "Fever" }], ["hhItems", { ...td("t", { due: D }), doneOn: D }], ["hhItems", { ...td("r", { rep: true, due: at(3), repeat: { k: "every", n: 3, from: D } }), last: D, was: { due: D } }]]);
  const done = store({ habits: [h("a"), h("w", { kind: "amount", target: 8 }), h("k", { kind: "weekly", target: 3 })], habitLog: [log("a", D, 1), log("w", D, 9), log("k", D, 1)] }); assert.deepEqual(A.tapOps(done, [tap("h:a"), tap("h:a", "off"), tap("h:w"), tap("h:k")]), []);
  assert.deepEqual(A.tapOps(store({ habits: [h("a")], habitLog: [] }), [tap("h:a", "done", at(-1))]).map((o) => o.r!.id), [`a_${at(-1)}`], "yesterday's tap goes to yesterday");
});

/* ---------- the timer ---------- */
const M = 60_000, t0 = 1e12, R = (x: Partial<T.Run> & { mode: T.Run["mode"] }): T.Run => ({ h: "y", d: D, at: t0, held: 0, ...x });
test("the clock: running, standing still, going on, and the moment it ends", () => {
  let x = R({ mode: "down", min: 20 }); assert.equal(T.gone(x, t0 + 5 * M), 5 * M); assert.equal(T.endsAt(x), t0 + 20 * M); assert.equal(T.gone(x, t0 - M), 0, "a clock set back never counts below nothing");
  x = T.pause(x, t0 + 5 * M); assert.equal(T.endsAt(x), 0); assert.equal(T.gone(x, t0 + 90 * M), 5 * M); assert.equal(T.pause(x, t0 + 99 * M), x); x = T.resume(x, t0 + 90 * M); assert.equal(T.resume(x, t0 + 95 * M), x); assert.equal(T.endsAt(x), t0 + 105 * M); assert.equal(T.over(x, t0 + 105 * M - 1), false); assert.equal(T.over(x, t0 + 105 * M), true);
  assert.equal(T.whole(R({ mode: "down", min: 20, had: 12 })), 8 * M); assert.equal(T.endsAt(R({ mode: "up" })), 0); assert.equal(T.over(R({ mode: "up" }), t0 + 1e9), false); assert.equal(T.whole({ mode: "rounds", work: 40, rest: 20, rounds: 8 }), 460_000);
});
test("its face: time left, the ring, and each round's work and rest", () => {
  const f = T.face(R({ mode: "down", min: 20, had: 12 }), t0); assert.deepEqual([f.secs, f.label, f.part], [480, "left of 20 minutes", 0.6]); assert.equal(T.face(R({ mode: "down", min: 1 }), t0 + 2 * M).secs, 0); assert.equal(T.face(R({ mode: "down", min: 1 }), t0 + 500).secs, 60);
  assert.deepEqual(T.face(R({ mode: "up" }), t0 + 90_500), { secs: 90, label: "so far", part: 30.5 / 60, beat: "" });
  const r = R({ mode: "rounds", work: 40, rest: 20, rounds: 2 }), g = (s: number): string => { const y = T.face(r, t0 + s * 1000); return `${y.secs} ${y.label} ${y.beat}`; };
  assert.deepEqual([g(0), g(39), g(40), g(59), g(60), g(99), g(100), g(500)], ["40 Work, round 1 of 2 0w", "1 Work, round 1 of 2 0w", "20 Rest, round 1 of 2 0r", "1 Rest, round 1 of 2 0r", "40 Work, round 2 of 2 1w", "1 Work, round 2 of 2 1w", "0 Work, round 2 of 2 1w", "0 Work, round 2 of 2 1w"]);
  assert.deepEqual([0, 59, 60, 3600, 3661].map(T.clock), ["0:00", "0:59", "1:00", "1:00:00", "1:01:01"]);
});
test("what stopping saves: the minutes always, the tick only at its end; an amount in minutes counts up; notes stay", () => {
  const y = h("y", { timer: { mode: "down", min: 20 } }), s = (x: H.Habit, r: T.Run, ms: number, logs: H.Log[] = []): unknown => T.saveRun(store({ habits: [x], habitLog: logs }), x, r, t0 + ms).map((o) => { const { id: _i, h: _h, d: _d, ...z } = o.r!; return z; })[0];
  const d20 = R({ mode: "down", min: 20 });
  assert.deepEqual(s(y, d20, 12 * M), { v: 0, m: 12 }); assert.deepEqual(s(y, d20, 20 * M), { v: 1, m: 20 }); assert.deepEqual(s(y, d20, 300 * M), { v: 1, m: 20 }, "found hours later: only its 20"); assert.equal(s(y, d20, 20_000), undefined);
  assert.deepEqual(s(y, R({ mode: "down", min: 20, had: 12 }), 8 * M, [log("y", D, 0, { m: 12, note: "ok" })]), { v: 1, note: "ok", m: 20 }); assert.deepEqual(s(y, R({ mode: "up" }), 7 * M), { v: 1, m: 7 }); assert.deepEqual(s(y, R({ mode: "rounds", work: 10, rest: 0, rounds: 1 }), 10_000), { v: 1, m: 1 });
  const min = h("y", { kind: "amount", target: 20, unit: "minutes" }); assert.deepEqual(s(min, d20, 12 * M, [log("y", D, 5)]), { v: 17 }); assert.deepEqual(T.firstSet(min, D), { mode: "down", min: 20, work: 40, rest: 20, rounds: 8 });
  const st = h("y", { kind: "steps", steps: [{ id: "a", t: "a" }, { id: "b", t: "b" }], target: 2 }); assert.deepEqual(s(st, d20, 20 * M, [log("y", D, 1, { s: ["a"] })]), { v: 1, s: ["a"], m: 20 });
  assert.deepEqual([h("a"), min, h("a", { kind: "amount", unit: "glasses" }), h("a", { kind: "avoid" }), h("a", { slots: ["x"] }), st, h("a", { kind: "amount", unit: "Min" })].map(T.canTime), [true, true, false, false, false, true, true]);
});
test("timed minutes stay through a tick, a note and a day off, and go with Not done", () => {
  const y = h("y"), r = store({ habits: [y], habitLog: [log("y", D, 0, { m: 12 })] }); assert.equal(T.timedOn(r, y, D), 12); assert.equal(H.valueOp(r, y, D, 1).r!.m, 12); assert.equal(H.valueOp(r, y, D, 0).r!.m, 12);
  assert.deepEqual(H.dayOps(r, y, D, { as: "done", note: "x" })[0]!.r, { id: `y_${D}`, h: "y", d: D, v: 1, note: "x", m: 12 }); assert.equal(H.dayOps(r, y, D, { as: "not" })[0]!.r, null); assert.equal(H.dayOps(r, y, D, { as: "off" })[0]!.r!.m, 12);
});
test("small print of the phone's plan", () => {
  assert.deepEqual(A.cleanRemind({ times: ["06:00"], days: [7, 2], before: 0 }), { times: ["06:00"], days: [2] }); assert.ok(!("before" in A.cleanRemind({ times: ["06:00"], before: 0 })!));
  const db: Db = { ...NO, habits: [h("New", { kind: "avoid", start: D, remind: eight }), h("One", { remind: { times: ["07:00"] } }), h("Wk", { kind: "weekly", target: 1, start: at(-70) })], habitLog: [log("One", at(-1), 1), ...Array.from({ length: 10 }, (_, i) => log("Wk", at(-7 * i - 7), 1))], hhItems: [td("any", { remind: eight }), td("on", { due: D, remind: eight }), td("was", { rep: true, due: D, last: D, remind: eight })] };
  const p = A.phonePlan(store(db), D), a = (k: string): A.Alert => p.alerts.find((x) => x.key === k)!; assert.equal(a("h:One").body, "Not done yet today.", "one day isn't a row yet"); assert.equal(a("t:any"), undefined); assert.equal(a("t:was"), undefined);
  assert.match(a("h:New").body, /^(Keep going today|1 day without so far)\.$/); assert.equal(p.alerts.filter((x) => x.key === "h:New")[1]!.body, "Keep going today."); assert.ok(p.days[D]!.streak < 3, "weeks in a row aren't days");
  assert.deepEqual(p.alerts.filter((x) => x.d === D).map((x) => x.time), ["07:00", "20:00", "20:00"], "in the order they come"); assert.deepEqual(p.alerts.map((x) => x.d + x.time), p.alerts.map((x) => x.d + x.time).sort());
  const q = A.phonePlan(store({ ...db, habitPrefs: [{ id: "prefs", nudge: "", hide: true } as never] }), D); assert.equal(q.alerts.find((x) => x.key === "t:on")!.title, "A to-do is waiting"); assert.equal(q.alerts.find((x) => x.key === "h:One")!.title, "A habit is waiting");
  const r = store({ hhItems: [td("a", { rep: true, due: at(1), last: D }), td("b", { rep: true, due: D, last: at(-1) }), td("c", { rep: true, due: D })] }), tap = (k: string): A.Tap => ({ id: k, key: `t:${k}`, d: D, as: "done" }); assert.deepEqual(A.tapOps(r, [tap("a"), tap("b"), tap("c")]).map((o) => o.r!.id), ["b", "c"], "done in the app already: the tap doesn't take it off");
  const x = A.phonePlan(store({ ...NO, habits: [h("gone", { stopped: at(-5) }), h("later", { start: at(5), remind: eight })], habitLog: run("gone", at(-5)) }), D); assert.equal(x.days[D]!.streak, 0); assert.equal(x.alerts[0]!.d, at(5));
});
test("small print of the timer", () => {
  const r = R({ mode: "rounds", work: 30, rest: 10, rounds: 3 }); assert.equal(T.face(r, t0).secs, 30); assert.equal(T.face(r, t0 + 55_000).part, 0.5); assert.equal(T.face(r, t0 + 75_000).label, "Rest, round 2 of 3"); assert.equal(T.face(R({ mode: "rounds" }), t0).secs, 40);
  const y = h("y"), n = h("n", { kind: "amount", unit: "min" }); assert.equal(T.timedOn(store({ habitLog: [log("y", D, 1, { m: 9, deleted: true })] }), y, D), 0); assert.equal(T.timedOn(store({}), y, D), 0); assert.equal(T.firstSet(n, D).min, 20); assert.equal(T.firstSet(h("n", { kind: "amount", unit: "min", target: 35 }), D).min, 35);
  assert.deepEqual(T.saveRun(store({ habits: [y], habitLog: [log("y", D, 0, { s: ["a"] })] }), y, R({ mode: "up" }), t0 + M)[0]!.r!.s, ["a"]);
});
