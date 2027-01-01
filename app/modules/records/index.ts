/**
 * Records (approved design, 11 Dec 2026): for each name, the owner's own headings, in six general kinds (data.ts).
 * Pages: the names; a name (Coming up, its headings, the timeline and the Summary); a heading; a value's history;
 * places and people. Forms are sheets (forms.ts). Only this account sees them.
 */

import { installLines, lineOver } from "../../orbit/line.ts";
import { guess, ownButton, ownTile, type OwnLook } from "../../sun/own.ts";
import type { Module } from "../types.ts";
import { isNew } from "../../core/look.ts";
import { newDetails, newFiles, newInner, newName, newNames, newPlaces, newVisits } from "../../orbit/records.ts";
import { html, raw } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import type { Rec } from "../../core/store.ts";
import { filesOf, saveBlob } from "../../core/files.ts";
import { setReminderSource, scheduleReminders } from "../../core/reminders.ts";
import { ensureLayer, toast } from "../../core/ui.ts";
import { startMoney } from "../money/index.ts";
import {
  dayLabel, dayOf, type Doc, docsOf, type Event as REvent, eventsOf, type Field, fieldsOf, pinned, hasCard, habitFixes, type Head, headsOf, type Item, itemsOf, kindOf, latest, listOf, epSummary, epLines, periodLines, dueOf, dobOf, nextDue, afterNotes, hm, mins, skipsOf, dayParts, takeOn, type Val, dueText, stockLine, skipped, refillOn, leftNow, type Log, logOf, names, offOf, pinLines, places, rangeText, type Reader, recordNotes, type RName, running, show, shownVals, timeline, upcoming, valsOf, yearsSince,
} from "./data.ts";
import { docForm, dueForm, epLogForm, eventForm, fieldForm, headForm, itemForm, listForm, nameForm, placeForm, valueForm, showCard } from "./forms.ts";
import { textPdf } from "./pdf.ts";
import { habitNote, habitTap, noteCheck, noteTime, pastDay } from "./note.ts";
import { dayPage, dayPdf, dayView, shiftDay } from "./dayview.ts";
import { setHabitHooks } from "../habits/index.ts";

export const ICON = "M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7";
// a Records item's or check's pill in Habits (and on Home) opens its note sheet and shows what was noted (22 Dec 2026)
setHabitHooks(habitTap, habitNote);
export const reader = (): Reader => ({ all: (c) => ctx.store?.all(c) ?? [], get: (c, id) => ctx.store?.get(c, id) });
export const today = (): string => dayOf(new Date());

/** Saves records and redraws. null moves a record to the trash. */
export function rcWrite(ops: { c: string; r: Rec | null; id?: string }[]): void {
  if (!ctx.store || !ops.length) return;
  ctx.store.writeMany(ops.map((o) => ({ c: o.c, id: o.id ?? o.r!.id, r: o.r ? { ...o.r, updatedAt: Date.now() } : null })));
  redraw();
  scheduleReminders();
}

let rootEl: HTMLElement | null = null;
const redraw = (): void => { if (rootEl && document.body.dataset.mod === "records") draw(rootEl); };
const route = (): string[] => location.hash.replace(/^#\/records\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
const svg = (d: string): string => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const chev = '<span class="rcchev" aria-hidden="true">›</span>';
/** The page's own actions under the header (its title and back arrow are the shell's: title() and back()). */
const back = (_href: string, _title: string, right = ""): string => (right ? html`<div class="rcact">${raw(right)}</div>` : "");
const fab = (id: string, label: string): string => html`<button class="fab rcfab" type="button" id="${id}" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`;
const spark = (vals: number[]): string => {
  if (vals.length < 2) return "";
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * 100).toFixed(1)},${(26 - ((v - lo) / span) * 24).toFixed(1)}`).join(" ");
  return html`<svg class="rcspark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/></svg>`;
};

/** What fits a heading of each kind, when its words don't say. */
const RC_EMO: Record<string, string> = { details: "🪪", values: "📈", routine: "💊", events: "🗓️", files: "📁", list: "📋", due: "⏰" };

/* ---------- pages ---------- */
function namesPage(r: Reader, t: string): string {
  const ns = names(r), up = upcoming(r, t);
  if (isNew()) return newNames(ns.map((n) => { const hs = headsOf(r, n.id), next = up.find((u) => u.who === n.id); return { id: n.id, name: n.name, sub: `${hs.length} heading${hs.length === 1 ? "" : "s"}`, next: next ? `${next.title}, ${dayLabel(next.date, t)}` : "" }; }), places(r).length);
  return html`${raw(ns.length ? html`<div class="list">${raw(ns.map((n) => { const hs = headsOf(r, n.id), next = up.find((u) => u.who === n.id); return html`<a class="row morow" href="#/records/${n.id}">${raw(((n as OwnLook).icon || (n as OwnLook).pic) ? ownTile(n as OwnLook, "🧑") : html`<span class="moic rcav">${n.name.slice(0, 1).toUpperCase()}</span>`)}<span class="main"><span class="t">${n.name}</span><span class="s">${hs.length} heading${hs.length === 1 ? "" : "s"}${next ? ` · next: ${next.title} · ${dayLabel(next.date, t)}` : ""}</span></span>${raw(chev)}</a>`; }).join(""))}</div>`
      : html`<div class="card rcstart"><b>Keep a journal for anyone</b><p class="note">Add a name (Me, Dad…), then your own headings under it: details you fill in once, values that change over time, a daily routine, dated entries with files, and lists. You choose every word.</p></div>`)}
    <button type="button" class="btn addw" id="rcAddName">+ Add a name</button>
    <div class="list rcplaces"><a class="row morow" href="#/records/places"><span class="moic">${raw(svg("M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"))}</span><span class="main"><span class="t">Places and people</span><span class="s">${String(places(r).length)} saved · phone and address, linked from entries</span></span>${raw(chev)}</a></div>`;
}

function namePage(r: Reader, n: RName, t: string): string {
  const hs = headsOf(r, n.id), up = upcoming(r, t, n.id, 45);
  const row = (h: Head): string => {
    const k = kindOf(h.kind);
    const count = h.kind === "details" || h.kind === "values" ? fieldsOf(r, h.id).length : h.kind === "routine" ? itemsOf(r, h.id).filter((x) => running(x, t)).length : h.kind === "events" ? eventsOf(r, h.id).length : h.kind === "files" ? docsOf(r, h.id).length : h.kind === "due" ? dueOf(r, h.id).length : listOf(r, h.id).length;
    const what = h.kind === "routine" ? `${count} running` : h.kind === "details" ? `${count} field${count === 1 ? "" : "s"}` : String(count);
    const off = h.kind === "values" ? fieldsOf(r, h.id).filter((f) => { const vs = shownVals(r, f); return !!offOf(f, vs[vs.length - 1]); }).length : 0;
    return html`<a class="row morow" href="#/records/${n.id}/h/${h.id}">${raw(ownTile(h as OwnLook, guess(h.title, RC_EMO[h.kind] ?? "📋")))}<span class="main"><span class="t">${h.title}</span><span class="s">${k.label} · ${what}${raw(off ? html` · <b class="rcoff">${String(off)} outside your range</b>` : "")}</span></span>${raw(chev)}</a>`;
  };
  // pinned Details headings as cards (17 Dec 2026)
  const pins = hs.filter((h) => hasCard(r, h)).map((h) => { const ls = pinLines(r, h, t); return html`<div class="card rcpin"><div class="rcpinh"><b>${h.title}</b><button type="button" class="lnk" data-showcard="${h.id}">Show</button></div>${raw(ls.length ? html`<div class="rcpinl">${raw(ls.slice(0, 6).map(([k, v]) => html`<span>${k}: <b>${v}</b></span>`).join(""))}</div>` : html`<a class="note" href="#/records/${n.id}/h/${h.id}">Fill in its fields</a>`)}</div>`; }).join("");
  if (isNew()) { const p = dayParts(r, n.id); return newName({ id: n.id, name: n.name, pins, day: !!(p.items.length || p.fields.length), up: up.slice(0, 4).map((u) => ({ title: u.title, when: dayLabel(u.date, t), late: !!u.late, href: u.href })),
    heads: hs.map((h) => { const c = h.kind === "details" || h.kind === "values" ? fieldsOf(r, h.id).length : h.kind === "routine" ? itemsOf(r, h.id).filter((x) => running(x, t)).length : h.kind === "events" ? eventsOf(r, h.id).length : h.kind === "files" ? docsOf(r, h.id).length : h.kind === "due" ? dueOf(r, h.id).length : listOf(r, h.id).length;
      return { href: `#/records/${n.id}/h/${h.id}`, title: h.title, kind: h.kind, sub: `${kindOf(h.kind).label}, ${c}${h.kind === "routine" ? " running" : ""}`, off: h.kind === "values" ? fieldsOf(r, h.id).filter((f) => { const vs = shownVals(r, f); return !!offOf(f, vs[vs.length - 1]); }).length : 0 }; }) }); }
  return html`${raw(back("#/records", n.name, html`${raw(ownButton("rcNames", n as RName & OwnLook, n.name, "🧑", 52))}<button type="button" class="lnk" id="rcEditName">Edit</button>`))}
    ${raw(pins)}
    ${raw(up.length ? html`<div class="card rcup"><b>Coming up</b>${raw(up.slice(0, 4).map((u) => html`<a class="rcupr${u.late ? " late" : ""}" href="${u.href}"><span>${u.title}</span><span>${u.late ? "was " : ""}${dayLabel(u.date, t)}</span></a>`).join(""))}</div>` : "")}
    <div class="rcquick">${raw((() => { const p = dayParts(r, n.id); return p.items.length || p.fields.length ? html`<a class="btn" href="#/records/${n.id}/day">Day · Week · Month</a>` : ""; })())}<a class="btn" href="#/records/${n.id}/timeline">Timeline</a><a class="btn" href="#/records/${n.id}/summary">Summary</a></div>
    ${raw(hs.length ? html`<div class="list">${raw(hs.map(row).join(""))}</div>` : html`<p class="note">No headings yet. Add one: name it in your own words and pick its kind.</p>`)}
    <button type="button" class="btn addw" id="rcAddHead">+ Add a heading</button>`;
}

function headPage(r: Reader, n: RName, h: Head, t: string): string {
  const top = html`<div class="rcact">${raw(ownButton("rcHeads", h as Head & OwnLook, h.title, guess(h.title, RC_EMO[h.kind] ?? "📋"), 52))}<span class="note">${kindOf(h.kind).label} · ${n.name}</span><button type="button" class="lnk" id="rcEditHead" data-head="${h.id}">Edit</button></div>`;
  const sub = "";
  if (h.kind === "details") {
    const fs = fieldsOf(r, h.id), says = (f: Field): string => { const v = latest(r, f.id); return f.type === "date" && v && /birth|born|dob/i.test(f.label) ? `${show(f, v)}, ${yearsSince(String(v.v), t)} years` : show(f, v); };
    if (isNew()) return newDetails({ top, who: n.name, fields: fs.map((f) => ({ id: f.id, label: f.label, value: says(f), pin: pinned(h, f), dated: f.hist ? valsOf(r, f.id).length : 0, hist: f.hist ? `#/records/${n.id}/f/${f.id}` : "" })) });
    return html`${raw(top)}${raw(sub)}${raw(fs.length ? html`<div class="list">${raw(fs.map((f) => {
      const v = latest(r, f.id), shown = f.type === "date" && v && /birth|born|dob/i.test(f.label) ? `${show(f, v)} · ${yearsSince(String(v.v), t)} years` : show(f, v);
      return html`<div class="row tap" data-field="${f.id}"><div class="main"><div class="t" role="button" tabindex="0">${f.label}${f.hist ? " ⟲" : ""}</div><div class="s">${shown || "Not filled in"}${f.hist && valsOf(r, f.id).length > 1 ? ` · ${String(valsOf(r, f.id).length)} dated` : ""}</div></div>${raw(f.hist ? html`<a class="lnk" href="#/records/${n.id}/f/${f.id}">History</a>` : "")}<button type="button" class="lnk rcfe" data-fedit="${f.id}" aria-label="Change the field ${f.label}">⋯</button></div>`;
    }).join(""))}</div>` : html`<p class="note">No fields yet.</p>`)}<button type="button" class="btn addw" id="rcAddField">+ Add a field</button>`;
  }
  if (h.kind === "values") {
    const fs = fieldsOf(r, h.id);
    return html`${raw(top)}${raw(sub)}${raw(fs.length ? html`<div class="list">${raw(fs.map((f) => {
      const vs = shownVals(r, f), v = vs[vs.length - 1], off = offOf(f, v);
      const what = v ? (f.shape === "pair" ? `${String(v.v)}/${v.v2 ?? "—"}` : String(v.v)) : "—";
      return html`<a class="row" href="#/records/${n.id}/f/${f.id}"><div class="main"><div class="t">${f.label} ${raw(f.unit ? html`<small>${f.unit}</small>` : "")}</div><div class="s">${v ? dayLabel(v.date, t) : f.shape === "calc" ? "Worked out: needs its numbers" : "No values yet"}${v?.tag ? ` · ${v.tag}` : ""}${rangeText(f) ? ` · range ${rangeText(f)}` : ""}${f.shape === "calc" ? " · worked out" : ""}</div></div>${raw(spark(vs.slice(-12).map((x) => Number(x.v))))}<b class="rcv${off ? " rcoff" : ""}">${what}${off === "high" ? " ▲" : off === "low" ? " ▼" : ""}</b></a>`;
    }).join(""))}</div>` : html`<p class="note">Nothing to follow yet. Add what you measure, with its unit and, if you like, your own range.</p>`)}${raw(fab("rcAddField", "Add a value to follow"))}`;
  }
  if (h.kind === "routine") {
    const xs = itemsOf(r, h.id), on = xs.filter((x) => running(x, t)), off = xs.filter((x) => !running(x, t));
    const item = (x: Item): string => { const sl = stockLine(r, x, t); return html`<div class="row tap" data-item="${x.id}" role="button" tabindex="0">${raw(ownTile(x as OwnLook, guess(x.label, "💊")))}<div class="main"><div class="t">${x.label}${raw(x.habit && running(x, t) ? ' <span class="rctag">In Habits</span>' : "")}</div><div class="s">${x.slots.join(", ")} · from ${dayLabel(x.from, t)}${x.until ? ` until ${dayLabel(x.until, t)}` : ""}${x.stopped ? ` · stopped ${dayLabel(x.stopped, t)}` : ""}${sl ? ` · ${sl}` : ""}</div>${raw(noteable(x) && running(x, t) ? html`<div class="hbslots rcnotes">${raw(x.slots.map((z) => { const k = takeOn(r, x.id, z, t); const nt = !k ? "" : k.skip ? "skipped" : k.amt != null ? `${String(k.amt)}${x.amt ? ` ${x.amt}` : ""}` : k.at ? hm(mins(k.at)!) : ""; return html`<button type="button" class="hbslot sm${k && !k.skip ? " on" : ""}" data-note="${x.id}|${z}" aria-label="Note ${x.label} · ${z}${nt ? `: ${nt}` : ""}">${z}${nt ? ` · ${nt}` : ""}</button>`; }).join(""))}</div>` : "")}</div>${raw(chev)}</div>`; };
    const noteable = (x: Item): boolean => x.amt != null || !!Object.keys(x.with ?? {}).length || dayParts(r, h.who).items.some((y) => y.id === x.id);
    // history (approved mockup, 12 Dec 2026): a waterfall per item, newest first, saying what changed; stopped ones folded
    const ev = (l: Log): string => {
      const by = l.by ? html`<div class="s">from an entry</div>` : "", nt = l.note ? html`<div class="s">${l.note}</div>` : "";
      const lines = l.what === "change" && l.ch?.length ? l.ch.map((c) => html`<b>${c.k}</b>${raw(c.a !== undefined || c.b !== undefined ? html`<div class="rcchg"><s>${c.a ?? ""}</s><span aria-label="to"> → </span>${c.b ?? ""}</div>` : "")}`).join("")
        : html`<b>${l.what === "start" ? "Started" : l.what === "stop" ? "Stopped" : "Changed"}</b>${raw(l.sum ? html`<div class="rcchg">${l.sum}</div>` : "")}`;
      return html`<div class="rcd">${dayLabel(l.date, t)}</div><div class="rcrail"><i class="${l.what === "start" ? "f" : ""}"></i></div><div class="rcev">${raw(lines)}${raw(nt)}${raw(by)}</div>`;
    };
    // stock, refill, end and skipped (step 3, approved mockup 17 Dec 2026)
    const stockBox = (x: Item): string => {
      const left = leftNow(r, x, t), rf = refillOn(r, x, t), sk = skipped(r, x, t), rows: string[] = [];
      if (left != null) {
        const pct = x.left ? Math.max(0, Math.min(100, Math.round((left / x.left) * 100))) : 0;
        rows.push(html`<div class="rcsrow"><span>Stock</span><b>${stockLine(r, x, t)}</b></div><div class="rcbar" role="img" aria-label="${String(pct)}% left"><i style="width:${String(pct)}%"></i></div>`);
      }
      if (rf) rows.push(html`<div class="rcsrow"><span>Refill reminder</span><span>at ${String(x.alert)} left · ${rf <= t ? "now" : dayLabel(rf, t)}</span></div>`);
      if (x.until) rows.push(html`<div class="rcsrow"><span>Ends</span><span>till ${dayLabel(x.until, t)}</span></div>`);
      if (x.habit) rows.push(html`<div class="rcsrow"><span>Skipped this month</span><span>${sk.length ? `${String(sk.length)} · ${sk.map((k) => `${dayLabel(k.d, t)}${k.slots.length ? ` ${k.slots.join(", ").toLowerCase()}` : ""}`).join("; ")}` : "none"}</span></div>`);
      return rows.length ? html`<div class="rcstock">${raw(rows.join(""))}</div>` : "";
    };
    const fall = (x: Item): string => {
      const ls = logOf(r, x.id); if (!ls.length) return "";
      const run = running(x, t), sl = stockLine(r, x, t);
      const head = html`<div class="rcfhead">${raw(ownTile(x as OwnLook, guess(x.label, "💊"), 40))}<div class="main"><div class="t">${x.label}<span class="rcbadge${run ? "" : " off"}">${run ? "Running" : "Stopped"}</span></div><div class="s">${run ? `${x.slots.join(", ")}${sl ? ` · ${sl}` : ""}` : `${dayLabel(x.from, t)} to ${dayLabel(x.stopped ?? x.until ?? t, t)}`}</div></div></div>`;
      // folded (approved, 16 Dec 2026): the latest change in one line; open, the last 3, then Show older
      const l0 = ls[0]!, what0 = l0.what === "change" && l0.ch?.length ? l0.ch.map((c) => c.k).join(", ") : l0.what === "start" ? "started" : l0.what === "stop" ? "stopped" : "changed";
      const last = html`<div class="s rclast">Last: ${dayLabel(l0.date, t)} · ${what0} · ${String(ls.length)} ${ls.length === 1 ? "entry" : "entries"}</div>`;
      const all = histMore.has(x.id), shown = all ? ls : ls.slice(0, 3);
      const body = html`${raw(run ? stockBox(x) : "")}<div class="rctl rcwf">${raw(shown.map(ev).join(""))}</div>${raw(!all && ls.length > 3 ? html`<button type="button" class="lnk rcmore" data-histmore="${x.id}">Show ${String(ls.length - 3)} older</button>` : "")}`;
      return html`<details class="card rcfall" data-hist="${x.id}" ${raw(histOpen.has(x.id) ? "open" : "")}><summary>${raw(head)}${raw(last)}</summary>${raw(body)}</details>`;
    };
    const hist = [...xs].filter((x) => logOf(r, x.id).length).sort((a, b) => Number(running(b, t)) - Number(running(a, t)) || (logOf(r, b.id)[0]?.date ?? "").localeCompare(logOf(r, a.id)[0]?.date ?? ""));
    return html`${raw(top)}${raw(sub)}
      ${raw(on.length ? html`<div class="sh"><h3 aria-level="2">Running</h3></div><div class="list">${raw(on.map(item).join(""))}</div>` : html`<p class="note">Nothing running.</p>`)}
      ${raw(off.length ? html`<details class="rcold"><summary>Stopped or ended · ${String(off.length)}</summary><div class="list">${raw(off.map(item).join(""))}</div></details>` : "")}
      ${raw(hist.length ? html`<div class="sh"><h3 aria-level="2">History</h3></div>${raw(hist.map(fall).join(""))}` : "")}
      ${raw(fab("rcAddItem", "Add an item"))}`;
  }
  if (h.kind === "events") {
    const all = eventsOf(r, h.id), pl = new Map(places(r).map((p) => [p.id, p.name]));
    // an open episode is a card on top (step 5, approved mockup 17 Dec 2026); ended, it joins the timeline
    const open = all.filter((e) => e.ep && !e.end), es = all.filter((e) => !(e.ep && !e.end));
    const epCard = (e: REvent): string => { const sm = epSummary(e, t); return html`<div class="card rcep"><div class="rcsrow"><b class="tap" data-event="${e.id}" role="button" tabindex="0">Episode · ${e.title}</b><span>since ${dayLabel(e.date, t)}</span></div>
      ${raw(sm.map(([k, v]) => html`<div class="rcsrow"><span>${k}</span><span>${v}</span></div>`).join("") || html`<p class="note">Nothing logged yet.</p>`)}
      <div class="btns"><button type="button" class="btn pri sm" data-eplog="${e.id}">+ Add</button><button type="button" class="btn sm" data-epend="${e.id}">End episode</button>${raw(e.log?.length ? html`<button type="button" class="btn sm" data-eppdf="${e.id}">Save as PDF</button>` : "")}</div></div>`; };
    if (isNew()) {
      // what's next: each entry's own next date, unless a newer entry came on or after it
      const next = all.filter((e) => e.next && !all.some((x) => x.id !== e.id && x.date > e.date && x.date >= e.next!)).sort((a, b) => a.next!.localeCompare(b.next!));
      return newVisits({ top, open: open.map(epCard).join(""), next: next.map((e) => ({ id: e.id, title: e.nextWhat || `After ${e.title}`, when: dayLabel(e.next!, t), late: e.next! < t, early: !!e.early })), add: html`<button type="button" class="o-ob" id="rcAddEvent">Add an entry</button>`,
        past: es.map((e) => ({ id: e.id, title: e.title, when: `${dayLabel(e.date, t)}${e.ep && e.end ? ` to ${dayLabel(e.end, t)}` : ""}${e.place && pl.get(e.place) ? `, ${pl.get(e.place)!}` : ""}`, note: e.notes?.split("\n")[0] ?? "", ep: !!e.ep, more: e.ep ? epSummary(e, t).map(([k, v]) => `${k} ${v}`).join(", ") : "", files: filesOf({ c: "rcEvents", id: e.id }).length })) });
    }
    return html`${raw(top)}${raw(sub)}${raw(open.map(epCard).join(""))}${raw(es.length ? html`<div class="rctl">${raw(es.map((e) => { const nf = filesOf({ c: "rcEvents", id: e.id }).length; return html`<div class="rctle tap" data-event="${e.id}" role="button" tabindex="0"><span class="rcdot" aria-hidden="true"></span><div class="s">${dayLabel(e.date, t)}${e.place ? ` · ${pl.get(e.place) ?? ""}` : ""}</div><b>${e.title}</b>${raw(e.notes ? html`<div class="s">${e.notes.split("\n")[0]}</div>` : "")}${raw(e.ep ? html`<div class="s">${`Episode${e.end ? ` till ${dayLabel(e.end, t)}` : ""}`}${epSummary(e, t).map(([k, v]) => ` · ${k} ${v}`).join("")}</div>` : "")}<div class="s">${[nf ? `${nf} file${nf === 1 ? "" : "s"}` : "", e.next ? `next ${dayLabel(e.next, t)}${e.early ? " · remind 1 day before" : ""}` : ""].filter(Boolean).join(" · ")}</div></div>`; }).join(""))}</div>` : html`<p class="note">No entries yet.</p>`)}${raw(fab("rcAddEvent", "Add an entry"))}`;
  }
  if (h.kind === "files") {
    const ds = docsOf(r, h.id), pl = new Map(places(r).map((p) => [p.id, p.name]));
    if (isNew()) return newFiles({ top, docs: ds.map((d) => ({ id: d.id, title: d.title, when: `${dayLabel(d.date, t)}${d.place && pl.get(d.place) ? `, ${pl.get(d.place)!}` : ""}`, files: filesOf({ c: "rcDocs", id: d.id }).length })), add: html`<button type="button" class="o-ob" id="rcAddDoc">Add a file</button>` });
    return html`${raw(top)}${raw(sub)}${raw(ds.length ? html`<div class="list">${raw(ds.map((d) => { const nf = filesOf({ c: "rcDocs", id: d.id }).length; return html`<div class="row tap" data-doc="${d.id}" role="button" tabindex="0"><div class="main"><div class="t">${d.title}</div><div class="s">${dayLabel(d.date, t)}${d.place ? ` · ${pl.get(d.place) ?? ""}` : ""}</div></div><span class="s">${nf} file${nf === 1 ? "" : "s"}</span>${raw(chev)}</div>`; }).join(""))}</div>` : html`<p class="note">No files yet.</p>`)}${raw(fab("rcAddDoc", "Add files"))}`;
  }
  if (h.kind === "due") {
    // items due by a date, an age or every so often (step 5, approved mockup 17 Dec 2026): soonest first, done ones last
    const dob = dobOf(r, h.who), xs = dueOf(r, h.id).map((x) => ({ x, nd: nextDue(x, dob) }));
    xs.sort((a, b) => (a.nd ?? "9999").localeCompare(b.nd ?? "9999") || a.x.label.localeCompare(b.x.label));
    const needDob = !dob && xs.some((e) => e.x.how === "age");
    return html`${raw(top)}${raw(sub)}${raw(needDob ? html`<p class="note">Add a "Date of birth" date field under a Details heading for ${n.name} to work out the ages.</p>` : "")}${raw(xs.length ? html`<div class="list">${raw(xs.map(({ x, nd }) => { const w = dueText(x, nd, t); return html`<div class="row tap" data-due="${x.id}" role="button" tabindex="0"><div class="main"><div class="t">${x.label}</div>${raw(x.note ? html`<div class="s">${x.note}</div>` : "")}</div><span class="s rcdue${w.late ? " late" : ""}">${w.text}</span>${raw(chev)}</div>`; }).join(""))}</div>` : html`<p class="note">Nothing listed yet. Add what's due once, by a date, an age or how often, and it shows on the Dashboard when it's due.</p>`)}${raw(fab("rcAddDue", "Add something due"))}`;
  }
  const ls = listOf(r, h.id);
  return html`${raw(top)}${raw(sub)}${raw(ls.length ? html`<div class="list">${raw(ls.map((x) => html`<div class="row tap" data-list="${x.id}" role="button" tabindex="0"><div class="main"><div class="t">${x.label}</div>${raw(x.note ? html`<div class="s">${x.note}</div>` : "")}</div></div>`).join(""))}</div>` : html`<p class="note">Nothing on the list yet.</p>`)}${raw(fab("rcAddList", "Add to the list"))}`;
}

function fieldPage(r: Reader, n: RName, f: Field, t: string): string {
  const vs = shownVals(r, f), docs = new Map(r.all<Doc>("rcDocs").map((d) => [d.id, d.title]));
  // a pair draws both numbers (17 Dec 2026)
  const nums = vs.map((v) => Number(v.v)).filter(Number.isFinite), nums2 = f.shape === "pair" ? vs.map((v) => Number(v.v2)).filter(Number.isFinite) : [];
  const lo = Math.min(...nums, ...nums2, f.lo ?? Infinity, f.lo2 ?? Infinity), hi = Math.max(...nums, ...nums2, f.hi ?? -Infinity, f.hi2 ?? -Infinity), span = hi - lo || 1;
  const y = (v: number): number => 46 - ((v - lo) / span) * 40;
  if (isNew()) installLines();
  const seen = vs.filter((v) => Number.isFinite(Number(v.v))).slice(-24), day = (d: string): string => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const chart = isNew() ? (seen.length > 1 && f.type !== "text" ? lineOver({ aria: `${f.label} over time`, ticks: seen.map((v) => day(v.date)), full: seen.map((v) => dayLabel(v.date, t)), lines: [{ name: f.label, color: "#2F56D0", v: seen.map((v) => Number(v.v)), says: seen.map((v) => show(f, v)) }, ...(f.shape === "pair" ? [{ name: "Second number", color: "#C22E6E", v: seen.map((v) => (Number.isFinite(Number(v.v2)) ? Number(v.v2) : null)), says: seen.map((v) => show(f, v)) }] : [])], foot: `${rangeText(f) ? `Your range is ${rangeText(f)}. ` : ""}Tap a point for its value. The scale doesn't start at zero.` }) : "") : nums.length > 1 && f.type !== "text" ? html`<svg class="rcchart" viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true">${raw(f.lo != null && f.hi != null ? html`<rect class="band" x="0" y="${y(f.hi).toFixed(1)}" width="100" height="${(y(f.lo) - y(f.hi)).toFixed(1)}"/>` : "")}<polyline points="${nums.map((v, i) => `${((i / (nums.length - 1)) * 100).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>${raw(nums2.length > 1 ? html`<polyline class="two" points="${nums2.map((v, i) => `${((i / (nums2.length - 1)) * 100).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>` : "")}</svg>` : "";
  const h = r.get<Head>("rcHeads", f.head);
  return html`<div class="rcact"><span class="note">${h?.title ?? ""}${rangeText(f) ? ` · your range ${rangeText(f)}` : ""}</span><button type="button" class="lnk" data-fedit="${f.id}">Edit</button></div>
${raw(chart)}
    ${raw(f.shape === "calc" ? html`<p class="note">Worked out: ${f.formula ?? ""}</p>` : "")}
    ${raw(vs.length ? html`<div class="list">${raw([...vs].reverse().map((v) => { const off = offOf(f, v); return html`<div class="row${f.shape === "calc" ? "" : " tap"}" ${raw(f.shape === "calc" ? "" : html`data-val="${v.id}" role="button" tabindex="0"`)}><div class="main"><div class="t">${dayLabel(v.date, t)}</div>${raw(v.src && docs.get(v.src) ? html`<div class="s">from “${docs.get(v.src)!}”</div>` : "")}${raw(v.tag ? html`<div class="s">${v.tag}</div>` : "")}${raw(v.slot || v.at ? html`<div class="s">${[v.slot ?? "", v.at ? hm(mins(v.at)!) : ""].filter(Boolean).join(" · ")}</div>` : "")}</div><b class="rcv${off ? " rcoff" : ""}">${show(f, v)}${off === "high" ? " ▲" : off === "low" ? " ▼" : ""}</b></div>`; }).join(""))}</div>` : html`<p class="note">${f.shape === "calc" ? "Nothing to work out yet: add values to the fields it uses." : "No values yet."}</p>`)}
    ${raw((() => { const sk = skipsOf(r, f.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10); return sk.length ? html`<p class="rcsec">Skipped</p><div class="list">${raw(sk.map((v) => html`<div class="row tap" data-val="${v.id}" role="button" tabindex="0"><div class="main"><div class="t">${dayLabel(v.date, t)}</div><div class="s">${v.slot ?? ""}</div></div><span class="note">${v.skip ?? ""}</span></div>`).join(""))}</div>` : ""; })())}
    ${raw(f.shape === "calc" ? "" : fab("rcAddVal", "Add a value"))}`;
}

/** The period for the timeline's PDF: the last 3 months unless changed. */
const period = { from: "", to: "" };
function timelinePage(r: Reader, n: RName, t: string): string {
  const ls = timeline(r, n.id);
  if (!period.to) { period.to = t; const d = new Date(+t.slice(0, 4), +t.slice(5, 7) - 4, +t.slice(8, 10)); period.from = `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
  return html`${raw(back(`#/records/${n.id}`, `${n.name} · timeline`))}
    <div class="card rcperiod"><div class="grid2"><div class="f"><label for="rcFrom">From</label><input type="date" id="rcFrom" value="${period.from}"></div><div class="f"><label for="rcTo">To</label><input type="date" id="rcTo" value="${period.to}"></div></div>
      <button type="button" class="btn" id="rcTlPdf">Save this period as a PDF</button></div>${raw(ls.length ? html`<div class="rctl">${raw(ls.slice(0, 200).map((l) => html`<a class="rctle" href="${l.href}"><span class="rcdot" aria-hidden="true"></span><div class="s">${dayLabel(l.date, t)} · ${l.head.title}</div><b>${l.title}</b>${raw(l.sub ? html`<div class="s">${l.sub}</div>` : "")}</a>`).join(""))}</div>` : html`<p class="note">Nothing dated yet.</p>`)}`;
}

/** What the Summary shows: fields marked for it, and headings marked for it (List items, what's running, latest values). */
function summaryLines(r: Reader, n: RName, t: string): [string, string][] {
  const out: [string, string][] = [];
  for (const h of headsOf(r, n.id)) {
    for (const f of fieldsOf(r, h.id)) if (f.sum || (h.sum && h.kind === "values")) { const vs = shownVals(r, f), v = h.kind === "values" ? vs[vs.length - 1] : latest(r, f.id); if (v) out.push([f.label, `${show(f, v)}${h.kind === "values" ? ` (${dayLabel(v.date, t)})` : ""}${f.type === "date" && /birth|born|dob/i.test(f.label) ? ` · ${yearsSince(String(v.v), t)} years` : ""}`]); }
    if (!h.sum) continue;
    if (h.kind === "due") { const dob = dobOf(r, n.id), l = dueOf(r, h.id).map((x) => ({ x, nd: nextDue(x, dob) })).filter((e) => e.nd).sort((a, b) => a.nd!.localeCompare(b.nd!)); if (l.length) out.push([h.title, l.map((e) => `${e.x.label} · ${dayLabel(e.nd!, t)}`).join("; ")]); }
    if (h.kind === "list") { const l = listOf(r, h.id); if (l.length) out.push([h.title, l.map((x) => x.label + (x.note ? ` (${x.note})` : "")).join(", ")]); }
    if (h.kind === "routine") { const l = itemsOf(r, h.id).filter((x) => running(x, t)); if (l.length) out.push([h.title, l.map((x) => `${x.label} · ${x.slots.join(", ")}`).join("; ")]); }
    if (h.kind === "events") { const e = eventsOf(r, h.id)[0]; if (e) out.push([h.title, `${e.title}, ${dayLabel(e.date, t)}${e.next ? ` · next ${dayLabel(e.next, t)}` : ""}`]); }
  }
  return out;
}
function summaryPage(r: Reader, n: RName, t: string): string {
  const ls = summaryLines(r, n, t);
  return html`${raw(back(`#/records/${n.id}`, `Summary · ${n.name}`, html`<button type="button" class="lnk" id="rcPdf">PDF</button>`))}
    ${raw(ls.length ? html`<div class="card"><dl class="kv rcsum">${raw(ls.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`).join(""))}</dl></div>` : "")}
    <p class="note">${ls.length ? "Choose what shows here" : "Nothing chosen yet. Choose what shows here"}: open a field or a heading's Edit and tick "Show on the Summary".</p>`;
}

function placesPage(r: Reader): string {
  const ps = places(r);
  if (isNew()) {
    const t = today(), es = r.all<REvent>("rcEvents").filter((e) => !e.deleted);
    return newPlaces(ps.map((p) => { const at = es.filter((e) => e.place === p.id), nx = at.map((e) => e.next ?? "").filter((d) => d >= t).sort()[0]; return { id: p.id, name: p.name, sub: [p.note?.split("\n")[0] ?? "", at.length ? `${at.length} visit${at.length === 1 ? "" : "s"}` : "", nx ? `next on ${dayLabel(nx, t)}` : ""].filter(Boolean).join(", "), tel: p.phone?.replace(/[^\d+]/g, "") ?? "" }; }));
  }
  return html`${raw(back("#/records", "Places and people"))}${raw(ps.length ? html`<div class="list">${raw(ps.map((p) => html`<div class="row tap" data-place="${p.id}"><div class="main"><div class="t" role="button" tabindex="0">${p.name}</div><div class="s">${[p.phone, p.address?.split("\n")[0]].filter(Boolean).join(" · ")}</div></div>${raw(p.phone ? html`<a class="lnk" href="tel:${p.phone.replace(/[^\d+]/g, "")}">Call</a>` : "")}</div>`).join(""))}</div>` : html`<p class="note">None yet. Save a place or person once, then link entries and files to it.</p>`)}${raw(fab("rcAddPlace", "Add a place or person"))}`;
}

function draw(root: HTMLElement): void {
  if (!ctx.store) { root.innerHTML = html`<section class="card"><h2>Records</h2><p>Your own journal for each name. Sign in to open it.</p></section>`; return; }
  const r = reader(), t = today(), [who, part, id] = route(), n = who && who !== "places" ? r.get<RName>("rcNames", who) : undefined;
  let body: string;
  if (who === "places") body = placesPage(r);
  else if (!n || n.deleted) body = namesPage(r, t);
  else if (part === "timeline") body = timelinePage(r, n, t);
  else if (part === "summary") body = summaryPage(r, n, t);
  else if (part === "day") body = dayPage(r, n, t);
  else if (part === "f" && id && r.get<Field>("rcFields", id)) body = fieldPage(r, n, r.get<Field>("rcFields", id)!, t);
  else if ((part === "h" || part === "e" || part === "d") && id) {
    const hid = part === "h" ? id : (r.get<REvent>("rcEvents", id) ?? r.get<Doc>("rcDocs", id))?.head ?? "", h = r.get<Head>("rcHeads", hid);
    body = h && !h.deleted ? headPage(r, n, h, t) : namePage(r, n, t);
  } else body = namePage(r, n, t);
  if (isNew()) { root.innerHTML = body.startsWith('<div class="o-pg') ? body : newInner(body); document.body.dataset.drawn = "1"; }
  else root.innerHTML = html`<div class="mv rcv"><div class="wrap" id="rcView">${raw(body)}</div></div>`;
  // an entry or a file opened from elsewhere (Home, Calendar, the timeline): its sheet, once
  if ((part === "e" || part === "d") && id && opened !== location.hash) {
    opened = location.hash;
    const e = r.get<REvent>("rcEvents", id), d = r.get<Doc>("rcDocs", id);
    if (e) eventForm(e.head, e.id); else if (d) docForm(d.head, d.id);
  }
}
let opened = "";
/** Medicine history cards open, and those showing all their entries, kept across redraws (16 Dec 2026). */
const histOpen = new Set<string>(), histMore = new Set<string>();

function onTap(ev: Event): void {
  const t = ev.target as HTMLElement;
  if (!rootEl?.contains(t) || document.body.dataset.mod !== "records" || t.closest("a")) return;
  const more = t.closest<HTMLElement>("[data-histmore]");
  if (more) { histMore.add(more.dataset.histmore!); histOpen.add(more.dataset.histmore!); draw(rootEl); return; }
  const [who, part, id] = route(), r = reader();
  const head = part === "h" ? id! : part === "f" ? r.get<Field>("rcFields", id!)?.head ?? "" : "";
  // a row that has its own button inside: its name is the button, and the whole row can be tapped
  const near = t.closest<HTMLElement>("button,[role=button],[data-field],[data-place]"), el = near?.matches(".t[role=button]") ? near.closest<HTMLElement>("[data-field],[data-place]") : near;
  if (!el) return;
  const d = el.dataset;
  if (el.id === "rcAddName") return nameForm(undefined, (n) => { location.hash = `#/records/${n.id}`; });
  if (el.id === "rcEditName") return nameForm(who);
  if (d.showcard) return showCard(d.showcard);
  if (el.id === "rcAddHead") return headForm(who!);
  if (el.id === "rcEditHead") return headForm(who!, d.head);
  if (el.id === "rcAddField") return fieldForm(head);
  if (d.fedit) return fieldForm(r.get<Field>("rcFields", d.fedit)?.head ?? head, d.fedit);
  if (d.fpin) { const f = r.get<Field>("rcFields", d.fpin), h = f && r.get<Head>("rcHeads", f.head); if (f && h) rcWrite([{ c: "rcFields", r: { ...f, pin: pinned(h, f) ? 0 : 1 } }]); return; }
  if (d.field) { const f = r.get<Field>("rcFields", d.field); if (f) return valueForm(f.id); }
  if (el.id === "rcAddVal") { const f = r.get<Field>("rcFields", id!); return f?.plan?.length ? noteCheck(f.id) : valueForm(id!); }
  if (d.val) { const v = r.get<Val>("rcVals", d.val); return v && (v.at || v.slot || v.skip || r.get<Field>("rcFields", v.field)?.plan?.length) ? noteCheck(v.field, undefined, v.date, v.id) : valueForm(id!, d.val); }
  if (d.note) { const [it, sl] = d.note.split("|"); return noteTime(it!, sl!, d.day || today()); }
  if (d.notecheck) { const [fid, sl] = d.notecheck.split("|"); return noteCheck(fid!, sl || undefined, d.day || today(), d.vid); }
  if (el.id === "rcPast") return pastDay(who!, d.day);
  if (el.id === "rcDayPdf") { const nm = r.get<RName>("rcNames", who!); if (nm) void dayPdf(r, nm, today()); return; }
  if (d.dayv) { dayView.mode = d.dayv as typeof dayView.mode; if (rootEl) draw(rootEl); return; }
  if (d.daygo) { dayView.at = shiftDay(dayView.at || today(), dayView.mode, Number(d.daygo)); if (rootEl) draw(rootEl); return; }
  if (el.id === "rcAddItem") return itemForm(head);
  if (d.item) return itemForm(head, d.item);
  if (el.id === "rcAddEvent") return eventForm(head);
  if (d.event) return eventForm(head, d.event);
  if (el.id === "rcAddDoc") return docForm(head);
  if (d.doc) return docForm(head, d.doc);
  if (d.eplog) return epLogForm(d.eplog);
  if (d.epend) { const e = r.get<REvent>("rcEvents", d.epend); if (e) { rcWrite([{ c: "rcEvents", r: { ...e, end: today() } }]); toast(`${e.title}: ended ${dayLabel(today(), today())}`); } return; }
  if (d.eppdf) { const e = r.get<REvent>("rcEvents", d.eppdf); if (e) void epPdf(r, e); return; }
  if (el.id === "rcAddDue") return dueForm(head);
  if (d.due) return dueForm(head, d.due);
  if (el.id === "rcAddList") return listForm(head);
  if (d.list) return listForm(head, d.list);
  if (el.id === "rcAddPlace") return placeForm();
  if (d.place) return placeForm(d.place);
  if (el.id === "rcTlPdf") { const n = r.get<RName>("rcNames", who!); if (n) void periodPdf(r, n); return; }
  if (el.id === "rcPdf") { const n = r.get<RName>("rcNames", who!); if (n) void savePdf(r, n); }
}
async function epPdf(r: Reader, e: REvent): Promise<void> {
  const t = today(), n = names(r).find((x) => x.id === r.get<Head>("rcHeads", e.head)?.who);
  const lines: [string, string][] = [...(e.notes ? [["Notes", e.notes] as [string, string]] : []), ...epSummary(e, t), ["", ""], ...epLines(e, t)];
  const pdf = textPdf(`${n ? `${n.name} · ` : ""}${e.title}`, `From ${dayLabel(e.date, "0000")}${e.end ? ` to ${dayLabel(e.end, "0000")}` : " (still going)"}`, lines);
  try { toast(await saveBlob(`${e.title} ${e.date}.pdf`, "application/pdf", new Blob([pdf], { type: "application/pdf" }))); } catch (x) { toast(x instanceof Error ? x.message : String(x)); }
}
async function periodPdf(r: Reader, n: RName): Promise<void> {
  const g = (id: string): string => (document.getElementById(id) as HTMLInputElement | null)?.value ?? "";
  period.from = g("rcFrom") || period.from; period.to = g("rcTo") || period.to;
  if (period.from > period.to) { toast("From comes after To."); return; }
  const lines = periodLines(r, n.id, period.from, period.to);
  if (!lines.length) { toast("Nothing dated in that period."); return; }
  const pdf = textPdf(`${n.name} · ${dayLabel(period.from, "0000")} to ${dayLabel(period.to, "0000")}`, "From Records", lines);
  try { toast(await saveBlob(`${n.name} ${period.from} to ${period.to}.pdf`, "application/pdf", new Blob([pdf], { type: "application/pdf" }))); } catch (e) { toast(e instanceof Error ? e.message : String(e)); }
}
async function savePdf(r: Reader, n: RName): Promise<void> {
  const t = today(), lines = summaryLines(r, n, t);
  if (!lines.length) { toast("Choose what shows on the Summary first."); return; }
  const pdf = textPdf(`${n.name} · summary`, `As of ${dayLabel(t, "0000")}`, lines);
  try { toast(await saveBlob(`${n.name} summary ${t}.pdf`, "application/pdf", new Blob([pdf], { type: "application/pdf" }))); } catch (e) { toast(e instanceof Error ? e.message : String(e)); }
}
function onKey(e: KeyboardEvent): void {
  const t = e.target as HTMLElement, el = e.defaultPrevented || t.closest("button,a,input,select,textarea") ? null : t.closest<HTMLElement>('[role="button"]');   // a button in a row does its own thing, and one page's listener is enough
  if (el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); el.click(); }
}

let started = false;
/** Next steps join the phone's reminders. */
export function startRecords(): void {
  if (started || !ctx.store) return;
  started = true;
  const fix = habitFixes(reader()); if (fix.length) rcWrite(fix);
  setReminderSource("records", () => [...recordNotes(reader(), new Date()).map((x) => ({ ...x, route: "#/records" })),
    ...afterNotes(reader(), new Date()).map((x) => ({ title: x.title, body: x.body, at: x.at, route: `#/records/${x.who}/day` }))]);
  scheduleReminders();
}

export const records: Module = {
  id: "records",
  label: "Records",
  icon: ICON,
  title: () => {
    const [who, part, id] = route(), r = reader();
    if (!who) return "Records";
    if (who === "places") return "Places and people";
    const n = r.get<RName>("rcNames", who)?.name ?? "Records";
    if (part === "timeline") return `${n} · timeline`;
    if (part === "summary") return `Summary · ${n}`;
    if (part === "day") return n;
    if (part === "h" && id) return r.get<Head>("rcHeads", id)?.title ?? n;
    if (part === "f" && id) { const f = r.get<Field>("rcFields", id); return f ? `${f.label}${f.unit ? ` · ${f.unit}` : ""}` : n; }
    if ((part === "e" || part === "d") && id) { const x = r.get<REvent>("rcEvents", id) ?? r.get<Doc>("rcDocs", id); return r.get<Head>("rcHeads", x?.head ?? "")?.title ?? n; }
    return n;
  },
  back: () => { const [who, part] = route(); return !who ? "" : !part || who === "places" ? "#/records" : `#/records/${who}`; },
  render(root) {
    ensureLayer();
    startMoney();   // Money's accounts and categories, for an amount
    startRecords();
    if (rootEl !== root) { rootEl = root; root.addEventListener("click", onTap); root.addEventListener("keydown", onKey);
      root.addEventListener("toggle", (e) => { const d = e.target as HTMLDetailsElement; const id = d.dataset?.hist; if (!id) return; if (d.open) histOpen.add(id); else { histOpen.delete(id); histMore.delete(id); } }, true); }
    draw(root);
  },
};
