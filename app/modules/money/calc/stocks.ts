/** Stocks' figures, worked out once for every page and both designs: what a broker holds, profits, dividends, US stocks. Nothing here draws. */
import { num, type MoneyData, type Paise } from "./data.ts";
import { holdGains, isLong, slabOf, taxOn, yearGains, type GHold, type HoldGains, type Sold } from "./gains.ts";
import { fyOf, holdingSum, type HoldingSum } from "./invest.ts";
import { divRows, type DivRow } from "./kitediv.ts";
import { allDivs } from "./kitelink.ts";
import { usDivs, usInr } from "./tax.ts";
import { sbiRate } from "./sbi.ts";
import { depKey, depRate, usHolds, type UsRec, type UsSite, type UsWork } from "./us.ts";
import { inrOf, type CaPack } from "./usca.ts";
import { sumBy, total } from "./lists.ts";

/** Units still held, over every purchase. */
export const unitsLeft = (g: Pick<HoldGains, "lots">): number => sumBy(g.lots, (l) => l.q);
/** What a sale made: received less what those units cost. */
export const saleGain = (S: Sold[]): Paise => S.reduce((a, x) => a + x.got - x.cost, 0);
/** What's still held of these, the largest first, with their value and what was paid. */
export function heldNow(d: MoneyData, L: GHold[]): { rows: (readonly [GHold, HoldingSum])[]; value: Paise; inv: Paise } {
  const rows = L.map((h) => [h, holdingSum(d, h)] as const).filter(([, x]) => x.units > 1e-6).sort((a, b) => b[1].value - a[1].value);
  return { rows, value: sumBy(rows, ([, x]) => x.value), inv: sumBy(rows, ([, x]) => x.inv) };
}

/* ---------- dividends ---------- */
export const divsTotal = (L: DivRow[]): Paise => sumBy(L, (r) => r.x.amt);
/** A stock's dividends: the bank's entries, those kept in dollars, and its part of a bigger entry; the total ever and this tax year's (dollars too). */
export function divTotals(d: MoneyData, hid: string) {
  const fy = fyOf(d.today), bank = allDivs(d).filter((x) => x.hid === hid), dollars = usDivs(d).filter((x) => x.hold === hid);
  const parts = divRows(d).filter((r) => r.part && r.tx && r.hold?.id === hid && !bank.some((x) => x.t.id === r.tx!.id));
  const add = (P: typeof parts, A: typeof bank, U: typeof dollars): Paise => divsTotal(P) + sumBy(A, (x) => num(x.t.amount)) + sumBy(U, usInr);
  const now = dollars.filter((x) => fyOf(x.date ?? "") === fy);
  return { bank, dollars, parts, all: add(parts, bank, dollars), year: add(parts.filter((r) => fyOf(r.tx!.date!) === fy), bank.filter((x) => fyOf(x.t.date ?? "") === fy), now), usd: sumBy(now, (x) => num(x.usd)) };
}

/* ---------- US stocks (Vested, INDmoney) ---------- */
/** What a US broker holds now and this tax year: value, how much of the gain is the shares and how much the dollar, tax if sold today, dividends and charges. */
export function usFigures(d: MoneyData, s: UsSite, r: UsRec, W: UsWork) {
  const mine = usHolds(d, s), rows = mine.map((h) => ({ h, x: holdingSum(d, h as never), g: holdGains(d, h as unknown as GHold) })).filter((a) => a.x.units > 1e-6).sort((a, b) => b.x.value - a.x.value);
  const value = sumBy(rows, (a) => a.x.value), inv = sumBy(rows, (a) => a.x.inv), fx = num(rows[0]?.h.fx), cost = sumBy(rows, (a) => num(a.h.usdCost)), value$ = fx ? value / 100 / fx : 0, shares = Math.round((value$ - cost) * fx * 100);
  let lt = 0, st = 0; for (const { g } of rows) for (const l of g.lots) { const p = l.q * (g.price - l.p); if (isLong("us", l.d, d.today)) lt += p; else st += p; }
  const Y = yearGains(d), slab = slabOf(d), tax = taxOn({ ...Y.b, lt: Y.b.lt + lt, slab: Y.b.slab + st }, slab) - Y.tax, fy = fyOf(d.today), at = (x: string): number => sbiRate(d, x)?.rate ?? fx;
  const D = W.divs.filter((x) => fyOf(x.d) === fy), names = new Set(mine.map((h) => h.id));
  return { rows, value, inv, fx, value$, shares, lt, st, tax,
    sold: Y.rows.filter((x) => names.has(x.hid) || (!x.hid && W.trades.some((t) => t.side === "sell" && t.sym === x.name && t.d === x.d))), payouts: W.trades.filter((t) => t.payout && fyOf(t.d) === fy),
    divs: { usd: sumBy(D, (x) => x.usd), inr: sumBy(D, (x) => x.usd * at(x.d)), tax: sumBy(D, (x) => x.tax), taxInr: sumBy(D, (x) => x.tax * at(x.d)) },
    charges: sumBy(W.deps, (l) => num(r.dep[depKey(l)]?.gst) / 100) - sumBy(W.fees, (l) => l.amt * (depRate(r.dep[depKey(W.deps[0] ?? l)], W.deps[0] ?? l) || at(l.d))) };
}
/** For the CA: dollars on their days as rupees at SBI's rate, together. */
export const inrTotal = (P: CaPack, L: { usd: number; on: string }[]): number => sumBy(L, (x) => inrOf(P, x));
/** For the CA: each sale's gain in rupees, and the short-term and long-term totals. */
export function caGains(P: CaPack): { each: number[]; short: number; long: number } {
  const each = P.gains.map((x) => inrOf(P, x.got) - inrOf(P, x.cost));
  return { each, short: total(each.filter((_, i) => !P.gains[i]!.long)), long: total(each.filter((_, i) => P.gains[i]!.long)) };
}
