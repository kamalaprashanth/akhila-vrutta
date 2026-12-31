/**
 * A loan's page, as in KP Money Planner: where it stands, its actions, then Overview (balance chart and the
 * part-payment calculator, missed EMIs, rate changes, planned repayments), Schedule and History.
 */
import { paidByLoan } from "../calc/spend.ts";
import { sumBy } from "../calc/lists.ts";
import { moneyExtras } from "./extras.ts";
import { esc } from "../../../core/dom.ts";
import { addM, dLabel, mLabel, mShort, ymOf, type YM } from "../calc/dates.ts";
import { num, type Loan, type MoneyData, type Paise, type Rec, type Txn } from "../calc/data.ts";
import { bankOf, isEmiLike, kindOf, loanSum, loanTx, pmt, schedule, type LoanSum, type ScheduleRow } from "../calc/loans.ts";
import { accName, catName, famPlan, fmtD, paidMap, rateTxt } from "../calc/plan.ts";
import { pcOf } from "../calc/properties.ts";
import { blankFilter, money, txLine } from "./txlist.ts";
import { KIND_LBL } from "./accounts.ts";
import { planPage } from "./plan.ts";
import { chartCard, legendHtml, lineChart, mTicks, tipRows, type Series } from "./charts.ts";
import { field } from "../ui/kit.ts";
import type { Page } from "./pages.ts";
import { isNew } from "../../../core/look.ts";
import { newLoan } from "../../../orbit/loan.ts";

/** The calculator's inputs, kept in rupees as typed (shared with the planner's page state). */
export interface LoanSim { id?: string; amt: number | ""; ym: YM; extra: number | ""; mode: string }
export interface LoanState { loanId?: string; loanTab?: string; lsim?: LoanSim | null; selOn?: boolean; sel?: Set<string> }
type L = Loan & { name?: string; lender?: string; categoryId?: string; fee?: Paise; gstRate?: number; principal?: Paise; plans?: { id: string; freq?: string; start: YM; end?: YM; amount?: Paise; accountId?: string }[] };
type LTx = Txn & { act?: string; part?: string; ym?: YM; covers?: string[]; mode?: string; note?: string; hist?: boolean; updatedAt?: number; cemi?: string; fromLoan?: string; categoryId?: string };

interface SimOut { from: YM; rows: { ym: YM; bal: number; emi: number; e: number; int: number; prin: number }[]; int: number; saved: number; months: number; end: YM; newEmi: number | null; oldEmi: number; extra: number; baseEnd: YM; keepEnd: boolean }
function simLoan(d: MoneyData, l: Loan, sim: LoanSim | null): SimOut | null {
  const s = schedule(d, l); if (!s || !sim || !(+sim.amt > 0 || +sim.extra > 0)) return null;
  const now = ymOf(d.today), from = sim.ym && sim.ym > now ? sim.ym : addM(now, 1), base = s.rows.filter((r) => r.ym >= from); if (!base.length) return null;
  const r0 = base[0]!, r = r0.rate / 1200;
  let bal = Math.max(0, r0.open - (+sim.amt || 0) * 100), ym = from, int = 0;
  // keep the end date (owner, 12 Dec 2026): the EMI is worked out again every month for the months left to the
  // planned end, so a monthly extra lowers it month by month (it used to be ignored without a one-time payment)
  const left = base.length, keepEnd = sim.mode === "emi", extra = (+sim.extra || 0) * 100, rows: SimOut["rows"] = [];
  for (let i = 0; i < 720 && bal > 50; i++) {
    const emi = keepEnd ? pmt(bal, r, Math.max(1, left - i)) : r0.emi, it = bal * r, pay = Math.min(emi + extra, bal + it);
    bal = Math.max(0, bal - (pay - it)); int += it; rows.push({ ym, bal, emi: pay, e: Math.min(emi, pay), int: it, prin: pay - it }); ym = addM(ym, 1);
  }
  const baseInt = sumBy(base, (x) => x.int);
  return { from, rows, int, saved: baseInt - int, months: base.length - rows.length, end: rows.length ? rows[rows.length - 1]!.ym : from, newEmi: keepEnd ? rows[0]?.e ?? r0.emi : null, oldEmi: r0.emi, extra, baseEnd: base[base.length - 1]!.ym, keepEnd };
}

/** "7 yrs 2 mo", "5 mo". */
const sooner = (m: number): string => { const y = Math.floor(m / 12), r = m % 12; return [y ? `${String(y)} yr${y > 1 ? "s" : ""}` : "", r ? `${String(r)} mo` : ""].filter(Boolean).join(" ") || "0 mo"; };
function loanCharts(d: MoneyData, l: L, x: LoanSum, S: LoanState): { chart: string; form: string } {
  const s = x.s; if (!s || !s.rows.length) return { chart: "", form: "" };
  const now = ymOf(d.today), sim = S.lsim && S.lsim.id === l.id ? S.lsim : null, R = simLoan(d, l, sim);
  const rows = s.rows, M = rows.map((r) => r.ym), base = rows.map((r) => r.bal);
  const ser: (Series & { width?: number; paise: (number | null)[] })[] = [{ name: "As planned", color: "var(--v2)", values: base.map((v) => v / 100), paise: base }];
  if (R) { const m = new Map(R.rows.map((q) => [q.ym, q.bal])); const p = M.map((ym) => (ym < R.from ? null : m.has(ym) ? m.get(ym)! : 0)); ser.push({ name: "With part payment", color: "var(--v1)", values: p.map((v) => (v == null ? null : v / 100)), paise: p, dash: false, width: 2.5 }); ser[0]!.dash = true; }
  const mi = M.indexOf(now);
  const chart = chartCard("Outstanding over time", x.end ? `clears ${mShort(R ? R.end : x.end)}` : "", lineChart({
    labels: M.map(mShort), ticks: mTicks(M), full: M.map(mLabel), series: ser, area: R ? 1 : 0, h: 200, mark: mi >= 0 ? mi : null, aria: `${l.name} outstanding balance by month`,
    tip: (i) => tipRows(ser.filter((z) => z.paise[i] != null).map((z) => ({ n: z.name, c: ser.length > 1 ? z.color : "", v: money(z.paise[i]!) })), mLabel(M[i]!), `EMI ${money(rows[i]!.emi)} · interest ${money(rows[i]!.int)}`),
  }), legendHtml(ser));
  if (kindOf(l) === "cardemi" || l.closedOn) return { chart, form: "" };
  const v: LoanSim = sim || { amt: "", ym: addM(now, 1), mode: "tenure", extra: "" };
  // aligned and honest (approved mockup, 12 Dec 2026): short labels, boxes level; the choice is about the one-time
  // payment; a monthly extra always ends it sooner, and the results say when, with each month in a table
  const form = `<div class="card" style="margin-top:12px"><div style="font-weight:700">What if I pay extra?</div>
    <div class="grid2 alend" style="margin-top:10px">${field(["spAmt", "One-time payment (₹)", "number", { value: v.amt, step: "1000", ph: "e.g. 200000" }])}${field(["spYm", "In", "month", { value: v.ym }])}</div>
    ${field(["spEx", "Extra every month (₹, optional)", "number", { value: v.extra, step: "500", ph: "e.g. 5000" }])}
    <div class="note" style="margin:10px 0 4px">After the one-time payment</div>
    <div class="seg" role="group" aria-label="After the one-time payment" id="spMode">${[["tenure", "Keep EMI, end sooner"], ["emi", "Keep end date, lower EMI"]].map(([k, t]) => `<button type="button" data-spm="${k}" aria-pressed="${v.mode === k}">${t}</button>`).join("")}</div>
    <div class="btns" style="margin-top:12px"><button class="btn pri sm" type="button" id="spGo">Work it out</button>${sim ? '<button class="btn sm" type="button" id="spClr">Clear</button>' : ""}</div>
    ${R ? `<div class="simout"><div><div class="k">Interest saved</div><div class="v in">${money(R.saved)}</div></div><div><div class="k">Ends</div><div class="v">${mShort(R.end)}${R.months > 0 ? ` <span class="cclbl">${sooner(R.months)} sooner</span>` : ""}</div></div>
      <div><div class="k">${R.keepEnd && R.extra ? "EMI, first month" : "Each month"}</div><div class="v">${money(R.newEmi ?? R.oldEmi)}${R.extra ? ` + ${money(R.extra)}` : ""}</div>${R.newEmi ? `<div class="cclbl">EMI was ${money(R.oldEmi)}</div>` : ""}</div><div><div class="k">Interest still to pay</div><div class="v">${money(R.int)}</div></div></div>
      ${R.keepEnd && R.extra && R.rows.length > 12 ? `<p class="note">The EMI is worked out again each month to keep ${mShort(R.baseEnd)} as the end: ${money(R.rows[0]!.e)} now, ${money(R.rows[11]!.e)} in ${mShort(R.rows[11]!.ym)}. With the ${money(R.extra)} extra on top it still clears ${sooner(R.months)} sooner. Banks often recalculate only when you ask, after a part payment.</p>`
        : R.keepEnd && R.extra ? `<p class="note">The EMI is worked out again each month to keep ${mShort(R.baseEnd)} as the end; with the ${money(R.extra)} extra on top it clears ${sooner(R.months)} sooner.</p>` : ""}
      <details class="fm" style="margin-top:10px"><summary><span class="mn">Month by month</span><span class="sub" style="text-align:right">${R.rows.length} months</span></summary>
      <div class="list" style="overflow-x:auto"><table class="sched"><thead><tr><th>Month</th>${R.extra ? "<th>EMI</th>" : ""}<th>Paid</th><th>Interest</th><th>Principal</th><th>Balance</th></tr></thead><tbody>${R.rows.map((q, i) => `<tr><td>${mShort(q.ym)}</td>${R.extra ? `<td>${money(q.e)}</td>` : ""}<td>${money(q.emi + (i === 0 ? (+v.amt || 0) * 100 : 0))}${i === 0 && +v.amt > 0 ? '<div class="cclbl">with the one-time</div>' : ""}</td><td>${money(q.int)}</td><td>${money(q.prin)}</td><td>${money(q.bal)}</td></tr>`).join("")}</tbody></table></div></details>
      <p class="cnote">Assumes today's rate of ${rateTxt(rows.find((r) => r.ym >= R.from)?.rate || 0)}% stays the same. Your bank may charge a fee or ask you to choose how the payment is applied. To record a real one, use Part payment. A guide to check, not financial advice.</p>` : ""}</div>`;
  return { chart, form };
}

function loanSpends(d: MoneyData, l: L): string {
  const { rows: sp, total: used } = paidByLoan(d, l.id);
  if (!sp.length) return "";
  const x = loanSum(d, l), b = bankOf(l), borrowed = (x.own.borrowed || 0) + (b && kindOf(l) === "hybrid" ? num(b.principal) : isEmiLike(kindOf(l)) ? num(l.principal) : 0);
  const pi = new Map(d.live<Rec & { txnId?: string; prop?: string; cat?: string }>("propItems").filter((i) => i.txnId).map((i) => [i.txnId!, i]));
  return `<h2>Where the money went<span class="sp"></span><span class="chip mute">${sp.length}</span></h2>
  <div class="list">${sp.map(([t, f]) => { const it = pi.get(t.id), pr = it && it.prop ? d.byId<Rec & { name?: string }>("props", it.prop) : undefined;
    const lt = t as LTx;
    return `<div class="row tap" data-tx="${esc(t.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(pr ? `${pr.name} · ${pcOf(d, it!.cat).name}` : (lt.note || catName(d, lt.categoryId)))}</div><div class="s">${fmtD(d, t.date!)} · ${esc(lt.fromLoan ? "paid straight from the loan" : accName(d, t.accountId))}${f.amt < num(t.amount) - 50 ? ` · ${money(f.amt)} of ${money(num(t.amount))}` : ""}</div></div><div class="amt">${money(f.amt)}</div></div>`; }).join("")}</div>
  <p class="note">${borrowed > 0 ? `${money(used)} of the ${money(borrowed)} borrowed is accounted for${used >= borrowed - 50 ? " (all of it)" : `; ${money(borrowed - used)} isn't linked to a spend yet`}.` : `${money(used)} spent with this loan's money.`}</p>`;
}

/* A loan's history (approved mockup, 12 Dec 2026): everything that happened to it, newest first, as a waterfall:
   EMIs paid (from their transactions), part payments, borrowing and repaying, rate changes, statement matches, and
   when it started. Was only part payments for a bank loan ("EMIs you mark as paid appear under Transactions"). */
interface HEv { date: string; when: string; html: string; amt: string; tx?: string; first?: boolean; inn?: boolean }
function loanHistory(d: MoneyData, l: L, k: string, hist: LTx[], hpart: (t: LTx) => { lbl: string; sub: string; amt: string; inn: boolean }): string {
  const ev: HEv[] = [], b = bankOf(l) as (ReturnType<typeof bankOf> & { rate?: number; start?: YM; principal?: Paise; tenure?: number; rates?: { id: string; rate: number; ym: YM; mode?: string }[]; syncs?: { date: string; bal: number; was?: number }[] }) | null, s = schedule(d, l);
  const day = (x: string): string => dLabel(x);
  // EMIs paid, from the transactions marked for this loan's months
  for (const t of d.live<LTx & { link?: string }>("txns")) {
    if (typeof t.link !== "string" || !t.link.startsWith(`l:${l.id}|`)) continue;
    const ym = t.link.split("|")[1] as YM, r = s?.rows.find((z) => z.ym === ym);
    ev.push({ date: t.date!, when: day(t.date!), tx: t.id, amt: `−${money(num(t.amount))}`,
      html: `<b>${mLabel(ym)} EMI paid</b><div class="s">${t.accountId ? `from ${esc(accName(d, t.accountId))}` : "No account"}${r ? ` · principal ${money(r.prin)} · interest ${money(r.int)}` : ""}</div>` });
  }
  // part payments, borrowing, repaying, missed EMIs: as before, one line each
  for (const t of hist) { const h = hpart(t); ev.push({ date: t.date ?? "", when: t.date ? day(t.date) : "", tx: t.id, amt: h.amt, inn: h.inn, html: `<b>${h.lbl}</b><div class="s">${h.sub}${t.note ? ` · ${esc(t.note)}` : ""}</div>` }); }
  if (b) {
    let prev = num(b.rate);
    for (const r of [...(b.rates ?? [])].sort((p, q) => p.ym.localeCompare(q.ym))) {
      ev.push({ date: `${r.ym}-01`, when: mShort(r.ym), amt: "", html: `<b>Rate changed</b><div class="s"><s>${rateTxt(prev)}%</s> → ${rateTxt(r.rate)}% · ${r.mode === "emi" ? "kept the end date, EMI changed" : "kept the EMI, end date moved"}</div>` });
      prev = r.rate;
    }
    for (const y of b.syncs ?? []) ev.push({ date: y.date, when: day(y.date), amt: "", html: `<b>Matched bank statement</b><div class="s">${y.was != null ? `<s>${money(y.was)}</s> → ` : "balance "}${money(y.bal)}</div>` });
    if (b.start && isEmiLike(k)) ev.push({ date: `${b.start}-00`, when: mShort(b.start), amt: "", first: true, html: `<b>Loan started</b><div class="s">${money(num(b.principal))} · ${rateTxt(num(b.rate))}%${b.tenure ? ` · ${String(b.tenure)} months` : ""}</div>` });
  }
  ev.sort((p, q) => q.date.localeCompare(p.date));
  const empty = k === "emi" ? "Nothing yet: EMIs you record as paid, part payments and rate changes show here." : "No entries yet. Add each borrowing and repayment with its date.";
  return `<h2>History<span class="sp"></span>${ev.length ? `<span class="chip mute">${ev.length}</span>` : ""}</h2>
  ${ev.length ? `<div class="card lnhist">${ev.map((e, i) => `<div class="lnd">${e.when}</div><div class="lnrail${i === ev.length - 1 ? " last" : ""}"><i class="${e.first ? "f" : ""}"></i></div><div class="lnev${e.tx ? " tap" : ""}"${e.tx ? ` data-tx="${esc(e.tx)}" role="button" tabindex="0"` : ""}>${e.html}</div><div class="lna${e.inn ? " in" : ""}">${e.amt}</div>`).join("")}</div>` : `<div class="list"><div class="empty">${empty}</div></div>`}`;
}

/** What was worked out for paying this loan extra, if anything. */
const R0 = (S: LoanState, l: L): string => (S.lsim && S.lsim.id === l.id ? "on" : "");
export function loanHtml(d: MoneyData, S: LoanState): string | null {
  const l = S.loanId ? d.byId<L>("loans", S.loanId) : undefined;
  if (!l || l.deleted) return null;
  const x = loanSum(d, l), now = ymOf(d.today), k = x.k, s = x.s, b = x.b;
  // the pine card at the top (approved mockup, 23 Dec 2026): what's left, then the rest as lines
  const tile = (t: string, v: string): [string, string] => [t, v];
  // full amounts (owner, 12 Dec 2026): were shortened (₹10.33L)
  const tiles = isEmiLike(k) ? [tile("Outstanding", money(x.bank)), tile(k === "cardemi" ? "EMI (before GST)" : "EMI", s ? money(x.emiNow) : "—"), tile("Ends", x.end ? mShort(x.end) : "—")]
    : k === "family" ? [tile("You owe", money(x.own.out)), tile("Borrowed", money(x.own.borrowed)), tile("Repaid", money(x.own.repaid))]
    : [tile("Total owed", money(x.out)), tile("Bank part", money(x.bank)), tile("Own money part", money(x.own.out)), ...(x.missed > 50 ? [tile("Missed EMIs owed", money(x.missed))] : [])];
  const act = (a: string, t: string, pri?: 1): string => `<button class="btn sm ${pri ? "pri" : ""}" type="button" data-la="${a}">${t}</button>`;
  const acts = (l.closedOn ? [act("reopen", "Reopen loan", 1)] : k === "cardemi" ? [act("close", "Foreclosed / closed")] : k === "emi" ? [act("prepay", "Part payment", 1), s ? act("rate", "Rate change") : "", s ? act("sync", "Match bank statement") : "", act("close", "Mark as closed")]
    : k === "family" ? [act("borrow", "Borrowed", 1), act("repay", "Repaid", 1), act("plan", "Plan repayment"), act("close", "Mark as closed")]
    : [act("borrow", "Borrowed", 1), act("repay", "Repaid", 1), act("prepay", "Part payment"), act("rate", "Rate change"), s ? act("sync", "Match bank statement") : "", act("plan", "Plan repayment"), act("close", "Mark as closed")]).concat(act("edit", "Edit"));
  const tbl = (rows: ScheduleRow[]): string => `<div class="list" style="overflow-x:auto"><table class="sched"><thead><tr><th>Month</th><th>EMI</th><th>Principal</th><th>Interest</th><th>Balance</th></tr></thead><tbody>${rows.map((r) => `<tr class="${r.ym === now ? "cur" : ""}"><td>${mShort(r.ym)}</td><td>${money(r.emi)}</td><td>${money(r.prin)}</td><td>${money(r.int)}</td><td>${money(r.bal)}</td></tr>`).join("")}</tbody></table></div>`;
  const hist = ((k === "cardemi" ? d.live<LTx>("txns").filter((t) => t.cemi === l.id) : loanTx(d, l.id)) as LTx[]).sort((p, q) => (q.date ?? "").localeCompare(p.date ?? "") || (num(q.updatedAt) - num(p.updatedAt)));
  const hpart = (t: LTx): { lbl: string; sub: string; amt: string; inn: boolean } => {
    const lbl = t.act === "borrow" ? (t.part === "bank" ? "Borrowed · bank-loan money" : (k === "hybrid" ? "Borrowed · their own money" : "Borrowed")) : t.act === "repay" ? "Repaid" : t.act === "missed" ? `Missed EMI · ${mShort(t.ym ?? "")}` : t.act === "catchup" ? `Paid missed EMI${(t.covers || []).length > 1 ? "s" : ""}` : `Part payment · ${t.mode === "emi" ? "reduced EMI" : t.mode === "tenure" ? "reduced tenure" : "principal"}`;
    const sub = t.act === "missed" ? `${esc(l.lender || "Relative")} paid the bank · you owe it to them` : `${new Date(t.date + "T00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · ${t.accountId ? esc(accName(d, t.accountId)) : "No account"}${t.hist ? " · already in balances" : ""}`;
    const inn = t.act === "borrow" || t.act === "missed";
    return { lbl, sub: t.act === "missed" ? sub : `${t.accountId ? esc(accName(d, t.accountId)) : "No account"}${t.hist ? " · already in balances" : ""}`, amt: `${inn ? "+" : "−"}${money(num(t.amount))}`, inn };
  };
  const mi = x.mi, paidM = paidMap(d);
  const unmarked = (k === "hybrid" && s) ? s.rows.filter((r) => r.ym <= now && !paidM.has(`l:${l.id}|${r.ym}`)) : [];
  const lender = l.lender || "Relative", missedN = mi.list.filter((m) => !m.by).length;
  // Bank EMIs (approved 10 Dec 2026): one list, newest first, each month recorded as paid by you, paid by the
  // lender (owed to them, or paid back), or not recorded yet; was two lists, "EMIs to mark" and "Missed EMIs"
  const byM = new Map(mi.list.map((m) => [m.ym, m] as const));
  const months = (k === "hybrid" && s) ? s.rows.filter((r) => r.ym <= now).slice().reverse() : [];
  const shown = months.slice(0, 6);
  const emiRow = (r: ScheduleRow): string => {
    const key = `l:${l.id}|${r.ym}`, m = byM.get(r.ym), p = paidM.get(key);
    if (m) return `<div class="row tap" data-tx="${esc(m.t.id)}" role="button" tabindex="0"><div class="main"><div class="t">${mLabel(r.ym)} EMI ${m.by ? '<span class="chip good">Paid back</span>' : `<span class="chip bad">You owe ${esc(lender)}</span>`}</div><div class="s">Paid by ${esc(lender)}${m.by ? ` · you repaid ${dLabel(m.by.date!)} ${m.by.date!.slice(0, 4)}` : ""}</div></div><div class="amt">${money(m.amount)}</div></div>`;
    if (p) return `<div class="row tap" data-undo="${esc(key)}" role="button" tabindex="0" aria-label="${mLabel(r.ym)} EMI paid by you. Tap to undo or change"><div class="main"><div class="t">${mLabel(r.ym)} EMI</div><div class="s"><span class="ccgood">Paid by me</span>${p.date ? ` · ${dLabel(p.date)}` : ""}</div></div><div class="amt">${money(r.emi)}</div></div>`;
    return `<div class="row emirow"><div class="main"><div class="t">${mLabel(r.ym)} EMI</div><div class="s"><span class="ccwarn">Not recorded yet</span>${r.ym === now ? " · this month" : ""}</div></div><div class="amt">${money(r.emi)}</div>
      <span class="btns emibtns"><button class="btn sm pri" type="button" data-pay="${esc(key)}">Paid by me</button><button class="btn sm" type="button" data-miss="${esc(key)}">Paid by ${esc(lender)}</button></span></div>`;
  };
  const missedSec = k === "hybrid" ? `
  <h2>Bank EMIs<span class="sp"></span>${unmarked.length ? `<span class="chip ${unmarked.some((r) => r.ym < now) ? "bad" : "mute"}">${unmarked.length} to record</span>` : ""}${mi.owed > 50 ? `<button class="btn sm pri" type="button" data-la="catchup">Pay ${esc(lender)} back</button>` : ""}</h2>
  <div class="list">${shown.length ? shown.map(emiRow).join("") : '<div class="empty">No EMIs due yet.</div>'}</div>
  ${months.length > 6 ? `<p class="note">The last 6 months. Older ones are in History.${unmarked.some((r) => !shown.includes(r)) ? ` ${unmarked.filter((r) => !shown.includes(r)).length} older not recorded yet, from ${mShort(unmarked[0]!.ym)}.` : ""}</p>` : ""}
  ${mi.owed > 50 ? `<p class="note">You owe ${esc(lender)} ${money(mi.owed)} for ${missedN} EMI${missedN > 1 ? "s" : ""} they paid, interest-free.</p>` : ""}` : "";
  const rates = (b && (b as { rates?: { id: string; rate: number; ym: YM; mode?: string }[] }).rates) || [];
  const fp = famPlan(d, l).filter((p) => p.ym >= now), unpaidPlan = fp.filter((p) => !paidM.has(p.key)), planSum = sumBy(unpaidPlan, (p) => p.amount);
  const upcoming = s ? s.rows.filter((r) => r.ym >= now).slice(0, 6) : [];
  const LT: [string, string][] = [["overview", "Overview"], ...(s ? [["schedule", "Schedule"] as [string, string]] : []), ["history", "History"]];
  const lt = LT.some(([v]) => v === S.loanTab) ? S.loanTab : "overview";
  const bb = b as (typeof b & { lender?: string; principal?: Paise; rate?: number; start?: YM }) | null;
  const stx = { f: blankFilter(), month: now, selOn: S.selOn, sel: S.sel };
  const charts = s && (isNew() || lt === "overview") ? loanCharts(d, l, x, S) : { chart: "", form: "" };
  const history = (): string => (k === "cardemi" ? `<h2>History<span class="sp"></span>${hist.length ? `<span class="chip mute">${hist.length}</span>` : ""}</h2>
  <div class="list">${hist.length ? hist.map((t) => txLine(d, t as never, stx)).join("") : '<div class="empty">EMIs are added to the card on each statement date and appear here once posted.</div>'}</div>` : loanHistory(d, l, k, hist, hpart)) + loanSpends(d, l);
  if (isNew()) return newLoan(d, l, { x, kind: KIND_LBL[k]!, about: [l.lender, k === "hybrid" && bb!.lender ? `bank loan with ${bb!.lender}` : "", k === "cardemi" ? `counts under ${catName(d, l.categoryId)}, GST ${rateTxt(l.gstRate ?? 18)}% on interest${num(l.fee) ? `, fee ${money(num(l.fee))} and GST` : ""}` : "", isEmiLike(k) ? "" : "their own money has no interest"].filter(Boolean).join(", "),
    form: charts.form && (R0(S, l) ? charts.chart : "") + charts.form, simOn: !!R0(S, l), missed: missedSec, toRecord: unmarked.length, schedule: s ? tbl(s.rows) : "", history: history(), extra: moneyExtras.loanBlock(l.id),
    planSays: unpaidPlan.length ? `${money(planSum)} planned from ${mShort(unpaidPlan[0]!.ym)}${planSum + 50 >= x.own.out ? `, cleared by ${mShort(unpaidPlan[unpaidPlan.length - 1]!.ym)}` : `. ${money(x.own.out - planSum)} is still without a plan`}.` : "" });
  return `
  <div class="inkind"><span class="chip">${KIND_LBL[k]}</span></div>
  <p class="note">${esc(l.lender || "")}${k === "hybrid" && bb!.lender ? ` · bank loan with ${esc(bb!.lender)}` : ""}${k === "cardemi" ? ` · purchase category ${esc(catName(d, l.categoryId))}${num(l.fee) ? ` · processing fee ${money(num(l.fee))} + GST` : ""} · GST ${rateTxt(l.gstRate ?? 18)}% on interest` : ""}${!isEmiLike(k) ? `${l.lender ? " · " : ""}Their own money is interest-free` : ""}</p>
  <div class="hero lnhero"><div class="lbl">${tiles[0]![0]}</div><div class="big">${tiles[0]![1]}</div>${tiles.slice(1).map(([t, v]) => `<div class="lnr"><span>${t}</span><b>${v}</b></div>`).join("")}</div>
  ${bb && s ? `<div class="card" style="margin-top:8px"><div class="s" style="font-size:13.5px">${k === "hybrid" ? `Bank part: EMI ${money(x.emiNow)} · ends ${mShort(x.end ?? "")} · ` : ""}Rate ${rateTxt(x.rateNow)}%${rates.length ? " (floating)" : ""}</div>
    <div class="note" style="margin:4px 0 0">Interest paid so far ${money(x.paidInt)} · still to pay ${money(x.totalInt - x.paidInt)} · total ${money(x.totalInt)}</div>
    <div class="bar"><i style="width:${(num(bb.principal) ? Math.min(100, (1 - x.bank / num(bb.principal)) * 100) : 0).toFixed(1)}%"></i></div></div>` : ""}
  <div class="btns" style="margin-top:12px">${acts.join("")}</div>
  <div class="seg" role="group" aria-label="Loan sections" style="margin-top:16px">${LT.map(([v, lb]) => `<button type="button" data-lt="${v}" aria-pressed="${lt === v}">${lb}</button>`).join("")}</div>
  ${charts.chart}${charts.form}
  ${lt === "overview" ? `${missedSec}` : ""}
  ${lt === "schedule" && upcoming.length ? `<h2>Upcoming EMIs</h2>${tbl(upcoming)}
    <details class="fm" style="margin-top:8px"><summary><span class="mn">Full schedule</span><span class="sub" style="text-align:right">${s!.rows.length} EMIs</span></summary>${tbl(s!.rows)}</details>` : ""}
  ${lt === "overview" && bb && s && k !== "cardemi" ? `<h2>Rate changes</h2><div class="list"><div class="row"><div class="main"><div class="t">${rateTxt(bb.rate)}%</div><div class="s">Starting rate from ${mShort(bb.start ?? "")}</div></div></div>${rates.map((r) => `<div class="row tap" data-rc="${esc(r.id)}" role="button" tabindex="0"><div class="main"><div class="t">${rateTxt(r.rate)}%</div><div class="s">From ${mShort(r.ym)} · ${r.mode === "emi" ? "kept tenure, EMI changed" : "kept EMI, tenure changed"}</div></div></div>`).join("")}</div>` : ""}
  ${lt === "overview" && !isEmiLike(k) ? `<h2>Planned repayments</h2><div class="list">${(l.plans || []).length ? (l.plans || []).map((p) => `<div class="row tap" data-pl="${esc(p.id)}" role="button" tabindex="0"><div class="main"><div class="t">${p.freq === "monthly" ? "Monthly" : "One time"}</div><div class="s">${p.freq === "monthly" ? `From ${mShort(p.start)}${p.end ? ` to ${mShort(p.end)}` : " until repaid"}` : mLabel(p.start)}${(p as { accountId?: string }).accountId ? ` · ${esc(accName(d, (p as { accountId?: string }).accountId))}` : ""}</div></div><div class="amt">${money(num(p.amount))}</div></div>`).join("") : '<div class="empty">No repayments planned. Plan one to see it in the forecast.</div>'}</div>
    ${unpaidPlan.length ? `<p class="note">${money(planSum)} planned from ${mShort(unpaidPlan[0]!.ym)}${planSum + 50 >= x.own.out ? ` · cleared by ${mShort(unpaidPlan[unpaidPlan.length - 1]!.ym)}` : ` · ${money(x.own.out - planSum)} still unplanned`}.</p>` : ""}` : ""}
  ${lt === "history" ? history() : ""}
  ${lt === "overview" && isEmiLike(k) && !(bb && s) ? '<p class="note">Add a tenure and first EMI month (Edit) to see the schedule.</p>' : ""}`;
}

const simRead = (box: HTMLElement, d: MoneyData): Omit<LoanSim, "mode"> => {
  const v = (id: string): string => box.querySelector<HTMLInputElement>("#f_" + id)?.value ?? "";
  return { amt: parseFloat(v("spAmt").replace(/,/g, "")) || 0, ym: v("spYm") || addM(ymOf(d.today), 1), extra: parseFloat(v("spEx").replace(/,/g, "")) || 0 };
};
export const loanPage: Page = {
  html(d, h) {
    const x = loanHtml(d, h.state() as LoanState);
    if (x != null) return isNew() ? x : x + moneyExtras.loanBlock((h.state() as LoanState).loanId ?? "");
    (h.state() as { view: string }).view = "plan";   // the loan is gone: Plan, as the planner does
    return planPage.html(d, h);
  },
  act(el, h, redraw) {
    const S = h.state() as unknown as LoanState, box = el.closest<HTMLElement>("#view")!, d = h.data();
    if (el.dataset.lt) { S.loanTab = el.dataset.lt; redraw(); return; }
    if (el.dataset.spm) { S.lsim = { ...(S.lsim || { amt: "", extra: "" }), ...simRead(box, d), mode: el.dataset.spm, id: S.loanId } as LoanSim; redraw(); return; }
    if (el.id === "spGo") {
      const v = simRead(box, d);
      if (!(+v.amt > 0) && !(+v.extra > 0)) { h.toast("Enter a part payment or an extra monthly amount."); return; }
      S.lsim = { ...v, mode: (S.lsim && S.lsim.id === S.loanId && S.lsim.mode) || "tenure", id: S.loanId }; redraw(); return;
    }
    if (el.id === "spClr") { S.lsim = null; redraw(); return; }
    if (el.dataset.go) { h.go(el.dataset.go); return; }
    return false;   // the loan's forms (part payment, rate, plan, close, edit) and entries: the planner's for now
  },
};
