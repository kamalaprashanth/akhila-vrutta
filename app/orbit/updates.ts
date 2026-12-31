/** Wealth › Investments › Update this month, in the new design (approved 31 Dec 2026): what still needs its next file, then what's done. */
import { html, raw } from "../core/dom.ts";
import type { MoneyData } from "../modules/money/calc/data.ts";
import { sources, type Source } from "../modules/money/calc/updates.ts";
import type { Page } from "../modules/money/views/pages.ts";
import { doneMark, due, gold, monthName, panel, quiet, row, section, segments, tile, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";

const PIC: Record<Source["id"], [Icon, Tint]> = { kite: ["bars", "blue"], ves: ["bars", "aqua"], ind: ["bars", "pink"], nps: ["book", "blue"], epf: ["book", "amber"], rest: ["line", "aqua"] };
const HOW: Record<Source["id"], string> = { kite: "Tradebook and Funds statement from Zerodha Console", ves: "The latest account statement", ind: "The latest account statement", nps: "Statement from the NPS site", epf: "Passbook from EPFO", rest: "" };
const upto = (x: string): string => (!x ? "Nothing loaded yet" : x.length === 7 ? `Up to ${monthName(x)}` : `Up to ${+x.slice(8)} ${monthName(x.slice(0, 7))}`);
export function newUpdates(d: MoneyData): string {
  const S = sources(d), todo = S.filter((s) => !s.ok), ok = S.filter((s) => s.ok);
  if (!S.length) return `<div class="o-pg o-one">${panel(quiet("No investments yet. Add one from Investments."))}</div>`;
  const act = (s: Source): string => (s.id === "rest" ? 'data-acct="invest"' : html`data-go="${s.view}"`), left = (s: Source): string => { const l = s.left ?? []; return `${l.slice(0, 3).join(", ")}${l.length > 3 ? ` and ${l.length - 3} more` : ""}`; };
  const L = [html`<section class="o-panel o-total o-sec"><p class="o-lbl">Up to date</p><p class="o-fig">${String(ok.length)} of ${String(S.length)}</p>${raw(segments(ok.length, S.length))}</section>`,
    todo.length ? `<div class="o-sec" style="--n:1">${gold(todo[0]!.id === "rest" ? "Update the values" : `Start with ${todo[0]!.name}`, act(todo[0]!))}</div>` : ""];
  if (todo.length) L.push(section("To do", panel(...todo.map((s) => row(s.name, { tile: tile(...PIC[s.id]), subHtml: html`<span>${s.id === "rest" ? left(s) : `${upto(s.upTo)}. ${HOW[s.id]}`}</span>${raw(due("Update needed"))}`, act: act(s) }))), { count: String(todo.length), n: 2 }));
  if (ok.length) L.push(section("Done", panel(...ok.map((s) => row(s.name, { tile: tile(...PIC[s.id]), sub: s.id === "rest" ? "Every price is recent" : upto(s.upTo), tag: doneMark(), act: act(s) }))), { count: String(ok.length), n: 3 }));
  L.push('<p class="o-mut o-ord" style="padding:0 6px;--n:98">Each one opens its own page, with the button that loads its file. You see what will change before anything is saved.</p>');
  return `<div class="o-pg o-one">${L.join("")}</div>`;
}
export const updatesPage: Page = { html: (d) => newUpdates(d) };
