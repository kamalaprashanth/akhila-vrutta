/** Life › Habits in the new design (round "Life", approved 31 Dec 2026): how much of today is done, the list, the week, and what else is there. */
import { html, raw } from "../core/dom.ts";
import { panel, row, section, segments, stat, tile } from "./parts.ts";

export interface DayBar { d: string; name: string; n: number; share: number | null; on: boolean; today: boolean; future: boolean; says: string }
export interface HabitDay {
  /** "Today", "Yesterday", "Wed 30 Dec" */ day: string; date: string; done: number; due: number; off: number; best: string; week: string; last: string; thisWeek: boolean;
  bars: DayBar[]; groups: string[]; group: string; look: string; finished: string; rows: string; paused: string; todos: string; ahead: string; stopped: string; empty: string; nudge: string; hint: string; any: boolean;
}
/** Seven days, each a bar as full as its habits are done. */
export const weekBars = (l: DayBar[]): string => `<div class="o-panel o-wk">${l.map((b) => html`<button type="button" class="o-wkd${b.on ? " on" : ""}" data-day="${b.d}"${raw(b.future ? " disabled" : "")} aria-pressed="${String(b.on)}" aria-label="${b.says}"><span>${b.today ? "Today" : b.name}</span><b>${String(b.n)}</b><i><i style="height:${String(Math.round((b.share ?? 0) * 100))}%"></i></i><span>${b.share == null ? "" : `${Math.round(b.share * 100)}%`}</span></button>`).join("")}</div>`;
/** A rows' list that can still be held and dragged. */
const list = (body: string, kind = ""): string => `<div class="o-panel o-hbl"${kind ? ` data-list="${kind}"` : ""}>${body}</div>`;
export function newHabits(x: HabitDay): string {
  const L: string[] = [], R: string[] = []; let n = 1;
  if (x.any) L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">${x.day}, ${x.date}</p><p class="o-fig">${String(x.done)} of ${String(x.due)} <small>done</small></p>${raw(x.due ? `<div style="margin:12px 0 6px">${segments(x.done, x.due)}</div>` : "")}${raw((x.best ? stat("Best streak now", x.best) : "") + stat(x.thisWeek ? "This week so far" : "That week", x.week) + (x.thisWeek ? stat("Last week", x.last) : "") + (x.off ? stat("On a day off", String(x.off), { sub: "Not counted against you" }) : ""))}</section>`);
  if (x.look) L.push(`<div class="o-sec" style="--n:${n++}"><div class="o-old">${x.look}</div></div>`);
  if (x.finished) L.push(`<div class="o-sec" style="--n:${n++}"><div class="o-old">${x.finished}</div></div>`);
  if (x.groups.length) L.push(html`<div class="o-ord o-chips" style="--n:${String(n++)}" role="group" aria-label="Group">${raw(["", ...x.groups].map((g) => html`<button type="button" class="o-pick1" data-group="${g}" aria-pressed="${String(g === x.group)}">${g || "All"}</button>`).join(""))}</div>`);
  L.push(section(x.day, x.rows ? list(x.rows, "habits") : `<div class="o-old">${x.empty}</div>`, { countHtml: '<button type="button" class="o-link" id="addHabit">Add ›</button>', n: n++ }));
  if (x.todos) L.push(section("To do", list(x.todos, "todos"), { n: n++ }));
  if (x.paused) L.push(section("Paused", list(x.paused), { n: n++ }));
  if (x.ahead) L.push(`<div class="o-sec" style="--n:${n++}">${list(x.ahead)}</div>`);
  if (x.hint) L.push(html`<p class="o-mut" style="padding:0 6px;--n:${String(n++)}">${x.hint}</p>`);
  R.push(section(x.thisWeek ? "This week" : "Last week", weekBars(x.bars), { countHtml: html`<button type="button" class="o-link" id="${x.thisWeek ? "hbPrev" : "hbNext"}">${x.thisWeek ? "‹ Last week" : "This week ›"}</button>`, n: n++ }));
  R.push(section("More", panel(...(x.any ? [row("Statistics and challenge", { tile: tile("bars", "blue"), sub: "Your best runs, month and year", href: "#/habits/stats" }), row("Your week", { tile: tile("cal", "amber"), sub: "A look back, and one thing for next week", href: "#/habits/week" })] : []), html`<button type="button" class="o-row" id="hbNudge">${raw(tile("bell", "pink"))}<span class="o-grow"><span class="o-name">Evening reminder</span><span class="o-mut">${x.nudge}</span></span></button>`), { n: n++ }));
  if (x.stopped) R.push(`<details class="o-more" style="--n:${n++}"><summary>Stopped or finished</summary><div class="o-old" style="margin-top:12px">${x.stopped}</div></details>`);
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
/** One habit's page: its streak at the top, then its own parts in the new panels. */
export function newHabit(x: { title: string; big: string; unit: string; about: string; lines: [string, string][]; body: string }): string {
  return `<div class="o-pg"><div class="o-cols two"><div class="o-col">${html`<section class="o-panel o-total o-sec"><p class="o-lbl">${x.title}</p><p class="o-fig">${x.big} <small>${x.unit}</small></p><p class="o-mut">${x.about}</p>${raw(x.lines.map(([a, b]) => stat(a, b)).join(""))}</section>`}</div><div class="o-col"><div class="o-sec o-old" style="--n:2">${x.body}</div></div></div></div>`;
}
