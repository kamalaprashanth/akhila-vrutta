/** Life › Documents in the new design (round "Life", approved 31 Dec 2026): what ends next, what needs a look, then the papers by what they belong to. */
import { html, raw } from "../core/dom.ts";
import { due, gold, ic, outline, over, panel, quiet, row, section, segments, stat, tile, type Tint } from "./parts.ts";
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

/* ---------- the papers of a person, a home, a vehicle, a policy (drawing DPerson) ---------- */
export interface PaperRow { id: string; name: string; sub: string; ends: "" | "soon" | "over"; view: boolean; num: "" | "hidden" | "shown" }
export interface KeyRow { type: string; name: string; years?: { fy: string; label: string; id: string }[] }
export interface OwnerPage {
  name: string; kind: string; sub: string; pic: string; have: number; of: number; n: number;
  missing: KeyRow[]; yearly: KeyRow[]; groups: { name: string; rows: PaperRow[]; all?: string }[]; unneeded: { type: string; name: string }[];
  april: boolean | null; share: { on: boolean; by: string } | null; files: string; add: { type: string; name: string }[]; edit: boolean;
}
const paper = (d: PaperRow, i: number): string => html`<div class="o-row">${raw(tile("file", (["blue", "amber", "aqua", "pink"] as Tint[])[i % 4]!))}<span class="o-grow"><button type="button" class="o-rval" data-doc="${d.id}"><span class="o-name">${d.name}</span>${raw(d.sub ? html`<span class="o-mut">${d.sub}</span>` : "")}</button>${raw(d.num ? html`<span class="o-nums">${raw(d.num === "hidden" ? html`<button type="button" class="o-link" data-shownum="${d.id}" aria-label="Show the number of ${d.name}">Show number</button>` : "")}<button type="button" class="o-link" data-cpnum="${d.id}" aria-label="Copy the number of ${d.name}">Copy</button></span>` : "")}</span>${raw(d.view ? html`<span class="o-side"><button type="button" class="o-link" data-view="${d.id}" aria-label="Open ${d.name}">Open</button></span>` : "")}${raw(d.ends ? "" : html`<span class="o-done" role="img" aria-label="In place"><i>${raw(ic("tick", 16))}</i></span>`)}</div>`;
const years = (k: KeyRow): string => html`<div class="o-row"><span class="o-grow"><span class="o-name">${k.name}</span><span class="o-chips">${raw((k.years ?? []).map((y) => html`<button type="button" class="o-pick1${y.id ? " on" : ""}" ${raw(y.id ? html`data-doc="${y.id}"` : html`data-add="${k.type}" data-year="${y.fy}"`)} aria-label="${k.name} ${y.label}, ${y.id ? "in place" : "add it"}">${y.label}${y.id ? "" : ", add"}</button>`).join(""))}</span></span></div>`;
export function newPapers(o: OwnerPage): string {
  const L: string[] = []; let n = 1; const whose = o.kind === "person" ? `${o.name}'s papers` : "In place";
  L.push(html`<section class="o-panel o-total o-sec" style="--n:0"><div class="o-pic">${raw(o.pic)}<span class="o-grow"><p class="o-lbl">${o.of ? "Main papers in place" : "Papers kept"}</p><p class="o-fig">${o.of ? `${o.have} of ${o.of}` : String(o.n)}</p>${raw(o.sub ? html`<p class="o-mut">${o.sub}</p>` : "")}</span></div>${raw(o.of ? segments(o.have, o.of, `${o.have} of ${o.of} main papers in place`) : "")}</section>`);
  if (o.missing.length) L.push(section("Still to add", panel(...o.missing.map((k) => html`<div class="o-row">${raw(tile("file", "amber"))}<span class="o-grow"><span class="o-name">${k.name}</span><span class="o-acts"><button type="button" class="o-link" data-add="${k.type}" aria-label="Add ${k.name}">Add</button><button type="button" class="o-link" data-na="${k.type}" aria-label="${k.name} is not needed">Not needed</button></span></span></div>`)), { count: String(o.missing.length), n: n++ }));
  if (o.yearly.length || o.april !== null) L.push(section("Every year", panel(...o.yearly.map(years), ...(o.april === null ? [] : [html`<label class="o-row bksw"><span class="o-grow"><span class="o-name">Remind me each April</span><span class="o-mut">${o.april ? "On 10 and 25 April, until this year's receipt is added" : "No warnings, no reminders"}</span></span><input type="checkbox" role="switch" id="dTaxRemind"${raw(o.april ? " checked" : "")}></label>`])), { n: n++ }));
  for (const g of o.groups) L.push(section(g.name || whose, panel(...g.rows.map(paper), ...(g.all ? [row("See all of them", { act: html`data-theirs="${g.all}"` })] : [])), { count: String(g.rows.length), n: n++ }));
  if (!o.missing.length && !o.yearly.length && !o.groups.length) L.push(panel(quiet("No papers yet.")));
  if (o.files) L.push(section("Files from Household", panel(row(o.files, { sub: "Open the appliance in Household", act: 'data-appl="1"' })), { n: n++ }));
  if (o.add.length) L.push(section("Others you can add", panel(html`<div class="o-row"><span class="o-chips">${raw(o.add.map((x) => html`<button type="button" class="o-pick1" data-add="${x.type}">${x.name}</button>`).join(""))}</span></div>`), { n: n++ }));
  if (o.unneeded.length) L.push(section("Not needed", panel(...o.unneeded.map((k) => html`<div class="o-row"><span class="o-grow"><span class="o-name">${k.name}</span></span><span class="o-side"><button type="button" class="o-link" data-need="${k.type}" aria-label="Put ${k.name} back">Put it back</button></span></div>`)), { count: String(o.unneeded.length), n: n++ }));
  if (o.share) L.push(section("Family", panel(o.share.by ? html`<div class="o-row"><span class="o-grow"><span class="o-name">Shared by ${o.share.by}</span><span class="o-mut">You can see it and add papers. Only they can stop sharing it.</span></span></div>`
    : html`<label class="o-row bksw"><span class="o-grow"><span class="o-name">Share with family</span><span class="o-mut" id="dShareSt">${o.share.on ? "Shared: your family sees it and its papers and files, and can add to them. Turn off to take it back." : "Your family will see it, its papers and their files, and can add to them."}</span></span><input type="checkbox" role="switch" id="dShare"${raw(o.share.on ? " checked" : "")}></label>`), { n: n++ }));
  L.push(`<div class="o-sec o-two" style="--n:${n++}">${gold("Add a paper", 'id="dAddHere"')}${o.edit ? outline("Edit", 'id="dEditOwner"') : ""}</div>`);
  return `<div class="o-pg o-one" id="dView">${L.join("")}</div>`;
}
