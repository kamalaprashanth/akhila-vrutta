/** Wealth's first pages in the new design (approved 31 Dec 2026): net worth, investments, loans and property. The figures are calc/wealth.ts's. */
import { html, raw } from "../core/dom.ts";
import { MN, ymOf, type YM } from "../modules/money/calc/dates.ts";
import { num, type MoneyData, type Paise } from "../modules/money/calc/data.ts";
import { GAIN_TYPES } from "../modules/money/calc/gains.ts";
import { balancesToday } from "../modules/money/calc/forecast.ts";
import { netWorth, npsKey, npsLines } from "../modules/money/calc/invest.ts";
import { INV_TYPES, lastMonths } from "../modules/money/calc/lists.ts";
import { isEmiLike } from "../modules/money/calc/loans.ts";
import { propRegd } from "../modules/money/calc/properties.ts";
import { rateTxt } from "../modules/money/calc/plan.ts";
import { sources } from "../modules/money/calc/updates.ts";
import { allLoans, cardTotals, holdings, investTotal, isClosed, isStale, nwHistory, openLoans, ownOwe, payoffLoans, propTotals, putIn, staleValues, typeGroup, whereItIs, type HoldingRow, type LoanX } from "../modules/money/calc/wealth.ts";
import { KIND_LBL, ONE_OF, PROP_ST, unitWord, type AccState } from "../modules/money/views/accounts.ts";
import { gainsLine } from "../modules/money/views/gains.ts";
import { lookHtml, whereHtml } from "../modules/money/views/hub.ts";
import { loansVisible } from "../core/adminkey.ts";
import { dress } from "../modules/money/views/txlist.ts";
import { everyMonth } from "./insights.ts";
import { installLines, lineOver } from "./line.ts";
import { bar, big, discWords, donut, due, gold, hero, ic, key, monthName, outline, over, panel, pctOf, pill, plain, quiet, row, rs, section, share, signed, stat, tile } from "./parts.ts";

type Sec = Parameters<typeof section>[2];
const list = (): { L: string[]; R: string[]; add: (to: string[], title: string, body: string, o?: Sec) => void; next: () => number } => { let k = 1; const next = (): number => k++; return { L: [], R: [], next, add: (to, title, body, o = {}) => { to.push(section(title, body, { ...o, n: next() })); } }; };
const page = (l: string[], r: string[], cls = "half", top = ""): string => top ? `<div class="o-pg"><div class="o-cols"><div class="o-col">${top}</div><div class="o-col">${l.join("")}</div><div class="o-col">${r.join("")}</div></div></div>` : `<div class="o-pg"><div class="o-cols ${cls}"><div class="o-col">${l.join("")}</div><div class="o-col">${r.join("")}</div></div></div>`;
const old = (body: string): string => `<div class="o-old">${dress(body)}</div>`;
/** What a gain says: "+ ₹1,000.00 (+10.0%)". */
const gain = (g: Paise, pct: number | null): string => html`<span class="o-gain${g < -50 ? " bad" : g > 50 ? " good" : ""}">${signed(g)}${pct !== null ? ` (${pct >= 0 ? "+" : "−"}${Math.abs(pct).toFixed(1)}%)` : ""}</span>`;

export function newWealth(d: MoneyData, st: AccState): string {
  const nw = netWorth(d), { own, owe, left } = ownOwe(nw), now = ymOf(d.today), { L, R, add, next } = list(), H = holdings(d), ln = openLoans(d), P = propTotals(d);
  const top = hero("wealth", share(own > 0 ? owe / own : owe > 0 ? 1 : 0, discWords("Net worth", big(nw.total)) + html`<p class="o-lbl two">at the end of ${monthName(now, false)}</p>`, `Net worth at the end of ${monthName(now)}: ${plain(nw.total)}. Owned ${rs(own)}, owed ${rs(owe)}`), key("rest", `Owned ${rs(own)}`) + key("full", `Owed − ${rs(owe)}`), gold("See all investments", "", "#/money/invest"));
  const types = new Set(H.map(([h]) => h.type)).size, more = nw.inv - investTotal(H).value, K = cardTotals(d, balancesToday(d)).all;
  add(L, "What you own", panel(row("Investments", { tile: tile("bars", "blue"), sub: H.length ? `${H.length} holding${H.length === 1 ? "" : "s"} of ${types} kind${types === 1 ? "" : "s"}${more > 50 ? `, and ${rs(more)} still to invest this month` : ""}` : "None yet", top: true, amount: rs(nw.inv), href: "#/money/invest" }), ...(nw.prop > 50 || P.props.length ? [row("Property", { tile: tile("house", "pink"), sub: nw.prop > 50 ? `${P.props.length} in all, at what was paid` : `${left > 50 ? `${rs(left)} paid so far. ` : ""}Not counted in net worth`, top: true, amount: nw.prop > 50 ? rs(nw.prop) : undefined, href: "#/money/props" })] : []), row("Banks and cash", { tile: tile("bank", "aqua"), sub: `At the end of ${monthName(now, false)}, in Money`, top: true, amount: plain(nw.banks), href: "#/money/banks" }), stat("Owned", rs(own), { bold: true })));
  add(L, "What you owe", panel(row("Loans", { tile: tile("bank", "blue"), sub: ln.open.length ? `${ln.open.length} open, after ${monthName(now, false)}'s payments` : "No open loans", top: true, amount: rs(nw.loans), href: "#/money/loans" }), row("Card bills", { tile: tile("card", "pink"), sub: `Still owed at the end of ${monthName(now, false)}`, top: true, amount: rs(nw.cards), href: "#/money/banks" }), stat("Owed", rs(owe), { bold: true })) + (left > 50 && !P.props.length ? html`<p class="o-mut" style="padding:10px 6px 0">${rs(left)} isn't counted: what you've marked as not in net worth.</p>` : ""));
  const sv = staleValues(d), miss = ln.open.filter(([, x]) => x.missed > 50), look = [...(sv?.left.length ? [row(`Update ${sv.left.length} investment value${sv.left.length === 1 ? "" : "s"}`, { tile: tile("bars", "amber"), sub: `${sv.left.slice(0, 3).join(", ")}${sv.left.length > 3 ? ` and ${sv.left.length - 3} more` : ""}. Older than a month, or not set`, href: "#/money/updates" })] : []), ...K.flatMap(({ a, c, pay }) => { const n = c?.due && pay > 50 ? Math.round((Date.parse(c.due) - Date.parse(d.today)) / 864e5) : 99; return n > 7 ? [] : [row(`${a.name ?? ""} bill`, { tile: tile("card", "pink"), top: true, amount: rs(pay), subHtml: n < 0 ? over(`Overdue by ${-n} day${n === -1 ? "" : "s"}`) : due(n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due in ${n} days`), act: html`data-card="${a.id}"` })]; }), ...miss.map(([l, x]) => row(`${l.name ?? ""}: missed payments`, { tile: tile("warn", "pink"), sub: "Paid by someone for you, to give back", top: true, amount: rs(x.missed), act: html`data-loan="${l.id}"` }))];
  if (look.length) add(L, "Needs a look", panel(...look), { count: String(look.length) });
  const all = nwHistory(d), N = st.nwN || 24, Q = N === "all" ? all : all.slice(-N);
  if (all.length > 1) { const a = Q[0]!, z = Q[Q.length - 1]!, dd = z.total - a.total, prev = all[all.length - 2]!;
    add(R, "Change over time", html`<div class="o-chips" role="group" aria-label="How far back">${raw(([[12, "1 year"], [24, "2 years"], ["all", "All"]] as [number | "all", string][]).map(([v, l]) => html`<button type="button" class="o-pick1" data-nwn="${String(v)}" aria-pressed="${String(N === v)}">${l}</button>`).join(""))}</div><div style="height:12px"></div>` + lineOver({ aria: "Net worth by month", title: `${dd >= 0 ? "Up" : "Down"} ${rs(dd)} since ${monthName(a.ym)}.`, ticks: Q.map((p) => MN[+p.ym.slice(5) - 1]!), full: Q.map((p) => monthName(p.ym) + (p.est ? ", estimated" : "")), lines: [{ name: "Net worth", color: "#2F56D0", v: Q.map((p) => p.total), says: Q.map((p) => plain(p.total)) }], foot: `${signed(z.total - prev.total)} since ${monthName(prev.ym, false)}. Tap a month for its figure. Earlier months are worked back from your entries, so treat them as a guide. The scale doesn't start at zero.` })); R.push(everyMonth(Q.map((p) => `${MN[+p.ym.slice(5) - 1]!} ${p.ym.slice(0, 4)}`), [["Net worth", Q.map((p) => p.total)], ["Banks", Q.map((p) => p.banks)], ["Investments", Q.map((p) => p.inv)], ...(Q.some((p) => p.prop > 50) ? [["Property", Q.map((p) => p.prop)] as [string, number[]]] : []), ["Cards", Q.map((p) => -p.cards)], ["Loans", Q.map((p) => -p.loans)]], next())); }
  const W = whereItIs(H, nw);
  if (W.total > 0) { const parts = [...W.parts].filter(([, v]) => v > 50).sort((a, b) => b[1] - a[1]), hi = parts[0]?.[1] ?? 0; add(R, "Where your money is", `<div class="o-panel o-bars">${parts.map(([n, v], i) => bar(n, rs(v), pctOf(v, W.total), hi ? v / hi : 0, i % 6)).join("")}</div>`); }
  installLines();
  return page(L, R, "half", top);
}

export function newInvest(d: MoneyData, open: Set<string>, px: string): string {
  const H = holdings(d), { L, R, add, next } = list(), add1 = outline("Add an investment", 'id="addHold" style="width:100%"');
  if (!H.length) return `<div class="o-pg">${panel(quiet("Add your mutual funds, stocks, PPF, NPS, EPF, gold and US stocks to see what they're worth."))}${add1}</div>`;
  const T = investTotal(H), kinds = INV_TYPES.filter((t) => H.some(([h]) => h.type === t)).map((t) => ({ t, g: typeGroup(H, t) })).sort((a, b) => b.g.value - a.g.value), colour = new Map(kinds.map((x, i) => [x.t, Math.min(i, 6)])), shown = kinds.filter((x) => x.g.value > 50);
  const top = hero("wealth", donut(shown.length ? shown.map((x) => ({ v: x.g.value, i: colour.get(x.t)! })) : [{ v: 1, i: 6 }], discWords("All investments", big(T.value)) + html`<p class="o-lbl two">worth now</p>`, `All investments: ${rs(T.value)}, of ${shown.length} kinds`), key("rest", `Put in ${rs(T.inv)}`) + key("full", `${T.gain >= 0 ? "Gain" : "Loss"} ${signed(T.gain)} (${T.pct >= 0 ? "+" : "−"}${Math.abs(T.pct).toFixed(1)}%)`), gold("Update this month", "", "#/money/updates"));
  const one = ([h, x]: HoldingRow): string => { const attr = GAIN_TYPES.includes(String(h.type)) ? "ghold" : "hold", pj = h.priceJump as { from?: number; to?: number } | undefined;
    const sub = [`Put in ${rs(x.inv)}`, x.byUnits ? `${x.units.toLocaleString("en-IN", { maximumFractionDigits: 3 })} ${unitWord(h.type, x.units)}` : "", x.isUsd ? `$${x.usdValue!.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ""].filter(Boolean).join(", ");
    return html`<button type="button" class="o-row o-hold" data-${raw(attr)}="${h.id}"><span class="o-grow"><span class="o-hd"><span class="o-name">${h.name ?? ""}</span><span class="o-amt">${rs(x.value)}</span></span><span class="o-hd">${raw(gain(x.gain, x.inv > 0 ? x.pct : null))}</span><span class="o-mut o-mix"><span>${sub}</span>${raw(h.excludeNW ? pill("Not in net worth") : "")}${raw(isStale(x) ? due("Update needed") : "")}${raw(pj ? over("Price jumped: check the units") : "")}</span></span>${raw(ic("chev"))}</button>`; };
  const kindRow = ({ t, g }: (typeof kinds)[number]): string => { const solo = g.rows.length === 1 && ONE_OF.includes(t), [h, x] = g.rows[0]!, on = open.has(t), noun = t === "Mutual Fund" ? "fund" : t === "Stock" || t === "US Stocks" ? "stock" : "holding", name = solo && h.name && h.name !== t ? h.name : t;
    const sub = `Put in ${rs(g.inv)}${solo ? (h.nps && npsLines(h) ? `. ${npsLines(h)!.map((l) => npsKey(l)).join(", ")} schemes` : x.epf || x.ppf ? `. About ${rs((x.epf ?? x.ppf)!.accrued)} interest this year` : "") : `. ${g.rows.length} ${noun}${g.rows.length === 1 ? "" : "s"}`}`;
    return html`<button type="button" class="o-row" ${raw(solo ? html`data-${raw(GAIN_TYPES.includes(t) ? "ghold" : "hold")}="${h.id}"` : html`data-hg="${t}" aria-expanded="${String(on)}"`)}><i class="o-ball o-c${String(colour.get(t)!)}"></i><span class="o-grow"><span class="o-hd"><span class="o-name">${name}</span><span class="o-amt">${rs(g.value)}</span></span><span class="o-hd">${raw(gain(g.gain, g.pct))}</span><span class="o-mut o-mix"><span>${sub}</span>${raw(solo && isStale(x) ? due("Update needed") : "")}</span></span><span class="o-turn${on ? " on" : ""}">${raw(ic("chev"))}</span></button>${raw(on && !solo ? `<div class="o-inner">${g.rows.map(one).join("")}</div>` : "")}`; };
  const up = sources(d), due1 = up.filter((s) => !s.ok).length;
  L.push(`<div class="o-ord" style="--n:${next()}">${panel(row("Stocks and funds", { tile: tile("list", "blue"), sub: "The full list, with each one's own page", href: "#/money/gains" }))}${due1 ? html`<p class="o-mut" style="padding:10px 6px 0">${`${up.length - due1} of ${up.length} up to date. To update: ${up.filter((s) => !s.ok).map((s) => s.name).join(", ")}.`}</p>` : ""}</div>`);
  add(L, "By kind", panel(...kinds.map(kindRow)), { count: `${H.length} holdings` });
  L.push(`<div class="o-ord" style="--n:${next()}">${add1}</div>`);
  const look = lookHtml(d), where = whereHtml(d), M = lastMonths(d, 12), put = putIn(d, M);
  if (look) R.push(`<div class="o-sec" style="--n:${next()}">${old(look)}</div>`);
  if (where) R.push(`<div class="o-sec" style="--n:${next()}">${old(where)}</div>`);
  if (put.values.some((v) => v > 0.5)) { const v = put.values.map((x) => Math.round(x * 100)); add(R, "Put in each month", lineOver({ aria: "Money invested by month", title: `About ${rs(Math.round(put.average * 100))} a month.`, ticks: M.map((m) => MN[+m.slice(5) - 1]!), full: M.map((m) => monthName(m)), lines: [{ name: "Invested", color: "#0A8377", v, says: v.map(rs) }], foot: "Tap a month for its figure. This month includes what's still planned." })); }
  R.push(`<div class="o-ord" style="--n:${next()}">${old(px + gainsLine(d))}</div>`, `<p class="o-mut" style="padding:0 6px;--n:99">Values are estimates, from the latest prices and what you last updated.</p>`);
  installLines(); return page(L, R, "half", top);
}

/** What each loan says under its name. */
function loanSub(d: MoneyData, l: LoanX[0], x: LoanX[1], closed: boolean): string {
  const b = x.b!; if (closed) return l.closedOn ? `Closed in ${monthName(l.closedOn as YM)}` : "Fully repaid";
  return x.k === "cardemi" ? `${rs(x.emiNow)} a month, plus GST. Ends ${x.end ? monthName(x.end) : "when it's paid"}` : x.k === "emi" ? (x.s ? `${rs(x.emiNow)} a month, ${rateTxt(x.rateNow)}%. Ends ${monthName(x.end!)}` : `No fixed schedule${b.rate ? `, ${rateTxt(b.rate)}%` : ""}`)
    : x.k === "family" ? (x.own.borrowed ? `No interest. ${rs(x.own.repaid)} given back of ${rs(x.own.borrowed)}` : "No interest. Nothing borrowed yet") : `Bank ${rs(x.bank)}, your own ${rs(x.own.out)}${x.missed > 50 ? `, missed ${rs(x.missed)}` : ""}. ${rs(x.emiNow)} a month, ${rateTxt(x.rateNow)}%`;
}
export function newLoans(d: MoneyData, payoff: string, shared: string): string {
  const A = allLoans(d), after = netWorth(d).loans, { L, R, add, next } = list(), openL = A.all.filter(([l, x]) => !isClosed(d, l, x)), done = A.all.filter(([l, x]) => isClosed(d, l, x)), ends = openL.map(([, x]) => x.end).filter((x): x is YM => !!x).sort().pop();
  const one = ([l, x]: LoanX): string => { const closed = isClosed(d, l, x), b = x.b!, base = isEmiLike(x.k) ? num(b.principal) : x.k === "family" ? x.own.borrowed : num(b.principal) + x.own.borrowed, pct = base > 0 ? Math.min(100, Math.max(0, (1 - x.out / base) * 100)) : 0;
    if ((l as { hidden?: boolean }).hidden && !loansVisible()) return row("Other loan", { tile: tile("eyeoff", "blue"), sub: `${closed ? "Closed" : `${rs(x.emiNow)} a month`}. Hidden`, amount: rs(x.out) });
    return html`<button type="button" class="o-row" data-loan="${l.id}">${raw(tile(/home|house|flat|property/i.test(String(l.name)) ? "house" : /car|vehicle|bike/i.test(String(l.name)) ? "car" : x.k === "family" ? "people" : x.k === "cardemi" ? "card" : "bank", x.k === "family" ? "pink" : "blue"))}<span class="o-grow"><span class="o-hd"><span class="o-name">${l.name ?? ""}</span><span class="o-amt">${rs(x.out)}</span></span><span class="o-mut o-mix"><span>${loanSub(d, l, x, closed)}${l.lender ? `. ${l.lender}` : ""}</span>${raw(pill(KIND_LBL[x.k]!))}${raw((l as { hidden?: boolean }).hidden ? pill("Hidden") : "")}${raw(x.missed > 50 ? over("Missed payments") : "")}</span>${raw(base > 0 && pct >= 0.05 && !closed ? html`<span class="o-track"><i style="width:${pct.toFixed(1)}%;background:linear-gradient(90deg,#5EE6D8,#0C948E)"></i></span><span class="o-mut" style="margin-top:4px">${pct.toFixed(1)}% paid off</span>` : "")}</span>${raw(ic("chev"))}</button>`; };
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">You owe</p><p class="o-fig">${raw(big(A.owed))}</p>${raw((after !== A.owed ? stat(`After ${monthName(ymOf(d.today), false)}'s payments`, rs(after), { sub: "This is the figure in your net worth" }) : "") + stat("Paid each month", rs(A.emi)) + (ends ? stat("The last bank loan ends", monthName(ends)) : ""))}</section>`);
  add(L, "Loans", panel(...(openL.length ? openL.map(one) : [quiet("No open loans. Add bank loans, money from family and friends, or a mix of both.")]), openL.length > 1 ? stat("Owed in all", rs(A.owed), { bold: true }) : ""), { count: String(openL.length) });
  L.push(`<div class="o-ord" style="--n:${next()}">${outline("Add a loan", 'id="addLoan" style="width:100%"')}</div>`);
  if (done.length) L.push(`<details class="o-more" style="--n:${next()}"><summary>Closed loans, ${done.length}${ic("chev")}</summary><div style="margin-top:12px">${panel(...done.map(one))}</div></details>`);
  const first = [...payoffLoans(d)].sort((a, b) => b.rate - a.rate)[0];
  if (first) add(R, "Which loan first", panel(html`<div class="o-row"><span class="o-grow"><span class="o-name" style="font-weight:700">${first.rate > 0 ? `Put anything extra into ${first.name}.` : "None of them charges interest."}</span><span class="o-mut">${first.rate > 0 ? `It charges the most, ${rateTxt(first.rate)}% a year, so paying it early saves the most.` : "Paying early saves nothing, so give back whichever matters most to you."}</span></span></div>`));
  if (payoff) R.push(`<div class="o-sec" style="--n:${next()}">${old(payoff)}</div>`);
  if (shared) R.push(`<div class="o-ord" style="--n:${next()}">${old(shared)}</div>`);
  R.push(`<p class="o-mut" style="padding:0 6px;--n:99">End dates and interest are worked out at today's rate. This is a guide, not financial advice.</p>`);
  return page(L, R);
}

export function newProps(d: MoneyData): string {
  const T = propTotals(d), { L, R, add, next } = list();
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">Your own money in property</p><p class="o-fig">${raw(big(T.own))}</p>${raw(stat("Still owed to banks", rs(T.owedBank)) + stat("Still owed to family", rs(T.owedFam)) + stat("Counted in net worth", rs(T.inNetWorth)))}</section>`);
  L.push(`<div class="o-ord" style="--n:50">${html`<div class="o-two"><button type="button" class="o-ob" data-pact="newprop">Add a property</button><button type="button" class="o-ob" data-pact="cats">Categories</button></div>`}</div>`);
  const one = ([p, c]: (typeof T.props)[number]): string => { const reg = propRegd(p), val = num(p.value), pct = val > 0 ? Math.min(1, c.price / val) : 0, toPay = !reg && val > 0 && val - c.price > 50 ? val - c.price : 0;
    return html`<section class="o-panel o-goal o-sec" style="--n:${String(next())}"><button type="button" class="o-row" data-prop="${p.id}">${raw(tile("house", "pink"))}<span class="o-grow"><span class="o-name b">${p.name ?? ""}</span><span class="o-mut o-mix"><span>${PROP_ST[String(p.status)] || ""}</span>${raw(p.nw ? pill("In net worth") : "")}</span></span>${raw(ic("chev"))}</button>${raw(!reg && val > 0 ? html`<span class="o-track"><i style="width:${(pct * 100).toFixed(1)}%;background:linear-gradient(90deg,#FF9CC0,#C22E6E)"></i></span><p class="o-mut" style="padding:6px 0 4px">${pct * 100 < 1 ? (pct * 100).toFixed(1) : String(Math.round(pct * 100))}% of the agreed ${rs(val)} is paid</p>` : "")}${raw(stat(reg || !(val > 0) ? (c.interest > 50 ? "Cost, with interest" : "Cost") : "Paid so far", rs(reg || !(val > 0) ? c.withInt : c.cost)) + stat("Your own money in", rs(c.own)) + (c.owed > 50 ? stat("Still owed", rs(c.owed), { sub: c.owedBy.map((x) => `${x.name} ${rs(x.amt)}`).join(", ") }) : "") + (toPay ? stat("Still to pay the builder", rs(toPay)) : ""))}</section>`; };
  if (T.props.length) R.push(`<div class="o-goals">${T.props.map(one).join("")}</div>`); else R.push(panel(quiet("No properties yet. Add one to keep what it has cost you, with the loan's interest.")));
  R.push(`<p class="o-mut" style="padding:0 6px;--n:99">Your own money is what came out of your pocket: payments you made, loan payments with their interest, and what you gave back to family. What a bank or family paid for you shows as still owed until you repay it.</p>`);
  return page(L, R, "two");
}
