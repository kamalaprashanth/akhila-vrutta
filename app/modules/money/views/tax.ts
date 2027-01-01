/** This year's tax (approved mockups, 26 Dec 2026): the whole year, salary month by month, interest and dividends. Sums: calc/tax.ts. */
import { allDivs } from "../calc/kitelink.ts";
import { esc } from "../../../core/dom.ts";
import { num, type MoneyData, type Paise } from "../calc/data.ts";
import { mLabel, ymOf, type YM } from "../calc/dates.ts";
import { fyOf } from "../calc/invest.ts";
import { accName, fmtD } from "../calc/plan.ts";
import { payYear, type PayMonth } from "../calc/salary.ts";
import { advanceDue, interestYear, taxYear, usDivs, usInr, type TaxYear } from "../calc/tax.ts";
import { divTax } from "../calc/kitediv.ts";
import { GAIN_TYPES, holdGains, yearGains, type GHold } from "../calc/gains.ts";
import { divCat, NO_DIVCAT, bonusForm, handMonth, otherForm, payslipFile, usDivForm } from "../ui/taxforms.ts";
import { divSheet, signed } from "../ui/gainforms.ts";
import { txnForm } from "../ui/txform.ts";
import { oldDeductions } from "../calc/olddeductions.ts";
import { money } from "./txlist.ts";
import { epfHubRow, slipHubRow } from "./epftax.ts";
import type { Page } from "./pages.ts";
import { isNew } from "../../../core/look.ts";
import { newIncome, newSalary, newTax } from "../../../orbit/tax.ts";
import { restHero } from "../../../orbit/rest.ts";

export const TAX_UP: Record<string, string> = { taxfile: "taxes", taxpart: "taxfile", tax: "insights", taxpay: "tax", taxint: "tax" };
export const TAX_NAMES: Record<string, string> = { taxfile: "File it yourself", taxpart: "Tax",  tax: "Tax", taxpay: "Salary", taxint: "Interest and dividends" };
interface TState { view: string; tAll?: boolean }
const r0 = (p: Paise): string => signed(Math.round(p / 100) * 100), fyL = (fy: number): string => `${fy}-${String((fy + 1) % 100).padStart(2, "0")}`;
const calc = (d: MoneyData, fy: number): TaxYear => d.memo(`taxyear:${fy}`, () => taxYear(d, fy, (e) => oldDeductions(d, fy, e)));
export const taxOfYear = calc;
const head = (t: string): string => `<div class="sh"><h3 aria-level="2">${t}</h3></div>`;
const chev = '<span class="chev" aria-hidden="true"></span>';
const slipIn = (l: string, pri = true): string => `<label class="btn ${pri ? "pri" : ""}" for="slipFile" tabindex="0" role="button">${l}</label><input type="file" id="slipFile" accept="application/pdf,.pdf" hidden>`;

/** Insights › Tax (approved screen 14, 27 Dec 2026): the ways in to everything about tax. */
export function taxHub(d: MoneyData): string {
  if (isNew()) return newTax(d, calc(d, fyOf(d.today)), "taxgo", epfHubRow(d) + slipHubRow(d));
  const fy = fyOf(d.today), has = payYear(d, fy).length > 0, H = d.live<GHold>("holdings").filter((h) => GAIN_TYPES.includes(String(h.type))), un = H.filter((h) => holdGains(d, h).undated > 0).length;
  const row = (t: string, s: string, at: string): string => `<div class="row tap" ${at} role="button" tabindex="0"><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${chev}</div>`;
  const nDiv = usDivs(d).filter((x) => fyOf(x.date ?? "") === fy).length + allDivs(d).filter((x) => fyOf(x.t.date ?? "") === fy).length;
  return head(`Tax year ${fyL(fy)}`) + `<div class="list ginv">${row("This year's tax", has ? `Still to pay, estimated: ${r0(Math.max(0, calc(d, fy).left))}` : "Salary, interest, dividends and gains. New and old regime side by side", 'data-taxgo="tax"')}
      ${epfHubRow(d)}
      ${row("Tax if you sell", H.length ? `LTCG and STCG for each fund and stock · ${r0(yearGains(d).freeLeft)} of tax-free gain left` : "LTCG and STCG, once you add funds or stocks under Accounts, Invest", 'data-taxgo="gains"')}
      ${H.length ? row("If I withdraw", `Pick a fund${epfHubRow(d) ? ", a stock or your EPF" : " or stock"}, then try an amount`, 'data-taxgo="gains"') : ""}
      ${row("Interest and dividends", `${nDiv ? `${nDiv} dividend${nDiv === 1 ? "" : "s"} this year. ` : ""}Indian ones, and US ones in dollars`, 'data-taxgo="taxint"')}
      ${row("Deductions", "80C, NPS, health insurance, home loan", 'data-taxded="1"')}</div>`
    + head("To make it exact") + `<div class="list ginv">${row("Payslips", has ? "Add the newest one, or a month by hand" : "None yet. One is enough to estimate the year", 'data-taxgo="taxpay"')}${H.length ? row("Purchase dates", un ? `${un} holding${un === 1 ? " has" : "s have"} units without a date` : "Every unit has its date", 'data-taxgo="gaindates"') : ""}${slipHubRow(d)}</div>`;
}

function mainHtml(d: MoneyData): string {
  const fy = fyOf(d.today), T = calc(d, fy), has = payYear(d, fy).length > 0, gain = T.gains;
  const row = (t: string, s: string, v: string, go = ""): string => `<div class="row ${go ? "tap" : ""}" ${go ? `data-go="${go}" role="button" tabindex="0"` : ""}><div class="main"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ""}</div><div class="amt">${v}</div>${go ? chev : ""}</div>`;
  const inc = head("Your income this year") + `<div class="list">${row("Salary and bonus", has ? `${T.slips} month${T.slips === 1 ? "" : "s"} from payslips or by hand, ${T.est} estimated` : "No payslip yet", has ? r0(T.salary) : "—", "taxpay")}${row("Savings interest", "Recorded, plus what's planned until March", r0(T.interest), "taxint")}${T.epfInt > 50 ? row("EPF interest, taxable part", "Only what is over the limit", r0(T.epfInt), "epftax") : ""}${row("US dividends", "Before US tax", r0(T.usDiv), "taxint")}${row("Indian dividends", "", r0(T.indDiv), "taxint")}${row("Short-term gains", "STCG on what you've sold", r0(gain.st20 + gain.slab), "gains")}${row("Long-term gains", "LTCG on what you've sold", r0(gain.ltFree + gain.lt), "gains")}</div>`;
  if (!has) return `<div class="card"><b>Start with one payslip</b><p class="cnote">Your bank only shows take-home pay. A payslip has the gross pay, EPF and the tax your company has cut. One is enough to estimate the year.</p><div class="btns">${slipIn("Add a payslip")}<button class="btn" type="button" data-tact="hand">Enter by hand</button></div><p class="note">It's read on this phone and never uploaded.</p></div>${inc}`;
  const A = advanceDue(d, fy), pay = T.tax - T.tds - T.other - T.credit, due = Math.max(0, pay * A.share - T.advance), left = T.left;
  const hero = `<div class="card"><div class="k">${left < -50 ? "Refund, estimated" : "Still to pay, estimated"}</div><div class="big gbig">${r0(Math.abs(left))}</div><div class="s">${left < -50 ? "More tax was cut than you owe. You get it back after filing." : pay < 1000000 ? "Below ₹10,000 after TDS, so no advance tax. Pay it when you file." : A.date ? due > 50 ? `Pay ${r0(due)} of it as advance tax by ${fmtD(d, A.date)}.` : `Nothing more is due by ${fmtD(d, A.date)}.` : left > 50 ? "The last advance tax date has passed. Pay it soon to keep the interest low." : "All paid."}</div></div>`;
  const box = (k: "new" | "old", l: string, v: Paise, s: string): string => `<div class="tile ${T.best === k ? "tbest" : ""}"><div class="k">${l}</div><div class="v">${r0(v)}</div><div class="ts">${s}</div>${T.best === k && T.newTax !== T.oldTax ? `<span class="pill good">${r0(Math.abs(T.newTax - T.oldTax))} less</span>` : ""}</div>`;
  return hero + `<div class="card"><b>Which regime costs less</b><div class="g2">${box("new", "New regime", T.newTax, "The usual one")}${box("old", "Old regime", T.oldTax, `After ${r0(T.oldDed)} of deductions`)}</div>${T.best === "old" ? '<p class="cnote">You choose the old regime when you file. Your company may still be cutting tax by the new one.</p>' : ""}</div>` + inc
    + head("How the tax adds up") + `<div class="list">${row("Total tax", `${T.best === "new" ? "New" : "Old"} regime, with 4% cess`, r0(T.tax))}${row("TDS from salary", T.est ? "Cut so far, and still to be cut" : "From your payslips", "− " + r0(T.tds), "taxpay")}${T.credit > 50 ? row("US tax credit", "Limited to the Indian tax on it", "− " + r0(T.credit), "taxint") : ""}<div class="row tap" data-tact="other" role="button" tabindex="0"><div class="main"><div class="t">Other TDS, advance tax, HRA</div><div class="s">${T.other + T.advance > 0 ? "Already paid" : "Tap to add"}</div></div><div class="amt">${T.other + T.advance > 0 ? "− " + r0(T.other + T.advance) : ""}</div>${chev}</div>${row(left < -50 ? "Refund" : "Still to pay", "", r0(Math.abs(left)))}</div>
    <div class="card gflag"><b>Check before you file</b><p class="cnote">This is an estimate, not a tax return. Match it with Form 130 (the new Form 16) and your AIS, or ask a CA. It leaves out rent, surcharge above ₹50 lakh and losses from earlier years, and it's for someone under 60.</p></div>
    <div class="btns"><button class="btn" type="button" data-tact="deds">Old-regime deductions found</button></div>`;
}

const KIND: Record<PayMonth["kind"], [string, string]> = { payslip: ["Payslip", "good"], hand: ["By hand", "good"], estimate: ["Estimate", "warn"], none: ["No salary", "mute"] };
function payHtml(d: MoneyData, S: TState): string {
  const fy = fyOf(d.today), M = payYear(d, fy), T = calc(d, fy), now = ymOf(d.today);
  const add = `<div class="btns">${slipIn("Add a payslip")}<button class="btn" type="button" data-tact="hand">Enter a month by hand</button>${M.length ? '<button class="btn" type="button" data-tact="bonus">Add an expected bonus</button>' : ""}</div>`;
  if (!M.length) return `<div class="card"><b>No payslip yet</b><p class="cnote">Add one and the other months are estimated from it.</p></div>${add}`;
  const L = [...M].reverse(), show = S.tAll ? L : L.filter((m) => m.ym <= now || m.bonusDue).slice(0, 6);
  const sub = (m: PayMonth): string => (m.kind === "none" ? "Not counted" : m.kind === "estimate" ? `${m.bonusDue ? `With an expected bonus of ${money(m.bonusDue)}` : m.ym < now ? "Payslip not added yet" : "Still to come"}` : `Net ${money(m.net)}${m.bank === null ? ", not found in your bank" : Math.abs(m.bank - m.net) <= 100 ? ", matches your bank" : `, your bank got ${money(m.bank)}`}${m.bonus ? ` · bonus ${money(m.bonus)}` : ""}`);
  return `<div class="card"><b>Tax year ${fyL(fy)}</b><div class="kv"><span>Gross pay, bonus included</span><b>${r0(T.salary)}</b><span>Your EPF</span><b>${r0(T.epf)}</b><span>Tax cut (TDS)</span><b>${r0(T.tds)}</b></div></div>${add}
    ${head("Months")}<div class="list">${show.map((m) => `<div class="row tap" data-tpay="${m.ym}" role="button" tabindex="0"><div class="main"><div class="t">${mLabel(m.ym)}</div><div class="s">${sub(m)}</div></div><div class="ccamt"><div class="amt">${r0(m.gross)}</div><span class="pill ${KIND[m.kind][1]}">${KIND[m.kind][0]}</span></div></div>`).join("")}</div>
    ${show.length < 12 ? '<div class="btns"><button class="btn" type="button" data-tact="all">Show all 12 months</button></div>' : ""}<p class="note"><b>March's salary counts in March.</b> Even if it reaches your bank on 1 April, it belongs to this tax year.</p>`;
}

function intHtml(d: MoneyData): string {
  const fy = fyOf(d.today), T = calc(d, fy), I = interestYear(d, fy), U = usDivs(d).filter((x) => fyOf(x.date ?? "") === fy), D = allDivs(d).filter((x) => fyOf(x.t.date ?? "") === fy), hold = (id?: string): GHold | undefined => (id ? d.byId<GHold>("holdings", id) : undefined);
  const us = D.filter((x) => hold(x.hid)?.type === "US Stocks"), ind = D.filter((x) => hold(x.hid)?.type !== "US Stocks");
  const twice = us.some((x) => U.some((u) => u.hold === x.hid && Math.abs(Date.parse(String(u.date)) - Date.parse(String(x.t.date))) <= 5 * 864e5));
  const tot = (v: Paise, s = "Taxed at your slab"): string => `<div class="row"><div class="main"><div class="t">This tax year</div><div class="s">${s}</div></div><div class="amt">${r0(v)}</div></div>`;
  const KD = divTax(d, fy, new Set(allDivs(d).map((x) => x.t.id)));
  const usd = (v: number): string => `$${v.toFixed(2)}`;
  const dr = (x: (typeof D)[number]): string => `<div class="row tap" data-gdiv="${esc(x.t.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(hold(x.hid)?.name ?? (x.t.note || "Dividend"))}</div><div class="s">${fmtD(d, x.t.date ?? "")}${x.hid ? "" : " · no stock linked"}</div></div><div class="amt">${money(num(x.t.amount))}</div></div>`;
  return head("Interest") + `<div class="list">${I.length ? I.map((r) => `<div class="row"><div class="main"><div class="t">${esc(r.of ?? (r.acc ? accName(d, r.acc) : "Other"))}</div><div class="s">${money(r.got)} recorded${r.due > 50 ? ` · about ${r0(r.due)} to come by March` : ""}</div></div><div class="amt">${r0(r.got + r.due)}</div></div>`).join("") + tot(T.interest) : '<div class="empty">No interest recorded this year.</div>'}</div>
    ${head("US dividends")}<div class="list">${U.map((x) => `<div class="row tap" data-tudiv="${esc(x.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(hold(x.hold)?.name ?? "US stock")}</div><div class="s">${fmtD(d, x.date ?? "")} · ${usd(num(x.usd))} at ₹${num(x.rate)} · US tax ${usd(num(x.usTax))}</div></div><div class="amt">${r0(usInr(x))}</div></div>`).join("")}${us.map(dr).join("")}${U.length + us.length ? tot(T.usDiv, "Before US tax, taxed at your slab") : '<div class="empty">None this year.</div>'}</div>
    ${twice ? '<div class="card gflag"><b>One may be counted twice</b><p class="cnote">The same US stock has a dollar dividend and an income entry within a few days. Keep only one of them.</p></div>' : ""}
    <div class="btns"><button class="btn pri" type="button" data-tact="usdiv">Add a US dividend</button></div>
    ${T.usTax > 0 ? `<div class="card"><b>US tax already cut</b><div class="kv"><span>Cut in the US</span><b>${r0(T.usTax)}</b><span>Credit in India</span><b>${r0(T.credit)}</b></div><p class="cnote">The credit is limited to the Indian tax on this income. Claim it with Form 44 (the old Form 67), and list your US shares in Schedule FA.</p></div>` : ""}
    ${head("Indian dividends")}<div class="list">${ind.length ? ind.map(dr).join("") + tot(T.indDiv, KD.more ? `Taxed at your slab. ${money(KD.more)} more than your entries, from Kite's file` : undefined) : '<div class="empty">None this year.</div>'}</div>
    ${KD.full ? `<div class="card"><b>From your Kite shares</b><div class="kv"><span>Full amount, before the companies' tax</span><b>${money(KD.full)}</b><span>Tax already taken</span><b>${money(KD.tds)}</b></div><p class="cnote">The full amount counts as income, also of one still to come. Check the tax with Form 26AS or your AIS: the app works it out from what reached the bank.</p></div>` : ""}
    <div class="btns"><button class="btn" type="button" data-tact="inddiv">Add an Indian dividend</button></div>`;
}

export const taxPage: Page = {
  html(d, h) { const S = h.state() as unknown as TState, fy = fyOf(d.today); if (isNew()) return S.view === "taxpay" ? newSalary(d, calc(d, fy), !!S.tAll) : S.view === "taxint" ? newIncome(d, calc(d, fy)) : newTax(d, calc(d, fy), "go", (epfHubRow(d) + slipHubRow(d)).replace(/data-taxgo/g, "data-go")); return `<div class="gpage">${S.view === "taxpay" ? payHtml(d, S) : S.view === "taxint" ? intHtml(d) : mainHtml(d)}</div>`; },
  after(root) { if (isNew()) restHero(root); },
  act(el, h, redraw) {
    const x = el.dataset, S = h.state() as unknown as TState & { insTab?: string; taxDed?: boolean }, d = h.data();
    if (x.tpay !== undefined) { const m = payYear(d, fyOf(d.today)).find((q) => q.ym === x.tpay); if (m?.bonusDue) bonusForm(m.ym); else handMonth(x.tpay as YM); return; }
    if (x.tudiv !== undefined) { usDivForm(x.tudiv); return; }
    if (x.gdiv !== undefined) { divSheet(x.gdiv); return; }
    switch (x.tact) {
      case "hand": handMonth(); return;
      case "bonus": bonusForm(); return;
      case "usdiv": usDivForm(); return;
      case "inddiv": { const c = divCat(d); txnForm({}, { type: "income", ...(c ? { categoryId: c } : {}) }); if (!c) h.toast(NO_DIVCAT); return; }
      case "other": otherForm(fyOf(d.today)); return;
      case "all": S.tAll = true; redraw(); return;
      case "deds": S.insTab = "tax"; S.taxDed = true; h.go("insights"); return;
    }
    return false;
  },
  change(t) { if (t.id === "slipFile") { const f = t.files?.[0]; t.value = ""; if (f) void payslipFile(f); } },
};
