/**
 * Interest a bank account earns (approved 9 Dec 2026).
 *
 * An account with a rate and how the bank credits it (`credit`) earns interest on each day's closing balance at
 * rate / 365. When `intAuto` is on, the app records it:
 * - daily (Slice): one income entry a day, dated the day it's earned and made once that day is over;
 * - monthly or quarterly (HDFC: Mar, Jun, Sep, Dec): one estimated entry on the period's last day, made the day after,
 *   for the owner to change to what the bank actually paid.
 * Entries start from `intFrom` (the day recording was turned on; what came before the owner enters by hand). Each has a
 * fixed id, so it's made once, on one device; a deleted one is never made again. Days still to come are planned: one
 * plan item a month per account, so month-end, Cash flow and Insights count them.
 */
import { addDays, addM, lastDay, ymOf, type Day, type YM } from "./dates.ts";
import type { MoneyData, Paise } from "./data.ts";
import { accEff, openDateOf, type Account, type BalTxn } from "./accounts.ts";
import { interestSplit, type AtomAcc } from "./atoms.ts";

export type Credit = "daily" | "monthly" | "quarterly";
export interface IntAccount extends Account { rate?: number; credit?: Credit; intAuto?: boolean; intFrom?: Day }
export interface IntTxn extends BalTxn { auto?: string; est?: boolean }

export const CREDIT_LBL: Record<Credit, string> = { daily: "interest daily", monthly: "credited monthly", quarterly: "credited quarterly" };

/** Accounts that earn interest the app counts. */
export function intAccounts(d: MoneyData): IntAccount[] {
  return d.live<IntAccount>("accounts").filter((a) => a.type !== "card" && !a.hidden && (a.rate ?? 0) > 0 && !!a.credit);
}

/** The category the entries go under: Interest (or the first income category with "interest" in its name). */
export function interestCat(d: MoneyData): string | null {
  const cs = d.live<{ id: string; name?: string; kind?: string }>("categories").filter((c) => c.kind === "income");
  return (cs.find((c) => /^interest$/i.test(c.name ?? "")) ?? cs.find((c) => /interest/i.test(c.name ?? "")))?.id ?? null;
}

/** Each day's closing balance from `from` to `to` (carry-overs left out: they net to nothing across the month turn). */
export function closing(d: MoneyData, accId: string, from: Day, to: Day): Map<Day, Paise> {
  const a = d.byId<Account>("accounts", accId);
  const od = a ? openDateOf(a) : null;
  let b = a && (!od || from >= od) ? Number(a.opening) || 0 : 0;
  const ev = new Map<Day, number>();
  if (a && od && od > from && od <= to) ev.set(od, Number(a.opening) || 0);   // the opening balance, from its own day
  for (const t of d.live<BalTxn>("txns")) {
    if (t.paidBy || t.hist || t.type === "carry") continue;
    const e = accEff(accId, t);
    if (!e) continue;
    const day = t.date ?? "";
    if (day < from) b += e; else if (day <= to) ev.set(day, (ev.get(day) ?? 0) + e);
  }
  const out = new Map<Day, Paise>();
  for (let day = from; day <= to; day = addDays(day, 1)) { b += ev.get(day) ?? 0; out.set(day, b); }
  return out;
}

const perDay = (bal: Paise, rate: number): number => Math.max(0, bal) * rate / 36500;
const qEnd = (ym: YM): boolean => ["03", "06", "09", "12"].includes(ym.slice(5));
/** The period a monthly or quarterly credit on the last day of `ym` covers. */
const periodStart = (a: IntAccount, ym: YM): Day => `${a.credit === "quarterly" ? addM(ym, -2) : ym}-01`;
const credits = (a: IntAccount, ym: YM): boolean => a.credit === "monthly" || (a.credit === "quarterly" && qEnd(ym));

/** Entries to make now: every finished day (daily) or finished period (monthly, quarterly) since `intFrom`. */
export function interestToMake(d: MoneyData, ids: Set<string>): IntTxn[] {
  const out: IntTxn[] = [];
  const cat = interestCat(d), today = d.today, yest = addDays(today, -1);
  for (const a of intAccounts(d)) {
    if (!a.intAuto || !a.intFrom || a.intFrom > yest) continue;
    const rate = a.rate!;
    if (a.credit === "daily") {
      const from = a.intFrom < addDays(today, -400) ? addDays(today, -400) : a.intFrom;
      const cl = closing(d, a.id, from, yest);
      let added = 0; // interest made in this pass earns too
      const extra = new Map<string, Paise>(); // …and so does an atom's share of it
      for (let day = from; day <= yest; day = addDays(day, 1)) {
        const id = `int-${a.id}-${day}`;
        if (ids.has(id)) continue;
        const amt = Math.round(perDay((cl.get(day) ?? 0) + added, rate));
        if (amt < 1) continue;
        added += amt;
        // shared out by what each atom held that day (approved 9 Dec 2026); the rest is savings'
        const split = interestSplit(d, a as AtomAcc, day, amt, extra);
        for (const [k, v] of Object.entries(split)) extra.set(k, (extra.get(k) ?? 0) + v);
        out.push({ id, type: "income", accountId: a.id, amount: amt, date: day, categoryId: cat, note: "Interest", auto: "int", ...(Object.keys(split).length ? { split } : {}) } as IntTxn);
      }
      continue;
    }
    for (let ym = ymOf(a.intFrom); lastDay(ym) <= yest; ym = addM(ym, 1)) {
      if (!credits(a, ym)) continue;
      const id = `int-${a.id}-${ym}`;
      if (ids.has(id)) continue;
      const st = periodStart(a, ym), cl = closing(d, a.id, st, lastDay(ym));
      let v = 0; for (const b of cl.values()) v += perDay(b, rate);
      const amt = Math.round(v);
      if (amt < 1) continue;
      const lbl = a.credit === "quarterly" ? `${mon(st)}–${mon(lastDay(ym))}` : mon(st);
      out.push({ id, type: "income", accountId: a.id, amount: amt, date: lastDay(ym), categoryId: cat, note: `Interest · ${lbl} (estimate: change it to what the bank paid)`, auto: "int", est: true } as IntTxn);
    }
  }
  return out;
}
const mon = (day: Day): string => ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(day.slice(5, 7)) - 1]!;

/** What an account is expected to earn in month `ym` that isn't recorded yet (at today's balance from today on). */
export function interestPlanned(d: MoneyData, a: IntAccount, ym: YM): { amount: Paise; day: number } | null {
  return d.memo(`intp:${a.id}:${ym}`, () => planOf(d, a, ym));
}
function planOf(d: MoneyData, a: IntAccount, ym: YM): { amount: Paise; day: number } | null {
  const now = ymOf(d.today), rate = a.rate ?? 0;
  if (ym < now || !a.credit || rate <= 0) return null;
  const today = d.today, end = lastDay(ym);
  const bal = closing(d, a.id, today, today).get(today) ?? 0;
  if (a.credit === "daily") {
    // days from today (today's entry is made tomorrow) to the month's end
    const from = ym === now ? today : `${ym}-01`;
    let n = 0; for (let day = from; day <= end; day = addDays(day, 1)) n++;
    const amt = Math.round(perDay(bal, rate) * n);
    return amt >= 1 ? { amount: amt, day: Number(end.slice(8)) } : null;
  }
  if (!credits(a, ym)) return null;
  const st = periodStart(a, ym);
  let v = 0;
  if (st < today) { const cl = closing(d, a.id, st, addDays(today, -1)); for (const b of cl.values()) v += perDay(b, rate); }
  for (let day = st < today ? today : st; day <= end; day = addDays(day, 1)) v += perDay(bal, rate);
  const amt = Math.round(v);
  return amt >= 1 ? { amount: amt, day: Number(end.slice(8)) } : null;
}

/** Interest recorded in a month and the rate per day now, for the account's card. */
export function interestNow(d: MoneyData, a: IntAccount): { month: Paise; last: Paise; perDay: Paise; plan: { amount: Paise; day: number } | null; next: { amount: Paise; date: Day } | null } {
  const now = ymOf(d.today), prev = addM(now, -1), cat = interestCat(d);
  let month = 0, last = 0;
  for (const t of d.live<IntTxn>("txns")) {
    if (t.accountId !== a.id || t.type !== "income" || !(String(t.id).startsWith(`int-${a.id}-`) || (!!cat && t.categoryId === cat))) continue;
    const m = ymOf(t.date ?? "");
    if (m === now) month += Number(t.amount) || 0; else if (m === prev) last += Number(t.amount) || 0;
  }
  const bal = closing(d, a.id, d.today, d.today).get(d.today) ?? 0;
  let next: { amount: Paise; date: Day } | null = null;
  if (a.credit !== "daily") for (let k = 0; k < 3 && !next; k++) { const ym = addM(now, k), p = interestPlanned(d, a, ym); if (p) next = { amount: p.amount, date: lastDay(ym) }; }
  return { month, last, perDay: Math.round(perDay(bal, a.rate ?? 0)), plan: interestPlanned(d, a, now), next };
}

/** Is this an interest entry the app made every day (folded in Transactions)? */
export const isDailyInt = (t: { id?: string; auto?: string; date?: string }): boolean => t.auto === "int" && /^int-.+-\d{4}-\d{2}-\d{2}$/.test(String(t.id));
