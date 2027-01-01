/** Money › Bills and plan, and Pay by Tuesday, in the new design (rounds 6 to 8, approved 31 Dec 2026). The lists and figures are the present pages' own. */
import { html, raw } from "../core/dom.ts";
import type { MoneyData } from "../modules/money/calc/data.ts";
import { num } from "../modules/money/calc/data.ts";
import { MN, ymOf, type Day } from "../modules/money/calc/dates.ts";
import { itemDate } from "../modules/money/calc/reserve.ts";
import { catName } from "../modules/money/calc/plan.ts";
import { planCounts } from "../modules/money/calc/planfig.ts";
import { autoTotal, weekBills } from "../modules/money/calc/today.ts";
import { homeParts, isBringBack, parkedFor, payTueParts, type HomeState } from "../modules/money/views/home.ts";
import type { PageHost } from "../modules/money/views/pages.ts";
import { bar, big, doneMark, due, monthName, over, paid, panel, quiet, row, rs, section, segments, signed, stat, tile } from "./parts.ts";
import { billTile } from "./tiles.ts";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dayOf = (d: Day): string => `${DAYS[new Date(d + "T00:00").getDay()]!} ${+d.slice(8)} ${MN[+d.slice(5, 7) - 1]!}`;
const shortDay = (d: Day): string => `${+d.slice(8)} ${monthName(d.slice(0, 7), false)}`;
/** When it's due: a tag when it's late or within the week, else the day. */
function dueTag(date: Day, today: Day): string {
  const n = Math.round((Date.parse(date) - Date.parse(today)) / 864e5);
  return n < 0 ? over(`Overdue by ${-n} day${n === -1 ? "" : "s"}`) : n === 0 ? due("Due today") : n === 1 ? due("Due tomorrow") : n < 7 ? due(`Due ${DAYS[new Date(date + "T00:00").getDay()]!}`) : html`Due ${shortDay(date)}`;
}
const accOf = (d: MoneyData, id?: string | null): string => (id ? String(d.byId<{ id: string; name?: string }>("accounts", id)?.name ?? "") : "");
const acts = (a: string, b = ""): string => `<div class="o-two o-acts">${a}${b}</div>`;

export function newTue(d: MoneyData, st: HomeState, h: PageHost): string {
  const t = payTueParts(d, st), p = homeParts(d, st, h), td = d.today;
  if (!t) return `<div class="o-pg">${panel(quiet("Nothing to pay or move by Tuesday."))}${p.setAside}</div>`;
  const { pay, moves, backs, asides, auto, next } = t.list, L: string[] = [], R: string[] = []; let k = 0;
  const add = (to: string[], title: string, body: string, o: Parameters<typeof section>[2] = {}): void => { to.push(section(title, body, { ...o, n: k++ })); };
  const enough = !t.list.short.length ? " Every account has enough for them." : moves.length || backs.length ? " Move the money below first." : "";
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">To pay ${t.isTue ? "today" : "by Tuesday"}, ${shortDay(t.T)}</p><p class="o-fig">${raw(big(t.tot))}</p><p class="o-mut">${t.n ? `${t.n} bill${t.n === 1 ? "" : "s"}.${enough}` : "No bills to pay."}</p></section>`);
  if (moves.length || backs.length) add(L, "Money to move", panel(...moves.map((s) => { const back = isBringBack(d, s), names = back ? parkedFor(d, s) : String(s.item.name);
    return row(`${String(s.from!.name)} to ${String(s.acc.name)}`, { tile: tile("loop", "aqua"), sub: back ? `Bring it back for ${names}, by ${dayOf(s.by!)}` : `For ${names}, by ${dayOf(s.by!)}`, amount: rs(s.first), under: acts(html`<button type="button" class="o-yes" data-ptmove="${`${s.acc.id}|${s.from!.id}|${s.first / 100}|${names}`}">Mark moved</button>`) }); }),
    ...backs.map((b) => row(`${b.from.name} to ${b.to.name}`, { tile: tile("loop", "aqua"), sub: `For big bills paid from ${[...new Set(b.groups.map((g) => g.acc))].join(", ")}`, amount: rs(b.amt), under: acts(html`<button type="button" class="o-yes" data-ptback="${`${b.to.id}|${b.from.id}|${b.amt / 100}`}">Mark moved</button>`, html`<button type="button" class="o-ob" data-rback="${b.to.id}">Which bills</button>`) }))));
  if (pay.length) add(L, "Bills to mark paid", panel(...pay.map((o) => row(o.name, { tile: billTile(o.name), subHtml: (accOf(d, o.acc) ? html`<span>From ${accOf(d, o.acc)}</span>` : "") + dueTag(o.dueOn ?? o.date, td), amount: rs(o.amount), button: paid("Mark paid", html`data-ptpay="${o.key}"`, `Mark ${o.name} as paid`) }))), { count: String(pay.length) });
  if (asides.length) add(R, "Money to set aside", panel(...asides.map((x) => row(x.name, { tile: tile("cal", "blue"), sub: x.sub, amount: rs(x.amt), under: acts(html`<button type="button" class="o-yes" data-ptaside="${`${x.k}|${Math.round(x.amt / 100)}`}">Mark set aside</button>`) }))));
  if (p.setAside) add(R, "", p.setAside);
  if (auto.length) add(R, "The bank pays these itself", panel(...auto.map((o) => { const bad = t.list.short.some((x) => x.item.key === o.key); return row(o.name, { subHtml: html`<span>${dayOf(o.date)}${accOf(d, o.acc) ? `, ${accOf(d, o.acc)}` : ""}</span>` + (bad ? over("Not enough money") : ""), amount: `− ${rs(o.amount)}` }); }), auto.length > 1 ? stat("In all", `− ${rs(autoTotal(d))}`, { bold: true }) : ""));
  if (next.length) add(R, `Next Tuesday, ${shortDay(t.nextT)}`, panel(...next.map((o) => row(o.name, { tile: billTile(o.name), sub: dayOf(o.date), amount: rs(o.amount) })), next.length > 1 ? stat("In all", rs(t.list.nextSum), { bold: true }) : ""));
  R.push(`<p class="o-mut" style="padding:0 6px;--n:99">The app never sends money. You pay in your bank's app, then mark it here.</p>`);
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}

export function newPlan(d: MoneyData): string {
  const c = planCounts(d), { list } = c, now = ymOf(d.today), wk = weekBills(d), n = wk.pay.length, incTodo = list.inc.filter((r) => !r.paid), left = c.all - c.done, pots = left - c.bills.length - incTodo.length;
  type R = (typeof list.out)[number];
  const dateOf = (r: R): Day | null => r.dueOn ?? (r.day ? itemDate(r, now) : null), kind = (r: R): string => r.type === "investment" ? "Investment" : r.type === "transfer" ? "Transfer" : r.src === "l" ? "Loan payment" : r.src === "p" ? "Loan repayment" : r.src === "c" ? "Card bill" : r.sub || catName(d, r.categoryId) || "";
  const todoRow = (r: R): string => { const at = dateOf(r), inc = r.type === "income", est = r.src === "i";
    return row(r.name, { tile: inc ? tile("tray", "aqua") : r.type === "investment" ? tile("line", "blue") : billTile(r.name), subHtml: (at && !inc ? dueTag(at, d.today) : at ? html`<span>By ${shortDay(at)}</span>` : "") + html`<span>${est ? "Interest, worked out" : inc ? "Still to come in" : kind(r)}</span>` + (r.ends ? due("Last one") : ""), amount: inc ? signed(num(r.amount)) : rs(num(r.amount)), good: inc,
      ...(est ? {} : { button: r.src === "c" ? paid("Mark paid", html`data-cpay="${r.id}"`, `Mark ${r.name} as paid`) : html`<span class="o-two">${raw(r.canMiss ? html`<button type="button" class="o-ob" data-miss="${r.key}" aria-label="${r.name}: missed">Mark missed</button>` : "")}${raw(paid(inc ? "Mark received" : "Mark paid", html`data-pay="${r.key}"`, inc ? `${r.name} has come in` : `Mark ${r.name} as paid`))}</span>` }) }); };
  const doneRow = (r: R): string => { const inc = r.type === "income", at = dateOf(r), word = r.missed ? "Missed" : inc ? "Received" : r.type === "investment" ? "Invested" : "Paid";
    return row(r.name, { tile: inc ? tile("tray", "aqua") : r.type === "investment" ? tile("line", "blue") : billTile(r.name), subHtml: (r.src === "c" ? doneMark("Paid") : html`<button type="button" class="o-undo" data-undo="${r.key}" aria-label="${r.name}: ${word}. Tap to undo or change">${raw(r.missed ? over("Missed") : doneMark(word))}</button>`) + (at ? html`<span>${shortDay(at)}</span>` : ""), amount: inc ? signed(num(r.amount)) : r.missed ? rs(num(r.amount)) : `− ${rs(num(r.amount))}`, good: inc && !r.missed }); };
  const L: string[] = [], Rr: string[] = []; let k = 0; const add = (to: string[], title: string, body: string, o: Parameters<typeof section>[2] = {}): void => { to.push(section(title, body, { ...o, n: k++ })); };
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">Plan for ${monthName(now, false)}</p><p class="o-fig">${String(c.done)} of ${String(c.all)} done</p>${raw(c.all > 0 && c.all <= 24 ? segments(c.done, c.all) : html`<span class="o-track" aria-hidden="true"><i style="width:${String(c.all ? Math.round(c.done / c.all * 100) : 0)}%;background:#0A8377"></i></span>`)}<p class="o-mut">${left ? `${left} left${pots > 0 ? `: ${left - pots} to do below, and ${pots} budget${pots === 1 ? "" : "s"} still being spent` : ""}.${n ? ` ${n} bill${n === 1 ? " is" : "s are"} to pay by Tuesday.` : ""}` : "Everything planned is done."}</p>${raw(stat("Still to go out", rs(list.left)) + stat("Planned to go out", rs(list.total), { sub: "Bills, budgets, investments and card bills, from all your accounts" }))}</section>`);
  if (n) add(L, "", panel(row("Pay by Tuesday", { tile: tile("clock", "amber"), sub: `${n} bill${n === 1 ? "" : "s"}`, amount: rs(wk.total), href: "#/money/tue" })));
  const todo = [...c.bills, ...incTodo], done = [...list.done.filter((r) => r.src !== "b"), ...list.inc.filter((r) => r.paid)];
  add(L, "This month", `<div class="o-panel">${todo.length ? html`<p class="o-sub">To do, ${String(todo.length)}</p>` + todo.map(todoRow).join("") : quiet("All done for this month.")}${done.length ? html`<p class="o-sub">Done, ${String(done.length)}</p>` + done.map(doneRow).join("") : ""}</div>`);
  if (c.budgets.length) { const names = c.budgets.filter((b) => b.left < -50).map((b) => b.row.name), line = c.over ? `${c.over} of ${c.budgets.length} budget${c.budgets.length === 1 ? " is" : "s are"} over: ${names.slice(0, 3).join(", ")}.` : `All ${c.budgets.length} budgets are within their amount.`;
    add(Rr, "Budgets", `<div class="o-panel o-bars">${html`<p>${c.budgets.length === 1 && !c.over ? "The budget is within its amount." : line}</p>`}${c.budgets.map((b, i) => bar(b.row.name, rs(b.spent), "", b.of ? b.spent / b.of : 0, i % 6, { act: html`data-rec="${b.row.id}"`, noteHtml: b.left < -50 ? due(`Over by ${rs(b.left)}`) + html`<span>of ${rs(b.of)}</span>` : html`<span>${rs(b.left)} left of ${rs(b.of)}</span>` })).join("")}</div>`); }
  const go = (name: string, sub: string, i: Parameters<typeof tile>[0], c2: Parameters<typeof tile>[1], pt: string): string => row(name, { sub, tile: tile(i, c2), act: html`data-pt="${pt}"` });
  add(Rr, "More planning", panel(go("Regular items", "What repeats, and when", "loop", "aqua", "regular"), go("Cash flow", "Balances ahead, big bills and money set aside", "line", "blue", "cashflow"), go("Goals", "How close each goal is", "flag", "pink", "goals")));
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${Rr.join("")}</div></div></div>`;
}
