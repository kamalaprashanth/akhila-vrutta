/** Money › Banks and cards › one bank account in the new design (approved 31 Dec 2026): its balance, what the money is for, moves inside it, its latest entries. */
import { html, raw } from "../core/dom.ts";
import { num, type MoneyData, type Rec, type Txn } from "../modules/money/calc/data.ts";
import { balances, type Account } from "../modules/money/calc/accounts.ts";
import { atomsOf, type AtomAcc } from "../modules/money/calc/atoms.ts";
import { mainAcc } from "../modules/money/calc/forecast.ts";
import { isDailyInt } from "../modules/money/calc/interest.ts";
import { insideParts } from "../modules/money/calc/inside.ts";
import { intLine } from "../modules/money/views/accounts.ts";
import { dress, type Tx } from "../modules/money/views/txlist.ts";
import type { Page } from "../modules/money/views/pages.ts";
import { accForm } from "../modules/money/ui/forms.ts";
import { blankFilter } from "../modules/money/views/txlist.ts";
import { entryRow } from "./entries.ts";
import { BARS, big, doneMark, ic, monthName, outline, panel, pctOf, pill, quiet, row, rs, section, stat, tile } from "./parts.ts";

type A = AtomAcc & Account & { hidden?: boolean; noTotal?: boolean };
const day = (s: string): string => `${+s.slice(8)} ${monthName(s.slice(0, 7))}`;
const ball = (i: number): string => { const [a, b] = BARS[i % BARS.length]!; return `<i class="o-ball" style="background:radial-gradient(circle at 35% 30%,#fff,${a} 45%,${b})"></i>`; };

export function newBank(d: MoneyData, a: A): string {
  const bal = balances(d).get(a.id) ?? 0, P = insideParts(d, a, bal), at = atomsOf(a), L: string[] = [], R: string[] = []; let n = 1;
  const marks = [a.id === mainAcc(d)?.id ? "Main" : "", a.noTotal ? "Not in totals" : "", a.hidden ? "Hidden" : ""].filter(Boolean), done = d.byId<Rec & { to?: string }>("settings", `bankdone:${a.id}`), int = intLine(d, a);
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">In ${a.name ?? ""}</p><p class="o-fig">${raw(big(bal))}</p><p class="o-mut o-mix">${raw(marks.map(pill).join(""))}<span>${a.type === "cash" ? "Cash, counted by you" : a.type === "wallet" ? "Wallet, as of today" : "Bank account, as of today"}</span></p>${raw(int ? `<div class="o-in" style="margin:8px 0 0">${dress(int)}</div>` : "")}</section>`);
  if (P.length) {
    const pos = P.filter((x) => x.v > 50), all = pos.reduce((s, x) => s + x.v, 0), free = P[0]!, i = (id: string): number => P.findIndex((x) => x.id === id);
    const line = (x: (typeof P)[number]): string => {
      const sub = x.goal > 50 ? `${pctOf(Math.max(0, Math.min(x.v, x.goal)), x.goal)} of ${rs(x.goal)}` : "", body = html`${raw(ball(i(x.id)))}<span class="o-grow"><span class="o-name">${x.name}</span>${raw(sub ? html`<span class="o-mut">${sub}</span>` : "")}</span><span class="o-side"><span class="o-amt">${x.v < 0 ? "− " : ""}${rs(x.v)}</span></span>`;
      return x.kind === "big" ? html`<button type="button" class="o-row" data-go="bigbills">${raw(body + ic("chev"))}</button>` : x.kind === "atom" ? html`<button type="button" class="o-row" data-atom="${x.id}">${raw(body + ic("chev"))}</button>` : `<div class="o-row">${body}</div>`;
    };
    L.push(section("What it's for", `<div class="o-panel" data-atacc="${html`${a.id}`}"><p style="font-size:17px;font-weight:700;padding:14px 0 10px">${html`${free.v < -50 ? `${rs(free.v)} more is set aside than the account holds.` : `${rs(Math.max(0, free.v))} is free to spend.`}`}</p>${all > 0 ? `<div class="o-split" aria-hidden="true">${pos.map((x) => { const [c, e] = BARS[i(x.id) % BARS.length]!; return `<i style="flex:${(x.v / all).toFixed(4)};background:linear-gradient(90deg,${c},${e})"></i>`; }).join("")}</div>` : ""}${P.map(line).join("")}${stat("In all", `${bal < 0 ? "− " : ""}${rs(bal)}`, { bold: true })}</div>`, { n: n++ }));
  }
  if (a.type === "bank") L.push(`<div class="o-two o-ord" style="--n:${n++}">${P.length ? outline("Move money inside", html`data-atmove="${a.id}"`) : ""}${outline("Add an atom", html`data-atadd="${a.id}"`)}</div>`);
  const nm = (k: string): string => (k === "bb" ? "Big bills" : k === "" ? P[0]?.name ?? "Savings" : at.find((x) => x.id === k)?.name ?? "A removed atom");
  const mv = [...(a.atomMoves ?? [])].sort((x, y) => y.date.localeCompare(x.date));
  if (mv.length) R.push(section("Recent moves", panel(...mv.slice(0, 4).map((m) => row(`${nm(m.from)} to ${nm(m.to)}`, { top: true, amount: rs(num(m.amt)), sub: day(m.date), button: html`<button type="button" class="o-ob sm" data-mvundo="${a.id}|${m.id}" aria-label="Undo ${nm(m.from)} to ${nm(m.to)}, ${rs(num(m.amt))}">Undo</button>` }))), { n: n++, count: mv.length > 4 ? `Latest 4 of ${mv.length}` : "" }));
  const T = d.live<Txn>("txns").filter((t) => t.accountId === a.id || t.toAccountId === a.id).sort((x, y) => String(y.date).localeCompare(String(x.date)));
  const E = T.filter((t) => !isDailyInt(t as { id?: string; auto?: string }));   // a day's interest is in the total above
  R.push(section("Latest entries", E.length ? panel(...E.slice(0, 5).map((t) => entryRow(d, t as Tx, {}))) : panel(quiet("No entries in this account yet.")), { n: n++ }));
  R.push(section("More", panel(
    ...(a.type === "cash" ? [] : [row("Match with bank", { tile: tile("bank", "aqua"), subHtml: done?.to && !(done as { deleted?: boolean }).deleted ? doneMark("Matched") + html`<span>up to ${day(String(done.to))}</span>` : html`<span>Not matched yet</span>`, act: html`data-bankm="${a.id}"` })]),
    row("Entries in this account", { tile: tile("list", "blue"), sub: `${T.filter((t) => String(t.date).slice(0, 7) === d.today.slice(0, 7)).length} in ${monthName(d.today.slice(0, 7), false)}`, act: html`data-accent="${a.id}"` }),
    row("Edit this account", { tile: tile("pencil", "amber"), sub: "Name, interest and what it's for", act: html`data-accedit="${a.id}"` })), { n: n++ }));
  if (P.length) R.push('<p class="o-mut o-ord" style="padding:0 6px;--n:98">Moving money inside an account changes only what it is for. The balance stays the same.</p>');
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}

interface St { accId?: string; bk?: string; f: ReturnType<typeof blankFilter>; txLimit?: number; view: string }
export const accountPage: Page = {
  html(d, h) {
    const S = h.state() as unknown as St, a = S.accId ? d.byId<A & Rec & { deleted?: boolean }>("accounts", S.accId) : undefined;
    return a && !a.deleted ? newBank(d, a) : `<div class="o-pg o-one">${panel(quiet("This account isn't here any more."))}</div>`;
  },
  act(el, h) {
    const S = h.state() as unknown as St, x = el.dataset;
    if (x.accedit) { const a = h.data().byId<A & Rec>("accounts", x.accedit); if (a) accForm({ ...a }); return; }
    if (x.bankm) { S.bk = x.bankm; h.go("bank"); return; }
    if (x.accent) { S.f = { ...blankFilter(), acc: x.accent }; S.txLimit = 0; h.go("activity"); return; }
    return false;
  },
};
