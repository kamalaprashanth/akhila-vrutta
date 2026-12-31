/** The Statistics page, the Sunday look back, and their sheets (approved screens 6 and 12, 25 Dec 2026). */
import { html, raw } from "../../core/dom.ts";

import { guess, ownTile, type OwnLook } from "../../sun/own.ts";
import { closeModal, field, openSheet, toast, val } from "../../core/ui.ts";
import type { Rec } from "../../core/store.ts";
import { isNew } from "../../core/look.ts";
import { newStats, newWeek, type HabitStat, type WeekCell } from "../../orbit/habitpages.ts";
import { active, addDays, best, cellOn, streak, dayLabel, DN, dow, habitsOf, HABITS, logsOf, monthName, PREFS, weekStart, type Day, type Habit } from "./data.ts";
import { cleanRemind } from "./alerts.ts";
import { challengeState, lookBack, statsOf, sum, tally, tipTime, weekOf, type Challenge, type Span } from "./stats.ts";
import { hbWrite, reader, timeLabel, today } from "./index.ts";

let span: Span = "month";
const FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const tile = (h: Habit): string => (ownTile(h as Habit & OwnLook, guess(h.name, "🪷")));
const icon = (e: string): string => (ownTile({ id: "", icon: e } as OwnLook & { id: string }, e));
const pref = <T extends object>(id: string): (T & Rec) | undefined => { const x = reader().get<T & Rec & { deleted?: boolean }>(PREFS, id); return x && !x.deleted ? x : undefined; };
const line = (p: number): string => html`<div class="hbbar"><i style="width:${String(p)}%"></i></div>`;
/** Bars with their number under each: a list for a screen reader. */
const chart = (l: { pct: number | null; label: string; on: boolean }[], nums: boolean): string => html`<ul class="hbbars">${raw(l.map((b) => html`<li class="${b.on ? "on" : ""}"><span class="b" aria-hidden="true"><i style="height:${String(b.pct ?? 0)}%"></i></span>${raw(nums ? html`<b>${b.pct == null ? "–" : `${b.pct}%`}</b>` : "")}<span>${b.label}</span></li>`).join(""))}</ul>`;

export function statsPage(): string {
  const r = reader(), t = today(), s = statsOf(r, span, t), names: Record<Span, string> = { week: "Week", month: "Month", year: "Year", all: "All" }, heads: Record<Span, string> = { week: "Week by week", month: "Month by month", year: `Each month of ${t.slice(0, 4)}`, all: "Year by year" };
  const c = pref<Challenge>("challenge"), h = c ? r.get<Habit & { deleted?: boolean }>(HABITS, c.h) : undefined, st = c && h && !h.deleted && active(h, t) ? challengeState(logsOf(r), h, c.n, t) : null;
  const ym = t.slice(0, 7), note = pref<{ text: string }>(`note_${ym}`), old = r.all<Rec & { text?: string; deleted?: boolean }>(PREFS).filter((x) => x.id.startsWith("note_") && x.id !== `note_${ym}` && !x.deleted && x.text).sort((a, b) => b.id.localeCompare(a.id)).slice(0, 12);
  if (isNew()) {
    const L = logsOf(r), going = habitsOf(r).filter((x) => active(x, t)), unit = (x: Habit): string => (x.kind === "weekly" ? x.per ?? "week" : "day"), rate = (x: HabitStat): number => (x.due ? x.done / x.due : 0);
    const each = going.map((x): HabitStat => ({ id: x.id, name: x.name, streak: streak(L, x, t), best: best(L, x, t), unit: unit(x), ...tally(L, x, addDays(t, -29), t, t) })).filter((x) => x.due > 0).sort((a, b) => rate(b) - rate(a)), topOne = going.map((x) => ({ n: best(L, x, t), name: x.name, on: streak(L, x, t) >= best(L, x, t), unit: unit(x) })).filter((x) => x.n > 1).sort((a, b) => Number(a.unit !== "day") - Number(b.unit !== "day") || b.n - a.n)[0] ?? null;
    const known = s.bars.map((b) => b.pct).filter((x): x is number => x != null), diff = s.bars[s.bars.length - 1]?.pct != null && known.length > 1 ? known[known.length - 1]! - known[known.length - 2]! : null, name = (d: Day): string => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
    return newStats({ best: topOne, spans: (["week", "month", "year", "all"] as const).map((x) => [x, names[x], x === span]), label: s.period.label, score: s.score, diff, times: s.times, head: heads[span], bars: s.bars.map((b) => ({ label: b.label, full: b.label, pct: b.pct })), habits: each, groups: s.groups, challenge: st ? { name: h!.name, now: Math.min(st.now, c!.n), n: c!.n, left: st.left, reached: st.reached } : null, note: note?.text ?? "", month: name(`${ym}-01`), old: old.map((x) => ({ name: name(`${x.id.slice(5)}-01`), text: x.text! })), foot: `Days off aren't counted.${span === "week" ? "" : " A week of a habit asked for so many times a week counts in the month it ends."}` });
  }
  return html`<div class="hbtitle"><div><h2>Statistics</h2></div></div>
    <div class="hbpick s-keep" role="group" aria-label="How long">${raw((["week", "month", "year", "all"] as const).map((x) => html`<button type="button" class="btn ${x === span ? "on" : ""}" data-span="${x}" aria-pressed="${String(x === span)}">${names[x]}</button>`).join(""))}</div>
    <div class="hbstats"><div class="card"><b>${s.score == null ? "–" : `${s.score}%`}</b><span>${s.period.label}</span></div><div class="card"><b>${String(s.best)}</b><span>Best streak</span></div><div class="card"><b>${String(s.times)}</b><span>Times done</span></div></div>
    <div class="card hbcard"><div class="hbct">${heads[span]}</div>${raw(chart(s.bars.map((b, i) => ({ pct: b.pct, label: b.label, on: i === s.bars.length - 1 })), span !== "year"))}</div>
    ${raw(s.groups.length ? html`<div class="card hbcard"><div class="hbct">By group</div>${raw(s.groups.map((g) => html`<div class="hbgr"><div><b>${g.name}</b>${raw(line(g.pct))}</div><b>${String(g.pct)}%</b></div>`).join(""))}</div>` : "")}
    <div class="card hbcard hbmore">${raw(icon("🏆"))}<div><b>${st ? `Streak challenge: ${c!.n} days` : "Streak challenge"}</b><span class="note">${st ? `${h!.name} · ${st.reached ? "reached 🎉" : `${st.left} day${st.left === 1 ? "" : "s"} to go`}` : "Pick a habit and how many days in a row"}</span>${raw(st ? line(Math.min(100, Math.round((st.now / c!.n) * 100))) : "")}</div><button type="button" class="btn" id="hbChal">${st ? "Change" : "Start"}</button></div>
    <div class="card hbcard hbmore">${raw(icon("📝"))}<div><b>Monthly note</b><span class="note">${note?.text ? `“${note.text}”` : `What helped in ${new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long" })}?`}</span></div><button type="button" class="btn" id="hbMNote">${note?.text ? "Edit" : "Add"}</button></div>
    ${raw(old.length ? html`<div class="card hbcard"><div class="hbct">Earlier notes</div>${raw(old.map((x) => html`<div class="hbold"><span>${monthName(`${x.id.slice(5)}-01`)} ${x.id.slice(5, 9)}</span><p>${x.text!}</p></div>`).join(""))}</div>` : "")}
    <p class="note">Days off aren't counted. ${span === "week" ? "" : "A week of a habit asked for so many times a week counts in the month it ends."}</p>
    <div class="btns"><button class="btn" type="button" id="hbBack">Back</button><a class="btn" href="#/habits/week">Your week</a></div>`;
}

const weekShown = (): Day => { const x = location.hash.split("/")[3] ?? "", t = today(); return /^\d{4}-\d\d-\d\d$/.test(x) && x <= t ? weekStart(x) : lookBack(new Date(), t) ?? weekStart(t); };
export function weekPage(): string {
  const r = reader(), t = today(), w = weekOf(r, weekShown(), t), first = habitsOf(r).reduce((a, h) => (h.start < a ? h.start : a), t), going = w.to >= t, p = addDays(w.from, -7), n = addDays(w.from, 7);
  const d = (x: Day): string => `${DN[dow(x)]!} ${dayLabel(x, t)}`, range = `${DN[0]!} ${w.from.slice(0, 7) === w.to.slice(0, 7) ? String(+w.from.slice(8)) : dayLabel(w.from, t)} to ${d(w.to)}`, tip = w.tip, no = !!pref<{ off: true }>(`tip_${w.from}`);
  const and = (l: string[]): string => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)!}`);
  if (isNew()) {
    const L = logsOf(r), D = Array.from({ length: 7 }, (_, i) => addDays(w.from, i)), T = sum(w.habits), long = (x: Day): string => new Date(`${x}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long" }), o = tip && !no ? tipTime(tip.h) : null;
    const at = (h: Habit, x: Day): WeekCell => { const v = cellOn(L, h, x, t); return v === "done" ? "done" : v === "free" ? "free" : v === "future" ? "future" : v === "missed" ? "missed" : x === t && h.kind !== "weekly" ? "todo" : "off"; };
    return newWeek({ range: `${long(w.from)} to ${long(w.to)}`, prev: addDays(p, 6) >= first ? p : null, next: n <= t ? n : null, going, done: T.done, due: T.due, score: w.score, last: w.diff == null ? "" : w.diff === 0 ? "The same as the week before" : `${Math.abs(w.diff)} point${Math.abs(w.diff) === 1 ? "" : "s"} ${w.diff > 0 ? "up" : "down"} from the week before`,
      days: D.map((x, i) => ({ d: x, name: DN[i]!, n: +x.slice(8), share: w.bars[i] ?? null, today: x === t, hard: i === w.hard })), hard: w.hard == null ? "" : `${FULL[w.hard]!} was the hardest day${going ? " so far" : ""}${w.again ? ", as it was the week before" : ""}.`, habits: w.habits.map((x) => ({ id: x.h.id, name: x.h.name, cells: D.map((y) => at(x.h, y)), says: x.off ? `${x.off} day${x.off === 1 ? "" : "s"} off${x.why ? `, ${x.why.toLowerCase()}` : ""}` : x.due ? `${x.done} of ${x.due}` : "" })),
      tip: o && tip ? { id: tip.h.id, at: timeLabel(o.time), from: w.from, says: `${tip.h.kind === "avoid" ? "You slipped with" : "You missed"} ${tip.h.name} ${tip.missed.length === 7 ? "every day" : `on ${and(tip.missed.map((x) => FULL[dow(x)]!))}`}. ${o.earlier ? "An earlier reminder may help." : "A reminder may help."}` } : null });
  }
  return html`<div class="hbtitle"><div><h2>Your week</h2></div></div>
    <div class="hbhead"><button type="button" class="hbnav" data-week="${p}" aria-label="The week before" ${addDays(p, 6) >= first ? "" : "disabled"}>‹</button><span>${range}</span><button type="button" class="hbnav" data-week="${n}" aria-label="The week after" ${n <= t ? "" : "disabled"}>›</button></div>
    <div class="card hbcard"><div class="hbwk1"><b>${w.score == null ? "–" : `${w.score}%`}</b>${raw(w.diff == null ? "" : html`<span class="${w.diff > 0 ? "up" : ""}">${w.diff === 0 ? "The same as the week before" : `${Math.abs(w.diff)} point${Math.abs(w.diff) === 1 ? "" : "s"} ${w.diff > 0 ? "up" : "down"} from the week before`}</span>`)}</div>
      ${raw(chart(w.bars.map((b, i) => ({ pct: b == null ? null : Math.round(b * 100), label: DN[i]!.slice(0, 1), on: i === w.hard })), false))}
      ${raw(w.hard == null ? "" : html`<p class="note">${FULL[w.hard]!} was the hardest day${going ? " so far" : ""}${w.again ? ", as it was the week before" : ""}.</p>`)}</div>
    ${raw(w.habits.length ? html`<div class="card hblist"><h3 class="hbh" aria-level="2">Each habit</h3>${raw(w.habits.map((x) => html`<div class="hbrow">${raw(tile(x.h))}<div class="main" data-habit="${x.h.id}"><div class="t" role="button" tabindex="0">${x.h.name}</div>${raw(x.off ? html`<div class="s">${String(x.off)} day${x.off === 1 ? "" : "s"} off${x.why ? `: ${x.why.toLowerCase()}` : ""}</div>` : "")}${raw(line(x.due ? Math.round((x.done / x.due) * 100) : 0))}</div><b class="hbof">${x.due ? `${x.done} of ${x.due}` : "Off"}</b></div>`).join(""))}</div>` : html`<div class="card empty">No habits that week.</div>`)}
    ${raw(tip && !no ? (() => { const o = tipTime(tip.h); return html`<div class="card hbcard"><div class="hbct">One thing for next week</div><p>${tip.h.kind === "avoid" ? "You slipped with" : "You missed"} ${tip.h.name} ${tip.missed.length === 7 ? "every day" : `on ${and(tip.missed.map((x) => DN[dow(x)]!))}`}. ${o.earlier ? "An earlier reminder may help." : "A reminder may help."}</p><div class="hbtmb"><button type="button" class="btn pri" data-tipyes="${tip.h.id}">Remind at ${timeLabel(o.time)}</button><button type="button" class="btn" data-tipno="${w.from}">No thanks</button></div></div>`; })() : "")}
    <p class="note">Shows on Sunday evening. Past weeks stay here.</p>
    <div class="btns"><button class="btn" type="button" id="hbBack">Back</button><a class="btn" href="#/habits/stats">Statistics</a></div>`;
}
/** On the day's list from Sunday evening to Monday: the week is ready. */
export function weekCard(): string {
  const w = lookBack(new Date(), today()); if (!w || !habitsOf(reader()).some((h) => h.start <= addDays(w, 6))) return "";
  const s = weekOf(reader(), w, today()).score; if (s == null) return "";
  return html`<div class="card hbcard hbmore" id="hbWeekCard"><div><b>Your week: ${String(s)}%</b><span class="note">A look back, and one thing for next week</span></div><a class="btn" href="#/habits/week/${w}">Open</a></div>`;
}

function challengeSheet(): void {
  const t = today(), l = habitsOf(reader()).filter((h) => active(h, t) && h.kind !== "weekly" && !h.goal), c = pref<Challenge>("challenge"); if (!l.length) return toast("Add a habit first.");
  const N = [7, 21, 30, 50, 100, 365], n0 = c?.n ?? 21;
  openSheet("Streak challenge", html`<p class="note" style="margin-top:0">So many days in a row of one habit. Days off don't break it.</p>${raw(field(["chh", "Habit", "select", { value: c?.h ?? l[0]!.id, options: l.map((h): [string, string] => [h.id, h.name]) }]))}${raw(field(["chn", "Days in a row", "select", { value: String(n0), options: [...new Set([...N, n0])].sort((a, b) => a - b).map((n): [string, string] => [String(n), `${n} days`]) }]))}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button>${raw(c ? '<button class="btn danger" id="dl" type="button">End it</button>' : "")}</div>`, (s) => {
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
    s.querySelector<HTMLElement>("#sv")!.onclick = () => { const h = val("chh"), n = Number(val("chn")); closeModal(); hbWrite([{ c: PREFS, r: { id: "challenge", h, n } as unknown as Rec }]); toast("Good luck"); };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => { closeModal(); hbWrite([{ c: PREFS, id: "challenge", r: null }]); });
  });
}
function noteSheet(): void {
  const id = `note_${today().slice(0, 7)}`, n = pref<{ text: string }>(id);
  openSheet("Monthly note", html`<label class="f"><span class="hblab">What helped, what didn't</span><textarea id="mnText" rows="4" maxlength="600">${n?.text ?? ""}</textarea></label><div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
    s.querySelector<HTMLElement>("#sv")!.onclick = () => { const text = s.querySelector<HTMLTextAreaElement>("#mnText")!.value.trim(); closeModal(); if (text || n) hbWrite([text ? { c: PREFS, r: { id, text } as unknown as Rec } : { c: PREFS, id, r: null }]); };
  });
}
/** A tap on either page; true when it was theirs. */
export function statsTap(el: HTMLElement, redraw: () => void): boolean {
  const d = el.dataset;
  if (d.span) { span = d.span as Span; redraw(); return true; }
  if (d.week) { location.hash = `#/habits/week/${d.week}`; return true; }
  if (el.id === "hbChal") { challengeSheet(); return true; }
  if (el.id === "hbMNote") { noteSheet(); return true; }
  if (d.tipno) { hbWrite([{ c: PREFS, r: { id: `tip_${d.tipno}`, off: true } as unknown as Rec }]); return true; }
  if (d.tipyes) {
    const h = reader().get<Habit>(HABITS, d.tipyes); if (!h) return true;
    const { time } = tipTime(h), x = cleanRemind({ ...(h.remind ?? {}), times: [time, ...(h.remind?.times.slice(1) ?? [])] });
    hbWrite([{ c: HABITS, r: { ...h, remind: x } }, { c: PREFS, r: { id: `tip_${weekShown()}`, off: true } as unknown as Rec }]); toast(`${h.name}: reminder at ${timeLabel(time)}`); return true;
  }
  return false;
}
