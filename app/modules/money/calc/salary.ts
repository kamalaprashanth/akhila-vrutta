/**
 * Salary for a tax year (April to March), from payslips, months typed by hand and estimates (approved mockups, 26 Dec 2026).
 * A payslip belongs to the month it's for, so March's salary paid on 1 April stays in the old year. Kept in "settings" as
 * pay:YYYY-MM (paise) and bonus:YYYY-MM. Months with neither are estimated from the nearest payslip, without its bonus.
 */
import { num, type MoneyData, type Paise, type Rec, type Txn } from "./data.ts";
import { addM, ymOf, type YM } from "./dates.ts";

/** What a payslip says. `gross` includes the bonus and the meal card; `meal` is what went to the card (Sodexo, Pluxee; `mealFree` says when it isn't taxed); `other` is any other deduction. */
export interface Pay { gross: Paise; bonus: Paise; epf: Paise; pt: Paise; tds: Paise; other: Paise; meal?: Paise }
export interface PayRec extends Rec, Partial<Pay> { src?: "pdf" | "hand" }
export interface PayMonth extends Pay { ym: YM; kind: "payslip" | "hand" | "estimate" | "none"; net: Paise; bonusDue: Paise; bank: Paise | null }
export const netOf = (p: Pay): Paise => p.gross - p.epf - p.pt - p.tds - p.other - num(p.meal);
export const fyMonths = (fy: number): YM[] => Array.from({ length: 12 }, (_, i) => addM(`${fy}-04`, i));
const PAY = (r: PayRec): Pay => ({ gross: num(r.gross), bonus: num(r.bonus), epf: num(r.epf), pt: num(r.pt), tds: num(r.tds), other: num(r.other), meal: num(r.meal) });

export const payRecs = (d: MoneyData): (PayRec & { ym: YM })[] => d.live<PayRec>("settings").filter((r) => /^pay:\d{4}-\d\d$/.test(r.id)).map((r) => ({ ...r, ym: r.id.slice(4) as YM })).sort((a, b) => a.ym.localeCompare(b.ym));
export const payRec = (d: MoneyData, ym: YM): PayRec | undefined => { const r = d.byId<PayRec>("settings", `pay:${ym}`); return r && !r.deleted ? r : undefined; };
export const bonusDue = (d: MoneyData, ym: YM): Paise => { const r = d.byId<Rec & { amount?: Paise }>("settings", `bonus:${ym}`); return r && !r.deleted ? num(r.amount) : 0; };

const isSalary = (d: MoneyData, t: Txn & { categoryId?: string; note?: string }): boolean => /salary|payroll|wages/i.test(`${d.byId<Rec & { name?: string }>("categories", t.categoryId ?? "")?.name ?? ""} ${t.note ?? ""}`);
/** What the bank got for a month's salary: the salary entry from its 20th to the 12th after; the one equal to `net` first. */
export function bankFor(d: MoneyData, ym: YM, net: Paise): Paise | null {
  const from = `${ym}-20`, to = `${addM(ym, 1)}-12`, T = d.live<Txn & { categoryId?: string; note?: string }>("txns").filter((t) => t.type === "income" && (t.date ?? "") >= from && (t.date ?? "") <= to);
  const same = T.find((t) => Math.abs(num(t.amount) - net) <= 100); if (same) return num(same.amount);
  const s = T.filter((t) => isSalary(d, t)); return s.length ? num(s[0]!.amount) : null;
}
/** The twelve months of a tax year. Empty until there's one payslip (or a month typed in). */
export function payYear(d: MoneyData, fy: number): PayMonth[] {
  return d.memo(`pay:${fy}`, () => {
    const R = payRecs(d); if (!R.some((r) => num(r.gross) > 0)) return [];
    return fyMonths(fy).map((ym): PayMonth => {
      const r = payRec(d, ym);
      if (r) { const p = PAY(r), net = netOf(p); return { ...p, ym, kind: num(r.gross) > 0 ? (r.src === "pdf" ? "payslip" : "hand") : "none", net, bonusDue: 0, bank: net > 0 ? bankFor(d, ym, net) : null }; }
      // the latest month before it, else the first after it
      const W = R.filter((x) => num(x.gross) > 0), near = W.filter((x) => x.ym < ym).pop() ?? W[0]!, p = PAY(near);
      // a month with a bonus had more tax cut: the tax of an ordinary month is the better guess
      const plain = p.bonus > 0 ? [...W].reverse().find((x) => !num(x.bonus)) : undefined, tds = plain ? num(plain.tds) : p.bonus > 0 ? Math.round(p.tds * ((p.gross - p.bonus) / p.gross)) : p.tds;
      const q: Pay = { ...p, gross: p.gross - p.bonus, bonus: 0, tds }, b = bonusDue(d, ym);
      return { ...q, gross: q.gross + b, bonus: b, ym, kind: "estimate", net: netOf({ ...q, gross: q.gross + b }), bonusDue: b, bank: null };
    });
  });
}
export const NEW_STD: Paise = 7500000;
/** The part of the meal card that isn't taxed. The new regime taxes it until 2025-26 (old rule 3(7)(iii)); the 2026 rules free it from 2026-27 (rule 15). */
export const mealFree = (fy: number, old: boolean, meal: Paise): Paise => (old || fy >= 2026 ? meal : 0);
const SLABS: [Paise, number][] = [[40000000, 0], [80000000, 0.05], [120000000, 0.1], [160000000, 0.15], [200000000, 0.2], [240000000, 0.25], [Infinity, 0.3]];
/** The highest new-regime rate this year's salary reaches; null when no payslip is known. */
export function salarySlab(d: MoneyData, fy: number): number | null {
  const M = payYear(d, fy); if (!M.length) return null;
  const t = M.reduce((a, m) => a + m.gross - mealFree(fy, false, num(m.meal)), 0) - NEW_STD; if (t <= 120000000) return 0;   // the rebate covers it
  return SLABS.find(([to]) => t <= to)![1];
}
export { SLABS as NEW_SLABS };
export const nowYm = (d: MoneyData): YM => ymOf(d.today);

/* ---------- a payslip's text ---------- */
export interface Slip extends Partial<Pay> { ym?: YM; net?: Paise; sure: boolean }
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const NUM = /(?:₹|rs\.?|inr)?\s*(-?\(?\d[\d,]*(?:\.\d{1,2})?\)?)(?![\d/%-])/gi;
const LABEL: Record<"gross" | "ded" | "net" | "epf" | "pt" | "tds" | "bonus" | "meal", RegExp> = {
  meal: /\bsodexo\b|\bpluxee\b|\b(meal|food)\s*(card|coupons?|vouchers?|pass)\b/i,
  gross: /\bgross\s*(pay|salary|earnings?|amount|wages|total)?\b|\btotal\s*(gross\s*)?(earnings?|gross)\b/i,
  ded: /\b(total|gross)\s*deductions?\b/i,
  net: /\bnet\s*(pay|salary|amount|payable|pay\s*amount|take.?home|transfer)\b|\btake.?home\b|\bnet\s*paid\b/i,
  epf: /\b(e\.?p\.?f|p\.?f|provident\s*fund)\b/i,
  pt: /\bprof(essional|\.)?\s*tax\b|\bp\.?\s?tax\b/i,
  tds: /\b(income\s*tax|t\.?d\.?s|tax\s*deducted|with\s?holding\s*tax)\b/i,
  bonus: /\b(bonus|incentive|variable\s*pay|performance\s*pay)\b/i,
};
const SKIP: Partial<Record<keyof typeof LABEL, RegExp>> = { epf: /employer|\b(no|number|a\/?c|account|uan|wages?)\b|pension|\bvpf\b/i, tds: /taxable|total\s*income\s*tax\s*payable|annual|projected|yearly/i, gross: /deduction|taxable|annual|yearly/i, net: /taxable/i };
const paise = (s: string): Paise => Math.round(parseFloat(s.replace(/[(),]/g, "")) * 100);
/** Finds gross, EPF, taxes and net pay in a payslip's lines. `sure`: gross minus all deductions is the net pay it states. */
export function readSlip(lines: string[]): Slip {
  const C: Record<string, Paise[]> = { gross: [], ded: [], net: [], epf: [], pt: [], tds: [], bonus: [], meal: [] };
  let ym: YM | undefined;
  for (const l of lines) {
    if (!ym) { const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,.'’|-]*((?:20)?\d\d)\b/i.exec(l) ?? /\b(\d{1,2})[/-](20\d\d)\b/.exec(l); if (m) { const mo = /^\d/.test(m[1]!) ? +m[1]! : MON.indexOf(m[1]!.toLowerCase().slice(0, 3)) + 1, y = m[2]!.length === 2 ? `20${m[2]}` : m[2]!; if (mo >= 1 && mo <= 12) ym = `${y}-${String(mo).padStart(2, "0")}` as YM; } }
    // each label takes the first amount after it, before the next label on the line (earnings and deductions sit side by side)
    const parts = l.split(/\s*\|\s*/), flat: { lab: string; n: Paise[] }[] = [];
    for (const p of parts) {
      const nums = [...p.matchAll(NUM)].map((x) => paise(x[1]!)).filter((x) => isFinite(x)), text = p.replace(NUM, " ").replace(/\s+/g, " ").trim();
      if (/[a-z]{2}/i.test(text)) flat.push({ lab: text, n: nums }); else if (flat.length && nums.length) flat[flat.length - 1]!.n.push(...nums);
    }
    for (const f of flat) if (f.n.length) for (const k of Object.keys(LABEL) as (keyof typeof LABEL)[]) if (LABEL[k].test(f.lab) && !SKIP[k]?.test(f.lab)) { if (k === "gross" && LABEL.ded.test(f.lab)) continue; C[k]!.push(f.n[0]!); break; }
  }
  const first = (k: string, max = Infinity): Paise | undefined => C[k]!.find((x) => x >= 0 && x <= max);
  let gross = first("gross"), net = first("net"), ded = first("ded"), sure = false;
  // a slip can state yearly figures too: the three that add up are the month's
  find: for (const g of C.gross!) for (const n of C.net!) for (const x of C.ded!) if (g > 0 && Math.abs(g - x - n) <= 100) { gross = g; net = n; ded = x; sure = true; break find; }
  const top = gross ?? Infinity, epf = first("epf", top) ?? 0, pt = first("pt", Math.min(top, 300000)) ?? 0, tds = first("tds", top) ?? 0, bonus = C.bonus!.filter((x) => x > 0 && x < top).reduce((a, x) => a + x, 0);
  if (ded === undefined && gross !== undefined && net !== undefined) ded = gross - net;
  const meal = first("meal", top) ?? 0, other = ded !== undefined ? ded - epf - pt - tds - meal : 0;
  if (other < -100) sure = false;
  return { ym, gross, bonus, epf, pt, tds, other: Math.max(0, other), ...(meal ? { meal } : {}), net, sure };
}
