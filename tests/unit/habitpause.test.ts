// Pausing a habit, and habits that go on till a date (26 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  active, addDays, asked, best, canPause, cellOn, doneOn, ended, goalReached, goalState, goOn, habitNotes, isOff, last30, logsOf, missedIn, onList, pastPause, pausedOn, pauseNow, periodAsk, resumed, spanState,
  streak, todayCount, weekScore, withPause, type Day, type Habit, type Reader,
} from "../../app/modules/habits/data.ts";
import { phonePlan } from "../../app/modules/habits/alerts.ts";
import { weekOf } from "../../app/modules/habits/stats.ts";

const T = "2026-12-26" as Day;   // a Saturday
const H = (x: Partial<Habit> = {}): Habit => ({ id: "h", name: "Walk", kind: "check", start: "2026-12-01", ...x }) as Habit;
const rd = (hs: Habit[], logs: [string, Day, number][] = [], more: Record<string, unknown[]> = {}): Reader => {
  const d: Record<string, unknown[]> = { habits: hs, habitLog: logs.map(([h, x, v]) => ({ id: `${h}_${x}`, h, d: x, v })), ...more };
  return { all: (c: string) => (d[c] ?? []) as never[], get: (c: string, id: string) => (d[c] ?? []).find((x) => (x as { id: string }).id === id) as never };
};
const run = (from: Day, to: Day): [string, Day, number][] => { const l: [string, Day, number][] = []; for (let d = from; d <= to; d = addDays(d, 1)) l.push(["h", d, 1]); return l; };

test("a pause: its days are neither asked for nor missed, and the days in a row stay", () => {
  const h = withPause(H(), "2026-12-20", "2026-12-24"), L = logsOf(rd([h], [...run("2026-12-10", "2026-12-19"), ["h", "2026-12-25", 1]]));
  assert.equal(streak(L, h, T), 11); assert.equal(best(L, h, T), 11);
  assert.ok(!asked(L, h, "2026-12-22") && !onList(L, h, "2026-12-22") && cellOn(L, h, "2026-12-22", T) === "free");
  assert.ok(asked(L, h, "2026-12-25") && asked(L, h, T));
  assert.equal(streak(L, H(), T), 1, "without the pause the row is broken");
  assert.equal(weekScore([h], L, T, T), 100);
  assert.equal(last30(L, h, T), Math.round((11 / 20) * 100), "9 missed before the 10th, 11 done");
});
test("a day it was done on while paused still counts; half an amount doesn't break anything", () => {
  const h = withPause(H(), "2026-12-20", "2026-12-24"), L = logsOf(rd([h], [...run("2026-12-15", "2026-12-20"), ["h", "2026-12-25", 1]]));
  assert.ok(!isOff(L, h, "2026-12-20") && doneOn(L, h, "2026-12-20")); assert.equal(streak(L, h, T), 7);
  const w = withPause(H({ kind: "amount", target: 8 }), "2026-12-24"), M = logsOf(rd([w], [["h", "2026-12-23", 8], ["h", "2026-12-24", 5]]));
  assert.ok(isOff(M, w, "2026-12-24")); assert.equal(streak(M, w, T), 1);
});
test("to avoid: paused days aren't clean ones, a slip there still is one, and Money adds none", () => {
  const h = withPause(H({ kind: "avoid", fill: { cat: "c", from: "2026-12-01" } }), "2026-12-20", "2026-12-24");
  const L = logsOf(rd([h], [], { txns: [{ id: "t", type: "expense", date: "2026-12-22", categoryId: "c" }] }));
  assert.equal(streak(L, h, T), 21, "1 to 19, 25 and 26 Dec"); assert.ok(isOff(L, h, "2026-12-22"));
  assert.equal(streak(logsOf(rd([h], [["h", "2026-12-22", 1]])), h, T), 2);
});
test("until it's resumed: today's count, reminders and the nudge leave it out; Resume brings it back today", () => {
  const h = withPause(H({ remind: { times: ["20:00"] } }), T), r = rd([h]), L = logsOf(r), now = new Date(2026, 11, 26, 9);
  assert.deepEqual(todayCount([h], L, T), { done: 0, due: 0 }); assert.equal(phonePlan(r, T).alerts.length, 0); assert.equal(habitNotes(r, now).length, 0);
  assert.ok(pausedOn(h, "2030-01-01"));
  const b = resumed(h, T); assert.equal(b.pauses, undefined); assert.ok(phonePlan(rd([b]), T).alerts.length > 0);
  assert.deepEqual(resumed(withPause(H(), "2026-12-20"), T).pauses, [{ from: "2026-12-20", to: "2026-12-25" }]);
});
test("reminders start again by themselves the day after a pause", () => {
  const h = withPause(H({ remind: { times: ["20:00"] } }), T, "2026-12-28"), days = phonePlan(rd([h]), T).alerts.filter((a) => a.key === "h:h").map((a) => a.d);
  assert.equal(days[0], "2026-12-29");
});
test("changing a pause: the new one takes over from its day; a pause to come can be called off", () => {
  let h = withPause(H(), "2026-12-20", "2026-12-30"); h = withPause(h, T, "2026-12-27");
  assert.deepEqual(h.pauses, [{ from: "2026-12-20", to: "2026-12-25" }, { from: T, to: "2026-12-27" }]);
  assert.deepEqual(withPause(withPause(H(), "2027-01-05", "2027-01-09"), T, "2026-12-27").pauses, [{ from: T, to: "2026-12-27" }]);
  const next = withPause(withPause(H(), "2026-12-05", "2026-12-06"), "2026-12-27", "2026-12-29");
  assert.deepEqual(pauseNow(next, T), { from: "2026-12-27", to: "2026-12-29" }); assert.ok(!pausedOn(next, T));
  assert.deepEqual(resumed(next, T).pauses, [{ from: "2026-12-05", to: "2026-12-06" }]);
  assert.equal(pauseNow(resumed(next, T), T), undefined);
});
test("20 days: a pause moves the end by its days; one with no end is counted as if resumed tomorrow", () => {
  const h = H({ start: "2026-12-19", goal: 20 }), logs = run("2026-12-19", "2026-12-25"), L = logsOf(rd([h], logs));
  const g = goalState(L, h, T); assert.deepEqual([g.day, g.done, g.left, g.ends], [8, 7, 13, "2027-01-07"]);
  assert.equal(goalState(L, withPause(h, T, "2027-01-01"), T).ends, "2027-01-14");
  assert.equal(goalState(L, withPause(h, "2026-12-25"), T).ends, "2027-01-08", "25 Dec was done; only today is lost");
  assert.equal(goalState(L, withPause(h, "2026-12-30"), T).ends, "2027-01-08");
});
test("times a week: a paused week asks for nothing, a part of one for fewer", () => {
  const h = H({ kind: "weekly", target: 3, start: "2026-12-07" }), logs: [string, Day, number][] = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-21", "2026-12-22", "2026-12-23"].map((d) => ["h", d as Day, 1]);
  const p = withPause(h, "2026-12-14", "2026-12-20"), L = logsOf(rd([p], logs));
  assert.equal(periodAsk(L, p, "2026-12-15"), 0); assert.equal(streak(L, p, T), 2); assert.equal(streak(L, h, T), 1);
  assert.equal(periodAsk(L, withPause(h, "2026-12-14", "2026-12-18"), "2026-12-15"), 2);
});
test("your week says Paused", () => {
  const h = withPause(H(), "2026-12-21", "2026-12-23"), w = weekOf(rd([h], [["h", "2026-12-24", 1], ["h", "2026-12-25", 1]]), T, T).habits[0]!;
  assert.deepEqual([w.off, w.why, w.done, w.due, w.missed.length], [3, "Paused", 2, 2, 0]);
});
test("till a date: on till its last day, then over; 10 more days don't count the gap", () => {
  const h = H({ start: "2026-12-10", ends: "2026-12-20" }), logs = run("2026-12-10", "2026-12-20"), L = logsOf(rd([h], logs));
  assert.ok(active(h, "2026-12-20") && !active(h, "2026-12-21") && ended(h, T) && !ended(h, "2026-12-20")); assert.deepEqual(spanState(h, "2026-12-12"), { day: 3, of: 11 });
  assert.ok(!canPause(h, T)); assert.deepEqual(todayCount([h], L, T), { done: 0, due: 0 });
  assert.ok(!ended({ ...h, completed: "2026-12-20" }, T) && !ended({ ...h, stopped: "2026-12-15" }, T));
  const on = goOn({ ...h, ends: addDays(T, 9) }, "2026-12-20", T); assert.deepEqual(on.pauses, [{ from: "2026-12-21", to: "2026-12-25" }]);
  assert.equal(streak(logsOf(rd([on], logs)), on, T), 11); assert.ok(asked(logsOf(rd([on], logs)), on, T));
  assert.equal(goOn(h, "2026-12-25", T), h, "nothing in between");
});
test("the day the last of a set number was done", () => {
  const h = H({ goal: 5 }), L = logsOf(rd([h], run("2026-12-03", "2026-12-09"))); assert.equal(goalReached(L, h, T), "2026-12-07"); assert.equal(goalReached(L, { ...h, goal: 8 }, T), null);
});
test("which can be paused: not one from Records, stopped or finished", () => {
  assert.ok(canPause(H(), T)); for (const x of [{ slots: ["Morning"] }, { stopped: T }, { completed: T }]) assert.ok(!canPause(H(x as Partial<Habit>), T));
});
test("on its edges: the last paused day, one day's gap, a goal reached today, stopped on its last day", () => {
  const last = withPause(H(), "2026-12-20", T); assert.deepEqual(pauseNow(last, T), { from: "2026-12-20", to: T });
  assert.deepEqual(resumed(last, T).pauses, [{ from: "2026-12-20", to: "2026-12-25" }]);
  assert.deepEqual(withPause(last, T, "2026-12-30").pauses, [{ from: "2026-12-20", to: "2026-12-25" }, { from: T, to: "2026-12-30" }]);
  assert.deepEqual(withPause(last, "2026-12-20", "2026-12-21").pauses, [{ from: "2026-12-20", to: "2026-12-21" }]);
  assert.deepEqual(goOn(H(), "2026-12-24", T).pauses, [{ from: "2026-12-25", to: "2026-12-25" }]);
  assert.deepEqual(goOn(H({ pauses: [{ from: "2026-12-10", to: "2026-12-11" }, { from: "2026-12-25" }] }), "2026-12-24", T).pauses, [{ from: "2026-12-10", to: "2026-12-11" }, { from: "2026-12-25", to: "2026-12-25" }]);
  const g = H({ goal: 2 }); assert.equal(goalReached(logsOf(rd([g], run("2026-12-25", T))), g, T), T);
  const e = H({ start: "2026-12-10", ends: "2026-12-20" }); assert.ok(!ended({ ...e, stopped: "2026-12-20" }, T) && ended(e, T));
  assert.ok(!canPause(H({ stopped: "2026-12-10" }), T) && canPause(H({ stopped: "2027-01-10" }), T));
});
test("a pause that's already over changes only its own days (27 Dec 2026)", () => {
  const f = (p: Habit["pauses"], a: Day, b: Day): Habit["pauses"] => pastPause(H({ pauses: p }), a, b).pauses;
  assert.deepEqual(f(undefined, "2026-12-10", "2026-12-14"), [{ from: "2026-12-10", to: "2026-12-14" }]);
  assert.deepEqual(f([{ from: "2026-12-05", to: "2026-12-11" }, { from: "2026-12-13", to: "2026-12-20" }, { from: T }], "2026-12-10", "2026-12-14"), [{ from: "2026-12-05", to: "2026-12-09" }, { from: "2026-12-10", to: "2026-12-14" }, { from: "2026-12-15", to: "2026-12-20" }, { from: T }]);
  assert.deepEqual(f([{ from: "2026-12-05" }], "2026-12-10", "2026-12-14"), [{ from: "2026-12-05", to: "2026-12-09" }, { from: "2026-12-10", to: "2026-12-14" }, { from: "2026-12-15" }]);
  assert.deepEqual(f([{ from: "2026-12-10", to: "2026-12-14" }], "2026-12-10", "2026-12-14"), [{ from: "2026-12-10", to: "2026-12-14" }]);
  assert.deepEqual(f([{ from: "2026-12-01", to: "2026-12-02" }, { from: "2026-12-20", to: "2026-12-21" }], "2026-12-10", "2026-12-14"), [{ from: "2026-12-01", to: "2026-12-02" }, { from: "2026-12-10", to: "2026-12-14" }, { from: "2026-12-20", to: "2026-12-21" }]);
  const h = H({ start: "2026-12-05" }), L = logsOf(rd([h], [...run("2026-12-05", "2026-12-09"), ["h", "2026-12-12", 1], ...run("2026-12-15", "2026-12-25")]));
  assert.equal(missedIn(L, h, "2026-12-10", "2026-12-14", T), 4); assert.equal(streak(L, h, T), 11); assert.equal(streak(L, pastPause(h, "2026-12-10", "2026-12-14"), T), 17, "5 before, the 12th, and 11 after");
  assert.equal(missedIn(L, h, "2026-11-01", "2026-12-31", T), 4, "from its start, and not today"); assert.equal(missedIn(L, { ...h, kind: "avoid" }, "2026-12-10", "2026-12-14", T), 0);
});
