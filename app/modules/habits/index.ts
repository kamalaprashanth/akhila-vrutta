/**
 * Habits: what you do every day (or some days, or a few times a week), amounts towards a daily target,
 * things to avoid, and practices for a set number of days. Today's list with a week strip and the week's
 * score; each habit's page with streaks and a 6-month calendar. One evening nudge on the phone.
 */
import { petals } from "../../sun/parts.ts";
import { sunOn } from "../../core/look.ts";
import { guess, ownButton, ownTile, tintOf, type OwnLook } from "../../sun/own.ts";
import type { Module } from "../types.ts";
import { html, raw } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import type { Rec } from "../../core/store.ts";
import { isNative } from "../../core/native.ts";
import { setReminderSource, scheduleReminders } from "../../core/reminders.ts";
import { ensureLayer, toast } from "../../core/ui.ts";
import {
  active, addDays, best, cellOn, dayLabel, dayOf, dayShare, daysLabel, DN, doneOn, dow, goalState, habitNotes, habitsOf, heat, isOff, last30, lateFrom, logOn, logsOf, monthName, notesOf,
  nudgeTime, offTill, onList, periodAsk, ruleOn, slotsOn, streak, todayCount, valueOn, valueOp, weekCount, weekScore, weekStart, HABITS, type Day, type Habit, type Logs, type Reader,
} from "./data.ts";
import { habitFixes } from "../records/data.ts";
import { amountSheet, dayMenu, goalDoneSheet, habitForm, nudgeSheet, starterSheet } from "./forms.ts";

export const ICON = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.8 2.8L16.5 9";

export const reader = (): Reader => ({ all: (c) => ctx.store?.all(c) ?? [], get: (c, id) => ctx.store?.get(c, id) });
export const today = (): Day => dayOf(new Date());

/** The day being ticked (this week or last week), kept while the app is open. */
let viewDay: Day = today();
/** The month shown big on a habit's page ("YYYY-MM"; empty: this month). */
let calMonth = "", notesAll = false;

/** Saves habit records and redraws. null moves a record to the trash. */
export function hbWrite(ops: { c: string; r: Rec | null; id?: string }[]): void {
  if (!ctx.store || !ops.length) return;
  ctx.store.writeMany(ops.map((o) => ({ c: o.c, id: o.id ?? o.r!.id, r: o.r ? { ...o.r, updatedAt: Date.now() } : null })));
  redraw();
  scheduleReminders();
}
/** A day's value for a habit: 0 removes it. */
export function setValue(h: Habit, d: Day, v: number): void {
  if (!active(h, d)) { toast(d < h.start ? `${h.name} starts on ${dayLabel(h.start, today())}.` : `${h.name} isn't going on then.`); return; }
  if (d > today()) return;
  hbWrite([valueOp(reader(), h, d, v)]);
}

/** A habit that belongs to a Records item or check can open its own note sheet when tapped, and show what was noted
 *  on its pills ("12 u", "142"); set by Records (22 Dec 2026). */
let tapHook: ((h: Habit, d: Day, slot?: string) => boolean) | null = null, noteHook: ((h: Habit, d: Day, slot: string) => string) | null = null;
export const setHabitHooks = (tap: typeof tapHook, note: typeof noteHook): void => { tapHook = tap; noteHook = note; };
export const hookTap = (h: Habit, d: Day, slot?: string): boolean => d <= today() && active(h, d) && !!tapHook?.(h, d, slot);
/** Ticks or unticks one of a habit's times (12 Dec 2026). */
export function toggleSlot(h: Habit, d: Day, slot: string): void {
  if (hookTap(h, d, slot)) return;
  if (!active(h, d)) { toast(d < h.start ? `${h.name} starts on ${dayLabel(h.start, today())}.` : `${h.name} isn't going on then.`); return; }
  if (d > today() || !h.slots?.includes(slot)) return;
  const cur = slotsOn(reader(), h, d), s = cur.includes(slot) ? cur.filter((x) => x !== slot) : h.slots.filter((x) => x === slot || cur.includes(x));
  hbWrite([valueOp(reader(), h, d, s.length, s)]);
}
/** The times as chips: ticked ones filled. */
export const slotChips = (h: Habit, on: string[], cls = "hbslot", d?: Day): string => html`<div class="hbslots">${raw(h.slots!.map((x) => { const nt = d && noteHook ? noteHook(h, d, x) : ""; return html`<button type="button" class="${cls} ${on.includes(x) ? "on" : ""}" data-slot="${h.id}" data-name="${x}" aria-pressed="${String(on.includes(x))}" aria-label="${x}: ${h.name}${nt ? `, ${nt}` : ""}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${on.includes(x) ? "M5 12l5 5 9-10" : "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z"}"/></svg>${x}${nt ? ` · ${nt}` : ""}</button>`; }).join(""))}</div>`;

let rootEl: HTMLElement | null = null;
const redraw = (): void => { if (rootEl && document.body.dataset.mod === "habits") draw(rootEl); };
const pageId = (): string => decodeURIComponent(location.hash.replace(/^#\/?habits\/?/, "").split("/")[0] ?? "");

const pct = (n: number | null): string => (n == null ? "–" : `${n}%`);
const fire = (n: number, unit = "days"): string => html`<span class="hbfire">🔥 ${String(n)}</span>${unit ? ` ${n === 1 ? unit.replace(/s$/, "") : unit}` : ""}`;

/* ---------- today ---------- */
function rowFor(h: Habit, L: Logs, d: Day, t: Day): string {
  const icon = sunOn() ? ownTile(h as Habit & OwnLook, guess(h.name, "🪷")) : html`<span class="hbico" aria-hidden="true">${h.icon || "•"}</span>`;
  const main = (title: string, sub: string, extra = ""): string => html`<div class="main" data-habit="${h.id}"><div class="t" role="button" tabindex="0">${title}</div><div class="s">${raw(sub)}</div>${raw(extra)}</div>`;
  const tick = (on: boolean): string => html`<button type="button" class="hbtick ${on ? "on" : ""}" data-tick="${h.id}" aria-pressed="${String(on)}" aria-label="${on ? "Done" : "Not done"}: ${h.name}">${on ? "✓" : ""}</button>`;
  const v = valueOn(L, h, d), st = streak(L, h, t), l = logOn(reader(), h, d), say = l?.note ? html`<div class="hbnote">“${l.note}”</div>` : "";
  if (isOff(L, h, d) && !h.slots?.length) {   // a day off (approved screen 1, 24 Dec 2026)
    const till = offTill(L, h, d);
    return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, h.kind === "avoid" || !st ? "Not asked for" : html`${raw(fire(st, h.kind === "weekly" ? `${h.per ?? "week"}s` : "days"))}, kept`, html`<span class="hbchip">Day off · ${l?.off ?? ""}${till > d ? ` till ${dayLabel(till, t)}` : ""}</span>${raw(say)}`))}<button type="button" class="hbtick free" data-more="${h.id}" aria-label="Day off: ${h.name}. Change"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg></button></div>`;
  }
  const late = lateFrom(L, h, d), due = late ? html`<span class="hbchip">Was due ${dayLabel(late, t)}</span>` : "";
  if (h.goal) {
    const g = goalState(L, h, t), on = doneOn(L, h, d);
    const sub = g.complete ? html`<b>${String(h.goal)} days done</b> 🎉` : html`Day ${String(g.day)} of ${String(h.goal)} · ends ${dayLabel(g.ends, t)}`;
    return html`<div class="hbrow">${raw(icon)}${raw(main(`${h.name} · ${h.goal} days`, sub, html`<div class="hbbar"><i style="width:${String(Math.min(100, Math.round((g.done / h.goal) * 100)))}%"></i></div>${raw(say)}`))}${raw(tick(on))}</div>`;
  }
  if (h.slots?.length) {   // a Records routine item's times, each its own tick (12 Dec 2026)
    const on = slotsOn(reader(), h, d);
    return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, html`${String(on.length)} of ${String(h.slots.length)} ${d === t ? "today" : "that day"} · ${raw(fire(st, ""))}`, slotChips(h, on, "hbslot", d)))}</div>`;
  }
  if (h.kind === "amount") {
    const tg = ruleOn(h, d).target ?? 1;
    return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, html`${String(v)} of ${String(tg)} ${h.unit ?? ""} · ${raw(fire(st, ""))}`, html`<div class="hbbar"><i style="width:${String(Math.min(100, Math.round((v / tg) * 100)))}%"></i></div>${raw(due)}${raw(say)}`))}
      <div class="hbstep"><button type="button" data-minus="${h.id}" aria-label="One less: ${h.name}" ${v ? "" : "disabled"}>−</button><button type="button" data-plus="${h.id}" aria-label="One more: ${h.name}">+</button></div></div>`;
  }
  if (h.kind === "weekly") {
    const tg = periodAsk(L, h, d), n = weekCount(L, h, d, t), per = h.per ?? "week";
    const dots = Array.from({ length: tg }, (_, i) => `<i class="${i < n ? "f" : ""}"></i>`).join("");
    return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, html`${String(Math.min(n, tg))} of ${String(tg)} this ${per}${n > tg ? ` (+${n - tg})` : ""}`, `${tg <= 12 ? `<div class="hbwk">${dots}</div>` : ""}${say}`))}${raw(tick(v >= 1))}</div>`;
  }
  if (h.kind === "avoid") {
    const slipped = v >= 1;
    return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, slipped ? "Slipped on this day" : html`${raw(fire(st))} without`, say))}<button type="button" class="hbslip ${slipped ? "on" : ""}" data-slip="${h.id}" aria-pressed="${String(slipped)}">${slipped ? "Undo" : "Slipped"}</button></div>`;
  }
  return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, html`${raw(fire(st))} · ${daysLabel(h)}${st ? "" : (() => { const b = best(L, h, t); return b ? ` · best ${b}` : ""; })()}`, due + say))}${raw(tick(v >= 1))}</div>`;
}

function todayPage(r: Reader): string {
  const t = today(), all = habitsOf(r), L = logsOf(r);
  if (viewDay > t || viewDay < addDays(weekStart(t), -7)) viewDay = t;
  const d = viewDay, ws = weekStart(d);
  const going = all.filter((h) => h.start <= t && !(h.stopped && h.stopped <= t) && !h.completed);
  const here = all.filter((h) => active(h, d) && (going.includes(h) || d < t));
  const shown = here.filter((h) => onList(L, h, d) || isOff(L, h, d)), free = shown.filter((h) => isOff(L, h, d));
  const notNow = all.filter((h) => !going.includes(h));
  const strip = Array.from({ length: 7 }, (_, i) => {
    const x = addDays(ws, i), share = dayShare(all, L, x, t), fut = x > t;
    const bar = share == null ? "" : `background:linear-gradient(90deg,var(--accent) ${Math.round(share * 100)}%,var(--line2) ${Math.round(share * 100)}%)`;
    return html`<button type="button" class="hbday ${x === d ? "on" : ""}" data-day="${x}" ${fut ? "disabled" : ""} aria-pressed="${String(x === d)}" aria-label="${DN[i]} ${dayLabel(x, t)}">${DN[i]}<b>${String(+x.slice(8, 10))}</b><i style="${bar}"></i></button>`;
  }).join("");
  const sc = weekScore(all, L, d, t), last = weekScore(all, L, addDays(ws, -7), t), tc = todayCount(all, L, d);
  const ring = sc ?? 0;
  const dayName = d === t ? "Today" : d === addDays(t, -1) ? "Yesterday" : `${DN[(new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)).getDay() + 6) % 7]} ${dayLabel(d, t)}`;
  const isThisWeek = ws === weekStart(t);
  const finished = going.filter((h) => h.goal && !h.completed && goalState(L, h, t).complete);
  return html`<div class="hbhead"><button type="button" class="hbnav" id="hbPrev" ${isThisWeek ? "" : "disabled"} aria-label="Last week">‹</button><span>${isThisWeek ? "This week" : "Last week"}</span><button type="button" class="hbnav" id="hbNext" ${isThisWeek ? "disabled" : ""} aria-label="This week">›</button></div>
    <div class="hbdays">${raw(strip)}</div>
    ${raw(all.length ? html`<div class="card hbscore">${raw(sunOn() ? petals(tc.done, tc.due, shown.filter((h) => !free.includes(h)).map((h) => ({ on: doneOn(L, h, d), c: tintOf((h as Habit & OwnLook).tint) }))) : html`<div class="hbring" style="--p:${String(ring)}"><b>${pct(sc)}</b></div>`)}<div><div class="t">${dayName} ${String(tc.done)} of ${String(tc.due)} done</div>${raw(free.length ? html`<div class="s">${String(free.length)} on a day off, not counted against you</div>` : "")}<div class="s">${isThisWeek ? "This week" : "Last week"} ${pct(sc)}${isThisWeek ? ` · last week ${pct(last)}` : ""}</div></div></div>` : "")}
    ${raw(finished.map((h) => html`<div class="card hbgoal"><b>🎉 ${h.name}: ${String(h.goal)} days done.</b><div class="btns"><button class="btn pri sm" type="button" data-goaldone="${h.id}">What next?</button></div></div>`).join(""))}
    ${raw(shown.length ? html`<div class="card hblist">${raw(shown.map((h) => rowFor(h, L, d, t)).join(""))}</div>` : all.length ? html`<div class="empty">Nothing asked for ${d === t ? "today" : "on this day"}.</div>` : html`<div class="card hbstart"><b>Start with a few habits</b><p class="note">Walking, water, yoga, reading, sleep, or something to give up. Pick from the usual ones or add your own.</p><div class="btns"><button class="btn pri" type="button" id="hbStarters">Pick from the usual ones</button></div></div>`)}
    <button class="hbadd" type="button" id="addHabit" aria-label="Add habit"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
    ${raw(notNow.length ? html`<div class="sh"><h3 aria-level="2">Stopped or finished</h3></div><div class="list">${raw(notNow.map((h) => html`<div class="row tap" data-habit="${h.id}" role="button" tabindex="0"><div class="main"><div class="t">${h.icon ?? ""} ${h.name}</div><div class="s">${h.completed ? `${h.goal} days, finished ${dayLabel(h.completed, t)}` : h.stopped ? `stopped ${dayLabel(h.stopped, t)}` : `starts ${dayLabel(h.start, t)}`}</div></div></div>`).join(""))}</div>` : "")}
    ${raw(shown.length ? '<p class="hbhint">Hold a habit for a day off or a note.</p>' : "")}
    <p class="hbnudge" id="hbNudge" role="button" tabindex="0"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg> ${nudgeTime(r) ? html`${timeLabel(nudgeTime(r))} nudge if anything's left for today` : "Evening nudge is off"}${isNative() ? "" : " (on the phone)"} · <b>Change</b></p>`;
}
export const timeLabel = (hm: string): string => { const h = +hm.slice(0, 2), m = hm.slice(3, 5); return `${h % 12 || 12}${m === "00" ? "" : `:${m}`} ${h < 12 ? "AM" : "PM"}`; };

/* ---------- a habit's page ---------- */
function habitPage(r: Reader, h: Habit): string {
  const t = today(), L = logsOf(r), st = streak(L, h, t), b = best(L, h, t), l30 = last30(L, h, t);
  const wk = h.kind === "weekly", per = h.per ?? "week", notes = notesOf(r, h);
  const stats = h.goal
    ? (() => { const g = goalState(L, h, t); return [[String(g.done), "Days done"], [String(g.left), "Days to go"], [g.complete ? "Done 🎉" : dayLabel(g.ends, t), g.complete ? "" : "Finishes"]]; })()
    : h.kind === "avoid" ? [[`🔥 ${st}`, "Days without"], [String(b), "Longest"], [pct(l30), "Last 30 days"]]
    : [[`🔥 ${st}`, wk ? `${per[0]!.toUpperCase()}${per.slice(1)}s in a row` : "Days in a row"], [String(b), wk ? `Best ${per}s` : "Best streak"], [pct(l30), "Last 30 days"]];
  let grid = "";
  if (h.goal) {
    // a box for each of the days: done ones filled, today's ringed
    const done: Day[] = []; for (let d = h.start; d <= (h.completed ?? t); d = addDays(d, 1)) if (doneOn(L, h, d)) done.push(d);
    const g = goalState(L, h, t);
    grid = html`<div class="card hbcard"><div class="hbct">Started ${dayLabel(h.start, t)}</div><div class="hbgrid">${raw(Array.from({ length: h.goal }, (_, i) => `<i class="${i < done.length ? "b" : i === done.length && !g.complete ? "t" : ""}" title="${done[i] ? dayLabel(done[i]!, t) : ""}">${i + 1}</i>`).join(""))}</div>
      ${raw(goalMissed(L, h, t) ? html`<p class="note">${String(goalMissed(L, h, t))} missed day${goalMissed(L, h, t) === 1 ? "" : "s"} so far: each moves the finish on by a day.</p>` : "")}</div>`;
  }
  const cells = heat(L, h, t, 26), months: string[] = [];
  for (let w = 0; w < 26; w++) { const d = cells[w * 7]!.d; const m = monthName(d); months.push(w === 0 || monthName(cells[(w - 1) * 7]!.d) !== m ? m : ""); }
  if (months[0] && (months[1] || months[2])) months[0] = "";   // a week or two of the oldest month: its name would run into the next
  // a month big enough to tap (approved design Q-HabitA, 3 Dec 2026); the 6 months only to look at
  const ym = calMonth && calMonth <= t.slice(0, 7) ? calMonth : t.slice(0, 7), first = `${ym}-01` as Day;
  const lastDay = addDays(addDays(`${ym}-28` as Day, 4).slice(0, 8) + "01" as Day, -1);
  const lead = (new Date(`${first}T00:00:00`).getDay() + 6) % 7;
  const mDays: Day[] = []; for (let d = first; d <= lastDay; d = addDays(d, 1)) mDays.push(d);
  const prevYm = addDays(first, -1).slice(0, 7), nextYm = addDays(lastDay, 1).slice(0, 7);
  const mName = (x: string): string => new Date(`${x}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long" });
  const monthHtml = html`<div class="card hbcard"><div class="hbct">${new Date(`${first}T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: ym.slice(0, 4) === t.slice(0, 4) ? undefined : "numeric" })} <span class="note">tap a day to change it${notes.length ? "; a dot is a note" : ""}</span></div>
    <div class="hbmonth">${raw(["M", "T", "W", "T", "F", "S", "S"].map((x) => `<b>${x}</b>`).join(""))}${raw("<span></span>".repeat(lead))}${raw(mDays.map((d) => { const c = cellOn(L, h, d, t); const nt = notes.some((n) => n.d === d); return `<button type="button" class="${c}${d === t ? " today" : ""}${nt ? " noted" : ""}" ${(c === "future" && !!h.slots?.length) || !active(h, d) ? "disabled" : ""} data-cell="${d}" aria-label="${dayLabel(d, t)}: ${c === "free" ? "day off" : c === "future" ? "still to come" : c}${nt ? ", with a note" : ""}">${+d.slice(8, 10)}</button>`; }).join(""))}</div>
    <div class="hbmnav">${raw(prevYm >= h.start.slice(0, 7) ? html`<button type="button" class="lnk" data-calm="${prevYm}">‹ ${mName(prevYm)}</button>` : "<span></span>")}${raw(ym < t.slice(0, 7) ? html`<button type="button" class="lnk" data-calm="${nextYm}">${mName(nextYm)} ›</button>` : "")}</div></div>`;
  const heatHtml = html`${raw(monthHtml)}<div class="card hbcard"><div class="hbct">Last 6 months</div><div class="hbmonths">${raw(months.map((m) => `<span>${m}</span>`).join(""))}</div>
    <div class="hbheat" aria-hidden="true">${raw(cells.map((c) => `<i class="${c.c}" title="${dayLabel(c.d, t)}"></i>`).join(""))}</div>
    <div class="hblegend">Day off <i class="free"></i> ${h.kind === "avoid" ? "Slipped" : "Missed"} <i class="missed"></i><i class="done"></i> ${h.kind === "avoid" ? "Clean" : "Done"}</div></div>`;
  const weeks = Array.from({ length: 6 }, (_, i) => addDays(weekStart(t), -7 * i)).filter((w) => addDays(w, 6) >= h.start).map((w) => [w === weekStart(t) ? "This week" : dayLabel(w, t), weekScore([h], L, w, t)] as const).filter(([, v]) => v != null);
  const goingOn = !h.stopped && !h.completed;
  return html`<div class="hbtitle">${raw(sunOn() ? ownButton(HABITS, h as Habit & OwnLook, h.name, guess(h.name, "🪷")) : html`<span class="hbico big" aria-hidden="true">${h.icon || "•"}</span>`)}<div><h2>${h.name}</h2><div class="s">${h.kind === "amount" ? `${h.target} ${h.unit ?? ""} a day · ` : h.kind === "avoid" ? "to avoid · " : ""}${daysLabel(h)} · since ${dayLabel(h.start, t)}</div></div></div>
    <div class="hbstats">${raw(stats.map(([v, l]) => html`<div class="card"><b>${v!}</b><span>${l!}</span></div>`).join(""))}</div>
    ${raw(goingOn && !h.slots?.length ? html`<div class="card hbcard hbmore"><div><b>${isOff(L, h, t) ? "Day off today" : "Day off or a note"}</b><span class="note">${isOff(L, h, t) ? `${logOn(r, h, t)?.off ?? ""}${offTill(L, h, t) > t ? ` till ${dayLabel(offTill(L, h, t), t)}` : ""}` : "For travel, a rest day, or a few words about today"}</span></div><button class="btn" type="button" data-more="${h.id}">${isOff(L, h, t) ? "Change" : "Add"}</button></div>` : "")}
    ${raw(grid)}${raw(heatHtml)}
    ${raw(notes.length ? html`<div class="sh"><h3 aria-level="2">Notes</h3></div><div class="list hbnotes">${raw(notes.slice(0, notesAll ? 400 : 5).map((n) => html`<div class="row tap" data-cell="${n.d}" role="button" tabindex="0"><div class="main"><div class="s">${DN[dow(n.d)]!} ${dayLabel(n.d, t)}${n.off ? " · day off" : ""}</div><div class="t">${n.note!}</div></div></div>`).join(""))}</div>${raw(!notesAll && notes.length > 5 ? html`<button type="button" class="lnk" id="hbAllNotes">All ${String(notes.length)} notes</button>` : "")}` : "")}
    ${raw(weeks.length ? html`<div class="sh"><h3 aria-level="2">Weekly score</h3></div><div class="card hbcard">${raw(weeks.map(([l, v]) => html`<div class="hbws"><span>${l}</span><div class="hbbar"><i style="width:${String(v)}%"></i></div><b>${String(v)}%</b></div>`).join(""))}</div>` : "")}
    <div class="btns" style="margin-top:16px"><button class="btn" type="button" id="hbBack">Back</button><button class="btn" type="button" id="hbEdit">Edit</button>${raw(goingOn ? html`<button class="btn danger" type="button" id="hbStop">${h.goal ? "Give up" : "Stop habit"}</button>` : html`<button class="btn pri" type="button" id="hbRestart">Start again</button>`)}</div>`;
}
const goalMissed = (L: Logs, h: Habit, t: Day): number => { let n = 0; for (let d = h.start; d < (h.completed ?? t); d = addDays(d, 1)) if (!doneOn(L, h, d) && !isOff(L, h, d)) n++; return n; };

function draw(root: HTMLElement): void {
  if (!ctx.store) { root.innerHTML = html`<section class="card"><h2>Habits</h2><p>Daily habits, amounts, a few times a week, things to avoid, and practices for a set number of days. Sign in to open it.</p></section>`; return; }
  const r = reader(), id = pageId(), h = id ? r.get<Habit>(HABITS, id) : undefined;
  const body = h && !h.deleted ? habitPage(r, h) : todayPage(r);
  const scroll = window.scrollY;
  root.innerHTML = html`<div class="mv hbv"><div class="wrap" id="hbView">${raw(body)}</div></div>`;
  if (!id) window.scrollTo(0, scroll);
}

function onTap(e: Event): void {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-day],[data-slot],[data-tick],[data-plus],[data-minus],[data-slip],[data-habit],[data-cell],[data-calm],[data-more],#hbAllNotes,[data-goaldone],#addHabit,#hbStarters,#hbNudge,#hbPrev,#hbNext,#hbBack,#hbEdit,#hbStop,#hbRestart");
  if (performance.now() < heldUntil) return;   // the finger lifting after a hold isn't a tap
  if (!el || !rootEl?.contains(el) || document.body.dataset.mod !== "habits" || (el as HTMLButtonElement).disabled) return;
  const d = el.dataset, r = reader(), t = today();
  const hOf = (x?: string): Habit | undefined => (x ? r.get<Habit>(HABITS, x) : undefined);
  if (d.day) { viewDay = d.day; return redraw(); }
  if (d.calm) { calMonth = d.calm; return redraw(); }
  if (el.id === "hbPrev") { viewDay = addDays(weekStart(t), -1); return redraw(); }
  if (el.id === "hbNext") { viewDay = t; return redraw(); }
  if (d.habit) { calMonth = ""; notesAll = false; location.hash = `#/habits/${encodeURIComponent(d.habit)}`; return; }
  if (d.goaldone) { const h = hOf(d.goaldone); if (h) goalDoneSheet(h); return; }
  if (d.more) { const h = hOf(d.more); if (h) dayMenu(h, pageId() ? t : viewDay); return; }
  if (el.id === "hbAllNotes") { notesAll = true; return redraw(); }
  const L = logsOf(r);
  if (d.tick) { const h = hOf(d.tick); if (h && !hookTap(h, viewDay)) setValue(h, viewDay, valueOn(L, h, viewDay) >= 1 ? 0 : 1); return; }
  if (d.slip) { const h = hOf(d.slip); if (h) setValue(h, viewDay, valueOn(L, h, viewDay) >= 1 ? 0 : 1); return; }
  if (d.slot) { const h = hOf(d.slot); if (h && d.name) toggleSlot(h, viewDay, d.name); return; }
  if (d.plus) { const h = hOf(d.plus); if (h) setValue(h, viewDay, valueOn(L, h, viewDay) + 1); return; }
  if (d.minus) { const h = hOf(d.minus); if (h) setValue(h, viewDay, Math.max(0, valueOn(L, h, viewDay) - 1)); return; }
  if (el.id === "addHabit") return habitForm();
  if (el.id === "hbStarters") return starterSheet();
  if (el.id === "hbNudge") return nudgeSheet();
  const h = hOf(pageId());
  if (el.id === "hbBack") { location.hash = "#/habits"; return; }
  if (!h) return;
  if (d.cell) {
    if (h.slots?.length) return amountSheet(h, d.cell);
    // the squares are small on a phone: ask which, with big buttons, instead of flipping the one under the finger; the
    // same sheet for an amount, a day off, a note, and days still to come
    if (h.kind === "amount" || d.cell > t || isOff(L, h, d.cell) || !!logOn(r, h, d.cell)?.note || !el.closest(".hbmonth") || matchMedia("(pointer: coarse)").matches) return dayMenu(h, d.cell);
    setValue(h, d.cell, valueOn(L, h, d.cell) >= 1 ? 0 : 1); return;
  }
  if (el.id === "hbEdit") return habitForm(h.id);
  if (el.id === "hbStop") { hbWrite([{ c: HABITS, r: { ...h, stopped: t } }]); toast(h.goal ? "Given up. It's kept under Stopped or finished." : "Stopped. Its history is kept."); location.hash = "#/habits"; return; }
  if (el.id === "hbRestart") {
    const again: Habit = { ...h, start: t }; delete again.stopped; delete again.completed; delete again.past;
    hbWrite([{ c: HABITS, r: again }]); toast(h.goal ? `${h.goal} days, from today` : "Started again from today"); return;
  }
}
/** Holding a habit on the day's list (or a right-click) opens its day: done, a day off, a note (24 Dec 2026). */
let heldUntil = 0, holdT = 0, hx = 0, hy = 0;
function openHeld(el: HTMLElement): boolean {
  const id = el.closest(".hbrow")?.querySelector<HTMLElement>("[data-habit]")?.dataset.habit, h = id ? reader().get<Habit>(HABITS, id) : undefined;
  if (!h || pageId()) return false;
  if (h.slots?.length) return false;   // its times are ticked one by one, from Records
  dayMenu(h, viewDay); return true;
}
function onDown(e: PointerEvent): void {
  clearTimeout(holdT);
  const el = e.target as HTMLElement;
  if (e.button || document.body.dataset.mod !== "habits" || !el.closest(".hbrow") || el.closest("button")) return;
  hx = e.clientX; hy = e.clientY;
  holdT = window.setTimeout(() => { if (openHeld(el)) heldUntil = performance.now() + 700; }, 500);
}
const onMove = (e: PointerEvent): void => { if (Math.hypot(e.clientX - hx, e.clientY - hy) > 10) clearTimeout(holdT); };
const onUp = (): void => { clearTimeout(holdT); if (heldUntil > performance.now()) heldUntil = performance.now() + 350; };
function onMenu(e: MouseEvent): void {
  const el = e.target as HTMLElement;
  if (document.body.dataset.mod !== "habits" || !el.closest(".hbrow")) return;
  e.preventDefault();
  if (performance.now() >= heldUntil && !document.querySelector("#mvLayer .sheet")) { clearTimeout(holdT); if (openHeld(el)) heldUntil = performance.now() + 350; }
}
function onKey(e: KeyboardEvent): void {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[role="button"]');
  if (el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); el.click(); }
}

/** Records routine items' habits kept in step with their times and icon (12 Dec 2026); before drawing Home or Habits. */
export function fixHabits(): void {
  if (!ctx.store) return;
  const fix = habitFixes(reader()); if (fix.length) ctx.store.writeMany(fix.map((o) => ({ ...o, id: o.r.id })));
}
let started = false;
/** The evening nudge joins the phone's reminders (also before the tab is opened). */
export function startHabits(): void {
  if (started || !ctx.store) return;
  started = true;
  fixHabits();
  setReminderSource("habits", () => habitNotes(reader(), new Date()));
  scheduleReminders();
}

export const habits: Module = {
  id: "habits",
  label: "Habits",
  icon: ICON,
  render(root) {
    ensureLayer();
    startHabits();
    fixHabits();
    if (rootEl !== root) {
      rootEl = root;
      root.addEventListener("click", onTap);
      root.addEventListener("keydown", onKey);
      root.addEventListener("pointerdown", onDown);
      root.addEventListener("pointermove", onMove);
      for (const x of ["pointerup", "pointercancel"] as const) root.addEventListener(x, onUp);
      root.addEventListener("contextmenu", onMenu);
    }
    draw(root);
  },
};
