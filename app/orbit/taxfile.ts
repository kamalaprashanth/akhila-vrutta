/** Wealth › Tax › a year that has ended: File it yourself, and one of its parts (approved 31 Dec 2026). The figures are calc/taxfile.ts's. */
import { html, raw } from "../core/dom.ts";

import { num, type MoneyData, type Rec } from "../modules/money/calc/data.ts";
import { ASKS, CUT_LBL, cuts, doneRec, moreInt, otherSales, ownPaid, PAPERS, taxInfo, type CutRec } from "../modules/money/calc/taxdetails.ts";
import { addressForm, asksForm, cutForm, doneForm, employerForm, moreIntForm, ownPaidForm, paperTick, returnShare, saleForm } from "../modules/money/ui/fileforms.ts";
import { fyOf } from "../modules/money/calc/invest.ts";
import type { TaxYear } from "../modules/money/calc/tax.ts";
import { endedYears, filedRec, fileParts, whole, type FileLine, type FilePart, type PartId } from "../modules/money/calc/taxfile.ts";
import { NEW_STD } from "../modules/money/calc/salary.ts";
import { E } from "../modules/money/ui/env.ts";
import { toast } from "../modules/money/ui/kit.ts";
import type { Page } from "../modules/money/views/pages.ts";
import { big, doneMark, due, gold, monthName, outline, panel, pill, quiet, row, rs, section, segments, signed, stat, tile, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";
import { copyText } from "./copy.ts";

export const PART_NAMES: Record<PartId, string> = { sal: "Salary", house: "House", gains: "Capital gains", other: "Other income", free: "Income that isn't taxed", abroad: "Income from abroad", ustax: "US tax claimed back", shares: "Shares abroad", paid: "Tax paid", asks: "Questions" };
const PIC: Record<PartId, [Icon, Tint]> = { sal: ["rupee", "blue"], house: ["house", "pink"], gains: ["line", "aqua"], other: ["coin", "amber"], free: ["shield", "aqua"], abroad: ["globe", "blue"], ustax: ["shield", "pink"], shares: ["globe", "aqua"], paid: ["book", "amber"], asks: ["info", "blue"] };
const fyL = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, "0")}`, day = (s: string, year = true): string => `${+s.slice(8)} ${monthName(s.slice(0, 7), year)}`;
/** This year, and the ended ones. */
export function yearPick(d: MoneyData, on: number): string {
  const now = fyOf(d.today), Y = endedYears(d); if (!Y.length) return "";
  return html`<div class="o-chips o-ord" style="--n:0" role="group" aria-label="Tax year">${raw([now, ...Y].map((y) => html`<button type="button" class="o-pick1" data-tfy="${String(y)}" aria-pressed="${String(y === on)}">${fyL(y)}${y === now ? ", this year" : ", ended"}</button>`).join(""))}</div>`;
}
const mark = (p: FilePart): string => (p.filled ? doneMark("Filled in") : p.state === "ready" ? pill("Ready") : p.state === "look" ? due(p.says) : "");
/** The return as it was accepted, beside the app's own figures (approved drawing, 2 Jan 2027). */
function asFiled(d: MoneyData, fy: number, T: TaxYear): string {
  const F = doneRec(d, fy); if (!F) return fy < fyOf(d.today) ? section("Already filed?", `<button type="button" class="o-ob" data-tdone="1" style="width:100%">Add what the tax office accepted</button><p class="o-mut" style="padding:10px 6px 0">It shows here beside the app's figures, and its losses come off next year's gains.</p>`, { n: 2 }) : "";
  const due0 = num(F.tax) + num(F.late) - num(F.cut) - num(F.paid), has = F.tax !== undefined, std = Math.min(T.salary - T.meal, T.best === "old" ? 5000000 : NEW_STD);
  const rows: [string, number | undefined, number | null][] = [["Salary", F.salary, T.salary > 0 ? T.salary - T.meal - std : 0], ["Other income", F.other, T.interest + T.indDiv + T.usDiv + T.epfInt], ["Tax", F.tax, T.tax], ["Interest for paying late", F.late, null], ["Tax already cut", F.cut, T.tds + T.other], ["You paid", F.paid, T.advance]];
  const cell = rows.filter(([, v]) => v !== undefined).map(([t, v, a]) => row(t, { top: true, amount: rs(v!), subHtml: a === null ? html`<span>Not worked out in the app</span>` : Math.abs(v! - a) < 100 ? html`<span>The same in the app</span>` : Math.abs(v! - a) < 20000 ? html`<span>${`App: ${rs(a)}`}</span>` : due(`App: ${rs(a)}`) }));
  const loss = ([["Short-term losses to carry forward", F.lossSt], ["Long-term losses to carry forward", F.lossLt]] as [string, number | undefined][]).filter(([, v]) => num(v) > 0).map(([t, v]) => row(t, { top: true, amount: rs(num(v)), sub: `They come off gains from ${fyL(fy + 1)}` }));
  return section("As filed", panel(...(has ? [html`<div class="o-row"><span class="o-grow"><span class="o-name">${Math.abs(due0) < 1000 ? "Nothing due" : due0 > 0 ? `${rs(due0)} due` : `${rs(-due0)} refund`}</span><span class="o-mut">${F.on ? `Accepted by the tax office on ${day(F.on)}` : "As on the filed form"}</span></span></div>`] : []), ...cell, ...loss) + '<button type="button" class="o-ob" data-tdone="1" style="width:100%;margin-top:12px">Change</button>', { n: 1 });
}
export function newFile(d: MoneyData, fy: number, T: TaxYear): string {
  const P = fileParts(d, fy, T), todo = P.filter((p) => !p.filled && p.state !== "none"), done = P.filter((p) => p.filled).length, need = P.filter((p) => p.filled || p.state !== "none").length, over = fy < fyOf(d.today), R = filedRec(d, fy), why = [T.salary > 0 ? "a salary" : "", P.find((p) => p.id === "gains")!.state !== "none" ? "gains from what you sold" : "", P.find((p) => p.id === "shares")!.state !== "none" ? "shares abroad" : ""].filter(Boolean), sal = P[0]!.state !== "look" || T.slips > 0, next = todo[0];
  const L = [yearPick(d, fy), doneRec(d, fy)?.tax ? html`<section class="o-panel o-total o-sec"><p class="o-lbl">The return for ${fyL(fy)}, form ITR-2</p><p class="o-fig">Filed</p><p class="o-mut">To correct it, the parts below have every figure to copy.</p></section>` : html`<section class="o-panel o-total o-sec"><p class="o-lbl">Parts filled in, form ITR-2</p><p class="o-fig">${String(done)} of ${String(need)}</p>${raw(segments(done, need))}<p class="o-mut">The return for ${fyL(fy)}${why.length ? `. You have ${why.length > 1 ? `${why.slice(0, -1).join(", ")} and ${why.at(-1)!}` : why[0]!}, so it's this form` : ""}. ${over ? "Type it into the tax site yourself, part by part, or give everything to your CA." : "The year isn't over, so these are the figures so far. You file after 31 March."}</p>${raw(sal && !doneRec(d, fy)?.tax ? stat("Tax in all, about", rs(T.tax), { sub: `${T.best === "old" ? "Old" : "New"} regime` }) + stat(T.left < -50 ? "Refund, about" : "Left to pay, about", rs(T.left)) : "")}</section>`];
  L.push(asFiled(d, fy, T));
  if (next && over && !doneRec(d, fy)?.tax) L.push(`<div class="o-sec" style="--n:1">${gold(done ? "Open the next part" : `Start with ${next.name}`, html`data-tpart="${next.id}"`)}</div>`);
  L.push(section("Papers to have at hand", panel(...PAPERS.map(([k, t, says]) => row(t, { tile: tile("file", R.papers?.[k] ? "aqua" : "blue"), subHtml: html`<span>${says}</span>${raw(R.papers?.[k] ? doneMark("Here") : "")}`, act: html`data-tpaper="${k}"` }))) + '<p class="o-mut" style="padding:10px 6px 0">Tap a paper once you have it.</p>', { n: 4 }));
  L.push(section("Everything in one file", gold("Share Excel", 'data-tshare="xlsx"') + `<div style="margin-top:12px">${outline("Share PDF", 'data-tshare="pdf" style="width:100%"')}</div><p class="o-mut" style="padding:10px 6px 0">Every salary month, sale, dividend, interest and US share with its date, in the form's order, and what's still to check. Good for your CA, or for filing it yourself.</p>`, { n: 5 }));
  L.push(section("The parts, in the tax site's order", panel(...P.map((p) => row(p.name, { tile: tile(...PIC[p.id]), subHtml: html`<span>${p.where}${p.state === "look" && !p.filled ? "" : `. ${p.says}`}</span>${raw(mark(p))}`, act: html`data-tpart="${p.id}"` }))), { n: 3 }));
  L.push('<p class="o-mut o-ord" style="padding:0 6px;--n:98">The first time, let a CA check it before you submit. These are estimates from what\'s in the app, not tax advice.</p>');
  return `<div class="o-pg o-one">${L.join("")}</div>`;
}
const line = (l: FileLine): string => { if (l.txt) return html`<div class="o-row"><span class="o-grow"><span class="o-mut">${l.name}</span><span class="o-name" style="display:block">${l.txt}</span></span><button type="button" class="o-ob sm" data-tcopy="${l.txt}" aria-label="Copy ${l.name}, ${l.txt}">Copy</button></div>`; const [a, b] = l.name.split("|"), nm = b ? `${day(a!, false)} to ${day(b)}` : l.name, note = l.note && /^\d{4}-\d\d-\d\d$/.test(l.note) ? `Sold ${day(l.note)}` : l.note ?? "";
  return html`<div class="o-row"><span class="o-grow"><span class="o-mut">${nm}</span><span class="o-amt" style="display:block">${l.v < 0 ? "− " : ""}${rs(l.v)}</span>${raw(note ? html`<span class="o-mut">${note}</span>` : "")}</span><button type="button" class="o-ob sm" data-tcopy="${whole(l.v)}" aria-label="Copy ${nm}, ${whole(l.v)}">Copy</button></div>`; };
export function newPart(d: MoneyData, fy: number, id: PartId, T: TaxYear): string {
  const p = fileParts(d, fy, T).find((x) => x.id === id)!, first = p.groups[0]?.lines ?? [], sum = first.reduce((a, l) => a + l.v, 0), L: string[] = [], add = id === "other" || id === "gains";
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">${p.where}, ${fyL(fy)}</p><p class="o-fig"${raw(first.length ? "" : ' style="font-size:26px"')}>${raw(add && first.length ? big(sum) : first[0] ? big(first[0].v) : html`${p.says}`)}</p><p class="o-mut o-mix">${raw(p.filled ? doneMark("Filled in") : p.state === "look" && first.length ? due(p.says) : "")}<span>${p.foot}</span></p></section>`);
  p.groups.forEach((g, i) => { if (g.lines.length) L.push(section(g.t, panel(...g.lines.map(line)), { n: i + 1 })); });
  if (["abroad", "ustax", "shares"].includes(id) && p.state !== "none") L.push(section("The tables", panel(row("US shares for the return", { tile: tile("globe", "aqua"), sub: "Every line with its dollars and SBI's rate, and an Excel to share", act: html`data-tus="${id}"` })), { n: 5 }));
  if (id === "sal" && p.state === "look") L.push(section("Make it exact", panel(row("Payslips", { tile: tile("rupee", "aqua"), sub: "Add a month's payslip, or type it in", act: 'data-go="taxpay"' })), { n: 5 }));
  if (id === "gains" && p.state === "look") L.push(section("Make it exact", panel(row("Purchase dates", { tile: tile("cal", "amber"), sub: "Add the missing purchase", act: 'data-go="gaindates"' })), { n: 5 }));
  // what only you know, or a paper says (2 Jan 2027)
  const I = taxInfo(d), more = (t: string, rows: string[], btn: string, at: string): void => { L.push(section(t, (rows.length ? panel(...rows) : "") + `<button type="button" class="o-ob" ${at} style="width:100%${rows.length ? ";margin-top:12px" : ""}">${btn}</button>`, { n: 4 })); };
  const K = cuts(d, fy), cutRow = (c: CutRec): string => row(c.from ?? "", { top: true, amount: rs(num(c.tax)), sub: `${CUT_LBL[c.kind ?? "other"]}, ${day(String(c.date))}. Before tax ${rs(num(c.income))}${c.tan ? `. TAN ${c.tan}` : ""}`, act: html`data-tcut="${c.id}"` });
  if (id === "sal") more("Your employer", I.emp || I.tan ? [...(I.emp ? [line({ name: "Name", v: 0, txt: I.emp })] : []), ...(I.tan ? [line({ name: "TAN", v: 0, txt: I.tan })] : []), ...(I.addr ? [line({ name: "Address", v: 0, txt: I.addr })] : [])] : [], I.emp ? "Change" : "Add your employer's TAN", 'data-temp="1"');
  if (id === "other") more("Tax cut from interest and dividends", K.length ? [row(`${K.length} entered`, { tile: tile("book", "amber"), amount: rs(K.reduce((a, c) => a + num(c.tax), 0)), sub: "Each one is under Tax paid", act: 'data-tpart="paid"' })] : [], "Add from Form 16A", 'data-tcut=""');
  if (id === "other") more("Interest not in your accounts", moreInt(d, fy).map((x) => row(x.from ?? "", { top: true, amount: rs(num(x.amount)), sub: CUT_LBL[x.kind ?? "savings"], act: html`data-tinc="${x.id}"` })), "Add interest from your AIS", 'data-tinc=""');
  if (id === "gains") more("Sold outside your brokers", otherSales(d).filter((x) => fyOf(x.sold!) === fy).map((x) => row(x.name ?? "", { top: true, amount: signed(num(x.got) - num(x.cost)), sub: `Sold ${day(x.sold!)} for ${rs(num(x.got))}`, act: html`data-tsale="${x.id}"` })), "Add something sold, such as a bond", 'data-tsale=""');
  if (id === "shares" && p.state !== "none") more("Addresses", [], "Addresses of companies and brokers", 'data-taddr="1"');
  if (id === "paid") { more("Tax cut by others", K.map(cutRow), "Add from Form 16A", 'data-tcut=""'); more("Tax you paid", ownPaid(d, fy).map((o) => row(o.kind === "advance" ? "Advance tax" : "Self-assessment tax", { top: true, amount: rs(num(o.amount)), sub: `${day(String(o.date))}${o.bsr ? `. BSR ${o.bsr}` : ""}${o.no ? `. Challan ${o.no}` : ""}`, act: html`data-town="${o.id}"` })), "Add a challan", 'data-town=""'); }
  if (id === "asks") { const R = filedRec(d, fy); more("Your answers", [...ASKS.map(([k, q]) => row(q, { top: true, subHtml: R.ans?.[k] ? html`<span>${R.ans[k] === "y" ? "Yes" : "No"}</span>` : due("Not answered") })), row("Bank for a refund", { top: true, subHtml: R.bank ? html`<span>${R.bank}</span>` : due("Not picked") })], "Answer them", 'data-tasks="1"'); }
  if (!p.groups.length && p.state === "none") L.push(section("", panel(quiet("Nothing to copy here.")), { n: 1 }));
  L.push(`<div class="o-sec" style="--n:8">${p.filled ? outline("Not filled in yet", html`data-tfill="${id}" style="width:100%"`) : gold("Mark this part as filled in", html`data-tfill="${id}"`)}</div>`);
  if (p.groups.length) L.push('<p class="o-mut o-ord" style="padding:0 6px;--n:98">The tax site takes whole rupees, so Copy leaves out the paise.</p>');
  return `<div class="o-pg o-one">${L.join("")}</div>`;
}
interface St { view: string; tFy?: number; tPart?: PartId; caFy?: number; caPart?: string }
/** `year`: works out a tax year (kept by views/tax.ts, with the old regime's deductions). */
export const taxFilePage = (year: (d: MoneyData, fy: number) => TaxYear): Page => ({
  html(d, h) { const S = h.state() as unknown as St, Y = [fyOf(d.today), ...endedYears(d)], fy = Y.includes(S.tFy ?? 0) ? S.tFy! : Y[1] ?? Y[0]!; return S.view === "taxpart" ? newPart(d, fy, S.tPart ?? "sal", year(d, fy)) : newFile(d, fy, year(d, fy)); },
  act(el, h, redraw) {
    const S = h.state() as unknown as St, x = el.dataset, d = h.data(), Y = [fyOf(d.today), ...endedYears(d)], fy = Y.includes(S.tFy ?? 0) ? S.tFy! : Y[1] ?? Y[0]!;
    if (x.tpart) { S.tPart = x.tpart as PartId; h.go("taxpart"); return; }
    if (x.tus) { S.caFy = fy; if (x.tus === "abroad" || x.tus === "ustax" || x.tus === "shares") h.go("usca"); return; }
    if (x.tshare) { void returnShare(fy, year(d, fy), x.tshare as "xlsx"); return; }
    if (x.tpaper) { paperTick(fy, x.tpaper); redraw(); return; }
    if (x.temp) { employerForm(); return; }
    if (x.tcut !== undefined) { cutForm(fy, x.tcut || undefined, S.tPart === "other" ? "fd" : "bond"); return; }
    if (x.tdone) { doneForm(fy); return; }
    if (x.tinc !== undefined) { moreIntForm(fy, x.tinc || undefined); return; }
    if (x.town !== undefined) { ownPaidForm(fy, x.town || undefined); return; }
    if (x.tsale !== undefined) { saleForm(fy, x.tsale || undefined); return; }
    if (x.taddr) { addressForm(fy); return; }
    if (x.tasks) { asksForm(fy); return; }
    if (x.tcopy !== undefined) { copyText(x.tcopy, el); return; }
    if (x.tfill) { const r = filedRec(d, fy), f = { ...(r.filled ?? {}) }, on = !!f[x.tfill]; if (on) delete f[x.tfill]; else f[x.tfill] = Date.now(); E().write([{ c: "settings", r: { ...r, filled: f, updatedAt: Date.now() } as Rec }]); toast(on ? "Marked as not filled in" : "Marked as filled in"); if (on) redraw(); else h.go("taxfile"); return; }
    return false;
  },
});
