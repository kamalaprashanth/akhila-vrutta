/**
 * Statistics and the Sunday look back (approved screens 6 and 12, 25 Dec 2026). Everything is worked out from the habits and
 * their days; nothing is stored but the streak challenge, the monthly notes and a "No thanks" (habitPrefs).
 */
import {
  active, addDays, asked, best, daysBetween, doneOn, dow, habitsOf, isOff, logsOf, pausedOn, periodAsk, periodEnd, periodStart, ruleOn, stands, streak, weekCount, weekStart, dayShare,
  type Day, type Habit, type Logs, type Reader,
} from "./data.ts";
import { groupsOf } from "./todos.ts";

export interface Tally { done: number; due: number }
export const pctOf = (t: Tally): number | null => (t.due ? Math.round((t.done / t.due) * 100) : null);
/** Done and asked for, in the days from `from` to `to`. A week (or month, or year) of a "so many times" habit counts once, where it
 *  ends (the one going on now: where today is), and is asked for its share of the days gone. Today not done yet isn't counted. */
export function tally(L: Logs, h: Habit, from: Day, to: Day, today: Day): Tally {
  const upto = to < today ? to : today; let done = 0, due = 0;
  if (h.kind === "weekly") {
    for (let w = periodStart(h, from); w <= upto; w = addDays(periodEnd(h, w), 1)) {
      const end = periodEnd(h, w), last = end < today ? end : today; if (last < from || last > to) continue;
      let days = 0; for (let d = w; d <= last; d = addDays(d, 1)) if (active(h, d) && !isOff(L, h, d)) days++;
      if (!days) continue;
      const ask = Math.min(periodAsk(L, h, w), Math.ceil(((ruleOn(h, end).target ?? 1) * days) / (daysBetween(w, end) + 1)));
      due += ask; done += Math.min(ask, weekCount(L, h, w, last));
    }
    return { done, due };
  }
  for (let d = from < h.start ? h.start : from; d <= upto; d = addDays(d, 1)) {
    if (!asked(L, h, d)) continue;
    const s = stands(L, h, d, today); if (!s.done && (d === today || s.open)) continue;
    due++; if (s.done) done++;
  }
  return { done, due };
}
export const sum = (ts: Tally[]): Tally => ts.reduce((a, b) => ({ done: a.done + b.done, due: a.due + b.due }), { done: 0, due: 0 });
/** How many times things were done: days ticked (or reached). Days kept away from something aren't "times". */
export function timesDone(L: Logs, h: Habit, from: Day, to: Day): number {
  if (h.kind === "avoid") return 0;
  let n = 0; for (const [d, v] of L.get(h.id) ?? []) if (v > 0 && d >= from && d <= to && active(h, d) && (h.kind === "weekly" || doneOn(L, h, d))) n++;
  return n;
}

/* ---------- periods ---------- */
export type Span = "week" | "month" | "year" | "all";
export interface Period { from: Day; to: Day; label: string }
const MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const endOf = (ym: string): Day => addDays(`${addDays(`${ym}-28`, 4).slice(0, 7)}-01`, -1);
const monthsBack = (ym: string, n: number): string => { const k = +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 - n; return `${String(Math.floor(k / 12)).padStart(4, "0")}-${String((k % 12) + 1).padStart(2, "0")}`; };
/** The bars, oldest first; the last is the one going on. Never before the first habit began (but always this one). */
export function periods(span: Span, first: Day, today: Day): Period[] {
  const out: Period[] = [];
  if (span === "week") for (let i = 5; i >= 0; i--) { const w = addDays(weekStart(today), -7 * i); out.push({ from: w, to: addDays(w, 6), label: i ? `${+w.slice(8)} ${MN[+w.slice(5, 7) - 1]}` : "Now" }); }
  else if (span === "month") for (let i = 5; i >= 0; i--) { const m = monthsBack(today.slice(0, 7), i); out.push({ from: `${m}-01`, to: endOf(m), label: MN[+m.slice(5) - 1]! }); }
  else if (span === "year") for (let i = +today.slice(5, 7) - 1; i >= 0; i--) { const m = monthsBack(today.slice(0, 7), i); out.push({ from: `${m}-01`, to: endOf(m), label: MN[+m.slice(5) - 1]!.slice(0, 1) }); }
  else for (let i = 4; i >= 0; i--) { const y = String(+today.slice(0, 4) - i); out.push({ from: `${y}-01-01`, to: `${y}-12-31`, label: y }); }
  return out.filter((p, i) => i === out.length - 1 || p.to >= first);
}
export const spanDays = (span: Span, first: Day, today: Day): Period => (span === "week" ? { from: weekStart(today), to: addDays(weekStart(today), 6), label: "This week" }
  : span === "month" ? { from: `${today.slice(0, 7)}-01`, to: endOf(today.slice(0, 7)), label: MONTH[+today.slice(5, 7) - 1]! } : span === "year" ? { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31`, label: today.slice(0, 4) } : { from: first, to: today, label: "Since you began" });
export interface Stats { period: Period; score: number | null; best: number; times: number; bars: (Period & { pct: number | null })[]; groups: { name: string; pct: number }[] }
export function statsOf(r: Reader, span: Span, today: Day): Stats {
  const hs = habitsOf(r).filter((h) => h.start <= today && !(span === "week" && h.per)),   // so many a month isn't a week's matter
     L = logsOf(r), first = hs.reduce((a, h) => (h.start < a ? h.start : a), today), period = spanDays(span, first, today);
  const of = (l: Habit[], p: Period): number | null => pctOf(sum(l.map((h) => tally(L, h, p.from, p.to, today))));
  const names = groupsOf(hs), groups = [...names.map((name) => ({ name, l: hs.filter((h) => h.group === name) })), ...(names.length ? [{ name: "No group", l: hs.filter((h) => !h.group) }] : [])].flatMap(({ name, l }) => { const p = of(l, period); return p == null ? [] : [{ name, pct: p }]; });
  return { period, score: of(hs, period), best: Math.max(0, ...hs.filter((h) => h.kind !== "weekly").map((h) => best(L, h, today))), times: hs.reduce((n, h) => n + timesDone(L, h, period.from, today), 0), bars: periods(span, first, today).map((p) => ({ ...p, pct: of(hs, p) })), groups };
}

/* ---------- a streak challenge ---------- */
export interface Challenge { h: string; n: number }
export const challengeState = (L: Logs, h: Habit, n: number, today: Day): { now: number; left: number; reached: boolean } => { const now = streak(L, h, today); return { now, left: Math.max(0, n - now), reached: now >= n }; };

/* ---------- the week looked back on ---------- */
export interface WeekHabit { h: Habit; done: number; due: number; off: number; why: string; missed: Day[] }
export interface Week { from: Day; to: Day; score: number | null; diff: number | null; bars: (number | null)[]; hard: number | null; again: boolean; habits: WeekHabit[]; tip: WeekHabit | null }
/** The one day (0 = Monday) that went worst; null when none stands out. */
function hardest(bars: (number | null)[]): number | null {
  const l = bars.flatMap((v, i) => (v == null ? [] : [{ v, i }])); if (l.length < 2) return null;
  const low = Math.min(...l.map((x) => x.v)), at = l.filter((x) => x.v === low); return low < 1 && at.length === 1 ? at[0]!.i : null;
}
export function weekOf(r: Reader, any: Day, today: Day): Week {
  const from = weekStart(any), to = addDays(from, 6), all = habitsOf(r), L = logsOf(r), upto = to < today ? to : today, seven = Array.from({ length: 7 }, (_, i) => i);
  const barsOf = (w: Day): (number | null)[] => seven.map((i) => { const d = addDays(w, i); return d > today ? null : dayShare(all, L, d, today); });
  const score = (w: Day): number | null => pctOf(sum(all.filter((h) => !h.per).map((h) => tally(L, h, w, addDays(w, 6), today))));
  const bars = barsOf(from), was = barsOf(addDays(from, -7)), a = score(from), b = score(addDays(from, -7)), hard = hardest(bars);
  const habits = all.filter((h) => !h.per).flatMap((h): WeekHabit[] => {
    const t = tally(L, h, from, to, today), days = seven.map((i) => addDays(from, i)).filter((d) => d <= upto && active(h, d)), offs = days.filter((d) => isOff(L, h, d));
    if (!t.due && !offs.length) return [];
    const why = offs.map((d) => r.get<{ id: string; off?: string }>("habitLog", `${h.id}_${d}`)?.off ?? (pausedOn(h, d) ? "Paused" : "")), one = why.every((x) => x === why[0]) ? why[0] ?? "" : "";
    return [{ h, ...t, off: offs.length, why: one, missed: h.kind === "weekly" ? [] : days.filter((d) => { if (!asked(L, h, d)) return false; const s = stands(L, h, d, today); return !s.done && !s.open && d !== today; }) }];
  }).sort((x, y) => y.done / (y.due || 1) - x.done / (x.due || 1));
  const can = habits.filter((x) => x.missed.length >= 2 && active(x.h, today) && !x.h.slots?.length), tip = can.length ? can.reduce((m, x) => (x.missed.length > m.missed.length ? x : m)) : null;
  return { from, to, score: a, diff: a != null && b != null ? a - b : null, bars, hard, again: hard != null && hard === hardest(was), habits, tip };
}
/** What the tip offers: an hour before its first reminder, or 8 PM when it has none. */
export function tipTime(h: Habit): { time: string; earlier: boolean } {
  const t = h.remind?.times[0]; if (!t) return { time: "20:00", earlier: false };
  const m = Math.max(5 * 60, +t.slice(0, 2) * 60 + +t.slice(3) - 60); return { time: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`, earlier: true };
}
/** From Sunday 5 PM to the end of Monday: the week to look back on (its Monday), else null. */
export function lookBack(now: Date, today: Day): Day | null { const n = dow(today); return n === 6 && now.getHours() >= 17 ? weekStart(today) : n === 0 ? addDays(today, -7) : null; }
