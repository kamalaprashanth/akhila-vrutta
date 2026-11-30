/**
 * Transactions › "Spending by category": the card's list (with a trail back up, All › Utilities › Electricity,
 * and the siblings kept on screen when a subcategory is picked) and its chart (spending month by month for
 * whatever is filtered: the last 12 months, or a calendar year).
 */
import { esc } from "../../../core/dom.ts";
import { addM, MN, mLabel, ymOf, type YM } from "../calc/dates.ts";
import { num, type MoneyData, type Paise } from "../calc/data.ts";
import { catTop } from "../calc/plan.ts";
import { offBook } from "../calc/insights.ts";
import { barChart, chartCard, legendHtml, mTick, tableHtml, tipRows, fmtMoney, AX } from "./charts.ts";
import { money, txMatches, type Tx, type TxFilter } from "./txlist.ts";

type Cat = { id: string; name?: string; parentId?: string | null; deleted?: boolean };
export interface CatView { chart?: boolean; range?: "12" | "yr"; yr?: number; open?: boolean }

/** The category the list is grouped under (a main category) and the subcategory picked in it, if any. */
export function catLevel(d: MoneyData, cat: string): { group: string; sub: string } {
  if (!cat) return { group: "", sub: "" };
  const c = d.byId<Cat>("categories", cat), p = c?.parentId ? d.byId<Cat>("categories", c.parentId) : undefined;
  return p && !p.deleted ? { group: p.id, sub: cat } : { group: cat, sub: "" };
}
const nameOf = (d: MoneyData, id: string): string => d.byId<Cat>("categories", id)?.name || "Uncategorised";

/** The rows of the card: main categories, or the subcategories of the main one picked. */
export function catRows(d: MoneyData, f: TxFilter, month: YM, counts: (t: Tx) => boolean): { rows: [string, Paise][]; group: string; sub: string } {
  const { group, sub } = catLevel(d, f.cat);
  const g = { ...f, cat: group }, by = new Map<string, Paise>();
  for (const t of d.live<Tx>("txns")) {
    if (t.type !== "expense" || !counts(t) || !txMatches(d, t, g, month)) continue;
    const k = group ? String(t.categoryId) : catTop(d, t.categoryId ?? "") || "none";
    by.set(k, (by.get(k) ?? 0) + num(t.amount));
  }
  return { rows: [...by.entries()].sort((a, b) => b[1] - a[1]), group, sub };
}

/** The whole card. `counts` says whether an expense counts (paid-by-others ones only under a tag). */
export function catCard(d: MoneyData, f: TxFilter, month: YM, v: CatView, counts: (t: Tx) => boolean, others: (t: Tx) => boolean, othersName: string): string {
  const { rows, group, sub } = catRows(d, f, month, counts);
  if (!(f.type === "all" || f.type === "expense") || (rows.length < 2 && !group)) return "";
  const max = rows[0]?.[1] || 1, chart = !!v.chart;
  const trail = group ? `<div class="cattrail" role="navigation" aria-label="Category level"><button type="button" class="lnk" data-fcat="">All</button><i aria-hidden="true">›</i>${sub ? `<button type="button" class="lnk" data-fcat="${esc(group)}">${esc(nameOf(d, group))}</button><i aria-hidden="true">›</i><b>${esc(nameOf(d, sub))}</b>` : `<b>${esc(nameOf(d, group))}</b>`}</div>` : "";
  const row = ([c, amt]: [string, Paise]): string => {
    const general = group && c === group, on = !!sub && c === sub;
    const label = general ? `${nameOf(d, group)} (general)` : c === "none" ? "Uncategorised" : nameOf(d, c);
    const tap = general || c === "none" ? "" : ` data-fcat="${esc(on ? group : c)}" role="button" tabindex="0" aria-pressed="${on}"`;
    return `<div class="row${tap ? " tap" : ""}${on ? " on" : ""}"${tap}><div class="main"><div class="t">${esc(label)}${on ? ' <span class="okc" aria-label="selected">✓</span>' : ""}</div><div class="bar"><i style="width:${(amt / max * 100).toFixed(1)}%"></i></div></div><div class="amt">${money(amt)}</div></div>`;
  };
  const seg = `<div class="seg catseg" role="group" aria-label="Show as"><button type="button" data-ccv="list" aria-pressed="${!chart}">List</button><button type="button" data-ccv="chart" aria-pressed="${chart}">Chart</button></div>`;
  const body = chart ? catChart(d, f, v, counts, others, othersName) : `<div class="list" style="border:0;border-radius:0">${rows.map(row).join("")}</div>`;
  const title = sub ? nameOf(d, sub) : group ? `${nameOf(d, group)} by subcategory` : "Spending by category";
  return `<details class="fm" ${v.open || group ? "open" : ""} id="catCard"><summary><span class="mn">${esc(title)}</span><span class="sub" style="text-align:right">${rows.length}</span></summary>
    <div class="catbody">${trail}${seg}${body}</div></details>`;
}

/** Spending month by month for the filter (every filter but the period): 12 months to this one, or a year. */
function catChart(d: MoneyData, f: TxFilter, v: CatView, counts: (t: Tx) => boolean, others: (t: Tx) => boolean, othersName: string): string {
  const now = ymOf(d.today), yNow = +d.today.slice(0, 4), yr = v.yr || yNow, twelve = (v.range || "12") === "12";
  const M: YM[] = twelve ? Array.from({ length: 12 }, (_, i) => addM(now, i - 11)) : Array.from({ length: 12 }, (_, i) => `${yr}-${String(i + 1).padStart(2, "0")}` as YM);
  const idx = new Map(M.map((m, i) => [m, i])), you = M.map(() => 0), her = M.map(() => 0);
  const g = { ...f, period: "all", from: "", to: "" };
  for (const t of d.live<Tx>("txns")) {
    if (t.type !== "expense" || !counts(t) || !txMatches(d, t, g, now)) continue;
    const i = idx.get(ymOf(t.date ?? "")); if (i === undefined) continue;
    if (others(t)) her[i]! += num(t.amount); else you[i]! += num(t.amount);
  }
  const split = !!f.tag && her.some((x) => x > 50), R = (p: number): number => Math.round(p) / 100;
  const ser = split ? [{ name: "You", color: "var(--v1)", values: you.map(R) }, { name: othersName, color: "var(--v2)", values: her.map(R) }]
    : [{ name: "Spent", color: "var(--v1)", values: you.map((x, i) => R(x + her[i]!)) }];
  const tot = M.map((_, i) => you[i]! + her[i]!), first = tot.findIndex((x) => x > 50);
  // the average over the months from the first one with spending up to this month (not the empty months before it)
  const past = M.map((m, i) => (m <= now && first >= 0 && i >= first ? tot[i]! : null)).filter((x): x is number => x !== null);
  const avg = past.length ? past.reduce((a, b) => a + b, 0) / past.length : 0, sum = tot.reduce((a, b) => a + b, 0);
  const years = (() => { let lo = yNow; for (const t of d.live<Tx>("txns")) if (t.type === "expense" && t.date) lo = Math.min(lo, +t.date.slice(0, 4)); return lo; })();
  const range = `<div class="catrange"><div class="seg" role="group" aria-label="Range"><button type="button" data-ccr="12" aria-pressed="${twelve}">12 months</button><button type="button" data-ccr="yr" aria-pressed="${!twelve}">Year</button></div>
    ${twelve ? "" : `<div class="monthbar" style="margin:0"><button class="btn sm" type="button" data-ccy="${yr - 1}" aria-label="Previous year" ${yr <= years ? "disabled" : ""}>‹</button><div class="m">${yr}</div><button class="btn sm" type="button" data-ccy="${yr + 1}" aria-label="Next year" ${yr >= yNow ? "disabled" : ""}>›</button></div>`}</div>`;
  if (sum < 50) return range + `<div class="list" style="border:0"><div class="empty">Nothing spent ${twelve ? "in the last 12 months" : `in ${yr}`} for this filter.</div></div>`;
  const svg = barChart({
    labels: M.map((m) => MN[+m.slice(5) - 1]!), ticks: M.map(mTick), full: M.map(mLabel), series: ser, stack: split, h: 190,
    avg: avg > 50 ? { v: R(avg), label: `avg ${AX(R(avg))}` } : undefined, dim: (i) => M[i]! > now,
    aria: `Spending by month, ${twelve ? "last 12 months" : String(yr)}`,
    attrs: (i) => (tot[i]! > 50 ? `data-ccm="${M[i]}" role="button" aria-label="${mLabel(M[i]!)}: ${money(tot[i]!)}. Open its transactions"` : ""),
    tip: (i) => tipRows(ser.length > 1 ? ser.map((s) => ({ n: s.name, c: s.color, v: fmtMoney(s.values[i]!) })) : [{ n: "Spent", v: fmtMoney(ser[0]!.values[i]!) }], mLabel(M[i]!), tot[i]! > 50 ? `Total ${money(tot[i]!)} · tap for the transactions` : ""),
  });
  return range + chartCard("", `${money(sum)} in all · avg ${money(Math.round(avg))}/month`, svg, legendHtml(ser) + tableHtml(M.map(mLabel), ser, fmtMoney, ser.length > 1));
}
