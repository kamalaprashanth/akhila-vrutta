/** Insights › By year › Year in review (approved 31 Dec 2026): one year told in a page. Every total is By year's own; months still to come are left out. */
import { histCovered } from "./accounts.ts";
import { num, type MoneyData, type Paise, type Txn } from "./data.ts";
import { lastDay, pad, ymOf, type Day, type YM } from "./dates.ts";
import { offBook } from "./insights.ts";
import { bankFigures, cardCashback } from "./mainbank.ts";
import { sumBy, topN } from "./lists.ts";
import { addUp, dailySpend, incOf, yearKept } from "./months.ts";
import { nwHistory } from "./wealth.ts";

type Tx = Txn & { note?: string; categoryId?: string; paidBy?: string };
export interface YearReview {
  y: number; /** the months told: all twelve of a year that's over, up to this one in this year */ months: YM[]; whole: boolean; any: boolean;
  in: Paise; spent: Paise; kept: Paise; rate: number | null; invested: Paise; ins: Paise[]; outs: Paise[];
  /** The same months of the year before; null when nothing was recorded in them. */
  before: { in: Paise; spent: Paise; rate: number | null; cats: Map<string, Paise> } | null;
  heavy: { ym: YM; v: Paise; cat: string } | null; light: { ym: YM; v: Paise; under: Paise } | null; best: YM | "";
  net: { from: Paise; to: Paise; at: YM; est: boolean } | null; loans: { from: Paise; to: Paise; at: YM } | null;
  day: { d: Day; v: Paise; cat: string; note: string } | null;
  cats: [string, Paise][]; catTotal: Paise; /** what lowers the spending is only card cashback */ cashback: boolean; large: { id: string; d: Day; v: Paise; note: string; cat: string }[];
}
const yearMonths = (d: MoneyData, y: number): YM[] => Array.from({ length: 12 }, (_, i) => `${y}-${pad(i + 1)}`).filter((m) => m <= ymOf(d.today));
const LARGE = 5;
/** Things bought in the year, the largest first: what's paid month after month (rent, EMIs) isn't one of them. */
function largest(d: MoneyData, y: number): YearReview["large"] {
  const T = d.live<Tx>("txns").filter((t) => t.type === "expense" && String(t.date ?? "").startsWith(`${y}-`) && !offBook(t) && !histCovered(d, t) && num(t.amount) > 0);
  const key = (t: Tx): string => String(t.note ?? "").trim().toLowerCase().replace(/[\d/.,-]+/g, " ").replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/g, " ").replace(/\s+/g, " ").trim() || `c:${t.categoryId ?? ""}`;
  const seen = new Map<string, Set<YM>>(); for (const t of T) { const k = key(t); if (!seen.has(k)) seen.set(k, new Set()); seen.get(k)!.add(ymOf(t.date!)); }
  return T.filter((t) => seen.get(key(t))!.size < 4).sort((a, b) => num(b.amount) - num(a.amount)).slice(0, LARGE).map((t) => ({ id: t.id, d: t.date!, v: num(t.amount), note: String(t.note ?? "").trim(), cat: t.categoryId ?? "" }));
}
export function yearReview(d: MoneyData, y: number): YearReview {
  return d.memo(`yreview:${y}`, () => {
    const now = ymOf(d.today), M = yearMonths(d, y), F = M.map((m) => bankFigures(d, m)), K = yearKept(F), whole = M.length === 12, ins = F.map(incOf), outs = F.map((f) => f.expense), done = (m: YM): boolean => m < now || d.today === lastDay(now);
    const P = M.map((m) => bankFigures(d, `${y - 1}${m.slice(4)}`)), pk = yearKept(P), before = pk.in > 50 || pk.spent > 50 ? { in: pk.in, spent: pk.spent, rate: pk.rate, cats: new Map(addUp(P.map((f) => f.byCat))) } : null;
    const had = M.map((m, i) => ({ m, i })).filter(({ i }) => outs[i]! > 50), hi = [...had].sort((a, b) => outs[b.i]! - outs[a.i]!)[0], over = had.filter(({ m }) => done(m)), lo = [...over].sort((a, b) => outs[a.i]! - outs[b.i]!)[0], avg = over.length ? sumBy(over, ({ i }) => outs[i]!) / over.length : 0;
    // what made the heaviest month heavy: the category furthest above its own average of the other months
    let cat = ""; if (hi && had.length > 1) { let most = 0; for (const [k, v] of F[hi.i]!.byCat) { const x = v - sumBy(had.filter((h) => h.i !== hi.i), (h) => F[h.i]!.byCat.get(k) ?? 0) / (had.length - 1); if (x > most) { most = x; cat = k; } } }
    const kept = M.map((_, i) => ins[i]! - outs[i]!), bi = kept.indexOf(Math.max(...kept));
    const H = nwHistory(d), at = (ym: YM) => H.find((p) => p.ym === ym), end = M.length ? at(M[M.length - 1]!) : undefined, start = at(`${y - 1}-12`) ?? M.map(at).find(Boolean), two = start && end && start !== end ? { start, end } : null;
    let day: YearReview["day"] = null;
    for (const m of M) { const b = dailySpend(d, m).biggest; if (b[1] > (day?.v ?? 50)) { const dd = `${m}-${pad(b[0])}`; day = { d: dd, v: b[1], cat: "", note: "" }; } }
    if (day) { const t = d.live<Tx>("txns").filter((x) => x.type === "expense" && !offBook(x) && x.date === day!.d).sort((a, b) => num(b.amount) - num(a.amount))[0]; if (t) day = { ...day, cat: t.categoryId ?? "", note: String(t.note ?? "").trim() }; }
    const all = addUp(F.map((f) => f.byCat)), cats = topN(all, 7), back = sumBy(all.filter(([, v]) => v < 0), ([, v]) => v); if (back) cats.push(["__back", back]);
    return { y, months: M, whole, any: K.in > 50 || K.spent > 50, in: K.in, spent: K.spent, kept: K.kept, rate: K.rate, invested: sumBy(F, (f) => f.investment), ins, outs, before,
      heavy: hi && had.length > 1 ? { ym: hi.m, v: outs[hi.i]!, cat } : null, light: lo && over.length > 1 && lo.m !== hi?.m ? { ym: lo.m, v: outs[lo.i]!, under: Math.max(0, Math.round(avg - outs[lo.i]!)) } : null, best: had.length > 1 && kept[bi]! > 50 ? M[bi]! : "",
      net: two ? { from: two.start.total, to: two.end.total, at: two.start.ym, est: two.start.est || two.end.est } : null, loans: two && (two.start.loans > 50 || two.end.loans > 50) ? { from: two.start.loans, to: two.end.loans, at: two.start.ym } : null,
      day, cats, catTotal: sumBy(cats, ([, v]) => v), cashback: !!back && cardCashback(d, M), large: largest(d, y) };
  });
}
/** The page as lines, for its PDF. */
export function reviewLines(r: YearReview, w: { rs(v: Paise): string; cat(k: string): string; month(ym: YM): string; day(d: Day): string }): [string, string][] {
  const L: [string, string][] = [["You kept", `${w.rs(r.kept)}${r.rate != null ? `, ${r.rate.toFixed(0)}% of what came in` : ""}`], ["Came in", w.rs(r.in)], ["Spent", w.rs(r.spent)], ["Invested", w.rs(r.invested)]];
  if (r.heavy) L.push(["Heaviest month", `${w.month(r.heavy.ym)}, ${w.rs(r.heavy.v)}`]); if (r.light) L.push(["Lightest month", `${w.month(r.light.ym)}, ${w.rs(r.light.v)}`]);
  if (r.net) L.push(["Net worth", `${w.rs(r.net.from)} at the end of ${w.month(r.net.at)}, ${w.rs(r.net.to)} at the end`]); if (r.loans) L.push(["Loans owed", `${w.rs(r.loans.from)}, then ${w.rs(r.loans.to)}`]);
  if (r.day) L.push(["The most spent on a day", `${w.rs(r.day.v)} on ${w.day(r.day.d)}`]);
  L.push(["Month by month", r.months.map((m, i) => `${w.month(m)}: in ${w.rs(r.ins[i]!)}, spent ${w.rs(r.outs[i]!)}`).join("\n")], ["Where it went", r.cats.map(([k, v]) => `${w.cat(k)}: ${w.rs(v)}`).join("\n")]);
  if (r.large.length) L.push(["Largest things you paid for", r.large.map((x) => `${w.day(x.d)}: ${x.note || w.cat(x.cat)}, ${w.rs(x.v)}`).join("\n")]);
  if (r.before) L.push([`Against ${r.y - 1}`, `Came in ${w.rs(r.before.in)}\nSpent ${w.rs(r.before.spent)}`]);
  return L;
}
