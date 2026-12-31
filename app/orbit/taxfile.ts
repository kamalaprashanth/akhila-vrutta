/** Wealth › Tax › a year that has ended: File it yourself, and one of its parts (approved 31 Dec 2026). The figures are calc/taxfile.ts's. */
import { html, raw } from "../core/dom.ts";

import type { MoneyData, Rec } from "../modules/money/calc/data.ts";
import { fyOf } from "../modules/money/calc/invest.ts";
import type { TaxYear } from "../modules/money/calc/tax.ts";
import { endedYears, filedRec, fileParts, whole, type FileLine, type FilePart, type PartId } from "../modules/money/calc/taxfile.ts";
import { E } from "../modules/money/ui/env.ts";
import { toast } from "../modules/money/ui/kit.ts";
import type { Page } from "../modules/money/views/pages.ts";
import { big, doneMark, due, gold, monthName, outline, panel, pill, quiet, row, rs, section, segments, stat, tile, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";

export const PART_NAMES: Record<PartId, string> = { sal: "Salary", house: "House", gains: "Capital gains", other: "Other income", abroad: "Income from abroad", ustax: "US tax claimed back", shares: "Shares abroad", paid: "Tax paid" };
const PIC: Record<PartId, [Icon, Tint]> = { sal: ["rupee", "blue"], house: ["house", "pink"], gains: ["line", "aqua"], other: ["coin", "amber"], abroad: ["globe", "blue"], ustax: ["shield", "pink"], shares: ["globe", "aqua"], paid: ["book", "amber"] };
const fyL = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, "0")}`, day = (s: string, year = true): string => `${+s.slice(8)} ${monthName(s.slice(0, 7), year)}`;
/** This year, and the ended ones. */
export function yearPick(d: MoneyData, on: number): string {
  const now = fyOf(d.today), Y = endedYears(d); if (!Y.length) return "";
  return html`<div class="o-chips o-ord" style="--n:0" role="group" aria-label="Tax year">${raw([now, ...Y].map((y) => html`<button type="button" class="o-pick1" data-tfy="${String(y)}" aria-pressed="${String(y === on)}">${fyL(y)}${y === now ? ", this year" : ", ended"}</button>`).join(""))}</div>`;
}
const mark = (p: FilePart): string => (p.filled ? doneMark("Filled in") : p.state === "ready" ? pill("Ready") : p.state === "look" ? due(p.says) : "");
export function newFile(d: MoneyData, fy: number, T: TaxYear): string {
  const P = fileParts(d, fy, T), todo = P.filter((p) => !p.filled && p.state !== "none"), done = P.filter((p) => p.filled).length, need = P.filter((p) => p.filled || p.state !== "none").length, sal = P[0]!.state !== "look" || T.slips > 0, next = todo[0];
  const L = [yearPick(d, fy), html`<section class="o-panel o-total o-sec"><p class="o-lbl">Parts filled in, form ITR-2</p><p class="o-fig">${String(done)} of ${String(need)}</p>${raw(segments(done, need))}<p class="o-mut">The return for ${fyL(fy)}. You type it into the tax site yourself. This page gives you each figure, in order.</p>${raw(sal ? stat("Tax in all, about", rs(T.tax), { sub: `${T.best === "old" ? "Old" : "New"} regime` }) + stat(T.left < -50 ? "Refund, about" : "Left to pay, about", rs(T.left)) : "")}</section>`];
  if (next) L.push(`<div class="o-sec" style="--n:1">${gold(done ? "Open the next part" : `Start with ${next.name}`, html`data-tpart="${next.id}"`)}</div>`);
  L.push(section("First, get these", panel(row(fy >= 2026 ? "Form 130 from your employer" : "Form 16 from your employer", { tile: tile("file", "blue"), sub: fy >= 2026 ? "It was called Form 16 before 2026-27" : "From 2026-27 it is called Form 130" }), row("AIS from the tax site", { tile: tile("list", "aqua"), sub: "The tax office's own list of your income. The return should match it" })), { n: 2 }));
  L.push(section("The parts, in the tax site's order", panel(...P.map((p) => row(p.name, { tile: tile(...PIC[p.id]), subHtml: html`<span>${p.where}${p.state === "look" && !p.filled ? "" : `. ${p.says}`}</span>${raw(mark(p))}`, act: html`data-tpart="${p.id}"` }))), { n: 3 }));
  L.push('<p class="o-mut o-ord" style="padding:0 6px;--n:98">The first time, let a CA check it before you submit. These are estimates from what\'s in the app, not tax advice.</p>');
  return `<div class="o-pg o-one">${L.join("")}</div>`;
}
const line = (l: FileLine): string => { const [a, b] = l.name.split("|"), nm = b ? `${day(a!, false)} to ${day(b)}` : l.name, note = l.note && /^\d{4}-\d\d-\d\d$/.test(l.note) ? `Sold ${day(l.note)}` : l.note ?? "";
  return html`<div class="o-row"><span class="o-grow"><span class="o-mut">${nm}</span><span class="o-amt" style="display:block">${l.v < 0 ? "− " : ""}${rs(l.v)}</span>${raw(note ? html`<span class="o-mut">${note}</span>` : "")}</span><button type="button" class="o-ob sm" data-tcopy="${whole(l.v)}" aria-label="Copy ${nm}, ${whole(l.v)}">Copy</button></div>`; };
export function newPart(d: MoneyData, fy: number, id: PartId, T: TaxYear): string {
  const p = fileParts(d, fy, T).find((x) => x.id === id)!, first = p.groups[0]?.lines ?? [], sum = first.reduce((a, l) => a + l.v, 0), L: string[] = [], add = id === "other" || id === "gains";
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">${p.where}, ${fyL(fy)}</p><p class="o-fig"${raw(first.length ? "" : ' style="font-size:26px"')}>${raw(add && first.length ? big(sum) : first[0] ? big(first[0].v) : html`${p.says}`)}</p><p class="o-mut o-mix">${raw(p.filled ? doneMark("Filled in") : p.state === "look" && first.length ? due(p.says) : "")}<span>${p.foot}</span></p></section>`);
  p.groups.forEach((g, i) => { if (g.lines.length) L.push(section(g.t, panel(...g.lines.map(line)), { n: i + 1 })); });
  if (["abroad", "ustax", "shares"].includes(id) && p.state !== "none") L.push(section("The tables", panel(row("US shares for the return", { tile: tile("globe", "aqua"), sub: "Every line with its dollars and SBI's rate, and an Excel to share", act: html`data-tus="${id}"` })), { n: 5 }));
  if (id === "sal" && p.state === "look") L.push(section("Make it exact", panel(row("Payslips", { tile: tile("rupee", "aqua"), sub: "Add a month's payslip, or type it in", act: 'data-go="taxpay"' })), { n: 5 }));
  if (id === "gains" && p.state === "look") L.push(section("Make it exact", panel(row("Purchase dates", { tile: tile("cal", "amber"), sub: "Add the missing purchase", act: 'data-go="gaindates"' })), { n: 5 }));
  if (!p.groups.length && p.state === "none") L.push(section("", panel(quiet("Nothing to copy here.")), { n: 1 }));
  L.push(`<div class="o-sec" style="--n:8">${p.filled ? outline("Not filled in yet", html`data-tfill="${id}" style="width:100%"`) : gold("Mark this part as filled in", html`data-tfill="${id}"`)}</div>`);
  if (p.groups.length) L.push('<p class="o-mut o-ord" style="padding:0 6px;--n:98">The tax site takes whole rupees, so Copy leaves out the paise.</p>');
  return `<div class="o-pg o-one">${L.join("")}</div>`;
}
interface St { view: string; tFy?: number; tPart?: PartId; caFy?: number; caPart?: string }
/** `year`: works out a tax year (kept by views/tax.ts, with the old regime's deductions). */
export const taxFilePage = (year: (d: MoneyData, fy: number) => TaxYear): Page => ({
  html(d, h) { const S = h.state() as unknown as St, Y = endedYears(d), fy = Y.includes(S.tFy ?? 0) ? S.tFy! : Y[0]!; return S.view === "taxpart" ? newPart(d, fy, S.tPart ?? "sal", year(d, fy)) : newFile(d, fy, year(d, fy)); },
  act(el, h, redraw) {
    const S = h.state() as unknown as St, x = el.dataset, d = h.data(), Y = endedYears(d), fy = Y.includes(S.tFy ?? 0) ? S.tFy! : Y[0]!;
    if (x.tpart) { S.tPart = x.tpart as PartId; h.go("taxpart"); return; }
    if (x.tus) { S.caFy = fy; if (x.tus === "abroad" || x.tus === "ustax" || x.tus === "shares") h.go("usca"); return; }
    if (x.tcopy !== undefined) { const v = x.tcopy; void (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject(new Error())).then(() => { h.toast(`Copied ${v}`); el.textContent = "Copied"; }).catch(() => h.toast(`Couldn't copy. It's ${v}`)); return; }
    if (x.tfill) { const r = filedRec(d, fy), f = { ...(r.filled ?? {}) }, on = !!f[x.tfill]; if (on) delete f[x.tfill]; else f[x.tfill] = Date.now(); E().write([{ c: "settings", r: { ...r, filled: f, updatedAt: Date.now() } as Rec }]); toast(on ? "Marked as not filled in" : "Marked as filled in"); if (on) redraw(); else h.go("taxfile"); return; }
    return false;
  },
});
