/** Dividends of the Kite shares, year by year (approved mockup 68, 29 Dec 2026). */
import { divsTotal } from "../calc/stocks.ts";
import { esc } from "../../../core/dom.ts";
import type { MoneyData } from "../calc/data.ts";
import { divMissing, divRec, divRows, dueBy, type DivRow } from "../calc/kitediv.ts";
import { fyOf } from "../calc/invest.ts";
import { num } from "../calc/data.ts";
import { divAdd, divFix, divName, divOpen, sharesOf } from "../ui/kitediv.ts";
import { openConsole, TICK } from "../ui/kitefiles.ts";
import { long } from "../ui/npsset.ts";
import { isNew } from "../../../core/look.ts";
import { newKiteDivs, type KDivNew } from "../../../orbit/investpages.ts";
import type { Page } from "./pages.ts";
import { fileBox, kitePage } from "./kite.ts";
import { money } from "./txlist.ts";

const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" "), fyL = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const line = (r: DivRow): string => `<div class="row npy ${r.state === "missing" ? "" : "tap"}" ${r.state === "missing" ? "" : `data-dv="${esc(r.key)}" role="button" tabindex="0"`}><span class="epd"><b>${+r.x.d.slice(8, 10)}</b>${MON[+r.x.d.slice(5, 7) - 1]}</span><div class="main"><div class="t">${esc(divName(r))}, ${money(r.x.amt)}</div><div class="s">${r.tx ? (r.tds ? `The bank got ${money(num(r.tx.amount))}, tax ${money(r.tds)}` : r.part ? `Part of ${money(num(r.tx.amount))} on ${long(r.tx.date!)}` : `Your entry, ${long(r.tx.date!)}`) : `${sharesOf(r)}. ${r.state === "due" ? `Expected by ${long(dueBy(r.x.d))}` : r.state === "off" ? "Never came" : "Not in your entries"}`}</div></div>${r.state === "in" ? TICK : r.state === "due" ? '<span class="chip">Due</span>' : r.state === "off" ? "" : `<button class="btn sm" type="button" data-dva="${esc(r.key)}">Add</button>`}</div>`;
export function kiteDivHtml(d: MoneyData, open: number | null): string {
  const R = divRows(d), rec = divRec(d), now = fyOf(d.today), by = (y: number): DivRow[] => R.filter((r) => fyOf(r.x.d) === y), Y = by(now), miss = divMissing(d), rest = Y.filter((r) => r.state !== "missing"), first = Math.min(now - 2, ...R.map((r) => fyOf(r.x.d)));
  const old = Array.from({ length: now - first }, (_, i) => now - 1 - i), got = Y.filter((r) => r.tx).length;
  if (isNew()) {
    const one = (r: DivRow): KDivNew => ({ key: r.key, name: divName(r), d: r.x.d, v: r.x.amt, state: r.state as KDivNew["state"], says: r.tx ? (r.tds ? `The bank got ${money(num(r.tx.amount))}, tax ${money(r.tds)}` : r.part ? `Part of ${money(num(r.tx.amount))} on ${long(r.tx.date!)}` : `Your entry, ${long(r.tx.date!)}`) : `${sharesOf(r)}${r.state === "due" ? `. Expected by ${long(dueBy(r.x.d))}` : r.state === "off" ? ". Never came" : ""}` });
    return newKiteDivs({ fy: fyL(now), total: divsTotal(Y), loaded: !!rec.fys[now], says: rec.fys[now] ? `${Y.length} ${Y.length === 1 ? "dividend" : "dividends"}. ${got} reached the bank` : "Not loaded yet", file: fileBox("dF1", "Load a file", "o-gold"), miss: miss.map(one), rest: rest.map(one),
      years: old.map((y) => { const L = by(y), k = new Set(L.map((r) => r.x.sym)).size; return { y, t: fyL(y), on: open === y, rows: L.map(one), says: rec.fys[y] ? `${money(divsTotal(L))} from ${k} ${k === 1 ? "stock" : "stocks"}` : "Not loaded", file: rec.fys[y] ? "" : fileBox(`dFy${y}`, "Load", "o-ob sm") }; }) });
  }
  return `<div class="hero epfh"><div class="lbl">From Kite stocks, ${fyL(now)}</div><div class="big">${money(divsTotal(Y))}</div><div class="epfsub">${rec.fys[now] ? `${Y.length} ${Y.length === 1 ? "dividend" : "dividends"}. ${got} reached the bank` : "Not loaded yet"}</div></div>
    <div class="btns epfacts">${fileBox("dF1", "Load file", "btn sm pri")}<button class="btn sm" type="button" data-dvc="1">Open Console</button></div>
    ${rec.fys[now] ? "" : `<div class="card kgap"><b>Which file</b><p class="cnote">On Console, open Reports and download the dividend statement or the Tax P&L for the year, as Excel. ${"The app matches each one with your bank's entry."}</p></div>`}
    ${miss.length ? `<h2>Need a look</h2><div class="list">${miss.map(line).join("")}</div>${miss.length > 1 ? `<div class="btns"><button class="btn pri" type="button" data-dvf="1">Record all ${miss.length}</button></div>` : ""}` : ""}${rest.length ? `<h2>${fyL(now)}</h2><div class="list">${rest.map(line).join("")}</div>` : ""}
    <h2>Earlier years</h2><div class="list">${old.map((y) => { const L = by(y), on = open === y; return rec.fys[y] ? `<div class="row tap" data-dvy="${y}" role="button" tabindex="0" aria-expanded="${on}"><div class="main"><div class="t">${fyL(y)}</div><div class="s">${money(divsTotal(L))} from ${new Set(L.map((r) => r.x.sym)).size} ${new Set(L.map((r) => r.x.sym)).size === 1 ? "stock" : "stocks"}</div></div><span class="chev" ${on ? "" : 'style="transform:rotate(-90deg)"'} aria-hidden="true"></span></div>${on ? L.map(line).join("") : ""}` : `<div class="row"><div class="main"><div class="t">${fyL(y)}</div><div class="s">Not loaded</div></div>${fileBox(`dFy${y}`, "Load")}</div>`; }).join("")}</div>`;
}
export const kiteDivPage: Page = {
  html(d, h) { return kiteDivHtml(d, (h.state() as unknown as { dvY?: number | null }).dvY ?? null); },
  act(el, h, redraw) {
    const x = el.dataset; if (x.dv) { divOpen(x.dv); return; } if (x.dva) { divAdd(x.dva); return; } if (x.dvf) { divFix(); return; } if (x.dvc) { void openConsole(); return; }
    if (x.dvy) { const S = h.state() as unknown as { dvY?: number | null }; S.dvY = S.dvY === +x.dvy ? null : +x.dvy; redraw(); return; } return false;
  },
  change: kitePage.change!,
};
