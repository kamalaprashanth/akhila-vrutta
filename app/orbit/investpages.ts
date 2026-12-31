/** Wealth › Investments' smaller pages in the new design's parts (approved 31 Dec 2026): purchase dates, where statements come from, If I sell; Kite's links, one step's path,
 *  added entries, dividends and older trades; NPS history. Each is given ready words and amounts, and keeps its page's own buttons. */
import { html, raw } from "../core/dom.ts";
import type { Paise } from "../modules/money/calc/data.ts";
import { big, doneMark, due, gold, ic, monthName, outline, panel, pill, quiet, row, rs, section, signed, stat, tile } from "./parts.ts";

export const dayOf = (d: string, year = true): string => `${+d.slice(8, 10)} ${monthName(d.slice(0, 7), year)}`;
const many = (n: number, w: string): string => `${n} ${w}${n === 1 ? "" : "s"}`, foot = (t: string): string => html`<p class="o-mut o-ord" style="padding:0 6px;--n:98">${t}</p>`, page = (...L: string[]): string => `<div class="o-pg o-one">${L.join("")}</div>`;
/** `fig` is ready markup: an amount from big(), or words. */
const top = (lbl: string, fig: string, says: string, more = ""): string => html`<section class="o-panel o-total o-sec"><p class="o-lbl">${lbl}</p><p class="o-fig">${raw(fig)}</p>${raw(says ? html`<p class="o-mut">${says}</p>` : "")}${raw(more)}</section>`;
const sm = (t: string, attrs: string): string => html`<button type="button" class="o-ob sm" ${raw(attrs)}>${t}</button>`;
/** A row that opens under itself. */
const opens = (name: string, says: string, attrs: string, on: boolean, inner: string): string => html`<button type="button" class="o-row" ${raw(attrs)} aria-expanded="${String(on)}"><span class="o-grow"><span class="o-name">${name}</span><span class="o-mut">${says}</span></span>${raw(on ? ic("chev").replace("<svg", '<svg style="transform:rotate(90deg)"') : ic("chev"))}</button>` + (on ? inner : "");
const NUM = (i: number): string => `<span class="o-tile t-blue sm" aria-hidden="true"><b style="font-size:16px">${i}</b></span>`;

/* ---------- purchase dates ---------- */
export function newDates(o: { rows: { id: string; name: string; dated: string; left: string }[]; kite: string; file: string; hand: number }): string {
  const L = o.rows.filter((r) => r.left), ok = o.rows.filter((r) => !r.left), one = (r: (typeof o.rows)[number]): string => row(r.name, { subHtml: (r.left ? due(`${r.left} without a date`) : doneMark("All dated")) + html`<span>${r.dated}</span>`, act: html`data-ghold="${r.id}"` });
  return page(top("Holdings with every date", html`${String(ok.length)} of ${String(o.rows.length)}`, "The date decides long-term or short-term. Every SIP instalment has its own 12 months, and the oldest units are taken as sold first"),
    `<div class="o-ord" style="--n:1">${gold("Add a purchase", 'data-gact="buy"')}<div class="o-two" style="margin-top:12px">${outline("Add a sale", 'data-gact="sale"')}${outline("Where to get them", 'data-go="gainguide"')}</div></div>`,
    section("Load a file", panel(row("Kite tradebook", { tile: tile("file", "blue"), sub: o.kite, button: o.file }), row("Mutual funds", { tile: tile("file", "aqua"), sub: `Add purchases by hand${o.hand ? `: ${o.hand} added` : ""}` }), row("US stocks", { tile: tile("globe", "pink"), sub: "Vested and INDmoney's own pages read their statements" })), { n: 2 }),
    L.length ? section("Dates missing", panel(...L.map(one)), { count: String(L.length), n: 3 }) : "", ok.length ? section("All dated", panel(...ok.map(one)), { count: String(ok.length), n: 4 }) : "", foot("Investment entries that say how many units were bought already have their date."));
}
export const newGuide = (G: { t: string; s: string; steps: string[] }[]): string => page(...G.map((g, i) => section(g.t, `${g.s ? html`<p class="o-mut" style="padding:0 6px 10px">${g.s}</p>` : ""}${panel(...g.steps.map((x, k) => `<div class="o-row">${NUM(k + 1)}<span class="o-grow">${x}</span></div>`))}`, { n: i })), foot('These steps can change when a site is updated. The dates and units in the statement are what you need for "Add a purchase".'));

/* ---------- If I sell ---------- */
export interface SellNew { few: string; out: Paise; keep: Paise; tax: Paise; loss: boolean; lt: Paise; st: Paise; ltTax: Paise; stTax: Paise; ltNote: string; stNote: string; /** ready markup */ tips: string[]; free: string; unit: string; lines: { d: string; says: string; gain: Paise; long: boolean }[]; more: number; note: string }
const taxOf = (v: Paise): string => (v < -50 ? `${rs(-v)} less` : rs(Math.max(0, v)));
export function newSellResult(o: SellNew | null): string {
  if (!o) return panel(quiet("Type how much you'd take out to see the gain and the tax."));
  return (o.few ? `<div style="margin-bottom:16px">${panel(row(o.few, { tile: tile("warn", "amber"), sub: "The rest is left out here" }))}</div>` : "")
    + section("What you get", panel(stat("You take out", rs(o.out)), stat("Long-term gain", signed(o.lt), { good: o.lt > 0, sub: `${o.ltNote}. Tax ${taxOf(o.ltTax)}` }), stat("Short-term gain", signed(o.st), { good: o.st > 0, sub: `${o.stNote}. Tax ${taxOf(o.stTax)}` }), stat("Tax in all", taxOf(o.tax)), stat("You keep", rs(o.keep), { bold: true, sub: "Before any exit load or charges" })))
    + (o.loss ? `<div style="margin-top:14px">${panel(row("This is a loss", { tile: tile("line", "blue"), sub: "It lowers the tax on other gains this year. What's left can be carried forward if you file on time" }))}</div>` : "")
    + (o.tips.length ? `<div style="margin-top:22px">${section("Ways to pay less", panel(...o.tips.map((t) => `<div class="o-row">${tile("bolt", "amber", true)}<span class="o-grow">${t}</span></div>`)))}</div>` : o.free ? `<div style="margin-top:14px">${panel(html`<div class="o-row"><span class="o-grow">${raw(doneMark("No tax on this"))}<span class="o-mut">${o.free}</span></span></div>`)}</div>` : "")
    + `<div style="margin-top:22px">${section(`${o.unit} sold, oldest first`, panel(...o.lines.map((x) => row(dayOf(x.d), { top: true, amount: signed(x.gain), good: x.gain > 0, subHtml: html`<span>${x.says}</span>${raw(pill(x.long ? "Long-term" : "Short-term"))}` })), o.more ? quiet(`and ${o.more} more purchases`) : ""), { count: String(o.lines.length + o.more) })}</div>`
    + (o.note ? html`<p class="o-mut" style="padding:14px 6px 0">${o.note}</p>` : "") + `<div style="margin-top:16px">${outline("I sold this: add the sale", 'data-gact="sold" style="width:100%"')}</div>`;
}
export function newSell(o: { name: string; value: Paise; says: string; mode: string; unit: string; typed: string }, result: string): string {
  return page(top(o.name, big(o.value), o.says), section("How much would you take out?", html`<div class="o-chips" role="group" aria-label="How much">${raw([["amount", "An amount"], ["units", o.unit], ["all", "All of it"]].map(([k, l]) => html`<button type="button" class="o-pick1" data-gmode="${k!}" aria-pressed="${String(o.mode === k)}">${l!}</button>`).join(""))}</div>${raw(o.mode === "all" ? "" : html`<div style="margin-top:12px"><label class="o-search" style="border-radius:14px"><span class="o-mut">${o.mode === "units" ? "" : "₹"}</span><input id="gwIn" type="text" inputmode="decimal" autocomplete="off" value="${o.typed}" placeholder="${o.mode === "units" ? "How many" : "Type an amount"}" aria-label="${o.mode === "units" ? "How many" : "Withdraw, in rupees"}"></label></div>`)}`, { n: 1 }), `<div class="o-sec" style="--n:2" id="gwRes" aria-live="polite">${result}</div>`, foot("These figures are estimates, not tax advice."));
}

/* ---------- Kite ---------- */

export function newKiteLinks(o: { done: number; all: number; need: [string, string, string][]; did: [string, string, Paise][]; open: number } | null): string {
  if (!o) return page(top("Kite links", "Nothing yet", "The links show here after you load Console's Tradebook"));
  return page(html`<section class="o-panel o-total o-sec"><p class="o-lbl">Linked to your entries</p><p class="o-fig">${String(o.done)} of ${String(o.all)}</p><span class="o-track" aria-hidden="true"><i style="width:${(o.done / Math.max(1, o.all) * 100).toFixed(1)}%;background:linear-gradient(90deg,#5EE6D8,#0C948E)"></i></span><p class="o-mut">From 1 April 2026. Linking doesn't change a balance</p></section>`,
    o.need.length ? section("Need your answer", panel(...o.need.map(([t, s, a]) => row(t, { tile: tile("warn", "amber"), sub: s, act: a }))), { count: String(o.need.length), n: 1 }) : "", o.did.length ? section(o.need.length ? "Linked by itself" : "All linked", panel(...o.did.map(([t, s, v]) => row(t, { top: true, amount: rs(v), subHtml: html`<span>${s}</span>${raw(doneMark("Linked"))}` }))), { n: 2 }) : "",
    o.open ? section("Not in your entries", panel(row(`${many(o.open, "step")} only in Kite's files`, { tile: tile("file", "blue"), sub: "See them in the wallet's months", act: 'data-go="kitemoney"' })), { n: 3 }) : "", `<div class="o-ord" style="--n:4">${gold("Open Zerodha Console", 'data-klc="1"')}</div>`);
}
export interface PathNew { sold: boolean; d: string; amt: Paise; way: { d: string; t: string; s: string; v: Paise }[]; kin: { k: string; d: string; t: string; s: string; v: Paise }[]; none: [string, string] | null; mine: string | null; differs: string; key: string }
export function newKitePath(o: PathNew | null): string {
  if (!o) return page(section("", panel(quiet("This step isn't in Kite's files any more."))));
  return page(top(`${o.sold ? "Sold" : "Bought"} ${dayOf(o.d)}`, big(o.amt), "", `<p class="o-mix" style="margin-top:6px">${o.mine === null ? doneMark("In Kite's own file") : o.differs ? due("Different from Kite") : doneMark("Matches Kite")}</p>`), o.way.length ? section(o.sold ? "Where the money went" : "Where the money came from", panel(...o.way.map((w, i) => row(w.t, { tile: tile(i ? "bars" : "bank", i ? "blue" : "aqua"), top: true, amount: rs(w.v), sub: `${dayOf(w.d)}. ${w.s}` }))), { n: 1 }) : "",
    o.kin.length ? section("Paid together with", panel(...o.kin.map((k) => row(k.t, { top: true, amount: rs(k.v), sub: `${dayOf(k.d)}. ${k.s}`, act: html`data-klp="${k.k}"` }))), { count: String(o.kin.length), n: 2 }) : "", o.none ? section("", panel(row(o.none[0], { tile: tile("info", "blue"), sub: o.none[1] })), { n: 3 }) : "",
    o.mine === null ? "" : section("Your entry", panel(row(o.differs ? "Different from Kite" : "The same as Kite's", { tile: tile("list", "blue"), sub: o.differs || "Date, units and amount", act: html`data-klk="${o.key}"` })), { n: 4 }));
}
export interface AddedNew { id: string; on: boolean; name: string; d: string; says: string; v: Paise }
export function newKiteAdded(o: { groups: [string, string, AddedNew[]][]; eff: [string, Paise][]; n: number } | null): string {
  if (!o) return page(top("Added from Kite", "Nothing", "Nothing here was added from Kite's files, or it's all marked as already in your balances"));
  const one = (x: AddedNew): string => html`<button type="button" class="o-row" role="checkbox" aria-checked="${String(x.on)}" data-adt="${x.id}"><span class="o-box${x.on ? " on" : ""}" aria-hidden="true">${raw(x.on ? ic("tick", 18) : "")}</span><span class="o-grow"><span class="o-hd"><span class="o-name">${x.name}</span><span class="o-amt">${rs(x.v)}</span></span><span class="o-mut">${[dayOf(x.d), x.says].filter(Boolean).join(". ")}</span></span></button>`;
  return page(html`<section class="o-panel o-total o-sec"><p class="o-lbl">Ticked as twice in your balances</p><p class="o-fig">${o.n ? String(o.n) : "None"}</p><p class="o-mut">${o.n ? "What they did to your balances" : "Tick the ones that shouldn't be here"}</p>${raw(o.eff.map(([t, v]) => stat(t, signed(v))).join(""))}</section>`,
    ...o.groups.map(([t, s, L], i) => section(t, html`<p class="o-mut" style="padding:0 6px 10px">${s}</p>${raw(panel(...L.map(one)))}`, { count: String(L.length), n: i + 1 })), o.n ? `<div class="o-ord" style="--n:90">${gold(`Fix the ${o.n} ticked`, 'data-adg="1"')}</div>` : "");
}
export interface KDivNew { key: string; name: string; d: string; v: Paise; says: string; state: "in" | "due" | "off" | "missing" }
const kdiv = (r: KDivNew): string => row(r.name, { top: true, amount: `+ ${rs(r.v)}`, good: true, subHtml: html`<span>${dayOf(r.d)}. ${r.says}</span>${raw(r.state === "in" ? doneMark("In your bank") : r.state === "due" ? due("Not come yet") : r.state === "off" ? "" : due("Not in your entries"))}`, ...(r.state === "missing" ? { button: sm("Add", html`data-dva="${r.key}" aria-label="Add ${r.name}'s dividend"`) } : { act: html`data-dv="${r.key}"` }) });
export function newKiteDivs(o: { fy: string; total: Paise; says: string; loaded: boolean; file: string; miss: KDivNew[]; rest: KDivNew[]; years: { y: number; t: string; says: string; on: boolean; rows: KDivNew[]; file: string }[] }): string {
  return page(top(`From Kite stocks in ${o.fy}`, big(o.total), o.says), `<div class="o-ord" style="--n:1">${o.file}<div style="margin-top:12px">${outline("Open Zerodha Console", 'data-dvc="1" style="width:100%"')}</div></div>`,
    o.loaded ? "" : section("Which file", panel(quiet("On Console, open Reports and download the dividend statement or the Tax P&L for the year, as Excel. The app matches each one with your bank's entry.")), { n: 2 }), o.miss.length ? section("Need a look", panel(...o.miss.map(kdiv)) + (o.miss.length > 1 ? `<div style="margin-top:12px">${outline(`Record all ${o.miss.length}`, 'data-dvf="1" style="width:100%"')}</div>` : ""), { count: String(o.miss.length), n: 3 }) : "",
    o.rest.length ? section(o.fy, panel(...o.rest.map(kdiv)), { count: String(o.rest.length), n: 4 }) : "", section("Earlier years", panel(...o.years.map((y) => (y.file ? row(y.t, { sub: y.says, button: y.file }) : opens(y.t, y.says, html`data-dvy="${String(y.y)}"`, y.on, y.rows.map(kdiv).join(""))))), { n: 5 }));
}
export function newKiteOld(o: { years: { t: string; n: number; file: string }[]; funds: string; fundsFile: string; how: string; miss: { id: string; name: string; says: string }[] }): string {
  const got = o.years.filter((y) => y.n).length;
  return page(top("Years loaded", html`${String(got)} of ${String(o.years.length)}`, "Profit and tax need the day and price of every share you still hold. Zerodha gives one file for each year, from your first trade"), `<div class="o-ord" style="--n:1">${gold("Open Zerodha Console", 'data-kt="console"')}</div>`,
    o.miss.length ? section("Still to match", panel(...o.miss.map((m) => row(m.name, { subHtml: due("Date missing") + html`<span>${m.says}</span>`, button: sm("Fix", html`data-kfix="${m.id}" aria-label="Fix ${m.name}"`) }))) + '<p class="o-mut" style="padding:10px 6px 0">Bonus shares and splits add shares without a purchase, so they aren\'t in a Tradebook. Add them by hand under Fix.</p>', { count: String(o.miss.length), n: 2 }) : "",
    section("Tradebook", panel(...o.years.map((y) => row(y.t, { subHtml: y.n ? doneMark(many(y.n, "trade")) : "<span>Not loaded</span>", button: y.n ? "" : y.file }))), { n: 3 }), section("Funds statement", panel(row("From 1 April 2026", { tile: tile("wallet", "aqua"), sub: o.funds, button: o.fundsFile })), { n: 4 }), foot(o.how));
}

/* ---------- NPS history ---------- */
export interface NpsPay { d: string; v: Paise; entry: string | null }
export function newNpsYears(o: { paid: Paise; worth: Paise; charges: Paise; got: string; years: { y: number; t: string; total: Paise; pays: NpsPay[]; now: boolean; on: boolean }[] } | null): string {
  if (!o) return page(top("NPS history", "Nothing yet", "Your payments show here after Get from Protean"));
  const pay = (p: NpsPay): string => row(dayOf(p.d), { top: p.entry !== "", amount: rs(p.v), subHtml: p.entry === null ? "" : p.entry ? doneMark("Your entry matches") + html`<span>${dayOf(p.entry, false)}</span>` : due("Not in your entries"), ...(p.entry === "" ? { button: sm("Add", html`data-na="addp" data-d="${p.d}" data-amt="${String(p.v)}"`) } : {}) }), cur = o.years.find((y) => y.now), old = o.years.filter((y) => !y.now);
  return page(top("Paid in since you joined", big(o.paid), "", stat("Worth now", rs(o.worth)) + (o.charges ? stat("Charges so far", rs(o.charges)) : "")), cur ? section(cur.t, panel(...(cur.pays.length ? cur.pays.map(pay) : [quiet("No payments.")])), { count: String(cur.pays.length), n: 1 }) : "",
    old.length ? section("Earlier years", panel(...old.map((y) => opens(y.t, y.pays.length ? `${rs(y.total)} in ${many(y.pays.length, "payment")}` : "No payments", html`data-ny="${String(y.y)}"`, y.on, y.pays.map(pay).join("")))), { count: String(old.length), n: 2 }) : "", foot(`Matching starts from 1 April 2026. Older payments are kept as history and aren't shown as missing.${o.got ? ` Collected from Protean on ${o.got}.` : ""}`));
}
