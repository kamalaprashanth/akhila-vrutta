/** Life › Records in the new design (round "Life", approved 31 Dec 2026): the names, one name's headings, and the other pages in the new panels. */
import { html, raw } from "../core/dom.ts";
import { due, over, panel, row, section, tile, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";

export interface NameRow { id: string; name: string; sub: string; next: string }
const letter = (n: string, i: number): string => html`<i class="o-tile t-${["blue", "pink", "aqua", "amber"][i % 4]!}"><b>${n.slice(0, 1).toUpperCase()}</b></i>`;
export function newNames(ns: NameRow[], places: number): string {
  const L = ns.length ? [section("People", panel(...ns.map((n, i) => row(n.name, { tile: letter(n.name, i), subHtml: html`<span>${n.sub}</span>${raw(n.next ? due(n.next) : "")}`, href: `#/records/${n.id}` }))), { count: String(ns.length), n: 1 })]
    : [html`<section class="o-panel o-total o-sec"><p class="o-fig o-word">Keep a journal for anyone</p><p class="o-mut">Add a name (Me, Dad), then your own headings under it: details you fill in once, values that change over time, a daily routine, dated entries with files, and lists. You choose every word.</p></section>`];
  L.push('<button type="button" class="o-gold o-ord" id="rcAddName" style="--n:2">Add a name</button>', `<div class="o-sec" style="--n:3">${panel(row("Places and people", { tile: tile("pin", "aqua"), sub: `${places} saved. Phone and address, linked from entries`, href: "#/records/places" }))}</div>`);
  return `<div class="o-pg o-one">${L.join("")}</div>`;
}
export interface HeadRow { href: string; title: string; kind: string; sub: string; off: number }
const PIC: Record<string, [Icon, Tint]> = { details: ["file", "blue"], values: ["line", "aqua"], routine: ["med", "pink"], events: ["cal", "amber"], files: ["clip", "blue"], list: ["list", "aqua"], due: ["clock", "amber"] };
export function newName(o: { id: string; name: string; pins: string; up: { title: string; when: string; late: boolean; href: string }[]; day: boolean; heads: HeadRow[] }): string {
  const L: string[] = [], R: string[] = [], a = (p: string): string => `#/records/${o.id}/${p}`; let n = 1;
  if (o.up.length) L.push(section("Coming up", panel(...o.up.map((u) => row(u.title, { tile: tile("clock", u.late ? "pink" : "amber"), subHtml: u.late ? over(`Was due ${u.when}`) : due(u.when), href: u.href }))), { n: n++ }));
  if (o.pins) L.push(`<div class="o-sec" style="--n:${n++}"><div class="o-old">${o.pins}</div></div>`);
  L.push(section("Headings", panel(...o.heads.map((h) => row(h.title, { tile: tile(...(PIC[h.kind] ?? PIC.list!)), subHtml: html`<span>${h.sub}</span>${raw(h.off ? due(`${h.off} outside your range`) : "")}`, href: h.href })), ...(o.heads.length ? [] : [html`<div class="o-row"><span class="o-mut">No headings yet. Add one: name it in your own words and pick its kind.</span></div>`])), { countHtml: '<button type="button" class="o-link" id="rcAddHead">Add a heading ›</button>', n: n++ }));
  R.push(section(`About ${o.name}`, panel(...(o.day ? [row("Day, week and month", { tile: tile("sunn", "amber"), sub: "What was taken and noted, day by day", href: a("day") })] : []), row("Timeline", { tile: tile("line", "blue"), sub: "Everything dated, newest first, and as a PDF", href: a("timeline") }), row("Summary", { tile: tile("file", "aqua"), sub: "One page to show a doctor or anyone", href: a("summary") }), row("Name and picture", { tile: tile("pencil", "pink"), act: 'id="rcEditName"' })), { n: n++ }));
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
/** Any other Records page: its own lists, in the new panels. */
export const newInner = (body: string): string => `<div class="o-pg o-one"><div class="mv rcv"><div class="o-old" id="rcView">${body}</div></div></div>`;
