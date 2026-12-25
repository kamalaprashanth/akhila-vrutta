/**
 * To-dos in Habits (approved screens 7 and 8, 24 Dec 2026). The list is the one Household › Lists and Home already show
 * (hhItems, list "todo"), so a to-do is never kept twice. Added here: important, a group, an icon, a day or a "by" day, and
 * repeating ones. A repeating to-do is one record: `due` is always its next day, `last` the day it was last done.
 */
import type { Rec } from "../../core/store.ts";
import { addDays, daysLabel, dayLabel, DN, dow, nextDays, type Day, type Habit, type Reader, type Remind, type Repeat } from "./data.ts";

export interface Todo extends Rec {
  list: "todo"; text: string; home?: string; due?: Day; doneOn?: Day; added: Day; deleted?: boolean;
  /** the day is the last one, not the day itself: on the list until then */
  by?: true; imp?: true; group?: string; order?: number; icon?: string; pic?: string; tint?: string;
  /** repeats: with neither days nor repeat, every day */
  rep?: true; days?: number[]; repeat?: Repeat; from?: Day; last?: Day;
  /** what a tick replaced, for taking it off */
  was?: { due?: Day; last?: Day };
  /** its own reminder on its day, and so many days before (approved screen 14) */
  remind?: Remind;
}
export const TODOS = "hhItems";

const asHabit = (i: Todo): Habit => ({ id: i.id, name: i.text, kind: "check", start: i.from ?? i.added, ...(i.repeat ? { repeat: i.repeat } : i.days?.length ? { days: i.days } : {}) }) as Habit;
/** The first of its days after `d`. */
export const nextDue = (i: Todo, d: Day): Day | undefined => nextDays(asHabit(i), addDays(d, 1), 1)[0];
/** Its first day, from `d` on (for a new or changed one). */
export const firstDue = (i: Todo, d: Day): Day | undefined => nextDays(asHabit(i), d, 1)[0];
const bare = (i: Todo, ...k: (keyof Todo)[]): Todo => { const o = { ...i }; for (const x of k) delete o[x]; return o; };

/** Ticks it on `d`, or takes the tick off. A repeating one moves to its next day, and back. */
export function tickTodo(i: Todo, d: Day): Todo {
  if (!i.rep) return i.doneOn ? bare(i, "doneOn") : { ...i, doneOn: d };
  if (i.last === d) { const o = bare(i, "was", "last", "due"); return { ...o, ...(i.was?.due ? { due: i.was.due } : i.due ? { due: i.due } : {}), ...(i.was?.last ? { last: i.was.last } : {}) }; }
  const due = nextDue(i, i.due && i.due > d ? i.due : d), o = bare(i, "due", "was");
  return { ...o, last: d, was: { ...(i.due ? { due: i.due } : {}), ...(i.last ? { last: i.last } : {}) }, ...(due ? { due } : {}) };
}
/** A repeating one ticked on a phone with an older version is marked done for good there: read it as done that day. */
export const settled = (i: Todo): Todo => (i.rep && i.doneOn ? tickTodo(bare(i, "doneOn", ...(i.last === i.doneOn ? ["last" as const] : [])), i.doneOn) : i);
export const todosOf = (r: Reader): Todo[] => r.all<Todo>(TODOS).filter((i) => !i.deleted && i.list === "todo").map(settled);
export const todoOf = (r: Reader, id: string): Todo | undefined => { const i = r.get<Todo>(TODOS, id); return i && !i.deleted && i.list === "todo" ? settled(i) : undefined; };

export const doneOnDay = (i: Todo, d: Day): boolean => (i.rep ? i.last === d : i.doneOn === d);
/** Is it for later: a day still to come, and not a "by" one. */
export const later = (i: Todo, t: Day): boolean => !i.doneOn && !!i.due && i.due > t && !i.by && i.last !== t;
/** The order on a list: important first, then as dragged, then by day. */
export const byOrder = (a: Todo, b: Todo): number => Number(!!b.imp) - Number(!!a.imp) || (a.order ?? 1e6) - (b.order ?? 1e6) || (a.due ?? "9").localeCompare(b.due ?? "9") || String(a.added).localeCompare(String(b.added)) || a.id.localeCompare(b.id);
/** A day's list: today everything open that isn't for later, and what was done today; an earlier day, what was done then. */
export const todosOn = (all: Todo[], d: Day, t: Day): Todo[] => all.filter((i) => doneOnDay(i, d) || (d === t && !i.doneOn && !later(i, t))).sort(byOrder);
export const comingUp = (all: Todo[], t: Day): Todo[] => all.filter((i) => later(i, t)).sort((a, b) => a.due!.localeCompare(b.due!) || byOrder(a, b));

const inDays = (d: Day, t: Day): string => (d === t ? "today" : d === addDays(t, 1) ? "tomorrow" : `${DN[dow(d)]!} ${dayLabel(d, t)}`);
const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
/** What's under its name. */
export function todoSub(i: Todo, d: Day, t: Day): string {
  const how = i.rep ? cap(daysLabel(asHabit(i))) : "";
  if (doneOnDay(i, d)) return how ? `${how}${i.due && i.due > t ? ` · next ${inDays(i.due, t)}` : ""}` : "Done";
  if (!i.due) return how || "Any day";
  if (i.by) return i.due < t ? `Was due by ${inDays(i.due, t)}` : `By ${inDays(i.due, t)}`;
  if (i.due < t) return how ? `${how} · was due ${inDays(i.due, t)}` : `Carried over from ${inDays(i.due, t)}`;
  return how ? `${how} · ${inDays(i.due, t)}` : cap(inDays(i.due, t));
}

/* ---------- groups, for habits and to-dos ---------- */
export const GROUPS = ["Health", "Home", "Work", "Puja"];
/** The groups in use, in the order above, then by name. */
export function groupsOf(xs: { group?: string }[]): string[] {
  const have = [...new Set(xs.map((x) => x.group).filter((g): g is string => !!g))], at = (g: string): number => { const n = GROUPS.indexOf(g); return n < 0 ? 99 : n; };
  return have.sort((a, b) => at(a) - at(b) || a.localeCompare(b));
}

/** A list after one of its rows was dragged to `to` (0 = first): the new order, only where it changed. */
export function moved<T extends { id: string; order?: number }>(list: T[], id: string, to: number): T[] {
  const from = list.findIndex((x) => x.id === id); if (from < 0) return [];
  const l = list.slice(), [x] = l.splice(from, 1); l.splice(Math.max(0, Math.min(l.length, to)), 0, x!);
  return l.flatMap((y, n) => (y.order === n ? [] : [{ ...y, order: n }]));
}
