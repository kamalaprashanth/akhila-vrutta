/** Habits' sheets (Money's sheet kit, so they look and work the same). */
import { guess, ownLine } from "../../sun/own.ts";
import { html, raw } from "../../core/dom.ts";
import { isNative } from "../../core/native.ts";
import { askConfirm, closeModal, field, openSheet, toast, val } from "../../core/ui.ts";
import {
  active, addDays, canFill, dayLabel, dayOps, DN, dow, forAllDays, fromToday, habitsOf, HABITS, ICON_NAME, ICONS, LOG, logOn, logsOf, monthName, nextDays, NTH, nudgeTime, OFF_MAX, offTill, PREFS, ruleOf, ruleOn, sameRule, slotsOn, spentOn, STARTERS,
  stepsOn, stepTarget, streak, valueOn, valueOp, WHY_OFF, type Day, type DayPick, type Habit, type Kind, type Remind, type Repeat, type Step, type TimerSet,
  canPause, daysBetween, goalReached, goalState, goOn, isOff, pausedOn,
} from "./data.ts";
import { firstDue, GROUPS, groupsOf, todoOf, TODOS, todosOf, type Todo } from "./todos.ts";
import { homes } from "../household/data.ts";
import { sunOn } from "../../core/look.ts";
import type { Rec } from "../../core/store.ts";
import { cleanRemind, hidden } from "./alerts.ts";
import { exactAsk, exactOk, pinWidget } from "./phone.ts";
import { canTime, inMinutes } from "./timer.ts";
import { pauseSheet } from "./pause.ts";
import { tally } from "./stats.ts";
import { hbWrite, reader, slotChips, timeLabel, today, toggleSlot } from "./index.ts";

const uid = (): string => "hb" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const $ = <T extends HTMLElement = HTMLElement>(s: HTMLElement, id: string): T => s.querySelector<T>("#" + id)!;
const KINDS: [Kind, string, string][] = [["check", "Tick", "Done or not"], ["amount", "Amount", "8 glasses"], ["steps", "Checklist", "Several steps"], ["weekly", "So many times", "3 a week"], ["avoid", "Avoid", "No sugar"]];
const OFTEN: [string, string, string][] = [["day", "Every day", ""], ["week", "Some days of the week", "Mon, Wed, Fri"], ["month", "Some days of the month", "1st, 15th, last day"], ["nth", "A weekday in the month", "Second Saturday"], ["year", "Days of the year", "14 Aug, 26 Jan"], ["every", "Every few days", "Every 3 days"], ["cycle", "Days on, days off", "5 on, 2 off"]];
const whole = (s: string): number => { const n = Math.round(Number(s)); return Number.isFinite(n) ? n : 0; };

/* ---------- how often ---------- */
type OftenRule = { days?: number[]; repeat?: Repeat };
/** The "How often" choices, for a habit and a repeating to-do: its rows, and what they say now. */
function oftenBox(was: OftenRule, t: Day, label = "How often"): { rows: string; wire(s: HTMLElement, next: (r: OftenRule) => string, after?: () => void): { rule(): OftenRule | string; everyDay(): boolean; say(): void } } {
  const rp = was.repeat, days = new Set<number>(was.days?.length ? was.days : [0, 1, 2, 3, 4, 5, 6]), mdays = new Set<number>(rp?.k === "month" ? rp.days : [1]), dates = new Set<string>(rp?.k === "year" ? rp.dates : []);
  let often: string = rp ? rp.k : was.days?.length ? "week" : "day", mlast = rp?.k === "month" && !!rp.last;
  const rows = html`<label>${label}</label><div class="hbofts" role="group" aria-label="${label}">${raw(OFTEN.map(([k, l, eg]) => html`<button type="button" data-oft="${k}"><i></i><span>${l}${raw(eg ? html`<small>${eg}</small>` : "")}</span></button>`).join(""))}</div>
      <div id="oftMonth" hidden><div class="hblab">Which days</div><div class="hbmdays">${raw(Array.from({ length: 31 }, (_, i) => html`<button type="button" data-md="${String(i + 1)}" aria-label="Day ${String(i + 1)}">${String(i + 1)}</button>`).join(""))}<button type="button" class="wide" data-md="last">Last day</button></div><div class="hint">A month without the 29th, 30th or 31st leaves that one out. For month ends, use Last day.</div></div>
      <div class="grid2" id="oftNth" hidden>${raw(field(["nthn", "Which one", "select", { value: String(rp?.k === "nth" ? rp.n : 2), options: NTH.map(([n, l]) => [String(n), l]) }]))}${raw(field(["nthd", "Day", "select", { value: String(rp?.k === "nth" ? rp.dow : 5), options: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((x, i) => [String(i), x]) }]))}</div>
      <div id="oftYear" hidden><div class="hblab">Dates</div><div class="hbpick" id="yDates"></div><div class="hbyadd">${raw(field(["ydate", "Add a date (its year doesn't matter)", "date", { value: "" }]))}<button type="button" class="btn" id="yAdd">Add</button></div></div>
      <div class="grid2" id="oftEvery" hidden>${raw(field(["evn", "Every how many days", "number", { value: rp?.k === "every" ? rp.n : 3 }]))}${raw(field(["evfrom", "Counted from", "date", { value: rp?.k === "every" ? rp.from : t }]))}</div>
      <div id="oftCycle" hidden><div class="grid2">${raw(field(["cyon", "Days on", "number", { value: rp?.k === "cycle" ? rp.on : 5 }]))}${raw(field(["cyoff", "Days off", "number", { value: rp?.k === "cycle" ? rp.off : 2 }]))}</div>${raw(field(["cyfrom", "Counted from", "date", { value: rp?.k === "cycle" ? rp.from : t }]))}</div>
      <div class="hbdows" id="oftWeek">${raw(DN.map((n, i) => html`<button type="button" data-dow="${String(i)}" aria-label="${n}">${n.slice(0, 1)}</button>`).join(""))}</div>`;
  return { rows, wire(s, next, after) {
    /** The rule as the form has it now, or what's missing. */
    const rule = (): OftenRule | string => {
      const from = (id: string): string => val(id) || t, n = (id: string): number => whole(val(id));
      if (often === "month") return mdays.size || mlast ? { repeat: { k: "month", days: [...mdays].sort((a, b) => a - b), ...(mlast ? { last: true as const } : {}) } } : "Pick at least one day of the month.";
      if (often === "nth") return { repeat: { k: "nth", n: Number(val("nthn")), dow: Number(val("nthd")) } };
      if (often === "year") return dates.size ? { repeat: { k: "year", dates: [...dates].sort() } } : "Add at least one date.";
      if (often === "every") return n("evn") >= 2 && n("evn") <= 365 ? { repeat: { k: "every", n: n("evn"), from: from("evfrom") } } : "Every how many days: 2 to 365.";
      if (often === "cycle") return n("cyon") >= 1 && n("cyoff") >= 1 && n("cyon") + n("cyoff") <= 365 ? { repeat: { k: "cycle", on: n("cyon"), off: n("cyoff"), from: from("cyfrom") } } : "Days on and days off: 1 or more each.";
      return often === "week" && days.size < 7 ? { days: [...days].sort((a, b) => a - b) } : {};
    };
    const say = (): void => { const x = rule(); $(s, "hbWhen").textContent = typeof x === "string" ? x : often === "day" ? "" : next(x); };
    const paint = (): void => {
      s.querySelectorAll<HTMLButtonElement>("[data-oft]").forEach((b) => { const on = b.dataset.oft === often; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
      s.querySelectorAll<HTMLButtonElement>("[data-md]").forEach((b) => { const on = b.dataset.md === "last" ? mlast : mdays.has(+b.dataset.md!); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
      s.querySelectorAll<HTMLButtonElement>("[data-dow]").forEach((b) => { const on = days.has(+b.dataset.dow!); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
      for (const [k, id] of [["week", "oftWeek"], ["month", "oftMonth"], ["nth", "oftNth"], ["year", "oftYear"], ["every", "oftEvery"], ["cycle", "oftCycle"]] as const) $(s, id).hidden = often !== k;
      $(s, "yDates").innerHTML = [...dates].sort().map((x) => html`<button type="button" class="btn on" data-ydel="${x}" aria-label="Take off ${dayLabel(`2024-${x}`, "2024-01-01")}">${dayLabel(`2024-${x}`, "2024-01-01")} ✕</button>`).join("");
      say(); after?.();
    };
    s.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-dow],[data-oft],[data-md],[data-ydel],#yAdd"); if (!b) return;
      if (b.dataset.dow) { const n = +b.dataset.dow; if (days.has(n)) { if (days.size > 1) days.delete(n); } else days.add(n); }
      if (b.dataset.oft) { often = b.dataset.oft; if (often === "week" && days.size === 7) for (const x of [1, 3, 5, 6]) days.delete(x); }
      if (b.dataset.md === "last") mlast = !mlast; else if (b.dataset.md) { const n = +b.dataset.md; if (mdays.has(n)) mdays.delete(n); else mdays.add(n); }
      if (b.dataset.ydel) dates.delete(b.dataset.ydel);
      if (b.id === "yAdd") { const x = val("ydate"); if (!/^\d{4}-\d\d-\d\d$/.test(x)) return toast("Pick a date to add."); dates.add(x.slice(5)); }
      paint();
    });
    s.addEventListener("input", (e) => { if ((e.target as HTMLElement).closest("#hbDays,#w_hbstart")) say(); });
    paint();
    return { rule, everyDay: () => often === "day", say };
  } };
}
const nextLine = (x: Habit, from: Day, t: Day): string => { const l = nextDays(x, from, 3); return l.length ? `Next: ${l.map((d) => `${DN[dow(d)]!} ${dayLabel(d, t)}`).join(", ")}` : ""; };

/* ---------- a group, and important: for habits and to-dos ---------- */
function moreBox(x: { group?: string; imp?: true } | undefined): { rows: string; wire(s: HTMLElement): { group(): string; imp(): boolean } } {
  const names = [...new Set([...GROUPS, ...groupsOf([...habitsOf(reader()), ...todosOf(reader())])])];
  return {
    rows: html`<div class="grid2">${raw(field(["hbgroup", "Group", "select", { value: x?.group ?? "", options: [["", "None"], ...names.map((n): [string, string] => [n, n]), ["+", "New group…"]] }]))}<div id="hbNewG" hidden>${raw(field(["hbgname", "Its name", "text", { value: "", ph: "e.g. Garden" }]))}</div></div>
      <label class="opt hbopt"><input type="checkbox" id="hbImp" ${x?.imp ? "checked" : ""}><div><b>Important</b><span>Shown first</span></div></label>`,
    wire(s) {
      const sel = $<HTMLSelectElement>(s, "f_hbgroup"), show = (): void => { $(s, "hbNewG").hidden = sel.value !== "+"; };
      sel.addEventListener("change", show); show();
      return { group: () => (sel.value === "+" ? val("hbgname").slice(0, 24) : sel.value), imp: () => $<HTMLInputElement>(s, "hbImp").checked };
    },
  };
}
/* ---------- its own reminder (approved screens 4 and 14, 25 Dec 2026) ---------- */
const BEFORE: [string, string][] = [["0", "Only on the day"], ["1", "1 day before as well"], ["2", "2 days before as well"], ["3", "3 days before as well"], ["7", "A week before as well"]];
function remindBox(x: Remind | undefined, of: "habit" | "todo"): { rows: string; wire(s: HTMLElement): () => Remind | undefined | string } {
  let times = x?.times.length ? [...x.times] : ["20:00"], loud = !!x?.loud;
  const days = new Set<number>(x?.days?.length ? x.days : [0, 1, 2, 3, 4, 5, 6]);
  return {
    rows: html`<div class="f hbrm"><label class="opt hbopt"><input type="checkbox" id="rmOn" ${x ? "checked" : ""}><div><b>Remind me</b><span>At its own time, only if it isn't done yet</span></div></label>
      <div id="rmBox" hidden><div id="rmTimes"></div><button type="button" class="btn" id="rmAdd">+ Another time</button>
      ${raw(of === "habit" ? html`<div class="hblab">On these days</div><div class="hbdows">${raw(DN.map((n, i) => html`<button type="button" data-rmd="${String(i)}" aria-label="${n}">${n.slice(0, 1)}</button>`).join(""))}</div>` : html`<div class="hblab"></div>${raw(field(["rmbefore", "When", "select", { value: String(x?.before ?? 0), options: BEFORE }]))}`)}
      <div class="hblab">How</div><div class="hbpick" role="group" aria-label="How it reminds">${raw((["Notification", "Alarm"] as const).map((l, i) => html`<button type="button" class="btn" data-rml="${String(i)}">${l}</button>`).join(""))}</div>
      <p class="note" id="rmHow"></p><div id="rmEx" class="hbex" hidden><p class="note">To ring at the exact minute, your phone needs "Alarms &amp; reminders" turned on for this app. Without it, an alarm can be some minutes late.</p><button type="button" class="btn" id="rmAllow">Open that setting</button></div>
      ${raw(isNative() ? "" : html`<p class="note">Reminders come on the Android app.</p>`)}</div></div>`,
    wire(s) {
      const on = $<HTMLInputElement>(s, "rmOn"), box = $(s, "rmTimes");
      const read = (): void => { times = [...box.querySelectorAll<HTMLInputElement>("input")].map((i) => i.value); };
      const ex = async (): Promise<void> => { const ok = !loud || !on.checked || await exactOk(); if (s.isConnected) $(s, "rmEx").hidden = ok; };
      const paint = (): void => {
        $(s, "rmBox").hidden = !on.checked;
        box.innerHTML = times.map((t, i) => html`<div class="hbtime"><input type="time" value="${t}" aria-label="Reminder ${String(i + 1)}">${raw(times.length > 1 ? html`<button type="button" class="btn hbdel" data-rmx="${String(i)}" aria-label="Take off reminder ${String(i + 1)}">✕</button>` : "")}</div>`).join("");
        $(s, "rmAdd").hidden = times.length >= 6;
        s.querySelectorAll<HTMLButtonElement>("[data-rmd]").forEach((b) => { const o = days.has(+b.dataset.rmd!); b.classList.toggle("on", o); b.setAttribute("aria-pressed", String(o)); });
        s.querySelectorAll<HTMLButtonElement>("[data-rml]").forEach((b) => { const o = (b.dataset.rml === "1") === loud; b.classList.toggle("on", o); b.setAttribute("aria-pressed", String(o)); });
        $(s, "rmHow").textContent = loud ? "Rings for up to 5 minutes, until you tap Done or In 10 min." : "Comes quietly like other notifications, sometimes a few minutes late.";
        void ex();
      };
      on.addEventListener("change", paint);
      document.addEventListener("visibilitychange", function back() { if (!s.isConnected) document.removeEventListener("visibilitychange", back); else if (document.visibilityState === "visible") void ex(); });
      s.addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>("#rmAdd,#rmAllow,[data-rmx],[data-rmd],[data-rml]"); if (!b) return;
        if (b.id === "rmAllow") { void exactAsk().catch(() => toast("Open your phone's settings, then Apps, Akhila Vrutta, Alarms & reminders.")); return; }
        read();
        if (b.id === "rmAdd") times.push("");
        if (b.dataset.rmx) times.splice(+b.dataset.rmx, 1);
        if (b.dataset.rmd) { const n = +b.dataset.rmd; if (days.has(n)) { if (days.size > 1) days.delete(n); } else days.add(n); }
        if (b.dataset.rml) loud = b.dataset.rml === "1";
        paint();
      });
      paint();
      return () => {
        if (!on.checked) return undefined;
        read(); const before = of === "todo" ? Number(val("rmbefore")) : 0;
        return cleanRemind({ times, ...(of === "habit" ? { days: [...days] } : {}), ...(loud ? { loud: true as const } : {}), ...(before ? { before } : {}) }) ?? "Pick a time for the reminder.";
      };
    },
  };
}
/** Only the reminder of a habit, from its page. */
export function remindSheet(h: Habit): void {
  const bx = remindBox(h.remind ?? { times: ["20:00"] }, "habit");
  openSheet(`Reminder · ${h.name}`, html`${raw(bx.rows)}<div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    const get = bx.wire(s);
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const x = get(); if (typeof x === "string") return toast(x);
      const o = { ...h }; delete o.remind; if (x) o.remind = x;
      closeModal(); hbWrite([{ c: HABITS, r: o }]); toast(x ? `Reminder at ${x.times.map(timeLabel).join(", ")}` : "No reminder");
    };
  });
}
/* ---------- filled in from Money (approved screen 4, 25 Dec 2026) ---------- */
type Cat = Rec & { name?: string; kind?: string; parentId?: string | null; deleted?: boolean; order?: number };
/** Money's spending categories, a group's own ones after it; empty when Money isn't used. */
function spendCats(): [string, string][] {
  const all = reader().all<Cat>("categories").filter((c) => !c.deleted && c.kind === "expense"), by = (p: string | null): Cat[] => all.filter((c) => (c.parentId ?? null) === p).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return by(null).flatMap((c): [string, string][] => [[c.id, String(c.name)], ...by(c.id).map((x): [string, string] => [x.id, `${String(c.name)} › ${String(x.name)}`])]);
}
/** "4 slips: 3, 9, 15 and 28 Nov". */
function lastMonthLine(cat: string, avoid: boolean, t: Day): string {
  const m = addDays(`${t.slice(0, 7)}-01`, -1).slice(0, 7), l = spentOn(reader(), cat).filter((d) => d.startsWith(m)), n = l.map((d) => String(+d.slice(8))), mn = monthName(`${m}-01`);
  if (!l.length) return `Nothing in ${mn}`;
  return `${l.length} ${avoid ? "slip" : "tick"}${l.length === 1 ? "" : "s"}: ${n.length === 1 ? n[0]! : `${n.slice(0, -1).join(", ")} and ${n.at(-1)!}`} ${mn}`;
}
const TIMERS: [string, string][] = [["", "No timer"], ["down", "Countdown"], ["up", "Stopwatch"], ["rounds", "Intervals (work and rest)"]];

/** A new one starts with what it is (approved screen 8). */
type NewKind = "habit" | "todo" | "rep";
const newPick = (on: NewKind): string => html`<div class="hbpick" role="group" aria-label="What to add">${raw(([["habit", "Habit"], ["todo", "To-do"], ["rep", "Repeating to-do"]] as const).map(([k, l]) => html`<button type="button" class="btn ${k === on ? "on" : ""}" data-new="${k}" aria-pressed="${String(k === on)}">${l}</button>`).join(""))}</div>`;
const wireNew = (s: HTMLElement, on: NewKind, name: () => string): void => s.querySelectorAll<HTMLElement>("[data-new]").forEach((b) => { b.onclick = () => { const k = b.dataset.new as NewKind, n = name(); if (k === on) return; closeModal(); if (k === "habit") habitForm(undefined, n); else todoForm(undefined, k === "rep", n); }; });

/* ---------- a checklist's steps, in the form and in its sheet ---------- */
const sid = (): string => Math.random().toString(36).slice(2, 8);
const needPick = (need: Habit["need"], some: number, n: number): string => html`<div class="hblab">Counts as done when</div><div class="hbpick" role="group" aria-label="Counts as done when">${raw(([["all", "All steps"], ["some", `At least ${String(Math.max(1, Math.min(n || 1, some)))}`], ["any", "Any one"]] as const).map(([k, l]) => html`<button type="button" class="btn ${k === (need ?? "all") ? "on" : ""}" data-need="${k}" aria-pressed="${String(k === (need ?? "all"))}">${l}</button>`).join(""))}</div>${raw((need ?? "all") === "some" && n > 1 ? html`<div class="hbsome"><button type="button" class="btn" id="someLess" aria-label="Fewer steps">−</button><b>${String(Math.max(1, Math.min(n, some)))} of ${String(n)}</b><button type="button" class="btn" id="someMore" aria-label="More steps">+</button></div>` : "")}`;
/** The steps as rows, in `box`: ticks when `on` is given, and names to type when `edit` says so. */
function stepsBox(box: HTMLElement, steps: Step[], need0: Habit["need"], some0: number, on?: Set<string>): { read(): { steps: Step[]; need: NonNullable<Habit["need"]>; some: number } } {
  let need: NonNullable<Habit["need"]> = need0 ?? "all", some = Math.max(1, some0), edit = !on;
  const names = (): void => box.querySelectorAll<HTMLInputElement>("[data-stepname]").forEach((i) => { const x = steps.find((y) => y.id === i.dataset.stepname); if (x) x.t = i.value.trim(); });
  const draw = (focus?: string): void => {
    box.innerHTML = html`<div class="hbsteps">${raw(steps.map((x, i) => html`<div class="hbstp">${raw(on ? html`<button type="button" class="hbsq ${on.has(x.id) ? "on" : ""}" data-stp="${x.id}" aria-pressed="${String(on.has(x.id))}" aria-label="${x.t || `Step ${String(i + 1)}`}">${on.has(x.id) ? "✓" : ""}</button>` : "")}${raw(edit || !x.t ? html`<input type="text" data-stepname="${x.id}" value="${x.t}" placeholder="Step ${String(i + 1)}" aria-label="Step ${String(i + 1)}" maxlength="80"><button type="button" class="btn hbdel" data-stepdel="${x.id}" aria-label="Take off step ${String(i + 1)}">✕</button>` : html`<span>${x.t}</span>`)}</div>`).join(""))}</div>
      <div class="hbpick hbstadd"><button type="button" class="btn" id="stepAdd">+ Add a step</button>${raw(on && !edit && steps.length ? html`<button type="button" class="btn" id="stepEdit">Change steps</button>` : "")}</div>${raw(needPick(need, some, steps.length))}`;
    if (focus) box.querySelector<HTMLInputElement>(`[data-stepname="${focus}"]`)?.focus();
  };
  box.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-stp],[data-stepdel],[data-need],#stepAdd,#stepEdit,#someLess,#someMore"); if (!b) return;
    names(); let f: string | undefined;
    if (b.dataset.stp && on) { if (on.has(b.dataset.stp)) on.delete(b.dataset.stp); else on.add(b.dataset.stp); }
    if (b.dataset.stepdel) { steps.splice(steps.findIndex((x) => x.id === b.dataset.stepdel), 1); on?.delete(b.dataset.stepdel); }
    if (b.dataset.need) { need = b.dataset.need as typeof need; if (need === "some") some = Math.max(1, Math.min(steps.length, some || steps.length - 1)); }
    if (b.id === "stepAdd") { if (steps.length >= 30) return toast("Up to 30 steps."); f = sid(); steps.push({ id: f, t: "" }); }
    if (b.id === "stepEdit") edit = true;
    if (b.id === "someLess") some = Math.max(1, some - 1); if (b.id === "someMore") some = Math.min(steps.length, some + 1);
    draw(f);
  });
  box.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.target as HTMLElement).dataset.stepname) { e.preventDefault(); box.querySelector<HTMLElement>("#stepAdd")!.click(); } });
  draw();
  return { read: () => { names(); return { steps: steps.filter((x) => x.t), need, some }; } };
}

/* ---------- add or change a habit ---------- */
const DAYS_FOR = [7, 15, 20, 30];
const monthLong = (d: Day): string => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { month: "long" });
export function habitForm(id?: string, name0 = "", group0 = ""): void {
  const r = reader(), h = id ? r.get<Habit>(HABITS, id) : undefined, t = today();
  const hasLog = !!h && r.all<{ h: string; deleted?: boolean } & { id: string }>(LOG).some((l) => l.h === h.id && !l.deleted);
  let kind: Kind = h?.kind ?? "check", icon = h?.icon ?? ICONS[0]!, picked = !!h?.icon;
  let long: "always" | "days" | "date" = h?.goal ? "days" : h?.ends ? "date" : "always", miss: "add" | "keep" = "add", other = !!h?.goal && !DAYS_FOR.includes(h.goal);
  /** Its last day, for "Some days" that keep their end date: counted from its start, or from today for one that was always on. */
  const lastOf = (n: number, start: Day): Day => addDays(h && !h.goal ? t : start, n - 1);
  const wkOf = (n: number): string => `${String(n)}×`, oft = oftenBox(h ?? {}, t), rem = remindBox(h?.remind, "habit"), cats = h?.slots?.length ? [] : spendCats(), more = moreBox(h ?? (group0 ? { group: group0 } : undefined));
  openSheet(h ? h.name : "New", html`${raw(h ? "" : newPick("habit"))}${raw(ownLine(HABITS, h, h?.name ?? "", guess(h?.name ?? "", "🪷")))}${raw(field(["hbname", "Name", "text", { value: h?.name ?? name0, ph: "e.g. Walk 30 min, Surya namaskara, No sugar" }]))}
    <div class="f"><label>How it's counted${hasLog ? " (can't change once ticked)" : ""}</label><div class="hbkinds" id="hbKinds">${raw(KINDS.map(([k, l, eg]) => html`<button type="button" data-kind="${k}" ${hasLog && k !== kind ? "disabled" : ""}><b>${l}</b><small>${eg}</small></button>`).join(""))}</div><div class="hint" id="hbKindHint"></div></div>
    <div class="grid2" id="hbAmt">${raw(field(["hbtarget", "Target a day", "number", { value: h?.kind === "amount" ? h.target : 8 }]))}${raw(field(["hbunit", "Unit", "text", { value: h?.unit ?? "glasses", ph: "glasses, steps, minutes" }]))}</div>
    <div class="f" id="hbSteps"><label>Steps</label><div id="hbStepBox"></div></div>
    <div class="grid2" id="hbWk">${raw(field(["hbtimes", "How many times", "select", { value: String(h?.kind === "weekly" ? h.target : 3), options: Array.from({ length: 60 }, (_, i) => [String(i + 1), wkOf(i + 1)]) }]))}${raw(field(["hbper", "In a", "select", { value: h?.per ?? "week", options: [["week", "Week"], ["month", "Month"], ["year", "Year"]] }]))}</div>
    ${raw(h?.slots?.length ? "" : html`<div class="f" id="hbLong"><label>How long</label><div class="hbpick" role="group" aria-label="How long">${raw(([["always", "Always"], ["days", "Some days"], ["date", "Till a date"]] as const).map(([k, l]) => html`<button type="button" class="btn" data-long="${k}">${l}</button>`).join(""))}</div>
      <div id="hbGoalN"><div class="hblab">How many days</div><div class="hbpick" role="group" aria-label="How many days">${raw([...DAYS_FOR, 0].map((n) => html`<button type="button" class="btn" data-ndays="${String(n)}">${n ? String(n) : "Other"}</button>`).join(""))}</div><div id="hbGoalX">${raw(field(["hbgoal", "Number of days", "number", { value: h?.goal ?? 20 }]))}</div>
        <div id="hbMiss"><div class="hblab">If I miss a day</div><div class="hbpick" role="group" aria-label="If I miss a day"><button type="button" class="btn" data-miss="add">Add a day at the end</button><button type="button" class="btn" data-miss="keep">Keep the end date</button></div></div></div>
      <div id="hbTillBox">${raw(field(["hbends", "Its last day", "date", { value: h?.ends ?? addDays(t, 29) }]))}</div>
      <div class="hbprev hbpause" id="hbLongSay" aria-live="polite"><b></b><span></span></div></div>`)}
    <div class="f" id="hbDays">${raw(oft.rows)}
      <label class="opt hbopt" id="lateBox"><input type="checkbox" id="hbLate" ${h?.late ? "checked" : ""}><div><b>Can be done late</b><span>A missed one waits, until the next is due</span></div></label>
      <p class="note" id="hbWhen" aria-live="polite"></p></div>
    ${raw(h?.slots?.length ? "" : rem.rows)}
    <div class="grid2" id="hbTimer">${raw(field(["hbtimer", "Timer", "select", { value: h?.timer?.mode ?? "", options: TIMERS }]))}<div id="hbTMin">${raw(field(["hbtmin", "Minutes", "number", { value: h?.timer?.min ?? 20 }]))}</div></div>
    ${raw(cats.length ? html`<div class="f" id="hbFill"><label class="opt hbopt"><input type="checkbox" id="fillOn" ${h?.fill ? "checked" : ""}><div><b>Fill in from Money</b><span id="fillSay"></span></div></label>
      <div id="fillBox">${raw(field(["fillcat", "Category", "select", { value: h?.fill?.cat ?? "", options: [["", "Choose a category"], ...cats] }]))}<div class="hbprev"><span>With this on, last month would show</span><b id="fillPrev"></b></div><p class="note">From today on; earlier days stay as they are. You can still change any day yourself. Amounts never show in Habits.</p></div></div>` : "")}
    ${raw(more.rows)}
    <div class="f"><label>Icon</label><div class="hbicons">${raw(ICONS.map((e) => html`<button type="button" data-icon="${e}" aria-label="${ICON_NAME[e] ?? "Icon"}">${e}</button>`).join(""))}</div></div>
    ${raw(h ? "" : field(["hbstart", "Starts", "date", { value: t }]))}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button>${raw(h ? '<button class="btn danger" id="dl" type="button">Delete</button>' : "")}</div>`, (s) => {
    const mx = more.wire(s), rm = h?.slots?.length ? () => h.remind : rem.wire(s); wireNew(s, "habit", () => val("hbname"));
    const sb = stepsBox($(s, "hbStepBox"), (h?.steps ?? [{ id: sid(), t: "" }, { id: sid(), t: "" }]).map((x) => ({ ...x })), h?.need, h?.kind === "steps" ? h.target ?? 1 : 1);
    const ow = oft.wire(s, (x) => { const start = h?.start ?? (val("hbstart") || t), y = { id: "", name: "", kind, start: start > t ? start : t, ...x } as Habit; return nextLine(y, y.start, t); }, () => { $(s, "lateBox").hidden = !!s.querySelector('[data-oft="day"].on'); });
    /** How long: its chips, and when it ends in words. */
    const longPaint = (onDays: boolean, some: boolean): void => {
      const mark = (a: string, on: string): void => s.querySelectorAll<HTMLElement>(`[data-${a}]`).forEach((b) => { const x = b.dataset[a] === on; b.classList.toggle("on", x); b.setAttribute("aria-pressed", String(x)); });
      const n = whole(val("hbgoal")), start = h?.start ?? (val("hbstart") || t), keep = !onDays || miss === "keep", say = $(s, "hbLongSay"), full = (d: Day): string => `${+d.slice(8)} ${monthLong(d)}${d.slice(0, 4) === t.slice(0, 4) ? "" : ` ${d.slice(0, 4)}`}`;
      mark("long", long); mark("ndays", other ? "0" : String(n)); mark("miss", miss);
      $(s, "hbGoalN").hidden = !some; $(s, "hbGoalX").hidden = !other; $(s, "hbMiss").hidden = !onDays; $(s, "hbTillBox").hidden = long !== "date"; say.hidden = long === "always";
      const [b, sp] = [say.querySelector("b")!, say.querySelector("span")!], bad = some ? n < 2 || n > 1000 : !/^\d{4}-\d\d-\d\d$/.test(val("hbends")) || val("hbends") < start;
      if (bad) { b.textContent = some ? "From 2 to 1000 days" : "Pick its last day"; sp.textContent = ""; return; }
      if (some) {
        const g = keep ? null : goalState(logsOf(reader()), { ...(h ?? { id: "", name: "", kind }), start: start > t || !h ? start : h.start, goal: n } as Habit, !h && start > t ? start : t), end = g ? g.ends : lastOf(n, start);
        b.textContent = g?.complete ? `Already done ${n} days` : `${n} days, ${end < t ? "ended" : "ends"} on ${full(end)}`;
        sp.textContent = keep ? (onDays ? "A missed day stays missed; the last day doesn't move." : "Its last day doesn't move.") : `Every day. A missed day moves the end by a day, so you still do all ${n}.`;
      } else { const k = Math.max(1, daysBetween(start, val("hbends")) + 1); b.textContent = `Ends on ${full(val("hbends"))}`; sp.textContent = `${k} day${k === 1 ? "" : "s"} in all, from ${full(start)}.`; }
    };
    const paint = (): void => {
      s.querySelectorAll<HTMLButtonElement>("[data-kind]").forEach((b) => { b.classList.toggle("on", b.dataset.kind === kind); b.setAttribute("aria-pressed", String(b.dataset.kind === kind)); });
      s.querySelectorAll<HTMLButtonElement>("[data-icon]").forEach((b) => b.classList.toggle("on", b.dataset.icon === icon));
      const onDays = kind === "check" || kind === "amount" || kind === "steps", some = !h?.slots?.length && long === "days", goal = onDays && some;
      if (!h?.slots?.length) longPaint(onDays, some);
      $(s, "hbAmt").hidden = kind !== "amount";
      $(s, "hbSteps").hidden = kind !== "steps";
      $(s, "hbWk").hidden = kind !== "weekly";
      $(s, "hbDays").hidden = !onDays || goal;
      const timed = canTime({ ...(h ?? {}), kind, unit: val("hbunit") } as Habit), mins = kind === "amount";   // an amount in minutes: its target is the time
      $(s, "hbTimer").hidden = !timed; $(s, "hbTMin").hidden = mins || val("hbtimer") !== "down";
      if (cats.length) {
        const avoid = kind === "avoid", on = $<HTMLInputElement>(s, "fillOn").checked, c = val("fillcat");
        $(s, "hbFill").hidden = !canFill(kind); $(s, "fillBox").hidden = !on; $(s, "fillSay").textContent = `${avoid ? "A slip is marked" : "It's ticked"} when you add a matching entry`;
        $(s, "fillPrev").textContent = c ? lastMonthLine(c, avoid, t) : "Choose a category first";
      }
      $(s, "hbKindHint").textContent = { check: "Tick it on the days you do it.", amount: "Count up to a target each day, like 8 glasses of water.", steps: "A list to tick off, fresh each time.", weekly: "A number of times each week, month or year, on any days.", avoid: "Every day counts as clean unless you mark a slip." }[kind];
    };
    s.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-kind],[data-icon],[data-long],[data-ndays],[data-miss]");
      if (!b || b.disabled) return;
      if (b.dataset.kind) kind = b.dataset.kind as Kind;
      if (b.dataset.long) long = b.dataset.long as typeof long;
      if (b.dataset.miss) miss = b.dataset.miss as typeof miss;
      if (b.dataset.ndays) { other = b.dataset.ndays === "0"; if (!other) $<HTMLInputElement>(s, "f_hbgoal").value = b.dataset.ndays; }
      if (b.dataset.icon) { icon = b.dataset.icon; picked = true; }
      paint();
    });
    paint();
    for (const x of ["#f_hbgoal", "#f_hbends", "#f_hbstart"]) s.querySelector(x)?.addEventListener("input", paint);
    s.querySelector("#f_hbtimer")!.addEventListener("change", paint); s.querySelector("#f_hbunit")!.addEventListener("input", paint);
    s.querySelector("#fillOn")?.addEventListener("change", paint); s.querySelector("#f_fillcat")?.addEventListener("change", paint);
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const name = val("hbname"); if (!name) return toast("Give it a name.");
      const o: Habit = { ...(h ?? { id: uid(), start: val("hbstart") || t, order: habitsOf(reader()).length }), name, icon, kind };
      if (!picked) o.icon = guess(name, ICONS[0]!);
      for (const k of ["target", "unit", "days", "goal", "repeat", "late", "per", "steps", "need", "group", "imp", "remind", "timer", "ends"] as const) delete o[k];
      if (cats.length) { const on = canFill(kind) && $<HTMLInputElement>(s, "fillOn").checked, c = val("fillcat"); if (on && !c) return toast("Choose the category Money fills it in from."); if (!on) delete o.fill; else if (h?.fill?.cat !== c) o.fill = { cat: c, from: t }; }
      const g = mx.group(); if (g) o.group = g; if (mx.imp()) o.imp = true;
      const rmd = rm(); if (typeof rmd === "string") return toast(rmd); if (rmd) o.remind = rmd;
      if (kind === "amount") { const n = whole(val("hbtarget")); if (n < 1) return toast("Set a target, like 8."); o.target = n; const u = val("hbunit"); if (u) o.unit = u; }
      if (kind === "steps") { const x = sb.read(); if (x.steps.length < 2) return toast("Write at least 2 steps."); o.steps = x.steps; o.need = x.need; o.target = stepTarget(x.steps.length, x.need, x.some); }
      if (kind === "weekly") {
        const per = val("hbper"), n = whole(val("hbtimes")) || 3, top = per === "year" ? 60 : per === "month" ? 28 : 6;
        if (n > top) return toast(per === "month" ? "Up to 28 times a month." : "Up to 6 times a week. For every day, use Tick.");
        o.target = n; if (per === "month" || per === "year") o.per = per;
      }
      const tm = val("hbtimer") as TimerSet["mode"] | "";
      if (tm && canTime(o)) { const min = inMinutes(o) ? o.target! : whole(val("hbtmin")); if (tm === "down" && (min < 1 || min > 600)) return toast("Timer minutes: 1 to 600."); o.timer = { ...(h?.timer ?? {}), mode: tm, ...(tm === "down" ? { min } : {}) }; }
      const onDays = kind === "check" || kind === "amount" || kind === "steps", some = !h?.slots?.length && long === "days", goalOn = onDays && some && miss === "add";
      if (some) { const n = whole(val("hbgoal")); if (n < 2 || n > 1000) return toast("Number of days: 2 to 1000."); if (!goalOn) o.ends = lastOf(n, o.start); }
      if (!h?.slots?.length && long === "date") { const x = val("hbends"); if (!/^\d{4}-\d\d-\d\d$/.test(x) || x < o.start) return toast("Pick its last day, on or after the day it starts."); o.ends = x; }
      if (o.ends && o.ends < t && o.ends !== h?.ends) return toast("That last day has already gone by. Pick a later one.");
      if (goalOn) { const n = whole(val("hbgoal")); if (n < 2 || n > 1000) return toast("Number of days: 2 to 1000."); o.goal = n; if (h?.completed && n !== h.goal) delete o.completed; }
      else {
        if (!h?.ends || o.ends !== h.ends) delete o.completed;
        if (onDays && !some) {
          const x = ow.rule();
          if (typeof x === "string") return toast(x);
          Object.assign(o, x);
          if ((o.repeat || o.days) && $<HTMLInputElement>(s, "hbLate").checked) o.late = true;
        }
      }
      // its last day had passed and it goes on: the days in between aren't missed ones
      const back = (x: Habit): Habit => (h?.ends && h.ends < t && !h.stopped && (!x.ends || x.ends >= t) ? goOn(x, h.ends, t) : x);
      const keep = (y: Habit): void => { const x = back(y); closeModal(); hbWrite([{ c: HABITS, r: x }, ...stepFix(x)]); toast(h ? "Saved" : "Habit added"); };
      // a checklist's changed steps: earlier days always stay as they were (approved screen 11)
      if (h && kind === "steps" && h.start < t && sameRule({ ...h, target: 1 }, { ...o, target: 1 })) return keep(fromToday(h, o, t));
      // a changed rule on a habit with days behind it: from today, or for all days (approved screen 13, 24 Dec 2026)
      if (h && h.start < t && (h.per ?? "") === (o.per ?? "") && !sameRule(h, o) && reader().all<{ id: string; h: string; d: Day; deleted?: boolean }>(LOG).some((l) => l.h === h.id && !l.deleted && l.d < t)) return ruleSheet(h, o, keep);
      keep(h && (h.per ?? "") === (o.per ?? "") && sameRule(h, o) ? o : forAllDays(o));
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => askConfirm(`Delete "${h!.name}" and all its ticks? To keep its history, use Stop instead.`, "Delete", () => {
      const logs = reader().all<{ id: string; h: string }>(LOG).filter((l) => l.h === h!.id);
      hbWrite([{ c: HABITS, id: h!.id, r: null }, ...logs.map((l) => ({ c: LOG, id: l.id, r: null }))]);
      location.hash = "#/habits";
    }));
  });
}
/** Today's record of a checklist after its steps changed: only the ticks of steps still there count. */
function stepFix(h: Habit): { c: string; id: string; r: Rec | null }[] {
  const t = today(), l = h.kind === "steps" ? logOn(reader(), h, t) : undefined; if (!l?.s) return [];
  const on = l.s.filter((x) => h.steps?.some((y) => y.id === x));
  return on.length === l.s.length ? [] : [valueOp(reader(), h, t, on.length, on)];
}

/** A checklist on a day (approved screen 11): its steps to tick, more steps, and what counts as done. */
export function stepsSheet(h: Habit, d: Day): void {
  if (!active(h, d) || d > today()) return;
  const r = reader(), t = today(), on = new Set(stepsOn(r, h, d)), L = logsOf(r), st = streak(L, h, t);
  openSheet(h.name, html`<p class="note" id="stNow" style="margin-top:0"></p><div class="hbbar"><i id="stBar"></i></div><div id="stBox"></div>
    <p class="note">Steps start fresh each time. If you change the steps, earlier days stay as they were.</p>
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    const steps = (h.steps ?? []).map((x) => ({ ...x })), box = stepsBox($(s, "stBox"), steps, h.need, h.target ?? 1, on);
    const say = (): void => { $(s, "stNow").textContent = `${d === t ? "" : `${dayLabel(d, t)}: `}${String(on.size)} of ${String(steps.length)} steps${st ? ` · ${String(st)} in a row` : ""}`; $(s, "stBar").style.width = `${String(steps.length ? Math.round((on.size / steps.length) * 100) : 0)}%`; };
    $(s, "stBox").addEventListener("click", () => setTimeout(say)); say();
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const x = box.read(); if (x.steps.length < 2) return toast("Write at least 2 steps.");
      const o: Habit = { ...h, steps: x.steps, need: x.need, target: stepTarget(x.steps.length, x.need, x.some) }, ids = x.steps.map((y) => y.id).filter((y) => on.has(y));
      const changed = JSON.stringify([o.steps, o.need, o.target]) !== JSON.stringify([h.steps, h.need ?? "all", h.target]), now = changed ? (h.start < t ? fromToday(h, o, t) : o) : h;
      closeModal(); hbWrite([...(changed ? [{ c: HABITS, r: now as Rec }] : []), ...(d === t || !changed ? [] : stepFix(now)), valueOp(reader(), now, d, ids.length, ids)]);
    };
  });
}

/* ---------- a to-do ---------- */
export function todoForm(id?: string, rep = false, name0 = "", group0 = ""): void {
  const r = reader(), t = today(), i = id ? todoOf(r, id) : undefined; if (id && !i) return;
  if (i) rep = !!i.rep;
  let when: "any" | "on" | "by" = i ? (i.due ? (i.by ? "by" : "on") : "any") : "on", icon = i?.icon ?? "";
  const oft = oftenBox(i ?? {}, t), rem = remindBox(i?.remind, "todo"), more = moreBox(i ?? (group0 ? { group: group0 } : undefined)), hs = homes(r), look = { ...(i ?? {}), id: i?.id ?? "" };
  openSheet(i ? i.text : "New", html`${raw(i ? "" : newPick(rep ? "rep" : "todo"))}${raw(ownLine(TODOS, i ? look : undefined, i?.text ?? "", guess(i?.text ?? "", "📝")))}${raw(field(["tdtext", "What", "text", { value: i?.text ?? name0, ph: rep ? "e.g. Water the plants" : "e.g. Call the electrician" }]))}
    ${raw(rep ? html`<div class="f" id="hbDays">${raw(oft.rows)}<p class="note" id="hbWhen" aria-live="polite"></p><p class="note">A missed one stays on the list until it's done. The next is counted from then.</p></div>`
      : html`<div class="f"><label>When</label><div class="hbpick" role="group" aria-label="When">${raw(([["on", "On a day"], ["by", "By a day"], ["any", "Any day"]] as const).map(([k, l]) => html`<button type="button" class="btn" data-when="${k}">${l}</button>`).join(""))}</div><div class="hint" id="tdHint"></div></div><div id="tdDue">${raw(field(["tddue", "Day", "date", { value: i?.due ?? t }]))}</div>`)}
    ${raw(rem.rows)}
    ${raw(more.rows)}
    ${raw(hs.length ? field(["tdhome", "Home", "select", { value: i?.home ?? "", options: [["", "Any"], ...hs.map((x): [string, string] => [x.id, x.name])] }]) : "")}
    ${raw(sunOn() ? "" : html`<div class="f"><label>Icon</label><div class="hbicons">${raw(TODO_ICONS.map((e) => html`<button type="button" data-icon="${e}" aria-label="Icon ${e}">${e}</button>`).join(""))}</div></div>`)}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button>${raw(i ? '<button class="btn danger" id="dl" type="button">Delete</button>' : "")}</div>`, (s) => {
    const mx = more.wire(s), rm = rem.wire(s); wireNew(s, rep ? "rep" : "todo", () => val("tdtext"));
    const ow = rep ? oft.wire(s, (x) => nextLine({ id: "", name: "", kind: "check", start: t, ...x } as Habit, t, t)) : null;
    const paint = (): void => {
      s.querySelectorAll<HTMLButtonElement>("[data-when]").forEach((b) => { const on = b.dataset.when === when; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
      s.querySelectorAll<HTMLButtonElement>("[data-icon]").forEach((b) => b.classList.toggle("on", b.dataset.icon === icon));
      if (!rep) { $(s, "tdDue").hidden = when === "any"; $(s, "tdHint").textContent = { on: "On the list that day, and carried over until it's done.", by: "On the list from now, until that day or later.", any: "On the list until it's done." }[when]; }
    };
    s.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-when],[data-icon]"); if (!b) return; if (b.dataset.when) when = b.dataset.when as typeof when; if (b.dataset.icon) icon = icon === b.dataset.icon ? "" : b.dataset.icon; paint(); });
    paint();
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const text = val("tdtext"); if (!text) return toast("Write what it is.");
      const o: Todo = { ...(i ?? { id: uid(), list: "todo" as const, added: t }), text } as Todo;
      for (const k of ["group", "imp", "icon", "remind"] as const) delete o[k];
      const rmd = rm(); if (typeof rmd === "string") return toast(rmd); if (rmd && !rep && when === "any") return toast("A reminder needs a day. Pick On a day or By a day."); if (rmd) o.remind = rmd;
      const g = mx.group(); if (g) o.group = g; if (mx.imp()) o.imp = true; if (icon) o.icon = icon;
      if (hs.length) { const x = val("tdhome"); if (x) o.home = x; else delete o.home; }
      if (ow) {
        const x = ow.rule(); if (typeof x === "string") return toast(x);
        const same = i && JSON.stringify([i.days, i.repeat]) === JSON.stringify([x.days, x.repeat]);
        o.rep = true; delete o.days; delete o.repeat; Object.assign(o, x);
        if (!same) { o.from = t; delete o.was; const n = firstDue(o, o.last === t ? addDays(t, 1) : t); if (!n) return toast("That never comes. Check the days."); o.due = n; }
      } else {
        delete o.due; delete o.by;
        if (when !== "any") { const x = val("tddue"); if (!/^\d{4}-\d\d-\d\d$/.test(x)) return toast("Pick a day."); o.due = x; if (when === "by") o.by = true; }
      }
      closeModal(); hbWrite([{ c: TODOS, r: o }]); toast(i ? "Saved" : o.due && o.due > t && !o.by ? `Added for ${dayLabel(o.due, t)}` : "To-do added");
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => askConfirm(`Delete "${i!.text}"?${i!.rep ? " It won't come back." : ""}`, "Delete", () => hbWrite([{ c: TODOS, id: i!.id, r: null }])));
  });
}
const TODO_ICONS = ["📝", "📞", "🛒", "🧹", "🌱", "🔧", "🧾", "🏦", "📦", "🚗", "🪔", "🎁"];

/** The new target or days: from today on, or for all the days there have been. */
function ruleSheet(was: Habit, now: Habit, keep: (h: Habit) => void): void {
  const t = today(), L = logsOf(reader()), a = fromToday(was, now, t), b = forAllDays(now), unit = was.kind === "weekly" ? `${was.per ?? "week"}s` : "days";
  const row = (n: number): string => `${n} ${n === 1 ? unit.slice(0, -1) : unit} in a row`;
  const sa = streak(L, a, t), sb = streak(L, b, t);
  openSheet(`Changing ${was.name}`, html`<p class="note" style="margin-top:0">${row(streak(L, was, t))} so far. Which days should the change count for?</p>
    <div class="hbrules"><button type="button" class="btn pri" id="ruToday"><b>From today</b><span>Earlier days stay as they are: ${row(sa)}</span></button>
    <button type="button" class="btn" id="ruAll"><b>For all days</b><span>Earlier days are checked again: ${row(sb)}</span></button></div>
    <div class="btns"><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    $(s, "cx").onclick = closeModal;
    $(s, "ruToday").onclick = () => keep(a);
    $(s, "ruAll").onclick = () => keep(b);
  });
}

/* ---------- the usual ones ---------- */
export function starterSheet(): void {
  const have = new Set(habitsOf(reader()).map((h) => h.name.toLowerCase()));
  const opts = STARTERS.filter((x) => !have.has(x.name.toLowerCase()));
  const sub = (x: (typeof STARTERS)[number]): string => (x.kind === "amount" ? `${x.target} ${x.unit} a day` : x.kind === "weekly" ? `${x.target}× a week` : x.kind === "avoid" ? "to avoid" : "every day");
  openSheet("The usual habits", html`<p class="note" style="margin-top:0">Tick the ones you want. You can change them later.</p>
    ${raw(opts.map((x, i) => html`<label class="opt"><input type="checkbox" id="hs${String(i)}"><div><b>${x.icon ?? ""} ${x.name}</b><span>${sub(x)}</span></div></label>`).join(""))}
    <div class="btns"><button class="btn pri" id="sv" type="button">Add these</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const t = today(), n0 = habitsOf(reader()).length;
      const ops = opts.flatMap((x, i) => ($<HTMLInputElement>(s, `hs${i}`).checked ? [{ c: HABITS, r: { ...x, id: uid() + i, start: t, order: n0 + i } as Habit }] : []));
      if (!ops.length) return toast("Tick at least one.");
      closeModal(); hbWrite(ops); toast(`${ops.length} habit${ops.length === 1 ? "" : "s"} added`);
    };
  });
}

/* ---------- the evening nudge ---------- */
export function nudgeSheet(): void {
  const cur = nudgeTime(reader());
  openSheet("Reminders", html`<p class="note" style="margin-top:0">The evening nudge: one reminder on the phone, only when something is left for that day. It says how many, never which.</p>
    <label class="opt"><input type="checkbox" id="nuOn" ${cur ? "checked" : ""}><div><b>Remind me</b><span>if anything's left for the day</span></div></label>
    ${raw(field(["nutime", "At", "time", { value: cur || "21:00" }]))}
    <label class="opt"><input type="checkbox" id="nuHide" ${hidden(reader()) ? "checked" : ""}><div><b>Hide details</b><span>A habit's own reminder says only "A habit is waiting", not its name</span></div></label>
    ${raw(isNative() ? html`<div class="hblab">On your home screen, numbers only</div><div class="hbpick"><button type="button" class="btn" data-pin="today">Add "Habits today"</button><button type="button" class="btn" data-pin="streak">Add "Longest streak"</button></div>` : html`<p class="note">Reminders and home-screen widgets come on the Android app.</p>`)}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    s.querySelectorAll<HTMLElement>("[data-pin]").forEach((b) => { b.onclick = () => void pinWidget(b.dataset.pin!).catch(() => toast("Hold an empty spot on your home screen, then Widgets, Akhila Vrutta.")); });
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const hide = $<HTMLInputElement>(s, "nuHide").checked, on = $<HTMLInputElement>(s, "nuOn").checked, at = val("nutime");
      if (on && !/^\d\d:\d\d$/.test(at)) return toast("Pick a time.");
      closeModal(); hbWrite([{ c: PREFS, r: { id: "prefs", nudge: on ? at : "", ...(hide ? { hide: true } : {}) } }]);
      toast(on ? `Nudge at ${timeLabel(at)}` : "Nudge off");
    };
  });
}

/* ---------- one day ---------- */
/** A habit with times from Records: each its own tick (12 Dec 2026). */
export function amountSheet(h: Habit, d: Day): void {
    const draw = (s: HTMLElement): void => { s.querySelector("#slx")!.innerHTML = slotChips(h, slotsOn(reader(), h, d)); };
    openSheet(`${h.name} · ${dayLabel(d, today())}`, html`<div id="slx"></div><div class="btns"><button class="btn" id="cx" type="button">Done</button></div>`, (s) => {
      draw(s);
      $(s, "cx").onclick = closeModal;
      s.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-slot]"); if (b?.dataset.name) { toggleSlot(h, d, b.dataset.name); setTimeout(() => draw(s), 30); } });
    });
}

/** One day of a habit (approved screen 2, 24 Dec 2026): done, not done or a day off, with why and until when, for this habit
 *  or all of them, and a note. From a hold on the list, the calendar, or the habit's page. */
export function dayMenu(h: Habit, d: Day): void {
  if (h.slots?.length) return amountSheet(h, d);
  const r = reader(), t = today(), L = logsOf(r), was = logOn(r, h, d), off = !!was?.off, v = valueOn(L, h, d), st = streak(L, h, t);
  if (!active(h, d)) { toast(d < h.start ? `${h.name} starts on ${dayLabel(h.start, t)}.` : `${h.name} isn't going on then.`); return; }
  const amount = h.kind === "amount", steps = h.kind === "steps" ? h.steps ?? [] : null, onS = new Set(stepsOn(r, h, d)), tg = ruleOn(h, d).target ?? 1, avoid = h.kind === "avoid", coming = d > t;
  // for something to avoid, "done" in the records is a slip
  let as: DayPick["as"] = off ? "off" : v >= 1 ? "done" : "not", why = was?.off ?? WHY_OFF[0]!, until: "one" | "pick" = "one";
  const own = why && !WHY_OFF.includes(why) ? [why] : [], till = off ? offTill(L, h, d) : d;
  const names: [DayPick["as"], string][] = coming ? [["not", "As usual"], ["off", "Day off"]] : avoid ? [["not", "Kept away"], ["done", "Slipped"], ["off", "Day off"]] : steps ? [["done", "Steps"], ["off", "Day off"], ["not", "None"]] : amount ? [["done", "Count"], ["off", "Day off"], ["not", "None"]] : [["done", "Done"], ["off", "Day off"], ["not", "Not done"]];
  const chip = (a: string, x: string, l: string): string => html`<button type="button" class="btn" data-${raw(a)}="${x}">${l}</button>`;
  openSheet(`${h.name} · ${DN[dow(d)]!} ${dayLabel(d, t)}`, html`<p class="note" id="dNow" style="margin-top:0">Now: ${!off && isOff(L, h, d) ? "paused" : off ? `day off${till > d ? ` till ${dayLabel(till, t)}` : ""}` : coming ? "still to come" : steps ? `${v} of ${steps.length} steps` : amount ? `${v} of ${tg} ${h.unit ?? ""}` : names.find(([a]) => a === as)![1]}.${!avoid && st ? ` ${st} ${h.kind === "weekly" ? h.per ?? "week" : "day"}${st === 1 ? "" : "s"} in a row.` : ""}</p>
    <div class="hbpick" role="group" aria-label="This day" id="dAs">${raw(names.map(([a, l]) => chip("as", a, l)).join(""))}</div>
    <div id="dCount" hidden>${raw(field(["amt", `How many ${h.unit ?? ""} (target ${tg})`, "number", { value: v || "" }]))}</div>
    ${raw(steps ? html`<div id="dSteps" class="hbsteps" hidden>${raw(steps.map((x) => html`<div class="hbstp"><button type="button" class="hbsq ${onS.has(x.id) ? "on" : ""}" data-stp="${x.id}" aria-pressed="${String(onS.has(x.id))}" aria-label="${x.t}">${onS.has(x.id) ? "✓" : ""}</button><span>${x.t}</span></div>`).join(""))}</div>` : "")}
    <div id="dOffBox" hidden><div class="hblab">Why</div><div class="hbpick" role="group" aria-label="Why">${raw([...WHY_OFF, ...own].map((x) => chip("why", x, x)).join(""))}</div>
      <div class="hblab">Until</div><div class="hbpick" role="group" aria-label="Until">${raw(chip("until", "one", "Only this day"))}${raw(chip("until", "pick", "Till a date"))}</div>
      <div id="dTill" hidden>${raw(field(["offtill", "Last day off", "date", { value: till > d ? till : addDays(d, 1) }]))}</div>
      <label class="opt hbopt"><input type="checkbox" id="dAll"><div><b>All my habits</b><span>For a trip. Not the ones with times from Records.</span></div></label></div>
    <div id="dBack" hidden><label class="opt hbopt"><input type="checkbox" id="dEnd" checked><div><b>End the days off after this one too</b><span>They go on till ${dayLabel(till, t)}.</span></div></label>
      <label class="opt hbopt"><input type="checkbox" id="dEndAll"><div><b>For all my habits</b><span>Back early from a trip</span></div></label></div>
    ${raw(field(["dnote", "Note (only if you want)", "text", { value: was?.note ?? "", ph: "A few words about the day" }]))}
    ${raw(d === t && canPause(h, t) ? html`<button type="button" class="lnk" id="dPause">${pausedOn(h, t) ? "Paused: change or resume" : "Pause it for some days…"}</button>` : "")}
    <p class="note" id="dSay" hidden>A day off keeps your days in a row and isn't counted in the score. It isn't counted as done either.</p>
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    $<HTMLInputElement>(s, "f_dnote").maxLength = 200;
    if (till > d) until = "pick";
    const paint = (): void => {
      const mark = (a: string, on: string): void => s.querySelectorAll<HTMLButtonElement>(`[data-${a}]`).forEach((b) => { const x = b.dataset[a] === on; b.classList.toggle("on", x); b.setAttribute("aria-pressed", String(x)); });
      mark("as", as); mark("why", why); mark("until", until);
      $(s, "dCount").hidden = !(amount && as === "done"); if (steps) $(s, "dSteps").hidden = as !== "done"; $(s, "dOffBox").hidden = $(s, "dSay").hidden = as !== "off";
      $(s, "dTill").hidden = until !== "pick"; $(s, "dBack").hidden = !(off && as !== "off" && till > d);
    };
    s.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-as],[data-why],[data-until],[data-stp]"); if (!b) return;
      if (b.dataset.stp) { const x = b.dataset.stp; if (onS.has(x)) onS.delete(x); else onS.add(x); const on = onS.has(x); b.classList.toggle("on", on); b.textContent = on ? "✓" : ""; b.setAttribute("aria-pressed", String(on)); }
      if (b.dataset.as) as = b.dataset.as as DayPick["as"];
      if (b.dataset.why) why = b.dataset.why;
      if (b.dataset.until) until = b.dataset.until as typeof until;
      paint();
    });
    paint();
    s.querySelector<HTMLElement>("#dPause")?.addEventListener("click", () => { closeModal(); pauseSheet(h); });
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const last = until === "pick" ? val("offtill") : d;
      if (as === "off" && (!/^\d{4}-\d\d-\d\d$/.test(last) || last < d)) return toast(`Pick a day from ${dayLabel(d, t)} on.`);
      if (as === "off" && last > addDays(d, OFF_MAX)) return toast(`Up to ${OFF_MAX} days at a time. For longer, use Pause.`);
      let n = 1;
      if (amount && as === "done") { n = whole(val("amt")); if (n < 0) return toast("A number from 0 up."); if (!n) as = "not"; }
      if (steps && as === "done" && !onS.size) as = "not";
      const p: DayPick = { as, v: n, note: val("dnote"), ...(steps && as === "done" ? { s: steps.map((x) => x.id).filter((x) => onS.has(x)) } : {}), ...(as === "off" ? { why, until: last, all: $<HTMLInputElement>(s, "dAll").checked } : off && till > d && $<HTMLInputElement>(s, "dEnd").checked ? { endAfter: true, all: $<HTMLInputElement>(s, "dEndAll").checked } : {}) };
      const ops = dayOps(reader(), h, d, p);
      closeModal(); hbWrite(ops);
      if (as === "off") toast(last > d ? `Off till ${dayLabel(last, t)}` : "Day off");
    };
  });
}

/* ---------- a set number of days, done ---------- */
/** Its days are done, or its last day has passed: what next (approved screen 10, 26 Dec 2026). */
export function goalDoneSheet(h: Habit): void {
  const t = today(), L = logsOf(reader()), n = h.goal ?? 0, last = h.goal ? goalReached(L, h, t) ?? t : h.ends ?? t, y = tally(L, h, h.start, last, addDays(last, 1));
  openSheet(h.goal ? `🎉 ${n} days` : h.name, html`<p>${h.goal ? html`You've done <b>${h.name}</b> for ${String(n)} days.` : html`Its last day was ${dayLabel(last, t)}.${y.due ? ` Done ${y.done} of ${y.due}.` : ""}`}</p><p class="note">Its history stays either way. If you go on, the days so far count towards your days in a row.</p>
    <div class="btns"><button class="btn pri" id="goOn" type="button">${h.goal ? "Carry on daily" : "Carry on"}</button><button class="btn" id="goMore" type="button">10 more days</button><button class="btn" id="goEnd" type="button">Finish</button></div>`, (s) => {
    const save = (r: Habit, say: string): void => { closeModal(); hbWrite([{ c: HABITS, r }]); toast(say); };
    $(s, "goOn").onclick = () => { const o: Habit = { ...h }; delete o.goal; delete o.ends; delete o.completed; save(goOn(o, last, t), `${h.name} carries on${h.goal ? " every day" : ""}`); };
    $(s, "goMore").onclick = () => { const o: Habit = { ...h, ...(h.goal ? { goal: n + 10 } : { ends: addDays(t, 9) }) }; delete o.completed; save(goOn(o, last, t), h.goal ? `Now ${n + 10} days` : `Till ${dayLabel(addDays(t, 9), t)}`); };
    $(s, "goEnd").onclick = () => save({ ...h, completed: h.goal ? t : last }, "Finished. Well done!");
  });
}
