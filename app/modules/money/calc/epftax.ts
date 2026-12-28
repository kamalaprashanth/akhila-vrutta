/**
 * EPF and tax (approved mockups 23 to 30, 28 Dec 2026): interest on your own share above ₹2.5 lakh a year, the five years of service
 * that make a withdrawal tax-free, what taking money out costs, and each payslip's EPF against the passbook. Estimates; paise.
 */
import { num, type MoneyData, type Paise } from "./data.ts";
import { addM, diffM, ymOf, type YM } from "./dates.ts";
import { slabOf } from "./gains.ts";
import { epfCalc, fyOf, type Holding } from "./invest.ts";
import { fyMonths, payRec } from "./salary.ts";

export type EpfC = NonNullable<ReturnType<typeof epfCalc>>;
export const EPF_LIMIT: Paise = 25000000;
export const epfOf = (d: MoneyData): Holding | undefined => d.live<Holding>("holdings").find((h) => h.type === "EPF" && h.epf);
export const epfC = (d: MoneyData, h: Holding | undefined = epfOf(d)): EpfC | null => (h ? d.memo(`epfc:${h.id}:${h.updatedAt ?? ""}`, () => epfCalc(d, h)) : null);

/* ---------- interest that is taxed ---------- */
/** EPFO's rates since the rule began (1 April 2021); later years take the page's own rate. */
const RATE: Record<number, number> = { 2021: 0.081, 2022: 0.0815, 2023: 0.0825, 2024: 0.0825, 2025: 0.0825 };
export interface EpfShare { done: Paise; doneN: number; due: Paise; dueN: number; total: Paise; over: Paise; interest: Paise }
/** Your own share credited in each tax year, by month; months still to come (to March) are the usual amount. */
function shares(e: EpfC): Map<number, { ym: YM; v: Paise; due: boolean }[]> {
  const M = new Map<number, { ym: YM; v: Paise; due: boolean }[]>(), put = (day: string, v: Paise, due: boolean): void => { const y = fyOf(day); if (!M.has(y)) M.set(y, []); M.get(y)!.push({ ym: day.slice(0, 7) as YM, v, due }); };
  for (const r of e.rows) if ((r.k === "cont" || r.k === "ipr") && r.d) put(r.d, r.emp, false);
  for (const r of e.expected) put(r.d, r.emp, true);
  if (e.expects && e.lastWm && e.mon.emp > 0) for (let wm = addM(e.expected.length ? e.expected[e.expected.length - 1]!.wm : e.lastWm, 1); fyOf(`${addM(wm, 1)}-15`) <= e.fyNow; wm = addM(wm, 1)) put(`${addM(wm, 1)}-15`, e.mon.emp, true);
  return M;
}
/** The year's own share against the limit, and the interest that is taxed. What went over in one year stays in a taxable part
 *  with its interest, so it is taxed every year after (rule 9D). Withdrawals aren't taken off it. */
export function epfShare(e: EpfC, fy: number): EpfShare {
  const M = shares(e); let part = 0, interest = 0;
  for (let y = 2021; y <= fy; y++) {
    const L = M.get(y) ?? [], r = RATE[y] ?? e.rate; let sum = 0, b = part, i = 0;
    for (const ym of fyMonths(y)) { i += (b * r) / 12; for (const x of L) if (x.ym === ym) { const was = Math.max(0, sum - EPF_LIMIT); sum += x.v; b += Math.max(0, sum - EPF_LIMIT) - was; } }
    interest = i; part = b + i;
  }
  const L = M.get(fy) ?? [], a = L.filter((x) => !x.due), b = L.filter((x) => x.due), s = (l: typeof L): Paise => l.reduce((t, x) => t + x.v, 0), n = (l: typeof L): number => new Set(l.map((x) => x.ym)).size;
  return { done: s(a), doneN: n(a), due: s(b), dueN: n(b), total: s(L), over: Math.max(0, s(L) - EPF_LIMIT), interest: Math.round(interest) };
}
/** The taxable EPF interest that counts in a tax year's income. */
export const epfTaxable = (d: MoneyData, fy: number): Paise => { const e = epfC(d); return e ? epfShare(e, fy).interest : 0; };

/* ---------- service ---------- */
export interface ServicePart { acc: string; est: string; from: YM; to: YM; months: number }
export interface Service { parts: ServicePart[]; left: ServicePart[]; months: number; five: YM | null; past: boolean; joined: string; earlier: boolean }
/** Service without a break: the member ID in use, and the ones whose EPF was moved into it. A date you joined goes before them. */
export function service(d: MoneyData, h: Holding, e: EpfC): Service {
  const now = ymOf(d.today), W = new Map<string, YM[]>();
  for (const r of e.rows) if (r.k === "cont" && r.wm && r.acc !== "manual") { if (!W.has(r.acc)) W.set(r.acc, []); W.get(r.acc)!.push(r.wm as YM); }
  const all: ServicePart[] = e.accs.filter((a) => W.has(a.acc)).map((a) => { const w = W.get(a.acc)!.sort(); return { acc: a.acc, est: a.est, from: w[0]!, to: w[w.length - 1]!, months: 0 }; }).sort((a, b) => (a.from < b.from ? -1 : 1));
  const cur = [...all].sort((a, b) => (a.to < b.to ? 1 : -1))[0], tins = e.rows.filter((r) => r.k === "tin"), joined = String(h.epf?.joined ?? "");
  const parts: ServicePart[] = []; let ext = false;
  if (cur) for (const q = [cur]; q.length; ) { const p = q.shift()!; if (parts.includes(p)) continue; parts.push(p); for (const t of tins) if (t.acc === p.acc) { const f = all.find((x) => x.acc === t.from); if (f) q.push(f); else ext = true; } }
  parts.sort((a, b) => (a.from < b.from ? -1 : 1));
  // months between the first and last contribution at each; a month in two of them counts once
  const seen = new Set<YM>(), until = e.expected.length ? e.expected[e.expected.length - 1]!.wm : "";
  for (const p of parts) { if (p === cur && until > p.to) p.to = until; const was = seen.size; for (let m = p.from; m <= p.to; m = addM(m, 1)) seen.add(m); p.months = seen.size - was; }
  let list = [...seen].sort();
  const first = parts[0]; let months = list.length;
  if (joined && first && joined.slice(0, 7) < first.from) { const add: YM[] = []; for (let m = joined.slice(0, 7) as YM; m < first.from; m = addM(m, 1)) if (!seen.has(m)) add.push(m); list = [...add, ...list]; months = list.length; }
  // money already there at the first passbook's start, or moved in from an account not loaded: there were years before
  const Y0 = first ? h.epf?.books?.[first.acc]?.fys?.[Math.min(...Object.keys(h.epf.books[first.acc]!.fys ?? {}).map(Number))] : undefined;
  const five = months >= 60 ? addM(list[59]!, 1) : list.length ? addM(list[list.length - 1]!, 60 - months + 1) : null;
  return { parts, left: all.filter((p) => !parts.includes(p)), months, five, past: months >= 60 && five! <= addM(now, 0), joined, earlier: !joined && (ext || ((Y0?.ob?.[0] ?? 0) + (Y0?.ob?.[1] ?? 0) > 0)) };
}

/* ---------- taking money out ---------- */
export interface Withdraw { amt: Paise; most: Paise; free: boolean; own: Paise; ownInt: Paise; er: Paise; tax: Paise; keep: Paise; left: Paise; later: Paise | null; laterNow: Paise | null; years: number; slab: number }
/** `more`: the extra tax of adding this much to the year's income (tax.ts), when a payslip says what the income is. */
export function withdraw(d: MoneyData, h: Holding, e: EpfC, ask: Paise, more?: (x: Paise) => Paise): Withdraw {
  const most = Math.floor(e.partial / 100) * 100, amt = Math.min(Math.max(0, ask), most), S = service(d, h, e), own = Math.max(0, e.ownBal), er = Math.max(0, e.epfBal - own), all = own + er || 1;
  const cont = Math.min(own, Math.max(0, e.ownCont)), sh = amt / all, a = Math.round(cont * sh), b = Math.round((own - cont) * sh), c = amt - a - b, slab = slabOf(d);
  const tax = S.past ? 0 : more ? more(b + c) : Math.round((b + c) * slab * 1.04);
  const n = e.retYm ? diffM(ymOf(d.today), e.retYm) / 12 : 0, later = e.retYm && n > 0 ? amt * Math.pow(1 + e.rate, n) : null;
  return { amt, most, free: S.past, own: a, ownInt: b, er: c, tax, keep: amt - tax, left: e.epfBal - amt, later, laterNow: later === null ? null : later / Math.pow(1.06, n), years: n, slab };
}

/* ---------- payslip against passbook ---------- */
export interface SlipRow { ym: YM; slip: Paise | null; book: Paise | null; st: "ok" | "vpf" | "less" | "more" | "missing" | "wait" | "noslip" }
export function slipCheck(d: MoneyData, h: Holding, e: EpfC, fy = fyOf(d.today)): SlipRow[] {
  const B = new Map<string, Paise>(); for (const r of e.rows) if (r.k === "cont" && !r.manual && r.wm) B.set(r.wm, (B.get(r.wm) ?? 0) + r.emp);
  const out: SlipRow[] = [], now = ymOf(d.today), got = String(h.epf?.got ?? "");
  for (const ym of fyMonths(fy)) {
    if (ym > now) break;
    const p = payRec(d, ym), slip = p && num(p.gross) > 0 && num(p.epf) > 0 ? num(p.epf) : null, book = B.get(ym) ?? null;
    if (slip === null && book === null) continue;
    let st: SlipRow["st"];
    if (slip === null) st = "noslip";
    else if (book === null) st = e.lastWm > ym || got >= `${addM(ym, 1)}-25` ? "missing" : "wait";   // employers pay by the 15th of the next month
    else st = Math.abs(book - slip) <= 200 ? "ok" : book < slip ? "less" : book - slip <= num(p!.other) + 200 ? "vpf" : "more";
    out.push({ ym, slip, book, st });
  }
  return out.reverse();
}
export const slipBad = (R: SlipRow[]): SlipRow[] => R.filter((r) => r.st === "missing" || r.st === "less");
