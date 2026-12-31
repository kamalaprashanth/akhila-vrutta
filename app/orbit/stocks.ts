/** Wealth › Investments › Stocks and funds, and one of them, in the new design (approved 31 Dec 2026). The figures are calc/gains.ts's. */
import { html, raw } from "../core/dom.ts";
import { epfOf } from "../modules/money/calc/epftax.ts";
import { fyOf, holdingSum } from "../modules/money/calc/invest.ts";
import { num, type MoneyData, type Paise } from "../modules/money/calc/data.ts";
import { GAIN_TYPES, holdGains, KIND_LBL, LT_FREE, profitSplit, quote, slabOf, yearGains, type GHold, type HoldGains } from "../modules/money/calc/gains.ts";
import { divYears } from "../modules/money/calc/divyears.ts";
import { allDivs } from "../modules/money/calc/kitelink.ts";
import { divTotals, unitsLeft } from "../modules/money/calc/stocks.ts";
import { usDivs } from "../modules/money/calc/tax.ts";
import { sumBy } from "../modules/money/calc/lists.ts";
import { qty, unitName } from "../modules/money/ui/gainforms.ts";
import { dress } from "../modules/money/views/txlist.ts";
import { fold } from "./insights.ts";
import { bar, big, due, ic, monthName, panel, quiet, row, rs, section, signed, stat, tile } from "./parts.ts";

export interface StocksState { gsType?: string; gsBrk?: string; gsSort?: string }
const KINDS: [string, string][] = [["Stock", "Indian stocks"], ["US Stocks", "US stocks"], ["Mutual Fund", "Mutual funds"], ["Gold", "Gold"]];
const dayOf = (d: string): string => `${+d.slice(8)} ${monthName(d.slice(0, 7))}`;
const usd = (v: number): string => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** A price each: in dollars for a US stock when its rate is known. */
const each = (g: HoldGains, p: number): string => (g.h.type === "US Stocks" && g.h.ccy === "USD" && num(g.h.fx) > 0 ? usd(p / 100 / num(g.h.fx)) : rs(Math.round(p)));
const pct = (g: Paise, inv: Paise): string => (inv > 0 ? ` (${g >= 0 ? "+" : "−"}${Math.abs(g / inv * 100).toFixed(1)}%)` : "");
const up = (g: Paise, inv: Paise): string => html`<span class="o-gain${g < -50 ? " bad" : g > 50 ? " good" : ""}">${signed(g)}${pct(g, inv)}</span>`;
const taxSays = (v: Paise): string => (v < -50 ? `Lowers this year's tax by ${rs(v)}` : v <= 50 ? "No tax if sold today" : `Tax if sold today, about ${rs(v)}`);
const cols = (L: string[], R: string[]): string => `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;

/** One holding as a row of a list: value, gain, units and price, tax if sold. */
export function holdLine(d: MoneyData, { g, x, brk: b }: { g: HoldGains; x: ReturnType<typeof holdingSum>; brk: string }): string { const have = unitsLeft(g), avg = g.units > 0 ? (x.inv - x.atCost) / g.units : 0;
    return html`<button type="button" class="o-row" data-ghold="${g.h.id}"><span class="o-grow"><span class="o-hd"><span class="o-name">${g.h.name ?? ""}</span><span class="o-amt">${rs(x.value)}</span></span><span class="o-hd">${raw(up(x.gain, x.inv))}</span><span class="o-mut">${[b, `${qty(g.units)} ${unitName(g.h, g.units)}${avg > 0 ? ` at ${each(g, avg)}` : ""}`].filter(Boolean).join(". ")}${g.price > 0 ? `. Now ${each(g, g.price)}` : ""}</span><span class="o-mut">${have > 0 && !g.fxMissing && !(g.undated > 0) ? taxSays(quote(d, g, have).tax) : ""}</span>${raw(g.undated > 0 ? due(`${qty(g.undated)} without a purchase date`) : g.over > 0 ? due("More dates than you hold") : g.fxMissing ? due("Dollar rate not set") : "")}</span>${raw(ic("chev"))}</button>`;
}
export function newStocks(d: MoneyData, S: StocksState): string {
  const all = d.live<GHold>("holdings").filter((h) => GAIN_TYPES.includes(String(h.type))).map((h) => ({ g: holdGains(d, h), x: holdingSum(d, h), brk: String((h as { platform?: string }).platform ?? "").trim() })).filter((r) => r.g.units > 0), L: string[] = [], R: string[] = []; let n = 1;
  if (!all.length) return `<div class="o-pg">${panel(quiet("Add your funds and stocks in Investments. What each has gained, and the tax if you sold, show here."))}</div>`;
  const kinds = KINDS.filter(([k]) => all.some((r) => r.g.h.type === k)), type = kinds.some(([k]) => k === S.gsType) ? S.gsType! : "", brks = [...new Set(all.map((r) => r.brk).filter(Boolean))].sort(), brk = brks.includes(S.gsBrk ?? "") ? S.gsBrk! : "", sort = S.gsSort ?? "value";
  const T = all.filter((r) => (!type || r.g.h.type === type) && (!brk || r.brk === brk)).sort((a, b) => (sort === "name" ? String(a.g.h.name).localeCompare(String(b.g.h.name)) : sort === "gain" ? b.x.gain - a.x.gain : sort === "low" ? a.x.gain - b.x.gain : b.g.value - a.g.value));
  const value = sumBy(T, (r) => r.x.value), inv = sumBy(T, (r) => r.x.inv), Y = yearGains(d), fy = fyOf(d.today), used = LT_FREE - Y.freeLeft;
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">${String(T.length)} holding${T.length === 1 ? "" : "s"}, value now</p><p class="o-fig">${raw(big(value))}</p>${raw(stat("Paid", rs(inv)) + stat(value - inv < -50 ? "Loss" : "Profit", signed(value - inv) + pct(value - inv, inv), { good: value - inv > 50 }))}</section>`);
  const opt = (v: string, t: string, on: string): string => html`<option value="${v}"${raw(v === on ? " selected" : "")}>${t}</option>`;
  L.push(`<div class="o-ord" style="--n:${n++}">${html`<div class="o-chips" role="group" aria-label="Which kind">${raw([["", "All"], ...kinds].map(([k, t]) => html`<button type="button" class="o-pick1" data-gsf="${k!}" aria-pressed="${String(type === k)}">${t!}</button>`).join(""))}</div><div class="o-pickby">${raw(brks.length > 1 ? html`<label>Broker <select id="gsBrk">${raw(opt("", "All brokers", brk) + brks.map((b) => opt(b, b, brk)).join(""))}</select></label>` : "")}<label>Sort by <select id="gsSort">${raw(([["value", "Value"], ["gain", "Most gained"], ["low", "Most lost"], ["name", "Name"]] as const).map(([v, t]) => opt(v, t, sort)).join(""))}</select></label></div>`}</div>`);
  L.push(section(type || brk ? "These holdings" : "All of them", panel(...(T.length ? T.map((r) => holdLine(d, r)) : [quiet("None here.")])), { count: String(T.length), n: n++ }));
  const un = all.filter((r) => r.g.undated > 0);
  if (un.length) R.push(section("Needs a look", panel(row(`${un.length} holding${un.length === 1 ? " has" : "s have"} units without a purchase date`, { tile: tile("warn", "amber"), sub: "They're left out of the tax, so the real tax can be higher", act: 'data-go="gaindates"' })), { n: n++ }));
  R.push(section("Tax-free gain this year", `<div class="o-panel o-bars">${html`<p>${rs(Y.freeLeft)} left until 31 March ${String(fy + 1)}.</p>`}${bar("Used by this year's sales", rs(used), "", used / LT_FREE, 2, { noteHtml: html`<span>of ${rs(LT_FREE)}, for Indian shares and equity funds held over 12 months</span>` })}</div>`, { n: n++ }));
  if (Y.rows.length) { const line = (r: (typeof Y.rows)[number]): string => row(r.name, { top: true, amount: rs(r.got), sub: `${dayOf(r.d)}. ${qty(r.q)} sold${Math.abs(r.lt) > 50 ? `. Long-term ${signed(r.lt)}` : ""}${Math.abs(r.st) > 50 ? `. Short-term ${signed(r.st)}` : ""}`, act: r.hid ? html`data-ghold="${r.hid}"` : undefined });
    R.push(section("Sold this year", panel(...Y.rows.slice(0, 5).map(line), stat("Tax on these", Y.tax < -50 ? signed(Y.tax) : rs(Y.tax), { bold: true, sub: "With 4% cess" })), { count: String(Y.rows.length), n: n++ })); if (Y.rows.length > 5) R.push(`<details class="o-more" style="--n:${n++}"><summary>The other ${Y.rows.length - 5} sales${ic("chev")}</summary><div style="margin-top:12px">${panel(...Y.rows.slice(5).map(line))}</div></details>`); }
  if (Y.unknown.length) R.push(section("Sales without a purchase", panel(...Y.unknown.map((u) => stat(u.name, qty(u.q)))) + html`<p class="o-mut" style="padding:10px 6px 0">Their gain is left out until the purchase is added.</p>`, { n: n++ }));
  const D = allDivs(d).length + usDivs(d).length;
  R.push(section("More", panel(...(D ? [row("Dividends", { tile: tile("coin", "aqua"), sub: `${D} so far, and the stock each came from`, act: 'data-go="gaindivs"' })] : []), row("Purchase dates", { tile: tile("cal", "blue"), sub: "Add purchases and sales, or load a statement", act: 'data-go="gaindates"' }), ...(epfOf(d) ? [row("EPF: if I withdraw", { tile: tile("book", "amber"), sub: "The tax, what's left, and what it costs you later", act: 'data-go="epfwd"' })] : []), row("This year's tax", { tile: tile("calcu", "pink"), sub: "Salary, interest, dividends and gains together", act: 'data-go="tax"' }), row(`Your tax slab: ${Math.round(slabOf(d) * 100)}%`, { tile: tile("rupee", "blue"), sub: "Used for short-term US and debt gains. Tap to change", act: 'data-gact="slab"' })), { n: n++ }));
  R.push(`<p class="o-mut" style="padding:0 6px;--n:99">Each tax figure is for selling that one alone today; selling several together uses up the tax-free gain sooner. An estimate, not a tax return: check with your broker's tax statement or a CA before you file.</p>`);
  return cols(L, R);
}

/** One stock or fund. `events`: everything that happened, ready to show; `note`: about its dollar rate. */
export function newStock(d: MoneyData, g: HoldGains, events: string[], note: string): string {
  const h = g.h as GHold & { platform?: string; ccy?: string; fx?: number; taxKind?: string }, x = holdingSum(d, h), have = unitsLeft(g), q = quote(d, g, have), D = divTotals(d, h.id), L: string[] = [], R: string[] = [], us = h.type === "US Stocks", gold = h.type === "Gold"; let n = 1;
  const paidV = x.inv - x.atCost, avg = g.units > 0 ? paidV / g.units : 0, slab = Math.round(slabOf(d) * 100);
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">${[us ? "US stock" : h.type === "Stock" ? "Indian stock" : h.type, h.platform].filter(Boolean).join(", ")}, value now</p><p class="o-fig">${raw(big(g.value))}</p>${raw(x.isUsd && x.usdValue ? html`<p class="o-mut">${usd(x.usdValue)} at $1 = ${rs(Math.round(num(h.fx) * 100))}</p>` : "")}
    ${raw(stat("Paid", rs(paidV)) + stat(x.gain < -50 ? "Loss" : "Profit", signed(x.gain) + pct(x.gain, x.inv), { good: x.gain > 50 }) + stat(gold ? "Grams" : h.type === "Mutual Fund" ? "Units" : "Shares", qty(g.units)) + (avg > 0 ? stat("Average paid", each(g, avg)) : "") + (g.price > 0 ? stat("Price now", each(g, g.price), { sub: x.asOf ? `On ${dayOf(x.asOf)}` : "" }) : "") + (gold || (h.type === "Mutual Fund" && !D.all) ? "" : stat("Dividends so far", rs(D.all), { sub: `${rs(D.year)} this tax year` })))}</section>`);
  if (g.fxMissing) L.push(section("", panel(row("The dollar rate isn't set", { tile: tile("warn", "amber"), sub: "Add it in Edit, so the gain can be worked out in rupees", act: 'data-gact="open"' })), { n: n++ }));
  if (g.undated > 0) L.push(section("", panel(row(`${qty(g.undated)} ${unitName(h, g.undated)} without a purchase date`, { tile: tile("warn", "amber"), sub: "Left out of the gain and the tax below. Tap to add the date", act: 'data-gact="undated"' })), { n: n++ }));
  else if (g.over > 0) L.push(section("", panel(html`<div class="o-row">${raw(tile("warn", "amber"))}<span class="o-grow"><span class="o-name">${qty(g.over)} more ${unitName(h, g.over)} have dates than you hold</span><span class="o-mut">A sale, or a purchase counted twice, may be the reason</span></span></div>`), { n: n++ }));
  L.push(`<div class="o-ord" style="--n:${n++}">${html`<div class="o-two"><button type="button" class="o-ob" data-gact="add">Add</button><button type="button" class="o-ob" data-gact="open">Edit</button></div>`}</div>`);
  if (have > 0 && !g.fxMissing) { const after = g.kind === "equity" || g.kind === "listed" ? "12" : "24", some = (long: boolean): boolean => q.lines.some((l) => l.long === long);
    L.push(section("If you sold today", panel(html`<div class="o-row"><span class="o-name" style="font-weight:700">${g.undated > 0 ? `${taxSays(q.tax)}, for the ${qty(have)} with a date.` : `${taxSays(q.tax)}.`}</span></div>`, ...(some(true) ? [row("Long-term gain", { top: true, amount: signed(q.lt), sub: `${g.kind === "debt" ? "The older units" : `Held over ${after} months`}. Tax ${q.ltTax < -50 ? signed(q.ltTax) : rs(q.ltTax)}` })] : []), ...(some(false) ? [row(g.kind === "debt" ? "Gain taxed at your slab" : "Short-term gain", { top: true, amount: signed(q.st), sub: `${g.kind === "debt" ? "" : `Held ${after} months or less. `}Tax ${q.stTax < -50 ? signed(q.stTax) : rs(q.stTax)}${g.kind === "equity" ? ", at 20%" : `, at your ${slab}% rate`}` })] : []), row("Work out a part of it", { tile: tile("calcu", "aqua"), sub: "An amount, some units, or all", act: 'data-gact="wd"' })) + html`<p class="o-mut" style="padding:10px 6px 0">With 4% cess. An estimate, not a tax return.</p>`, { n: n++ })); }
  const P = profitSplit(g); if (P) { const hi = Math.max(Math.abs(P.price), Math.abs(P.dollar)) || 1; L.push(section("Where the profit came from", `<div class="o-panel o-bars">${bar("Share price", signed(P.price), "", Math.abs(P.price) / hi, 0, { noteHtml: html`<span>${usd(P.paidUsd)} to ${usd(P.nowUsd)} each</span>` })}${bar("Dollar", signed(P.dollar), "", Math.abs(P.dollar) / hi, 3, { noteHtml: html`<span>${rs(Math.round(P.paidRate * 100))} to ${rs(Math.round(P.nowRate * 100))}</span>` })}</div>`, { n: n++ })); }
  if (g.old) L.push(section("", panel(quiet("Some units are from before February 2018. Their price on 31 January 2018 can count as the cost, which lowers the tax. That isn't worked out here.")), { n: n++ }));
  const list = (a: string[]): string => `<div class="list">${a.join("")}</div>`;
  R.push(section("Everything that happened", events.length ? `<div class="o-old">${dress(list(events.slice(0, 12)))}</div>` : panel(quiet(`Nothing yet. Add a purchase, a sale${gold ? "" : " or a dividend"}.`)), { count: events.length ? String(events.length) : undefined, n: n++ }));
  if (events.length > 12) R.push(fold(`The other ${events.length - 12}`, list(events.slice(12)), n++));
  R.push(section("Tax rule", panel(g.kind === "us" ? row(`Taxed as: ${KIND_LBL[g.kind]}`, { sub: "Long-term after 24 months" }) : row(`Taxed as: ${KIND_LBL[g.kind]}`, { sub: h.taxKind ? "Chosen by you" : "Guessed from its name. Tap to change", act: 'data-gact="kind"' })) + (g.kind === "us" ? `<div class="o-old">${note}</div>` : ""), { n: n++ }));
  return cols(L, R);
}

/** The dividends of one tax year, with the years to pick from; `link`: the present part that says which stock each came from. */
export function newDivs(d: MoneyData, fy0: number | undefined, link: string): string {
  const Y = divYears(d), y = Y.find((x) => x.fy === fy0) ?? Y[0]!, now = fyOf(d.today), lbl = (f: number): string => `${f}-${String((f + 1) % 100).padStart(2, "0")}`;
  const pick = Y.length > 1 ? html`<div class="o-chips" role="group" aria-label="Tax year">${raw(Y.map((x) => html`<button type="button" class="o-pick1" data-dvfy="${String(x.fy)}" aria-pressed="${String(x.fy === y.fy)}">${lbl(x.fy)}${x.fy === now ? ", this year" : ""}</button>`).join(""))}</div>` : "";
  const top = html`<section class="o-panel o-total o-sec"><p class="o-lbl">Dividends received in ${lbl(y.fy)}</p><p class="o-fig">${raw(big(y.total))}</p><p class="o-mut">${y.rows.length ? `${y.rows.length} payment${y.rows.length === 1 ? "" : "s"}${y.from ? ` from ${y.from} holding${y.from === 1 ? "" : "s"}` : ""}` : "None recorded in this year"}</p></section>`;
  const line = (x: (typeof y.rows)[number]): string => { const h = x.hid ? d.byId<GHold>("holdings", x.hid) : undefined, where = String((h as { platform?: string } | undefined)?.platform ?? "");
    return row(h?.name ?? (x.note || (x.us ? "US stock" : "Dividend")), { top: true, amount: `+ ${rs(x.amt)}`, sub: `${[dayOf(x.date), where, x.us && x.usd ? `$${x.usd.toFixed(2)} at $1 = ${rs(Math.round((x.rate ?? 0) * 100))}${x.usTax ? `. US tax $${x.usTax.toFixed(2)}` : ""}` : "", !x.hid ? "No stock linked" : ""].filter(Boolean).join(". ")}`, act: x.us ? (x.hid ? html`data-ghold="${x.hid}"` : undefined) : html`data-gdiv="${x.id}"` }); };
  return `<div class="o-pg o-one">${pick ? `<div class="o-ord" style="--n:0">${pick}</div>` : ""}${top}${y.rows.length ? section("Each one", panel(...y.rows.map(line), stat("Received", rs(y.total), { bold: true })), { n: 2 }) : ""}${link ? fold("The stock each came from", link, 3) : ""}<p class="o-mut o-ord" style="padding:0 6px;--n:98">Dividends count as income for tax. They're added up in Tax, under Interest and dividends.</p></div>`;
}
