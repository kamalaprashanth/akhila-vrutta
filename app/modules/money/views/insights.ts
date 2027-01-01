/**
 * The Insights page, as in KP Money Planner: Month (figures, breakdowns, limits, daily spending, everything
 * planned), Trends (money in and out, savings rate, where it went, a category over time, this year vs last),
 * Year (summary, categories, the reserve, tax), and the Home tag. Built from the stored data (paise).
 */
import { isNew } from "../../../core/look.ts";
import { newHome, newMonth, newTrends, newYear } from "../../../orbit/insights.ts";
import { row2 } from "../../../orbit/parts.ts";
import { ctx } from "../../../core/app.ts";
import { countsIncome } from "../calc/accounts.ts";
import { esc } from "../../../core/dom.ts";
import { addM, dLabel, mLabel, MN, mShort, pad, ymOf, type YM } from "../calc/dates.ts";
import { num, type Loan, type MoneyData, type Paise, type Rec } from "../calc/data.ts";
import { accName, catName, fmtD, paidMap, planned, recurs, rateTxt, type Recurring } from "../calc/plan.ts";
import { mainAcc } from "../calc/forecast.ts";
import { catLbl, type MonthFigures } from "../calc/insights.ts";
import { bankExpenses, bankFigures, bankInvested, endOn, SMALL, spentShown } from "../calc/mainbank.ts";
import { reserveState, resvOn } from "../calc/reserve.ts";
import { fyOf } from "../calc/invest.ts";
import { isEmiLike, kindOf } from "../calc/loans.ts";
import { allTags, blankFilter, dress, money, payers, type Tx, type TxFilter } from "./txlist.ts";
import { advButton } from "./home.ts";
import { aiOn } from "../../../core/ai.ts";
import { AX, barChart, chartCard, donutChart, fmtMoney, legendHtml, lineChart, mTick, tableHtml, tipRows, VC } from "./charts.ts";
import { lastMonths, sumBy } from "../calc/lists.ts";
import { newReview, sunReview } from "../../../orbit/yearreview.ts";
import { reviewPdf } from "../ui/reviewfile.ts";
import { addUp, averageDone, dailySpend, homeYear, incOf, limitRows, plannedAmt, resvMonth, resvYearRows, runningSpend, savingsRate, whereWent, yearTotals } from "../calc/months.ts";
import { oldFound } from "../calc/olddeductions.ts";
import { KIND_LBL, short } from "./accounts.ts";
import { taxHub } from "./tax.ts";
import { otherForm } from "../ui/taxforms.ts";
import { newDeductions, type DedPart } from "../../../orbit/deductions.ts";
import type { Page } from "./pages.ts";
import { E } from "../ui/env.ts";
import { txnForm } from "../ui/txform.ts";

export interface InsState { insTab?: string; homeYr?: string; hm?: YM; hmTab?: string; hmOpen?: string; hmOpen2?: string; year?: number; yearTab?: string; taxDed?: boolean; gainUp?: string; taxFy?: number; trN?: number; trP?: string; trD?: string; trC?: string; planTab?: string; view?: string }
const R = (p: Paise): number => p / 100;
const fyLbl = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const pctS = (v: number): string => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(0) + "%";
export const homeTag = (d: MoneyData): string => allTags(d).find((g) => /^home$/i.test(g)) || "Home";
export const othersName = (d: MoneyData): string => { const o = payers(d).filter((p) => !p.own); return o.length === 1 ? String(o[0]!.name) : "others"; };

/* ---------- Home tag ---------- */
function homeChart(d: MoneyData, M: { ym: YM; you: Paise; her: Paise }[], y: string): string {
  const ser = [{ name: "You", color: "var(--v1)", values: M.map((m) => R(m.you)) }, { name: othersName(d), color: "var(--v2)", values: M.map((m) => R(m.her)) }];
  return chartCard("", "", barChart({ labels: M.map((m) => MN[+m.ym.slice(5) - 1]!), series: ser, stack: true, h: 190, aria: `${homeTag(d)} spending by month in ${y}, you and ${othersName(d)}`, attrs: (i) => (M[i]!.you + M[i]!.her > 50 ? `data-homem="${M[i]!.ym}"` : ""),
    tip: (i) => tipRows(ser.map((s) => ({ n: s.name, c: s.color, v: fmtMoney(s.values[i]!) })), mLabel(M[i]!.ym), `Total ${money(M[i]!.you + M[i]!.her)}`) }), legendHtml(ser) + tableHtml(M.map((m) => mLabel(m.ym)), ser, fmtMoney, true));
}
function homePanel(d: MoneyData, st: InsState): string {
  const yNow = d.today.slice(0, 4), y = st.homeYr || yNow, tag = homeTag(d);
  const { years, months: M, cats, you, her, any } = homeYear(d, y);
  const yearNav = `<div class="monthbar"><button class="btn sm" type="button" data-hyr="${+y - 1}" aria-label="Previous year" ${years[0]! >= y ? "disabled" : ""}>‹</button><div class="m">${y}</div><button class="btn sm" type="button" data-hyr="${+y + 1}" aria-label="Next year" ${y >= yNow ? "disabled" : ""}>›</button></div>`;
  if (!any) return yearNav + `<div class="list"><div class="empty">Nothing is tagged ${esc(tag)} yet. Tag home expenses ${esc(tag)}, and add the ones your spouse pays with the account set to the person who paid.</div></div>`;
  const rows = M.filter((m) => m.you + m.her > 50).reverse();
  return `${yearNav}
    <div class="sumcard"><div class="sr"><span>Paid by you</span><b>${money(you)}</b></div><div class="sr"><span>Paid by ${esc(othersName(d))}</span><b>${money(her)}</b></div><div class="sr tot"><span>${esc(tag)} in ${y}</span><b>${money(you + her)}</b></div></div>
    <div style="height:16px"></div>${homeChart(d, M, y)}
    <div class="sh"><h3 aria-level="2">Month by month</h3></div><div class="list">${rows.length ? "" : `<div class="empty">Nothing tagged ${esc(tag)} in ${y}.</div>`}${rows.map((m) => { const tot = m.you + m.her; return `<div class="row ${tot > 50 ? "tap" : ""}" ${tot > 50 ? `data-homem="${m.ym}" role="button" tabindex="0"` : ""}><div class="main"><div class="t">${mLabel(m.ym)}</div>
      ${tot > 50 ? `<div class="s">You ${money(m.you)} · ${esc(othersName(d))} ${money(m.her)}</div>` : '<div class="s">Nothing</div>'}</div><div class="amt">${money(tot)}</div></div>`; }).join("")}</div>
    ${cats.length ? `<div class="sh"><h3 aria-level="2">By category in ${y}</h3></div><div class="list">${cats.map(([k, c]) => `<div class="row"><div class="main"><div class="t">${esc(k === "none" ? "Uncategorised" : catName(d, k))}</div><div class="s">You ${money(c.you)} · ${esc(othersName(d))} ${money(c.her)}</div></div><div class="amt">${money(c.you + c.her)}</div></div>`).join("")}</div>` : ""}`;
}

/* ---------- month ---------- */
function limitsSection(d: MoneyData, ym: YM): string {
  const L = limitRows(d, ym);
  if (!L.length) return `<p class="note" style="margin-top:12px">Tip: give a category a monthly limit (Settings › Categories) to track it here.</p>`;
  const now = ymOf(d.today), dayFrac = ym === now ? (+d.today.slice(8)) / new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate() : 1;
  return `<div class="sh"><h3 aria-level="2">Category limits</h3><span class="note" style="margin:0">${L.filter((x) => x.p > 100).length ? `${L.filter((x) => x.p > 100).length} over` : "all within"}</span></div>
  <div class="list">${L.map((x) => { const s2 = x.p > 100 ? "bad" : x.p >= 80 ? "warn" : ""; return `<div class="row tap" data-cat="${esc(x.c.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(x.c.name)} ${s2 === "bad" ? '<span class="pill bad">Over</span>' : s2 === "warn" ? '<span class="pill warn">Close</span>' : ""}</div>
    <div class="s">${money(x.sp)} of ${money(x.lim)}${x.p > 100 ? ` · over by ${money(x.sp - x.lim)}` : ` · ${money(x.lim - x.sp)} left`}</div>
    <div class="pbar ${s2}"><i style="width:${Math.min(100, x.p).toFixed(1)}%"></i>${ym === now && dayFrac < 1 ? `<span class="mk" style="left:${(dayFrac * 100).toFixed(1)}%" title="Today"></span>` : ""}</div></div><div class="amt">${x.p.toFixed(0)}%</div></div>`; }).join("")}</div>
  ${ym === now ? '<p class="note">The mark on each bar is how far through the month we are. Includes what\'s still due this month.</p>' : ""}`;
}
function dailyHeat(d: MoneyData, ym: YM): string {
  const { days, active, biggest: big, perDay } = dailySpend(d, ym);
  const [y, m] = ym.split("-").map(Number) as [number, number], nd = new Date(y, m, 0).getDate(), lead = (new Date(y, m - 1, 1).getDay() + 6) % 7, td = d.today;
  const vals = [...days.values()].sort((a, b) => a - b);
  if (!vals.length) return "";
  const q = (p: number): number => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))]!, cut = [q(.2), q(.4), q(.6), q(.8)];
  const lvl = (v: number): number => (!v ? 0 : v <= cut[0]! ? 1 : v <= cut[1]! ? 2 : v <= cut[2]! ? 3 : v <= cut[3]! ? 4 : 5);
  let cells = ["M", "T", "W", "T", "F", "S", "S"].map((x) => `<div class="hw">${x}</div>`).join("") + Array.from({ length: lead }, () => '<div class="hc x"></div>').join("");
  for (let dd = 1; dd <= nd; dd++) {
    const v = days.get(dd) || 0, ds = `${ym}-${pad(dd)}`, l = lvl(v);
    cells += v ? `<button class="hc l${l} ${ds === td ? "td" : ""}" type="button" data-day="${ds}" title="${dLabel(ds)}: ${money(v)}" aria-label="${dLabel(ds)}: ${money(v)} spent"><b>${dd}</b>${AX(R(v))}</button>` : `<div class="hc ${ds === td ? "td" : ""}" aria-label="${dLabel(ds)}: nothing spent">${dd}</div>`;
  }
  return `<div class="sh"><h3 aria-level="2">Daily spending</h3><span class="note" style="margin:0">${active} day${active === 1 ? "" : "s"} with spends</span></div>
    ${chartCard("", "", `<div class="heat">${cells}</div><div class="hkey">Less <i style="background:var(--h1)"></i><i style="background:var(--h2)"></i><i style="background:var(--h3)"></i><i style="background:var(--h4)"></i><i style="background:var(--h5)"></i> More</div>`,
      `<p class="cnote">Biggest day ${dLabel(`${ym}-${pad(big[0])}`)} (${money(big[1])}) · ${money(perDay)} a day on average. Uses the date you spent, so card spends show here even if their bill is due later. Tap a day to see its entries.</p>`)}`;
}
function resvMonthCard(d: MoneyData, ym: YM): string {
  const H = resvMonth(d, ym);
  if (!H) return "";
  const now = ymOf(d.today), { put, paid, outs, end } = H, st = reserveState(d);
  if (!put && !paid && ym !== now) return "";
  return `<div class="sh"><h3 aria-level="2">Big-bills reserve</h3><span class="note" style="margin:0">in ${esc(H.a.name)}</span></div>
  <div class="card"><div class="kv" style="margin-top:0">
    <span>Put aside</span><b>${money(put)}${ym === now ? ` <span class="mut" style="font-weight:400">of ${money(st.monthly)} asked</span> ${put >= st.monthly - 50 ? '<span class="okc">✓</span>' : ""}` : ""}</b>
    <span>Paid from it</span><b>${money(paid)}</b>
    <span class="tot">${ym === now ? "Reserve holds today" : "Reserve held at month-end"}</span><b class="tot">${money(end)}${ym === now ? ` <span class="mut" style="font-weight:400">of ${money(st.target)} needed</span>` : ""}</b></div>
  ${outs.length ? `<div class="list" style="margin-top:10px;box-shadow:none;background:var(--bg)">${outs.map((t) => `<div class="row tap" data-tx="${esc(t.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(t.note || catName(d, t.categoryId))}</div><div class="s">${fmtD(d, t.date!)} · ${esc(accName(d, t.accountId))}</div></div><div class="amt">${money(num(t.amount))}</div></div>`).join("")}</div>` : ""}
  </div>`;
}
const FREQ_LBL0: Record<string, string> = { monthly: "Monthly", quarterly: "Every 3 months", halfyearly: "Every 6 months", yearly: "Yearly", biennial: "Every 2 years", triennial: "Every 3 years", once: "One time" };
void FREQ_LBL0;
function monthItems(d: MoneyData, ym: YM): string {
  const now = ymOf(d.today), items = planned(d, ym), paid = paidMap(d);
  type It = (typeof items)[number] & { budget?: Paise; spent?: Paise; paidC?: boolean; changed?: boolean; sub?: string; day?: number | null };
  const skipped = d.live<Recurring & { ov?: Record<string, number> }>("recurring").filter((r) => recurs(r, ym) && r.ov && +r.ov[ym]! === 0 && r.ov[ym] !== undefined);
  const row = (it: It): string => {
    const p = paid.get(it.key) as (Rec & { act?: string }) | undefined, tapRec = it.src === "r" || it.src === "b";
    const stt = p ? (p.act === "missed" ? '<span class="pill bad">Missed</span>' : '<span class="pill" style="background:var(--good-soft);color:var(--good)">Paid</span>') : it.paidC ? '<span class="pill" style="background:var(--good-soft);color:var(--good)">Paid</span>' : "";
    const kind = it.src === "l" ? "EMI" : it.src === "c" ? "Card bill" : it.src === "p" ? "Repayment" : it.src === "b" ? "Budget" : "";
    const attrs = tapRec ? `data-mi="${esc(it.id)}|${ym}" role="button" tabindex="0"` : it.src === "c" ? `data-card="${esc(it.id)}" role="button" tabindex="0"` : it.src === "l" || it.src === "p" ? `data-loan="${esc(it.id)}" role="button" tabindex="0"` : "";
    return `<div class="row tap" ${attrs}><div class="main"><div class="t">${esc(it.name)} ${kind ? `<span class="chip mute">${kind}</span>` : ""} ${it.changed ? '<span class="pill warn">Changed</span>' : ""}</div><div class="s">${it.day && it.src !== "c" ? `Day ${esc(it.day)} · ` : ""}${esc(it.src === "c" ? it.sub : it.src === "b" ? `Spent ${money(num(it.spent))}` : it.sub || (it.type === "investment" ? (d.byId<Rec & { invType?: string }>("recurring", it.id)?.invType || "Investment") : catName(d, it.categoryId)))}</div></div><div class="amt ${it.type === "income" ? "in" : ""}">${money(plannedAmt(it))}${stt ? `<div>${stt}</div>` : ""}</div></div>`;
  };
  const grp = (ttl: string, list: It[]): string => (list.length ? `<div class="sh"><h3 aria-level="2">${ttl}</h3><span class="note" style="margin:0">${money(sumBy(list, plannedAmt))}</span></div><div class="list">${list.map(row).join("")}</div>` : "");
  // income into an account not counted as income (21 Dec 2026: Slice's interest showed under Income here while the
  // month's Income figure left it out) goes in its own group, so the Income group's total matches the figure
  const mainId = bankFigures(d, ym).name ? mainAcc(d)?.id : undefined, counted = (i: It): boolean => { const a = (i as { accountId?: string }).accountId; return mainId ? !a || a === mainId : countsIncome(d, a); };
  const its = items as It[], inc = its.filter((i) => i.type === "income" && counted(i)), outInc = its.filter((i) => i.type === "income" && !counted(i)), exp = its.filter((i) => i.type === "expense"), inv = its.filter((i) => i.type === "investment");
  return `<div class="sh" style="margin-top:28px"><h3 aria-level="2">Everything planned for ${mLabel(ym)}</h3></div>
    <p class="note" style="margin-top:0">Tap a regular item to change its amount or skip it for ${MN[+ym.slice(5) - 1]} only. EMIs and card bills open their loan or card.${ym < now ? " For what actually happened, see the month's transactions." : ""}</p>
    ${grp("Income", inc)}${grp("Not counted as income", outInc)}${grp("Expenses", exp)}${grp("Investments", inv)}
    ${!items.length ? '<div class="list"><div class="empty">Nothing planned for this month.</div></div>' : ""}
    ${skipped.length ? `<div class="sh"><h3 aria-level="2">Skipped this month</h3></div><div class="list">${skipped.map((r) => `<div class="row tap" data-mi="${esc(r.id)}|${ym}" role="button" tabindex="0"><div class="main"><div class="t" style="color:var(--muted);text-decoration:line-through">${esc(r.name)}</div><div class="s">Usually ${money(num(r.amount))} · tap to restore</div></div><div class="amt mut">${money(0)}</div></div>`).join("")}</div>` : ""}`;
}
/** Expenses, income or investments of a month, each part opening to what's inside. */
function monthSplit(d: MoneyData, st: InsState): string {
  const ym = st.hm || ymOf(d.today), f = bankFigures(d, ym), tab = st.hmTab || "expense";
  const nm = (k: string): string => (k === "none" ? "Uncategorised" : k === "cardopen" ? "Card balances from Money Manager" : k === "repay" ? "Loan repayments" : k === "carry" ? "Last month balance" : catName(d, k));
  const subNm = (top: string, id: string): string => (id === top ? `${nm(top)} (general)` : id === "none" ? "Uncategorised" : id === "repay" ? "Loan repayments" : d.byId<Rec & { name?: string }>("categories", id)?.name || nm(id));
  const list = [...f.byInc.entries()];
  list.sort((a, b) => b[1] - a[1]);
  const max = list[0]?.[1] || 1, total = tab === "income" ? f.income : tab === "invest" ? f.investment : f.expense;
  const open = st.hmOpen || "", open2 = st.hmOpen2 || "";
  const pct = (v: number): string => `<div class="cclbl">${total ? Math.round(v / total * 100) : 0}%</div>`;
  const lvl = (dd: number): string => `padding-left:${14 + dd * 16}px;${dd ? "background:var(--bg);min-height:42px" : ""}`;
  const arrow = (on: boolean): string => ` <span class="cpm">${on ? "▾" : "›"}</span>`;
  let rows: string;
  if (tab === "expense") {
    const T = bankExpenses(d, ym), gmax = T[0]?.[1].total || 1;
    rows = T.map(([gk, g]) => {
      const gOpen = open === gk, cats = [...g.cats.entries()].sort((a, b) => b[1].total - a[1].total);
      return `<div class="row tap" data-hmo="${esc(gk)}" role="button" tabindex="0" aria-expanded="${gOpen}"><div class="main"><div class="t">${esc(g.name)}${arrow(gOpen)}</div><div class="bar"><i style="width:${(g.total / gmax * 100).toFixed(1)}%"></i></div></div><div class="ccamt"><div class="amt">${money(g.total)}</div>${pct(g.total)}</div></div>
      ${gOpen ? cats.map(([ck, c]) => {
        const subs = [...c.subs.entries()].sort((a, b) => b[1] - a[1]), many = subs.length > 1 || (subs.length === 1 && subs[0]![0] !== ck), cOpen = open2 === ck, label = gk === "emi" || gk === "repay" || gk === "budget" ? ck : nm(ck);
        return `<div class="row ${many ? "tap" : ""}" ${many ? `data-hmo2="${esc(ck)}" role="button" tabindex="0" aria-expanded="${cOpen}"` : ""} style="${lvl(1)}"><div class="main"><div class="t" style="font-size:14px">${esc(label)}${many ? arrow(cOpen) : ""}</div></div><div class="amt" style="font-size:13.5px">${money(c.total)}</div></div>
        ${many && cOpen ? subs.map(([sid, sv]) => `<div class="row" style="${lvl(2)}"><div class="main"><div class="s" style="font-size:13px;color:var(--ink)">${esc(subNm(ck, sid))}</div></div><div class="amt" style="font-size:13px">${money(sv)}</div></div>`).join("") : ""}`;
      }).join("") : ""}`;
    }).join("");
  } else if (tab === "invest") {
    const T = bankInvested(d, ym), gmax = Math.max(1, T[0]?.[1].total ?? 0);
    rows = T.map(([type, g]) => {
      const gOpen = open === type;
      return `<div class="row tap" data-hmo="${esc(type)}" role="button" tabindex="0" aria-expanded="${gOpen}"><div class="main"><div class="t">${esc(type)}${arrow(gOpen)}</div><div class="bar"><i style="width:${(Math.max(0, g.total) / gmax * 100).toFixed(1)}%"></i></div></div><div class="ccamt"><div class="amt">${g.total < -50 ? "−" + money(-g.total) : money(g.total)}</div>${g.total < 0 ? '<div class="cclbl">sold</div>' : pct(g.total)}</div></div>
      ${gOpen ? [...g.items.entries()].sort((a, b) => b[1] - a[1]).map(([n, v]) => `<div class="row" style="${lvl(1)}"><div class="main"><div class="t" style="font-size:14px">${esc(n)}</div></div><div class="amt" style="font-size:13.5px">${money(v)}</div></div>`).join("") : ""}
      ${gOpen && type === "Unassigned" ? `<div class="row" style="${lvl(1)}"><div class="main"><div class="s">Set the type on these SIPs (Plan) or investment entries (Transactions).</div></div></div>` : ""}`;
    }).join("");
  } else rows = list.map(([k, v]) => {
    const subs = f.sub.get(k), many = !!subs && (subs.size > 1 || (subs.size === 1 && !subs.has(k)));
    return `<div class="row ${many ? "tap" : ""}" ${many ? `data-hmo="${esc(k)}" role="button" tabindex="0" aria-expanded="${open === k}"` : ""}><div class="main"><div class="t">${esc(nm(k))}${many ? ` <span class="cpm">${open === k ? "▾" : "›"}</span>` : ""}</div><div class="bar"><i style="width:${(v / max * 100).toFixed(1)}%"></i></div></div><div class="ccamt"><div class="amt">${money(v)}</div><div class="cclbl">${total ? Math.round(v / total * 100) : 0}%</div></div></div>
      ${many && open === k ? [...subs!.entries()].sort((a, b) => b[1] - a[1]).map(([id, sv]) => `<div class="row" style="padding-left:30px;min-height:40px;background:var(--bg)"><div class="main"><div class="s" style="font-size:13.5px;color:var(--ink)">${esc(subNm(k, id))}</div></div><div class="amt" style="font-size:13px">${money(sv)}</div></div>`).join("") : ""}`;
  }).join("");
  return `  <div class="seg" role="group" aria-label="Breakdown" style="margin-top:10px">${[["expense", "Expenses"], ["income", "Income"], ["invest", "Investments"]].map(([k, l]) => `<button type="button" data-hmt="${k}" aria-pressed="${tab === k}">${l}</button>`).join("")}</div>
  <div class="list" style="margin-top:8px">${rows || `<div class="empty">No ${tab === "invest" ? "investments" : tab === "income" ? "income" : "expenses"} ${f.kind === "plan" ? "planned" : "recorded"} for ${mLabel(ym)}.</div>`}</div>`;
}
function monthView(d: MoneyData, st: InsState): string {
  const now = ymOf(d.today), ym = st.hm || now, f = bankFigures(d, ym);
  const kind = f.kind === "actual" ? "Actual" : f.kind === "projected" ? "So far + still due" : "Planned";
  const sa = f.setAside > 50 || resvOn(d);
  return `
  <div class="monthbar"><button class="btn sm" type="button" data-hm="-1" aria-label="Previous month">‹</button><div class="m">${mLabel(ym)}<div class="note" style="margin:0;font-weight:400;font-size:12px">${kind}</div></div><button class="btn sm" type="button" data-hm="1" aria-label="Next month">›</button></div>
  <div class="cols wide-left"><div>
  <div class="kp4">
    ${ym > now && f.name && Math.abs(f.start) > 50 ? `<div class="kpw"><div class="k">Left from ${MN[+addM(ym, -1).slice(5) - 1]}</div><div class="v ${f.start < 0 ? "neg" : ""}">${money(f.start)}</div></div>` : ""}
    <div><div class="k">Income</div><div class="v in">${money(f.income)}</div></div>
    <div><div class="k">Expenses</div><div class="v">${money(spentShown(f))}</div></div>
    <div><div class="k">Invested</div><div class="v">${money(f.investment)}</div></div>
    ${sa ? `<div><div class="k">Set aside</div><div class="v">${money(f.setAside)}</div></div>` : ""}
    ${Math.abs(f.other) >= SMALL ? `<div><div class="k">${f.other > 0 ? "Other money out" : "Other money in"}</div><div class="v ${f.other < 0 ? "in" : ""}">${money(Math.abs(f.other))}</div></div>` : ""}
    <div class="kpw"><div class="k">${f.name ? esc(endOn(f.name, ym)) : "In less out"}</div><div class="v ${(f.left ?? 0) < -50 ? "neg" : ""}">${f.left == null ? "Not known" : money(f.left)}</div></div>
  </div>
  ${Math.abs(f.other) >= SMALL ? `<p class="note">Other money: loans taken or given, moves with your other accounts, a salary that came early, and card bills paid in another month.</p>` : ""}
  ${f.outside > 50 ? `<p class="note outinc">Not counted here: ${money(f.outside)} into ${esc(f.outAcc.map((a) => accName(d, a)).join(", "))}. ${f.name ? `Only ${esc(f.name)} counts.` : "Accounts › edit to change."}</p>` : ""}
  <div class="btns" style="margin-top:10px"><button class="btn sm" type="button" data-ym="${ym}">See ${MN[+ym.slice(5) - 1]} transactions ›</button></div>
  ${resvMonthCard(d, ym)}
  </div><div>
${monthSplit(d, st)}
  </div></div>
  ${limitsSection(d, ym)}
  ${dailyHeat(d, ym)}
  ${monthItems(d, ym)}`;
}

/* ---------- year ---------- */
function resvYear(d: MoneyData, y: number): string {
  const H = resvYearRows(d, y);
  if (!H) return `<div class="list" style="margin-top:12px"><div class="empty">Mark an account as the reserve to see this.</div></div>`;
  if (!H.rows.length) return `<div class="list" style="margin-top:12px"><div class="empty">Nothing put aside or paid from the reserve in ${y} yet.</div></div>`;
  const now = ymOf(d.today), { rows: Rw, put: tp, out: to } = H, nb = (v: Paise): string => (Math.abs(v) < 50 ? '<span class="mut">—</span>' : money(v).replace("₹", ""));
  const W = 340, Hh = 120, P = 8, mx = Math.max(1, ...Rw.map((r) => R(r.end))), X = (i: number): number => P + i * (W - 2 * P) / Math.max(1, Rw.length - 1), Y = (v: number): number => Hh - P - (Math.max(0, v) / mx) * (Hh - 2 * P - 14);
  const pts = Rw.map((r, i) => `${X(i).toFixed(1)},${Y(R(r.end)).toFixed(1)}`).join(" ");
  const chart = `<div class="card" style="padding:12px 14px"><div class="kv" style="margin:0 0 6px"><span>Reserve held at month-end${isNew() ? ", now" : ""}</span><b>${money(Rw[Rw.length - 1]!.end)}${isNew() ? "" : " now"}</b></div>
    <svg viewBox="0 0 ${W} ${Hh + 16}" width="100%" role="img" aria-label="Reserve held at each month-end"><line x1="${P}" x2="${W - P}" y1="${Hh - P}" y2="${Hh - P}" stroke="var(--line)"/>
    <polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>
    ${Rw.map((r, i) => `<circle cx="${X(i)}" cy="${Y(R(r.end))}" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/><text x="${X(i)}" y="${Hh + 12}" font-size="10" text-anchor="${i === 0 ? "start" : i === Rw.length - 1 ? "end" : "middle"}" fill="var(--muted)">${MN[+r.m.slice(5) - 1]}</text>`).join("")}
</svg></div>`;
  return `<div style="height:12px"></div>${chart}
  <div class="ywrap" style="margin-top:12px"><table class="ytab ysum"><thead><tr><th>Month</th><th>Put aside ₹</th><th>Paid out ₹</th><th>Holds ₹</th></tr></thead><tbody>
  ${Rw.map((r) => `<tr class="${r.m === now ? "cur" : ""}"><td>${MN[+r.m.slice(5) - 1]}</td><td class="in">${nb(r.put)}</td><td>${nb(r.out)}</td><td>${nb(r.end)}</td></tr>`).join("")}
  <tr class="tot"><td>Total</td><td class="in">${nb(tp)}</td><td>${nb(to)}</td><td>${nb(Rw.length ? Rw[Rw.length - 1]!.end : 0)}</td></tr></tbody></table></div>
  <p class="note">Put aside = transfers into ${esc(H.a.name)} marked for big bills. Paid out = big bills paid with "Paid from the big-bills reserve" ticked. What's still to put aside is in Plan › Cash flow.</p>`;
}
function taxPanel(d: MoneyData, st: InsState): string {
  const fy = st.taxFy || fyOf(d.today), { c80, nps, npsP, npsB, health, hlI, hl } = oldFound(d, fy);
  const homes = d.live<Loan & { taxHome?: boolean; name?: string; lender?: string }>("loans").filter((l) => isEmiLike(kindOf(l)) || kindOf(l) === "hybrid");
  if (isNew()) {
    const P = (name: string, was: string, lim: Paise, parts: [string, Paise][], note: string): DedPart => ({ name, was, lim, parts, note, got: sumBy(parts, ([, x]) => x) });
    return newDeductions({ fy: fyLbl(fy), planned: fy >= fyOf(d.today), loans: homes.map((l) => ({ id: l.id, name: String(l.name ?? ""), who: String(l.lender || KIND_LBL[kindOf(l)]), on: !!l.taxHome })), parts: [
      P("Savings, insurance and home loan", "Section 123, was 80C", 15000000, c80, c80.length ? "" : "Nothing found yet. PPF, ELSS (fund name with ELSS or Tax Saver), EPF (add your monthly share on the EPF holding), life insurance premiums, tuition fees and home loan principal count here."),
      P("Your own NPS", "Section 124, was 80CCD(1B)", 5000000, nps + npsP > 50 ? [["NPS, your own contributions", npsB]] : [], "On top of Section 123's limit."), P("Health insurance", "Section 126, was 80D", 2500000, health > 50 ? [["Health insurance", health]] : [], "₹25,000.00 for yourself, spouse and children (₹50,000.00 if a senior citizen), and up to ₹25,000.00 more for parents. Entries with health insurance or mediclaim in the category or note are counted."),
      P("Home loan interest", "Was section 24(b)", 20000000, hlI > 50 ? [["Interest", hlI]] : [], hl.length ? `From ${hl.map((l) => l.name).join(", ")}.` : "")] });
  }
  const sec = (name: string, old: string, lim: Paise, parts: [string, number][], note: string): string => {
    const v = sumBy(parts, ([, x]) => x), p = Math.min(100, v / lim * 100);
    return `<div class="card taxs" style="margin-top:12px"><div class="tl"><b>${name} <span class="note" style="margin:0;font-weight:600">(was ${old})</span></b><b>${money(Math.min(v, lim))}</b></div>
      <div class="pbar ${v >= lim ? "" : ""}"><i style="width:${p.toFixed(1)}%"></i></div><div class="ts">${v >= lim ? `✓ Full ${money(lim)} used` : `${money(lim - v)} more can be claimed`} · limit ${money(lim)}</div>
      ${parts.length ? `<div class="tparts">${parts.map(([n, x]) => `<div><span>${esc(n)}</span><b>${money(x)}</b></div>`).join("")}</div>` : ""}${note ? `<p class="cnote">${note}</p>` : ""}</div>`;
  };
  const fyNav = `<div class="monthbar"><button class="btn sm" type="button" data-taxfy="-1" aria-label="Previous year">‹</button><div class="m">FY ${fyLbl(fy)}<div class="note" style="margin:0;font-weight:400;font-size:12px">1 Apr ${fy} – 31 Mar ${fy + 1}</div></div><button class="btn sm" type="button" data-taxfy="1" aria-label="Next year">›</button></div>`;
  // back to Tax is the header arrow (and the browser's Back), like every other level (29 Dec 2026)
  return `${fyNav}
  <div class="banner" style="margin-top:12px"><b>Old tax regime only.</b> The new regime (the default) doesn't allow these, except your employer's NPS contribution. From 1 April 2026 the Income-tax Act 2025 renumbers them; the limits are the same. Amounts are found from your entries${fy >= fyOf(d.today) ? " plus SIPs still planned this year" : ""}, so check them before you file.</div>
  ${sec("Section 123", "80C", 15000000, c80, c80.length ? "" : "Nothing found yet. PPF, ELSS (fund name with ELSS or Tax Saver), EPF (add your monthly share on the EPF holding), life insurance premiums, tuition fees and home loan principal count here.")}
  ${sec("Section 124", "80CCD(1B)", 5000000, nps + npsP > 50 ? [["NPS (your own contributions)", npsB]] : [], "Extra ₹50,000 for your own NPS contributions, over the Section 123 limit.")}
  ${sec("Section 126", "80D", 2500000, health > 50 ? [["Health insurance", health]] : [], "₹25,000 for yourself, spouse and children (₹50,000 if a senior citizen), plus up to ₹25,000 more for parents. Entries with health insurance or mediclaim in the category or note are counted.")}
  ${sec("Home loan interest", "Sec 24(b)", 20000000, hlI > 50 ? [["Interest", hlI]] : [], hl.length ? `From ${esc(hl.map((l) => l.name).join(", "))}.` : "")}
  <div class="sh"><h3 aria-level="2">Which loans are home loans?</h3></div>
  <div class="list">${homes.map((l) => `<label class="row" style="cursor:pointer"><div class="main"><div class="t">${esc(l.name)}</div><div class="s">${esc(l.lender || KIND_LBL[kindOf(l)])}</div></div><input type="checkbox" data-taxhome="${esc(l.id)}" ${l.taxHome ? "checked" : ""} aria-label="${esc(l.name)} is a home loan"></label>`).join("") || '<div class="empty">No bank loans.</div>'}</div>
  <p class="note">Tick a loan to count its principal under Section 123 and its interest under home loan interest, for a self-occupied home.</p>`;
}
function vYear(d: MoneyData, st: InsState): string {
  if (st.yearTab === "review") return sunReview(d, st.year || +d.today.slice(0, 4));
  const y = st.year || +d.today.slice(0, 4), tab = !st.yearTab || st.yearTab === "tax" ? "summary" : st.yearTab, now = ymOf(d.today);
  const months = Array.from({ length: 12 }, (_, i) => `${y}-${pad(i + 1)}`), F = months.map((m) => bankFigures(d, m));
  const T = yearTotals(F), SA = T.setAside > 50, bank = F.find((f) => f.name)?.name ?? "";
  const nb = (v: Paise): string => (Math.abs(v) < 0.5 ? '<span class="mut">—</span>' : money(v).replace("₹", ""));
  const kindTag = (f: MonthFigures): string => (f.kind === "actual" ? "" : f.kind === "projected" ? '<span class="ykind">so far + due</span>' : '<span class="ykind">plan</span>');
  const nm = (k: string): string => (k === "none" ? "Uncategorised" : k === "cardopen" ? "Card balances from Money Manager" : k === "repay" ? "Loan repayments" : k === "carry" ? "Last month balance" : catName(d, k));
  const catTable = (key: "byInc" | "byCat", inc: boolean): string => {
    const rows = addUp(F.map((f) => f[key]));
    if (!rows.length) return '<div class="list"><div class="empty">Nothing recorded or planned this year.</div></div>';
    return `<div class="ywrap"><table class="ytab"><thead><tr><th>${inc ? "Income" : "Expense"}</th>${months.map((m, i) => `<th class="${m === now ? "cur" : ""} ${F[i]!.kind === "plan" ? "pl" : ""}">${mShort(m)}</th>`).join("")}<th>Total</th></tr></thead><tbody>
      ${rows.map(([k, tot]) => `<tr><td>${esc(nm(k))}</td>${F.map((f, i) => { const v = f[key].get(k) || 0; return `<td class="${months[i] === now ? "cur" : ""} ${f.kind === "plan" ? "pl" : ""}">${v ? money(v).replace("₹", "") : ""}</td>`; }).join("")}<td><b>${money(tot).replace("₹", "")}</b></td></tr>`).join("")}
      <tr class="tot"><td>Total</td>${F.map((f, i) => `<td class="${months[i] === now ? "cur" : ""}">${money(inc ? f.income : f.expense).replace("₹", "")}</td>`).join("")}<td>${money(inc ? T.income : T.expense).replace("₹", "")}</td></tr>
    </tbody></table></div>`;
  };
  return `
  <div class="monthbar"><button class="btn sm" type="button" data-yr="-1" aria-label="Previous year">‹</button><div class="m">${y}</div><button class="btn sm" type="button" data-yr="1" aria-label="Next year">›</button></div>
  <div class="seg" role="group" aria-label="Year view" style="margin-top:10px">${[["summary", "Summary"], ["expense", "Expenses"], ["income", "Income"], ["reserve", "Reserve"]].map(([k, l]) => `<button type="button" data-ytab="${k}" aria-pressed="${tab === k}">${l}</button>`).join("")}</div>
  ${tab === "reserve" ? resvYear(d, y) : tab === "summary" ? `
  <div class="btns" style="margin-top:12px"><button class="btn sm" type="button" data-ytab="review">Year in review ›</button></div>
  <div class="ywrap" style="margin-top:12px"><table class="ytab ysum ${SA ? "y5" : ""}"><thead><tr><th>Month</th><th>${bank ? `Left in ${esc(bank)}` : "In less out"} ₹</th><th>Income ₹</th><th>Expenses ₹</th><th>Invest ₹</th>${SA ? "<th>Aside ₹</th>" : ""}</tr></thead><tbody>
    ${F.map((f, i) => `<tr class="tap ${months[i] === now ? "cur" : ""} ${f.kind === "plan" ? "pl" : ""}" data-ym="${months[i]}" role="button" tabindex="0"><td>${MN[i]} ${kindTag(f)}</td><td class="left ${(f.left ?? 0) < -50 ? "neg" : ""}"><b>${f.left == null ? "Not known" : nb(f.left)}</b></td><td class="in">${nb(f.income)}</td><td>${nb(spentShown(f))}</td><td>${nb(f.investment)}</td>${SA ? `<td>${nb(f.setAside || 0)}</td>` : ""}</tr>`).join("")}
    <tr class="tot"><td>Total</td><td></td><td class="in">${nb(T.income)}</td><td>${nb(sumBy(F, spentShown))}</td><td>${nb(T.investment)}</td>${SA ? `<td>${nb(T.setAside)}</td>` : ""}</tr>
  </tbody></table></div>
  <p class="note">${bank ? `Left in ${esc(bank)} is its balance on the last day of each month: what was left from the month before, plus what comes into it, less what goes out of it. Only ${esc(bank)} counts.` : "In less out = income − expenses − investments."} ${months[0]! <= now && now <= months[11]! ? `${mLabel(now)} has what's still due; later months are planned.` : ""} ${months[11]! < now && bank ? "An old month whose bank lines are missing says Not known, and loans and moves with your other accounts change what's left too." : ""} Red is a shortage. Card spends count in the month their bill is due. Tap a month to see its entries.</p>`
    : `<div style="height:12px"></div>${catTable(tab === "income" ? "byInc" : "byCat", tab === "income")}
  <p class="note">Main categories; subcategories are added into their main category. Shaded columns are planned, not yet spent.</p>`}`;
}

/* ---------- trends ---------- */
const TRP: [string, string][] = [["month", "This month"], ["last", "Last month"], ["3m", "3 months"], ["ytd", "This year"], ["12m", "12 months"]];
function wherePanel(d: MoneyData, st: InsState): string {
  const p = st.trP || "month", now = ymOf(d.today), drill = st.trD || "";
  const ms = p === "month" ? [now] : p === "last" ? [addM(now, -1)] : p === "3m" ? lastMonths(d, 3, addM(now, -1)) : p === "ytd" ? Array.from({ length: +now.slice(5) }, (_, i) => `${now.slice(0, 4)}-${pad(i + 1)}`) : lastMonths(d, 12, addM(now, -1));
  const { top, total: tot } = whereWent(d, ms, drill, bankFigures);
  const color = (k: string, i: number): string => (k === "__other" ? "var(--vO)" : VC[i]!);
  const name = (k: string): string => (drill ? (k === drill ? `${catLbl(d, drill)} (general)` : catLbl(d, k).replace(/^.*› /, "")) : catLbl(d, k));
  const canDrill = (k: string): boolean => !drill && k !== "__other" && (() => { let n = 0; for (const ym of ms) { const s = bankFigures(d, ym).sub.get(k); if (s && (s.size > 1 || !s.has(k))) n++; } return n > 0; })();
  const items = top.map(([k, v], i) => ({ name: name(k), value: v, color: color(k, i), attrs: canDrill(k) ? `data-trd="${esc(k)}"` : "" }));
  const range = ms.length === 1 ? mLabel(ms[0]!) : `${mShort(ms[0]!)} – ${mShort(ms[ms.length - 1]!)}`;
  const pills = `<div class="chsel"><div class="pills" role="group" aria-label="Period">${TRP.map(([k, l]) => `<button type="button" data-trp="${k}" aria-pressed="${p === k}">${l}</button>`).join("")}</div></div>`;
  // the category open now; back to all of them is the header arrow (29 Dec 2026)
  const back = drill ? `<div class="chsel"><span class="note" style="margin:0"><b>${esc(catLbl(d, drill))}</b></span></div>` : "";
  if (!tot) return chartCard("Where the money went", range, pills + back + `<div class="empty" style="padding:20px 8px">No spending in this period.</div>`);
  const list = `<div class="dlist">${items.map((x) => { const tag = x.attrs ? "button" : "div"; return `<${tag} class="di" ${x.attrs ? `type="button" ${x.attrs}` : ""}><i style="background:${x.color}"></i><span class="dn2">${esc(x.name)}${x.attrs ? " ›" : ""}</span><span class="dp">${(x.value / tot * 100).toFixed(0)}%</span><span class="dv">${fmtMoney(x.value)}</span></${tag}>`; }).join("")}</div>`;
  return chartCard("Where the money went", range, pills + back + `<div class="dwrap">${donutChart({ items, center: [short(Math.round(tot * 100)).replace("₹", ""), drill ? "in this category" : "spent"], aria: `Spending by ${drill ? "subcategory" : "category"}, ${range}` })}${list}</div>`,
    `<p class="cnote">${drill ? "Subcategories of " + esc(catLbl(d, drill)) + "." : "Tap a category to see its subcategories."} ${p === "month" ? "This month includes what's still due." : ""}</p>`);
}
function catTrendPanel(d: MoneyData, st: InsState, M: YM[], F: MonthFigures[]): string {
  const now = ymOf(d.today), opts = addUp(F.map((f) => f.byCat)).filter(([k]) => k !== "cardopen");
  if (!opts.length) return chartCard("Category over time", "", `<div class="empty" style="padding:20px 8px">No spending yet.</div>`);
  const c = opts.some(([k]) => k === st.trC) ? st.trC! : opts[0]![0], vals = F.map((f) => (f.byCat.get(c) || 0) / 100);
  const av = averageDone(d, M, vals);
  const sel = `<div class="chsel"><select id="trCat" aria-label="Category">${opts.map(([k]) => `<option value="${esc(k)}" ${k === c ? "selected" : ""}>${esc(catLbl(d, k))}</option>`).join("")}</select></div>`;
  return chartCard("Category over time", `avg ${fmtMoney(av)}/month`, sel + barChart({ half: true, labels: M.map(mShort), ticks: M.map(mTick), full: M.map(mLabel), series: [{ name: catLbl(d, c), color: "var(--v2)", values: vals }], h: 190, avg: { v: av, label: "avg " + AX(av) }, dim: (i) => M[i] === now,
    attrs: (i) => `data-ymc="${M[i]}|${esc(c)}"`, foot: (i) => `${av > 0.5 ? `${pctS((vals[i]! - av) / av * 100)} vs average · ` : ""}tap to see entries`, aria: `${catLbl(d, c)} spending by month` }),
    `<p class="cnote">Dashed line: average of the full months shown.</p>` + tableHtml(M.map(mLabel), [{ name: catLbl(d, c), values: vals }]));
}
function yoyPanel(d: MoneyData): string {
  const now = ymOf(d.today), y = +now.slice(0, 4), m = +now.slice(5);
  const a = runningSpend(d, y, m, bankFigures), b = runningSpend(d, y - 1, 12, bankFigures);
  if (!b.some((v) => v! > 0.5)) return "";
  const ser = [{ name: String(y), color: "var(--v1)", values: a, width: 2.5 }, { name: String(y - 1), color: "var(--vLast)", values: b }];
  const diff = a[m - 1]! - b[m - 1]!;
  return chartCard("This year vs last year", `${MN[m - 1]}: ${diff >= 0 ? "+" : "−"}${fmtMoney(Math.abs(diff))} vs ${y - 1}`,
    lineChart({ labels: [...MN], ticks: [...MN], full: MN.map((x) => x), series: ser, h: 200, aria: `Running total of spending, ${y} against ${y - 1}`,
      tip: (i) => tipRows([{ n: String(y), c: "var(--v1)", v: a[i] == null ? "—" : fmtMoney(a[i]!) }, { n: String(y - 1), c: "var(--vLast)", v: fmtMoney(b[i] || 0) }], `Spent by end of ${MN[i]}`, a[i] != null && b[i] ? `${pctS((a[i]! - b[i]!) / b[i]! * 100)} vs ${y - 1}` : "") }),
    legendHtml(ser) + `<p class="cnote">Running total of spending from January. ${MN[m - 1]} ${y} includes what's still due.</p>` + tableHtml(MN.map((x) => x), ser));
}
function trendsPanel(d: MoneyData, st: InsState): string {
  const N = st.trN || 12, now = ymOf(d.today), M = lastMonths(d, N), F = M.map((ym) => bankFigures(d, ym));
  const lbl = M.map(mShort), tick = M.map(mTick);
  const inc = F.map((f) => R(incOf(f))), exp = F.map((f) => R(f.expense)), inv = F.map((f) => R(Math.max(0, f.investment)));
  const dimCur = (i: number): boolean => M[i] === now;
  const nSel = `<div class="seg" role="group" aria-label="Range" style="margin-top:12px">${[[6, "6 months"], [12, "12 months"], [24, "24 months"]].map(([v, l]) => `<button type="button" data-trn="${v}" aria-pressed="${N === v}">${l}</button>`).join("")}</div>`;
  const ser = [{ name: "Income", color: "var(--v1)", values: inc }, { name: "Spent", color: "var(--v3)", values: exp }, { name: "Invested", color: "var(--v2)", values: inv }];
  const c1 = chartCard("Money in and out", `avg spend ${fmtMoney(averageDone(d, M, exp))}/month`,
    barChart({ half: true, labels: lbl, ticks: tick, full: M.map(mLabel), series: ser, h: 220, dim: dimCur, aria: `Income, spending and investing for the last ${N} months`, attrs: (i) => `data-ym="${M[i]}"`,
      foot: (i) => `${M[i] === now ? "So far + still due · " : ""}Left over ${fmtMoney(inc[i]! - exp[i]! - inv[i]!)} · tap to see entries` }),
    legendHtml(ser) + `<p class="cnote">${mLabel(now)} includes what's still due this month. Card spends count in the month their bill is due. "Last month balance" isn't counted as income.</p>` + tableHtml(M.map(mLabel), ser));
  const { rate, average: ravg } = savingsRate(d, M, inc, exp);
  const pf = (v: number | null): string => (v == null ? "—" : v.toFixed(1) + "%");
  const c2 = chartCard("Savings rate", ravg != null ? `average ${ravg.toFixed(0)}%` : "",
    lineChart({ half: true, labels: lbl, ticks: tick, full: M.map(mLabel), series: [{ name: "Savings rate", color: "var(--v1)", values: rate }], h: 170, dots: true, fmt: pf, axFmt: (v) => Math.round(v) + "%", aria: "Share of income not spent, by month",
      foot: (i) => (inc[i]! > 0.5 ? `Income ${fmtMoney(inc[i]!)} − spent ${fmtMoney(exp[i]!)}. Investing counts as saving.` : "No income recorded") }),
    `<p class="cnote">Share of income you didn't spend (investments count as saved).</p>` + tableHtml(M.map(mLabel), [{ name: "Savings rate", values: rate }], pf as (v: number) => string));
  return nSel + `<div class="cgrid two">${c1}${c2}</div>` + `<div class="cgrid two">${wherePanel(d, st)}${catTrendPanel(d, st, M, F)}</div>` + `<div class="cgrid">${yoyPanel(d)}</div>`;
}

/** The whole page. */
export function insightsHtml(d: MoneyData, st: InsState): string {
  const t = st.insTab || "month";
  if (isNew() && t !== "tax") {
    const tabs = row2("Insights", "ins", t, [["month", "Month"], ["trends", "Trends"], ["year", "By year"], ["home", "By home"]]);
    if (t === "month") return tabs + newMonth(d, st, { split: monthSplit(d, st), days: dailyHeat(d, st.hm || ymOf(d.today)), reserve: resvMonthCard(d, st.hm || ymOf(d.today)) });
    if (t === "trends") return tabs + newTrends(d, st);
    if (t === "home") return tabs + newHome(d, st);
    if (st.yearTab === "review") return newReview(d, st.year || +d.today.slice(0, 4));
    if (!["expense", "income", "reserve", "table"].includes(st.yearTab ?? "")) return tabs + newYear(d, st);
    return `<div class="o-pg"><div class="o-old">${dress(vYear(d, st.yearTab === "table" ? { ...st, yearTab: "summary" } : st))}</div></div>`;
  }
  if (isNew()) return st.taxDed ? taxPanel(d, st) : taxHub(d);
  const seg = `<div class="seg" role="group" aria-label="Insights" style="margin-top:4px">${[["month", "Month"], ["trends", "Trends"], ["year", "Year"], ["tax", "Tax"], ["home", esc(homeTag(d))]].map(([k, l]) => `<button type="button" data-ins="${k}" aria-pressed="${t === k}">${l}</button>`).join("")}</div>`;
  // Advisor lives here since the revamp (owner, 10 Dec 2026); it was a tab of its own
  return (aiOn() ? advButton(d) : "") + seg + (t === "year" ? vYear(d, st) : t === "tax" ? (st.taxDed ? taxPanel(d, st) : taxHub(d)) : t === "home" ? homePanel(d, st) : t === "trends" ? trendsPanel(d, st) : monthView(d, st));
}

export const insightsPage: Page = {
  html(d, h) {
    const S = h.state() as unknown as InsState;
    if (S.insTab === "forecast") { S.insTab = "month"; S.planTab = "cashflow"; queueMicrotask(() => h.go("plan")); }
    return insightsHtml(d, S);
  },
  act(el, h, redraw) {
    const S = h.state() as unknown as InsState, x = el.dataset, now = ymOf(h.data().today);
    if (x.ins !== undefined) { if (x.ins === "forecast") { S.planTab = "cashflow"; return h.go("plan"); } S.insTab = x.ins; S.taxDed = false; return redraw(); }
    if (x.taxded !== undefined) { S.taxDed = x.taxded === "1"; return redraw(); }
    if (x.tact === "other") { otherForm(fyOf(h.data().today)); return; }
    if (x.taxgo !== undefined) { S.gainUp = "insights"; return h.go(x.taxgo); }   // its back arrow returns here
    if (x.hyr !== undefined) { S.homeYr = String(x.hyr); return redraw(); }
    if (x.hm !== undefined) { S.hm = addM(S.hm || now, +x.hm); S.hmOpen = ""; return redraw(); }
    if (x.hmt !== undefined) { S.hmTab = x.hmt; S.hmOpen = ""; S.hmOpen2 = ""; return redraw(); }
    if (x.hmo !== undefined) { S.hmOpen = S.hmOpen === x.hmo ? "" : x.hmo; S.hmOpen2 = ""; return redraw(); }
    if (x.hmo2 !== undefined) { S.hmOpen2 = S.hmOpen2 === x.hmo2 ? "" : x.hmo2; return redraw(); }
    if (x.yr !== undefined) { S.year = (S.year || +h.data().today.slice(0, 4)) + +x.yr; return redraw(); }
    if (x.ypdf !== undefined) { void reviewPdf(h.data(), +x.ypdf); return; }
    if (x.yall !== undefined) { const s = S as unknown as { f: TxFilter; txLimit?: number }; s.f = { ...blankFilter("expense"), period: "custom", from: `${x.yall}-01-01`, to: `${x.yall}-12-31` }; s.txLimit = 0; return h.go("activity"); }
    if (x.ytab !== undefined) { S.yearTab = x.ytab; if (x.ytab === "review" && !S.year && now.endsWith("-01")) S.year = +now.slice(0, 4) - 1;   // in January, the year that has just ended
      return redraw(); }
    if (x.taxfy !== undefined) { S.taxFy = (S.taxFy || fyOf(h.data().today)) + +x.taxfy; return redraw(); }
    if (x.trn !== undefined) { S.trN = +x.trn; return redraw(); }
    if (x.trp !== undefined) { S.trP = x.trp; S.trD = ""; return redraw(); }
    // a category's month, and a month of the home: their entries (these taps were lost when the pages were rebuilt; 31 Dec 2026)
    if (x.ymc !== undefined) { const [ym, c] = x.ymc.split("|") as [YM, string], s = S as unknown as { month: YM; f: TxFilter }; s.month = ym; s.f = { ...blankFilter("expense"), cat: h.data().byId("categories", c) ? c : "" }; return h.go("activity"); }
    if (x.homem !== undefined) { const s = S as unknown as { month: YM; f: TxFilter }; s.month = x.homem as YM; s.f = { ...blankFilter(), tag: homeTag(h.data()) }; return h.go("activity"); }
    if (x.trd !== undefined) { S.trD = x.trd; return redraw(); }
    if (x.tx !== undefined) { const t = h.data().byId<Tx>("txns", x.tx); if (t && ["expense", "income", "transfer", "investment"].includes(String(t.type))) return txnForm({ ...t }); }
    return false;
  },
  change(t, h, redraw) {
    const S = h.state() as unknown as InsState;
    if (t.id === "trCat") { S.trC = t.value; return redraw(); }
    if (t.dataset?.taxhome) {
      // the stored record, not the screen's (a hidden loan's name is masked there, 21 Dec 2026)
      const l = (ctx.store?.get("loans", t.dataset.taxhome) as Rec | undefined) ?? h.data().byId("loans", t.dataset.taxhome);
      if (l) { const o: Rec & { taxHome?: boolean } = { ...l, updatedAt: Date.now() }; if (t.checked) o.taxHome = true; else delete o.taxHome; E().write([{ c: "loans", r: o }]); }
    }
  },
};
void rateTxt;
