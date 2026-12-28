/**
 * Reading Protean's NPS transaction statement (28 Dec 2026), from the text of its PDF (pdfRows). Nothing is taken on trust: a scheme's
 * units count only when units × NAV gives the value printed beside them, and the total paid in only when it and the gain make the value.
 * Two layouts are known: a row per scheme (2026), and a column per scheme (before). Anything else gives `null`, and `masked` tells what
 * the page looks like without a single figure or name in it.
 */
import { num, type MoneyData, type Paise, type Rec } from "./data.ts";
import { addM, ymOf, type Day } from "./dates.ts";
import { npsCalc, npsKey, type Holding } from "./invest.ts";
import { invNet } from "./insights.ts";

export type Cells = { x: number; v: string }[];
export interface StScheme { k: string; nm: string; units: number; nav: number }
export interface StPaid { d: Day; amt: Paise }
export interface Statement { from: Day; to: Day; pran: string; schemes: StScheme[]; navDate: Day; contrib?: Paise; xirr?: number; /** null: that part couldn't be read */ paid: StPaid[] | null }

const MON = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const day = (d: string, m: string, y: string): Day => { const i = MON.indexOf(m.slice(0, 3).toLowerCase()); return i < 0 ? "" : `${y}-${String(i + 1).padStart(2, "0")}-${d.padStart(2, "0")}`; };
/** "… for the period 01-Nov-2026 TO 30-Nov-2026" (the email's subject). */
export function periodOf(subject: string): { from: Day; to: Day } | null {
  const m = subject.match(/(\d{1,2})-([a-z]{3})[a-z]*-(20\d\d)\s+to\s+(\d{1,2})-([a-z]{3})[a-z]*-(20\d\d)/i); if (!m) return null;
  const from = day(m[1]!, m[2]!, m[3]!), to = day(m[4]!, m[5]!, m[6]!); return from && to && from <= to ? { from, to } : null;
}
const text = (r: Cells): string => r.map((c) => c.v).join(" ").replace(/\s+/g, " ").trim();
/** The figures of a row: 8,921.6314 (x: where it starts). Dates, percentages and words with digits in them aren't figures. */
function figs(r: Cells): { x: number; n: number; dp: number }[] {
  const out: { x: number; n: number; dp: number }[] = [];
  for (const c of r) {
    const t = c.v.replace(/\d{1,2}-[A-Za-z]{3}-?(?:\d{2,4})?/g, (s) => " ".repeat(s.length));
    for (const m of t.matchAll(/(?<![\w.,%-])(\(?-?)(\d[\d,]*(?:\.(\d+))?)\)?(?![\w%]|[.,]\d)/g)) { const n = parseFloat(m[2]!.replace(/,/g, "")); if (isFinite(n)) out.push({ x: c.x + m.index!, n: m[1] ? -n : n, dp: m[3]?.length ?? 0 }); }
  }
  return out;
}
const makes = (value: number, units: number, nav: number): boolean => nav > 1 && units >= 0 && Math.abs(value - units * nav) <= Math.max(0.06, value * 0.00002 + nav * 0.0001);
const LETTER = /SCHEME\s*[-–]?\s*([ECGA])\b/i;

/** The schemes, out of the "Scheme Wise Summary" part. */
function schemesOf(rows: Cells[]): StScheme[] | null {
  // Tier II, if the statement has it, is another account
  const cut = rows.findIndex((r, i) => i > 0 && /TIER\s*(II|2)\b/i.test(text(r)) && !/TIER\s*(I|1)\b/i.test(text(r))), R = cut > 0 ? rows.slice(0, cut) : rows, T = R.map(text);
  // a row per scheme: value, units, NAV
  const per: { i: number; units: number; nav: number }[] = [];
  R.forEach((r, i) => { const f = figs(r); for (let a = 0; a + 2 < f.length; a++) { const [v, u, n] = [f[a]!, f[a + 1]!, f[a + 2]!]; if (u.dp >= 3 && n.dp >= 3 && makes(v.n, u.n, n.n)) { per.push({ i, units: u.n, nav: n.n }); return; } } });
  if (per.length) {
    const out: StScheme[] = [];
    per.forEach((p, q) => {
      // its name is in the row, or wrapped around it: never past the next scheme's figures
      const lo = q ? per[q - 1]!.i + 1 : 0, hi = q + 1 < per.length ? per[q + 1]!.i - 1 : R.length - 1;
      for (let s = 0; s <= 3; s++) for (const i of s ? [p.i - s, p.i + s] : [p.i]) { if (i < lo || i > hi || out[q]) continue; const m = [T[i]!, s ? `${T[Math.min(i, p.i)]} ${T[Math.min(i, p.i) + 1] ?? ""}` : ""].map((t) => t.match(LETTER)).find(Boolean); if (m) out[q] = { k: m[1]!.toUpperCase(), nm: "", units: p.units, nav: p.nav }; }
    });
    if (out.filter(Boolean).length === per.length && new Set(out.map((x) => x.k)).size === out.length) return out;
    return null;
  }
  // a column per scheme: a row of units, a row of NAVs, a row of values
  const cols = R.map((r) => figs(r)), at = cols.findIndex((f, i) => f.length > 0 && f.every((x) => x.dp >= 3) && /total units/i.test(`${T[i - 1] ?? ""} ${T[i]} ${T[i + 1] ?? ""}`)); if (at < 0) return null;
  const u = cols[at]!, n = u.length, near = cols.map((f, i) => ({ f, i })).filter((q) => q.i !== at && Math.abs(q.i - at) <= 6 && q.f.length === n);
  for (const N of near) for (const V of near) {
    if (N === V || !u.every((x, j) => makes(V.f[j]!.n, x.n, N.f[j]!.n))) continue;
    // the letters stand above, left to right as the columns
    const L = R.slice(0, at).flatMap((r) => r.flatMap((c) => [...c.v.matchAll(new RegExp(LETTER.source, "gi"))].map((m) => ({ x: c.x + m.index!, k: m[1]!.toUpperCase() })))).sort((a, b) => a.x - b.x);
    if (L.length === n && new Set(L.map((l) => l.k)).size === n) return L.map((l, j) => ({ k: l.k, nm: "", units: u[j]!.n, nav: N.f[j]!.n }));
    return null;
  }
  return null;
}

/** What was paid in during the period, or null when that part doesn't read cleanly. */
function paidOf(rows: Cells[], P: { from: Day; to: Day }): StPaid[] | null {
  const out: StPaid[] = [], T = rows.map(text);
  for (let i = 0; i < rows.length; i++) {
    const near = [T[i - 2], T[i - 1], T[i], T[i + 1], T[i + 2]].map((t) => t ?? ""), f = figs(rows[i]!).filter((x) => x.dp === 2); if (f.length < 3) continue;
    const [e, r, t] = f.slice(-3).map((x) => x.n) as [number, number, number]; if (Math.abs(e + r - t) > 0.011) return null;
    if (!(t > 0)) continue;
    // the date: in the row, or broken over two ("12-Aug-" above "2026")
    const whole = near[2]!.match(/(\d{1,2})-([A-Za-z]{3})-(20\d\d)/) ?? null, part = whole ? null : [near[2]!, near[1]!, near[3]!].map((x) => x.match(/(\d{1,2})-([A-Za-z]{3})(?:-|\b)/)).find(Boolean);
    let d = whole ? day(whole[1]!, whole[2]!, whole[3]!) : "";
    if (!d && part) for (const y of [P.to.slice(0, 4), P.from.slice(0, 4)]) { const q = day(part[1]!, part[2]!, y); if (q >= P.from && q <= P.to) d = q; }
    if (!d) return null;
    if (/withdraw|redemption/i.test(near[2]!)) continue;
    out.push({ d, amt: Math.round(t * 100) });
  }
  return out;
}

export function readStatement(rows: Cells[], period: { from: Day; to: Day }): Statement | null {
  const T = rows.map(text), find = (re: RegExp, from = 0): number => { const i = T.findIndex((t, k) => k >= from && re.test(t)); return i; };
  const s0 = find(/scheme\s*wise\s*summary/i); if (s0 < 0) return null;
  const c0 = find(/contribution\s*\/\s*redemption\s*details/i, s0 + 1), t0 = find(/^transaction\s*details/i, Math.max(c0, s0) + 1), s1 = [find(/changes made/i, s0 + 1), c0, t0].filter((x) => x > 0).reduce((a, b) => Math.min(a, b), T.length);
  const schemes = schemesOf(rows.slice(s0 + 1, s1)); if (!schemes?.length || !schemes.some((s) => s.units > 0)) return null;
  const nd = T.slice(s0, s1).join(" ").match(/NAV\s+as\s+on\s+(\d{1,2})-([A-Za-z]{3})-?\s*(20\d\d)/i), navDate = nd ? day(nd[1]!, nd[2]!, nd[3]!) : period.to;
  const pr = T.slice(0, s0).join(" ").match(/\bPRAN\b\D{0,40}?((?:\d[\s-]?){11}\d)\b/i), total = schemes.reduce((a, x) => a + x.units * x.nav, 0);
  const o: Statement = { from: period.from, to: period.to, pran: pr ? pr[1]!.replace(/\D/g, "") : "", schemes, navDate, paid: c0 > 0 ? paidOf(rows.slice(c0 + 1, t0 > 0 ? t0 : T.length), period) : null };
  // the summary's row: value, how many, paid in, taken out, gain, charges
  const m0 = Math.max(0, find(/investment\s*summary/i));
  for (let i = m0; i < s0; i++) {
    const f = figs(rows[i]!), v = f.findIndex((x) => x.dp === 2 && Math.abs(x.n - total) <= Math.max(1, total * 0.0002)); if (v < 0) continue;
    const a = f.slice(v + 1).filter((x) => x.dp === 2).map((x) => x.n);
    if (a.length >= 3 && a[0]! > 0 && Math.abs(a[0]! - Math.abs(a[1]!) + a[2]! - f[v]!.n) <= 1) o.contrib = Math.round(a[0]! * 100);
    const pc = [T[i]!, T[i + 1] ?? "", T[i - 1] ?? ""].map((t) => t.match(/(-?\d{1,3}(?:\.\d+)?)\s?%/)).find(Boolean); if (pc && Math.abs(+pc[1]!) <= 200) o.xirr = +pc[1]!;
    break;
  }
  return o;
}

/* ---------- a layout it doesn't know ---------- */
const KNOWN = new Set(("nps transaction statement for tier i ii account the period from to current scheme schemes preference investment summary value of your total contribution contributions withdrawal withdrawals notional gain loss as on in no deduction units towards intermediary charges return xirr holdings details detail wise particulars references nav u n e changes made during selected change contribution/redemption date uploaded by employee employer's employer details description amount opening closing balance pension fund limited pop pran registration status active name subscriber percentage option auto active choice generation generated e=u*n and scheme-wise voluntary redemption rs inr is with not notes page").split(" "));
/** The page's shape for a report: words of the form itself stay, every other word is xx and every digit 9. */
export const masked = (rows: Cells[], max = 260): string => rows.slice(0, max).map((r) => r.map((c) => `${Math.round(c.x)}:${c.v.replace(/\d/g, "9").replace(/[A-Za-z][A-Za-z.'/*=]*/g, (w) => (KNOWN.has(w.toLowerCase()) || /^[ECGA]$/.test(w) || MON.includes(w.toLowerCase()) ? w : "x".repeat(Math.min(w.length, 8)))).replace(/[^\x20-\x7e₹]/g, "?")}`).join(" | ")).join("\n");

/* ---------- into the holding ---------- */
type NLine = NonNullable<Holding["npsLines"]>[number];
export interface NpsNews { hid: string; to: Day; sent: Day; units: { k: string; was: number; now: number }[]; paid: { d: Day; amt: Paise; entry: Day | "" }[]; paidRead: boolean; gaps: string[]; before: Partial<Holding> & Rec }
const KEEP = ["npsLines", "npsMode", "unitsAsOf", "nps", "openInvested", "inclTo"] as const;
export const stmtUpTo = (h: Holding): Day => [h.unitsAsOf, h.nps?.stmtDate].reduce<Day>((m, x) => (x && x > m ? x : m), "");
/** The holding after `all` (oldest first; the newest has the units), and what to tell him. `sent`: the day of its email. */
export function takeStatements(d: MoneyData, h: Holding, all: Statement[], sent: Day): { h: Holding; news: NpsNews } {
  const S = all[all.length - 1]!, L = h.npsMode === "units" ? (h.npsLines ?? []) : [], left = new Map(S.schemes.map((s) => [s.k, s])), units: NpsNews["units"] = [], lines: NLine[] = [];
  const priced = (l: NLine, nav: number): NLine => { if (!(S.navDate > String(l.priceDate ?? ""))) return l; const o = { ...l, price: nav, priceDate: S.navDate } as NLine & { priceSrc?: string; priceManual?: boolean }; delete o.priceManual; o.priceSrc = "statement"; return o; };
  for (const l of L) { const k = npsKey(l), s = left.get(k), now = s?.units ?? 0; left.delete(k); units.push({ k, was: num(l.units), now }); lines.push(s ? { ...priced(l, s.nav), units: now } : { ...l, units: 0 }); }
  for (const s of left.values()) { if (!(s.units > 0)) continue; units.push({ k: s.k, was: 0, now: s.units }); lines.push({ k: s.k, units: s.units, price: s.nav, priceDate: S.navDate, priceSrc: "statement" }); }
  const was = stmtUpTo(h), o: Holding = { ...h, npsMode: "units", npsLines: lines, unitsAsOf: S.to, nps: { ...h.nps, stmtDate: S.to, ...(S.contrib ? { contrib: S.contrib } : {}), ...(S.xirr != null ? { xirr: S.xirr } : {}) } };
  if (S.contrib) { o.openInvested = S.contrib; (o as Rec & { inclTo?: Day }).inclTo = S.to; }
  // each payment and his entry for it: money leaves the bank some days before, and the charge may have come off it
  const E = [...npsCalc(d, h).entries], paid = all.flatMap((x) => x.paid ?? []).sort((a, b) => a.d.localeCompare(b.d)).map((p) => {
    const off = (t: { date?: string }): number => (Date.parse(p.d) - Date.parse(t.date ?? "")) / 864e5, fit = (a: Paise): boolean => p.amt <= a + 100 && p.amt >= a * 0.97;
    const c = E.filter((t) => off(t) >= -4 && off(t) <= 14 && (fit(num(t.amount)) || fit(invNet(t)))).sort((a, b) => Math.abs(off(a)) - Math.abs(off(b)))[0];
    if (c) E.splice(E.indexOf(c), 1); return { d: p.d, amt: p.amt, entry: c?.date ?? "" };
  });
  const have = new Set(all.map((x) => ymOf(x.to))), gaps: string[] = []; if (was) for (let ym = addM(ymOf(was), 1); ym < ymOf(S.to); ym = addM(ym, 1)) if (!have.has(ym)) gaps.push(ym);
  return { h: o, news: { hid: h.id, to: S.to, sent, units, paid, paidRead: all.every((x) => x.paid !== null), gaps, before: Object.fromEntries(KEEP.map((k) => [k, (h as Rec & Record<string, unknown>)[k]])) as NpsNews["before"] } };
}
/** Undo: what the statement changed goes back; anything else changed since stays. */
export function putBack(h: Holding, n: NpsNews): Holding { const o = { ...h } as Holding & Record<string, unknown>; for (const k of KEEP) { const v = (n.before as Record<string, unknown>)[k]; if (v === undefined) delete o[k]; else (o as Record<string, unknown>)[k] = v; } return o; }
