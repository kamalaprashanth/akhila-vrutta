// Statistics, the Sunday look back and "Fill in from Money" (25 Dec 2026), against a second count and by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as H from "../../app/modules/habits/data.ts";
import * as S from "../../app/modules/habits/stats.ts";

const D = "2026-12-24"; // a Thursday; its week is 21 to 27
const at = (n: number): string => H.addDays(D, n);
type Db = Record<string, { id: string }[]>;
const store = (db: Db): H.Reader => ({ all: ((c: string) => db[c] ?? []) as never, get: ((c: string, id: string) => (db[c] ?? []).find((x) => x.id === id)) as never });
const h = (id: string, x: Partial<H.Habit> = {}): H.Habit => ({ id, name: id, kind: "check", start: at(-60), ...x });
const log = (id: string, d: string, v: number, x: Partial<H.Log> = {}): H.Log => ({ id: `${id}_${d}`, h: id, d, v, ...x });
let seed = 7; const R = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647), I = (n: number): number => Math.floor(R() * n);

test("a week's tally is the week's score, for thousands of random habits; months and years add up from their days", () => {
  for (let n = 0; n < 1500; n++) {
    const today = at(-I(400)), kinds = ["check", "amount", "weekly", "avoid", "steps"] as const, kind = kinds[I(5)]!, start = H.addDays(today, -I(200));
    const x = h("x", { kind, start, target: kind === "weekly" ? 1 + I(6) : 1 + I(3), ...(kind !== "weekly" && kind !== "avoid" && R() < 0.4 ? { days: [I(7), I(7)].filter((v, i, a) => a.indexOf(v) === i).sort() } : {}), ...(R() < 0.2 ? { stopped: H.addDays(start, 20 + I(100)) } : {}) });
    const logs: H.Log[] = []; for (let d = start; d <= today; d = H.addDays(d, 1)) { const q = R(); if (q < 0.5) logs.push(log("x", d, 1 + I(3))); else if (q < 0.6) logs.push(log("x", d, 0, { off: "Travel" })); }
    const L = H.logsOf(store({ habits: [x], habitLog: logs })), w = H.weekStart(H.addDays(today, -7 * I(4)));
    assert.equal(S.pctOf(S.tally(L, x, w, H.addDays(w, 6), today)), H.weekScore([x], L, w, today), `week ${n} ${JSON.stringify(x)} ${w} ${today}`);
    const all = S.tally(L, x, start.slice(0, 4) + "-01-01", today, today), ms = S.sum(Array.from({ length: 30 }, (_, i) => { const k = +start.slice(0, 4) * 12 + i, ym = `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`; return S.tally(L, x, `${ym}-01`, H.addDays(H.addDays(`${ym}-28`, 4).slice(0, 8) + "01", -1), today); }));
    assert.deepEqual(ms, all, "every day and every week counts in exactly one month");
    if (kind !== "weekly") { let done = 0, due = 0; for (let d = start; d <= today; d = H.addDays(d, 1)) { if (!H.active(x, d) || logs.some((l) => l.d === d && l.off) || (x.days?.length && !x.days.includes(H.dow(d)))) continue; const v = logs.find((l) => l.d === d)?.v ?? 0, ok = kind === "avoid" ? v < 1 : kind === "check" ? v >= 1 : v >= x.target!; if (d === today && !ok) continue; due++; if (ok) done++; } assert.deepEqual(all, { done, due }); }
  }
});
test("the bars: six weeks or months, this year's months, five years; none before the first habit but always this one", () => {
  const l = (s: S.Span, first = "2020-01-01", t = D): string[] => S.periods(s, first, t).map((p) => `${p.label} ${p.from} ${p.to}`);
  assert.deepEqual(l("month").slice(0, 2).concat(l("month").slice(-1)), ["Jul 2026-07-01 2026-07-31", "Aug 2026-08-01 2026-08-31", "Dec 2026-12-01 2026-12-31"]); assert.deepEqual(l("month", "2020-01-01", "2027-02-10").map((x) => x.slice(0, 14)), ["Sep 2026-09-01", "Oct 2026-10-01", "Nov 2026-11-01", "Dec 2026-12-01", "Jan 2027-01-01", "Feb 2027-02-01"]); assert.match(l("month", "2020-01-01", "2028-02-10").at(-1)!, /2028-02-29$/);
  assert.deepEqual(l("week").slice(-2), ["14 Dec 2026-12-14 2026-12-20", "Now 2026-12-21 2026-12-27"]); assert.equal(l("week").length, 6); assert.equal(l("year").length, 12); assert.equal(l("year", "2020-01-01", "2026-03-05").length, 3); assert.deepEqual(l("all").map((x) => x.slice(0, 4)), ["2022", "2023", "2024", "2025", "2026"]);
  assert.deepEqual(l("month", "2026-11-30").map((x) => x.slice(0, 3)), ["Nov", "Dec"]); assert.deepEqual(l("month", "2026-12-01").map((x) => x.slice(0, 3)), ["Dec"]); assert.equal(l("all", D).length, 1);
});
test("the page's numbers: the score, the best streak, times done, groups", () => {
  const db: Db = { habits: [h("lamp", { group: "Puja", start: at(-9) }), h("walk", { group: "Health", start: at(-9) }), h("sugar", { kind: "avoid", start: at(-9) }), h("gym", { kind: "weekly", target: 2, start: "2026-12-14" }), h("cal", { kind: "weekly", per: "month", target: 4, start: "2026-12-01", group: "Health" }), h("next", { start: at(3) })],
    habitLog: [...Array.from({ length: 10 }, (_, i) => log("lamp", at(-i), 1)), ...[1, 2, 3].map((i) => log("walk", at(-i), 1)), log("sugar", at(-2), 1), log("gym", "2026-12-15", 1), log("gym", "2026-12-17", 1), log("gym", "2026-12-22", 1), log("cal", "2026-12-05", 1), log("cal", "2026-12-06", 1)] };
  const s = S.statsOf(store(db), "month", D);
  // lamp 10 of 10; walk 3 of 9 (today not over); sugar 9 of 10; gym 2 of 2 and 1 of 2 so far this week (4 of 7 days: 2×4/7 up); cal 2 of 4 (24 of 31 days: 4×24/31 up)
  assert.equal(s.score, Math.round(((10 + 3 + 9 + 2 + 1 + 2) / (10 + 9 + 10 + 2 + 2 + 4)) * 100)); assert.equal(s.best, 10); assert.equal(s.times, 10 + 3 + 3 + 2); assert.deepEqual(s.groups, [{ name: "Health", pct: Math.round((5 / 13) * 100) }, { name: "Puja", pct: 100 }, { name: "No group", pct: Math.round((12 / 14) * 100) }]);
  assert.equal(s.period.label, "December"); assert.equal(s.bars.length, 1); assert.equal(s.bars[0]!.pct, s.score); assert.equal(S.statsOf(store(db), "all", D).period.from, "2026-12-01"); assert.equal(S.statsOf(store(db), "week", D).score, H.weekScore((db.habits as H.Habit[]).filter((x) => !x.per), H.logsOf(store(db)), D, D), "the week's is the list's own score");
  const none = S.statsOf(store({}), "month", D); assert.deepEqual([none.score, none.best, none.times, none.groups, none.bars.length], [null, 0, 0, [], 1]); assert.deepEqual(S.statsOf(store({ habits: [h("a")] }), "month", D).groups, []);
  assert.equal(S.timesDone(H.logsOf(store({ habitLog: [log("w", D, 5), log("w", at(-1), 8)] })), h("w", { kind: "amount", target: 8 }), at(-5), D), 1, "half the target isn't a time done");
  const L = H.logsOf(store(db)), lamp = db.habits![0] as H.Habit; assert.deepEqual([S.challengeState(L, lamp, 21, D), S.challengeState(L, lamp, 10, D)], [{ now: 10, left: 11, reached: false }, { now: 10, left: 0, reached: true }]);
});
test("the week looked back on: the change, the hardest day, each habit, days off and the one tip", () => {
  const w = "2026-12-14", d = (i: number): string => H.addDays(w, i), tick = (id: string, days: number[], from = w): H.Log[] => days.map((i) => log(id, H.addDays(from, i), 1));
  const db: Db = { habits: [h("walk"), h("read", { remind: { times: ["21:30", "22:00"] } }), h("yoga"), h("gym", { kind: "weekly", target: 3 }), h("cal", { kind: "weekly", per: "month", target: 4 })],
    habitLog: [...tick("walk", [0, 1, 2, 3, 4, 5, 6]), ...tick("walk", [0, 1, 2, 4, 5, 6], "2026-12-07"), ...tick("read", [0, 1, 5, 6]), ...tick("yoga", [0, 1, 2, 4]), log("yoga", d(5), 0, { off: "Travel" }), log("yoga", d(6), 0, { off: "Travel" }), ...tick("gym", [1, 2])] };
  const x = S.weekOf(store(db), d(3), "2026-12-20"), y = S.weekOf(store(db), w, D);
  assert.deepEqual(y.habits.map((z) => [z.h.id, z.done, z.due, z.off, z.why, z.missed.map(H.dow)]), [["walk", 7, 7, 0, "", []], ["yoga", 4, 5, 2, "Travel", [3]], ["gym", 2, 3, 0, "", []], ["read", 4, 7, 0, "", [2, 3, 4]]]);
  assert.equal(y.score, Math.round((17 / 22) * 100)); assert.equal(y.hard, 3); assert.equal(y.tip!.h.id, "read"); assert.deepEqual(S.tipTime(y.tip!.h), { time: "20:30", earlier: true }); assert.deepEqual([y.from, y.to], [w, "2026-12-20"]); assert.equal(x.score, y.score, "on its Sunday, with all of it ticked");
  assert.equal(y.diff, y.score! - S.weekOf(store(db), "2026-12-07", D).score!); assert.equal(y.again, true, "Thursday the week before as well"); assert.deepEqual(S.weekOf(store(db), D, D).bars.slice(4), [null, null, null], "days to come have no bar");
  assert.deepEqual(S.tipTime(h("a")), { time: "20:00", earlier: false }); assert.equal(S.tipTime(h("a", { remind: { times: ["05:30"] } })).time, "05:00"); const e = S.weekOf(store({}), D, D); assert.deepEqual([e.score, e.diff, e.hard, e.tip, e.habits], [null, null, null, null, []]);
  const one = S.weekOf(store({ habits: [h("a", { start: w })], habitLog: tick("a", [0, 1, 2, 3, 4, 5]) }), w, D); assert.equal(one.tip, null, "one miss needs no tip"); assert.equal(one.diff, null); assert.equal(one.hard, 6); assert.equal(S.weekOf(store({ habits: [h("a", { start: w })], habitLog: tick("a", [0, 1, 2, 3, 4]) }), w, D).hard, null, "two as bad: none stands out");
  assert.equal(S.weekOf(store({ habits: [h("a", { start: w, stopped: "2026-12-22" })], habitLog: [] }), w, D).tip, null, "stopped since: no tip"); assert.equal(S.weekOf(store({ habits: [h("a")], habitLog: [log("a", d(1), 0, { off: "Travel" }), log("a", d(2), 0, { off: "Unwell" })] }), w, D).habits[0]!.why, "");
  const when = (day: string, hr: number): string | null => S.lookBack(new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8), hr), day); assert.deepEqual([when("2026-12-20", 16), when("2026-12-20", 17), when("2026-12-21", 9), when("2026-12-22", 9)], [null, w, w, null]);
});
test("filled in from Money: a spend is a slip or a tick from the day it's on; what's set by hand stays", () => {
  const cats = [{ id: "food", kind: "expense" }, { id: "swiggy", kind: "expense", parentId: "food" }, { id: "old", kind: "expense", parentId: "food", deleted: true }], tx = (d: string, c: string, x: object = {}): { id: string } => ({ id: `${d}${c}${JSON.stringify(x)}`, type: "expense", date: d, categoryId: c, ...x }) as { id: string };
  const txns = [tx(at(-9), "food"), tx(at(-3), "swiggy"), tx(at(-3), "food"), tx(at(-2), "rent"), tx(at(-1), "food", { deleted: true }), tx(at(-1), "food", { type: "income" }), tx(at(-1), "old"), tx(D, "food"), { id: "nodate", type: "expense", categoryId: "food" } as { id: string }];
  const a = h("a", { kind: "avoid", start: at(-20), fill: { cat: "food", from: at(-5) } }), of = (x: H.Habit, logs: H.Log[] = []): string[] => { const L = H.logsOf(store({ habits: [x], habitLog: logs, categories: cats, txns })); return Array.from({ length: 21 }, (_, i) => at(-20 + i)).filter((d) => H.valueOn(L, x, d) >= 1); };
  assert.deepEqual(H.spentOn(store({ categories: cats, txns }), "food"), [at(-9), at(-3), D]); assert.deepEqual(of(a), [at(-3), D], "from the day it was turned on"); assert.equal(H.streak(H.logsOf(store({ habits: [a], categories: cats, txns })), a, at(-1)), 2);
  assert.deepEqual(of(h("a", { kind: "check", start: at(-20), fill: a.fill! })), [at(-3), D]); assert.deepEqual(of({ ...a, kind: "amount", target: 2 }), []); assert.deepEqual(of({ ...a, fill: undefined }), []);
  const undo = H.valueOp(store({ habitLog: [] }), a, D, 0).r!; assert.deepEqual(undo, { id: `a_${D}`, h: "a", d: D, v: 0, set: true }); assert.deepEqual(of(a, [undo]), [at(-3)], "Undo stays undone"); assert.equal(H.valueOp(store({}), { ...a, fill: undefined }, D, 0).r, null);
  assert.deepEqual(of(a, [log("a", D, 0, { note: "Guests" })]), [at(-3), D], "a note doesn't hide the slip"); assert.deepEqual(of(a, [log("a", D, 0, { off: "Travel" })]), [at(-3)]); assert.deepEqual(of(a, [log("a", at(-9), 1)]), [at(-9), at(-3), D], "one marked by hand before");
  assert.equal(H.dayOps(store({ habits: [a] }), a, D, { as: "not" })[0]!.r!.set, true); assert.equal(H.dayOps(store({ habits: [a] }), a, D, { as: "off" })[0]!.r!.set, undefined); assert.equal(H.valueOp(store({}), a, D, 1).r!.set, undefined);
});
test("small print of the statistics", () => {
  const w = h("w", { kind: "weekly", target: 3 }), L = H.logsOf(store({ habitLog: [log("w", at(-2), 1), log("w", at(-1), 0, { note: "x" }), log("w", D, 1)] })); assert.equal(S.timesDone(L, w, at(-2), D), 2); assert.equal(S.timesDone(L, w, at(-1), D), 1);
  assert.equal(S.statsOf(store({ habits: [h("a", { start: D })], habitLog: [log("a", D, 1)] }), "month", D).times, 1, "one begun today counts today");
  assert.deepEqual(S.periods("week", at(-1), D).map((p) => p.label), ["Now"]);
  const m = "2026-12-14", d = (i: number): string => H.addDays(m, i), wk = (ids: Record<string, number[]>, t = D): S.Week => S.weekOf(store({ habits: Object.keys(ids).map((i, order) => h(i, { start: m, order })), habitLog: Object.entries(ids).flatMap(([i, l]) => l.map((x) => log(i, d(x), 1))) }), m, t);
  assert.equal(wk({ a: [0, 1, 2, 3, 4], b: [0, 1, 2, 3, 6] }).tip!.h.id, "a", "two missed each: the first"); assert.equal(wk({ a: [0, 1, 2, 3, 4] }).tip!.missed.length, 2);
  const two = wk({ a: [0] }, d(1)); assert.deepEqual(two.bars, [1, 0, null, null, null, null, null], "today has its bar"); assert.equal(two.hard, 1, "two days are enough to compare"); assert.equal(wk({ a: [] }, d(0)).hard, null, "one isn't"); const same = wk({ a: [0, 1, 2, 3, 4, 5, 6] }); assert.deepEqual([same.hard, same.again], [null, false]);
});
