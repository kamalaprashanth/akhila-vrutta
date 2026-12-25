/**
 * What the phone is given for Habits (approved screens 4, 5 and 14, 25 Dec 2026): each habit's and to-do's own reminders, the
 * evening nudge, and the widgets' numbers, two weeks ahead, so they work with the app closed and locked. The widgets get numbers
 * only (owner, 24 Dec 2026). A name is in a reminder unless "Hide details" is on. What was tapped there comes back as `Tap`s.
 */
import {
  active, addDays, doneOn, doneToday, habitsOf, isOff, lateFrom, leftList, LOG, logId, logsOf, nudgeTime, onList, periodAsk, PREFS, ruleOn, streak, todayCount, valueOn, valueOp, weekCount, dow, dayOps,
  type Day, type Habit, type Log, type Logs, type Prefs, type Reader, type Remind,
} from "./data.ts";
import { doneOnDay, later, tickTodo, todosOf, TODOS, type Todo } from "./todos.ts";
import type { Rec } from "../../core/store.ts";

export const AHEAD = 14;
export type Act = "done" | "later" | "off";
/** key: "h:<habit>", "t:<to-do>" or "nudge"; left: what the nudge counts (what's ticked on the phone meanwhile is taken off there). */
export interface Alert { key: string; d: Day; time: string; title: string; body: string; loud?: true; acts: Act[]; left?: string[] }
export interface DayNumbers { due: number; done: number; left: string[]; todos: string[]; streak: number }
export interface Plan { alerts: Alert[]; open: string[]; days: Record<Day, DayNumbers> }
export interface Tap { id: string; key: string; d: Day; as: "done" | "off" }

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** A reminder as saved: real times, once each, in order; none left = no reminder. */
export function cleanRemind(x: Remind | undefined): Remind | undefined {
  const times = [...new Set((x?.times ?? []).filter((t) => TIME.test(t)))].sort().slice(0, 6); if (!x || !times.length) return undefined;
  const days = [...new Set(x.days ?? [])].filter((n) => n >= 0 && n < 7).sort();
  return { times, ...(days.length && days.length < 7 ? { days } : {}), ...(x.loud ? { loud: true as const } : {}), ...(x.before && x.before > 0 ? { before: x.before } : {}) };
}
export const hidden = (r: Reader): boolean => { const p = r.get<Prefs & { deleted?: boolean }>(PREFS, "prefs"); return !!p && !p.deleted && !!p.hide; };

/** Does it still want doing on `d` (today as it stands; a day to come as if nothing more is done). */
function wants(L: Logs, h: Habit, d: Day, t: Day): boolean {
  if (!active(h, d) || isOff(L, h, d) || !onList(L, h, d)) return false;
  if (h.kind === "avoid") return valueOn(L, h, d) < 1;
  if (h.kind === "weekly") return valueOn(L, h, d) < 1 && weekCount(L, h, d, t) < periodAsk(L, h, d);
  return d !== t || !doneOn(L, h, d);
}
const days = (n: number): string => `${n} day${n === 1 ? "" : "s"}`;
function habitBody(L: Logs, h: Habit, d: Day, t: Day): string {
  if (h.kind === "avoid") { const n = streak(L, h, t); return d === t && n ? `${days(n)} without so far.` : "Keep going today."; }
  const late = lateFrom(L, h, d), n = d === t && h.kind !== "weekly" ? streak(L, h, t) : 0;
  return `${late ? "Still waiting from before." : "Not done yet today."}${n > 1 ? ` ${days(n)} in a row so far.` : ""}`;
}
export function phonePlan(r: Reader, t: Day): Plan {
  const all = habitsOf(r), L = logsOf(r), tds = todosOf(r), hide = hidden(r), nudge = nudgeTime(r), alerts: Alert[] = [], out: Plan["days"] = {};
  const add = (key: string, d: Day, x: Remind, title: string, body: string, acts: Act[]): void => { for (const time of x.times) alerts.push({ key, d, time, title: hide ? (key[0] === "h" ? "A habit is waiting" : "A to-do is waiting") : title, body: hide ? "Open Akhila Vrutta to see it." : body, ...(x.loud ? { loud: true as const } : {}), acts }); };
  for (let i = 0; i < AHEAD; i++) {
    const d = addDays(t, i);
    for (const h of all) {
      const x = h.slots?.length ? undefined : cleanRemind(h.remind);
      if (!x || (x.days && !x.days.includes(dow(d))) || !wants(L, h, d, t)) continue;
      add(`h:${h.id}`, d, x, h.name, habitBody(L, h, d, t), h.kind === "avoid" ? ["later"] : h.kind === "steps" ? ["later", "off"] : ["done", "later", "off"]);
    }
    for (const x of tds) {
      const m = cleanRemind(x.remind); if (!m || !x.due || x.doneOn || doneOnDay(x, d)) continue;
      const on = x.due === d, early = !!m.before && addDays(x.due, -m.before) === d;
      if (on || early) add(`t:${x.id}`, d, m, x.text, on ? (x.by ? "Today is the last day." : "For today.") : m.before === 1 ? "For tomorrow." : `In ${m.before} days.`, ["done", "later"]);
    }
    const left = leftList(all, L, d, t).map((h) => `h:${h.id}`);
    if (TIME.test(nudge) && left.length) alerts.push({ key: "nudge", d, time: nudge, title: "", body: "Open Akhila Vrutta to see.", acts: [], left });
    const c = todayCount(all.filter((h) => active(h, d)), L, d), asked = all.filter((h) => active(h, d) && onList(L, h, d));
    out[d] = {
      ...c, left: asked.filter((h) => !doneToday(L, h, d)).map((h) => `h:${h.id}`),
      todos: tds.filter((x) => !x.doneOn && !doneOnDay(x, d) && !later(x, d)).map((x) => `t:${x.id}`),
      streak: Math.max(0, ...all.filter((h) => h.kind !== "weekly" && active(h, d)).map((h) => streak(L, h, d))),
    };
  }
  alerts.sort((a, b) => a.d.localeCompare(b.d) || a.time.localeCompare(b.time) || a.key.localeCompare(b.key));
  return { alerts: alerts.slice(0, 400), open: [...out[t]!.left, ...all.filter((h) => h.kind === "avoid" && wants(L, h, t, t)).map((h) => `h:${h.id}`), ...tds.filter((x) => !x.doneOn && !doneOnDay(x, t)).map((x) => `t:${x.id}`)], days: out };
}

/** What was tapped on a reminder, as changes to save. A thing already done, gone or stopped is left as it is; done means the whole
 *  target; two taps on one thing count once. */
export function tapOps(r: Reader, taps: Tap[]): { c: string; id?: string; r: Rec | null }[] {
  const out: { c: string; id?: string; r: Rec | null }[] = [], seen = new Set<string>(), L = logsOf(r);
  for (const x of taps) {
    const k = `${x.key}|${x.d}`, id = x.key.slice(2); if (seen.has(k) || !/^\d{4}-\d\d-\d\d$/.test(x.d)) continue;
    if (x.key.startsWith("t:")) {
      const i = todosOf(r).find((y: Todo) => y.id === id); if (x.as !== "done" || !i || i.doneOn || (i.rep && (i.last ?? "") >= x.d)) continue;
      seen.add(k); out.push({ c: TODOS, r: tickTodo(i, x.d) }); continue;
    }
    const h = habitsOf(r).find((y) => y.id === id); if (!h || !active(h, x.d) || h.kind === "avoid" || h.kind === "steps" || h.slots?.length) continue;
    const l = r.get<Log>(LOG, logId(h.id, x.d)), v = l && !l.deleted ? l.v : 0;
    if (x.as === "off") { if (v > 0 || isOff(L, h, x.d)) continue; seen.add(k); out.push(...dayOps(r, h, x.d, { as: "off", note: l?.note ?? "" })); continue; }
    if (h.kind === "weekly" ? v >= 1 : doneOn(L, h, x.d)) continue;
    seen.add(k); out.push(valueOp(r, h, x.d, h.kind === "amount" ? ruleOn(h, x.d).target ?? 1 : 1));
  }
  return out;
}
