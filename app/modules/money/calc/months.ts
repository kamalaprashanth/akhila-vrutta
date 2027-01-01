/**
 * A month's, a year's and a trend's figures, worked out once for every page and both designs: spending by account and
 * category, category limits, what's usual, the reserve month by month, the Home tag. In paise unless a name says rupees.
 * Nothing here draws. The month's own totals are insights.ts's monthFigures.
 */
import { addM, pad, ymOf, type YM } from "./dates.ts";
import { num, type MoneyData, type Paise, type Rec, type Tx } from "./data.ts";
import { countsAcc, dueOf, expMonth, histCovered, openDateOf, stmtFor, type Account } from "./accounts.ts";
import { catTop, cemiDue, paidMap, planFor, planned, type Recurring } from "./plan.ts";
import { feeCat, invChg, invNet, isRepay, monthFigures, offBook, type MonthFigures, type Share } from "./insights.ts";
import { fromSavings, potMoves, reserveHeld, resvPaid, resvPlanned } from "./reserve.ts";
import { reserveAcc } from "./properties.ts";
import { invTypeOf } from "./invest.ts";
import { lastMonths, sumBy, topN, total } from "./lists.ts";

/** Income without the balance carried over from last month. */
export const incOf = (f: MonthFigures): Paise => f.income - (f.byInc.get("carry") || 0);

/* ---------- spending ---------- */
type Grp = { name: string; order: number; total: Paise; cats: Map<string, { total: Paise; subs: Map<string, Paise> }> };
export function expenseTree(d: MoneyData, ym: YM, w: Share = (_a, v) => v): [string, Grp][] {
  const now = ymOf(d.today), G = new Map<string, Grp>();
  const grp = (k: string, name: string, order: number): Grp => { if (!G.has(k)) G.set(k, { name, order, total: 0, cats: new Map() }); return G.get(k)!; };
  const add = (g: Grp, top: string, sub: string | null, v: Paise): void => { g.total += v; if (!g.cats.has(top)) g.cats.set(top, { total: 0, subs: new Map() }); const c = g.cats.get(top)!; c.total += v; if (sub != null) c.subs.set(sub, (c.subs.get(sub) || 0) + v); };
  const accGrp = (id?: string | null): Grp => { const a = id ? d.byId<Account>("accounts", id) : undefined; return a ? grp("a:" + a.id, String(a.name), a.type === "card" ? 1 : 0) : grp("a:none", "No account", 2); };
  type T = Tx & { link?: string };
  const sav = fromSavings(d);
  for (const t of d.live<T & { loanId?: string }>("txns")) if (isRepay(t) && !offBook(t) && ymOf(t.date ?? "") === ym && w(t.accountId, num(t.amount), false)) { const l = d.byId<Rec & { name?: string; lender?: string }>("loans", t.loanId ?? ""); add(grp("repay", "Loan repayments", 4), l ? `Repay ${l.lender || l.name}` : "Repayment", null, w(t.accountId, num(t.amount), false)); }
  for (const t of d.live<T>("txns")) if (t.type === "expense" && !offBook(t) && !histCovered(d, t) && expMonth(d, t) === ym) {
    const v = w(t.accountId, resvPaid(d, t) ? sav.get(t.id) ?? 0 : num(t.amount), false);
    if (!v) continue;
    if (t.link && t.link.startsWith("l:")) { const l = d.byId<Rec & { name?: string }>("loans", t.link.slice(2).split("|")[0]!); add(grp("emi", "EMIs", 3), l ? `${l.name} EMI` : "EMI", null, v); continue; }
    if (t.link && t.link.startsWith("p:")) { const l = d.byId<Rec & { name?: string; lender?: string }>("loans", t.link.slice(2).split(":")[0]!); add(grp("repay", "Loan repayments", 4), l ? `Repay ${l.lender || l.name}` : "Repayment", null, v); continue; }
    const top = (t.categoryId ? catTop(d, t.categoryId) : "") || "none";
    add(accGrp(t.accountId), top, t.categoryId || "none", v);
  }
  for (const t of d.live<T>("txns")) if (t.type === "investment" && invChg(t) && ymOf(t.date ?? "") === ym && w(t.accountId, invChg(t), false)) { const f = feeCat(d); add(accGrp(t.accountId), (f ? catTop(d, f) : "") || "none", f || "none", w(t.accountId, invChg(t), false)); }
  for (const a of d.live<Account & { stmtDay?: number }>("accounts")) { const od = openDateOf(a); if (a.type === "card" && countsAcc(a) && num(a.stmtDay) >= 1 && num(a.opening) < 0 && od && ymOf(dueOf(a, stmtFor(a, od))) === ym) add(accGrp(a.id), "cardopen", null, -num(a.opening)); }
  if (ym >= now) {
    const paid = paidMap(d);
    for (const it of planFor(d, ym)) {
      if (it.type === "investment" && it.chg && !paid.has(it.key)) { const c = w(it.accountId, Math.min(num(it.amount), it.chg), true); if (!c) continue; const f = feeCat(d); add(accGrp(it.accountId), (f ? catTop(d, f) : "") || "none", f || "none", c); continue; }
      if (it.type !== "expense" || it.src === "c" || paid.has(it.key)) continue;
      const v = w(it.accountId, resvPlanned(d, it) ? sav.get(it.key) ?? 0 : num(it.amount), true);
      if (!v) continue;
      if (it.src === "l") add(grp("emi", "EMIs", 3), it.name, null, v);
      else if (it.src === "p") add(grp("repay", "Loan repayments", 4), it.name, null, v);
      else if (it.src === "b") add(grp("budget", "Budgets left", 5), it.name, null, v);
      else { const top = (it.categoryId ? catTop(d, it.categoryId) : "") || "none"; add(accGrp(it.accountId), top, it.categoryId || "none", v); }
    }
    for (const e of cemiDue(d, ym)) add(accGrp(e.card), (e.cat ? catTop(d, e.cat) : "") || "none", e.cat || "none", e.v);
  }
  return [...G.entries()].sort((a, b) => b[1].total - a[1].total);
}

const propTxSet = (d: MoneyData): Set<string> => d.memo("ptx", () => new Set(d.live<Rec & { txnId?: string }>("propItems").filter((i) => i.txnId && !i.deleted).map((i) => i.txnId!)));
type MF = MonthFigures & { propEx?: Paise };
/** Month figures without property payments (one-off, often loan-funded, they'd swamp the comparisons). */
export const mfigI = (d: MoneyData, ym: YM): MF => d.memo("mfi:" + ym, () => {
  const f = monthFigures(d, ym), P = propTxSet(d);
  if (!P.size) return f;
  let ex = 0;
  const bc = new Map(f.byCat);
  for (const t of d.live<Tx>("txns")) if (t.type === "expense" && P.has(t.id) && expMonth(d, t) === ym && !offBook(t) && !histCovered(d, t)) { ex += num(t.amount); const k = (t.categoryId ? catTop(d, t.categoryId) : "") || "none"; bc.set(k, (bc.get(k) || 0) - num(t.amount)); }
  return ex ? { ...f, expense: f.expense - ex, byCat: bc, propEx: ex } : f;
});
interface Cat extends Rec { name: string; kind?: string; parentId?: string | null; limit?: Paise }
export function limitRows(d: MoneyData, ym: YM): { c: Cat; sp: Paise; lim: Paise; p: number }[] {
  const f = monthFigures(d, ym);
  return d.live<Cat>("categories").filter((c) => c.kind === "expense" && num(c.limit) > 0 && !c.parentId).map((c) => { const sp = f.byCat.get(c.id) || 0; return { c, sp, lim: num(c.limit), p: sp / num(c.limit) * 100 }; }).sort((a, b) => b.p - a.p);
}
/** The middle of the last six months' spending (rupee figures of property left out), and how many months had any. */
export function usualSpend(d: MoneyData): { usual: Paise; months: number } {
  const v = lastMonths(d, 6, addM(ymOf(d.today), -1)).map((ym) => mfigI(d, ym).expense).filter((x) => x > 50), a = [...v].sort((x, y) => x - y), n = a.length;
  return { usual: n ? (n % 2 ? a[(n - 1) / 2]! : (a[n / 2 - 1]! + a[n / 2]!) / 2) : 0, months: n };
}
/** The category furthest above its average of the last three months, if it's well above. */
export function catJump(d: MoneyData): { k: string; v: Paise; a: Paise; d: Paise } | null {
  const now = ymOf(d.today), p3 = lastMonths(d, 3, addM(now, -1)).map((ym) => mfigI(d, ym));
  let best: { k: string; v: number; a: number; d: number } | null = null;
  for (const [k, v] of mfigI(d, now).byCat) { if (k === "cardopen" || k === "repay" || k === "none") continue; const a = sumBy(p3, (x) => x.byCat.get(k) || 0) / 3, dd = v - a; if (dd > Math.max(200000, a * .3) && (!best || dd > best.d)) best = { k, v, a, d: dd }; }
  return best;
}
/** Each day's spending by the date it was spent: the days with any, the biggest, and the average over the whole month. */
export function dailySpend(d: MoneyData, ym: YM): { days: Map<number, Paise>; active: number; total: Paise; biggest: [number, Paise]; perDay: Paise } {
  const days = new Map<number, Paise>();
  for (const t of d.live<Tx>("txns")) if (t.type === "expense" && !offBook(t) && ymOf(t.date ?? "") === ym) days.set(+String(t.date).slice(8), (days.get(+String(t.date).slice(8)) || 0) + num(t.amount));
  const sum = total([...days.values()].sort((a, b) => a - b)), nd = new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate();
  return { days, active: days.size, total: sum, biggest: [...days.entries()].sort((a, b) => b[1] - a[1])[0] ?? [0, 0], perDay: sum / nd };
}
/** What a planned item asks for: a budget's whole amount, not what's left of it. */
export const plannedAmt = (it: { src?: string; amount?: Paise; budget?: Paise }): Paise => (it.src === "b" ? num(it.budget) : num(it.amount));

/* ---------- a year, and months side by side ---------- */
export function yearTotals(F: MonthFigures[]): { income: Paise; expense: Paise; investment: Paise; setAside: Paise; balance: Paise } {
  return { income: sumBy(F, (f) => f.income), expense: sumBy(F, (f) => f.expense), investment: sumBy(F, (f) => f.investment), setAside: sumBy(F, (f) => f.setAside || 0), balance: sumBy(F, (f) => f.balance) };
}
/** Several months' amounts by key, added up, the largest first. */
export function addUp(L: Map<string, number>[]): [string, number][] {
  const m = new Map<string, number>();
  for (const x of L) for (const [k, v] of x) m.set(k, (m.get(k) || 0) + v);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
/** Where the money went in these months, in rupees: by category, or inside one (`drill`). The largest five and the rest. */
export function whereWent(d: MoneyData, ms: YM[], drill = "", figs: (d: MoneyData, ym: YM) => MonthFigures = monthFigures): { top: [string, number][]; total: number } {
  const agg = new Map<string, number>();
  for (const ym of ms) { const f = figs(d, ym); if (drill) { const sub = f.sub.get(drill); if (sub) for (const [k, v] of sub) agg.set(k, (agg.get(k) || 0) + v / 100); } else for (const [k, v] of f.byCat) agg.set(k, (agg.get(k) || 0) + v / 100); }
  const top = topN([...agg.entries()], 6);
  return { top, total: sumBy(top, ([, v]) => v) };
}
/** The average of the months that are over. */
export function averageDone(d: MoneyData, M: YM[], v: number[]): number {
  const now = ymOf(d.today), done = v.filter((_, i) => M[i]! < now);
  return done.length ? total(done) / done.length : 0;
}
/** The share of each month's income not spent (percent; null with no income), and the average of the months that are over. */
export function savingsRate(d: MoneyData, M: YM[], inc: number[], exp: number[]): { rate: (number | null)[]; average: number | null } {
  const now = ymOf(d.today), rate = inc.map((v, i) => (v > 0.5 ? (v - exp[i]!) / v * 100 : null)), done = rate.filter((r, i): r is number => r != null && M[i]! < now);
  return { rate, average: done.length ? total(done) / done.length : null };
}
/** Spending added up from January, in rupees, for the first `upto` months (null after them). */
export function runningSpend(d: MoneyData, year: number, upto: number, figs: (d: MoneyData, ym: YM) => MonthFigures = monthFigures): (number | null)[] {
  let s = 0;
  return Array.from({ length: 12 }, (_, i) => { if (i >= upto) return null; s += figs(d, `${year}-${pad(i + 1)}`).expense / 100; return s; });
}

/* ---------- investing ---------- */
/** What was (and will be) invested in a month, by kind and by investment. */
export function investTree(d: MoneyData, ym: YM, w: Share = (_a, v) => v): [string, { total: Paise; items: Map<string, Paise> }][] {
  const now = ymOf(d.today), G = new Map<string, { total: Paise; items: Map<string, Paise> }>();
  const add = (type: string | null | undefined, name: string, v: Paise): void => { const k = type || "Unassigned"; if (!G.has(k)) G.set(k, { total: 0, items: new Map() }); const g = G.get(k)!; g.total += v; g.items.set(name, (g.items.get(name) || 0) + v); };
  for (const t of d.live<Tx>("txns")) if (t.type === "investment" && ymOf(t.date ?? "") === ym) { const v = w(t.accountId, invNet(t), false); if (v) add(invTypeOf(d, t), t.instrument || "Investment", v); }
  if (ym >= now) {
    const paid = paidMap(d);
    for (const it of planned(d, ym)) if (it.type === "investment" && !(ym === now && paid.has(it.key))) { const r = d.byId<Recurring & { invType?: string; instrument?: string }>("recurring", it.id) ?? ({} as Recurring & { invType?: string; instrument?: string }); add(r.invType, r.instrument || it.name, w((it as { accountId?: string }).accountId, num(it.amount) - Math.min(num(it.amount), it.chg || 0), true)); }
  }
  return [...G.entries()].sort((a, b) => b[1].total - a[1].total);
}
/* ---------- the big-bills reserve ---------- */
function resvHist(d: MoneyData) {
  const a = reserveAcc(d);
  if (!a) return null;
  type P = Tx & { pot?: string };
  const tx = d.live<P>("txns").filter((t) => t.pot === "reserve");
  const mv = potMoves(d).filter((m) => m.pot === "reserve");   // set-asides, including the reserve's part of a combined one
  const inM = (ym: YM): Paise => sumBy(mv.filter((m) => m.to === a.id && ymOf(m.date) === ym), (m) => m.amt);
  const outL = (ym: YM): P[] => tx.filter((t) => ymOf(t.date ?? "") === ym && (t.type === "expense" || (t.type === "transfer" && t.accountId === a.id)));
  const before = (ym: YM): Paise => {
    let h = num(a.reserveStart);
    for (const t of tx) if (t.type === "expense" && ymOf(t.date ?? "") < ym) h -= num(t.amount);
    for (const m of mv) if (ymOf(m.date) < ym) { if (m.to === a.id) h += m.amt; if (m.from === a.id) h -= m.amt; }
    return h;
  };
  return { a, inM, outL, before };
}
/** One month of the reserve: put aside, paid from it, and what it held at the end (today, for this month). */
export function resvMonth(d: MoneyData, ym: YM) {
  const H = resvHist(d); if (!H) return null;
  const outs = H.outL(ym);
  return { a: H.a, put: H.inM(ym), outs, paid: sumBy(outs, (t) => num(t.amount)), end: ym === ymOf(d.today) ? reserveHeld(d) : H.before(addM(ym, 1)) };
}
/** A year of the reserve, from its first month with anything, with the totals. No rows: nothing yet. */
export function resvYearRows(d: MoneyData, y: number) {
  const H = resvHist(d); if (!H) return null;
  const now = ymOf(d.today), months = Array.from({ length: 12 }, (_, i) => `${y}-${pad(i + 1)}`).filter((m) => m <= now), first = months.findIndex((m) => H.inM(m) || H.outL(m).length);
  if (first > 0) months.splice(0, first);
  const rows = months.map((m) => ({ m, put: H.inM(m), out: sumBy(H.outL(m), (t) => num(t.amount)), end: m === now ? reserveHeld(d) : H.before(addM(m, 1)) }));
  return { a: H.a, rows, put: sumBy(rows, (r) => r.put), out: sumBy(rows, (r) => r.out) };
}

/* ---------- the Home tag: who paid ---------- */
interface Payer extends Rec { name?: string; own?: boolean }
const isHomeTag = (g: string): boolean => !!g && /^home$/i.test(g);
const bySpouse = (d: MoneyData, t: Tx): boolean => { if (!t.paidBy) return false; const p = d.all<Payer>("payers").find((x) => x.id === t.paidBy) ?? { own: true }; return !p.own; };
type Two = { you: Paise; her: Paise };
/** A year of what's tagged Home: each month and each category, paid by you and by the others. `any`: something is tagged, in any year. */
export function homeYear(d: MoneyData, y: string): { any: boolean; years: string[]; months: ({ ym: YM } & Two)[]; cats: [string, Two][]; you: Paise; her: Paise } {
  const tx = d.live<Tx>("txns").filter((t) => t.type === "expense" && (t.tags ?? []).some(isHomeTag));
  const years = [...new Set([...tx.map((t) => String(t.date).slice(0, 4)), d.today.slice(0, 4)])].sort();
  const months = Array.from({ length: 12 }, (_, i) => ({ ym: `${y}-${pad(i + 1)}`, you: 0, her: 0 }));
  const cats = new Map<string, { you: Paise; her: Paise }>();
  for (const t of tx) {
    if (String(t.date).slice(0, 4) !== y) continue;
    const m = months[+String(t.date).slice(5, 7) - 1]!, sp = bySpouse(d, t), v = num(t.amount);
    if (sp) m.her += v; else m.you += v;
    const k = (t.categoryId ? catTop(d, t.categoryId) : "") || "none", c = cats.get(k) || { you: 0, her: 0 };
    if (sp) c.her += v; else c.you += v;
    cats.set(k, c);
  }
  return { any: tx.length > 0, years, months, cats: [...cats.entries()].sort((a, b) => (b[1].you + b[1].her) - (a[1].you + a[1].her)), you: sumBy(months, (m) => m.you), her: sumBy(months, (m) => m.her) };
}

/* ---------- the new design's Overview (31 Dec 2026) ---------- */
/** This month with what's still planned: in, out (spending, investing, set aside) and what's left. `left` is the month's Balance in Insights. */
export function monthLeft(d: MoneyData, ym: YM): { in: Paise; out: Paise; left: Paise; used: number } {
  const f = monthFigures(d, ym), out = f.expense + f.investment + f.setAside;
  return { in: f.income, out, left: f.balance, used: f.income > 0 ? Math.max(0, Math.min(1, out / f.income)) : out > 0 ? 1 : 0 };
}
/** Everything that goes out in a month, by kind, the largest first and the rest together: it adds up to `monthLeft`'s out. */
export function outShares(d: MoneyData, ym: YM, n = 7): { rows: [string, Paise][]; total: Paise } {
  const f = monthFigures(d, ym), all: [string, Paise][] = [...f.byCat, ["__inv", f.investment], ["__aside", f.setAside]], pos = all.filter((e) => e[1] > 0), back = sumBy(all.filter((e) => e[1] < 0), (e) => e[1]);
  const rows = topN(pos, n); if (back) rows.push(["__back", back]);
  return { rows, total: sumBy(rows, ([, v]) => v) };
}
/** What's been spent by the end of each day of a month (up to today). */
export function runningDays(d: MoneyData, ym: YM): Paise[] {
  const { days } = dailySpend(d, ym), nd = new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate(), end = ym === ymOf(d.today) ? +d.today.slice(8) : ym > ymOf(d.today) ? 0 : nd; let sum = 0;
  return Array.from({ length: end }, (_, i) => (sum += days.get(i + 1) ?? 0));
}
/** A year: what came in (without balances carried over), what was spent, and what was kept of it. Investing counts as keeping. */
export function yearKept(F: MonthFigures[]): { in: Paise; spent: Paise; kept: Paise; rate: number | null } {
  const inc = sumBy(F, incOf), spent = sumBy(F, (f) => f.expense); return { in: inc, spent, kept: inc - spent, rate: inc > 50 ? (inc - spent) / inc * 100 : null };
}
