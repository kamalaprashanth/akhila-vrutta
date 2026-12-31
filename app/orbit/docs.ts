/** Life › Documents in the new design (round "Life", approved 31 Dec 2026): what ends next, what needs a look, then the papers by what they belong to. */
import { html, raw } from "../core/dom.ts";
import { due, over, panel, quiet, row, section, stat, tile, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";

export interface Owned { attr: string; name: string; sub: string; count: string; missing: number; kind: string }
export interface DocsMain {
  query: string; hits: string | null; found: number; quota: string;
  att: { attr: string; title: string; sub: string; level: string }[]; papers: number; missing: number;
  groups: { name: string; add?: { key: string; label: string }; empty: string; rows: Owned[] }[]; headings: string; order: boolean; types: string; hide: string;
}
const PIC: Record<string, [Icon, Tint]> = { person: ["people", "blue"], property: ["house", "pink"], vehicle: ["car", "amber"], appliance: ["fridge", "aqua"], insurance: ["shield", "blue"], account: ["bank", "aqua"], other: ["book", "blue"] };
const old = (x: string): string => (x ? `<div class="mv dv"><div class="o-old">${x}</div></div>` : "");
export const searchBox = (q: string): string => html`<div class="o-find o-ord" style="--n:0"><label class="o-search"><input id="dq" type="search" placeholder="Passport, car papers, 2025" value="${q}" aria-label="Search documents" autocomplete="off"></label></div>`;

export function newDocs(x: DocsMain): string {
  if (x.hits !== null) return `<div class="o-pg o-one">${searchBox(x.query)}${section(x.found ? `${x.found} found` : "Nothing found", old(x.hits), { n: 1 })}</div>`;
  const L: string[] = [searchBox("")], R: string[] = [], first = x.att[0]; let n = 1;
  L.push(html`<section class="o-panel o-total o-sec" style="--n:${String(n++)}"><p class="o-lbl">${first ? "Needs a look first" : "Papers kept"}</p><p class="o-fig${first ? " o-word" : ""}">${first ? first.title : String(x.papers)}</p>${raw(first ? html`<p class="o-mut o-mix">${raw(first.level === "bad" ? over(first.sub) : due(first.sub))}</p>` : "")}${raw((first ? stat("Papers kept", String(x.papers)) : "") + (x.missing ? stat("Property papers missing", String(x.missing)) : ""))}</section>`);
  if (x.quota) L.push(`<div class="o-sec" style="--n:${n++}">${old(x.quota)}</div>`);
  if (x.att.length) L.push(section("Needs a look", panel(...x.att.map((a) => row(a.title, { tile: tile(a.level === "bad" ? "warn" : "clock", a.level === "bad" ? "pink" : "amber"), subHtml: a.level === "bad" ? over(a.sub) : due(a.sub), act: a.attr }))), { count: String(x.att.length), n: n++ }));
  if (x.headings) L.push(`<div class="o-sec" style="--n:${n++}">${old(x.headings)}</div>`);
  for (const g of x.groups) R.push(section(g.name, panel(...(g.rows.length ? g.rows.map((o) => row(o.name, { tile: tile(...(PIC[o.kind] ?? PIC.other!)), subHtml: html`<span>${[o.sub, o.count].filter(Boolean).join(". ")}</span>${raw(o.missing ? due(`${o.missing} missing`) : "")}`, act: o.attr })) : [quiet(g.empty)])), { ...(g.add ? { countHtml: html`<button class="o-link" type="button" data-addowner="${g.add.key}">${g.add.label} ›</button>` } : {}), n: n++ }));
  R.push(section("More", panel(row("Hide details in a file", { tile: tile("eyeoff", "blue"), sub: "Black out names and numbers in a PDF or Excel file before you share it", href: x.hide }), row("Make a heading", { tile: tile("book", "pink"), sub: "Your own place for any papers you like", act: 'data-addowner="other"' }), ...(x.order ? [row("Order of your headings", { tile: tile("list", "aqua"), act: 'id="dOrder"' })] : [])), { n: n++ }));
  if (x.types) R.push(`<div class="o-sec" style="--n:${n++}">${old(x.types)}</div>`);
  L.push(`<button class="o-gold o-ord" type="button" id="addDoc" style="--n:${n++}">Add a paper</button>`);
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
/** One owner's papers, or a heading's: its own lists, in the new panels. */
export const newOwner = (body: string): string => `<div class="o-pg o-one"><div class="mv dv"><div class="o-old" id="dView">${body}</div></div></div>`;
