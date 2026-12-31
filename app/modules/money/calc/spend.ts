/** Spending put together from entries, once for every page and both designs: by category, by month, and on one card. In paise. Nothing here draws. */
import { fundsOf } from "./properties.ts";
import { ymOf, type YM } from "./dates.ts";
import { num, type MoneyData, type Paise, type Tx } from "./data.ts";
import { cardEff, type Account, type BalTxn } from "./accounts.ts";
import { entriesTotal, sumBy, total } from "./lists.ts";

type Is = (t: Tx) => boolean;
export interface Two { v: Paise; you: Paise; her: Paise }
/** Spending by a key (a category, say), the largest first. `is` says which entries count. */
export function spendBy(d: MoneyData, is: Is, key: (t: Tx) => string): [string, Paise][] {
  const by = new Map<string, Paise>();
  for (const t of d.live<Tx>("txns")) if (t.type === "expense" && is(t)) { const k = key(t); by.set(k, (by.get(k) ?? 0) + num(t.amount)); }
  return [...by.entries()].sort((a, b) => b[1] - a[1]);
}
/** The same with who paid, as the largest `n` and the rest together. `skip`: only what comes after the largest n. */
export function spendShares(d: MoneyData, is: Is, others: Is, key: (t: Tx) => string, n: number, skip = false): { top: [string, Two][]; rest: [string, Two][]; restSum: Two } {
  const by = new Map<string, Two>();
  for (const t of d.live<Tx>("txns")) {
    if (t.type !== "expense" || !is(t)) continue;
    const k = key(t), e = by.get(k) ?? { v: 0, you: 0, her: 0 }, a = num(t.amount);
    e.v += a; if (others(t)) e.her += a; else e.you += a; by.set(k, e);
  }
  let all = [...by.entries()].filter(([, e]) => e.v > 0).sort((a, b) => b[1].v - a[1].v);
  if (skip) all = all.slice(n);
  const cut = all.length > n + 1, rest = cut ? all.slice(n) : [];
  return { top: cut ? all.slice(0, n) : all, rest, restSum: { v: sumBy(rest, ([, e]) => e.v), you: sumBy(rest, ([, e]) => e.you), her: sumBy(rest, ([, e]) => e.her) } };
}
/** Spending in each of these months, by you and by the others, with the total and the average from the first month with any up to this one. */
export function spendMonths(d: MoneyData, M: YM[], is: Is, others: Is): { you: Paise[]; her: Paise[]; both: Paise[]; total: Paise; average: Paise } {
  const now = ymOf(d.today), idx = new Map(M.map((m, i) => [m, i])), you = M.map(() => 0), her = M.map(() => 0);
  for (const t of d.live<Tx>("txns")) {
    if (t.type !== "expense" || !is(t)) continue;
    const i = idx.get(ymOf(t.date ?? "")); if (i === undefined) continue;
    if (others(t)) her[i]! += num(t.amount); else you[i]! += num(t.amount);
  }
  const both = M.map((_, i) => you[i]! + her[i]!), first = both.findIndex((x) => x > 50), past = both.filter((_, i) => M[i]! <= now && first >= 0 && i >= first);
  return { you, her, both, total: total(both), average: past.length ? total(past) / past.length : 0 };
}

/** What a loan's money paid for, newest first: each entry with this loan's part of it, and all of it together. */
export function paidByLoan(d: MoneyData, loan: string): { rows: [Tx, { loan: string; amt: Paise }][]; total: Paise } {
  const rows = d.live<Tx>("txns").map((t) => [t, fundsOf(t).filter((f) => f.loan === loan)] as const).filter(([, F]) => F.length).map(([t, F]): [Tx, { loan: string; amt: Paise }] => [t, { loan, amt: sumBy(F, (f) => f.amt) }])
    .sort((a, b) => (b[0].date ?? "").localeCompare(a[0].date ?? ""));
  return { rows, total: sumBy(rows, ([, f]) => f.amt) };
}

/* ---------- one card ---------- */
const CHARGE_RX = /interest|finance charge|service charge|late|fee|gst|charges|penal/i;
type Cat = { id: string; name: string; parentId?: string | null };
export interface CardTxn extends BalTxn { categoryId?: string; budgetId?: string; note?: string; instrument?: string; act?: string; cemi?: unknown }
/** Interest, a fee or its GST, not something bought. */
function isCharge(d: MoneyData, t: CardTxn): boolean {
  const c = t.categoryId ? d.byId<Cat>("categories", t.categoryId) : undefined;
  const p = c?.parentId ? d.byId<Cat>("categories", c.parentId) : undefined;
  return CHARGE_RX.test(c ? c.name : "") || CHARGE_RX.test(p?.name || "") || /\b(interest|late fee|annual fee|finance charge)\b/i.test(t.note || "");
}
/** A card this year: what was spent on it, and its interest, fees and GST. */
export function cardYear(d: MoneyData, a: Account): { spend: Paise; charges: CardTxn[]; chargesTotal: Paise } {
  const y = d.today.slice(0, 4), tx = d.live<CardTxn>("txns").filter((t) => t.type === "expense" && t.accountId === a.id && (t.date ?? "").slice(0, 4) === y), charges = tx.filter((t) => isCharge(d, t));
  return { spend: entriesTotal(tx.filter((t) => !isCharge(d, t) && !t.cemi)), charges, chargesTotal: entriesTotal(charges) };
}
/** Some of a card's entries (a day's, say): spent on it and paid into it. */
export const cardDay = (a: Account, ts: CardTxn[]): { spent: Paise; paid: Paise } => ({ spent: sumBy(ts, (t) => Math.max(0, -cardEff(a, t))), paid: sumBy(ts, (t) => Math.max(0, cardEff(a, t))) });
