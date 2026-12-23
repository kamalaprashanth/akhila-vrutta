/**
 * Noting with a time (approved mockups, 22 Dec 2026): an item's time (with an amount, and what's noted together with
 * it), a planned check's value, or a skipped one with a reason; and a whole past day at once. Every sheet fills in now
 * for the date and time; both can be changed. General words only: the names are the owner's own.
 */
import { html, raw } from "../../core/dom.ts";
import type { Rec } from "../../core/store.ts";
import { closeModal, field, openSheet, toast, val } from "../../core/ui.ts";
import {
  checkOn, dayLabel, dayOf, headsOf, hm, lastAmt, mins, nowAt, SKIPS, takeOn, takesOf,
  type Day, type Field, type Item, type Take, type Val,
} from "./data.ts";
import { rcWrite, reader, today } from "./index.ts";

type Op = { c: string; r: Rec | null; id?: string };
const uid = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const num = (s: string): number | undefined => { const n = parseFloat(s.replace(/,/g, "")); return Number.isFinite(n) ? n : undefined; };
const q = <T extends HTMLElement = HTMLElement>(s: HTMLElement, sel: string): T | null => s.querySelector<T>(sel);
const fmtNum = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/* ---------- Habits, kept in step: a time noted ticks it; skipped or removed unticks it ---------- */
interface HLog extends Rec { h: string; d: Day; v: number; s?: string[]; deleted?: boolean }
interface Hab extends Rec { slots?: string[]; deleted?: boolean; stopped?: Day; start?: Day }
function tickOps(habitId: string | undefined, d: Day, slot: string, on: boolean, extra: Map<string, HLog | null>): Op[] {
  if (!habitId) return [];
  const r = reader(), h = r.get<Hab>("habits", habitId); if (!h || h.deleted) return [];
  const id = `${habitId}_${d}`, cur = extra.has(id) ? extra.get(id) : r.get<HLog>("habitLog", id);
  const live = cur && !cur.deleted ? cur : null;
  let next: HLog | null;
  if (h.slots?.length) {
    const was = live ? (live.s ?? h.slots.slice(0, Math.max(0, Number(live.v) || 0))) : [];
    const s = h.slots.filter((x) => (x === slot ? on : was.includes(x)));
    next = s.length ? { id, h: habitId, d, v: s.length, s } : null;
  } else next = on ? { id, h: habitId, d, v: 1 } : null;
  extra.set(id, next);
  return [{ c: "habitLog", id, r: next }];
}

const skipChips = (cur?: string): string => html`<div class="rcchips rcskips" role="group" aria-label="Why it was skipped">${raw(SKIPS.map((k) => html`<button type="button" class="hchip${k === cur ? " on" : ""}" data-why="${k}" aria-pressed="${String(k === cur)}">${k}</button>`).join(""))}</div>`;
const whenRow = (d: Day, at: string, idp = "n"): string => html`<div class="grid2">${raw(field([`${idp}d`, "Date", "date", { value: d }]))}${raw(field([`${idp}t`, "Time", "time", { value: at }]))}</div>`;

/* ---------- an item's time, and what's noted together with it ---------- */
export function noteTime(itemId: string, slot0: string, d0: Day = today()): void {
  const r = reader(), x0 = r.get<Item>("rcItems", itemId); if (!x0) return; const x: Item = x0;
  let slot = x.slots.includes(slot0) ? slot0 : x.slots[0]!;
  const draw = (): void => {
    const t = today(), had = takeOn(r, x.id, slot, d0), tog = x.with?.[slot] ?? {};
    const parts = (tog.parts ?? []).map((p) => ({ p, it: r.get<Item>("rcItems", p.item) })).filter((z): z is { p: { item: string; slot: string }; it: Item } => !!z.it && !z.it.deleted);
    const askF = tog.ask ? r.get<Field>("rcFields", tog.ask) : undefined;
    const at0 = had?.at ?? (d0 === t ? nowAt() : "");
    const amtRow = (it: Item, sl: string, id: string, cur?: Take): string => it.amt != null ? html`<div class="rcamt"><input id="${id}" type="number" inputmode="decimal" step="any" min="0" value="${cur?.amt ?? ""}" placeholder="${String(lastAmt(r, it.id, sl) ?? "")}" aria-label="${it.label} · ${sl}: ${it.amt || "amount"}"><span>${it.amt}</span>${raw(lastAmt(r, it.id, sl) != null ? html`<small>last ${fmtNum(lastAmt(r, it.id, sl)!)}</small>` : "")}</div>` : "";
    openSheet(`${parts.length || askF ? slot : `${x.label} · ${slot}`}`, html`
      ${raw(x.slots.length > 1 ? html`<div class="rcchips" role="group" aria-label="Which time">${raw(x.slots.map((z) => html`<button type="button" class="hchip rcslot${z === slot ? " on" : ""}" data-sl="${z}" aria-pressed="${String(z === slot)}">${z}</button>`).join(""))}</div>` : "")}
      <div class="rcnrow">${raw(parts.length || askF ? html`<label class="rcnck"><input type="checkbox" id="nmain" checked><span>${x.label}</span></label>` : "")}${raw(amtRow(x, slot, "namt", had))}<input type="time" id="nat" value="${at0}" aria-label="${x.label}: time"></div>
      ${raw(parts.map(({ p, it }, i) => { const ph = takeOn(r, it.id, p.slot, d0); return html`<div class="rcnrow"><label class="rcnck"><input type="checkbox" id="np${String(i)}" ${ph?.skip ? "" : "checked"}><span>${it.label}${p.slot !== slot ? html` <small>${p.slot}</small>` : ""}</span></label>${raw(amtRow(it, p.slot, `npa${String(i)}`, ph))}<input type="time" id="npt${String(i)}" value="${ph?.at ?? at0}" aria-label="${it.label}: time"></div>`; }).join(""))}
      ${raw(askF ? html`<p class="rcsec">${askF.label} <small>before (optional)</small></p><div class="rcnrow"><div class="rcamt"><input id="nask" type="number" inputmode="decimal" step="any" value="${String(checkOn(r, askF.id, `Before ${slot}`, d0)?.v ?? "")}" aria-label="${askF.label} before ${slot}"><span>${askF.unit ?? ""}</span></div></div>` : "")}
      ${raw(field(["nd", "Date", "date", { value: d0 }]))}
      ${raw(had?.skip ? html`<p class="note">Skipped: ${had.skip}</p>` : "")}
      <p class="rcneed err" id="need" role="alert" hidden></p>
      <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="sv0" type="button" hidden>Save without the amount</button><button class="btn" id="cx" type="button">Cancel</button>${raw(had ? html`<button class="btn danger" id="dl" type="button">Delete</button>` : "")}</div>
      <details class="rcskip"><summary>Skipped this one</summary>${raw(skipChips(had?.skip))}</details>`, (s) => {
      s.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>("[data-sl],[data-why]"); if (!b) return;
        if (b.dataset.sl) { slot = b.dataset.sl; closeModal(); draw(); }
        else if (b.dataset.why) save(b.dataset.why);
      });
      q(s, "#cx")!.onclick = closeModal;
      q(s, "#dl")?.addEventListener("click", () => { const ops: Op[] = [{ c: "rcTakes", id: had!.id, r: null }, ...tickOps(x.habit, d0, slot, false, new Map())]; closeModal(); rcWrite(ops); });
      q(s, "#sv")!.onclick = () => { if (!missing()) save(); };
      q(s, "#sv0")!.onclick = () => save();
      /** A ticked item whose amount is empty (approved mockup, 23 Dec 2026): asks for it, or saves without on a second button. */
      function missing(): boolean {
        const rows: [Item, string, string, string][] = [[x, slot, "#nmain", "#namt"], ...parts.map(({ p, it }, i): [Item, string, string, string] => [it, p.slot, `#np${String(i)}`, `#npa${String(i)}`])];
        s.querySelectorAll(".rcmiss").forEach((e) => { e.classList.remove("rcmiss"); e.removeAttribute("aria-invalid"); });
        const no = rows.filter(([it, , ck, box]) => it.amt != null && (q<HTMLInputElement>(s, ck)?.checked ?? true) && num(q<HTMLInputElement>(s, box)?.value ?? "") == null);
        const need = q(s, "#need")!; need.hidden = !no.length; q(s, "#sv0")!.hidden = !no.length;
        if (!no.length) return false;
        for (const [, , , box] of no) { const e = q(s, box)!; e.classList.add("rcmiss"); e.setAttribute("aria-invalid", "true"); }
        need.textContent = no.map(([it, sl]) => { const l = lastAmt(r, it.id, sl); return `How much of ${it.label}?${l != null ? ` Last time: ${fmtNum(l)}${it.amt ? ` ${it.amt}` : ""}` : ""}`; }).join(" · ");
        q(s, no[0]![3])!.focus();
        return true;
      }
      function save(skip?: string): void {
        const d = val("nd") || d0, moved = d !== d0, ex = new Map<string, HLog | null>(), ops: Op[] = [];
        if (d > today()) { toast("That date hasn't come yet."); return; }
        const put = (it: Item, sl: string, on: boolean, amtS: string, at: string, sk?: string): void => {
          // another date (23 Dec 2026): the entry moves there, rather than staying on both days
          const old = takeOn(r, it.id, sl, d0), there = moved ? takeOn(r, it.id, sl, d) : old, prev = there ?? old;
          if (!on && !sk) { if (old) ops.push({ c: "rcTakes", id: old.id, r: null }, ...tickOps(it.habit, d0, sl, false, ex)); return; }
          if (moved && old) { if (there) ops.push({ c: "rcTakes", id: old.id, r: null }); ops.push(...tickOps(it.habit, d0, sl, false, ex)); }
          const o: Take = { ...(prev ?? { id: uid(), item: it.id, slot: sl }), date: d } as Take;
          if (sk) { o.skip = sk; delete o.amt; delete o.at; } else { delete o.skip; const a = num(amtS); if (a != null) o.amt = a; else delete o.amt; if (at) o.at = at; else delete o.at; }
          ops.push({ c: "rcTakes", r: o }, ...tickOps(it.habit, d, sl, !sk, ex));
        };
        const mainOn = skip ? true : (q<HTMLInputElement>(s, "#nmain")?.checked ?? true), at = q<HTMLInputElement>(s, "#nat")?.value ?? "";
        put(x, slot, mainOn, q<HTMLInputElement>(s, "#namt")?.value ?? "", at, skip);
        // skipping keeps what was already noted with it, and leaves anything unticked alone (23 Dec 2026)
        const noted = (it: Item, sl: string): boolean => [d0, d].some((z) => { const k = takeOn(r, it.id, sl, z); return !!k && !k.skip; });
        parts.forEach(({ p, it }, i) => skip && (noted(it, p.slot) || !q<HTMLInputElement>(s, `#np${String(i)}`)?.checked) ? undefined : put(it, p.slot, skip ? true : !!q<HTMLInputElement>(s, `#np${String(i)}`)?.checked, q<HTMLInputElement>(s, `#npa${String(i)}`)?.value ?? "", q<HTMLInputElement>(s, `#npt${String(i)}`)?.value ?? "", skip));
        if (askF && !skip) {
          const n = num(q<HTMLInputElement>(s, "#nask")?.value ?? ""), was = checkOn(r, askF.id, `Before ${slot}`, d0), there = moved ? checkOn(r, askF.id, `Before ${slot}`, d) : was, prev = there ?? was;
          if (moved && was && there) ops.push({ c: "rcVals", id: was.id, r: null });
          if (n != null) ops.push({ c: "rcVals", r: { ...(prev ?? { id: uid(), field: askF.id, slot: `Before ${slot}` }), v: n, date: d, ...(at ? { at } : {}) } as Val });
          else if (prev) ops.push({ c: "rcVals", id: prev.id, r: null });
        }
        closeModal(); rcWrite(ops);
        toast(skip ? `Skipped: ${skip}` : "Noted");
      }
    });
  };
  draw();
}

/* ---------- a value: a planned check, a value before, or an extra one; or skipped ---------- */
export function noteCheck(fieldId: string, slot0?: string, d0: Day = today(), valId?: string): void {
  const r = reader(), f0 = r.get<Field>("rcFields", fieldId); if (!f0) return; const f: Field = f0;
  const plan = f.plan ?? [];
  let slot = valId ? (r.get<Val>("rcVals", valId)?.slot ?? "") : (slot0 ?? "");
  const draw = (): void => {
    const had = valId ? r.get<Val>("rcVals", valId) : slot && plan.includes(slot) ? checkOn(r, f.id, slot, d0) : undefined;
    const at0 = had?.at ?? (d0 === today() ? nowAt() : "");
    openSheet(slot ? `${f.label} · ${slot}` : f.label, html`
      ${raw(plan.length ? html`<div class="rcchips" role="group" aria-label="Which check">${raw([...plan, ""].map((z) => html`<button type="button" class="hchip rcslot${z === slot ? " on" : ""}" data-sl="${z}" aria-pressed="${String(z === slot)}">${z || "Extra"}</button>`).join(""))}</div>` : "")}
      <div class="rcnrow"><div class="rcamt big"><input id="f_nv" type="number" inputmode="decimal" step="any" value="${had && !had.skip ? String(had.v) : ""}" aria-label="${f.label}"><span>${f.unit ?? ""}</span></div></div>
      ${raw(whenRow(had?.date ?? d0, at0))}
      ${raw(had?.skip ? html`<p class="note">Skipped: ${had.skip}</p>` : "")}
      <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button>${raw(had ? html`<button class="btn danger" id="dl" type="button">Delete</button>` : "")}</div>
      ${raw(slot ? html`<details class="rcskip"><summary>Skipped this one</summary>${raw(skipChips(had?.skip))}</details>` : "")}`, (s) => {
      s.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>("[data-sl],[data-why]"); if (!b) return;
        if (b.dataset.sl !== undefined) { slot = b.dataset.sl; valId = undefined; closeModal(); draw(); }
        else if (b.dataset.why) save(b.dataset.why);
      });
      q(s, "#cx")!.onclick = closeModal;
      q(s, "#dl")?.addEventListener("click", () => { closeModal(); rcWrite([{ c: "rcVals", id: had!.id, r: null }, ...(slot && plan.includes(slot) ? tickOps(f.habit, had!.date, slot, false, new Map()) : [])]); });
      q(s, "#sv")!.onclick = () => save();
      function save(skip?: string): void {
        const d = val("nd") || d0, at = val("nt"), n = num(val("nv"));
        if (d > today()) { toast("That date hasn't come yet."); return; }
        if (!skip && n == null) { toast("Type the number, or tap Skipped."); return; }
        const prev = had && had.date === d ? had : slot && plan.includes(slot) ? checkOn(r, f.id, slot, d) : undefined;
        const o = { ...(prev ?? { id: uid(), field: f.id }), date: d } as Val;
        if (slot) o.slot = slot; else delete o.slot;
        if (skip) { o.v = ""; o.skip = skip; delete o.at; } else { o.v = n!; delete o.skip; if (at) o.at = at; else delete o.at; }
        const ops: Op[] = [{ c: "rcVals", r: o }];
        if (had && had.id !== o.id) ops.push({ c: "rcVals", id: had.id, r: null });
        if (slot && plan.includes(slot)) {
          const ex = new Map<string, HLog | null>();
          if (had && had.date !== d) ops.push(...tickOps(f.habit, had.date, slot, false, ex));   // moved to another day
          ops.push(...tickOps(f.habit, d, slot, !skip, ex));
        }
        closeModal(); rcWrite(ops); toast(skip ? `Skipped: ${skip}` : "Noted");
      }
    });
  };
  draw();
}

/* ---------- a whole past day ---------- */
export function pastDay(who: string, d0?: Day, typed?: Map<string, string | boolean>): void {
  const r = reader(), t = today(), mine = new Set(headsOf(r, who).map((h) => h.id));
  const items = r.all<Item>("rcItems").filter((x) => !x.deleted && mine.has(x.head) && (x.amt != null || Object.keys(x.with ?? {}).length || takesOf(r, x.id).length || r.all<Item>("rcItems").some((y) => !y.deleted && Object.values(y.with ?? {}).some((w) => w.parts?.some((p) => p.item === x.id)))));
  const fields = r.all<Field>("rcFields").filter((f) => !f.deleted && mine.has(f.head) && f.plan?.length);
  const prev = (d: Day): Day => { const x = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) - 1); return dayOf(x); };
  const d = d0 ?? prev(t);
  if (!items.length && !fields.length) { toast("Set an item to note an amount, or a value's planned checks, first."); return; }
  const row = (key: string, label: string, sub: string, input: string, at: string, skip = false): string => html`<div class="rcprow" data-k="${key}"><div class="main"><b>${label}</b><small>${sub}</small></div>${raw(input)}<input type="time" data-at="${key}" value="${at}" aria-label="${label} ${sub}: time">${raw(skip ? html`<label class="rcpsk"><input type="checkbox" data-sk="${key}"><span>Skipped</span></label>` : "")}</div>`;
  openSheet("Add a past day", html`${raw(field(["pd", "Date", "date", { value: d }]))}
    <div id="prows">${raw([
      ...fields.flatMap((f) => f.plan!.map((sl) => { const v = checkOn(r, f.id, sl, d); return row(`v|${f.id}|${sl}`, sl, f.label, html`<div class="rcamt"><input type="number" inputmode="decimal" step="any" data-v="v|${f.id}|${sl}" value="${v && !v.skip ? String(v.v) : ""}" aria-label="${f.label} ${sl}"><span>${f.unit ?? ""}</span></div>`, v?.at ?? "", true); })),
      ...items.flatMap((x) => x.slots.map((sl) => { const k = takeOn(r, x.id, sl, d); return row(`t|${x.id}|${sl}`, sl, x.label, x.amt != null ? html`<div class="rcamt"><input type="number" inputmode="decimal" step="any" data-v="t|${x.id}|${sl}" value="${k?.amt ?? ""}" aria-label="${x.label} ${sl}"><span>${x.amt}</span></div>` : html`<label class="rcpsk"><input type="checkbox" data-done="t|${x.id}|${sl}" ${k && !k.skip ? "checked" : ""}><span>Done</span></label>`, k?.at ?? ""); })),
    ].join(""))}</div>
    <p class="note">Blank means not noted. Nothing is filled in for you.</p>
    <div class="btns"><button class="btn pri" id="sv" type="button">Save and next day ›</button><button class="btn" id="sv1" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    q(s, "#cx")!.onclick = closeModal;
    q<HTMLInputElement>(s, "#f_pd")!.addEventListener("change", () => { const nd = val("pd"); if (nd && nd <= t) { const keep = changed(); closeModal(); pastDay(who, nd, keep); } });
    // what's typed stays when the date is changed (23 Dec 2026)
    const boxes = (): [string, HTMLInputElement][] => [...s.querySelectorAll<HTMLInputElement>("#prows input")].map((e) => [Object.entries(e.dataset).map(([k, v]) => `${k}:${v ?? ""}`).join(), e]);
    const changed = (): Map<string, string | boolean> => new Map(boxes().filter(([, e]) => (e.type === "checkbox" ? e.checked !== e.defaultChecked : e.value !== e.defaultValue)).map(([k, e]) => [k, e.type === "checkbox" ? e.checked : e.value]));
    if (typed) for (const [k, e] of boxes()) { const v = typed.get(k); if (typeof v === "boolean") e.checked = v; else if (v !== undefined) e.value = v; }
    const save = (): Day | null => {
      const dd = val("pd") || d; if (dd > t) { toast("That date hasn't come yet."); return null; }
      const ops: Op[] = [], ex = new Map<string, HLog | null>();
      for (const el of s.querySelectorAll<HTMLElement>(".rcprow")) {
        const [kind, id, ...nm] = el.dataset.k!.split("|") as [string, string, ...string[]], sl = nm.join("|");
        const v = el.querySelector<HTMLInputElement>("[data-v]")?.value ?? "", at = el.querySelector<HTMLInputElement>("[data-at]")?.value ?? "", sk = !!el.querySelector<HTMLInputElement>("[data-sk]")?.checked, done = el.querySelector<HTMLInputElement>("[data-done]");
        if (kind === "v") {
          const f = r.get<Field>("rcFields", id)!, prev = checkOn(r, id, sl, dd), n = num(v);
          if (sk) ops.push({ c: "rcVals", r: { ...(prev ?? { id: uid(), field: id, slot: sl }), date: dd, v: "", skip: "Other" } as Val }, ...tickOps(f.habit, dd, sl, false, ex));
          else if (n != null) { const o = { ...(prev ?? { id: uid(), field: id, slot: sl }), date: dd, v: n } as Val; delete o.skip; if (at) o.at = at; else delete o.at; ops.push({ c: "rcVals", r: o }, ...tickOps(f.habit, dd, sl, true, ex)); }
          else if (prev && !prev.skip) ops.push({ c: "rcVals", id: prev.id, r: null }, ...tickOps(f.habit, dd, sl, false, ex));   // cleared
        } else {
          const x = r.get<Item>("rcItems", id)!, prev = takeOn(r, id, sl, dd), n = num(v), on = done ? done.checked : n != null;
          if (on) { const o = { ...(prev ?? { id: uid(), item: id, slot: sl }), date: dd } as Take; delete o.skip; if (n != null) o.amt = n; else delete o.amt; if (at) o.at = at; else delete o.at; ops.push({ c: "rcTakes", r: o }, ...tickOps(x.habit, dd, sl, true, ex)); }
          else if (prev && (done || prev.amt != null)) ops.push({ c: "rcTakes", id: prev.id, r: null }, ...tickOps(x.habit, dd, sl, false, ex));
        }
      }
      rcWrite(ops); toast(`${dayLabel(dd, t)} saved`); return dd;
    };
    q(s, "#sv1")!.onclick = () => { if (save()) closeModal(); };
    q(s, "#sv")!.onclick = () => { const dd = save(); if (!dd) return; closeModal(); const nx = new Date(+dd.slice(0, 4), +dd.slice(5, 7) - 1, +dd.slice(8, 10) + 1), nd = dayOf(nx); pastDay(who, nd <= t ? nd : dd); };
  });
}

/* ---------- Habits: a linked item's or check's pill opens its sheet, and shows what was noted ---------- */
export function habitTap(h: { id: string; slots?: string[] }, d: Day, slot?: string): boolean {
  const r = reader();
  const x = r.all<Item>("rcItems").find((i) => !i.deleted && i.habit === h.id);
  if (x) {
    const linked = r.all<Item>("rcItems").some((y) => !y.deleted && Object.values(y.with ?? {}).some((w) => w.parts?.some((p) => p.item === x.id)));
    if (x.amt == null && !Object.keys(x.with ?? {}).length && !linked) return false;
    noteTime(x.id, slot ?? x.slots[0]!, d); return true;
  }
  const f = r.all<Field>("rcFields").find((y) => !y.deleted && y.habit === h.id);
  if (f) { noteCheck(f.id, slot ?? f.plan?.[0], d); return true; }
  return false;
}
export function habitNote(h: { id: string }, d: Day, slot: string): string {
  const r = reader();
  const x = r.all<Item>("rcItems").find((i) => !i.deleted && i.habit === h.id);
  if (x) { const k = takeOn(r, x.id, slot, d); return !k ? "" : k.skip ? "skipped" : k.amt != null ? `${fmtNum(k.amt)}${x.amt ? ` ${x.amt}` : ""}` : k.at ? hm(mins(k.at)!) : ""; }
  const f = r.all<Field>("rcFields").find((y) => !y.deleted && y.habit === h.id);
  if (f) { const v = checkOn(r, f.id, slot, d); return !v ? "" : v.skip ? "skipped" : String(v.v); }
  return "";
}
