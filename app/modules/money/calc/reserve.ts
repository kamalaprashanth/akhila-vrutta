/**
 * The big-bills reserve, the emergency fund, and "ready for every payment" (each account's balance day by day).
 * Same rules as KP Money Planner, in paise.
 */
import { atomBals, atomsTotal, emergencyAtom, type AtomAcc } from "./atoms.ts";
import { addDays, addM, dayDiff, dayIn, diffM, lastDay, ymOf, type Day, type YM } from "./dates.ts";
import { num, type Loan, type MoneyData, type Paise, type Rec, type Txn } from "./data.ts";
import { balances, countsAcc, dueOf, stmtFor, type Account } from "./accounts.ts";
import { kindOf } from "./loans.ts";
import { amountIn, cardBills, FREQ, paidMap, planned, type PlanItem, type Recurring } from "./plan.ts";
import { forecast, mainAcc, type ForecastRow } from "./forecast.ts";
import { parkAcc, parkHeld, potMoves, propFundHeld, propFundNeed, propList, propPlanDue, reserveAcc, type PotMove, type Property } from "./properties.ts";
export { parkAcc, parkHeld, potMoves, type PotMove, type MovePart } from "./properties.ts";
import { emBase, emMonths } from "./insights.ts";

interface PotTxn extends Txn { pot?: string; toAccountId?: string }

/** This week's payment Tuesday (today if it's a Tuesday). */
export function payTue(d: MoneyData): Day {
  const g = new Date(`${d.today}T00:00`).getDay();
  return addDays(d.today, (2 - g + 7) % 7);
}

/** Paid for you: an auto-debited EMI, a regular item marked auto, or one charged to a card. */
export function isAutoItem(d: MoneyData, it: PlanItem): boolean {
  if (it.src === "l") { const l = d.byId<Loan & { manualEmi?: boolean }>("loans", it.id); return !!l && kindOf(l) !== "hybrid" && l.manualEmi !== true; }
  if (it.src === "r") {
    const r = d.byId<Recurring & { auto?: boolean }>("recurring", it.id);
    if (!r) return false;
    if (r.auto) return true;
    const a = r.accountId ? d.byId<Account>("accounts", r.accountId) : undefined;
    return !!(a && a.type === "card");
  }
  return false;
}
/** A big bill: a regular expense that comes round every 2 months or less often. */
export const isBigItem = (d: MoneyData, it: { src: string; id: string }): boolean =>
  it.src === "r" && (FREQ[d.byId<Recurring>("recurring", it.id)?.freq ?? ""] || 1) >= 2;
export const itemDate = (it: { day?: number | null }, ym: YM): Day | null => (it.day ? dayIn(Number(ym.slice(0, 4)), Number(ym.slice(5)), it.day) : null);
/** The account a planned item takes money from (or puts it into). */
export function itemAcc(d: MoneyData, it: PlanItem): string {
  if (it.src === "c") { const c = d.byId<Account & { pfx?: Record<string, string> }>("accounts", it.id); return c?.pfx?.[it.key.split("|")[1] ?? ""] || c?.payFrom || mainAcc(d)?.id || ""; }
  return it.accountId || "";
}

export interface Obligation extends Omit<Partial<ForecastRow>, "budget"> {
  key: string; name: string; type: string; amount: Paise; date: Day; ym: YM; anyDay: boolean; auto: boolean; big: boolean; acc: string;
  accountId?: string | null; toAccountId?: string;
  /** true for a budget (its planned amount is what's left of it) */
  budget?: boolean;
}

/** Everything still to pay or receive from the start of this month to `days` ahead, with a date. */
export function obligations(d: MoneyData, days = 60): Obligation[] {
  return d.memo(`obl:${days}`, () => {
    const td = d.today, end = addDays(td, days), now = ymOf(td), out: Obligation[] = [];
    const fc = forecast(d, Math.max(2, diffM(now, ymOf(end)) + 1));
    for (const m of fc.months) for (const r of m.rows) {
      if (r.paid || r.missed || !(r.amount > 50)) continue;
      let date = itemDate(r, m.ym), anyDay = false;
      if (!date) { date = m.ym === now ? lastDay(now) : `${m.ym}-01`; anyDay = true; }
      if (date > end) continue;
      out.push({ ...r, ym: m.ym, date, anyDay, auto: r.src === "b" || isAutoItem(d, r), budget: r.src === "b", big: isBigItem(d, r), acc: itemAcc(d, r) } as Obligation);
    }
    for (const p of propList(d)) for (const x of propPlanDue(d, p)) if (x.date <= end) out.push(x as unknown as Obligation);
    return out.sort((a, b) => a.date.localeCompare(b.date));
  });
}

/* ---------- the reserve ---------- */

export interface BigBill { r: Recurring; step: number; next: YM; left: number; amt: Paise; months: number; have?: Paise; ask?: Paise;
  /** a month from next month on, from what's held now (21 Dec 2026: money moved in this month counts) */
  askNext?: Paise }

/** Big bills still to come, with when each is next due. */
export function bigBills(d: MoneyData): BigBill[] {
  const now = ymOf(d.today), paid = paidMap(d);
  return d.live<Recurring>("recurring").filter((r) => !r.budget && r.type === "expense" && (FREQ[r.freq ?? ""] || 1) >= 2 && (!r.end || r.end >= now)).map((r) => {
    const step = FREQ[r.freq ?? ""]!;
    let next = r.start >= now ? r.start : addM(r.start, Math.ceil(diffM(r.start, now) / step) * step);
    if (next === now && paid.has(`r:${r.id}|${now}`)) next = addM(next, step);
    const left = Math.max(0, diffM(now, next));
    // Months you can still put money aside: this month up to the month before it's due (at least 1).
    return { r, step, next, left, amt: amountIn(r as never, next), months: Math.max(1, left) };
  }).sort((a, b) => a.next.localeCompare(b.next));
}

/** Move money's place for the big-bills reserve inside its account (21 Dec 2026); "" is savings' free money. */
export const BB = "bb";
/** Money in the reserve pot: what was set aside into it, less big bills paid from it. */
export function reserveHeld(d: MoneyData, before?: Day): Paise {
  return d.memo(`rheld:${before ?? ""}`, () => {
    const a = reserveAcc(d);
    if (!a) return 0;
    const inTime = (dt: unknown): boolean => !before || String(dt ?? "") < before;
    let h = num(a.reserveStart);
    // moves inside the account to and from big bills (approved mockup, 21 Dec 2026): Move money's "Big bills" place
    for (const m of (a as { atomMoves?: { date: string; from: string; to: string; amt: unknown }[] }).atomMoves ?? []) { if (!inTime(m.date)) continue; if (m.to === BB) h += num(m.amt); if (m.from === BB) h -= num(m.amt); }
    for (const t of d.live<PotTxn>("txns")) if (t.pot === "reserve" && t.type === "expense" && inTime(t.date)) h -= num(t.amount);
    for (const m of potMoves(d)) {
      if (m.pot !== "reserve" || !inTime(m.date)) continue;
      if (m.to === a.id) h += m.amt;
      if (m.from === a.id) h -= m.amt;
    }
    return h;
  });
}

export interface PropFund { p: Property; need: number; have: Paise; by: YM; monthly: number; done: boolean }
export interface ReserveState {
  B: BigBill[]; a: ReturnType<typeof reserveAcc>; held: Paise; target: Paise; monthly: Paise; thisIn: Paise; behind: number;
  /** what to put aside next month, from what's held now */
  nextMonth: Paise;
  setAside: Paise; setAsideFull: Paise; capped: boolean; spareFrom: Account | null; doneThis: boolean;
  avg: number; emSuggest: Paise; emTarget: Paise; emergency: Paise; bal: Paise; funds: PropFund[];
  /** savings' free money (not reserve, funds, parked or atoms) and what's in atoms (9 Dec 2026) */
  free?: Paise; inAtoms?: Paise;
  /** money parked in the account for this month's bills (approved 7 Dec 2026): not reserve, not emergency */
  parked: Paise;
}

/** Where the reserve stands: this month's set-aside, the emergency fund, property funds. */
export function reserveState(d: MoneyData): ReserveState {
  return d.memo("rstate", () => {
    const B = bigBills(d), a = reserveAcc(d), held = reserveHeld(d), now = ymOf(d.today), target = B.reduce((s, x) => s + x.amt, 0);
    // What went into the reserve this month (the set-aside and extra money alike).
    const thisIn = a ? potMoves(d).filter((m) => m.pot === "reserve" && m.to === a.id && ymOf(m.date) === now).reduce((x, m) => x + m.amt, 0)
      + Math.max(0, ((a as { atomMoves?: { date: string; from: string; to: string; amt: unknown }[] }).atomMoves ?? []).filter((m) => ymOf(m.date) === now).reduce((x, m) => x + (m.to === BB ? num(m.amt) : m.from === BB ? -num(m.amt) : 0), 0)) : 0;
    // This month's ask comes from what the reserve held when the month began, shared out to the soonest bills first;
    // what each still needs is spread over its months left.
    // a shortfall left from before this month (a bill paid for more than the reserve held, 21 Dec 2026: refill it
    // over the months ahead) goes on the soonest bill's ask; within the month, bills paid ahead from the reserve are
    // netted by the month's own transfer (`back`), so only what the month began with counts
    // bills charged to a card "from the reserve" are netted by the month's transfer (`back`), so they aren't a gap
    const cardIds = new Set(d.live<Account>("accounts").filter((x) => x.type === "card").map((x) => x.id));
    const onCards = d.live<PotTxn>("txns").filter((t) => t.pot === "reserve" && t.type === "expense" && String(t.date ?? "") < `${now}-01` && cardIds.has(String(t.accountId ?? ""))).reduce((x, t) => x + num(t.amount), 0);
    const gap = Math.max(0, -(reserveHeld(d, `${now}-01`) + onCards));
    let pool = Math.max(0, held - thisIn) - gap, pool2 = Math.max(0, held);
    for (const x of B) {
      x.have = Math.min(x.amt, pool2); pool2 -= x.have;
      const st = Math.min(x.amt, pool); pool -= st;
      x.ask = Math.ceil(Math.max(0, x.amt - st) / x.months / 100) * 100; // whole rupees, rounded up
    }
    const monthly = B.reduce((s, x) => s + (x.ask ?? 0), 0);
    // from next month: what the month began with, plus this month's set-aside taken as done (or what actually went in,
    // when that's more — a move like KP's), spread over the months left after this one. Nothing moved and the ask
    // put aside → next month asks the same again (22 Dec 2026).
    // Worked out as next month would see it: bills due this month are paid from the reserve and come round again
    // (their next one, a full cycle away); the rest have a month fewer to go.
    let poolN = Math.max(0, held - thisIn) - gap + Math.max(monthly, thisIn) - B.filter((x) => x.left === 0).reduce((s, x) => s + x.amt, 0);
    const nextView = B.map((x) => x.left === 0 ? { x, due: addM(x.next, x.step), months: Math.max(1, x.step - 1) } : { x, due: x.next, months: Math.max(1, x.left - 1) })
      .sort((p, q) => p.due.localeCompare(q.due));
    for (const v of nextView) {
      const st = Math.max(0, Math.min(v.x.amt, poolN)); poolN -= st;
      v.x.askNext = Math.ceil(Math.max(0, v.x.amt - st) / v.months / 100) * 100;
    }
    const nextMonth = B.reduce((s, x) => s + (x.askNext ?? 0), 0);
    const setAsideFull = Math.max(0, Math.ceil((monthly - thisIn) / 100) * 100), doneThis = setAsideFull <= 50, behind = 0;
    // Only ask for what the main account can spare this month: its lowest point to month-end above its minimum.
    const m = mainAcc(d), src = a && m && m.id !== a.id ? m : null;
    let spare = Infinity;
    if (src && setAsideFull > 50) {
      const td = d.today, end = lastDay(now), ev: [Day, number][] = [];
      for (const o of obligations(d, Math.max(1, dayDiff(td, end) + 1))) {
        const day = o.date < td ? td : o.date;
        if (day > end) continue;
        if (o.type === "income") { if (o.acc === src.id) ev.push([day, num(o.amount)]); continue; }
        if (o.type === "transfer") { if (o.accountId === src.id) ev.push([day, -o.amount]); if (o.toAccountId === src.id) ev.push([day, num(o.amount)]); continue; }
        if (o.acc === src.id) ev.push([day, -o.amount]);
      }
      ev.sort((x, y) => x[0].localeCompare(y[0]) || x[1] - y[1]);
      let b = balances(d).get(src.id) ?? 0, low = b;
      for (const [, v] of ev) { b += v; if (b < low) low = b; }
      spare = Math.max(0, Math.floor((low - num((src as Account & { minBal?: Paise }).minBal)) / 100) * 100);
    }
    const setAside = Math.min(setAsideFull, spare), capped = setAside < setAsideFull - 50;
    const avg = emBase(d);
    const emSuggest = Math.round((avg * emMonths(d)) / 100000) * 100000; // nearest ₹1,000
    const emTarget = a && num(a.emTarget) > 0 ? num(a.emTarget) : emSuggest;
    const bal = a ? balances(d).get(a.id) ?? 0 : 0;
    const funds: PropFund[] = propList(d).filter((p) => p.fund && p.fund.by).map((p) => {
      const need = propFundNeed(d, p), have = propFundHeld(d, p), months = Math.max(1, diffM(now, p.fund!.by!));
      const monthlyP = Math.ceil(Math.max(0, need - have) / months / 100) * 100;
      const done = potMoves(d).some((m) => m.pot === `prop:${p.id}` && ymOf(m.date) === now);
      return { p, need, have, by: p.fund!.by!, monthly: monthlyP, done };
    });
    // atoms (approved 9 Dec 2026): savings' free money is what isn't reserve, a property fund, parked or in an atom;
    // with an atom called Emergency, that atom is the emergency fund
    const parked = parkHeld(d), inAtoms = atomsTotal(d, a as AtomAcc), free = bal - held - funds.reduce((s, f) => s + f.have, 0) - parked - inAtoms;
    const ea = emergencyAtom(a as AtomAcc), emergency = ea ? atomBals(d, a as AtomAcc).get(ea.id) ?? 0 : free;
    return { B, a, held, target, monthly, nextMonth, thisIn, behind, setAside, setAsideFull, capped, spareFrom: src, doneThis, avg, emSuggest, emTarget, emergency, bal, funds, parked, free, inAtoms };
  });
}

/* ---------- the reserve in month figures (option B) ---------- */

export const resvOn = (d: MoneyData): boolean => !!reserveAcc(d);
/** A big bill paid from the reserve: already counted as set-aside, so not again as spending. */
export const resvPaid = (d: MoneyData, t: PotTxn): boolean => t.type === "expense" && t.pot === "reserve" && resvOn(d);
/**
 * Big bills paid with savings moved into Big bills (owner's decision, 23 Dec 2026): that money was never set aside from a
 * month, so the bill counts as spending when it's paid, up to what was moved. The rest was set aside month by month.
 * By transaction id for bills paid, by plan key for ones to come.
 */
export function fromSavings(d: MoneyData): Map<string, Paise> {
  return d.memo("fromSav", () => {
    const out = new Map<string, Paise>(), a = reserveAcc(d) as { atomMoves?: { date: string; from: string; to: string; amt: unknown }[] } | null;
    if (!a) return out;
    const ev: [string, number, Paise, string][] = [];
    for (const m of a.atomMoves ?? []) { if (m.to === BB) ev.push([m.date, 0, num(m.amt), ""]); if (m.from === BB) ev.push([m.date, 0, -num(m.amt), ""]); }
    if (!ev.length) return out;
    for (const t of d.live<PotTxn>("txns")) if (resvPaid(d, t)) ev.push([t.date ?? "", 1, num(t.amount), t.id]);
    ev.sort((x, y) => x[0].localeCompare(y[0]) || x[1] - y[1]);
    let pool = 0;
    for (const [, kind, v, id] of ev) { if (!kind) pool = Math.max(0, pool + v); else { const n = Math.min(pool, Math.max(0, v)); pool -= n; if (n) out.set(id, n); } }
    const now = ymOf(d.today), paid = paidMap(d);
    for (let i = 0; i < 37 && pool > 0; i++) for (const it of planned(d, addM(now, i))) {
      if (paid.has(it.key) || !resvPlanned(d, it) || d.byId<Account>("accounts", it.accountId ?? "")?.type === "card") continue;
      const n = Math.min(pool, num(it.amount)); pool -= n; if (n) out.set(it.key, n);
    }
    return out;
  });
}
export const resvPlanned = (d: MoneyData, it: PlanItem): boolean => it.type === "expense" && resvOn(d) && isBigItem(d, it);

/** What's set aside for big bills in a month: actual for past months, this month's ask now, the plan later. */
export function setAsideOf(d: MoneyData, ym: YM): Paise {
  const a = reserveAcc(d);
  if (!a) return 0;
  const now = ymOf(d.today);
  const got = potMoves(d).filter((m) => m.pot === "reserve" && m.to === a.id && ymOf(m.date) === ym).reduce((x, m) => x + m.amt, 0);
  if (ym < now) return got;
  const st = reserveState(d);
  // later months: what Plan asks from next month (from what the reserve holds now), the same figure Plan shows (22 Dec 2026)
  return ym === now ? got + st.setAside : st.nextMonth;
}

/* ---------- ready for every payment ---------- */

/** `n`, `out`, `big`: what goes out of the account that day (how many, how much, the biggest), for the warning's wording. */
export interface Shortfall {
  acc: Account; date: Day; item: Obligation; need: Paise; bal: Paise; from?: Account | null; by?: Day; n: number; out: Paise; big: Obligation;
  /** When it stays short over several payments with nothing coming in (1 Dec 2026: ICICI's two EMIs): `first` is
   *  what's short at the end of the first day, `need` what's short at the lowest point, on `last`; `outs` the payments
   *  from the first day to the lowest point. One day only: `first` = `need`, `last` = `date`. */
  first: Paise; last: Day; outs: Obligation[];
}
export interface Low { acc: Account; low: Paise; lowD: Day; min: Paise }

/**
 * Each account's balance day by day for `days` ahead: every dip below its minimum (and how far it goes before
 * money next comes in), and where to move money from. The reserve account is never offered as a source.
 */
export function readiness(d: MoneyData, days = 45): Shortfall[] & { lows: Low[] } {
  return d.memo(`rdy:${days}`, () => {
    const td = d.today, bal = balances(d), O = obligations(d, days);
    const accs = d.live<Account & { minBal?: Paise }>("accounts").filter((a) => a.type !== "card" && countsAcc(a) && !a.hidden);
    const res = reserveAcc(d), held = res ? reserveHeld(d) : 0, short: Shortfall[] = [], spare = new Map<string, number>(), lows: Low[] = [];
    // each account's balance after each day's payments, for a move that's only needed later (9 Dec 2026)
    const path = new Map<string, { start: number; min: number; steps: [Day, number][] }>();
    for (const a of accs) {
      const ev: [Day, number, Obligation][] = [];
      for (const o of O) {
        const day = o.date < td ? td : o.date; // overdue: assume it still goes out today
        if (o.type === "income") { if (o.acc === a.id) ev.push([day, num(o.amount), o]); continue; }
        if (o.type === "transfer") { if (o.accountId === a.id) ev.push([day, -o.amount, o]); if (o.toAccountId === a.id) ev.push([day, num(o.amount), o]); continue; }
        if (o.acc === a.id) ev.push([day, -o.amount, o]);
      }
      // This month's big-bills set-aside: from the main account into the reserve, by the payment Tuesday.
      if (res) {
        const sa = reserveState(d).setAside, m = mainAcc(d), src = m && m.id !== res.id ? m.id : null;
        if (sa > 50 && src) {
          const day = payTue(d) < td ? td : payTue(d);
          const o = { name: "Big-bills reserve", amount: sa, date: day, type: "transfer", accountId: src, toAccountId: res.id, key: "aside:reserve" } as Obligation;
          if (a.id === src) ev.push([day, -sa, o]);
          if (a.id === res.id) ev.push([day, sa, o]);
        }
      }
      ev.sort((x, y) => x[0].localeCompare(y[0]) || x[1] - y[1]);
      let b = bal.get(a.id) ?? 0, low = b, lowD = td, first: { date: Day; item: Obligation; bal: number } | null = null;
      const min = num(a.minBal);
      let gap = 0, open = false, inShort = false;
      const eps: { date: Day; item: Obligation; bal: number; gap: number; gapD: Day; day1: number; outs: Obligation[] }[] = [];
      let gapD = td, day1 = 0, outs: Obligation[] = [];
      const close = (): void => { if (first) { eps.push({ ...first, gap, gapD, day1, outs: outs.filter((o) => (o as { _d?: Day })._d! <= gapD) }); first = null; } };
      for (const [day, v, o] of ev) {
        b += v;
        if (b < low) { low = b; lowD = day; }
        if (b < min - 50 && !inShort && v < 0) {
          close(); first = { date: day, item: o, bal: b }; gap = b; gapD = day; day1 = b; open = true; inShort = true;
          outs = ev.filter(([dd, vv]) => dd === day && vv < 0).map(([dd, , oo]) => ({ ...oo, _d: dd }) as Obligation);
        } else if (open) {
          if (v > 0) open = false;
          else { if (day === first!.date) day1 = Math.min(day1, b); else outs.push({ ...o, _d: day } as Obligation); if (b < gap) { gap = b; gapD = day; } }
        }
        if (v > 0 && b >= min - 50) inShort = false;
      }
      close();
      { let c = bal.get(a.id) ?? 0; path.set(a.id, { start: c, min, steps: ev.map(([day, v]) => [day, (c += v)] as [Day, number]) }); }
      const protect = a.id === res?.id ? Math.max(0, (bal.get(a.id) ?? 0) - held) : 0;
      // the reserve's account is never a source, except for money parked there for bills (7 Dec 2026)
      spare.set(a.id, a.id === res?.id ? (parkAcc(d) ? Math.max(0, Math.min(parkHeld(d), low - held)) : 0) : Math.max(0, low - min - protect));
      lows.push({ acc: a, low, lowD, min });
      for (const e of eps) {
        const outs = ev.filter(([day, v]) => day === e.date && v < 0), big = outs.reduce((x, y) => (y[1] < x[1] ? y : x), outs[0] ?? [e.date, 0, e.item]);
        const need = Math.ceil((min - e.gap) / 100) * 100, first = Math.min(need, Math.ceil((min - e.day1) / 100) * 100);
        short.push({ acc: a, date: e.date, item: e.item, need, bal: e.bal, n: outs.length, out: -outs.reduce((x, y) => x + y[1], 0), big: big[2], first, last: e.gapD, outs: e.outs });
      }
    }
    const used = new Map<string, number>();
    for (const s of short) {
      // money parked for bills comes back first, before any other account's spare (8 Dec 2026)
      // …and only to the main account, which pays the parked bills: it isn't for another account's EMI (9 Dec 2026)
      const pk = parkAcc(d)?.id, mainId = mainAcc(d)?.id, forMain = s.acc.id === mainId;
      const src = [...spare.entries()].filter(([id, v]) => id !== s.acc.id && v >= s.need && (forMain || id !== pk || id !== res?.id))
        .sort((x, y) => (forMain ? (y[0] === pk ? 1 : 0) - (x[0] === pk ? 1 : 0) : 0) || y[1] - x[1])[0];
      s.from = src ? d.byId<Account>("accounts", src[0]) ?? null : null;
      // what's promised to one account isn't offered to another, whichever way it's found (23 Dec 2026: ₹7,000 to spare
      // was offered as ₹5,000 to each of two accounts)
      if (src) { spare.set(src[0], src[1] - s.need); used.set(src[0], (used.get(src[0]) ?? 0) + s.need); }
      const back = (new Date(`${s.date}T00:00`).getDay() - 2 + 7) % 7, tue = addDays(s.date, -back);
      s.by = tue < td ? td : tue;
      // nothing spare all the way from today: an account that has it from the day the move is due (HDFC after the 1st's
      // salary, for ICICI's EMI on the 10th) is asked instead of "no account has enough spare" (9 Dec 2026)
      if (!src) {
        let best: [string, number] | null = null;
        for (const [id, p] of path) {
          if (id === s.acc.id || id === res?.id) continue;
          let before = p.start, lo = Infinity;
          for (const [day, v] of p.steps) { if (day < s.by) before = v; else lo = Math.min(lo, v); }
          const room = Math.min(before, lo) - p.min - (used.get(id) ?? 0);
          if (room >= s.need && (!best || room > best[1])) best = [id, room];
        }
        if (best) { s.from = d.byId<Account>("accounts", best[0]) ?? null; used.set(best[0], (used.get(best[0]) ?? 0) + s.need); spare.set(best[0], Math.max(0, Math.min(spare.get(best[0]) ?? 0, best[1] - s.need))); }
      }
    }
    const r = short.sort((a, b) => a.date.localeCompare(b.date)) as Shortfall[] & { lows: Low[] };
    r.lows = lows.sort((a, b) => a.low - b.low);
    return r;
  });
}

/**
 * Big bills paid from the reserve, but with a card or another account (approved 27 Nov 2026): the money is still in
 * the reserve's account, so Pay by Tuesday asks to move it back, in the week it's needed: for a card spend, the
 * week its card bill is due (it goes to the main account, which pays the card bill); for another account, the
 * week it was paid (back to that account). Transfers out of the reserve's account marked back: "reserve" settle
 * the oldest first. One line per account it goes to, with the spends grouped by card bill.
 */
export interface BackItem { id: string; name: string; date: Day; amt: Paise }
export interface BackGroup { acc: string; due: Day; amt: Paise; items: BackItem[] }
export interface ReserveBack { from: Account; to: Account; amt: Paise; groups: BackGroup[] }
export function reserveBack(d: MoneyData, until: Day, held: Paise = 0): ReserveBack[] {
  return d.memo(`rback:${until}:${held}`, () => {
    const from = reserveAcc(d);
    if (!from) return [];
    const accs = new Map(d.live<Account>("accounts").map((a) => [a.id, a])), main = mainAcc(d);
    const cats = new Map(d.live<Rec & { name?: string }>("categories").map((c) => [c.id, c.name]));
    // every reserve spend paid elsewhere: where its money goes back to, and when it's needed
    const owed = new Map<string, (BackItem & { acc: string; due: Day; left: Paise })[]>();
    for (const t of d.live<PotTxn & { hist?: boolean; note?: string; categoryId?: string }>("txns")) {
      if (t.type !== "expense" || t.pot !== "reserve" || t.hist || !t.accountId || t.accountId === from.id || num(t.amount) <= 0) continue;
      const a = accs.get(t.accountId);
      if (!a) continue;
      const card = a.type === "card", to = card ? (main && main.id !== from.id ? main : null) : a;
      if (!to) continue;
      // a card whose bill is paid from the reserve's account (parking, 7 Dec 2026): the money is already where it's needed
      if (card && (a as Account & { payFrom?: string }).payFrom === from.id) continue;
      const day = String(t.date ?? d.today), due = card && num(a.stmtDay) ? dueOf(a, stmtFor(a, day)) : day;
      const L = owed.get(to.id) ?? [];
      L.push({ id: t.id, name: String(t.note || (t.categoryId && cats.get(t.categoryId)) || "A big bill"), date: day, amt: num(t.amount), acc: String(a.name ?? ""), due, left: num(t.amount) });
      owed.set(to.id, L);
    }
    // what's been moved back already settles the oldest first
    for (const [toId, L] of owed) {
      // `held`: what this month's set-aside card is netting off, back to the main account (not moved yet, not shown twice)
      let moved = potMoves(d).filter((m) => m.back === "reserve" && m.from === from.id && m.to === toId).reduce((x, m) => x + m.amt, 0) + (main && toId === main.id ? held : 0);
      for (const it of L.sort((x, y) => x.due.localeCompare(y.due) || x.date.localeCompare(y.date))) { const k = Math.min(moved, it.left); it.left -= k; moved -= k; }
    }
    const out: ReserveBack[] = [];
    for (const [toId, L] of owed) {
      const due = L.filter((it) => it.left > 50 && it.due <= until);
      if (!due.length) continue;
      const groups = new Map<string, BackGroup>();
      for (const it of due) {
        const k = `${it.acc}|${it.due}`, g = groups.get(k) ?? { acc: it.acc, due: it.due, amt: 0, items: [] };
        g.amt += it.left; g.items.push({ id: it.id, name: it.name, date: it.date, amt: it.left }); groups.set(k, g);
      }
      const G = [...groups.values()].sort((x, y) => x.due.localeCompare(y.due));
      out.push({ from, to: accs.get(toId)!, amt: G.reduce((x, g) => x + g.amt, 0), groups: G });
    }
    return out;
  });
}

/**
 * The month's set-aside (approved 27 Nov 2026), shown from the 1st until done: the big-bills reserve's share and the
 * property funds, from the main account into the reserve's, in one transfer. Reserve money due back to the main account
 * this month (bills paid by card from the reserve) is netted off the reserve's share; what's left over comes back on its
 * card bill's Tuesday.
 */
/**
 * This month's parking (approved 7 Dec 2026): from the 1st, the card bills due this month and the budgets marked
 * "park" go into the reserve's account with the set-aside, in the same transfer, until each is paid. What's already
 * parked (carried from last month) is taken off.
 */
export interface ParkLine { id: string; key: string; name: string; amt: Paise; due: Day; acc: string; src: "c" | "b" }
export interface ParkPlan {
  /** what's not parked yet this month (all of it before the month's first park) */
  cards: ParkLine[]; budgets: ParkLine[];
  /** parked money already there that isn't tied to a bill (carried over), taken off */
  carry: Paise; bills: Paise; earns: Paise;
  /** "Park ₹X more" (8 Dec 2026): this month was parked before, these were left out or marked later */
  more: { on: Day; amt: Paise } | null;
}
/** This month's bills that can be parked: unpaid card bills and the budgets marked "park" (not skipped, not paid on the 1st). */
function parkLines(d: MoneyData): ParkLine[] {
  const m = mainAcc(d), now = ymOf(d.today), end = lastDay(now);
  const on = (day: number | null | undefined): Day => (day ? dayIn(+now.slice(0, 4), +now.slice(5), day) : end);
  const cards = cardBills(d, now).filter((c) => !c.paidC && num(c.amount) > 50).map((c) => ({ id: c.id, key: c.key, name: c.name, amt: num(c.amount), due: on(c.day), acc: itemAcc(d, c), src: "c" as const }));
  const budgets = planned(d, now).filter((it) => it.src === "b" && num(it.amount) > 50 && d.byId<Recurring & { park?: boolean }>("recurring", it.id)?.park && (it.day ?? 0) !== 1)
    .map((it) => ({ id: it.id, key: it.key, name: it.name, amt: num(it.amount), due: on(it.day), acc: it.accountId || m?.id || "", src: "b" as const }));
  return [...cards, ...budgets];
}
/** This month's parks into the account, and the bills they covered (a park recorded before 8 Dec 2026 has no list: it was the card bills). */
function parkedThisMonth(d: MoneyData, lines: ParkLine[]): { moves: PotMove[]; keys: Set<string> } {
  const a = parkAcc(d), now = ymOf(d.today);
  const moves = a ? potMoves(d).filter((x) => x.park === "bills" && x.to === a.id && ymOf(x.date) === now) : [];
  const keys = new Set<string>();
  for (const x of moves) for (const k of x.keys ?? lines.filter((l) => l.src === "c").map((l) => l.key)) keys.add(k);
  return { moves, keys };
}
/**
 * Parking (approved 7 Dec 2026; "Park more" and unticking 8 Dec): from the 1st, this month's card bills and the budgets
 * marked "park" go into the reserve's account with the set-aside, in one transfer, until each is paid. Anything left
 * out, or marked later, shows again as "Park ₹X more". Parked money not tied to a bill (carried over) is taken off.
 */
export function parkPlan(d: MoneyData): ParkPlan | null {
  return d.memo("parkplan", () => {
    const a = parkAcc(d), m = mainAcc(d), now = ymOf(d.today);
    if (!a || !m || m.id === a.id) return null;
    const lines = parkLines(d), { moves, keys } = parkedThisMonth(d, lines);
    if (a.parkSkip === now) return null;   // "Not this month" (17 Dec 2026: for the first park too, not only what's left)
    const missing = lines.filter((l) => !keys.has(l.key));
    if (moves.length && !missing.length) return null;
    const covered = lines.filter((l) => keys.has(l.key)).reduce((x, l) => x + l.amt, 0);
    const want = missing.reduce((x, l) => x + l.amt, 0), spare = Math.max(0, parkHeld(d) - covered), carry = Math.min(spare, want), bills = want - carry;
    if (moves.length && bills <= 50) return null;
    const earns = parkEarns(d, missing);
    return { cards: missing.filter((l) => l.src === "c"), budgets: missing.filter((l) => l.src === "b"), carry, bills, earns,
      more: moves.length ? { on: moves[moves.length - 1]!.date, amt: moves.reduce((x, y) => x + y.amt, 0) } : null };
  });
}
/** The day parked money for a bill must be back in the account that pays it: the Tuesday on or before the bill
 *  (Pay by Tuesday), not before today. */
export function backBy(due: Day, today: Day): Day {
  const tue = addDays(due, -((new Date(`${due}T00:00`).getDay() - 2 + 7) % 7));
  return tue < today ? today : tue;
}
/** What parked bills earn in the parking account (17 Dec 2026: counted to the Tuesday they come back, not to the
 *  bill's due date, which overstated it). */
export function parkEarns(d: MoneyData, lines: ParkLine[]): Paise {
  const rate = num(parkAcc(d)?.rate);
  return rate > 0 ? Math.round(lines.reduce((x, c) => x + c.amt * Math.max(0, dayDiff(d.today, backBy(c.due, d.today))), 0) * rate / 100 / 365) : 0;
}
/** What this month's unpaid parkable bills come to (for the self-check). */
export const parkNeed = (d: MoneyData): Paise => parkLines(d).reduce((x, l) => x + l.amt, 0);
/** …and those paid from the parking account itself. */
export const parkOwnNeed = (d: MoneyData): Paise => { const a = parkAcc(d); return parkLines(d).filter((l) => l.acc === a?.id).reduce((x, l) => x + l.amt, 0); };
/** Parked money that comes back to the main account for the bills it pays, this month (for its month-end). */
export function parkComingBack(d: MoneyData): Paise {
  const a = parkAcc(d), m = mainAcc(d);
  if (!a || !m || m.id === a.id) return 0;
  // whatever is parked beyond the bills paid from the account itself goes back for the main account's bills, whichever
  // park it came in with (8 Dec 2026: an edited park, or carried money, has no list of bills)
  const lines = parkLines(d), { keys } = parkedThisMonth(d, lines), held = parkHeld(d), sum = (ls: ParkLine[]): Paise => ls.reduce((x, l) => x + l.amt, 0);
  // the account's own bills: those parked, and the rest only as far as spare parked money reaches
  const spare = Math.max(0, held - sum(lines.filter((l) => keys.has(l.key))));
  const own = sum(lines.filter((l) => l.acc === a.id && keys.has(l.key))) + Math.min(spare, sum(lines.filter((l) => l.acc === a.id && !keys.has(l.key))));
  const free = Math.max(0, held - own), forMain = sum(lines.filter((l) => l.acc === m.id));
  return Math.min(free, forMain);
}

/** The parked bills the main account pays this month (for "Parked for 4 card bills", 9 Dec 2026). */
export function parkedMainLines(d: MoneyData): ParkLine[] {
  const a = parkAcc(d), m = mainAcc(d);
  return a && m && m.id !== a.id ? parkLines(d).filter((l) => l.acc === m.id) : [];
}

export interface MonthSetAside {
  ym: YM; from: Account; to: Account;
  share: Paise; capped: boolean; full: Paise; back: ReserveBack | null; netted: Paise; reserve: Paise;
  funds: PropFund[]; total: Paise; rest: Paise;
  /** What the main account can spare this month (its lowest point to month-end, above its minimum), and, when the
   *  set-aside is more than that, how short it would be: already short (`short`), or only after moving it all. */
  spare: Paise; short: Shortfall | null; after: { need: Paise; date: Day } | null;
  /** this month's parking, when the reserve's account takes it (7 Dec 2026); `bills` is in `total` */
  park: ParkPlan | null; bills: Paise;
  /** What the main account can spare for parking now (17 Dec 2026): its lowest point until the first parked bill
   *  must be back, above its minimum; and which bills fit in that, earliest first. */
  room: Paise; fits: Set<string>; firstBack: Day | null;
}
export function monthSetAside(d: MoneyData): MonthSetAside | null {
  return d.memo("msa", () => {
    const rst = reserveState(d), a = rst.a, m = rst.spareFrom;
    if (!a || !m) return null;
    // the full share, always (owner's decision, 1 Dec 2026): when the main account can't spare it all, the card says so
    // instead of asking for less or hiding
    const share = rst.B.length && !rst.doneThis && rst.setAsideFull > 50 ? rst.setAsideFull : 0;
    const funds = rst.funds.filter((f) => !f.done && f.monthly > 50);
    const park = parkPlan(d), bills = park ? park.bills : 0;
    if (!share && !funds.length && !park) return null;
    const back = share ? reserveBack(d, lastDay(ymOf(d.today))).find((b) => b.to.id === m.id) ?? null : null;
    const due = back?.amt ?? 0, netted = Math.min(share, due), reserve = share - netted;
    const total = reserve + funds.reduce((x, f) => x + f.monthly, 0) + bills, end = lastDay(ymOf(d.today));
    // bills paid from the main account come back to it before they're due, so only the rest leaves it for good
    const back2 = park ? Math.min(bills, [...park.cards, ...park.budgets].filter((c) => c.acc === m.id).reduce((x, c) => x + c.amt, 0)) : 0, gone = total - back2;
    const Rd = readiness(d, Math.max(1, dayDiff(d.today, end))), lo = Rd.lows.find((x) => x.acc.id === m.id);
    // readiness already takes the set-aside it can afford (rst.setAside) out of the main account: added back here, or it
    // would count twice (1 Dec 2026: "leaves HDFC ₹2,400 short" when HDFC could afford it all)
    const incl = a.id !== m.id && rst.setAside > 50 ? rst.setAside : 0, low = lo ? lo.low + incl : 0;
    const spare = lo ? Math.max(0, Math.floor((low - lo.min) / 100) * 100) : total;
    const short = Rd.find((x) => x.acc.id === m.id && x.date <= end) ?? null;
    const after = !short && lo && gone > spare + 50 ? { need: Math.ceil((lo.min - (low - gone)) / 100) * 100, date: lo.lowD } : null;
    // parking takes money out of the main account now and brings it back by each bill's Tuesday: it fits only in what
    // the main account has spare until then (17 Dec 2026: it offered to park ₹31,500 from HDFC holding ₹720)
    const lines = park ? [...park.cards, ...park.budgets].sort((x, y) => x.due.localeCompare(y.due)) : [];
    const firstBack = lines.length ? lines.map((l) => backBy(l.due, d.today)).sort()[0]! : null;
    let room = 0;
    const fits = new Set<string>();
    if (firstBack) {
      const Rw = readiness(d, Math.max(1, dayDiff(d.today, firstBack))), lw = Rw.lows.find((x) => x.acc.id === m.id);
      room = lw ? Math.max(0, lw.low + incl - lw.min) : Math.max(0, balances(d).get(m.id) ?? 0);
      let left = room + (park?.carry ?? 0);
      for (const l of lines) if (l.amt <= left) { fits.add(l.key); left -= l.amt; }
    }
    return { ym: ymOf(d.today), from: m, to: a as Account, share, capped: false, full: rst.setAsideFull, back, netted, reserve,
      funds, total, rest: due - netted, spare, short, after, park, bills, room, fits, firstBack };
  });
}
