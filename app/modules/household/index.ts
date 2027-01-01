/**
 * Household: for each home (Money's properties and homes added here), the maintenance that repeats, the
 * appliances with their warranties and files, vehicles (renewals, service, fuel), and the To do and Groceries
 * lists. Same look as Money.
 */

import { guess, ownTile, type OwnLook } from "../../sun/own.ts";
import type { Module } from "../types.ts";
import { isNew } from "../../core/look.ts";
import { newHousehold, newLists, newThings, type Job, type Soon, type Thing, newAppliance } from "../../orbit/household.ts";
import { html, raw } from "../../core/dom.ts";
import { tickTodo, todoOf, todosOf, todoSub, type Todo } from "../habits/todos.ts";
import { ctx } from "../../core/app.ts";
import type { Rec } from "../../core/store.ts";
import { setReminderSource, scheduleReminders } from "../../core/reminders.ts";
import { ensureLayer } from "../../core/ui.ts";
import { startMoney } from "../money/index.ts";
import { dueChip, dueGroups, dueRows, dayLabel, dayOf, homeName, homes, householdNotes, live, everyLabel, serviceOf, type Appliance, type Item, type Reader } from "./data.ts";
import { rs } from "../../orbit/parts.ts";
import { applianceForm, serviceForm, doneForm, homeForm, itemForm, jobForm, starterSheet } from "./forms.ts";
import { mileage, fuelOf, odometer, vehicleDue, vehicleNotes, vehicles, RENEWALS } from "./vehicles.ts";
import { vehicleForm, vehicleSheet } from "./vehforms.ts";

export const ICON = "M4 20V9l8-5 8 5v11M9 20v-6h6v6";

/** Which home, which part, which list: remembered on this device. */
interface View { home: string; tab: "due" | "appl" | "veh" | "lists"; list: "todo" | "grocery" }
const KEY = "av.household";
const view: View = (() => {
  try { return { home: "", tab: "due", list: "todo", ...JSON.parse(localStorage.getItem(KEY) ?? "{}") } as View; } catch { return { home: "", tab: "due", list: "todo" }; }
})();
const keep = (): void => { try { localStorage.setItem(KEY, JSON.stringify(view)); } catch { /* not kept */ } };

export const reader = (): Reader => ({ all: (c) => ctx.store?.all(c) ?? [], get: (c, id) => ctx.store?.get(c, id) });
export const today = (): string => dayOf(new Date());

/** Saves household records and redraws. null moves a record to the trash. */
export function hhWrite(ops: { c: string; r: Rec | null; id?: string }[]): void {
  if (!ctx.store || !ops.length) return;
  ctx.store.writeMany(ops.map((o) => ({ c: o.c, id: o.id ?? o.r!.id, r: o.r ? { ...o.r, updatedAt: Date.now() } : null })));
  redraw();
  scheduleReminders();
}

/** Saves, then runs `then` once the change is on this device (saving encrypts first, so it isn't instant). */
export function hhWriteThen(ops: { c: string; r: Rec | null; id?: string }[], then: () => void): void {
  const store = ctx.store;
  if (!store || !ops.length) return then();
  const ids = new Set(ops.map((o) => `${o.c}/${o.id ?? o.r!.id}`));
  let done = false;
  const off = store.subscribe((ch) => { if (!done && ch.keys.some((k) => ids.has(`${k.c}/${k.id}`))) { done = true; off(); then(); } });
  hhWrite(ops);
}

let rootEl: HTMLElement | null = null;
const redraw = (): void => { if (rootEl && document.body.dataset.mod === "household") draw(rootEl); };

const seg = (items: [string, string, number?][], on: string, attr: string): string =>
  html`<div class="seg" role="group">${items.map(([k, l, n]) => raw(html`<button type="button" data-${raw(attr)}="${k}" aria-pressed="${String(k === on)}">${l}${n != null ? ` · ${n}` : ""}</button>`))}</div>`;
/** Which icon a job gets, from its name. */
const jobIcon = (name: string): string => /\b(ac|a\.c\.|air ?con|cooler|chimney)/i.test(name) ? "snow" : /pest|termite|mosquito/i.test(name) ? "bug" : /tank|water|purifier|ro\b|filter/i.test(name) ? "water" : /clean|paint|wash/i.test(name) ? "clean" : "tool";
const HCOL: Record<string, string> = { job: "hhJobs", veh: "hhVehicles", appl: "hhAppliances", item: "hhItems" }, HEMO: Record<string, string> = { car: "🚗", snow: "❄️", bug: "🐜", water: "💧", clean: "🧹", appl: "🔌", todo: "✅", tool: "🔧" };
/** The thing's own icon and colour, or one that fits its name. */
const tileOf = (attrs: string, name: string, ic: string): string => { const m = /data-(job|veh|appl|item)="([^"]*)"/.exec(attrs); return ownTile((m && ctx.store?.get<Rec & OwnLook>(HCOL[m[1]!]!, m[2]!)) || {}, guess(name, HEMO[ic] ?? "🔧")); };
const row = (attrs: string, t: string, s: string, side: string, cls = "tap", ic = ""): string =>
  html`<div class="row ${cls}" ${raw(attrs)} role="button" tabindex="0">${raw(ic ? (tileOf(attrs, t, ic)) : "")}<div class="main"><div class="t">${t}</div>${raw(s ? html`<div class="s">${s}</div>` : "")}</div>${raw(side)}</div>`;
const chip = ([t, c]: [string, string]): string => html`<span class="due ${c}">${t}</span>`;

/** The words of a due chip, as the new design's pills say them. */
const soonOf = (c: [string, string]): { when: string; soon: Soon } => ({ when: c[1] ? c[0].replace(/^./, (x) => x.toUpperCase()) : c[0], soon: c[1] === "bad" ? "late" : c[1] === "warn" ? "soon" : "" });
const words = (x: string): string => x.replace(/ · /g, ", ");
const homesOf = (r: Reader) => ({ all: homes(r).map((h) => ({ id: h.id, name: h.name })), on: view.home });
function dueTab(r: Reader, t: string): string {
  // vehicles belong to no home: their renewals and service show whichever home is picked
  const veh = vehicleDue(r, t).map((x) => ({ kind: "vehicle" as const, id: x.id, title: x.title, sub: x.sub, date: x.date, late: x.late }));
  const rows = [...dueRows(r, t, view.home || undefined), ...veh].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title)), groups = dueGroups(rows, t);
  const hs = view.home ? homes(r).filter((h) => h.id === view.home) : homes(r);
  const noJobs = hs.filter((h) => !live<{ home: string } & Rec>(r, "hhJobs").some((j) => j.home === h.id));
  const attr = (x: (typeof rows)[number]): string => (x.kind === "job" ? `data-job="${x.id}"` : x.kind === "todo" ? `data-item="${x.id}"` : x.kind === "vehicle" ? `data-veh="${x.id}"` : `data-appl="${x.id}"`);
  const icOf = (x: (typeof rows)[number]): string => (x.kind === "vehicle" ? "car" : x.kind === "todo" ? "todo" : x.kind === "job" ? jobIcon(x.title) : "appl");
  if (isNew()) {
    const A = live<Appliance>(r, "hhAppliances").filter((a) => !view.home || a.home === view.home), over = A.filter((a) => { const e = [a.warrantyTo, a.amcTo].filter((d): d is string => !!d).sort().pop(); return !!e && e < t; }).length, V = vehicles(r), I = [...live<Item>(r, "hhItems").filter((i) => i.list !== "todo"), ...todosOf(r) as Item[]].filter((i) => !i.doneOn), c = (k: string): number => I.filter((i) => i.list === k).length;
    const kind = (k: (typeof rows)[number]["kind"]): Job["kind"] => (k === "job" || k === "todo" || k === "vehicle" ? k : "appl");
    return newHousehold({ homes: homesOf(r), empty: noJobs, jobs: rows.map((x) => ({ kind: kind(x.kind), attr: attr(x), title: x.title, sub: words(x.kind === "todo" && x.sub === "to do" ? "From your list" : x.sub), date: x.date, ...soonOf(dueChip(x, t)) })),
      appl: A.length ? `${A.length} here${over ? `, ${over} out of warranty` : ""}` : "With their warranty and bill", veh: V.length ? V.map((v) => v.name).slice(0, 3).join(", ") : "Insurance, pollution certificate, service and fuel", lists: `${c("todo")} to do, ${c("grocery")} to buy` });
  }
  // what's due now gets a Done (the row's own tap: Mark done)
  const side = (x: (typeof rows)[number], g: string): string => html`<span class="hhside">${raw(chip(dueChip(x, t)))}${raw(x.kind === "job" && !/coming/i.test(g) ? html`<span class="hhgo">Done</span>` : "")}</span>`;
  return html`${raw(groups.map(([g, l]) => html`<div class="sh"><h3 aria-level="2">${g}</h3></div><div class="list">${l.map((x) => raw(row(attr(x), x.title, x.sub, side(x, g), "tap", icOf(x))))}</div>`).join(""))}
    ${raw(!rows.length ? html`<div class="empty">Nothing due${view.home ? " for this home" : ""}. Add the jobs that repeat, like AC service or pest control.</div>` : "")}
    ${raw(noJobs.length ? html`<div class="card hhsuggest"><b>Usual jobs</b><p class="note" style="margin:4px 0 8px">${noJobs.length === 1 ? `${noJobs[0]!.name} has no jobs yet.` : `${noJobs.length} homes have no jobs yet.`} Pick the ones that apply.</p><div class="btns">${noJobs.slice(0, 4).map((h) => raw(html`<button class="btn sm" type="button" data-starter="${h.id}">${h.name}</button>`))}</div></div>` : "")}
    <button class="hhfab" type="button" id="addJob" aria-label="Add a job"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`;
}

/** #/household/appl/<id>: the appliance's own page, in the new design (drawing App). */
const applId = (): string => { const p = location.hash.split("/"); return isNew() && p[1] === "household" && p[2] === "appl" ? decodeURIComponent(p[3] ?? "") : ""; };
const applNow = (): Appliance | undefined => { const id = applId(), a = id && ctx.store ? ctx.store.get<Appliance>("hhAppliances", id) : undefined; return a && !a.deleted ? a : undefined; };
function applPage(r: Reader, a: Appliance, t: string): string {
  const s = serviceOf(r, a.id), long = (d: string): string => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const [k, d] = ([["warranty", a.warrantyTo], ["AMC", a.amcTo]] as [string, string | undefined][]).filter((x): x is [string, string] => !!x[1]).sort((x, y) => y[1].localeCompare(x[1]))[0] ?? ["", ""];
  const files = (ctx.store?.all<{ owner?: { id: string }; deleted?: boolean } & Rec>("files") ?? []).filter((f) => f.owner?.id === a.id && !f.deleted).length, left = d ? Math.round((+new Date(d) - +new Date(t)) / 864e5) : 0;
  return newAppliance({ id: a.id, name: a.name, says: d ? `${a.name}, ${k} ${d < t ? "ended on" : "until"}` : a.name, big: d ? long(d) : "No warranty noted", over: !!d && d < t, soon: !!d && left >= 0 && left <= 60 ? (left ? `Ends in ${left} day${left === 1 ? "" : "s"}` : "Ends today") : "",
    facts: ([["Bought", a.bought ? long(a.bought) : ""], ["Cost", a.price ? rs(a.price) : ""], ["Model", a.model ?? ""], ["At", homeName(r, a.home)], [k === "AMC" ? "Warranty" : "AMC", k === "AMC" ? (a.warrantyTo ? `Until ${long(a.warrantyTo)}` : "") : a.amcTo ? `Until ${long(a.amcTo)}` : ""], ["Service centre", a.service ?? ""]] as [string, string][]).filter(([, v]) => v), note: a.note ?? "",
    jobs: s.jobs.map((j) => { const n = Math.round((+new Date(j.due) - +new Date(t)) / 864e5); return { id: j.id, name: j.name, sub: `${everyLabel(j.every).replace(/^e/, "E")}. Next on ${dayLabel(j.due, t)}`, when: n < 0 ? `${-n} day${n === -1 ? "" : "s"} late` : n === 0 ? "Today" : n <= 14 ? `In ${n} day${n === 1 ? "" : "s"}` : "", soon: n < 0 ? "late" : n <= 14 ? "soon" : "" }; }),
    done: s.done.map((x) => ({ what: x.what, when: long(x.date), note: (x.note ?? "").replace(x.what, "").replace(/^ · /, ""), cost: x.cost ?? 0 })), spent: s.spent, files });
}
function applTab(r: Reader, t: string): string {
  const a = applNow(); if (a) return applPage(r, a, t);
  const list = live<Appliance>(r, "hhAppliances").filter((a) => !view.home || a.home === view.home || !!(a as { sharer?: string }).sharer);
  const cover = (a: Appliance): string | undefined => [a.warrantyTo, a.amcTo].filter((d): d is string => !!d && d >= t).sort().pop();
  const under = list.filter((a) => cover(a)).sort((a, b) => cover(a)!.localeCompare(cover(b)!)), out = list.filter((a) => !cover(a)).sort((a, b) => a.name.localeCompare(b.name));
  const nFiles = (a: Appliance): number => (ctx.store?.all<{ owner?: { id: string }; deleted?: boolean } & Rec>("files") ?? []).filter((f) => f.owner?.id === a.id && !f.deleted).length;
  const sub = (a: Appliance): string => [view.home ? "" : homeName(r, a.home), a.model, a.bought ? `bought ${dayLabel(a.bought, t)}` : "", a.amcTo && a.amcTo >= t ? "AMC" : "", nFiles(a) ? `${nFiles(a)} file${nFiles(a) === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
  const side = (a: Appliance): string => {
    const c = cover(a), w = a.warrantyTo ?? a.amcTo;
    if (c) { const n = Math.round((+new Date(c) - +new Date(t)) / 864e5); return chip([n <= 60 ? `ends ${dayLabel(c, t)}` : `to ${dayLabel(c, t)}`, n <= 60 ? "warn" : ""]); }
    return w ? chip([`ended ${dayLabel(w, t)}`, ""]) : "";
  };
  const block = (h: string, l: Appliance[]): string => (l.length ? html`<div class="sh"><h3 aria-level="2">${h}</h3></div><div class="list">${l.map((a) => raw(row(`data-appl="${a.id}"`, a.name, sub(a), side(a), "tap", "appl")))}</div>` : "");
  if (isNew()) { const th = (a: Appliance): Thing => { const c = cover(a), w = a.warrantyTo ?? a.amcTo, n = c ? Math.round((+new Date(c) - +new Date(t)) / 864e5) : 0; return { attr: `data-appl="${a.id}"`, name: a.name, sub: words(sub(a)), when: c ? `${n <= 60 ? "Ends" : "Until"} ${dayLabel(c, t)}` : w ? `Ended ${dayLabel(w, t)}` : "", soon: c && n <= 60 ? "soon" : "" }; };
    return newThings({ homes: homesOf(r), kind: "appl", groups: [["Under warranty or AMC", under.map(th)], ["Out of warranty", out.map(th)]], empty: "No appliances yet. Add the washing machine, ACs, fridge and so on, with their warranty, bill and warranty card.", id: "addAppl", add: "Add an appliance" }); }
  return html`${raw(block("Under warranty or AMC", under))}${raw(block("Out of warranty", out))}
    ${raw(!list.length ? html`<div class="empty">No appliances yet. Add the washing machine, ACs, fridge… with their warranty, bill and warranty card.</div>` : "")}
    <button class="hhfab" type="button" id="addAppl" aria-label="Add appliance"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`;
}

function vehTab(r: Reader, t: string): string {
  const list = vehicles(r);
  const side = (v: (typeof list)[number]): string => {
    const next = RENEWALS.map(([k]) => v.renew?.[k]).filter((d): d is string => !!d).sort()[0];
    if (!next) return "";
    const n = Math.round((+new Date(next) - +new Date(t)) / 864e5);
    return chip([n < 0 ? "renew" : n <= 60 ? `renew ${dayLabel(next, t)}` : `ok to ${dayLabel(next, t)}`, n < 0 ? "bad" : n <= 60 ? "warn" : ""]);
  };
  const sub = (v: (typeof list)[number]): string => { const odo = odometer(r, v), m = mileage(fuelOf(r, v.id)); return [v.reg, v.model, odo ? `${odo.toLocaleString("en-IN")} km` : "", m ? `${m} km/${v.fuel === "ev" ? "kWh" : "l"}` : ""].filter(Boolean).join(" · "); };
  if (isNew()) return newThings({ kind: "vehicle", groups: [["Your vehicles", list.map((v): Thing => { const next = RENEWALS.map(([k]) => v.renew?.[k]).filter((d): d is string => !!d).sort()[0], n = next ? Math.round((+new Date(next) - +new Date(t)) / 864e5) : 0; return { attr: `data-veh="${v.id}"`, name: v.name, sub: words(sub(v)), when: !next ? "" : n < 0 ? "Something to renew" : n <= 60 ? `Renew by ${dayLabel(next, t)}` : `All fine until ${dayLabel(next, t)}`, soon: !next || n > 60 ? "" : n < 0 ? "late" : "soon" }; })]], empty: "No vehicles yet. Add the car or bike with its insurance, pollution certificate and service; log fuel to see the mileage.", id: "addVeh", add: "Add a vehicle" });
  return html`${raw(list.length ? html`<div class="list">${list.map((v) => raw(row(`data-veh="${v.id}"`, v.name, sub(v), side(v), "tap", "car")))}</div>` : html`<div class="empty">No vehicles yet. Add the car or bike with its insurance, PUC and service schedule; log fuel to see the mileage.</div>`)}
    <button class="hhfab" type="button" id="addVeh" aria-label="Add vehicle"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`;
}

function listsTab(r: Reader, t: string): string {
  // a shared item (family space) shows whatever home is picked: its home may be the other member's
  const all = [...live<Item>(r, "hhItems").filter((i) => i.list !== "todo"), ...todosOf(r) as Item[]].filter((i) => !view.home || !i.home || i.home === view.home || !!(i as { owner?: string }).owner);
  const n = (k: string): number => all.filter((i) => i.list === k && !i.doneOn).length;
  const mine = all.filter((i) => i.list === view.list), open = mine.filter((i) => !i.doneOn).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || b.added.localeCompare(a.added));
  const done = mine.filter((i) => i.doneOn).sort((a, b) => b.doneOn!.localeCompare(a.doneOn!)).slice(0, 15);
  const isOn = (i: Item): boolean => !!i.doneOn || (i as Todo).last === t;   // a repeating one done today can be taken back
  if (isNew()) { const it = (i: Item) => ({ id: i.id, text: i.text, on: isOn(i), done: !!i.doneOn, sub: words([view.home ? "" : homeName(r, i.home), i.doneOn ? `done ${dayLabel(i.doneOn, t)}` : (i as Todo).rep ? todoSub(i as Todo, "", t) : i.due ? `by ${dayLabel(i.due, t)}` : ""].filter(Boolean).join(" · ")) });
    return newLists({ homes: homesOf(r), list: view.list, todo: n("todo"), grocery: n("grocery"), open: open.map(it), done: done.map(it) }); }
  const line = (i: Item): string => html`<div class="row hhitem"><button type="button" class="hhbox ${isOn(i) ? "on" : ""}" data-tick="${i.id}" aria-label="${isOn(i) ? "Not done" : "Done"}: ${i.text}"></button><div class="main tap" data-item="${i.id}" role="button" tabindex="0"><div class="t ${i.doneOn ? "hhdone" : ""}">${i.text}</div><div class="s">${[view.home ? "" : homeName(r, i.home), i.doneOn ? `done ${dayLabel(i.doneOn, t)}` : (i as Todo).rep ? todoSub(i as Todo, "", t) : i.due ? `by ${dayLabel(i.due, t)}` : ""].filter(Boolean).join(" · ")}</div></div></div>`;
  return html`${raw(seg([["todo", "To do", n("todo")], ["grocery", "Groceries", n("grocery")]], view.list, "list"))}
    <form class="hhadd" id="hhAdd"><input id="hhNew" placeholder="${view.list === "todo" ? "Add a to-do… (e.g. fix the bathroom tap)" : "Add groceries… (e.g. rice 5 kg)"}" aria-label="Add to the list" autocomplete="off"><button class="btn" type="submit">Add</button></form>
    ${raw(open.length ? html`<div class="list">${open.map((i) => raw(line(i)))}</div>` : html`<div class="empty">${view.list === "todo" ? "Nothing to do." : "The grocery list is empty."}</div>`)}
    ${raw(done.length ? html`<div class="sh"><h3 aria-level="2">Done</h3><span class="sp"></span>${raw(view.list === "grocery" ? '<button class="btn sm" type="button" id="clearDone">Clear</button>' : "")}</div><div class="list">${done.map((i) => raw(line(i)))}</div>` : "")}`;
}

function draw(root: HTMLElement): void {
  if (!ctx.store) { root.innerHTML = html`<section class="card"><h2>Household</h2><p>Maintenance, appliances with their warranties and bills, and the house lists. Sign in to open it.</p></section>`; return; }
  const r = reader(), t = today(), hs = homes(r);
  if (view.home && !hs.some((h) => h.id === view.home)) view.home = "";
  const chips = html`<div class="hhtop" role="group" aria-label="Which home">${[["", "All homes"], ...hs.map((h) => [h.id, h.name])].map(([k, l]) => raw(html`<button type="button" class="hchip ${k === view.home ? "on" : ""}" data-home="${k}" aria-pressed="${String(k === view.home)}">${l}</button>`))}<button type="button" class="hchip add" id="addHome" aria-label="Add a home">+ Home</button></div>`;
  const body = view.tab === "due" ? dueTab(r, t) : view.tab === "appl" ? applTab(r, t) : view.tab === "veh" ? vehTab(r, t) : listsTab(r, t);
  const scroll = window.scrollY;
  if (isNew()) { root.innerHTML = body; document.body.dataset.drawn = "1"; window.scrollTo(0, scroll); return; }
  root.innerHTML = html`<div class="mv hhv"><div class="wrap" id="hhView">${raw(chips)}<div class="hhbody">${raw(body)}</div></div></div>`;
  window.scrollTo(0, scroll);
}

function onTap(e: Event): void {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-apedit],[data-apsvc],[data-apjob],[data-home],[data-tab],[data-list],[data-job],[data-appl],[data-veh],[data-item],[data-tick],[data-starter],#addJob,#addAppl,#addVeh,#addHome,#clearDone");
  if (!el || !rootEl?.contains(el) || document.body.dataset.mod !== "household") return;
  const d = el.dataset, r = reader();
  if (d.home !== undefined) { view.home = d.home; keep(); return redraw(); }
  if (d.tab) { location.hash = `#/household/${d.tab}`; return; }
  if (d.list) { view.list = d.list as View["list"]; keep(); return redraw(); }
  if (d.job) return doneForm(d.job);
  if (d.appl) { if (isNew()) { location.hash = `#/household/appl/${encodeURIComponent(d.appl)}`; return; } return applianceForm(d.appl); }
  if (d.apedit) return applianceForm(d.apedit);
  if (d.apsvc) return serviceForm(d.apsvc, true);
  if (d.apjob) return jobForm(undefined, r.get<Appliance>("hhAppliances", d.apjob)?.home, d.apjob);
  if (d.veh) return vehicleSheet(d.veh);
  if (d.item) return itemForm(d.item);
  if (d.starter) return starterSheet(d.starter);
  if (d.tick) {
    const i = r.get<Item>("hhItems", d.tick);
    if (i?.list === "todo") hhWrite([{ c: "hhItems", r: tickTodo(todoOf(r, d.tick)!, i.doneOn ?? today()) }]);
    else if (i) hhWrite([{ c: "hhItems", r: { ...i, doneOn: i.doneOn ? undefined : today() } }]);
    return;
  }
  if (el.id === "addJob") return jobForm(undefined, view.home);
  if (el.id === "addAppl") return applianceForm(undefined, view.home);
  if (el.id === "addVeh") return vehicleForm();
  if (el.id === "addHome") return homeForm();
  if (el.id === "clearDone") hhWrite(live<Item>(r, "hhItems").filter((i) => i.list === view.list && i.doneOn).map((i) => ({ c: "hhItems", id: i.id, r: null })));
}
function onKey(e: KeyboardEvent): void {
  const t = e.target as HTMLElement, el = e.defaultPrevented || t.closest("button,a,input,select,textarea") ? null : t.closest<HTMLElement>('[role="button"]');   // a button in a row does its own thing, and one page's listener is enough
  if (el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); el.click(); }
}
function onSubmit(e: Event): void {
  if ((e.target as HTMLElement).id !== "hhAdd") return;
  e.preventDefault();
  const inp = rootEl!.querySelector<HTMLInputElement>("#hhNew")!, text = inp.value.trim();
  if (!text) return;
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  hhWrite([{ c: "hhItems", r: { id, list: view.list, text, ...(view.home ? { home: view.home } : {}), added: today() } as Rec }]);
  rootEl!.querySelector<HTMLInputElement>("#hhNew")?.focus();
}

let started = false;
/** Household's reminders join the phone's (also before the tab is opened). */
export function startHousehold(): void {
  if (started || !ctx.store) return;
  started = true;
  setReminderSource("household", () => [...householdNotes(reader(), new Date()), ...vehicleNotes(reader(), new Date())].map((n) => ({ title: n.title, at: n.at })));
  scheduleReminders();
}

const TABS: [View["tab"], string, string][] = [
  ["due", "Due", "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2"],
  ["appl", "Appliances", "M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM8 6h2"],
  ["veh", "Vehicles", "M5 16l1.5-5h11l1.5 5M4 16h16v3H4zM8 19v.01M16 19v.01"],
  ["lists", "Lists", "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"],
];
export const household: Module = {
  id: "household",
  label: "Household",
  icon: ICON,
  subs: () => TABS.map(([id, label, icon]) => ({ id, label, icon, href: `#/household/${id}` })),
  sub: () => view.tab,
  // in the new design Household opens on its jobs; appliances, vehicles and lists are pages of it, with their own name and arrow
  title: () => applNow()?.name ?? (isNew() ? { due: "Household", appl: "Appliances", veh: "Vehicles", lists: "Lists" }[view.tab] : "Household"),
  back: () => (applNow() ? "#/household/appl" : isNew() && view.tab !== "due" ? "#/household" : ""),
  render(root) {
    // #/household/<tab> picks the tab (the bottom tabs and the side menu link there)
    const want = location.hash.split("/")[2] as View["tab"] | undefined;
    if (isNew() && !want) view.tab = "due";
    if (want && TABS.some(([k]) => k === want) && want !== view.tab) { view.tab = want; keep(); }
    ensureLayer();
    startMoney();   // Money's accounts and categories, for "add the cost to Money"
    startHousehold();
    if (rootEl !== root) {
      rootEl = root;
      root.addEventListener("click", onTap);
      root.addEventListener("keydown", onKey);
      root.addEventListener("submit", onSubmit);
    }
    draw(root);
  },
};
export { view as householdView };
