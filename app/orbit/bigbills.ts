/** Money › Bills and plan › Cash flow › money set aside for big bills, in the new design (approved 31 Dec 2026). Every figure is Cash flow's own. */
import { html, raw } from "../core/dom.ts";
import { num, type MoneyData } from "../modules/money/calc/data.ts";
import type { Recurring } from "../modules/money/calc/plan.ts";
import { itemDate } from "../modules/money/calc/reserve.ts";
import { monthSetAside, reserveState } from "../modules/money/calc/reserve.ts";
import type { Page } from "../modules/money/views/pages.ts";
import { BARS, big, doneMark, gold, monthName, outline, panel, quiet, row, rs, section, stat, tile } from "./parts.ts";
import { billTile } from "./tiles.ts";

const day = (s: string): string => `${+s.slice(8)} ${monthName(s.slice(0, 7))}`;
export function newBigBills(d: MoneyData): string {
  const t = reserveState(d), a = t.a as { id: string; name?: string } | null, m = monthSetAside(d), mon = monthName(d.today.slice(0, 7), false);
  if (!a) return `<div class="o-pg o-one">${panel(quiet("Choose the account that holds this money: open the account in Banks and cards, Edit this account, and tick “Holds my big-bills reserve and emergency fund”."), row("Banks and cards", { tile: tile("bank", "aqua"), act: 'data-acct="banks"' }))}</div>`;
  const L: string[] = [], R: string[] = []; let n = 1;
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">Set aside for big bills</p><p class="o-fig">${raw(big(t.held))}</p><p class="o-mut o-mix">${raw(t.doneThis ? doneMark(`${mon} is done`) : "")}<span>In ${a.name ?? ""}</span></p>${raw(stat("Bills coming", rs(t.target)) + (t.doneThis ? stat(`Added in ${mon}`, rs(t.thisIn)) : stat(`${mon}'s share`, rs(t.monthly), t.thisIn > 50 ? { sub: `${rs(t.thisIn)} is already in` } : {})) + (m && m.netted > 50 ? stat("Goes back for card bills paid from it", `− ${rs(m.netted)}`) : "") + stat("Next month's share", rs(t.nextMonth)))}</section>`);
  const move = !t.doneThis && m && m.total > 50;
  if (move) L.push(`<div class="o-sec" style="--n:${n++}">${gold(m.park ? "See what to move" : `Mark ${rs(m.total)} as set aside`, m.park ? 'data-go="tue"' : 'data-samove="1"')}</div>`);
  L.push(`<div class="o-two o-ord" style="--n:${n++}">${move && !m.park && (m.short || m.after) ? outline("Set aside a part", 'data-sapart="1"') : ""}${outline("Add extra money", 'data-ptaside="reserve|extra"')}</div>`);
  const item = (x: (typeof t.B)[number], i: number): string => {
    const r = x.r as Recurring & { provider?: string }, have = num(x.have), full = have >= x.amt - 50, [c, e] = BARS[i % 6]!, at = r.day ? itemDate({ day: r.day }, x.next) : null, ask = num(x.askNext);
    return html`<button type="button" class="o-bar" data-rec="${r.id}"><span class="o-bar1">${raw(billTile(r.name ?? ""))}<span class="o-name">${r.name ?? ""}</span><span class="o-amt">${rs(x.amt)}</span></span><span class="o-track"><i style="width:${String(Math.max(0, Math.min(100, Math.round(have / Math.max(1, x.amt) * 100))))}%;background:linear-gradient(90deg,${c},${e})"></i></span><span class="o-mut o-mix"><span>${at ? day(at) : monthName(x.next)}</span>${raw(full ? doneMark("All ready") : html`<span>${rs(have)} ready${ask > 50 ? `, ${rs(ask)} a month from next month` : ""}</span>`)}</span></button>`;
  };
  R.push(section("Big bills coming", t.B.length ? `<div class="o-panel o-bars">${t.B.map(item).join("")}</div>` : panel(quiet("No big bills yet. A bill that comes less often than every month shows here once it's in Regular items.")), { n: n++, count: t.B.length ? String(t.B.length) : "" }));
  for (const f of t.funds) R.push(section(`${f.p.name} fund`, panel(stat(`Needed by ${monthName(f.by)}`, rs(f.need)), stat("Set aside so far", rs(f.have)), stat("Each month", rs(f.monthly), { bold: true })), { n: n++ }));
  L.push(`<div class="o-ord" style="--n:${n + 2}">${panel(row(a.name ?? "", { tile: tile("bank", "aqua"), sub: "Holds this money, kept apart from what's free", act: html`data-acc="${a.id}"` }))}</div>`);
  L.push(`<p class="o-mut o-ord" style="padding:0 6px;--n:98">A bill's share is what's still missing, spread over the months left. If you skip a month, the next shares grow. The app doesn't move money: move it in your bank's app, then mark it here.</p>`);
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
export const bigBillsPage: Page = { html: (d) => newBigBills(d) };
