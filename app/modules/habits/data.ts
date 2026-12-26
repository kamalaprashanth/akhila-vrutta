/**
 * Habits, kept in the encrypted store like everything else.
 *   habits      what to do (or avoid): kind, target, which days, from when; a set number of days (goal)
 *   habitLog    one record per habit per day it has something: id <habit>_<day>, v = done (1), the amount,
 *               or for "avoid" habits a slip (1). No record: not done (or, for "avoid", a clean day).
 *               off = a day off, with why (v is 0): neither done nor missed. note = a few words about the day.
 * When a habit's rule changes "from today", the old one is kept in `past` and still judges the days before.
 * pauses (26 Dec 2026): stretches a habit is paused; neither done nor missed, like days off, but a day it was done on
 * still counts. No `to`: until it's resumed. ends: the last day of one that goes on till a date.
 *   habitPrefs  the evening nudge's time ("" = off)
 * Days are local "YYYY-MM-DD"; weeks run Monday to Sunday.
 */
import type { Rec } from "../../core/store.ts";

export type Day = string;
export type Kind = "check" | "amount" | "weekly" | "avoid" | "steps";
export interface Step { id: string; t: string }
/** Beyond "every day" and "these weekdays" (approved screens 9, 24 Dec 2026). A day a month doesn't have is left out
 *  that month (`last` is the last day, whatever it is); 29 Feb falls on 28 Feb in other years. */
export type Repeat =
  | { k: "month"; days: number[]; last?: true }
  | { k: "nth"; n: number; dow: number }             // the 2nd Saturday; n -1 = the last one
  | { k: "year"; dates: string[] }                   // "08-14"
  | { k: "every"; n: number; from: Day }
  | { k: "cycle"; on: number; off: number; from: Day };
export interface Rule { kind?: Kind; target?: number; days?: number[]; repeat?: Repeat; late?: true; goal?: number }
export interface Habit extends Rec, Rule {
  name: string; icon?: string; kind: Kind;
  /** amount: per day; weekly: times a week (or a month, or a year: `per`) */
  target?: number; unit?: string;
  /** check and amount: which weekdays (0 = Monday); none = every day */
  days?: number[];
  repeat?: Repeat;
  /** a missed one can still be done, until the next is due */
  late?: true;
  per?: "month" | "year";
  /** the rules there were before, each for the days before its `until`, oldest first */
  past?: (Rule & { until: Day })[];
  start: Day;
  /** a set number of done days (missed days move the finish on); completed when reached */
  goal?: number; completed?: Day;
  /** its last day, when it goes on till a date (approved screen 9, 26 Dec 2026) */
  ends?: Day;
  pauses?: Pause[];
  stopped?: Day; order?: number; deleted?: boolean;
  /** times in the day, each ticked on its own (a Records routine item's, approved mockup 12 Dec 2026); target = how many */
  slots?: string[];
  /** a checklist's steps (approved screen 11, 24 Dec 2026); target = how many make it done, `need` how that was chosen */
  steps?: Step[]; need?: "all" | "some" | "any";
  /** important ones come first; a group is just its name */
  imp?: true; group?: string;
  /** its own reminders and its timer (approved screens 4, 5, 10 and 14, 25 Dec 2026) */
  remind?: Remind; timer?: TimerSet;
  /** filled in from Money (approved screen 4, 25 Dec 2026): a spend in this category from `from` on is a slip, or a tick */
  fill?: Fill;
}
/** The first and the last day paused; no `to`: until it's resumed (approved screens 7 and 8, 26 Dec 2026). */
export interface Pause { from: Day; to?: Day }
/** Times "HH:MM"; on these weekdays only (none = all); loud = an alarm. `before`: a to-do's days before as well. */
export interface Remind { times: string[]; days?: number[]; loud?: true; before?: number }
export interface Fill { cat: string; from: Day }
/** A stopwatch, a countdown of so many minutes, or rounds of work and rest (seconds). */
export interface TimerSet { mode: "up" | "down" | "rounds"; min?: number; work?: number; rest?: number; rounds?: number }
/** s: which of the habit's times, or of a checklist's steps (their ids), were ticked that day (v is how many) */
export interface Log extends Rec { h: string; d: Day; v: number; s?: string[]; off?: string; note?: string; /** minutes timed that day */ m?: number; /** set by hand to nothing, over what Money says */ set?: true; deleted?: boolean }
export interface Prefs extends Rec { nudge?: string; /** reminders say only that something is waiting */ hide?: true }
export const HABITS = "habits", LOG = "habitLog", PREFS = "habitPrefs";
export const logId = (h: string, d: Day): string => `${h}_${d}`;
export const DEFAULT_NUDGE = "21:00";

export interface Reader { all<T extends Rec = Rec>(c: string): T[]; get<T extends Rec = Rec>(c: string, id: string): T | undefined }
const live = <T extends Rec>(r: Reader, c: string): T[] => r.all<T>(c).filter((x) => !(x as { deleted?: boolean }).deleted);

/* ---------- days ---------- */
const pad = (n: number): string => String(n).padStart(2, "0");
export const dayOf = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (d: Day): Date => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const addDays = (d: Day, n: number): Day => { const x = parseDay(d); x.setDate(x.getDate() + n); return dayOf(x); };
export const daysBetween = (a: Day, b: Day): number => Math.round((+parseDay(b) - +parseDay(a)) / 864e5);
/** 0 = Monday … 6 = Sunday */
export const dow = (d: Day): number => (parseDay(d).getDay() + 6) % 7;
export const weekStart = (d: Day): Day => addDays(d, -dow(d));
const MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const DN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const dayLabel = (d: Day, today: Day): string => `${+d.slice(8, 10)} ${MN[+d.slice(5, 7) - 1]}${d.slice(0, 4) === today.slice(0, 4) ? "" : ` ${d.slice(0, 4)}`}`;
export const monthName = (d: Day): string => MN[+d.slice(5, 7) - 1]!;

/* ---------- the store, read ---------- */
export const habitsOf = (r: Reader): Habit[] => live<Habit>(r, HABITS).sort((a, b) => Number(!!b.imp) - Number(!!a.imp) || (a.order ?? 0) - (b.order ?? 0) || a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
/** Is it going on: started, not stopped, not a finished set of days. */
export const active = (h: Habit, d: Day): boolean => d >= h.start && (!h.stopped || d < h.stopped) && (!h.completed || d <= h.completed) && (!h.ends || d <= h.ends);
/** Its last day has passed, and nothing was chosen for it yet. */
export const ended = (h: Habit, today: Day): boolean => !!h.ends && h.ends < today && !h.completed && !(h.stopped && h.stopped <= h.ends);
/** Is it paused on this day. */
export const pausedOn = (h: Habit, d: Day): boolean => !!h.pauses?.some((p) => d >= p.from && (!p.to || d <= p.to));
/** Each habit's days with something on them; `off`: its days off. */
export type Logs = Map<string, Map<Day, number>> & { off?: Map<string, Set<Day>> };
export function logsOf(r: Reader): Logs {
  const m: Logs = new Map(), off = new Map<string, Set<Day>>();
  for (const l of live<Log>(r, LOG)) {
    if (!m.has(l.h)) m.set(l.h, new Map());
    m.get(l.h)!.set(l.d, l.off ? 0 : l.v);
    if (l.off) { if (!off.has(l.h)) off.set(l.h, new Set()); off.get(l.h)!.add(l.d); }
  }
  for (const h of live<Habit>(r, HABITS)) if (h.fill && canFill(h.kind)) {
    const mine = m.get(h.id) ?? new Map<Day, number>();
    for (const d of spentOn(r, h.fill.cat)) if (d >= h.fill.from && !(mine.get(d) ?? 0) && !off.get(h.id)?.has(d) && !pausedOn(h, d) && !logOn(r, h, d)?.set) mine.set(d, 1);
    if (mine.size) m.set(h.id, mine);
  }
  m.off = off;
  return m;
}
/** Which kinds Money can fill in: something to avoid (a slip), or a tick. */
export const canFill = (k: Kind): boolean => k === "avoid" || k === "check" || k === "weekly";
/** The days with a spend in a category of Money's, or in one under it. */
export function spentOn(r: Reader, cat: string): Day[] {
  const under = new Set([cat, ...live<Rec & { parentId?: string | null }>(r, "categories").filter((c) => c.parentId === cat).map((c) => c.id)]), out = new Set<Day>();
  for (const t of live<Rec & { type?: string; date?: Day; categoryId?: string }>(r, "txns")) if (t.type === "expense" && t.date && under.has(t.categoryId ?? "")) out.add(t.date);
  return [...out].sort();
}
/** Neither asked for nor missed: a day off, or paused (a day it was done on while paused still counts). */
export const isOff = (L: Logs, h: Habit, d: Day): boolean => !!L.off?.get(h.id)?.has(d) || (!!h.pauses?.length && pausedOn(h, d) && (h.kind === "avoid" ? valueOn(L, h, d) < 1 : !doneOn(L, h, d)));
export const valueOn = (L: Logs, h: Habit, d: Day): number => L.get(h.id)?.get(d) ?? 0;
/** A habit with times: which were ticked that day. A day ticked before times were kept counts its first ones. */
export function slotsOn(r: Reader, h: Habit, d: Day): string[] {
  const l = r.get<Log>(LOG, logId(h.id, d));
  if (!l || l.deleted || !h.slots?.length) return [];
  return l.s ? l.s.filter((x) => h.slots!.includes(x)) : h.slots.slice(0, Math.max(0, Number(l.v) || 0));
}
/** A checklist: which of its steps are ticked that day. */
export function stepsOn(r: Reader, h: Habit, d: Day): string[] {
  const l = r.get<Log>(LOG, logId(h.id, d));
  return l && !l.deleted && l.s ? l.s.filter((x) => h.steps?.some((y) => y.id === x)) : [];
}
/** How many steps make a checklist done. */
export const stepTarget = (n: number, need: Habit["need"], some = 1): number => (need === "any" ? 1 : need === "some" ? Math.max(1, Math.min(n, some)) : Math.max(1, n));
export const nudgeTime = (r: Reader): string => r.get<Prefs>(PREFS, "prefs")?.nudge ?? DEFAULT_NUDGE;

/* ---------- when it's asked for ---------- */
const lastOf = (d: Day): boolean => addDays(d, 1).slice(0, 7) !== d.slice(0, 7);
const leap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Does a repeat fall on this day. */
export function falls(r: Repeat, d: Day): boolean {
  const dom = +d.slice(8, 10), md = d.slice(5);
  if (r.k === "month") return r.days.includes(dom) || (!!r.last && lastOf(d));
  if (r.k === "nth") return dow(d) === r.dow && (r.n < 0 ? addDays(d, 7).slice(0, 7) !== d.slice(0, 7) : Math.ceil(dom / 7) === r.n);
  if (r.k === "year") return r.dates.includes(md) || (md === "02-28" && r.dates.includes("02-29") && !leap(+d.slice(0, 4)));
  const n = daysBetween(r.from, d);
  if (n < 0) return false;
  return r.k === "every" ? n % r.n === 0 : n % (r.on + r.off) < r.on;
}
/** The rule that judges a day: today's, or the one there was then. */
export const ruleOn = (h: Habit, d: Day): Rule => h.past?.find((p) => d < p.until) ?? h;
const RULE = ["kind", "target", "days", "repeat", "late", "goal"] as const;
export const ruleOf = (h: Rule): Rule => Object.fromEntries(RULE.filter((k) => h[k] !== undefined).map((k) => [k, k === "goal" ? (h.goal ? 1 : 0) : h[k]])) as Rule;   // how many days a goal has isn't a day's rule
export const sameRule = (a: Rule, b: Rule): boolean => JSON.stringify(ruleOf(a)) === JSON.stringify(ruleOf(b));
/** A changed habit whose new rule counts from today: the days before keep the rule they had (24 Dec 2026: raising
 *  8 glasses to 10 used to turn 30 days in a row into none). */
export function fromToday(was: Habit, now: Habit, today: Day): Habit {
  const past = (was.past ?? []).slice();
  if (was.start < today && !sameRule(was, now) && past[past.length - 1]?.until !== today) past.push({ until: today, ...ruleOf(was) });
  const o: Habit = { ...now };
  if (past.length) o.past = past; else delete o.past;
  return o;
}
/** …or for all days: the earlier ones are judged by the new rule too. */
export const forAllDays = (now: Habit): Habit => { const o = { ...now }; delete o.past; return o; };

const kindOn = (h: Habit, d: Day): Kind => ruleOn(h, d).kind ?? h.kind;
/** Is the habit asked for on this day (weekly and avoid habits: every day it's going on). Days off aren't looked at. */
export function dueOn(h: Habit, d: Day): boolean {
  if (!active(h, d)) return false;
  const r = ruleOn(h, d);
  if (r.goal || h.kind === "weekly" || h.kind === "avoid") return true;
  return r.repeat ? falls(r.repeat, d) : !r.days?.length || r.days.includes(dow(d));
}
/** Asked for, and not a day off. */
export const asked = (L: Logs, h: Habit, d: Day): boolean => dueOn(h, d) && !isOff(L, h, d);
/** Done that day (for avoid: a clean day, no slip). */
export function doneOn(L: Logs, h: Habit, d: Day): boolean {
  const v = valueOn(L, h, d), k = kindOn(h, d);
  if (k === "avoid") return v < 1;
  if (k === "amount" || k === "steps") return v >= (ruleOn(h, d).target ?? 1);
  return v >= 1;
}
/** Can the one due on `d` be done late: only when it isn't asked for every day. */
const canBeLate = (h: Habit, d: Day): boolean => { const r = ruleOn(h, d); return !!r.late && !r.goal && (!!r.repeat || !!r.days?.length) && h.kind !== "weekly" && h.kind !== "avoid"; };
/** How the one due on `d` stands: done, or still open (today isn't over; a late one, until the next is due). */
export function stands(L: Logs, h: Habit, d: Day, today: Day): { done: boolean; open: boolean } {
  if (!canBeLate(h, d)) return { done: doneOn(L, h, d), open: d === today && h.kind !== "avoid" };
  for (let x = d; ; x = addDays(x, 1)) {
    if (x > d && (!active(h, x) || asked(L, h, x))) return { done: false, open: false };
    if (doneOn(L, h, x)) return { done: true, open: false };
    if (x >= today) return { done: false, open: true };
  }
}
/** The day a late one was due, when it's still waiting on `d` (or done on `d` itself); null: nothing late. */
export function lateFrom(L: Logs, h: Habit, d: Day): Day | null {
  if (!active(h, d) || isOff(L, h, d) || asked(L, h, d)) return null;
  for (let x = addDays(d, -1); x >= h.start && active(h, x); x = addDays(x, -1)) {
    if (doneOn(L, h, x) && h.kind !== "avoid" && h.kind !== "weekly") return null;
    if (asked(L, h, x)) return canBeLate(h, x) ? x : null;
  }
  return null;
}
/** On the day's list: asked for, or a late one still waiting. */
export const onList = (L: Logs, h: Habit, d: Day): boolean => asked(L, h, d) || lateFrom(L, h, d) !== null;
/** The next days a rule falls on, from `from` on (for the form). */
export function nextDays(h: Habit, from: Day, n: number): Day[] {
  const out: Day[] = [];
  for (let d = from < h.start ? h.start : from, i = 0; out.length < n && i < 1500; i++, d = addDays(d, 1)) if (dueOn(h, d)) out.push(d);
  return out;
}

/* ---------- a number of times in a week, a month or a year ---------- */
export const periodStart = (h: Habit, d: Day): Day => (h.per === "year" ? `${d.slice(0, 4)}-01-01` : h.per === "month" ? `${d.slice(0, 7)}-01` : weekStart(d));
export function periodEnd(h: Habit, d: Day): Day {
  if (h.per === "year") return `${d.slice(0, 4)}-12-31`;
  if (h.per === "month") return addDays(`${addDays(`${d.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, -1);
  return addDays(weekStart(d), 6);
}
/** Times done in the week (month, year) of `d`, up to `upto`. */
export function weekCount(L: Logs, h: Habit, d: Day, upto: Day): number {
  let n = 0;
  const end = periodEnd(h, d);
  for (let x = periodStart(h, d); x <= end && x <= upto; x = addDays(x, 1)) if (active(h, x) && valueOn(L, h, x) >= 1) n++;
  return n;
}
/** What that week (month, year) asks for: the target, or fewer when days off leave fewer days than that; 0: all of it off. */
export function periodAsk(L: Logs, h: Habit, d: Day): number {
  const end = periodEnd(h, d), t = ruleOn(h, end).target ?? 1;
  if (!L.off?.get(h.id)?.size && !h.pauses?.length) return t;
  let free = 0;
  for (let x = periodStart(h, d); x <= end && free < t; x = addDays(x, 1)) if (!isOff(L, h, x)) free++;
  return Math.min(t, free);
}
const met = (L: Logs, h: Habit, d: Day, upto: Day): boolean => { const a = periodAsk(L, h, d); return a > 0 && weekCount(L, h, d, upto) >= a; };

/* ---------- streaks ---------- */
/** Days in a row (weeks in a row for weekly habits). Today not done yet doesn't break it; a day off neither breaks
 *  nor adds to it. */
export function streak(L: Logs, h: Habit, today: Day): number {
  if (h.kind === "weekly") {
    let n = met(L, h, today, today) ? 1 : 0;
    for (let w = periodStart(h, addDays(periodStart(h, today), -1)); w >= periodStart(h, h.start); w = periodStart(h, addDays(w, -1))) {
      if (met(L, h, w, today)) n++; else if (periodAsk(L, h, w)) break;
    }
    return n;
  }
  const end = h.completed && h.completed < today ? h.completed : today;
  let n = 0;
  for (let d = end; d >= h.start; d = addDays(d, -1)) {
    if (!asked(L, h, d)) continue;
    const s = stands(L, h, d, today);
    if (s.done) n++; else if (!s.open) break;
  }
  return n;
}
/** The longest run there has been. */
export function best(L: Logs, h: Habit, today: Day): number {
  let b = 0, n = 0;
  if (h.kind === "weekly") {
    const cur = periodStart(h, today);
    for (let w = periodStart(h, h.start); w <= today; w = addDays(periodEnd(h, w), 1)) { if (met(L, h, w, today)) b = Math.max(b, ++n); else if (w !== cur && periodAsk(L, h, w)) n = 0; }
    return b;
  }
  for (let d = h.start; d <= today; d = addDays(d, 1)) {
    if (!asked(L, h, d)) continue;
    const s = stands(L, h, d, today);
    if (s.done) b = Math.max(b, ++n); else if (!s.open) n = 0;
  }
  return b;
}

/* ---------- a set number of days ---------- */
export interface GoalState { done: number; left: number; day: number; ends: Day; todayDone: boolean; complete: boolean }
/** Counted in done days: a missed day (or a day off) moves the finish on by a day. */
export function goalState(L: Logs, h0: Habit, today: Day): GoalState {
  // paused until it's resumed: the finish is worked out as if it's resumed tomorrow
  const h: Habit = h0.pauses?.some((p) => !p.to) ? { ...h0, pauses: h0.pauses.map((p) => (p.to ? p : { ...p, to: p.from > today ? p.from : today })) } : h0;
  const goal = h.goal ?? 0, end = h.completed ?? today;
  let done = 0;
  for (let d = h.start; d <= end; d = addDays(d, 1)) if (active(h, d) && doneOn(L, h, d)) done++;
  const todayDone = doneOn(L, h, today) && active(h, today), left = Math.max(0, goal - done);
  let ends = end;
  if (left) { ends = todayDone ? today : addDays(today, -1); for (let n = left; n > 0;) { ends = addDays(ends, 1); if (!isOff(L, h, ends)) n--; } }
  return { done, left, day: Math.min(goal, done + (todayDone || !left ? 0 : 1)), ends, todayDone, complete: done >= goal };
}

/** The day the last of a set number of days was done; null: not there yet. */
export function goalReached(L: Logs, h: Habit, today: Day): Day | null {
  let n = 0;
  for (let d = h.start; d <= today; d = addDays(d, 1)) if (active(h, d) && doneOn(L, h, d) && ++n >= (h.goal ?? 0)) return d;
  return null;
}
/** One that goes on till a date: which day of it this is, of how many. */
export const spanState = (h: Habit, today: Day): { day: number; of: number } => { const of = daysBetween(h.start, h.ends ?? today) + 1; return { day: Math.max(1, Math.min(of, daysBetween(h.start, today) + 1)), of }; };

/* ---------- pausing (approved screens 7 and 8, 26 Dec 2026) ---------- */
/** Paused from `from` to `to` (none: until it's resumed); what an earlier pause had on those days or after goes. */
export function withPause(h: Habit, from: Day, to?: Day): Habit {
  const kept = (h.pauses ?? []).flatMap((p): Pause[] => (p.to && p.to < from ? [p] : p.from < from ? [{ from: p.from, to: addDays(from, -1) }] : []));
  return { ...h, pauses: [...kept, { from, ...(to ? { to } : {}) }] };
}
/** A pause that's already over (27 Dec 2026): only its own days change; other pauses, before and after, stay. */
export function pastPause(h: Habit, from: Day, to: Day): Habit {
  const kept = (h.pauses ?? []).flatMap((p): Pause[] => [...(p.from < from ? [{ from: p.from, to: p.to && p.to < from ? p.to : addDays(from, -1) }] : []), ...(!p.to || p.to > to ? [{ from: p.from > to ? p.from : addDays(to, 1), ...(p.to ? { to: p.to } : {}) }] : [])]);
  return { ...h, pauses: [...kept, { from, to }].sort((a, b) => a.from.localeCompare(b.from)) };
}
/** The missed days a pause from `from` would stop counting. */
export function missedIn(L: Logs, h: Habit, from: Day, to: Day, today: Day): number {
  if (h.kind === "weekly" || h.kind === "avoid") return 0;
  let n = 0;
  for (let d = from < h.start ? h.start : from; d <= to && d < today; d = addDays(d, 1)) if (asked(L, h, d)) { const s = stands(L, h, d, today); if (!s.done && !s.open) n++; }
  return n;
}
/** Going again from today; a pause still to come is dropped too. */
export function resumed(h: Habit, today: Day): Habit {
  const l = (h.pauses ?? []).flatMap((p): Pause[] => (p.from >= today ? [] : !p.to || p.to >= today ? [{ from: p.from, to: addDays(today, -1) }] : [p])), o: Habit = { ...h };
  if (l.length) o.pauses = l; else delete o.pauses;
  return o;
}
/** The pause going on, or the next one to come. */
export const pauseNow = (h: Habit, today: Day): Pause | undefined => (h.pauses ?? []).filter((p) => !p.to || p.to >= today).sort((a, b) => a.from.localeCompare(b.from))[0];
/** Which habits can be paused now: going on, and not one with times from Records (a tablet has no pause). */
export const canPause = (h: Habit, today: Day): boolean => !h.slots?.length && !(h.stopped && h.stopped <= today) && !h.completed && !ended(h, today);
/** One that ended (or reached its days) goes on: the days in between aren't missed ones. */
export function goOn(h: Habit, last: Day, today: Day): Habit {
  const from = addDays(last, 1), to = addDays(today, -1);
  return from <= to ? { ...h, pauses: [...(h.pauses ?? []).filter((p) => p.to && p.to < from), { from, to }] } : h;
}

/* ---------- today and the week's score ---------- */
/** Counts as done today: ticked, the amount reached, no slip, or a weekly habit's week already met. */
export function doneToday(L: Logs, h: Habit, today: Day): boolean {
  if (h.kind === "weekly") return valueOn(L, h, today) >= 1 || met(L, h, today, today);
  return doneOn(L, h, today);
}
export function todayCount(habits: Habit[], L: Logs, today: Day): { done: number; due: number } {
  const due = habits.filter((h) => onList(L, h, today));
  return { done: due.filter((h) => doneToday(L, h, today)).length, due: due.length };
}
/**
 * The week's score: done ÷ asked for, Monday to Sunday (up to today for this week). A weekly habit is asked
 * for its target spread over the days gone (so midweek isn't counted against it), and extra times don't
 * push past 100%. Days off aren't asked for; a late one still open isn't counted yet; so many times a month or a year
 * isn't a week's matter and is left out.
 */
export function weekScore(habits: Habit[], L: Logs, anyDay: Day, today: Day): number | null {
  const ws = weekStart(anyDay), upto = addDays(ws, 6) < today ? addDays(ws, 6) : today;
  if (upto < ws) return null;
  let done = 0, due = 0;
  for (const h of habits) {
    if (h.kind === "weekly") {
      if (h.per) continue;
      const days = Array.from({ length: daysBetween(ws, upto) + 1 }, (_, i) => addDays(ws, i)).filter((d) => active(h, d) && !isOff(L, h, d)).length;
      if (!days) continue;
      const t = periodAsk(L, h, ws), ask = Math.min(t, Math.ceil(((ruleOn(h, addDays(ws, 6)).target ?? 1) * days) / 7));
      due += ask; done += Math.min(ask, weekCount(L, h, ws, upto));
      continue;
    }
    for (let d = ws; d <= upto; d = addDays(d, 1)) {
      if (!asked(L, h, d)) continue;
      const s = stands(L, h, d, today);
      if (!s.done && (d === today || s.open)) continue;   // today isn't over yet
      due++; if (s.done) done++;
    }
  }
  return due ? Math.round((done / due) * 100) : null;
}
/** How much of a day was done (0..1), for the week strip; null when nothing was asked. */
export function dayShare(habits: Habit[], L: Logs, d: Day, today: Day): number | null {
  if (d > today) return null;
  const due = habits.filter((h) => asked(L, h, d) && h.kind !== "weekly");
  const wk = habits.filter((h) => h.kind === "weekly" && active(h, d) && valueOn(L, h, d) >= 1);
  if (!due.length && !wk.length) return null;
  return (due.filter((h) => stands(L, h, d, today).done).length + wk.length) / (due.length + wk.length);
}

/* ---------- the habit's page ---------- */
/** free: a day off taken; off: not asked for (or not over yet). */
export type Cell = "done" | "missed" | "off" | "future" | "free";
/** Day by day for a habit, oldest first, whole weeks (Monday first), the last `weeks` weeks. */
/** How a day looks for a habit. */
export function cellOn(L: Logs, h: Habit, d: Day, today: Day): Cell {
  if (active(h, d) && isOff(L, h, d)) return "free";
  if (d > today) return "future";
  if (!active(h, d)) return "off";
  if (h.kind === "weekly") return valueOn(L, h, d) >= 1 ? "done" : "off";
  if (!dueOn(h, d)) return lateFrom(L, h, d) && doneOn(L, h, d) ? "done" : "off";   // a late one shows on the day it was done
  if (doneOn(L, h, d)) return "done";
  const s = stands(L, h, d, today);
  return d === today || s.open || s.done ? "off" : "missed";
}
export function heat(L: Logs, h: Habit, today: Day, weeks = 26): { d: Day; c: Cell }[] {
  const from = addDays(weekStart(today), -7 * (weeks - 1)), out: { d: Day; c: Cell }[] = [];
  for (let i = 0; i < weeks * 7; i++) { const d = addDays(from, i); out.push({ d, c: cellOn(L, h, d, today) }); }
  return out;
}
/** Share of days done over the last 30 (weekly: times done against the target; times a year: too few days to say). */
export function last30(L: Logs, h: Habit, today: Day): number | null {
  if (h.per === "year") return null;
  if (h.kind === "weekly") {
    let n = 0, ask = 0;
    for (let i = 0; i < 30; i++) { const d = addDays(today, -i); if (active(h, d) && !isOff(L, h, d)) { ask += (ruleOn(h, periodEnd(h, d)).target ?? 1) / (h.per === "month" ? daysBetween(periodStart(h, d), periodEnd(h, d)) + 1 : 7); if (valueOn(L, h, d) >= 1) n++; } }
    return ask ? Math.min(100, Math.round((n / ask) * 100)) : null;
  }
  let n = 0, due = 0;
  for (let i = 0; i < 30; i++) {
    const d = addDays(today, -i); if (!asked(L, h, d)) continue;
    const s = stands(L, h, d, today); if (!s.done && (d === today || s.open)) continue;
    due++; if (s.done) n++;
  }
  return due ? Math.round((n / due) * 100) : null;
}

/* ---------- days off and notes ---------- */
export const WHY_OFF = ["Travel", "Unwell", "Rest day", "Festival"];
/** One day in a day off can reach this far. */
export const OFF_MAX = 90;
export interface DayPick { as: "done" | "not" | "off"; v?: number; s?: string[]; why?: string; until?: Day; all?: boolean; note?: string; endAfter?: boolean }
/** What a day's sheet saves. A day off covers the habit's own days up to `until`, for all habits when asked (never ones
 *  with times from Records: a tablet has no day off); days already done stay done. `endAfter`: back early, the days off
 *  right after this one go too. */
export function dayOps(r: Reader, h: Habit, d: Day, p: DayPick): { c: string; id: string; r: Log | null }[] {
  const out: { c: string; id: string; r: Log | null }[] = [], note = (p.note ?? "").trim();
  const cur = (g: Habit, x: Day): Log | undefined => { const l = r.get<Log>(LOG, logId(g.id, x)); return l && !l.deleted ? l : undefined; };
  const put = (g: Habit, x: Day, v: number, off: string, n: string, s?: string[]): void => {
    const id = logId(g.id, x), was = cur(g, x), m = g === h && x === d && p.as === "not" ? 0 : was?.m ?? 0;   // "not done" takes its timed minutes off too
    const set = !!g.fill && g === h && x === d && p.as === "not";   // over what Money says
    if (v > 0 || off || n || m || set) out.push({ c: LOG, id, r: { id, h: g.id, d: x, v, ...(set ? { set: true as const } : {}), ...(s?.length ? { s } : {}), ...(off ? { off } : {}), ...(n ? { note: n } : {}), ...(m ? { m } : {}) } });
    else if (was) out.push({ c: LOG, id, r: null });
  };
  const them = p.all ? [h, ...habitsOf(r).filter((g) => g.id !== h.id && !g.slots?.length)] : [h];
  if (p.as === "off") {
    const why = (p.why ?? "").trim() || "Day off", far = addDays(d, OFF_MAX), end = p.until && p.until > d ? (p.until < far ? p.until : far) : d;
    for (const g of them) for (let x = d; x <= end; x = addDays(x, 1)) {
      const first = g === h && x === d, was = cur(g, x);
      if (!active(g, x) || (!first && (!dueOn(g, x) || (was?.v ?? 0) > 0))) continue;
      put(g, x, 0, why, first ? note : was?.note ?? "");
    }
    return out;
  }
  if (p.as === "done" && p.s) put(h, d, p.s.length, "", note, p.s);
  else put(h, d, p.as === "done" ? Math.max(1, Math.round(p.v ?? 1)) : 0, "", note);
  if (p.endAfter) for (const g of them) {
    if (g !== h && cur(g, d)?.off) put(g, d, 0, "", cur(g, d)?.note ?? "");
    for (let x = addDays(d, 1), i = 0; i < OFF_MAX; i++, x = addDays(x, 1)) { const was = cur(g, x); if (was?.off) put(g, x, 0, "", was.note ?? ""); else if (dueOn(g, x)) break; }
  }
  return out;
}
/** A day's value, its note kept: 0 with no note removes the record. */
export function valueOp(r: Reader, h: Habit, d: Day, v: number, s?: string[]): { c: string; id: string; r: Log | null } {
  const id = logId(h.id, d), was = r.get<Log>(LOG, id), note = was && !was.deleted ? was.note : undefined, m = was && !was.deleted ? was.m : undefined;
  const set = !!h.fill && v <= 0;
  return { c: LOG, id, r: v > 0 || note || m || set ? { id, h: h.id, d, v: Math.max(0, v), ...(set ? { set: true as const } : {}), ...(s?.length ? { s } : {}), ...(note ? { note } : {}), ...(m ? { m } : {}) } : null };
}
export const logOn = (r: Reader, h: Habit, d: Day): Log | undefined => { const l = r.get<Log>(LOG, logId(h.id, d)); return l && !l.deleted ? l : undefined; };
/** The last of the days off that go on from `d` (its own days only). */
export function offTill(L: Logs, h: Habit, d: Day): Day {
  let end = d;
  for (let x = addDays(d, 1), i = 0; i < OFF_MAX; i++, x = addDays(x, 1)) { if (isOff(L, h, x)) end = x; else if (dueOn(h, x)) break; }
  return end;
}
/** A habit's notes, newest first. */
export const notesOf = (r: Reader, h: Habit): Log[] => live<Log>(r, LOG).filter((l) => l.h === h.id && !!l.note).sort((a, b) => b.d.localeCompare(a.d));

/* ---------- the evening nudge ---------- */
/** What's left on a day (avoid habits need nothing; weekly ones only when the rest of the week needs them). */
export const leftOn = (habits: Habit[], L: Logs, d: Day, today: Day): number => leftList(habits, L, d, today).length;
export function leftList(habits: Habit[], L: Logs, d: Day, today: Day): Habit[] {
  return habits.filter((h) => {
    if (h.kind === "avoid" || !onList(L, h, d)) return false;
    if (h.kind === "weekly") {
      if (valueOn(L, h, d) >= 1) return false;
      let days = 0;
      for (let x = d; x <= periodEnd(h, d); x = addDays(x, 1)) if (active(h, x) && !isOff(L, h, x)) days++;
      return periodAsk(L, h, d) - weekCount(L, h, d, today) >= days;
    }
    return d !== today || !doneOn(L, h, d);
  });
}
/** Nudges for the next 7 evenings, counting what's left (names none). */
export function habitNotes(r: Reader, now: Date): { title: string; at: Date }[] {
  const time = nudgeTime(r);
  if (!/^\d\d:\d\d$/.test(time)) return [];
  const habits = habitsOf(r), L = logsOf(r), today = dayOf(now), out: { title: string; at: Date }[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i), at = parseDay(d);
    at.setHours(+time.slice(0, 2), +time.slice(3, 5), 0, 0);
    if (at <= now) continue;
    const n = leftOn(habits, L, d, today);
    if (n) out.push({ title: `${n} habit${n === 1 ? "" : "s"} left for today`, at });
  }
  return out;
}

/* ---------- labels ---------- */
const nthWord = (n: number): string => (n % 100 >= 11 && n % 100 <= 13 ? `${n}th` : `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`);
const FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const NTH: [number, string][] = [[1, "First"], [2, "Second"], [3, "Third"], [4, "Fourth"], [-1, "Last"]];
export function repeatLabel(r: Repeat): string {
  if (r.k === "month") return `${[...[...r.days].sort((a, b) => a - b).map(nthWord), ...(r.last ? ["last day"] : [])].join(", ")} of the month`;
  if (r.k === "nth") return `${(NTH.find(([n]) => n === r.n)?.[1] ?? "").toLowerCase()} ${FULL[r.dow]} of the month`;
  if (r.k === "year") return `${[...r.dates].sort().map((x) => `${+x.slice(3)} ${MN[+x.slice(0, 2) - 1]}`).join(", ")} every year`;
  return r.k === "every" ? (r.n === 1 ? "every day" : `every ${r.n} days`) : `${r.on} on, ${r.off} off`;
}
export const daysLabel = (h: Habit): string => {
  if (h.goal) return `${h.goal} days`;
  if (h.kind === "weekly") return `${h.target ?? 1}× a ${h.per ?? "week"}`;
  if (h.repeat) return repeatLabel(h.repeat);
  if (!h.days?.length || h.days.length === 7) return "every day";
  if (h.days.length === 5 && h.days.every((x) => x < 5)) return "weekdays";
  if (h.days.length === 2 && h.days.includes(5) && h.days.includes(6)) return "weekends";
  return [...h.days].sort().map((x) => DN[x]).join(", ");
};

/** What each icon shows, for a screen reader. */
export const ICON_NAME: Record<string, string> = { "🚶": "Walking", "🏃": "Running", "💧": "Water", "🧘": "Meditation", "📖": "Reading", "🙏": "Prayer", "🏋️": "Weights", "😴": "Sleep", "💊": "Tablet", "🥗": "Healthy food", "🍬": "Sweets", "🚭": "No smoking", "📵": "No phone", "✍️": "Writing", "🎵": "Music", "🌅": "Sunrise" };
export const ICONS = ["🚶", "🏃", "💧", "🧘", "📖", "🙏", "🏋️", "😴", "💊", "🥗", "🍬", "🚭", "📵", "✍️", "🎵", "🌅"];
export const STARTERS: Pick<Habit, "name" | "icon" | "kind" | "target" | "unit">[] = [
  { name: "Walk 30 min", icon: "🚶", kind: "check" },
  { name: "Water", icon: "💧", kind: "amount", target: 8, unit: "glasses" },
  { name: "Yoga", icon: "🧘", kind: "weekly", target: 3 },
  { name: "Read 20 pages", icon: "📖", kind: "check" },
  { name: "Sleep by 11", icon: "😴", kind: "check" },
  { name: "No sugar", icon: "🍬", kind: "avoid" },
];
