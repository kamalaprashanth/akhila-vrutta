/**
 * The main account, month-end carry-overs and the cash-flow forecast. Same rules as KP Money Planner, in paise.
 */
import { addM, lastDay, ymOf, type YM } from "./dates.ts";
import { num, type MoneyData, type Paise } from "./data.ts";
import { accEff, balances, countsAcc, forYmOf, isHist, monthNet, type Account, type BalTxn, countsIncome } from "./accounts.ts";
import { paidMap, planned, type PlanItem } from "./plan.ts";

/** The account the month-end balance and carry-overs follow: marked main, else "HDFC", else the first bank. */
export function mainAcc(d: MoneyData): Account | null {
  const b = d.live<Account & { main?: boolean }>("accounts").filter((a) => a.type !== "card" && countsAcc(a));
  return b.find((a) => a.main) ?? b.find((a) => /^hdfc$/i.test(String(a.name).trim())) ?? b.find((a) => a.type === "bank") ?? null;
}

/**
 * Carry-over pairs still to be made: on the 1st, the main account's actual balance at the end of the month just ended is carried as
 * "Carried to next month" (last day) and "Last month balance" (the 1st). The pair nets to zero on the balance.
 * Ids are fixed per account and month, and a pair that was ever made (even deleted) is never made again.
 * Covers at most the last 12 months.
 */
export function carriesToMake(d: MoneyData, allTxnIds: Set<string>): BalTxn[] {
  const m = mainAcc(d);
  if (!m) return [];
  const now = ymOf(d.today);
  const touched = d.live<BalTxn>("txns")
    .filter((t) => !isHist(t) && accEff(m.id, t) !== 0 && t.type !== "carry")
    .map((t) => ymOf(t.date ?? "")).sort();
  if (!touched.length) return [];
  const out: BalTxn[] = [];
  // What's carried is the account's actual balance on the month's last day (owner's decision, 1 Dec 2026): so a
  // carry typed in by hand, or made before every entry was in, never puts it out of step with the real balance.
  let ym = touched[0]! < addM(now, -12) ? addM(now, -12) : touched[0]!;
  for (; ym < now; ym = addM(ym, 1)) {
    const oid = `carry-out-${m.id}-${ym}`;
    if (allTxnIds.has(oid)) continue;
    const net = monthEndBalance(d, m.id, ym);
    if (Math.abs(net) < 0.5) continue;
    const nx = addM(ym, 1);
    out.push({ id: oid, type: "carry", dir: "out", accountId: m.id, ym, carry: net, amount: Math.abs(net), date: lastDay(ym), note: "" } as BalTxn);
    out.push({ id: `carry-in-${m.id}-${ym}`, type: "carry", dir: "in", accountId: m.id, ym, carry: net, amount: Math.abs(net), date: `${nx}-01`, note: "" } as BalTxn);
  }
  return out;
}

/**
 * Carry-over pairs that no longer match (owner's decision, 9 Dec 2026): an entry added or changed in a month after its
 * carry-over was made (a dividend typed in on the 2nd) left the pair out of step with the real balance. A live pair is
 * brought back to the account's actual month-end, for months after the Money Manager history ends (history entries
 * don't move balances, so earlier months' real balance isn't known) and in the last 12 months. Deleted pairs stay deleted.
 */
export function carriesToRefresh(d: MoneyData): BalTxn[] {
  const m = mainAcc(d);
  if (!m) return [];
  const now = ymOf(d.today), from = addM(now, -12);
  let histEnd = "";
  for (const t of d.live<BalTxn>("txns")) if (isHist(t) && (t.date ?? "") > histEnd && accEff(m.id, t) !== 0) histEnd = t.date ?? "";
  const out: BalTxn[] = [];
  for (const t of d.live<BalTxn>("txns")) {
    if (t.type !== "carry" || t.dir !== "out" || t.accountId !== m.id || !t.ym || t.ym >= now || t.ym < from) continue;
    if (lastDay(t.ym) <= histEnd || t.id !== `carry-out-${m.id}-${t.ym}`) continue;
    const net = monthEndBalance(d, m.id, t.ym);
    if (Math.abs(net - (Number(t.carry) || 0)) < 0.5) continue;
    out.push({ ...t, carry: net, amount: Math.abs(net) });
    const inn = d.byId<BalTxn>("txns", `carry-in-${m.id}-${t.ym}`);
    if (inn && !inn.deleted) out.push({ ...inn, carry: net, amount: Math.abs(net) });
  }
  return out;
}

/** Income in an account by the end of month `ym` that is for a later month (a salary in early, 29 Dec 2026). */
export function earlyIn(d: MoneyData, accId: string, ym: YM): Paise {
  const end = lastDay(ym);
  let n = 0;
  for (const t of d.live<BalTxn>("txns")) { const f = forYmOf(t); if (f && f > ym && (t.date ?? "") <= end && !t.hist && !t.paidBy) n += accEff(accId, t); }
  return Math.round(n);
}

/**
 * An account's balance at the end of a month: everything up to its last day, the carry-overs left out, and income in
 * early for a later month left out too (29 Dec 2026): it's carried into the month it's for as that month's income, so
 * it isn't counted twice there.
 */
export function monthEndBalance(d: MoneyData, accId: string, ym: YM): Paise {
  const end = lastDay(ym);
  let b = balances(d, end).get(accId) ?? 0;
  for (const t of d.live<BalTxn>("txns")) {
    if (t.type !== "carry" || t.accountId !== accId || (t.date ?? "") > end || t.paidBy || t.hist) continue;
    b -= t.dir === "in" ? Number(t.carry) || 0 : -(Number(t.carry) || 0);
  }
  return Math.round(b - earlyIn(d, accId, ym));
}

/**
 * What an account holds now that belongs after month `ym` (owner's choice, 29 Dec 2026): entries dated after the month
 * (logged ahead) and income in early for a later month. Today's balance leaves out entries dated later; a month-end
 * leaves out both.
 */
export function aheadIn(d: MoneyData, accId: string, ym: YM): Paise {
  return Math.round((balances(d).get(accId) ?? 0) - (balances(d, lastDay(ym)).get(accId) ?? 0) + earlyIn(d, accId, ym));
}
/** Each account's balance today: entries dated after today don't count yet (29 Dec 2026). */
export const balancesToday = (d: MoneyData): Map<string, Paise> => balances(d, d.today);

export interface ForecastRow extends PlanItem { paid: boolean; missed: boolean }
export interface ForecastMonth {
  ym: YM;
  rows: ForecastRow[];
  inc: Paise;
  out: Paise;
  inv: Paise;
  emi: Paise;
  net: Paise;
  /** all counted accounts together at the end of the month */
  bal: Paise;
  ending: ForecastRow[];
}

/** The next h months: what comes in and goes out, and where the counted accounts end up. */
export function forecast(d: MoneyData, h: number): { months: ForecastMonth[]; start: Paise } {
  const now = ymOf(d.today);
  const paid = paidMap(d);
  const bal = balances(d);
  // what's owed on a card with a statement day comes as its bills, so it isn't taken off here too (23 Dec 2026)
  const start = d.live<Account>("accounts").filter(countsAcc).reduce((s, a) => { const b = bal.get(a.id) ?? 0; return s + (a.type === "card" && num(a.stmtDay) >= 1 ? Math.max(0, b) : b); }, 0);
  let run = start;
  const months: ForecastMonth[] = [];
  for (let i = 0; i < h; i++) {
    const ym = addM(now, i);
    let inc = 0, out = 0, inv = 0, emi = 0;
    const rows: ForecastRow[] = planned(d, ym).map((it) => {
      const p = paid.get(it.key) as (BalTxn & { act?: string }) | undefined;
      return { ...it, paid: !!p || !!it.paidC, missed: !!(p && p.act === "missed") };
    });
    for (const it of rows) {
      if (it.paid) continue; // already in the balance (a later month's paid early too)
      if (it.type === "transfer") {
        const fa = it.accountId ? d.byId<Account>("accounts", it.accountId) : undefined;
        const ta = it.toAccountId ? d.byId<Account>("accounts", it.toAccountId) : undefined;
        run += (ta && countsAcc(ta) ? it.amount : 0) - (fa && countsAcc(fa) ? it.amount : 0);
        continue;
      }
      if (it.type === "income" && !countsIncome(d, (it as { accountId?: string }).accountId)) run += it.amount;   // in the balance, not in income
      else if (it.type === "income") inc += it.amount;
      else if (it.type === "investment") inv += it.amount;
      else { out += it.amount; if (it.src === "l") emi += it.amount; }
    }
    run += inc - out - inv;
    // the balance includes everything entered; what belongs after this month (dated later, or income in early for a
    // later month) is left out of this month's end and counts in its own month (29 Dec 2026)
    const ahead = d.live<Account>("accounts").filter((a) => countsAcc(a) && !(a.type === "card" && num(a.stmtDay) >= 1)).reduce((x, a) => x + aheadIn(d, a.id, ym), 0);
    months.push({ ym, rows, inc, out, inv, emi, net: inc - out - inv, bal: run - ahead, ending: rows.filter((r) => r.ends) });
  }
  return { months, start };
}

