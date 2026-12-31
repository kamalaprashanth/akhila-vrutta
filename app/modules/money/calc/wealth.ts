/**
 * What you own and owe, worked out once for every page and both designs: banks, cards, loans, investments, property
 * and net worth month by month. In paise unless a name says otherwise. Nothing here draws.
 */
import { addM, lastDay, newerFirst, ymOf, type Day, type YM } from "./dates.ts";
import { num, type Loan, type MoneyData, type Paise, type Rec } from "./data.ts";
import { accEff, balances, cardInfo, countsAcc, type Account, type CardInfo } from "./accounts.ts";
import { bankOf, bankOut, isEmiLike, kindOf, loanSum, loanTx, schedule, type LoanSum } from "./loans.ts";
import { invNet, monthFigures } from "./insights.ts";
import { holdingSum, netWorth, type Holding, type HoldingSum } from "./invest.ts";
import { propCalc, propList, propNw, propNwAt, type Property } from "./properties.ts";
import { type AtomAcc, type AtomTxn } from "./atoms.ts";
import { INV_TYPES, sumBy, topN, total } from "./lists.ts";

export interface Acc extends Account { hidden?: boolean; noTotal?: boolean; main?: boolean; reserve?: boolean; limit?: Paise; stmtDay?: number; dueDay?: number }
export type LoanX = [Loan & { name?: string; lender?: string; plans?: { freq?: string; end?: YM; amount?: Paise }[] }, LoanSum];
/** A loan that's done: closed by you, or fully repaid with nothing left to pay. */
export const isClosed = (d: MoneyData, l: Loan, x: LoanSum): boolean =>
  !!l.closedOn || (x.out <= 50 && (x.k === "family" ? x.own.borrowed > 0 : true) && !(x.s && x.s.rows.some((r) => r.ym >= ymOf(d.today))));

/* ---------- banks and cards ---------- */
export const shownBanks = (d: MoneyData): Acc[] => d.live<Acc>("accounts").filter((a) => a.type !== "card" && !a.hidden);
export const shownCards = (d: MoneyData): Acc[] => d.live<Acc>("accounts").filter((a) => a.type === "card" && !a.hidden);
/** All banks together, without those kept out of the totals. */
export const banksTotal = (d: MoneyData, bal: Map<string, Paise>): Paise => sumBy(shownBanks(d).filter(countsAcc), (a) => bal.get(a.id) || 0);
/** A card now: its bill still to pay, and all that's owed on it. */
export interface CardRow { a: Acc; c: CardInfo | null; pay: Paise; out: Paise }
const cardRow = (d: MoneyData, a: Acc, bal: Map<string, Paise>): CardRow => { const c = cardInfo(d, a); return { a, c, pay: c ? c.dueLeft : 0, out: Math.max(0, -(bal.get(a.id) || 0)) }; };
/** Every card shown, with what those in the totals owe: bills due, not billed yet, and both. */
export function cardTotals(d: MoneyData, bal: Map<string, Paise>): { all: CardRow[]; due: Paise; unbilled: Paise; owed: Paise } {
  const all = shownCards(d).map((a) => cardRow(d, a, bal)), cnt = all.filter((r) => countsAcc(r.a));
  return { all, due: sumBy(cnt, (r) => r.pay), unbilled: sumBy(cnt, (r) => (r.c ? r.c.unbilled : r.out)), owed: sumBy(cnt, (r) => r.out) };
}
/** The cards in the totals (hidden ones too), what's owed on them, and how many have a balance. */
export function cardsOwed(d: MoneyData, bal: Map<string, Paise>): { rows: CardRow[]; owed: Paise; withBalance: number } {
  const rows = d.live<Acc>("accounts").filter((a) => a.type === "card" && countsAcc(a)).map((a) => cardRow(d, a, bal));
  return { rows, owed: sumBy(rows, (r) => r.out), withBalance: rows.filter((r) => r.out > 50).length };
}
/** Card spending in rupees for each month, by spend date: the five largest, the others together, and each month's total. */
export function cardSpend(d: MoneyData, M: YM[]): { top: [Acc, number[]][]; others: number[] | null; total: number[] } {
  const cards = shownCards(d), idx = new Map(M.map((m, i) => [m, i])), per = new Map(cards.map((a) => [a.id, M.map(() => 0)]));
  for (const t of d.live<Rec & { type?: string; accountId?: string; date?: Day; amount?: Paise }>("txns")) if (t.type === "expense" && per.has(t.accountId!)) { const i = idx.get(ymOf(t.date ?? "")); if (i != null) per.get(t.accountId!)![i]! += num(t.amount) / 100; }
  const ranked = cards.map((a) => [a, total(per.get(a.id)!)] as [Acc, number]).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]);
  const top = ranked.slice(0, 5).map(([a]) => [a, per.get(a.id)!] as [Acc, number[]]), rest = ranked.slice(5);
  const others = rest.length ? M.map((_, i) => sumBy(rest, ([a]) => per.get(a.id)![i]!)) : null, all = [...top.map(([, v]) => v), ...(others ? [others] : [])];
  return { top, others, total: M.map((_, i) => sumBy(all, (v) => v[i]!)) };
}
/** How much of each card's limit is used (percent), the fullest first, and all of them together. */
export function cardLimits(d: MoneyData, bal: Map<string, Paise>): { rows: { a: Acc; o: Paise; l: Paise; p: number }[]; limit: Paise; owed: Paise } {
  const rows = shownCards(d).filter((a) => num(a.limit) > 0).map((a) => { const o = Math.max(0, -(bal.get(a.id) || 0)); return { a, o, l: num(a.limit), p: o / num(a.limit) * 100 }; }).sort((x, y) => y.p - x.p);
  return { rows, limit: sumBy(rows, (x) => x.l), owed: sumBy(rows, (x) => x.o) };
}
/** One atom's share of the interest its account got in a month. */
export const atomInterest = (d: MoneyData, a: AtomAcc, id: string, mon: YM): Paise =>
  sumBy(d.live<AtomTxn>("txns").filter((t) => t.accountId === a.id && t.split && ymOf(t.date ?? "") === mon), (t) => num(t.split![id]));

/* ---------- net worth ---------- */
type NetWorth = ReturnType<typeof netWorth>;
/** Net worth's two sides, and what's left out of it. */
export const ownOwe = (nw: NetWorth): { own: Paise; owe: Paise; left: Paise } => ({ own: nw.banks + nw.inv + nw.prop, owe: nw.loans + nw.cards, left: nw.excluded + nw.propOff });
export interface NwPoint { ym: YM; total: Paise; banks: Paise; inv: Paise; prop: Paise; cards: Paise; loans: Paise; est: boolean; live?: boolean }
interface Snap extends Rec { ym: YM; total?: Paise; banks?: Paise; inv?: Paise; prop?: Paise; cards?: Paise; loans?: Paise }
type T0 = Rec & { type?: string; date?: Day; paidBy?: string; instrument?: string; amount?: Paise; act?: string; part?: string };
export function nwHistory(d: MoneyData): NwPoint[] {
  return d.memo("nwh", () => {
    const now = ymOf(d.today), snaps = new Map(d.live<Snap>("snaps").map((s) => [s.ym, s]));
    const tx = d.live<T0>("txns").filter((t) => !t.paidBy && t.type !== "carry").sort((a, b) => newerFirst(String(a.date), String(b.date)));
    const first = tx.length ? ymOf(tx[tx.length - 1]!.date ?? "") : now, start = [first, addM(now, -60)].sort()[1]!;
    const accs = d.live<Acc>("accounts").filter(countsAcc), bal = balances(d), cur = new Map(accs.map((a) => [a.id, bal.get(a.id) || 0]));
    const H = d.live<Holding>("holdings").filter((h) => !h.excludeNW).map((h) => ({ h, x: holdingSum(d, h), k: String(h.instrument || h.name).trim().toLowerCase(), inv: 0 }));
    for (const z of H) z.inv = z.x.inv;
    const out: NwPoint[] = [];
    let j = 0;
    const nw = netWorth(d);
    out.push({ ym: now, total: nw.total, banks: nw.banks, inv: nw.inv, prop: nw.prop, cards: nw.cards, loans: nw.loans, est: false, live: true });
    for (let ym = addM(now, -1); ym >= start; ym = addM(ym, -1)) {
      const end = lastDay(ym);
      while (j < tx.length && (tx[j]!.date ?? "") > end) {
        const t = tx[j++]!;
        for (const a of accs) { const e = accEff(a.id, t as Parameters<typeof accEff>[1]); if (e) cur.set(a.id, cur.get(a.id)! - e); }
        if (t.type === "investment") { const k = String(t.instrument || "").trim().toLowerCase(); for (const z of H) if (z.k === k) z.inv -= invNet(t) * ((t as { sale?: boolean }).sale && z.x.value > 0 ? z.x.inv / z.x.value : 1); }
      }
      const s = snaps.get(ym);
      if (s) { out.push({ ym, total: num(s.total), banks: num(s.banks), inv: num(s.inv), prop: num(s.prop), cards: num(s.cards), loans: num(s.loans), est: false }); continue; }
      let banks = 0, cards = 0;
      for (const a of accs) { const v = cur.get(a.id)!; if (a.type === "card") cards += Math.max(0, -v); else banks += v; }
      let inv = 0;
      for (const z of H) { const hp = (z.h.history ?? []).filter((p) => (p.date ?? "") <= end).pop(); inv += hp ? num(hp.value) : z.x.inv > 0 ? Math.max(0, z.inv) * (z.x.value / z.x.inv) : z.x.value; }
      let loans = 0;
      for (const l of d.live<Loan>("loans")) {
        if (l.closedOn && l.closedOn <= ym) continue;
        const b = bankOf(l), sc = schedule(d, l), nx = addM(ym, 1);
        if (b && sc) loans += bankOut(d, l, nx);
        if (!isEmiLike(kindOf(l))) {
          const lt = loanTx(d, l.id).filter((t) => t.part !== "bank"), f0 = lt.map((t) => t.date ?? "").sort()[0], upto = f0 && end < f0 ? f0 : end;
          let o2 = 0;
          for (const t of lt) if ((t.date ?? "") <= upto) { if (t.act === "borrow") o2 += num(t.amount); else if (t.act === "repay") o2 -= num(t.amount); }
          loans += Math.max(0, o2);
        }
      }
      const prop = sumBy(propList(d), (p) => propNwAt(d, p, end));
      out.push({ ym, total: banks + inv + prop - cards - loans, banks, inv, prop, cards, loans, est: true });
    }
    return out.reverse();
  });
}
/** Where the money is: banks, each kind of investment, property. */
export function whereItIs(H: HoldingRow[], nw: NetWorth): { parts: [string, Paise][]; total: Paise } {
  const parts: [string, Paise][] = [["Banks", Math.max(0, nw.banks)]];
  for (const ty of INV_TYPES) { const v = sumBy(H.filter(([h]) => h.type === ty && !h.excludeNW), ([, x]) => x.value); if (v > 50) parts.push([ty, v]); }
  if (nw.prop > 50) parts.push(["Property", nw.prop]);
  return { parts, total: sumBy(parts, ([, v]) => v) };
}

/* ---------- investments ---------- */
export type HoldingRow = [Holding, HoldingSum];
export const holdings = (d: MoneyData): HoldingRow[] => d.live<Holding>("holdings").map((h) => [h, holdingSum(d, h)] as HoldingRow);
/** Worth now, what was put in, and the gain (rupees and percent), without what's kept out of net worth. */
export function investTotal(H: HoldingRow[]): { value: Paise; inv: Paise; gain: Paise; pct: number } {
  const on = H.filter(([h]) => !h.excludeNW), value = sumBy(on, ([, x]) => x.value), inv = sumBy(on, ([, x]) => x.inv), gain = value - inv;
  return { value, inv, gain, pct: inv > 0 ? gain / inv * 100 : 0 };
}
/** One kind of investment: its holdings, the largest first, and their totals (all of them, also those not in net worth). */
export function typeGroup(H: HoldingRow[], type: string): { rows: HoldingRow[]; value: Paise; inv: Paise; gain: Paise; pct: number | null } {
  const rows = H.filter(([h]) => h.type === type).sort((a, b) => b[1].value - a[1].value), value = sumBy(rows, ([, x]) => x.value), inv = sumBy(rows, ([, x]) => x.inv);
  return { rows, value, inv, gain: value - inv, pct: inv > 0 ? (value - inv) / inv * 100 : null };
}
/** Value by kind, in rupees, for the chart: the largest five and the rest. */
export function byType(H: HoldingRow[]): { top: [string, number][]; total: number } {
  const by = new Map<string, number>();
  for (const [h, x] of H) if (!h.excludeNW && x.value > 50) by.set(String(h.type), (by.get(String(h.type)) || 0) + x.value / 100);
  const top = topN([...by.entries()], 6);
  return { top, total: sumBy(top, ([, v]) => v) };
}
/** What was put in each month, in rupees, and the average of the months that are over. */
export function putIn(d: MoneyData, M: YM[]): { values: number[]; average: number } {
  const now = ymOf(d.today), values = M.map((ym) => Math.max(0, monthFigures(d, ym).investment) / 100), done = M.filter((m) => m < now).length;
  return { values, average: done ? total(values.slice(0, -1)) / done : 0 };
}

/* ---------- loans ---------- */
const loanRows = (d: MoneyData): LoanX[] => d.live<LoanX[0]>("loans").map((l) => [l, loanSum(d, l)] as LoanX);
/** The open loans, all that's owed on them and their EMIs a month. */
export function openLoans(d: MoneyData): { open: LoanX[]; owed: Paise; emi: Paise } {
  const open = loanRows(d).filter(([l, x]) => !isClosed(d, l, x));
  return { open, owed: sumBy(open, ([, y]) => y.out), emi: sumBy(open, ([, y]) => num(y.emiNow) || 0) };
}
/** Every loan, the largest first, with what's owed in all and the EMIs of those still owing. */
export function allLoans(d: MoneyData): { all: LoanX[]; owed: Paise; emi: Paise } {
  const all = loanRows(d).sort((a, b) => b[1].out - a[1].out);
  return { all, owed: sumBy(all, ([, y]) => y.out), emi: sumBy(all, ([, y]) => (y.out > 50 ? y.emiNow : 0)) };
}
export interface PayItem { id: string; loan: LoanX[0]; name: string; bal: Paise; rate: number; min: Paise }
export function payoffLoans(d: MoneyData): PayItem[] {
  const out: PayItem[] = [];
  for (const l of d.live<LoanX[0]>("loans")) {
    const x = loanSum(d, l);
    if (isClosed(d, l, x) || x.out <= 50) continue;
    const k = x.k;
    if (isEmiLike(k) || k === "hybrid") { if (x.bank > 50) out.push({ id: l.id + ":b", loan: l, name: k === "hybrid" ? `${l.name} (bank part)` : String(l.name), bal: x.bank, rate: x.rateNow || 0, min: x.emiNow || 0 }); }
    if (!isEmiLike(k)) {
      const own = x.own.out + (x.missed || 0);
      if (own > 50) {
        const mp = sumBy((l.plans ?? []).filter((p) => p.freq === "monthly" && (!p.end || p.end >= ymOf(d.today))), (p) => num(p.amount));
        out.push({ id: l.id + ":o", loan: l, name: k === "hybrid" ? `${l.name} (own money${x.missed > 50 ? " + missed EMIs" : ""})` : String(l.name), bal: own, rate: 0, min: mp });
      }
    }
  }
  return out;
}
export function runPayoff(d: MoneyData, L: PayItem[], extra: Paise, lump: Paise, order: string) {
  const now = ymOf(d.today), A = L.map((x) => ({ ...x, b: x.bal, int: 0, end: null as YM | null })), tl: { ym: YM; tot: number }[] = [];
  const pri = order === "snow" ? [...A].sort((p, q) => p.b - q.b || q.rate - p.rate) : [...A].sort((p, q) => q.rate - p.rate || p.b - q.b);
  let freed = 0, oneOff = lump || 0;
  // a bank loan's balance is the month's opening one, so this month's EMI is still to come (9 Dec 2026: the plan
  // started next month and ended a month late)
  for (const a of A) if (a.id.endsWith(":b") && a.b > 50) {
    const it = a.b * a.rate / 1200; a.int += it; a.b += it - Math.min(a.min, a.b + it);
    if (a.b <= 50) { a.end = now; a.b = 0; if (order !== "none") freed += a.min; }
  }
  for (let i = 0; i < 480; i++) {
    const ym = addM(now, i + 1);
    let pool = (order === "none" ? 0 : extra + freed) + oneOff;
    oneOff = 0;
    for (const a of A) { if (a.b <= 50) continue; const it = a.b * a.rate / 1200; a.int += it; a.b += it; const p = Math.min(a.min, a.b); a.b -= p; }
    for (const a of pri) { if (pool <= 50) break; if (a.b <= 50) continue; const p = Math.min(pool, a.b); a.b -= p; pool -= p; }
    for (const a of A) if (a.b <= 50 && !a.end) { a.end = ym; a.b = 0; if (order !== "none") freed += a.min; }
    tl.push({ ym, tot: sumBy(A, (a) => a.b) });
    if (A.every((a) => a.b <= 50)) break;
  }
  const bank = A.filter((a) => a.rate > 0);
  return { A, tl, end: A.every((a) => a.end) ? A.reduce((m, a) => (a.end! > m ? a.end! : m), "") : null, int: sumBy(A, (a) => a.int),
    /** When the last loan with interest ends; null while one of them never does. */
    bankEnd: bank.reduce((m: YM | null, a) => (!a.end || !m ? null : a.end > m ? a.end : m), bank[0]?.end || null) };
}
/* ---------- property ---------- */
export function propTotals(d: MoneyData): { props: [Property, ReturnType<typeof propCalc>][]; own: Paise; owedBank: Paise; owedFam: Paise; inNetWorth: Paise } {
  const props = propList(d).map((p) => [p, propCalc(d, p)] as [Property, ReturnType<typeof propCalc>]);
  return { props, own: sumBy(props, ([, c]) => c.own), owedBank: sumBy(props, ([, c]) => c.owedBank), owedFam: sumBy(props, ([, c]) => c.owedFam), inNetWorth: propNw(d).on };
}
/** Investments whose value is more than a month old, not set, or waits for a dollar rate. */
export const isStale = (x: { age: number | null; fxMissing?: boolean }): boolean => x.age === null || x.age > 31 || !!x.fxMissing;
export function staleValues(d: MoneyData): { left: string[]; of: number } | null {
  const H = holdings(d); return H.length ? { left: H.filter(([, x]) => isStale(x)).map(([h]) => String(h.name)), of: H.length } : null;
}
