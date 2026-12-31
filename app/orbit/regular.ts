/** Money › Bills and plan › Regular items in the new design (rounds 6 to 8, approved 31 Dec 2026). */
import { html, raw } from "../core/dom.ts";
import type { MoneyData } from "../modules/money/calc/data.ts";
import { num } from "../modules/money/calc/data.ts";
import { ymOf } from "../modules/money/calc/dates.ts";
import { accName, amountIn, type Recurring } from "../modules/money/calc/plan.ts";
import { findRepeats, regularList } from "../modules/money/calc/planfig.ts";
import { FREQ_LBL, recNextLbl, STARTERS, type PlanState } from "../modules/money/views/plan.ts";
import type { PageHost } from "../modules/money/views/pages.ts";
import { big, ic, monthName, outline, panel, row, rs, section, signed, stat, tile } from "./parts.ts";
import { billTile } from "./tiles.ts";

const th = (n: number): string => `${n}${[11, 12, 13].includes(n) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
const NAME: Record<string, string> = { in: "Money in", bills: "Money out, monthly", longer: "Money out, less often", budgets: "Budgets", invest: "Investments", moves: "Moves between accounts" };
export function newRegular(d: MoneyData, st: PlanState, h: PageHost): string {
  const R = regularList(d), now = ymOf(d.today), all = new Set(st.regAll ?? []), any = R.groups.some((g) => g.items.length), L: string[] = [], Rt: string[] = []; let k = 1;
  const item = (r: Recurring): string => {
    const inc = r.type === "income", f = String(r.freq), when = f === "once" ? `Once, ${monthName(String(r.start))}` : f === "monthly" || !r.freq ? `Every month${r.day ? `, on the ${th(num(r.day))}` : ""}` : `${FREQ_LBL[f] ?? ""}, next ${recNextLbl(d, r)}`, acc = r.accountId ? accName(d, r.accountId) : "", v = amountIn(r as never, now);
    return row(r.name ?? "", { tile: inc ? tile("tray", "aqua") : r.type === "investment" ? tile("line", "blue") : r.type === "transfer" ? tile("loop", "aqua") : billTile(r.name ?? ""), sub: `${when}${acc ? `. ${acc}` : ""}${r.end && r.end >= now ? `. Until ${monthName(r.end)}` : ""}`, amount: inc ? signed(v) : r.type === "transfer" ? rs(v) : `− ${rs(v)}`, good: inc, act: html`data-rec="${r.id}"` });
  };
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">Goes out every month</p><p class="o-fig">${raw(big(Math.round(R.out)))}</p><p class="o-mut">${String(R.monthly)} monthly item${R.monthly === 1 ? "" : "s"}${R.longer ? `, and ${R.longer} less often, spread over the year` : ""}. Loans and card bills are apart.</p>${raw(stat("Comes in every month", signed(Math.round(R.in)), { good: true }))}</section>`);
  L.push(outline("Add a regular item", 'id="addRec" style="width:100%"'));
  if (any) L.push(html`<label class="o-search">${raw(ic("search"))}<input type="search" data-osearch placeholder="Search regular items" autocomplete="off" aria-label="Search regular items"></label>`);
  if (!any) L.push(section("Start with these", `<div class="o-chips">${STARTERS.map((s, i) => html`<button type="button" class="o-pick1" data-hgo="rec:${String(i)}">${s.name}${s.freq === "yearly" ? ", yearly" : ""}</button>`).join("")}</div><p class="o-mut" style="padding:10px 6px 0">The form opens with the name and how often filled in. You type the amount and the day.</p>`, { n: k++ }));
  R.groups.forEach((g) => { if (!g.items.length) return; const some = g.items.length > 8 && !all.has(g.id), show = some ? g.items.slice(0, 6) : g.items;
    (["in", "bills"].includes(g.id) ? L : Rt).push(section(NAME[g.id]!, panel(...g.items.map((r) => (show.includes(r) ? item(r) : item(r).replace("<button ", '<button hidden data-more '))), some ? html`<button type="button" class="o-row" data-rgall="${g.id}"><span class="o-grow"><span class="o-name" style="color:var(--o-link);font-weight:700">Show all ${String(g.items.length)}</span></span></button>` : ""), { count: `${g.items.length}${g.month > 50 ? `, ${rs(Math.round(g.month))} a month` : ""}`, n: k++ })); });
  const rep = findRepeats(d, h.pref<string[]>("repIgnore", []));
  if (rep.length) Rt.push(section("Noticed by the app", panel(...rep.slice(0, 12).map((r) => row(r.name, { sub: `${FREQ_LBL[r.freq] ?? ""}, seen ${r.n} times${r.accountId ? `. ${accName(d, r.accountId)}` : ""}`, amount: `about ${rs(r.amount)}`, under: html`<div class="o-two o-acts"><button type="button" class="o-ob" data-repadd="${r.key}">Make regular</button><button type="button" class="o-ob" data-repign="${r.key}">Not regular</button></div>` }))), { count: String(rep.length), n: k++ }));
  if (R.ended.length) Rt.push(`<details class="o-more" style="order:${k++}"><summary>Ended, ${R.ended.length}${ic("chev")}</summary><div style="margin-top:12px">${panel(...R.ended.map(item))}</div></details>`);
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${Rt.join("")}</div></div></div>`;
}
/** Searching shows what matches, folded items too, and puts the page back when it's cleared. */
export function searchRegular(t: HTMLInputElement): void {
  const q = t.value.trim().toLowerCase();
  t.closest(".o-pg")?.querySelectorAll<HTMLElement>(".o-sec:has([data-rec])").forEach((s) => { let any = false;
    s.querySelectorAll<HTMLElement>("[data-rec]").forEach((r) => { const ok = q ? r.textContent!.toLowerCase().includes(q) : !r.hasAttribute("data-more"); r.hidden = !ok; if (ok) any = true; });
    s.querySelectorAll<HTMLElement>("[data-rgall]").forEach((b) => { b.hidden = !!q; }); s.hidden = !any; });
}
