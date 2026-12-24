/**
 * Money's first page and Pay by Tuesday in the new look (redesign, Part 2, 24 Dec 2026). The figures, the bills and what each
 * button does are the Overview's own (home.ts): this only lays them out.
 */
import { esc } from "../../../core/dom.ts";
import { pic } from "../../../sun/parts.ts";
import { dLabel, lastDay, MN, ymOf, type Day } from "../calc/dates.ts";
import { num, type MoneyData, type Paise } from "../calc/data.ts";
import { forecast, mainAcc, type ForecastRow } from "../calc/forecast.ts";
import { itemDate, reserveState } from "../calc/reserve.ts";
import { money } from "./txlist.ts";
import { rs0 } from "./accounts.ts";
import { homePage, homeParts, mainFigures, payTueCard, payTueParts, type HomeState } from "./home.ts";
import type { Page, PageHost } from "./pages.ts";

const wd = (d: Day): string => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(d + "T00:00").getDay()]!;
const GO = '<svg class="s-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

/** The main account's balance from today to the month's end, a point for each day money moves. It ends at the page's own
 *  month-end figure: what has no day of its own (parking, interest, what's set aside) counts on the last day. */
export function dayPoints(d: MoneyData): { date: Day; bal: Paise }[] {
  const f = mainFigures(d), m = mainAcc(d);
  if (!f || !m) return [];
  const td = d.today, ym = ymOf(td), end = lastDay(ym), by = new Map<Day, Paise>();
  for (const r of forecast(d, 1).months[0]!.rows as ForecastRow[]) {
    if (r.paid || r.type === "transfer" && r.accountId === r.toAccountId) continue;
    const mine = (id?: string | null): boolean => !id || id === m.id;
    const into = r.type === "income" ? mine(r.accountId) : r.type === "transfer" && r.toAccountId === m.id, out = !into && mine(r.accountId) && (r.type !== "transfer" || r.accountId === m.id);
    if (!into && !out) continue;
    const at = itemDate(r, ym) || end, day = at < td ? td : at > end ? end : at;
    by.set(day, (by.get(day) ?? 0) + (into ? 1 : -1) * num(r.amount));
  }
  const pts = [{ date: td, bal: f.cb }];
  let bal = f.cb;
  for (const day of [...by.keys()].sort()) { bal += by.get(day)!; if (day === td) pts.push({ date: td, bal }); else pts.push({ date: day, bal }); }
  const last = pts[pts.length - 1]!;
  if (last.date === end && pts.length > 1) last.bal = f.end; else pts.push({ date: end, bal: f.end });
  return pts;
}
function dayChart(d: MoneyData): string {
  const p = dayPoints(d);
  if (p.length < 2 || p[0]!.date === p[p.length - 1]!.date) return "";
  const W = 320, H = 104, d0 = +p[0]!.date.slice(8), n = Math.max(1, +p[p.length - 1]!.date.slice(8) - d0), v = p.map((x) => x.bal), hi = Math.max(...v, 0), lo = Math.min(...v, 0), Y = (b: Paise): number => 12 + (hi - b) / (hi - lo || 1) * (H - 26), X = (x: Day): number => 10 + (+x.slice(8) - d0) / n * (W - 20);
  const line = p.map((x, i) => `${i ? "L" : "M"}${X(x.date).toFixed(1)} ${Y(x.bal).toFixed(1)}`).join("");
  const low = p.reduce((a, x) => (x.bal < a.bal ? x : a));
  const label = `${wd(low.date)} ${dLabel(low.date)} is the lowest, ${money(low.bal)}`;
  return `<div class="s-day"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Balance until the month's end. ${esc(label)}."><path class="z" d="M8 ${Y(0).toFixed(1)}H${W - 8}"/><path class="l" d="${line}"/><circle cx="${X(p[0]!.date).toFixed(1)}" cy="${Y(p[0]!.bal).toFixed(1)}" r="6"/></svg>
    <div class="s-dayx" aria-hidden="true"><span>Today</span><span>${dLabel(p[p.length - 1]!.date)}</span></div><p class="note">${esc(label)}</p></div>`;
}

const HUB: [string, string, string][] = [["activity", "Entries", "receipt"], ["accounts", "Accounts", "bank"], ["plan", "Plan", "calendar"], ["insights", "Insights", "bulb"]];
const hub = (): string => `<nav class="s-card s-hub" aria-label="Money's pages">${HUB.map(([v, t, i]) => `<a href="#/money/${v}">${pic(i, 48)}<span>${t}</span></a>`).join("")}</nav>`;

export function sunOverview(d: MoneyData, st: HomeState, h: PageHost): string {
  const p = homeParts(d, st, h), f = mainFigures(d), t = payTueParts(d, st), low = !!f && f.end < -50;
  const hero = f ? `<section class="s-card s-bal"><div class="s-h"><span class="s-lbl">${esc(f.name)} today</span><button class="s-mini" type="button" id="pickMain">Change</button></div><b class="s-big">${money(f.cb)}</b>
    <button type="button" class="s-end${low ? " low" : ""}" id="heroMore"><span>${low ? `Short by ${rs0(-f.end)} at month end` : `${rs0(f.end)} at month end`}</span>${GO}</button>${dayChart(d)}</section>` : "";
  // the bills have a page of their own; with nothing to pay or move, its one line shows here
  const busy = t && (t.n || t.moveRows || t.backRows || t.asideRows);
  const pay = !t ? "" : !busy ? payTueCard(d, st) : `<section class="s-card"><div class="s-h"><h2>${t.isTue ? "Pay today" : "Pay by Tuesday"}</h2>${t.n ? `<span class="s-tag">${t.n} to pay</span>` : ""}</div>
    <p class="s-spent">${dLabel(t.T)}, ${t.when}</p>${t.n ? `<b class="s-mid">${rs0(t.tot)}</b>` : ""}<a class="btn pri s-wide" href="#/money/tue">${t.n ? `See the ${t.n === 1 ? "bill" : `${t.n} bills`}` : "See what to move"}</a></section>`;
  const r = reserveState(d), res = r.a && r.B.length ? `<section class="s-card"><button type="button" class="s-line" data-ptgo="cashflow">${pic("shield", 42)}<span class="s-t"><b>Big-bills reserve</b><span>${money(r.held)} of ${money(r.target)}</span></span>${GO}</button></section>` : "";
  return `${p.first}<div class="cols"><div>${hero}${p.short}${p.setAside}${pay}${p.needs}${p.invest}${p.renew}</div><div>${hub()}${res}${p.ins}${p.recent}${p.adv}</div></div>`;
}

export const tuePage: Page = {
  html(d, h) {
    const st = h.state() as unknown as HomeState, t = payTueParts(d, st), p = homeParts(d, st, h);
    if (!t) return `<section class="s-card"><p class="s-none">Nothing to pay or move by Tuesday.</p></section>`;
    const step = t.n && (t.moveRows || t.backRows);
    const sec = (title: string, body: string): string => (body ? `<section class="s-card s-steps"><div class="s-h"><h2>${title}</h2></div>${body}</section>` : "");
    return `<section class="s-card s-tot"><div><span class="s-lbl">${t.n ? `${t.n} bill${t.n === 1 ? "" : "s"}, in all` : "No bills to pay"}</span>${t.n ? `<b class="s-big">${rs0(t.tot)}</b>` : ""}<span class="s-spent">${dLabel(t.T)}, ${t.when}</span></div>${pic("calendar", 78)}</section>
      ${sec(step ? "1. Move the money first" : "Move money", t.moveRows + t.backRows)}${sec(step ? "2. Then pay" : t.isTue ? "Pay today" : "Pay", t.payRows)}${sec("Set aside", t.asideRows)}${p.setAside}
      ${t.autoLine || t.nextLine ? `<section class="s-card s-steps">${t.autoLine}${t.nextLine}</section>` : ""}`;
  },
  act: (el, h, redraw) => homePage.act!(el, h, redraw),
};
void MN;
