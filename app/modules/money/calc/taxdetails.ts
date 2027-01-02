/**
 * What the return asks that no bank entry has (approved 2 Jan 2027): tax cut by others with their TAN, tax paid by yourself with its
 * challan, things sold outside the brokers' files, your employer, and your answers to the tax site's questions. Kept in "settings";
 * never a PAN or an account number. In paise. Nothing here draws.
 */
import { num, type MoneyData, type Paise, type Rec, type Txn } from "./data.ts";
import { epfC, epfShare } from "./epftax.ts";
import { ppfYear } from "./funds.ts";
import type { Buckets } from "./gains.ts";
import { fyOf, ppfCalc, type Holding } from "./invest.ts";

export type CutKind = "savings" | "fd" | "bond" | "reitInt" | "reitDiv" | "reitOth" | "div" | "other";
export const CUT_LBL: Record<CutKind, string> = { savings: "Savings interest", fd: "Fixed deposit interest", bond: "Bond interest", div: "Dividend", reitInt: "REIT, interest part", reitDiv: "REIT, dividend part", reitOth: "REIT, other part", other: "Other" };
export const SECTIONS: Record<CutKind, string> = { savings: "194A", fd: "194A", bond: "193", div: "194", reitInt: "194LBA", reitDiv: "194LBA", reitOth: "194LBA", other: "" };
/** A payment someone cut tax from, as on Form 16A: `income` is before the cut. */
export interface CutRec extends Rec { kind?: CutKind; from?: string; tan?: string; sec?: string; date?: string; income?: Paise; tax?: Paise }
/** Tax you paid yourself: advance tax, or what was left when filing. `fy`: the year it's for. */
export interface PaidRec extends Rec { kind?: "advance" | "self"; fy?: number; date?: string; bsr?: string; no?: string; amount?: Paise }
/** Something sold that no broker's file has, such as bonds. `listed`: a listed bond or gold fund is long-term after 12 months. */
export interface SaleRec extends Rec { name?: string; isin?: string; units?: number; bought?: string; sold?: string; got?: Paise; cost?: Paise; listed?: boolean }
export interface TaxInfo extends Rec { emp?: string; tan?: string; addr?: string; /** companies and brokers abroad: address and ZIP */ cos?: Record<string, string> }

/** Interest paid by someone who isn't an account here, or that a bank reported and didn't pay out. It counts for the tax and never touches a balance. */
export interface MoreInt extends Rec { kind?: "savings" | "fd" | "bond"; from?: string; date?: string; amount?: Paise }
/** A return as it was filed and accepted, from the tax office's order: what the year really came to, and the losses it carries forward. */
export interface DoneRec extends Rec { on?: string; salary?: Paise; other?: Paise; tax?: Paise; late?: Paise; cut?: Paise; paid?: Paise; lossSt?: Paise; lossLt?: Paise }

const all = <T extends Rec>(d: MoneyData, p: string): T[] => d.live<T>("settings").filter((r) => r.id.startsWith(p));
export const cuts = (d: MoneyData, fy: number): CutRec[] => all<CutRec>(d, "taxcut:").filter((r) => fyOf(String(r.date ?? "")) === fy).sort((a, b) => String(a.date).localeCompare(String(b.date)));
export const moreInt = (d: MoneyData, fy: number): MoreInt[] => all<MoreInt>(d, "taxinc:").filter((r) => fyOf(String(r.date ?? "")) === fy).sort((a, b) => num(b.amount) - num(a.amount));
export const doneRec = (d: MoneyData, fy: number): DoneRec | null => { const r = d.byId<DoneRec>("settings", `taxdone:${fy}`); return r && !r.deleted ? r : null; };
/** The losses last year's return carries into this year. */
export const lossIn = (d: MoneyData, fy: number): { st: Paise; lt: Paise } => { const r = doneRec(d, fy - 1); return { st: num(r?.lossSt), lt: num(r?.lossLt) }; };
/** This year's gains after them: a short-term loss comes off any gain, the highest taxed first; a long-term one only off long-term gains. */
export function afterLoss(b0: Buckets, l: { st: Paise; lt: Paise }): { b: Buckets; st: Paise; lt: Paise } {
  const b = { ...b0 }, use = (v: Paise, K: (keyof Buckets)[]): Paise => { let left = v; for (const k of K) { const u = Math.min(left, Math.max(0, b[k])); b[k] -= u; left -= u; } return v - left; };
  const lt = use(l.lt, ["lt", "ltFree"]), st = use(l.st, ["slab", "st20", "lt", "ltFree"]); return { b, st, lt };
}
export const ownPaid = (d: MoneyData, fy: number): PaidRec[] => all<PaidRec>(d, "taxpaid:").filter((r) => r.fy === fy).sort((a, b) => String(a.date).localeCompare(String(b.date)));
export const otherSales = (d: MoneyData): SaleRec[] => all<SaleRec>(d, "taxsale:").filter((r) => !!r.sold && !!r.bought);
export const taxInfo = (d: MoneyData): TaxInfo => { const r = d.byId<TaxInfo>("settings", "taxinfo"); return r && !r.deleted ? r : { id: "taxinfo" }; };
export const cutOf = (L: CutRec[], K: CutKind[]): Paise => L.filter((r) => K.includes(r.kind ?? "other")).reduce((a, r) => a + num(r.tax), 0);

/** Interest that reached the bank has its tax taken already: the tax is added back, as the return takes it in full. */
export const INTEREST_CUT: CutKind[] = ["savings", "fd", "bond"];

/** PPF interest isn't taxed: an entry of it, by its category or its account. */
export function isPpf(d: MoneyData, t: { categoryId?: string; accountId?: string | null }): boolean {
  const c = t.categoryId ? d.byId<Rec & { name?: string }>("categories", t.categoryId) : undefined, a = t.accountId ? d.byId<Rec & { name?: string }>("accounts", t.accountId) : undefined;
  return /\bppf\b|public provident/i.test(`${c?.name ?? ""} ${a?.name ?? ""}`);
}
export interface FreeRow { what: string; d: string; v: Paise }
/** The year's income that isn't taxed but is still declared: PPF interest, and EPF interest below the limit. */
export function freeIncome(d: MoneyData, fy: number): FreeRow[] {
  const out: FreeRow[] = [], end = `${fy + 1}-03-31`;
  const h = d.live<Holding>("holdings").find((x) => x.type === "PPF" && x.ppf), p = h ? ppfCalc(d, h) : null, ppf = p ? ppfYear(p, fy).interest : 0;
  const said = d.live<Txn & { categoryId?: string; paidBy?: string }>("txns").filter((t) => t.type === "income" && !t.paidBy && fyOf(t.date ?? "") === fy && isPpf(d, t));
  if (ppf > 0) out.push({ what: "PPF interest", d: end, v: ppf }); else for (const t of said) out.push({ what: "PPF interest", d: String(t.date), v: num(t.amount) });
  const e = epfC(d); if (e) { const got = e.ints.filter((r) => r.d && fyOf(r.d) === fy).reduce((a, r) => a + num(r.emp) + num(r.er), 0), v = got - epfShare(e, fy).interest; if (v > 0) out.push({ what: "EPF interest, the part that isn't taxed", d: end, v }); }
  return out;
}

/* ---------- the tax site's questions ---------- */
export const ASKS: [string, string][] = [["rent", "Did you get rent from a home?"], ["home", "Did you sell a home or land?"], ["unlisted", "Did you hold shares of a company that isn't listed?"], ["director", "Were you a director of a company?"], ["loss", "Do you have losses from earlier years to carry in?"], ["agri", "Did you have farm income?"]];
export const PAPERS: [string, string, string][] = [["f16", "Form 130 (Form 16 before 2026-27)", "From your employer"], ["ais", "AIS", "From the tax site: its own list of your income"], ["as26", "Form 26AS", "From the tax site: every tax cut in your name"], ["f16a", "Form 16A", "From each bank, company or REIT that cut tax"], ["int", "Interest certificates", "From each bank"], ["brk", "Tax reports", "From your brokers and bond app"]];
/** Money received as a gift: never part of the tax here, and said so in the CA's file. */
export const giftsOf = (d: MoneyData, fy: number): (Txn & { note?: string })[] => d.live<Txn & { note?: string; categoryId?: string; paidBy?: string }>("txns").filter((t) => t.type === "income" && !t.paidBy && fyOf(t.date ?? "") === fy && /\bgifts?\b/i.test(d.byId<Rec & { name?: string }>("categories", t.categoryId ?? "")?.name ?? ""));
