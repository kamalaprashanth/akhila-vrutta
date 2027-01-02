/**
 * The return's details in one file for a CA, or to file yourself (approved drawing, 2 Jan 2027): every line with its date, in the order of
 * form ITR-2 (checked against the form notified for 2025-26). An Excel sheet for each part, and the same as a PDF. Every figure is the
 * app's own; what's missing is said on the last sheet. Gifts are never part of the tax, and that is said too.
 */
import { caLines, caSheets, CA_FILL } from "./casheets.ts";
import { num, type MoneyData, type Paise, type Txn } from "./data.ts";
import { ymOf } from "./dates.ts";
import { yearGains, type SoldLot } from "./gains.ts";
import { accName, catName } from "./plan.ts";
import { NEW_STD, payYear } from "./salary.ts";
import { interestTxns, type TaxYear } from "./tax.ts";
import { ASKS, CUT_LBL, cuts, freeIncome, giftsOf, moreInt, ownPaid, PAPERS, SECTIONS, taxInfo } from "./taxdetails.ts";
import { divDays, filedRec, spans } from "./taxfile.ts";
import { caPack, caYears, formNo, fyName, type CaPack } from "./usca.ts";
import type { PdfTable } from "../../records/pdf.ts";
import type { XlSheet } from "../ui/xlsxw.ts";

const r2 = (v: Paise): number => Math.round(v) / 100, dm = (d: string): string => d.split("-").reverse().join("-");
const s = (h: string, w = 20) => ({ h, w }), m = (h: string, w = 15) => ({ h, t: "m" as const, w }), n = (h: string, w = 11) => ({ h, t: "n" as const, w }), dt = (h: string) => ({ h, t: "d" as const, w: 13 });
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const month = (ym: string): string => `${MON[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
export const spanNames = (fy: number): string[] => ["Up to 15 June", "16 June to 15 September", "16 September to 15 December", "16 December to 15 March", "16 to 31 March"].map((x, i) => `${x} ${i < 3 ? fy : fy + 1}`);
const spanOf = (fy: number, d: string): number => spans(fy).findIndex(([a, b]) => d >= a && d <= b);
/** Where a sale goes in the form. */
export const boxOf = (l: Pick<SoldLot, "kind" | "long">): string => (l.kind === "equity" ? (l.long ? "Schedule 112A, long-term" : "Short-term, 20%") : l.long ? "Long-term, 12.5%" : "Short-term, your slab");
const isReit = (x: string): boolean => /\breit\b|\binvit\b|^(nxst|embassy|mindspace|biret)|nexus select|real estate inv/i.test(x);

/** Interest line by line: a bank's daily credits are added up for each month. The tax someone cut is beside it. */
export interface IntLine { kind: string; from: string; d: string; full: Paise; tax: Paise; got: Paise; note: string }
export function interestLines(d: MoneyData, fy: number): IntLine[] {
  const out: IntLine[] = [], day = new Map<string, { acc: string; kind: string; L: (Txn & { note?: string })[] }>();
  for (const t of interestTxns(d, fy)) { const c = catName(d, t.categoryId), kind = /bond/i.test(`${c} ${t.note ?? ""}`) ? CUT_LBL.bond : /\b(fd|rd|fixed|deposit)\b/i.test(c) ? CUT_LBL.fd : CUT_LBL.savings, k = `${t.accountId}|${kind}|${String(t.date).slice(0, 7)}|${kind === CUT_LBL.savings ? "" : t.id}`; const g = day.get(k) ?? { acc: accName(d, t.accountId), kind, L: [] }; g.L.push(t); day.set(k, g); }
  for (const g of day.values()) { const v = g.L.reduce((a, t) => a + num(t.amount), 0), last = g.L.map((t) => String(t.date)).sort().at(-1)!; out.push({ kind: g.kind, from: g.kind === CUT_LBL.bond ? String(g.L[0]!.note || "Bonds") : g.acc, d: last, full: v, tax: 0, got: v, note: g.L.length > 1 ? `${g.L.length} credits in the month, added up` : "" }); }
  for (const c of cuts(d, fy)) if (c.kind === "savings" || c.kind === "fd" || c.kind === "bond") out.push({ kind: CUT_LBL[c.kind], from: String(c.from ?? ""), d: String(c.date), full: num(c.tax), tax: num(c.tax), got: 0, note: "Tax cut before it reached the bank, so it's added back" });
  for (const x of moreInt(d, fy)) out.push({ kind: CUT_LBL[x.kind ?? "savings"], from: String(x.from ?? ""), d: String(x.date), full: num(x.amount), tax: 0, got: 0, note: "Typed in: it isn't in an account here" });
  return out.sort((a, b) => a.d.localeCompare(b.d));
}
export interface Check { what: string; why: string }
/** What still has to be looked at before filing. */
export function toCheck(d: MoneyData, fy: number, T: TaxYear, P: CaPack | null): Check[] {
  const C: Check[] = [], add = (what: string, why: string): void => { C.push({ what, why }); }, I = taxInfo(d), R = filedRec(d, fy), K = cuts(d, fy), g = yearGains(d, fy), M = payYear(d, fy);
  if (!M.length || M.every((x) => x.kind === "estimate")) add("Salary", "No payslip of this year is in the app"); else if (T.est) add("Salary", `${T.est} month${T.est === 1 ? " is" : "s are"} estimated from the nearest payslip`);
  if (!I.emp || !I.tan) add("Employer", "The name and TAN are on Form 130 (Form 16)");
  if (T.card > T.meal) add("Meal card", `Rs ${r2(T.card).toLocaleString("en-IN")} of it is taxed here: the new regime didn't free meal cards until 2026-27. Form 16 may leave it out`);
  for (const u of g.unknown) add(u.name, "Sold, but the app has no purchase for it, so its gain is left out");
  if (d.today <= `${fy + 1}-03-31`) add("The year isn't over", `These are the figures up to ${dm(d.today)}, with planned interest and salary until March`);
  if (interestLines(d, fy).some((x) => x.kind === CUT_LBL.bond) && !K.some((c) => c.kind === "bond")) add("Bond interest", "No tax cut on it is entered. Bonds usually cut 10% before paying, and the return takes the amount before that");
  const reit = divDays(d, fy).filter((x) => !x.us && isReit(x.name)); if (reit.length && !K.some((c) => String(c.kind).startsWith("reit"))) add("REIT payments", `${reit.length} came in. Form 16A from the REIT splits each into interest, dividend and other`);
  for (const x of P?.missing ?? []) add("US shares", x.replace(/\d{4}-\d\d-\d\d/g, dm));
  if (T.usTax > 50) add(formNo(fy), "Send it on the tax site before the return, to claim the US tax back");
  const un = ASKS.filter(([k]) => !R.ans?.[k]).length; if (un) add("Questions", `${un} of ${ASKS.length} not answered yet`);
  const G = giftsOf(d, fy), sum = G.reduce((a, t) => a + num(t.amount), 0); if (sum > 0) add("Gifts", `Rs ${r2(sum).toLocaleString("en-IN")} received isn't in the tax here. Gifts from relatives aren't taxed. From others they are, in full, once they pass Rs 50,000 in the year`);
  for (const [k, t] of PAPERS) if (!R.papers?.[k]) add(t, "Not marked as here");
  return C;
}
export function caFile(d: MoneyData, fy: number, T: TaxYear): { sheets: XlSheet[]; tables: PdfTable[]; lines: [string, string][]; checks: Check[]; pack: CaPack | null } {
  const I = taxInfo(d), R = filedRec(d, fy), M = payYear(d, fy), g = yearGains(d, fy), K = cuts(d, fy), own = ownPaid(d, fy), D = divDays(d, fy).sort((a, b) => a.d.localeCompare(b.d)), free = freeIncome(d, fy), int = interestLines(d, fy), P = caYears(d).includes(fy) ? caPack(d, fy) : null, now = ymOf(d.today), checks = toCheck(d, fy, T, P);
  const sum = (f: (x: (typeof M)[number]) => number): number => r2(M.reduce((a, x) => a + f(x), 0)), SP = spanNames(fy), S: XlSheet[] = [], tot = (L: number[]): number => Math.round(L.reduce((a, x) => a + x, 0) * 100) / 100;
  const src = (k: string): string => ({ payslip: "Payslip", hand: "Payslip, typed in", estimate: "Estimate", none: "No salary" })[k] ?? k;
  const gain = (l: SoldLot): number => r2(l.got - l.cost), by = (f: (l: SoldLot) => boolean): number => tot(g.lots.filter(f).map(gain)), BOX = ["Schedule 112A, long-term", "Long-term, 12.5%", "Short-term, 20%", "Short-term, your slab"];
  const ind = D.filter((x) => !x.us), usd = D.filter((x) => x.us), due = r2(T.interest) - tot(int.map((x) => r2(x.full)));
  S.push({ name: "Summary", cols: [s("What", 46), s("Where it goes in ITR-2", 40), s("From", 34), m("Amount (Rs)", 17)], rows: [
    ["Gross salary", "Schedule S, salary u/s 17(1)", `${T.slips} months known, ${T.est} estimated`, r2(T.salary)], ...(T.meal ? [["Meal card, not taxed", "Schedule S, exempt allowances", "Payslips", -r2(T.meal)]] : []),
    ["Standard deduction", "Schedule S", T.best === "old" ? "Old regime" : "New regime", -r2(Math.min(T.salary - T.meal, T.best === "old" ? 5000000 : NEW_STD))], ...BOX.map((b) => [`Gains: ${b.replace(/^Schedule 112A, /, "").toLowerCase()}`, b.startsWith("Sch") ? "Schedule 112A and CG" : "Schedule CG", `${g.lots.filter((l) => boxOf(l) === b).length} purchases sold`, by((l) => boxOf(l) === b)]).filter((r) => r[2] !== "0 purchases sold"),
    ...(T.lossSt + T.lossLt > 50 ? [["Losses of earlier years, used", "Schedule BFLA", "Last year's return", -r2(T.lossSt + T.lossLt)]] : []),
    ["Interest", "Schedule OS", `${int.length} lines${due > 1 ? ", and what's planned until March" : ""}`, r2(T.interest)], ...(T.epfInt > 50 ? [["EPF interest above the limit", "Schedule OS, provident fund", "EPF passbook", r2(T.epfInt)]] : []), ["Dividends, Indian companies and REITs", "Schedule OS", `${ind.length} payments`, r2(T.indDiv)], ["Dividends from US shares, before US tax", "Schedule OS and FSI", `${usd.length} payments`, r2(T.usDiv)],
    ...(free.length ? [["Income that isn't taxed", "Schedule EI", free.map((f) => f.what.replace(/,.*/, "")).join(", "), tot(free.map((f) => r2(f.v)))]] : []), ["Tax cut by your employer", "Schedule TDS 1", "Payslips", r2(T.tds)], ["Tax cut by others", "Schedule TDS 2", `${K.length} entered`, r2(T.other)], ["Tax you paid yourself", "Schedule IT", `${own.length} challans`, r2(T.advance)], ...(T.usTax > 0 ? [["US tax", "Schedule TR, and " + formNo(fy), "US statements", r2(T.usTax)]] : []),
    ["", "", "", ""], ["Tax in the new regime, with cess", "Estimate", "", r2(T.newTax)], ["Tax in the old regime, with cess", "Estimate", `After Rs ${r2(T.oldDed).toLocaleString("en-IN")} of deductions`, r2(T.oldTax)], [T.left < 0 ? "Refund" : "Left to pay", "Estimate, in the cheaper regime", "", r2(Math.abs(T.left))] ] });
  S.push({ name: "1 Salary (S)", cols: [s("Month", 18), m("Gross"), m("Bonus in it"), m(T.card && !T.meal ? "Meal card, taxed" : "Meal card, not taxed", 20), m("EPF"), m("Professional tax", 16), m("Income tax cut"), m("Other cut"), m("Paid to bank"), s("From", 18)], rows: [...M.map((x) => [month(x.ym), r2(x.gross), r2(x.bonus), r2(num(x.meal)), r2(x.epf), r2(x.pt), r2(x.tds), r2(x.other), r2(x.net), x.ym > now && x.kind === "estimate" ? "Still to come, estimate" : src(x.kind)]), ...(M.length ? [["Total", sum((x) => x.gross), sum((x) => x.bonus), sum((x) => num(x.meal)), sum((x) => x.epf), sum((x) => x.pt), sum((x) => x.tds), sum((x) => x.other), sum((x) => x.net), ""]] : []), [], [`Employer: ${I.emp || CA_FILL}`], [`TAN: ${I.tan || CA_FILL}`], [`Address: ${I.addr || CA_FILL}`]] });
  S.push({ name: "2 Sold (CG, 112A)", cols: [s("Name", 34), s("ISIN", 15), n("Units", 12), dt("Bought"), dt("Sold"), m("Sale value"), m("Cost"), m("Gain"), s("Goes in", 26), s("Period", 30)], rows: [...g.lots.map((l) => [l.name, l.isin || CA_FILL, l.q > 0 ? +l.q.toFixed(6) : CA_FILL, l.bought, l.d, r2(l.got), r2(l.cost), gain(l), boxOf(l), SP[spanOf(fy, l.d)] ?? ""]), ...(g.lots.length ? [["Total", "", "", "", "", tot(g.lots.map((l) => r2(l.got))), tot(g.lots.map((l) => r2(l.cost))), tot(g.lots.map(gain)), "", ""]] : [["Nothing sold this year"]]), [], ["Broker's charges are in the cost and sale value when its file had them. US shares are in rupees at each day's rate here; the US sheets use the rate the return asks."]] });
  S.push({ name: "2b Gains by period", cols: [s("Gain", 30), ...SP.map((x) => m(x, 30)), m("Year")], rows: BOX.map((b) => [b, ...SP.map((_, i) => by((l) => boxOf(l) === b && spanOf(fy, l.d) === i)), by((l) => boxOf(l) === b)]) });
  S.push({ name: "3 Dividends (OS)", cols: [dt("Date"), s("Company", 38), s("Country", 10), m("Before tax cut"), m("Tax cut"), s("Period", 32), s("Note", 50)], rows: [...D.map((x) => [x.d, x.name, x.us ? "USA" : "India", r2(x.v), r2(x.tds), SP[spanOf(fy, x.d)] ?? "", !x.us && isReit(x.name) ? "REIT: see Form 16A for its parts" : ""]), ...(D.length ? [["", "Total", "", tot(D.map((x) => r2(x.v))), tot(D.map((x) => r2(x.tds))), "", ""]] : [["", "None this year"]])] });
  S.push({ name: "3b Dividends by period", cols: [s("Dividends", 30), ...SP.map((x) => m(x, 30)), m("Year")], rows: ([["India", ind], ["USA", usd], ["All", D]] as [string, typeof D][]).map(([t, L]) => [t, ...SP.map((_, i) => tot(L.filter((x) => spanOf(fy, x.d) === i).map((x) => r2(x.v)))), tot(L.map((x) => r2(x.v)))]) });
  const reit = K.filter((c) => String(c.kind).startsWith("reit")); if (reit.length) S.push({ name: "3c REIT parts", cols: [dt("Date"), s("REIT", 30), s("TAN", 14), s("Part", 24), m("Amount"), m("Tax cut")], rows: [...reit.map((c) => [c.date, c.from, c.tan, CUT_LBL[c.kind!], r2(num(c.income)), r2(num(c.tax))]), ["", "Total", "", "", tot(reit.map((c) => r2(num(c.income)))), tot(reit.map((c) => r2(num(c.tax))))]] });
  const kinds = [...new Set(int.map((x) => x.kind))];
  S.push({ name: "4 Interest (OS)", cols: [s("Kind", 24), s("From", 30), dt("Date"), m("Before tax cut"), m("Tax cut"), m("Received"), s("Note", 50)], rows: [...int.map((x) => [x.kind, x.from, x.d, r2(x.full), r2(x.tax), r2(x.got), x.note]), ...(due > 1 ? [["Planned until March", "", "", due, 0, 0, "An estimate, not received yet"]] : []), [], ...kinds.map((k) => { const L = int.filter((x) => x.kind === k); return [`Total: ${k.toLowerCase()}`, "", "", tot(L.map((x) => r2(x.full))), tot(L.map((x) => r2(x.tax))), tot(L.map((x) => r2(x.got))), ""]; })] });
  S.push({ name: "5 Not taxed (EI)", cols: [s("What", 44), dt("Date"), m("Amount")], rows: free.length ? free.map((f) => [f.what, f.d, r2(f.v)]) : [["None this year"]] });
  if (P) for (const x of caSheets(P, I.cos)) S.push({ ...x, name: x.name === "Notes" ? "US notes" : `6 ${x.name}`.slice(0, 31) });
  S.push({ name: "7 Tax paid (TDS, IT)", cols: [s("Who", 36), s("TAN", 14), s("Section", 12), s("For", 26), dt("Date"), m("Income"), m("Tax"), s("BSR code", 12), s("Challan number", 16)], rows: [...(T.tds > 0 ? [[I.emp || "Employer", I.tan || CA_FILL, "Salary", "Salary", "", r2(T.salary - T.meal), r2(T.tds), "", ""]] : []), ...K.map((c) => [c.from, c.tan || CA_FILL, c.sec || SECTIONS[c.kind ?? "other"], CUT_LBL[c.kind ?? "other"], c.date, r2(num(c.income)), r2(num(c.tax)), "", ""]), ...D.filter((x) => !x.us && x.tds > 0 && !K.some((c) => c.kind === "div")).map((x) => [x.name, CA_FILL, "194", "Dividend", x.d, r2(x.v), r2(x.tds), "", ""]), ...own.map((o) => ["You", "", o.kind === "advance" ? "Advance tax" : "Self-assessment", "", o.date, "", r2(num(o.amount)), o.bsr || CA_FILL, o.no || CA_FILL]), [], ["Every line here should also be in AIS and Form 26AS."]] });
  S.push({ name: "8 Questions", cols: [s("Question", 62), s("Answer", 24)], rows: [["Regime with less tax", T.best === "old" ? "Old" : "New"], ["Form", "ITR-2"], ...ASKS.map(([k, q]) => [q, R.ans?.[k] === "y" ? "Yes" : R.ans?.[k] === "n" ? "No" : "Not answered"]), ["Shares or accounts outside India", P && (P.lots.length || P.accounts.length) ? "Yes, see the sheets that start with 6" : "None in the app"], ["Bank for the refund", R.bank || "Not answered"]] });
  S.push({ name: "9 Still to check", cols: [s("What", 40), s("Why", 110)], rows: checks.length ? checks.map((c) => [c.what, c.why]) : [["Nothing", ""]] });
  const cell = (x: unknown, t?: string): string => (x && typeof x === "object" && "v" in x ? cell((x as { v: unknown }).v, t) : typeof x === "number" ? (t === "m" ? x.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(x)) : t === "d" && typeof x === "string" ? dm(x) : String(x ?? ""));
  // the PDF's tables: every sheet but the US ones, which are told in lines (they have too many columns for a page)
  const tables: PdfTable[] = S.filter((x) => !/^6 |^US notes/.test(x.name)).map((x) => { const R = x.rows.filter((r) => r.length); return { title: x.name.replace(/^(\d\w?) /, "$1. "), cols: x.cols.map((c) => ({ h: c.h, w: c.w ?? 12, right: c.t === "m" || c.t === "n" })), rows: R.map((r) => r.map((v, i) => cell(v, x.cols[i]?.t))), bold: R.flatMap((r, i) => (r.some((v) => typeof v === "string" && /^Total\b/.test(v)) ? [i] : [])) }; });
  return { sheets: S, tables, lines: P ? caLines(P, I.cos) : [], checks, pack: P };
}
export const caName = (fy: number): string => `Tax return details ${fyName(fy)}`;
