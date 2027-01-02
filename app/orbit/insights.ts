/** Money › Insights in the new design (rounds 6 to 8, approved 31 Dec 2026): a month, trends, a year and the home. The figures are calc/months.ts's. */
import { html, raw } from "../core/dom.ts";
import { aiOn } from "../core/ai.ts";
import type { MoneyData, Paise } from "../modules/money/calc/data.ts";
import { addM, MN, pad, ymOf, type YM } from "../modules/money/calc/dates.ts";
import { catLbl } from "../modules/money/calc/insights.ts";
import { bankFigures, bankShares, cardCashback, endOn, plannedHere, SMALL, spentShown } from "../modules/money/calc/mainbank.ts";
import { lastMonths } from "../modules/money/calc/lists.ts";
import { addUp, averageDone, homeYear, incOf, limitRows, plannedAmt, resvYearRows, runningDays, runningSpend, savingsRate, whereWent, yearKept, yearTotals } from "../modules/money/calc/months.ts";
import { mainFigures, moveNames } from "../modules/money/calc/today.ts";
import { paidMap, planned } from "../modules/money/calc/plan.ts";
import { homeTag, othersName, type InsState } from "../modules/money/views/insights.ts";
import { dress } from "../modules/money/views/txlist.ts";
import { installLines, lineOver } from "./line.ts";
import { backNote, mostly, outName } from "./money.ts";
import { bar, BARS, big, doneMark, due, ic, monthName, over, panel, pctOf, plain, quiet, row, rs, section, signed, stat, tile } from "./parts.ts";

export const nav = (label: string, back: string, next: string, stop = false): string => html`<div class="o-month"><button type="button" class="o-round back" ${raw(back)} aria-label="Earlier">${raw(ic("chev"))}</button><b class="o-name">${label}</b><button type="button" class="o-round" ${raw(next)} aria-label="Later"${raw(stop ? " disabled" : "")}>${raw(ic("chev"))}</button></div>`;
const chips = (list: [string, string][], attr: string, on: string, label: string): string => html`<div class="o-chips" role="group" aria-label="${label}">${raw(list.map(([k, l]) => html`<button type="button" class="o-pick1" data-${raw(attr)}="${k}" aria-pressed="${String(k === on)}">${l}</button>`).join(""))}</div>`;
const mon = (ym: YM): string => MN[+ym.slice(5) - 1]!;
const p100 = (v: number | null): Paise => Math.round((v ?? 0) * 100);
export const fold = (title: string, body: string, n: number): string => (body ? `<details class="o-more" style="--n:${n}"><summary>${title}${ic("chev")}</summary><div class="o-old">${dress(body)}</div></details>` : "");
/** The months behind a graph, the latest first. */
export const everyMonth = (months: string[], cols: [string, number[]][], n: number): string => fold("See every month", `<div class="card o-tbl"><div class="tw"><table><thead><tr><th>Month</th>${cols.map(([c]) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${months.map((m, i) => html`<tr><td>${m}</td>${raw(cols.map(([, v]) => html`<td>${plain(v[i] ?? 0)}</td>`).join(""))}</tr>`).reverse().join("")}</tbody></table></div></div>`, n);
const two = (l: string[], r: string[], cls = "half"): string => `<div class="o-cols ${cls}"><div class="o-col">${l.join("")}</div><div class="o-col">${r.join("")}</div></div>`;

export function newMonth(d: MoneyData, st: InsState, old: { split: string; days: string; reserve: string }): string {
  const now = ymOf(d.today), ym = st.hm || now, out = bankShares(d, ym, 11), cb = cardCashback(d, [ym]), name = monthName(ym, false), f = bankFigures(d, ym), carry = Math.max(0, f.income - incOf(f)), mv = ym === now ? mainFigures(d) : null, other = Math.abs(f.other) >= SMALL;
  const L: string[] = [], R: string[] = []; let k = 0; const add = (to: string[], title: string, body: string, o: Parameters<typeof section>[2] = {}): void => { to.push(section(title, body, { ...o, n: k++ })); };
  L.push(nav(monthName(ym), 'data-hm="-1"', 'data-hm="1"'));
  // one amount for the month's end on every page: what the main account is left with (owner, 1 Jan 2027)
  const head = !f.name ? `In less out in ${name}` : endOn(f.name, ym), neg = (f.left ?? 0) < -50, left = f.left == null ? "Not known" : plain(f.left);
  const about = !f.name ? "All your accounts together." : f.left == null ? `The bank's own lines for the end of ${name} are missing, so its balance then isn't known.` : `Only money that came into ${f.name} and left it${ym > now ? ", as planned" : ""}.${mv && mv.moveS > 50 ? ` ${rs(mv.moveS)} of what goes out still has to go to ${moveNames(mv.moves)}, for what they pay this month.` : ""}`;
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">${head}</p><p class="o-fig${neg ? " o-short" : f.left == null ? " o-word" : ""}">${raw(f.left == null ? "Not known" : `${neg ? "− " : ""}${big(Math.abs(f.left))}`)}</p>${raw((ym > now && f.name && Math.abs(f.start) > 50 ? stat(`Left from ${monthName(addM(ym, -1), false)}`, signed(f.start)) : "") + stat("In", signed(f.income), { good: true, sub: carry > 50 ? `With ${rs(carry)} left from ${monthName(addM(ym, -1), false)}` : "" }) + stat("Spent", `− ${rs(spentShown(f))}`) + (f.investment ? stat("Invested", f.investment > 0 ? `− ${rs(f.investment)}` : signed(-f.investment)) : "") + (f.setAside > 50 ? stat("Set aside for big bills", `− ${rs(f.setAside)}`) : "") + (other ? stat(f.other > 0 ? "Other money out" : "Other money in", f.other > 0 ? `− ${rs(f.other)}` : signed(-f.other), { sub: "Loans, moves with your other accounts, an early salary, and card bills paid in another month" }) : "") + stat(f.name ? `Left in ${f.name}` : "In less out", left, { bold: true }))}<p class="o-mut">${about}</p></section>`);
  const lim = new Map(limitRows(d, ym).map((x) => [x.c.id, x])), overN = [...lim.values()].filter((x) => x.p > 100).length, most = out.rows[0]?.[1] ?? 0, line = [mostly(d, out.rows, out.total, ym >= now), overN ? `${overN} ${overN === 1 ? "category is" : "categories are"} over ${overN === 1 ? "its" : "their"} limit.` : ""].filter(Boolean).join(" ");
  const note = (c: string): string => { const x = lim.get(c); return !x ? "" : x.p > 100 ? due(`Over by ${rs(x.sp - x.lim)}`) + html`<span>limit ${rs(x.lim)}</span>` : html`<span>${rs(x.lim - x.sp)} left of ${rs(x.lim)}</span>`; };
  add(L, "Categories", `<div class="o-panel o-bars">${line ? html`<p>${line}</p>` : ""}${out.rows.length ? out.rows.map(([c, v], i) => bar(outName(d, c, cb), plain(v), pctOf(v, out.total), most ? v / most : 0, c.startsWith("__") && c !== "__inv" && c !== "__aside" ? 6 : i % 6, { noteHtml: note(c) + backNote(c, cb), ...(d.byId("categories", c) ? { act: html`data-ymc="${`${ym}|${c}`}"` } : {}) })).join("") : quiet("Nothing goes out this month.")}</div>`, { count: String(out.rows.length) });
  L.push(fold("By account, income and investments", old.split, k++));
  const run = runningDays(d, ym);
  if (run.length > 1 && run[run.length - 1]! > 0) add(R, "Daily spending", lineOver({ aria: `Spent so far by each day of ${name}`, ticks: run.map((_, i) => String(i + 1)), full: run.map((_, i) => `Spent by ${i + 1} ${name}`), lines: [{ name: "Spent", color: "#2F56D0", v: run, says: run.map((v) => `− ${rs(v)}`) }], foot: "By the date it was spent, cards too. Tap a day for its total." }));
  R.push(fold("Day by day", old.days, k++));
  if (old.reserve) R.push(fold("Big-bills money this month", old.reserve, k++));
  const items = planned(d, ym).filter(plannedHere(d, ym)) as (ReturnType<typeof planned>[number] & { paidC?: boolean; changed?: boolean; day?: number | null })[], paid = paidMap(d);
  const planRow = (it: (typeof items)[number]): string => { const p = paid.get(it.key) as { act?: string } | undefined, done = !!p || !!it.paidC, late = !done && ym === now && !!it.day && it.day < +d.today.slice(8);
    const act = it.src === "r" || it.src === "b" ? html`data-mi="${`${it.id}|${ym}`}"` : it.src === "c" ? html`data-card="${it.id}"` : it.src === "l" || it.src === "p" ? html`data-loan="${it.id}"` : "";
    const o = { subHtml: (p?.act === "missed" ? over("Missed") : done ? doneMark() : it.src === "b" ? html`<span>Budget</span>` : late ? due("Still to confirm") : "") + (it.day && it.src !== "c" ? html`<span>${String(it.day)} ${name}</span>` : "") + (it.changed ? due("Changed this month") : ""), amount: it.type === "income" ? signed(plannedAmt(it)) : rs(plannedAmt(it)), good: it.type === "income" };
    return act ? row(it.name, { ...o, act }) : row(it.name, o); };
  add(R, "Everything planned", panel(...(items.length ? items.map(planRow) : [quiet("Nothing planned for this month.")])) + `<p class="o-mut" style="padding:10px 6px 0">Tap a regular item to change its amount, or skip it, for ${name} only.</p>`, { link: "Bills and plan", href: "#/money/plan" });
  if (aiOn()) add(R, "Look further", panel(row("Advisor", { sub: "A check-up of your whole picture, and your questions", tile: tile("chat", "aqua"), href: "#/money/advisor" })));
  installLines();
  return `<div class="o-pg">${two(L, R)}</div>`;
}

export function newTrends(d: MoneyData, st: InsState): string {
  const N = st.trN || 12, now = ymOf(d.today), M = lastMonths(d, N), F = M.map((ym) => bankFigures(d, ym)), ticks = M.map(mon), full = M.map((m) => monthName(m));
  const inc = F.map(incOf), exp = F.map((f) => f.expense), inv = F.map((f) => Math.max(0, f.investment)), ir = inc.map((v) => v / 100), er = exp.map((v) => v / 100);
  const L: string[] = [], R: string[] = []; let k = 0; const add = (to: string[], title: string, body: string): void => { to.push(section(title, body, { n: k++ })); };
  L.push(chips([["6", "6 months"], ["12", "12 months"], ["24", "24 months"]], "trn", String(N), "How far back"));
  const best = inc.map((v, i) => v - exp[i]!), top = best.indexOf(Math.max(...best.slice(0, -1)));
  add(L, "In and out", lineOver({ aria: "Money in, spent and invested by month", title: N > 1 && best[top]! > 0 ? `You kept the most in ${monthName(M[top]!)}.` : "", ticks, full, lines: [{ name: "In", color: "#087A6E", v: inc, says: inc.map(signed) }, { name: "Spent", color: "#2F56D0", v: exp, says: exp.map((v) => `− ${rs(v)}`) }, { name: "Invested", color: "#6A49E0", v: inv, says: inv.map(rs) }], foot: `Spent ${rs(p100(averageDone(d, M, er)))} a month on average. ${monthName(now, false)} includes what's still due. Tap a month for its figures.` }));
  L.push(everyMonth(M.map((m) => `${mon(m)} ${m.slice(0, 4)}`), [["In", inc], ["Spent", exp], ["Invested", inv]], k++));
  const { rate, average } = savingsRate(d, M, ir, er);
  if (average != null) add(L, "Savings rate", lineOver({ aria: "The part of your income you kept, by month", title: average >= 0 ? `You kept ${average.toFixed(0)}% of what came in.` : `More went out than came in, most of all in ${monthName(M[rate.indexOf(Math.min(...rate.map((v) => v ?? 1e9)))]!)}.`, ticks, full, lines: [{ name: "Kept", color: "#2F56D0", v: rate, says: rate.map((v) => (v == null ? "Nothing came in" : `${v.toFixed(1)}%`)) }], foot: "The part of your income you didn't spend. Investing counts as keeping." }));
  // where it went, over a period; a category opens to what's inside
  const P: [string, string][] = [["month", "This month"], ["last", "Last month"], ["3m", "3 months"], ["ytd", "This year"], ["12m", "12 months"]], p = st.trP || "month", drill = st.trD || "";
  const ms = p === "month" ? [now] : p === "last" ? [addM(now, -1)] : p === "3m" ? lastMonths(d, 3, addM(now, -1)) : p === "ytd" ? Array.from({ length: +now.slice(5) }, (_, i) => `${now.slice(0, 4)}-${pad(i + 1)}`) : lastMonths(d, 12, addM(now, -1)), w = whereWent(d, ms, drill, bankFigures), max = w.top[0]?.[1] ?? 0;
  const opens = (c: string): boolean => !drill && c !== "__other" && ms.some((ym) => { const s = bankFigures(d, ym).sub.get(c); return !!s && (s.size > 1 || !s.has(c)); });
  add(R, drill ? `Inside ${catLbl(d, drill)}` : "Where the money went", chips(P, "trp", p, "Period") + `<div class="o-panel o-bars" style="margin-top:12px">${w.top.length ? w.top.map(([c, v], i) => bar(drill ? (c === drill ? `${catLbl(d, drill)}, general` : c === "__other" ? "Everything else" : catLbl(d, c).replace(/^.*› /, "")) : outName(d, c), rs(p100(v)), pctOf(v, w.total), max ? v / max : 0, c === "__other" ? 6 : i, opens(c) ? { act: html`data-trd="${c}"` } : {})).join("") : quiet("No spending in this period.")}</div>`);
  const opts = addUp(F.map((f) => f.byCat)).filter(([c]) => c !== "cardopen");
  if (opts.length) { const c = opts.some(([x]) => x === st.trC) ? st.trC! : opts[0]![0], v = F.map((f) => f.byCat.get(c) || 0);
    add(R, "One category over time", html`<div class="o-panel o-field"><label for="trCat">Category</label><select id="trCat" class="o-sel">${raw(opts.map(([x]) => html`<option value="${x}"${raw(x === c ? " selected" : "")}>${catLbl(d, x)}</option>`).join(""))}</select></div>` + `<div style="height:12px"></div>` + lineOver({ aria: `${catLbl(d, c)} by month`, title: `About ${rs(p100(averageDone(d, M, v.map((x) => x / 100))))} a month.`, ticks, full, lines: [{ name: catLbl(d, c), color: "#2F56D0", v, says: v.map(rs) }], foot: "Tap a month for its figure." }) + (d.byId("categories", c) ? html`<button type="button" class="o-link" style="margin-top:12px" data-ymc="${`${now}|${c}`}">Its entries this month</button>` : "")); }
  const y = +now.slice(0, 4), m = +now.slice(5), a = runningSpend(d, y, m, bankFigures), b = runningSpend(d, y - 1, 12, bankFigures);
  if (b.some((v) => v! > 0.5)) { const A = p100(a[m - 1]!), Z = p100(b[m - 1]!), dd = A - Z; add(R, "This year and last", panel(row(`Spent by ${mon(now)} ${y}`, { sub: `${rs(dd)} ${dd >= 0 ? "more" : "less"} than by ${mon(now)} ${y - 1}`, amount: rs(A) }), row(`Spent by ${mon(now)} ${y - 1}`, { amount: rs(Z) }))); }
  installLines();
  return `<div class="o-pg">${two(L, R)}</div>`;
}

export function newYear(d: MoneyData, st: InsState): string {
  const now = ymOf(d.today), y = st.year || +d.today.slice(0, 4), M = Array.from({ length: 12 }, (_, i) => `${y}-${pad(i + 1)}`), F = M.map((m) => bankFigures(d, m)), T = yearTotals(F), K = yearKept(F), H = resvYearRows(d, y), ahead = M[11]! > now;
  const L: string[] = [], R: string[] = []; let k = 0; const add = (to: string[], title: string, body: string, o: Parameters<typeof section>[2] = {}): void => { to.push(section(title, body, { ...o, n: k++ })); };
  L.push(nav(String(y), 'data-yr="-1"', 'data-yr="1"'));
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">${K.kept < 0 ? `Spent above what came in, ${y}` : `Kept in ${y}`}</p><p class="o-fig">${raw(big(Math.abs(K.kept)))}</p><p class="o-mut">${K.rate != null && K.kept >= 0 ? `${K.rate.toFixed(0)}% of what came in. Investing counts as keeping.` : "This includes anything a loan paid for."}${ahead ? " Months to come are as planned." : ""}</p>${raw(stat("In", signed(K.in), { good: true }) + stat("Spent", `− ${rs(K.spent)}`) + stat("Invested", rs(T.investment)) + (T.setAside > 50 ? stat("Set aside for big bills", rs(T.setAside)) : ""))}</section>`);
  const exp = F.map(spentShown), hi = Math.max(...exp), at = exp.indexOf(hi);
  add(L, "Spending by month", `<div class="o-panel o-months">${hi > 50 ? html`<p>${monthName(M[at]!, false)} ${M[at]! >= now ? "is planned to be" : "was"} the heaviest month.</p>` : ""}${M.map((m, i) => { const [a, b] = BARS[i === at ? 3 : 0]!; return html`<button type="button" class="o-mrow" data-ym="${m}" aria-label="${monthName(m)}: ${rs(exp[i]!)}. See its entries"><span>${mon(m)}</span><span class="o-track"><i style="width:${String(hi > 0 ? Math.max(0, Math.round(exp[i]! / hi * 100)) : 0)}%;background:linear-gradient(90deg,${a},${b})${m > now ? ";opacity:.45" : ""}"></i></span><span class="o-amt">${plain(exp[i]!)}</span></button>`; }).join("")}</div>${ahead ? '<p class="o-mut" style="padding:10px 6px 0">Paler months are planned, not spent yet.</p>' : ""}`);
  if (H?.rows.length) add(R, "Big-bills money", panel(stat("Put aside", rs(H.put)), stat("Paid for big bills", rs(H.out)), stat("Holds at the end", rs(H.rows[H.rows.length - 1]!.end), { bold: true })));
  const go = (n: string, s: string, i: Parameters<typeof tile>[0], c: Parameters<typeof tile>[1], t: string): string => row(n, { sub: s, tile: tile(i, c), act: html`data-ytab="${t}"` });
  add(R, "Look further", panel(go("Year in review", "The year told in a page, against the year before", "star", "pink", "review"), go("Month by month", "What's left at each month's end, and what came in and went out", "cal", "amber", "table"), go("Categories by month", "Where the year's money went", "bars", "blue", "expense"), go("Income by month", "Where it came from", "tray", "aqua", "income"), H?.rows.length ? go("Big-bills money by month", "Put aside, paid out and held", "coin", "amber", "reserve") : "", row("Tax for the year", { sub: "In Wealth, Tax", tile: tile("file", "blue"), href: "#/money/taxes" })));
  return `<div class="o-pg">${two(L, R)}</div>`;
}

export function newHome(d: MoneyData, st: InsState): string {
  const yNow = d.today.slice(0, 4), y = st.homeYr || yNow, tag = homeTag(d), H = homeYear(d, y), top = nav(y, `data-hyr="${+y - 1}"${H.years[0]! >= y ? " disabled" : ""}`, `data-hyr="${+y + 1}"`, y >= yNow), who = othersName(d);
  if (!H.any) return `<div class="o-pg">${top}${panel(quiet(`Nothing is tagged ${tag} yet. Tag home expenses ${tag}, and add the ones your spouse pays with the account set to the person who paid.`))}</div>`;
  const tot = H.you + H.her, L: string[] = [top], R: string[] = [], max = H.cats.length ? H.cats[0]![1].you + H.cats[0]![1].her : 0, ms = H.months.filter((m) => m.you + m.her > 50).reverse();
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">Spent on ${tag} in ${y}</p><p class="o-fig">${raw(big(tot))}</p>${raw(stat("Paid by you", rs(H.you)) + stat(`Paid by ${who}`, rs(H.her)))}</section>`);
  if (H.cats.length) L.push(section("Where it went", `<div class="o-panel o-bars">${H.cats.map(([c, v], i) => bar(c === "none" ? "Uncategorised" : catLbl(d, c), rs(v.you + v.her), pctOf(v.you + v.her, tot), max ? (v.you + v.her) / max : 0, i % 6, v.her > 50 ? { noteHtml: html`<span>You ${rs(v.you)}, ${who} ${rs(v.her)}</span>` } : {})).join("")}</div>`, { n: 1 }));
  R.push(section("Month by month", panel(...(ms.length ? ms.map((m) => row(monthName(m.ym), { sub: m.her > 50 ? `You ${rs(m.you)}, ${who} ${rs(m.her)}` : "", amount: rs(m.you + m.her), act: html`data-homem="${m.ym}"` })) : [quiet(`Nothing tagged ${tag} in ${y}.`)])), { n: 2 }));
  return `<div class="o-pg">${two(L, R)}</div>`;
}
