/** Wealth › EPF, PPF, NPS and Kite in the new design (approved 31 Dec 2026): what's there now at the top, then the page's own parts in the new panels. */
import { html, raw } from "../core/dom.ts";
import type { Paise } from "../modules/money/calc/data.ts";
import { dress } from "../modules/money/views/txlist.ts";
import { big, stat } from "./parts.ts";

/** A line of the top panel: name, value, and words under the name. */
export type Line = [string, string, string?];
export interface Fund {
  label: string; value: Paise; about: string; lines: Line[];
  /** The gold button and the others, as they're tapped (`data-…`). `file`: the box a "load" button opens. */
  main?: [string, string]; acts?: [string, string][]; file?: string;
  /** Said before anything else. */ note?: string;
  tabs?: { attr: string; on: string; all: string[][]; says: string }; body: string;
}
export function newFund(f: Fund): string {
  const L: string[] = [html`<section class="o-panel o-total o-sec"><p class="o-lbl">${f.label}</p><p class="o-fig">${raw(big(f.value))}</p>${raw(f.about ? html`<p class="o-mut">${f.about}</p>` : "")}${raw(f.lines.map(([t, v, s]) => stat(t, v, s ? { sub: s } : {})).join(""))}</section>`]; let n = 1;
  if (f.note) L.push(`<div class="o-sec" style="--n:${n++}"><div class="o-old">${dress(f.note)}</div></div>`);
  if (f.main || f.acts?.length || f.file) L.push(`<div class="o-ord" style="--n:${n++}">${f.main ? html`<button type="button" class="o-gold" ${raw(f.main[0])}>${f.main[1]}</button>` : ""}${f.acts?.length || f.file ? `<div class="o-two"${f.main ? ' style="margin-top:12px"' : ""}>${(f.acts ?? []).map(([a, t]) => html`<button type="button" class="o-ob" ${raw(a)}>${t}</button>`).join("")}${f.file ?? ""}</div>` : ""}</div>`);
  const T = f.tabs, tabs = T ? html`<div class="o-chips" role="group" aria-label="${T.says}">${raw(T.all.map(([k, t]) => html`<button type="button" class="o-pick1" data-${raw(T.attr)}="${k!}" aria-pressed="${String(T.on === k)}">${t!}</button>`).join(""))}</div>` : "";
  return `<div class="o-pg"><div class="o-cols two"><div class="o-col">${L.join("")}</div><div class="o-col">${tabs ? `<div class="o-ord" style="--n:${n++}">${tabs}</div>` : ""}<div class="o-sec" style="--n:${n++}"><div class="o-old">${dress(f.body)}</div></div></div></div></div>`;
}
