/** Small sums over lists, the same for every page and both designs. */
import { addM, ymOf, type YM } from "./dates.ts";
import { num, type MoneyData, type Paise } from "./data.ts";

/** Adds up one figure of each item, in the list's order. `f` gets the item alone: given its place too, a function whose second
 *  value means something else (usInr) would add up wrongly (caught by taxflow, 31 Dec 2026). */
export const sumBy = <T>(list: readonly T[], f: (x: T) => number): number => list.reduce((a, x) => a + f(x), 0);
/** Plain total of a list of figures. */
export const total = (list: readonly number[]): number => sumBy(list, (x) => x);
/** The amounts of some entries, added up. */
export const entriesTotal = (ts: readonly { amount?: Paise }[]): Paise => sumBy(ts, (t) => num(t.amount));
/** The last n months, up to this one (or `end`). */
export const lastMonths = (d: MoneyData, n: number, end: YM = ymOf(d.today)): YM[] => Array.from({ length: n }, (_, i) => addM(end, i - n + 1));
/** The largest n-1 and "Other" for the rest: the parts always add up to the whole. */
export function topN(entries: [string, number][], n = 6): [string, number][] {
  const s = [...entries].filter((e) => e[1] > 0.005).sort((a, b) => b[1] - a[1]);
  if (s.length <= n) return s;
  return [...s.slice(0, n - 1), ["__other", sumBy(s.slice(n - 1), (e) => e[1])]];
}
/** The kinds of investment, in the order they're listed. */
export const INV_TYPES = ["Mutual Fund", "Stock", "US Stocks", "PPF", "NPS", "EPF", "Gold", "FD / RD", "Bonds", "Real estate", "Other"];
