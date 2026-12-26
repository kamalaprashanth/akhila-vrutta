/** Pausing a habit, or all of them (approved screens 7 and 8, 26 Dec 2026): for some days, till a date, or until it's resumed. */
import { html, raw } from "../../core/dom.ts";
import { closeModal, field, openSheet, toast, val } from "../../core/ui.ts";
import { addDays, canPause, DN, doneOn, dow, goalState, HABITS, habitsOf, logsOf, missedIn, monthName, pastPause, pauseNow, pausedOn, resumed, streak, withPause, type Day, type Habit, type Pause } from "./data.ts";
import { hbWrite, reader, today } from "./index.ts";

const FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const short = (d: Day): string => `${DN[dow(d)]!} ${String(+d.slice(8))} ${monthName(d)}`;
/** "Back on Sat 2 Jan", or that it waits for you. */
export const backLabel = (p: Pause): string => (p.to ? `Back on ${short(addDays(p.to, 1))}` : "Until you resume it");
/** A pause that hasn't begun: "Pauses tomorrow". */
export const soonLabel = (h: Habit, t: Day): string => { const p = pauseNow(h, t); return p && p.from > t ? `Pauses ${p.from === addDays(t, 1) ? "tomorrow" : `on ${short(p.from)}`}` : ""; };

export function resume(list: Habit[]): void {
  const t = today(); if (!list.length) return;
  hbWrite(list.map((h) => ({ c: HABITS, r: resumed(h, t) }))); toast(list.length === 1 ? `${list[0]!.name} is back on` : `${list.length} habits are back on`);
}

const LONG: [string, string][] = [["3", "3 days"], ["7", "1 week"], ["14", "2 weeks"], ["date", "Till a date"], ["open", "Until I resume"]];
const DAY = /^\d{4}-\d\d-\d\d$/;
/** From today or tomorrow, or from an earlier day (27 Dec 2026): a break already over counts too. */
export function pauseSheet(h: Habit): void {
  const r = reader(), t = today(), L = logsOf(r), was = pauseNow(h, t), now = pausedOn(h, t), others = habitsOf(r).filter((x) => x.id !== h.id && canPause(x, t)), yday = addDays(t, -1);
  // already done today: it starts tomorrow, unless you say today
  let long = now && was ? (was.to ? "date" : "open") : "7", from = now ? "early" : was && was.from > t ? was.from : h.kind !== "avoid" && doneOn(L, h, t) ? addDays(t, 1) : t, all = false;
  // an earlier day starts where the last missed stretch did
  let first = yday; if (h.kind !== "avoid") while (first > h.start && !doneOn(L, h, addDays(first, -1))) first = addDays(first, -1);
  if (first < addDays(t, -60)) first = addDays(t, -7) > h.start ? addDays(t, -7) : h.start;
  const back = h.start < t;
  openSheet(now ? `${h.name}: paused` : `Pause ${h.name}`, html`<div id="paFrom" ${now ? "hidden" : ""}><div class="hblab">From</div><div class="hbpick" role="group" aria-label="From">${raw([[t, "Today"], [addDays(t, 1), "Tomorrow"], ...(was && was.from > addDays(t, 1) ? [[was.from, short(was.from)]] : []), ...(back || now ? [["early", "Earlier day"]] : [])].map(([k, l]) => html`<button type="button" class="btn" data-from="${k!}">${l!}</button>`).join(""))}</div></div>
    <div id="paFirst" hidden>${raw(field(["pafirst", "First day paused", "date", { value: now && was ? was.from : first }]))}</div>
    <div class="hblab">For how long</div><div class="hbpick" role="group" aria-label="For how long">${raw(LONG.map(([k, l]) => html`<button type="button" class="btn" data-long="${k}">${l}</button>`).join(""))}</div>
    <div id="paTill" hidden>${raw(field(["patill", "Last day paused", "date", { value: was?.to ?? addDays(from === "early" ? t : from, 6) }]))}</div>
    <div class="hbprev hbpause" aria-live="polite"><b id="paBack"></b><span id="paSay"></span></div>
    ${raw(others.length ? html`<label class="opt hbopt"><input type="checkbox" id="paAll"><div><b>All my habits</b><span>For a trip or when you're unwell. Not the ones with times from Records.</span></div></label>` : "")}
    <div class="btns"><button class="btn pri" id="sv" type="button">${now ? "Save" : "Pause"}</button>${raw(was ? html`<button class="btn" id="paGo" type="button">${now ? "Resume" : "Don't pause"}</button>` : "")}<button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    const $ = <T extends HTMLElement>(id: string): T => s.querySelector<T>(`#${id}`)!;
    const start = (): Day => (from === "early" ? val("pafirst") : from), last = (): Day | undefined => (long === "open" ? undefined : long === "date" ? val("patill") : DAY.test(start()) ? addDays(start(), +long - 1) : "");
    /** What's wrong with the days picked; "" when nothing. */
    const wrong = (): string => {
      const a = start(), b = last();
      if (!DAY.test(a) || (from === "early" && (a < h.start || a > t))) return a && a < h.start ? `It started on ${short(h.start).slice(4)}` : "Pick its first day paused, up to today";
      return b !== undefined && (!DAY.test(b) || b < a) ? "Pick its last day paused, from the day it starts" : "";
    };
    /** The habit with this pause: one already over leaves the others alone; changing the one going on puts it in its place. */
    const paused = (x: Habit): Habit => {
      const a = start() < x.start ? x.start : start(), b = last(), base = x.id === h.id && now ? { ...x, pauses: (x.pauses ?? []).filter((p) => p !== was) } : x;
      return b !== undefined && b < a ? x : b !== undefined && b < t ? pastPause(base, a, b) : withPause(base, a, b);
    };
    const paint = (): void => {
      const mark = (a: string, on: string): void => s.querySelectorAll<HTMLElement>(`[data-${a}]`).forEach((b) => { const x = b.dataset[a] === on; b.classList.toggle("on", x); b.setAttribute("aria-pressed", String(x)); });
      mark("long", long); mark("from", from); $("paTill").hidden = long !== "date"; $("paFirst").hidden = from !== "early";
      const bad = wrong(), a = start(), to = last(), next = to && !bad ? addDays(to, 1) : "", over = !!to && !bad && to < t, yr = (d: Day): string => (d.slice(0, 4) === t.slice(0, 4) ? "" : ` ${d.slice(0, 4)}`);
      $("paBack").textContent = bad || (over ? (a === to ? `Paused on ${short(a).slice(4)}` : `Paused ${short(a).slice(4)} to ${short(to!).slice(4)}`) + yr(to!) : next ? `Back on ${FULL[dow(next)]!}, ${short(next).slice(4)}${yr(next)}` : "Off until you tap Resume");
      if (bad) { $("paSay").textContent = ""; return; }
      const h2 = paused(h), n = streak(L, h2, t), miss = a < t ? missedIn(L, h, a, to ?? t, t) : 0, one = n && h.kind !== "weekly" ? `Your ${n} day${n === 1 ? "" : "s"} ${h.kind === "avoid" ? "without stay" : "in a row stay"}. ` : "", g = h.goal ? goalState(L, h2, t) : null;
      const what = a < t ? `${miss ? `${miss} missed day${miss === 1 ? " is" : "s are"} no longer counted. ` : ""}Days you ${h.kind === "avoid" ? "slipped" : "ticked"} stay. ` : "";
      $("paSay").textContent = `${all ? `Days in a row stay. ${a < t ? "Missed days since then are no longer counted." : ""}` : what + one}${over ? "" : `${all && a < t ? " " : ""}Paused days aren't counted in the score, and there are no reminders.`}${!all && g && to && !g.complete ? ` Its ${h.goal} days then end on ${short(g.ends).slice(4)}.` : !all && h.ends ? ` Its last day stays ${short(h.ends).slice(4)}.` : ""}`;
    };
    s.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-long],[data-from]"); if (!b) return;
      if (b.dataset.long) long = b.dataset.long;
      if (b.dataset.from) { if (b.dataset.from === "early" && from !== "early") { long = "date"; $<HTMLInputElement>("f_patill").value = yday; } from = b.dataset.from; }
      paint();
    });
    for (const x of ["f_patill", "f_pafirst"]) $(x).addEventListener("input", paint);
    s.querySelector("#paAll")?.addEventListener("change", () => { all = $<HTMLInputElement>("paAll").checked; paint(); });
    paint();
    $("cx").onclick = closeModal;
    s.querySelector<HTMLElement>("#paGo")?.addEventListener("click", () => { closeModal(); resume([h]); });
    $("sv").onclick = () => {
      const bad = wrong(); if (bad) return toast(`${bad}.`);
      const to = last(), them = all ? [h, ...others] : [h], ops = them.map((x) => ({ c: HABITS, r: paused(x) }));
      closeModal(); hbWrite(ops);
      toast(to && to < t ? `Paused days saved${all ? ` for ${them.length} habits` : ""}` : `${all ? `${them.length} habits` : h.name} paused${to ? ` till ${short(to).slice(4)}` : ""}`);
    };
  });
}
