/**
 * The year's income tax, new regime against old (approved mockups, 26 Dec 2026). An estimate to plan with, for a resident under
 * 60 with salary, interest, dividends and gains. Tax year 2026-27 (Income-tax Act 2025). Paise throughout. Left out: surcharge
 * (above ₹50 lakh), other income such as rent, and losses from earlier years.
 */
import { num, type MoneyData, type Paise, type Rec, type Txn } from "./data.ts";
import { ymOf } from "./dates.ts";
import { catName, paidMap, planFor } from "./plan.ts";
import { divTax } from "./kitediv.ts";
import { allDivs } from "./kitelink.ts";
import { cutOf, cuts, INTEREST_CUT, isPpf, ownPaid, type CutKind, afterLoss, lossIn, moreInt } from "./taxdetails.ts";
import { isDividend, LT_FREE, netOf as netGains, yearGains, type Buckets, type GHold } from "./gains.ts";
import { epfTaxable } from "./epftax.ts";
import { fyOf } from "./invest.ts";
import { fyMonths, mealFree, NEW_SLABS, NEW_STD, payYear } from "./salary.ts";

const OLD_SLABS: [Paise, number][] = [[25000000, 0], [50000000, 0.05], [100000000, 0.2], [Infinity, 0.3]];
const bySlab = (x: number, S: [number, number][]): number => { let t = 0, a = 0; for (const [to, r] of S) { if (x > a) t += (Math.min(x, to) - a) * r; a = to; } return t; };
/** Tax with cess on ordinary income `inc` and the year's gains. The rebate never covers tax on gains; relief just above it. */
export function regimeTax(inc: number, g: Buckets, old: boolean): { tax: number; total: number } {
  const S = old ? OLD_SLABS : NEW_SLABS, b = netGains(g, 0.3), free = S[0]![0], limit = old ? 50000000 : 120000000, n = Math.max(0, inc) + b.slab, total = n + b.st20 + b.ltFree + b.lt;
  let t = bySlab(n, S);
  if (total <= limit) t = 0; else if (!old && n <= total && t > total - limit) t = Math.min(t, total - limit);
  // what the ordinary income leaves of the no-tax slab comes off the gains
  let room = Math.max(0, free - n); const use = (v: number): number => { const u = Math.min(room, v); room -= u; return v - u; };
  t += use(b.st20) * 0.2 + use(b.lt) * 0.125 + Math.max(0, use(b.ltFree) - LT_FREE) * 0.125;
  return { tax: Math.round(t * 1.04), total };
}

export interface TaxYearRec extends Rec { hra?: Paise; tds?: Paise; advance?: Paise }
export const taxYearRec = (d: MoneyData, fy: number): TaxYearRec => { const r = d.byId<TaxYearRec>("settings", `taxyear:${fy}`); return r && !r.deleted ? r : { id: `taxyear:${fy}` }; };
/** A US dividend in dollars, kept with the broker (udiv:…). `rate`: rupees a dollar. */
export interface UsDiv extends Rec { hold?: string; date?: string; usd?: number; usTax?: number; rate?: number }
export const usDivs = (d: MoneyData): UsDiv[] => d.live<UsDiv>("settings").filter((r) => r.id.startsWith("udiv:")).sort((a, b) => String(b.date).localeCompare(String(a.date)));
export const usInr = (x: UsDiv, v = num(x.usd)): Paise => Math.round(v * num(x.rate) * 100);

const isInterest = (d: MoneyData, id: string | undefined): boolean => { const c = id ? d.byId<Rec & { name?: string; parentId?: string }>("categories", id) : undefined; return !!c && (/interest/i.test(String(c.name)) || (!!c.parentId && /interest/i.test(catName(d, c.parentId)))); };
export interface IntRow { acc: string; /** what it came from when that isn't a bank balance: Bonds, FD / RD */ of?: string; got: Paise; due: Paise }
/** The kind inside an Interest category that isn't a bank's own interest, by its name. */
const intKind = (d: MoneyData, id: string | undefined): string => { const c = id ? d.byId<Rec & { name?: string; parentId?: string }>("categories", id) : undefined, n = String(c?.name ?? ""); return !c?.parentId || /interest|sav|bank/i.test(n) ? "" : n; };
/** Every interest entry of the year that is taxed. */
export const interestTxns = (d: MoneyData, fy: number): (Txn & { categoryId?: string; paidBy?: string; note?: string })[] => d.live<Txn & { categoryId?: string; paidBy?: string; note?: string }>("txns").filter((t) => t.type === "income" && !t.paidBy && fyOf(t.date ?? "") === fy && isInterest(d, t.categoryId) && !isDividend(d, t) && !isPpf(d, t));
/** Interest by account: recorded this tax year, and still planned until March. PPF interest isn't taxed, so it isn't here (2 Jan 2027). */
export function interestYear(d: MoneyData, fy: number): IntRow[] {
  const R = new Map<string, IntRow>(), at = (a: string, id?: string): IntRow => { const of = intKind(d, id), k = `${a}|${of}`; if (!R.has(k)) R.set(k, { acc: a, ...(of ? { of } : {}), got: 0, due: 0 }); return R.get(k)!; };
  for (const t of interestTxns(d, fy)) at(t.accountId ?? "", t.categoryId).got += num(t.amount);
  const paid = paidMap(d), now = ymOf(d.today);
  for (const ym of fyMonths(fy)) if (ym >= now) for (const it of planFor(d, ym)) if (it.type === "income" && !paid.has(it.key) && isInterest(d, it.categoryId ?? undefined) && !isPpf(d, it as { categoryId?: string; accountId?: string })) at((it as { accountId?: string }).accountId ?? "", it.categoryId ?? undefined).due += num(it.amount);
  for (const x of moreInt(d, fy)) { const of = String(x.from ?? "Other"), k = `+|${of}`; if (!R.has(k)) R.set(k, { acc: "", of, got: 0, due: 0 }); R.get(k)!.got += num(x.amount); }
  return [...R.values()].filter((r) => r.got + r.due > 0).sort((a, b) => b.got + b.due - a.got - a.due);
}

export interface TaxYear {
  fy: number; salary: Paise; /** the meal card's part of it that isn't taxed in the cheaper regime, and in the new one */ meal: Paise; mealNew: Paise; /** all that went to the card */ card: Paise; slips: number; est: number; epf: Paise; pt: Paise; interest: Paise; indDiv: Paise; usDiv: Paise; usTax: Paise; epfInt: Paise; gains: Buckets; /** the gains that are taxed: after losses, also those of earlier years */ taxGains: Buckets; lossSt: Paise; lossLt: Paise; lt: Paise; st: Paise;
  newTax: Paise; oldTax: Paise; oldDed: Paise; best: "new" | "old"; tax: Paise; tds: Paise; tdsDone: Paise; other: Paise; advance: Paise; credit: Paise; left: Paise;
}
/** `ded`: the old regime's deductions besides EPF and professional tax, as Insights › Year › Tax finds them (EPF under 80C is in it). */
export function taxYear(d: MoneyData, fy: number, ded: (epf: Paise) => Paise): TaxYear {
  const M = payYear(d, fy), sum = (f: (m: (typeof M)[number]) => number): number => M.reduce((a, m) => a + f(m), 0), now = ymOf(d.today), Y = taxYearRec(d, fy);
  const C = cuts(d, fy), salary = sum((m) => m.gross), card = sum((m) => num(m.meal)), mealNew = mealFree(fy, false, card), epf = sum((m) => m.epf), pt = sum((m) => m.pt), interest = interestYear(d, fy).reduce((a, r) => a + r.got + r.due, 0) + cutOf(C, INTEREST_CUT);
  let indDiv = 0, usDiv = 0, usTax = 0;
  for (const x of allDivs(d)) if (fyOf(x.t.date ?? "") === fy) { if (x.hid && d.byId<GHold>("holdings", x.hid)?.type === "US Stocks") usDiv += num(x.t.amount); else indDiv += num(x.t.amount); }
  const KD = divTax(d, fy, new Set(allDivs(d).map((x) => x.t.id))); indDiv += KD.more;   // the full amount of Kite's dividends, before the companies' tax
  for (const x of usDivs(d)) if (fyOf(x.date ?? "") === fy) { usDiv += usInr(x); usTax += usInr(x, num(x.usTax)); }
  const g = yearGains(d, fy), epfInt = epfTaxable(d, fy), rest = interest + indDiv + usDiv + epfInt, AL = afterLoss(netGains(g.b, 0.3), lossIn(d, fy)), net = AL.b;
  const nw = regimeTax(Math.max(0, salary - mealNew - NEW_STD) + rest, net, false), oldDed = Math.round(Math.min(salary - card, 5000000 + pt) + ded(epf) + num(Y.hra) + Math.min(1000000, interest)), od = regimeTax(Math.max(0, salary - card + rest - oldDed), net, true);
  const best = od.tax < nw.tax ? "old" : "new", meal = mealFree(fy, best === "old", card), tax = Math.min(nw.tax, od.tax), total = (best === "old" ? od : nw).total;
  // the tax of a bonus still to come is taken as cut from it by the employer
  const due = sum((m) => m.bonusDue), bonusTax = due > 0 ? nw.tax - regimeTax(Math.max(0, salary - mealNew - due - NEW_STD) + rest, net, false).tax : 0;
  const tds = sum((m) => m.tds) + bonusTax, credit = total > 0 ? Math.round(Math.min(usTax, (usDiv * tax) / total)) : 0, DIV: CutKind[] = ["div", "reitInt", "reitDiv", "reitOth"], divCut = cutOf(C, DIV), other = Math.max(num(Y.tds), Math.max(KD.tds, divCut) + C.reduce((a, r) => a + num(r.tax), 0) - divCut), advance = Math.max(num(Y.advance), ownPaid(d, fy).reduce((a, r) => a + num(r.amount), 0));
  return { fy, salary, meal, mealNew, card, slips: M.filter((m) => m.kind === "payslip" || m.kind === "hand").length, est: M.filter((m) => m.kind === "estimate").length, epf, pt, interest, indDiv, usDiv, usTax, epfInt, gains: g.b, taxGains: net, lossSt: AL.st, lossLt: AL.lt, lt: net.ltFree + net.lt, st: net.st20 + net.slab,
    newTax: nw.tax, oldTax: od.tax, oldDed, best, tax, tds, tdsDone: M.filter((m) => m.kind !== "estimate" && m.ym <= now).reduce((a, m) => a + m.tds, 0), other, advance, credit, left: tax - tds - other - advance - credit };
}
/** The extra tax of `x` more income in the year (new regime); undefined with no salary known. */
export function extraTax(d: MoneyData, fy: number, x: Paise): Paise | undefined {
  const T = taxYear(d, fy, () => 0); if (!(T.salary > 0)) return undefined;
  const inc = Math.max(0, T.salary - T.mealNew - NEW_STD) + T.interest + T.indDiv + T.usDiv + T.epfInt; return Math.max(0, regimeTax(inc + x, T.taxGains, false).tax - T.newTax);
}
/** The next advance-tax date and the share due by then; "" once the year's last one (15 March) has passed. */
export function advanceDue(d: MoneyData, fy: number): { date: string; share: number } {
  for (const [m, s] of [[`${fy}-06-15`, 0.15], [`${fy}-09-15`, 0.45], [`${fy}-12-15`, 0.75], [`${fy + 1}-03-15`, 1]] as [string, number][]) if (d.today <= m) return { date: m, share: s };
  return { date: "", share: 1 };
}
/** The year's tax already paid or being cut: by the company, by others and yourself, and in the US (as far as India gives credit for it). */
export const taxPaid = (T: TaxYear): { company: Paise; you: Paise; us: Paise; total: Paise } => ({ company: T.tds, you: T.other + T.advance, us: T.credit, total: T.tds + T.other + T.advance + T.credit });
