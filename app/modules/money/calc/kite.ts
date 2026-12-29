/**
 * Kite from Zerodha's emails and files (approved mockups 55 to 63, 29 Dec 2026): what each paper says, and matching it with his entries.
 * Money reaches the Kite wallet from the bank, buys shares, pays charges and goes back; every step is an event (KEv) with Zerodha's own
 * figures, linked to one entry. An event is added by itself only from `start` on (the wallet's first day in the app); older ones are
 * matched and shown, never added unasked, as his balances already include them. Money is in paise; a trade's price is rupees a unit.
 */
import { balances } from "./accounts.ts";
import type { Day } from "./dates.ts";
import { num, type MoneyData, type Paise, type Rec, type Txn } from "./data.ts";
import { holdGains, isLong, kindOfTax, type GHold } from "./gains.ts";
import { feeCat } from "./insights.ts";
import { holdingSum } from "./invest.ts";

export type Row = { x: number; v: string }[];
export type KKind = "in" | "out" | "buy" | "sell" | "chg";
/** tx: the entry it is; own: his own entry, matched; no: not added (undone, deleted or older than `start`). */
export interface KEv { k: KKind; d: Day; amt: Paise; isin?: string; sym?: string; q?: number; ref?: string; tx?: string; own?: boolean; no?: boolean; est?: boolean }
export interface KiteRec extends Rec { wallet: string; bank: string; start: Day; got?: Day; ev: Record<string, KEv>; led: Record<Day, Paise>; units: Record<string, { d: Day; q: number; sym: string }>; ord?: { d: Day; L: { sym: string; q: number; side: string }[] } | null; ask?: Record<string, string> }
export interface KTrade extends Rec { broker: string; sym: string; isin: string; date: Day; side: string; qty: number; price: number; ex: string; at: string; note?: boolean }
export interface Note { d: Day; lines: { isin: string; sym: string; side: "buy" | "sell"; q: number; amt: Paise }[]; trades: KTrade[]; chg: Paise }
export interface LedLine { d: Day; text: string; dr: Paise; cr: Paise; bal: Paise; ref: string }
export const MATCH_FROM: Day = "2026-04-01";

const text = (r: Row): string => r.map((c) => c.v).join(" ").replace(/\s+/g, " ").trim();
const dmy = (s: string): Day => { const m = s.match(/(\d\d)[/-](\d\d)[/-](20\d\d)/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ""; };
/** (1,283.70) and −1283.70 are taken away. */
const fig = (s: string): number => { const v = parseFloat(s.replace(/[(),₹\s−-]/g, "")); return isFinite(v) ? (/^\s*[(−-]/.test(s) ? -v : v) : NaN; };
const P = (r: number): Paise => Math.round(r * 100);
const symOf = (s: string): string => s.toUpperCase().replace(/-(EQ|BE|RR|E|SM|ST|BZ|X|A|B|T)$/, "").trim();

/* ---------- Zerodha's papers ---------- */
/** A day's contract note: each share bought or sold, every trade in it, and the charges. Null unless its figures make each other. */
export function readNote(rows: Row[]): Note | null {
  const T = rows.map(text), d = dmy(T.find((t) => /trade date\s*:/i.test(t)) ?? ""); if (!d) return null;
  const lines: Note["lines"] = [], trades: KTrade[] = [], sum = new Map<string, number>(); let obl = NaN, net = NaN;
  for (const r of rows) {
    const c = r.map((x) => x.v), t = text(r);
    if (/^IN[A-Z0-9]{10}$/.test(c[0] ?? "") && c.length >= 14) {
      const n = c.slice(-12).map(fig), [bq, bp, , , bv, sq, sp, , , sv] = n as number[], sym = c.slice(1, -12).join("");
      if (!n.every(isFinite) || Math.abs(bq! * bp! - bv!) > 0.02 + bq! * 0.0001 || Math.abs(sq! * sp! - sv!) > 0.02 + sq! * 0.0001) return null;
      if (bq! > 0) lines.push({ isin: c[0]!, sym: symOf(sym), side: "buy", q: bq!, amt: P(bv!) }); if (sq! > 0) lines.push({ isin: c[0]!, sym: symOf(sym), side: "sell", q: sq!, amt: P(sv!) });
    }
    const m = t.match(/^(\d{8,}) (\d\d:\d\d:\d\d) (\d+) (\d\d:\d\d:\d\d) (.+?)\s*\/\s*(IN[A-Z0-9]{10}) (B|S) (NSE|BSE)\w* (\d+(?:\.\d+)?) [\d.,]+ ([\d,]+\.\d+) .*?\(?([\d,]+\.\d+)\)?$/);
    if (m) {
      const side = m[7] === "S" ? "sell" : "buy", qty = +m[9]!, v = fig(m[11]!);
      trades.push({ id: `kt:${m[8]}:${d}:${m[3]}:${m[1]}`, broker: "Kite", sym: m[5]!.replace(/-EQ$/, ""), isin: m[6]!, date: d, side, qty, price: fig(m[10]!), ex: m[8]!, at: `${d}T${m[4]}`, note: true });
      const k = m[6]! + side; sum.set(k, (sum.get(k) ?? 0) + Math.abs(v));
    }
    if (/^pay ?in\s*\/\s*pay ?out obligation/i.test(t)) obl = fig(c[c.length - 1]!); if (/^net amount receivable/i.test(t)) net = fig(c[c.length - 1]!);
  }
  if (!lines.length || !isFinite(obl) || !isFinite(net)) return null;
  const all = lines.reduce((a, l) => a + (l.side === "buy" ? -l.amt : l.amt), 0), chg = P(obl) - P(net);
  if (Math.abs(all - P(obl)) > 5 * lines.length || chg < -5) return null;
  // the trades are kept only when they add up to the day's shares
  const fits = lines.every((l) => Math.abs(P(sum.get(l.isin + l.side) ?? 0) - l.amt) <= 5 + trades.length && Math.abs(trades.filter((t) => t.isin === l.isin && t.side === l.side).reduce((a, t) => a + t.qty, 0) - l.q) < 1e-6);
  return { d, lines, trades: fits ? trades : [], chg: Math.max(0, chg) };
}
/** The weekly statement of the wallet: each line, and the balance after it. Null unless the balances follow. */
export function readLedger(rows: Row[]): LedLine[] | null {
  const h = rows.findIndex((r) => /particulars/i.test(text(r)) && /balance/i.test(text(r))); if (h < 0) return null;
  const nx = rows[h]!.find((c) => /particulars/i.test(c.v))!.x, out: LedLine[] = [];
  for (const r of rows.slice(h + 1)) {
    const t = text(r); if (/^pending obligations|system generated/i.test(t)) break;
    const d = r[0]?.v ?? "";
    if (/^\d{4}-\d\d-\d\d$/.test(d)) {
      const n = r.slice(-3).map((c) => fig(c.v)); if (!n.every(isFinite)) return null;
      out.push({ d, text: r.find((c) => Math.abs(c.x - nx) < 12)?.v ?? "", dr: P(n[0]!), cr: P(n[1]!), bal: P(n[2]!), ref: "" });
    } else if (out.length) { const c = r.find((x) => Math.abs(x.x - nx) < 12); if (c) out[out.length - 1]!.text += ` ${c.v}`; }
  }
  return follows(out.map((l) => ({ ...l, ref: refOf(l.text) })));
}
const refOf = (t: string): string => t.match(/reference (?:number|no\.?)\s*:?\s*(\w{6,})/i)?.[1] ?? "";
const follows = (L: LedLine[]): LedLine[] | null => (L.every((l, i) => !i || Math.abs(L[i - 1]!.bal - l.dr + l.cr - l.bal) <= 1) ? L : null);
/** The weekly statement of shares: what's held of each one that moved. */
export function readShares(rows: Row[]): { isin: string; d: Day; q: number }[] {
  const out = new Map<string, { isin: string; d: Day; q: number }>(), h = rows.find((r) => /isin code/i.test(text(r)) && /balance/i.test(text(r))), bx = h?.find((c) => /^balance/i.test(c.v))?.x; if (bx === undefined) return [];
  for (const r of rows) {
    if (/^pending obligations/i.test(text(r))) break; const isin = r.find((c) => /^IN[A-Z0-9]{10}$/.test(c.v))?.v, d = r[0]?.v ?? "", q = fig(r.find((c) => Math.abs(c.x - bx) < 14)?.v ?? "");
    if (isin && /^\d{4}-\d\d-\d\d$/.test(d) && isFinite(q)) out.set(isin, { isin, d, q });
  }
  return [...out.values()];
}
const MON = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
/** "₹3300.00 has been deposited to Zerodha equity from account 0000 through UPI on 3 Dec 2026 … Reference number is …" */
export function readDeposit(t: string): { d: Day; amt: Paise; ref: string; last4: string } | null {
  const m = t.replace(/\s+/g, " ").match(/₹\s?([\d,]+(?:\.\d+)?) has been deposited [^₹]*? on (\d{1,2}) ([a-z]{3})\w* (20\d\d).*?reference number is (\w+)/i); if (!m) return null;
  const mo = MON.indexOf(m[3]!.toLowerCase()); return mo < 0 ? null : { d: `${m[4]}-${String(mo + 1).padStart(2, "0")}-${m[2]!.padStart(2, "0")}`, amt: P(fig(m[1]!)), ref: m[5]!, last4: t.match(/from account \w*?(\d{4})\b/i)?.[1] ?? "" };
}
/** "We've transferred unused funds of Rs. 23.46 from your trading account … back to your bank account" */
export function readSettled(t: string): Paise | null { const m = t.replace(/\s+/g, " ").match(/transferred unused funds of (?:Rs\.?|₹)\s?([\d,]+(?:\.\d+)?)/i); return m ? P(fig(m[1]!)) : null; }
/** "BEL NSE BUY · Qty 3" */
export function readSip(t: string): { sym: string; q: number; side: string }[] { return [...t.matchAll(/([A-Z0-9&-]{2,20})\s+(?:NSE|BSE)\s+(BUY|SELL)\s*[·|•-]?\s*Qty\s*(\d+)/g)].map((m) => ({ sym: symOf(m[1]!), q: +m[3]!, side: m[2]!.toLowerCase() })); }

/* ---------- Console's files ---------- */
const norm = (s: unknown): string => String(s ?? "").toLowerCase().replace(/[^a-z]/g, "");
export function csvRows(t: string): string[][] {
  const out: string[][] = []; let r: string[] = [], c = "", q = false;
  for (let i = 0; i < t.length; i++) { const x = t[i]!; if (q) { if (x === '"') { if (t[i + 1] === '"') { c += x; i++; } else q = false; } else c += x; } else if (x === '"') q = true; else if (x === ",") { r.push(c); c = ""; } else if (x === "\n" || x === "\r") { if (x === "\r" && t[i + 1] === "\n") i++; r.push(c); c = ""; if (r.some(Boolean)) out.push(r); r = []; } else c += x; }
  r.push(c); if (r.some(Boolean)) out.push(r); return out;
}
/** A tradebook's rows, from Excel or CSV: both spell their headings differently. Null: not a tradebook. */
export function readTradebook(rows: unknown[][]): KTrade[] | null {
  const hi = rows.findIndex((r) => r && r.some((c) => norm(c) === "symbol") && r.some((c) => norm(c) === "tradetype")); if (hi < 0) return null;
  const H = rows[hi]!.map(norm), at = (r: unknown[], n: string): string => { const i = H.indexOf(n); return i < 0 ? "" : String(r[i] ?? "").trim(); }, out: KTrade[] = [];
  for (const r of rows.slice(hi + 1)) {
    if (!r || !at(r, "symbol")) continue; const d = at(r, "tradedate").slice(0, 10), side = at(r, "tradetype").toLowerCase(), qty = +at(r, "quantity"), price = +at(r, "price");
    if (!/^\d{4}-\d\d-\d\d$/.test(d) || !(qty > 0) || !(price >= 0) || !/^(buy|sell)$/.test(side)) continue; if (at(r, "segment") && !/eq/i.test(at(r, "segment"))) continue;
    out.push({ id: `kt:${at(r, "exchange")}:${d}:${at(r, "tradeid")}:${at(r, "orderid")}`, broker: "Kite", sym: at(r, "symbol"), isin: at(r, "isin"), date: d, side, qty, price, ex: at(r, "exchange"), at: at(r, "orderexecutiontime") });
  }
  return out;
}
/** Console's funds statement. Null: not one, or its balances don't follow. */
export function readFunds(rows: unknown[][]): LedLine[] | null {
  const hi = rows.findIndex((r) => r && r.some((c) => norm(c) === "particulars") && r.some((c) => norm(c) === "netbalance" || norm(c) === "balance")); if (hi < 0) return null;
  const H = rows[hi]!.map(norm), ix = (...n: string[]): number => H.findIndex((h) => n.includes(h)), [pi, di, dr, cr, bi] = [ix("particulars"), ix("postingdate", "date", "transactiondate"), ix("debit", "debitrs"), ix("credit", "creditrs"), ix("netbalance", "balance", "balancers")]; if (Math.min(di, dr, cr, bi) < 0) return null;
  const out: LedLine[] = [];
  for (const r of rows.slice(hi + 1)) { const d = String(r?.[di] ?? "").slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(d)) continue; const t = String(r[pi] ?? ""), n = (i: number): number => { const v = fig(String(r[i] ?? "0")); return isFinite(v) ? P(v) : 0; }; out.push({ d, text: t, dr: n(dr), cr: n(cr), bal: n(bi), ref: refOf(t) }); }
  const up = follows(out); if (up) return up; return follows([...out].reverse());   // some files are newest first
}

/* ---------- into events ---------- */
export interface Papers { notes: Note[]; trades: KTrade[]; led: LedLine[]; dep: { d: Day; amt: Paise; ref: string }[]; settled: { d: Day; amt: Paise }[]; shares: { isin: string; d: Day; q: number }[]; ord: KiteRec["ord"]; live?: Live }
/** The day so far, from Kite with his own key: prices are final, charges an estimate (null: not known). */
export interface Live { d: Day; lines: Note["lines"]; chg: Paise | null; payin: Paise; live: Paise }
export const noPapers = (): Papers => ({ notes: [], trades: [], led: [], dep: [], settled: [], shares: [], ord: null });
const gap = (a: Day, b: Day): number => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const bill = (t: string): boolean => /net settlement for equity|net obligation for equity/i.test(t);
/** Every step the papers tell, by its key. The wallet's statement is the last word on charges and money in and out. */
export function eventsOf(p: Papers, had: Record<string, KEv> = {}): Record<string, KEv> {
  const E: Record<string, KEv> = {}, day = new Map<Day, Map<string, KEv>>(), put = (k: string, e: KEv): void => { E[k] = e; };
  const deal = (d: Day, isin: string, sym: string, side: "buy" | "sell", q: number, amt: Paise): void => { const m = day.get(d) ?? new Map<string, KEv>(), k = `${side}:${d}:${isin || sym}`, x = m.get(k); if (x) { x.q = +(x.q! + q).toFixed(6); x.amt += amt; } else m.set(k, { k: side, d, amt, isin, sym: symOf(sym), q }); day.set(d, m); };
  const noted = new Set(p.notes.map((n) => n.d)); for (const n of p.notes) { day.delete(n.d); for (const l of n.lines) deal(n.d, l.isin, l.sym, l.side, l.q, l.amt); if (n.chg > 0) put(`chg:${n.d}`, { k: "chg", d: n.d, amt: n.chg }); }
  for (const t of p.trades) if (!noted.has(t.date) && t.date >= MATCH_FROM) deal(t.date, t.isin, t.sym, t.side === "sell" ? "sell" : "buy", t.qty, Math.round(t.qty * t.price * 100));
  if (p.live && !noted.has(p.live.d)) {
    const L = p.live, isin = (sym: string): string => Object.values(had).find((e) => e.isin && e.sym === symOf(sym))?.isin ?? ""; for (const l of L.lines) deal(L.d, l.isin || isin(l.sym), l.sym, l.side, l.q, l.amt);
    if (L.lines.length && L.chg && !(had[`chg:${L.d}`] && !had[`chg:${L.d}`]!.est)) put(`chg:${L.d}`, { k: "chg", d: L.d, amt: L.chg, est: true });
  }
  for (const m of day.values()) for (const [k, e] of m) put(k, { ...e, amt: Math.round(e.amt) });
  for (const x of p.dep) put(`in:${x.ref}`, { k: "in", d: x.d, amt: x.amt, ref: x.ref });
  // money that came today and that no email tells yet
  if (p.live?.payin) { const L = p.live, got = Object.entries({ ...had, ...E }).filter(([k, e]) => e.k === "in" && e.d === L.d && k !== `in:${L.d}:now`).reduce((a, [, e]) => a + e.amt, 0); if (L.payin > got) put(`in:${L.d}:now`, { k: "in", d: L.d, amt: L.payin - got }); }
  const net = (d: Day): number | null => { const L = Object.values({ ...had, ...E }).filter((e) => e.d === d && (e.k === "buy" || e.k === "sell")); return L.length ? L.reduce((a, e) => a + (e.k === "buy" ? -e.amt : e.amt), 0) : null; };
  const bills = new Map<Day, number>(), nth = new Map<string, number>();
  for (const l of p.led) {
    const v = l.cr - l.dr; if (!v || l.d < MATCH_FROM) continue; if (bill(l.text)) { bills.set(l.d, (bills.get(l.d) ?? 0) + v); continue; }
    const id = (k: string): string => { const b = `${k}:${l.d}:${Math.abs(v)}`, n = nth.get(b) ?? 0; nth.set(b, n + 1); return n ? `${b}:${n}` : b; };
    if (v > 0 && (l.ref || /funds added|fund(s)? (transfer|received)|pay-?in/i.test(l.text))) put(l.ref ? `in:${l.ref}` : id("in"), { k: "in", d: l.d, amt: v, ref: l.ref });
    else if (v < 0 && /pay-?out|funds (transferred|withdrawn|auto-settled)|settle[md].*bank|bank account/i.test(l.text)) put(id("out"), { k: "out", d: l.d, amt: -v });
    else put(id("fee"), { k: "chg", d: l.d, amt: -v, sym: l.text.slice(0, 60) });
  }
  for (const [d, v] of bills) { const n = net(d); if (n !== null && Math.abs(n - v) < 200000) { const c = n - v; if (c > 0) put(`chg:${d}`, { k: "chg", d, amt: c }); else delete E[`chg:${d}`]; } }
  // the notice of money sent back, until the statement has it
  for (const s of p.settled) { const k = Object.entries({ ...had, ...E }).find(([, e]) => e.k === "out" && e.amt === s.amt && gap(e.d, s.d) <= 5); if (!k) put(`out:${s.d}:${s.amt}`, { k: "out", d: s.d, amt: s.amt }); }
  // the statement's own line for one that was known from a notice: the same event
  for (const [k, e] of Object.entries(E)) if (e.k === "out") { const old = Object.entries(had).find(([o, x]) => o !== k && x.k === "out" && x.amt === e.amt && gap(x.d, e.d) <= 5 && !p.led.some((l) => l.d === x.d && l.dr === x.amt)); if (old) { delete E[k]; E[old[0]] = { ...e, d: old[1].d }; } }
  return E;
}

/* ---------- his entries ---------- */
export type KTxn = Txn & { instrument?: string; invType?: string; units?: number; sale?: boolean; salePrice?: number; toAccountId?: string; note?: string; categoryId?: string; src?: string; pastIncl?: string };
const lc = (s: unknown): string => String(s ?? "").trim().toLowerCase();
export const kiteRec = (d: MoneyData): KiteRec | undefined => d.byId<KiteRec>("settings", "kite");
type Acc = Rec & { name?: string; type?: string; hidden?: boolean; opening?: Paise };
/** The Kite wallet and the bank that feeds it, as far as his entries tell. */
export function guess(d: MoneyData): { wallet: string; bank: string } {
  const A = d.live<Acc>("accounts"), wallet = A.find((a) => !a.hidden && /kite|zerodha/i.test(a.name ?? "") && a.type !== "loan")?.id ?? "", from = d.live<KTxn>("txns").filter((t) => t.type === "transfer" && t.toAccountId === wallet && wallet).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  return { wallet, bank: from?.accountId ?? A.find((a) => a.type === "bank" && !a.hidden && /hdfc/i.test(a.name ?? ""))?.id ?? A.find((a) => a.type === "bank" && !a.hidden)?.id ?? "" };
}
/** The first day the wallet is in his entries: nothing older is added by itself. */
export const firstDay = (d: MoneyData, wallet: string): Day => d.live<KTxn>("txns").reduce((m, t) => ((t.accountId === wallet || t.toAccountId === wallet) && t.date && (!m || t.date < m) ? t.date : m), "") || d.today;
const isKite = (h: GHold): boolean => /kite|zerodha/i.test(String(h.platform ?? ""));
const isinOf = (h: GHold): string => (String(h.px ?? "").startsWith("stk:") ? String(h.px).slice(4) : "");
/** The holdings an event could be about: the one on Kite first. */
export function holdsOf(d: MoneyData, e: { isin?: string; sym?: string }): GHold[] {
  return d.live<GHold>("holdings").filter((h) => ["Stock", "Gold", "Mutual Fund"].includes(String(h.type)) && ((!!e.isin && (isinOf(h) === e.isin || (h.aka ?? []).includes(e.isin))) || (!isinOf(h) && !!e.sym && [h.name, h.instrument, ...(h.aka ?? [])].some((n) => symOf(String(n ?? "")) === e.sym)))).sort((a, b) => Number(isKite(b)) - Number(isKite(a)));
}
export const txOf = (d: MoneyData, e: KEv): KTxn | undefined => { const t = e.tx ? d.byId<KTxn & { deleted?: boolean }>("txns", e.tx) : undefined; return t && !t.deleted ? t : undefined; };
const val = (t: KTxn): Paise => Math.abs(num(t.amount));
/** What his entry has otherwise than Kite; "" when they agree. A paisa here or there is rounding. */
export function differs(e: KEv, t: KTxn): string {
  const w: string[] = []; if (Math.abs(val(t) - e.amt) > 1) w.push("amount"); if (e.q && Math.abs(Math.abs(num(t.units)) - e.q) > 1e-6) w.push("units"); if (t.date !== e.d && gap(t.date ?? e.d, e.d) > (e.k === "in" || e.k === "out" ? 1 : 0)) w.push("date");
  return w.join(", ");
}
export interface Ask { key: string; ev: KEv; tx: KTxn }
export interface Taken { rec: KiteRec; ops: { c: string; r: Rec }[]; added: string[]; matched: string[]; asks: Ask[]; before: { c: string; r: Rec }[]; made: { c: string; id: string }[]; opening: { was: Paise; now: Paise } | null }
type Id = () => string;
/** One event's own entry, made from Kite's figures. */
export function entryOf(d: MoneyData, K: KiteRec, e: KEv, id: string, hold?: GHold): KTxn {
  const o = { id, date: e.d, src: "kite" } as KTxn;
  if (e.k === "in") return { ...o, type: "transfer", amount: e.amt, accountId: K.bank, toAccountId: K.wallet } as KTxn;
  if (e.k === "out") return { ...o, type: "transfer", amount: e.amt, accountId: K.wallet, toAccountId: K.bank } as KTxn;
  if (e.k === "chg") return { ...o, ...(e.amt < 0 ? { type: "income", amount: -e.amt } : { type: "expense", amount: e.amt, categoryId: feeCat(d) ?? undefined }), accountId: K.wallet, note: e.sym || "Zerodha charges" } as KTxn;
  const ins = String(hold?.instrument || hold?.name || e.sym), incl = hold?.inclTo || hold?.history?.[0]?.date || "", inv = { ...o, type: "investment", accountId: K.wallet, instrument: ins, invType: String(hold?.type ?? "Stock"), note: "" };
  return (e.k === "buy" ? { ...inv, amount: e.amt, units: e.q } : { ...inv, sale: true, amount: -e.amt, units: -e.q!, salePrice: +(e.amt / 100 / e.q!).toFixed(4), ...(incl && e.d <= incl ? { pastIncl: incl } : {}) }) as KTxn;
}
/** The papers into his data: matched with what's there, the rest added from `start` on, and what's unclear asked. */
export function take(d: MoneyData, K0: KiteRec, p: Papers, id: Id): Taken {
  const K: KiteRec = { ...K0, ev: { ...K0.ev }, led: { ...K0.led }, units: { ...K0.units } }, New = eventsOf(p, K0.ev), used = new Set(Object.values(K.ev).map((e) => e.tx).filter(Boolean)), T = d.live<KTxn>("txns").filter((t) => String(t.date) >= "2026-03-20" && !(t as { hist?: boolean }).hist);
  const R: Taken = { rec: K, ops: [], added: [], matched: [], asks: [], before: [], made: [], opening: null }, holds = new Map<string, GHold>(), names = new Set(d.live<GHold>("holdings").map((h) => lc(h.instrument || h.name)));
  // known from Kite's own answer first, now from a paper with its number: the same event, under the paper's name
  for (const [key, e] of Object.entries(New)) {
    if (K.ev[key]) continue; const was = e.k === "in" && e.ref ? Object.entries(K.ev).find(([k, x]) => k.endsWith(":now") && x.amt === e.amt && gap(x.d, e.d) <= 1) : e.k === "buy" || e.k === "sell" ? Object.entries(K.ev).find(([, x]) => x.k === e.k && x.d === e.d && x.sym === e.sym && !x.isin !== !e.isin) : undefined; if (!was) continue;
    if (was[1].isin && !e.isin) { delete New[key]; New[was[0]] = { ...e, isin: was[1].isin }; continue; }
    delete K.ev[was[0]]; K.ev[key] = { ...was[1], ...(e.isin ? { isin: e.isin } : {}), ...(e.ref ? { ref: e.ref } : {}) }; if (K.ask?.[was[0]]) { const { [was[0]]: id, ...left } = K.ask; K.ask = { ...left, [key]: id! }; }
  }
  // money of a day that was one sum and turns out to be several payments: the sum goes, each payment is taken for itself
  for (const [k, x] of Object.entries(K.ev)) if (k.endsWith(":now") && !New[k] && Object.values(New).some((e) => e.k === "in" && e.ref && e.d === x.d)) {
    const t = txOf(d, x); if (t && !x.own && val(t) === x.amt) { R.before.push({ c: "txns", r: t }); R.ops.push({ c: "txns", r: { ...t, deleted: true } as unknown as Rec }); used.add(t.id); } if (!t || !x.own) delete K.ev[k];
  }
  const free = (t: KTxn): boolean => !used.has(t.id), W = K.wallet;
  const near = (e: KEv, n: number, f: (t: KTxn) => boolean): KTxn[] => T.filter((t) => free(t) && f(t) && gap(t.date ?? "", e.d) <= n).sort((a, b) => gap(a.date!, e.d) - gap(b.date!, e.d));
  for (const [key, e] of Object.entries(New).sort((a, b) => a[1].d.localeCompare(b[1].d) || "in buy sell chg out".indexOf(a[1].k) - "in buy sell chg out".indexOf(b[1].k))) {
    const old = K.ev[key];
    if (old) {   // known: the final figure takes the place of the first one, in an entry he hasn't touched
      const t = txOf(d, old); if (e.k === "chg" && K0.led[e.d] !== undefined && !p.led.some((l) => l.d === e.d)) continue;   // the wallet's statement has said it already
      K.ev[key] = { ...old, amt: e.amt, q: e.q ?? old.q }; if (old.est && !e.est) delete K.ev[key]!.est;
      if (t && !old.own && (old.amt !== e.amt || (e.q ?? old.q) !== old.q) && val(t) === old.amt && Math.abs(num(t.units)) === (old.q ?? 0)) { R.before.push({ c: "txns", r: t }); R.ops.push({ c: "txns", r: { ...t, amount: num(t.amount) < 0 ? -e.amt : e.amt, ...(e.q && t.units ? { units: num(t.units) < 0 ? -e.q : e.q } : {}) } as Rec }); }
      continue;
    }
    let hit: KTxn | undefined, ask: KTxn | undefined;
    if (e.k === "in" || e.k === "out") {
      const L = near(e, 3, (t) => t.type === "transfer" && (e.k === "in" ? t.toAccountId === W : t.accountId === W)); hit = L.find((t) => val(t) === e.amt);
      // an amount another payment of these days has is that one's entry, not this one's
      if (!hit) ask = L.find((t) => !Object.values(New).some((x) => x !== e && x.k === e.k && x.amt === val(t) && gap(x.d, t.date!) <= 3));
    } else if (e.k === "chg") hit = near(e, 3, (t) => t.accountId === W && (t.type === "expense" || t.type === "income") && Math.abs(val(t) - Math.abs(e.amt)) <= 5)[0];
    else {
      const H = holdsOf(d, e), N = new Set([...H.flatMap((h) => [lc(h.instrument || h.name), lc(h.name)]), lc(e.sym)]), L = near(e, 5, (t) => t.type === "investment" && N.has(lc(t.instrument)) && !!(t.sale || num(t.units) < 0) === (e.k === "sell")), u = (t: KTxn): number => Math.abs(num(t.units));
      hit = L.find((t) => Math.abs(u(t) - e.q!) < 1e-6 && Math.abs(val(t) - e.amt) <= Math.max(200, e.amt * 0.01)) ?? L.find((t) => !u(t) && Math.abs(val(t) - e.amt) <= Math.max(200, e.amt * 0.01)); if (!hit) ask = L[0];
    }
    if (hit) {
      used.add(hit.id); K.ev[key] = { ...e, tx: hit.id, own: true }; R.matched.push(key);
      if (e.q && !num(hit.units)) { R.before.push({ c: "txns", r: hit }); R.ops.push({ c: "txns", r: { ...hit, units: e.k === "sell" ? -e.q : e.q } as Rec }); }
    } else if (e.d < K.start) K.ev[key] = { ...e, no: true };
    else if (ask) { K.ev[key] = { ...e, no: true }; R.asks.push({ key, ev: e, tx: ask }); K.ask = { ...K.ask, [key]: ask.id }; used.add(ask.id); }
    else { add(key, e); }
  }
  function add(key: string, e: KEv): void {
    let h: GHold | undefined;
    if (e.k === "buy" || e.k === "sell") {
      h = holds.get(e.isin || e.sym!) ?? holdsOf(d, e)[0];
      if (!h && e.k === "buy") { const name = names.has(lc(e.sym)) ? `${e.sym} (Kite)` : e.sym!; h = { id: id(), type: "Stock", name, instrument: name, platform: "Kite", openUnits: 0, openInvested: 0, price: +(e.amt / 100 / e.q!).toFixed(4), priceDate: e.d, ...(e.isin ? { px: `stk:${e.isin}` } : {}) } as unknown as GHold; holds.set(e.isin || e.sym!, h); names.add(lc(name)); R.ops.push({ c: "holdings", r: h as unknown as Rec }); R.made.push({ c: "holdings", id: h.id }); }
    }
    const t = entryOf(d, K, e, id(), h); K.ev[key] = { ...e, tx: t.id }; R.ops.push({ c: "txns", r: t as unknown as Rec }); R.made.push({ c: "txns", id: t.id }); R.added.push(key);
  }
  const have = new Set(d.all("trades").map((t) => t.id)), seen = new Set(d.live<KTrade>("trades").map((t) => `${t.date}|${t.isin}|${String(t.id).split(":")[3] ?? ""}`));
  for (const t of [...p.notes.flatMap((n) => n.trades), ...p.trades]) if (!have.has(t.id) && !(String(t.id).split(":")[3] && seen.has(`${t.date}|${t.isin}|${t.id.split(":")[3]}`))) { have.add(t.id); R.ops.push({ c: "trades", r: t }); R.made.push({ c: "trades", id: t.id }); }
  for (const l of p.led) K.led[l.d] = l.bal;
  for (const s of p.shares) if (!K.units[s.isin] || K.units[s.isin]!.d <= s.d) K.units[s.isin] = { d: s.d, q: s.q, sym: K.units[s.isin]?.sym || Object.values(K.ev).find((e) => e.isin === s.isin)?.sym || "" };
  if (p.ord && !p.notes.some((n) => n.d >= p.ord!.d) && !(K.ord && K.ord.d > p.ord.d)) K.ord = p.ord; if (K.ord && Object.values(K.ev).some((e) => (e.k === "buy" || e.k === "sell") && e.d >= K.ord!.d)) K.ord = null;
  // the wallet's starting balance, the first time its statement is seen: what Kite had just before the wallet's first day here
  const a = d.byId<Acc>("accounts", W), first = p.led.find((l) => l.d >= K.start), prev = first && [...p.led].filter((l) => l.d < K.start).pop();
  if (a && first && !Object.keys(K0.led).length && firstDay(d, W) >= first.d) { const now = prev ? prev.bal : first.bal - first.cr + first.dr, was = num(a.opening); if (now !== was && Math.abs(now - was) <= 100000) { R.before.push({ c: "accounts", r: a }); R.ops.push({ c: "accounts", r: { ...a, opening: now } as Rec }); R.opening = { was, now }; } }
  K.got = d.today; return R;
}

/* ---------- is it in sync? ---------- */
/** The wallet here beside Kite's, on the last day Kite's statement has. */
export function walletCheck(d: MoneyData, K: KiteRec): { now: Paise; d: Day; kite: Paise; app: Paise; diff: Paise } | null {
  const now = balances(d).get(K.wallet) ?? 0, L = Object.keys(K.led).sort(), at = L[L.length - 1]; if (!at) return null;
  const app = balances(d, at).get(K.wallet) ?? 0, diff = K.led[at]! - app; return { now, d: at, kite: K.led[at]!, app, diff: Math.abs(diff) <= 5 ? 0 : diff };
}
/** Shares whose number here isn't what the statement had, later purchases and sales counted. */
export function unitsOff(d: MoneyData, K: KiteRec): { isin: string; name: string; kite: number; app: number }[] {
  const out: { isin: string; name: string; kite: number; app: number }[] = [];
  for (const [isin, u] of Object.entries(K.units)) {
    // delivery is a working day after the trade
    const later = Object.values(K.ev).filter((e) => e.isin === isin && e.d >= u.d).reduce((a, e) => a + (e.k === "buy" ? e.q! : e.k === "sell" ? -e.q! : 0), 0), H = holdsOf(d, { isin }), kite = u.q + later, sum = (L: GHold[]): number => L.reduce((a, h) => a + holdingSum(d, h).units, 0), mine = H.filter(isKite), app = sum(mine.length ? mine : H);
    if (Math.abs(app - kite) > 1e-6 && Math.abs(sum(H) - kite) > 1e-6) out.push({ isin, name: String((mine[0] ?? H[0])?.name ?? (u.sym || isin)), kite, app });
  }
  return out;
}
/** What a sale made: paid, profit, and how much of it is long-term. Null while some shares have no purchase. */
export function saleOf(d: MoneyData, e: KEv): { paid: number; profit: number; lt: number; st: number; ltq: number; stq: number; short: number; undated: number } | null {
  const h = holdsOf(d, e)[0]; if (!h) return null; const g = holdGains(d, h), kind = kindOfTax(h), S = g.sold.filter((s) => s.d === e.d), r = { paid: 0, profit: 0, lt: 0, st: 0, ltq: 0, stq: 0, undated: g.undated, short: g.short.filter((s) => s.d === e.d).reduce((a, s) => a + s.q, 0) };
  for (const s of S) { const v = s.got - s.cost; r.paid += s.cost; r.profit += v; if (isLong(kind, s.bought, s.d)) { r.lt += v; r.ltq += s.q; } else { r.st += v; r.stq += s.q; } }
  return S.length || r.short ? r : null;
}
/** The layout without the figures and names, for a report when a paper can't be read. */
export const maskedRows = (rows: Row[]): string => rows.map((r) => r.map((c) => `${Math.round(c.x)}:${c.v.replace(/\d/g, "9").replace(/[A-Za-z]{3,}/g, (w) => (/^(isin|security|name|symbol|quantity|wap|brokerage|total|buy|sell|value|net|obligation|pay|out|trade|date|order|time|exchange|unit|rate|annexure|equity|amount|receivable|payable|client|debit|credit|balance|particulars|narration|scrip|settlement|charges|tax|duty|stamp|funds|added|using|upi|with|reference|number|for|the|and|from)$/i.test(w) ? w : "xxx"))}`).join(" | ")).join("\n").slice(0, 9000);
