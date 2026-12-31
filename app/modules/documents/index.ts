/**
 * Documents: every paper linked to what it belongs to (properties, vehicles, people, appliances, policies,
 * loans and accounts), with each property's checklist, what needs attention, search, and expiry reminders.
 * Files are kept encrypted in the vault (Google Drive). Designed with the owner on 26 Nov 2026.
 */

import { guess, ownButton, ownTile, type OwnLook } from "../../sun/own.ts";
import type { Module } from "../types.ts";
import { isNew } from "../../core/look.ts";
import { newDocs, newOwner, type Owned, newPapers, type KeyRow, type PaperRow } from "../../orbit/docs.ts";
import { html, raw } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import type { Rec } from "../../core/store.ts";
import { connectDrive, filesOf, needsDriveTap } from "../../core/files.ts";
import { familyOpen, memberName, myUid, sharerOf } from "../../core/family.ts";
import { shareItem, unshareItem } from "../../core/famshare.ts";
import { setReminderSource, scheduleReminders } from "../../core/reminders.ts";
import { askConfirm, closeModal, ensureLayer, field, openSheet, toast, val } from "../../core/ui.ts";
import { startMoney } from "../money/index.ts";
import { setVehicleDocs } from "../household/vehforms.ts";
import { docLimit } from "../../core/plan.ts";
import { attention, checklist, docCount, loadMyTypes, maskNum, myTypes, TYPES_PREF, typesOf, type MyType, type TypePref, docNotes, docsOf, fyLabel, groups, keyScore, ownerInfo, prefId, recentFys, search, taxRemind, typeOf, byMonth, headingsOf, labelOf, papersFor, papersOf, type Doc, type DocOwner, type DocPref, type Owner, type OwnerInfo, type Reader } from "./data.ts";
import { addPicker, canAdd, docForm, orderSheet, ownerForm, setNotNeeded } from "./forms.ts";
import { openPaper } from "./paper.ts";
import { drawHide, HIDE, hideBack, hideFiles, hideTitle, hiding, wireHide } from "./hide/ui.ts";


/** The owner's picture: its own icon and colour (a tap on its page changes them). */
function dico(o: OwnerInfo, page = false): string {
  const x = ctx.store?.get<Rec & OwnLook>(o.owner.c, o.owner.id) ?? { id: o.owner.id };
  return page ? ownButton(o.owner.c, x, o.name, o.icon) : ownTile(x, o.icon);
}

export const ICON = "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6";
/** (Also reads your own document types.) */
export const reader = (): Reader => { const r: Reader = { all: (c) => ctx.store?.all(c) ?? [], get: (c, id) => ctx.store?.get(c, id) }; loadMyTypes(r); return r; };
const pad = (n: number): string => String(n).padStart(2, "0");
export const today = (): string => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** Saves document records and redraws. null moves a record to the trash. */
export function docWrite(ops: { c: string; r: Rec | null; id?: string }[]): void {
  if (!ctx.store || !ops.length) return;
  ctx.store.writeMany(ops.map((o) => ({ c: o.c, id: o.id ?? o.r!.id, r: o.r ? { ...o.r, updatedAt: Date.now() } : null })));
  redraw();
  scheduleReminders();
}

let rootEl: HTMLElement | null = null, query = "";
let keyAll = false, keyAllFor = "";
const redraw = (): void => { if (rootEl && document.body.dataset.mod === "docs") draw(rootEl); };
/** #/docs/o/<collection>/<id>: an owner's page. */
const pageOwner = (): Owner | null => { const m = location.hash.match(/^#\/docs\/o\/([^/]+)\/(.+)$/); return m ? { c: decodeURIComponent(m[1]!), id: decodeURIComponent(m[2]!) } : null; };
export const ownerHash = (o: Owner): string => `#/docs/o/${encodeURIComponent(o.c)}/${encodeURIComponent(o.id)}`;
const nFiles = (docId: string): number => filesOf({ c: "docs", id: docId }).length;
const dayLbl = (d: string): string => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
// a number shows hidden (last 4) until 👁 shows it for 30 seconds
const shown = new Map<string, number>();
const numText = (d: Doc): string => (d.num ? ((shown.get(d.id) ?? 0) > Date.now() ? d.num : maskNum(d.num)) : d.num4 ? `…${d.num4}` : "");
const fileWord = (id: string): string => { const fs = filesOf({ c: "docs", id }); if (!fs.length) return "no file"; const named = fs.map((f) => (f as { label?: string }).label).filter(Boolean); return `${fs.length} file${fs.length === 1 ? "" : "s"}${named.length ? `: ${named.join(", ")}` : ""}`; };
const docLine = (d: Doc, kind: OwnerInfo["kind"]): string => [numText(d), d.date ? dayLbl(d.date) : "", d.year ? fyLabel(d.year) : "", d.validTo ? `valid till ${dayLbl(d.validTo)}` : "", fileWord(d.id), d.note ?? ""].filter(Boolean).join(" · ") || typeOf(kind, d.type).label;
const VIEW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h4"/></svg>';
/** The page icon next to a paper: opens its files straight away (approved 26 Dec 2026). None when it has no file. */
const viewBtn = (d: Doc, name: string): string => nFiles(d.id) ? html`<button type="button" class="dvw" data-view="${d.id}" aria-label="View ${name}">${raw(VIEW)}</button>` : "";
const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg>';
const COPY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9h10v12H9zM5 15V3h10"/></svg>';
/** 👁 and copy for a document's number (copy works without showing it). */
const numBtns = (d: Doc): string => d.num ? html`<span class="dnumb">${raw(maskNum(d.num) !== d.num ? html`<button type="button" class="dnb tx" data-shownum="${d.id}" aria-label="Show the number">${raw(EYE)}Number</button>` : "")}<button type="button" class="dnb tx" data-cpnum="${d.id}" aria-label="Copy the number">${raw(COPY)}Copy</button></span>` : "";

/* ---------- the Documents page ---------- */
function mainPage(r: Reader, t: string): string {
  const att = attention(r, t);
  const hits = query ? search(r, query, (id) => filesOf({ c: "docs", id }).map((f) => [f.name, (f as { label?: string }).label ?? ""].join(" "))) : [];
  const summary = (o: OwnerInfo): [string, string] => {
    const ds = docsOf(r, o.owner).filter((d) => !d.na);
    if (o.kind === "property") { const k = keyScore(checklist(r, o.owner, t)); return [ds.length ? [...new Set(ds.map((d) => typeOf(o.kind, d.type).label.split(" (")[0]!.split(" /")[0]!))].slice(0, 4).join(", ") : "No documents yet", html`<span class="dpill ${k.have < k.of ? "w" : ""}">${String(k.have)} of ${String(k.of)}</span>`]; }
    const appl = o.kind === "appliance" ? filesOf(o.owner).length : 0;
    const theirs = o.kind === "person" ? papersFor(r, o.owner.id) : [];   // under your headings, for this person
    const labels = [...new Set([...ds.map((d) => labelOf(o.kind, d)), ...theirs.map((x) => x.h.name)])];
    const n = ds.length + appl + theirs.reduce((a, x) => a + x.l.length, 0);
    return [labels.length ? labels.slice(0, 4).join(", ") + (appl ? ` + ${appl} file${appl === 1 ? "" : "s"}` : "") : appl ? `${appl} file${appl === 1 ? "" : "s"} from Household` : "No documents yet", n ? html`<span class="dpill">${String(n)}</span>` : ""];
  };
  const ownerRow = (o: OwnerInfo, eduOnly = false): string => {
    let [s, side] = summary(o);
    if (eduOnly) { const e = docsOf(r, o.owner).filter((d) => typeOf("person", d.type).edu && !d.na); s = [...new Set(e.map((d) => typeOf("person", d.type).label))].join(", "); side = html`<span class="dpill">${String(e.length)}</span>`; }
    return html`<div class="row tap" data-owner="${o.owner.c}/${o.owner.id}" role="button" tabindex="0">${raw(dico(o))}<div class="main"><div class="t">${o.name}${raw(o.sub ? html` <span class="downsub">· ${o.sub}</span>` : "")}</div><div class="s">${s}</div>${raw(o.kind === "property" ? (() => { const k = keyScore(checklist(r, o.owner, t)); return html`<div class="dbar"><i style="width:${String(k.of ? Math.round((k.have / k.of) * 100) : 0)}%"></i></div>`; })() : "")}</div>${raw(side)}</div>`;
  };
  const adds: Record<string, string> = { People: "people", Insurance: "insurance" };
  const groupHtml = groups(r).filter(([g]) => g !== "Your headings").map(([g, l]) => {
    const add = adds[g] ? html`<button class="btn sm" type="button" data-addowner="${adds[g]!}">+ ${g === "People" ? "Person" : "Policy"}</button>` : "";
    if (!l.length && !add) return "";
    return html`<div class="sh"><h3 aria-level="2">${g}</h3><span class="sp"></span>${raw(add)}</div>${raw(l.length ? html`<div class="list">${raw(l.map((o) => ownerRow(o, g === "Education & work")).join(""))}</div>` : html`<div class="empty dempty">${g === "People" ? "Add yourself and family to keep Aadhaar, PAN, passport, licence and certificates." : g === "Insurance" ? "Add health, term or other policies to keep the policy and premium receipts, with renewal reminders." : "Anything else: bank lockers, pets, memberships…"}</div>`)}`;
  }).join("");
  // the free app keeps 10 (approved design Q-DocsCount, 3 Dec 2026)
  const lim = docLimit(), used = lim === null ? 0 : docCount(r);
  const quota = lim === null ? "" : html`<a class="dquota" href="#/plans"><span class="r"><b>${String(Math.min(used, lim))} of ${String(lim)} free documents</b><span>Unlimited with Web ›</span></span><span class="dbar"><i style="width:${String(Math.min(100, Math.round((used / lim) * 100)))}%"></i></span></a>`;
  const hitRows = (): string => (hits.length ? html`<div class="list">${raw(hits.map((h) => html`<div class="row tap" data-doc="${h.doc.id}">${raw(dico(h.info))}<div class="main"><div class="t" role="button" tabindex="0">${h.label}</div><div class="s">${h.info.name} · ${docLine(h.doc, h.info.kind)}</div></div>${raw(viewBtn(h.doc, h.label))}</div>`).join(""))}</div>` : "");
  if (isNew()) {
    let missing = 0; const EMPTY: Record<string, string> = { People: "Add yourself and family to keep Aadhaar, PAN, passport, licence and certificates.", Insurance: "Add health, term or other policies to keep the policy and its receipts, with renewal reminders." };
    const G = groups(r).filter(([g, l]) => g !== "Your headings" && (l.length || adds[g])).map(([g, l]) => ({ name: g, empty: EMPTY[g] ?? "Nothing here yet.", ...(adds[g] ? { add: { key: adds[g]!, label: g === "People" ? "Add a person" : "Add a policy" } } : {}),
      rows: l.map((o): Owned => { const edu = g === "Education & work", k = o.kind === "property" ? keyScore(checklist(r, o.owner, t)) : null, gone = k ? k.of - k.have : 0; missing += gone;
        const s = edu ? [...new Set(docsOf(r, o.owner).filter((d) => typeOf("person", d.type).edu && !d.na).map((d) => typeOf("person", d.type).label))].join(", ") : summary(o)[0];
        return { attr: `data-owner="${o.owner.c}/${o.owner.id}"`, name: o.name, sub: s, count: k ? `${k.have} of ${k.of} in place` : "", missing: gone, kind: o.kind }; }) }));
    return newDocs({ query, hits: query ? hitRows() : null, found: hits.length, quota, att: att.map((a) => ({ attr: a.docId ? `data-doc="${a.docId}"` : `data-owner="${a.owner.c}/${a.owner.id}"`, title: a.title, sub: a.sub, level: a.level })), papers: r.all<Doc>("docs").filter((d) => !d.deleted && !d.na).length, missing, groups: G, headings: headingsHtml(r), order: headingsOf(r).length > 1, types: myTypesHtml(r), hide: HIDE });
  }
  return html`${raw(quota)}<div class="dsearch"><input id="dq" type="search" placeholder="Search: khata, passport, RC, 2025…" value="${query}" aria-label="Search documents" autocomplete="off"></div>
    ${raw(query ? "" : html`<a class="card hdentry" href="${HIDE}">${raw(ownTile({}, "🙈"))}<span class="main"><b>Hide details in a file</b><span>Black out names and numbers in a PDF or Excel file before you share it</span></span><svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></a>`)}
    ${raw(query ? html`<div class="sh"><h3 aria-level="2">${hits.length ? `${hits.length} found` : "Nothing found"}</h3></div>${raw(hits.length ? html`<div class="list">${raw(hits.map((h) => html`<div class="row tap" data-doc="${h.doc.id}">${raw(dico(h.info))}<div class="main"><div class="t" role="button" tabindex="0">${h.label}</div><div class="s">${h.info.name} · ${docLine(h.doc, h.info.kind)}</div></div>${raw(viewBtn(h.doc, h.label))}</div>`).join(""))}</div>` : "")}` : html`
    ${raw(att.length ? html`<div class="sh"><h3 aria-level="2">Needs attention</h3></div><div class="datt">${raw(att.map((a) => html`<button type="button" class="card" ${raw(a.docId ? `data-doc="${a.docId}"` : `data-owner="${a.owner.c}/${a.owner.id}"`)}><b>${a.title}</b><span class="${a.level}">${a.sub}</span></button>`).join(""))}</div>` : "")}
    ${raw(headingsHtml(r))}
    ${raw(groupHtml)}
    ${raw(html`<div class="sh"><h3 aria-level="2">Your headings</h3></div><p class="note">Make a heading for any papers you like. It gets its own place at the top of this page.</p><div class="btns"><button class="btn pri" type="button" data-addowner="other">+ Heading</button>${raw(headingsOf(r).length > 1 ? '<button class="btn" type="button" id="dOrder">Change order</button>' : "")}</div>`)}
    ${raw(myTypesHtml(r))}`)}`;
}
const dayTile = (d: Doc): string => d.date ? html`<span class="ddt" aria-hidden="true"><b>${String(+d.date.slice(8, 10))}</b>${new Date(`${d.date}T00:00:00`).toLocaleDateString("en-IN", { month: "short" }).slice(0, 3)}</span>` : "";
const whoOf = (r: Reader, d: Doc): string => { const x = d.who ? r.get<DocOwner>("docOwners", d.who) : undefined; return x && !x.deleted ? x.name : ""; };
/** A paper under a heading: its day (or its picture), what it is, whose; the page icon, or adding the file it lacks. */
function paperRow(r: Reader, d: Doc, o: { tile?: boolean; who?: boolean; file?: boolean } = {}): string {
  const name = labelOf("other", d), n = nFiles(d.id);
  const sub = [o.tile && d.date ? dayLbl(d.date) : "", o.who === false ? "" : whoOf(r, d), o.tile ? "" : n ? `${n} file${n === 1 ? "" : "s"}` : "no file yet", numText(d), d.validTo ? `valid till ${dayLbl(d.validTo)}` : "", o.tile ? "" : d.note ?? ""].filter(Boolean).join(" · ");
  return html`<div class="row tap dpaper" data-doc="${d.id}">${raw(o.tile ? (ownTile(d as Doc & OwnLook, guess(name))) : dayTile(d))}<div class="main"><div class="t" role="button" tabindex="0" aria-label="${name}${d.date ? `, ${dayLbl(d.date)}` : ""}">${name}</div>${raw(sub ? html`<div class="s">${sub}</div>` : "")}</div>${raw(n ? viewBtn(d, name) : o.file ? html`<button type="button" class="btn sm" data-doc="${d.id}">+ File</button>` : "")}</div>`;
}
/** Your headings, each with its two newest papers. */
function headingsHtml(r: Reader): string {
  return headingsOf(r).map((h) => { const l = papersOf(r, h.id); return html`<div class="sh"><h3 aria-level="2"><button type="button" class="dhl" data-owner="docOwners/${h.id}">${h.name}</button></h3><span class="sp"></span><button class="btn sm" type="button" data-paper="${h.id}" aria-label="Add a paper to ${h.name}">+ Paper</button></div>${raw(l.length ? html`<div class="list">${raw(l.slice(0, 2).map((d) => paperRow(r, d, { tile: true })).join(""))}</div>` : html`<div class="empty dempty">No papers yet.</div>`)}<button type="button" class="lnk dkmore" data-owner="docOwners/${h.id}">${l.length > 2 ? `See all ${l.length}` : `Open ${h.name}`}</button>`; }).join("");
}
/** A heading's page: its papers by month, newest first, for everybody or one person (approved 26 Dec 2026). */
let forWho = "", olderOf = "";
const FIRST_PAPERS = 12;
function headingPage(r: Reader, h: DocOwner, info: OwnerInfo, share: string): string {
  const all = papersOf(r, h.id), names = new Map<string, { name: string; n: number }>();
  for (const d of all) { const w = whoOf(r, d); if (w) names.set(d.who!, { name: w, n: (names.get(d.who!)?.n ?? 0) + 1 }); }
  if (forWho && !names.has(forWho)) forWho = "";
  const mine = forWho ? all.filter((d) => d.who === forWho) : all, l = olderOf === h.id ? mine : mine.slice(0, FIRST_PAPERS), more = mine.length - l.length;
  const chips = names.size && (names.size > 1 || all.some((d) => !whoOf(r, d))) ? html`<div class="hbpick s-keep" role="group" aria-label="Whose">${raw([["", "All", all.length] as const, ...[...names].map(([k, x]) => [k, x.name, x.n] as const)].map(([k, x, n]) => html`<button type="button" class="btn ${k === forWho ? "on" : ""}" data-forwho="${k}" aria-pressed="${String(k === forWho)}">${x} ${String(n)}</button>`).join(""))}</div>` : "";
  return html`<div class="card dsum"><div class="dhead">${raw(dico(info, true))}<div><h2>${h.name}</h2><div class="s">${`${all.length} paper${all.length === 1 ? "" : "s"}`}</div></div></div></div>${raw(chips)}
    ${raw(byMonth(l).map(([m, x]) => html`<div class="sh"><h3 aria-level="2">${h.dates === "none" && m === "No date" ? "Papers" : m}</h3></div><div class="list">${raw(x.map((d) => paperRow(r, d, { file: true })).join(""))}</div>`).join("") || html`<div class="empty dempty">No papers yet. Add the first with + Paper.</div>`)}
    ${raw(more > 0 ? html`<button type="button" class="lnk dkmore" id="dOlder">Show older, ${String(more)}</button>` : "")}
    <div class="btns" style="margin-top:16px"><button class="btn pri" type="button" data-paper="${h.id}">+ Paper</button><button class="btn" type="button" id="dEditOwner">Edit heading</button><button class="btn" type="button" id="dBack">Back</button></div>
    ${raw(share)}`;
}
/** Your own document types: rename, or remove one no document uses. */
function myTypesHtml(r: Reader): string {
  const L = myTypes();
  if (!L.length) return "";
  const KIND: Record<string, string> = { property: "Property", vehicle: "Vehicle", person: "People", appliance: "Appliance", insurance: "Insurance", account: "Loans and accounts", other: "Other" };
  const used = (k: string): number => r.all<Doc>("docs").filter((d) => !d.deleted && d.type === k).length;
  return html`<div class="sh"><h3 aria-level="2">Your document types</h3></div><div class="list">${raw(L.map((x) => html`<div class="row"><div class="main"><div class="t">${x.label}</div><div class="s">${KIND[x.kind] ?? x.kind} · ${String(used(x.k))} document${used(x.k) === 1 ? "" : "s"}</div></div><button class="btn sm" type="button" data-mtren="${x.k}">Rename</button>${raw(used(x.k) ? "" : html`<button class="btn sm ghost" type="button" data-mtdel="${x.k}">Remove</button>`)}</div>`).join(""))}</div>`;
}
function setMyType(k: string, change: (x: MyType) => MyType): void {
  const pref = reader().get<TypePref>("docPrefs", TYPES_PREF);
  if (!pref) return;
  docWrite([{ c: "docPrefs", r: { ...pref, list: (pref.list ?? []).map((x) => (x.k === k ? change(x) : x)) } as TypePref }]);
}

/* ---------- an owner's page ---------- */
function ownerPage(r: Reader, o: Owner, t: string): string {
  const info = ownerInfo(r, o);
  if (!info) return html`<div class="empty">This was removed.</div><div class="btns"><button class="btn" type="button" id="dBack">Back</button></div>`;
  const ds = docsOf(r, o).filter((d) => !d.na), rows = checklist(r, o, t), k = keyScore(rows);
  // a long list shows its first five, then Show more (approved mockup, 10 Dec 2026)
  const okey = `${o.c}/${o.id}`; if (keyAllFor !== okey) { keyAllFor = okey; keyAll = false; }
  const FIRST = 5, folded = !keyAll && rows.length > FIRST + 1;
  const check = rows.length ? html`<div class="list">${raw(rows.map((x, i) => {
    const ok = x.years ? x.years[0]!.have : x.docs.length > 0;
    const dot = x.na ? '<span class="ddot na">–</span>' : ok ? '<span class="ddot ok">✓</span>' : '<span class="ddot no"></span>';
    const sub = x.na ? "Not needed" : x.years ? "" : x.docs.length ? docLine(x.docs[0]!, info.kind) + (x.docs.length > 1 ? ` · +${x.docs.length - 1} more` : "") : "Not added yet";
    const years = x.years && !x.na ? html`<div class="dyears">${raw(x.years.map((y) => { const d = x.docs.find((z) => z.year === y.fy); return html`<button type="button" class="${y.have ? "" : "no"}" ${raw(d ? `data-doc="${d.id}"` : `data-add="${x.type.k}" data-year="${y.fy}"`)}>${fyLabel(y.fy)}${y.have ? "" : " ＋"}</button>`; }).join(""))}</div>` : "";
    const act = x.na ? html`<button type="button" class="btn sm" data-need="${x.type.k}">Needed</button>` : ok || x.years ? "" : html`<button type="button" class="btn sm ghost" data-na="${x.type.k}">Not needed</button>`;
    return html`<div class="row dchk ${ok || x.years ? "tap" : ""}" ${raw(folded && i >= FIRST ? "hidden " : "")}${raw(!x.years && x.docs[0] ? `data-doc="${x.docs[0].id}"` : !x.years && !x.na ? `data-add="${x.type.k}"` : "")}>${raw(dot)}<div class="main"><div class="t" ${raw(!x.years && !x.na ? 'role="button" tabindex="0"' : "")}>${x.type.label}</div>${raw(sub ? html`<div class="s">${sub}</div>` : "")}${raw(years)}${raw(!x.years && !x.na && x.docs[0] ? numBtns(x.docs[0]) : "")}</div>${raw(!x.years && !x.na && x.docs[0] ? viewBtn(x.docs[0], x.type.label) : "")}${raw(act)}</div>`;
  }).join(""))}</div>${raw(folded ? html`<button type="button" class="lnk dkmore" id="dKeyMore">Show ${String(rows.length - FIRST)} more</button>` : "")}` : "";
  const nNa = rows.filter((x) => x.na).length;
  const keyTypes = new Set(rows.map((x) => x.type.k));
  const rest = ds.filter((d) => !keyTypes.has(d.type)).sort((a, b) => (b.year ?? b.validTo ?? b.added).localeCompare(a.year ?? a.validTo ?? a.added));
  const list = (l: Doc[]): string => html`<div class="list">${raw(l.map((d) => html`<div class="row tap" data-doc="${d.id}">${raw(ownTile(d as Doc & OwnLook, guess(labelOf(info.kind, d)), 44))}<div class="main"><div class="t" role="button" tabindex="0">${labelOf(info.kind, d)}</div><div class="s">${docLine(d, info.kind)}</div>${raw(numBtns(d))}</div>${raw(viewBtn(d, labelOf(info.kind, d)))}</div>`).join(""))}</div>`;
  const pt = (d: Doc) => (info.kind === "person" ? typeOf("person", d.type) : null);
  const edu = rest.filter((d) => pt(d)?.edu), tax = rest.filter((d) => pt(d)?.tax), med = rest.filter((d) => pt(d)?.med);
  const id = rest.filter((d) => !pt(d)?.edu && !pt(d)?.tax && !pt(d)?.med && !(info.kind === "property" && d.type === "tax"));
  // a property's tax receipt: by year, optional, with its April reminder only if switched on
  const taxT = info.kind === "property" ? typeOf("property", "tax") : null;
  const taxDocs = taxT ? ds.filter((d) => d.type === "tax") : [], remind = taxT ? taxRemind(r, o) : false;
  const yearly = taxT ? html`<div class="sh"><h3 aria-level="2">Yearly, optional</h3></div><div class="list"><div class="row dchk"><div class="main"><div class="t">${taxT.label}</div><div class="dyears">${raw(recentFys(t).map((fy) => { const d = taxDocs.find((z) => z.year === fy); return html`<button type="button" class="${d ? "" : "no"}" ${raw(d ? `data-doc="${d.id}"` : `data-add="tax" data-year="${fy}"`)}>${fyLabel(fy)}${d ? "" : " ＋"}</button>`; }).join(""))}</div></div></div>
    <label class="row dchk"><div class="main"><div class="t">Remind me each April</div><div class="s">${remind ? "On: reminded on 10 and 25 April until this year's receipt is added" : "Off: no warnings, no reminders"}</div></div><input type="checkbox" id="dTaxRemind" ${remind ? "checked" : ""} aria-label="Remind me each April"></label></div>` : "";
  const applFiles = info.kind === "appliance" ? filesOf(o) : [];
  const suggest = typesOf(info.kind).filter((x) => !x.key && x.k !== "other" && !(info.kind === "property" && x.k === "tax") && !ds.some((d) => d.type === x.k)).slice(0, 6);
  // the family space: share this item (and its papers and files), or who shared it
  const by = familyOpen() ? sharerOf(o) : undefined;
  const share = !familyOpen() ? "" : by && by !== myUid() ? html`<div class="list"><div class="row"><div class="main"><div class="t">Shared by ${memberName(by)}</div><div class="s">You can see it and add papers; only they can stop sharing it.</div></div></div></div>`
    : html`<div class="list"><label class="row dchk"><div class="main"><div class="t">Share with family</div><div class="s" id="dShareSt">${by ? "Shared: your family sees it and its papers and files, and can add to them. Turn off to take it back." : "Your family will see it, its papers and their files, and can add to them."}</div></div><input type="checkbox" id="dShare" ${by ? "checked" : ""} aria-label="Share with family"></label></div>`;
  const head = o.c === "docOwners" ? headingsOf(r).find((h) => h.id === o.id) : undefined;
  if (head) return headingPage(r, head, info, share);
  // their papers from under your headings (kept once, there)
  const theirs = info.kind === "person" ? papersFor(r, o.id) : [], nTheirs = theirs.reduce((n, x) => n + x.l.length, 0), nDocs = ds.length + nTheirs;
  if (isNew()) {
    const mk = (d: Doc, kind: OwnerInfo["kind"], who = true): PaperRow => ({ id: d.id, name: labelOf(kind, d), sub: [numText(d), d.date ? dayLbl(d.date) : "", d.year ? fyLabel(d.year) : "", d.validTo ? `${d.validTo < t ? "ended" : "ends"} ${dayLbl(d.validTo)}` : "", who ? "" : whoOf(r, d), nFiles(d.id) ? "" : "no file yet", d.note ?? ""].filter(Boolean).join(", "), ends: d.validTo && d.validTo < t ? "over" : "", view: !!nFiles(d.id), num: d.num ? (maskNum(d.num) !== d.num && !((shown.get(d.id) ?? 0) > Date.now()) ? "hidden" : "shown") : "" });
    const plain = rows.filter((x) => !x.na && !x.years), kept = plain.flatMap((x) => x.docs), yrs = rows.filter((x) => !x.na && x.years), yr = (type: string, name: string, docs: Doc[], l: string[]): KeyRow => ({ type, name, years: l.map((fy) => ({ fy, label: fyLabel(fy), id: docs.find((d) => d.year === fy)?.id ?? "" })) });
    const g = (name: string, l: Doc[]): { name: string; rows: PaperRow[] }[] => (l.length ? [{ name, rows: l.map((d) => mk(d, info.kind)) }] : []);
    return newPapers({ name: info.name, kind: info.kind, sub: [info.sub ?? "", k.of ? `${nDocs} paper${nDocs === 1 ? "" : "s"} in all` : ""].filter(Boolean).join(", "), pic: dico(info, true), have: k.have, of: k.of, n: nDocs, missing: plain.filter((x) => !x.docs.length).map((x) => ({ type: x.type.k, name: x.type.label })),
      yearly: [...yrs.map((x) => yr(x.type.k, x.type.label, x.docs, x.years!.map((y) => y.fy))), ...(taxT ? [yr("tax", taxT.label, taxDocs, recentFys(t))] : [])], april: taxT ? remind : null,
      groups: [...g("", [...kept, ...(info.kind === "person" ? id : [])]), ...(info.kind === "person" ? [] : g(rows.length ? "Other papers" : "Papers", id)), ...theirs.map(({ h, l }) => ({ name: h.name, rows: l.slice(0, 3).map((d) => mk(d, "other", true)), ...(l.length > 3 ? { all: h.id } : {}) })), ...g("Tax", tax), ...g("Medical", med), ...g("Education and work", edu)],
      unneeded: rows.filter((x) => x.na).map((x) => ({ type: x.type.k, name: x.type.label })), share: !familyOpen() ? null : { on: !!by, by: by && by !== myUid() ? memberName(by) : "" }, files: applFiles.map((f) => f.name).join(", "), add: suggest.map((x) => ({ type: x.k, name: x.label })), edit: o.c === "docOwners" });
  }
  return html`<div class="card dsum"><div class="dhead">${raw(dico(info, true))}<div><h2>${info.name}</h2><div class="s">${[info.sub, info.kind === "property" ? "" : `${nDocs} document${nDocs === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</div></div></div>
    ${raw(info.kind === "property" ? html`<div class="dsumr"><span>${String(k.have)} of ${String(k.of)} key documents</span>${raw(nNa ? html`<span class="mut">${String(nNa)} not needed</span>` : "")}</div><span class="dbar"><i style="width:${String(k.of ? Math.round((k.have / k.of) * 100) : 0)}%"></i></span>` : "")}</div>
    ${raw(share)}
    ${raw(check ? html`<div class="sh"><h3 aria-level="2">${info.kind === "property" ? "Key documents" : "Main documents"}</h3></div>${raw(check)}` : "")}
    ${raw(id.length ? html`<div class="sh"><h3 aria-level="2">${info.kind === "person" ? "ID and certificates" : rows.length ? "Other documents" : "Documents"}</h3></div>${raw(list(id))}` : "")}
    ${raw(yearly)}
    ${raw(theirs.map(({ h, l }) => html`<div class="sh"><h3 aria-level="2">${h.name}</h3></div><div class="list">${raw(l.slice(0, 3).map((d) => paperRow(r, d, { who: false, file: true })).join(""))}</div>${raw(l.length > 3 ? html`<button type="button" class="lnk dkmore" data-theirs="${h.id}">See all ${String(l.length)}</button>` : "")}`).join(""))}
    ${raw(tax.length ? html`<div class="sh"><h3 aria-level="2">Tax</h3></div>${raw(list(tax))}` : "")}
    ${raw(med.length ? html`<div class="sh"><h3 aria-level="2">Medical</h3></div>${raw(list(med))}` : "")}
    ${raw(edu.length ? html`<div class="sh"><h3 aria-level="2">Education & work</h3></div>${raw(list(edu))}` : "")}
    ${raw(applFiles.length ? html`<div class="sh"><h3 aria-level="2">Files from Household</h3></div><div class="list"><div class="row tap" data-appl="${o.id}" role="button" tabindex="0"><div class="main"><div class="t">${applFiles.map((f) => f.name).join(", ")}</div><div class="s">open the appliance in Household</div></div></div></div>` : "")}
    ${raw(suggest.length ? html`<div class="sh"><h3 aria-level="2">Add</h3></div><div class="dsugg">${raw(suggest.map((x) => html`<button type="button" class="btn sm" data-add="${x.k}">+ ${x.label}</button>`).join(""))}</div>` : "")}
    <div class="btns" style="margin-top:16px"><button class="btn" type="button" id="dBack">Back</button><button class="btn pri" type="button" id="dAddHere">+ Add document</button>${raw(o.c === "docOwners" ? '<button class="btn" type="button" id="dEditOwner">Edit</button>' : "")}</div>`;
}

function draw(root: HTMLElement): void {
  if (!ctx.store) { root.innerHTML = html`<section class="card"><h2>Documents</h2><p>Property papers, ID documents, vehicle, insurance and loan papers, encrypted in your Drive, with expiry reminders. Sign in to open it.</p></section>`; return; }
  if (hiding()) return drawHide(root);
  const r = reader(), t = today(), o = pageOwner();
  const focused = document.activeElement?.id === "dq", caret = (document.activeElement as HTMLInputElement | null)?.selectionStart ?? null;
  // the + sits outside .mv (Money's styles hide a .fab inside it)
  if (!isNew()) root.innerHTML = html`<div class="mv dv"><div class="wrap" id="dView">${raw(o ? ownerPage(r, o, t) : mainPage(r, t))}</div></div>${raw(o ? "" : html`<button class="fab" type="button" id="addDoc" aria-label="Add a document"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`)}`;
  if (isNew()) { const own = o ? ownerPage(r, o, t) : ""; root.innerHTML = o ? (own.startsWith('<div class="o-pg') ? own : newOwner(own)) : mainPage(r, t); document.body.dataset.drawn = "1"; }
  if (focused) { const q = root.querySelector<HTMLInputElement>("#dq"); q?.focus(); if (q && caret != null) q.setSelectionRange(caret, caret); }
}

function onTap(e: Event): void {
  const nb = (e.target as HTMLElement).closest<HTMLElement>("[data-cpnum],[data-shownum]");
  if (nb && rootEl?.contains(nb)) {
    e.stopPropagation();
    const d = reader().get<Doc>("docs", nb.dataset.cpnum ?? nb.dataset.shownum ?? "");
    if (!d?.num) return;
    if (nb.dataset.cpnum) { void navigator.clipboard.writeText(d.num.replace(/\s/g, "")).then(() => toast("Number copied"), () => toast(`Couldn't copy. The number is ${d.num}`)); return; }
    shown.set(d.id, Date.now() + 30e3); redraw(); setTimeout(redraw, 30e3 + 50); return;
  }
  const mt = (e.target as HTMLElement).closest<HTMLElement>("[data-mtren],[data-mtdel]");
  if (mt && rootEl?.contains(mt)) {
    const k = mt.dataset.mtren ?? mt.dataset.mtdel!, x = myTypes().find((y) => y.k === k);
    if (!x) return;
    if (mt.dataset.mtdel) return askConfirm(`Remove the type "${x.label}"?`, "Remove", () => setMyType(k, (y) => ({ ...y, deleted: true })));
    return openSheet("Rename type", html`${raw(field(["mtname", "Name", "text", { value: x.label }]))}<div class="btns"><button class="btn pri" type="button" id="sv">Save</button><button class="btn" type="button" id="cx">Cancel</button></div>`, (sh) => {
      sh.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
      sh.querySelector<HTMLElement>("#sv")!.onclick = () => { const n = val("mtname"); if (!n) return toast("Give it a name."); closeModal(); setMyType(k, (y) => ({ ...y, label: n })); };
    });
  }
  const vw = (e.target as HTMLElement).closest<HTMLElement>("[data-view]");
  if (vw && rootEl?.contains(vw)) {
    e.stopPropagation();
    const r = reader(), x = r.get<Doc>("docs", vw.dataset.view!), info = x && ownerInfo(r, x.owner); if (!x || !info) return;
    return openPaper(filesOf({ c: "docs", id: x.id }), labelOf(info.kind, x), [x.date ? dayLbl(x.date) : "", whoOf(r, x) || info.name].filter(Boolean).join(" · "), () => docForm(x.id), (l) => hideFiles(l, { owner: x.owner, type: x.type, title: labelOf(info.kind, x) }));
  }
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-paper],[data-forwho],[data-theirs],#dOrder,#dOlder,[data-owner],[data-doc],[data-add],[data-na],[data-need],[data-addowner],[data-appl],#addDoc,#dBack,#dAddHere,#dEditOwner,#dKeyMore");
  if (!el || !rootEl?.contains(el) || document.body.dataset.mod !== "docs") return;
  const d = el.dataset, o = pageOwner();
  if (d.na && o) { e.stopPropagation(); return setNotNeeded(o, d.na, true); }
  if (d.need && o) { e.stopPropagation(); return setNotNeeded(o, d.need, false); }
  if (d.paper) { if (canAdd()) docForm(undefined, { owner: { c: "docOwners", id: d.paper }, type: "other" }); return; }
  if (d.forwho !== undefined) { forWho = d.forwho; return redraw(); }
  if (d.theirs && o) { forWho = o.id; location.hash = ownerHash({ c: "docOwners", id: d.theirs }); return; }
  if (el.id === "dOrder") return orderSheet();
  if (el.id === "dOlder" && o) { olderOf = o.id; return redraw(); }
  if (d.owner) { forWho = ""; const i = d.owner.indexOf("/"); location.hash = ownerHash({ c: d.owner.slice(0, i), id: d.owner.slice(i + 1) }); return; }
  if (d.doc) return docForm(d.doc);
  if (d.add && o) return docForm(undefined, { owner: o, type: d.add, ...(d.year ? { year: d.year } : {}) });
  if (d.addowner) return ownerForm(d.addowner as DocOwner["group"], undefined, (ow) => { location.hash = ownerHash(ow); });
  if (d.appl) { location.hash = "#/household"; return; }
  if (el.id === "addDoc") return addPicker();
  if (el.id === "dAddHere" && o) return docForm(undefined, { owner: o, type: "other" });
  if (el.id === "dBack") { location.hash = "#/docs"; return; }
  if (el.id === "dKeyMore") { keyAll = true; if (rootEl) draw(rootEl); return; }
  if (el.id === "dEditOwner" && o) { const x = reader().get<DocOwner>("docOwners", o.id); if (x) ownerForm(x.group, x.id); }
}
let sharing = false;
function onChange(e: Event): void {
  const i = e.target as HTMLInputElement, o = pageOwner();
  if (i.id === "dShare" && o && document.body.dataset.mod === "docs") {
    if (sharing) { i.checked = !i.checked; return; }
    const info = ownerInfo(reader(), o), st = rootEl?.querySelector<HTMLElement>("#dShareSt"), on = i.checked;
    if (!info) return;
    sharing = true; i.disabled = true;
    const say = (m: string): void => { if (st) st.textContent = m; };
    void (async () => {
      // files move through your Drive: on the website Google asks for it from this tap
      const docIds = new Set(docsOf(reader(), o).map((d) => d.id));
      const hasFiles = (ctx.store?.all<{ id: string; deleted?: boolean; owner?: { c: string; id: string } }>("files") ?? []).some((f) => !f.deleted && ((f.owner?.c === o.c && f.owner.id === o.id) || (f.owner?.c === "docs" && docIds.has(f.owner.id))));
      if (hasFiles && needsDriveTap()) await connectDrive();
      if (on) await shareItem(o, { name: info.name, kind: info.kind, ...(info.sub ? { sub: info.sub } : {}) }, say);
      else await unshareItem(o, say);
    })().then(() => toast(on ? `${info.name} is shared with the family` : `${info.name} is only yours again`), (x) => { toast(`Couldn't finish: ${x instanceof Error ? x.message : String(x)}`); }).finally(() => { sharing = false; redraw(); });
    return;
  }
  if (i.id !== "dTaxRemind" || !o || document.body.dataset.mod !== "docs") return;
  const p: DocPref = { ...(reader().get<DocPref>("docPrefs", prefId(o)) ?? { id: prefId(o) }), taxRemind: i.checked };
  delete p.deleted;
  docWrite([{ c: "docPrefs", r: p }]);
}
function onInput(e: Event): void {
  if ((e.target as HTMLElement).id !== "dq") return;
  query = (e.target as HTMLInputElement).value.trim();
  redraw();
}
function onKey(e: KeyboardEvent): void {
  const t = e.target as HTMLElement, el = e.defaultPrevented || t.closest("button,a,input,select,textarea") ? null : t.closest<HTMLElement>('[role="button"]');   // a button in a row does its own thing, and one page's listener is enough
  if (el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); el.click(); }
}

let started = false;
/** Documents' reminders join the phone's; vehicles in Household link to their documents. */
export function startDocs(): void {
  if (started || !ctx.store) return;
  started = true;
  setReminderSource("documents", () => docNotes(reader(), new Date()));
  setVehicleDocs(
    (id) => [...new Set(docsOf(reader(), { c: "hhVehicles", id }).filter((d) => !d.na).map((d) => typeOf("vehicle", d.type).label.split(" (")[0]!))].join(", "),
    (id) => { location.hash = ownerHash({ c: "hhVehicles", id }); },
  );
  scheduleReminders();
}

export const documents: Module = {
  id: "docs",
  label: "Documents",
  tab: "Docs",
  icon: ICON,
  // a paper's owner (a property, a person…) is a page of its own: its name on top, a back arrow to Documents
  title: () => { if (hiding()) return hideTitle(); const o = ctx.store ? pageOwner() : null; return (o && ownerInfo(reader(), o)?.name) || "Documents"; },
  back: () => (hiding() ? hideBack() : ctx.store && pageOwner() ? "#/docs" : ""),
  render(root) {
    ensureLayer();
    startMoney();   // Money's properties, accounts and loans are owners
    startDocs();
    if (rootEl !== root) {
      rootEl = root;
      root.addEventListener("click", onTap);
      root.addEventListener("input", onInput);
      root.addEventListener("change", onChange);
      root.addEventListener("keydown", onKey);
      wireHide(root);
    }
    draw(root);
  },
};
