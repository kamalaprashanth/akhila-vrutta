/** Money › one card in the new design (rounds 6 to 8, approved 31 Dec 2026): what's to pay, how much of the limit is used, and each statement's entries, newest first. */
import { html, raw } from "../core/dom.ts";
import { balances, cardInfo, cardTx } from "../modules/money/calc/accounts.ts";
import type { MoneyData } from "../modules/money/calc/data.ts";
import { num } from "../modules/money/calc/data.ts";
import { rateTxt } from "../modules/money/calc/plan.ts";
import { cardDay, cardYear, type CardTxn } from "../modules/money/calc/spend.ts";
import { cardBill, cardWords, type Card } from "../modules/money/views/card.ts";
import { txKind } from "../modules/money/views/txlist.ts";
import { dayName, PIC } from "./entries.ts";
import { bar, big, due, gold, ic, monthName, over, panel, plain, quiet, rs, section, signed, stat, tile } from "./parts.ts";

const day = (d: string): string => `${+d.slice(8)} ${monthName(d.slice(0, 7))}`, short = (d: string): string => `${+d.slice(8)} ${monthName(d.slice(0, 7), false)}`;
export function newCard(d: MoneyData, S: { cardId?: string; cyc?: number; cardTab?: string }): string | null {
  const a = S.cardId ? d.byId<Card>("accounts", S.cardId) : undefined; if (!a || a.deleted || a.type !== "card") return null;
  const c = cardInfo(d, a), bal = balances(d).get(a.id) ?? 0, k = S.cyc || 0, tab = S.cardTab || "billed", L: string[] = [], R: string[] = []; let n = 1;
  const entry = (t: CardTxn): string => { const w = cardWords(d, a, t), [i, c2] = PIC[txKind(d, t)] ?? PIC.tag!; return html`<button type="button" class="o-row" data-tx="${t.id}">${raw(tile(i, c2))}<span class="o-grow"><span class="o-name">${w.title}</span><span class="o-mut">${w.sub}</span></span><span class="o-side"><span class="o-amt${w.pay ? " good" : ""}">${w.pay ? "+ " : "− "}${rs(w.e)}</span></span></button>`; };
  // newest first, one day under the other
  const days = (list: CardTxn[]): string => { const g = new Map<string, CardTxn[]>(); for (const t of list) { const x = g.get(t.date!); if (x) x.push(t); else g.set(t.date!, [t]); }
    return `<div class="o-group">${[...g.entries()].sort((x, y) => y[0].localeCompare(x[0])).map(([at, ts]) => { const v = cardDay(a, ts), s = v.paid - v.spent; return html`<section><h3 class="o-day" aria-level="3"><span>${dayName(at)}</span><span class="${s > 0 ? "good" : ""}">${signed(s)}</span></h3>${raw(panel(...ts.map(entry)))}</section>`; }).join("")}</div>`; };
  const opened = (lbl: string, v: number): string => (lbl ? panel(html`<div class="o-row"><span class="o-grow"><span class="o-name">Balance when you started</span><span class="o-mut">${lbl}</span></span><span class="o-amt">${rs(v)}</span></div>`) : "");
  const acts = html`<div class="o-two"><button type="button" class="o-ob" data-ca="spend">Add a spend</button><button type="button" class="o-ob" data-ca="edit">Edit card</button></div>`;
  // the limit, the year, and the fee
  const Y = cardYear(d, a), y = d.today.slice(0, 4), owed = Math.max(0, -bal), lim = num(a.limit), rw = num(a.reward), fee = num(a.fee), waive = num(a.feeWaive), used: string[] = [];
  const limit = lim ? section("Credit used", `<div class="o-panel o-bars">${html`<p>${(owed / lim * 100).toFixed(0)}% of the limit is used.</p>`}${bar("Used", rs(owed), "", owed / lim, 1, { noteHtml: html`<span>of ${rs(lim)}. ${rs(Math.max(0, lim - owed))} is left</span>` })}</div>`, { n: n++ }) : section("Credit used", panel(quiet("Add the credit limit in Edit card to see how much of it you're using.")), { n: n++ });
  used.push(stat(`Spent in ${y}`, rs(Y.spend)), ...(rw ? [stat("Rewards earned, about", rs(Y.spend * rw / 100), { good: true, sub: `${rw}% back${a.rewardNote ? `. ${a.rewardNote}` : ""}` })] : []), stat("Interest, fees and GST", rs(Y.chargesTotal), { sub: Y.charges.length ? `${Y.charges.length} charge${Y.charges.length === 1 ? "" : "s"}` : "" }), ...(fee ? [stat("Yearly fee", rs(fee), { sub: waive ? (Y.spend >= waive ? "Free: the spending for it is reached" : `Free if you spend ${rs(waive - Y.spend)} more this year`) : "" })] : []), ...(num(a.apr) ? [stat("If a bill isn't paid in full", `${rateTxt(a.apr)}% a month`)] : []));
  const year = section(`This card in ${y}`, panel(...used), { n: 90 }) + (Y.charges.length ? `<details class="o-more" style="--n:91"><summary>The charges${ic("chev")}</summary><div style="margin-top:12px">${panel(...[...Y.charges].sort((p, q) => (q.date ?? "").localeCompare(p.date ?? "")).map(entry))}</div></details>` : "");
  if (!c) {
    L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">Owed on this card</p><p class="o-fig">${raw(big(owed))}</p><p class="o-mut">Add its statement day and due day to see what's to pay, and by when.</p></section>`, gold("Mark as paid", 'data-ca="pay"'), acts, limit, year);
    const all = cardTx(d, a, "0000") as CardTxn[]; R.push(section("Entries", all.length ? days(all) : panel(quiet("No entries yet.")), { n: n++ }));
    return `<div class="o-pg"><div class="o-cols two"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
  }
  const B = cardBill(d, a, k), { cc } = B, left = c.due ? Math.round((Date.parse(c.due) - Date.parse(d.today)) / 864e5) : null;
  const when = c.dueLeft <= 50 ? "" : left === null ? "" : left < 0 ? over(`Overdue by ${-left} day${left === -1 ? "" : "s"}`) : left <= 7 ? due(left === 0 ? "Due today" : left === 1 ? "Due tomorrow" : `Due in ${left} days`) : "";
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">To pay on this card</p><p class="o-fig">${raw(big(c.dueLeft))}</p><p class="o-mut o-mix">${raw(when)}<span>${c.dueLeft <= 50 ? "Nothing to pay on the last bill" : c.due ? `By ${day(c.due)}` : ""}</span></p>${raw(stat(`Bill of ${short(c.stmt)}`, rs(c.billed)) + stat("Paid towards it", rs(c.paid)) + (c.refunds >= 100 ? stat("Refunds, on the next bill", rs(c.refunds)) : "") + stat("Not billed yet", rs(c.unbilled)) + stat("Owed in all", rs(c.owed), { bold: true }))}</section>`);
  L.push(gold("Mark as paid", 'data-ca="pay"'), acts, limit, year);
  const pick = html`<div class="o-chips" role="group" aria-label="Which entries">${raw([["billed", "Billed"], ["unbilled", "Not billed yet"]].map(([v, l]) => html`<button type="button" class="o-pick1" data-ct="${v!}" aria-pressed="${String(tab === v)}">${l!}</button>`).join(""))}</div>`;
  if (tab === "billed") {
    R.push(`<div class="o-ord" style="--n:${n++}">${pick}</div>`, `<div class="o-ord" style="--n:${n++}">${html`<div class="o-month"><button type="button" class="o-round back" data-cyc="1" aria-label="Earlier statement">${raw(ic("chev"))}</button><b class="o-name">Bill of ${day(cc.stmt)}</b><button type="button" class="o-round" data-cyc="-1" aria-label="Later statement"${raw(k === 0 ? " disabled" : "")}>${raw(ic("chev"))}</button></div>`}</div>`);
    R.push(section("", panel(stat("Bill", rs(cc.billed)), stat("Paid", rs(cc.paid)), stat(cc.dueLeft > 50 ? "Still to pay" : "Settled", cc.dueLeft > 50 ? rs(cc.dueLeft) : plain(0), { bold: true, sub: cc.due ? `Due ${day(cc.due)}` : "" })), { n: n++ }));
    if (B.payTx.length) R.push(section("Paid towards this bill", days(B.payTx), { n: n++ }));
    R.push(section("On this bill", (B.billedTx.length ? days(B.billedTx) : B.openLbl ? "" : panel(quiet("Nothing on this bill."))) + (B.openLbl ? `<div style="margin-top:12px">${opened(B.openLbl, B.opening0)}</div>` : ""), { count: String(B.billedTx.length), n: n++ }));
  } else R.push(`<div class="o-ord" style="--n:${n++}">${pick}</div>`, section("Not billed yet", (B.unb.length ? days(B.unb) : B.openUnbLbl ? "" : panel(quiet("Nothing since the last bill."))) + (B.openUnbLbl ? `<div style="margin-top:12px">${opened(B.openUnbLbl, B.opening0)}</div>` : ""), { count: `${B.unb.length}, on the bill of ${short(c.next)}`, n: n++ }));
  return `<div class="o-pg"><div class="o-cols two"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
