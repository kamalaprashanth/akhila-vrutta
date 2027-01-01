/** Money › Banks and cards in the new design (rounds 6 to 8, approved 31 Dec 2026). Balances are today's, from calc/. */
import { html, raw } from "../core/dom.ts";
import type { MoneyData, Paise, Rec } from "../modules/money/calc/data.ts";
import { banksTotal, cardTotals, shownBanks, type Acc } from "../modules/money/calc/wealth.ts";
import { mainAcc } from "../modules/money/calc/forecast.ts";
import { countsAcc } from "../modules/money/calc/accounts.ts";
import { cardCharts, type AccState } from "../modules/money/views/accounts.ts";
import { halfCharts } from "../modules/money/views/charts.ts";
import { dress } from "../modules/money/views/txlist.ts";
import { BARS, big, doneMark, due, gold, ic, monthName, outline, over, panel, pill, plain, quiet, row, rs, section, stat, tile } from "./parts.ts";

const day = (d: string): string => `${+d.slice(8)} ${monthName(d.slice(0, 7), false)}`;
export function newBanks(d: MoneyData, bal: Map<string, Paise>, st: AccState): string {
  const banks = shownBanks(d), tot = banksTotal(d, bal), C = cardTotals(d, bal), hidden = d.live<Acc>("accounts").filter((a) => a.hidden), at = (a: Acc): Paise => bal.get(a.id) ?? 0;
  const inTot = banks.filter((a) => countsAcc(a) && at(a) > 0).sort((a, b) => at(b) - at(a)), n = banks.filter(countsAcc).length;
  const main = mainAcc(d)?.id;
  const L: string[] = [], R: string[] = []; let k = 0; const add = (to: string[], title: string, body: string, o: Parameters<typeof section>[2] = {}): void => { to.push(section(title, body, { ...o, n: k++ })); };
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">In banks and cash</p><p class="o-fig">${raw(big(tot))}</p>${raw(tot > 0 && inTot.length > 1 ? `<div class="o-split" role="img" aria-label="${inTot.length} accounts">${inTot.map((a, i) => { const [x, y] = BARS[Math.min(i, BARS.length - 1)]!; return `<i style="flex:${at(a) / tot};background:linear-gradient(90deg,${x},${y})"></i>`; }).join("")}</div>` : "")}<p class="o-mut">In ${String(n)} account${n === 1 ? "" : "s"}, as of today</p>${raw(C.all.length ? stat("Card bills to pay", rs(C.due)) + stat("Spent on cards, not billed yet", rs(C.unbilled)) : "")}</section>`);
  if (banks.length) L.push(`<div class="o-sec" style="--n:${k++}">${gold("Match with bank", 'data-go="bank"')}</div>`);
  // an account's row opens it; what's inside it (big bills, atoms) and its interest are on its page
  const bankRow = (a: Acc): string => {
    const v = at(a), done = d.byId<Rec & { to?: string; deleted?: boolean }>("settings", `bankdone:${a.id}`), marks = [a.id === main ? "Main" : "", a.reserve ? "Big bills" : "", a.noTotal ? "Not in totals" : ""].filter(Boolean);
    return row(a.name ?? "", { tile: a.type === "wallet" ? tile("wallet", "aqua") : a.type === "cash" ? tile("noent", "amber") : tile("bank", a.id === main ? "blue" : "aqua"), subHtml: marks.map(pill).join("") + (done?.to && !done.deleted ? doneMark("Matched") + html`<span>up to ${day(String(done.to))}</span>` : a.type === "cash" ? "" : html`<span>Not matched with the bank yet</span>`), amount: plain(v), act: html`data-acc="${a.id}"`, label: `${a.name ?? ""}, ${plain(v)}. Open` });
  };
  const wal = banks.filter((a) => a.type === "wallet"), own = banks.filter((a) => a.type !== "wallet");
  add(L, "Banks and cash", panel(...(own.length ? own.map(bankRow) : [quiet("No bank accounts yet.")])), { count: String(own.length) });
  if (wal.length) add(L, "Wallets", panel(...wal.map(bankRow)), { count: String(wal.length) });
  L.push(`<div class="o-sec" style="--n:${k++}">${outline("Add an account or card", 'id="addAcc" style="width:100%"')}</div>`);
  // cards: those with something to pay or spent first; the quiet ones fold
  const quietOnes = C.all.filter((r) => r.pay <= 50 && r.out <= 50 && r.c), fold = !st.allCards && quietOnes.length > 1, cards = fold ? C.all.filter((r) => !quietOnes.includes(r)) : C.all;
  const cardRow = ({ a, c, pay, out }: (typeof C.all)[number]): string => {
    const nd = c?.due ? Math.round((Date.parse(c.due) - Date.parse(d.today)) / 864e5) : null, un = c ? c.unbilled : out;
    const tag = !c ? html`<span>Add its statement day and due day</span>` : pay > 50 && nd !== null ? (nd < 0 ? over(`Overdue by ${-nd} day${nd === -1 ? "" : "s"}`) : nd <= 7 ? due(nd === 0 ? "Due today" : nd === 1 ? "Due tomorrow" : `Due in ${nd} days`) : "") + html`<span>by ${day(c.due!)}</span>` : html`<span>Nothing to pay</span>`;
    return row(a.name ?? "", { tile: tile("card", "pink"), subHtml: tag + (un > 50 ? html`<span>${rs(un)} not billed yet</span>` : ""), amount: rs(pay), act: html`data-card="${a.id}"` });
  };
  add(R, "Cards", panel(...(C.all.length ? cards.map(cardRow) : [quiet("No credit cards.")]), fold ? html`<button type="button" class="o-row" id="moreCards"><span class="o-grow"><span class="o-name">${String(quietOnes.length)} more with nothing owed</span></span></button>` : ""), C.all.length ? { count: "To pay" } : {});
  const charts = halfCharts(() => cardCharts(d, bal)); if (charts) add(R, "Card spending", `<div class="o-old">${dress(charts)}</div>`);
  if (hidden.length) R.push(`<details class="o-more" style="--n:${k++}"><summary>Hidden accounts, ${hidden.length}${ic("chev")}</summary><div style="margin-top:12px">${panel(...hidden.map((a) => row(a.name ?? "", { tile: tile("eyeoff", "blue"), amount: plain(at(a)), act: html`data-acc="${a.id}"` })))}</div></details>`);
  R.push(`<p class="o-mut o-ord" style="padding:0 6px;--n:98">Record a card purchase on the card, and its bill as a transfer from your bank, so spending isn't counted twice.</p>`);
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
