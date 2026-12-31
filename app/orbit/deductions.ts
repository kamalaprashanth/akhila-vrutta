/** Wealth › Tax › Deductions in the new design's parts (approved 31 Dec 2026): each section's limit, what's found, and which loans are for a home. The figures are calc/tax.ts's. */
import { html, raw } from "../core/dom.ts";
import type { Paise } from "../modules/money/calc/data.ts";
import { nav } from "./insights.ts";
import { bar, doneMark, panel, quiet, rs, section, stat } from "./parts.ts";

export interface DedPart { name: string; was: string; lim: Paise; got: Paise; parts: [string, Paise][]; note: string }
export function newDeductions(o: { fy: string; planned: boolean; parts: DedPart[]; loans: { id: string; name: string; who: string; on: boolean }[] }): string {
  const one = (p: DedPart, i: number): string => section(p.name, `<div class="o-panel o-bars">${bar(p.was, rs(Math.min(p.got, p.lim)), "", p.lim > 0 ? p.got / p.lim : 0, [2, 4, 1, 0][i] ?? 0, { noteHtml: p.got >= p.lim ? doneMark(`All ${rs(p.lim)} used`) : html`<span>${rs(p.lim - p.got)} more can be claimed, of ${rs(p.lim)}</span>` })}${p.parts.map(([n, v]) => stat(n, rs(v))).join("")}${p.note ? html`<p class="o-mut" style="padding:10px 0 2px;font-weight:400">${p.note}</p>` : ""}</div>`, { n: i + 2 });
  const L = [nav(o.fy, 'data-taxfy="-1"', 'data-taxfy="1"'), html`<section class="o-panel o-total o-sec" style="--n:1"><p class="o-lbl">For the old tax rules only</p><p class="o-fig" style="font-size:calc(24px/var(--ts,1)*min(var(--ts,1),1.35));line-height:1.25">The new rules don't allow these</p><p class="o-mut">Except your employer's NPS. From 1 April 2026 the sections have new numbers, with the same limits. These are found from your entries${o.planned ? ", with the SIPs still planned this year" : ""}, so check them before you file</p></section>`, ...o.parts.map(one)];
  const R = [section("Which loans are for your home?", panel(...(o.loans.length ? o.loans.map((l) => html`<label class="o-row" style="cursor:pointer"><span class="o-grow"><span class="o-name">${l.name}</span><span class="o-mut">${l.who}</span></span><input type="checkbox" class="o-tickin" data-taxhome="${l.id}"${raw(l.on ? " checked" : "")} aria-label="${l.name} is a home loan"></label>`) : [quiet("No bank loans.")])), { n: 7 }), '<p class="o-mut o-ord" style="padding:0 6px;--n:98">A ticked loan\'s principal counts under Section 123 and its interest under home loan interest, for a home you live in. Estimates, not tax advice.</p>'];
  return `<div class="o-pg"><div class="o-cols two"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
