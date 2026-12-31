// Every Money figure, for 80 made-up households on 80 different days, to the paisa (24 Dec 2026). The expected ones are in
// tests/fixtures/figures.json as short codes; a change that moves any figure anywhere fails here and names it. These figures
// aren't proven right by this test (the worked-out tests and the comparison do that): it makes sure none changes unnoticed.
// Meant a change? Look at what moved, then: FIGURES=write node --test tests/unit/figures.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { household } from "./household.gen.ts";
import { toStored } from "../../app/modules/money/paise.ts";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { addDays, addM, lastDay, ymOf } from "../../app/modules/money/calc/dates.ts";
import * as acc from "../../app/modules/money/calc/accounts.ts";
import * as atoms from "../../app/modules/money/calc/atoms.ts";
import * as fc from "../../app/modules/money/calc/forecast.ts";
import * as ins from "../../app/modules/money/calc/insights.ts";
import * as int from "../../app/modules/money/calc/interest.ts";
import * as inv from "../../app/modules/money/calc/invest.ts";
import * as loans from "../../app/modules/money/calc/loans.ts";
import * as plan from "../../app/modules/money/calc/plan.ts";
import * as props from "../../app/modules/money/calc/properties.ts";
import * as res from "../../app/modules/money/calc/reserve.ts";
import * as months from "../../app/modules/money/calc/months.ts";
import * as pf from "../../app/modules/money/calc/planfig.ts";
import * as today from "../../app/modules/money/calc/today.ts";
import * as wealth from "../../app/modules/money/calc/wealth.ts";
import { epfYears, ppfYears } from "../../app/modules/money/calc/funds.ts";
import { lastMonths } from "../../app/modules/money/calc/lists.ts";
import { oldDeductions } from "../../app/modules/money/calc/olddeductions.ts";
import { cardYear, spendBy, spendMonths, spendShares } from "../../app/modules/money/calc/spend.ts";
import { owedOn, snapOf } from "../../app/modules/loanshare/data.ts";

type R = Record<string, any>;
const FILE = new URL("../fixtures/figures.json", import.meta.url);

/** Household n: some records left out, amounts and days moved, as of its own day. */
export function book(n: number): MoneyData {
  let s = n * 7919 + 13; const rnd = (): number => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const T = addDays("2025-11-01", n * 9 + Math.floor(rnd() * 9)), all = household(T) as Record<string, R[]>, out: Record<string, R[]> = {};
  const drop = n % 4 === 0 ? 0 : 0.12;
  for (const [c, list] of Object.entries(all)) out[c] = list.filter((r) => ["mb", "rb", "app", "propcats"].includes(r.id) || c === "categories" || rnd() >= drop).map((r) => {
    const x = { ...r };
    if (n && typeof x.amount === "number" && rnd() < 0.5) x.amount = Math.round(x.amount * (0.5 + rnd()) * 100) / 100;
    if (n && x.day && rnd() < 0.3) x.day = 1 + Math.floor(rnd() * 31);
    if (n && c === "txns" && rnd() < 0.2 && x.date) x.date = addDays(x.date, Math.floor(rnd() * 21) - 10);
    if (x.id === "rb" && n % 5 === 3) delete x.park;
    if (x.id === "rb" && n % 7 === 5) delete x.reserve;
    if (x.id === "mb" && n % 6 === 1) x.minBal = 5000;
    // plenty in savings while another account runs short: what may be moved, and what must stay
    if (n % 3 === 1) { if (x.id === "rb") x.opening = 2_000_000; if (x.id === "pb") x.opening = -30_000; if (x.id === "bank2") x.minBal = 2_000; }
    if (x.id === "mb") x.opening = Math.round(rnd() * 900000);
    return toStored(c, x as never);
  });
  return new MoneyData(out as never, T);
}

/** Rounded to a thousandth of a paisa: the last digits of long sums may differ between machines. */
const plainOf = (v: unknown, depth = 0): unknown => {
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 1000) / 1000 + 0 : String(v);
  if (v instanceof Map) return [...v].map(([k, x]) => [plainOf(k, depth + 1), plainOf(x, depth + 1)]);
  if (v instanceof Set) return [...v];
  if (Array.isArray(v)) return v.map((x) => plainOf(x, depth + 1));
  if (v && typeof v === "object") { if (depth > 9) return "…"; return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && typeof x !== "function").map(([k, x]) => [k, plainOf(x, depth + 1)])); }
  return v ?? null;
};

/** What the app shows, by subject. */
export function figures(d: MoneyData): Record<string, unknown> {
  const now = ymOf(d.today), yms = [-13, -6, -3, -2, -1, 0, 1, 2, 5, 11].map((k) => addM(now, k)), A = d.live("accounts") as any[], L = d.live("loans") as any[], P = props.propList(d), Hs = d.live("holdings") as any[], tx = d.live("txns") as any[];
  const F: Record<string, () => unknown> = {
    balances: () => [acc.balances(d), acc.balances(d, lastDay(addM(now, -2))), A.map((a) => yms.map((ym) => [acc.monthNet(d, a.id, ym), acc.monthNet(d, a.id, ym, true)]))],
    months: () => [yms.map((ym) => acc.monthActuals(d, ym)), tx.map((t) => [t.id, acc.expMonth(d, t), acc.histCovered(d, t)])],
    cards: () => A.filter((a) => a.type === "card" && a.stmtDay).map((a) => [0, 1, 2, -1].map((k) => { const i = acc.cardInfo(d, a, k); return [i, acc.cardCycle(d, a, k)]; })),
    bills: () => A.filter((a) => a.type === "card" && a.stmtDay).map((a) => [0, 1, 2, 3].map((k) => { const st = acc.stmtFor(a, addDays(d.today, -31 * k)); return [st, acc.dueOf(a, st), acc.billLeft(d, a, st), acc.cardTx(d, a, addDays(st, -30), st).map((t) => t.id)]; })),
    loans: () => L.map((l) => { const x = loans.loanSum(d, l); return [l.id, x.bank, x.own, x.missed, x.out, x.emiNow, x.rateNow, x.end, x.totalInt, x.paidInt, x.s?.rows, x.s?.closed, yms.map((ym) => loans.bankOut(d, l, ym)), loans.emiOf(l), loans.loanEnd(l)]; }),
    family: () => [L.map((l) => plan.famPlan(d, l)), L.map((l) => snapOf(d, l.id, "Me"))],
    cardEmi: () => [L.filter((l) => l.kind === "cardemi").map((l) => plan.cemiParts(d, l)), yms.map((ym) => plan.cemiDue(d, ym)), A.map((a) => plan.cemiFuture(d, a.id, d.today))],
    plan: () => yms.map((ym) => [plan.planned(d, ym), plan.planFor(d, ym), plan.cardBills(d, ym)]),
    budgets: () => yms.map((ym) => plan.activeBudgets(d, ym).map((b) => [b.id, plan.budgetSpent(d, b.id, ym), plan.budgetIn(b as never, ym)])),
    forecast: () => [fc.forecast(d, 14), fc.mainAcc(d)?.id, A.map((a) => yms.slice(0, 6).map((ym) => fc.monthEndBalance(d, a.id, ym)))],
    carries: () => [fc.carriesToMake(d, new Set(d.all("txns").map((t) => t.id))), fc.carriesToRefresh(d)],
    interest: () => [int.interestToMake(d, new Set(d.all("txns").map((t) => t.id))), int.intAccounts(d).map((a) => [int.interestNow(d, a), yms.slice(5).map((ym) => int.interestPlanned(d, a, ym)), int.closing(d, a.id, addDays(d.today, -40), d.today)])],
    atoms: () => A.map((a) => [atoms.atomBals(d, a), atoms.atomsTotal(d, a)]),
    reserve: () => [res.reserveState(d), res.bigBills(d), res.reserveHeld(d), res.reserveHeld(d, `${now}-01`), yms.map((ym) => res.setAsideOf(d, ym)), res.fromSavings(d)],
    monthSetAside: () => res.monthSetAside(d),
    ready: () => { const r = res.readiness(d); return [[...r], r.lows, [...res.readiness(d, 20)]]; },
    toPay: () => [res.payTue(d), res.obligations(d), res.obligations(d, 7)],
    back: () => [res.reserveBack(d, addDays(d.today, 14)), res.reserveBack(d, addDays(d.today, 60), 500000)],
    parking: () => [res.parkPlan(d), res.parkNeed(d), res.parkOwnNeed(d), res.parkComingBack(d), res.parkedMainLines(d), props.parkHeld(d), props.parkHeldRaw(d), props.potMoves(d)],
    property: () => P.map((p) => [props.propCalc(d, p), props.propInt(d, p), props.propFundNeed(d, p), props.propFundHeld(d, p), props.propPlanDue(d, p), yms.map((ym) => props.propNwAt(d, p, `${ym}-15`)), props.propNwAt(d, p, d.today), props.propNwAt(d, p, addDays(d.today, -1))]),
    propertyWorth: () => [props.propNw(d), props.propCats(d)],
    holdings: () => Hs.map((h) => { const { ppf: _p, epf: _e, ...x } = inv.holdingSum(d, h); return [h.id, x]; }),
    epf: () => Hs.filter((h) => h.type === "EPF").map((h) => (h.epf ? inv.epfCalc(d, h) : inv.epfInfo(d, h, inv.holdingSum(d, h)))),
    ppf: () => Hs.filter((h) => h.type === "PPF").map((h) => (h.ppf ? inv.ppfCalc(d, h) : inv.ppfInfo(d, h, inv.holdingSum(d, h)))),
    nps: () => Hs.filter((h) => h.type === "NPS").map((h) => inv.npsCalc(d, h)),
    netWorth: () => { const n = inv.netWorth(d); return { ...n, mainAcc: n.mainAcc?.id }; },
    insights: () => [ins.emBase(d), ins.emMonths(d)],
    // what the pages show, for every design (31 Dec 2026: moved out of the pages' drawings)
    mainAccount: () => [today.mainFigures(d), today.weekBills(d), today.spentIn(d, now)],
    wealth: () => { const b = acc.balances(d), H = wealth.holdings(d), nw = inv.netWorth(d), c = wealth.cardTotals(d, b), l = wealth.cardLimits(d, b), o = wealth.cardsOwed(d, b); return [wealth.banksTotal(d, b), [c.due, c.unbilled, c.owed], [o.owed, o.withBalance], [l.limit, l.owed, l.rows.map((r) => r.p)], wealth.investTotal(H), wealth.byType(H), wealth.whereItIs(H, nw), wealth.ownOwe(nw), wealth.nwHistory(d)]; },
    owing: () => { const o = wealth.openLoans(d), a = wealth.allLoans(d), p = wealth.payoffLoans(d), r = wealth.runPayoff(d, p, 1000000, 5000000, "aval"), t = wealth.propTotals(d); return [o.owed, o.emi, a.owed, a.emi, r.int, r.end, r.bankEnd, r.tl.map((x) => x.tot), t.own, t.owedBank, t.owedFam]; },
    putIn: () => wealth.putIn(d, lastMonths(d, 12)),
    monthPages: () => [months.usualSpend(d), months.catJump(d), yms.map((ym) => [months.expenseTree(d, ym), months.investTree(d, ym), months.limitRows(d, ym).map((x) => [x.sp, x.lim]), months.dailySpend(d, ym), months.resvMonth(d, ym)?.put, months.resvMonth(d, ym)?.end])],
    yearPages: () => { const y = +now.slice(0, 4), M = lastMonths(d, 12), F = M.map((ym) => ins.monthFigures(d, ym)); return [months.yearTotals(F), months.addUp(F.map((f) => f.byCat)), months.whereWent(d, M), months.runningSpend(d, y, 12), months.savingsRate(d, M, F.map((f) => f.income), F.map((f) => f.expense)), months.resvYearRows(d, y)?.rows, months.homeYear(d, String(y)), oldDeductions(d, inv.fyOf(d.today), 0)]; },
    planPages: () => { const m = pf.monthList(d), b = pf.bigMonthFigures(d); return [m.total, m.left, m.pct, m.done.length, pf.monthlySips(d), pf.renewalsYear(d), b.big, b.prop, b.regular, b.total]; },
    spending: () => { const M = lastMonths(d, 12), k = (t: { categoryId?: string }): string => t.categoryId ?? "none"; return [spendBy(d, () => true, k), spendShares(d, () => true, (t) => !!t.paidBy, k, 3), spendMonths(d, M, () => true, (t) => !!t.paidBy), A.filter((a) => a.type === "card").map((a) => { const c = cardYear(d, a); return [c.spend, c.chargesTotal]; })]; },
    fundYears: () => Hs.map((h) => { if (h.type === "EPF" && h.epf) { const e = inv.epfCalc(d, h); return e && epfYears(e); } if (h.type === "PPF" && h.ppf) { const p = inv.ppfCalc(d, h); return p && ppfYears(p, Array.from({ length: p.fyNow - p.fy0 + 1 }, (_, i) => p.fy0 + i)); } return null; }),
  };
  return Object.fromEntries(Object.entries(F).map(([k, f]) => [k, plainOf(f())]));
}
const code = (v: unknown): string => createHash("sha256").update(JSON.stringify(v)).digest("base64url").slice(0, 10);

test("no Money figure changes unnoticed: 80 made-up households, 80 days, to the paisa", () => {
  const now = Array.from({ length: 80 }, (_, n) => Object.fromEntries(Object.entries(figures(book(n))).map(([k, v]) => [k, code(v)])));
  if (process.env.FIGURES === "write" || !existsSync(FILE)) { writeFileSync(FILE, `[\n${now.map((x) => JSON.stringify(x)).join(",\n")}\n]\n`); return; }
  const was = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, string>[], moved = new Map<string, number[]>();
  now.forEach((x, n) => { for (const k of new Set([...Object.keys(x), ...Object.keys(was[n] ?? {})])) if (x[k] !== was[n]?.[k]) moved.set(k, [...(moved.get(k) ?? []), n]); });
  assert.deepEqual([...moved].map(([k, l]) => `${k}: ${l.length} of 80 households (first: ${l[0]})`), [], "these figures moved");
});

test("the figures add up in every household: no impossible numbers, and parts always make the whole", () => {
  const near = (a: number, b: number, by: number, w: string): void => assert.ok(Math.abs(a - b) <= by, `${w}: ${a} and ${b}`);
  const walk = (v: unknown, path: string): void => {
    if (typeof v === "string") assert.ok(!/^(NaN|-?Infinity)$/.test(v), `${path} is ${v}`);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  for (let n = 0; n < 80; n++) {
    const d = book(n), f = figures(d) as any, h = `household ${n}, ${d.today}`;
    walk(f, h);
    near(f.netWorth.total, f.netWorth.banks + f.netWorth.inv + f.netWorth.prop - f.netWorth.cards - f.netWorth.loans, 2, `${h}: net worth`);
    // left out: p1, whose made-up bank statement doesn't belong to its made-up loan, and a flat whose loan, or what the loan paid for, this household lacks
    props.propList(d).forEach((p, i) => { const c = f.property[i][0]; if (p.id !== "p1" && (!p.loanId || (d.byId("loans", p.loanId) && c.bankPaid > 0))) near(c.own + c.owed, c.cost + c.interest, 200, `${h}: ${p.id}, yours + owed = cost + interest`); });
    for (const l of f.loans) for (const r of l[10] ?? []) near(r.open + r.int - r.emi, r.bal, 1, `${h}: ${l[0]} ${r.ym}, opening + interest - EMI = closing`);
    for (const l of d.live("loans") as any[]) { const s = snapOf(d, l.id, "Me")!; near(owedOn(s).amount, s.out, 100, `${h}: ${l.id} as shared and as yours`); }
    const [w, , , , it, bt, wh, oo] = f.wealth, sum = (l: any[]): number => l.reduce((a, x) => a + x[1], 0); void w;
    near(sum(wh.parts), wh.total, 1, `${h}: where the money is`); near(sum(bt.top), bt.total, 0.01, `${h}: investments by kind`); near(it.value - it.inv, it.gain, 1, `${h}: the gain`);
    near(oo.own - oo.owe, f.netWorth.total, 2, `${h}: owned less owed is net worth`);
    for (const x of f.monthPages[2]) { const t = x[0].reduce((a: number, g: any) => a + g[1].total, 0); for (const [, g] of x[0]) near(g.cats.reduce((a: number, c: any) => a + c[1].total, 0), g.total, 1, `${h}: a group's categories make its total`); void t; }
    near(sum(f.spending[0]), f.spending[1].top.concat(f.spending[1].rest).reduce((a: number, x: any) => a + x[1].v, 0), 1, `${h}: spending by category and by who paid`);
    { const m = f.mainAccount[0]; if (m) near(m.cb + m.later + m.inS - m.outS - m.early, m.end, 1, `${h}: today to month-end`); }
    { const ym = ymOf(d.today); for (const m of [addM(ym, -1), ym, addM(ym, 1)]) { const L = months.monthLeft(d, m), O = months.outShares(d, m); near(L.in - L.out, L.left, 1, `${h}: ${m}, in less out is what's left`); near(O.total, L.out, 1, `${h}: ${m}, the parts make what goes out`); near(L.left, ins.monthFigures(d, m).balance, 0, `${h}: ${m}, the Overview's ring and Insights' balance`); assert.ok(L.used >= 0 && L.used <= 1); } }
    { const ym = ymOf(d.today), M = today.mainMonth(d, ym), A = today.mainFigures(d); if (M && A) { near(M.left, A.end, 0, `${h}: Money's ring and Today's month end`); near(M.in - M.out, M.left, 1, `${h}: the ring's in less out`); }
      for (const m of [addM(ym, -1), addM(ym, -2)]) { const P = today.mainMonth(d, m); if (P) { near(P.in - P.out, P.left, 1, `${h}: ${m}, in less out`); } } }
    const r = f.reserve[0]; if (r.a) near(r.free + r.held + r.funds.reduce((a: number, x: any) => a + x.have, 0) + r.parked + r.inAtoms, r.bal, 2, `${h}: savings' parts and its balance`);
    for (const b of f.bills) for (const x of b) assert.ok(x[2].left >= 0, `${h}: a bill below zero`);
  }
});
