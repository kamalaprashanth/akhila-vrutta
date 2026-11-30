/**
 * Transactions › "Spending by category": the card's list (with a trail back up, All › Utilities › Electricity,
 * and the siblings kept on screen when a subcategory is picked), its Share (a donut, one slice a category, for a
 * month, 12 months or a year; a slice opens its subcategories; past six, "Other" opens the rest) and its Trend
 * (spending month by month for whatever is filtered: the last 12 months, or a calendar year).
 */
import { esc } from "../../../core/dom.ts";
import { formatINR } from "../../../core/money.ts";
import { addM, lastDay, MN, mLabel, ymOf, type YM } from "../calc/dates.ts";
import { num, type MoneyData, type Paise } from "../calc/data.ts";
import { catTop } from "../calc/plan.ts";
import { offBook } from "../calc/insights.ts";
import { barChart, chartCard, legendHtml, mTick, tableHtml, tipRows, fmtMoney, AX, VC } from "./charts.ts";
import { money, txMatches, type Tx, type TxFilter } from "./txlist.ts";

type Cat = { id: string; name?: string; parentId?: string | null; deleted?: boolean };
/** view: List / Share / Trend (`chart` was Trend before Share came); per, syr: Share's period; other: Share showing what "Other" holds. */
export interface CatView { view?: "list" | "share" | "trend"; chart?: boolean; range?: "12" | "yr"; yr?: number; open?: boolean; per?: "month" | "12" | "yr"; syr?: number; other?: boolean }
export const catViewOf = (v: CatView): "list" | "share" | "trend" => v.view ?? (v.chart ? "trend" : "list");
/** Share's period: chosen, or the page's (a month, this year, otherwise 12 months). */
export const sharePer = (v: CatView, f: TxFilter): "month" | "12" | "yr" => v.per ?? (f.period === "month" ? "month" : f.period === "year" ? "yr" : "12");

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
  const { rows, group, sub } = catRows(d, f, month, counts), view = catViewOf(v);
  // as the planner: no card for one category or none, unless a category is picked or a chart is showing (it has its own period)
  if (!(f.type === "all" || f.type === "expense") || (rows.length < 2 && !group && view === "list")) return "";
  const max = rows[0]?.[1] || 1;
  const trail = v.other && !group && view === "share" ? `<div class="cattrail" role="navigation" aria-label="Category level"><button type="button" class="lnk" data-fcat="">All</button><i aria-hidden="true">›</i><b>Other</b></div>` : group ? `<div class="cattrail" role="navigation" aria-label="Category level"><button type="button" class="lnk" data-fcat="">All</button><i aria-hidden="true">›</i>${sub ? `<button type="button" class="lnk" data-fcat="${esc(group)}">${esc(nameOf(d, group))}</button><i aria-hidden="true">›</i><b>${esc(nameOf(d, sub))}</b>` : `<b>${esc(nameOf(d, group))}</b>`}</div>` : "";
  const row = ([c, amt]: [string, Paise]): string => {
    const general = group && c === group, on = !!sub && c === sub;
    const label = general ? `${nameOf(d, group)} (general)` : c === "none" ? "Uncategorised" : nameOf(d, c);
    const tap = general || c === "none" ? "" : ` data-fcat="${esc(on ? group : c)}" role="button" tabindex="0" aria-pressed="${on}"`;
    return `<div class="row${tap ? " tap" : ""}${on ? " on" : ""}"${tap}><div class="main"><div class="t">${esc(label)}${on ? ' <span class="okc" aria-label="selected">✓</span>' : ""}</div><div class="bar"><i style="width:${(amt / max * 100).toFixed(1)}%"></i></div></div><div class="amt">${money(amt)}</div></div>`;
  };
  const seg = `<div class="seg catseg" role="group" aria-label="Show as">${([["list", "List"], ["share", "Share"], ["trend", "Trend"]] as const).map(([k, l]) => `<button type="button" data-ccv="${k}" aria-pressed="${view === k}">${l}</button>`).join("")}</div>`;
  const body = view === "trend" ? catChart(d, f, v, counts, others, othersName) : view === "share" ? catShare(d, f, month, v, counts, others, othersName) : `<div class="list" style="border:0;border-radius:0">${rows.map(row).join("")}</div>`;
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

/* ---------- Share: a donut of the categories for a period ---------- */
const TOPN = 6;
function arc(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;   // a whole ring: almost closed
  const P = (r: number, a: number): string => `${(cx + r * Math.sin(a)).toFixed(2)},${(cy - r * Math.cos(a)).toFixed(2)}`, big = a1 - a0 > Math.PI ? 1 : 0;
  return `M${P(r1, a0)}A${r1},${r1} 0 ${big} 1 ${P(r1, a1)}L${P(r0, a1)}A${r0},${r0} 0 ${big} 0 ${P(r0, a0)}Z`;
}
function catShare(d: MoneyData, f: TxFilter, month: YM, v: CatView, counts: (t: Tx) => boolean, others: (t: Tx) => boolean, othersName: string): string {
  const { group, sub } = catLevel(d, f.cat), per = sharePer(v, f), now = ymOf(d.today), yNow = +d.today.slice(0, 4), yr = v.syr || yNow;
  const g: TxFilter = per === "month" ? { ...f, cat: group, period: "month" } : per === "12" ? { ...f, cat: group, period: "custom", from: `${addM(now, -11)}-01`, to: lastDay(now) } : { ...f, cat: group, period: "custom", from: `${yr}-01-01`, to: `${yr}-12-31` };
  const by = new Map<string, { v: Paise; you: Paise; her: Paise }>();
  for (const t of d.live<Tx>("txns")) {
    if (t.type !== "expense" || !counts(t) || !txMatches(d, t, g, month)) continue;
    const k = group ? String(t.categoryId) : catTop(d, t.categoryId ?? "") || "none", e = by.get(k) ?? { v: 0, you: 0, her: 0 }, a = num(t.amount);
    e.v += a; if (others(t)) e.her += a; else e.you += a; by.set(k, e);
  }
  let all = [...by.entries()].filter(([, e]) => e.v > 0).sort((a, b) => b[1].v - a[1].v);
  if (v.other && !group) all = all.slice(TOPN);
  const top = all.length > TOPN + 1 ? all.slice(0, TOPN) : all, rest = all.length > TOPN + 1 ? all.slice(TOPN) : [];
  const restSum = rest.reduce((a, [, e]) => ({ v: a.v + e.v, you: a.you + e.you, her: a.her + e.her }), { v: 0, you: 0, her: 0 });
  type Sl = { k: string; name: string; e: { v: Paise; you: Paise; her: Paise }; color: string; tap: string };
  const slices: Sl[] = top.map(([k, e], i) => {
    const general = !!group && k === group, on = !!sub && k === sub;
    return { k, e, color: VC[i]!, name: general ? `${nameOf(d, group)} (general)` : k === "none" ? "Uncategorised" : nameOf(d, k), tap: general || k === "none" ? "" : `data-fcat="${esc(on ? group : k)}"` };
  });
  if (rest.length) slices.push({ k: "_other", e: restSum, color: "var(--vO)", name: `Other (${rest.length})`, tap: !group && !v.other ? 'data-ccother="1"' : "" });
  const total = slices.reduce((a, x) => a + x.e.v, 0), split = !!f.tag && slices.some((x) => x.e.her > 50);
  const years = (() => { let lo = yNow; for (const t of d.live<Tx>("txns")) if (t.type === "expense" && t.date) lo = Math.min(lo, +t.date.slice(0, 4)); return lo; })();
  const perLbl = per === "month" ? mLabel(month) : per === "12" ? "the last 12 months" : String(yr);
  const nav = per === "month" ? `<div class="monthbar" style="margin:0"><button class="btn sm" type="button" data-ccsm="-1" aria-label="Previous month">‹</button><div class="m">${mLabel(month)}</div><button class="btn sm" type="button" data-ccsm="1" aria-label="Next month" ${month >= now ? "disabled" : ""}>›</button></div>`
    : per === "yr" ? `<div class="monthbar" style="margin:0"><button class="btn sm" type="button" data-ccsy="${yr - 1}" aria-label="Previous year" ${yr <= years ? "disabled" : ""}>‹</button><div class="m">${yr}</div><button class="btn sm" type="button" data-ccsy="${yr + 1}" aria-label="Next year" ${yr >= yNow ? "disabled" : ""}>›</button></div>` : "";
  const range = `<div class="catrange"><div class="seg" role="group" aria-label="Period">${([["month", "Month"], ["12", "12 months"], ["yr", "Year"]] as const).map(([k, l]) => `<button type="button" data-ccp="${k}" aria-pressed="${per === k}">${l}</button>`).join("")}</div>${nav}</div>`;
  if (total < 50) return range + `<div class="list" style="border:0"><div class="empty">Nothing spent in ${esc(perLbl)} for this filter.</div></div>`;
  const S = 200, c = S / 2, r1 = 92, r0 = 60;
  let a = 0;
  const paths = slices.map((x) => {
    const a1 = a + (x.e.v / total) * Math.PI * 2, dim = sub && x.k !== sub ? ' opacity=".35"' : "";
    const pth = `<path d="${arc(c, c, r0, r1, a, a1)}" fill="${x.color}" stroke="var(--surface)" stroke-width="2"${dim}${x.tap ? ` ${x.tap} class="cslice" role="button" tabindex="0"` : ""}><title>${esc(x.name)}: ${formatINR(x.e.v)} (${Math.round(x.e.v / total * 100)}%)</title></path>`;
    a = a1; return pth;
  }).join("");
  const mid = sub ? slices.find((x) => x.k === sub) : undefined;
  // the total in the middle as page text (outside the SVG, so the ₹ sign gets the page's usual treatment)
  const centre = `<div class="dnc" aria-hidden="true"><b>${money(mid ? mid.e.v : total)}</b><span>${esc(mid ? mid.name : "total")}</span></div>`;
  const svg = `<svg viewBox="0 0 ${S} ${S}" class="donut" role="img" aria-label="Spending by ${group ? "subcategory" : "category"} in ${esc(perLbl)}">${paths}</svg>`;
  const legend = slices.map((x) => {
    const on = !!sub && x.k === sub, pct = Math.round(x.e.v / total * 100);
    return `<div class="row dleg${x.tap ? " tap" : ""}${on ? " on" : ""}" ${x.tap ? `${x.tap} role="button" tabindex="0"` : ""}><i style="background:${x.color}" aria-hidden="true"></i><div class="main"><div class="t">${esc(x.name)}${on ? ' <span class="okc" aria-label="selected">✓</span>' : ""}</div>${split ? `<div class="s">You ${money(x.e.you)} · ${esc(othersName)} ${money(x.e.her)}</div>` : ""}</div><div class="ccamt"><div class="amt">${money(x.e.v)}</div><div class="cclbl">${pct}%</div></div></div>`;
  }).join("");
  return `${range}<div class="catshare"><div class="dnwrap">${svg}${centre}</div><div class="list dlegs">${legend}</div></div><p class="note" style="margin:8px 0 0">${group || v.other ? "Tap a slice to see only its transactions." : "Tap a slice to see its subcategories."} ${esc(perLbl.charAt(0).toUpperCase() + perLbl.slice(1))}: ${formatINR(total)}.</p>`;
}
