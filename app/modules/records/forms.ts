/** Records' sheets: names, headings, fields and values, Routine items, Events, Files, List items, places. */
import { guess, ownLine } from "../../sun/own.ts";
import { html, raw } from "../../core/dom.ts";
import type { Rec } from "../../core/store.ts";
import { filesOf, readFile, removeFile } from "../../core/files.ts";
import { claudeOk } from "../../core/claudenotice.ts";
import { claudeOn } from "../../core/claudeswitch.ts";
import { aiOn } from "../../core/ai.ts";
import { callable } from "../../core/firebase.ts";
import { pdfLines } from "../money/ui/pdf.ts";
import { askConfirm, closeModal, field, openSheet, toast, val } from "../../core/ui.ts";
import { viewFile, costFields, costOps } from "../household/forms.ts";
import { fileTiles } from "../shared/filetiles.ts";
import {
  changesOf, copyPlan, dayLabel, parseRead, readPrompt, evalFormula, habitOf, FTYPES, fieldsOf, headsOf, itemsOf, KINDS, kindOf, latest, linkedTo, names, pinLines, places, rangeText, refsOf, running, SLOTS, moveTime, timeUses, valsOf, whoOf, skipsOf, takesOf, habitOfField,
  type Change, type Doc, type Due, type EpLog, type Event, type Field, type FType, type Head, type Item, type Kind, type Tog, type ListItem, type Log, type Place, type Reader, type RName, type Val,
} from "./data.ts";
import { fromToday, ICON_NAME, ICONS, type Habit } from "../habits/data.ts";
import { rcWrite, reader, today } from "./index.ts";

type Op = { c: string; r: Rec | null; id?: string };
const uid = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const $ = <T extends HTMLElement = HTMLElement>(s: HTMLElement, id: string): T => s.querySelector<T>("#" + id)!;
const num = (s: string): number | undefined => { const n = parseFloat(s.replace(/,/g, "")); return Number.isFinite(n) ? n : undefined; };
const btns = (isNew: boolean, save = "Save", del = "Delete"): string => html`<div class="btns"><button class="btn pri" id="sv" type="button">${save}</button><button class="btn" id="cx" type="button">Cancel</button>${raw(isNew ? "" : html`<button class="btn danger" id="dl" type="button">${del}</button>`)}</div>`;
const check = (id: string, label: string, on: boolean, sub = ""): string => html`<label class="opt"><input type="checkbox" id="f_${id}" ${on ? "checked" : ""}><div><b>${label}</b>${raw(sub ? html`<span>${sub}</span>` : "")}</div></label>`;
const checked = (s: HTMLElement, id: string): boolean => !!s.querySelector<HTMLInputElement>(`#f_${id}`)?.checked;
const placeOpts = (): [string, string][] => [["", "None"], ...places(reader()).map((p) => [p.id, p.name] as [string, string]), ["+", "Add a place or person…"]];

/* ---------- names ---------- */
export function nameForm(id?: string, done?: (n: RName) => void): void {
  const r = reader(), n = id ? r.get<RName>("rcNames", id) : undefined, others = names(r).filter((x) => x.id !== id);
  openSheet(n ? "Name" : "Add a name", html`${raw(field(["nm", "Name", "text", { value: n?.name, ph: "Me" }]))}
    ${raw(!n && others.length ? field(["from", "Start with", "select", { value: "", options: [["", "Nothing (empty)"], ...others.map((o) => [o.id, `${o.name}'s headings and fields (no values)`] as [string, string])] }]) : "")}
    ${raw(btns(!n, n ? "Save" : "Add"))}`, (s) => {
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const name = val("nm"); if (!name) return toast("Type a name.");
      const o: RName = { ...(n ?? { id: uid(), order: names(r).length }), name };
      const ops: Op[] = [{ c: "rcNames", r: o }];
      if (!n && val("from")) ops.push(...copyPlan(r, val("from"), o.id, uid));
      closeModal(); rcWrite(ops); done?.(o);
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => askConfirm(`Delete ${n!.name} and everything under it? Its files go too.`, "Delete", () => { closeModal(); rcWrite(dropName(n!.id)); location.hash = "#/records"; }));
  });
}
function dropName(who: string): Op[] {
  const r = reader(), ops: Op[] = [{ c: "rcNames", id: who, r: null }];
  for (const h of headsOf(r, who)) ops.push(...dropHead(h));
  return ops;
}
function dropHead(h: Head): Op[] {
  const r = reader(), ops: Op[] = [{ c: "rcHeads", id: h.id, r: null }];
  const own = <T extends Rec & { head: string; deleted?: boolean }>(c: string): T[] => r.all<T>(c).filter((x) => x.head === h.id && !x.deleted);
  for (const f of own<Field>("rcFields")) { ops.push({ c: "rcFields", id: f.id, r: null }); for (const v of [...valsOf(r, f.id), ...skipsOf(r, f.id)]) ops.push({ c: "rcVals", id: v.id, r: null }); if (f.habit) ops.push(...stopHabit(f.habit, today())); }
  for (const x of own<Item>("rcItems")) { ops.push({ c: "rcItems", id: x.id, r: null }, ...takesOf(r, x.id).map((k) => ({ c: "rcTakes", id: k.id, r: null }))); if (x.habit) ops.push(...stopHabit(x.habit, today())); }
  for (const c of ["rcEvents", "rcDocs"]) for (const x of own<Rec & { head: string }>(c)) { ops.push({ c, id: x.id, r: null }); for (const f of filesOf({ c, id: x.id })) void removeFile(f); }
  for (const x of own<ListItem>("rcList")) ops.push({ c: "rcList", id: x.id, r: null });
  for (const x of own<Due>("rcDue")) ops.push({ c: "rcDue", id: x.id, r: null });
  return ops;
}

/* ---------- headings ---------- */
export function headForm(who: string, id?: string): void {
  const r = reader(), h = id ? r.get<Head>("rcHeads", id) : undefined;
  let kind: Kind = h?.kind ?? "details";
  openSheet(h ? "Heading" : "Add a heading", html`${raw(field(["ht", "Heading", "text", { value: h?.title, ph: "Your own words" }]))}
    <div class="f"><label>Kind</label><div class="rckinds" role="radiogroup" aria-label="Kind">${raw(KINDS.map((k) => html`<button type="button" class="rckind${k.k === kind ? " on" : ""}" role="radio" aria-checked="${String(k.k === kind)}" data-k="${k.k}" ${h ? "disabled" : ""}><b>${k.label}</b><span>${k.sub}</span></button>`).join(""))}</div>${raw(h ? '<div class="hint">A heading keeps its kind.</div>' : "")}</div>
    ${raw(check("hsum", "Show on the Summary", !!h?.sum, "For List, Routine and Values: what's there now"))}
    <div id="hpinrow" ${raw(kind === "details" ? "" : "hidden")}>${raw(check("hpin", "Pin as a card at the top", !!h?.pin, "Its filled-in fields on the name's page, with Show for large text you can hand over"))}</div>
    ${raw(btns(!h, h ? "Save" : "Add"))}`, (s) => {
    s.querySelectorAll<HTMLElement>("[data-k]").forEach((b) => { b.onclick = () => { kind = b.dataset.k as Kind; s.querySelectorAll<HTMLElement>("[data-k]").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", String(on)); }); $(s, "hpinrow").hidden = kind !== "details"; }; });
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const title = val("ht"); if (!title) return toast("Type the heading.");
      const o: Head = { ...(h ?? { id: uid(), who, kind, order: headsOf(r, who).length }), title } as Head;
      if (checked(s, "hsum")) o.sum = 1; else delete o.sum;
      if (o.kind === "details" && checked(s, "hpin")) o.pin = 1; else delete o.pin;
      // the heading's own pin, when it is changed here, speaks for all of its details again
      const own: Op[] = h && !!h.pin !== !!o.pin ? fieldsOf(r, h.id).filter((f) => f.pin != null).map((f) => { const x = { ...f }; delete x.pin; return { c: "rcFields", r: x }; }) : [];
      closeModal(); rcWrite([{ c: "rcHeads", r: o }, ...own]);
      if (!h) location.hash = `#/records/${who}/h/${o.id}`;
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => askConfirm(`Delete "${h!.title}" and everything under it?`, "Delete", () => { closeModal(); rcWrite(dropHead(h!)); location.hash = `#/records/${who}`; }));
  });
}

/* ---------- fields (Details, Values over time) ---------- */
export function fieldForm(head: string, id?: string): void {
  const r = reader(), f = id ? r.get<Field>("rcFields", id) : undefined, h = r.get<Head>("rcHeads", head)!, isVal = h.kind === "values";
  let type: FType = f?.type ?? "number";
  // a value to follow is one number, two numbers (120/80) or worked out from others (17 Dec 2026)
  let shape: "" | "pair" | "calc" = f?.shape ?? "";
  const others = headsOf(r, h.who).flatMap((x) => fieldsOf(r, x.id)).filter((x) => x.id !== f?.id && x.shape !== "calc" && (x.type === "number" || x.type === "amount" || x.shape === "pair"));
  const shapeRow = (): string => html`<div class="f"><label>What you note</label><div class="rcchips" id="fshapes">${raw(([["", "One number"], ["pair", "Two numbers"], ["calc", "Worked out"]] as const).map(([k, l]) => html`<button type="button" class="hchip${k === shape ? " on" : ""}" data-sh="${k}" aria-pressed="${String(k === shape)}">${l}</button>`).join(""))}</div></div>`;
  const typeRow = (): string => html`<div class="f"><label>Type</label><div class="rcchips" id="ftypes">${raw(FTYPES.map(([k, l]) => html`<button type="button" class="hchip${k === type ? " on" : ""}" data-t="${k}" aria-pressed="${String(k === type)}">${l}</button>`).join(""))}</div></div>`;
  openSheet(f ? "Field" : isVal ? "Add a value to follow" : "Add a field", html`${raw(field(["fl", "Name", "text", { value: f?.label, ph: isVal ? "What you measure" : "Your own words" }]))}
    ${raw(isVal ? shapeRow() : typeRow())}
    ${raw(isVal ? html`<div id="fcalc" hidden>${raw(field(["ff", "Formula", "text", { value: f?.formula, ph: "{Weight} / ({Height} / 100) ^ 2" }]))}<p class="note">Use the names of this person's other fields in {braces}${others.length ? `: ${others.map((x) => `{${x.label}}`).join(", ")}` : ""}. + − × ÷ ^ and brackets work.</p></div>` : "")}
    <div id="fopts" hidden>${raw(field(["fo", "Options (one per line)", "textarea", { value: (f?.options ?? []).join("\n") }]))}</div>
    <div id="funit">${raw(field(["fu", "Unit (optional)", "text", { value: f?.unit, ph: "kg, cm, %" }]))}</div>
    ${raw(isVal ? html`<div class="grid2">${raw(field(["flo", "Your range: from (optional)", "number", { value: f?.lo ?? "", step: "any" }]))}${raw(field(["fhi", "to (optional)", "number", { value: f?.hi ?? "", step: "any" }]))}</div>
      <div class="grid2" id="frange2" hidden>${raw(field(["flo2", "Second number: from (optional)", "number", { value: f?.lo2 ?? "", step: "any" }]))}${raw(field(["fhi2", "to (optional)", "number", { value: f?.hi2 ?? "", step: "any" }]))}</div>
      <div id="ftags">${raw(field(["ftg", "Tags (optional, one per line)", "textarea", { value: (f?.tags ?? []).join("\n"), ph: "Before food\nAfter food" }]))}</div>
      <div id="fplanbox">${raw(check("fplan", "Planned checks", !!f?.plan?.length, "Names for the times it's checked; each can be noted with its time, or skipped"))}
        <div id="fplanrow" ${f?.plan?.length ? "" : "hidden"}><div class="rcchips rcown" id="fplans"></div>
        <div class="rcaddt"><input id="fpnew" maxlength="30" placeholder="Early morning" aria-label="A check's name"><button type="button" class="btn sm pri" id="fpok">Add</button></div>
        <div id="fafter"></div>${raw(check("fphab", "Show in Habits", f ? !!f.habit : true, "A tick for each check, every day"))}</div></div>` : html`<div id="fhist">${raw(check("fh", "Keep history", !!f?.hist, "Each change is kept with its date"))}</div>`)}
    ${raw(check("fsum", "Show on the Summary", !!f?.sum))}
    ${raw(btns(!f, f ? "Save" : "Add"))}`, (s) => {
    const sync = (): void => {
      const c2 = s.querySelector<HTMLElement>("#fcalc"), r2 = s.querySelector<HTMLElement>("#frange2"), tg = s.querySelector<HTMLElement>("#ftags");
      if (c2) c2.hidden = shape !== "calc"; if (r2) r2.hidden = shape !== "pair"; if (tg) tg.hidden = shape === "calc"; const pb = s.querySelector<HTMLElement>("#fplanbox"); if (pb) pb.hidden = shape !== "";
      $(s, "fopts").hidden = !(type === "choice" || type === "dropdown");
      $(s, "funit").hidden = !(isVal || type === "number");
      const hb = s.querySelector<HTMLElement>("#fhist"); if (hb) hb.hidden = !["number", "amount", "text", "choice", "dropdown", "date"].includes(type);
    };
    s.querySelectorAll<HTMLElement>("[data-sh]").forEach((b) => { b.onclick = () => { shape = b.dataset.sh as typeof shape; s.querySelectorAll<HTMLElement>("[data-sh]").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); }); sync(); }; });
    s.querySelectorAll<HTMLElement>("[data-t]").forEach((b) => { b.onclick = () => { type = b.dataset.t as FType; s.querySelectorAll<HTMLElement>("[data-t]").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); }); sync(); }; });
    sync();
    // planned checks (approved mockup, 22 Dec 2026): names, and "remind some time after" one of this name's item times
    let plan = (f?.plan ?? []).slice(), after = { ...(f?.after ?? {}) };
    const items = r.all<Item>("rcItems").filter((i) => !i.deleted && headsOf(r, h.who).some((x) => x.id === i.head));
    const readAfter = (): void => { for (const z of plan) { const sel = s.querySelector<HTMLSelectElement>(`[data-af="${CSS.escape(z)}"]`), hrs = s.querySelector<HTMLInputElement>(`[data-ah="${CSS.escape(z)}"]`); if (!sel) continue; if (sel.value) { const [item, slot] = sel.value.split("|"); after[z] = { item: item!, slot: slot!, mins: Math.max(5, Math.round((Number(hrs?.value) || 2) * 60)) }; } else delete after[z]; } };
    const drawPlan = (): void => {
      const pl = s.querySelector<HTMLElement>("#fplans"); if (!pl) return;
      pl.innerHTML = plan.map((z) => html`<span class="hchip rcslot on rcmine">${z}<button type="button" data-prm="${z}" aria-label="Remove ${z}">×</button></span>`).join("");
      s.querySelector<HTMLElement>("#fafter")!.innerHTML = items.length && plan.length ? html`<p class="note">Remind (optional)</p>${raw(plan.map((z) => { const a = after[z]; return html`<div class="rctogrow"><b>${z}</b><label><span>after</span><select data-af="${z}"><option value="">—</option>${raw(items.flatMap((i) => i.slots.map((sl) => { const k = `${i.id}|${sl}`; return html`<option value="${k}" ${a && `${a.item}|${a.slot}` === k ? "selected" : ""}>${i.label} · ${sl}</option>`; })).join(""))}</select></label><label><span>hours</span><input type="number" data-ah="${z}" min="0.25" step="0.25" value="${String(a ? a.mins / 60 : 2)}" inputmode="decimal"></label></div>`; }).join(""))}` : "";
    };
    const addPlan = (): void => { readAfter(); const v = (s.querySelector<HTMLInputElement>("#fpnew")?.value ?? "").replace(/\|/g, "/").trim().slice(0, 30); if (v && !plan.some((z) => z.toLowerCase() === v.toLowerCase())) plan.push(v); const i0 = s.querySelector<HTMLInputElement>("#fpnew"); if (i0) i0.value = ""; drawPlan(); };
    drawPlan();
    s.querySelector<HTMLInputElement>("#f_fplan")?.addEventListener("change", (e) => { s.querySelector<HTMLElement>("#fplanrow")!.hidden = !(e.target as HTMLInputElement).checked; });
    s.querySelector<HTMLElement>("#fpok")?.addEventListener("click", addPlan);
    s.querySelector<HTMLInputElement>("#fpnew")?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addPlan(); } });
    s.querySelector<HTMLElement>("#fplans")?.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-prm]"); if (!b) return; readAfter(); plan = plan.filter((z) => z !== b.dataset.prm); delete after[b.dataset.prm!]; drawPlan(); });
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const label = val("fl"); if (!label) return toast("Type the name.");
      if ((s.querySelector<HTMLInputElement>("#fpnew")?.value ?? "").trim()) addPlan();
      const o: Field = { ...(f ?? { id: uid(), head, order: fieldsOf(r, head).length }), label, type: isVal ? "number" : type } as Field;
      const opts = val("fo").split("\n").map((x) => x.trim()).filter(Boolean);
      if ((o.type === "choice" || o.type === "dropdown") && opts.length < 2) return toast("Type at least two options, one per line.");
      if (o.type === "choice" || o.type === "dropdown") o.options = opts; else delete o.options;
      if ((isVal || o.type === "number") && val("fu")) o.unit = val("fu"); else delete o.unit;
      if (isVal) {
        o.hist = 1; const lo = num(val("flo")), hi = num(val("fhi")); if (lo != null) o.lo = lo; else delete o.lo; if (hi != null) o.hi = hi; else delete o.hi;
        if (shape) o.shape = shape; else delete o.shape;
        const lo2 = num(val("flo2")), hi2 = num(val("fhi2"));
        if (shape === "pair" && lo2 != null) o.lo2 = lo2; else delete o.lo2;
        if (shape === "pair" && hi2 != null) o.hi2 = hi2; else delete o.hi2;
        const tags = val("ftg").split("\n").map((x) => x.trim()).filter(Boolean);
        if (shape !== "calc" && tags.length) o.tags = tags; else delete o.tags;
        if (shape === "calc") {
          const fm = val("ff"); if (!fm) return toast("Type the formula.");
          const miss = refsOf(fm).filter((k) => !others.some((x) => x.label.trim().toLowerCase() === k.toLowerCase()));
          if (!refsOf(fm).length) return toast("Use at least one field's name in {braces}.");
          if (miss.length) return toast(`No field called ${miss.map((k) => `{${k}}`).join(", ")} for this person.`);
          const probe = evalFormula(fm, Object.fromEntries(refsOf(fm).map((k) => [k.toLowerCase(), 2])));
          if (probe == null) return toast("The formula doesn't work out: check the brackets and signs.");
          o.formula = fm;
        } else delete o.formula;
      }
      else if (checked(s, "fh")) o.hist = 1; else delete o.hist;
      if (checked(s, "fsum")) o.sum = 1; else delete o.sum;
      const ops: Op[] = [];
      if (isVal && shape !== "pair" && shape !== "calc" && checked(s, "fplan") && plan.length) {
        readAfter();
        if (o.plan?.join("|") !== plan.join("|")) o.planFrom = f?.plan?.length ? (o.planFrom ?? today()) : today();
        o.plan = plan; const af = Object.fromEntries(Object.entries(after).filter(([z]) => plan.includes(z))); if (Object.keys(af).length) o.after = af; else delete o.after;
        if (checked(s, "fphab")) { o.habit = o.habit ?? uid(); ops.push({ c: "habits", r: keptRule(r.get<Rec>("habits", o.habit), habitOfField(o)) }); }
        else if (o.habit) { ops.push(...stopHabit(o.habit, today())); delete o.habit; }
      } else { if (o.habit) ops.push(...stopHabit(o.habit, today())); delete o.plan; delete o.planFrom; delete o.after; delete o.habit; }
      closeModal(); rcWrite([{ c: "rcFields", r: o }, ...ops]);
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => askConfirm(`Delete "${f!.label}" and its values?`, "Delete", () => { closeModal(); rcWrite([{ c: "rcFields", id: f!.id, r: null }, ...[...valsOf(r, f!.id), ...skipsOf(r, f!.id)].map((v) => ({ c: "rcVals", id: v.id, r: null })), ...(f!.habit ? stopHabit(f!.habit, today()) : [])]); }));
  });
}
/** The input for a field's value, by its type. */
export function valueInput(f: Field, v: Val["v"] | undefined, id = "vv", v2?: number, tag?: string): string {
  const s = v == null ? "" : String(v);
  const tags = f.tags?.length ? html`<div class="f"><label>Tag</label><div class="rcchips" role="radiogroup" aria-label="Tag">${raw(["", ...f.tags].map((o) => html`<label class="hchip rcradio${o === (tag ?? "") ? " on" : ""}"><input type="radio" name="f_${id}_tag" value="${o}" ${o === (tag ?? "") ? "checked" : ""}>${o || "None"}</label>`).join(""))}</div></div>` : "";
  if (f.shape === "pair") return html`<div class="f"><label>${f.label}${f.unit ? ` (${f.unit})` : ""}</label><div class="rcpair"><input id="f_${id}" type="number" step="any" inputmode="decimal" value="${s}" aria-label="${f.label}, first number"><span aria-hidden="true">/</span><input id="f_${id}2" type="number" step="any" inputmode="decimal" value="${v2 != null ? String(v2) : ""}" aria-label="${f.label}, second number"></div></div>${raw(tags)}`;
  if (tags) return field([id, `${f.label}${f.unit ? ` (${f.unit})` : ""}`, "number", { value: s, step: "any" }]) + tags;
  if (f.type === "check") return check(id, f.label, !!v);
  if (f.type === "choice") return html`<div class="f"><label>${f.label}</label><div class="rcchips" role="radiogroup" aria-label="${f.label}">${raw((f.options ?? []).map((o) => html`<label class="hchip rcradio${o === s ? " on" : ""}"><input type="radio" name="f_${id}" value="${o}" ${o === s ? "checked" : ""}>${o}</label>`).join(""))}</div></div>`;
  if (f.type === "dropdown") return field([id, f.label, "select", { value: s, options: [["", "—"], ...(f.options ?? []).map((o) => [o, o] as [string, string])] }]);
  if (f.type === "date") return field([id, f.label, "date", { value: s }]);
  if (f.type === "long") return field([id, f.label, "textarea", { value: s }]);
  if (f.type === "text") return field([id, f.label, "text", { value: s }]);
  return field([id, `${f.label}${f.type === "amount" ? " (₹)" : f.unit ? ` (${f.unit})` : ""}`, "number", { value: s, step: "any" }]);
}
/** A pair's second number and a value's tag, from the form (17 Dec 2026). */
export function readExtra(s: HTMLElement, f: Field, id = "vv"): { v2?: number; tag?: string } | null {
  const out: { v2?: number; tag?: string } = {};
  if (f.shape === "pair") { const n = num(val(`${id}2`)); if (n == null) return null; out.v2 = n; }
  const tg = s.querySelector<HTMLInputElement>(`input[name="f_${id}_tag"]:checked`)?.value; if (tg) out.tag = tg;
  return out;
}
export function readValue(s: HTMLElement, f: Field, id = "vv"): Val["v"] | null {
  if (f.type === "check") return checked(s, id);
  if (f.type === "choice") return s.querySelector<HTMLInputElement>(`input[name="f_${id}"]:checked`)?.value ?? null;
  const t = val(id);
  if (!t) return null;
  if (f.type === "number" || f.type === "amount") { const n = num(t); return n == null ? null : n; }
  return t;
}
/** A field's value: replaced, or (keeping history) a new dated one. */
export function valueForm(fieldId: string, valId?: string): void {
  const r = reader(), f = r.get<Field>("rcFields", fieldId)!, v = valId ? r.get<Val>("rcVals", valId) : (f.hist ? undefined : latest(r, f.id));
  const t = today();
  openSheet(f.label, html`${raw(valueInput(f, v?.v, "vv", v?.v2, v?.tag))}${raw(f.hist ? field(["vd", "Date", "date", { value: v?.date ?? t }]) : "")}
    ${raw(f.lo != null || f.hi != null ? html`<p class="note">Your range: ${rangeText(f)}${f.unit ? ` ${f.unit}` : ""}</p>` : "")}${raw(btns(!v || (!f.hist && !v)))}`, (s) => {
    s.querySelectorAll<HTMLInputElement>(".rcradio input").forEach((i) => { i.onchange = () => s.querySelectorAll(".rcradio").forEach((l) => l.classList.toggle("on", (l.querySelector("input") as HTMLInputElement).checked)); });
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const x = readValue(s, f), ex = readExtra(s, f);
      if (x == null || x === "" || !ex) return toast(f.shape === "pair" ? "Fill in both numbers." : "Fill it in first.");
      const o: Val = { ...(v ?? { id: f.hist ? uid() : f.id, field: f.id }), v: x, date: f.hist ? val("vd") || t : t } as Val;
      delete o.v2; delete o.tag; Object.assign(o, ex);
      closeModal(); rcWrite([{ c: "rcVals", r: o }]);
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => { closeModal(); rcWrite([{ c: "rcVals", id: v!.id, r: null }]); });
  });
}

/* ---------- Routine ---------- */
/** A linked habit brought in step: when its times a day change, the days before keep how many they had (24 Dec 2026). */
function keptRule(was: Rec | undefined, now: Rec, when = today()): Rec {
  if (!was) return now;
  const next = { ...was, ...now } as Habit;
  if (next.kind === "check") delete next.target;
  return (was as { deleted?: boolean }).deleted ? next : fromToday(was as Habit, next, when);
}
function stopHabit(habitId: string, day: string): Op[] { const h = reader().get<Rec>("habits", habitId); return h ? [{ c: "habits", r: { ...h, stopped: day } }] : []; }
/** Saves a Routine item with its history line and its habit (kept in step). */
export function itemOps(x: Item, prev: Item | undefined, by?: string, when = today(), note?: string): Op[] {
  const ops: Op[] = [{ c: "rcItems", r: x }];
  const ch = prev ? changesOf(prev, x, when) : [];
  const what: Log["what"] | "" = !prev ? "start" : x.stopped && !prev.stopped ? "stop" : ch.length ? "change" : "";
  const sum = what === "start" ? [x.slots.join(", "), `from ${dayLabel(x.from, when)}`, x.left != null ? `${String(x.left)} left` : ""].filter(Boolean).join(" · ")
    : what === "stop" ? `Ran ${dayLabel(x.from, when)} to ${dayLabel(x.stopped!, when)}` : "";
  if (what) ops.push({ c: "rcLog", r: { id: uid(), item: x.id, date: what === "stop" ? x.stopped! : what === "start" ? x.from : when, what, ...(note ? { note } : {}), ...(by ? { by } : {}), ...(what === "change" ? { ch } : {}), ...(sum ? { sum } : {}) } as Log });
  if (x.habit) ops.push({ c: "habits", r: keptRule(reader().get<Rec>("habits", x.habit), habitOf(x), when) });
  return ops;
}
export function itemForm(head: string, id?: string): void {
  const r = reader(), x = id ? r.get<Item>("rcItems", id) : undefined, t = today();
  // times (approved mockup, 12 Dec 2026): quick picks, and your own labels added with + and taken off with ×
  let slots = (x?.slots ?? ["Morning"]).slice(), icon = x?.icon ?? "";
  const used = [...new Set(r.all<Item>("rcItems").filter((i) => !i.deleted).flatMap((i) => i.slots))].filter((z) => !SLOTS.includes(z));
  openSheet(x ? x.label : "Add an item", html`${raw(ownLine("rcItems", x, x?.label ?? "", guess(x?.label ?? "", "💊")))}${raw(field(["il", "Name", "text", { value: x?.label, ph: "Your own words" }]))}
    <div class="f"><label>Times in the day</label><div class="rcchips" id="iquick"></div><div class="rcchips rcown" id="iown"></div>
      <div class="rcaddt" id="iaddrow" hidden><input id="inew" list="iused" maxlength="30" placeholder="After breakfast" aria-label="Your own time"><datalist id="iused">${raw(used.map((z) => html`<option value="${z}">`).join(""))}</datalist><button type="button" class="btn sm pri" id="inewok">Add</button></div></div>
    <div class="f"><label>Icon in Habits</label><div class="hbicons rcicons">${raw(ICONS.map((e) => html`<button type="button" data-icon="${e}" aria-label="${ICON_NAME[e] ?? "Icon"}" class="${e === icon ? "on" : ""}" aria-pressed="${String(e === icon)}">${e}</button>`).join(""))}</div></div>
    <div class="grid2">${raw(field(["ifrom", "From", "date", { value: x?.from ?? t }]))}${raw(field(["iuntil", "Until (optional)", "date", { value: x?.until ?? "" }]))}</div>
    <div class="grid2">${raw(field(["ileft", "How many left (optional)", "number", { value: x?.left ?? "", step: "1" }]))}${raw(field(["ialert", "Remind me at (optional)", "number", { value: x?.alert ?? "", step: "1" }]))}</div>
    ${raw(check("ihab", "Show in Habits", x ? !!x.habit : true, "A tick for each time, every day it runs"))}
    ${raw(check("iamt", "Note an amount each time", x?.amt != null, "Tapping a time asks how much, and when"))}
    <div id="iamtrow" ${x?.amt != null ? "" : "hidden"}>${raw(field(["iunit", "Counted in", "text", { value: x?.amt ?? "", ph: "units, ml, tablets…" }]))}</div>
    <details class="rctog" ${x?.with && Object.keys(x.with).length ? "open" : ""}><summary>Note together (optional)</summary>
      <p class="note">When one of its times is noted, note these in the same sheet.</p><div id="itog"></div></details>
    ${raw(field(["inote", "Note (optional)", "text", { value: x?.note }]))}
    ${raw(x && !x.stopped ? html`<button type="button" class="btn danger wide" id="istop">Stop today</button>` : "")}
    ${raw(btns(!x, x ? "Save" : "Add"))}`, (s) => {
    const order = (): void => { slots = [...SLOTS.filter((z) => slots.includes(z)), ...slots.filter((z) => !SLOTS.includes(z))]; };
    const drawTimes = (): void => {
      order();
      s.querySelector("#iquick")!.innerHTML = SLOTS.map((z) => html`<button type="button" class="hchip rcslot${slots.includes(z) ? " on" : ""}" data-q="${z}" aria-pressed="${String(slots.includes(z))}">${z}</button>`).join("");
      s.querySelector("#iown")!.innerHTML = slots.filter((z) => !SLOTS.includes(z)).map((z) => html`<span class="hchip rcslot on rcmine">${z}<button type="button" data-rm="${z}" aria-label="Remove ${z}">×</button></span>`).join("")
        + html`<button type="button" class="hchip rcplus" id="iadd"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add a time</button>`;
    };
    // note together (approved mockup, 22 Dec 2026): per time, another item's time of the same name, and a value asked before
    const who = whoOf(r, head), mine = new Set(headsOf(r, who).map((h) => h.id));
    const others = r.all<Item>("rcItems").filter((i) => !i.deleted && mine.has(i.head) && i.id !== x?.id);
    const vfields = r.all<Field>("rcFields").filter((f) => !f.deleted && mine.has(f.head) && r.get<Head>("rcHeads", f.head)?.kind === "values" && f.shape !== "calc");
    let tog: Record<string, Tog> = JSON.parse(JSON.stringify(x?.with ?? {})) as Record<string, Tog>;
    const drawTog = (): void => {
      const el = s.querySelector<HTMLElement>("#itog")!;
      const opts = (cur: string): string => html`<option value="">—</option>${raw(others.flatMap((i) => i.slots.map((z) => { const k = `${i.id}|${z}`; return html`<option value="${k}" ${k === cur ? "selected" : ""}>${i.label} · ${z}</option>`; })).join(""))}`;
      el.innerHTML = slots.map((z) => { const t0 = tog[z] ?? {}, p = t0.parts?.[0]; return html`<div class="rctogrow"><b>${z}</b>
        <label><span>Also note</span><select data-tp="${z}">${raw(opts(p ? `${p.item}|${p.slot}` : ""))}</select></label>
        ${raw(vfields.length ? html`<label><span>Ask before</span><select data-ta="${z}"><option value="">—</option>${raw(vfields.map((f) => html`<option value="${f.id}" ${f.id === t0.ask ? "selected" : ""}>${f.label}</option>`).join(""))}</select></label>` : "")}</div>`; }).join("");
    };
    const readTog = (): void => {
      const n0: Record<string, Tog> = {};
      for (const z of slots) {
        const p = s.querySelector<HTMLSelectElement>(`[data-tp="${CSS.escape(z)}"]`)?.value ?? "", a = s.querySelector<HTMLSelectElement>(`[data-ta="${CSS.escape(z)}"]`)?.value ?? "";
        const t0: Tog = {}; if (p) { const [item, slot] = p.split("|"); t0.parts = [{ item: item!, slot: slot! }]; } if (a) t0.ask = a;
        if (t0.parts || t0.ask) n0[z] = t0;
      }
      tog = n0;
    };
    const drawTimes0 = drawTimes;
    const drawAll = (): void => { if (s.querySelector("#itog")?.childElementCount) readTog(); drawTimes0(); drawTog(); };
    drawTimes(); drawTog();
    s.querySelector<HTMLInputElement>("#f_iamt")!.addEventListener("change", (e) => { s.querySelector<HTMLElement>("#iamtrow")!.hidden = !(e.target as HTMLInputElement).checked; });
    const addOwn = (): void => { const v = (s.querySelector<HTMLInputElement>("#inew")!.value).replace(/\|/g, "/").trim().slice(0, 30); if (v && !slots.some((z) => z.toLowerCase() === v.toLowerCase())) slots.push(v); s.querySelector<HTMLInputElement>("#inew")!.value = ""; s.querySelector<HTMLElement>("#iaddrow")!.hidden = true; drawAll(); };
    s.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-q],[data-rm],#iadd,#inewok,[data-icon]"); if (!b) return;
      if (b.dataset.q) { slots = slots.includes(b.dataset.q) ? slots.filter((z) => z !== b.dataset.q) : [...slots, b.dataset.q]; drawAll(); }
      else if (b.dataset.rm) { slots = slots.filter((z) => z !== b.dataset.rm); drawAll(); }
      else if (b.id === "iadd") { s.querySelector<HTMLElement>("#iaddrow")!.hidden = false; s.querySelector<HTMLInputElement>("#inew")!.focus(); }
      else if (b.id === "inewok") addOwn();
      else if (b.dataset.icon) { icon = icon === b.dataset.icon ? "" : b.dataset.icon; s.querySelectorAll<HTMLElement>("[data-icon]").forEach((y) => { y.classList.toggle("on", y.dataset.icon === icon); y.setAttribute("aria-pressed", String(y.dataset.icon === icon)); }); }
    });
    s.querySelector<HTMLInputElement>("#inew")!.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addOwn(); } });
    const read = (): Item | null => {
      const label = val("il"); if (!label) { toast("Type the name."); return null; }
      if ((s.querySelector<HTMLInputElement>("#inew")!.value).trim()) addOwn();   // typed but not added yet
      const sl = slots.slice();
      if (!sl.length) { toast("Pick at least one time."); return null; }
      const o: Item = { ...(x ?? { id: uid(), head }), label, slots: sl, from: val("ifrom") || t } as Item;
      if (icon) o.icon = icon; else delete o.icon;
      if (val("iuntil")) o.until = val("iuntil"); else delete o.until;
      const left = num(val("ileft")), alert = num(val("ialert"));
      if (left != null) { if (left !== x?.left) o.leftOn = t; o.left = Math.round(left); } else { delete o.left; delete o.leftOn; }
      if (alert != null) o.alert = Math.round(alert); else delete o.alert;
      if (val("inote")) o.note = val("inote"); else delete o.note;
      if (checked(s, "ihab")) o.habit = o.habit ?? uid(); else if (o.habit) { delete o.habit; }
      if (checked(s, "iamt")) o.amt = val("iunit").slice(0, 20); else delete o.amt;
      readTog(); const w = Object.fromEntries(Object.entries(tog).filter(([z]) => sl.includes(z)));
      if (Object.keys(w).length) o.with = w; else delete o.with;
      return o;
    };
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const o = read(); if (!o) return;
      const more: Op[] = [], fresh = o.slots.filter((z) => !(x?.slots ?? []).includes(z));
      const gone = (x?.slots ?? []).filter((z) => !o.slots.includes(z)).map((z) => ({ z, u: timeUses(r, x!.id, z) })).filter(({ u }) => u.past || u.after.length || u.parts.length);
      // each step sees the ones before it (two times renamed at once can touch the same record)
      const now = new Map<string, Rec>(), rr: Reader = { all: <T extends Rec>(c: string) => r.all<T>(c).map((z) => (now.get(`${c}/${z.id}`) as T | undefined) ?? z), get: <T extends Rec>(c: string, i: string) => (now.get(`${c}/${i}`) as T | undefined) ?? r.get<T>(c, i) };
      const move = (z: string, to: string | null): void => { for (const op of moveTime(rr, o, x!, z, to)) { now.set(`${op.c}/${op.r.id}`, op.r); more.push(op); } };
      const done = (): void => { const ops = [...itemOps(o, x), ...more]; if (x?.habit && !o.habit) ops.push(...stopHabit(x.habit, t)); rcWrite(ops); };
      const ask = (): void => {
        const g = gone.shift(); if (!g) { done(); return; }
        if (!fresh.length) { move(g.z, null); if (g.u.after.length) toast(`The reminder after ${g.z} stops.`); ask(); return; }
        const has = [g.u.past ? `${String(g.u.past)} past ${g.u.past === 1 ? "entry" : "entries"}` : "", ...g.u.after.map((a) => `a reminder: ${a.name}, ${a.mins % 60 ? `${String(a.mins)} minutes` : `${String(a.mins / 60)} hour${a.mins === 60 ? "" : "s"}`} later`), ...g.u.parts.map((p) => `a link from ${p}`)].filter(Boolean);
        openSheet(`Is this a new name for ${g.z}?`, html`<p>${g.z} has ${has.length > 1 ? `${has.slice(0, -1).join(", ")} and ${has.at(-1)!}` : has[0]!}.</p>
          <div class="lockopts">${raw(fresh.map((z, i) => html`<button class="btn pri" type="button" data-to="${String(i)}">Yes, rename to ${z}</button>`).join(""))}
          <p class="note">What's above moves to the new name.</p>
          <button class="btn" type="button" id="rnNo">No, it's a different time</button>
          <p class="note">${g.u.past ? `Past entries stay as ${g.z}. ` : ""}${g.u.after.length ? "The reminder stops." : g.u.parts.length ? "The link stops." : ""}</p></div>`, (w) => {
          w.querySelectorAll<HTMLElement>("[data-to]").forEach((b) => { b.onclick = () => { const to = fresh.splice(Number(b.dataset.to), 1)[0]!; move(g.z, to); closeModal(); ask(); }; });
          w.querySelector<HTMLElement>("#rnNo")!.onclick = () => { move(g.z, null); closeModal(); ask(); };
        });
      };
      closeModal(); ask();
    };
    s.querySelector<HTMLElement>("#istop")?.addEventListener("click", () => { const o = read(); if (!o) return; o.stopped = t; closeModal(); rcWrite(itemOps(o, x)); toast(`${o.label} stopped`); });
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => askConfirm(`Delete "${x!.label}" and its history? To keep the history, use Stop.`, "Delete", () => {
      closeModal(); rcWrite([{ c: "rcItems", id: x!.id, r: null }, ...takesOf(r, x!.id).map((k) => ({ c: "rcTakes", id: k.id, r: null })), ...r.all<Log>("rcLog").filter((l) => l.item === x!.id && !l.deleted).map((l) => ({ c: "rcLog", id: l.id, r: null })), ...(x!.habit ? stopHabit(x!.habit, t) : [])]);
    }));
  });
}

/* ---------- Events ---------- */
/** The Routine headings of a name and their running items, for linking from an event. */
const routines = (who: string): Head[] => headsOf(reader(), who).filter((h) => h.kind === "routine");
export function eventForm(head: string, id?: string, opt: { event?: Partial<Event>; isNew?: boolean } = {}): void {
  const r = reader(), e0 = id ? r.get<Event>("rcEvents", id) : undefined, t = today(), who = whoOf(r, head);
  const isNew = opt.isNew ?? !e0, e: Event = { ...(e0 ?? { id: uid(), head, title: "", date: t }), ...(opt.event ?? {}) } as Event;
  const owner = { c: "rcEvents", id: e.id }, links = linkedTo(r, e.id), rts = routines(who);
  const runningNow = rts.flatMap((h) => itemsOf(r, h.id).filter((x) => running(x, e.date) || running(x, t) || links.some((l) => l.item.id === x.id)));
  openSheet(isNew ? "Add an entry" : e.title, html`<div class="grid2">${raw(field(["et", "Title", "text", { value: e.title, ph: "Your own words" }]))}${raw(field(["ed", "Date", "date", { value: e.date }]))}</div>
    ${raw(field(["place", "Place or person", "select", { value: e.place ?? "", options: placeOpts() }]))}
    ${raw(field(["en", "Notes", "textarea", { value: e.notes }]))}
    ${raw(!e.log?.length ? check("eep", "An episode", !!e.ep, "Log readings and what was given, at times, until you end it") : "")}
    <div class="f"><label>Files</label><div class="hhfiles" id="eFiles"></div></div>
    ${raw(rts.length ? html`<div class="f"><label>Routine items from this entry</label><div class="list rclinks">${raw(runningNow.map((x) => { const l = links.find((k) => k.item.id === x.id); const dl = (d?: string): string => (d ? dayLabel(d, t) : "");
      return html`<label class="row"><input type="checkbox" data-stop="${x.id}" ${l?.what === "stop" ? "checked disabled" : x.stopped ? "disabled" : ""}><span class="main"><span class="t">${x.label} · ${x.slots.join(", ")}</span><span class="s">${l?.what === "start" ? `started here, ${dl(x.from)}` : l?.what === "stop" ? `stopped here, ${dl(x.stopped)}` : x.stopped ? `stopped ${dl(x.stopped)}` : `running since ${dl(x.from)} · tick to stop it from this entry's date`}</span></span></label>`; }).join("") || html`<p class="note">Nothing running.</p>`)}</div>
      <div class="rcnew" id="eNew"></div><button type="button" class="btn sm" id="eAdd">+ Start an item here</button></div>` : "")}
    <div class="grid2">${raw(field(["enext", "Next step (optional)", "date", { value: e.next ?? "" }]))}${raw(field(["enw", "What", "text", { value: e.nextWhat, ph: "Follow-up" }]))}</div>
    ${raw(check("enearly", "Remind me a day before too", !!e.early))}
    ${raw(e.txnId ? html`<p class="note">₹${String((e.cost ?? 0) / 100)} is in Money.</p>` : costFields([/personal/i, /other/i], "Amount (₹, optional)"))}
    ${raw(btns(isNew))}`, (s) => {
    const draft = (): Event => ({ ...e, title: val("et"), date: val("ed") || t, notes: val("en") });
    // a file viewed, or a place added, comes back to this entry as it was typed (read before the sheet goes)
    fileTiles(s, "eFiles", owner, (f) => { const d = draft(); viewFile(f, () => eventForm(head, e.id, { event: d, isNew })); });
    const sel = s.querySelector<HTMLSelectElement>("#f_place");
    if (sel) sel.onchange = () => { if (sel.value !== "+") return; const d = draft(); placeForm(undefined, (p) => eventForm(head, e.id, { event: { ...d, place: p.id }, isNew })); };
    let fresh = 0;
    s.querySelector<HTMLElement>("#eAdd")?.addEventListener("click", () => {
      const i = fresh++;
      $(s, "eNew").insertAdjacentHTML("beforeend", html`<div class="card rcnewitem" data-new="${String(i)}">${raw(rts.length > 1 ? field([`nh${i}`, "Under", "select", { value: rts[0]!.id, options: rts.map((h) => [h.id, h.title] as [string, string]) }]) : "")}${raw(field([`nl${i}`, "Name", "text", {}]))}
        <div class="rcchips">${raw(SLOTS.map((z, k) => html`<label class="hchip rcslot${k === 0 ? " on" : ""}"><input type="checkbox" value="${z}" ${k === 0 ? "checked" : ""}>${z}</label>`).join(""))}</div>
        ${raw(field([`nu${i}`, "Until (optional)", "date", {}]))}</div>`);
      s.querySelectorAll<HTMLInputElement>(`[data-new="${String(i)}"] .rcslot input`).forEach((x) => { x.onchange = () => x.parentElement!.classList.toggle("on", x.checked); });
    });
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const o = draft(); if (!o.title) return toast("Type a title.");
      if (val("place") && val("place") !== "+") o.place = val("place"); else delete o.place;
      if (!o.notes) delete o.notes;
      if (!o.log?.length) { if (checked(s, "eep")) o.ep = 1; else { delete o.ep; delete o.end; } }
      if (val("enext")) { o.next = val("enext"); if (val("enw")) o.nextWhat = val("enw"); else delete o.nextWhat; if (checked(s, "enearly")) o.early = 1; else delete o.early; } else { delete o.next; delete o.nextWhat; delete o.early; }
      if (!e.txnId) Object.assign(o, costOps(s, o.title, o.date));
      const ops: Op[] = [{ c: "rcEvents", r: o }];
      for (const b of s.querySelectorAll<HTMLInputElement>("[data-stop]:checked:not(:disabled)")) { const x = r.get<Item>("rcItems", b.dataset.stop!); if (x && !x.stopped) ops.push(...itemOps({ ...x, stopped: o.date }, x, o.id)); }
      for (const card of s.querySelectorAll<HTMLElement>("[data-new]")) {
        const i = card.dataset.new!, label = val(`nl${i}`); if (!label) continue;
        const sl = [...card.querySelectorAll<HTMLInputElement>(".rcslot input:checked")].map((x) => x.value);
        const x: Item = { id: uid(), head: val(`nh${i}`) || rts[0]!.id, label, slots: sl.length ? sl : ["Morning"], from: o.date, by: o.id, habit: uid() } as Item;
        if (val(`nu${i}`)) x.until = val(`nu${i}`);
        ops.push(...itemOps(x, undefined, o.id));
      }
      closeModal(); rcWrite(ops); toast(isNew ? "Added" : "Saved");
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => askConfirm(`Delete "${e.title}" and its files? Items it started stay.`, "Delete", () => {
      for (const f of filesOf(owner)) void removeFile(f);
      closeModal(); rcWrite([{ c: "rcEvents", id: e.id, r: null }]);
    }));
  });
}

/* ---------- Files ---------- */
export function docForm(head: string, id?: string, opt: { doc?: Partial<Doc>; isNew?: boolean } = {}): void {
  const r = reader(), d0 = id ? r.get<Doc>("rcDocs", id) : undefined, t = today(), who = whoOf(r, head);
  const isNew = opt.isNew ?? !d0, d: Doc = { ...(d0 ?? { id: uid(), head, title: "", date: t }), ...(opt.doc ?? {}) } as Doc;
  const owner = { c: "rcDocs", id: d.id };
  // values typed from this file go into the name's Values over time
  const vfs = headsOf(r, who).filter((h) => h.kind === "values").flatMap((h) => fieldsOf(r, h.id)).filter((f) => !f.shape);
  const mine = new Map(r.all<Val>("rcVals").filter((v) => v.src === d.id && !v.deleted).map((v) => [v.field, v]));
  openSheet(isNew ? "Add files" : d.title, html`<div class="grid2">${raw(field(["dt", "Title", "text", { value: d.title, ph: "Your own words" }]))}${raw(field(["dd", "Date", "date", { value: d.date }]))}</div>
    ${raw(field(["place", "Place or person", "select", { value: d.place ?? "", options: placeOpts() }]))}
    <div class="f"><label>Files</label><div class="hhfiles" id="dFiles"></div></div>
    ${raw(field(["dn", "Note (optional)", "textarea", { value: d.note }]))}
    ${raw(vfs.length ? html`<details class="rcvals" ${mine.size ? "open" : ""}><summary>Values from this file</summary><div class="grid2">${raw(vfs.map((f) => field([`dv_${f.id}`, `${f.label}${f.unit ? ` (${f.unit})` : ""}`, "number", { value: mine.get(f.id)?.v as number ?? "", step: "any" }])).join(""))}</div><p class="note">They go into ${raw([...new Set(vfs.map((f) => r.get<Head>("rcHeads", f.head)?.title ?? ""))].map((x) => html`<b>${x}</b>`).join(", "))}, dated with this file.</p>${raw(aiOn() && claudeOn() ? html`<div class="btns"><button class="btn" type="button" id="dread">✨ Read values with Claude</button></div><p class="note">The PDF text and these names are sent to Claude (through the app's own server) to pick out the numbers. It isn't kept or used for training. Check every value before saving.</p>` : "")}</details>` : "")}
    ${raw(btns(isNew))}`, (s) => {
    const draft = (): Doc => ({ ...d, title: val("dt"), date: val("dd") || t, note: val("dn") });
    const tiles = fileTiles(s, "dFiles", owner, (f) => { const x = draft(); viewFile(f, () => docForm(head, d.id, { doc: x, isNew })); });
    s.querySelector<HTMLButtonElement>("#dread")?.addEventListener("click", async () => {
      const b = $<HTMLButtonElement>(s, "dread");
      try {
        b.disabled = true; b.textContent = "Reading the file…";
        let text = "";
        for (const f of tiles.picked.filter((x) => x.type === "application/pdf")) text += (await pdfLines(f)).join("\n") + "\n";
        if (!text.trim()) for (const f of filesOf(owner).filter((x) => x.mime === "application/pdf")) text += (await pdfLines(await readFile(f))).join("\n") + "\n";
        if (!text.trim()) { toast(filesOf(owner).length || tiles.picked.length ? "This file has no text to read (a scan or a photo). Type the values instead." : "Add the PDF first."); return; }
        b.textContent = "Claude is reading the values…";
        const got = parseRead(await askRead(readPrompt(vfs, text)), vfs);
        if (!got.size) { toast("No values found. Type them instead."); return; }
        for (const [id, v] of got) { const i = s.querySelector<HTMLInputElement>(`#f_dv_${id}`); if (i) i.value = String(v); }
        s.querySelector<HTMLDetailsElement>("details.rcvals")!.open = true;
        toast(`${String(got.size)} ${got.size === 1 ? "value" : "values"} read. Check them, then Save.`);
      } catch (e) { toast(`Couldn't read the values: ${e instanceof Error ? e.message : String(e)}`); }
      finally { b.disabled = false; b.textContent = "✨ Read values with Claude"; }
    });
    const sel = s.querySelector<HTMLSelectElement>("#f_place");
    if (sel) sel.onchange = () => { if (sel.value !== "+") return; const x = draft(); placeForm(undefined, (p) => docForm(head, d.id, { doc: { ...x, place: p.id }, isNew })); };
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const o = draft(); if (!o.title) return toast("Type a title.");
      if (!filesOf(owner).length && isNew) return toast("Add a file first.");
      if (val("place") && val("place") !== "+") o.place = val("place"); else delete o.place;
      if (!o.note) delete o.note;
      const ops: Op[] = [{ c: "rcDocs", r: o }];
      for (const f of vfs) {
        const n = num(val(`dv_${f.id}`)), had = mine.get(f.id);
        if (n == null) { if (had) ops.push({ c: "rcVals", id: had.id, r: null }); continue; }
        ops.push({ c: "rcVals", r: { ...(had ?? { id: uid(), field: f.id, src: o.id }), v: n, date: o.date } as Val });
      }
      closeModal(); rcWrite(ops); toast(isNew ? "Added" : "Saved");
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => askConfirm(`Delete "${d.title}" and its files? Values typed from it stay.`, "Delete", () => {
      for (const f of filesOf(owner)) void removeFile(f);
      closeModal(); rcWrite([{ c: "rcDocs", id: d.id, r: null }]);
    }));
  });
}

/** Tests swap in a stand-in for Claude. */
let askRead = async (prompt: string): Promise<string> => {
  if (!(await claudeOk())) throw new Error("Not sent to Claude.");
  const fn = await callable("askClaude", 300000);
  const r = (await fn({ messages: [{ role: "user", content: prompt }] })) as { data?: { text?: string } };
  return r.data?.text ?? "";
};
export const setRecordsReader = (f: (prompt: string) => Promise<string>): void => { askRead = f; };

/* ---------- List ---------- */
export function listForm(head: string, id?: string): void {
  const r = reader(), x = id ? r.get<ListItem>("rcList", id) : undefined;
  openSheet(x ? x.label : "Add to the list", html`${raw(field(["ll", "Name", "text", { value: x?.label }]))}${raw(field(["ln", "Note (optional)", "text", { value: x?.note }]))}${raw(btns(!x, x ? "Save" : "Add"))}`, (s) => {
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const label = val("ll"); if (!label) return toast("Type the name.");
      const o: ListItem = { ...(x ?? { id: uid(), head }), label } as ListItem;
      if (val("ln")) o.note = val("ln"); else delete o.note;
      closeModal(); rcWrite([{ c: "rcList", r: o }]);
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => { closeModal(); rcWrite([{ c: "rcList", id: x!.id, r: null }]); });
  });
}

/* ---------- episode log (step 5, approved mockup 17 Dec 2026) ---------- */
export function epLogForm(id: string): void {
  const r = reader(), e = r.get<Event>("rcEvents", id); if (!e) return;
  const now = new Date(), pad = (x: number): string => String(x).padStart(2, "0");
  const at0 = `${today()}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const seen = [...new Map((e.log ?? []).map((l) => [l.what, l])).values()];
  openSheet(`${e.title} · add`, html`${raw(seen.length ? html`<div class="rcchips" id="epseen">${raw(seen.map((l) => html`<button type="button" class="hchip" data-epw="${l.what}" data-epu="${l.unit ?? ""}">${l.what}</button>`).join(""))}</div>` : "")}
    ${raw(field(["ew", "What", "text", { ph: "A reading, or what was given" }]))}
    <div class="grid2">${raw(field(["ev", "Number (optional)", "number", {}]))}${raw(field(["eu", "Unit (optional)", "text", {}]))}</div>
    ${raw(field(["eat", "When", "datetime-local", { value: at0 }]))}
    ${raw(btns(true, "Add"))}`, (s) => {
    s.querySelectorAll<HTMLElement>("[data-epw]").forEach((b) => { b.onclick = () => { $<HTMLInputElement>(s, "f_ew").value = b.dataset.epw!; $<HTMLInputElement>(s, "f_eu").value = b.dataset.epu ?? ""; $<HTMLInputElement>(s, "f_ev").focus(); }; });
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const what = val("ew"); if (!what) return toast("Type what it is.");
      const at = val("eat") || at0; if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(at)) return toast("Pick when.");
      const l: EpLog = { at: at.slice(0, 16), what };
      if (val("ev") !== "") { const v = Number(val("ev")); if (!Number.isFinite(v)) return toast("Type a number."); l.v = v; }
      if (val("eu")) l.unit = val("eu");
      const cur = reader().get<Event>("rcEvents", id)!;
      closeModal(); rcWrite([{ c: "rcEvents", r: { ...cur, log: [...(cur.log ?? []), l] } }]);
    };
  });
}

/* ---------- Due (step 5, approved mockup 17 Dec 2026) ---------- */
const HOWS: [Due["how"], string][] = [["date", "On a date"], ["age", "At an age"], ["every", "Every so often"]];
export function dueForm(head: string, id?: string): void {
  const r = reader(), x = id ? r.get<Due>("rcDue", id) : undefined, t = today();
  let how: Due["how"] = x?.how ?? "date";
  const ev = x?.every ?? 12, inYears = ev % 12 === 0;
  const done = [...(x?.done ?? [])].sort().reverse();
  openSheet(x ? x.label : "Add something due", html`${raw(field(["dl_l", "Name", "text", { value: x?.label, ph: "Your own words" }]))}
    <div class="f"><label>When</label><div class="rcchips" id="dhows">${raw(HOWS.map(([k, l]) => html`<button type="button" class="hchip${k === how ? " on" : ""}" data-how="${k}" aria-pressed="${String(k === how)}">${l}</button>`).join(""))}</div></div>
    <div id="dw_date">${raw(field(["dl_d", "Date", "date", { value: x?.date ?? "" }]))}</div>
    <div id="dw_age"><div class="grid2">${raw(field(["dl_ay", "Years", "number", { value: x?.age != null ? String(Math.floor(x.age / 12)) : "" }]))}${raw(field(["dl_am", "Months", "number", { value: x?.age != null ? String(x.age % 12) : "" }]))}</div><p class="note">Counted from a "Date of birth" field under one of this name's Details headings.</p></div>
    <div id="dw_every"><div class="grid2">${raw(field(["dl_en", "Every", "number", { value: String(inYears ? ev / 12 : ev) }]))}${raw(field(["dl_eu", "Unit", "select", { value: inYears ? "y" : "m", options: [["m", "months"], ["y", "years"]] }]))}</div>
      ${raw(field(["dl_f", "Last done or start", "date", { value: x?.from ?? t }]))}</div>
    ${raw(field(["dl_n", "Note (optional)", "text", { value: x?.note }]))}
    ${raw(x ? html`<div class="f"><label>Done</label><div class="grid2">${raw(field(["dl_done", "On", "date", { value: t }]))}<div class="f"><label>&nbsp;</label><button type="button" class="btn" id="dmark">Mark done</button></div></div>${raw(done.length ? html`<p class="note">Done: ${done.map((d) => dayLabel(d, t)).join(", ")}</p>` : "")}</div>` : "")}
    ${raw(btns(!x, x ? "Save" : "Add"))}`, (s) => {
    const sync = (): void => { for (const [k] of HOWS) $(s, `dw_${k}`).hidden = k !== how; };
    sync();
    s.querySelectorAll<HTMLElement>("[data-how]").forEach((b) => { b.onclick = () => { how = b.dataset.how as Due["how"]; s.querySelectorAll<HTMLElement>("[data-how]").forEach((y) => { const on = y === b; y.classList.toggle("on", on); y.setAttribute("aria-pressed", String(on)); }); sync(); }; });
    const build = (): Due | null => {
      const label = val("dl_l"); if (!label) { toast("Type the name."); return null; }
      const o: Due = { ...(x ?? { id: uid(), head }), label, how } as Due;
      delete o.date; delete o.age; delete o.every; delete o.from;
      if (how === "date") { if (!val("dl_d")) { toast("Pick the date."); return null; } o.date = val("dl_d"); }
      if (how === "age") { const m = (Number(val("dl_ay")) || 0) * 12 + (Number(val("dl_am")) || 0); if (m <= 0) { toast("Type the age."); return null; } o.age = m; }
      if (how === "every") { const n = Number(val("dl_en")); if (!(n > 0)) { toast("Type how often."); return null; } o.every = Math.round(val("dl_eu") === "y" ? n * 12 : n); o.from = val("dl_f") || t; }
      if (val("dl_n")) o.note = val("dl_n"); else delete o.note;
      return o;
    };
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => { const o = build(); if (!o) return; closeModal(); rcWrite([{ c: "rcDue", r: o }]); };
    s.querySelector<HTMLElement>("#dmark")?.addEventListener("click", () => {
      const o = build(); if (!o) return;
      const d = val("dl_done") || t;
      o.done = [...new Set([...(o.done ?? []), d])].sort();
      closeModal(); rcWrite([{ c: "rcDue", r: o }]); toast(`${o.label}: done ${dayLabel(d, t)}`);
    });
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => { closeModal(); rcWrite([{ c: "rcDue", id: x!.id, r: null }]); });
  });
}

/* ---------- places and people ---------- */
export function placeForm(id?: string, done?: (p: Place) => void): void {
  const r = reader(), p = id ? r.get<Place>("rcPlaces", id) : undefined;
  openSheet(p ? p.name : "Add a place or person", html`${raw(field(["pn", "Name", "text", { value: p?.name }]))}${raw(field(["pp", "Phone (optional)", "tel", { value: p?.phone }]))}
    ${raw(field(["pa", "Address (optional)", "textarea", { value: p?.address }]))}${raw(field(["pnote", "Note (optional)", "text", { value: p?.note }]))}${raw(btns(!p, p ? "Save" : "Add"))}`, (s) => {
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const name = val("pn"); if (!name) return toast("Type the name.");
      const o: Place = { ...(p ?? { id: uid() }), name } as Place;
      for (const [k, f] of [["phone", "pp"], ["address", "pa"], ["note", "pnote"]] as const) { if (val(f)) o[k] = val(f); else delete o[k]; }
      closeModal(); rcWrite([{ c: "rcPlaces", r: o }]); done?.(o);
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => askConfirm(`Delete ${p!.name}? Entries linked to it keep their other details.`, "Delete", () => { closeModal(); rcWrite([{ c: "rcPlaces", id: p!.id, r: null }]); }));
  });
}
export const kindLabel = (k: Kind): string => kindOf(k).label;

/** A pinned card, large: to read out or hand the phone over (17 Dec 2026). */
export function showCard(headId: string): void {
  const r = reader(), h = r.get<Head>("rcHeads", headId); if (!h) return;
  const n = r.get<RName>("rcNames", h.who), lines = pinLines(r, h, today());
  openSheet(`${n?.name ?? ""} · ${h.title}`, html`<div class="rcbig">${raw(lines.map(([k, v]) => html`<div><span>${k}</span><b>${v}</b></div>`).join(""))}</div>
    <div class="btns"><button class="btn pri" id="cx" type="button">Close</button></div>`, (s) => { $(s, "cx").onclick = closeModal; });
}