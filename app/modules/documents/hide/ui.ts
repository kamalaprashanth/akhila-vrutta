/**
 * Hide details (approved mockups, 30 Dec 2026): black out names and numbers in PDFs, pictures and Excel files before sharing.
 *   #/docs/hide        the files, and what to hide (on a laptop the open file is beside them)
 *   #/docs/hide/check  one file at a time, to look at before the copies are made (a phone)
 *   #/docs/hide/done   the copies: share, save, or keep in Documents
 * Everything happens on this device and in memory: leaving these pages lets go of the files. What you usually hide is kept
 * in docPrefs/hide, encrypted like every record; account and card numbers never are (the project's rule).
 */
import { ctx } from "../../../core/app.ts";
import { html, raw } from "../../../core/dom.ts";
import { addFile, connectDrive, fileSize, needsDriveTap, saveBlob, shareBlobs, canShareBlobs, type FileRec } from "../../../core/files.ts";
import { isNative } from "../../../core/native.ts";
import type { Rec } from "../../../core/store.ts";
import { askConfirm, closeModal, openSheet, toast } from "../../../core/ui.ts";
import { sunOn } from "../../../core/look.ts";
import { ownTile } from "../../../sun/own.ts";
import { PdfLocked } from "../../money/ui/pdf.ts";
import { groups, TYPES, type Doc as Paper, type Owner } from "../data.ts";
import { canAdd, docForm } from "../forms.ts";
import { docWrite, reader, today } from "../index.ts";
import { boxesFor, findOn, makeCopy, openDoc, openPicture, type Box, type Doc, type Marks } from "./pdf.ts";
import { isAccount, isCode, makeRules, safeName, type Rules, type Want } from "./rules.ts";
import { colName, countOf, findIn, makeBook, openBook, type Book, type CellMarks, type Hidden } from "./xlsx.ts";

export const HIDE = "#/docs/hide", HIDE_PREF = "hide";
interface Set1 { k: string; label: string; v: string[]; whole: boolean }
interface HidePref extends Rec { name?: string[]; contact?: string[]; sets?: Set1[]; sw?: Record<string, boolean> }
interface HFile { id: number; name: string; bytes: Uint8Array<ArrayBuffer>; kind: "pdf" | "pic" | "book"; state: "opening" | "locked" | "ready" | "bad"; msg: string; doc?: Doc; book?: Book; marks: Marks[]; cells: CellMarks; seen: Set<number> }
interface Made { name: string; blob: Blob | null; n: number; msg: string; kind: HFile["kind"] }
type Pick = { t: "hit"; id: string } | { t: "drawn"; i: number } | null;

const uid = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const why = (e: unknown): string => (e instanceof Error ? e.message : "it couldn't be opened");
const I = (d: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const BACK = I("M15 5l-7 7 7 7"), NEXT = I("M9 5l7 7-7 7"), CROSS = I("M6 6l12 12M18 6L6 18"), PLUS = I("M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5M8 11h6M11 8v6");
const wide = (): boolean => window.matchMedia("(min-width:900px)").matches;
const pl = (n: number, w: string): string => `${String(n)} ${w}${n === 1 ? "" : "s"}`;

let files: HFile[] = [], made: Made[] = [], temp: Set1[] = [], from: { owner: Owner; type: string; title: string } | null = null;
let cur = 0, page = 0, sheet = 0, pick: Pick = null, drawing = false, picking = false, zoom = 1, busy = "", seq = 0, shown = "", root: HTMLElement | null = null, over: HTMLElement | null = null;
export const hiding = (): boolean => location.hash.startsWith(HIDE);
const step = (): "choose" | "check" | "done" => (location.hash.startsWith(`${HIDE}/check`) ? "check" : location.hash.startsWith(`${HIDE}/done`) ? "done" : "choose");
export const hideTitle = (): string => (step() === "done" ? "Ready" : step() === "check" ? files[cur]?.name ?? "Hide details" : "Hide details");
export const hideBack = (): string => (step() === "choose" ? "#/docs" : HIDE);
const redraw = (): void => { if (root && hiding() && document.body.dataset.mod === "docs") drawHide(root); };

/* ---------- what to hide ---------- */
const pref = (): HidePref => ctx.store?.get<HidePref>("docPrefs", HIDE_PREF) ?? { id: HIDE_PREF };
const save = (ch: Partial<HidePref>): void => { const p = { ...pref(), ...ch }; delete (p as { deleted?: boolean }).deleted; docWrite([{ c: "docPrefs", r: p }]); };
const isOn = (k: string): boolean => pref().sw?.[k] ?? k !== "amounts";
const ID_TYPES = new Map(Object.values(TYPES).flat().filter((t) => t.id).map((t) => [t.k, t.label]));
const papersWithNo = (): Paper[] => (ctx.store?.all<Paper>("docs") ?? []).filter((d) => !d.deleted && !!d.num && ID_TYPES.has(d.type));
function wants(only?: string): Want[] {
  const p = pref(), l: Want[] = [{ k: "name", values: p.name ?? [], whole: true }, { k: "contact", values: p.contact ?? [], whole: true }, { k: "ids", values: papersWithNo().map((d) => d.num!), whole: true }, ...[...(p.sets ?? []), ...temp].map((s) => ({ k: s.k, values: s.v, whole: s.whole }))];
  return l.filter((w) => w.values.length && (only ? w.k === only : isOn(w.k)));
}
let kept: { key: string; r: Rules } | null = null;
function rules(): Rules {
  const w = wants(), on = { accounts: isOn("accounts"), upi: isOn("upi"), amounts: isOn("amounts") }, key = JSON.stringify([w, on]);
  if (kept?.key !== key) kept = { key, r: makeRules(w, on) };
  return kept.r;
}
const labelOfKind = (k: string): string => ({ name: "Name or address", contact: "Phone or email", ids: "ID number", accounts: "Account or card number", upi: "UPI ID", amounts: "Amount" })[k] ?? [...(pref().sets ?? []), ...temp].find((s) => s.k === k)?.label ?? "Hidden";
const some = (v: string[]): string => (v.length < 2 ? v[0] ?? "" : `${v[0]!}, and ${String(v.length - 1)} more`);

function whatCard(): string {
  const p = pref(), f = files[cur], n = new Map<string, number>(), live = wide() && f?.state === "ready";
  if (live && f.doc) for (const g of f.doc.pages) for (const h of findOn(g, rules())) n.set(h.span.k, (n.get(h.span.k) ?? 0) + 1);
  const count = (k: string, s: string): string => (live && f.doc && isOn(k) ? `${String(n.get(k) ?? 0)} in this file` : s);
  const row = (k: string, t: string, s: string, edit?: string): string => html`<label class="row hdw"><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${raw(edit ? html`<button type="button" class="lnk" data-h="edit" data-k="${edit}" aria-label="Change ${t.toLowerCase()}">Change</button>` : "")}<input type="checkbox" role="switch" class="hdsw" data-sw="${k}" ${isOn(k) ? "checked" : ""} aria-label="${t}"></label>`;
  const ask = (k: string, t: string, s: string): string => html`<div class="row hdw"><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div><button type="button" class="btn sm" data-h="edit" data-k="${k}">Add</button></div>`;
  const ids = [...new Set(papersWithNo().map((d) => ID_TYPES.get(d.type)!))];
  return html`<section class="card hdc"><h3>What to hide</h3><div class="hdl">
    ${raw(p.name?.length ? row("name", "My name and address", count("name", some(p.name)), "name") : ask("name", "My name and address", "However they're written on your papers"))}
    ${raw(p.contact?.length ? row("contact", "My phone and email", count("contact", some(p.contact)), "contact") : ask("contact", "My phone and email", "Found with or without +91 and spaces"))}
    ${raw(ids.length ? row("ids", "My ID numbers", count("ids", `${ids.slice(0, 3).join(", ")}${ids.length > 3 ? " and more" : ""}, from Documents`)) : "")}
    ${raw(row("accounts", "Account and card numbers", count("accounts", "Any long number. Never kept in the app")))}
    ${raw(row("upi", "UPI IDs", count("upi", "Any name@bank")))}
    ${raw(row("amounts", "All amounts", count("amounts", "Every number with paise")))}
    ${raw([...(p.sets ?? []).map((s) => row(s.k, s.label, count(s.k, some(s.v)), s.k)), ...temp.map((s) => row(s.k, s.label, `${some(s.v)}. This time only`, s.k))].join(""))}</div>
    <button type="button" class="btn hdwide" data-h="edit" data-k="">+ Add something to hide</button></section>`;
}
/** Your own words to hide: name and address, phone and email, or a list you name. */
function editSheet(k: string): void {
  const p = pref(), own = k !== "name" && k !== "contact", s0 = [...(p.sets ?? []), ...temp].find((s) => s.k === k), wasTemp = temp.some((s) => s.k === k);
  const v = k === "name" ? p.name ?? guessName() : k === "contact" ? p.contact ?? [] : s0?.v ?? [];
  const t = k === "name" ? "My name and address" : k === "contact" ? "My phone and email" : s0 ? s0.label : "Add something to hide";
  openSheet(t, html`<p class="note">${k === "name" ? "One in each line, each way it's written: Ravi Kumar, R Kumar, Lake View Road. Capital letters don't matter." : k === "contact" ? "One in each line. A phone number is found however it's spaced." : "One in each line. Capital letters don't matter."}</p>
    <div class="f"><label for="hdV">${k === "name" ? "Names and address lines" : k === "contact" ? "Phone numbers and emails" : "What to hide"}</label><textarea id="hdV" rows="4" autocomplete="off" spellcheck="false">${v.join("\n")}</textarea></div>
    ${raw(own ? html`<div class="f"><label for="hdN">Call it</label><input id="hdN" type="text" maxlength="40" autocomplete="off" value="${s0?.label ?? ""}" placeholder="e.g. Home and family"></div>
    <label class="row hdw"><div class="main"><div class="t">Whole words only</div><div class="s">So Ann doesn't also hide part of Annual</div></div><input type="checkbox" role="switch" class="hdsw" id="hdWhole" ${s0?.whole === false ? "" : "checked"}></label>
    <label class="row hdw"><div class="main"><div class="t">Keep it for next time</div><div class="s">Encrypted, like everything else in the app. Account and card numbers are never kept.</div></div><input type="checkbox" role="switch" class="hdsw" id="hdKeep" ${wasTemp ? "" : "checked"}></label>` : "")}
    <div class="btns"><button type="button" class="btn pri" id="sv">${s0 || !own ? "Save" : "Add"}</button><button type="button" class="btn" id="cx">Cancel</button>${raw(own && s0 ? '<button type="button" class="btn danger" id="dl">Remove</button>' : "")}</div>`, (s) => {
    const q = <T extends HTMLElement>(id: string): T => s.querySelector<T>(`#${id}`)!;
    q("cx").onclick = closeModal;
    if (own && s0) q("dl").onclick = () => { closeModal(); temp = temp.filter((x) => x.k !== k); if ((p.sets ?? []).some((x) => x.k === k)) save({ sets: (p.sets ?? []).filter((x) => x.k !== k) }); redraw(); };
    q("sv").onclick = () => {
      const lines = [...new Set(q<HTMLTextAreaElement>("hdV").value.split("\n").map((x) => x.trim()).filter(Boolean))], long = lines.filter(isAccount), ok = lines.filter((x) => !isAccount(x));
      if (!own) {
        closeModal(); save(k === "name" ? { name: ok } : { contact: ok });
        if (long.length) toast("Account and card numbers are found by themselves, so they weren't kept.");
        return redraw();
      }
      if (!lines.length) return toast("Type at least one thing to hide.");
      const label = q<HTMLInputElement>("hdN").value.trim() || some(lines.map((x) => (isCode(x) ? `…${x.replace(/[\s-]/g, "").slice(-4)}` : x))), whole = q<HTMLInputElement>("hdWhole").checked, keep = q<HTMLInputElement>("hdKeep").checked, id = s0?.k ?? `s${uid()}`;
      closeModal(); temp = temp.filter((x) => x.k !== id && x.k !== `${id}t`);
      const rest = (p.sets ?? []).filter((x) => x.k !== id);
      if (keep && ok.length) { save({ sets: [...rest, { k: id, label, v: ok, whole }] }); if (long.length) { temp.push({ k: `${id}t`, label: `${label}, long numbers`, v: long, whole }); toast("Account and card numbers are hidden this time, and not kept."); } }
      else { temp.push({ k: id, label, v: lines, whole }); if (rest.length !== (p.sets ?? []).length) save({ sets: rest }); if (keep) toast("Account and card numbers are hidden this time, and not kept."); }
      redraw();
    };
  });
}
const guessName = (): string[] => { const me = groups(reader()).flatMap(([, l]) => l).find((o) => o.kind === "person" && /^(me|self|myself)$/i.test(o.sub ?? "")); return me ? [me.name] : []; };

/* ---------- the files ---------- */
export const ACCEPT = ".pdf,.xlsx,.xlsm,.xls,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/vnd.ms-excel.sheet.macroEnabled.12,image/jpeg,image/png,image/webp";
const MOST = 60 * 1024 * 1024;
async function take(name: string, b: Blob): Promise<void> {
  const f: HFile = { id: ++seq, name, bytes: new Uint8Array(), kind: "pdf", state: "opening", msg: "Opening…", marks: [], cells: { off: new Set(), add: new Set() }, seen: new Set() };
  files.push(f); made = []; redraw();
  try {
    if (b.size > MOST) throw new Error("It's over 60 MB, too big to open here.");
    f.bytes = new Uint8Array(await b.arrayBuffer());
    const head = String.fromCharCode(...f.bytes.subarray(0, 1024));
    f.kind = head.includes("%PDF-") ? "pdf" : /^(\u00ff\u00d8\u00ff|\u0089PNG|RIFF....WEBP)/s.test(head) || b.type.startsWith("image/") ? "pic" : "book";
    if (/\.(docx?|pptx?|csv|txt|zip)$/i.test(name)) throw new Error("Only PDFs, Excel files and pictures can be used here.");
    await open(f);
  } catch (e) { f.state = "bad"; f.msg = why(e); }
  redraw();
}
async function open(f: HFile, password?: string): Promise<void> {
  try {
    if (f.kind === "book") f.book = await openBook(f.bytes);
    else f.doc = f.kind === "pic" ? await openPicture(new Blob([f.bytes])) : await openDoc(f.bytes, password, (n, of) => { f.msg = `Reading page ${String(n)} of ${String(of)}…`; const s = document.querySelector(`[data-fs="${String(f.id)}"]`); if (s) s.textContent = f.msg; });
    if (!files.includes(f)) { f.doc?.close(); return; }
    f.marks = f.doc?.pages.map(() => ({ off: new Set<string>(), drawn: [] })) ?? []; f.state = "ready";
    f.msg = f.book ? `Excel, ${pl(f.book.sheets.length, "sheet")}` : f.kind === "pic" ? "Picture" : `PDF, ${pl(f.doc!.pages.length, "page")}`;
  } catch (e) { if (e instanceof PdfLocked) { f.state = "locked"; f.msg = "PDF, needs its password"; if (e.wrong) throw e; return; } throw e; }
}
function unlockSheet(f: HFile): void {
  openSheet("Unlock the PDF", html`<p class="note">${f.name}. The password is used once, here, and isn't kept. The copy you share won't have one.</p>
    <div class="f"><label for="hdP">Password</label><input id="hdP" type="password" autocomplete="off"></div><p class="note" id="hdPs" role="status"></p>
    <div class="btns"><button type="button" class="btn pri" id="sv">Unlock</button><button type="button" class="btn" id="cx">Cancel</button></div>`, (s) => {
    const i = s.querySelector<HTMLInputElement>("#hdP")!, say = s.querySelector<HTMLElement>("#hdPs")!, b = s.querySelector<HTMLButtonElement>("#sv")!;
    const go = async (): Promise<void> => {
      if (!i.value) { say.textContent = "Type the password first."; return; }
      b.disabled = true; say.textContent = "Opening…";
      try { await open(f, i.value); if (f.state === "locked") throw new PdfLocked(true); closeModal(); made = []; if (step() === "done") location.hash = HIDE; redraw(); }
      catch (e) { say.textContent = why(e); b.disabled = false; i.select(); }
    };
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal; b.onclick = () => void go();
    i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void go(); } });
  });
}
const tile = (k: HFile["kind"]): string => (sunOn() ? ownTile({}, k === "book" ? "📊" : k === "pic" ? "📷" : "📄") : html`<span class="dico" aria-hidden="true">${raw(I(k === "book" ? "M4 4h16v16H4zM4 10h16M4 15h16M10 4v16" : "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6"))}</span>`);
const hiddenIn = (f: HFile): number => (f.book ? countOf(look(f)) : f.doc ? f.doc.pages.reduce((a, g, i) => a + findOn(g, rules()).filter((h) => !f.marks[i]!.off.has(h.id)).length + f.marks[i]!.drawn.length, 0) : 0);
const books = new WeakMap<HFile, { r: Rules; h: Hidden; n: string }>();
function look(f: HFile): Hidden { const r = rules(), n = `${[...f.cells.off].join()}|${[...f.cells.add].join()}`, w = books.get(f); if (w && w.r === r && w.n === n) return w.h; const h = findIn(f.book!, r, f.cells); books.set(f, { r, h, n }); return h; }

function filesCard(): string {
  const live = wide();
  const row = (f: HFile, i: number): string => html`<div class="row hdf ${live && i === cur && f.state === "ready" ? "on" : ""}">${raw(tile(f.kind))}<div class="main"><div class="t">${raw(live && f.state === "ready" ? html`<button type="button" class="hdopen" data-h="see" data-i="${String(i)}" ${raw(i === cur ? 'aria-current="true"' : "")}>${f.name}</button>` : html`${f.name}`)}</div><div class="s ${f.state === "bad" ? "neg" : ""}" data-fs="${String(f.id)}" ${raw(f.state === "opening" ? 'role="status"' : "")}>${live && f.state === "ready" ? `${pl(hiddenIn(f), "place")} hidden` : f.msg}</div></div>${raw(f.state === "locked" ? html`<button type="button" class="btn sm" data-h="unlock" data-i="${String(i)}">Unlock</button>` : "")}<button type="button" class="hdx" data-h="out" data-i="${String(i)}" aria-label="Take out ${f.name}">${raw(CROSS)}</button></div>`;
  const add = live ? html`<div class="hddrop" data-drop><b>Drop PDF or Excel files here</b><button type="button" class="lnk" data-h="add">or choose files</button></div>` : "";
  return html`<section class="card hdc"><h3>Files</h3>${raw(add)}<div class="hdl">${raw(files.map(row).join(""))}</div>${raw(live ? "" : html`<button type="button" class="btn hdwide ${files.length ? "" : "pri"}" data-h="add">+ Add files</button>`)}<input type="file" id="hdPick" accept="${ACCEPT}" multiple hidden></section>`;
}

/* ---------- looking at a page ---------- */
let canvas: { key: string; el: HTMLCanvasElement; g: Awaited<ReturnType<Doc["pages"][number]["draw"]>> } | null = null, run = 0;
/** The page's picture with its boxes on top. */
function stage(host: HTMLElement): void {
  const f = files[cur], g = f?.doc?.pages[page]; if (!f || !g) return;
  f.seen.add(page);
  const w = Math.max(280, host.clientWidth) * zoom, dpr = Math.min(2, window.devicePixelRatio || 1), scale = Math.min((w * dpr) / g.w, 3600 / Math.max(g.w, g.h)), key = `${String(f.id)}/${String(page)}/${String(Math.round(scale * 100))}`;
  const lay = document.createElement("div"); lay.className = `hdpg${drawing ? " draw" : ""}`; lay.style.width = `${String(Math.round(w))}px`; lay.style.aspectRatio = `${String(g.w)} / ${String(g.h)}`;
  host.replaceChildren(lay);
  const mine = ++run;
  void (async () => {
    if (canvas?.key !== key) { const el = document.createElement("canvas"); const gl = await g.draw(el, scale); if (mine !== run) return; canvas = { key, el, g: gl }; }
    lay.append(canvas.el); marksOn(lay, f, g); wire(lay, f);
  })().catch((e) => { if (mine === run) lay.textContent = `This page couldn't be shown: ${why(e)}`; });
}
function marksOn(lay: HTMLElement, f: HFile, g: Doc["pages"][number]): void {
  lay.querySelectorAll(".hdb").forEach((x) => x.remove());
  const m = f.marks[page]!, at = (b: Box): string => `left:${(b.x * 100).toFixed(3)}%;top:${(b.y * 100).toFixed(3)}%;width:${(b.w * 100).toFixed(3)}%;height:${(b.h * 100).toFixed(3)}%`;
  const add = (s: string): void => lay.insertAdjacentHTML("beforeend", s);
  for (const h of findOn(g, rules())) { const off = m.off.has(h.id), sel = pick?.t === "hit" && pick.id === h.id; boxesFor(g, h.span, canvas!.g).forEach((b, i) => add(html`<button type="button" class="hdb${off ? " off" : ""}${sel ? " sel" : ""}" data-h="hit" data-id="${h.id}" style="${at(b)}" ${raw(i ? 'tabindex="-1"' : "")} aria-label="${labelOfKind(h.span.k)}, ${off ? "showing" : "hidden"}" aria-pressed="${String(sel)}"></button>`)); }
  m.drawn.forEach((b, i) => { const sel = pick?.t === "drawn" && pick.i === i; add(html`<button type="button" class="hdb${sel ? " sel" : ""}" data-h="drawn" data-i="${String(i)}" style="${at(b)}" aria-label="A box you drew" aria-pressed="${String(sel)}">${raw(sel ? '<i class="hdgrip" data-grip="1"></i>' : "")}</button>`); });
}
/** Drawing a box, or changing the size of one, with a finger or the mouse. */
function wire(lay: HTMLElement, f: HFile): void {
  let x0 = 0, y0 = 0, live: HTMLElement | null = null, box: Box | null = null, grip: Box | null = null;
  const spot = (e: PointerEvent): [number, number] => { const r = lay.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  lay.addEventListener("pointerdown", (e) => {
    const onGrip = (e.target as HTMLElement).dataset.grip === "1" && pick?.t === "drawn"; if (!drawing && !onGrip) return;
    if (!onGrip && (e.target as HTMLElement).closest(".hdb")) return;
    e.preventDefault(); try { lay.setPointerCapture(e.pointerId); } catch { /* already up */ }
    if (onGrip && pick?.t === "drawn") { grip = f.marks[page]!.drawn[pick.i]!; live = lay.querySelector<HTMLElement>(".hdb.sel"); return; }
    [x0, y0] = spot(e); live = document.createElement("div"); live.className = "hdb new"; lay.append(live);
  });
  lay.addEventListener("pointermove", (e) => {
    if (!live) return; const [x, y] = spot(e);
    if (grip) { grip.w = Math.max(0.01, x - grip.x); grip.h = Math.max(0.005, y - grip.y); box = grip; } else box = { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) };
    live.style.cssText = `left:${String(box.x * 100)}%;top:${String(box.y * 100)}%;width:${String(box.w * 100)}%;height:${String(box.h * 100)}%`;
  });
  const up = (): void => {
    if (!live) return; const b = box, g = grip; if (!g) live.remove(); live = box = grip = null; made = [];
    if (g) return redraw();
    if (!b || b.w < 0.008 || b.h < 0.004) return;
    const d = f.marks[page]!.drawn; d.push(b); pick = { t: "drawn", i: d.length - 1 }; redraw();
  };
  // the boxes are small on a phone: a tap near one picks the nearest
  lay.addEventListener("click", (e) => {
    if (drawing || (e.target as HTMLElement).closest(".hdb")) return;
    let best: HTMLElement | null = null, far = 18;
    for (const b of lay.querySelectorAll<HTMLElement>(".hdb")) { const r = b.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom)); if (d < far) { far = d; best = b; } }
    best?.click();
  });
  lay.addEventListener("pointerup", up); lay.addEventListener("pointercancel", up);
}
/** What to do with the box you tapped; or why nothing was found here. */
function tool(f: HFile): string {
  const g = f.doc!.pages[page]!, m = f.marks[page]!;
  if (pick?.t === "drawn" && m.drawn[pick.i]) return html`<div class="hdtool"><b>A box you drew</b><span>Drag its corner to change its size</span><div class="hdpair"><button type="button" class="btn sm" data-h="undraw">Remove box</button></div></div>`;
  const h = pick?.t === "hit" ? findOn(g, rules()).find((q) => pick?.t === "hit" && q.id === pick.id) : undefined;
  if (h) {
    const off = m.off.has(h.id), same = alike(f, h.text).filter((q) => f.marks[q.p]!.off.has(q.id) === off).length;
    return html`<div class="hdtool"><b>${labelOfKind(h.span.k)}</b><span>${off ? "Showing in the copy" : "Hidden in the copy"}</span><div class="hdpair"><button type="button" class="btn sm" data-h="flip">${off ? "Hide it again" : "Show this one"}</button>${raw(same > 1 ? html`<button type="button" class="btn sm" data-h="flipall">${off ? "Hide" : "Show"} all ${String(same)} like it</button>` : "")}</div></div>`;
  }
  if (g.blind) return html`<div class="hdtool warn"><b>${f.kind === "pic" || g.blind === "picture" ? "This page is a picture" : "This page's words can't be read"}</b><span>The app can't read it, so nothing was hidden by itself. ${drawing ? "Drag over what you want to hide." : "Tap Draw a box, then drag over what you want to hide."}</span></div>`;
  return html`<div class="hdtool"><span>${drawing ? "Drag over anything else you want to hide." : "Tap a black box to show it again, or draw one over anything that was missed. Words inside pictures aren't found."}</span></div>`;
}
const norm = (t: string): string => t.replace(/[\s,-]/g, "").toLowerCase();
const alike = (f: HFile, text: string): { p: number; id: string }[] => f.doc!.pages.flatMap((g, p) => findOn(g, rules()).filter((h) => norm(h.text) === norm(text)).map((h) => ({ p, id: h.id })));
const pager = (f: HFile): string => { const n = f.doc!.pages.length; return html`<div class="hdnav"><button type="button" class="hdr" data-h="prev" aria-label="The page before" ${page ? "" : "disabled"}>${raw(BACK)}</button><span aria-live="polite">Page ${String(page + 1)} of ${String(n)}</span><button type="button" class="hdr" data-h="zoom" aria-label="${zoom > 2 ? "Back to the whole page" : "Bigger"}">${raw(PLUS)}</button><button type="button" class="hdr" data-h="next" aria-label="The next page" ${page < n - 1 ? "" : "disabled"}>${raw(NEXT)}</button></div>`; };
const drawBtn = (): string => html`<button type="button" class="btn ${drawing ? "on" : ""}" data-h="draw" aria-pressed="${String(drawing)}">${drawing ? "Stop drawing" : "Draw a box"}</button>`;

function sheetCards(f: HFile): string {
  const b = f.book!, s = b.sheets[sheet] ?? b.sheets[0]!, h = look(f), si = b.sheets.indexOf(s), by = new Map(s.cells.map((c) => [c.ref, c])), R = Math.min(s.rows, 400), C = Math.min(s.cols, 40);
  const cell = (r: number, c: number): string => { const ref = `${colName(c)}${String(r + 1)}`, q = by.get(ref), id = `${String(si)}!${ref}`, to = h.cells.get(id), off = f.cells.off.has(id); if (!q) return "<td></td>"; return html`<td class="${to !== undefined ? "h" : off ? "o" : ""}${q.num !== null && !q.date ? " n" : ""}"><button type="button" data-h="cell" data-id="${id}" aria-label="${ref}, ${to !== undefined ? "hidden" : q.show}">${to ?? q.show}</button></td>`; };
  const table = html`<div class="hdxw"><table class="hdx1"><thead><tr><th></th>${raw(Array.from({ length: C }, (_, c) => html`<th scope="col">${colName(c)}</th>`).join(""))}</tr></thead><tbody>${raw(Array.from({ length: R }, (_, r) => html`<tr><th scope="row">${String(r + 1)}</th>${raw(Array.from({ length: C }, (_, c) => cell(r, c)).join(""))}</tr>`).join(""))}</tbody></table></div>`;
  const more = s.rows > R || s.cols > C ? html`<p class="note">Showing the first ${String(R)} rows${s.cols > C ? ` and ${String(C)} columns` : ""}. The rest is searched and hidden too.</p>` : "";
  const tot = h.totals.filter((t) => t.sheet === si);
  return html`<section class="card hdc"><h3>${pl(countOf(h), "place")} hidden</h3><div class="s">${picking ? "Tap a cell to hide it or show it" : `File ${String(cur + 1)} of ${String(files.length)}, ${f.msg}`}</div>${raw(table)}${raw(more)}${raw(b.sheets.length > 1 ? html`<div class="hdtabs">${raw(b.sheets.map((q, i) => html`<button type="button" class="btn sm ${i === si ? "on" : ""}" data-h="sheet" data-i="${String(i)}" aria-pressed="${String(i === si)}">${q.name}</button>`).join(""))}</div>` : "")}</section>
    ${raw(h.other.length ? html`<section class="card hdc"><h3>Also hidden</h3><div class="hdl">${raw(h.other.map((o) => html`<div class="row"><div class="main"><div class="t">${o.what}</div><div class="s">${o.where}</div></div></div>`).join(""))}</div></section>` : "")}
    ${raw(tot.map((t) => html`<section class="card hdc hdwarn"><h3>A total still shows</h3><p>The amount hidden in ${t.of} can be worked out from ${t.ref}.</p><button type="button" class="btn sm" data-h="hidecell" data-id="${String(si)}!${t.ref}">Hide ${t.ref} too</button></section>`).join(""))}
    ${raw(b.warn.length ? html`<section class="card hdc hdwarn"><h3>Good to know</h3>${raw(b.warn.map((w) => html`<p>${w}</p>`).join(""))}</section>` : "")}`;
}

/* ---------- the pages ---------- */
const ready = (): HFile[] => files.filter((f) => f.state === "ready");
const LAST = "Nothing is uploaded. Your files stay as they are.";
function choosePage(): string {
  const f = files[cur], live = wide() && f?.state === "ready", n = ready().length;
  if (!live) return html`<div class="hd s-keep">${raw(filesCard())}${raw(whatCard())}<button type="button" class="btn pri hdgo" data-h="find" ${n && !busy ? "" : "disabled"}>${busy || "Find them"}</button><p class="hdlast">${LAST}</p></div>`;
  const go = html`<div class="hdpair hdend"><button type="button" class="btn pri" data-h="make" ${busy ? "disabled" : ""}>${busy || (n > 1 ? `Make ${String(n)} copies` : "Make the copy")}</button></div><p class="hdlast">${LAST}</p>`;
  const right = f.book ? html`${raw(sheetCards(f))}<div class="hdpair"><button type="button" class="btn ${picking ? "on" : ""}" data-h="picking" aria-pressed="${String(picking)}">${picking ? "Done choosing cells" : "Choose cells to hide"}</button></div>${raw(go)}`
    : html`<section class="card hdc"><div class="hdhead"><div><h3>${f.name}</h3><div class="s">${pl(hiddenIn(f), "place")} hidden</div></div>${raw(pager(f))}${raw(drawBtn())}</div><div class="hdstage" id="hdStage"></div>${raw(tool(f))}</section>${raw(go)}`;
  return html`<div class="hd hd2 s-keep"><div>${raw(filesCard())}${raw(whatCard())}</div><div>${raw(right)}</div></div>`;
}
const nextIs = (): string => (busy || "Looks right");
function checkBook(f: HFile): string { return html`<div class="hd s-keep">${raw(sheetCards(f))}<div class="hdpair"><button type="button" class="btn ${picking ? "on" : ""}" data-h="picking" aria-pressed="${String(picking)}">${picking ? "Done choosing" : "Tap a cell to hide"}</button><button type="button" class="btn pri" data-h="ok" ${busy ? "disabled" : ""}>${nextIs()}</button></div></div>`; }
/** A PDF or picture on a phone: full screen, like a paper opened from Documents. */
function overlay(f: HFile): void {
  if (!over) { over = document.createElement("div"); over.className = "pvfs hdv"; over.id = "hdCheck"; over.setAttribute("role", "dialog"); over.setAttribute("aria-modal", "true"); over.addEventListener("click", onTap); document.body.append(over); }
  const old = over.querySelector<HTMLElement>("#hdStage"), top = old?.scrollTop ?? 0, left = old?.scrollLeft ?? 0, k = `${String(f.id)}/${String(page)}/${String(zoom)}`, same = over.dataset.k === k;
  over.setAttribute("aria-label", f.name); over.dataset.k = k;
  over.innerHTML = html`<div class="pvftop"><button type="button" class="pvfb" data-h="leave" aria-label="Back">${raw(BACK)}</button><div class="pvfwho"><b>${f.name}</b><span>${files.length > 1 ? `File ${String(files.indexOf(f) + 1)} of ${String(files.length)}. ` : ""}${pl(hiddenIn(f), "place")} hidden${f.doc!.pages.length > 1 ? ` on ${pl(f.doc!.pages.length, "page")}` : ""}</span></div></div>
    <div class="hdstage" id="hdStage"></div>${raw(pager(f))}${raw(tool(f))}<div class="hdpair hdbar">${raw(drawBtn())}<button type="button" class="btn pri" data-h="ok" ${busy ? "disabled" : ""}>${nextIs()}</button></div>`;
  const st = over.querySelector<HTMLElement>("#hdStage")!; stage(st); if (same) { st.scrollTop = top; st.scrollLeft = left; } else over.querySelector<HTMLElement>(".pvfb")!.focus({ preventScroll: true });
}
function donePage(): string {
  const ok = made.filter((m) => m.blob), bad = made.length - ok.length, share = ok.length && canShareBlobs(ok.map((m) => ({ name: m.name, blob: m.blob! })));
  const chip = (m: Made): string => html`<span class="hdchip ${m.blob ? (m.n ? "ok" : "") : "no"}">${m.blob ? (m.n ? "Ready" : "Nothing found") : "Not made"}</span>`;
  const lock = files.findIndex((f) => f.state === "locked");
  return html`<div class="hd s-keep"><section class="card hdc"><h3>${bad ? `${String(ok.length)} of ${pl(made.length, "file")} ${ok.length === 1 ? "is" : "are"} ready` : ok.length === 1 ? "Your copy is ready" : `${String(ok.length)} copies are ready`}</h3>${raw(ok.length ? html`<div class="s">Each was opened again and checked: none of what you hid is left inside.</div>` : "")}
    <div class="hdl">${raw(made.map((m) => html`<div class="row">${raw(tile(m.kind))}<div class="main"><div class="t">${m.name}</div><div class="s">${m.blob ? `${pl(m.n, "place")} hidden, ${fileSize(m.blob.size)}` : m.msg}</div></div>${raw(chip(m))}</div>`).join(""))}</div>${raw(lock >= 0 ? html`<button type="button" class="btn sm" data-h="unlock" data-i="${String(lock)}">Unlock ${files[lock]!.name}</button>` : "")}</section>
    ${raw(ok.length ? html`<section class="card hdc"><h3>Good to know</h3><div class="hdl">${raw(ok.some((m) => m.kind === "pdf") ? html`<div class="row"><div class="main"><div class="t">PDF pages are now pictures</div><div class="s">The words can't be selected or searched</div></div></div>` : "")}<div class="row"><div class="main"><div class="t">The copies aren't encrypted</div><div class="s">Anyone you send them to can open them</div></div></div></div></section>
    ${raw(share ? html`<button type="button" class="btn pri hdgo" data-h="share">Share ${ok.length === 1 ? "the copy" : `${String(ok.length)} files`}</button>` : html`<button type="button" class="btn pri hdgo" data-h="save">Download ${ok.length === 1 ? "the copy" : `${String(ok.length)} files`}</button>`)}
    <div class="hdpair">${raw(share ? html`<button type="button" class="btn" data-h="save">${isNative() ? "Save to phone" : "Download"}</button>` : "")}${raw(ok.some((m) => m.kind !== "book") ? '<button type="button" class="btn" data-h="keep">Keep in Documents</button>' : "")}</div>` : "")}
    <p class="hdlast">Your own files haven't changed.</p></div>`;
}
const dropOver = (): void => { over?.remove(); over = null; };
export function drawHide(r: HTMLElement): void {
  root = r; const s = step();
  if (cur >= files.length) cur = Math.max(0, files.length - 1);
  // the look-at page is the phone's; and nothing to look at or give out: back to the start
  if ((s === "check" && (wide() || files[cur]?.state !== "ready")) || (s === "done" && !made.length)) { dropOver(); location.replace(HIDE); return; }
  const f = files[cur], full = s === "check" && !!f?.doc, sc = r.querySelector<HTMLElement>(".hdxw"), pos = [sc?.scrollTop ?? 0, sc?.scrollLeft ?? 0], st0 = r.querySelector<HTMLElement>("#hdStage"), sp = [st0?.scrollTop ?? 0, st0?.scrollLeft ?? 0], focus = (document.activeElement as HTMLElement | null)?.dataset, fk = focus?.sw ? `[data-sw="${focus.sw}"]` : focus?.h ? `[data-h="${focus.h}"]${focus.id ? `[data-id="${CSS.escape(focus.id)}"]` : focus.i ? `[data-i="${focus.i}"]` : focus.k ? `[data-k="${focus.k}"]` : ""}` : "";
  r.innerHTML = html`<div class="mv dv"><div class="wrap" id="dView">${raw(s === "done" ? donePage() : s === "check" ? (full ? "" : checkBook(f!)) : choosePage())}</div></div>`;
  if (full) overlay(f!); else dropOver();
  const x = r.querySelector<HTMLElement>(".hdxw"); if (x && shown === hashKey()) { x.scrollTop = pos[0]!; x.scrollLeft = pos[1]!; }
  const st = r.querySelector<HTMLElement>("#hdStage"); if (st) { stage(st); if (shown === hashKey()) { st.scrollTop = sp[0]!; st.scrollLeft = sp[1]!; } }
  if (fk) (over ?? r).querySelector<HTMLElement>(fk)?.focus({ preventScroll: true });
  shown = hashKey();
  const d = r.querySelector<HTMLElement>("[data-drop]");
  if (d) { d.addEventListener("dragover", (e) => { e.preventDefault(); d.classList.add("in"); }); d.addEventListener("dragleave", () => d.classList.remove("in")); d.addEventListener("drop", (e) => { e.preventDefault(); d.classList.remove("in"); addAll([...(e.dataTransfer?.files ?? [])]); }); }
}
const hashKey = (): string => `${step()}/${String(files[cur]?.id ?? 0)}/${String(page)}/${String(sheet)}/${String(zoom)}`;
const addAll = (l: File[]): void => { void (async () => { for (const f of l) await take(f.name, f); })(); };

/* ---------- making the copies ---------- */
async function make(): Promise<void> {
  const l = ready(); if (busy || !l.length) return;
  const r = rules(), out: Made[] = [], had = new Set<string>(); busy = "Making the copies…"; redraw();
  const say = (t: string): void => { busy = t; document.querySelectorAll('[data-h="ok"],[data-h="make"],[data-h="find"]').forEach((b) => { b.textContent = t; }); };
  for (const f of files) {
    const clean = safeName(f.name, r), i = clean.lastIndexOf("."), ext = f.kind === "pic" ? "jpg" : f.kind === "pdf" ? "pdf" : f.book?.parts.has("xl/vbaProject.bin") ? "xlsm" : "xlsx", stem = `${i > 0 ? clean.slice(0, i) : clean} (details hidden)`;
    let name = `${stem}.${ext}`; for (let n = 2; had.has(name); n++) name = `${stem} ${String(n)}.${ext}`; had.add(name);
    if (f.state !== "ready") { out.push({ name: clean, blob: null, n: 0, msg: f.state === "locked" ? "Still locked, so no copy was made" : f.msg, kind: f.kind }); continue; }
    try {
      say(l.length > 1 ? `Making ${String(l.indexOf(f) + 1)} of ${String(l.length)}…` : "Making the copy…");
      const m = f.book ? await makeBook(f.book, r, f.cells) : await makeCopy(f.doc!, r, f.marks, f.kind === "pic", (n, of) => { if (of > 1) say(`Making page ${String(n)} of ${String(of)}…`); });
      out.push({ name, blob: m.blob, n: m.n, msg: "", kind: f.kind });
    } catch (e) { out.push({ name: clean, blob: null, n: 0, msg: why(e), kind: f.kind }); }
  }
  busy = "";
  if (!hiding()) return;   // left meanwhile
  made = out; pick = null; drawing = picking = false; location.hash = `${HIDE}/done`;
}
/** Pages the app can't read that you haven't looked at: asked about before the copies are made. */
function makeAsk(): void {
  const l = ready().filter((f) => f.doc?.pages.some((g, i) => g.blind && !f.seen.has(i)));
  if (!l.length) return void make();
  const f = l[0]!, p = f.doc!.pages.findIndex((g, i) => g.blind && !f.seen.has(i));
  askConfirm(`Page ${String(p + 1)} of ${f.name} is a picture the app can't read, and you haven't looked at it. Make the copies anyway?`, "Make them", () => void make());
}
const goto = (i: number): void => { cur = i; page = sheet = 0; pick = null; drawing = picking = false; zoom = 1; };
async function keep(): Promise<void> {
  const l = made.filter((m) => m.blob && m.kind !== "book"); if (!l.length || !canAdd()) return;
  const first = from?.owner ?? groups(reader()).flatMap(([, x]) => x)[0]?.owner; if (!first) return toast("Add a person, a property or a heading in Documents first.");
  const id = uid(), added: FileRec[] = [], doc = { id, owner: first, type: "other", title: `${from?.title ?? l[0]!.name.replace(/ \(details hidden\).*$/, "")}, details hidden`.slice(0, 80), added: today() } as Paper;
  try {
    if (needsDriveTap(first)) await connectDrive();
    toast("Encrypting and saving…");
    for (const m of l) added.push(await addFile({ c: "docs", id }, new File([m.blob!], m.name, { type: m.blob!.type }), first));
  } catch (e) { return toast(`Couldn't keep it: ${why(e)}`); }
  docForm(undefined, undefined, { doc, isNew: true, added });
}

function onTap(e: Event): void {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-h]"); if (!b || (b as HTMLButtonElement).disabled || !hiding()) return;
  if (b.closest("label")) e.preventDefault();   // Change, inside a switch's row: only itself
  const a = b.dataset.h!, i = Number(b.dataset.i ?? 0), f = files[cur], m = f?.marks[page];
  const again = (): void => { made = []; redraw(); };
  switch (a) {
    case "add": root?.querySelector<HTMLInputElement>("#hdPick")?.click(); return;
    case "out": { const x = files[i]; x?.doc?.close(); files.splice(i, 1); goto(Math.min(cur, Math.max(0, files.length - 1))); return again(); }
    case "unlock": if (files[i]) unlockSheet(files[i]); return;
    case "edit": return editSheet(b.dataset.k ?? "");
    case "see": goto(i); return redraw();
    case "find": { const k = files.findIndex((x) => x.state === "ready"); if (k < 0) return; if (!wants().length && !["accounts", "upi", "amounts"].some(isOn)) return toast("Switch on something to hide, or add your own."); goto(k); location.hash = `${HIDE}/check`; return; }
    case "leave": location.hash = HIDE; return;
    case "prev": case "next": page += a === "next" ? 1 : -1; pick = null; return redraw();
    case "zoom": zoom = zoom > 2 ? 1 : zoom + 1; return redraw();
    case "draw": drawing = !drawing; pick = null; return redraw();
    case "hit": pick = pick?.t === "hit" && pick.id === b.dataset.id ? null : { t: "hit", id: b.dataset.id! }; return redraw();
    case "drawn": pick = pick?.t === "drawn" && pick.i === i ? pick : { t: "drawn", i }; return redraw();
    case "undraw": if (m && pick?.t === "drawn") { m.drawn.splice(pick.i, 1); pick = null; } return again();
    case "flip": if (m && pick?.t === "hit") { if (!m.off.delete(pick.id)) m.off.add(pick.id); pick = null; } return again();
    case "flipall": {
      if (!f || !m || pick?.t !== "hit") return; const id = pick.id, off = m.off.has(id), h = findOn(f.doc!.pages[page]!, rules()).find((x) => x.id === id);
      if (h) for (const q of alike(f, h.text)) { if (off) f.marks[q.p]!.off.delete(q.id); else f.marks[q.p]!.off.add(q.id); }
      pick = null; return again();
    }
    case "sheet": sheet = i; return redraw();
    case "picking": picking = !picking; return redraw();
    case "cell": {
      if (!f) return; const id = b.dataset.id!, hid = look(f).cells.has(id);
      if (!picking && !hid && !f.cells.off.has(id)) return;   // only what's found answers a tap, unless you're choosing cells
      if (hid) { f.cells.add.delete(id); if (findIn(f.book!, rules(), f.cells).cells.has(id)) f.cells.off.add(id); toast(`${id.split("!")[1]!} shows again`); } else { const was = f.cells.off.delete(id); if (!was) f.cells.add.add(id); }
      return again();
    }
    case "hidecell": f?.cells.add.add(b.dataset.id!); f?.cells.off.delete(b.dataset.id!); return again();
    case "ok": { const k = files.findIndex((x, n) => n > cur && x.state === "ready"); if (k < 0) return makeAsk(); goto(k); return redraw(); }
    case "make": return makeAsk();
    case "share": void shareBlobs(made.filter((x) => x.blob).map((x) => ({ name: x.name, blob: x.blob! }))).catch((x) => toast(`Couldn't share: ${why(x)}`)); return;
    case "save": void (async () => { let say = ""; for (const x of made) if (x.blob) say = await saveBlob(x.name, x.blob.type, x.blob); toast(say); })().catch((x) => toast(`Couldn't save: ${why(x)}`)); return;
    case "keep": void keep(); return;
  }
}
function onChange(e: Event): void {
  const t = e.target as HTMLInputElement; if (!hiding()) return;
  if (t.id === "hdPick") { const l = [...(t.files ?? [])]; t.value = ""; addAll(l); }
  else if (t.dataset.sw) { made = []; save({ sw: { ...(pref().sw ?? {}), [t.dataset.sw]: t.checked } }); }
}
const wired = new WeakSet<HTMLElement>();
export function wireHide(r: HTMLElement): void {
  if (wired.has(r)) return; wired.add(r);
  r.addEventListener("click", onTap); r.addEventListener("change", onChange);
}
/** Lets go of everything: the files, their words and the copies. */
function clear(): void { dropOver(); run++; canvas = null; kept = null; for (const f of files) f.doc?.close(); files = []; made = []; temp = []; from = null; goto(0); }
if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => { if (!hiding()) clear(); else if (step() !== "check") dropOver(); });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && over && !document.querySelector("#mvLayer #modal")?.firstElementChild) { e.preventDefault(); location.hash = HIDE; } });
  let was = false; window.addEventListener("resize", () => { const w = wide(); if (w !== was) { was = w; if (hiding() && files.length) redraw(); } });
}
/** From a paper's own page: its files, ready to look at. */
export function hideFiles(l: { name: string; blob: Blob }[], src: { owner: Owner; type: string; title: string } | null): void {
  clear(); from = src; location.hash = HIDE;
  void (async () => { for (const x of l) await take(x.name, x.blob); })();
}
