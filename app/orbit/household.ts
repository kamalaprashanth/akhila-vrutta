/** Life › Household in the new design (round "Life", approved 31 Dec 2026): the next job, what's due, then appliances, vehicles and lists. */
import { html, raw } from "../core/dom.ts";
import { due, ic, over, panel, quiet, row, rs, section, stat, tile, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";

export type Soon = "late" | "soon" | "";
export interface Job { kind: "job" | "todo" | "vehicle" | "appl"; attr: string; title: string; sub: string; date: string; when: string; soon: Soon }
export interface Homes { all: { id: string; name: string }[]; on: string }
const dayOf = (d: string): string => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
const says = (s: Soon, t: string): string => (s === "late" ? over(t) : s === "soon" ? due(t) : t ? html`<span>${t}</span>` : "");
/** A picture that fits a job's or a thing's name. */
export function homeTile(name: string, kind = ""): string {
  const M: [RegExp, Icon, Tint][] = [[/water|tank|purifier|\bro\b|filter|geyser/i, "drop", "aqua"], [/insur|warrant|amc/i, "shield", "blue"], [/pollution|puc|certificate|permit|fitness/i, "file", "aqua"], [/\bac\b|a\.c\.|air ?con|cooler|fridge|refrigerat|freezer|wash|oven|microwave/i, "fridge", "blue"], [/car|bike|scooter|vehicle|activa/i, "car", "amber"], [/electric|light|inverter|battery|fan\b/i, "bolt", "amber"], [/\btv\b|laptop|computer/i, "laptop", "blue"], [/buy|grocer|shop/i, "cart", "pink"], [/call|phone/i, "bell", "pink"], [/service|repair|fix|plumb/i, "wrench", "aqua"]];
  const m = M.find(([re]) => re.test(name)); return m ? tile(m[1], m[2]) : kind === "todo" ? tile("list", "pink") : kind === "vehicle" ? tile("car", "amber") : kind === "appl" ? tile("fridge", "blue") : tile("house", "amber");
}
const homesHtml = (h: Homes): string => html`<div class="o-chips" role="group" aria-label="Which home">${raw([{ id: "", name: "All homes" }, ...h.all].map((x) => html`<button type="button" class="o-pick1" data-home="${x.id}" aria-pressed="${String(x.id === h.on)}">${x.name}</button>`).join(""))}<button type="button" class="o-pick1" id="addHome">Add a home</button></div>`;
const cols = (L: string[], R: string[]): string => `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
const add = (id: string, t: string): string => html`<button type="button" class="o-link" id="${id}">${t} ›</button>`;

export function newHousehold(o: { homes: Homes; jobs: Job[]; empty: { id: string; name: string }[]; appl: string; veh: string; lists: string }): string {
  const L: string[] = [], R: string[] = [], first = o.jobs[0]; let n = 1;
  const one = (j: Job): string => j.kind === "job" ? html`<div class="o-row">${raw(homeTile(j.title, j.kind))}<span class="o-grow"><span class="o-name">${j.title}</span><span class="o-mut o-mix"><span>${j.sub}</span>${raw(says(j.soon, j.when))}</span></span><span class="o-side"><button type="button" class="o-paid" ${raw(j.attr)} aria-label="Mark done: ${j.title}">Mark done</button></span></div>` : row(j.title, { tile: homeTile(j.title, j.kind), subHtml: html`<span>${j.sub}</span>${raw(says(j.soon, j.when))}`, act: j.attr });
  L.push(`<div class="o-ord" style="--n:0">${homesHtml(o.homes)}</div>`);
  if (first) L.push(html`<section class="o-panel o-total o-sec" style="--n:${String(n++)}"><p class="o-lbl">Next at home</p><p class="o-fig o-word">${first.title}</p><p class="o-mut o-mix">${raw(says(first.soon, first.when))}<span>${dayOf(first.date)}</span></p>${raw(stat("Late or due soon", String(o.jobs.filter((j) => j.soon).length)) + stat("In all", String(o.jobs.length)))}</section>`);
  const later = o.jobs.filter((j) => !j.soon), now = o.jobs.filter((j) => j.soon);
  if (now.length) L.push(section("Due now or soon", panel(...now.map(one)), { countHtml: add("addJob", "Add a job"), n: n++ }));
  if (later.length || !now.length) L.push(section(now.length ? "Later" : "Jobs", panel(...(later.length ? later.map(one) : [quiet("Nothing due. Add the jobs that repeat, like AC service or pest control.")])), { ...(now.length ? { count: String(later.length) } : { countHtml: add("addJob", "Add a job") }), n: n++ }));
  if (o.empty.length) R.push(section("Usual jobs", `<div class="o-panel" style="padding:16px"><p class="o-mut">${o.empty.length === 1 ? html`${o.empty[0]!.name} has no jobs yet.` : `${o.empty.length} homes have no jobs yet.`} Pick the ones that apply.</p><div class="o-chips" style="margin-top:12px">${o.empty.slice(0, 4).map((h) => html`<button class="o-pick1" type="button" data-starter="${h.id}">${h.name}</button>`).join("")}</div></div>`, { n: n++ }));
  R.push(section("More", panel(row("Appliances", { tile: tile("fridge", "blue"), sub: o.appl, href: "#/household/appl" }), row("Vehicles", { tile: tile("car", "amber"), sub: o.veh, href: "#/household/veh" }), row("Lists", { tile: tile("list", "aqua"), sub: o.lists, href: "#/household/lists" })), { n: n++ }));
  return cols(L, R);
}
export interface Thing { attr: string; name: string; sub: string; when: string; soon: Soon }
/** Appliances or vehicles: each group its own list. */
export function newThings(o: { homes?: Homes; groups: [string, Thing[]][]; kind: "appl" | "vehicle"; empty: string; id: string; add: string }): string {
  const G = o.groups.filter(([, l]) => l.length), L: string[] = []; let n = 1;
  if (o.homes) L.push(`<div class="o-ord" style="--n:0">${homesHtml(o.homes)}</div>`);
  if (!G.length) L.push(panel(quiet(o.empty)));
  for (const [t, l] of G) L.push(section(t, panel(...l.map((x) => row(x.name, { tile: homeTile(x.name, o.kind), subHtml: html`<span>${x.sub}</span>${raw(says(x.soon, x.when))}`, act: x.attr }))), { count: String(l.length), n: n++ }));
  L.push(html`<button type="button" class="o-gold o-ord" id="${o.id}" style="--n:${String(n++)}">${o.add}</button>`);
  return `<div class="o-pg o-one">${L.join("")}</div>`;
}
export interface ListItem { id: string; text: string; sub: string; on: boolean; done: boolean }
export function newLists(o: { homes: Homes; list: "todo" | "grocery"; todo: number; grocery: number; open: ListItem[]; done: ListItem[] }): string {
  const line = (i: ListItem): string => html`<div class="o-row"><button type="button" class="o-grow o-txt" data-item="${i.id}"><span class="o-name"${raw(i.done ? ' style="text-decoration:line-through;color:var(--o-soft)"' : "")}>${i.text}</span>${raw(i.sub ? html`<span class="o-mut">${i.sub}</span>` : "")}</button><button type="button" class="o-tick${i.on ? " on" : ""}" data-tick="${i.id}" aria-pressed="${String(i.on)}" aria-label="${i.on ? "Not done" : "Done"}: ${i.text}">${raw(i.on ? ic("tick") : "")}</button></div>`;
  const L = [`<div class="o-ord" style="--n:0">${homesHtml(o.homes)}</div>`, `<div class="o-ord o-chips" style="--n:1" role="group" aria-label="Which list">${([["todo", "To do", o.todo], ["grocery", "Groceries", o.grocery]] as const).map(([k, t, c]) => html`<button type="button" class="o-pick1" data-list="${k}" aria-pressed="${String(o.list === k)}">${t}${c ? `, ${c}` : ""}</button>`).join("")}</div>`,
    html`<form class="o-find o-ord" id="hhAdd" style="--n:2"><label class="o-search"><input id="hhNew" placeholder="${o.list === "todo" ? "Fix the bathroom tap" : "Rice 5 kg"}" aria-label="Add to the list" autocomplete="off"></label><button class="o-ob" type="submit">Add</button></form>`,
    section(o.list === "todo" ? "To do" : "To buy", panel(...(o.open.length ? o.open.map(line) : [quiet(o.list === "todo" ? "Nothing to do." : "Nothing to buy.")])), { n: 3 })];
  if (o.done.length) L.push(section("Done", panel(...o.done.map(line)), { ...(o.list === "grocery" ? { countHtml: '<button class="o-link" type="button" id="clearDone">Clear</button>' } : {}), n: 4 }));
  return `<div class="o-pg o-one">${L.join("")}</div>`;
}

/** One appliance: its warranty, its repeating jobs, and everything done to it with what it came to (drawing App). */
export interface AppliancePage { id: string; name: string; says: string; big: string; over: boolean; soon: string; facts: [string, string][]; note: string; jobs: { id: string; name: string; sub: string; when: string; soon: Soon }[]; done: { what: string; when: string; note: string; cost: number }[]; spent: number; files: number }
export function newAppliance(o: AppliancePage): string {
  const id = o.id;
  return `<div class="o-pg o-one">${html`<section class="o-panel o-total o-sec" style="--n:0"><p class="o-lbl">${o.says}</p><p class="o-fig o-word">${o.big}</p>${raw(o.soon ? html`<p class="o-mix">${raw(due(o.soon))}</p>` : "")}${raw(o.facts.map(([a, b]) => stat(a, b)).join(""))}${raw(o.note ? html`<p class="o-mut">${o.note}</p>` : "")}</section>`}
    ${section("Repeating jobs", panel(...(o.jobs.length ? o.jobs.map((j) => html`<div class="o-row">${raw(homeTile(j.name, "job"))}<span class="o-grow"><span class="o-name">${j.name}</span><span class="o-mut o-mix"><span>${j.sub}</span>${raw(says(j.soon, j.when))}</span></span><span class="o-side"><button type="button" class="o-paid" data-job="${j.id}" aria-label="Mark done: ${j.name}">Done</button></span></div>`) : [quiet("None yet. Add one, like a filter change every 3 months.")])), { countHtml: html`<button type="button" class="o-link" data-apjob="${id}">Add a job</button>`, n: 1 })}
    ${section("Service history", panel(...(o.done.length ? [...o.done.map((x) => row(x.what, { sub: [x.when, x.note].filter(Boolean).join(", "), amount: x.cost ? rs(x.cost) : "No cost noted" })), row("Spent on service", { amount: rs(o.spent), bold: true })] : [quiet("Nothing logged yet.")])), { countHtml: html`<button type="button" class="o-link" data-apsvc="${id}">Log a service</button>`, n: 2 })}
    <div class="o-sec" style="--n:3">${panel(row("Papers", { tile: tile("file", "amber"), sub: o.files ? `${o.files} file${o.files === 1 ? "" : "s"}: bill, warranty card, photos` : "Add the bill and the warranty card", act: html`data-apedit="${id}"` }))}</div>
    <div class="o-sec" style="--n:4"><button type="button" class="o-ob" data-apedit="${id}">Edit</button></div></div>`;
}
