/**
 * What a CA needs for US stocks (approved mockups 93 to 95, 30 Dec 2026): Schedule FA tables A2 and A3 for the calendar year, income from abroad
 * for the tax year (Schedule FSI), the US tax to claim back (Schedule TR, Form 67, or Form 44 from 2026-27), and SBI's rate for every date.
 * Values go in rupees at SBI's TT buying rate: on the day itself for assets; for dividends and gains, on the last day of the month before.
 * The figures come with their dollars and rate, so a CA can check or change them. Dollars and rupees here are plain numbers, not paise.
 */
import type { MoneyData } from "./data.ts";
import { isLong } from "./gains.ts";
import { monthBefore, sbiRate } from "./sbi.ts";
import { linesOf, lotsOf, monthsOf, usCheck, usRec, usWork, US_SITES, type UsSite } from "./us.ts";

/** Dollars at a rate: `on` is the day whose rate is wanted. */
export interface Amt { usd: number; on: string }
export interface CaAccount { site: UsSite; who: string; at: string; /** The first deposit's day. */ opened: string; peak: Amt; close: Amt; cred: { k: "div" | "int" | "sale" | "other"; usd: number; on: string }[] }
export interface CaLot { site: UsSite; name: string; sym: string; d: string; q: number; etf: boolean; first: Amt; peak: Amt; close: Amt; divs: { usd: number; on: string }[]; sale: { usd: number; on: string }[]; id: string }
export interface CaDiv { site: UsSite; name: string; d: string; usd: number; tax: number; on: string }
export interface CaGain { site: UsSite; name: string; bought: string; sold: string; q: number; cost: Amt; got: Amt; long: boolean }
export interface CaOther { site: UsSite; d: string; what: string; usd: number; on: string }
export interface CaPack { fy: number; cal: number; accounts: CaAccount[]; lots: CaLot[]; divs: CaDiv[]; gains: CaGain[]; other: CaOther[]; rates: { want: string; on: string; rate: number }[]; missing: string[]; lines: { site: string; d: string; what: string; name: string; q: number; p: number; usd: number; text: string }[]; have: { site: UsSite; n: number; to: string }[] }
const r2 = (v: number): number => Math.round(v * 100) / 100;
/** The tax years the statements reach, newest first. */
export function caYears(d: MoneyData): number[] {
  const L = US_SITES.flatMap((s) => { const r = usRec(d, s.key); return r ? monthsOf(r) : []; }); if (!L.length) return [];
  const a = Math.min(...L.map((m) => +m.from.slice(0, 4))), b = Math.max(...L.map((m) => +m.to.slice(0, 4))), out: number[] = []; for (let y = b; y >= a; y--) out.push(y); return out;
}
export const WHAT: Record<string, string> = { in: "Deposit", out: "Withdrawal", buy: "Bought", sell: "Sold", payout: "Company bought out, paid in cash", div: "Dividend", tax: "US tax on a dividend", fee: "Fee", bonus: "Bonus or credit", int: "Interest", split: "Split", other: "Other" };
export function caPack(d: MoneyData, fy: number): CaPack {
  const c0 = `${fy}-01-01`, c1 = `${fy}-12-31`, f0 = `${fy}-04-01`, f1 = `${fy + 1}-03-31`, P: CaPack = { fy, cal: fy, accounts: [], lots: [], divs: [], gains: [], other: [], rates: [], missing: [], lines: [], have: [] }, R = new Map<string, { want: string; on: string; rate: number }>();
  const need = (on: string): string => { if (!R.has(on)) { const x = sbiRate(d, on); R.set(on, { want: on, on: x?.on ?? "", rate: x?.rate ?? 0 }); } return on; }, val = (a: Amt): number => a.usd * (need(a.on), R.get(a.on)!.rate);
  for (const site of US_SITES) {
    const r = usRec(d, site.key), W = usWork(d, site.key); if (!r || !W) continue;
    const M = monthsOf(r), L = linesOf(r), inC = (x: string): boolean => x >= c0 && x <= c1, inF = (x: string): boolean => x >= f0 && x <= f1, ends = M.filter((m) => inC(m.to)), total = (m: (typeof M)[number]): number => m.cash + Object.values(m.hold).reduce((a, h) => a + h.q * h.p, 0);
    P.have.push({ site, n: ends.length, to: M.at(-1)?.to ?? "" }); for (const x of usCheck(r)) if (x.from <= f1 && x.to >= c0) { const t = x.what === "cash" ? `${site.name}'s statement of ${x.to} doesn't add up` : `${site.name} has a statement missing between ${x.from || x.to} and ${x.to}`; if (!P.missing.includes(t)) P.missing.push(t); }
    if (c1 > (M.at(-1)?.to ?? "")) P.missing.push(`${site.name} has no statement after ${M.at(-1)?.to ?? "the start"}`);
    // no statement in a month: what the one before says still holds
    const dec = [...M].reverse().find((m) => m.to <= c1), cred = L.filter((l) => inC(l.d) && l.amt > 0 && /^(div|int|sell|payout|bonus|other)$/.test(l.k)).map((l) => ({ k: (l.k === "div" ? "div" : l.k === "int" ? "int" : l.k === "bonus" || l.k === "other" ? "other" : "sale") as "div", usd: l.amt, on: need(l.d) }));
    if (dec && (ends.length || total(dec) > 0)) {
      const tops: Amt[] = ends.map((m) => ({ usd: r2(total(m)), on: m.to })); tops.push({ usd: r2(total(dec)), on: c1 }); const peak = tops.reduce((a, b) => (val(b) > val(a) ? b : a));
      need(peak.on); const who = [...new Set((ends.length ? ends : [dec]).map((m) => m.who ?? site.who))], gift = who.some((w) => /IFSC/.test(w)); P.accounts.push({ site, who: who.join(", then "), at: gift ? (who.length > 1 ? "United States of America, then GIFT City (IFSC), India" : "GIFT City (IFSC), India. Shares kept in the USA") : site.at, opened: W.deps[0]?.d ?? M[0]!.from, peak, close: { usd: r2(total(dec)), on: need(c1) }, cred });
    }
    for (const b of W.trades.filter((t) => t.side === "buy" && t.d <= c1)) {
      const { sold } = lotsOf(W, b.sym), f = (x: string): number => W.splits.filter((s) => s.sym === b.sym && b.d < s.d && s.d <= x).reduce((a, s) => a * s.f, 1), out = sold.filter((s) => s.lot === b.id), fEnd = f("9999"), q0 = b.q * fEnd, left = (x: string): number => ((q0 - out.filter((s) => s.d <= x).reduce((a, s) => a + s.q, 0)) / fEnd) * f(x);
      if (left(`${fy - 1}-12-31`) < 1e-7 && b.d < c0) continue;   // gone before the year began
      const first: Amt = { usd: b.amt, on: need(b.d) }, tops: Amt[] = [...(b.d >= c0 ? [first] : []), ...ends.filter((m) => m.to >= b.d && m.hold[b.sym]).map((m) => ({ usd: r2(left(m.to) * m.hold[b.sym]!.p), on: m.to }))], sale = out.filter((s) => inC(s.d)).map((s) => ({ usd: r2(s.got), on: need(s.d) }));
      for (const s of out.filter((s) => inC(s.d))) tops.push({ usd: r2(s.got), on: s.d });
      const close = left(c1) > 1e-7 && dec?.hold[b.sym] ? r2(left(c1) * dec.hold[b.sym]!.p) : 0, peak = [...tops, { usd: close, on: c1 }].reduce((a, x) => (val(x) > val(a) ? x : a));
      need(peak.on);
      // a dividend belongs to each purchase by the shares it had that day
      const divs = W.divs.filter((v) => v.sym === b.sym && inC(v.d) && v.d >= b.d).map((v) => { const tot = lotsOf(W, b.sym, v.d).open.reduce((a, l) => a + l.q, 0), own = lotsOf(W, b.sym, v.d).open.find((l) => l.id === b.id)?.q ?? 0; return { usd: tot > 0 ? (v.usd * own) / tot : 0, on: need(v.d) }; }).filter((v) => v.usd > 0);
      P.lots.push({ site, name: b.name, sym: b.sym, d: b.d, q: b.q, etf: /\b(ETF|ETP|TRUST|FUND|FDS|TR)\b/i.test(b.name), first, peak, close: { usd: close, on: need(c1) }, divs, sale, id: b.id });
    }
    for (const v of W.divs) if (inF(v.d)) P.divs.push({ site, name: v.name, d: v.d, usd: v.usd, tax: v.tax, on: need(monthBefore(v.d)) });
    for (const sym of new Set(W.trades.map((t) => t.sym))) for (const s of lotsOf(W, sym).sold) if (inF(s.d)) P.gains.push({ site, name: W.trades.find((t) => t.sym === sym)!.name, bought: s.bought, sold: s.d, q: s.q, cost: { usd: r2(s.cost), on: need(monthBefore(s.bought)) }, got: { usd: r2(s.got), on: need(monthBefore(s.d)) }, long: isLong("us", s.bought, s.d) });
    for (const l of [...W.bonus, ...W.ints]) if (inF(l.d)) P.other.push({ site, d: l.d, what: l.k === "int" ? "Interest" : l.text || "Bonus", usd: l.amt, on: need(monthBefore(l.d)) });
    for (const l of L) if (l.d >= c0 && l.d <= f1) P.lines.push({ site: site.name, d: l.d, what: WHAT[l.k] ?? l.k, name: l.name ?? "", q: l.q ?? 0, p: l.p ?? 0, usd: l.amt, text: l.text ?? "" });
  }
  P.rates = [...R.values()].sort((a, b) => a.want.localeCompare(b.want)); return P;
}
export const rateOf = (P: CaPack, on: string): number => P.rates.find((r) => r.want === on)?.rate ?? 0;
export const inrOf = (P: CaPack, a: { usd: number; on: string }): number => a.usd * rateOf(P, a.on);
export const formNo = (fy: number): string => (fy >= 2026 ? "Form 44" : "Form 67");
export const fyName = (fy: number): string => `${fy}-${String((fy + 1) % 100).padStart(2, "0")}`;
