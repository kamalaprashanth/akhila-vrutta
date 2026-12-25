/**
 * A habit's timer (approved screen 10, 25 Dec 2026): a stopwatch, a countdown, or rounds of work and rest. Only the clock's times
 * are kept, so leaving the app, a locked phone or a reload loses nothing: what's gone is always now less when it began.
 */
import { logId, LOG, ruleOn, stepsOn, valueOp, type Day, type Habit, type Log, type Reader, type TimerSet } from "./data.ts";

export interface Run extends TimerSet {
  h: string; d: Day;
  /** when it last began (ms), what had gone before that, and whether it stands still now */
  at: number; held: number; paused?: true;
  /** minutes already timed that day when it began (a countdown goes on from there) */
  had?: number;
}
const S = 1000;
export const gone = (x: Run, now: number): number => Math.max(0, x.held + (x.paused ? 0 : now - x.at));
/** How long the whole of it is (ms); a stopwatch has no end. */
export const whole = (x: TimerSet & { had?: number }): number => (x.mode === "down" ? Math.max(0, (x.min ?? 0) - (x.had ?? 0)) * 60 * S : x.mode === "rounds" ? ((x.rounds ?? 1) * (x.work ?? 40) + ((x.rounds ?? 1) - 1) * (x.rest ?? 0)) * S : Infinity);
export const over = (x: Run, now: number): boolean => gone(x, now) >= whole(x);
/** The moment it ends, while it runs (0: never, or it stands still). */
export const endsAt = (x: Run): number => (x.paused || x.mode === "up" ? 0 : x.at + whole(x) - x.held);
export const pause = (x: Run, now: number): Run => (x.paused ? x : { ...x, held: gone(x, now), at: now, paused: true });
export const resume = (x: Run, now: number): Run => { if (!x.paused) return x; const { paused: _p, ...o } = x; return { ...o, at: now }; };

/** What the face shows: the time, what it is, and how much of the ring is filled. `beat` changes when a round's part does. */
export function face(x: Run, now: number): { secs: number; label: string; part: number; beat: string } {
  const g = Math.min(gone(x, now), whole(x)), had = x.mode === "down" ? x.had ?? 0 : 0;
  if (x.mode === "up") return { secs: Math.floor(g / S), label: "so far", part: (g / S % 60) / 60, beat: "" };
  if (x.mode === "down") { const all = (x.min ?? 0) * 60 * S; return { secs: Math.ceil((whole(x) - g) / S), label: `left of ${x.min ?? 0} minute${x.min === 1 ? "" : "s"}`, part: all ? (g + had * 60 * S) / all : 1, beat: "" }; }
  const work = (x.work ?? 40) * S, rest = (x.rest ?? 0) * S, n = x.rounds ?? 1, i = Math.min(n - 1, Math.floor(g / (work + rest))), inside = g - i * (work + rest), on = inside < work || i === n - 1;   // no rest after the last
  return { secs: Math.max(0, Math.ceil(((on ? work : work + rest) - inside) / S)), label: `${on ? "Work" : "Rest"}, round ${i + 1} of ${n}`, part: whole(x) ? g / whole(x) : 1, beat: `${i}${on ? "w" : "r"}` };
}
export const clock = (secs: number): string => { const h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60, s = String(secs % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`; };

/** Is its amount in minutes: the timer counts straight into it. */
export const inMinutes = (h: Habit): boolean => h.kind === "amount" && /^min(ute)?s?\.?$/i.test(h.unit ?? "");
export const canTime = (h: Habit): boolean => h.kind !== "avoid" && !h.slots?.length && (h.kind !== "amount" || inMinutes(h));
/** Minutes timed that day. */
export const timedOn = (r: Reader, h: Habit, d: Day): number => { const l = r.get<Log>(LOG, logId(h.id, d)); return l && !l.deleted ? (inMinutes(h) ? l.v : l.m ?? 0) : 0; };
/** What stopping it saves: the minutes, and the tick when it ran to its end (a stopwatch: whenever it's stopped; a checklist is
 *  never ticked by a clock). Under half a minute saves nothing, unless it ran to its end. */
export function saveRun(r: Reader, h: Habit, x: Run, now: number): { c: string; id: string; r: Log | null }[] {
  const end = over(x, now), mins = Math.round(Math.min(gone(x, now), whole(x)) / (60 * S)) || (end ? 1 : 0); if (!mins) return [];
  const l = r.get<Log>(LOG, logId(h.id, x.d)), was = l && !l.deleted ? l : undefined;
  if (inMinutes(h)) return [valueOp(r, h, x.d, (was?.v ?? 0) + mins)];
  const done = end || x.mode === "up", v = h.kind === "steps" ? was?.v ?? 0 : done ? Math.max(1, was?.v ?? 0) : was?.v ?? 0, op = valueOp(r, h, x.d, v, h.kind === "steps" ? stepsOn(r, h, x.d) : was?.s);
  return [{ ...op, r: { ...(op.r ?? { id: op.id, h: h.id, d: x.d, v }), m: (was?.m ?? 0) + mins } }];
}
/** The first setting for a habit: its own, or a countdown of its minutes, or 20. */
export const firstSet = (h: Habit, d: Day): TimerSet => h.timer ?? { mode: "down", min: inMinutes(h) ? ruleOn(h, d).target ?? 20 : 20, work: 40, rest: 20, rounds: 8 };
