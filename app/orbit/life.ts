/** Life's first page (new design). In Sunrise its address goes to All. */
import type { Module } from "../modules/types.ts";
import { isNew } from "../core/look.ts";
import { panel, row, section, tile, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";

const ALL: [string, string, string, Icon, Tint][] = [["#/habits", "Habits", "Today's habits, streaks and your week", "check", "pink"], ["#/records", "Records", "A journal for each person: readings, visits, routines", "note", "blue"], ["#/docs", "Documents", "Papers, IDs and what's expiring", "file", "amber"], ["#/household", "Household", "Jobs due, appliances, vehicles, lists", "house", "aqua"], ["#/calendar", "Calendar", "Bills, family days, festivals and home jobs", "cal", "blue"]];
export const life: Module = {
  id: "life", label: "Life", icon: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.500A4 4 0 0 1 19 10c0 5.500-7 10-7 10z", hidden: true,
  render(root) {
    if (!isNew()) { location.replace("#/more"); return; }
    root.innerHTML = `<div class="o-pg">${section("Everything in Life", panel(...ALL.map(([href, name, sub, icon, tint]) => row(name, { sub, tile: tile(icon, tint), href }))))}</div>`;
  },
};
