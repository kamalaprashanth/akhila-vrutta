// Habits against a second, separate calculation (24 Dec 2026): thousands of random histories, with every way of repeating, late
// ones, days off, changed rules and stopped habits. This one is written the plain way: a list of days, each with what was
// asked and what was done, counted from the start.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../../app/modules/habits/data.ts";
import type { Habit, Log, Logs, Reader, Repeat, Rule } from "../../app/modules/habits/data.ts";

let s = 1; const R = (): number => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, I = (n: number): number => Math.floor(R() * n), pick = <T>(a: T[]): T => a[I(a.length)]!;
const utc = (d: string): number => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5, iso = (n: number): string => new Date(n * 864e5).toISOString().slice(0, 10);
const wd = (d: string): number => (new Date(utc(d) * 864e5).getUTCDay() + 6) % 7;

/** Does the repeat fall here: by listing the month, or by counting. */
function fall(r: Repeat, d: string): boolean {
  const y = +d.slice(0, 4), m = +d.slice(5, 7), dom = +d.slice(8), len = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (r.k === "month") return r.days.some((x) => x === dom) || (r.last === true && dom === len);
  if (r.k === "nth") { const all = Array.from({ length: len }, (_, i) => i + 1).filter((x) => wd(`${d.slice(0, 8)}${String(x).padStart(2, "0")}`) === r.dow); return (r.n === -1 ? all[all.length - 1] : all[r.n - 1]) === dom; }
  if (r.k === "year") return r.dates.some((x) => { const real = x === "02-29" && new Date(Date.UTC(y, 2, 0)).getUTCDate() === 28 ? "02-28" : x; return real === d.slice(5); });
  let at = utc(r.from); const n = utc(d); if (n < at) return false;
  if (r.k === "every") { while (at < n) at += r.n; return at === n; }
  while (at + r.on + r.off <= n) at += r.on + r.off;
  return n - at < r.on;
}
const rep = (from: string): Repeat => pick<() => Repeat>([
  () => ({ k: "month", days: [1 + I(31), 1 + I(31)], ...(R() < 0.4 ? { last: true as const } : {}) }), () => ({ k: "nth", n: pick([1, 2, 3, 4, -1]), dow: I(7) }),
  () => ({ k: "year", dates: [pick(["02-29", "08-14", "12-31", "01-01"]), `${String(1 + I(12)).padStart(2, "0")}-${String(1 + I(28)).padStart(2, "0")}`] }),
  () => ({ k: "every", n: 2 + I(9), from: iso(utc(from) + I(5)) }), () => ({ k: "cycle", on: 1 + I(6), off: 1 + I(4), from })])();
const rule = (kind: string, from: string): Rule => {
  const r: Rule = {};
  if (kind === "amount") r.target = 1 + I(8); if (kind === "weekly") r.target = 1 + I(6);
  if (kind === "check" || kind === "amount") { const x = R(); if (x < 0.3) { const d = [0, 1, 2, 3, 4, 5, 6].filter(() => R() < 0.5); if (d.length && d.length < 7) r.days = d; } else if (x < 0.75) r.repeat = rep(from); if ((r.days || r.repeat) && R() < 0.5) r.late = true; }
  return r;
};
interface Case { h: Habit; L: Logs; today: string; days: { d: string; on: boolean; off: boolean; ask: boolean; ok: boolean; hit: boolean; late: boolean }[] }
function make(n: number): Case {
  s = n * 7919 + 17; for (let i = 0; i < 5; i++) R();
  const today = iso(utc(pick(["2026-12-24", "2027-03-01", "2028-02-29", "2028-03-01", "2027-01-01", "2026-04-30"])) + I(9)), len = I(140), start = iso(utc(today) - len), kind = pick(["check", "check", "amount", "weekly", "avoid"] as const);
  const h: Habit = { id: "h", name: "x", kind, start, ...rule(kind, start) };
  if (kind === "weekly" && R() < 0.4) { h.per = pick(["month", "year"] as const); h.target = 1 + I(12); }
  if (!h.repeat && !h.days && (kind === "check" || kind === "amount") && R() < 0.2) h.goal = 1 + I(60);
  if (R() < 0.3 && len > 4 && !h.per) { h.past = [{ until: iso(utc(start) + 1 + I(len - 2)), kind, ...rule(kind, start) }]; }
  if (R() < 0.1 && len > 3) h.stopped = iso(utc(today) - I(4)); else if (h.goal && R() < 0.2 && len > 3) h.completed = iso(utc(today) - I(4));
  const m = new Map<string, number>(), offs = new Set<string>(), p = R(), q = R() < 0.4 ? 0.25 : 0;
  for (let i = 0; i <= len + 5; i++) { const d = iso(utc(start) + i); if (R() < q) { offs.add(d); m.set(d, 0); } else if (i <= len && R() < p) m.set(d, kind === "amount" ? 1 + I(9) : 1); }
  if (R() < 0.25) { const at = I(len + 1), n = 5 + I(45); for (let i = at; i < at + n && i <= len + 5; i++) { const d = iso(utc(start) + i); offs.add(d); m.set(d, 0); } }   // a long trip
  const L: Logs = new Map([["h", m]]); L.off = new Map([["h", offs]]);
  const days = Array.from({ length: len + 1 }, (_, i) => {
    const d = iso(utc(start) + i), r: Rule = h.past && d < h.past[0]!.until ? h.past[0]! : h, on = !(h.stopped && d >= h.stopped) && !(h.completed && d > h.completed), v = m.get(d) ?? 0, off = offs.has(d);
    const ask = on && !off && (!!r.goal || kind === "weekly" || kind === "avoid" || (r.repeat ? fall(r.repeat, d) : r.days ? r.days.includes(wd(d)) : true));
    return { d, on, off, ask, hit: v >= 1, ok: kind === "avoid" ? v < 1 : kind === "amount" ? v >= r.target! : v >= 1, late: !!r.late && !r.goal && (!!r.days || !!r.repeat) };
  });
  return { h, L, today, days };
}
/** Each time it was asked for: done, missed, or not over yet. */
function turns({ h, today, days }: Case): { d: string; r: "done" | "missed" | "open" }[] {
  const at = days.map((x, i) => (x.ask ? i : -1)).filter((i) => i >= 0);
  return at.map((i, k) => {
    const x = days[i]!;
    if (!x.late) return { d: x.d, r: x.ok ? "done" : x.d === today && h.kind !== "avoid" ? "open" : "missed" };
    const until = at[k + 1] ?? days.length, span = days.slice(i, until), stop = span.findIndex((y) => !y.on), live = stop < 0 ? span : span.slice(0, stop);
    return { d: x.d, r: live.some((y) => y.ok) ? "done" : at[k + 1] === undefined && stop < 0 ? "open" : "missed" };
  });
}
const N = +(process.env.HB_N ?? 6000), show = (c: Case): string => JSON.stringify({ today: c.today, h: c.h, log: [...c.L.get("h")!], off: [...c.L.off!.get("h")!] });

test(`streaks and best streaks: ${N} random histories, against a second calculation`, () => {
  for (let n = 0; n < N; n++) {
    const c = make(n), { h, L, today } = c; let cur = 0, best = 0;
    if (h.kind === "weekly") {
      const key = (d: string): string => (h.per === "year" ? d.slice(0, 4) : h.per === "month" ? d.slice(0, 7) : iso(utc(d) - wd(d))), ps = [...new Set(c.days.map((x) => key(x.d)))];
      for (const k of ps) {
        const all: string[] = []; for (let i = utc(k.length === 4 ? `${k}-01-01` : k.length === 7 ? `${k}-01` : k); key(iso(i)) === k; i++) all.push(iso(i));
        const end = all[all.length - 1]!, t = (h.past && end < h.past[0]!.until ? h.past[0]! : h).target!, ask = Math.min(t, all.filter((d) => !L.off!.get("h")!.has(d)).length), got = c.days.filter((x) => key(x.d) === k && x.on && x.hit).length;
        if (!ask) continue; if (got >= ask) best = Math.max(best, ++cur); else if (k !== key(today)) cur = 0;
      }
    } else for (const t of turns(c)) { if (t.r === "done") best = Math.max(best, ++cur); else if (t.r === "missed") cur = 0; }
    assert.equal(D.streak(L, h, today), cur, `streak ${n} ${show(c)}`); assert.equal(D.best(L, h, today), best, `best ${n} ${show(c)}`);
  }
});
test("the week's score, the last 30 days, the day's list and the calendar, against the same second calculation", () => {
  for (let n = 0; n < N; n++) {
    const c = make(n), { h, L, today } = c; if (h.kind === "weekly") continue;
    const T = turns(c), over = T.filter((t) => t.r === "done" || (t.r === "missed" && t.d !== today)), pct = (l: typeof T): number | null => (l.length ? Math.round((l.filter((t) => t.r === "done").length / l.length) * 100) : null);
    const ws = iso(utc(today) - wd(today));
    assert.equal(D.weekScore([h], L, today, today), pct(over.filter((t) => t.d >= ws)), `week ${n} ${show(c)}`);
    assert.equal(D.weekScore([h], L, iso(utc(ws) - 3), today), pct(over.filter((t) => t.d >= iso(utc(ws) - 7) && t.d < ws)), `last week ${n} ${show(c)}`);
    assert.equal(D.last30(L, h, today), pct(over.filter((t) => utc(today) - utc(t.d) < 30)), `last30 ${n} ${show(c)}`);
    c.days.forEach((x, i) => {
      // a late one waits from its day until it's done, the next is due, or the habit ends
      let wait = ""; if (x.on && !x.off && !x.ask) for (let k = i - 1; k >= 0 && c.days[k]!.on; k--) { const y = c.days[k]!; if (y.ok && h.kind !== "avoid") break; if (y.ask) { wait = y.late ? y.d : ""; break; } }
      assert.equal(D.lateFrom(L, h, x.d) ?? "", wait, `late ${n} ${x.d} ${show(c)}`); assert.equal(D.onList(L, h, x.d), x.ask || !!wait, `list ${n} ${x.d}`);
      const t = T.find((y) => y.d === x.d), cell = x.on && x.off ? "free" : !x.on ? "off" : !x.ask ? (wait && x.ok ? "done" : "off") : x.ok ? "done" : t!.r === "missed" && x.d !== today ? "missed" : "off";
      assert.equal(D.cellOn(L, h, x.d, today), cell, `cell ${n} ${x.d} ${show(c)}`);
    });
    if (h.goal && !h.past) {
      const done = c.days.filter((x) => x.on && x.ok && !x.off).length, g = D.goalState(L, h, today); assert.equal(g.done, done, `goal ${n} ${show(c)}`); assert.equal(g.left, Math.max(0, h.goal - done));
      if (g.left) { let left = g.left, d = utc(today) - (g.todayDone ? 0 : 1); while (left) { d++; if (!L.off!.get("h")!.has(iso(d))) left--; } assert.equal(g.ends, iso(d), `ends ${n}`); }
    }
  }
});
test("how often, on every day of eight years: month ends, second Saturdays, 29 Feb, every few days", () => {
  s = 5; const rules: Repeat[] = [{ k: "month", days: [31] }, { k: "month", days: [], last: true }, { k: "month", days: [30, 31], last: true }, { k: "year", dates: ["02-29"] }, ...[1, 2, 3, 4, -1].map((n) => ({ k: "nth" as const, n, dow: 5 })), ...Array.from({ length: 25 }, () => rep("2026-01-31"))];
  for (const r of rules) for (let i = 0; i < 2925; i++) { const d = iso(utc("2025-01-01") + i); assert.equal(D.falls(r, d), fall(r, d), `${JSON.stringify(r)} ${d}`); }
  const h = (repeat: Repeat): Habit => ({ id: "h", name: "x", kind: "check", start: "2027-01-01", repeat });
  assert.deepEqual(D.nextDays(h({ k: "month", days: [31] }), "2027-01-01", 3), ["2027-01-31", "2027-03-31", "2027-05-31"]);
  assert.deepEqual(D.nextDays(h({ k: "month", days: [1, 15], last: true }), "2027-02-10", 3), ["2027-02-15", "2027-02-28", "2027-03-01"]);
  assert.deepEqual(D.nextDays(h({ k: "nth", n: 2, dow: 5 }), "2027-01-01", 3), ["2027-01-09", "2027-02-13", "2027-03-13"]);
  assert.deepEqual(D.nextDays(h({ k: "year", dates: ["02-29"] }), "2027-01-01", 2), ["2027-02-28", "2028-02-29"]);
  assert.deepEqual(D.nextDays(h({ k: "cycle", on: 2, off: 1, from: "2027-01-01" }), "2027-01-01", 4), ["2027-01-01", "2027-01-02", "2027-01-04", "2027-01-05"]);
});

test("so many times a week, a month, a year: the score, the last 30 days, the calendar and what's left, against a second calculation", () => {
  for (let n = 0; n < N; n++) {
    const c = make(n), { h, L, today } = c; if (h.kind !== "weekly") continue;
    const offs = L.off!.get("h")!, on = (d: string): boolean => d >= h.start && !(h.stopped && d >= h.stopped), hit = (d: string): boolean => on(d) && (L.get("h")!.get(d) ?? 0) >= 1;
    const period = (d: string): string[] => { const k = (x: string): string => (h.per === "year" ? x.slice(0, 4) : h.per === "month" ? x.slice(0, 7) : iso(utc(x) - wd(x))), out: string[] = []; for (let i = utc(d) - 366; i <= utc(d) + 366; i++) if (k(iso(i)) === k(d)) out.push(iso(i)); return out; };
    const wants = (p: string[]): number => (h.past && p[p.length - 1]! < h.past[0]!.until ? h.past[0]! : h).target!, ask = (p: string[]): number => Math.min(wants(p), p.filter((d) => !offs.has(d)).length);
    for (const any of [today, iso(utc(today) - 7)]) {
      let want: number | null = null;
      if (!h.per) { const p = period(any), gone = p.filter((d) => d <= today), can = gone.filter((d) => on(d) && !offs.has(d)).length, due = Math.min(ask(p), Math.ceil((wants(p) * can) / 7)); if (can && due) want = Math.round((Math.min(due, gone.filter(hit).length) / due) * 100); }
      assert.equal(D.weekScore([h], L, any, today), want, `week ${n} ${any} ${show(c)}`);
    }
    if (h.per === "year") assert.equal(D.last30(L, h, today), null);
    else { const l = Array.from({ length: 30 }, (_, i) => iso(utc(today) - i)).filter((d) => on(d) && !offs.has(d)), due = l.reduce((x, d) => { const p = period(d); return x + wants(p) / p.length; }, 0); assert.equal(D.last30(L, h, today), due ? Math.min(100, Math.round((l.filter(hit).length / due) * 100)) : null, `last30 ${n} ${show(c)}`); }
    const got = period(today).filter((d) => d <= today && hit(d)).length, needs = ask(period(today));
    if (on(today)) assert.equal(D.doneToday(L, h, today), hit(today) || (needs > 0 && got >= needs), `today ${n}`); assert.equal(D.dayShare([h], L, today, today), hit(today) ? 1 : null);
    assert.equal(D.cellOn(L, h, today, today), !on(today) ? "off" : offs.has(today) ? "free" : hit(today) ? "done" : "off");
    for (let i = 0; i < 6; i++) { const d = iso(utc(today) + i), p = period(d), rest = p.filter((x) => x >= d && on(x) && !offs.has(x)).length; assert.equal(D.leftOn([h], L, d, today), on(d) && !offs.has(d) && !hit(d) && ask(p) - p.filter((x) => x <= today && hit(x)).length >= rest ? 1 : 0, `left ${n} ${d} ${show(c)}`); }
  }
});

/* ---------- worked out by hand ---------- */
const T = "2026-12-24"; // a Thursday
const back = (n: number): string => iso(utc(T) - n);
const store = (habits: Habit[], logs: Partial<Log>[]): Reader & { put(o: { c: string; id: string; r: Log | null }[]): void } => {
  const m = new Map(logs.map((l) => [`${l.h}_${l.d}`, { id: `${l.h}_${l.d}`, v: 0, ...l } as Log]));
  return { all: ((c: string) => (c === "habits" ? habits : c === "habitLog" ? [...m.values()] : [])) as Reader["all"], get: ((c: string, id: string) => (c === "habitLog" ? m.get(id) : habits.find((h) => h.id === id))) as Reader["get"], put: (o) => o.forEach((x) => (x.r ? m.set(x.id, x.r) : m.delete(x.id))) };
};
const days = (h: string, n: number, v = 1): Partial<Log>[] => Array.from({ length: n }, (_, i) => ({ h, d: back(i), v }));

test("changing a habit from today keeps the days behind it; for all days checks them again", () => {
  const water: Habit = { id: "w", name: "Water", kind: "amount", target: 8, start: back(29) }, L = D.logsOf(store([water], days("w", 30, 8))), ten = { ...water, target: 10 };
  assert.equal(D.streak(L, water, T), 30);
  const a = D.fromToday(water, ten, T); assert.equal(D.streak(L, a, T), 29, "today needs 10 now, the 29 before stay"); assert.equal(D.best(L, a, T), 29); assert.equal(D.doneOn(L, a, T), false);
  assert.equal(D.streak(L, D.forAllDays(ten), T), 0);
  const again = D.fromToday(a, { ...a, target: 12 }, T); assert.deepEqual(again.past, a.past, "changed twice in a day: one step"); assert.equal(D.streak(L, again, T), 29);
  const later = D.fromToday(again, { ...again, target: 5 }, "2026-12-30"); assert.deepEqual(later.past?.map((p) => [p.until, p.target]), [[T, 8], ["2026-12-30", 12]]);
  assert.equal(D.fromToday({ ...water, start: T }, { ...ten, start: T }, T).past, undefined, "started today: nothing behind it");
  assert.equal(D.fromToday(water, { ...water, name: "Drink" }, T).past, undefined, "a new name isn't a new rule");
  assert.equal(D.sameRule({ goal: 40 }, { goal: 60 }), true); assert.equal(D.sameRule({ goal: 40 }, {}), false);
  const gym: Habit = { id: "g", name: "Gym", kind: "check", days: [0, 1, 2, 3, 4], start: back(59) }, G = D.logsOf(store([gym], days("g", 60).filter((l) => wd(l.d!) < 5))), every: Habit = { ...gym }; delete every.days;
  assert.equal(D.streak(G, gym, T), 44); assert.equal(D.streak(G, D.fromToday(gym, every, T), T), 44); assert.equal(D.streak(G, D.forAllDays(every), T), 4);
});
test("days off: a trip for all habits, over their own days, leaving done days and tablets alone; back early", () => {
  const yoga: Habit = { id: "y", name: "Yoga", kind: "check", start: back(20) }, gym: Habit = { id: "g", name: "Gym", kind: "check", days: [0, 4], start: back(20) }, pill: Habit = { id: "p", name: "P", kind: "amount", target: 2, slots: ["a", "b"], start: back(20) }, old: Habit = { id: "o", name: "Old", kind: "check", start: back(20), stopped: back(5) };
  const r = store([yoga, gym, pill, old], [...days("y", 13).slice(1), { h: "g", d: "2026-12-25", v: 1 }]), L0 = D.logsOf(r); assert.equal(D.streak(L0, yoga, T), 12);
  const ops = D.dayOps(r, yoga, T, { as: "off", why: "Travel", until: "2026-12-28", all: true, note: " Coorg " });
  assert.deepEqual(ops.map((o) => o.id), ["y_2026-12-24", "y_2026-12-25", "y_2026-12-26", "y_2026-12-27", "y_2026-12-28", "g_2026-12-28"], "Gym's Friday was done and stays; its other days aren't its own");
  assert.deepEqual(ops[0]!.r, { id: "y_2026-12-24", h: "y", d: T, v: 0, off: "Travel", note: "Coorg" }); assert.equal(ops[1]!.r!.note, undefined);
  r.put(ops); const L = D.logsOf(r); assert.equal(D.streak(L, yoga, T), 12, "kept"); assert.equal(D.offTill(L, yoga, T), "2026-12-28"); assert.equal(D.todayCount([yoga, pill], L, T).due, 1); assert.equal(D.leftOn([yoga], L, "2026-12-26", T), 0); assert.equal(D.leftOn([yoga], L, "2026-12-29", T), 1);
  r.put(D.dayOps(r, yoga, "2026-12-26", { as: "done", endAfter: true, all: true })); const E = D.logsOf(r);
  assert.deepEqual([...E.off!.get("y")!], ["2026-12-24", "2026-12-25"]); assert.equal(E.off!.get("g")?.size ?? 0, 0); assert.equal(D.streak(E, yoga, "2026-12-26"), 13);
  assert.equal(D.dayOps(r, yoga, T, { as: "off", until: "2028-01-01" }).length, D.OFF_MAX, "never without end: 90 days on, less the one already done");
});
test("notes stay when a tick is taken off, and nothing is written for nothing", () => {
  const h: Habit = { id: "y", name: "Yoga", kind: "check", start: back(9) }, r = store([h], [{ h: "y", d: T, v: 1, note: "Lake road" }]);
  assert.deepEqual(D.valueOp(r, h, T, 0).r, { id: `y_${T}`, h: "y", d: T, v: 0, note: "Lake road" }); assert.equal(D.valueOp(r, h, back(1), 0).r, null);
  assert.deepEqual(D.dayOps(r, h, back(1), { as: "not" }), []); assert.deepEqual(D.dayOps(r, h, T, { as: "not", note: "" })[0]!.r, null);
  assert.deepEqual(D.notesOf(r, h).map((n) => n.note), ["Lake road"]); r.put([D.valueOp(r, h, T, 0)]); assert.equal(D.doneOn(D.logsOf(r), h, T), false, "a note alone isn't a tick");
});
test("what a rule is called", () => {
  const l = (x: Partial<Habit>): string => D.daysLabel({ id: "h", name: "x", kind: "check", start: T, ...x });
  assert.equal(l({ repeat: { k: "month", days: [15, 1, 22, 3, 11], last: true } }), "1st, 3rd, 11th, 15th, 22nd, last day of the month"); assert.equal(l({ repeat: { k: "nth", n: 2, dow: 5 } }), "second Saturday of the month"); assert.equal(l({ repeat: { k: "nth", n: -1, dow: 0 } }), "last Monday of the month");
  assert.equal(l({ repeat: { k: "year", dates: ["08-14", "01-26"] } }), "26 Jan, 14 Aug every year"); assert.equal(l({ repeat: { k: "every", n: 3, from: T } }), "every 3 days"); assert.equal(l({ repeat: { k: "cycle", on: 5, off: 2, from: T } }), "5 on, 2 off"); assert.equal(l({ kind: "weekly", target: 4, per: "month" }), "4× a month");
});
test("a day's sheet: what each choice writes, and nothing it shouldn't", () => {
  const w: Habit = { id: "w", name: "Water", kind: "amount", target: 8, start: back(20) }, y: Habit = { id: "y", name: "Yoga", kind: "check", start: back(20) }, at = (n: number): string => iso(utc(T) + n);
  const r = store([w, y], [{ h: "w", d: at(1), off: "Rest day", note: "Fever" }, { h: "y", d: T, off: "Travel", note: "Bus" }, { h: "y", d: at(1), off: "Travel" }, { h: "y", d: at(3), off: "Festival" }, { h: "y", d: back(3), v: 1, deleted: true } as Partial<Log>]);
  assert.equal(D.dayOps(r, w, T, { as: "done", v: 6 })[0]!.r!.v, 6); assert.equal(D.dayOps(r, w, T, { as: "done" })[0]!.r!.v, 1);
  assert.deepEqual(D.dayOps(r, w, T, { as: "off", until: T }).map((o) => [o.id, o.r!.off]), [[`w_${T}`, "Day off"]]); assert.equal(D.dayOps(r, w, T, { as: "off", until: back(2) }).length, 1);
  assert.deepEqual(D.dayOps(r, w, T, { as: "off", why: "Rest day", until: at(1) }).map((o) => o.r!.note), [undefined, "Fever"], "a note already on a day of the trip stays");
  assert.equal(D.logOn(r, y, back(3)), undefined, "a deleted record is nothing"); assert.deepEqual(D.dayOps(r, y, back(3), { as: "not" }), []);
  assert.deepEqual(D.dayOps(r, w, T, { as: "done", v: 8, endAfter: true, all: true }).map((o) => [o.id, o.r?.off ?? "", o.r?.note ?? ""]), [[`w_${T}`, "", ""], [`w_${at(1)}`, "", "Fever"], [`y_${T}`, "", "Bus"], [`y_${at(1)}`, "", ""]], "back early: today and the days off that follow, notes kept; one after a gap is another day off");
  assert.deepEqual(D.dayOps(r, w, T, { as: "done", v: 8 }).map((o) => o.id), [`w_${T}`]);
  const far: Habit = { ...y, id: "f" }, long = store([far], Array.from({ length: 120 }, (_, i) => ({ h: "f", d: at(i), off: "Travel" }))); assert.equal(D.offTill(D.logsOf(long), far, T), at(D.OFF_MAX)); assert.equal(D.dayOps(long, far, T, { as: "not", endAfter: true }).length, D.OFF_MAX + 1);
  const two = store([w, y], [{ h: "y", d: back(2), v: 1, note: "a" }, { h: "y", d: T, v: 1, note: "b" }, { h: "w", d: T, v: 1, note: "c" }, { h: "y", d: back(1), v: 1 }]); assert.deepEqual(D.notesOf(two, y).map((n) => n.note), ["b", "a"]);
});
test("times from Records, the order of the list, the day strip and the nudge's minute", () => {
  const p: Habit = { id: "p", name: "P", kind: "amount", target: 3, slots: ["a", "b", "c"], start: back(9) }, r = store([p], [{ h: "p", d: T, v: 2, s: ["c", "gone"] }, { h: "p", d: back(1), v: 2 }, { h: "p", d: back(2), v: 0 }]);
  assert.deepEqual(D.slotsOn(r, p, T), ["c"]); assert.deepEqual(D.slotsOn(r, p, back(1)), ["a", "b"]); assert.deepEqual(D.slotsOn(r, p, back(2)), []); assert.deepEqual(D.slotsOn(r, p, back(3)), []);
  const k = (id: string, x: Partial<Habit>): Habit => ({ id, name: id, kind: "check", start: back(5), ...x });
  assert.deepEqual(D.habitsOf(store([k("e", { order: 2 }), k("d", { start: back(3) }), k("c", {}), k("b", {}), k("a", { order: 1 }), k("z", { order: -1 })], [])).map((h) => h.id), ["z", "b", "c", "d", "a", "e"]);
  const walk = k("w", {}), read = k("r", {}), yoga = k("y", { kind: "weekly", target: 3 }), gone = k("g", { kind: "weekly", target: 3, stopped: back(2) }), L = D.logsOf(store([], [{ h: "w", d: T, v: 1 }, { h: "y", d: T, v: 1 }, { h: "g", d: T, v: 1 }]));
  assert.equal(D.dayShare([walk, read, yoga, gone], L, T, T), 2 / 3); assert.equal(D.dayShare([read, yoga], D.logsOf(store([], [])), T, T), 0); assert.deepEqual(D.todayCount([walk, read, yoga, gone], L, T), { done: 2, due: 3 });
  const at = (h: number, m: number, sec = 0): number => D.habitNotes(store([read], []), new Date(2026, 11, 24, h, m, sec))[0]!.at.getDate(); assert.equal(at(20, 59, 59), 24); assert.equal(at(21, 0), 25, "exactly at the time: tomorrow's");
  const l = (days: number[]): string => D.daysLabel(k("x", { days })); assert.equal(l([0, 1, 2, 3, 4]), "weekdays"); assert.equal(l([5, 6]), "weekends"); assert.equal(l([4, 5]), "Fri, Sat"); assert.equal(l([6, 0]), "Mon, Sun"); assert.equal(l([0, 1, 2, 3, 5]), "Mon, Tue, Wed, Thu, Sat"); assert.equal(l([0, 1]), "Mon, Tue"); assert.equal(l([0, 5, 6]), "Mon, Sat, Sun"); assert.equal(l([]), "every day"); assert.equal(l([0, 1, 2, 3, 4, 5, 6]), "every day");
});
test("small print: day names, deleted records, a period starting today", () => {
  assert.equal(D.dayLabel("2026-01-05", T), "5 Jan"); assert.equal(D.dayLabel("2027-12-31", T), "31 Dec 2027");
  const p: Habit = { id: "p", name: "P", kind: "amount", target: 2, slots: ["a", "b"], start: back(9) }, gone = store([p], [{ h: "p", d: T, v: 1, s: ["a"], deleted: true } as Partial<Log>, { h: "p", d: back(1), v: 2, note: "x" }]);
  assert.deepEqual(D.slotsOn(gone, p, T), []); assert.deepEqual(D.valueOp(gone, p, back(1), 1, ["a"]).r, { id: `p_${back(1)}`, h: "p", d: back(1), v: 1, s: ["a"], note: "x" }); assert.equal(D.valueOp(gone, p, back(1), -1).r!.v, 0);
  const w: Habit = { id: "w", name: "W", kind: "weekly", target: 1, start: "2026-12-14" }, L = D.logsOf(store([w], [{ h: "w", d: "2026-12-15", v: 1 }, { h: "w", d: "2026-12-21", v: 1 }])); assert.equal(D.best(L, w, "2026-12-21"), 2, "done on a Monday, this week counts at once");
  assert.equal(D.doneOn(D.logsOf(store([], [{ h: "k", d: back(2), v: 1 }])), { id: "k", name: "k", kind: "amount", target: 8, start: back(5), past: [{ until: T, kind: "check" }] }, back(2)), true, "a day judged as the kind it was");
});
