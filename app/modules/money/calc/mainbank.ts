/**
 * A month by the main account only (owner, 1 Jan 2027: "keep only HDFC, never consider other accounts except big bills"): what came into
 * it, what left it, and what's left in it at the month's end. Overview, Insights and By year all read it here, so they say the same amount.
 * What another account pays counts as far as the main account sent it money for it: the EMI of a loan account, a broker's purchases, bills
 * parked with the reserve. Card spends count in their bill's month, which the main account pays. Wealth and Tax still take every account.
 * In paise. Nothing here draws.
 */
import { addM, lastDay, ymOf, type YM } from "./dates.ts";
import { num, type MoneyData, type Paise, type Rec, type Tx } from "./data.ts";
import { expMonth, type Account } from "./accounts.ts";
import { inHistory } from "./bankend.ts";
import { figuresBy, monthFigures, offBook, type MonthFigures, type Share } from "./insights.ts";
import { expenseTree, investTree } from "./months.ts";
import { reserveAcc } from "./properties.ts";
import { mainAcc } from "./forecast.ts";
import { mainFigures, mainMonth } from "./today.ts";
import { sumBy, topN } from "./lists.ts";

export interface BankFigures extends MonthFigures {
  /** the main account's name; "" when there's none, or for months before it was the main bank: then every account counts, as before */
  name: string;
  /** what the main account ends the month with; null when that isn't known (no statement lines for an old month) */
  left: Paise | null;
  /** what the month began with, when it's known: part of `income` in this month and in past ones, and before it in a planned one */
  start: Paise;
  /** other moves, so that in − spent − invested − aside − other = left: card bills paid on other days, an early salary, money to and from his other accounts */
  other: Paise;
}
const typeOf = (d: MoneyData, id: string | null | undefined): string => (id ? String(d.byId<Account>("accounts", id)?.type ?? "") : "");
/** The first month the main account was the bank his money came into: it got at least half of that month's income. */
const since = (d: MoneyData, main: string): YM => d.memo(`mainsince:${main}`, () => {
  const all = new Map<YM, [Paise, Paise]>();
  for (const t of d.live<Tx>("txns")) if (t.type === "income" && !offBook(t) && ["bank", "cash", ""].includes(typeOf(d, t.accountId))) { const ym = expMonth(d, t), v = all.get(ym) ?? [0, 0]; v[0] += num(t.amount); if (t.accountId === main) v[1] += num(t.amount); all.set(ym, v); }
  return [...all.entries()].filter(([, v]) => v[1] > 50 && v[1] * 2 >= v[0]).map(([ym]) => ym).sort()[0] ?? ymOf(d.today);
});
/** How much of what each other account pays the main account paid for: what it sent there this month, against what goes out of it. */
function shareOf(d: MoneyData, ym: YM, main: string): Share {
  const now = ymOf(d.today), sent = new Map<string, Paise>(), paid = new Map<string, Paise>();
  const card = (a: string | null | undefined): boolean => typeOf(d, a) === "card", up = (m: Map<string, Paise>, a: string, v: Paise): void => { m.set(a, (m.get(a) ?? 0) + v); };
  if (ym <= now) {
    for (const t of d.live<Tx>("txns")) if (t.type === "transfer" && ymOf(t.date ?? "") === ym && t.accountId && t.toAccountId) { if (t.accountId === main) up(sent, t.toAccountId, num(t.amount)); else if (t.toAccountId === main) up(sent, t.accountId, -num(t.amount)); }
    const f = ym === now ? mainFigures(d) : null, ra = reserveAcc(d)?.id, by = new Map(d.live<Account>("accounts").map((a) => [String(a.name), a.id]));
    for (const x of f?.moves ?? []) { const a = by.get(x.to); if (a) up(sent, a, x.amt); }
    if (f && ra) up(sent, ra, f.parked);
    figuresBy(d, ym, (a, v) => { if (a && a !== main && !card(a) && v > 0) up(paid, a, v); return v; });
  }
  return (a, v, plan) => {
    if (a === main || card(a) || (!a && plan)) return v;
    if (!a) return 0;
    if (ym > now) return v;   // planned: the main account will have to send it
    const s = Math.max(0, sent.get(a) ?? 0), p = paid.get(a) ?? 0;
    return p <= 0 || s >= p ? (s > 0 ? v : 0) : Math.round(v * s / p);
  };
}
/** The share to use for a month's lists, so they add up to its figures. Undefined where every account counts. */
export const shareIn = (d: MoneyData, ym: YM): Share | undefined => d.memo(`mainshare:${ym}`, () => { const m = mainAcc(d); return m && ym >= since(d, m.id) ? shareOf(d, ym, m.id) : undefined; });
export const bankExpenses = (d: MoneyData, ym: YM): ReturnType<typeof expenseTree> => expenseTree(d, ym, shareIn(d, ym));
export const bankInvested = (d: MoneyData, ym: YM): ReturnType<typeof investTree> => investTree(d, ym, shareIn(d, ym));

export function bankFigures(d: MoneyData, ym: YM): BankFigures {
  return d.memo(`bankfig:${ym}`, () => {
    const m = mainAcc(d), w = shareIn(d, ym), now = ymOf(d.today);
    if (!m || !w) { const f = monthFigures(d, ym); return { ...f, name: "", left: f.balance, start: f.byInc.get("carry") ?? 0, other: 0 }; }
    const f = figuresBy(d, ym, w, (a) => !a || a === m.id), name = String(m.name);
    if (ym > now) { const before = bankFigures(d, addM(ym, -1)).left; const left = before == null ? null : before + f.income - f.expense - f.investment - f.setAside; return { ...f, name, left, balance: left ?? f.balance, start: before ?? 0, other: 0 }; }
    const q = mainMonth(d, ym);
    if (!q) return { ...f, name, left: null, start: f.byInc.get("carry") ?? 0, other: 0 };
    // an old month's start is the bank's own, not the carry-over worked out from entries
    const was = f.byInc.get("carry") ?? 0, start = ym < now && inHistory(d, m.id, ym) ? q.start : was, byInc = new Map(f.byInc); if (start) byInc.set("carry", start); else byInc.delete("carry");
    const income = f.income - was + start;
    return { ...f, income, byInc, name, left: q.left, balance: q.left, start, other: income - f.expense - f.investment - f.setAside - q.left };
  });
}
/** What lowers a month's spending is only cashback on cards: it's named that, as it's already off their bills (owner, 2 Jan 2027). */
export function cardCashback(d: MoneyData, ms: YM[]): boolean {
  const ids = new Set<string>(); for (const ym of ms) { const f = bankFigures(d, ym); for (const [top, v] of f.byCat) if (v < 0) for (const [id, x] of f.sub.get(top) ?? [[top, v]]) if (x < 0) ids.add(id); }
  if (!ids.size || [...ids].some((id) => !/cash ?back/i.test(d.byId<Rec & { name?: string }>("categories", id)?.name ?? ""))) return false;
  const card = new Set(d.live<Account>("accounts").filter((a) => a.type === "card").map((a) => a.id));
  return d.live<Tx>("txns").every((t) => !(t.type === "expense" && num(t.amount) < 0 && ids.has(t.categoryId ?? "") && !offBook(t)) || card.has(t.accountId ?? ""));
}
/** Everything that leaves the main account in a month, by kind, the largest first: it adds up to what was spent, invested, set aside and
 *  otherwise sent out. Other money that came in (a loan, say) isn't a kind of spending, so it isn't here. */
export function bankShares(d: MoneyData, ym: YM, n = 7): { rows: [string, Paise][]; total: Paise } {
  const f = bankFigures(d, ym), small = Math.abs(f.other) < SMALL, all: [string, Paise][] = [...f.byCat, ["__inv", f.investment], ["__aside", f.setAside], ["__moves", Math.max(0, f.other)]], back = sumBy(all.filter((e) => e[1] < 0), (e) => e[1]);
  const rows = topN(all.filter((e) => e[1] > 0 && !(small && e[0] === "__moves")), n); if (back) rows.push(["__back", back]);
  if (small && f.other) { const o = rows.find(([k]) => k === "__other"); if (o) o[1] += f.other; else rows.push(["__other", f.other]); }
  return { rows, total: sumBy(rows, ([, v]) => v) };
}
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "Left in HDFC on 31 January": the one name for a month's end, on every page. */
export const endOn = (name: string, ym: YM, short = false): string => `${short ? "Short" : "Left"} in ${name} on ${+lastDay(ym).slice(8)} ${MON[+ym.slice(5) - 1]}`;
/** Planned income that lands in another account (Slice's interest) isn't part of a month counted by the main account. */
export const plannedHere = (d: MoneyData, ym: YM): ((it: { type?: string; accountId?: string | null }) => boolean) => { const m = bankFigures(d, ym).name ? mainAcc(d)?.id : undefined; return (it) => !m || it.type !== "income" || !it.accountId || it.accountId === m; };
/** Below this (₹10) the other moves are only rounding: they're shown inside what's spent. */
export const SMALL = 1000;
export const spentShown = (f: BankFigures): Paise => f.expense + (Math.abs(f.other) < SMALL ? f.other : 0);
