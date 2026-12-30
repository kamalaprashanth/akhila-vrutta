/**
 * US stocks from the broker's monthly statements (approved mockups 87 to 92, 30 Dec 2026). Vested keeps its accounts at DriveWealth, whose
 * statement has every dollar in and out. The statements are the whole truth: purchases, dividends, fees and the wallet are worked out again
 * from them each time, so loading a month twice changes nothing. Dollars are kept as in the statement; rupees are in paise.
 */
import { num, type MoneyData, type Paise, type Rec } from "./data.ts";
import { fifo, type Ev } from "./gains.ts";
import { sbiRate } from "./sbi.ts";

export type Cell = { x: number; v: string };
export type Kind = "in" | "out" | "buy" | "sell" | "payout" | "div" | "tax" | "fee" | "bonus" | "int" | "split" | "other";
export interface UsLine { d: string; /** settled */ s: string; k: Kind; amt: number; sym?: string; name?: string; q?: number; p?: number; text?: string }
export interface UsHold { q: number; p: number; cost: number; name: string }
export interface UsMonth { from: string; to: string; last: number; cash: number; hold: Record<string, UsHold>; lines: UsLine[]; /** Whose statement: ves, ind, or not known. */ by?: string; /** Who holds the account, when it isn't DriveWealth. */ who?: string }
/** What a deposit cost: rupees exchanged and GST (paise), and the bank. `none`: he has no receipt, the day's rate is used. */
export interface UsDep { bank?: string; inr?: Paise; gst?: Paise; none?: boolean; tx?: string; fee?: string }
export interface UsRec extends Rec { name: string; wallet?: string; months: Record<string, UsMonth>; dep: Record<string, UsDep>; /** INDmoney's Dividends Report: it says which dividends the statements' "Others" are. */ divs?: UsDiv[] }
/** One dividend in a broker's own report: before tax, and the US tax. */
export interface UsDiv { d: string; sym: string; name: string; g: number; t: number }
export interface UsSite { key: string; name: string; re: RegExp; who: string; at: string }
export const US_SITES: UsSite[] = [{ key: "ves", name: "Vested", re: /vested/i, who: "DriveWealth, LLC", at: "United States of America" },
  { key: "ind", name: "INDmoney", re: /ind\s*money|indstocks|indwealth/i, who: "DriveWealth, LLC", at: "United States of America" }];
export const usSite = (key: string): UsSite => US_SITES.find((s) => s.key === key) ?? US_SITES[0]!;
export const usRec = (d: MoneyData, key: string): UsRec | undefined => { const r = d.byId<UsRec>("settings", `us:${key}`); return r && !r.deleted ? r : undefined; };

/* ---------- reading one statement ---------- */
const NODAY = "The statement doesn't give the day";
/** Money the statement has in its totals only. */
export const OTHERS = "Others, which the statement doesn't explain";
const MON = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const usd = (s: string | undefined): number => { const m = /^\(?-?\$?\(?([\d,]*\.?\d+)\)?$/.exec(String(s ?? "").trim()); if (!m) return NaN; const v = parseFloat(m[1]!.replace(/,/g, "")); return /[(-]/.test(String(s)) ? -v : v; };
const iso = (s: string): string => { const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(s); return m ? `${m[3]}-${m[1]}-${m[2]}` : ""; };
const kindOf = (type: string, text: string, amt: number, q: number): Kind => {
  const t = type.toUpperCase();
  if (/^(BUY|SPUR)$/.test(t)) return "buy"; if (/^(SELL|SSAL)$/.test(t)) return "sell";
  if (/TAX|NRA/.test(t)) return "tax"; if (/^DIV|^CDIV|^SDIV/.test(t)) return amt < 0 ? "tax" : "div"; if (/^INT|^BINT|^SWINT/.test(t)) return "int";
  if (/^(CDEP|CSR|ACH|WIRE)/.test(t)) return amt < 0 ? "out" : "in"; if (/^(CWTH|CSD|CWD)/.test(t)) return "out";
  if (/^(MAC|MAS|MA|MERG|RED|LIQ)/.test(t) && q < 0 && amt > 0) return "payout"; if (/SPLIT|^SPL|^FSPLIT/.test(t) && Math.abs(amt) < 0.005) return "split";
  if (/fee|charge|commission/i.test(text) || /FEE|COMM/.test(t)) return amt > 0 ? "bonus" : "fee"; if (/^JNL/.test(t)) return amt < 0 ? "fee" : "bonus";
  // a code not seen before: what the line does says what it is
  if (q > 0 && amt < 0) return "buy"; if (q < 0 && amt > 0) return "sell";
  if (/withh|\btax\b/i.test(text) && amt < 0) return "tax"; if (/dividend/i.test(text) && amt > 0) return "div"; if (/interest/i.test(text) && amt > 0) return "int";
  return "other";
};
/** Any broker's account statement the app knows; null when it isn't one. */
export function readUs(R: Cell[][]): UsMonth | null {
  const m = readDw(R) ?? readInd(R), t = R.slice(0, 14).flat().map((c) => c.v).join(" "); if (!m) return null;
  return { ...m, by: /INDmoney/i.test(t) ? "ind" : /VF Securities|Vested/i.test(t) ? "ves" : "" };
}
/** A date in any of the ways a statement may write it; where day and month could be either way round, the one inside the period. */
function anyDay(v: string, from: string, to: string): string {
  const p = (n: string | number): string => String(n).padStart(2, "0"), t = v.trim(); let m = /^(\d{4})-(\d\d)-(\d\d)/.exec(t); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[ -]([A-Za-z]{3,9})[ ,-]+(\d{4})/.exec(t); if (m) { const i = MON.findIndex((x) => x.startsWith(m![2]!.toLowerCase().slice(0, 3))); return i < 0 ? "" : `${m[3]}-${p(i + 1)}-${p(m[1]!)}`; }
  m = /^([A-Za-z]{3,9}) (\d{1,2}),? (\d{4})/.exec(t); if (m) { const i = MON.findIndex((x) => x.startsWith(m![1]!.toLowerCase().slice(0, 3))); return i < 0 ? "" : `${m[3]}-${p(i + 1)}-${p(m[2]!)}`; }
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(t); if (!m) return ""; const a = `${m[3]}-${p(m[2]!)}-${p(m[1]!)}`, b = `${m[3]}-${p(m[1]!)}-${p(m[2]!)}`; return a >= from && a <= to ? a : b >= from && b <= to ? b : a;
}
/** INDmoney Global's own statement (its layout in 2026): summaries, then Holdings, Income, Transactions, and Deposits & Withdrawals. */
function readInd(R: Cell[][]): UsMonth | null {
  const T = R.map((r) => r.map((c) => c.v).join(" ")); if (!T.slice(0, 20).some((t) => /^Monthly Account Statement/i.test(t)) || !T.some((t) => /INDmoney Global/i.test(t))) return null;
  const pm = T.map((t) => /(\d{1,2} [A-Za-z]{3,9} \d{4}) - (\d{1,2} [A-Za-z]{3,9} \d{4})/.exec(t)).find(Boolean); if (!pm) return null; const from = anyDay(pm[1]!, "", ""), to = anyDay(pm[2]!, "", "");
  const cash = new Map<string, number>(); for (const r of R) if (r.length === 2 && /^[A-Z]/.test(r[0]!.v) && Number.isFinite(usd(r[1]!.v)) && !cash.has(r[0]!.v)) cash.set(r[0]!.v, usd(r[1]!.v)); const sum = (re: RegExp): number => [...cash].find(([k]) => re.test(k))?.[1] ?? NaN;
  const out: UsMonth = { from, to, last: sum(/^Beginning Balance/i), cash: sum(/^Closing Balance/i), hold: {}, lines: [], who: "INDmoney Global (IFSC) Private Limited" }; if (!from || !to || !Number.isFinite(out.last) || !Number.isFinite(out.cash)) return null;
  let at = "", H: Cell[] = []; const SEC: [RegExp, string][] = [[/^Holdings$/i, "hold"], [/^Income$/i, "inc"], [/^Transactions$/i, "tx"], [/^Deposits & Withdrawals$/i, "dep"], [/^(Disclosures|Realized Returns.*|Account Summary.*|Cash Summary.*)$/i, ""]];
  for (const [i, r0] of R.entries()) {
    const sec = SEC.find(([re]) => re.test(T[i]!)); if (sec) { at = sec[1]; H = []; continue; } if (!at) continue; if (/^(Symbol|Date|Trade Date)$/.test(r0[0]!.v)) { H = r0; continue; } if (!H.length) continue;
    // a cell belongs to the last heading that starts before it, numbers being pushed to the right of theirs
    const col = (re: RegExp): string => { const k = H.findIndex((h) => re.test(h.v)); if (k < 0) return ""; const a = k ? (H[k - 1]!.x + H[k]!.x) / 2 : -1, b = H[k + 1] ? (H[k]!.x + H[k + 1]!.x) / 2 : 1e4; return r0.filter((c) => c.x > a && c.x <= b).map((c) => c.v).join(" "); };
    if (at === "hold") {
      const sym = r0[0]!.v, N = r0.filter((c) => c.x > 150 && Number.isFinite(usd(c.v))); if (r0[0]!.x > 50 || !/^[A-Z][A-Z0-9.]*$/.test(sym) || N.length < 5) continue;
      const own = r0.filter((c) => c.x > 50 && c.x < 150).map((c) => c.v).join(" "), near = (j: number): string => (R[j] ?? []).filter((c) => c.x > 50 && c.x < 150).map((c) => c.v).join(" "); out.hold[sym] = { q: usd(N[0]!.v), cost: usd(N[2]!.v), p: usd(N[3]!.v), name: own || `${near(i - 1)} ${near(i + 1)}`.trim() }; continue;
    }
    const d = anyDay(r0[0]!.v, from, to); if (!d) continue; const nums = r0.filter((c) => Number.isFinite(usd(c.v))), v = usd(col(/^(Net )?Amount/i)), amt = Number.isFinite(v) ? v : usd(nums.at(-1)?.v);
    if (!Number.isFinite(amt)) continue; const sym = (/[A-Z][A-Z0-9.]*/.exec(col(/^Symbol/i)) ?? [""])[0], nm = (out.hold[sym]?.name ?? "") || sym, word = col(/^(Entry Type|Side)/i);
    if (at === "inc") { const k = /tax|withh/i.test(word) ? "tax" : /interest/i.test(word) ? "int" : amt < 0 ? "tax" : "div"; out.lines.push({ d, s: d, k, amt: k === "tax" ? -Math.abs(amt) : amt, ...(sym ? { sym, name: nm } : {}), text: "" }); }
    else if (at === "tx") { const q = Math.abs(usd(col(/^Quantity/i))), p = Math.abs(usd(col(/^Price/i))), sell = /sell|sold|^s$/i.test(word) || (!/buy|bought|^b$/i.test(word) && usd(col(/^Quantity/i)) < 0); if (!sym || !(q > 0)) continue; out.lines.push({ d, s: d, k: sell ? "sell" : "buy", amt: sell ? Math.abs(amt) : -Math.abs(amt), sym, name: col(/^Name/i) || nm, q, ...(p > 0 ? { p } : {}), text: "" }); }
    else { const t = `${word} ${col(/^Description/i)}`.trim(), gone = amt < 0 || /withdraw|debit/i.test(word), fee = /fee|charge|commission/i.test(t); out.lines.push({ d, s: d, k: fee ? "fee" : gone ? "out" : /deposit|wire/i.test(word) ? "in" : /interest/i.test(t) ? "int" : "bonus", amt: gone ? -Math.abs(amt) : amt, text: t }); }
  }
  // commissions and "Others" can be in the summary with no line of their own
  const own = (k: Kind[]): number => out.lines.filter((l) => k.includes(l.k)).reduce((a, l) => a + l.amt, 0), fee = -Math.abs(sum(/^Net Commissions/i) || 0) - own(["fee"]), rest = (sum(/^Others$/i) || 0) - out.lines.filter((l) => l.k === "bonus" || (l.k === "int" && !l.sym)).reduce((a, l) => a + l.amt, 0);
  if (fee < -0.004) out.lines.push({ d: to, s: to, k: "fee", amt: r2(fee), text: "Commission" }); if (Math.abs(rest) > 0.004) out.lines.push({ d: to, s: to, k: "other", amt: r2(rest), text: OTHERS });
  return out;
}
/** A split is two lines, the old shares given up and the new ones added, dated by the last purchase and not by the split: made one, in the month whose statement has it.
 *  A line settled before the statement begins belongs to its first day, for the same reason. */
function tidy(m: UsMonth): UsLine[] {
  const pair = (l: UsLine): boolean => /Surrender old|Add New/i.test(l.text ?? ""), out: UsLine[] = m.lines.filter((l) => !pair(l)).map((l) => (l.s < m.from ? { ...l, s: m.from } : l));
  for (const sym of new Set(m.lines.filter(pair).map((l) => l.sym ?? ""))) {
    const L = m.lines.filter((l) => pair(l) && (l.sym ?? "") === sym), sum = (re: RegExp): number => L.filter((l) => re.test(l.text ?? "")).reduce((a, l) => a + Math.abs(l.q ?? 0), 0), d = L[0]!.d >= m.from && L[0]!.d <= m.to ? L[0]!.d : m.from;
    out.push({ d, s: d, k: "split", amt: 0, sym, name: L[0]!.name ?? sym, q: sum(/Add New/i) - sum(/Surrender old/i), text: d === L[0]!.d ? "" : NODAY });
  }
  return out;
}
/** A DriveWealth account statement's rows; null when it isn't one. */
function readDw(R: Cell[][]): UsMonth | null {
  const T = R.map((r) => r.map((c) => c.v).join(" "));
  if (!T.slice(0, 30).some((t) => /^Account Statement/i.test(t)) || !T.some((t) => /DriveWealth/i.test(t))) return null;
  const pm = T.map((t) => /^([A-Z][a-z]+) (\d{1,2}), (\d{4}) - ([A-Z][a-z]+) (\d{1,2}), (\d{4})/.exec(t)).find(Boolean); if (!pm) return null;
  const day = (m: string, dd: string, y: string): string => `${y}-${String(MON.indexOf(m.toLowerCase()) + 1).padStart(2, "0")}-${dd.padStart(2, "0")}`;
  const cr = R.find((r) => /^Cash & Cash Equivalents/i.test(r[0]?.v ?? "")), out: UsMonth = { from: day(pm[1]!, pm[2]!, pm[3]!), to: day(pm[4]!, pm[5]!, pm[6]!), last: usd(cr?.[1]?.v), cash: usd(cr?.[2]?.v), hold: {}, lines: [] };
  if (!Number.isFinite(out.last) || !Number.isFinite(out.cash)) return null;
  let at = "", H: number[] = [];
  for (const [i, r] of R.entries()) {
    const t = T[i]!;
    if (/^HOLDINGS$/.test(t)) { at = "hold"; continue; } if (/^ACTIVITY$/.test(t)) { at = "act"; continue; } if (/^(SWEEP ACTIVITY|BANK BALANCE ALLOCATION|CURRENT MONTH AGGREGATE|IMPORTANT)/.test(t)) { at = ""; continue; }
    if (at === "hold") {
      if (/^Description/.test(t)) { H = r.map((c) => c.x); continue; }
      const n = r.length; if (n < 8 || H.length < 9) continue; const c = r.slice(-8), sym = c[0]!.v, q = usd(c[1]!.v); if (!/^[A-Z][A-Z0-9.]*$/.test(sym) || sym === "DWBDS" || !Number.isFinite(q)) continue;
      out.hold[sym] = { q, cost: usd(c[3]!.v) || 0, p: usd(c[4]!.v) || 0, name: r.slice(0, -8).map((x) => x.v).join(" ") };
    } else if (at === "act") {
      const d = iso(r[0]?.v ?? "");
      if (!d) { const L = out.lines.at(-1); if (L && r.length === 1 && r[0]!.x > 222 && r[0]!.x < 240) L.text = `${L.text ?? ""} ${t}`.trim(); continue; }
      const type = r[3]?.v ?? "", nums = r.filter((c) => c.x > 600 && Number.isFinite(usd(c.v))), text = r.filter((c) => c.x > 215 && c.x <= 600).map((c) => c.v).join(" "), last = r.at(-1)!, amt = last.x > 725 && Number.isFinite(usd(last.v)) ? usd(last.v) : 0;
      const col = (a: number, b: number): number => { const c = nums.find((x) => x.x > a && x.x <= b && x !== last) ?? (last.x <= 725 ? nums.find((x) => x.x > a && x.x <= b) : undefined); return c ? usd(c.v) : 0; };
      const q = col(600, 670), p = col(670, 725), m = /^([A-Z][A-Z0-9.]*) - (.+?)(?: - .*)?$/.exec(text), k = kindOf(type, text, amt, q);
      out.lines.push({ d, s: iso(r[1]?.v ?? "") || d, k, amt, ...(m && !/^(fee|bonus|in|out|int)$/.test(k) ? { sym: m[1]!, name: m[2]!.trim() } : {}), ...(q ? { q: Math.abs(q) * (k === "split" && q < 0 ? -1 : 1) } : {}), ...(p ? { p } : {}), text: m && k !== "other" ? "" : text });
    }
  }
  return { ...out, lines: tidy(out) };
}
const FACTORS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30, 40, 50, 1.5].flatMap((f) => [f, 1 / f]);
/** "Others" that is exactly some of the report's dividends after tax becomes those dividends. One that isn't stays as it is. */
function named(m: UsMonth, p: UsMonth | undefined, divs: UsDiv[], all: UsMonth[]): UsMonth {
  const o = m.lines.find((l) => l.text === OTHERS); if (!o || o.amt <= 0 || !divs.length) return m;
  const near = (a: string, b: string): boolean => Math.abs(Date.parse(a) - Date.parse(b)) <= 10 * 864e5, there = (v: UsDiv): boolean => all.some((x) => x.lines.some((l) => l.k === "div" && l.sym === v.sym && near(l.d, v.d))), C = divs.filter((v) => v.d <= m.to && v.d >= (p?.from ?? m.from) && !there(v)).slice(-12);
  let best: UsDiv[] | undefined; const cost = (L: UsDiv[]): number => L.reduce((a, v) => a + Math.abs(Date.parse(v.d) - Date.parse(m.from)), 0);
  for (let i = 1; i < 1 << C.length; i++) { const L = C.filter((_, k) => i & (1 << k)); if (Math.abs(L.reduce((a, v) => a + v.g - v.t, 0) - o.amt) < 0.005 && (!best || cost(L) < cost(best))) best = L; }
  if (!best) return m; const add = best.flatMap((v): UsLine[] => { const s = v.d < m.from ? m.from : v.d, x = { d: v.d, s, sym: v.sym, name: m.hold[v.sym]?.name ?? v.name, text: "" }; return [{ ...x, k: "div", amt: v.g }, ...(v.t ? [{ ...x, k: "tax" as const, amt: -v.t }] : [])]; });
  return { ...m, lines: m.lines.flatMap((l) => (l === o ? add : [l])) };
}
/** INDmoney's Dividends Report (Excel), or null when it's another file. */
export function readDivs(R: unknown[][]): UsDiv[] | null {
  const h = R.findIndex((r) => r.some((c) => /^Date of Credit$/i.test(String(c ?? "").trim()))); if (h < 0 || !R.slice(0, h).some((r) => r.some((c) => /Dividends Report/i.test(String(c ?? ""))))) return null;
  const col = (re: RegExp): number => R[h]!.findIndex((c) => re.test(String(c ?? ""))), a = [col(/^Symbol/i), col(/^Name/i), col(/^Date/i), col(/Gross/i), col(/Tax/i)] as const; if (a.some((i) => i < 0)) return null;
  const day = (v: unknown): string => (typeof v === "number" ? new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10) : v instanceof Date ? v.toISOString().slice(0, 10) : anyDay(String(v ?? ""), "", "9999"));
  return R.slice(h + 1).flatMap((r) => { const sym = String(r[a[0]] ?? "").trim(), d = day(r[a[2]]), g = Number(r[a[3]]), t = Math.abs(Number(r[a[4]] ?? 0)); return /^[A-Z][A-Z0-9.]*$/.test(sym) && d && g > 0 && Number.isFinite(t) ? [{ d, sym, name: String(r[a[1]] ?? sym), g: r2(g), t: r2(t) }] : []; });
}
/** What only shows when a month is put after the one before it. */
function joined(M: Record<string, UsMonth>, divs: UsDiv[] = []): Record<string, UsMonth> {
  const out: Record<string, UsMonth> = {}; let prev: UsMonth | undefined;
  for (const m0 of Object.values(M).sort((a, b) => a.from.localeCompare(b.from))) {
    let m = m0; const p = prev, o = m.lines.find((l) => l.text === OTHERS);
    // INDmoney moved the accounts to its own company: that month opens at nothing, and what was there comes in as "Others"
    if (p && m.who && !p.who && m.last === 0 && p.cash > 0 && o && o.amt >= p.cash - 0.005) { const left = r2(o.amt - p.cash); m = { ...m, last: p.cash, lines: m.lines.flatMap((l) => (l !== o ? [l] : left > 0.004 ? [{ ...l, amt: left }] : [])) }; }
    m = named(m, p, divs, [...Object.values(out), ...Object.values(M)]);
    // its purchases show shares to two places only: the exact number is what the holding grew by
    if (p && m.who) m = { ...m, lines: m.lines.map((l) => { if (!l.sym || !l.q || !/^(buy|sell)$/.test(l.k) || m.lines.filter((x) => x.sym === l.sym && x.q).length !== 1) return l; const q = Math.abs((m.hold[l.sym]?.q ?? 0) - (p.hold[l.sym]?.q ?? 0)); return q > 0 && Math.abs(q - l.q) <= 0.00501 ? { ...l, q: Math.round(q * 1e8) / 1e8 } : l; }) };
    out[m.from] = m; prev = m;
  }
  return out;
}
/** Splits, told by the shares: when a month ends with exactly 2, 3… times what its lines come to, that's a split, however the statement writes it (or doesn't). */
function withSplits(M: Record<string, UsMonth>): Record<string, UsMonth> {
  const L = Object.values(M).sort((a, b) => a.from.localeCompare(b.from)), out: Record<string, UsMonth> = {}, have = new Map<string, number>();
  for (const m0 of L) {
    let m = m0; for (const sym of new Set([...have.keys(), ...Object.keys(m0.hold)])) {
      const prev = have.get(sym) ?? 0, now = m0.hold[sym]?.q ?? 0, T = m0.lines.filter((l) => l.sym === sym && l.q && /^(buy|sell|payout)$/.test(l.k)), said = m0.lines.find((l) => l.sym === sym && l.q && (l.k === "split" || (l.k === "other" && !l.amt))), D = said?.d ?? m0.from, net = (a: typeof T): number => a.reduce((x, l) => x + (l.k === "buy" ? l.q! : -l.q!), 0), b1 = prev + net(T.filter((l) => l.d < D)), b2 = net(T.filter((l) => l.d >= D));
      if (b1 > 1e-6 && now > 1e-6 && Math.abs(b1 + b2 - now) > 2e-5) { const f = FACTORS.find((x) => Math.abs(b1 * x + b2 - now) <= 2e-5); if (f) m = { ...m, lines: [...m.lines.filter((l) => !(l.sym === sym && l.q && (l.k === "split" || (l.k === "other" && !l.amt)))), { d: D, s: D, k: "split" as const, amt: 0, sym, name: m0.hold[sym]!.name, q: b1 * (f - 1), text: said ? said.text ?? "" : NODAY }].sort((a, b) => a.d.localeCompare(b.d)) }; }
      have.set(sym, now);
    }
    out[m.from] = m;
  }
  return out;
}
/** Puts statements into the record: a month read again takes the place of the one before. */
export function addMonths(r: UsRec, L: UsMonth[]): UsRec {
  const months = { ...r.months }; for (const m of L) { for (const [k, o] of Object.entries(months)) if (o.from <= m.to && o.to >= m.from) delete months[k]; months[m.from] = m; }
  return { ...r, months: withSplits(joined(months, r.divs)) };
}
export const monthsOf = (r: UsRec): UsMonth[] => Object.values(r.months ?? {}).sort((a, b) => a.from.localeCompare(b.from));
export const linesOf = (r: UsRec): UsLine[] => monthsOf(r).flatMap((m) => m.lines.map((l, i) => ({ l, i }))).sort((a, b) => a.l.d.localeCompare(b.l.d)).map((x) => x.l);
/** A deposit's own key, the same whenever the statement is read. */
export const depKey = (l: UsLine): string => `${l.d}|${l.amt}`;

/* ---------- does each month add up? ---------- */
export interface UsIssue { from: string; to: string; what: "gap" | "cash" | "units"; sym?: string; off: number }
const r2 = (v: number): number => Math.round(v * 100) / 100;
export function usCheck(r: UsRec): UsIssue[] {
  const M = monthsOf(r), all = linesOf(r), out: UsIssue[] = []; if (!M.length) return out;
  let cash = 0, prev = ""; const units = new Map<string, number>(), dayAfter = (x: string): string => new Date(Date.parse(x) + 864e5).toISOString().slice(0, 10);
  for (const m of M) {
    // cents are rounded line by line, so a cent or two either way is the statement's own
    const L = all.filter((l) => l.s > prev && l.s <= m.to), before = prev ? dayAfter(prev) : ""; const start = Math.abs(m.last - cash) > 0.035;
    if (start) out.push({ from: before, to: m.from, what: "gap", off: r2(m.last - cash) });
    const end = m.last + L.reduce((a, l) => a + l.amt, 0); if (!start && Math.abs(end - m.cash) > 0.035) out.push({ from: m.from, to: m.to, what: "cash", off: r2(m.cash - end) });
    for (const l of L) if (l.sym && l.q) units.set(l.sym, (units.get(l.sym) ?? 0) + (l.k === "buy" || l.k === "split" ? l.q : l.k === "sell" || l.k === "payout" ? -l.q : 0));
    for (const s of new Set([...units.keys(), ...Object.keys(m.hold)])) { const off = (m.hold[s]?.q ?? 0) - (units.get(s) ?? 0); if (Math.abs(off) > 5e-6) { if (!out.some((x) => x.what === "gap" && x.to === m.from)) out.push({ from: before && before < m.from ? before : m.from, to: m.to, what: "units", sym: s, off }); units.set(s, m.hold[s]?.q ?? 0); } }
    cash = m.cash; prev = m.to;
  }
  return out;
}

/* ---------- what it all came to ---------- */
export interface UsTrade { d: string; side: "buy" | "sell"; sym: string; name: string; q: number; p: number; amt: number; rate: number; payout: boolean; id: string }
export interface UsLot { sym: string; name: string; d: string; /** as bought */ q0: number; q: number; cost: number; rate: number; id: string }
export interface UsWork { trades: UsTrade[]; divs: { d: string; sym: string; name: string; usd: number; tax: number; id: string }[]; splits: { d: string; sym: string; f: number }[]; cash: number; to: string; fees: UsLine[]; bonus: UsLine[]; ints: UsLine[]; deps: UsLine[]; /** Lines whose kind isn't known. */ odd: UsLine[]; hold: Record<string, UsHold & { usd: number; inr: Paise }> ; noRate: boolean }
export const depRate = (x: UsDep | undefined, l: UsLine): number => (x?.inr && l.amt > 0 ? x.inr / 100 / l.amt : 0);
const memoKey = (key: string): string => `uswork:${key}`;
export const usWork = (d: MoneyData, key: string): UsWork | null => d.memo(memoKey(key), () => { const r = usRec(d, key); return r ? work(d, r, key) : null; });
/** Works it out again from the lines. Dollars he sent cost what he paid; dollars that came from dividends, a bonus or a sale cost SBI's rate on the day they're spent. */
export function work(d: MoneyData, r: UsRec, key: string): UsWork {
  const M = monthsOf(r), L = linesOf(r), W: UsWork = { trades: [], divs: [], splits: [], cash: M.at(-1)?.cash ?? 0, to: M.at(-1)?.to ?? "", fees: [], bonus: [], ints: [], deps: [], odd: [], hold: {}, noRate: false }, pool: { usd: number; rate: number }[] = [], seen = new Map<string, number>(), units = new Map<string, number>();
  const id = (l: UsLine, t: string): string => { const k = `us:${key}:${t}:${l.d}:${l.sym ?? ""}:${l.q ?? l.amt}`, n = seen.get(k) ?? 0; seen.set(k, n + 1); return n ? `${k}:${n}` : k; }, at = (day: string): number => { const x = sbiRate(d, day); if (!x) W.noRate = true; return x?.rate ?? 0; };
  const spend = (v: number, day: string): number => { let left = v, s = 0; const now = (): number => at(day); while (left > 0.004 && pool.length) { const p = pool[0]!, u = Math.min(left, p.usd); s += u * (p.rate || now()); p.usd -= u; left -= u; if (p.usd < 0.004) pool.shift(); } if (left > 0.004) s += left * now(); return v > 0 ? s / (v - (left > 0 && left <= 0.004 ? left : 0)) : 0; };
  for (const l of L) {
    const sym = l.sym ?? "", amt = Math.abs(l.amt); if (l.k === "other" && l.amt) W.odd.push(l);
    if (l.k === "in") { W.deps.push(l); pool.push({ usd: l.amt, rate: depRate(r.dep?.[depKey(l)], l) || at(l.d) }); }
    else if (l.k === "buy") { const rate = spend(amt, l.d); W.trades.push({ d: l.d, side: "buy", sym, name: l.name ?? sym, q: l.q ?? 0, p: l.p ?? 0, amt, rate, payout: false, id: id(l, "b") }); units.set(sym, (units.get(sym) ?? 0) + (l.q ?? 0)); }
    else if (l.k === "sell" || l.k === "payout") { W.trades.push({ d: l.d, side: "sell", sym, name: l.name ?? sym, q: l.q ?? 0, p: l.p ?? 0, amt, rate: at(l.d), payout: l.k === "payout", id: id(l, "s") }); units.set(sym, (units.get(sym) ?? 0) - (l.q ?? 0)); pool.push({ usd: amt, rate: 0 }); }
    else if (l.k === "div") { W.divs.push({ d: l.d, sym, name: l.name ?? sym, usd: amt, tax: 0, id: id(l, "d") }); pool.push({ usd: amt, rate: 0 }); }
    else if (l.k === "tax") { const x = [...W.divs].reverse().find((v) => v.sym === sym && Math.abs(Date.parse(v.d) - Date.parse(l.d)) <= 10 * 864e5) ?? W.divs.at(-1); if (x) x.tax = r2(x.tax - l.amt); spend(amt, l.d); }
    else if (l.k === "split") { const h = units.get(sym) ?? 0, f = h > 0 ? (h + (l.q ?? 0)) / h : 1; if (f > 0 && Math.abs(f - 1) > 1e-6) { W.splits.push({ d: l.d, sym, f }); units.set(sym, h * f); } }
    else if (l.amt < 0) { (l.k === "fee" || l.k === "other" ? W.fees : []).push(l); spend(amt, l.d); }
    else if (l.amt > 0) { (l.k === "int" ? W.ints : W.bonus).push(l); pool.push({ usd: amt, rate: 0 }); }
  }
  for (const [s, h] of Object.entries(M.at(-1)?.hold ?? {})) {
    const o = openOf(W, s), c = o.reduce((a, l) => a + l.cost, 0), v = o.reduce((a, l) => a + l.cost * l.rate, 0), all = o.reduce((a, l) => a + l.q, 0) > h.q - 1e-4;
    // a purchase that isn't in the lines: the statement's own cost has it, at the others' rate
    W.hold[s] = all ? { ...h, usd: c, inr: Math.round(v * 100) } : { ...h, usd: h.cost, inr: Math.round(h.cost * (c > 0 ? v / c : at(W.to)) * 100) }; }
  return W;
}
/** A stock's purchases still held, oldest sold first. */
export function lotsOf(W: UsWork, sym: string, upTo = "9999"): { open: UsLot[]; sold: { d: string; bought: string; q: number; cost: number; got: number; id: string; lot: string }[] } {
  const T = W.trades.filter((t) => t.sym === sym && t.d <= upTo), S = W.splits.filter((s) => s.sym === sym && s.d <= upTo), f = (day: string): number => S.filter((s) => day < s.d).reduce((a, s) => a * s.f, 1), by = new Map(T.map((t) => [t.id, t]));
  const F = fifo(T.map((t): Ev => ({ d: t.d, side: t.side, q: t.q * f(t.d), p: t.amt / (t.q * f(t.d) || 1), src: "hand", id: t.id }))), lots = new Map<string, string>();
  // fifo tells a sale's purchase by its day only: walk them in the same order to know which one
  const line = T.filter((t) => t.side === "buy").sort((a, b) => a.d.localeCompare(b.d)); let li = 0, used = 0;
  const sold = F.sold.map((s) => { while (li < line.length - 1 && used >= line[li]!.q * f(line[li]!.d) - 1e-6) { li++; used = 0; } used += s.q; return { ...s, lot: line[li]?.id ?? "" }; }); void lots;
  return { open: F.open.map((l) => { const t = by.get(l.id)!; return { sym, name: t.name, d: l.d, q0: t.q, q: l.q, cost: l.q * l.p, rate: t.rate, id: l.id }; }), sold };
}
const openOf = (W: UsWork, s: string): UsLot[] => lotsOf(W, s).open;

/* ---------- into Money ---------- */
export interface UsPut { ops: { c: string; r: Rec }[]; back: { c: string; r: Rec }[]; match: string[]; differ: { sym: string; was: number; now: number }[] }
type H = Rec & { type?: string; name?: string; instrument?: string; platform?: string; openUnits?: number; openInvested?: Paise; usdCost?: number; fx?: number; ccy?: string; px?: string };
const symOf = (h: H): string => (String(h.px ?? "").startsWith("us:") ? String(h.px).slice(3) : String(h.name ?? "").replace(/\s*\(.*$/, "")).toUpperCase().trim();
export const usHolds = (d: MoneyData, s: UsSite): H[] => d.live<H>("holdings").filter((h) => h.type === "US Stocks" && s.re.test(String(h.platform ?? "")));
export const title = (n: string): string => (/[a-z]/.test(n) ? n : n.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())).replace(/\b(Inc|Com|Cl A|Shs|Ben Int|Corporation|Fds|Tr)\b/g, "").replace(/\b(Etf|Us|Usa|Adr|Reit)\b/g, (c) => c.toUpperCase()).replace(/\s+/g, " ").trim();
/** Everything the statements say, in the place of whatever was there for this broker: units, purchases and dividends. Nothing else is touched. */
export function putUs(d: MoneyData, r: UsRec, s: UsSite, id: () => string): UsPut {
  const W = work(d, r, s.key), P: UsPut = { ops: [], back: [], match: [], differ: [] }, mine = usHolds(d, s), ids = new Set(mine.map((h) => h.id)), set = (c: string, x: Rec, old?: Rec): void => { P.ops.push({ c, r: x }); P.back.push({ c, r: old ?? ({ id: x.id, deleted: true } as unknown as Rec) }); };
  const bySym = new Map<string, string>(), fx = mine.find((h) => num(h.fx) > 0)?.fx ?? sbiRate(d, d.today)?.rate ?? 0;
  for (const sym of new Set([...Object.keys(W.hold), ...mine.map(symOf)])) {
    const old = mine.find((h) => symOf(h) === sym), n = W.hold[sym], q = n?.q ?? 0; if (!old && !n) continue;
    const x: H = { ...(old ?? { id: id(), type: "US Stocks", ccy: "USD", name: `${sym} (${title(n!.name)})`, instrument: `${sym} (${title(n!.name)})`, platform: s.name, px: `us:${sym}`, price: n!.p, priceDate: W.to, fx, fxDate: W.to } as H), openUnits: q, openInvested: n?.inr ?? 0, usdCost: Math.round((n?.usd ?? 0) * 100) / 100, inclTo: W.to, unitsAsOf: W.to } as H;
    if (old && n && Math.abs(num(old.openUnits) - q) < 1e-6) P.match.push(sym); else P.differ.push({ sym, was: num(old?.openUnits), now: q });
    bySym.set(sym, x.id); set("holdings", x, old);
  }
  const keep = new Set<string>(), put = (c: string, x: Rec): void => { const o = d.byId<Rec>(c, x.id); keep.add(x.id); set(c, x, o && !o.deleted ? o : undefined); };
  for (const t of W.trades) put("trades", { id: t.id, broker: s.name, sym: t.sym, date: t.d, side: t.side, qty: t.q, price: t.p, amt: t.amt, ccy: "USD", rate: Math.round(t.rate * 1e4) / 1e4 } as unknown as Rec);
  for (const x of W.splits) put("trades", { id: `us:${s.key}:x:${x.d}:${x.sym}`, broker: s.name, sym: x.sym, date: x.d, side: "split", qty: Math.round(x.f * 1e6) / 1e6, ccy: "USD" } as unknown as Rec);
  for (const x of W.divs) put("settings", { id: `udiv:${x.id}`, hold: bySym.get(x.sym) ?? "", date: x.d, usd: x.usd, usTax: x.tax, rate: sbiRate(d, x.d)?.rate ?? fx } as unknown as Rec);
  const drop = (c: string, x: Rec): void => { if (!keep.has(x.id)) set(c, { ...x, deleted: true } as Rec, x); };
  const syms = new Set([...bySym.keys(), ...W.trades.map((t) => t.sym)]);
  // INDmoney has Indian shares too: only the US ones are this statement's
  for (const t of d.live<Rec & { broker?: string; hold?: string; ccy?: string; sym?: string }>("trades")) if ((s.re.test(String(t.broker ?? "")) && (t.ccy === "USD" || syms.has(String(t.sym ?? "").toUpperCase()))) || (t.hold && ids.has(t.hold))) drop("trades", t);
  for (const t of d.live<Rec & { hold?: string }>("settings")) if (t.id.startsWith(`udiv:us:${s.key}:`) || (t.id.startsWith("udiv:") && t.hold && ids.has(t.hold))) drop("settings", t);
  set("settings", r, usRec(d, s.key)); return P;
}
