/**
 * The Dashboard (was Today; approved design, 27 Nov 2026): what's due today, Money at a glance, today's habits,
 * your to-do list, and what's next, with its day. What's due comes from every section. Bills and EMIs
 * (Money), medicines and check-ups (Health), habits to tick (Habits), home jobs, warranties and vehicle
 * renewals (Home), papers expiring (Documents). Medicines and daily habits are ticked right here.
 */
import type { Module } from "../types.ts";
import { html, raw } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import type { Rec } from "../../core/store.ts";
import { addTxn, moneyNow, startMoney } from "../money/index.ts";
import { dashMoney, moneySummary } from "../money/views/home.ts";
import { appAct } from "../money/ui/actions.ts";
import { ensureLayer } from "../../core/ui.ts";
import { obligations } from "../money/calc/reserve.ts";
import { dueRows } from "../household/data.ts";
import { vehicleDue } from "../household/vehicles.ts";
import { attention } from "../documents/data.ts";
import { ownerHash } from "../documents/index.ts";
import { checkupsOf, dueOn as medDue, medsOf, people, taken, timeLabel, type Med } from "../health/data.ts";
import { takeMed } from "../health/index.ts";
import { upcoming as recUpcoming } from "../records/data.ts";
import { dayLabel as habitDay, doneOn, HABITS, habitsOf, lateFrom, logsOf, onList, ruleOn, slotsOn, stepsOn, streak, valueOn, type Habit } from "../habits/data.ts";
import { later, tickTodo, todoOf, todosOf, type Todo } from "../habits/todos.ts";
import { fixHabits, hookTap, setValue, slotChips, toggleSlot } from "../habits/index.ts";
import { famItems } from "../calendar/index.ts";

import { sunHome, type HomeView } from "./sun.ts";
import { isNew } from "../../core/look.ts";
import { newToday } from "../../orbit/today.ts";
import { restHero } from "../../orbit/rest.ts";
import "../../core/features.ts";   // __HEALTH__: is the Health area in this copy of the app (features.ts)

type Day = string;
interface Reader { all<T extends Rec = Rec>(c: string): T[]; get<T extends Rec = Rec>(c: string, id: string): T | undefined }
const reader = (): Reader => ({ all: (c) => ctx.store?.all(c) ?? [], get: (c, id) => ctx.store?.get(c, id) });
const pad = (n: number): string => String(n).padStart(2, "0");
const dayOf = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (d: Day): Date => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const addDays = (d: Day, n: number): Day => { const x = parse(d); x.setDate(x.getDate() + n); return dayOf(x); };
const MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const short = (d: Day): string => `${+d.slice(8, 10)} ${MN[+d.slice(5, 7) - 1]}`;

export type Area = "Money" | "Health" | "Habit" | "Home" | "Papers" | "Family" | "Records";
export interface Item {
  key: string; area: Area; date: Day; time?: string; title: string; sub: string; amount?: number; href: string;
  /** ticked right here */
  tick?: { kind: "habit" | "med"; id: string; time?: string; on: boolean };
  /** a habit with times (a Records routine item): each ticked here (12 Dec 2026); done when all are */
  slots?: { habit: Habit; on: string[] }; done?: boolean; /** a habit's days in a row */ run?: number;
  late?: boolean;
}


/** Everything due from today to 7 days ahead (and anything overdue), from every section. */
export function items(r: Reader, t: Day, days = 7): Item[] {
  const end = addDays(t, days), out: Item[] = [];
  const when = (d: Day): string => (d < t ? `was due ${short(d)}` : d === t ? "today" : d === addDays(t, 1) ? "tomorrow" : `${WD[parse(d).getDay()]} ${short(d)}`);
  // Money: bills, EMIs, card bills and transfers still to pay
  try {
    for (const o of obligations(moneyNow(), days + 1)) {
      if (o.type === "income" || o.type === "investment" || o.budget || o.anyDay || o.date > end) continue;
      out.push({ key: `m:${o.key}`, area: "Money", date: o.date < t ? t : o.date, late: o.date < t, title: o.name, sub: `Money · ${o.auto ? "auto-debit · " : ""}${when(o.date)}`, amount: o.amount, href: "#/money/home" });
    }
  } catch { /* money not set up yet */ }
  // Health: today's medicines (ticked here), check-ups
  if (__HEALTH__) {
  const ps = people(r), nameOf = (id: string): string => ps.find((p) => p.id === id)?.name ?? "";
  for (const p of ps) {
    for (const m of medsOf(r, p.id, t)) if (medDue(m, t)) for (const tm of m.times) {
      out.push({ key: `h:${m.id}:${tm}`, area: "Health", date: t, time: tm, title: m.name, sub: `${timeLabel(tm)}${ps.length > 1 ? ` · ${p.name}` : ""}${m.dose ? ` · ${m.dose}` : ""}`, href: "#/health", tick: { kind: "med", id: m.id, time: tm, on: taken(r, m as Med, t, tm) } });
    }
    for (const c of checkupsOf(r, p.id)) if (c.due <= end) out.push({ key: `c:${c.id}`, area: "Health", date: c.due < t ? t : c.due, late: c.due < t, title: c.name, sub: `Check-up${ps.length > 1 ? ` · ${nameOf(c.person)}` : ""} · ${when(c.due)}`, href: "#/health" });
  }
  }
  // Habits: today's, ticked here (amounts open the habit)
  const L = logsOf(r);
  for (const h of habitsOf(r) as Habit[]) {
    if (!onList(L, h, t) || h.kind === "weekly" || h.kind === "avoid") continue;
    const s = streak(L, h, t), on = doneOn(L, h, t);
    if (h.slots?.length) { const sl = slotsOn(r, h, t); out.push({ key: `b:${h.id}`, area: "Habit", date: t, run: s, title: h.name, sub: `${sl.length} of ${h.slots.length} today${s > 1 ? ` · ${s} days in a row` : ""}`, href: `#/habits/${encodeURIComponent(h.id)}`, slots: { habit: h, on: sl }, done: sl.length >= h.slots.length }); }
    else if (h.kind === "steps") out.push({ key: `b:${h.id}`, area: "Habit", date: t, run: s, title: h.name, sub: `${stepsOn(r, h, t).length} of ${h.steps?.length ?? 0} steps`, href: "#/habits", done: on });
    else if (h.kind === "amount") out.push({ key: `b:${h.id}`, area: "Habit", date: t, run: s, title: h.name, sub: `${valueOn(L, h, t)} of ${ruleOn(h, t).target ?? 0} ${h.unit ?? ""}${s > 1 ? ` · ${s} days in a row` : ""}`, href: `#/habits/${encodeURIComponent(h.id)}` });
    else out.push({ key: `b:${h.id}`, area: "Habit", date: t, run: s, title: h.name, sub: lateFrom(L, h, t) ? `Was due ${habitDay(lateFrom(L, h, t)!, t)}` : s > 1 ? `${s} days in a row` : h.goal ? `${h.goal}-day practice` : "Habit", href: `#/habits/${encodeURIComponent(h.id)}`, tick: { kind: "habit", id: h.id, on } });
  }
  // Home: jobs, warranties, to-dos, vehicle renewals and service
  for (const x of dueRows(r, t)) if (x.date <= end) out.push({ key: `j:${x.kind}:${x.id}`, area: "Home", date: x.date < t ? t : x.date, late: x.date < t, title: x.title, sub: `Household · ${when(x.date)}`, href: "#/household/due" });
  for (const x of vehicleDue(r, t)) if (x.date <= end) out.push({ key: `v:${x.id}:${x.key}`, area: "Home", date: x.date < t ? t : x.date, late: x.date < t, title: x.title, sub: `${x.sub} · ${when(x.date)}`, href: "#/household/veh" });
  // Family days: birthdays, anniversaries, shraddha, on their date and their tithi
  for (const o of famItems(t, days)) out.push({ key: `f:${o.id}:${o.by}:${o.date}`, area: "Family", date: o.date, title: o.title, sub: `${o.sub}${o.date === t ? "" : ` · ${when(o.date)}`}`, href: "#/calendar" });
  // Records: next steps and things running low (11 Dec 2026)
  for (const u of recUpcoming(r, t, undefined, days)) out.push({ key: u.key, area: "Records", date: u.date < t ? t : u.date, late: u.late, title: u.title, sub: `${u.sub} · ${when(u.date)}`, href: u.href });
  // Papers: expiring or expired
  for (const a of attention(r, t)) if (a.date <= end) out.push({ key: `d:${a.docId ?? a.title}`, area: "Papers", date: a.date < t ? t : a.date, late: a.date < t, title: a.title, sub: `${a.sub}`, href: ownerHash(a.owner) });
  return out.sort((a, b) => a.date.localeCompare(b.date) || Number(!!b.late) - Number(!!a.late) || (a.time ?? "99").localeCompare(b.time ?? "99") || a.title.localeCompare(b.title));
}

/** Today's list, worked out once per change (the side menu's count and the page share it; review #11). */
let memo: { key: string; list: Item[] } | null = null;
/** What's due from today to 60 days ahead (the Dashboard's Next up looks that far; the count only at today). */
function itemsNow(t: Day): Item[] {
  const rv = (ctx.store as { rev?: number } | null)?.rev;
  if (rv === undefined) return items(reader(), t, 60);   // a store without a change counter (test stand-ins)
  const key = `${rv}|${t}`;
  if (memo?.key !== key) memo = { key, list: items(reader(), t, 60) };
  return memo.list;
}
/** How many things today still need you (for the side menu). */
export function todayCount(): number {
  if (!ctx.store) return 0;
  const t = dayOf(new Date());
  return itemsNow(t).filter((x) => x.date === t && !x.tick?.on && !x.done).length;
}


const inDays = (d: Day, t: Day): string => { const n = Math.round((+parse(d) - +parse(t)) / 864e5); return n === 1 ? "tomorrow" : `in ${n} days`; };

/** Whose "why" is open on Home's amounts. */
const whyOpen = new Set<string>();
/** The bills Home's money cards show, so the list doesn't show them again. */
function moneyKeys(): Set<string> {
  try { const d = moneyNow(), m = moneySummary(d), dm = dashMoney(d); return new Set(m && dm ? [...dm.pay, ...dm.confirm].filter((x) => x.key).map((x) => `m:${x.key}`) : []); } catch { return new Set(); }
}
/** What's open on the to-do list, soonest first. */
function todoList(): Todo[] {
  const t = dayOf(new Date());
  return todosOf(reader()).filter((i) => !i.doneOn && !(i.rep && (later(i, t) || i.last === t)))   // a repeating one waits for its day
    .sort((a, b) => Number(!!b.imp) - Number(!!a.imp) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || String(a.added ?? "").localeCompare(String(b.added ?? "")));
}

let showAll = false;
/** Good morning, afternoon or evening. */
const greeting = (hr = new Date().getHours()): string => (hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening");
const longDate = (d = new Date()): string => d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
/** Home's lists and figures, handed to sun.ts to draw. False if the drawing failed (it's in the error log). */
function drawSun(root: HTMLElement, t: Day, keys: Set<string>): boolean {
  try {
    const all = itemsNow(t).filter((x) => !keys.has(x.key));
    let money: Parameters<typeof sunHome>[0]["money"] = null;
    try { const d = moneyNow(), m = moneySummary(d), dm = dashMoney(d); if (m && dm) money = { m, dm, today: d.today }; } catch { /* money not set up yet */ }
    const view: HomeView = { t, money, today: all.filter((x) => x.date === t && x.area !== "Habit"), habits: all.filter((x) => x.date === t && x.area === "Habit"), next: all.filter((x) => x.date > t),
      showAll, why: whyOpen, todos: todoList(), short, inDays, weekday: (d) => WD[parse(d).getDay()]!, slots: (x) => slotChips(x.slots!.habit, x.slots!.on, "hbslot sm", x.date) };
    if (isNew()) { const again = !!root.querySelector(".s-home2"); root.innerHTML = newToday(view, again); restHero(root); } else root.innerHTML = sunHome(view);
    return true;
  } catch (e) { console.error("Home", e); void import("../../core/errlog.ts").then((m) => m.report?.(e)).catch(() => {}); return false; }
}
function draw(root: HTMLElement): void {
  const now = new Date(), t = dayOf(now), hr = now.getHours();
  const greet = greeting(hr);
  const date = longDate(now);
  if (!ctx.store) { root.innerHTML = html`<div class="tdy"><p class="tddate">${date}</p><p class="tdh">${greet}</p></div>`; return; }
  if (drawSun(root, t, moneyKeys())) return;
  root.innerHTML = html`<div class="tdy"><section class="tdcard"><h2>Home couldn't be drawn</h2><p class="tdnone">Nothing is lost. Money, Habits and your other sections still open from the bar.</p></section></div>`;
}

let rootEl: HTMLElement | null = null;
function onTap(e: Event): void {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-tk],[data-slot],[data-todo],#tdAll,#tdAdd,[data-why],.dbmc [data-ptmove],.dbmc [data-ptpay],.dbmc [data-samove],.dbmc [data-pay],.dbmc [data-miss]");
  if (!el || !rootEl?.contains(el) || document.body.dataset.mod !== "today") return;
  if (el.dataset.why) { const k = el.dataset.why; if (whyOpen.has(k)) whyOpen.delete(k); else whyOpen.add(k); draw(rootEl); return; }
  if (el.closest(".dbmc")) { try { appAct(el, moneyNow()); } catch { location.hash = "#/money/home"; } return; }
  if (el.id === "tdAll") { showAll = !showAll; draw(rootEl); return; }
  if (el.id === "tdAdd") { addTxn(); return; }
  if (el.dataset.todo) { const i = todoOf(reader(), el.dataset.todo); if (i) ctx.store?.writeMany([{ c: "hhItems", id: i.id, r: { ...tickTodo(i, dayOf(new Date())), updatedAt: Date.now() } }]); return; }
  const t = dayOf(new Date());
  if (__HEALTH__ && el.dataset.tk === "med") takeMed(el.dataset.id!, el.dataset.time!);
  if (el.dataset.slot) { const h = reader().get<Habit>(HABITS, el.dataset.slot); if (h && el.dataset.name) toggleSlot(h, t, el.dataset.name); return; }
  if (el.dataset.tk === "habit") { const h = reader().get<Habit>(HABITS, el.dataset.id!); if (h && !hookTap(h, t)) setValue(h, t, el.getAttribute("aria-pressed") === "true" ? 0 : 1); }
}

const DASH = "M4 13h7V4H4zM13 20h7v-9h-7zM4 20h7v-5H4zM13 9h7V4h-7z";
export const today: Module = {
  id: "today",
  label: "Home",
  icon: DASH,
  title: () => greeting(),
  note: () => longDate(),
  render(root) {
    if (ctx.store) { ensureLayer(); startMoney(); fixHabits(); }
    if (rootEl !== root) { rootEl = root; root.addEventListener("click", onTap); }
    draw(root);
  },
};
