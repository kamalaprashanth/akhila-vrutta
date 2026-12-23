// Money rules worked out by hand (Phase 5, approved 23 Dec 2026): each one covers a line where a planted mistake went
// unnoticed by every other test. Amounts are paise.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { closing, intAccounts, interestNow, interestPlanned, interestToMake, isDailyInt } from "../../app/modules/money/calc/interest.ts";
import { balances, billLeft, cardInfo, cardTx, histCovered } from "../../app/modules/money/calc/accounts.ts";
import { bankOut, emiOf, loanEnd, loanSum, nper, pmt, schedule } from "../../app/modules/money/calc/loans.ts";
import { carriesToMake, carriesToRefresh, forecast, mainAcc, monthEndBalance } from "../../app/modules/money/calc/forecast.ts";
import { cardBills, cemiDue, cemiFuture, cemiParts, famPlan, paidMap, planFor, stockCharges } from "../../app/modules/money/calc/plan.ts";
import { backBy, bigBills, fromSavings, isAutoItem, obligations, parkComingBack, parkEarns, parkPlan, setAsideOf, monthSetAside, parkedMainLines, payTue, readiness, reserveBack, reserveHeld, reserveState } from "../../app/modules/money/calc/reserve.ts";
import { toStored } from "../../app/modules/money/paise.ts";
import { toPaise } from "../../app/core/money.ts";

// the amount boxes' formatter is in a page file, which listens to the page when it loads
(globalThis as { document?: unknown }).document ??= { addEventListener() { /* no page here */ } };
const { inrFmt } = await import("../../app/modules/money/ui/kit.ts");

const md = (x: object, today = "2026-12-10"): MoneyData => new MoneyData(x as never, today);
const bank = (id: string, opening: number, o: object = {}): any => ({ id, name: id.toUpperCase(), type: "bank", opening, ...o });
const tx = (id: string, type: string, date: string, amount: number, accountId: string, o: object = {}): any => ({ id, type, date, amount, accountId, ...o });
const cats = [{ id: "ci", name: "Interest", kind: "income" }, { id: "cs", name: "Salary", kind: "income" }];

/* ---------- interest: ₹36,500 at 1% is ₹1 a day ---------- */
const S = (o: object = {}): any => bank("s", 3650000, { rate: 1, credit: "daily", intAuto: true, intFrom: "2026-12-08", ...o });
test("interest: only bank accounts that are shown, with a rate and a way it's credited", () => {
  const ids = (l: object[]) => intAccounts(md({ accounts: l })).map((a) => a.id);
  assert.deepEqual(ids([S()]), ["s"]);
  for (const o of [{ type: "card" }, { hidden: true }, { rate: 0 }, { credit: undefined }]) assert.deepEqual(ids([S(o)]), [], JSON.stringify(o));
});
test("closing balances: the opening counts from its own day, and carry-overs, others' payments and history don't move them", () => {
  const T = [tx("a", "expense", "2026-12-05", 1000, "s"), tx("b", "income", "2026-12-07", 300, "s"), tx("c", "expense", "2026-12-06", 9, "s", { hist: true }), tx("d", "expense", "2026-12-06", 9, "s", { paidBy: "x" }), { id: "e", type: "carry", dir: "out", carry: 500, date: "2026-12-06", accountId: "s" }];
  const c = (o: object, from: string, to = "2026-12-08") => [...closing(md({ accounts: [S(o)], txns: T }), "s", from, to).values()];
  assert.deepEqual(c({}, "2026-12-05"), [3649000, 3649000, 3649300, 3649300]);
  assert.deepEqual(c({}, "2026-12-06"), [3649000, 3649300, 3649300]);
  assert.deepEqual(c({ openingDate: "2026-12-06" }, "2026-12-05"), [-1000, 3649000, 3649300, 3649300]);
  assert.deepEqual(c({ openingDate: "2026-12-05" }, "2026-12-05"), [3649000, 3649000, 3649300, 3649300]);
  assert.deepEqual(c({ openingDate: "2026-12-08" }, "2026-12-05"), [-1000, -1000, -700, 3649300]);
  assert.deepEqual(c({ openingDate: "2026-12-09" }, "2026-12-05"), [-1000, -1000, -700, -700]);
});
test("interest starts the day after it's turned on, never for an unfinished day; a single paisa counts", () => {
  const n = (o: object, today: string) => interestToMake(md({ accounts: [S(o)], categories: cats }, today), new Set()).map((t) => [t.date, t.amount]);
  assert.deepEqual(n({}, "2026-12-08"), []);
  assert.deepEqual(n({}, "2026-12-09"), [["2026-12-08", 100]]);
  assert.deepEqual(n({ intAuto: false }, "2026-12-10"), []);
  assert.deepEqual(n({ opening: 36500 }, "2026-12-09"), [["2026-12-08", 1]]);
  assert.deepEqual(n({ opening: 1200, credit: "monthly", intFrom: "2026-11-01" }, "2026-12-01"), [["2026-11-30", 1]]);
});
test("interest still to come: from today to the month's end, or the quarter's; nothing for past months", () => {
  const p = (o: object, ym: string, today = "2026-12-10") => interestPlanned(md({ accounts: [S(o)] }, today), S(o), ym);
  assert.deepEqual(p({}, "2026-12"), { amount: 2200, day: 31 });   // 10th to 31st: 22 days
  assert.deepEqual(p({}, "2027-01"), { amount: 3100, day: 31 });
  assert.equal(p({}, "2026-11"), null);
  assert.equal(p({ rate: 0 }, "2026-12"), null); assert.equal(p({ credit: undefined }, "2026-12"), null);
  assert.deepEqual(p({ credit: "quarterly" }, "2026-12"), { amount: 9200, day: 31 });   // Oct to Dec: 92 days, each once
  assert.deepEqual(p({ credit: "quarterly" }, "2026-12", "2026-10-01"), { amount: 9200, day: 31 });
  assert.equal(p({ credit: "quarterly" }, "2027-01"), null);
  assert.deepEqual(p({ opening: 36500, credit: "daily" }, "2026-12", "2026-12-31"), { amount: 1, day: 31 });
});
test("interest on the account's card: this month's and last month's, by the app's own lines or the Interest category", () => {
  const T = [tx("int-s-2026-12-01", "income", "2026-12-01", 5, "s"), tx("x1", "income", "2026-12-02", 7, "s", { categoryId: "ci" }), tx("x2", "income", "2026-12-02", 1000, "s", { categoryId: "cs" }), tx("x3", "income", "2026-12-02", 1000, "b", { categoryId: "ci" }), tx("x4", "expense", "2026-12-02", 1000, "s", { categoryId: "ci" }), tx("int-s-2026-11-30", "income", "2026-11-30", 11, "s"), tx("x5", "income", "2026-10-30", 500, "s", { categoryId: "ci" })];
  const at = (o: object, c = cats) => interestNow(md({ accounts: [S(o), bank("b", 0)], txns: T, categories: c }), S(o));
  const r = at({}); assert.equal(r.month, 12); assert.equal(r.last, 11); assert.equal(r.next, null);
  assert.equal(at({}, []).month, 5);   // no Interest category: only the app's own lines
  assert.equal(at({ credit: "quarterly" }).next!.date, "2026-12-31"); assert.equal(at({ credit: "monthly" }).next!.date, "2026-12-31");
  // the farthest quarter end is two months on
  assert.equal(interestNow(md({ accounts: [S({ credit: "quarterly" })] }, "2026-10-05"), S({ credit: "quarterly" })).next!.date, "2026-12-31");
  assert.equal(isDailyInt({ auto: "int", id: "int-s-2026-12-01" }), true); assert.equal(isDailyInt({ auto: "int", id: "int-s-2026-12" }), false); assert.equal(isDailyInt({ id: "int-s-2026-12-01" }), false);
});

/* ---------- loans ---------- */
test("loans: no months left, an EMI that only covers interest, and an EMI worked out only when it can be", () => {
  assert.equal(pmt(1000, 0.01, 0), 1000); assert.equal(nper(100000, 0.01, 1000), Infinity); assert.equal(nper(100000, 0.01, 0), Infinity);
  assert.equal(emiOf({ id: "l", principal: 120000, tenure: 12 } as never), 10000); assert.equal(emiOf({ id: "l", principal: 120000 } as never), 0); assert.equal(emiOf({ id: "l", emi: 777 } as never), 777);
  for (const o of [{ principal: 0 }, { tenure: 0 }, { start: "" }]) assert.equal(schedule(md({}), { id: "l", principal: 1000, tenure: 5, rate: 10, start: "2026-01", ...o } as never), null);
});
const L = { id: "l", name: "L", kind: "emi", principal: 1200000, tenure: 12, rate: 0, start: "2026-06" } as any;
test("loans: a part payment before the first EMI counts in the first month; without a schedule it comes straight off", () => {
  const P = tx("p", "loan", "2026-05-20", 200000, "b", { act: "prepay", loanId: "l", mode: "emi" });
  const s = schedule(md({ loans: [L], txns: [P] }), L)!; assert.equal(s.rows[0]!.open, 1000000); assert.equal(s.rows.length, 12);
  const N = { ...L, tenure: 0 }; assert.equal(bankOut(md({ loans: [N], txns: [P, tx("q", "loan", "2026-07-01", 5, "b", { act: "repay", loanId: "l" })] }), N, "2026-12"), 1000000);
});
test("loans: this month's figures, before it starts, while it runs, and closed by you", () => {
  const at = (o: object, today: string) => { const l = { ...L, ...o }; return loanSum(md({ loans: [l] }, today), l); };
  assert.equal(at({}, "2026-12-10").bank, 600000); assert.equal(at({}, "2026-12-10").emiNow, 100000);
  assert.equal(at({}, "2026-04-10").emiNow, 100000); assert.equal(at({}, "2026-04-10").bank, 1200000);
  assert.equal(at({}, "2027-07-10").emiNow, 0); assert.equal(at({ rate: 12 }, "2027-07-10").rateNow, 12);
  const c = at({ closedOn: "2026-10" }, "2026-12-10"); assert.equal(c.out, 0); assert.equal(c.closedByYou, true); assert.equal(c.end, "2026-10");
  assert.equal(at({ closedOn: "2027-02" }, "2026-12-10").closedByYou, undefined); assert.equal(at({ closedOn: "2026-12" }, "2026-12-10").closedByYou, true);
});
test("card EMI: every month's principal, and the last takes the paise the others rounded away", () => {
  const C = { id: "e", name: "Phone", kind: "cardemi", accountId: "c", principal: 1000000, tenure: 3, rate: 0, start: "2026-12", fee: 10000, gstRate: 18 } as any, card = { id: "c", name: "Card", type: "card", stmtDay: 15, dueDay: 5 } as any;
  const d = md({ loans: [C], accounts: [card] }), p = cemiParts(d, C);
  assert.deepEqual(p.map((x) => x.prin), [333333, 333333, 333334]); assert.deepEqual(p.map((x) => x.fee), [11800, 0, 0]);
  assert.equal(cemiFuture(d, "c", "2026-12-15"), 345133); assert.equal(cemiFuture(d, "other", "2026-12-15"), 0);
  assert.equal(cemiFuture(md({ loans: [C], accounts: [card] }, "2026-12-15"), "c", "2026-12-15"), 0);   // posted that day
  assert.deepEqual(cemiDue(d, "2027-01").map((x) => x.v), [333333, 11800]); assert.deepEqual(cemiDue(md({ loans: [C], accounts: [card] }, "2026-12-15"), "2027-01"), []);
});
test("family repayments: capped at what's owed, none once closed or for a bank loan", () => {
  const F = (o: object = {}): any => ({ id: "f", name: "F", kind: "family", plans: [{ id: "p", freq: "monthly", amount: 40000, start: "2026-12" }], ...o }), T = [tx("b", "loan", "2026-01-01", 100000, "b", { act: "borrow", loanId: "f" })];
  const at = (o: object) => famPlan(md({ loans: [F(o)], txns: T }), F(o)).map((x) => [x.ym, x.amount]);
  assert.deepEqual(at({}), [["2026-12", 40000], ["2027-01", 40000], ["2027-02", 20000]]);
  assert.deepEqual(at({ closedOn: "2026-11" }), []); assert.deepEqual(at({ kind: "emi" }), []); assert.deepEqual(at({ plans: [] }), []);
});

/* ---------- cards ---------- */
const card = (o: object = {}): any => ({ id: "c", name: "Card", type: "card", opening: 0, stmtDay: 5, dueDay: 25, ...o });
test("cards: an older statement's page counts only what came before the next one", () => {
  const T = [tx("1", "expense", "2026-10-20", 50000, "c"), { id: "2", type: "transfer", date: "2026-11-20", amount: 20000, accountId: "b", toAccountId: "c" }, { id: "3", type: "transfer", date: "2026-12-07", amount: 30000, accountId: "b", toAccountId: "c" }];
  const d = md({ accounts: [card(), bank("b", 0)], txns: T }), i1 = cardInfo(d, card(), 1)!, i0 = cardInfo(d, card())!;
  assert.deepEqual([i1.stmt, i1.billed, i1.paid, i1.dueLeft], ["2026-11-05", 50000, 20000, 30000]);
  assert.deepEqual([i0.stmt, i0.billed, i0.paid, i0.dueLeft], ["2026-12-05", 30000, 30000, 0]);
  assert.deepEqual(cardTx(md({ accounts: [card()], txns: [tx("o", "expense", "2026-12-06", 1, "c", { updatedAt: 1 }), tx("n", "expense", "2026-12-06", 1, "c", { updatedAt: 2 })] }), card(), "2026-12-05").map((t) => t.id), ["n", "o"]);
});
test("cards: December's statement is followed by January's (a refund after it belongs to the next)", () => {
  const T = [tx("1", "expense", "2026-12-01", 50000, "c"), tx("r", "income", "2026-12-20", 10000, "c"), { id: "p", type: "transfer", date: "2027-01-10", amount: 1000, accountId: "b", toAccountId: "c" }];
  assert.equal(billLeft(md({ accounts: [card(), bank("b", 0)], txns: T }, "2027-01-15"), card(), "2026-12-05").left, 39000);
  assert.equal(billLeft(md({ accounts: [card(), bank("b", 0)], txns: T }, "2027-01-03"), card(), "2026-12-05").left, 50000);
});
test("cards: old history already inside the opening balance isn't counted again", () => {
  const a = card({ opening: -90000, openingDate: "2026-11-10" }), h = (date: string, o: object = {}) => histCovered(md({ accounts: [a, card({ id: "z", opening: 0, openingDate: "2026-11-10" })] }), tx("h", "expense", date, 1, "c", { hist: true, ...o }));
  assert.equal(h("2026-11-08"), true); assert.equal(h("2026-09-08"), false); assert.equal(h("2026-11-08", { hist: false }), false);
  assert.equal(h("2026-11-08", { type: "income" }), false); assert.equal(h("2026-11-08", { accountId: "z" }), false);
});
test("card bills in the plan: only cards with a statement day that count; an unpaid older bill has its own row", () => {
  const T = [tx("1", "expense", "2026-10-20", 50000, "c"), tx("2", "expense", "2026-11-20", 7000, "c")];
  const at = (o: object, today = "2026-12-10") => cardBills(md({ accounts: [card(o)], txns: T }, today), "2026-12").map((b) => [b.key, b.amount, b.day]);
  assert.deepEqual(at({}), [["c:c|2026-11-05", 50000, 1], ["c:c|2026-12-05", 7000, 25]]);
  for (const o of [{ stmtDay: 0 }, { hidden: true }, { type: "bank" }]) assert.deepEqual(at(o), [], JSON.stringify(o));
  assert.deepEqual(at({ stmtDay: 1, dueDay: 0 }).length, 2);
});
test("a card spend is in the month its bill is paid, other spends in their own", () => {
  const R = [{ id: "a", name: "Net", type: "expense", amount: 5000, freq: "monthly", start: "2026-12", day: 20, accountId: "c" }, { id: "b", name: "Gym", type: "expense", amount: 6000, freq: "monthly", start: "2026-12", day: 20, accountId: "b" }];
  const n = (o: object, ym: string) => planFor(md({ accounts: [card(o), bank("b", 0)], recurring: R }), ym).filter((x) => x.src === "r").map((x) => `${x.name} ${x._m}`).sort();
  assert.deepEqual(n({}, "2026-12"), ["Gym 2026-12"]); assert.deepEqual(n({}, "2027-01"), ["Gym 2027-01", "Net 2026-12"]);
  assert.deepEqual(n({ stmtDay: 0 }, "2026-12"), ["Gym 2026-12", "Net 2026-12"]);
});
test("shares: what a ₹1,00,000 buy costs on top; a buy settles that month's planned one, history doesn't", () => {
  assert.equal(stockCharges(10000000), 11892);
  const R = [{ id: "r", name: "SIP", type: "investment", instrument: "Fund A", amount: 1000, freq: "monthly", start: "2026-01" }], p = (o: object) => [...paidMap(md({ recurring: R, txns: [tx("t", "investment", "2026-12-02", 1000, "b", { instrument: " fund a ", ...o })] })).keys()];
  assert.deepEqual(p({}), ["r:r|2026-12"]); assert.deepEqual(p({ hist: true }), []); assert.deepEqual(p({ type: "expense" }), []); assert.deepEqual(p({ instrument: "Other" }), []);
});

/* ---------- the forecast and carry-overs ---------- */
test("the main account is never a card or a hidden account", () => {
  assert.equal(mainAcc(md({ accounts: [card({ main: true }), bank("h", 0, { hidden: true, main: true }), bank("b", 0)] }))?.id, "b");
});
test("forecast: a card with bills isn't taken off at the start; transfers move only what counts; a no-income account's income isn't income", () => {
  const A = [bank("b", 100000), card({ opening: -30000 }), card({ id: "k", opening: -500, stmtDay: 0 }), card({ id: "k1", opening: -700, stmtDay: 1 }), bank("n", 0, { noIncome: true }), bank("h", 0, { hidden: true })];
  assert.equal(forecast(md({ accounts: A }), 1).start, 99500);
  const R = [{ id: "i", name: "I", type: "income", amount: 1000, freq: "monthly", start: "2027-01", accountId: "n" }, { id: "j", name: "J", type: "income", amount: 200, freq: "monthly", start: "2027-01", accountId: "b" }, { id: "t", name: "T", type: "transfer", amount: 30, freq: "monthly", start: "2027-01", accountId: "b", toAccountId: "h" }, { id: "u", name: "U", type: "transfer", amount: 7, freq: "monthly", start: "2027-01", accountId: "b", toAccountId: "n" }];
  const m = forecast(md({ accounts: [bank("b", 100000), bank("n", 0, { noIncome: true }), bank("h", 0, { hidden: true })], recurring: R }), 2).months;
  assert.equal(m[1]!.inc, 200); assert.equal(m[1]!.bal - m[0]!.bal, 1000 + 200 - 30);
});
const M = bank("b", 0, { main: true });
test("carry-overs: made from the first real entry, for more than nothing, and not from history", () => {
  const mk = (T: object[]) => carriesToMake(md({ accounts: [M], txns: T }), new Set()).filter((t) => t.dir === "out").map((t) => [t.ym, t.carry]);
  assert.deepEqual(mk([tx("a", "income", "2026-10-05", 500, "b")]), [["2026-10", 500], ["2026-11", 500]]);
  assert.deepEqual(mk([tx("h", "income", "2026-09-05", 9, "b", { hist: true }), tx("a", "income", "2026-11-05", 500, "b")]), [["2026-11", 500]]);
  assert.deepEqual(mk([{ id: "c", type: "carry", dir: "in", carry: 5, date: "2026-09-01", accountId: "b" }, tx("a", "income", "2026-11-05", 500, "b")]), [["2026-11", 500]]);
});
test("carry-overs that no longer match are put right: only the app's own live pairs, of the last 12 months, after history", () => {
  const pair = (ym: string, carry: number, o: object = {}): any[] => [{ id: `carry-out-b-${ym}`, type: "carry", dir: "out", ym, carry, amount: carry, date: `${ym}-30`, accountId: "b", ...o }, { id: `carry-in-b-${ym}`, type: "carry", dir: "in", ym, carry, amount: carry, date: "2026-12-01", accountId: "b" }];
  const fix = (T: any[]) => carriesToRefresh(md({ accounts: [M, bank("s", 0)], txns: [tx("a", "income", "2026-11-05", 500, "b"), ...T] })).map((t) => [t.id, t.carry]);
  assert.deepEqual(fix(pair("2026-11", 400)), [["carry-out-b-2026-11", 500], ["carry-in-b-2026-11", 500]]);
  assert.deepEqual(fix(pair("2026-11", 500)), []);
  assert.deepEqual(fix([pair("2026-11", 400)[0]]), [["carry-out-b-2026-11", 500]]);
  { const [o, i] = pair("2026-11", 400); assert.deepEqual(fix([o, { ...i, deleted: true }]), [["carry-out-b-2026-11", 500]]); assert.deepEqual(fix([{ ...o, deleted: true }, i]), []); }
  assert.deepEqual(fix(pair("2026-11", 400, { accountId: "s" })), []); assert.deepEqual(fix(pair("2026-11", 400, { id: "mine" })), []);
  assert.deepEqual(fix(pair("2026-12", 400)), []); assert.deepEqual(fix(pair("2025-11", 400)), []);
  assert.deepEqual(fix([...pair("2026-11", 400), tx("h", "income", "2026-11-30", 9, "b", { hist: true })]), []);
  assert.deepEqual(fix([...pair("2026-11", 400), tx("h", "income", "2026-12-02", 9, "s", { hist: true })]).length, 2);
});
test("a month's real end balance leaves the carry-overs out", () => {
  const C = (o: object): any => ({ id: "c", type: "carry", dir: "out", carry: 300, amount: 300, date: "2026-11-30", accountId: "b", ...o }), at = (o: object) => monthEndBalance(md({ accounts: [M, bank("s", 0)], txns: [tx("a", "income", "2026-11-05", 500, "b"), C(o)] }), "b", "2026-11");
  for (const o of [{}, { dir: "in" }, { date: "2026-12-01", dir: "in" }, { accountId: "s" }, { hist: true }, { paidBy: "x" }]) assert.equal(at(o), 500, JSON.stringify(o));
  assert.equal(balances(md({ accounts: [M], txns: [C({ accountId: "gone" })] })).has("gone"), false);
});

/* ---------- the big-bills reserve ---------- */
const RES = bank("r", 0, { reserve: true });
test("paid by itself: an item marked auto, or one on a card; a hybrid loan's EMI isn't", () => {
  const d = md({ accounts: [card(), M], recurring: [{ id: "a", auto: true, accountId: "b" }, { id: "k", accountId: "c" }, { id: "m", accountId: "b" }], loans: [{ id: "e", kind: "emi" }, { id: "h", kind: "hybrid" }, { id: "x", kind: "emi", manualEmi: true }] });
  const at = (src: string, id: string) => isAutoItem(d, { src, id } as never);
  assert.deepEqual([at("r", "a"), at("r", "k"), at("r", "m"), at("r", "none"), at("l", "e"), at("l", "h"), at("l", "x"), at("b", "a")], [true, true, false, false, true, false, false, false]);
  assert.equal(payTue(md({}, "2026-12-22")), "2026-12-22"); assert.equal(payTue(md({}, "2026-12-23")), "2026-12-29");
});
test("big bills: every 2 months or less often, not a budget, and until its last month", () => {
  const R = (id: string, o: object): any => ({ id, name: id, type: "expense", amount: 120000, freq: "yearly", start: "2026-03", ...o });
  const b = bigBills(md({ recurring: [R("y", {}), R("q", { freq: "quarterly" }), R("m", { freq: "monthly" }), R("ended", { end: "2026-11" }), R("last", { end: "2026-12" }), R("bud", { budget: true }), R("inc", { type: "income" })] }));
  assert.deepEqual(b.map((x) => [x.r.id, x.next, x.months]), [["q", "2026-12", 1], ["y", "2027-03", 3], ["last", "2027-03", 3]]);
});
test("the reserve before a day: that day's own moves and bills aren't in it yet", () => {
  const T = [{ id: "m", type: "transfer", date: "2026-12-01", amount: 5000, accountId: "b", toAccountId: "r", pot: "reserve" }, tx("x", "expense", "2026-12-05", 2000, "r", { pot: "reserve" })], d = md({ accounts: [M, { ...RES, reserveStart: 100 }], txns: T });
  assert.equal(reserveHeld(d), 3100); assert.equal(reserveHeld(d, "2026-12-05"), 5100); assert.equal(reserveHeld(d, "2026-12-01"), 100);
});
const Y = { id: "y", name: "Insurance", type: "expense", amount: 1200000, freq: "yearly", start: "2027-04", accountId: "r" };
test("the month's set-aside: only what the main account can spare, after everything it still pays and gets", () => {
  // ₹12,000 in April: 4 months from December, ₹3,000 a month
  const at = (opening: number, R: object[], o: object = {}) => { const d = md({ accounts: [{ ...M, opening, ...o }, RES, bank("z", 0)], recurring: [Y, ...R] }), s = reserveState(d); return [s.setAsideFull, s.setAside]; };
  assert.deepEqual(at(9000000, []), [300000, 300000]); assert.deepEqual(at(100000, []), [300000, 100000]); assert.deepEqual(at(400000, [], { minBal: 200000 }), [300000, 200000]);
  const it = (type: string, day: number, amount: number, o: object = {}) => ({ id: `${type}${day}`, name: "N", type, day, amount, freq: "once", start: "2026-12", accountId: "b", ...o });
  assert.deepEqual(at(400000, [it("expense", 20, 250000)]), [300000, 150000]);
  assert.deepEqual(at(400000, [it("expense", 2, 250000)]), [300000, 150000]);   // overdue: still to go out
  assert.deepEqual(at(400000, [it("expense", 20, 250000, { accountId: "z" })]), [300000, 300000]);
  assert.deepEqual(at(400000, [it("transfer", 20, 250000, { toAccountId: "z" })]), [300000, 150000]);
  assert.deepEqual(at(100000, [it("income", 11, 900000), it("expense", 20, 850000)]), [300000, 100000]);
  assert.deepEqual(at(100000, [it("transfer", 11, 900000, { accountId: "z", toAccountId: "b" }), it("expense", 12, 980000)]), [300000, 20000]);
  assert.deepEqual(at(400000, [it("income", 20, 900000), it("expense", 20, 350000)]), [300000, 50000]);   // the same day: what goes out first
});
test("big bills paid from savings moved in: bills to come use it too, not ones on a card or already paid", () => {
  const A = { ...RES, opening: 5000000, atomMoves: [{ id: "m", date: "2026-12-01", from: "", to: "bb", amt: 1500000 }] }, at = (R: object, T: object[] = [], x: object[] = []) => [...fromSavings(md({ accounts: [M, A, ...x], recurring: [R], txns: T })).entries()];
  assert.deepEqual(at(Y), [["r:y|2027-04", 1200000], ["r:y|2028-04", 300000]]);
  assert.deepEqual(at({ ...Y, accountId: "c" }, [], [card()]), []); assert.deepEqual(at({ ...Y, freq: "monthly" }), []);
  assert.deepEqual(at(Y, [tx("p", "expense", "2026-12-05", 1200000, "r", { link: "r:y|2027-04", pot: "reserve" })]), [["p", 1200000], ["r:y|2028-04", 300000]]);
});
test("moving money back from the reserve: only real big bills paid elsewhere, by when each is needed", () => {
  const at = (o: object, until = "2026-12-31", x: object[] = [], a: object = {}) => reserveBack(md({ accounts: [M, RES, bank("z", 0), card(a)], txns: [tx("t", "expense", "2026-12-02", 70000, "z", { pot: "reserve", note: "Tyres", ...o }), ...x] }), until).map((b) => [b.to.id, b.amt, b.groups[0]!.due, b.groups[0]!.items[0]!.name]);
  assert.deepEqual(at({}), [["z", 70000, "2026-12-02", "Tyres"]]);
  for (const o of [{ hist: true }, { pot: "" }, { type: "income" }, { accountId: "r" }, { accountId: undefined }, { amount: 0 }]) assert.deepEqual(at(o), [], JSON.stringify(o));
  assert.deepEqual(at({ accountId: "c" }), [["b", 70000, "2026-12-25", "Tyres"]]); assert.deepEqual(at({ accountId: "c" }, "2026-12-24"), []);
  assert.deepEqual(at({ accountId: "c" }, "2026-12-31", [], { stmtDay: 0 }), [["b", 70000, "2026-12-02", "Tyres"]]);
  assert.deepEqual(at({ note: "" })[0]![3], "A big bill");
  const back = (o: object) => at({}, "2026-12-31", [{ id: "k", type: "transfer", date: "2026-12-03", amount: 30000, accountId: "r", toAccountId: "z", back: "reserve", ...o }]).map((x) => x[1]);
  assert.deepEqual(back({}), [40000]); assert.deepEqual(back({ toAccountId: "b" }), [70000]); assert.deepEqual(back({ back: "" }), [70000]);
});
test("nothing to set aside without a separate reserve account; nothing parked without parking", () => {
  assert.equal(monthSetAside(md({ accounts: [M], recurring: [Y] })), null); assert.deepEqual(parkedMainLines(md({ accounts: [M, RES], recurring: [Y] })), []);
  const s = monthSetAside(md({ accounts: [{ ...M, opening: 1000000, minBal: 100000 }, RES], recurring: [Y] }))!; assert.equal(s.share, 300000); assert.equal(s.spare, 900000);
  const t = monthSetAside(md({ accounts: [{ ...M, opening: 250000, minBal: 100000 }, RES], recurring: [Y] }))!; assert.equal(t.share, 300000); assert.equal(t.spare, 150000);
});
test("an account that's short is helped by the one with the most to spare, never by the reserve's own money", () => {
  const E = { id: "e", name: "EMI", type: "expense", amount: 500000, freq: "once", start: "2026-12", day: 20, accountId: "z" };
  const from = (x: object[]) => readiness(md({ accounts: [bank("z", 0), ...x], recurring: [E] }), 21).map((s) => [s.need, s.from?.id ?? null, s.by]);
  assert.deepEqual(from([bank("b", 600000, { main: true }), bank("q", 900000)]), [[500000, "q", "2026-12-15"]]);
  assert.deepEqual(from([bank("b", 600000, { main: true }), bank("q", 900000, { minBal: 500000 })]), [[500000, "b", "2026-12-15"]]);
  assert.deepEqual(from([bank("b", 100, { main: true }), bank("r", 9000000, { reserve: true, reserveStart: 9000000 })]), [[500000, null, "2026-12-15"]]);
  // salary comes in before the move is due: that account can be asked
  const pay = (day: number) => readiness(md({ accounts: [bank("z", 0), bank("b", 0, { main: true })], recurring: [E, { id: "i", name: "Salary", type: "income", amount: 700000, freq: "once", start: "2026-12", day, accountId: "b" }] }), 21).map((s) => s.from?.id ?? null);
  assert.deepEqual(pay(12), ["b"]); assert.deepEqual(pay(18), [null]);
});

/* ---------- the reserve, round two: what planted mistakes still got past (23 Dec 2026) ---------- */
const move = (id: string, date: string, amount: number, o: object = {}): any => ({ id, type: "transfer", date, amount, accountId: "b", toAccountId: "r", pot: "reserve", ...o });
test("what's to pay: as many days ahead as asked, up to and including the last one, with budgets marked", () => {
  const R = [{ id: "x", name: "X", type: "expense", amount: 5000, freq: "monthly", start: "2026-12", day: 20, accountId: "b" }, { id: "g", name: "G", type: "expense", budget: true, amount: 7000, freq: "monthly", start: "2026-12", day: 15, accountId: "b" }];
  const P = { id: "p", name: "Flat", plan: [{ id: "r1", name: "Slab", amt: 1000, gst: 50, when: "2026-12-30", who: "you", status: "confirmed" }] };
  const at = (days: number) => obligations(md({ accounts: [M], recurring: R, props: [P] }), days).map((o) => `${o.name.replace(/^Flat.*/, "Flat")} ${o.date.slice(5)}${o.budget ? " budget" : ""}`);
  assert.deepEqual(at(9), ["G 12-15 budget"]); assert.deepEqual(at(10), ["G 12-15 budget", "X 12-20"]);
  assert.deepEqual(at(19).length, 2); assert.deepEqual(at(20).length, 3);
  assert.deepEqual(at(130).filter((x) => x.startsWith("X")), ["X 12-20", "X 01-20", "X 02-20", "X 03-20", "X 04-19"].slice(0, 4));
  assert.equal(at(131).filter((x) => x.startsWith("X")).length, 5);
});
test("next month's ask: what's held, plus this month's share, less a bill paid this month, over the months left", () => {
  const Q = { id: "q", name: "Q", type: "expense", amount: 30000, freq: "quarterly", start: "2026-12", accountId: "r" };
  const s = (R: object[], T: object[] = [], o: object = {}) => { const x = reserveState(md({ accounts: [{ ...M, opening: 9000000 }, { ...RES, ...o }], recurring: R, txns: T })); return [x.monthly, x.nextMonth]; };
  // ₹12,000 in April, nothing held: ₹3,000 now, and the same again next month
  assert.deepEqual(s([Y]), [300000, 300000]);
  // ₹3,000 already held: the ₹9,000 left over 4 months
  assert.deepEqual(s([Y], [], { reserveStart: 300000 }), [225000, 225000]);
  // ₹300 due this month: all of it now; from next month ₹150 a month for March's
  assert.deepEqual(s([Q]), [30000, 15000]);
  // ₹5,000 put in this month, more than the ₹3,000 asked: the ₹7,000 left over 3 months, in whole rupees
  assert.deepEqual(s([Y], [move("m", "2026-12-02", 500000)]), [300000, 233400]);
});
test("set aside in a month: what went in, only into the reserve, and only that month", () => {
  const T = [move("a", "2026-11-05", 1000), move("b1", "2026-11-06", 20, { pot: "prop:p" }), move("c", "2026-10-06", 300), move("d", "2026-11-07", 4, { accountId: "r", toAccountId: "b" })], d = md({ accounts: [{ ...M, opening: 9000000 }, RES], recurring: [Y], txns: T });
  assert.equal(setAsideOf(d, "2026-11"), 1000); assert.equal(setAsideOf(d, "2026-10"), 300); assert.equal(setAsideOf(d, "2026-09"), 0);
});
test("savings' free money is what's left after the reserve, property funds, parked money and atoms", () => {
  const A = { ...RES, opening: 1000000, reserveStart: 200000, atoms: [{ id: "t", name: "Trip" }], atomMoves: [{ id: "m", date: "2026-12-01", from: "", to: "t", amt: 50000 }] }, P = { id: "p", name: "Flat", value: 0, fund: { by: "2027-02", start: 30000 }, plan: [{ id: "r", name: "R", amt: 100000, gst: 0, who: "you" }] };
  const s = reserveState(md({ accounts: [M, A], recurring: [Y], props: [P] })); assert.equal(s.free, 1000000 - 200000 - 30000 - 50000); assert.equal(s.emergency, s.free);
  assert.deepEqual([s.funds[0]!.need, s.funds[0]!.have, s.funds[0]!.monthly], [100000, 30000, 35000]);   // ₹700 over 2 months
  const now = reserveState(md({ accounts: [M, A], recurring: [Y], props: [{ ...P, fund: { by: "2026-12", start: 30000 } }] })); assert.equal(now.funds[0]!.monthly, 70000);
});
test("parked money: back by the bill's Tuesday, and only the main account's bills bring it back", () => {
  assert.equal(backBy("2026-12-25", "2026-12-10"), "2026-12-22"); assert.equal(backBy("2026-12-22", "2026-12-10"), "2026-12-22"); assert.equal(backBy("2026-12-11", "2026-12-10"), "2026-12-10"); assert.equal(backBy("2026-12-15", "2026-12-15"), "2026-12-15");
  const PK = { ...RES, park: true, rate: 3.65 }, C = card({ payFrom: undefined }), T = [tx("s", "expense", "2026-11-20", 500000, "c"), move("k", "2026-12-01", 500000, { pot: undefined, parts: [{ park: "bills", amt: 500000, keys: ["c:c|2026-12-05"] }] })];
  const d = md({ accounts: [{ ...M, opening: 900000 }, PK, C], txns: T }); assert.equal(parkComingBack(d), 500000); assert.equal(parkPlan(d), null);
  assert.equal(parkComingBack(md({ accounts: [{ ...M, opening: 900000 }, { ...PK, park: false }, C], txns: T })), 0);
  const only = md({ accounts: [{ ...PK, main: true }, C], txns: T }); assert.equal(parkComingBack(only), 0); assert.equal(parkPlan(only), null);
  const f = md({ accounts: [{ ...M, opening: 900000 }, PK, C], txns: [T[0]] }), p = parkPlan(f)!; assert.equal(p.bills, 500000);
  assert.equal(parkEarns(f, p.cards), 600);   // ₹5,000 for 12 days (to Tue 22 Dec) at 3.65%
});
test("the set-aside card: what the main account can spare, and how short moving it all would leave it", () => {
  const at = (opening: number, o: object = {}) => { const x = monthSetAside(md({ accounts: [{ ...M, opening, minBal: 100000, ...o }, RES], recurring: [Y] }))!; return [x.spare, x.after?.need ?? null, x.short]; };
  assert.deepEqual(at(1000000), [900000, null, null]); assert.deepEqual(at(400000), [300000, null, null]);
  assert.deepEqual(at(250000), [150000, 150000, null]); assert.deepEqual(at(249950), [149900, 150100, null]);
});
test("one account's spare isn't promised twice, and parked money comes back to the main account first", () => {
  const E = (id: string, acc: string, amount: number): any => ({ id, name: id, type: "expense", amount, freq: "once", start: "2026-12", day: 20, accountId: acc }), from = (A: object[], R: object[], T: object[] = []) => readiness(md({ accounts: A, recurring: R, txns: T }), 21).map((s) => [s.acc.id, s.from?.id ?? null]).sort();
  assert.deepEqual(from([bank("z", 0), bank("y", 0), bank("b", 700000, { main: true })], [E("e1", "z", 500000), E("e2", "y", 500000)]).filter((x) => x[1]).length, 1);
  assert.deepEqual(from([bank("z", 0), bank("y", 0), bank("b", 1000000, { main: true })], [E("e1", "z", 500000), E("e2", "y", 500000)]), [["y", "b"], ["z", "b"]]);
  // salary on the 12th: enough for one of the two, not both
  const pay = { id: "i", name: "Salary", type: "income", amount: 700000, freq: "once", start: "2026-12", day: 12, accountId: "b" };
  assert.equal(from([bank("z", 0), bank("y", 0), bank("b", 0, { main: true })], [pay, E("e1", "z", 500000), E("e2", "y", 500000)]).filter((x) => x[1] === "b").length, 1);
  assert.deepEqual(from([bank("z", 0), bank("b", 0, { main: true, minBal: 250000 })], [pay, E("e1", "z", 500000)]), [["z", null]]);
  // ₹4,000 parked for the main account's bills, and another bank with more: the parked money first, but never for another account
  const PK = { ...RES, park: true, opening: 1000000 }, T = [move("k", "2026-12-01", 400000, { pot: undefined, parts: [{ park: "bills", amt: 400000, keys: [] }] })];
  assert.deepEqual(from([bank("b", 500000, { main: true }), PK, bank("q", 900000)], [E("e", "b", 400000)], T), [["b", "r"]]);
  assert.deepEqual(from([bank("b", 500000, { main: true }), PK, bank("z", 0), bank("q", 900000)], [E("e", "z", 300000)], T), [["z", "q"]]);
});
test("loans: months to repay, when it ends, interest paid so far, and all its parts together", () => {
  assert.equal(nper(100000, 0.01, 10000), 11); assert.equal(nper(100000, 0, 30000), 4); assert.equal(loanEnd({ id: "l", start: "2026-06", tenure: 12 } as never), "2027-05"); assert.equal(loanEnd({ id: "l", start: "2026-06" } as never), null);
  const R = { ...L, rate: 12 }, s = schedule(md({ loans: [R] }), R)!, x = loanSum(md({ loans: [R] }), R);
  assert.ok(Math.abs(x.paidInt - s.rows.slice(0, 6).reduce((a, r) => a + r.int, 0)) < 1e-6); assert.ok(x.paidInt > 0);
  assert.equal(s.rows.length, 12); assert.ok(Math.abs(s.rows.at(-1)!.bal) < 1e-6);
  const c = { ...R, closedOn: "2026-10" }, t = schedule(md({ loans: [c] }), c)!; assert.equal(t.rows.length, 5); assert.ok(Math.abs(t.totalInt - s.rows.slice(0, 5).reduce((a, r) => a + r.int, 0)) < 1e-6);
  const H = { id: "h", name: "H", kind: "hybrid", bank: { principal: 1200000, tenure: 12, rate: 0, start: "2026-06" } } as any, T = [tx("b", "loan", "2026-01-01", 50000, "b", { act: "borrow", loanId: "h" }), tx("m", "loan", "2026-11-05", 100000, "", { act: "missed", loanId: "h", ym: "2026-11" }), tx("n", "loan", "2026-11-05", 999, "b", { act: "borrow" })];
  const y = loanSum(md({ loans: [H], txns: T }), H); assert.deepEqual([y.bank, y.own.out, y.missed, y.out], [600000, 50000, 100000, 750000]);
});

/* ---------- saving and typing ---------- */
test("a pasted minus stays a minus", () => {
  assert.equal(inrFmt("−₹1,23,456.50"), "-1,23,456.50"); assert.equal(inrFmt("-500"), "-500"); assert.equal(inrFmt("₹500"), "500"); assert.equal(toPaise("−₹0.60"), -60);
});
test("to paise: numbers only; text, empties and missing parts stay as they are", () => {
  assert.deepEqual(toStored("txns", { id: "t", amount: 12.34, note: "5", carry: undefined }), { id: "t", amount: 1234, note: "5", carry: undefined });
  assert.deepEqual(toStored("txns", { id: "t", amount: null, split: null }), { id: "t", amount: null, split: null });
});
