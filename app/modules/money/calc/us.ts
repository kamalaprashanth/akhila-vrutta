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
export interface UsMonth { from: string; to: string; last: number; cash: number; hold: Record<string, UsHold>; lines: UsLine[] }
/** What a deposit cost: rupees exchanged and GST (paise), and the bank. `none`: he has no receipt, the day's rate is used. */
export interface UsDep { bank?: string; inr?: Paise; gst?: Paise; none?: boolean; tx?: string; fee?: string }
export interface UsRec extends Rec { name: string; wallet?: string; months: Record<string, UsMonth>; dep: Record<string, UsDep> }
export interface UsSite { key: string; name: string; re: RegExp; who: string; at: string }
export const US_SITES: UsSite[] = [{ key: "ves", name: "Vested", re: /vested/i, who: "DriveWealth, LLC", at: "United States of America" }];
export const usSite = (key: string): UsSite => US_SITES.find((s) => s.key === key) ?? US_SITES[0]!;
export const usRec = (d: MoneyData, key: string): UsRec | undefined => { const r = d.byId<UsRec>("settings", `us:${key}`); return r && !r.deleted ? r : undefined; };

/* ---------- reading one statement ---------- */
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
/** A DriveWealth account statement's rows; null when it isn't one. */
export function readUs(R: Cell[][]): UsMonth | null {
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
  return out;
}
/** Puts statements into the record: a month read again takes the place of the one before. */
export function addMonths(r: UsRec, L: UsMonth[]): UsRec {
  const months = { ...r.months }; for (const m of L) { for (const [k, o] of Object.entries(months)) if (o.from <= m.to && o.to >= m.from) delete months[k]; months[m.from] = m; }
  return { ...r, months };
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
    const sym = l.sym ?? "", amt = Math.abs(l.amt); if (l.k === "other") W.odd.push(l);
    if (l.k === "in") { W.deps.push(l); pool.push({ usd: l.amt, rate: depRate(r.dep?.[depKey(l)], l) || at(l.d) }); }
    else if (l.k === "buy") { const rate = spend(amt, l.d); W.trades.push({ d: l.d, side: "buy", sym, name: l.name ?? sym, q: l.q ?? 0, p: l.p ?? 0, amt, rate, payout: false, id: id(l, "b") }); units.set(sym, (units.get(sym) ?? 0) + (l.q ?? 0)); }
    else if (l.k === "sell" || l.k === "payout") { W.trades.push({ d: l.d, side: "sell", sym, name: l.name ?? sym, q: l.q ?? 0, p: l.p ?? 0, amt, rate: at(l.d), payout: l.k === "payout", id: id(l, "s") }); units.set(sym, (units.get(sym) ?? 0) - (l.q ?? 0)); pool.push({ usd: amt, rate: 0 }); }
    else if (l.k === "div") { W.divs.push({ d: l.d, sym, name: l.name ?? sym, usd: amt, tax: 0, id: id(l, "d") }); pool.push({ usd: amt, rate: 0 }); }
    else if (l.k === "tax") { const x = [...W.divs].reverse().find((v) => v.sym === sym && Math.abs(Date.parse(v.d) - Date.parse(l.d)) <= 10 * 864e5) ?? W.divs.at(-1); if (x) x.tax = r2(x.tax - l.amt); spend(amt, l.d); }
    else if (l.k === "split") { const h = units.get(sym) ?? 0, f = h > 0 ? (h + (l.q ?? 0)) / h : 1; if (f > 0 && Math.abs(f - 1) > 1e-6) { W.splits.push({ d: l.d, sym, f }); units.set(sym, h * f); } }
    else if (l.amt < 0) { (l.k === "fee" || l.k === "other" ? W.fees : []).push(l); spend(amt, l.d); }
    else if (l.amt > 0) { (l.k === "int" ? W.ints : W.bonus).push(l); pool.push({ usd: amt, rate: 0 }); }
  }
  for (const [s, h] of Object.entries(M.at(-1)?.hold ?? {})) { const o = openOf(W, s); W.hold[s] = { ...h, usd: o.reduce((a, l) => a + l.cost, 0), inr: Math.round(o.reduce((a, l) => a + l.cost * l.rate, 0) * 100) }; }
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
export const title = (n: string): string => n.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(Inc|Com|Cl A|Shs|Ben Int|Corporation|Fds|Tr)\b/g, "").replace(/\b(Etf|Us|Usa|Adr|Reit)\b/g, (c) => c.toUpperCase()).replace(/\s+/g, " ").trim();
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
  for (const t of d.live<Rec & { broker?: string; hold?: string }>("trades")) if (s.re.test(String(t.broker ?? "")) || (t.hold && ids.has(t.hold))) drop("trades", t);
  for (const t of d.live<Rec & { hold?: string }>("settings")) if (t.id.startsWith(`udiv:us:${s.key}:`) || (t.id.startsWith("udiv:") && t.hold && ids.has(t.hold))) drop("settings", t);
  set("settings", r, usRec(d, s.key)); return P;
}
