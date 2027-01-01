/** Life › Records in the new design (round "Life", approved 31 Dec 2026): the names, one name's headings, and the other pages in the new panels. */
import { html, raw } from "../core/dom.ts";
import { due, outline, over, panel, pill, quiet, row, section, tile, type Tint } from "./parts.ts";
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
/* ---------- a heading's own page: visits, details and files, and the places (drawings RVisits, RDetails, RFiles, RPlaces) ---------- */
const TINTS: Tint[] = ["blue", "pink", "aqua", "amber"];
/** `top`: its picture, kind and Edit; `rest`: what stays in its older form (an open episode's card). */
const headed = (top: string, rest: string, secs: string[], add: string): string => `<div class="o-pg o-one"><div class="o-old">${top}${rest}</div>${secs.join("")}<div class="o-sec" style="--n:9">${add}</div></div>`;
export interface VisitRow { id: string; title: string; when: string; note: string; ep: boolean; more: string; files: number }
const nFiles = (n: number): string => (n ? pill(`${n} file${n === 1 ? "" : "s"}`) : "");
export function newVisits(o: { top: string; open: string; next: { id: string; title: string; when: string; late: boolean; early: boolean }[]; past: VisitRow[]; add: string }): string {
  const L: string[] = [];
  if (o.next.length) L.push(section(o.next.length === 1 ? "Next one" : "Coming up", panel(...o.next.map((e) => row(e.title, { tile: tile("clock", e.late ? "pink" : "amber"), subHtml: `${e.late ? over(`Was due ${e.when}`) : due(e.when)}${e.early ? html`<span>Reminds you a day before</span>` : ""}`, act: html`data-event="${e.id}"` }))), { n: 1 }));
  if (o.past.length) L.push(section("Past entries", panel(...o.past.map((e) => row(e.title, { tile: tile(e.ep ? "clock" : "cal", e.ep ? "pink" : "blue"), subHtml: html`<span>${e.when}</span>${raw(e.note ? html`<span class="o-rnote">${e.note}</span>` : "")}${raw(e.more ? html`<span>${e.more}</span>` : "")}${raw(e.ep ? pill("Episode") : "")}${raw(nFiles(e.files))}`, act: html`data-event="${e.id}"` }))), { count: String(o.past.length), n: 2 }));
  if (!L.length && !o.open) L.push(panel(quiet("No entries yet.")));
  return headed(o.top, o.open, L, o.add);
}
export function newDetails(o: { top: string; who: string; fields: { id: string; label: string; value: string; dated: number; hist: string; pin: boolean }[] }): string {
  const one = (f: (typeof o.fields)[number]): string => html`<div class="o-row"><span class="o-grow"><button type="button" class="o-rval" data-field="${f.id}"><span class="o-mut">${f.label}</span><span class="o-name b">${f.value || "Not filled in"}</span>${raw(f.dated > 1 ? html`<span class="o-mut">${f.dated} dated</span>` : "")}</button><span class="o-acts">${raw(f.hist ? html`<a class="o-link" href="${f.hist}">History</a>` : "")}<button type="button" class="o-link" data-fedit="${f.id}" aria-label="Change the field ${f.label}">Edit</button></span></span><span class="o-side o-pinsw"><span class="o-mut" aria-hidden="true">${f.pin ? "Pinned" : "Not pinned"}</span><button type="button" class="o-swt${f.pin ? " on" : ""}" role="switch" aria-checked="${String(f.pin)}" data-fpin="${f.id}" aria-label="Pin ${f.label} to the top of ${o.who}'s page"></button></span></div>`, n = o.fields.filter((f) => f.pin).length;
  return headed(o.top, "", [o.fields.length ? section("Details", panel(...o.fields.map(one)), { count: n ? `${n} pinned` : "None pinned", n: 1 }) : panel(quiet("No fields yet."))], `${outline("Add a detail", 'id="rcAddField"')}<p class="o-mut o-foot">${html`A pinned detail shows at the top of ${o.who}'s page.`}</p>`);
}
export function newFiles(o: { top: string; docs: { id: string; title: string; when: string; files: number }[]; add: string }): string {
  return headed(o.top, "", [o.docs.length ? section("All files", panel(...o.docs.map((d, i) => row(d.title, { tile: tile("file", TINTS[(i + 3) % 4]!), subHtml: html`<span>${d.when}</span>${raw(nFiles(d.files))}`, act: html`data-doc="${d.id}"` }))), { count: String(o.docs.length), n: 1 }) : panel(quiet("No files yet."))], o.add);
}
export function newPlaces(ps: { id: string; name: string; sub: string; tel: string }[]): string {
  const one = (p: (typeof ps)[number], i: number): string => html`<div class="o-row">${raw(tile("pin", TINTS[(i + 2) % 4]!))}<button type="button" class="o-grow o-rval" data-place="${p.id}"><span class="o-name">${p.name}</span>${raw(p.sub ? html`<span class="o-mut">${p.sub}</span>` : "")}</button>${raw(p.tel ? html`<span class="o-side"><a class="o-link o-nochev" href="tel:${p.tel}" aria-label="Call ${p.name}">Call</a></span>` : "")}</div>`;
  return `<div class="o-pg o-one">${ps.length ? section("Places and people", panel(...ps.map(one)), { count: String(ps.length), n: 1 }) : panel(quiet("None yet. Save a place or person once, then link entries and files to it."))}<div class="o-sec" style="--n:9">${outline("Add a place or person", 'id="rcAddPlace"')}<p class="o-mut o-foot">The address and phone number show when you open one.</p></div></div>`;
}
