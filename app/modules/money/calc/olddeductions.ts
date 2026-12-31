/** What the old tax regime lets you take off, found from your entries and plans. In paise. Nothing here draws. */
import { addM, diffM, ymOf } from "./dates.ts";
import { num, type Loan, type MoneyData, type Paise, type Tx } from "./data.ts";
import { catName, paidMap, planned, type Recurring } from "./plan.ts";
import { invNet } from "./insights.ts";
import { epfCalc, fyOf, invTypeOf, type Holding } from "./invest.ts";
import { schedule } from "./loans.ts";
import { sumBy } from "./lists.ts";

/** What the old regime lets you take off, found from your entries and plans. */
export function oldFound(d: MoneyData, fy: number) {
  const from = `${fy}-04-01`, to = `${fy + 1}-03-31`, inFy = (x: string): boolean => x >= from && x <= to, nowYm = ymOf(d.today);
  const inv = d.live<Tx>("txns").filter((t) => t.type === "investment" && !(t as { sale?: boolean }).sale && inFy(t.date ?? ""));
  const by = (k: (t: Tx) => boolean): Paise => sumBy(inv.filter(k), invNet);
  const ppf = by((t) => invTypeOf(d, t) === "PPF"), elss = by((t) => /elss|tax ?saver/i.test(t.instrument || "")), nps = by((t) => invTypeOf(d, t) === "NPS");
  const pm = paidMap(d);
  const plannedSip = (k: (r: Recurring & { invType?: string; instrument?: string }) => boolean): Paise => {
    let v = 0;
    for (let ym = nowYm > `${fy}-03` ? nowYm : `${fy}-04`; ym <= `${fy + 1}-03`; ym = addM(ym, 1)) for (const it of planned(d, ym)) if (it.type === "investment" && !pm.has(it.key)) { const r = d.byId<Recurring & { invType?: string; instrument?: string }>("recurring", it.id) ?? ({} as Recurring); if (k(r)) v += num(it.amount); }
    return v;
  };
  const ppfP = plannedSip((r) => r.invType === "PPF"), elssP = plannedSip((r) => /elss|tax ?saver/i.test(r.instrument || "")), npsP = plannedSip((r) => r.invType === "NPS");
  let epf = 0;
  for (const h of d.live<Holding>("holdings")) {
    if (h.type === "EPF" && h.epf && h.epf.books) { const e = epfCalc(d, h, { noProj: true }); if (e) epf += sumBy([...e.rows, ...e.expected].filter((r) => (r.k === "cont" || r.k === "exp") && r.d && fyOf(r.d) === fy), (r) => r.emp); }
    else if (h.type === "EPF" && num(h.epfEmp) > 0) { const end = nowYm < `${fy + 1}-03` ? nowYm : `${fy + 1}-03`, n = Math.max(0, diffM(`${fy}-04`, end) + 1); epf += num(h.epfEmp) * Math.min(12, n); }
  }
  const exp = d.live<Tx>("txns").filter((t) => t.type === "expense" && inFy(t.date ?? "")), txt = (t: Tx): string => `${catName(d, t.categoryId)} ${t.note || ""}`;
  const life = sumBy(exp.filter((t) => /life insurance|\blic\b|term (plan|insurance)|term life/i.test(txt(t))), (t) => num(t.amount));
  const tuition = sumBy(exp.filter((t) => /tuition|school fee/i.test(txt(t))), (t) => num(t.amount));
  const health = sumBy(exp.filter((t) => /health insurance|mediclaim|medical insurance|star health|niva bupa|care health/i.test(txt(t))), (t) => num(t.amount));
  let hlP = 0, hlI = 0;
  const hl = d.live<Loan & { taxHome?: boolean; name?: string }>("loans").filter((l) => l.taxHome);
  for (const l of hl) { const s = schedule(d, l); if (!s) continue; for (const r of s.rows) if (r.ym >= `${fy}-04` && r.ym <= `${fy + 1}-03`) { hlP += r.prin; hlI += r.int; } }
  const npsB = Math.min(5000000, nps + npsP), npsTo80c = Math.max(0, nps + npsP - 5000000);
  const c80 = ([["EPF (your share)", epf], ["PPF", ppf + ppfP], ["ELSS funds", elss + elssP], ["Home loan principal", hlP], ["Life insurance", life], ["Tuition fees", tuition], ["NPS beyond ₹50,000", npsTo80c]] as [string, number][]).filter(([, v]) => v > 50);
  return { epf, c80, nps, npsP, npsB, health, hlI, hl };
}
/** The same as one amount within its limits (without the standard deduction). `slip`: the EPF on your payslips, when that's more. */
export function oldDeductions(d: MoneyData, fy: number, slip: Paise): Paise {
  const f = d.memo(`oldded:${fy}`, () => oldFound(d, fy)), c = sumBy(f.c80, ([, v]) => v) + Math.max(0, slip - f.epf);
  return Math.min(15000000, c) + f.npsB + Math.min(2500000, f.health) + Math.min(20000000, f.hlI);
}
