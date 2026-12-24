// To-dos in Habits (24 Dec 2026): one list with Household and Home; carried over, by a day, repeating, important, groups, the order.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as H from "../../app/modules/habits/data.ts";
import * as D from "../../app/modules/habits/todos.ts";
import type { Todo } from "../../app/modules/habits/todos.ts";
import { dueRows, householdNotes } from "../../app/modules/household/data.ts";
import { guess } from "../../app/sun/own.ts";

const T = "2026-12-24"; // a Thursday
const at = (n: number): string => H.addDays(T, n), td = (id: string, x: Partial<Todo> = {}): Todo => ({ id, list: "todo", text: id, added: at(-10), ...x });
const store = (l: unknown[], c = "hhItems") => ({ all: ((k: string) => (k === c ? l : [])) as never, get: ((k: string, id: string) => (k === c ? (l as { id: string }[]).find((x) => x.id === id) : undefined)) as never });

test("the day's list: due, late, by a day, any day and done today; later ones wait", () => {
  const all = [td("late", { due: at(-2) }), td("today", { due: T }), td("tomorrow", { due: at(1) }), td("by", { due: at(2), by: true }), td("byLate", { due: at(-1), by: true }), td("any"), td("doneNow", { due: at(-1), doneOn: T }), td("doneOld", { doneOn: at(-1) }), td("doneAhead", { due: at(5), doneOn: T })];
  assert.deepEqual(D.todosOn(all, T, T).map((i) => i.id), ["late", "byLate", "doneNow", "today", "by", "doneAhead", "any"]);
  assert.deepEqual(D.todosOn(all, at(-1), T).map((i) => i.id), ["doneOld"], "an earlier day: what was done then"); assert.deepEqual(D.comingUp(all, T).map((i) => i.id), ["tomorrow"]);
  assert.deepEqual(all.slice(0, 7).map((i) => D.todoSub(i, T, T)), ["Carried over from Tue 22 Dec", "Today", "Tomorrow", "By Sat 26 Dec", "Was due by Wed 23 Dec", "Any day", "Done"]);
  assert.deepEqual(D.todosOf(store([...all, { id: "g", list: "grocery", text: "Rice" }, td("gone", { deleted: true })])).length, 9);
  assert.equal(D.todoOf(store([{ id: "g", list: "grocery" }]), "g"), undefined);
});
test("important first, then as dragged, then by day", () => {
  const all = [td("c", { due: at(1) }), td("b", { due: T }), td("a", { due: T }), td("imp", { imp: true }), td("second", { order: 1 }), td("first", { order: 0 })];
  assert.deepEqual([...all].sort(D.byOrder).map((i) => i.id), ["imp", "first", "second", "a", "b", "c"]);
});
test("a repeating one: ticked, it moves to its next day; taken off, it comes back as it was", () => {
  const i = td("plants", { rep: true, repeat: { k: "every", n: 3, from: T }, due: T, last: at(-3) }), on = D.tickTodo(i, T);
  assert.equal(on.due, at(3)); assert.equal(on.last, T); assert.equal(on.doneOn, undefined); assert.equal(D.doneOnDay(on, T), true); assert.equal(D.later(on, T), false, "stays on today's list, ticked"); assert.equal(D.later(on, at(1)), true);
  assert.deepEqual(D.tickTodo(on, T), i); assert.equal(D.todoSub(on, T, T), "Every 3 days · next Sun 27 Dec"); assert.equal(D.todoSub(i, T, T), "Every 3 days · today");
  const late = { ...i, due: at(-6) }; assert.equal(D.tickTodo(late, T).due, at(3), "missed twice: once done, the next is after today"); assert.equal(D.todoSub(late, T, T), "Every 3 days · was due Fri 18 Dec");
  assert.equal(D.tickTodo({ ...i, due: at(3) }, at(1)).due, at(6), "done early: the one after");
  const daily = td("d", { rep: true, due: T }); assert.equal(D.tickTodo(daily, T).due, at(1)); assert.deepEqual(D.tickTodo(D.tickTodo(daily, T), T), daily);
  const wk = td("w", { rep: true, days: [0, 3], due: T }); assert.equal(D.tickTodo(wk, T).due, at(4)); assert.equal(D.firstDue(wk, at(1)), at(4)); assert.equal(D.firstDue(wk, T), T); assert.equal(D.nextDue(wk, T), at(4));
  // every kind of repeat, a year of ticking on time: never the same day twice, always one of its days
  for (const r of [{ repeat: { k: "month", days: [31] } }, { repeat: { k: "month", days: [], last: true } }, { repeat: { k: "nth", n: 2, dow: 5 } }, { repeat: { k: "year", dates: ["02-29", "08-14"] } }, { repeat: { k: "cycle", on: 2, off: 3, from: T } }, { days: [1, 6] }, {}] as Partial<Todo>[]) {
    let x = td("x", { rep: true, from: T, ...r }); x.due = D.firstDue(x, T); for (let n = 0; n < 40; n++) { const d = x.due!, y = D.tickTodo(x, d); assert.ok(y.due! > d); assert.ok(!x.repeat || H.falls(x.repeat, y.due!)); const { was: _w, ...b } = x; assert.deepEqual(D.tickTodo(y, d), b); x = y; }
  }
});
test("ticked on a phone with an older version: read as done that day, and it comes back", () => {
  const i = { ...td("p", { rep: true, repeat: { k: "every", n: 3, from: at(-3) }, due: at(-3) }), doneOn: at(-3) } as Todo, s = D.settled(i); assert.equal(s.doneOn, undefined); assert.equal(s.due, T); assert.equal(s.last, at(-3));
  assert.deepEqual(D.settled(td("n", { doneOn: T })), td("n", { doneOn: T })); assert.equal(D.settled({ ...i, last: at(-3), due: T } as Todo).due, at(3));
});
test("Household and the reminders see a repeating one's next day, and nothing once it's done for good", () => {
  const r = store([D.tickTodo(td("plants", { rep: true, repeat: { k: "every", n: 3, from: T }, due: T }), T), td("tap", { due: at(1) }), td("old", { due: T, doneOn: T })]);
  assert.deepEqual(dueRows(r, T).map((x) => [x.id, x.date]), [["tap", at(1)], ["plants", at(3)]]);
  assert.deepEqual(householdNotes(r, new Date(2026, 11, 24, 8), 10).map((n) => n.title).sort(), ["To do today: plants", "To do today: tap", "To do tomorrow: plants", "To do tomorrow: tap"]);
});
test("groups in their usual order, and a dragged row", () => {
  assert.deepEqual(D.groupsOf([{ group: "Puja" }, { group: "Garden" }, {}, { group: "Health" }, { group: "Puja" }, { group: "Art" }]), ["Health", "Puja", "Art", "Garden"]);
  const l = ["a", "b", "c", "d"].map((id, order) => ({ id, order })), go = (id: string, to: number): string => { const m = new Map(D.moved(l, id, to).map((x) => [x.id, x.order])); return l.map((x) => ({ ...x, order: m.get(x.id) ?? x.order })).sort((x, y) => x.order - y.order).map((x) => x.id).join(""); };
  assert.equal(go("d", 0), "dabc"); assert.equal(go("a", 3), "bcda"); assert.equal(go("b", 1), "abcd"); assert.equal(go("a", 99), "bcda"); assert.equal(go("c", -5), "cabd"); assert.equal(D.moved(l, "b", 1).length, 0, "nothing written when nothing moved"); assert.deepEqual(D.moved(l, "zz", 0), []);
  assert.deepEqual(D.moved([{ id: "a" }, { id: "b" }], "b", 0), [{ id: "b", order: 0 }, { id: "a", order: 1 }]);
});
test("a checklist: done at all, some or any of its steps; its ticks kept by step; a trip and a note", () => {
  assert.deepEqual([D && H.stepTarget(4, "all"), H.stepTarget(4, "some", 3), H.stepTarget(4, "some", 9), H.stepTarget(4, "some", 0), H.stepTarget(4, "any"), H.stepTarget(4, undefined), H.stepTarget(0, "all")], [4, 3, 4, 1, 1, 4, 1]);
  const h: H.Habit = { id: "c", name: "Clean-up", kind: "steps", start: at(-9), steps: ["a", "b", "c"].map((id) => ({ id, t: id })), need: "some", target: 2 };
  const logs = [{ id: `c_${T}`, h: "c", d: T, v: 2, s: ["a", "gone", "c"] }, { id: `c_${at(-1)}`, h: "c", d: at(-1), v: 1, s: ["b"] }, { id: `c_${at(-2)}`, h: "c", d: at(-2), v: 3, s: ["a", "b", "c"] }], r = store(logs, "habitLog"), L = H.logsOf(r);
  assert.deepEqual(H.stepsOn(r, h, T), ["a", "c"]); assert.deepEqual(H.stepsOn(r, h, at(-5)), []); assert.equal(H.doneOn(L, h, T), true); assert.equal(H.doneOn(L, h, at(-1)), false); assert.equal(H.streak(L, h, T), 1); assert.equal(H.best(L, h, T), 1); assert.equal(H.cellOn(L, h, at(-1), T), "missed");
  assert.deepEqual(H.dayOps(r, h, T, { as: "done", s: ["a", "c"], note: "ok" })[0]!.r, { id: `c_${T}`, h: "c", d: T, v: 2, s: ["a", "c"], note: "ok" }); assert.equal(H.dayOps(r, h, T, { as: "off", why: "Travel" })[0]!.r!.s, undefined);
  const four = { ...h, steps: [...h.steps!, { id: "d", t: "d" }], need: "all" as const, target: 4 }, now = H.fromToday(h, four, T); assert.equal(H.doneOn(L, now, at(-2)), true, "earlier days keep the 2 they needed"); assert.equal(H.doneOn(L, now, T), false);
  assert.deepEqual(H.habitsOf(store([{ ...h, id: "z", order: 5, imp: true }, { ...h, id: "y", order: 1 }], "habits")).map((x) => x.id), ["z", "y"]);
});
test("icons by name: parents aren't rent, plants aren't ants", () => { assert.deepEqual(["Call parents", "Water the plants", "Buy milk", "Ant powder", "Pay rent", "Call the electrician"].map((x) => guess(x)), ["📞", "🌱", "🛒", "🐜", "🏠", "📞"]); });
test("small print: by today, two coming up on one day, one that never comes again", () => {
  assert.equal(D.todoSub(td("a", { due: T, by: true }), T, T), "By today"); assert.deepEqual(D.comingUp([td("b", { due: at(2) }), td("a", { due: at(2) }), td("c", { due: at(1) })], T).map((i) => i.id), ["c", "a", "b"]);
  assert.equal(D.todoSub(td("n", { rep: true, last: T }), T, T), "Every day", "no next day known: nothing said of it"); assert.equal(D.todoSub(td("n", { rep: true, last: T, due: T }), T, T), "Every day");
});
