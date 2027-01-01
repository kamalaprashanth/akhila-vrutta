/** Plan's figures, worked out once for every page and both designs: the month's list, regular items, big months, goals. In paise. Nothing here draws. */
import { addM, diffM, ymOf, type Day, type YM } from "./dates.ts";
import { num, type Loan, type MoneyData, type Paise, type Rec } from "./data.ts";
import { amountIn, catTop, FREQ, type Recurring } from "./plan.ts";
import { forecast, type ForecastRow } from "./forecast.ts";
import { bigBills, isBigItem } from "./reserve.ts";
import { propList, type Property } from "./properties.ts";
import { holdingSum, type Holding } from "./invest.ts";
import { plannedAmt } from "./months.ts";
import { sumBy } from "./lists.ts";

/* ---------- this month's list ---------- */
type Row = ForecastRow & { budget?: Paise; spent?: Paise; paidC?: boolean; canMiss?: boolean; ends?: boolean; sub?: string; day?: number | null };
/** What's planned this month: going out (still to do, and done; a budget all spent is done) and coming in, with the totals. */
export function monthList(d: MoneyData): { out: Row[]; inc: Row[]; todo: Row[]; done: Row[]; total: Paise; left: Paise; pct: number } {
  const rows = forecast(d, 1).months[0]!.rows as Row[], out = rows.filter((r) => r.type !== "income"), inc = rows.filter((r) => r.type === "income"), isDone = (r: Row): boolean => !!r.paid || (r.src === "b" && num(r.spent) >= num(r.budget) - 50);
  const todo = out.filter((r) => !isDone(r)), total = sumBy(out, plannedAmt), left = sumBy(todo, (r) => num(r.amount));
  return { out, inc, todo, done: out.filter(isDone), total, left, pct: total ? Math.round((total - left) / total * 100) : 0 };
}

/** The month's budgets apart from the bills, how many of everything planned are done, and what's left of each budget (below zero: over). */
export function planCounts(d: MoneyData): { list: ReturnType<typeof monthList>; bills: Row[]; budgets: { row: Row; spent: Paise; of: Paise; left: Paise }[]; over: number; done: number; all: number } {
  const list = monthList(d), budgets = list.out.filter((r) => r.src === "b").map((row) => ({ row, spent: num(row.spent), of: num(row.budget), left: num(row.budget) - num(row.spent) })), inc = list.inc.filter((r) => r.paid).length;
  return { list, bills: list.todo.filter((r) => r.src !== "b"), budgets: budgets.sort((a, b) => b.of - a.of), over: budgets.filter((b) => b.left < -50).length, done: list.done.length + inc, all: list.out.length + list.inc.length };
}

/* ---------- regular items ---------- */
/** A regular item as an amount a month, at what it is in month `ym` (one that comes once: nothing). */
export const monthlyOf = (r: Recurring, ym: string): number => (r.freq === "once" ? 0 : amountIn(r as never, ym) / (FREQ[String(r.freq)] || 1));
/** Regular items by kind, the largest first (ended ones apart), and what they come to in a month: in, and out (bills, budgets and investments). */
export function regularList(d: MoneyData): { groups: { id: string; items: Recurring[]; month: number }[]; ended: Recurring[]; out: number; in: number; monthly: number; longer: number } {
  const now = ymOf(d.today), all = d.live<Recurring>("recurring"), on = all.filter((r) => !r.end || r.end >= now), mo = (r: Recurring): boolean => (FREQ[String(r.freq)] || 1) === 1 && r.freq !== "once";
  const pick = (id: string, f: (r: Recurring) => boolean) => { const items = on.filter(f).sort((a, b) => amountIn(b as never, now) - amountIn(a as never, now)); return { id, items, month: sumBy(items, (r) => monthlyOf(r, now)) }; };
  const groups = [pick("in", (r) => r.type === "income"), pick("bills", (r) => r.type === "expense" && !r.budget && mo(r)), pick("longer", (r) => r.type === "expense" && !r.budget && !mo(r)), pick("budgets", (r) => r.type === "expense" && !!r.budget), pick("invest", (r) => r.type === "investment"), pick("moves", (r) => r.type === "transfer")];
  const goes = groups.filter((g) => ["bills", "longer", "budgets", "invest"].includes(g.id));
  return { groups, ended: all.filter((r) => r.end && r.end < now), out: sumBy(goes, (g) => g.month), in: groups[0]!.month, monthly: sumBy(goes, (g) => g.items.filter(mo).length), longer: sumBy(goes, (g) => g.items.filter((r) => !mo(r)).length) };
}
/** The investments you make every month, together. */
export const monthlySips = (d: MoneyData): Paise => sumBy(d.live<Recurring>("recurring").filter((r) => r.type === "investment" && (!r.end || r.end >= ymOf(d.today)) && (FREQ[String(r.freq)] || 1) === 1), (r) => amountIn(r as never, ymOf(d.today)));
/** The big bills as an amount a year. */
export const renewalsYear = (d: MoneyData): Paise => sumBy(bigBills(d), (x) => x.amt * 12 / x.step);
const normNote = (s: unknown): string => String(s || "").toLowerCase().replace(/\d+/g, " ").replace(/[^a-zऀ-ॿ ]+/g, " ").replace(/\b(the|and|for|of|to|payment|bill|paid|monthly|month|renewal|recharge)\b/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 3).join(" ");
type ETx = Rec & { type?: string; date?: Day; note?: string; amount?: Paise; accountId?: string; paidBy?: string; categoryId?: string; link?: string; cemi?: string; splitOf?: string };
export interface Repeat { key: string; name: string; amount: Paise; freq: string; day: number; categoryId?: string; accountId: string; n: number; last: Day; monthly: number }
export function findRepeats(d: MoneyData, ignored: string[]): Repeat[] {
  return d.memo("rep:" + ignored.join("\u0001"), () => {
    const now = ymOf(d.today), since = addM(now, -12) + "-01", G = new Map<string, ETx[]>(), ign = new Set(ignored);
    for (const t of d.live<ETx>("txns")) if (t.type === "expense" && !t.link && !t.cemi && !t.splitOf && (t.date ?? "") >= since) {
      const k = normNote(t.note);
      if (k.length < 3) continue;
      const key = k + "|" + (t.accountId || "@" + t.paidBy);
      if (!G.has(key)) G.set(key, []);
      G.get(key)!.push(t);
    }
    const rec = d.live<Recurring>("recurring"), out: Repeat[] = [];
    for (const [key, ts] of G) {
      if (ign.has(key)) continue;
      const months = [...new Set(ts.map((t) => ymOf(t.date ?? "")))].sort();
      if (months.length < 3) continue;
      const amts = ts.map((t) => num(t.amount)).sort((a, b) => a - b), med = amts[Math.floor(amts.length / 2)]!;
      if (amts.filter((a) => Math.abs(a - med) <= Math.max(1000, med * .15)).length < amts.length * .75) continue;
      if (ts.length > months.length * 1.5) continue;
      const gaps = months.slice(1).map((m, i) => diffM(months[i]!, m)).sort((a, b) => a - b), g = gaps[Math.floor(gaps.length / 2)]!;
      const freq = g <= 1 ? "monthly" : g === 3 ? "quarterly" : null;
      if (!freq || med < 10000) continue;
      if (gaps.filter((x) => (freq === "monthly" ? x <= 2 : Math.abs(x - 3) <= 1)).length < gaps.length * .75) continue;
      if (freq === "monthly" && months.length < 4) continue;
      if (diffM(months[months.length - 1]!, now) > (FREQ[freq] || 1) + 1) continue;
      const last = ts.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0]!, words = new Set(normNote(last.note).split(" "));
      const inPlan = rec.some((r) => r.type === "expense" && (!r.end || r.end >= now) && (normNote(r.name).split(" ").some((w) => w.length > 2 && words.has(w)) || (r.categoryId === last.categoryId && Math.abs(amountIn(r as never, now) - med) <= med * .1)
        // the same group, account and amount (a charity ₹500 under Donations is the Donation item, 9 Dec 2026)
        || (!!r.categoryId && !!last.categoryId && r.accountId === last.accountId && catTop(d, r.categoryId) === catTop(d, last.categoryId) && Math.abs(amountIn(r as never, now) - med) <= med * .1)));
      if (inPlan || d.live<Loan & { name?: string }>("loans").some((l) => !l.closedOn && normNote(l.name).split(" ").some((w) => w.length > 2 && words.has(w)))) continue;
      const days = ts.map((t) => +String(t.date).slice(8)).sort((a, b) => a - b);
      out.push({ key, name: String(last.note).trim(), amount: med, freq, day: days[Math.floor(days.length / 2)]!, categoryId: last.categoryId, accountId: last.accountId || "", n: ts.length, last: last.date!, monthly: med / (FREQ[freq] || 1) });
    }
    return out.sort((a, b) => b.monthly - a.monthly);
  });
}

/* ---------- the heavy months ---------- */
interface PlanRow { amt?: Paise; gst?: Paise; who?: string; tds?: boolean; done?: boolean; when?: string; name?: string }
/** Payments to the builder, GST included, added up. */
export const planTotal = (L: { amt?: Paise; gst?: Paise }[]): Paise => L.reduce((s, r) => s + num(r.amt) + num(r.gst), 0);
/** Your share of a payment to the builder: what the bank or family doesn't pay, and the TDS. */
export const propRowYou = (p: Property & { fund?: { ltv?: number } }, r: PlanRow): number => {
  const t = num(r.amt) + num(r.gst);
  if (r.who === "you") return t + (r.tds ? t * 0.01 : 0);
  if (r.who === "bank") return r.tds ? t * 0.01 : 0;
  const ltv = (p.fund?.ltv ?? 75) / 100;
  return t * (1 - ltv) + (r.tds ? t * 0.01 : 0);
};
/** Going out in each of the next 12 months: the usual, the big bills and property payments with a month set (your share). */
export function bigMonthFigures(d: MoneyData) {
  const fc = forecast(d, 12), months = fc.months.map((m) => m.ym), props = propList(d) as (Property & { plan?: PlanRow[]; fund?: { ltv?: number } })[];
  const big = fc.months.map((m) => sumBy(m.rows.filter((r) => r.type !== "income" && r.type !== "transfer" && isBigItem(d, r)), (r) => num(r.amount)));
  const prop = months.map((ym) => sumBy(props, (p) => sumBy((p.plan ?? []).filter((r) => !r.done && r.when && r.when.slice(0, 7) === ym), (r) => propRowYou(p, r))));
  const regular = fc.months.map((m, i) => m.out + m.inv - big[i]!);
  return { fc, props, months, big, prop, regular, total: regular.map((x, i) => x + big[i]! + prop[i]!) };
}

/* ---------- goals ---------- */
export interface Goal extends Rec { kind?: string; name?: string; pri?: number; by?: YM; loans?: string[]; holdings?: string[]; kid?: number; kidId?: string; target?: Paise; saved?: Paise;
  school?: Paise; ug?: Paise; pg?: Paise; spend?: Paise; inf?: number; ret?: number; life?: number; pre?: number; post?: number }
/** What an amount becomes in n years; the monthly amount that reaches a target; what a monthly amount grows to. */
export const fv = (pv: number, r: number, n: number): number => pv * Math.pow(1 + r, n);
export const sipFor = (target: number, annual: number, months: number): number => { if (months <= 0) return target; const i = annual / 12; return target * i / (Math.pow(1 + i, months) - 1); };
export const sipFv = (sip: number, annual: number, months: number): number => { const i = annual / 12; return months > 0 ? sip * (Math.pow(1 + i, months) - 1) / i : 0; };
/** The investments linked to a goal and what they're worth now. */
export function linkedTo(d: MoneyData, g: Goal): { list: Holding[]; value: Paise } {
  const list = (g.holdings ?? []).map((id) => d.byId<Holding>("holdings", id)).filter((h): h is Holding => !!h && !h.deleted);
  return { list, value: sumBy(list, (h) => holdingSum(d, h).value) };
}
/** Put by for retirement: EPF, PPF and NPS, and what's linked to the goal. */
export const retireHave = (d: MoneyData, g: Goal): Paise => sumBy(d.live<Holding>("holdings").filter((h) => !h.closed && (["EPF", "PPF", "NPS"].includes(String(h.type)) || (g.holdings ?? []).includes(h.id))), (h) => holdingSum(d, h).value);
export function goalSum(d: MoneyData, g: Goal) {
  const { list: linked, value: fromH } = linkedTo(d, g);
  const have = num(g.saved) + fromH, target = num(g.target), now = ymOf(d.today), monthsLeft = g.by ? Math.max(0, diffM(now, g.by)) : 0;
  const gap = Math.max(0, target - have);
  return { have, fromH, linked, target, pct: target > 0 ? Math.min(100, have / target * 100) : 0, gap, monthsLeft, need: monthsLeft > 0 ? gap / monthsLeft : gap };
}
