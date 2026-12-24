import { BAR_PIC, pic } from "../../sun/parts.ts";
/**
 * More (revamp Phase 4 · shell, approved 10 Dec 2026): the fifth place in the bottom bar. Every section that isn't
 * in the bar (Household, Calendar, Health on the website, Profile and Family), then Settings, Help and Lock now.
 * Replaces the side menu and the Menu tab on the phone.
 */
import type { Module } from "../types.ts";
import { html, raw } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import { sunOn } from "../../core/look.ts";
import { dockTabs, barLabel } from "../../core/bar.ts";
import "../../core/features.ts";   // __HEALTH__

const ICON = "M5 12h.01M12 12h.01M19 12h.01";
const svg = (d: string): string => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
/** The sections under More, in order (the website adds Health). */
export const MORE_SECTIONS: { id: string; label: string; sub: string; icon: string }[] = [
  { id: "household", label: "Household", sub: "Jobs due, appliances, vehicles, lists", icon: "M4 11l8-7 8 7v9H4zM10 20v-5h4v5" },
  { id: "calendar", label: "Calendar", sub: "Family days, tithi, bills in the next 30 days", icon: "M4 6h16v14H4zM4 10h16M9 3v4M15 3v4" },
  ...(__HEALTH__ ? [{ id: "health", label: "Health", sub: "Readings, lab reports, medicines, check-ups", icon: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" }] : []),
  { id: "records", label: "Records", sub: "Your own journal for each name: headings, dates, files", icon: "M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7" },
  { id: "profile", label: "Profile and Family", sub: "About you, income & tax, your family space", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" },
];
export const MORE_APP = [
  { id: "settings", label: "Settings", sub: "Unlock, backup, Money, your data", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.5-1.5L17 5l-3-1-1 2h-2l-1-2-3 1 .5 1.8L6 8.3 4 8l-1 3 2 1-2 1 1 3 2-.3 1.5 1.5L7 19l3 1 1-2h2l1 2 3-1-.5-1.8 1.5-1.5 2 .3 1-3z" },
  { id: "help", label: "Help", sub: "How things work, questions, words used", icon: "M12 17h.01M9.1 9a3 3 0 1 1 4.4 2.6c-.9.5-1.5 1.1-1.5 2.4M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" },
];
/** The new look's bar holds three places: Home, Money, Habits or Documents not among them are listed here. */
const MAIN: { id: string; sub: string; icon: string }[] = [
  { id: "today", sub: "What's due, and your money today", icon: "M4 13h7V4H4zM13 20h7v-9h-7zM4 20h7v-5H4zM13 9h7V4h-7z" },
  { id: "money", sub: "Balances, bills, loans, investments", icon: "M3 6h18v14H3zM3 10h18M16 15h2" },
  { id: "habits", sub: "Today's habits and streaks", icon: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM8.5 12.5l2.5 2.5 4.5-5" },
  { id: "docs", sub: "Papers, IDs and what's expiring", icon: "M7 3h7l4 4v14H7zM14 3v4h4" },
];
const moved = (): string => (sunOn() ? MAIN.filter((x) => !dockTabs().includes(x.id)).map((x) => row({ ...x, label: barLabel(x.id) })).join("") : "");
const row = (x: { id: string; label: string; sub: string; icon: string }): string =>
  html`<a class="row morow" href="#/${x.id}" data-more="${x.id}">${raw(sunOn() ? pic(BAR_PIC[x.id] ?? ({ settings: "gear", help: "chat" } as Record<string, string>)[x.id] ?? "star", 46) : html`<span class="moic">${raw(svg(x.icon))}</span>`)}<span class="main"><span class="t">${x.label}</span><span class="s">${x.sub}</span></span><span class="chev" aria-hidden="true">›</span></a>`;

export const more: Module = {
  id: "more",
  label: "More",
  icon: ICON,
  hidden: true,
  title: () => (sunOn() ? "Everything" : "More"),
  render(root) {
    const locks = ctx.session && ctx.session.mode !== "remember";
    root.innerHTML = html`<div class="more">
      <h2 class="molbl">Sections</h2><div class="card list mocard">${raw(moved() + MORE_SECTIONS.map(row).join(""))}</div>
      <h2 class="molbl">App</h2><div class="card list mocard">${raw(MORE_APP.map(row).join(""))}</div>
      ${raw(locks ? `<button type="button" class="btn molock" id="moLock">Lock now</button>` : "")}
    </div>`;
    root.querySelector("#moLock")?.addEventListener("click", () => location.reload());
  },
};
