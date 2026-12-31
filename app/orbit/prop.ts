/** Wealth › one property in the new design (round "property", approved 31 Dec 2026): what's paid, who paid, what's still expected, then its payments. */
import { html, raw } from "../core/dom.ts";
import { num, type Loan, type MoneyData } from "../modules/money/calc/data.ts";
import { planTotal } from "../modules/money/calc/planfig.ts";
import { moneyWent, pcOf, propCalc, propFundNeed, propNwAt, propRegd, whoPaid, type Property } from "../modules/money/calc/properties.ts";
import { PROP_ST } from "../modules/money/views/accounts.ts";
import { dress } from "../modules/money/views/txlist.ts";
import { fold } from "./insights.ts";
import { bar, big, due, monthName, panel, pctOf, pill, quiet, row, rs, section, stat, tile } from "./parts.ts";

type P = Property & { place?: string; note?: string };
type LoanN = Loan & { name?: string; lender?: string };
const dayOf = (d: string): string => `${+d.slice(8)} ${monthName(d.slice(0, 7))}`;
const HOW: Record<string, string> = { cost: "In the cost", sep: "Not in the cost", off: "Not in the cost, not for tax", int: "Interest" };
const go = (tab: string, says: string): string => html`<button type="button" class="o-link" data-ptab="${tab}">${says}</button>`;

export function newProp(d: MoneyData, p: P, tab: string, inner: string, kind: string): string {
  const c = propCalc(d, p), val = num(p.value), reg = propRegd(p), loan = c.I.l as LoanN | null, full = c.interest > 50 || !!loan, L: string[] = [], R: string[] = []; let n = 1;
  const plan = (p.plan ?? []).filter((r) => !r.done), still = planTotal(plan), pct = val > 0 ? Math.min(1, c.price / val) : 0;
  const top = html`<section class="o-panel o-total o-sec"><p class="o-lbl">${full ? "Cost, with interest" : val > 0 ? "Paid towards the price" : "Cost so far"}</p><p class="o-fig">${raw(big(full ? c.withInt : val > 0 ? c.price : c.cost))}</p><p class="o-mut o-mix">${raw(pill(PROP_ST[String(p.status)] || ""))}<span>${[kind, p.place, p.since ? `${reg ? "registered" : "since"} ${dayOf(p.since)}` : ""].filter(Boolean).join(", ")}</span></p>
    ${raw(!full && val > 0 ? html`<span class="o-track"><i style="width:${(pct * 100).toFixed(1)}%;background:linear-gradient(90deg,#FF9CC0,#C22E6E)"></i></span><p class="o-mut">${pct * 100 < 1 ? (pct * 100).toFixed(1) : String(Math.round(pct * 100))}% of the agreed price is paid</p>` : "")}
    ${raw((val > 0 ? stat("Agreed price", rs(val)) : "") + (!full && val > 0 ? stat("Price still to pay", rs(Math.max(0, val - c.price))) : "") + (full ? stat("Cost without interest", rs(c.cost)) + stat("Interest so far", rs(c.interest)) : val > 0 ? stat("Cost so far, all told", rs(c.cost)) : "") + stat("Your own money in", rs(c.own)) + (c.owed > 50 ? stat("Still owed on its loans", rs(c.owed)) : "") + (c.toCome > 50 ? stat("Interest still to come", rs(c.toCome), { sub: "If you pay nothing extra" }) : "") + stat("Counted in net worth", p.nw ? rs(propNwAt(d, p)) : "No"))}</section>`;
  const acts = html`<div class="o-two"><button type="button" class="o-ob" data-pact="add">Add a payment</button><button type="button" class="o-ob" data-pact="edit">Edit</button></div>`;
  const tabs = html`<div class="o-chips" role="group" aria-label="Property pages">${raw(([["overview", "Overview"], ["payments", "Payments"], ["expected", "Still expected"], ["loan", "Loan"]] as const).map(([k, t]) => html`<button type="button" class="o-pick1" data-ptab="${k}" aria-pressed="${String(tab === k)}">${t}</button>`).join(""))}</div>`;
  L.push(top, `<div class="o-ord" style="--n:${n++}">${tabs}</div>`, `<div class="o-ord" style="--n:${tab === "overview" ? 60 : n++}">${acts}</div>`);
  if (tab !== "overview") {
    const pick = tab === "payments" ? html`<button type="button" class="o-ob" data-pact="pick" style="width:100%">Pick from your entries</button>` : "";
    R.push(`<div class="o-sec" style="--n:${n++}">${pick}<div class="o-old"${pick ? ' style="margin-top:16px"' : ""}>${dress(inner)}</div></div>`);
    return `<div class="o-pg"><div class="o-cols two"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
  }
  const W = whoPaid(c), names = new Map<string, string>([["me", "Your own money"], ["bank", loan?.name ?? "Bank loan"], ...c.loans.map((o) => [o.l.id, String((o.l as LoanN).name)] as [string, string])]), rows = W.rows.filter((x) => x.amt > 50).sort((a, b) => b.amt - a.amt), hi = rows[0]?.amt ?? 0;
  const says = (id: string): string => { if (id === "me") return ""; if (id === "bank") return loan ? `${rs(c.I.out)} still owed` : ""; const o = c.loans.find((x) => x.l.id === id)!; return [o.prep > 50 ? `${o.prep < o.amt - 50 ? `${rs(o.prep)} of it ` : ""}paid off part of ${loan?.name ?? "the loan"}` : "", o.share < 0.995 ? `${Math.round(o.share * 100)}% of that loan` : "", `${rs(o.owed)} still owed`, o.paid > 50 ? `${rs(o.paid)} given back` : ""].filter(Boolean).join(", "); };
  if (rows.length) L.push(section("Who paid", `<div class="o-panel o-bars">${rows.length > 1 ? html`<p>${names.get(rows[0]!.id)!} paid the most.</p>` : ""}${rows.map((x, i) => bar(names.get(x.id)!, rs(x.amt), "", x.amt / hi, i, { noteHtml: html`<span>${says(x.id)}</span>` })).join("")}${stat("Paid in all", rs(W.total), { bold: true })}</div>${c.prinFunded > 50 ? html`<p class="o-mut" style="padding:10px 6px 0">${rs(c.prinFunded)} from other loans paid off part of ${loan?.name ?? "the property's loan"}, so it isn't counted twice in the total.</p>` : ""}`, { n: n++ }));
  const G = moneyWent(d, c), all = [...G, ...(c.interest > 50 ? [{ name: "Interest", how: "int", amt: c.interest, cats: [] }] : [])].sort((a, b) => b.amt - a.amt), gh = all[0]?.amt ?? 0;
  if (all.length) L.push(section("Where the money went", `<div class="o-panel o-bars">${all.map((g, i) => bar(g.name, rs(g.amt), pctOf(g.amt, c.everything + c.interest), gh ? g.amt / gh : 0, i, { noteHtml: html`<span>${HOW[g.how] ?? ""}${g.cats.length > 1 ? `. ${g.cats.map((x) => `${x.name} ${rs(x.amt)}`).join(", ")}` : g.cats.length && g.cats[0]!.name !== g.name ? `. ${g.cats[0]!.name}` : ""}</span>` })).join("")}${stat("Cost without interest", rs(c.cost), { bold: true })}${c.off + c.sep > 50 ? stat("Everything spent", rs(c.everything), { sub: "With what isn't part of the cost" }) : ""}</div>`, { n: n++ }));
  if (plan.length) { const at = (w?: string | null): string => (w ? w.length === 10 ? dayOf(w) : `Around ${monthName(w)}` : "No date yet"), P = [...plan].sort((a, b) => (a.when || "9999").localeCompare(b.when || "9999"));
    R.push(section("Still expected", panel(...P.slice(0, 5).map((r) => row(r.name ?? "", { sub: at(r.when), amount: rs(planTotal([r])), act: html`data-pplan="${r.id}"`, top: true })), stat("Still expected", rs(still), { bold: true, sub: `Your share is ${rs(propFundNeed(d, p))}` })), { countHtml: go("expected", P.length > 5 ? `See all ${P.length} ›` : "Open ›"), n: n++ })); }
  if (loan) R.push(section("For this home", panel(row(loan.name ?? "Loan", { tile: tile("bank", "blue"), sub: loan.lender ?? "", amount: rs(c.I.out), act: html`data-loan="${loan.id}"`, top: true })), { countHtml: go("loan", "Its interest ›"), n: n++ }));
  const I = [...c.items].sort((a, b) => b.date.localeCompare(a.date)) as (typeof c.items[number] & { note?: string })[];
  const by = (i: (typeof I)[number]): string => { const f = (i.funds ?? []).filter((x) => x.loan !== p.loanId).map((x) => d.byId<LoanN>("loans", x.loan)?.name).filter(Boolean); return f.length ? `paid by ${f.join(" and ")}` : pcOf(d, i.cat).f === "bank" ? "paid by the bank loan" : "paid by you"; };
  R.push(section("Payments", panel(...(I.length ? I.slice(0, 6).map((i) => row(pcOf(d, i.cat).name, { tile: tile("file", "blue"), subHtml: html`<span>${dayOf(i.date)}, ${by(i)}</span>${raw(i.gone ? due("Its entry was deleted") : "")}`, amount: `${i.amt < 0 ? "+ " : ""}${rs(i.amt)}`, act: html`data-pitem="${i.id}"`, top: true })) : [quiet("No payments yet. Add one, or pick it from your entries.")])), { countHtml: go("payments", I.length > 6 ? `See all ${I.length} ›` : "Open ›"), n: n++ }));
  if (p.note) R.push(fold("Notes", html`<div class="card"><p class="cnote" style="white-space:pre-wrap">${p.note}</p></div>`, n++));
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
