/** Money's pages in the new design (approved 31 Dec 2026). They only draw: figures come from calc/, and what a tap does is each page's own. */
import { html, raw } from "../core/dom.ts";
import type { MoneyData } from "../modules/money/calc/data.ts";
import { catLbl } from "../modules/money/calc/insights.ts";
import { addM, lastDay, ymOf } from "../modules/money/calc/dates.ts";
import { bankShares, cardCashback } from "../modules/money/calc/mainbank.ts";
import { monthLeft } from "../modules/money/calc/months.ts";
import { mainFigures, mainMonth, moveNames } from "../modules/money/calc/today.ts";
import { dashMoney, homeParts, needsYou, payTueParts, renewalList, type HomeState } from "../modules/money/views/home.ts";
import type { PageHost } from "../modules/money/views/pages.ts";
import { bar, big, discWords, gold, hero, ic, key, monthName, panel, pctOf, plain, quiet, row, rs, section, share, tile } from "./parts.ts";
import { billTile } from "./tiles.ts";

/** The name of a part of what goes out. */
export const outName = (d: MoneyData, k: string, card = false): string => (k === "__back" && card ? "Card cashback" : k === "__inv" ? "Investments" : k === "__aside" ? "Set aside for big bills" : k === "__back" ? "Money back" : k === "__moves" ? "Other money out" : k === "__other" ? "Everything else" : catLbl(d, k));
const list = (n: string[], max = 3): string => (n.length > max ? `${n.slice(0, max).join(", ")} and ${n.length - max} more` : n.join(", "));
/** Under the cashback's name: it's off the cards' bills already, so it isn't money still to come. */
export const backNote = (k: string, card: boolean): string => (k === "__back" && card ? html`<span>Already taken off your card bills</span>` : "");
/** One sentence on what took the most. */
export function mostly(d: MoneyData, rows: [string, number][], total: number, ahead = false): string {
  const half = ahead ? "over half of what goes out" : "over half of what went out", took = ahead ? "takes" : "took";
  const [a, b] = rows.filter(([k]) => k !== "__other" && k !== "__back" && k !== "__moves"); if (!a || total <= 0) return "";
  const A = outName(d, a[0]), low = (s: string): string => (/^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);
  if (a[1] > total / 2) return `${A} ${took} ${half}.`;
  return b && a[1] + b[1] > total / 2 ? `${A} and ${low(outName(d, b[0]))} ${ahead ? "take" : "took"} ${half}.` : `${A} ${took} the most.`;
}
export function newOverview(d: MoneyData, st: HomeState, h: PageHost): string {
  const p = homeParts(d, st, h), f = mainFigures(d), t = payTueParts(d, st), dm = dashMoney(d), now = ymOf(d.today), m = mainMonth(d, now) ?? { name: "", moved: 0, start: 0, ...monthLeft(d, now) }, out = bankShares(d, now), cb = cardCashback(d, [now]);
  const over = m.left < -50, n = t?.n ?? 0, says = `${m.name || "This month"}: ${rs(m.out)} goes out of ${rs(m.in)}, so ${over ? `it ends ${rs(m.left)} short` : `${rs(m.left)} is left at the month's end`}`;
  const top = hero("money", share(m.used, discWords(m.name ? `${over ? "Short" : "Left"} in ${m.name}` : over ? "Short at month end" : "Left at month end", big(Math.abs(m.left))) + html`<p class="o-lbl two">${m.name ? `on ${+lastDay(now).slice(8)} ${monthName(now, false)}` : "after everything planned"}</p>`, says, true),
    key("rest", `In + ${rs(m.in)}`) + key("out", `Out − ${rs(m.out)}`), n ? gold(`See ${n} bill${n === 1 ? "" : "s"} to pay`, "", "#/money/tue") : gold("See bills and plan", "", "#/money/plan"));
  const need: string[] = [];
  if (n && t && dm) need.push(row(`${n} bill${n === 1 ? "" : "s"} to pay ${t.isTue ? "today" : "by Tuesday"}`, { tile: tile("clock", "amber"), sub: list(dm.pay.map((x) => x.name)), amount: rs(t.tot), href: "#/money/tue" }));
  if (t && (t.moveRows || t.backRows || t.asideRows)) need.push(row("Money to move by Tuesday", { tile: tile("loop", "aqua"), sub: dm?.moves.length ? list(dm.moves.map((x) => `${x.from} to ${x.to}`), 2) : "What to move, and why", href: "#/money/tue" }));
  for (const c of dm?.confirm ?? []) need.push(row(c.t, { tile: billTile(c.t), sub: `${c.s}. Tap to confirm`, amount: rs(c.a), act: html`data-pay="${c.key}"` }));
  for (const x of needsYou(d).filter((y) => y.w === 1 && / budget$/.test(y.t))) need.push(row(x.t, { tile: tile("warn", "pink"), sub: x.s, href: "#/money/plan" }));
  for (const x of renewalList(d)) need.push(row(x.name, { tile: billTile(x.name), sub: `Due in ${x.days} day${x.days === 1 ? "" : "s"}`, amount: rs(x.amt), href: "#/money/plan" }));
  const a: string[] = [], b: string[] = []; let k = 0; const add = (to: string[], title: string, body: string, o: Parameters<typeof section>[2] = {}): void => { to.push(section(title, body, { ...o, n: k++ })); };
  if (p.first) add(a, "", p.first);
  if (p.short) add(a, "", p.short);
  add(a, "Needs attention", panel(...(need.length ? need.slice(0, 8) : [quiet("Nothing needs you right now.")])), need.length ? { count: String(need.length) } : {});
  if (p.setAside) add(a, "", p.setAside);
  if (p.invest) add(a, "", p.invest);
  if (f) add(a, "Main bank", panel(row(f.name, { sub: "Balance today", amount: plain(f.cb), button: `<button type="button" class="o-link" id="pickMain">Change</button>` }), html`<button type="button" class="o-row" id="heroMore"><span class="o-grow"><span class="o-name">How the month ends</span><span class="o-mut">What comes in and goes out until then</span></span>${raw(ic("chev"))}</button>`, m.start > 50 ? row(`Left from ${monthName(addM(now, -1), false)}`, { sub: `Counted in the ${rs(m.in)} above`, amount: `+ ${rs(m.start)}` }) : "", f.moveS > 50 ? row(`Still to move to ${moveNames(f.moves)}`, { sub: "For what goes out of them this month. Part of what goes out above", amount: `− ${rs(f.moveS)}`, href: "#/money/tue" }) : "", m.moved > 50 ? row("Moved to your other accounts", { sub: "Part of what went out of it this month", amount: `− ${rs(m.moved)}`, href: "#/money/activity" }) : ""), { link: "Banks and cards", href: "#/money/banks" });
  const most = out.rows[0]?.[1] ?? 0, line = mostly(d, out.rows, out.total, true);
  add(b, `Where ${monthName(now, false)}'s money goes`, `<div class="o-panel o-bars">${html`<span class="o-mut">${rs(out.total)} ${m.name ? `out of ${m.name}` : "from all your accounts and cards"}, with what's still due this month.</span>`}${line ? html`<p>${line}</p>` : ""}${out.rows.length ? out.rows.map(([c, v], i) => bar(outName(d, c, cb), plain(v), pctOf(v, out.total), most ? v / most : 0, c === "__other" || c === "__back" || c === "__moves" ? 6 : i, { noteHtml: backNote(c, cb) })).join("") : quiet("Nothing has gone out this month.")}</div>`, { link: "Insights", href: "#/money/insights" });
  return `<div class="o-pg"><div class="o-cols"><div class="o-col">${top}</div><div class="o-col">${a.join("")}</div><div class="o-col">${b.join("")}</div></div></div>`;
}
