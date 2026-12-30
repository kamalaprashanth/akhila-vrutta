/**
 * Dividends of his Kite shares (approved mockups 68 to 71, 29 Dec 2026). Console's file has each one's record day, shares and full amount;
 * the money reaches the bank some weeks later, at times less the company's tax (TDS). Each is matched with an income entry, as things
 * stand now: nothing is written, so one that comes later matches by itself. For tax the full amount counts, once. Paise.
 */
import type { Day } from "./dates.ts";
import { num, type MoneyData, type Paise, type Rec } from "./data.ts";
import { clearMatch, dividends, isDivCat, isDividend, type GHold } from "./gains.ts";
import { fyOf } from "./invest.ts";
import { holdsOf, type KTxn } from "./kite.ts";

/** pin: the entry he chose or added; "" = he said none. */
export interface KDiv { d: Day; isin: string; sym: string; q: number; amt: Paise; pin?: string; /** he says it never came */ off?: boolean }
export interface KDivRec extends Rec { list: Record<string, KDiv>; fys: Record<string, Day> }
export const divRec = (d: MoneyData): KDivRec => { const r = d.byId<KDivRec & { deleted?: boolean }>("settings", "kdiv"); return r && !r.deleted ? r : { id: "kdiv", list: {}, fys: {} }; };
const norm = (s: unknown): string => String(s ?? "").toLowerCase().replace(/[^a-z]/g, ""), n = (v: unknown): number => { const x = parseFloat(String(v ?? "").replace(/[,₹\s]/g, "")); return isFinite(x) ? x : NaN; };
const MON = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
function dayOf(v: unknown): Day {
  if (typeof v === "number" && v > 40000 && v < 60000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);   // Excel's own days
  const s = String(v ?? "").trim(); let m = s.match(/^(20\d\d-\d\d-\d\d)/); if (m) return m[1]!; m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](20\d\d)/); if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s,-]+(20\d\d)/); const i = m ? MON.indexOf(m[2]!.toLowerCase()) : -1; return m && i >= 0 ? `${m[3]}-${String(i + 1).padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : "";
}
/** Console's dividend statement, or the dividend sheet of its Tax P&L. Null: not one, or a line's shares × rate isn't its amount. */
export function readDivs(rows: unknown[][]): KDiv[] | null {
  const at = (H: string[], ...w: RegExp[]): number => { for (const r of w) { const i = H.findIndex((h) => r.test(h)); if (i >= 0) return i; } return -1; };
  const hi = rows.findIndex((r) => { const H = [...(r ?? [])].map(norm); return H.includes("symbol") && H.some((h) => /dividend/.test(h)); }); if (hi < 0) return null;
  const H = [...rows[hi]!].map(norm), si = H.indexOf("symbol"), ii = H.indexOf("isin"), di = at(H, /^exdate/, /^recorddate/, /date/), qi = at(H, /^quantity|^qty/), pi = at(H, /dividendper|pershare/), ai = at(H, /^(net|total|gross)?dividend(amount|value)?$/, /amount/); if (di < 0 || qi < 0 || ai < 0) return null;
  const out: KDiv[] = [];
  for (const r of rows.slice(hi + 1)) {
    if (!r) continue; const sym = String(r[si] ?? "").trim().toUpperCase(), d = dayOf(r[di]), q = n(r[qi]), a = n(r[ai]); if (!sym || /^total/i.test(sym) || !d) { if (out.length && !r.some((c) => c !== undefined && c !== "")) break; continue; }
    if (!(q > 0) || !(a > 0)) continue; if (pi >= 0 && Math.abs(q * n(r[pi]) - a) > Math.max(1, a * 0.02)) return null;
    out.push({ d, isin: ii < 0 ? "" : String(r[ii] ?? "").trim(), sym, q, amt: Math.round(a * 100) });
  }
  return out;
}
const keyOf = (x: KDiv): string => `${x.isin || x.sym}:${x.d}:${x.amt}`;
/** The file's dividends into the record. The same one from another file is one. */
export function takeDivs(R: KDivRec, L: KDiv[], today: Day): { rec: KDivRec; added: string[] } {
  const rec: KDivRec = { ...R, list: { ...R.list }, fys: { ...R.fys } }, added: string[] = [];
  for (const x of L) { const k = keyOf(x); if (!rec.list[k]) { rec.list[k] = x; added.push(k); } rec.fys[fyOf(x.d)] = today; } return { rec, added };
}
export interface DivRow { key: string; x: KDiv; tx?: KTxn; tds: Paise; state: "in" | "due" | "missing" | "off"; hold?: GHold }
const gap = (a: Day, b: Day): number => (Date.parse(b) - Date.parse(a)) / 864e5;
/** By about when it reaches the bank. */
export const dueBy = (d: Day): Day => new Date(Date.parse(d) + 60 * 864e5).toISOString().slice(0, 10);
/** REITs and InvITs: the file has only the dividend part of what they pay, and they pay within weeks. */
const TRUST = /^(nxst|embassy|mindspace|biret|krt|indigrid|pginvit|irbinvit)/;
/** Older history often has them under "Stocks", with a word for the stock that isn't its name. */
const stockCat = (d: MoneyData, id: unknown): boolean => { const c = d.byId<Rec & { name?: string; parentId?: string }>("categories", String(id ?? "")), r = /^(stocks?|shares?|equity)\b/i; return !!c && (r.test(String(c.name)) || (!!c.parentId && r.test(String(d.byId<Rec & { name?: string }>("categories", c.parentId)?.name)))); };
type T2 = KTxn & { divOf?: string; hist?: boolean; deleted?: boolean };
/** Each dividend's entry. own: leave out the ones the app itself recorded, to see whether he had it already. */
function matched(d: MoneyData, own: boolean): Map<string, T2> {
  const R = divRec(d), L = Object.entries(R.list).sort((a, b) => a[1].d.localeCompare(b[1].d)), named = new Map(dividends(d).map((x) => [x.t.id, x.hid])), got = new Map<string, T2>(), used = new Set<string>(), pins = new Map<string, T2>(), word = new Map<string, string>(), w = (t: T2): string => norm(t.note);
  // its note says the symbol, or the start of it ("Alpha" for ALPHAFERT)
  const says = (t: T2, x: KDiv): boolean => { const a = w(t).replace(/(dividend|div)$/, "").replace(/^nexus/, "nxst"), b = norm(x.sym); return a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a)); }, sure = (t: T2, x: KDiv): boolean => num(t.amount) === x.amt && says(t, x);
  for (const [key, x] of L) { const t = x.pin ? d.byId<T2>("txns", x.pin) : undefined; if (t && !t.deleted && !(own && t.src === "kite") && (says(t, x) || !L.some(([k, y]) => k !== key && sure(t, y) && gap(y.d, t.date ?? "") >= -3 && gap(y.d, t.date ?? "") <= 150))) { pins.set(key, t); used.add(t.id); if (w(t)) word.set(w(t), x.isin || x.sym); } }
  // income that could be one: in a dividend or stocks category, or with no better name than the stock's
  const T = d.live<T2>("txns").filter((t) => t.type === "income" && num(t.amount) > 0 && !(own && t.src === "kite") && (isDivCat(d, t.categoryId) || stockCat(d, t.categoryId) || isDividend(d, t) || !!clearMatch(d, String(t.note ?? ""))));
  const near = (x: KDiv, ok: (t: T2, g: number) => boolean): T2 | undefined => T.filter((t) => { const g = gap(x.d, t.date ?? ""); return !used.has(t.id) && g >= -3 && g <= 150 && ok(t, g); }).sort((a, b) => Math.abs(num(a.amount) - x.amt) - Math.abs(num(b.amount) - x.amt) || gap(x.d, a.date!) - gap(x.d, b.date!))[0];
  const take = (key: string, t?: T2): void => { if (t) { got.set(key, t); used.add(t.id); } };
  for (const [key, x] of L) if (!pins.has(key) && x.pin !== "") take(key, near(x, (t) => sure(t, x)));
  for (const [key, x] of L) {
    if (got.has(key)) continue; if (pins.has(key)) { got.set(key, pins.get(key)!); continue; } if (x.pin === "") continue; const H = holdsOf(d, x), me = x.isin || x.sym;
    take(key, near(x, (t, g) => { const a = num(t.amount), hid = named.get(t.id) || clearMatch(d, String(t.note ?? "")), part = a <= x.amt + 100 && a >= x.amt * 0.65; return says(t, x) ? part || (TRUST.test(norm(x.sym)) && a > x.amt && a <= x.amt * 1.35 && g <= 45) : hid ? part && H.some((h) => h.id === hid) : word.get(w(t)) === me ? part : Math.abs(a - x.amt) <= 100 && !L.some(([k, y]) => k !== key && says(t, y)); }));
  }
  // older history names the wrong stock at times: the exact amount, within two months
  for (const [key, x] of L) if (!got.has(key) && x.pin !== "") take(key, near(x, (t, g) => !!t.hist && t.src !== "kite" && num(t.amount) === x.amt && g <= 62));
  return got;
}
export function divRows(d: MoneyData): DivRow[] {
  return d.memo("kitedivs", () => {
    const M = matched(d, false);
    return Object.entries(divRec(d).list).sort((a, b) => b[1].d.localeCompare(a[1].d)).map(([key, x]) => {
      const hold = holdsOf(d, x)[0], tx = M.get(key), short = tx ? x.amt - num(tx.amount) : 0;
      return { key, x, ...(tx ? { tx } : {}), tds: short > 100 && !TRUST.test(norm(x.sym)) ? short : 0, state: tx ? "in" : x.off ? "off" : d.today <= dueBy(x.d) ? "due" : "missing", ...(hold ? { hold } : {}) } as DivRow;
    });
  });
}
/** Recorded from Kite though he had it already: the app's entry, and his own. */
export function divTwice(d: MoneyData): Map<string, KTxn> {
  return d.memo("kitedivtwice", () => {
    const now = matched(d, false), own = matched(d, true), taken = new Set([...now.values()].map((t) => t.id)), out = new Map<string, KTxn>();
    for (const [key, t] of now) { const o = own.get(key); if (t.src === "kite" && o && !taken.has(o.id)) out.set(t.id, o); } return out;
  });
}
/** Not in his entries, of this tax year and the last. */
export const divMissing = (d: MoneyData): DivRow[] => divRows(d).filter((r) => r.state === "missing" && fyOf(r.x.d) >= fyOf(d.today) - 1);
/** When it most likely reached the bank: five weeks after the company's day. */
export const likelyDay = (d: MoneyData, x: KDiv): Day => { const t = new Date(Date.parse(x.d) + 35 * 864e5).toISOString().slice(0, 10); return t < d.today ? t : d.today; };
/** The year's dividends for tax: what the entries miss of the full amounts, and the tax the companies took. */
export function divTax(d: MoneyData, fy: number): { full: Paise; tds: Paise; more: Paise } {
  let full = 0, tds = 0, more = 0;
  for (const r of divRows(d)) { if (r.state === "off" || fyOf(r.tx?.date ?? r.x.d) !== fy) continue; full += r.x.amt; tds += r.tds; const counted = r.tx && dividends(d).some((x) => x.t.id === r.tx!.id) ? num(r.tx.amount) : 0; more += Math.max(0, r.tds || !r.tx || !counted ? r.x.amt - counted : 0); }
  return { full, tds, more };
}
