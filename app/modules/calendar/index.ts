/**
 * Calendar › Family days (approved design, 26 Nov 2026): birthdays, anniversaries, shraddha and other dates,
 * each on its English date and/or its tithi, with reminders on the phone. The tithi is the one at sunrise in
 * Bengaluru, worked out on this device (panchang.ts). The month view and festivals come later.
 */
import { upcoming as recUpcoming } from "../records/data.ts";
import type { Module } from "../types.ts";
import { isNew } from "../../core/look.ts";
import { newFamily, newMonth, type Ev, type FamRow } from "../../orbit/cal.ts";
import { sumBy } from "../money/calc/lists.ts";
import { html, raw } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import type { Rec } from "../../core/store.ts";
import { scheduleReminders, setReminderSource } from "../../core/reminders.ts";
import { askConfirm, closeModal, ensureLayer, field, openSheet, toast, val } from "../../core/ui.ts";
import { MONTHS, PLACE, TITHIS, addDays, panchang } from "./panchang.ts";
import { moneyNow, startMoney } from "../money/index.ts";
import { obligations } from "../money/calc/reserve.ts";
import { dueRows } from "../household/data.ts";
import { formatINR } from "../../core/money.ts";
import { famDays, famTitle, KINDS, occurrences, tithiLabel, upcoming, type FamDay, type Kind, type Occ } from "./data.ts";

export const ICON = "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4M12 13.5l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3z";
const reader = () => ({ all: <T extends Rec = Rec>(c: string): T[] => ctx.store?.all<T>(c) ?? [], get: <T extends Rec = Rec>(c: string, id: string): T | undefined => ctx.store?.get<T>(c, id) });
const pad = (n: number): string => String(n).padStart(2, "0");
const today = (): string => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const uid = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dLbl = (d: string, year = false): string => `${+d.slice(8, 10)} ${MN[+d.slice(5, 7) - 1]}${year ? ` ${d.slice(0, 4)}` : ""}`;
const when = (d: string, t: string): string => (d === t ? "today" : d === addDays(t, 1) ? "tomorrow" : `${WD[new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)).getDay()]} ${dLbl(d, d.slice(0, 4) !== t.slice(0, 4))}`);
const how = (o: Occ, f?: FamDay): string => (o.by === "tithi" ? `By tithi · ${f?.tithi ? tithiLabel(f.tithi) : ""}` : `By date${o.years ? ` · ${o.years} year${o.years === 1 ? "" : "s"}` : ""}`);

/** What's coming (for Today): the family days in the window. */
export function famItems(from: string, days: number): (Occ & { sub: string })[] {
  if (!ctx.store) return [];
  const r = reader(), byId = new Map(famDays(r).map((f) => [f.id, f]));
  return upcoming(r, from, days).map((o) => ({ ...o, sub: how(o, byId.get(o.id)) }));
}

/* ---------- the page ---------- */
let rootEl: HTMLElement | null = null;
/** Bills, EMIs, card bills and SIPs in the next 30 days, from Money (moved here from Plan › Calendar, 27 Nov 2026). */
function billsHtml(t: string): string {
  let L: ReturnType<typeof obligations> = [];
  try { startMoney(); L = obligations(moneyNow(), 30).filter((o) => o.type !== "income" && !o.anyDay); } catch { return ""; }
  if (!L.length) return "";
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return html`<h2>Bills and payments · next 30 days</h2><div class="list">${raw(L.map((o) => { const dt = new Date(`${o.date}T00:00`); return html`<a class="row tap" href="#/money/plan"><span class="dbday"><small>${o.date === t ? "Today" : wd[dt.getDay()]!}</small><b>${String(dt.getDate())}</b><small>${dt.toLocaleString("en-IN", { month: "short" })}</small></span><div class="main"><div class="t">${o.name}</div><div class="s">${o.auto ? "Auto-debit" : o.type === "investment" ? "Investment" : o.budget ? "Budget" : "To pay"}${o.date < t ? " · was due" : ""}</div></div><span class="amt">${formatINR(o.amount)}</span></a>`; }).join(""))}</div>`;
}
/* ---------- the month (approved mockup, 10 Dec 2026) ---------- */
let tab: "month" | "days" = "month", vym = "", sel = "";
const ymAdd = (ym: string, n: number): string => { const d = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const daysIn = (ym: string): number => new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate();
/** Everything on each day of a month: bills and planned payments (from today on), family days, home jobs. */
function monthEvents(ym: string, t: string): Map<string, Ev[]> {
  const out = new Map<string, Ev[]>(), add = (d: string, e: Ev): void => { if (d.slice(0, 7) !== ym) return; const l = out.get(d) ?? []; l.push(e); out.set(d, l); };
  const first = `${ym}-01`, last = `${ym}-${pad(daysIn(ym))}`;
  const ahead = Math.round((+new Date(`${last}T00:00`) - +new Date(`${t}T00:00`)) / 864e5);
  if (ahead >= 0) { try { startMoney(); for (const o of obligations(moneyNow(), Math.min(ahead, 400)).filter((x) => x.type !== "income" && !x.anyDay)) add(o.date, { k: "bill", title: o.name, sub: o.auto ? "Auto-debit" : o.type === "investment" ? "Investment" : o.budget ? "Budget" : "To pay", amt: o.amount, href: "#/money/plan" }); } catch { /* Money not set up */ } }
  const r = reader(), byId = new Map(famDays(r).map((f) => [f.id, f]));
  for (const o of upcoming(r, first, daysIn(ym))) add(o.date, { k: "fam", title: o.title, sub: how(o, byId.get(o.id)), fam: o.id });
  try { for (const x of dueRows(r, t)) if (x.kind === "job" || x.kind === "todo") add(x.date, { k: "job", title: x.title, sub: x.sub, href: "#/household/due" }); } catch { /* no Household */ }
  if (ahead >= 0) for (const u of recUpcoming(r, first < t ? t : first, undefined, Math.max(0, ahead))) if (u.key.startsWith("rn:")) add(u.date, { k: "rec", title: u.title, sub: u.sub, href: u.href });
  return out;
}
function monthHtml(t: string): string {
  if (!vym) vym = t.slice(0, 7);
  if (!sel || sel.slice(0, 7) !== vym) sel = vym === t.slice(0, 7) ? t : `${vym}-01`;
  const ev = monthEvents(vym, t), n = daysIn(vym), lead = new Date(+vym.slice(0, 4), +vym.slice(5, 7) - 1, 1).getDay();
  const cells: string[] = [];
  for (let i = 0; i < lead; i++) cells.push(`<span class="cmd out"></span>`);
  for (let d = 1; d <= n; d++) {
    const day = `${vym}-${pad(d)}`, l = ev.get(day) ?? [], ks = [...new Set(l.map((e) => e.k))];
    cells.push(html`<button type="button" class="cmd${day === sel ? " sel" : ""}${day === t ? " today" : ""}" data-cday="${day}" aria-pressed="${String(day === sel)}" aria-label="${dLbl(day)}${l.length ? `, ${String(l.length)} thing${l.length === 1 ? "" : "s"}` : ""}">${String(d)}<span class="cmdots">${raw(ks.map((k) => `<i class="k-${k}"></i>`).join(""))}</span></button>`);
  }
  const p = panchang(sel), list = ev.get(sel) ?? [];
  const IC: Record<Ev["k"], string> = { bill: "₹", fam: "★", job: "⚒", rec: "✎" };
  const rows = list.map((e) => e.fam ? html`<div class="row tap" data-fam="${e.fam}" role="button" tabindex="0"><span class="cmic k-${e.k}">${IC[e.k]}</span><div class="main"><div class="t">${e.title}</div><div class="s">${e.sub}</div></div></div>`
    : html`<a class="row tap" href="${e.href ?? "#/calendar"}"><span class="cmic k-${e.k}">${IC[e.k]}</span><div class="main"><div class="t">${e.title}</div><div class="s">${e.sub}</div></div>${raw(e.amt != null ? html`<span class="amt">${formatINR(e.amt)}</span>` : "")}</a>`).join("");
  const wdS = new Date(`${sel}T00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  return html`<div class="card calmonth"><div class="cmhead"><button type="button" class="lnk" id="cmPrev" aria-label="Last month">‹</button><b>${new Date(`${vym}-01T00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</b><button type="button" class="lnk" id="cmNext" aria-label="Next month">›</button></div>
    <div class="cmgrid cmwd" aria-hidden="true">${raw(["S", "M", "T", "W", "T", "F", "S"].map((x) => `<span>${x}</span>`).join(""))}</div>
    <div class="cmgrid">${raw(cells.join(""))}</div>
    <div class="cmkey"><span><i class="k-bill"></i> Bills</span><span><i class="k-fam"></i> Family days</span><span><i class="k-job"></i> Home jobs</span><span><i class="k-rec"></i> Records</span></div></div>
    <div class="cmday"><b>${wdS}</b><span class="note">${p.adhika ? "Adhika " : ""}${MONTHS[p.month]!} ${p.tithi === 14 || p.tithi === 29 ? "" : `${p.paksha} `}${p.name}</span></div>
    ${raw(rows ? html`<div class="list">${raw(rows)}</div>` : html`<p class="note">Nothing on this day.</p>`)}`;
}

const tithiOf = (d: string): string => { const p = panchang(d); return `${p.adhika ? "Adhika " : ""}${MONTHS[p.month]!} ${p.tithi === 14 || p.tithi === 29 ? "" : `${p.paksha} `}${p.name}`; };
/** The next 30 days' bills, for the list beside the month. */
function nextBills(t: string): { title: string; when: string; amt: number }[] {
  try { startMoney(); return obligations(moneyNow(), 30).filter((o) => o.type !== "income" && !o.anyDay).map((o) => ({ title: o.name, amt: o.amount, when: `${o.date < t ? "Was due " : ""}${o.date === t ? "Today" : new Date(`${o.date}T00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}${o.auto ? ", paid by itself" : ""}` })); } catch { return []; }
}
function drawNew(root: HTMLElement): void {
  const t = today(), r = reader(), all = famDays(r), byId = new Map(all.map((f) => [f.id, f])); document.body.dataset.drawn = "1";
  if (tab === "month") {
    if (!vym) vym = t.slice(0, 7); if (!sel || sel.slice(0, 7) !== vym) sel = vym === t.slice(0, 7) ? t : `${vym}-01`;
    const ev = monthEvents(vym, t), lead = (new Date(+vym.slice(0, 4), +vym.slice(5, 7) - 1, 1).getDay() + 6) % 7, bills = nextBills(t), nx = upcoming(r, t, 60)[0];
    root.innerHTML = newMonth({ title: new Date(`${vym}-01T00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" }), lead, bills, total: sumBy(bills, (b) => b.amt), tithi: tithiOf(sel), list: ev.get(sel) ?? [],
      day: `${sel === t ? "Today, " : ""}${new Date(`${sel}T00:00`).toLocaleDateString("en-IN", sel === t ? { day: "numeric", month: "long" } : { weekday: "long", day: "numeric", month: "long" })}`, family: nx ? `Next: ${nx.title}, ${when(nx.date, t)}` : all.length ? "None in the next 60 days" : "Birthdays, anniversaries and shraddha",
      days: Array.from({ length: daysIn(vym) }, (_, i) => { const d = `${vym}-${pad(i + 1)}`, l = ev.get(d) ?? []; return { d, n: i + 1, kinds: [...new Set(l.map((e) => e.k))].slice(0, 3), sel: d === sel, today: d === t, says: `${dLbl(d)}${l.length ? `, ${l.length} thing${l.length === 1 ? "" : "s"}` : ""}` }; }) });
    return;
  }
  const line = (f: FamDay): FamRow => { const nx = occurrences(f, t, 400), nd = nx.find((x) => x.by === "date"), nt = nx.find((x) => x.by === "tithi"); return { id: f.id, title: famTitle(f), sub: [f.date ? `${f.kind === "birthday" ? "Born " : ""}${dLbl(f.date, true)}` : "", f.kind === "shraddha" && f.tithi ? tithiLabel(f.tithi) : ""].filter(Boolean).join(", "), when: [nd ? `Next ${when(nd.date, t)}` : "", nt ? `By tithi ${when(nt.date, t)}` : ""].filter(Boolean).join(", "), soon: false }; };
  root.innerHTML = newFamily({ today: tithiOf(t), place: PLACE.name, soon: upcoming(r, t, 60).map((o) => ({ id: o.id, title: o.title, sub: how(o, byId.get(o.id)).replace(/ · /g, ", "), when: when(o.date, t), soon: daysTo(t, o.date) <= 7 })), all: all.slice().sort((a, b) => famTitle(a).localeCompare(famTitle(b))).map(line) });
}
const daysTo = (a: string, b: string): number => Math.round((+new Date(`${b}T00:00`) - +new Date(`${a}T00:00`)) / 864e5);
const shell = (): void => { if (isNew()) queueMicrotask(() => window.dispatchEvent(new Event("av:shell"))); };

function draw(root: HTMLElement): void {
  if (!ctx.store) { root.innerHTML = html`<section class="card"><h2>Calendar</h2><p>Family days open once the app is unlocked.</p></section>`; return; }
  if (isNew()) return drawNew(root);
  const tabs = html`<div class="seg caltabs" role="group"><button type="button" data-ctab="month" aria-pressed="${String(tab === "month")}">Month</button><button type="button" data-ctab="days" aria-pressed="${String(tab === "days")}">Family days</button></div>`;
  if (tab === "month") {
    root.innerHTML = html`<div class="mv calv"><div class="wrap">${raw(tabs)}${raw(monthHtml(today()))}</div></div>
    <button class="fab" type="button" id="calAdd" aria-label="Add a family day"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`;
    return;
  }
  const r = reader(), t = today(), all = famDays(r), byId = new Map(all.map((f) => [f.id, f]));
  const soon = upcoming(r, t, 60), p = panchang(t);
  const row = (o: Occ): string => html`<div class="row tap" data-fam="${o.id}" role="button" tabindex="0"><div class="main"><div class="t">${o.title}</div><div class="s">${how(o, byId.get(o.id))}</div></div><span class="calwhen ${o.date === t ? "on" : ""}">${when(o.date, t)}</span></div>`;
  const line = (f: FamDay): string => {
    const nx = occurrences(f, t, 400);
    const bits = [f.date ? `${f.kind === "birthday" ? "Born " : ""}${dLbl(f.date, true)}` : "", f.kind === "shraddha" && f.tithi ? tithiLabel(f.tithi) : ""].filter(Boolean).join(" · ");
    const nd = nx.find((x) => x.by === "date"), nt = nx.find((x) => x.by === "tithi");
    return html`<div class="row tap" data-fam="${f.id}" role="button" tabindex="0"><div class="main"><div class="t">${famTitle(f)}</div><div class="s">${bits}</div><div class="calnext">${raw([nd ? html`<span>Date · ${when(nd.date, t)}</span>` : "", nt ? html`<span>Tithi · ${when(nt.date, t)}</span>` : ""].join(""))}</div></div></div>`;
  };
  root.innerHTML = html`<div class="mv calv"><div class="wrap">${raw(tabs)}
    <p class="calday">${dLbl(t)} · <b>${p.adhika ? "Adhika " : ""}${MONTHS[p.month]!} ${p.tithi === 14 || p.tithi === 29 ? "" : `${p.paksha} `}${p.name}</b></p>
    <h2>Family days</h2>
    <p class="note">Birthdays, anniversaries and other days come round on their date; a shraddha on its tithi (the one at sunrise in ${PLACE.name}). You're reminded on the day.</p>
    ${raw(all.length ? html`<h2>Next 60 days</h2>${raw(soon.length ? html`<div class="list">${raw(soon.map(row).join(""))}</div>` : html`<p class="note">Nothing in the next 60 days.</p>`)}
    <h2>All family days</h2><div class="list">${raw(all.slice().sort((a, b) => famTitle(a).localeCompare(famTitle(b))).map(line).join(""))}</div>` : html`<div class="empty">Add birthdays, anniversaries and shraddha with + below.</div>`)}
    ${raw(billsHtml(t))}
  </div></div>
  <button class="fab" type="button" id="calAdd" aria-label="Add a family day"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`;
}

/* ---------- add or change one ---------- */
const TITHI_OPTS = (paksha: "s" | "k"): [string, string][] => [...TITHIS.map((n, i) => [String(i), n] as [string, string]), ["14", paksha === "s" ? "Purnima" : "Amavasya"]];
/** What the date is called for each kind (only a shraddha has a tithi; approved 26 Nov 2026). */
const DATE_LABEL: Record<Kind, string> = { birthday: "Date of birth", anniversary: "Wedding date (or the day it began)", shraddha: "Date of passing (optional)", other: "Date" };
export function famForm(id?: string): void {
  const f0 = id ? reader().get<FamDay>("famDays", id) : undefined;
  let kind: Kind = f0?.kind ?? "birthday";
  const t0 = f0?.tithi, pk0: "s" | "k" = t0 && t0.t >= 15 ? "k" : "s";
  openSheet(f0 ? famTitle(f0) : "Add a family day", html`
    <div class="calkinds" role="radiogroup" aria-label="What">${raw(KINDS.map(([k, l]) => html`<button type="button" role="radio" data-kind="${k}" aria-checked="${String(k === kind)}" class="${k === kind ? "on" : ""}">${l}</button>`).join(""))}</div>
    ${raw(field(["fname", "Name", "text", { value: f0?.name ?? "", ph: KINDS.find((k) => k[0] === kind)![2] }]))}
    <div class="f"><label for="f_fdate" id="calDateL">${DATE_LABEL[kind]}</label><input type="date" id="f_fdate" value="${f0?.date ?? ""}"></div>
    <div id="calTithi" ${kind === "shraddha" ? "" : "hidden"}>
      <p class="note" id="calFrom">${f0?.date ? "" : "The tithi is worked out from the date; or set it yourself."}</p>
      <div class="grid3"><div class="f"><label for="f_fm">Month</label><select id="f_fm">${raw(MONTHS.map((m, i) => html`<option value="${String(i)}" ${t0 && t0.m === i ? "selected" : ""}>${m}</option>`).join(""))}</select></div>
        <div class="f"><label for="f_fp">Paksha</label><select id="f_fp"><option value="s" ${pk0 === "s" ? "selected" : ""}>Shukla</option><option value="k" ${pk0 === "k" ? "selected" : ""}>Krishna</option></select></div>
        <div class="f"><label for="f_ft">Tithi</label><select id="f_ft"></select></div></div>
      <p class="note">Change it if the family keeps it on a different tithi. Reminded every year on the tithi.</p>
      <label class="calchk"><input type="checkbox" id="f_fbd" ${f0?.byDate ? "checked" : ""}> Also on the English date</label>
    </div>
    <label class="calchk"><input type="checkbox" id="f_fbf" ${f0?.before ? "checked" : ""}> Remind me 2 days before too</label>
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button>${raw(f0 ? '<button class="btn danger" id="dl" type="button">Delete</button>' : "")}</div>`, (s) => {
    const q = <T extends HTMLElement>(sel: string): T => s.querySelector<T>(sel)!;
    const fm = q<HTMLSelectElement>("#f_fm"), fp = q<HTMLSelectElement>("#f_fp"), ft = q<HTMLSelectElement>("#f_ft"), fd = q<HTMLInputElement>("#f_fdate");
    const fillT = (keep: number): void => { ft.innerHTML = TITHI_OPTS(fp.value as "s" | "k").map(([v, l]) => html`<option value="${v}" ${+v === keep ? "selected" : ""}>${l}</option>`).join(""); };
    fillT(t0 ? t0.t % 15 : 0);
    fp.onchange = () => fillT(+ft.value);
    const fromDate = (): void => {
      if (kind !== "shraddha" || !/^\d{4}-\d\d-\d\d$/.test(fd.value)) return;
      const p = panchang(fd.value);
      fm.value = String(p.month); fp.value = p.tithi < 15 ? "s" : "k"; fillT(p.tithi % 15);
      q("#calFrom").textContent = `${fd.value.slice(8, 10)}/${fd.value.slice(5, 7)}/${fd.value.slice(0, 4)} was ${tithiLabel({ m: p.month, t: p.tithi })}${p.adhika ? " (an Adhika month; reminded in the regular one)" : ""}.`;
    };
    fd.addEventListener("change", fromDate);
    s.querySelectorAll<HTMLElement>("[data-kind]").forEach((b) => { b.onclick = () => {
      kind = b.dataset.kind as Kind;
      s.querySelectorAll<HTMLElement>("[data-kind]").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", String(on)); });
      q<HTMLInputElement>("#f_fname").placeholder = KINDS.find((k) => k[0] === kind)![2];
      q("#calDateL").textContent = DATE_LABEL[kind];
      q("#calTithi").hidden = kind !== "shraddha";
      fromDate();
    }; });
    q("#cx").onclick = closeModal;
    q("#sv").onclick = () => {
      const name = val("fname"), date = fd.value, shr = kind === "shraddha";
      if (!name) return toast("Give it a name.");
      if (!shr && !date) return toast(`Add the ${DATE_LABEL[kind].split(" (")[0]!.toLowerCase()}.`);
      // a shraddha: by its tithi (and the English date if asked); everything else: by its date only
      const f: FamDay = { ...(f0 ?? { id: uid() }), kind, name, byDate: shr ? q<HTMLInputElement>("#f_fbd").checked && !!date : true, byTithi: shr } as FamDay;
      if (shr) f.tithi = { m: +fm.value, t: +ft.value + (fp.value === "k" ? 15 : 0) }; else delete f.tithi;
      if (date) f.date = date; else delete f.date;
      if (q<HTMLInputElement>("#f_fbf").checked) f.before = 2; else delete f.before;
      closeModal();
      ctx.store?.writeMany([{ c: "famDays", id: f.id, r: { ...f, updatedAt: Date.now() } }]);
      scheduleReminders();
      toast(f0 ? "Saved" : `${famTitle(f)} added`);
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => askConfirm(`Delete ${famTitle(f0!)}?`, "Delete", () => { ctx.store?.writeMany([{ c: "famDays", id: f0!.id, r: null }]); scheduleReminders(); }));
  });
}

function onTap(e: Event): void {
  if (document.body.dataset.mod !== "calendar") return;
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-fam],#calAdd,[data-ctab],[data-cday],#cmPrev,#cmNext");
  if (!el || !rootEl?.contains(el)) return;
  if (el.dataset.ctab) { tab = el.dataset.ctab as "month" | "days"; draw(rootEl); shell(); return; }
  if (el.dataset.cday) { sel = el.dataset.cday; draw(rootEl); return; }
  if (el.id === "cmPrev" || el.id === "cmNext") { vym = ymAdd(vym || today().slice(0, 7), el.id === "cmNext" ? 1 : -1); sel = ""; draw(rootEl); return; }
  if (el.id === "calAdd") return famForm();
  famForm(el.dataset.fam);
}
function onKey(e: KeyboardEvent): void {
  const t = e.target as HTMLElement, el = e.defaultPrevented || t.closest("button,a,input,select,textarea") ? null : t.closest<HTMLElement>('[role="button"]');   // a button in a row does its own thing, and one page's listener is enough
  if (el && rootEl?.contains(el) && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); el.click(); }
}

/** On the day (7 AM) and, if asked, 2 days before (9 AM). Names only. */
export function famNotes(now: Date, horizon = 45): { title: string; at: Date }[] {
  if (!ctx.store) return [];
  const t = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`, byId = new Map(famDays(reader()).map((f) => [f.id, f])), out: { title: string; at: Date }[] = [];
  const at = (d: string, h: number, back = 0): Date => { const x = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), h); x.setDate(x.getDate() - back); return x; };
  for (const o of upcoming(reader(), t, horizon + 2)) {
    const by = o.by === "tithi" ? "by tithi" : "by date";
    out.push({ title: `${o.title} today (${by})`, at: at(o.date, 7) });
    if (byId.get(o.id)?.before) out.push({ title: `${o.title} in 2 days (${by})`, at: at(o.date, 9, 2) });
  }
  return out.filter((n) => n.at > now);
}
let started = false;
export function startCalendar(): void {
  if (started || !ctx.store) return;
  started = true;
  setReminderSource("calendar", () => famNotes(new Date()));
  scheduleReminders();
}

export const calendar: Module = {
  id: "calendar",
  label: "Calendar",
  icon: ICON,
  // in the new design Family days is a page of its own, with its name and arrow
  title: () => (isNew() && tab === "days" ? "Family days" : "Calendar"),
  back: () => (isNew() && tab === "days" ? "#/calendar" : ""),
  up: () => { if (!isNew() || tab !== "days" || !rootEl) return false; tab = "month"; draw(rootEl); shell(); return true; },
  render(root) {
    if (ctx.store) ensureLayer();
    if (rootEl !== root) { rootEl = root; root.addEventListener("click", onTap); root.addEventListener("keydown", onKey); }
    draw(root);
  },
};
