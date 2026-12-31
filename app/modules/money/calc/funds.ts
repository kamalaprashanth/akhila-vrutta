/** EPF and PPF year by year, worked out once for every page and both designs. In paise. Nothing here draws. */
import type { Paise } from "./data.ts";
import type { epfCalc, ppfCalc } from "./invest.ts";
import { fyOf } from "./invest.ts";
import type { SlipRow } from "./epftax.ts";
import { sumBy } from "./lists.ts";

type Epf = NonNullable<ReturnType<typeof epfCalc>>;
export type EpfRow = Epf["rows"][number] & { k: string; wm?: string; d?: string; from?: string; note?: string; manual?: boolean; mid?: string; internal?: boolean; fy: number };
/** Your share or your employer's: every account, what you added by hand (withdrawals taken off) and the months still expected. */
export const epfShareOf = (e: Epf, k: "emp" | "er"): Paise =>
  sumBy(e.accs, (x) => x[k]) + sumBy(e.manual as EpfRow[], (r) => (r.k === "wd" ? -1 : 1) * r[k]) + sumBy(e.expected as EpfRow[], (r) => r[k]);
/** Each year: what you and your employer put in, the interest, what was taken out (minus), and all of it together. */
export function epfYears(e: Epf): { fys: number[]; you: Paise[]; er: Paise[]; interest: Paise[]; out: Paise[]; net: Paise[] } {
  const rows = e.rows as EpfRow[], ints = e.ints as EpfRow[], fys = [...new Set([...rows.map((r) => r.fy), ...ints.map((x) => x.fy)])].sort((a, b) => a - b);
  const by = (f: (r: EpfRow) => boolean, k: "emp" | "er"): number[] => fys.map((y) => sumBy(rows.filter((r) => r.fy === y && f(r)), (r) => r[k]));
  const isC = (r: EpfRow): boolean => r.k === "cont" || r.k === "ipr" || (r.k === "tin" && !r.internal), isW = (r: EpfRow): boolean => r.k === "wd";
  const you = by(isC, "emp"), er = by(isC, "er"), interest = fys.map((y) => sumBy(ints.filter((x) => x.fy === y), (x) => x.emp + x.er)), a = by(isW, "emp"), b = by(isW, "er"), out = fys.map((_, i) => -(a[i]! + b[i]!));
  return { fys, you, er, interest, out, net: fys.map((_, i) => you[i]! + er[i]! + interest[i]! + out[i]!) };
}
/** One year's lines, newest first; this year has the months still expected too. */
export function epfEntryRows(e: Epf, fy: number): EpfRow[] {
  const nowFy = e.fyNow;
  return (e.rows as EpfRow[]).filter((r) => r.fy === fy).concat(fy === nowFy ? (e.expected as EpfRow[]).map((r) => ({ ...r, fy })) : []).concat((e.ints as EpfRow[]).filter((x) => x.fy === fy).map((x) => ({ ...x, k: "int" })))
    .sort((a, b) => (b.d || "").localeCompare(a.d || "") || (a.k === "int" ? -1 : 1));
}
/** What a year's lines add up to: paid in, interest, taken out. */
export function epfYear(rows: EpfRow[]): { paidIn: Paise; interest: Paise; out: Paise } {
  const of = (...k: string[]): Paise => sumBy(rows.filter((r) => k.includes(r.k)), (r) => r.emp + r.er);
  return { paidIn: of("cont", "ipr", "exp"), interest: of("int"), out: of("wd") };
}
/** Payslips against the passbook, for the months both have: each side's total and what's short. */
export function slipTotals(R: SlipRow[]): { rows: SlipRow[]; slip: Paise; book: Paise; short: Paise } {
  const P = R.filter((r) => r.slip !== null && r.st !== "wait"), slip = sumBy(P, (r) => r.slip!), book = sumBy(P, (r) => (r.st === "vpf" || r.st === "more" ? r.slip! : r.book ?? 0));
  return { rows: P, slip, book, short: slip - book };
}

type Ppf = NonNullable<ReturnType<typeof ppfCalc>>;
/** One PPF year: deposited, and interest. */
export function ppfYear(p: Ppf, fy: number): { dep: Paise; interest: Paise } {
  const rows = (p.rows as { k: string; d: string; amt: Paise }[]).filter((r) => fyOf(r.d) === fy), of = (k: string): Paise => sumBy(rows.filter((r) => r.k === k), (r) => r.amt);
  return { dep: of("dep"), interest: of("int") };
}
export function ppfYears(p: Ppf, fys: number[]): { dep: Paise[]; interest: Paise[]; both: Paise[] } {
  const Y = fys.map((y) => ppfYear(p, y));
  return { dep: Y.map((y) => y.dep), interest: Y.map((y) => y.interest), both: Y.map((y) => y.dep + y.interest) };
}
