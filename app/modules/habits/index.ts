/**
 * Habits: what you do every day (or some days, or a few times a week), amounts towards a daily target,
 * things to avoid, and practices for a set number of days. Today's list with a week strip and the week's
 * score; each habit's page with streaks and a 6-month calendar. One evening nudge on the phone.
 */
import { petals } from "../../sun/parts.ts";

import { guess, ownButton, ownTile, tintOf, type OwnLook } from "../../sun/own.ts";
import type { Module } from "../types.ts";
import { isNew } from "../../core/look.ts";
import { newHabit, newHabits } from "../../orbit/habits.ts";
import { habitTile } from "../../orbit/tiles.ts";
import { html, raw } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import type { Rec } from "../../core/store.ts";
import { isNative } from "../../core/native.ts";
import { setReminderSource, scheduleReminders } from "../../core/reminders.ts";
import { ensureLayer, toast } from "../../core/ui.ts";
import {
  active, addDays, best, canPause, cellOn, daysBetween, ended, pausedOn, pauseNow, spanState, dayLabel, dayOf, dayShare, daysLabel, DN, doneOn, dow, goalState, habitNotes, habitsOf, heat, isOff, last30, lateFrom, logOn, logsOf, monthName, notesOf,
  nudgeTime, offTill, onList, periodAsk, ruleOn, slotsOn, stepsOn, streak, todayCount, valueOn, valueOp, weekCount, weekScore, weekStart, HABITS, type Day, type Habit, type Logs, type Reader,
} from "./data.ts";
import { habitFixes } from "../records/data.ts";
import { askConfirm } from "../../core/ui.ts";
import { backLabel, pauseSheet, resume, soonLabel } from "./pause.ts";
import { amountSheet, dayMenu, goalDoneSheet, habitForm, nudgeSheet, remindSheet, starterSheet, stepsSheet, todoForm } from "./forms.ts";
import { byOrder, comingUp, doneOnDay, groupsOf, moved, tickTodo, todoOf, TODOS, todosOf, todosOn, todoSub, type Todo } from "./todos.ts";

import { cleanRemind } from "./alerts.ts";
import { hasPhone, startPhone } from "./phone.ts";
import { canTime, clock, face, timedOn } from "./timer.ts";
import { statsPage, statsTap, weekCard, weekPage } from "./statspage.ts";
import { running, startTimer, timerLabel, timerPage, timerTap } from "./timerpage.ts";

export const ICON = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.8 2.8L16.5 9";

export const reader = (): Reader => ({ all: (c) => ctx.store?.all(c) ?? [], get: (c, id) => ctx.store?.get(c, id) });
export const today = (): Day => dayOf(new Date());

/** The day being ticked (this week or last week), kept while the app is open. */
let viewDay: Day = today();
/** The month shown big on a habit's page ("YYYY-MM"; empty: this month). */
let calMonth = "", notesAll = false;
/** The group shown ("": all), and whether the to-dos coming up are open. */
let group = "", soon = false;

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
let waiting = false;   // a redraw asked for while a row is held
const redraw = (): void => { if (grab) { waiting = true; return; } if (rootEl && document.body.dataset.mod === "habits") draw(rootEl); };
const pageId = (): string => decodeURIComponent(location.hash.replace(/^#\/?habits\/?/, "").split("/")[0] ?? "");
const onTimer = (): boolean => /^#\/?habits\/[^/]+\/timer$/.test(location.hash);
const BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>';

const pct = (n: number | null): string => (n == null ? "–" : `${n}%`);
const fire = (n: number, unit = "days"): string => html`<span class="hbfire">🔥 ${String(n)}</span>${unit ? ` ${n === 1 ? unit.replace(/s$/, "") : unit}` : ""}`;

/* ---------- today ---------- */
/** A habit's picture: in the new design one that fits its name, unless its own icon or colour was picked. */
const picture = (h: { name: string } & OwnLook): string => (isNew() && !h.pic && !h.tint ? habitTile(h.name) : ownTile(h, guess(h.name, "🪷")));
function rowFor(h: Habit, L: Logs, d: Day, t: Day): string {
  const icon = picture(h as Habit & OwnLook);
  const main = (title: string, sub: string, extra = ""): string => html`<div class="main" data-habit="${h.id}"><div class="t" role="button" tabindex="0">${title}</div><div class="s">${raw(sub)}</div>${raw(extra)}</div>`;
  const tick = (on: boolean): string => html`<button type="button" class="hbtick ${on ? "on" : ""}" data-tick="${h.id}" aria-pressed="${String(on)}" aria-label="${on ? "Done" : "Not done"}: ${h.name}">${on ? "✓" : ""}</button>`;
  const v = valueOn(L, h, d), st = streak(L, h, t), l = logOn(reader(), h, d), say = l?.note ? html`<div class="hbnote">“${l.note}”</div>` : "";
  if (isOff(L, h, d) && !h.slots?.length) {   // a day off (approved screen 1, 24 Dec 2026)
    const till = offTill(L, h, d);
    return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, h.kind === "avoid" || !st ? "Not asked for" : html`${raw(fire(st, h.kind === "weekly" ? `${h.per ?? "week"}s` : "days"))}, kept`, html`<span class="hbchip">Day off · ${l?.off ?? ""}${till > d ? ` till ${dayLabel(till, t)}` : ""}</span>${raw(say)}`))}<button type="button" class="hbtick free" data-more="${h.id}" aria-label="Day off: ${h.name}. Change"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg></button></div>`;
  }
  const sp = soonLabel(h, t), soonP = sp ? html` <span class="hbchip">${sp}</span>` : "", late = lateFrom(L, h, d), due = (h.imp ? html`<span class="hbchip">Important</span> ` : "") + (late ? html`<span class="hbchip">Was due ${dayLabel(late, t)}</span>` : "") + bell(h, L, d, t) + (h.fill ? html`<span class="hbchip hbfrom">Filled in from Money</span>` : "") + (h.ends ? html` <span class="hbchip">${(() => { const x = spanState(h, d); return `Day ${x.day} of ${x.of}, till ${dayLabel(h.ends!, t)}`; })()}</span>` : "") + soonP;
  const timed = h.timer && canTime(h) && h.kind !== "steps" ? timerRow(h, L, d, t) : null;
  if (timed && !h.goal) return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, timed.sub, timed.bar + due + say))}${raw(timed.btn)}</div>`;
  if (h.goal) {
    const g = goalState(L, h, t), on = doneOn(L, h, d);
    const sub = g.complete ? html`<b>${String(h.goal)} days done</b> 🎉` : html`Day ${String(g.day)} of ${String(h.goal)} · ends ${dayLabel(g.ends, t)}`;
    return html`<div class="hbrow">${raw(icon)}${raw(main(`${h.name} · ${h.goal} days`, sub, html`<div class="hbbar"><i style="width:${String(Math.min(100, Math.round((g.done / h.goal) * 100)))}%"></i></div>${raw(soonP)}${raw(say)}`))}${raw(tick(on))}</div>`;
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
  if (h.kind === "steps") {   // a checklist (approved screens 7 and 11, 24 Dec 2026)
    const n = h.steps?.length ?? 0, on = stepsOn(reader(), h, d).length, done = doneOn(L, h, d);
    return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, html`${String(on)} of ${String(n)} steps · ${raw(fire(st, ""))}`, html`<div class="hbbar"><i style="width:${String(n ? Math.round((on / n) * 100) : 0)}%"></i></div>${raw(due)}${raw(say)}`))}<button type="button" class="btn hbopen" data-steps="${h.id}" aria-label="Open ${h.name}, ${done ? "done" : "not done yet"}">${done ? "✓ Done" : "Open"}</button></div>`;
  }
  if (h.kind === "weekly") {
    const tg = periodAsk(L, h, d), n = weekCount(L, h, d, t), per = h.per ?? "week";
    const dots = Array.from({ length: tg }, (_, i) => `<i class="${i < n ? "f" : ""}"></i>`).join("");
    return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, html`${String(Math.min(n, tg))} of ${String(tg)} this ${per}${n > tg ? ` (+${n - tg})` : ""}`, `${tg <= 12 ? `<div class="hbwk">${dots}</div>` : ""}${due}${say}`))}${raw(tick(v >= 1))}</div>`;
  }
  if (h.kind === "avoid") {
    const slipped = v >= 1;
    return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, slipped ? "Slipped on this day" : html`${raw(fire(st))} without`, due + say))}<button type="button" class="hbslip ${slipped ? "on" : ""}" data-slip="${h.id}" aria-pressed="${String(slipped)}">${slipped ? "Undo" : "Slipped"}</button></div>`;
  }
  return html`<div class="hbrow">${raw(icon)}${raw(main(h.name, html`${raw(fire(st))} · ${daysLabel(h)}${st ? "" : (() => { const b = best(L, h, t); return b ? ` · best ${b}` : ""; })()}`, due + say))}${raw(tick(v >= 1))}</div>`;
}

/** Its own reminder still to come today (approved screen 1). */
function bell(h: Habit, L: Logs, d: Day, t: Day): string {
  const x = h.slots?.length ? undefined : cleanRemind(h.remind); if (!x || d !== t || (x.days && !x.days.includes(dow(d))) || (h.kind === "avoid" ? valueOn(L, h, d) >= 1 : doneOn(L, h, d))) return "";
  const now = new Date(), hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`, next = x.times.find((y) => y > hm);
  return next ? html`<span class="hbchip hbbell">${raw(BELL)}${timeLabel(next)}</span>` : "";
}
/** A habit with a timer (approved screen 7): its minutes, and Start or Resume in place of the box until it's done. */
function timerRow(h: Habit, L: Logs, d: Day, t: Day): { sub: string; bar: string; btn: string } | null {
  const x = running(), mine = x?.h === h.id && x.d === d, on = valueOn(L, h, d) >= (h.kind === "amount" ? ruleOn(h, d).target ?? 1 : 1), m = timedOn(reader(), h, d);
  if (!mine && (on || d !== t)) return null;
  const all = h.kind === "amount" ? ruleOn(h, d).target ?? 0 : h.timer!.mode === "down" ? h.timer!.min ?? 0 : 0, unit = (n: number): string => `minute${n === 1 ? "" : "s"}`;
  return {
    sub: html`${all ? `${m} of ${all} ${unit(all)}` : m ? `${m} ${unit(m)}` : timerLabel(h.timer!)} · ${raw(fire(h.kind === "weekly" ? 0 : streak(L, h, t), ""))}`,
    bar: all ? html`<div class="hbbar"><i style="width:${String(Math.min(100, Math.round((m / all) * 100)))}%"></i></div>` : "",
    btn: html`<a class="btn pri hbopen" href="#/habits/${encodeURIComponent(h.id)}/timer" aria-label="${mine ? "Timer" : m ? "Resume" : "Start"}: ${h.name}">${raw(mine ? html`<span data-tmleft>${clock(face(x!, Date.now()).secs)}</span>` : m ? "Resume" : "Start")}</a>`,
  };
}

/** A to-do: a square box, no streak (approved screen 7). */
function todoRow(i: Todo, d: Day, t: Day): string {
  const on = doneOnDay(i, d), icon = ownTile(i, guess(i.text, "📝"));
  return html`<div class="hbrow" data-row="${i.id}">${raw(icon)}<div class="main" data-todoedit="${i.id}"><div class="t ${on ? "hbdone" : ""}" role="button" tabindex="0">${i.text}</div><div class="s">${todoSub(i, d, t)}</div>${raw(i.imp ? '<span class="hbchip">Important</span>' : "")}</div><button type="button" class="hbtick hbsq ${on ? "on" : ""}" data-todotick="${i.id}" aria-pressed="${String(on)}" aria-label="${on ? "Done" : "Not done"}: ${i.text}">${on ? "✓" : ""}</button></div>`;
}

function todayPage(r: Reader): string {
  const t = today(), all = habitsOf(r), L = logsOf(r);
  if (viewDay > t || viewDay < addDays(weekStart(t), -7)) viewDay = t;
  const d = viewDay, ws = weekStart(d);
  const going = all.filter((h) => h.start <= t && !(h.stopped && h.stopped <= t) && !h.completed && !ended(h, t));
  const tds = todosOf(r), groups = groupsOf([...going, ...tds.filter((i) => !i.doneOn || doneOnDay(i, d))]);
  if (group && !groups.includes(group)) group = "";
  const inG = (x: { group?: string }): boolean => !group || x.group === group;
  const here = all.filter((h) => active(h, d) && (going.includes(h) || d < t));
  const shownAll = here.filter((h) => onList(L, h, d) || (isOff(L, h, d) && !pausedOn(h, d))), paused = d === t ? going.filter((h) => pausedOn(h, t)).filter(inG) : [], shown = shownAll.filter(inG), todos = todosOn(tds, d, t).filter(inG), ahead = d === t ? comingUp(tds, t).filter(inG) : [], free = shown.filter((h) => isOff(L, h, d));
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
  const finished = all.filter((h) => ended(h, t) || (going.includes(h) && h.goal && goalState(L, h, t).complete));
  if (isNew()) {
    const lead = going.map((h) => ({ h, n: h.kind === "weekly" || h.goal ? 0 : streak(L, h, t) })).sort((a, b) => b.n - a.n)[0];
    return newHabits({ day: dayName, date: new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }), done: tc.done, due: tc.due, off: shownAll.filter((h) => isOff(L, h, d)).length, best: lead?.n ? `${lead.n} day${lead.n === 1 ? "" : "s"}, ${lead.h.name}` : "", week: pct(sc), last: pct(last), thisWeek: isThisWeek, any: all.length > 0,
      bars: Array.from({ length: 7 }, (_, k) => { const x = addDays(ws, k); return { d: x, name: DN[k]!, n: +x.slice(8, 10), share: x > t ? null : dayShare(all, L, x, t), on: x === d, today: x === t, future: x > t, says: `${DN[k]} ${dayLabel(x, t)}` }; }), groups, group, look: weekCard(),
      finished: finished.map((h) => html`<div class="card hbgoal"><b>${h.goal ? `${h.name}: ${h.goal} days done.` : `${h.name}: its last day was ${dayLabel(h.ends!, t)}.`}</b><div class="btns"><button class="btn pri sm" type="button" data-goaldone="${h.id}">What next?</button></div></div>`).join(""),
      rows: shown.map((h) => rowFor(h, L, d, t)).join(""), empty: all.length ? html`<div class="card"><p class="cnote">Nothing asked for ${group ? `in ${group} ` : ""}${d === t ? "today" : "on this day"}.</p></div>` : html`<div class="card hbstart"><b>Start with a few habits</b><p class="note">Walking, water, yoga, reading, sleep, or something to give up. Pick from the usual ones or add your own.</p><div class="btns"><button class="btn pri" type="button" id="hbStarters">Pick from the usual ones</button></div></div>`,
      paused: paused.map((h) => html`<div class="hbrow">${raw(picture(h as Habit & OwnLook))}<div class="main" data-habit="${h.id}"><div class="t" role="button" tabindex="0">${h.name}</div><div class="s">${backLabel(pauseNow(h, t)!)}</div></div><button type="button" class="btn hbopen" data-resume="${h.id}" aria-label="Resume ${h.name}">Resume</button></div>`).join("") + (paused.length > 1 ? '<button type="button" class="btn hbresall" data-resume="">Resume all</button>' : ""),
      todos: todos.map((i) => todoRow(i, d, t)).join(""), ahead: ahead.length ? html`<button type="button" class="hbmoreb" id="hbSoon" aria-expanded="${String(soon)}">Coming up, ${String(ahead.length)}<span aria-hidden="true">${soon ? "−" : "+"}</span></button>${raw(soon ? ahead.map((i) => todoRow(i, d, t)).join("") : "")}` : "",
      stopped: notNow.length ? html`<div class="list">${raw(notNow.map((h) => html`<div class="row tap" data-habit="${h.id}" role="button" tabindex="0"><div class="main"><div class="t">${h.name}</div><div class="s">${h.completed ? `${h.goal ? `${h.goal} days, ` : ""}finished ${dayLabel(h.completed, t)}` : ended(h, t) ? `last day ${dayLabel(h.ends!, t)}` : h.stopped ? `stopped ${dayLabel(h.stopped, t)}` : `starts ${dayLabel(h.start, t)}`}</div></div></div>`).join(""))}</div>` : "",
      nudge: nudgeTime(r) ? `At ${timeLabel(nudgeTime(r))}, if anything is left for the day${isNative() ? "" : ". On the phone"}` : "Off", hint: shown.length || todos.length ? `${shown.length ? "Hold a habit for a day off, a pause or a note. " : ""}Hold and drag to change the order.` : "" });
  }
  return html`<div class="hbhead"><button type="button" class="hbnav" id="hbPrev" ${isThisWeek ? "" : "disabled"} aria-label="Last week">‹</button><span>${isThisWeek ? "This week" : "Last week"}</span><button type="button" class="hbnav" id="hbNext" ${isThisWeek ? "disabled" : ""} aria-label="This week">›</button></div>
    <div class="hbdays">${raw(strip)}</div>
    ${raw(weekCard())}
    ${raw(groups.length ? html`<div class="hbpick hbgroups s-keep" role="group" aria-label="Group">${raw(["", ...groups].map((g) => html`<button type="button" class="btn ${g === group ? "on" : ""}" data-group="${g}" aria-pressed="${String(g === group)}">${g || "All"}</button>`).join(""))}</div>` : "")}
    ${raw(all.length ? html`<div class="card hbscore">${raw(petals(tc.done, tc.due, shownAll.filter((h) => !isOff(L, h, d)).map((h) => ({ on: doneOn(L, h, d), c: tintOf((h as Habit & OwnLook).tint) }))))}<div><div class="t">${dayName} ${String(tc.done)} of ${String(tc.due)} done</div>${raw(shownAll.some((h) => isOff(L, h, d)) ? html`<div class="s">${String(shownAll.filter((h) => isOff(L, h, d)).length)} on a day off, not counted against you</div>` : "")}<div class="s">${isThisWeek ? "This week" : "Last week"} ${pct(sc)}${isThisWeek ? ` · last week ${pct(last)}` : ""}</div></div></div>` : "")}
    ${raw(finished.map((h) => html`<div class="card hbgoal"><b>${h.goal ? `🎉 ${h.name}: ${h.goal} days done.` : `${h.name}: its last day was ${dayLabel(h.ends!, t)}.`}</b><div class="btns"><button class="btn pri sm" type="button" data-goaldone="${h.id}">What next?</button></div></div>`).join(""))}
    ${raw(shown.length ? html`<div class="card hblist" data-list="habits">${raw(todos.length ? '<h3 class="hbh" aria-level="2">Habits</h3>' : "")}${raw(shown.map((h) => rowFor(h, L, d, t)).join(""))}</div>` : group ? "" : all.length ? html`<div class="empty">Nothing asked for ${d === t ? "today" : "on this day"}.</div>` : html`<div class="card hbstart"><b>Start with a few habits</b><p class="note">Walking, water, yoga, reading, sleep, or something to give up. Pick from the usual ones or add your own.</p><div class="btns"><button class="btn pri" type="button" id="hbStarters">Pick from the usual ones</button></div></div>`)}
    ${raw(paused.length ? html`<div class="card hblist"><h3 class="hbh" aria-level="2">Paused, ${String(paused.length)}</h3>${raw(paused.map((h) => html`<div class="hbrow">${raw(picture(h as Habit & OwnLook))}<div class="main" data-habit="${h.id}"><div class="t" role="button" tabindex="0">${h.name}</div><div class="s">${backLabel(pauseNow(h, t)!)}</div></div><button type="button" class="btn hbopen" data-resume="${h.id}" aria-label="Resume ${h.name}">Resume</button></div>`).join(""))}${raw(paused.length > 1 ? '<button type="button" class="btn hbresall" data-resume="">Resume all</button>' : "")}</div>` : "")}
    ${raw(todos.length || (group && !shown.length) ? html`<div class="card hblist" data-list="todos"><h3 class="hbh" aria-level="2">To do</h3>${raw(todos.map((i) => todoRow(i, d, t)).join("") || html`<p class="note">Nothing in ${group} ${d === t ? "today" : "on this day"}.</p>`)}</div>` : "")}
    ${raw(ahead.length ? html`<div class="card hblist hbahead"><button type="button" class="hbmoreb" id="hbSoon" aria-expanded="${String(soon)}">Coming up, ${String(ahead.length)}<span aria-hidden="true">${soon ? "−" : "+"}</span></button>${raw(soon ? ahead.map((i) => todoRow(i, d, t)).join("") : "")}</div>` : "")}
    <button class="hbadd" type="button" id="addHabit" aria-label="Add a habit or to-do"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
    ${raw(notNow.length ? html`<div class="sh"><h3 aria-level="2">Stopped or finished</h3></div><div class="list">${raw(notNow.map((h) => html`<div class="row tap" data-habit="${h.id}" role="button" tabindex="0"><div class="main"><div class="t">${h.icon ?? ""} ${h.name}</div><div class="s">${h.completed ? `${h.goal ? `${h.goal} days, ` : ""}finished ${dayLabel(h.completed, t)}` : ended(h, t) ? `last day ${dayLabel(h.ends!, t)}` : h.stopped ? `stopped ${dayLabel(h.stopped, t)}` : `starts ${dayLabel(h.start, t)}`}</div></div></div>`).join(""))}</div>` : "")}
    ${raw(shown.length || todos.length ? html`<p class="hbhint">${shown.length ? "Hold a habit for a day off, a pause or a note. " : ""}Hold and drag to change the order.</p>` : "")}
    ${raw(all.length ? html`<div class="hbpick hblinks"><a class="btn" href="#/habits/stats">Statistics</a><a class="btn" href="#/habits/week">Your week</a></div>` : "")}
    <p class="hbnudge" id="hbNudge" role="button" tabindex="0"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg> ${nudgeTime(r) ? html`${timeLabel(nudgeTime(r))} nudge if anything's left for today` : "Evening nudge is off"}${isNative() ? "" : " (on the phone)"} · <b>Change</b></p>`;
}
export const timeLabel = (hm: string): string => { const h = +hm.slice(0, 2), m = hm.slice(3, 5); return `${h % 12 || 12}${m === "00" ? "" : `:${m}`} ${h < 12 ? "AM" : "PM"}`; };

/* ---------- a habit's page ---------- */
function habitPage(r: Reader, h: Habit): string {
  const t = today(), L = logsOf(r), st = streak(L, h, t), b = best(L, h, t), l30 = last30(L, h, t);
  const wk = h.kind === "weekly", per = h.per ?? "week", notes = notesOf(r, h);
  const stats = h.goal
    ? (() => { const g = goalState(L, h, t); return [[String(g.done), "Days done"], [String(g.left), "Days to go"], [String(goalMissed(L, h, t)), "Missed"]]; })()
    : h.kind === "avoid" ? [[`🔥 ${st}`, "Days without"], [String(b), "Longest"], [pct(l30), "Last 30 days"]]
    : [[`🔥 ${st}`, wk ? `${per[0]!.toUpperCase()}${per.slice(1)}s in a row` : "Days in a row"], [String(b), wk ? `Best ${per}s` : "Best streak"], [pct(l30), "Last 30 days"]];
  let grid = "";
  if (h.goal) {
    // a box for each of the days: done ones filled, today's ringed
    const done: Day[] = []; for (let d = h.start; d <= (h.completed ?? t); d = addDays(d, 1)) if (doneOn(L, h, d)) done.push(d);
    const g = goalState(L, h, t);
    grid = html`<div class="card hbcard"><div class="hbct">Started ${dayLabel(h.start, t)}</div><div class="hbgrid${h.goal <= 30 ? " wide" : ""}">${raw(Array.from({ length: h.goal }, (_, i) => `<i class="${i < done.length ? "b" : i === done.length && !g.complete ? "t" : ""}" title="${done[i] ? dayLabel(done[i]!, t) : ""}">${i + 1}</i>`).join(""))}</div>
      ${raw(goalMissed(L, h, t) ? html`<p class="note">${String(goalMissed(L, h, t))} missed day${goalMissed(L, h, t) === 1 ? "" : "s"} so far: each moves the finish on by a day.</p>` : "")}${raw(h.kind === "check" && active(h, t) && !g.complete ? html`<button type="button" class="btn ${g.todayDone ? "" : "pri"} hbdonet" id="hbDone" aria-pressed="${String(g.todayDone)}">${g.todayDone ? "✓ Done today" : "Done today"}</button>` : "")}</div>`;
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
    <div class="hbmonth">${raw(["M", "T", "W", "T", "F", "S", "S"].map((x) => `<b>${x}</b>`).join(""))}${raw("<span></span>".repeat(lead))}${raw(mDays.map((d) => { const c = cellOn(L, h, d, t); const nt = notes.some((n) => n.d === d); return `<button type="button" class="${c}${d === t ? " today" : ""}${nt ? " noted" : ""}" ${(c === "future" && !!h.slots?.length) || !active(h, d) ? "disabled" : ""} data-cell="${d}" aria-label="${dayLabel(d, t)}: ${c === "free" ? (pausedOn(h, d) ? "paused" : "day off") : c === "future" ? "still to come" : c}${nt ? ", with a note" : ""}">${+d.slice(8, 10)}</button>`; }).join(""))}</div>
    <div class="hbmnav">${raw(prevYm >= h.start.slice(0, 7) ? html`<button type="button" class="lnk" data-calm="${prevYm}">‹ ${mName(prevYm)}</button>` : "<span></span>")}${raw(ym < t.slice(0, 7) ? html`<button type="button" class="lnk" data-calm="${nextYm}">${mName(nextYm)} ›</button>` : "")}</div></div>`;
  const sixHtml = html`<div class="card hbcard"><div class="hbct">Last 6 months</div><div class="hbmonths">${raw(months.map((m) => `<span>${m}</span>`).join(""))}</div>
    <div class="hbheat" aria-hidden="true">${raw(cells.map((c) => `<i class="${c.c}" title="${dayLabel(c.d, t)}"></i>`).join(""))}</div>
    <div class="hblegend">Off or paused <i class="free"></i> ${h.kind === "avoid" ? "Slipped" : "Missed"} <i class="missed"></i><i class="done"></i> ${h.kind === "avoid" ? "Clean" : "Done"}</div></div>`; const heatHtml = html`${raw(monthHtml)}${raw(sixHtml)}`;
  const weeks = Array.from({ length: 6 }, (_, i) => addDays(weekStart(t), -7 * i)).filter((w) => addDays(w, 6) >= h.start).map((w) => [w === weekStart(t) ? "This week" : dayLabel(w, t), weekScore([h], L, w, t)] as const).filter(([, v]) => v != null);
  const over = ended(h, t) || (!!h.goal && !h.completed && !h.stopped && goalState(L, h, t).complete), goingOn = !h.stopped && !h.completed && !ended(h, t), pz = goingOn ? pauseNow(h, t) : undefined, nowP = !!pz && pz.from <= t;
  const about = html`${h.kind === "amount" ? `${h.target} ${h.unit ?? ""} a day · ` : h.kind === "avoid" ? "to avoid · " : h.kind === "steps" ? `${String(h.target ?? 1)} of ${String(h.steps?.length ?? 0)} steps · ` : ""}${daysLabel(h)} · since ${dayLabel(h.start, t)}${h.goal && !h.completed ? (() => { const g = goalState(L, h, t); return g.complete ? "" : ` · day ${g.day}, ends ${dayLabel(g.ends, t)}`; })() : h.ends ? ` · till ${dayLabel(h.ends, t)}` : ""}`;
  const pOver = html`${raw(over ? html`<div class="card hbgoal"><b>${h.goal ? `🎉 All ${h.goal} days done.` : `Its last day was ${dayLabel(h.ends!, t)}.`}</b><div class="btns"><button class="btn pri sm" type="button" data-goaldone="${h.id}">What next?</button></div></div>` : "")}`,
    pPause = html`${raw(pz ? html`<div class="card hbcard hbmore hbpaused"><div><b>${nowP ? "Paused" : soonLabel(h, t)}</b><span class="note">${backLabel(pz)}</span></div><button class="btn" type="button" id="hbPause">Change</button>${raw(nowP ? html`<button class="btn pri" type="button" data-resume="${h.id}">Resume</button>` : "")}</div>` : "")}`,
    pActs = html`${raw(goingOn ? html`<div class="hbacts">${raw(!pz && canPause(h, t) ? '<button class="btn" type="button" id="hbPause"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>Pause</button>' : "")}<button class="btn" type="button" id="hbEdit">Edit</button><button class="btn" type="button" id="hbStop">${h.goal ? "Give up" : "Stop"}</button></div>` : "")}`,
    pOff = html`${raw(goingOn && !nowP && !h.slots?.length ? html`<div class="card hbcard hbmore"><div><b>${isOff(L, h, t) ? "Day off today" : "Day off or a note"}</b><span class="note">${isOff(L, h, t) ? `${logOn(r, h, t)?.off ?? ""}${offTill(L, h, t) > t ? ` till ${dayLabel(offTill(L, h, t), t)}` : ""}` : "For travel, a rest day, or a few words about today"}</span></div><button class="btn" type="button" data-more="${h.id}">${isOff(L, h, t) ? "Change" : "Add"}</button></div>` : "")}`,
    pTimer = html`${raw(goingOn && canTime(h) ? html`<div class="card hbcard hbmore"><div><b>Timer</b><span class="note">${h.timer ? timerLabel(h.timer) : "Stopwatch, countdown or intervals"}${timedOn(r, h, t) ? ` · ${timedOn(r, h, t)} min today` : ""}</span></div><a class="btn" href="#/habits/${encodeURIComponent(h.id)}/timer">Open</a></div>` : "")}`,
    pNotes = html`${raw(notes.length ? html`<div class="sh"><h3 aria-level="2">Notes</h3></div><div class="list hbnotes">${raw(notes.slice(0, notesAll ? 400 : 5).map((n) => html`<div class="row tap" data-cell="${n.d}" role="button" tabindex="0"><div class="main"><div class="s">${DN[dow(n.d)]!} ${dayLabel(n.d, t)}${n.off ? " · day off" : ""}</div><div class="t">${n.note!}</div></div></div>`).join(""))}</div>${raw(!notesAll && notes.length > 5 ? html`<button type="button" class="lnk" id="hbAllNotes">All ${String(notes.length)} notes</button>` : "")}` : "")}`,
    pWeeks = html`${raw(weeks.length ? html`<div class="sh"><h3 aria-level="2">Weekly score</h3></div><div class="card hbcard">${raw(weeks.map(([l, v]) => html`<div class="hbws"><span>${l}</span><div class="hbbar"><i style="width:${String(v)}%"></i></div><b>${String(v)}%</b></div>`).join(""))}</div>` : "")}`,
    pRemind = html`${raw(goingOn && !h.slots?.length ? html`<div class="card hbcard hbmore"><div><b>Reminder</b><span class="note">${(() => { const x = cleanRemind(h.remind); return x ? `${x.times.map(timeLabel).join(", ")}${x.days ? ` on ${daysLabel({ ...h, kind: "check", repeat: undefined, goal: undefined, days: x.days })}` : ""}, only if it isn't done yet${x.loud ? ", as an alarm" : ""}` : "None"; })()}</span></div><button class="btn" type="button" id="hbRemind">${h.remind ? "Change" : "Add"}</button></div>` : "")}`,
    pBack = html`<div class="btns" style="margin-top:16px"><button class="btn" type="button" id="hbBack">Back</button>${raw(goingOn ? "" : html`<button class="btn" type="button" id="hbEdit">Edit</button><button class="btn pri" type="button" id="hbRestart">Start again</button>`)}</div>`;
  const body = html`${raw(pOver)}
    ${raw(pPause)}
    ${raw(pActs)}
    ${raw(grid)}
    ${raw(pOff)}
    ${raw(pTimer)}
    ${raw(heatHtml)}
    ${raw(pNotes)}
    ${raw(pWeeks)}
    ${raw(pRemind)}
    ${raw(pBack)}`;
  if (isNew()) return newHabit({ title: h.goal ? "Days done" : h.kind === "avoid" ? "Without it" : "In a row", big: h.goal ? stats[0]![0]! : String(st), unit: h.goal ? `of ${h.goal} days` : wk ? `${per}${st === 1 ? "" : "s"}` : `day${st === 1 ? "" : "s"}`, about: about.replace(/ · /g, ", ").replace(/&amp;/g, "&"), lines: stats.slice(1).map(([v, l]): [string, string] => [l!, v!]), body: html`${raw(pOver)}${raw(pPause)}${raw(grid)}${raw(monthHtml)}${raw(pOff)}${raw(pTimer)}${raw(pRemind)}${raw(pActs)}${raw(sixHtml)}${raw(pWeeks)}${raw(pNotes)}<div class="card hbcard hbmore">${raw(ownButton(HABITS, h as Habit & OwnLook, h.name, guess(h.name, "🪷")))}<div><b>Picture</b><span class="note">Tap to pick another icon or colour</span></div></div>${raw(pBack)}` });
  return html`<div class="hbtitle">${raw(ownButton(HABITS, h as Habit & OwnLook, h.name, guess(h.name, "🪷")))}<div><h2>${h.name}</h2><div class="s">${raw(about)}</div></div></div>
    <div class="hbstats">${raw(stats.map(([v, l]) => html`<div class="card"><b>${v!}</b><span>${l!}</span></div>`).join(""))}</div>
    ${raw(body)}`;
}
const goalMissed = (L: Logs, h: Habit, t: Day): number => { let n = 0; for (let d = h.start; d < (h.completed ?? t); d = addDays(d, 1)) if (!doneOn(L, h, d) && !isOff(L, h, d)) n++; return n; };

function draw(root: HTMLElement): void {
  if (!ctx.store) { root.innerHTML = html`<section class="card"><h2>Habits</h2><p>Daily habits, amounts, a few times a week, things to avoid, and practices for a set number of days. Sign in to open it.</p></section>`; return; }
  const r = reader(), id = pageId(), h = id ? r.get<Habit>(HABITS, id) : undefined;
  const body = id === "stats" ? statsPage() : id === "week" ? weekPage() : h && !h.deleted ? (onTimer() && canTime(h) ? timerPage(h) : habitPage(r, h)) : todayPage(r);
  const scroll = window.scrollY;
  root.innerHTML = html`<div class="mv hbv"><div class="wrap" id="hbView">${raw(body)}</div></div>`;
  if (isNew() && root.querySelector(".o-pg")) document.body.dataset.drawn = "1"; else if (isNew()) delete document.body.dataset.drawn;
  if (!id) window.scrollTo(0, scroll);
}

function onTap(e: Event): void {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-day],[data-resume],#hbPause,#hbDone,[data-slot],[data-tick],[data-plus],[data-minus],[data-slip],[data-habit],[data-cell],[data-calm],[data-more],[data-steps],[data-todotick],[data-todoedit],[data-group],#hbSoon,#hbAllNotes,[data-goaldone],#addHabit,#hbStarters,#hbNudge,#hbPrev,#hbNext,#hbBack,#hbEdit,#hbStop,#hbRestart,#hbRemind,[data-tmode],#tmStart,#tmPause,#tmGo,#tmDone,#tmDrop,[data-span],[data-week],[data-tipyes],[data-tipno],#hbChal,#hbMNote");
  if (performance.now() < heldUntil) return;   // the finger lifting after a hold isn't a tap
  if (!el || !rootEl?.contains(el) || document.body.dataset.mod !== "habits" || (el as HTMLButtonElement).disabled) return;
  const d = el.dataset, r = reader(), t = today();
  if (statsTap(el, redraw)) return;
  const hOf = (x?: string): Habit | undefined => (x ? r.get<Habit>(HABITS, x) : undefined);
  if (d.day) { viewDay = d.day; return redraw(); }
  if (d.resume !== undefined) return resume(d.resume ? [hOf(d.resume)].filter((x): x is Habit => !!x) : habitsOf(r).filter((h) => canPause(h, t) && pausedOn(h, t) && (!group || h.group === group)));
  if (d.calm) { calMonth = d.calm; return redraw(); }
  if (el.id === "hbPrev") { viewDay = addDays(weekStart(t), -1); return redraw(); }
  if (el.id === "hbNext") { viewDay = t; return redraw(); }
  if (d.habit) { calMonth = ""; notesAll = false; location.hash = `#/habits/${encodeURIComponent(d.habit)}`; return; }
  if (d.goaldone) { const h = hOf(d.goaldone); if (h) goalDoneSheet(h); return; }
  if (d.more) { const h = hOf(d.more); if (h) dayMenu(h, pageId() ? t : viewDay); return; }
  if (d.steps) { const h = hOf(d.steps); if (h) stepsSheet(h, viewDay); return; }
  if (d.group !== undefined) { group = d.group; return redraw(); }
  if (el.id === "hbSoon") { soon = !soon; return redraw(); }
  if (d.todotick) { const i = todoOf(r, d.todotick); if (i) hbWrite([{ c: TODOS, r: tickTodo(i, doneOnDay(i, viewDay) ? viewDay : t) }]); return; }
  if (d.todoedit) return todoForm(d.todoedit);
  if (el.id === "hbAllNotes") { notesAll = true; return redraw(); }
  const L = logsOf(r);
  if (d.tick) { const h = hOf(d.tick); if (h && !hookTap(h, viewDay)) setValue(h, viewDay, valueOn(L, h, viewDay) >= 1 ? 0 : 1); return; }
  if (d.slip) { const h = hOf(d.slip); if (h) setValue(h, viewDay, valueOn(L, h, viewDay) >= 1 ? 0 : 1); return; }
  if (d.slot) { const h = hOf(d.slot); if (h && d.name) toggleSlot(h, viewDay, d.name); return; }
  if (d.plus) { const h = hOf(d.plus); if (h) setValue(h, viewDay, valueOn(L, h, viewDay) + 1); return; }
  if (d.minus) { const h = hOf(d.minus); if (h) setValue(h, viewDay, Math.max(0, valueOn(L, h, viewDay) - 1)); return; }
  if (el.id === "addHabit") return habitForm(undefined, "", group);
  if (el.id === "hbStarters") return starterSheet();
  if (el.id === "hbNudge") return nudgeSheet();
  const h = hOf(pageId());
  if (el.id === "hbBack") { location.hash = "#/habits"; return; }
  if (!h) return;
  if (onTimer() && timerTap(el, h, redraw)) return;
  if (el.id === "hbRemind") return remindSheet(h);
  if (el.id === "hbPause") return pauseSheet(h);
  if (el.id === "hbDone") return setValue(h, t, valueOn(L, h, t) >= 1 ? 0 : 1);
  if (d.cell) {
    if (h.slots?.length) return amountSheet(h, d.cell);
    // the squares are small on a phone: ask which, with big buttons, instead of flipping the one under the finger; the
    // same sheet for an amount, a day off, a note, and days still to come
    if (h.kind === "steps" && d.cell <= t && !isOff(L, h, d.cell) && !logOn(r, h, d.cell)?.note) return stepsSheet(h, d.cell);
    if (h.kind === "amount" || h.kind === "steps" || d.cell > t || isOff(L, h, d.cell) || !!logOn(r, h, d.cell)?.note || !el.closest(".hbmonth") || matchMedia("(pointer: coarse)").matches) return dayMenu(h, d.cell);
    setValue(h, d.cell, valueOn(L, h, d.cell) >= 1 ? 0 : 1); return;
  }
  if (el.id === "hbEdit") return habitForm(h.id);
  if (el.id === "hbStop") return askConfirm(h.goal ? `Give up "${h.name}"? What you did is kept under Stopped or finished.` : `Stop "${h.name}"? Its history is kept. For a break, use Pause: your days in a row stay.`, h.goal ? "Give up" : "Stop", () => { hbWrite([{ c: HABITS, r: { ...h, stopped: t } }]); toast(h.goal ? "Given up. It's kept under Stopped or finished." : "Stopped. Its history is kept."); location.hash = "#/habits"; });
  if (el.id === "hbRestart") {
    const again: Habit = { ...h, start: t, ...(h.ends ? { ends: addDays(t, Math.max(0, daysBetween(h.start, h.ends))) } : {}) }; delete again.pauses; delete again.stopped; delete again.completed; delete again.past;
    hbWrite([{ c: HABITS, r: again }]); toast(h.goal ? `${h.goal} days, from today` : "Started again from today"); return;
  }
}
/** Holding a row on the day's list: let go and a habit's day opens (done, a day off, a note); move while holding and the row is
 *  dragged to another place (approved screens 2 and 7, 24 Dec 2026). A right-click opens the day too. */
let heldUntil = 0, holdT = 0, hx = 0, hy = 0;
let grab: { el: HTMLElement; id: string; list: "habits" | "todos"; moving: boolean } | null = null;
const rowId = (row: Element | null | undefined): string => row?.querySelector<HTMLElement>("[data-habit]")?.dataset.habit ?? (row as HTMLElement | null)?.dataset.row ?? "";
function openHeld(id: string): boolean {
  const h = id ? reader().get<Habit>(HABITS, id) : undefined;
  if (!h || pageId()) return false;
  if (h.slots?.length) return false;   // its times are ticked one by one, from Records
  dayMenu(h, viewDay); return true;
}
/** Puts a row at `to` among those shown, keeping the places of the ones not shown (another group, another day). */
function place(list: "habits" | "todos", ids: string[], id: string, to: number): void {
  const r = reader(), was = ids.filter((x) => x !== id), next = was[to], prev = was[to - 1];
  const go = <T extends { id: string; order?: number }>(all: T[], c: string): void => {
    const rest = all.filter((x) => x.id !== id), at = next ? rest.findIndex((x) => x.id === next) : prev ? rest.findIndex((x) => x.id === prev) + 1 : 0;
    hbWrite(moved(all, id, at).map((x) => ({ c, r: x as unknown as Rec })));
  };
  if (list === "habits") go(habitsOf(r), HABITS); else go(todosOf(r).filter((i) => !i.doneOn || ids.includes(i.id)).sort(byOrder), TODOS);
}
function drop(): void {
  clearTimeout(holdT);
  const g = grab; grab = null; if (!g) return;
  g.el.classList.remove("hblift"); g.el.style.transform = "";
  if (!g.moving) { if (waiting) { waiting = false; redraw(); } return; }
  waiting = false;
  const rows = [...(g.el.parentElement?.querySelectorAll<HTMLElement>(":scope>.hbrow") ?? [])], ids = rows.map(rowId);
  place(g.list, ids, g.id, ids.indexOf(g.id)); redraw();
}
function onDown(e: PointerEvent): void {
  clearTimeout(holdT);
  const el = e.target as HTMLElement, row = el.closest<HTMLElement>(".hbrow"), list = row?.closest<HTMLElement>("[data-list]")?.dataset.list as "habits" | "todos" | undefined;
  if (e.button || document.body.dataset.mod !== "habits" || !row || !list || el.closest("button")) return;
  hx = e.clientX; hy = e.clientY;
  holdT = window.setTimeout(() => { grab = { el: row, id: rowId(row), list, moving: false }; row.classList.add("hblift"); heldUntil = performance.now() + 6e4; try { navigator.vibrate?.(12); } catch { /* */ } }, 450);
}
function onMove(e: PointerEvent): void {
  if (!grab) { if (Math.hypot(e.clientX - hx, e.clientY - hy) > 10) clearTimeout(holdT); return; }
  if (!grab.moving && Math.abs(e.clientY - hy) < 8) return;
  const { el } = grab; grab.moving = true; el.style.transform = "";
  // past the middle of the row before or after: trade places, then follow the finger from there
  const rowsBy = (up: boolean): HTMLElement | null => { let x = (up ? el.previousElementSibling : el.nextElementSibling) as HTMLElement | null; if (x && !x.classList.contains("hbrow")) x = null; return x; };
  for (let n = 0; n < 60; n++) {
    const up = rowsBy(true), dn = rowsBy(false), a = up?.getBoundingClientRect(), b = dn?.getBoundingClientRect();
    if (a && e.clientY < a.top + a.height / 2) up!.before(el); else if (b && e.clientY > b.top + b.height / 2) dn!.after(el); else break;
  }
  const me = el.getBoundingClientRect(); el.style.transform = `translateY(${String(Math.round(e.clientY - me.top - me.height / 2))}px)`;
  const edge = e.clientY < 90 ? -10 : e.clientY > innerHeight - 110 ? 10 : 0; if (edge) window.scrollBy(0, edge);
}
function onUp(e: PointerEvent): void {
  clearTimeout(holdT);
  if (!grab) return;
  const open = e.type === "pointerup" && !grab.moving && grab.list === "habits" ? grab.id : e.type === "pointerup" && !grab.moving ? `todo:${grab.id}` : "";
  heldUntil = performance.now() + 350; drop();
  if (open.startsWith("todo:")) todoForm(open.slice(5)); else if (open) openHeld(open);
}
/** While a row is held the page doesn't scroll under it. */
const onTouch = (e: TouchEvent): void => { if (grab && e.cancelable) e.preventDefault(); };
function onMenu(e: MouseEvent): void {
  const el = e.target as HTMLElement, row = el.closest(".hbrow");
  if (document.body.dataset.mod !== "habits" || !row) return;
  e.preventDefault();   // on a phone it comes with the hold itself, which waits for the finger to lift
  if (grab || performance.now() < heldUntil || document.querySelector("#mvLayer .sheet") || (e as PointerEvent).pointerType === "touch") return;
  clearTimeout(holdT); if (openHeld(rowId(row))) heldUntil = performance.now() + 350;
}
/** Alt with the up and down arrows moves a row, for a keyboard. */
function onArrow(e: KeyboardEvent): boolean {
  if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return false;
  const row = (e.target as HTMLElement).closest<HTMLElement>(".hbrow"), box = row?.closest<HTMLElement>("[data-list]"); if (!row || !box) return false;
  const ids = [...box.querySelectorAll<HTMLElement>(":scope>.hbrow")].map(rowId), id = rowId(row), to = ids.indexOf(id) + (e.key === "ArrowUp" ? -1 : 1);
  e.preventDefault(); if (to < 0 || to >= ids.length) return true;
  place(box.dataset.list as "habits" | "todos", ids, id, to);
  rootEl?.querySelector<HTMLElement>(`[data-habit="${CSS.escape(id)}"] .t,[data-todoedit="${CSS.escape(id)}"] .t`)?.focus(); return true;
}
function onKey(e: KeyboardEvent): void {
  if (onArrow(e)) return;
  const t = e.target as HTMLElement, el = e.defaultPrevented || t.closest("button,a,input,select,textarea") ? null : t.closest<HTMLElement>('[role="button"]');   // a button in a row does its own thing, and one page's listener is enough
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
  setReminderSource("habits", () => (hasPhone() ? [] : habitNotes(reader(), new Date())));   // the phone counts the nudge itself (HabitPhone)
  scheduleReminders();
  startPhone();
  startTimer();
}

export const habits: Module = {
  id: "habits",
  label: "Habits",
  icon: ICON,
  // in the new design a habit's page, its timer, Statistics and Your week have their own name and arrow
  title: () => { const id = isNew() ? pageId() : ""; return !id ? "Habits" : id === "stats" ? "Statistics" : id === "week" ? "Your week" : ctx.store?.get<Habit>(HABITS, id)?.name ?? "Habits"; },
  back: () => { const id = isNew() ? pageId() : ""; return !id ? "" : onTimer() ? `#/habits/${encodeURIComponent(id)}` : "#/habits"; },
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
      root.addEventListener("touchmove", onTouch, { passive: false });
    }
    if (grab) waiting = true; else draw(root);
  },
};
