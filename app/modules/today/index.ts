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
import { formatINR } from "../../core/money.ts";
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
import { ICON as HABIT_ICON } from "../habits/index.ts";
import { dayLabel as habitDay, doneOn, HABITS, habitsOf, lateFrom, logsOf, onList, ruleOn, slotsOn, stepsOn, streak, valueOn, type Habit } from "../habits/data.ts";
import { later, tickTodo, todoOf, todosOf, type Todo } from "../habits/todos.ts";
import { fixHabits, hookTap, setValue, slotChips, toggleSlot } from "../habits/index.ts";
import { famItems } from "../calendar/index.ts";
import { sunOn } from "../../core/look.ts";
import { sunHome } from "./sun.ts";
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
  slots?: { habit: Habit; on: string[] }; done?: boolean;
  late?: boolean;
}

const ICON: Record<Area, string> = {
  Money: "M3 6h18v14H3zM3 10h18M16 15h2",
  Health: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  Habit: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM8.5 12.5l2.5 2.5 4.5-5",
  Home: "M4 11l8-7 8 7v9H4zM10 20v-5h4v5",
  Papers: "M7 3h7l4 4v14H7zM14 3v4h4",
  Records: "M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7",
  Family: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4M12 13.5l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3z",
};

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
    if (h.slots?.length) { const sl = slotsOn(r, h, t); out.push({ key: `b:${h.id}`, area: "Habit", date: t, title: h.name, sub: `${sl.length} of ${h.slots.length} today${s > 1 ? ` · ${s} days in a row` : ""}`, href: `#/habits/${encodeURIComponent(h.id)}`, slots: { habit: h, on: sl }, done: sl.length >= h.slots.length }); }
    else if (h.kind === "steps") out.push({ key: `b:${h.id}`, area: "Habit", date: t, title: h.name, sub: `${stepsOn(r, h, t).length} of ${h.steps?.length ?? 0} steps`, href: "#/habits", done: on });
    else if (h.kind === "amount") out.push({ key: `b:${h.id}`, area: "Habit", date: t, title: h.name, sub: `${valueOn(L, h, t)} of ${ruleOn(h, t).target ?? 0} ${h.unit ?? ""}${s > 1 ? ` · ${s} days in a row` : ""}`, href: `#/habits/${encodeURIComponent(h.id)}` });
    else out.push({ key: `b:${h.id}`, area: "Habit", date: t, title: h.name, sub: lateFrom(L, h, t) ? `Was due ${habitDay(lateFrom(L, h, t)!, t)}` : s > 1 ? `${s} days in a row` : h.goal ? `${h.goal}-day practice` : "Habit", href: `#/habits/${encodeURIComponent(h.id)}`, tick: { kind: "habit", id: h.id, on } });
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

/** Money is set up (its + only makes sense then). */
const moneyReady = (): boolean => { try { return !!moneyNow().live("accounts").length; } catch { return false; } };
const row = (x: Item): string => {
  const right = x.tick
    ? html`<button type="button" class="tdtick ${x.tick.on ? "on" : ""}" data-tk="${x.tick.kind}" data-id="${x.tick.id}" data-time="${x.tick.time ?? ""}" aria-pressed="${String(x.tick.on)}" aria-label="${x.tick.on ? "Done" : "Mark done"}: ${x.title}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg></button>`
    : x.amount != null ? html`<span class="tdamt">${formatINR(x.amount)}</span>` : "";
  if (x.slots) return html`<div class="tdrow tdslots"><a class="tdmain" href="${x.href}"><span class="tdic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[x.area]}"/></svg></span><span class="tdt"><b>${x.title}</b><span>${x.sub}</span></span></a>${raw(slotChips(x.slots.habit, x.slots.on, "hbslot sm", x.date))}</div>`;
  return html`<div class="tdrow"><a class="tdmain" href="${x.href}"><span class="tdic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[x.area]}"/></svg></span><span class="tdt"><b>${x.title}</b><span class="${x.late ? "late" : ""}">${x.sub}</span></span></a>${raw(right)}</div>`;
};

const DAYTILE = (d: Day, t: Day): string => html`<span class="dbday"><small>${d === t ? "Today" : WD[parse(d).getDay()]!}</small><b>${String(+d.slice(8, 10))}</b><small>${MN[+d.slice(5, 7) - 1]!}</small></span>`;
const inDays = (d: Day, t: Day): string => { const n = Math.round((+parse(d) - +parse(t)) / 864e5); return n === 1 ? "tomorrow" : `in ${n} days`; };
const nextRow = (x: Item, t: Day): string => html`<a class="dbnext" href="${x.href}">${raw(DAYTILE(x.date, t))}<span class="tdt"><b>${x.title}</b><span>${x.area === "Family" ? "Family" : x.area === "Papers" ? "Documents" : x.area === "Home" ? "Household" : x.area} · ${inDays(x.date, t)}</span></span>${raw(x.amount != null ? html`<span class="tdamt">${formatINR(x.amount)}</span>` : "")}</a>`;

/** Money on the Dashboard (approved mockup, 17 Dec 2026): the balance and month-end, then what to do (Pay by Tuesday's
    moves, the Park, bills to confirm), each amount with its "why" on a tap. */
const whyOpen = new Set<string>();
function moneyCard(): { html: string; keys: Set<string> } {
  const none = { html: "", keys: new Set<string>() };
  let m: ReturnType<typeof moneySummary> = null, dm: ReturnType<typeof dashMoney> = null;
  try { const d = moneyNow(); m = moneySummary(d); dm = dashMoney(d); } catch { return none; }
  if (!m || !dm) return none;
  const tue = `${String(+m.tue.slice(8, 10))} ${MN[+m.tue.slice(5, 7) - 1]!}`;
  const amt = (key: string, a: number, label: string): string => html`<button type="button" class="dbamt" data-why="${key}" aria-expanded="${String(whyOpen.has(key))}" aria-label="${label}: why">${formatINR(a)}</button>`;
  const why = (key: string, text: string): string => (whyOpen.has(key) ? html`<p class="dbwhy">${raw(text)}</p>` : "");
  const hero = html`<section class="dbmoney"><a class="dbh" href="#/money/home"><span>${m.name} today</span><span>Open ›</span></a>
    <b class="dbbig">${formatINR(m.cb)}</b>
    <div class="dbm2 dbline"><span>${m.end < -5000 ? "Short at month end" : "At month end"}</span>${raw(amt("end", m.end, "Month-end"))}</div>
    ${raw(whyOpen.has("end") ? html`<p class="dbwhy on">${raw(dm.endWhy)}</p>` : "")}
    <div class="dbm2"><span>Spent this month</span><b>${formatINR(m.spent)}</b></div></section>`;
  const td = moneyNow().today, due = (d: Day): string => (d < td ? `was due ${short(d)}` : d === td ? "due today" : `due ${short(d)}`);
  // each bill once, with its Pay button (approved mockup, 23 Dec 2026; it was one total here, and each bill in Today too)
  const PAY = 4, payRows = dm.pay.slice(0, PAY).map((o) => html`<div class="dbrow"><div class="dbt"><b>${o.name}</b><span class="${o.date < td ? "late" : ""}">${formatINR(o.amount)} · ${due(o.date)}</span></div><button type="button" class="btn sm pri" data-ptpay="${o.key}">Pay</button></div>`).join("")
    + (dm.pay.length > PAY ? html`<a class="dbmore" href="#/money/home">${String(dm.pay.length - PAY)} more · ${formatINR(dm.pay.slice(PAY).reduce((x, o) => x + o.amount, 0))} ›</a>` : "");
  const moves = dm.moves.map((v, i) => html`<div class="dbrow"><div class="dbt"><b>${v.from} → ${v.to}</b><span>by Tue ${tue}</span></div>${raw(amt(`mv${String(i)}`, v.amt, `${v.from} to ${v.to}`))}<button type="button" class="btn sm pri" ${raw(v.act)}>Move</button></div>${raw(why(`mv${String(i)}`, v.why))}`).join("");
  const payCard = dm.pay.length || dm.moves.length ? html`<section class="tdcard dbmc"><div class="dbh2"><h2>${dm.isTue ? "Pay today" : "Pay by Tuesday"}</h2><a href="#/money/home">${dm.isTue ? "Money" : tue} ›</a></div>
    ${raw(payRows)}
    ${raw(moves)}</section>` : "";
  const pk = dm.park, park = pk ? html`<section class="tdcard dbmc"><div class="dbrow"><div class="dbt"><b>Park in ${pk.to}</b><span>${pk.till ? `back by Tue ${String(+pk.till.slice(8, 10))} ${MN[+pk.till.slice(5, 7) - 1]!}` : ""}${pk.earns > 5000 ? ` · earns about ${formatINR(pk.earns)}` : ""}</span></div>${raw(amt("park", pk.amt, "Park"))}<button type="button" class="btn sm" data-samove="1">Park</button></div>${raw(why("park", pk.why))}</section>` : "";
  const conf = dm.confirm.length ? html`<section class="tdcard dbmc"><div class="dbh2"><h2>To confirm · ${String(dm.confirm.length)}</h2></div>${raw(dm.confirm.slice(0, 3).map((c) => html`<div class="dbrow"><div class="dbt"><b>${c.t}</b><span class="late">${formatINR(c.a)} · ${c.s}</span></div><span class="dbacts">${raw(c.act)}</span></div>`).join(""))}${raw(dm.confirm.length > 3 ? html`<a class="dbmore" href="#/money/home">${String(dm.confirm.length - 3)} more ›</a>` : "")}</section>` : "";
  // the bills these cards show, so Home doesn't list them again
  return { html: hero + payCard + park + conf, keys: new Set([...dm.pay, ...dm.confirm].filter((x) => x.key).map((x) => `m:${x.key}`)) };
}
/** What's open on the to-do list, soonest first. */
function todoList(): Todo[] {
  const t = dayOf(new Date());
  return todosOf(reader()).filter((i) => !i.doneOn && !(i.rep && (later(i, t) || i.last === t)))   // a repeating one waits for its day
    .sort((a, b) => Number(!!b.imp) - Number(!!a.imp) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || String(a.added ?? "").localeCompare(String(b.added ?? "")));
}
function todoCard(t: Day): string {
  const list = todoList();
  const rows = list.slice(0, 4).map((i) => html`<div class="dbtodo"><button type="button" class="dbbox" data-todo="${i.id}" aria-label="Done: ${i.text ?? ""}"></button><span>${i.text ?? ""}${raw(i.due ? html` <small class="${i.due < t ? "late" : ""}">${i.due < t ? "was due " : ""}${short(i.due)}</small>` : "")}</span></div>`).join("");
  return html`<section class="tdcard"><div class="dbh2"><h2>To do${list.length ? ` · ${list.length}` : ""}</h2><a href="#/household/lists">Lists ›</a></div>
    ${raw(rows || html`<p class="tdnone">Nothing on your to-do list. Add things in Household › Lists.</p>`)}${raw(list.length > 4 ? html`<a class="dbmore" href="#/household/lists">${String(list.length - 4)} more ›</a>` : "")}</section>`;
}

let showAll = false;
/** Good morning, afternoon or evening. */
const greeting = (hr = new Date().getHours()): string => (hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening");
const longDate = (d = new Date()): string => d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
/** The new look's Home (redesign, Part 1): the same lists and figures, drawn by sun.ts. Anything wrong there, and today's
    Home shows instead. */
function drawSun(root: HTMLElement, t: Day, keys: Set<string>): boolean {
  try {
    const all = itemsNow(t).filter((x) => !keys.has(x.key));
    let money: Parameters<typeof sunHome>[0]["money"] = null;
    try { const d = moneyNow(), m = moneySummary(d), dm = dashMoney(d); if (m && dm) money = { m, dm, today: d.today }; } catch { /* money not set up yet */ }
    root.innerHTML = sunHome({ t, money, today: all.filter((x) => x.date === t && x.area !== "Habit"), habits: all.filter((x) => x.date === t && x.area === "Habit"), next: all.filter((x) => x.date > t),
      showAll, why: whyOpen, todos: todoList(), short, inDays, weekday: (d) => WD[parse(d).getDay()]!, slots: (x) => slotChips(x.slots!.habit, x.slots!.on, "hbslot sm", x.date) });
    return true;
  } catch (e) { console.error("new look: Home", e); return false; }
}
function draw(root: HTMLElement): void {
  const now = new Date(), t = dayOf(now), hr = now.getHours();
  const greet = greeting(hr);
  const date = longDate(now);
  if (!ctx.store) { root.innerHTML = html`<div class="tdy"><p class="tddate">${date}</p><p class="tdh">${greet}</p></div>`; return; }
  const mon = moneyCard();
  if (sunOn() && drawSun(root, t, mon.keys)) return;
  const all = itemsNow(t).filter((x) => !mon.keys.has(x.key)), today = all.filter((x) => x.date === t && x.area !== "Habit"), habits = all.filter((x) => x.date === t && x.area === "Habit");
  const next = all.filter((x) => x.date > t), nx = showAll ? next : next.slice(0, 3);
  const left = today.filter((x) => !x.tick?.on).length, hDone = habits.filter((x) => x.tick?.on || x.done).length;
  root.innerHTML = html`<div class="tdy">
    <p class="tdh">${greet}</p>
    <p class="tddate">${date}</p>
    ${raw(mon.html)}
    ${raw(today.length || !mon.html ? html`<section class="tdcard" aria-labelledby="tdT"><h2 id="tdT">${mon.html ? "Also today" : "Today"}${left ? ` · ${left} to do` : ""}</h2>
      ${raw(today.length ? today.map(row).join("") : html`<p class="tdnone">Nothing due today.</p>`)}</section>` : "")}
    ${raw(habits.length ? html`<section class="tdcard" aria-labelledby="tdH"><div class="dbh2"><h2 id="tdH">Habits · ${String(hDone)} of ${String(habits.length)} today</h2><a href="#/habits">All ›</a></div>${raw(habits.map(row).join(""))}</section>` : "")}
    ${raw(todoCard(t))}
    <section class="tdcard" aria-labelledby="tdW"><h2 id="tdW">Next up</h2>
      ${raw(next.length ? nx.map((x) => nextRow(x, t)).join("") : html`<p class="tdnone">Nothing in the next two months.</p>`)}</section>
    ${raw(next.length > 3 ? html`<button type="button" class="tdmore" id="tdAll">${showAll ? "Show fewer" : `See all ${next.length} coming up`}</button>` : "")}
  </div>${raw(moneyReady() ? html`<button class="fab" id="tdAdd" type="button" aria-label="Add transaction"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>` : "")}`;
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
  title: () => (sunOn() ? greeting() : "Home"),
  note: () => (sunOn() ? longDate() : ""),
  render(root) {
    if (ctx.store) { ensureLayer(); startMoney(); fixHabits(); }
    if (rootEl !== root) { rootEl = root; root.addEventListener("click", onTap); }
    draw(root);
  },
};
