/**
 * EPF and tax (approved mockups 23 to 30, 28 Dec 2026): interest on your own share, "If I withdraw", your service, and payslips against
 * the passbook. Sums: calc/epftax.ts.
 */
import { slipTotals } from "../calc/funds.ts";
import { esc } from "../../../core/dom.ts";
import type { MoneyData, Paise } from "../calc/data.ts";
import { mLabel, type YM } from "../calc/dates.ts";
import { epfC, epfOf, EPF_LIMIT, epfShare, service, slipBad, slipCheck, withdraw, type EpfC, type SlipRow } from "../calc/epftax.ts";
import { fyOf, type Holding } from "../calc/invest.ts";
import { fmtD } from "../calc/plan.ts";
import { extraTax } from "../calc/tax.ts";
import { slabOf } from "../calc/gains.ts";
import { joinedForm } from "../ui/epfforms.ts";
import { handMonth } from "../ui/taxforms.ts";
import { rs0, shortR } from "./accounts.ts";
import { titleCase } from "./epf.ts";
import type { Page } from "./pages.ts";
import { isNew } from "../../../core/look.ts";
import { newEpfTax, newService, newSlips, newWdResult, newWithdraw } from "../../../orbit/epftax.ts";

/** Each page and the one its back arrow goes to. */
export const EPFTAX_UP: Record<string, string> = { epftax: "insights", epfwd: "epftax", epfsvc: "epftax", epfslip: "epftax" };
export const EPFTAX_NAMES: Record<string, string> = { epftax: "EPF and tax", epfwd: "If I withdraw", epfsvc: "EPF service", epfslip: "Payslip and passbook" };
interface EState { view: string; ewMode?: "amount" | "most"; ewVal?: string }

const fyL = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, "0")}`, r0 = (p: Paise): string => rs0(Math.round(p / 100) * 100);
const ym2 = (m: number): string => { const y = Math.floor(m / 12), r = m % 12; return [y ? `${y} yr` : "", r || !y ? `${r} mo` : ""].filter(Boolean).join(" "); };
const head = (t: string): string => `<div class="sh"><h3 aria-level="2">${t}</h3></div>`, chev = '<span class="chev" aria-hidden="true"></span>';
const TICK = '<span class="sp1 ok" role="img" aria-label="Matches"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';
const kv = (k: string, v: string, s = "", tot = false): string => `<span${tot ? ' class="tot"' : ""}>${k}${s ? `<small>${s}</small>` : ""}</span><b${tot ? ' class="tot"' : ""}>${v}</b>`;
const link = (t: string, s: string, at: string, r = chev): string => `<div class="row tap" ${at} role="button" tabindex="0"><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${r}</div>`;
const badTxt = (R: SlipRow[]): string => { const n = slipBad(R).length; return n ? `${n} month${n === 1 ? " doesn't" : "s don't"} match` : R.some((r) => r.slip !== null) ? "Every payslip matches so far" : "Add a payslip to compare them"; };

/** The EPF rows of Insights › Tax: "" with no passbook loaded. */
export function epfHubRow(d: MoneyData): string {
  const e = epfC(d); if (!e) return "";
  const X = epfShare(e, fyOf(d.today));
  return link("EPF", X.interest > 50 ? `About ${r0(X.interest)} of its interest is taxed this year` : `Interest is tax-free. ${r0(EPF_LIMIT - X.total)} left before the limit`, 'data-taxgo="epftax"');
}
export function slipHubRow(d: MoneyData): string {
  const h = epfOf(d), e = epfC(d, h); if (!h || !e) return "";
  const R = slipCheck(d, h, e), n = slipBad(R).length;
  return link("Payslip and passbook", badTxt(R), 'data-taxgo="epfslip"', n ? '<span class="pill warn">Check</span>' : chev);
}

function mainHtml(d: MoneyData, h: Holding, e: EpfC): string {
  const fy = fyOf(d.today), X = epfShare(e, fy), S = service(d, h, e), R = slipCheck(d, h, e), over = X.over > 50;
  const tax = Math.round(X.interest * slabOf(d) * 1.04);
  return `<div class="card"><b>Interest on your EPF</b><div class="s" style="margin-top:6px">Your own share this year, ${fyL(fy)}</div><div class="big gbig">${r0(X.total)}</div>
      <div class="bar gbar${over ? " over" : ""}" role="img" aria-label="${r0(X.total)} of ${r0(EPF_LIMIT)}"><i style="width:${Math.min(100, (X.total / EPF_LIMIT) * 100).toFixed(1)}%"></i></div>
      <div class="s">${over ? `${r0(X.over)} over the ₹2,50,000 limit` : X.interest > 50 ? "Under this year's ₹2,50,000 limit" : "Of ₹2,50,000 a year. Below that, all the interest is tax-free."}</div>
      <div class="kv" style="margin-top:12px">${kv("In your passbook", r0(X.done), `${X.doneN} month${X.doneN === 1 ? "" : "s"}`)}${X.dueN ? kv("Expected by March", r0(X.due), `${X.dueN} month${X.dueN === 1 ? "" : "s"}`) : ""}${kv("Taxable interest", X.interest > 50 ? `about ${r0(X.interest)}` : r0(0), X.interest > 50 ? "Added to this year's income" : "", X.interest <= 50)}${X.interest > 50 ? kv("Tax on it", `about ${r0(tax)}`, "At your slab, with cess", true) : ""}</div></div>
    ${X.interest > 50 ? `<div class="card gflag"><b>It's taxed every year after this too</b><p class="cnote">EPFO keeps what goes over the limit in a separate taxable part. Its interest is counted each year.</p></div>` : ""}
    <div class="card"><b>Taking money out</b><div class="kv" style="margin-top:8px">${kv("Service without a break", ym2(S.months), `From your passbooks${S.joined ? " and the date you joined" : ""}, ${S.parts.length} member ID${S.parts.length === 1 ? "" : "s"}`)}${S.five ? kv(S.past ? "5 years reached" : "5 years on", mLabel(S.five), S.past ? "Withdrawals after this are tax-free" : "A withdrawal before that is taxed") : ""}</div>
      <div class="btns"><button class="btn pri" type="button" data-go="epfwd">If I withdraw</button><button class="btn" type="button" data-go="epfsvc">How it's counted</button></div></div>
    <div class="list">${link("Payslip and passbook", badTxt(R), 'data-go="epfslip"', slipBad(R).length ? '<span class="pill warn">Check</span>' : chev)}</div>
    <p class="note">An estimate. EPFO's own statement has the exact taxable interest after March.</p>`;
}

const val = (S: EState): Paise => { const v = parseFloat(String(S.ewVal ?? "").replace(/,/g, "")); return isFinite(v) && v > 0 ? Math.round(v * 100) : 0; };
function newWdPart(d: MoneyData, h: Holding, e: EpfC, ask: Paise): string {
  if (!(ask > 0)) return newWdResult(null);
  const fy = fyOf(d.today), known = extraTax(d, fy, 0) !== undefined, W = withdraw(d, h, e, ask, known ? (x) => extraTax(d, fy, x) ?? 0 : undefined);
  return newWdResult({ W, over: ask !== Infinity && ask > W.most, five: service(d, h, e).five, tax: known ? "On top of this year's income" : `${Math.round(W.slab * 100)}% slab and 4% cess`, age: e.age, rate: e.rate });
}
function wdResult(d: MoneyData, h: Holding, e: EpfC, S: EState): string {
  const ask = S.ewMode === "most" ? Infinity : val(S);
  if (isNew()) return newWdPart(d, h, e, ask);
  if (!(ask > 0)) return `<div class="card"><p class="note" style="margin:0">Type how much you'd take out to see the tax and what's left.</p></div>`;
  const fy = fyOf(d.today), W = withdraw(d, h, e, ask, extraTax(d, fy, 0) === undefined ? undefined : (x) => extraTax(d, fy, x) ?? 0), V = service(d, h, e);
  return `${ask !== Infinity && ask > W.most ? `<div class="card gflag"><b>The most you can take now is ${r0(W.most)}</b><p class="cnote">The figures below are for that amount.</p></div>` : ""}
    <div class="card"><div class="kv">${kv("You take out", r0(W.amt))}${W.free ? kv("Tax", r0(0), "More than 5 years of service") : kv("Your own money", r0(W.own), "Not taxed again") + kv("Interest on it", r0(W.ownInt), "Taxed at your slab") + kv("Employer's share and its interest", r0(W.er), "Taxed as salary") + kv("Tax, estimated", r0(W.tax), extraTax(d, fy, 0) === undefined ? `${Math.round(W.slab * 100)}% slab and 4% cess` : "On top of this year's income")}${kv("You get", r0(W.keep), "", true)}</div></div>
    ${W.free ? "" : `<div class="card gflag"><b>${V.five ? `Wait until ${mLabel(V.five)} and it's tax-free` : "It's tax-free after 5 years of service"}</b><p class="cnote">That is when you complete 5 years of service. EPFO may also cut 10% TDS before it pays you; it counts towards this tax. If you claimed 80C on your share, that part can be taxed too.</p></div>`}
    <div class="card"><b>What it costs you later</b><div class="kv" style="margin-top:8px">${kv("Left in EPF", r0(W.left))}${W.later !== null ? kv(`Less at ${e.age}`, `about ${shortR(W.later)}`, `${r0(W.amt)} growing at ${(e.rate * 100).toFixed(2)}% for ${Math.round(W.years)} years`) + kv("In today's money", `about ${shortR(W.laterNow!)}`, "With 6% inflation") : ""}</div>${W.later === null ? '<p class="cnote">Add your date of birth in EPF assumptions to see what it would have grown to.</p>' : ""}</div>
    <p class="note">EPFO's rules from October 2025: up to 75% now, after 12 months of service. The other 25% stays until you leave a job or retire. Check the EPFO site before you apply.</p>`;
}
function wdHtml(d: MoneyData, h: Holding, e: EpfC, S: EState): string {
  const m = S.ewMode ?? (S.ewMode = "amount"), most = Math.floor(e.partial / 100) * 100;
  return `<div class="card"><b>EPF</b><div class="s">Balance ${r0(e.epfBal)}. You can take up to ${r0(most)} now.</div>
    <div class="seg" role="group" aria-label="How much" style="margin-top:12px">${([["amount", "Amount"], ["most", "The most I can"]] as const).map(([k, l]) => `<button type="button" data-ew="${k}" aria-pressed="${m === k}">${l}</button>`).join("")}</div>
    ${m === "most" ? "" : `<div class="f" style="margin-top:12px"><label for="ewIn">Withdraw (₹)</label><input id="ewIn" type="text" inputmode="decimal" autocomplete="off" data-inr value="${esc(S.ewVal ?? "")}" placeholder="0"></div>`}</div><div id="ewRes" aria-live="polite">${wdResult(d, h, e, S)}</div>`;
}

function svcHtml(d: MoneyData, h: Holding, e: EpfC): string {
  const S = service(d, h, e), name = (x: string): string => esc(titleCase(x) || "Your company");
  const box = (m: number): string => `<span class="epd"><b>${Math.floor(m / 12)}y</b>${m % 12} mo</span>`;
  return `<div class="card ${S.past ? "" : "gflag"}"><b>${S.five ? (S.past ? `5 years reached in ${mLabel(S.five)}` : `5 years on ${mLabel(S.five)}`) : "No contribution month found yet"}</b><p class="cnote">${S.past ? "A withdrawal is tax-free now." : "A withdrawal before that is taxed."}</p></div>
    ${head("From your passbooks")}<div class="list">${S.parts.map((p, i) => `${i ? `<div class="row"><span class="epd"><b>${TICK}</b></span><div class="main"><div class="t">Moved to the next account</div><div class="s">Transfer seen in the passbook</div></div></div>` : ""}<div class="row">${box(p.months)}<div class="main"><div class="t">${name(p.est)}</div><div class="s">Member ID ends ${esc(p.acc.slice(-4))}. ${mLabel(p.from)} to ${mLabel(p.to)}</div></div></div>`).join("")}</div>
    ${S.left.length ? `<div class="card gflag"><b>Not counted: ${S.left.map((p) => name(p.est)).join(", ")}</b><p class="cnote">${S.left.length === 1 ? "Its" : "Their"} EPF hasn't been moved to the account in use. Those years count once it's transferred.</p></div>` : ""}
    <div class="card"><div class="kv">${S.joined ? kv("Date you joined", fmtD(d, S.joined)) : ""}${kv("Counted together", ym2(S.months), "", true)}</div><p class="cnote">Years with an earlier company count only if that EPF was moved, not withdrawn.${S.earlier ? " Your first passbook already had money in it, so you may have started earlier: set the date you joined." : ""}</p>
      <div class="btns"><button class="btn" type="button" data-ep="joined">${S.joined ? "Change the date I joined" : "Set the date I joined"}</button></div></div>`;
}

function slipHtml(d: MoneyData, h: Holding, e: EpfC): string {
  const fy = fyOf(d.today), R = slipCheck(d, h, e), { rows: P, slip: s, book: b, short: miss } = slipTotals(R);
  const T: Record<SlipRow["st"], (r: SlipRow) => [string, string, string]> = {
    ok: (r) => ["Matches", `${r0(r.slip!)} on both`, TICK], vpf: (r) => ["Matches, with VPF", `Payslip ${r0(r.slip!)} EPF, passbook ${r0(r.book!)}`, TICK],
    more: (r) => ["More in your passbook", `Payslip ${r0(r.slip!)}, passbook ${r0(r.book!)}. It may include VPF or arrears`, ""],
    less: (r) => ["Less in your passbook", `Payslip ${r0(r.slip!)}, passbook ${r0(r.book!)}. Ask your company`, '<span class="pill warn">Short</span>'],
    missing: (r) => ["Not in your passbook", `Payslip ${r0(r.slip!)}. Ask your company if it isn't there by the next fetch`, '<span class="pill warn">Missing</span>'],
    wait: (r) => ["Waiting for a newer passbook", `Payslip ${r0(r.slip!)}. ${e.lastWm ? `Yours goes up to ${mLabel(e.lastWm)}` : ""}`, ""],
    noslip: (r) => ["No payslip added", `Passbook has ${r0(r.book!)}`, `<button class="btn sm" type="button" data-epslip="${r.ym}">Add</button>`],
  };
  return `<div class="card"><p class="cnote" style="margin-top:0">Your EPF on each payslip should reach your passbook the next month.</p>${P.length ? `<div class="kv">${kv("On payslips you added", r0(s), `${P.length} month${P.length === 1 ? "" : "s"}`)}${kv("In your passbook, same months", r0(b))}${kv("Not found", r0(Math.max(0, miss)), "", true)}</div>` : '<p class="note">Add a payslip under Tax, Payslips to compare it.</p>'}</div>
    ${head(fyL(fy))}<div class="list">${R.length ? R.map((r) => { const [t, x, z] = T[r.st](r), [m, y] = mLabel(r.ym).split(" "); return `<div class="row"><span class="epd"><b>${m}</b>${y}</span><div class="main"><div class="t">${t}</div><div class="s">${x}</div></div>${z}</div>`; }).join("") : '<div class="empty">Nothing for this year yet.</div>'}</div>
    <p class="note">Months are the salary month. A payslip's VPF is taken into account, because the passbook shows EPF and VPF as one amount.</p>`;
}

export const epfTaxPage: Page = {
  html(d, hh) {
    const S = hh.state() as unknown as EState, h = epfOf(d), e = epfC(d, h);
    if (!h || !e) return `<div class="gpage"><div class="list"><div class="empty">Load your EPF passbooks under Accounts, Investments, EPF first.</div></div></div>`;
    if (isNew()) return S.view === "epfwd" ? newWithdraw(e, S.ewMode ?? (S.ewMode = "amount"), String(S.ewVal ?? ""), wdResult(d, h, e, S)) : S.view === "epfsvc" ? newService(d, h, e, (x) => titleCase(x) || "Your company") : S.view === "epfslip" ? newSlips(d, h, e) : newEpfTax(d, h, e);
    return `<div class="gpage">${S.view === "epfwd" ? wdHtml(d, h, e, S) : S.view === "epfsvc" ? svcHtml(d, h, e) : S.view === "epfslip" ? slipHtml(d, h, e) : mainHtml(d, h, e)}</div>`;
  },
  act(el, hh, redraw) {
    const S = hh.state() as unknown as EState, x = el.dataset, h = epfOf(hh.data());
    if (x.ewset !== undefined) { S.ewMode = "amount"; S.ewVal = x.ewset; redraw(); return; }
    if (x.ew !== undefined) { S.ewMode = x.ew as EState["ewMode"]; redraw(); return; }
    if (x.epslip !== undefined) { handMonth(x.epslip as YM); return; }
    if (x.ep === "joined" && h) { joinedForm(h); return; }
    return false;
  },
  input(t, hh) {
    if (t.id !== "ewIn") return false;
    const S = hh.state() as unknown as EState, d = hh.data(), h = epfOf(d), e = epfC(d, h); S.ewVal = t.value; if (isNew()) { S.ewMode = "amount"; document.querySelectorAll("#moneyView [data-ew],#moneyView [data-ewset]").forEach((b) => b.setAttribute("aria-pressed", "false")); }
    const box = document.querySelector("#moneyView #ewRes"); if (h && e && box) box.innerHTML = wdResult(d, h, e, S);
  },
};
