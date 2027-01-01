/** Money › Bills and plan › Cash flow, and Goals, in the new design (rounds 6 to 8, approved 31 Dec 2026). */
import { html, raw } from "../core/dom.ts";
import type { MoneyData } from "../modules/money/calc/data.ts";
import { num } from "../modules/money/calc/data.ts";
import type { Day } from "../modules/money/calc/dates.ts";
import { forecast, mainAcc } from "../modules/money/calc/forecast.ts";
import type { Recurring } from "../modules/money/calc/plan.ts";
import { bigMonthFigures, renewalsYear, type Goal } from "../modules/money/calc/planfig.ts";
import { bigBills, itemDate } from "../modules/money/calc/reserve.ts";
import { isBringBack, parkedFor } from "../modules/money/views/home.ts";
import { FREQ_LBL, GOAL_KINDS, smartGoal, type PlanState, type readyParts } from "../modules/money/views/plan.ts";
import { fold } from "./insights.ts";
import { installLines, lineOver } from "./line.ts";
import { BARS, bar, big, due, ic, monthName, outline, over, panel, plain, quiet, row, rs, section, stat, tile } from "./parts.ts";
import { billTile } from "./tiles.ts";

const day = (d: Day): string => `${+d.slice(8)} ${monthName(d.slice(0, 7), false)}`;
export function newCash(d: MoneyData, st: PlanState, p: ReturnType<typeof readyParts>): string {
  const { Rd, rst } = p, main = mainAcc(d), L: string[] = [], R: string[] = []; let k = 1;
  const add = (to: string[], title: string, body: string, o: Parameters<typeof section>[2] = {}): void => { to.push(section(title, body, { ...o, n: k++ })); };
  const shorts = Rd.filter((s) => !isBringBack(d, s)), first = [...shorts].sort((a, b) => a.date.localeCompare(b.date))[0];
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">The next 45 days</p><p class="o-fig o-say">${first ? `${first.acc.name} runs short on ${day(first.date)}` : Rd.length ? "Enough, once the parked money is back" : "Every account has enough"}</p><p class="o-mut">Counts what each account has today, what's coming in, and every bill, loan payment and investment on its day.</p></section>`);
  if (Rd.length) add(L, "To move", panel(...Rd.map((s) => { const back = isBringBack(d, s), names = back ? parkedFor(d, s) : String(s.item.name), more = s.need > s.first + 50;
    return row(back ? `Bring back from ${String(s.from!.name)}` : `${String(s.acc.name)} is short`, { tile: tile(back ? "loop" : "warn", back ? "aqua" : "pink"), subHtml: (back ? "" : over(`By ${day(s.date)}`)) + html`<span>${back ? `Parked for ${names}, by ${day(s.by!)}` : `For ${names}`}${more ? `. ${rs(s.need)} by ${day(s.last)}` : ""}</span>`, amount: rs(s.first),
      under: s.from ? html`<div class="o-two o-acts"><button type="button" class="o-yes" data-ptmove="${`${s.acc.id}|${s.from.id}|${s.first / 100}|${names}`}">Mark moved from ${s.from.name ?? ""}</button></div>` : html`<p class="o-mut">Add money to ${s.acc.name ?? ""} before then.</p>` }); })), { count: String(Rd.length) });
  const lows = Rd.lows.filter((x) => Math.abs(x.low) > 50 || x.acc.id === main?.id);
  if (lows.length) add(L, "Lowest each account gets", panel(...lows.map((x) => row(String(x.acc.name), { tile: tile("bank", x.acc.id === main?.id ? "blue" : "aqua"), sub: `On ${day(x.lowD)}`, amount: plain(x.low) }))) + `<p class="o-mut" style="padding:10px 6px 0">Before any money you move yourself: what you park or set aside comes out of ${main?.name ?? "your main account"} once you mark it moved.</p>`);
  const N = st.fcH || 12, fc = forecast(d, N), F = fc.months, low = F.reduce((a, m) => (m.bal < a.bal ? m : a), F[0]!);
  add(L, "At each month's end", html`<div class="o-chips" role="group" aria-label="How far ahead">${raw([6, 12, 24].map((x) => html`<button type="button" class="o-pick1" data-h="${String(x)}" aria-pressed="${String(x === N)}">${String(x)} months</button>`).join(""))}</div><div style="height:12px"></div>`
    + lineOver({ aria: "What's left at each month's end", title: low.bal < -50 ? `Goes below zero in ${monthName(low.ym)}.` : `Lowest at the end of ${monthName(low.ym)}, ${plain(low.bal)}.`, ticks: F.map((m) => monthName(m.ym, false).slice(0, 3)), full: F.map((m) => monthName(m.ym)), lines: [{ name: "Left", color: "#2F56D0", v: F.map((m) => m.bal), says: F.map((m) => plain(m.bal)) }], foot: "An estimate, from your regular items, loans and card bills. Tap a month for its figure." }));
  R.push(section("Big-bills money", rst.a ? `<div class="o-panel o-bars">${bar("Set aside", rs(rst.held), "", rst.target > 0 ? rst.held / rst.target : 1, 3, { noteHtml: html`<span>of ${rs(rst.target)} needed by now. ${rst.doneThis ? "This month's share is done" : rst.setAsideFull > 50 ? `${rs(rst.setAsideFull)} still to set aside this month` : "Nothing to set aside this month"}</span>` })}${row("Each big bill, and setting money aside", { act: 'data-go="bigbills"' })}</div>` : panel(quiet("Choose the account that holds it: open the account and tick \"Holds my big-bills reserve\".")), { n: k++ }));
  if (rst.a) { const pc = rst.emTarget > 0 ? Math.max(0, rst.emergency / rst.emTarget) : 0;
    add(R, "Emergency fund", `<div class="o-panel o-bars">${bar("Emergency fund", plain(rst.emergency), "", pc, 2, { noteHtml: html`<span>of ${rs(rst.emTarget)}. ${rst.emergency >= rst.emTarget - 50 ? "All there" : `${rs(rst.emTarget - rst.emergency)} more to go`}</span>` })}</div>`);
    R.push(fold("How it's worked out", p.em, k++)); }
  const B = bigBills(d);
  if (B.length) add(R, "Renewals", panel(...B.map((x) => { const r = x.r as Recurring & { auto?: boolean; provider?: string }, at = itemDate({ day: r.day || 1 }, x.next)!, n = Math.round((Date.parse(at) - Date.parse(d.today)) / 864e5); return row(r.name ?? "", { tile: billTile(r.name ?? ""), subHtml: (n >= 0 && n <= 30 ? due(n === 0 ? "Today" : `In ${n} day${n === 1 ? "" : "s"}`) : "") + html`<span>${r.day ? day(at) : monthName(x.next, false)} ${x.next.slice(0, 4)}. ${FREQ_LBL[String(r.freq)] ?? ""}${r.auto ? ", paid by itself" : ""}</span>`, amount: `− ${rs(x.amt)}`, act: html`data-rec="${r.id}"` }); })), { count: `${rs(Math.round(renewalsYear(d)))} a year` });
  const H = bigMonthFigures(d), hi = Math.max(...H.total), at = H.total.indexOf(hi), extra = (i: number): number => H.big[i]! + H.prop[i]!;
  if (hi > 50) add(R, "Heavy months", `<div class="o-panel o-months">${html`<p>${monthName(H.months[at]!)} is the heaviest${extra(at) > 50 ? `, with ${rs(extra(at))} of big bills and property payments` : ""}.</p>`}${H.months.map((m, i) => { const [a, b] = BARS[i === at ? 3 : 0]!; return html`<div class="o-mrow" style="cursor:default"><span>${monthName(m, false).slice(0, 3)}</span><span class="o-track"><i style="width:${String(Math.max(0, Math.round(H.total[i]! / hi * 100)))}%;background:linear-gradient(90deg,${a},${b})"></i></span><span class="o-amt">${rs(H.total[i]!)}</span></div>`; }).join("")}</div>`);
  R.push(fold("Every month ahead, with its items", p.fc, k++));
  R.push(`<div class="o-ord" style="--n:${k++}">${panel(row("Market holidays", { sub: "Items set to move to the next trading day skip these", tile: tile("cal", "blue"), act: 'data-holi="1"' }))}</div>`);
  installLines();
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}

const GPIC: Record<string, Parameters<typeof tile>> = { loans: ["bank", "blue"], edu: ["book", "pink"], retire: ["flag", "blue"], custom: ["star", "amber"] };
export function newGoals(d: MoneyData): string {
  const G = d.live<Goal>("goals").slice().sort((a, b) => (num(a.pri) || 99) - (num(b.pri) || 99));
  const card = (g: Goal, i: number): string => { const x = smartGoal(d, g), k = g.kind || "custom", [a, b] = BARS[i % 6]!;
    return html`<section class="o-panel o-goal o-sec" style="--n:${String(i + 1)}"><button type="button" class="o-row" data-goal="${g.id}">${raw(tile(...(GPIC[k] ?? GPIC.custom!)))}<span class="o-grow"><span class="o-name b">${g.name ?? ""}</span><span class="o-mut">${GOAL_KINDS[k] ?? ""}${g.by ? `, by ${monthName(g.by)}` : ""}</span></span>${raw(ic("chev"))}</button><span class="o-track" role="img" aria-label="${`${x.pct.toFixed(0)}% there`}"><i style="width:${String(Math.max(0, Math.min(100, Math.round(x.pct))))}%;background:linear-gradient(90deg,${a},${b})"></i></span><p class="o-goalsay"><b>${x.pct.toFixed(0)}% there.</b> ${x.msg}</p>${raw(x.rows.length || x.sub ? html`<details><summary>${raw(ic("chev"))}How it's worked out</summary>${raw(x.rows.map(([l, v]) => stat(l, v)).join(""))}<p class="o-mut">${x.sub}</p></details>` : "")}</section>`; };
  return `<div class="o-pg">${G.length ? `<div class="o-goals">${G.map(card).join("")}</div>` : panel(quiet("No goals yet."))}${outline("Add a goal", 'id="addGoal" style="width:100%"')}<p class="o-mut" style="padding:0 6px">Worked out from your profile and your spending. These are estimates, not advice, and a goal doesn't move money: add the monthly amount as a regular item.</p></div>`;
}
