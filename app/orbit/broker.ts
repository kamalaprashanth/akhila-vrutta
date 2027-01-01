/** Wealth › Investments › a broker's page and its wallet, as drawn (approved 31 Dec 2026): Kite, Vested and INDmoney. The figures are calc/'s. */
import { html, raw } from "../core/dom.ts";
import { num, type MoneyData, type Paise } from "../modules/money/calc/data.ts";
import { holdGains, type GHold } from "../modules/money/calc/gains.ts";
import { holdingSum } from "../modules/money/calc/invest.ts";
import { usFigures } from "../modules/money/calc/stocks.ts";
import { depKey, depRate, monthsOf, usCheck, type UsLine, type UsMonth, type UsRec, type UsSite, type UsWork } from "../modules/money/calc/us.ts";
import { holdLine } from "./stocks.ts";
import { big, doneMark, due, ic, monthName, outline, panel, plain, quiet, row, rs, section, signed, stat, tile } from "./parts.ts";
import type { Fund } from "./fund.ts";

const dayOf = (d: string): string => `${+d.slice(8, 10)} ${monthName(d.slice(0, 7))}`, inr = (v: number): Paise => Math.round(v * 100), usd = (v: number): string => `${v < 0 ? "− " : ""}$${Math.abs(v).toFixed(2)}`, many = (n: number, w: string): string => `${n} ${w}${n === 1 ? "" : "s"}`;
const page = (L: string[], R: string[]): string => `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
const top = (lbl: string, fig: string, says: string, stats: string): string => html`<section class="o-panel o-total o-sec"><p class="o-lbl">${lbl}</p><p class="o-fig">${raw(fig)}</p>${raw(says ? html`<p class="o-mut">${says}</p>` : "")}${raw(stats)}</section>`;
const pct = (g: number, inv: number): string => (inv > 0 ? ` (${g >= 0 ? "+" : "−"}${Math.abs(g / inv * 100).toFixed(1)}%)` : "");
const holds = (d: MoneyData, H: GHold[]): string => section("Stocks", panel(...(H.length ? H.map((h) => holdLine(d, { g: holdGains(d, h), x: holdingSum(d, h), brk: "" })) : [quiet("No shares marked as held here yet.")])), { count: String(H.length), n: 6 });

/* ---------- Kite ---------- */
export interface KiteView { value: Paise; inv: Paise; about: string; main: Fund["main"]; acts: [string, string][]; file: string; /** In Need a look: words, more words, how it's tapped. */ look: [string, string, string][]; wallet: { now: Paise; diff: boolean; d: string } | null; links: { says: string; ask: boolean } | null; divs: string; added: [string, string] | null; stocks: GHold[] }
export function newKite(d: MoneyData, k: KiteView): string {
  const g = k.value - k.inv, L: string[] = [top("Stocks in Kite, value now", big(k.value), k.about, stat("Paid", rs(k.inv)) + stat(g < -50 ? "Loss" : "Profit", signed(g) + pct(g, k.inv), { good: g > 50 }))], R: string[] = [];
  L.push(`<div class="o-ord" style="--n:1">${html`<button type="button" class="o-gold" ${raw(k.main![0])}>${k.main![1]}</button>`}<div class="o-two" style="margin-top:12px">${k.acts.map(([a, t]) => outline(t, a)).join("")}${k.file}</div></div>`);
  if (k.look.length) L.push(section("Need a look", panel(...k.look.map(([t, s, a]) => row(t, { tile: tile("warn", "amber"), sub: s, ...(a ? { act: a } : {}) }))), { n: 2 }));
  L.push(`<div class="o-sec" style="--n:3">${panel(row("Wallet", { tile: tile("wallet", "aqua"), subHtml: k.wallet ? (k.wallet.diff ? due("Differs from Kite") : doneMark("Matches Kite")) + html`<span>${dayOf(k.wallet.d)}</span>` : "<span>Shows after Console's Funds statement</span>", amount: k.wallet ? plain(k.wallet.now) : undefined, act: 'data-go="kitemoney"' }))}</div>`);
  L.push(section("Records", panel(
    ...(k.links ? [row("Links to your entries", { tile: tile("link", "blue"), subHtml: k.links.ask ? due(k.links.says) : html`<span>${k.links.says}</span>`, act: 'data-go="kitelinks"' })] : []),
    row("Dividends", { tile: tile("coin", "aqua"), sub: k.divs, act: 'data-go="kitediv"' }), ...(k.added ? [row("Added from Kite", { tile: tile("plus", "pink"), sub: k.added[0], act: k.added[1] })] : []),
    row("Older trades", { tile: tile("clock", "amber"), sub: "For profit and tax, from Console's files", act: 'data-go="kiteold"' }), row("Profit and tax", { tile: tile("line", "blue"), sub: "Each share's gain, long-term and short-term", act: 'data-go="gains"' })), { n: 4 }));
  R.push(holds(d, k.stocks)); return page(L, R);
}
export interface KiteStep { key: string; d: string; name: string; about: string; amt: string; good: boolean; state: "ok" | "look" | "ask" | "none"; says: string; open: boolean }
/** The wallet's money, a month at a time, the latest open. `bal`: what Kite says was there at a day's end. */
export function newKiteMoney(w: { now: Paise; diff: Paise; d: string } | null, months: { ym: string; steps: KiteStep[] }[], bal: Record<string, Paise>, old: string): string {
  const one = (x: KiteStep, last: boolean): string => row(x.name, { top: true, amount: x.amt, good: x.good, subHtml: html`<span>${[dayOf(x.d), x.about].filter(Boolean).join(". ")}</span>${raw(x.state === "ok" ? doneMark(x.says) : x.state === "none" ? html`<span>${x.says}</span>` : due(x.says))}${raw(last && bal[x.d] != null ? html`<span>In Kite then ${plain(bal[x.d]!)}</span>` : "")}`,
    ...(x.open ? { act: html`data-kev="${x.key}"` } : { button: x.state === "ask" ? '<button type="button" class="o-ob sm" data-kt="ask">Answer</button>' : x.state === "none" ? html`<button type="button" class="o-ob sm" data-kadd="${x.key}">Add</button>` : "" }) });
  const list = (S: KiteStep[]): string => panel(...S.map((x, i) => one(x, !S.slice(0, i).some((y) => y.d === x.d))));
  const L = [top("In the wallet now", w ? big(w.now) : "Not known yet", w ? `${w.diff ? `${rs(w.diff)} ${w.diff > 0 ? "less" : "more"} than Kite had` : "Matches Kite"}, ${dayOf(w.d)}` : "Shows after Console's Funds statement", "")], R: string[] = [];
  const [a, ...rest] = months; if (a) L.push(section(monthName(a.ym), list(a.steps), { count: String(a.steps.length), n: 1 }));
  if (rest.length) R.push(`<div class="o-sec" style="--n:2"><div class="o-head"><h2>Earlier</h2></div></div>`, ...rest.map((m, i) => { const look = m.steps.filter((s) => s.state === "look" || s.state === "ask").length, no = m.steps.filter((s) => s.state === "none").length; return html`<details class="o-more" style="--n:${String(i + 3)}"><summary><span>${monthName(m.ym)}<span class="o-mut" style="display:block">${many(m.steps.length, "step")}${look ? `, ${look} need a look` : no ? `, ${no} not in your entries` : ", all match"}</span></span>${raw(ic("chev"))}</summary><div style="margin-top:12px">${raw(list(m.steps))}</div></details>`; }));
  R.push(html`<p class="o-mut o-ord" style="padding:0 6px;--n:98">Matching starts from 1 April 2026. ${old ? `Steps before ${dayOf(old)}, the wallet's first day here, are never added by themselves, because your balances already include them. ` : ""}Trades before April are kept for profit and tax only.</p>`);
  return page(L, R);
}

/* ---------- Vested and INDmoney ---------- */
export function newUsStart(name: string, steps: string[], pick: string): string {
  return `<div class="o-pg o-one">${top(name, "No statement yet", "Load each month's account statement, and your stocks, wallet and tax work themselves out", "")}<div class="o-ord" style="--n:1">${pick}</div>${section("Where to get them", panel(...steps.map((s, i) => `<div class="o-row"><span class="o-tile t-blue sm"><b style="font-size:16px">${i + 1}</b></span><span class="o-grow">${s}</span></div>`)), { n: 2 })}<p class="o-mut o-ord" style="padding:0 6px;--n:98">You can choose many files at once. You see what changes before anything is saved.</p></div>`;
}
export function newUs(d: MoneyData, s: UsSite, r: UsRec, W: UsWork, o: { pick: string; look: [string, string][]; wallet: string; bank: (id?: string) => string }): string {
  const F = usFigures(d, s, r, W), g = F.value - F.inv, L: string[] = [], R: string[] = [];
  L.push(top(`${many(F.rows.length, "stock")} in ${s.name}, value now`, big(F.value), F.fx > 0 ? `${usd(F.value$)} at $1 = ₹${F.fx.toFixed(2)}` : "", stat("Paid", rs(F.inv)) + stat(g < -50 ? "Loss" : "Profit", signed(g) + pct(g, F.inv), { good: g > 50 }) + stat("From the shares", signed(F.shares)) + stat("From the dollar's rate", signed(g - F.shares))));
  L.push(`<div class="o-ord" style="--n:1">${o.pick}<div style="margin-top:12px">${outline("Where to get the statements", 'data-us="how" style="width:100%"')}</div></div>`);
  if (o.look.length) L.push(section("Need a look", panel(...o.look.map(([t, q]) => row(t, { tile: tile("warn", "amber"), sub: q }))), { n: 2 }));
  L.push(`<div class="o-sec" style="--n:3">${panel(row("Wallet", { tile: tile("wallet", "aqua"), subHtml: o.look.length ? "<span>Every line of each month</span>" : doneMark("Matches the last statement"), amount: usd(W.cash), act: html`data-go="${o.wallet}"` }))}</div>`);
  L.push(section("If you sold today", panel(stat("Held over 24 months", signed(F.lt), { sub: "Long-term, taxed at 12.5%" }), stat("Held 24 months or less", signed(F.st), { sub: "Short-term, taxed at your slab" }), stat("Tax", F.tax > 50 ? `about ${rs(F.tax)}` : rs(0), { bold: true })), { n: 7 }));
  R.push(holds(d, F.rows.map((x) => x.h as unknown as GHold)));
  R.push(section("This tax year", panel(...F.sold.map((x) => { const p = F.payouts.some((t) => t.d === x.d), v = x.lt + x.st; return stat(`${x.name.replace(/\s*\(.*$/, "")} ${p ? "payout" : "sold"}`, signed(v), { sub: x.lt ? "Long-term, taxed at 12.5%" : "Short-term, taxed at your slab" }); }), stat("Dividends, counted as income", rs(inr(F.divs.inr)), { sub: usd(F.divs.usd) }), stat("US tax already taken", rs(inr(F.divs.taxInr)), { sub: `${usd(F.divs.tax)}. Counts against your tax in India` })), { n: 8 }));
  R.push(section("Money sent to it", panel(...W.deps.map((l) => { const x = r.dep[depKey(l)]; return row(`From ${o.bank(x?.bank)}`, { top: true, amount: usd(l.amt), sub: x?.inr ? `${dayOf(l.d)}. ${rs(num(x.inr))} at ₹${depRate(x, l).toFixed(2)}` : `${dayOf(l.d)}. At SBI's rate that day`, act: html`data-usd="${depKey(l)}"` }); }), F.charges > 0.5 ? stat("Charges", rs(inr(F.charges)), { sub: `GST and ${s.name}'s fee` }) : ""), { n: 9 }));
  R.push(section("Records", panel(row("Statements", { tile: tile("file", "blue"), subHtml: (o.look.length ? "" : doneMark("All add up")) + html`<span>Up to ${monthName(W.to.slice(0, 7))}, ${many(monthsOf(r).length, "month")}</span>` }), row("US shares for the return", { tile: tile("globe", "aqua"), sub: "What you held abroad, income and US tax", act: 'data-go="usca"' })), { n: 10 }));
  return page(L, R);
}
/** The dollars waiting, and every line with the balance after it (worked back from each statement's own closing balance). `words`: a line's name and details. */
export function newUsWallet(s: UsSite, r: UsRec, W: UsWork, fx: number, words: (l: UsLine) => [string, string]): string {
  const chk = usCheck(r), bad = new Set(chk.filter((x) => x.what === "cash").map((x) => x.to)), gap = new Set(chk.filter((x) => x.what === "gap").map((x) => x.to)), M = monthsOf(r).filter((m) => m.lines.length).reverse();
  const list = (m: UsMonth): string => { const off = bad.has(m.to); let bal = m.cash; const S = m.lines.map((l, i) => ({ l, i })).sort((a, b) => b.l.d.localeCompare(a.l.d) || b.i - a.i);
    const idle = S.filter(({ l }) => l.k === "other" && Math.abs(l.amt) < 0.005), lines = S.map(({ l, i }) => { if (idle.some((x) => x.i === i)) return idle[0]!.i === i ? row("Shares moved between accounts", { top: true, sub: `${dayOf(l.d)}. ${many(idle.length, "line")} from the broker, no money moved`, amount: usd(0) }) : ""; const after = bal; bal -= l.amt; const [t, q] = words(l); return row(t, { top: true, sub: [dayOf(l.d), q, off || l.k === "split" ? "" : `Balance ${usd(after)}`].filter(Boolean).join(". "), ...(l.k === "split" ? {} : { amount: `${l.amt > 0 ? "+ " : ""}${usd(l.amt)}`, good: l.amt > 0 }) }); });
    return panel(...lines, row("Closing balance", { bold: true, amount: usd(m.cash), top: true, subHtml: off ? due("The lines don't add up to it") : gap.has(m.from) ? due("An earlier statement is missing") : doneMark("Same as the statement") })); };
  const L = [top(`Waiting in ${s.name}`, `${html`${usd(W.cash)}`}`, `${rs(inr(W.cash * fx))} at today's rate, $1 = ₹${fx.toFixed(2)}`, "")], R: string[] = [], [a, ...rest] = M;
  if (a) L.push(section(monthName(a.to.slice(0, 7)), list(a), { n: 1 }));
  if (rest.length) R.push('<div class="o-sec" style="--n:2"><div class="o-head"><h2>Earlier</h2></div></div>', ...rest.map((m, i) => html`<details class="o-more" style="--n:${String(i + 3)}"><summary><span>${monthName(m.to.slice(0, 7))}<span class="o-mut" style="display:block">${many(m.lines.length, "line")}, ends at ${usd(m.cash)}</span></span>${raw(ic("chev"))}</summary><div style="margin-top:12px">${raw(list(m))}</div></details>`));
  if (!a) L.push(panel(quiet("No lines yet.")));
  return page(L, R);
}
