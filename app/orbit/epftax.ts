/** Wealth › Tax › EPF and tax, If I withdraw, EPF service, Payslip and passbook, as drawn (approved 31 Dec 2026). The figures are calc/epftax.ts's. */
import { html, raw } from "../core/dom.ts";
import type { MoneyData, Paise } from "../modules/money/calc/data.ts";
import type { YM } from "../modules/money/calc/dates.ts";
import { EPF_LIMIT, epfShare, service, slipBad, slipCheck, type EpfC, type SlipRow, type Withdraw } from "../modules/money/calc/epftax.ts";
import { slipTotals } from "../modules/money/calc/funds.ts";
import { slabOf } from "../modules/money/calc/gains.ts";
import { fyOf, type Holding } from "../modules/money/calc/invest.ts";
import { bar, big, BARS, doneMark, due, monthName, outline, panel, quiet, row, rs, section, segments, stat, tile } from "./parts.ts";

const fyL = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, "0")}`, mos = (n: number): string => `${n} month${n === 1 ? "" : "s"}`;
export const years = (m: number): string => [Math.floor(m / 12) ? `${Math.floor(m / 12)} year${Math.floor(m / 12) === 1 ? "" : "s"}` : "", m % 12 || m < 12 ? mos(m % 12) : ""].filter(Boolean).join(" ");
const foot = (t: string): string => html`<p class="o-mut o-ord" style="padding:0 6px;--n:98">${t}</p>`;
const page = (L: string[], R: string[] = []): string => (R.length ? `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>` : `<div class="o-pg o-one">${L.join("")}</div>`);
const top = (lbl: string, fig: string, says: string, more = "", words = false): string => html`<section class="o-panel o-total o-sec"><p class="o-lbl">${lbl}</p><p class="o-fig"${raw(words ? ' style="font-size:calc(26px/var(--ts,1)*min(var(--ts,1),1.35));line-height:1.2"' : "")}>${raw(fig)}</p><p class="o-mut">${says}</p>${raw(more)}</section>`;
const slipSays = (R: SlipRow[]): string => { const { rows } = slipTotals(R), bad = slipBad(R).length; return !rows.length ? "Add a payslip to compare them" : bad ? `${mos(bad)} ${bad === 1 ? "doesn't" : "don't"} match` : `${mos(rows.length)} match`; };

export function newEpfTax(d: MoneyData, h: Holding, e: EpfC): string {
  const fy = fyOf(d.today), X = epfShare(e, fy), S = service(d, h, e), R = slipCheck(d, h, e), taxed = X.interest > 50, room = Math.max(0, EPF_LIMIT - X.total), L: string[] = [], M: string[] = [];
  L.push(top(`EPF and tax in ${fyL(fy)}`, taxed ? html`About ${rs(X.interest)} of its interest is taxed` : "Nothing is taxed this year", taxed ? `Added to this year's income: about ${rs(Math.round(X.interest * slabOf(d) * 1.04))} of tax at your slab, with cess` : "Your own share is under the yearly limit", "", true));
  L.push(section("Your payments against the limit", `<div class="o-panel o-bars">${html`<p>${X.over > 50 ? `You're ${rs(X.over)} over the limit.` : `You can add ${rs(room)} more before any interest is taxed.`}</p>`}${bar("Your own share", rs(X.total), "", X.total / EPF_LIMIT, 2, { noteHtml: html`<span>Limit for a year ${rs(EPF_LIMIT)}</span>` })}</div>`, { n: 1 }));
  L.push(section("This year", panel(stat("In your passbook", rs(X.done), { sub: mos(X.doneN) }), X.dueN ? stat("Expected by March", rs(X.due), { sub: mos(X.dueN) }) : "", stat("Taxed interest", rs(taxed ? X.interest : 0), { bold: true, sub: "Only on what goes over the limit" })), { n: 2 }));
  M.push(section("More", panel(
    row("If I withdraw", { tile: tile("coin", "amber"), sub: S.past ? "Your service is over 5 years, so a withdrawal is tax-free" : S.five ? `Tax-free from ${monthName(S.five)}` : "The tax, and what's left", act: 'data-go="epfwd"' }),
    row("EPF service", { tile: tile("cal", "blue"), sub: `${years(S.months)}, with ${S.parts.length} employer${S.parts.length === 1 ? "" : "s"}`, act: 'data-go="epfsvc"' }),
    row("Payslip and passbook", { tile: tile("book", "aqua"), subHtml: slipBad(R).length ? due(slipSays(R)) : html`<span>${slipSays(R)}</span>`, act: 'data-go="epfslip"' })), { n: 3 }));
  if (taxed) M.push(section("Good to know", panel(quiet("EPFO keeps what goes over the limit in a separate part. Its interest is taxed every year after this too.")), { n: 4 }));
  M.push(foot("Interest on your own share above ₹2,50,000.00 a year is taxed, every year after. Your employer's share doesn't count. These figures are estimates, not tax advice."));
  return page(L, M);
}
/** The result of a withdrawal: redrawn alone as an amount is typed. */
export function newWdResult(o: { W: Withdraw; over: boolean; five: YM | null; tax: string; age: number | string; rate: number } | null): string {
  if (!o) return panel(quiet("Type how much you'd take out to see the tax and what's left."));
  const { W } = o;
  return (o.over ? `<div style="margin-bottom:12px">${panel(html`<div class="o-row">${raw(tile("warn", "amber"))}<span class="o-grow"><span class="o-name">The most you can take now is ${rs(W.most)}</span><span class="o-mut">The figures below are for that amount</span></span></div>`)}</div>` : "")
    + section("What you get", panel(stat("You take out", rs(W.amt)), W.free ? stat("Tax", rs(0), { sub: "None. You have more than 5 years of service" }) : stat("Your own money", rs(W.own), { sub: "Not taxed again" }) + stat("Interest on it", rs(W.ownInt), { sub: "Taxed at your slab" }) + stat("Employer's share and its interest", rs(W.er), { sub: "Taxed as salary" }) + stat("Tax, estimated", `− ${rs(W.tax)}`, { sub: o.tax }), stat("You get", rs(W.keep), { bold: true })))
    + (W.free ? "" : `<div style="margin-top:14px">${panel(html`<div class="o-row">${raw(tile("clock", "amber"))}<span class="o-grow"><span class="o-name">${o.five ? `From ${monthName(o.five)} it's tax-free` : "It's tax-free after 5 years of service"}</span><span class="o-mut">EPFO may also cut 10% before it pays you; that counts towards this tax. If you claimed 80C on your share, that part can be taxed too.</span></span></div>`)}</div>`)
    + `<div style="margin-top:22px">${section("What it costs you later", panel(stat("Left in EPF", rs(W.left)), W.later !== null ? stat(`Less at ${o.age}`, `about ${rs(Math.round(W.later / 100) * 100)}`, { sub: `${rs(W.amt)} growing at ${(o.rate * 100).toFixed(2)}% for ${Math.round(W.years)} years` }) + stat("In today's money", `about ${rs(Math.round(W.laterNow! / 100) * 100)}`, { sub: "With 6% inflation" }) : quiet("Add your date of birth in EPF assumptions to see what it would have grown to.")))}</div>`;
}
export function newWithdraw(e: EpfC, mode: "amount" | "most", typed: string, result: string): string {
  const most: Paise = Math.floor(e.partial / 100) * 100;
  const chips = html`<div class="o-chips" role="group" aria-label="How much">${raw([["100000", rs(10000000)], ["200000", rs(20000000)]].filter(([v]) => +v! * 100 < most).map(([v, t]) => html`<button type="button" class="o-pick1" data-ewset="${v!}" aria-pressed="${String(mode === "amount" && typed.replace(/,/g, "") === v)}">${t!}</button>`).join(""))}<button type="button" class="o-pick1" data-ew="most" aria-pressed="${String(mode === "most")}">The most I can</button></div>`;
  const L = [top("You can take out up to", big(most), `75% of ${rs(e.epfBal)}. The rest stays until you leave a job or retire`), section("How much would you take out?", `${chips}<div style="margin-top:12px">${html`<label class="o-search" style="border-radius:14px"><span class="o-mut">₹</span><input id="ewIn" type="text" inputmode="decimal" autocomplete="off" data-inr value="${mode === "most" || !typed ? "" : Number.isFinite(+typed.replace(/,/g, "")) ? (+typed.replace(/,/g, "")).toLocaleString("en-IN") : typed}" placeholder="Or type an amount" aria-label="Withdraw, in rupees"></label>`}</div>`, { n: 1 })];
  return page(L, [`<div class="o-sec" style="--n:2" id="ewRes" aria-live="polite">${result}</div>`, foot("Before 5 years of service, a withdrawal is taxed. The rules are EPFO's from October 2025: 12 months of service first. Check its site before you apply.")]);
}
export function newService(d: MoneyData, h: Holding, e: EpfC, name: (x: string) => string): string {
  const S = service(d, h, e), L: string[] = [], R: string[] = [], last = S.parts.length - 1, all = S.parts.reduce((a, p) => a + p.months, 0) || 1;
  L.push(top("Service without a break", html`${years(S.months)}`, S.five ? (S.past ? `5 years reached in ${monthName(S.five)}. A withdrawal is tax-free now` : `5 years on ${monthName(S.five)}. A withdrawal before that is taxed`) : "No contribution month found yet", S.joined ? stat("Date you joined", `${+S.joined.slice(8)} ${monthName(S.joined.slice(0, 7))}`) : "", true));
  if (S.parts.length) L.push(section("Employers", panel(...[...S.parts].reverse().map((p, i) => row(name(p.est), { tile: tile("people", i ? "pink" : "blue"), subHtml: html`<span>${monthName(p.from)} to ${i ? monthName(p.to) : "now"}. ${years(p.months)}. Member ID ends ${p.acc.slice(-4)}</span>` + doneMark(i ? "Moved to the account in use" : "In use") }))), { count: String(S.parts.length), n: 1 }));
  if (S.left.length) L.push(section("Not counted", panel(...S.left.map((p) => row(name(p.est), { tile: tile("warn", "amber"), subHtml: due("Not moved yet") + html`<span>${monthName(p.from)} to ${monthName(p.to)}. These years count once its EPF is moved to the account in use</span>` }))), { n: 2 }));
  if (last > 0) R.push(section("All your service", `<div class="o-panel" style="padding:16px"><p style="font-size:17px;font-weight:700;margin-bottom:12px">${html`${S.parts.length} jobs, counted together.`}</p><div class="o-split" style="height:44px" aria-hidden="true">${S.parts.map((p, i) => { const [a, b] = BARS[[4, 0, 2, 1][i % 4]!]!; return `<i style="flex:${(p.months / all).toFixed(3)};background:linear-gradient(90deg,${a},${b})"></i>`; }).join("")}</div>${S.parts.map((p, i) => { const [a, b] = BARS[[4, 0, 2, 1][i % 4]!]!; return html`<div class="o-row o-stat"><span class="o-name"><i class="o-ball" style="background:radial-gradient(circle at 35% 30%,#fff,${a} 45%,${b});display:inline-block;margin-right:8px"></i>${name(p.est)}</span><span class="o-amt">${years(p.months)}</span></div>`; }).join("")}</div>`, { n: 3 }));
  R.push(`<div class="o-sec" style="--n:4">${outline(S.joined ? "Change the date I joined" : "Set the date I joined", 'data-ep="joined" style="width:100%"')}</div>`);
  R.push(foot(`Years with an earlier employer count only if that EPF was moved, not withdrawn.${S.earlier ? " Your first passbook already had money in it, so you may have started earlier: set the date you joined." : ""}`));
  return page(L, R);
}
export function newSlips(d: MoneyData, h: Holding, e: EpfC): string {
  const fy = fyOf(d.today), R = slipCheck(d, h, e), T = slipTotals(R), ok = R.filter((r) => r.st === "ok" || r.st === "vpf").length, of = T.rows.length, L: string[] = [];
  L.push(top(`Months that match in ${fyL(fy)}`, of ? `${ok} of ${of}` : "No payslip yet", of ? "Your EPF on each payslip should reach your passbook the next month" : "Add a payslip to compare it with your passbook", of ? segments(ok, of) + stat("On your payslips", rs(T.slip)) + stat("In your passbook, same months", rs(T.book)) + stat("Not found", rs(Math.max(0, T.short))) : "", !of));
  L.push(`<div class="o-two o-ord" style="--n:1">${outline("Load passbook", 'data-go="epf"')}${outline("Payslips", 'data-go="taxpay"')}</div>`);
  const W: Record<SlipRow["st"], (r: SlipRow) => { s: string; tag: string; b?: string }> = {
    ok: (r) => ({ s: `${rs(r.slip!)} on both`, tag: doneMark("Match") }), vpf: (r) => ({ s: `Payslip ${rs(r.slip!)}, passbook ${rs(r.book!)} with VPF`, tag: doneMark("Match") }),
    more: (r) => ({ s: `Payslip ${rs(r.slip!)}, passbook ${rs(r.book!)}. It may include VPF or arrears`, tag: "" }), less: (r) => ({ s: `Payslip ${rs(r.slip!)}, passbook ${rs(r.book!)}. Ask your company`, tag: due("Less in the passbook") }),
    missing: (r) => ({ s: `Payslip ${rs(r.slip!)}. Ask your company if it isn't there next time`, tag: due("Not in the passbook") }), wait: (r) => ({ s: `Payslip ${rs(r.slip!)}. Waiting${e.lastWm ? `: your passbook goes up to ${monthName(e.lastWm)}` : " for a newer passbook"}`, tag: "" }),
    noslip: (r) => ({ s: `Passbook ${rs(r.book!)}. No payslip to compare`, tag: due("Payslip missing"), b: html`<button type="button" class="o-ob sm" data-epslip="${r.ym}">Add payslip</button>` }) };
  return page(L, [section("Month by month", panel(...(R.length ? R.map((r) => { const w = W[r.st](r); return row(monthName(r.ym), { subHtml: html`<span>${w.s}</span>${raw(w.tag)}`, button: w.b }); }) : [quiet("Nothing for this year yet.")])), { n: 2 }), foot("A month is the salary month. Extra EPF you chose to pay (VPF) is taken into account, because the passbook shows both as one amount.")]);
}
