/** Wealth › one loan in the new design (round "loans", approved 31 Dec 2026): what's left, how it falls, the payments to come and those made, then what you can do with it. */
import { html, raw } from "../core/dom.ts";
import { MN, ymOf, type YM } from "../modules/money/calc/dates.ts";
import { num, type Loan, type MoneyData, type Paise } from "../modules/money/calc/data.ts";
import { bankOf, isEmiLike, type LoanSum } from "../modules/money/calc/loans.ts";
import { accName, paidMap, rateTxt } from "../modules/money/calc/plan.ts";
import { dress } from "../modules/money/views/txlist.ts";
import { fold } from "./insights.ts";
import { installLines, lineOver } from "./line.ts";
import { big, due, ic, monthName, panel, pill, plain, quiet, row, rs, section, stat, tile } from "./parts.ts";

type L = Loan & { name?: string; lender?: string; closedOn?: YM; plans?: { id: string; freq?: string; start: YM; end?: YM; amount?: Paise; accountId?: string }[] };
export interface LoanBits { x: LoanSum; kind: string; about: string; form: string; simOn: boolean; missed: string; toRecord: number; schedule: string; history: string; extra: string; planSays: string }
const old = (body: string): string => `<div class="o-old">${dress(body)}</div>`;
const dayOf = (d: string): string => `${+d.slice(8)} ${monthName(d.slice(0, 7))}`;

export function newLoan(d: MoneyData, l: L, p: LoanBits): string {
  const { x } = p, k = x.k, s = x.s, now = ymOf(d.today), b = bankOf(l) as ({ principal?: Paise; rate?: number; start?: YM; rates?: { id: string; rate: number; ym: YM; mode?: string }[] } | null), A: string[] = [], B: string[] = []; let n = 1;
  const own = !isEmiLike(k), closed = !!l.closedOn, borrowed = (b ? num(b.principal) : 0) + (own ? x.own.borrowed : 0), left = k === "emi" || k === "cardemi" ? x.bank : x.out, bp = b ? num(b.principal) : 0;
  const cur = s && !closed ? s.rows.find((r) => r.ym === now) : undefined;
  const lines = [...(cur && cur.open === x.bank ? [stat(`After ${monthName(now, false)}'s payment`, rs(left - (cur.open - cur.bal)))] : []), ...(k === "hybrid" ? [stat("Bank part", rs(x.bank)), stat("Your own part", rs(x.own.out), { sub: "No interest" })] : []), ...(x.missed > 50 ? [stat("Missed payments to give back", rs(x.missed))] : []), ...(s && !closed ? [stat(k === "cardemi" ? "Each month, before GST" : "Each month", rs(x.emiNow)), stat("Rate", `${rateTxt(x.rateNow)}%`)] : []), ...(x.end ? [stat(closed ? "Closed" : "Ends", monthName(x.end))] : []), stat("Borrowed", rs(borrowed)), ...(own && x.own.repaid > 50 ? [stat("Given back", rs(x.own.repaid))] : []), ...(s ? [stat("Interest paid so far", rs(x.paidInt)), stat("Interest still to pay", rs(x.totalInt - x.paidInt))] : [])];
  const pct = bp > 0 && s ? Math.min(100, Math.max(0, (1 - x.bank / bp) * 100)) : 0;
  A.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">Left on this loan</p><p class="o-fig">${raw(big(left))}</p><p class="o-mut o-mix">${raw(pill(p.kind))}<span>${p.about}</span></p>${raw(pct >= 0.05 ? html`<span class="o-track"><i style="width:${pct.toFixed(1)}%;background:linear-gradient(90deg,#5EE6D8,#0C948E)"></i></span><p class="o-mut">${pct.toFixed(1)}% ${k === "hybrid" ? "of the bank part " : ""}paid off</p>` : "")}${raw(lines.join(""))}</section>`);
  // how it falls: the last months up to now, or the first ones to come when it has only begun
  const act = (a: string, name: string, sub: string, ico: Parameters<typeof tile>[0], c: Parameters<typeof tile>[1]): string => row(name, { tile: tile(ico, c), sub, act: html`data-la="${a}"` });
  if (s && s.rows.length > 1 && !closed) {
    const past = s.rows.filter((r) => r.ym <= now), Q = past.length > 2 ? past.slice(-12) : s.rows.slice(0, 12), a = Q[0]!, z = Q[Q.length - 1]!, ahead = past.length <= 2, off = a.open - z.bal;
    A.push(section("What is left, over time", lineOver({ aria: "What is left on the loan by month", title: `${ahead ? `It falls by ${rs(off)} by ${monthName(z.ym)}.` : `You owe ${rs(off)} less than before ${monthName(a.ym)}.`}`, ticks: Q.map((r) => MN[+r.ym.slice(5) - 1]!), full: Q.map((r) => monthName(r.ym)), lines: [{ name: "Left", color: "#2F56D0", v: Q.map((r) => r.bal), says: Q.map((r) => plain(r.bal)) }], foot: "Each month after its payment. Tap a month for its figure. The scale doesn't start at zero, so each month's change shows." }), { n: n++ }));
  }
  if (p.form) A.push(`<details class="o-more"${p.simOn ? " open" : ""} style="--n:${n++}"><summary>What if I pay extra?${ic("chev")}</summary><div style="margin-top:12px">${old(p.form)}</div></details>`);
  if (p.missed) A.push(`<div class="o-sec" style="--n:${n++}">${p.toRecord ? `<p class="o-mix" style="margin-bottom:8px">${due(`${p.toRecord} payment${p.toRecord === 1 ? "" : "s"} to record`)}</p>` : ""}${old(p.missed)}</div>`);
  const pays = paidMap(d), next = s && !closed ? s.rows.filter((r) => r.ym >= now && !pays.has(`l:${l.id}|${r.ym}`)) : [], done = s ? s.rows.filter((r) => r.ym <= now && pays.has(`l:${l.id}|${r.ym}`)).reverse() : [];
  if (next.length) B.push(section("Next payments", panel(...next.slice(0, 5).map((r) => row(monthName(r.ym), { top: true, amount: rs(r.emi), sub: `Interest ${rs(r.int)}. Leaves ${rs(r.bal)}` }))), { count: `${next.length} to go`, n: n++ }));
  if (done.length) B.push(section("Paid so far", panel(...done.slice(0, 5).map((r) => { const z = pays.get(`l:${l.id}|${r.ym}`) as { date?: string } | undefined; const m = x.mi.list.find((q) => q.ym === r.ym); return row(monthName(r.ym), { top: true, amount: rs(r.emi), sub: `${m ? `Paid by ${l.lender || "someone else"} for you${m.by ? ", and given back" : ""}. ` : z?.date ? `Paid on ${dayOf(z.date)}. ` : ""}Interest ${rs(r.int)}. Came off ${rs(r.prin)}` }); })), { count: `${done.length} paid`, n: n++ }));
  if (p.schedule) B.push(fold("Every month, first to last", p.schedule, n++));
  if (own) { const P = (l.plans ?? []) as { id: string; freq?: string; start: YM; end?: YM; amount?: Paise; accountId?: string }[]; B.push(section("Planned repayments", panel(...(P.length ? P.map((q) => row(q.freq === "monthly" ? "Every month" : "Once", { sub: `${q.freq === "monthly" ? `From ${monthName(q.start)}${q.end ? ` to ${monthName(q.end)}` : " until it's given back"}` : monthName(q.start)}${q.accountId ? `, from ${accName(d, q.accountId)}` : ""}`, amount: rs(num(q.amount)), act: html`data-pl="${q.id}"` })) : [quiet("None planned. Plan one and it counts in your forecast.")])) + (p.planSays ? html`<p class="o-mut" style="padding:10px 6px 0">${p.planSays}</p>` : ""), { n: n++ })); }
  if (b && s && k !== "cardemi") { const R = b.rates ?? []; B.push(section("Rate changes", panel(stat(monthName(b.start ?? now), `${rateTxt(num(b.rate))}%`, { sub: "The rate it started with" }), ...R.map((r) => row(monthName(r.ym), { sub: r.mode === "emi" ? "The end date stayed, the monthly payment changed" : "The monthly payment stayed, the end date moved", amount: `${rateTxt(r.rate)}%`, act: html`data-rc="${r.id}"` }))), { n: n++ })); }
  B.push(fold("What happened to it", p.history, n++));
  const more = closed ? [act("reopen", "Open this loan again", "It was marked as closed", "loop", "aqua")] : [
    ...(own ? [act("borrow", "Borrowed more", "Money they gave you", "plus", "amber"), act("repay", "Gave some back", "Money you repaid them", "tick", "aqua"), act("plan", "Plan a repayment", "It then counts in your forecast", "cal", "blue")] : []),
    ...(b && k !== "cardemi" ? [act("prepay", "Record a part payment", "For money you already paid the bank", "plus", "amber")] : []), ...(b && s && k !== "cardemi" ? [act("rate", "The rate changed", "Enter the new rate and its month", "bars", "blue"), act("sync", "Match with the bank", "Put in the balance from its statement", "link", "aqua")] : []), act("close", "Mark as closed", k === "cardemi" ? "Closed early or finished" : "When nothing is left to pay", "tick", "pink")];
  B.push(section("More", panel(...more, act("edit", "Edit this loan", "Name, lender, dates and amounts", "pencil", "blue")), { n: n++ }));
  if (p.extra.trim()) B.push(`<div class="o-sec" style="--n:${n++}">${old(p.extra)}</div>`);
  B.push(`<p class="o-mut" style="padding:0 6px;--n:99">Interest is worked out from the rate and what is left. The bank's own statement has the exact figures.</p>`);
  installLines();
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${A.join("")}</div><div class="o-col">${B.join("")}</div></div></div>`;
}
