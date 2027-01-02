/**
 * File it yourself: an ended year's return, part by part, in the tax site's order (approved 31 Dec 2026). The figures are the app's own
 * (tax.ts, gains.ts, kitediv.ts, usca.ts); each part says what's missing. Tax years 2025-26 and 2026-27 have the same slabs, rebate and
 * standard deduction (checked with incometax.gov.in, 31 Dec 2026), so no earlier year is offered.
 */
import { epfTaxable } from "./epftax.ts";
import { num, type MoneyData, type Paise, type Rec } from "./data.ts";
import { boxOf, interestLines } from "./cafile.ts";
import { yearGains, type GHold, type SoldLot } from "./gains.ts";
import { ASKS, freeIncome, lossIn } from "./taxdetails.ts";
import { fyOf } from "./invest.ts";
import { divRows } from "./kitediv.ts";
import { allDivs } from "./kitelink.ts";
import { NEW_STD, payYear } from "./salary.ts";
import { taxPaid, usDivs, usInr, type TaxYear } from "./tax.ts";
import { caPack, caYears, formNo } from "./usca.ts";

export const FIRST_YEAR = 2025;
/** The ended years there's a filing page for, the latest first. */
export const endedYears = (d: MoneyData): number[] => { const out: number[] = []; for (let y = fyOf(d.today) - 1; y >= FIRST_YEAR; y--) out.push(y); return out; };
export interface FileLine { name: string; v: Paise; note?: string; /** words to copy instead of an amount, such as an ISIN or a TAN */ txt?: string }
export type PartId = "sal" | "house" | "gains" | "other" | "free" | "abroad" | "ustax" | "shares" | "paid" | "asks";
export interface FilePart { id: PartId; name: string; where: string; /** ready: every figure is known; look: something's missing; none: nothing to fill in */ state: "ready" | "look" | "none"; says: string; groups: { t: string; lines: FileLine[] }[]; foot: string; filled: boolean }
/** What he marked and answered for a year: parts filled in, the site's questions (y or n), the papers at hand, the refund's bank (its name only). */
export type FiledRec = Rec & { filled?: Record<string, number>; ans?: Record<string, string>; papers?: Record<string, number>; bank?: string };
export const filedRec = (d: MoneyData, fy: number): FiledRec => { const r = d.byId<FiledRec>("settings", `taxfile:${fy}`); return r && !r.deleted ? r : ({ id: `taxfile:${fy}` } as FiledRec); };

/** What Copy puts down: whole rupees, as the site takes them. */
export const whole = (v: Paise): string => String(Math.round(v / 100) || 0);
/** The five spans the return asks dividends in (they decide the interest on late advance tax). */
export const spans = (fy: number): [string, string][] => [[`${fy}-04-01`, `${fy}-06-15`], [`${fy}-06-16`, `${fy}-09-15`], [`${fy}-09-16`, `${fy}-12-15`], [`${fy}-12-16`, `${fy + 1}-03-15`], [`${fy + 1}-03-16`, `${fy + 1}-03-31`]];
/** Every dividend of the year with its day, in full: before the companies' tax for those in Kite's file. Adds up to the tax page's Indian and US dividends. */
export function divDays(d: MoneyData, fy: number): { d: string; v: Paise; us: boolean; name: string; tds: Paise }[] {
  const A = allDivs(d), nm = (id?: string, or = ""): string => String((id && d.byId<GHold>("holdings", id)?.name) || or || "Dividend"), had = new Set(A.map((x) => x.t.id)), out = A.filter((x) => fyOf(x.t.date ?? "") === fy).map((x) => ({ d: String(x.t.date), v: num(x.t.amount), us: !!x.hid && d.byId<GHold>("holdings", x.hid)?.type === "US Stocks", name: nm(x.hid, String((x.t as { note?: string }).note ?? "")), tds: 0 }));
  for (const x of usDivs(d)) if (fyOf(x.date ?? "") === fy) out.push({ d: String(x.date), v: usInr(x), us: true, name: nm(x.hold, "US stock"), tds: usInr(x, num(x.usTax)) });
  // the same rule as divTax's `more`
  for (const r of divRows(d)) { const day = r.tx?.date ?? r.x.d; if (r.state === "off" || fyOf(day) !== fy) continue; const c = r.tx && had.has(r.tx.id) ? num(r.tx.amount) : 0, more = Math.max(0, r.tds || !r.tx || !c ? r.x.amt - c : 0); if (more) { const e = r.tx && c ? out.find((o) => o.d === day && !o.us && o.v === c) : undefined; if (e) { e.v += more; e.tds += r.tds; } else out.push({ d: day, v: more, us: false, name: r.x.sym, tds: r.tds }); } }
  return out;
}
/** Gains by the form's five spans, only the kinds and spans with something in them. */
const gainSpans = (L: SoldLot[], fy: number): FileLine[] => { const out: FileLine[] = []; for (const b of [...new Set(L.map(boxOf))]) spans(fy).forEach(([x, y]) => { const v = L.filter((l) => boxOf(l) === b && l.d >= x && l.d <= y).reduce((a, l) => a + l.got - l.cost, 0); if (Math.abs(v) >= 50) out.push({ name: `${x}|${y}`, v: Math.round(v), note: b }); }); return out; };
/** Interest as the site's separate lines; they add up to the tax page's. */
const intKinds = (d: MoneyData, fy: number, all: Paise): FileLine[] => { if (!all) return []; const M = new Map<string, Paise>(); for (const x of interestLines(d, fy)) M.set(x.kind, (M.get(x.kind) ?? 0) + x.full); const out = [...M].map(([k, v]): FileLine => ({ name: k, v })), rest = all - out.reduce((a, x) => a + x.v, 0); if (rest >= 50) out.push({ name: "Interest still to come", v: rest, note: "Planned until March, an estimate" }); return out; };
export function fileParts(d: MoneyData, fy: number, T: TaxYear): FilePart[] {
  const F = filedRec(d, fy).filled ?? {}, P: FilePart[] = [], n = (c: number, w: string): string => `${c} ${w}${c === 1 ? "" : "s"}`;
  const add = (p: Omit<FilePart, "filled">): void => { P.push({ ...p, filled: !!F[p.id] }); };
  const M = payYear(d, fy), known = M.filter((m) => m.kind === "payslip" || m.kind === "hand").length, est = M.filter((m) => m.kind === "estimate").length, sal = known > 0;
  add({ id: "sal", name: "Salary", where: "Schedule S", state: sal && !est ? "ready" : "look", says: !sal ? "No payslip of this year" : est ? `${n(est, "month")} estimated` : `${n(known, "payslip")}`,
    groups: sal ? [{ t: "Copy these", lines: [{ name: "Gross salary", v: T.salary, note: est ? `${n(est, "month")} in it ${est === 1 ? "is" : "are"} estimated` : "" }, ...(T.meal ? [{ name: "Meal card, not taxed", v: T.meal, note: "Under exempt allowances" }] : []), { name: "Standard deduction", v: Math.min(T.salary - T.meal, T.best === "old" ? 5000000 : NEW_STD), note: T.best === "old" ? "Old regime" : "New regime" }, ...(T.best === "old" && T.pt > 0 ? [{ name: "Professional tax", v: T.pt }] : [])] }] : [],
    foot: T.card > T.meal ? "Your meal card is taxed here: the new regime didn't free it until 2026-27. If Form 16 leaves it out, pay its tax when you file." : "Use the figures on Form 16 where they differ: your company reports those to the tax office." });
  const ans = filedRec(d, fy).ans ?? {}, rent = ans.rent === "y" || ans.home === "y";
  add({ id: "house", name: "House", where: "Schedule HP", state: rent ? "look" : "none", says: rent ? "You said there was rent or a sale" : ans.rent === "n" ? "No rent, you said" : "The app doesn't know of any rent", groups: [], foot: "Fill this in only if you got rent from a home, or claim home loan interest in the old regime." });
  const G = yearGains(d, fy), un = G.unknown.length, g = G.b, sold = G.rows.length, LI = lossIn(d, fy);
  add({ id: "gains", name: "Capital gains", where: "Schedule CG", state: un ? "look" : sold ? "ready" : "none", says: un ? `${n(un, "sale")} without a purchase` : sold ? n(sold, "sale") : "Nothing sold",
    groups: sold ? [{ t: "Copy these", lines: ([["Short-term, Indian shares and equity funds", g.st20, "Taxed at 20%"], ["Long-term, Indian shares and equity funds", g.ltFree, "The first ₹1,25,000 is free, then 12.5%"], ["Long-term, others", g.lt, "Taxed at 12.5%"], ["Short-term, others", g.slab, "Taxed at your slab"]] as [string, number, string][]).filter(([, v]) => Math.abs(v) >= 50).map(([name, v, note]) => ({ name, v: Math.round(v), note })) }, ...(T.lossSt + T.lossLt > 50 ? [{ t: "Losses from earlier years", lines: [{ name: "Used this year", v: T.lossSt + T.lossLt, note: "Schedule BFLA" }, { name: "Left for next year", v: LI.st + LI.lt - T.lossSt - T.lossLt, note: "Schedule CFL" }] }] : []), { t: "By period, each kind", lines: gainSpans(G.lots, fy) }, ...G.lots.map((l) => ({ t: `${l.name}, sold ${+l.d.slice(8)}/${+l.d.slice(5, 7)}/${l.d.slice(0, 4)}`, lines: [...(l.isin ? [{ name: "ISIN", v: 0, txt: l.isin }] : []), ...(l.q > 0 ? [{ name: "Units", v: 0, txt: String(+l.q.toFixed(4)) }] : []), { name: "Bought", v: 0, txt: l.bought.split("-").reverse().join("/") }, { name: "Sale value", v: Math.round(l.got) }, { name: "Cost", v: Math.round(l.cost) }, { name: l.got < l.cost ? "Loss" : "Gain", v: Math.round(l.got - l.cost), note: boxOf(l) }] })) ] : [],
    foot: un ? `The gain on ${G.unknown.map((u) => u.name).join(", ")} is left out until the purchase is added.` : sold ? "Each purchase sold has its own lines, as the site asks." : "Fill this in only if you sold something the app doesn't know of." });
  const int = T.interest, D = divDays(d, fy), dv = D.reduce((a, x) => a + x.v, 0), ei = epfTaxable(d, fy);
  add({ id: "other", name: "Other income", where: "Schedule OS", state: int + dv + ei > 0 ? "ready" : "none", says: [int ? "Interest" : "", dv ? "dividends" : ""].filter(Boolean).join(" and ") || "None recorded",
    groups: [...(int + dv + ei > 0 ? [{ t: "Copy these", lines: [...intKinds(d, fy, int), ...(ei > 0 ? [{ name: "Interest on your EPF above the limit", v: ei }] : []), ...(dv ? [{ name: "Dividends, all companies", v: dv }] : [])] }] : []), ...(dv ? [{ t: "Dividends, by when you got them", lines: spans(fy).map(([a, b]) => ({ name: `${a}|${b}`, v: D.filter((x) => x.d >= a && x.d <= b).reduce((s, x) => s + x.v, 0) })) }] : [])],
    foot: "PPF interest isn't here: it isn't taxed. Check each line against your AIS, the tax office's own list." });
  const F0 = freeIncome(d, fy); add({ id: "free", name: "Income that isn't taxed", where: "Schedule EI", state: F0.length ? "ready" : "none", says: F0.length ? F0.map((x) => x.what.replace(/,.*/, "")).join(" and ") : "None this year", groups: F0.length ? [{ t: "Copy these", lines: F0.map((x) => ({ name: x.what, v: x.v })) }] : [], foot: "It adds no tax. The return still asks for it." });
  const usH = d.live<GHold>("holdings").some((h) => h.type === "US Stocks"), has = caYears(d).includes(fy), pack = has ? caPack(d, fy) : null, any = usH || !!pack || T.usDiv > 0, gap = pack ? pack.missing.length : 0;
  const usState = (c: number): FilePart["state"] => (!any ? "none" : !pack || gap ? "look" : c ? "ready" : "none"), usSays = (c: number, w: string): string => (!any ? "No US stocks" : !pack ? "Load the US statements" : gap ? "A statement is missing" : c ? n(c, w) : "Nothing this year");
  add({ id: "abroad", name: "Income from abroad", where: "Schedule FSI", state: usState((pack?.divs.length ?? 0) + (pack?.gains.length ?? 0)), says: usSays((pack?.divs.length ?? 0) + (pack?.gains.length ?? 0), "item"), groups: T.usDiv > 0 ? [{ t: "Copy these", lines: [{ name: "Dividends from US stocks", v: T.usDiv, note: "Before US tax" }] }] : [], foot: "The same income also goes in Capital gains and Other income." });
  add({ id: "ustax", name: "US tax claimed back", where: "Schedule TR", state: !any ? "none" : T.usTax > 0 ? "look" : usState(0), says: T.usTax > 0 ? `Send ${formNo(fy)} first` : usSays(0, ""), groups: T.usTax > 0 ? [{ t: "Copy these", lines: [{ name: "Tax cut in the US", v: T.usTax }, { name: "Credit in India", v: T.credit, note: "Limited to the Indian tax on it" }] }] : [], foot: `${formNo(fy)} is a separate form on the tax site. Send it before the return, so the credit isn't refused.` });
  add({ id: "shares", name: "Shares abroad", where: "Schedule FA", state: usState(pack?.lots.length ?? 0), says: usSays(pack?.lots.length ?? 0, "purchase"), groups: [], foot: `Everything you held abroad from January to December ${fy}, even if you sold nothing. Leaving it out can bring a penalty.` });
  const tp = taxPaid(T), cut = tp.company + T.other + T.advance;
  add({ id: "paid", name: "Tax paid", where: "Schedule TDS and IT", state: sal && !est ? "ready" : "look", says: sal ? (est ? `${n(est, "month")} estimated` : "Match it with your AIS") : "Your company's part isn't known", groups: cut > 0 ? [{ t: "Copy these", lines: [...(sal ? [{ name: "Cut by your company", v: T.tds }] : []), ...(T.other > 0 ? [{ name: "Cut by others", v: T.other, note: "Banks and companies" }] : []), ...(T.advance > 0 ? [{ name: "Paid by you", v: T.advance }] : [])] }] : [], foot: "The site fills most of this in. It must match Form 16 and your AIS." });
  const left = ASKS.filter(([k]) => !ans[k]).length; add({ id: "asks", name: "Questions", where: "Part A and the refund's bank", state: left ? "look" : "ready", says: left ? `${n(left, "answer")} missing` : "All answered", groups: [], foot: "The site asks these on its first and last pages." });
  return P;
}
