/** Life › Calendar in the new design (round "Life", approved 31 Dec 2026): the month with a small sign for what's on each day, the day tapped, and family days on their own page. */
import { html, raw } from "../core/dom.ts";
import { due, ic, panel, quiet, row, rs, section, stat, tile, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";

export type Kind = "bill" | "fam" | "job" | "rec";
export interface Ev { k: Kind; title: string; sub: string; amt?: number; fam?: string; href?: string }
const SIGN: Record<Kind, [Icon, Tint, string]> = { bill: ["rupee", "aqua", "Bill or money"], fam: ["heart", "pink", "Family day"], job: ["house", "amber", "Home job"], rec: ["book", "blue", "Record"] };
const evRow = (e: Ev): string => row(e.title, { tile: tile(SIGN[e.k][0], SIGN[e.k][1]), sub: e.sub, top: true, amount: e.amt != null ? rs(e.amt) : undefined, ...(e.fam ? { act: html`data-fam="${e.fam}"` } : { href: e.href ?? "#/calendar" }) });
export interface Month {
  title: string; lead: number; days: { d: string; n: number; kinds: Kind[]; sel: boolean; today: boolean; says: string }[];
  /** the day tapped */ day: string; tithi: string; list: Ev[];
  bills: { title: string; when: string; amt: number }[]; total: number; family: string;
}
export function newMonth(m: Month): string {
  const cells = "<span></span>".repeat(m.lead) + m.days.map((d) => html`<button type="button" class="o-cald${d.sel ? " on" : ""}${d.today ? " now" : ""}" data-cday="${d.d}" aria-pressed="${String(d.sel)}" aria-label="${d.says}"><b>${String(d.n)}</b><span>${raw(d.kinds.map((k) => ic(SIGN[k][0], 14)).join(""))}</span></button>`).join("");
  const L = [html`<div class="o-ord o-calh" style="--n:0"><button type="button" class="o-round" id="cmPrev" aria-label="Last month">${raw(ic("chev"))}</button><h2>${m.title}</h2><button type="button" class="o-round" id="cmNext" aria-label="Next month">${raw(ic("chev"))}</button></div>`,
    `<div class="o-sec" style="--n:1"><div class="o-panel o-cal"><div class="o-calg o-calw" aria-hidden="true">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => `<span>${x}</span>`).join("")}</div><div class="o-calg">${cells}</div></div><p class="o-mut o-calk">${(["bill", "fam", "job", "rec"] as Kind[]).map((k) => `<span>${ic(SIGN[k][0], 16)}${SIGN[k][2]}</span>`).join("")}</p></div>`];
  const R = [section(m.day, panel(...(m.list.length ? m.list.map(evRow) : [quiet("Nothing on this day.")]), html`<div class="o-row"><span class="o-mut">Tithi: ${m.tithi}</span></div>`), { count: m.list.length > 1 ? String(m.list.length) : undefined, n: 2 })];
  if (m.bills.length) R.push(section("Bills in the next 30 days", panel(...m.bills.slice(0, 6).map((b) => row(b.title, { top: true, amount: rs(b.amt), sub: b.when })), stat(`${m.bills.length} bill${m.bills.length === 1 ? "" : "s"} in 30 days`, rs(m.total), { bold: true })), { link: m.bills.length > 6 ? `See all ${m.bills.length}` : "Open", href: "#/money/plan", n: 3 }));
  R.push(`<div class="o-sec" style="--n:4">${panel(html`<button type="button" class="o-row" data-ctab="days">${raw(tile("heart", "pink"))}<span class="o-grow"><span class="o-name">Family days</span><span class="o-mut">${m.family}</span></span>${raw(ic("chev"))}</button>`)}</div>`, '<button class="o-gold o-ord" type="button" id="calAdd" style="--n:5">Add a family day</button>');
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
export interface FamRow { id: string; title: string; sub: string; when: string; soon: boolean }
export function newFamily(o: { today: string; place: string; soon: FamRow[]; all: FamRow[] }): string {
  const line = (f: FamRow): string => row(f.title, { tile: tile("heart", "pink"), subHtml: html`<span>${f.sub}</span>${raw(f.when ? (f.soon ? due(f.when) : html`<span>${f.when}</span>`) : "")}`, act: html`data-fam="${f.id}"` });
  const L = [html`<section class="o-panel o-total o-sec"><p class="o-lbl">Today</p><p class="o-fig o-word">${o.today}</p><p class="o-mut">Birthdays, anniversaries and other days come round on their date; a shraddha on its tithi, the one at sunrise in ${o.place}. You're reminded on the day.</p></section>`, '<button class="o-gold o-ord" type="button" id="calAdd" style="--n:9">Add a family day</button>'];
  const R = o.all.length ? [section("Next 60 days", panel(...(o.soon.length ? o.soon.map(line) : [quiet("Nothing in the next 60 days.")])), { n: 1 }), section("All family days", panel(...o.all.map(line)), { count: String(o.all.length), n: 2 })] : [panel(quiet("Add birthdays, anniversaries and shraddha days."))];
  return `<div class="o-pg"><div class="o-cols two"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
