/**
 * The new design's frame: four places that are always in the same spot (the bar on a phone, the rail on a laptop), the
 * place's pages as a row of tabs, and the header with Search and Me. The addresses are the app's own, the same in both designs.
 */
import { html, raw } from "../core/dom.ts";
import { ctx } from "../core/app.ts";
import { userName } from "../core/firebase.ts";
import type { Module } from "../modules/types.ts";
import { ic, type Place, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";

export interface Spot { place: Place | "me"; /** the tab that's lit */ tab?: string }
interface Tab { id: string; label: string; href: string }
const T = (id: string, label: string, href: string): Tab => ({ id, label, href });
export const PLACES: { id: Place; label: string; href: string; icon: Icon; tint: Tint; tabs: Tab[] }[] = [
  { id: "today", label: "Today", href: "#/today", icon: "sunn", tint: "amber", tabs: [] },
  { id: "money", label: "Money", href: "#/money/home", icon: "rupee", tint: "aqua", tabs: [T("home", "Overview", "#/money/home"), T("activity", "Entries", "#/money/activity"), T("plan", "Bills and plan", "#/money/plan"), T("banks", "Banks and cards", "#/money/banks"), T("insights", "Insights", "#/money/insights")] },
  { id: "wealth", label: "Wealth", href: "#/money/wealth", icon: "bars", tint: "blue", tabs: [T("wealth", "Overview", "#/money/wealth"), T("invest", "Investments", "#/money/invest"), T("loans", "Loans", "#/money/loans"), T("props", "Property", "#/money/props"), T("taxes", "Tax", "#/money/taxes")] },
  { id: "life", label: "Life", href: "#/life", icon: "heart", tint: "pink", tabs: [T("life", "Life home", "#/life"), T("habits", "Habits", "#/habits"), T("records", "Records", "#/records"), T("docs", "Documents", "#/docs"), T("household", "Household", "#/household"), T("calendar", "Calendar", "#/calendar")] },
];
/** Which of Money's pages belong to Wealth, and the tab each lights. */
const WEALTH: Record<string, string> = { updates: "invest",
  epf: "invest", ppf: "invest", nps: "invest", npsyears: "invest", kite: "invest", kitemoney: "invest", kiteold: "invest", kitediv: "invest", kiteadded: "invest", kitelinks: "invest", kitepath: "invest", vested: "invest", vestedwal: "invest", indus: "invest", induswal: "invest",
  gains: "invest", gainhold: "invest", gainwd: "invest", gaindates: "invest", gaindivs: "invest", gainguide: "invest", epftax: "taxes", taxfile: "taxes", taxpart: "taxes", epfwd: "taxes", epfsvc: "taxes", epfslip: "taxes", tax: "taxes", taxpay: "taxes", taxint: "taxes", usca: "taxes", uscap: "taxes", loan: "loans", prop: "props",
};
/** Where one of Money's pages is: `view` with the section open inside Accounts or Insights. */
export function moneySpot(view: string, acc: string, ins: string): Spot {
  if (view === "more") return { place: "me" };
  if (view === "accounts") return acc === "banks" || acc === "cards" ? { place: "money", tab: "banks" } : { place: "wealth", tab: { invest: "invest", loans: "loans", props: "props" }[acc] ?? "wealth" };
  if (view === "insights" && ins === "tax") return { place: "wealth", tab: "taxes" };
  if (WEALTH[view]) return { place: "wealth", tab: WEALTH[view]! };
  return { place: "money", tab: { tue: "plan", advisor: "insights", card: "banks", account: "banks", bigbills: "plan" }[view] ?? (view.startsWith("bank") ? "banks" : view) };
}
const LIFE = ["life", "habits", "records", "docs", "household", "calendar", "health"];
export function spotOf(mod: Module): Spot {
  const own = mod.spot?.(); if (own) return own;
  if (mod.id === "today") return { place: "today" };
  return LIFE.includes(mod.id) ? { place: "life", tab: mod.id === "health" ? "records" : mod.id } : { place: "me" };
}
/** Back, as the design says it: a place's tab goes to its first page, that one to Today. "" = no arrow is drawn (the phone's own Back still does this). */
export function backTo(mod: Module, spot: Spot): string {
  const to = mod.back?.() ?? "";
  if (to === "#/more") return "";
  if (to) return to;
  return spot.place === "me" && !["search", "help", "settings", "profile", "family", "more"].includes(mod.id) ? "#/settings" : "";
}

const icon = (p: (typeof PLACES)[number], small: boolean): string => `<span class="o-tile p-${p.id}${small ? " sm" : ""}">${p.id === "money" ? "<b>₹</b>" : ic(p.icon)}</span>`;
export function bar(s: Spot): string {
  return PLACES.map((p) => html`<a href="${p.href}" data-sub="place:${p.id}" class="tab${p.id === s.place ? " on" : ""}" ${raw(p.id === s.place ? 'aria-current="page"' : "")}>${raw(icon(p, true))}<span>${p.label}</span></a>`).join("")
    + `<button type="button" class="o-gold o-plus" id="oAdd" aria-label="Add anything">${ic("plus", 28)}</button>`;
}
export function rail(s: Spot): string {
  const logo = `<svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true"><defs><linearGradient id="oLogo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C2338F"/><stop offset=".5" stop-color="#4636D9"/><stop offset="1" stop-color="#1C9FB0"/></linearGradient></defs><circle cx="16" cy="16" r="11" fill="none" stroke="url(#oLogo)" stroke-width="5" stroke-linecap="round" stroke-dasharray="52 69.1" transform="rotate(-90 16 16)"/><circle cx="7.5" cy="23" r="4" fill="#FFB84D"/></svg>`;
  return html`<div class="o-brand">${raw(logo)}<b>Akhila Vrutta</b></div><nav class="o-places" aria-label="Places">${raw(PLACES.map((p) => {
    const on = p.id === s.place;
    return html`<a href="${p.href}" class="o-place${on ? " on" : ""}" ${raw(on && !p.tabs.length ? 'aria-current="page"' : "")}>${raw(icon(p, true))}${p.label}</a>${raw(on ? p.tabs.map((t) => html`<a href="${t.href}" class="o-page${t.id === s.tab ? " on" : ""}" ${raw(t.id === s.tab ? 'aria-current="page"' : "")}>${t.label}</a>`).join("") : "")}`;
  }).join(""))}</nav><button type="button" class="o-gold" id="oAddWide">${raw(ic("plus"))}Add</button>`;
}
export const tabs = (s: Spot): string => (PLACES.find((p) => p.id === s.place)?.tabs ?? []).map((t) => html`<a href="${t.href}" data-sub="tab:${t.id}" class="stab o-chip${t.id === s.tab ? " on" : ""}" ${raw(t.id === s.tab ? 'aria-current="page"' : "")}>${t.label}</a>`).join("");
/** A place's first page and its tabs keep the place's name on top; a page opened from one has its own. */
export const titleOf = (mod: Module, s: Spot, back: string): string => {
  const p = PLACES.find((x) => x.id === s.place), t = p?.tabs.find((x) => x.id === s.tab);
  if (s.place === "today") return "Today";
  if (p && t && !back && (location.hash.split("?")[0] === t.href || location.hash.split("/")[1] === t.href.split("/")[1])) return p.label;
  return mod.title?.() ?? mod.label;
};

/* ---------- Me ---------- */
let initial = "";
/** The round button at the top right: Settings, Family, Help, Lock now. */
export function me(open: () => void): void {
  let b = document.getElementById("oMe");
  if (!b) { b = document.createElement("button"); b.id = "oMe"; b.className = "o-me"; b.setAttribute("type", "button"); b.setAttribute("aria-label", "Me: Settings, Family, Help, Lock now"); document.getElementById("searchBtn")?.after(b); }
  b.onclick = open;
  const put = (): void => { b!.innerHTML = initial ? html`${initial}` : ic("people"); }; put();
  if (!initial && ctx.session) void userName().then((n) => { initial = (n ?? "").trim().slice(0, 1).toUpperCase(); put(); }).catch(() => {});
}
export const ME: { href: string; label: string; sub: string; icon: Icon; tint: Tint }[] = [
  { href: "#/settings", label: "Settings", sub: "Look, unlock, backup, Money setup", icon: "wrench", tint: "blue" },
  { href: "#/profile", label: "Profile and family", sub: "About you, people, your shared space", icon: "people", tint: "pink" },
  { href: "#/help", label: "Help", sub: "How things work, questions, words used", icon: "book", tint: "aqua" },
];
