/** Life's first page (new design, round "Life", approved 31 Dec 2026): today's habits as the ring, the week, what's coming up, and everything in Life. In Sunrise its address goes to All. */
import { html } from "../core/dom.ts";
import { ctx } from "../core/app.ts";
import type { Module } from "../modules/types.ts";
import { isNew } from "../core/look.ts";
import { active, addDays, dayLabel, dayOf, dayShare, DN, habitsOf, leftList, logsOf, streak, todayCount, weekStart, type Reader } from "../modules/habits/data.ts";
import { attention, docCount } from "../modules/documents/data.ts";
import { dueRows } from "../modules/household/data.ts";
import { names } from "../modules/records/data.ts";
import { items } from "../modules/today/index.ts";
import { weekBars } from "./habits.ts";
import { due, gold, hero, over, panel, quiet, row, section, share, tile, type Tint } from "./parts.ts";
import { restHero } from "./rest.ts";
import type { Icon } from "./icons.ts";

const PIC: Record<string, [Icon, Tint]> = { Home: ["house", "aqua"], Papers: ["file", "amber"], Family: ["heart", "pink"], Records: ["book", "blue"], Health: ["med", "pink"] };
const some = (l: string[], n = 3): string => (l.length > n ? `${l.slice(0, n).join(", ")} and ${l.length - n} more` : l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]!}` : l[0] ?? "");
function page(): string {
  const r: Reader = { all: (c) => ctx.store?.all(c) ?? [], get: (c, id) => ctx.store?.get(c, id) }, t = dayOf(new Date()), H = habitsOf(r), LG = logsOf(r), c = todayCount(H, LG, t), left = leftList(H, LG, t, t).map((h) => h.name), ws = weekStart(t);
  const going = H.filter((h) => active(h, t)), run = going.filter((h) => h.kind !== "weekly" && !h.goal).map((h) => streak(LG, h, t)).sort((a, b) => b - a)[0] ?? 0;
  const top = hero("life", share(c.due ? c.done / c.due : 0, html`<p class="o-lbl">Habits today</p><p class="o-fig">${String(c.done)} of ${String(c.due)}</p><p class="o-lbl two">done</p>`, `${c.done} of ${c.due} habits done today`), html`<span class="o-key">${left.length ? `Left today: ${some(left, 2)}` : c.due ? "Everything is done for today" : "Nothing asked for today"}</span>`, gold(going.length ? "See today's habits" : "Start with a few habits", "", "#/habits"));
  const soon = items(r as never, t, 7).filter((x) => x.area !== "Money" && x.area !== "Habit"), L: string[] = [], R: string[] = [];
  if (H.length) L.push(section("This week", weekBars(Array.from({ length: 7 }, (_, k) => { const x = addDays(ws, k); return { d: x, name: DN[k]!, n: +x.slice(8, 10), share: x > t ? null : dayShare(H, LG, x, t), on: x === t, today: x === t, future: x > t, says: `${DN[k]} ${dayLabel(x, t)}` }; })), { link: "Habits", href: "#/habits", n: 1 }));
  L.push(section("Coming up", panel(...(soon.length ? soon.slice(0, 6).map((x) => { const w = x.late ? (x.sub.split(" · ").pop() ?? "Late").replace(/^./, (y) => y.toUpperCase()) : x.date === t ? "Today" : x.date === addDays(t, 1) ? "Tomorrow" : new Date(`${x.date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }); return row(x.title, { tile: tile(...(PIC[x.area] ?? PIC.Home!)), subHtml: x.late ? over(w) : x.date <= addDays(t, 3) ? due(w) : html`<span>${w}</span>`, href: x.href }); }) : [quiet("Nothing in the next 7 days.")])), { ...(soon.length > 6 ? { link: `See all ${soon.length}`, href: "#/calendar" } : {}), n: 2 }));
  const who = names(r as never).map((n) => n.name), att = attention(r as never, t), jobs = dueRows(r as never, t).filter((x) => x.date <= addDays(t, 7)), papers = docCount(r as never);
  const ALL: [string, string, string, Icon, Tint][] = [["#/habits", "Habits", run ? `Best streak now: ${run} day${run === 1 ? "" : "s"}` : "Today's habits, streaks and your week", "check", "pink"], ["#/records", "Records", who.length ? some(who) : "A journal for each person", "book", "blue"], ["#/docs", "Documents", att.length ? `${att.length} need${att.length === 1 ? "s" : ""} a look: ${att[0]!.title}` : papers ? `${papers} paper${papers === 1 ? "" : "s"}` : "Papers, IDs and what's ending", "file", "amber"], ["#/household", "Household", jobs.length ? `${jobs.length} due this week: ${some(jobs.map((x) => x.title), 2)}` : "Jobs, appliances, vehicles, lists", "house", "aqua"], ["#/calendar", "Calendar", "Bills, family days and home jobs", "cal", "blue"]];
  R.push(section("Everything in Life", panel(...ALL.map(([href, name, sub, icon, tint]) => row(name, { sub, tile: tile(icon, tint), href }))), { n: 3 }));
  return `<div class="o-pg"><div class="o-cols"><div class="o-col">${top}</div><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
let root0: HTMLElement | null = null;
export const life: Module = {
  id: "life", label: "Life", icon: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.500A4 4 0 0 1 19 10c0 5.500-7 10-7 10z", hidden: true,
  render(root) {
    if (!isNew()) { location.replace("#/more"); return; }
    root.innerHTML = ctx.store ? page() : `<div class="o-pg">${panel(quiet("Life opens once the app is unlocked."))}</div>`; restHero(root);
    if (root0 !== root) { root0 = root; root.addEventListener("click", (e) => { if (document.body.dataset.mod === "life" && (e.target as HTMLElement).closest(".o-wkd")) location.hash = "#/habits"; }); }
  },
};
