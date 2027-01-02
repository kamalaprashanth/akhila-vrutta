/**
 * Capital gains on what you hold (owner, 26 Dec 2026): each purchase with its own date, the oldest sold first, and the
 * tax a sale would add this year. Planning figures, not a tax return. Rules for tax year 2026-27 (Income-tax Act 2025):
 * listed shares, equity funds and REITs: over 12 months 12.5% above ₹1.25 lakh a year, else 20%; gold, silver and
 * foreign ETFs: over 12 months 12.5%, else your slab; US shares, gold and foreign funds, digital gold: over 24 months
 * 12.5%, else your slab; debt funds bought from 1 April 2023: always your slab. 4% cess on all of it.
 * Money is in paise. Units and per-unit prices are as in the holding (US shares in dollars, at the rate of each day when the broker's statement gave it, else today's).
 */
import { num, type MoneyData, type Paise, type Rec, type Txn } from "./data.ts";
import { fyOf, holdingSum, type Holding } from "./invest.ts";
import { salarySlab } from "./salary.ts";
import { invNet } from "./insights.ts";
import { otherSales } from "./taxdetails.ts";

export type TaxKind = "equity" | "listed" | "other" | "debt" | "us";
export const KIND_LBL: Record<TaxKind, string> = {
  equity: "Indian shares, equity fund or REIT", listed: "Gold, silver or foreign ETF", other: "Gold, foreign or hybrid fund, digital gold", debt: "Debt or liquid fund", us: "US shares",
};
export const LT_FREE: Paise = 12500000;
export type GHold = Holding & { taxKind?: TaxKind; platform?: string; px?: string; aka?: string[] };
export interface GTrade extends Rec { broker?: string; sym?: string; isin?: string; date?: string; side?: string; qty?: number; price?: number; amt?: number; ccy?: string; /** rupees a dollar on its day, when known */ rate?: number; hold?: string; fee?: number; note?: boolean }
interface GTxn extends Txn { instrument?: string; units?: number; charges?: Paise; sale?: boolean }

const lc = (s: unknown): string => String(s ?? "").trim().toLowerCase();
export const GAIN_TYPES = ["Mutual Fund", "Stock", "US Stocks", "Gold"];
/** How a holding is taxed: set by you, else guessed from its type and name. */
export function kindOfTax(h: GHold): TaxKind {
  if (h.type === "US Stocks") return "us";
  if (h.taxKind) return h.taxKind;
  const n = `${h.name ?? ""} ${h.instrument ?? ""}`.toLowerCase();
  if (h.type === "Gold") return "other";
  const debt = /\b(liquid|debt|gilt|overnight|money market|bond|corporate bond|income|duration|floater|banking (and|&) psu|g-?sec|sdl|credit risk|t-?bill)\b|liquid(case|bees|etf)/.test(n);
  const alt = /gold|silver|nasdaq|s&p|\bus\b|\busa\b|global|international|overseas|world|hang ?seng|hngsng|china|europe|japan|emerging|mon100|mafang|sgb/.test(n);
  // a share's own name can say Gold or Global (a jeweller, a hospital): only an exchange-traded fund or gold bond counts
  if (h.type === "Stock") return !/(etf|bees|case)\b|mon100|mafang|\bsgb/.test(n) ? "equity" : debt && !/gold/.test(n) ? "debt" : alt ? "listed" : "equity";
  if (debt) return "debt";
  return alt || /\bfof\b|fund of funds?|conservative|balanced hybrid|multi asset/.test(n) ? "other" : "equity";
}

const pad = (n: number): string => String(n).padStart(2, "0");
const plusDays = (d: string, n: number): string => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
function plusMonths(d: string, n: number): string {
  const y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + n, yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12, last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  return `${yy}-${pad(mm + 1)}-${pad(Math.min(+d.slice(8, 10), last))}`;
}
/** The first day a purchase counts as long-term (held for more than 12 or 24 months); "" when it never does. */
export function longFrom(kind: TaxKind, bought: string): string {
  if (kind === "debt" && bought >= "2023-04-01") return "";
  return plusDays(plusMonths(bought, kind === "equity" || kind === "listed" ? 12 : 24), 1);
}
export const isLong = (kind: TaxKind, bought: string, sold: string): boolean => { const f = longFrom(kind, bought); return !!f && sold >= f; };

/* ---------- purchases and sales, oldest first ---------- */
export interface Ev { d: string; side: "buy" | "sell"; q: number; p: number; src: "broker" | "hand" | "entry"; id: string; /** its price in dollars */ u?: number }
export interface Lot { d: string; q: number; q0: number; p: number; src: Ev["src"]; id: string; u?: number }
export interface Sold { d: string; bought: string; q: number; cost: number; got: number; id: string }
const EPS = 1e-6;
/** Companies that split off a business: that part of what was paid went with it, for shares held on the day. The purchase day stays. */
export interface Off { d: string; keep: number; to: string }
const OFFS: (Off & { isin: string; sym: string })[] = [{ isin: "INE154A01025", sym: "ITC", d: "2025-01-06", keep: 0.8649, to: "ITC Hotels" }];
export const offsOf = (isin: string, syms: string[]): Off[] => OFFS.filter((o) => (isin ? o.isin === isin : syms.includes(o.sym)));
/** Matches sales to purchases. Bought and sold on the same day at a broker is day trading: left out. `p` is paise a unit. */
export function fifo(evs: Ev[], offs: Off[] = []): { open: Lot[]; sold: Sold[]; short: { d: string; q: number; id: string }[]; intra: number } {
  const L = evs.filter((e) => e.q > EPS).map((e) => ({ ...e }));
  let intra = 0;
  for (const d of new Set(L.filter((e) => e.src === "broker" && e.side === "sell").map((e) => e.d))) {
    const at = (s: string): typeof L => L.filter((e) => e.d === d && e.side === s && e.src === "broker"), sum = (a: typeof L): number => a.reduce((x, e) => x + e.q, 0);
    let m = Math.min(sum(at("buy")), sum(at("sell"))); if (m <= EPS) continue;
    intra += m;
    for (const s of ["buy", "sell"]) { let left = m; for (const e of at(s)) { const t = Math.min(left, e.q); e.q -= t; left -= t; } }
    m = 0;
  }
  const S = L.filter((e) => e.q > EPS).sort((a, b) => a.d.localeCompare(b.d) || (a.side === b.side ? 0 : a.side === "buy" ? -1 : 1));
  const open: Lot[] = [], sold: Sold[] = [], short: { d: string; q: number; id: string }[] = [];
  const wait = [...offs].sort((a, b) => a.d.localeCompare(b.d)), until = (d: string): void => { while (wait.length && wait[0]!.d <= d) { const o = wait.shift()!; for (const l of open) l.p *= o.keep; } };
  for (const e of S) {
    until(e.d);
    if (e.side === "buy") { open.push({ d: e.d, q: e.q, q0: e.q, p: e.p, src: e.src, id: e.id, ...(e.u ? { u: e.u } : {}) }); continue; }
    let left = e.q;
    while (left > EPS && open.length) {
      const l = open[0]!, t = Math.min(left, l.q);
      sold.push({ d: e.d, bought: l.d, q: t, cost: t * l.p, got: t * e.p, id: e.id });
      l.q -= t; left -= t; if (l.q <= EPS) open.shift();
    }
    if (left > EPS) short.push({ d: e.d, q: left, id: e.id });
  }
  until("9999"); return { open, sold, short, intra };
}

const sym = (s: unknown): string => String(s || "").toUpperCase().replace(/-(E|RR|BE|EQ)$/, "").replace(/\s*\(.*\)$/, "").trim();
/** A broker's trades for one holding: same ISIN or symbol, on the holding's platform (as in ui/trades.ts), and yours added by hand. */
export function holdTrades(d: MoneyData, h: GHold): GTrade[] {
  const isin = String(h.px || "").startsWith("stk:") ? h.px!.slice(4) : "", syms = new Set([sym(h.name), sym(h.instrument), ...(h.aka || []).map(sym)].filter(Boolean)), plat = lc(h.platform);
  const broker = ["Stock", "US Stocks", "Gold"].includes(String(h.type));
  return d.live<GTrade>("trades").filter((t) => t.hold ? t.hold === h.id : broker && (!plat || plat === lc(t.broker)) && ((!!isin && t.isin === isin) || syms.has(sym(t.sym)) || (h.aka || []).includes(String(t.isin))));
}
const tradeEv = (t: GTrade, fx: number): Ev => ({ d: String(t.date), side: t.side === "sell" ? "sell" : "buy", q: num(t.qty), p: (t.amt != null && num(t.qty) > 0 ? num(t.amt) / num(t.qty) : num(t.price) + (t.hold && num(t.qty) > 0 ? num(t.fee) / num(t.qty) : 0)) * 100 * (t.ccy === "USD" ? num(t.rate) || fx : 1), src: t.hold ? "hand" : "broker", id: t.id, ...(t.ccy === "USD" ? { u: num(t.price) } : {}) });
/** A split (2 for 1: qty 2): every share from before it becomes that many, each at that much less. The day it was bought stays. */
const splitsOf = (T: GTrade[]): { d: string; f: number }[] => T.filter((t) => t.side === "split" && num(t.qty) > 0).map((t) => ({ d: String(t.date), f: num(t.qty) }));
const split = (evs: Ev[], S: { d: string; f: number }[]): Ev[] => (S.length ? evs.map((e) => { const f = S.filter((s) => e.d < s.d).reduce((a, s) => a * s.f, 1); return f === 1 ? e : { ...e, q: e.q * f, p: e.p / f, ...(e.u ? { u: e.u / f } : {}) }; }) : evs);
const near = (a: string, b: string): boolean => Math.abs(Date.parse(a) - Date.parse(b)) <= 5 * 864e5;

export interface HoldGains { h: GHold; kind: TaxKind; units: number; price: number; value: Paise; lots: Lot[]; sold: Sold[]; short: { d: string; q: number; id: string }[]; intra: number; undated: number; over: number; noUnits: number; old: boolean; fxMissing: boolean; evs: Ev[]; offs: Off[] }
/** One holding's dated purchases still held, its past sales, and what's missing. */
export function holdGains(d: MoneyData, h: GHold): HoldGains {
  return d.memo(`gains:${h.id}`, () => {
    const x = holdingSum(d, h), fx = num(h.fx), T0 = holdTrades(d, h), T = T0.filter((t) => t.side !== "split").map((t) => tradeEv(t, fx || 0)), B = T.filter((e) => e.src === "broker");
    // a trade that came with a day's contract note (Kite, by email) says nothing about the days before it: only a tradebook does
    const byNote = new Set(d.live<GTrade>("trades").filter((t) => t.note).map((t) => t.id)), last = B.reduce((m, e) => (e.d > m && !byNote.has(e.id) ? e.d : m), "");
    let noUnits = 0;
    const own: Ev[] = [];
    // one entry can be several trades of a day
    const covered = (e: Ev): boolean => B.some((b) => b.side === e.side && Math.abs(b.q - e.q) < 0.001 && near(b.d, e.d)) || B.some((b) => b.side === e.side && near(b.d, e.d) && Math.abs(B.filter((x) => x.d === b.d && x.side === b.side).reduce((a, x) => a + x.q, 0) - e.q) < 0.001);
    for (const t of d.live<GTxn>("txns")) {
      if (t.type !== "investment" || lc(t.instrument) !== lc(h.instrument || h.name)) continue;
      const q = Math.abs(num(t.units)), date = String(t.date ?? "");
      if (!(q > 0)) { noUnits++; continue; }
      const e: Ev = { d: date, side: num(t.units) < 0 || t.sale ? "sell" : "buy", q, p: Math.abs(invNet(t as never)) / q, src: "entry", id: t.id };
      // the broker's own record is the better one: an entry it already covers isn't counted twice
      if ((last && date <= last) || (B.length && covered(e))) continue;
      own.push(e);
    }
    const evs = split([...T, ...own], splitsOf(T0)), offs = h.type === "Stock" ? offsOf(String(h.px || "").startsWith("stk:") ? h.px!.slice(4) : "", [sym(h.name), sym(h.instrument)]) : [], f = fifo(evs, offs), dated = f.open.reduce((a, l) => a + l.q, 0), tol = Math.max(0.001, x.units * 1e-5);
    let over = dated - x.units > tol ? dated - x.units : 0, cut = over;
    // more dated units than you hold: a sale isn't recorded. The oldest would have gone first.
    while (cut > EPS && f.open.length) { const l = f.open[0]!, t = Math.min(cut, l.q); l.q -= t; cut -= t; if (l.q <= EPS) f.open.shift(); }
    if (!(x.units > 0)) over = 0;
    const kind = kindOfTax(h), value = x.value - x.atCost;
    return { h, kind, units: x.units, price: x.units > 0 ? value / x.units : 0, value, lots: f.open, sold: f.sold, short: f.short, intra: f.intra, undated: x.units - dated > tol ? x.units - dated : 0, over, noUnits,
      old: kind === "equity" && f.open.some((l) => l.d < "2018-02-01"), fxMissing: x.fxMissing, evs, offs };
  });
}

/* ---------- the year's gains and their tax ---------- */
/** Gains by how they're taxed: 20%, your slab, 12.5% with the yearly free amount, 12.5%. */
export interface Buckets { st20: number; slab: number; ltFree: number; lt: number }
const none = (): Buckets => ({ st20: 0, slab: 0, ltFree: 0, lt: 0 });
function put(b: Buckets, kind: TaxKind, long: boolean, gain: number): void { b[long ? (kind === "equity" ? "ltFree" : "lt") : kind === "equity" ? "st20" : "slab"] += gain; }
/** After losses: a short-term loss comes off any gain, a long-term one only off long-term gains. */
export function netOf(b0: Buckets, slab: number): Buckets {
  const b = { ...b0 }, take = (from: (keyof Buckets)[], to: (keyof Buckets)[]): void => {
    let loss = 0; for (const k of from) if (b[k] < 0) { loss -= b[k]; b[k] = 0; }
    for (const k of to) if (b[k] > 0) { const t = Math.min(loss, b[k]); b[k] -= t; loss -= t; }
  };
  take(["st20", "slab"], slab >= 0.2 ? ["slab", "st20", "lt", "ltFree"] : ["st20", "slab", "lt", "ltFree"]);
  take(["ltFree", "lt"], ["lt", "ltFree"]);
  return b;
}
/** Tax with 4% cess, in paise. */
export function taxOn(b0: Buckets, slab: number): number {
  const b = netOf(b0, slab);
  return (b.st20 * 0.2 + b.slab * slab + (b.lt + Math.max(0, b.ltFree - LT_FREE)) * 0.125) * 1.04;
}
/** Your highest rate: the one you set, else what your payslips reach, else 30%. */
export const slabOf = (d: MoneyData): number => { const s = d.byId<Rec & { slab?: number }>("settings", "tax")?.slab; return s == null ? salarySlab(d, fyOf(d.today)) ?? 0.3 : num(s) / 100; };
export const slabSet = (d: MoneyData): boolean => d.byId<Rec & { slab?: number }>("settings", "tax")?.slab != null;

export interface YearGains { b: Buckets; rows: { name: string; hid: string; d: string; q: number; got: number; lt: number; st: number }[]; unknown: { name: string; q: number }[]; freeLeft: Paise; tax: number; /** every purchase sold, on its own line */ lots: SoldLot[] }
export interface SoldLot extends Sold { name: string; isin: string; kind: TaxKind; long: boolean }
/** Everything sold in a tax year (April to March), including shares you no longer hold. */
export function yearGains(d: MoneyData, fy: number = fyOf(d.today)): YearGains {
  return d.memo(`gainsyear:${fy}`, () => {
    const b = none(), lots: SoldLot[] = [], rows: YearGains["rows"] = [], unknown: YearGains["unknown"] = [], seen = new Set<string>(), inFy = (x: string): boolean => fyOf(x) === fy;
    const add = (name: string, hid: string, kind: TaxKind, sold: Sold[], short: { d: string; q: number }[], isin = ""): void => {
      const by = new Map<string, YearGains["rows"][number]>();
      for (const s of sold) if (inFy(s.d)) {
        const long = isLong(kind, s.bought, s.d), g = s.got - s.cost, r = by.get(s.d) ?? { name, hid, d: s.d, q: 0, got: 0, lt: 0, st: 0 };
        put(b, kind, long, g); lots.push({ ...s, name, isin, kind, long }); r.q += s.q; r.got += s.got; if (long) r.lt += g; else r.st += g; by.set(s.d, r);
      }
      rows.push(...by.values());
      const q = short.filter((x) => inFy(x.d)).reduce((a, x) => a + x.q, 0); if (q > EPS) unknown.push({ name, q });
    };
    for (const h of d.live<GHold>("holdings")) if (GAIN_TYPES.includes(String(h.type))) {
      const g = holdGains(d, h); for (const e of g.evs) seen.add(e.id);
      add(String(h.name ?? ""), h.id, g.kind, g.sold, g.short, String(holdTrades(d, h).find((t) => t.isin)?.isin ?? ""));
    }
    // sold out: shares in a tradebook with no holding any more
    const fx = num(d.live<GHold>("holdings").find((h) => h.type === "US Stocks" && num(h.fx) > 0)?.fx), rest = new Map<string, GTrade[]>();
    for (const t of d.live<GTrade>("trades")) if (t.side !== "split" && !seen.has(t.id)) { const k = t.hold || t.isin || sym(t.sym); rest.set(k, [...(rest.get(k) ?? []), t]); }
    for (const T of rest.values()) {
      const f = fifo(T.map((t) => tradeEv(t, fx)), offsOf(String(T[0]!.isin ?? ""), [sym(T[0]!.sym)])), us = T[0]!.ccy === "USD", name = String(T[0]!.sym ?? "");
      add(name, "", us ? "us" : kindOfTax({ id: "", type: "Stock", name } as GHold), f.sold, f.short, String(T[0]!.isin ?? ""));
    }
    // sold outside the brokers' files, such as bonds (2 Jan 2027)
    for (const s of otherSales(d)) add(String(s.name ?? "Sold"), "", s.listed === false ? "other" : "listed", [{ d: s.sold!, bought: s.bought!, q: num(s.units), cost: num(s.cost), got: num(s.got), id: s.id }], [], String(s.isin ?? ""));
    // a holding removed after it was sold off, with its entries still there
    const gone = new Map<string, Ev[]>();
    for (const t of d.live<GTxn & { invType?: string }>("txns")) if (t.type === "investment" && num(t.units) && !seen.has(t.id) && GAIN_TYPES.includes(String(t.invType)) && !d.live<GHold>("holdings").some((h) => lc(h.instrument || h.name) === lc(t.instrument))) {
      const q = Math.abs(num(t.units)), k = `${t.invType}|${t.instrument}`;
      gone.set(k, [...(gone.get(k) ?? []), { d: String(t.date), side: num(t.units) < 0 ? "sell" : "buy", q, p: Math.abs(invNet(t as never)) / q, src: "entry", id: t.id }]);
    }
    for (const [k, ev] of gone) { const [type, ...n] = k.split("|"), f = fifo(ev), name = n.join("|"); add(name, "", kindOfTax({ id: "", type, name } as GHold), f.sold, f.short); }
    rows.sort((x, y) => y.d.localeCompare(x.d)); lots.sort((x, y) => x.d.localeCompare(y.d) || x.name.localeCompare(y.name));
    const slab = slabOf(d);
    return { b, rows, lots, unknown, freeLeft: Math.max(0, LT_FREE - Math.max(0, netOf(b, slab).ltFree)), tax: taxOn(b, slab) };
  });
}

/* ---------- "If I withdraw" ---------- */
export interface Quote { q: number; value: Paise; lt: Paise; st: Paise; tax: Paise; ltTax: Paise; stTax: Paise; keep: Paise; lines: { d: string; q: number; of: number; p: number; gain: Paise; long: boolean; from: string; u?: number }[] }
/** Selling `q` units today at the latest price: which purchases go, the gain, and the tax it adds to this year's. */
export function quote(d: MoneyData, g: HoldGains, q0: number): Quote {
  const Y = yearGains(d), slab = slabOf(d), have = g.lots.reduce((a, l) => a + l.q, 0), lines: Quote["lines"] = [];
  let left = Math.min(q0, have); const q = left;
  const b = { ...Y.b }, bs = { ...Y.b };
  let lt = 0, st = 0;
  for (const l of g.lots) {
    if (left <= EPS) break;
    const t = Math.min(left, l.q), gain = t * (g.price - l.p), long = isLong(g.kind, l.d, d.today);
    lines.push({ d: l.d, q: t, of: l.q, p: l.p, gain, long, from: longFrom(g.kind, l.d), ...(l.u ? { u: l.u } : {}) });
    put(b, g.kind, long, gain); if (!long) put(bs, g.kind, false, gain);
    if (long) lt += gain; else st += gain;
    left -= t;
  }
  const base = Y.tax, all = taxOn(b, slab) - base, stTax = lines.some((x) => !x.long) ? taxOn(bs, slab) - base : 0, value = q * g.price;
  return { q, value, lt, st, tax: all, stTax, ltTax: all - stTax, keep: value - Math.max(0, all), lines };
}
/** The most units that can be sold today with no extra tax. */
export function freeUnits(d: MoneyData, g: HoldGains): number {
  const have = g.lots.reduce((a, l) => a + l.q, 0), ok = (q: number): boolean => quote(d, g, q).tax <= 0.01; 
  if (have <= EPS) return 0;
  if (ok(have)) return have;
  let done = 0;
  for (const l of g.lots) {
    if (ok(done + l.q)) { done += l.q; continue; }
    let a = 0, b = l.q; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (ok(done + m)) a = m; else b = m; }
    return done + a;
  }
  return done;
}

/* ---------- dividends and the stock each came from ---------- */
export interface Div { t: Txn & { note?: string; categoryId?: string; divOf?: string }; hid: string; auto: boolean }
const GENERIC = new Set(["ltd", "limited", "fund", "direct", "growth", "regular", "plan", "the", "etf", "india", "of", "and", "company", "co", "inc", "corp", "corporation", "industries", "dividend", "option", "stock", "share", "shares", "index", "bank"]);
const words = (s: unknown): string[] => String(s ?? "").toLowerCase().replace(/[^a-z0-9&]+/g, " ").trim().split(" ").filter(Boolean);
/** The one holding a note clearly names, or "" (two that fit, or only a common word, isn't clear). */
export function clearMatch(d: MoneyData, note: string): string {
  const n = ` ${words(note).join(" ")} `; if (n.trim() === "") return "";
  const hits: { id: string; len: number }[] = [];
  for (const h of d.live<GHold>("holdings")) {
    if (!["Stock", "US Stocks", "Mutual Fund"].includes(String(h.type))) continue;
    let best = 0;
    for (const nm of new Set([h.name, h.instrument, sym(h.name), sym(h.instrument), ...(h.aka ?? [])].map((x) => words(x).join(" ")))) {
      const w = nm.split(" ").filter((x) => x && !GENERIC.has(x));
      if (w.join("").length < 3) continue;
      const core = words(nm).filter((x, i, a) => !(GENERIC.has(x) && i === a.length - 1)).join(" ");
      for (const c of [nm, core]) if (c && n.includes(` ${c} `) && !c.split(" ").every((x) => GENERIC.has(x))) best = Math.max(best, c.length);
    }
    if (best) hits.push({ id: h.id, len: best });
  }
  hits.sort((a, b) => b.len - a.len);
  return hits.length && (hits.length === 1 || hits[0]!.len > hits[1]!.len) ? hits[0]!.id : "";
}
export const isDivCat = (d: MoneyData, id: string | undefined): boolean => {
  const c = id ? d.byId<Rec & { name?: string; parentId?: string }>("categories", id) : undefined;
  return !!c && (/dividend/i.test(String(c.name)) || (!!c.parentId && /dividend/i.test(String(d.byId<Rec & { name?: string }>("categories", c.parentId)?.name))));
};
/** Older history often has dividends, and buys, under "Stocks". */
export const stockCat = (d: MoneyData, id: unknown): boolean => { const c = d.byId<Rec & { name?: string; parentId?: string }>("categories", String(id ?? "")), r = /^(stocks?|shares?|equity)\b/i; return !!c && (r.test(String(c.name)) || (!!c.parentId && r.test(String(d.byId<Rec & { name?: string }>("categories", c.parentId)?.name)))); };
/** One category for both ("Interest & dividend"): an entry in it is a dividend only when it says so, or has a stock. */
export function isDividend(d: MoneyData, t: { categoryId?: string; note?: string; divOf?: string }): boolean {
  if (!isDivCat(d, t.categoryId)) return !!t.divOf && stockCat(d, t.categoryId);   // kept under Stocks, and he said which one
  const c = d.byId<Rec & { name?: string; parentId?: string }>("categories", t.categoryId!), own = String(c?.name), both = /interest/i.test(own) ? /dividend/i.test(own) : !/dividend/i.test(own) && /interest/i.test(String(d.byId<Rec & { name?: string }>("categories", c?.parentId ?? "")?.name));
  if (/interest/i.test(own) && !/dividend/i.test(own)) return false;
  return !both || !!t.divOf || /\bdiv(idend)?s?\b/i.test(String(t.note ?? "")) || (!/\bint(erest)?\b/i.test(String(t.note ?? "")) && !!clearMatch(d, String(t.note ?? "")));
}
/** Every dividend entered as income, newest first, with its stock: the one you chose, else a clear match on the note. */
export function dividends(d: MoneyData): Div[] {
  return d.memo("gainsdivs", () => d.live<Div["t"]>("txns").filter((t) => t.type === "income" && isDividend(d, t)).map((t) => {
    if (t.divOf !== undefined) return { t, hid: t.divOf && d.byId<GHold>("holdings", t.divOf) && !d.byId<GHold>("holdings", t.divOf)!.deleted ? t.divOf : "", auto: false };
    const m = clearMatch(d, String(t.note ?? "")); return { t, hid: m, auto: !!m };
  }).sort((a, b) => String(b.t.date).localeCompare(String(a.t.date))));
}

/** A US stock's profit in two parts: what the share price did (at the rate each purchase was made at) and what the dollar did since. Null unless every share's own dollar price is known. In paise. */
export function profitSplit(g: HoldGains): { price: Paise; dollar: Paise; paidUsd: number; nowUsd: number; paidRate: number; nowRate: number } | null {
  const now = num(g.h.fx), q = g.lots.reduce((a, l) => a + l.q, 0);
  if (g.kind !== "us" || !(now > 0) || !(g.price > 0) || g.undated > 0 || q <= EPS || g.lots.some((l) => !(num(l.u) > 0) || !(l.p > 0))) return null;
  const nowUsd = g.price / 100 / now, usd = g.lots.reduce((a, l) => a + l.q * l.u!, 0), cost = g.lots.reduce((a, l) => a + l.q * l.p, 0);
  const price = g.lots.reduce((a, l) => a + l.q * (nowUsd - l.u!) * (l.p / l.u!), 0), all = q * g.price - cost;
  return { price: Math.round(price), dollar: Math.round(all - price), paidUsd: usd / q, nowUsd, paidRate: cost / 100 / usd, nowRate: now };
}
