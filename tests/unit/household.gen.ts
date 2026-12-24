// Made-up households for tests/unit/figures.test.ts: every kind of account, card, loan, bill, budget, SIP, property and
// investment the calculations know, on any date (24 Dec 2026). Amounts are in rupees, as in an exported file. Nobody's real figures.
// @ts-nocheck
import { addM, lastDay, ymOf } from "../../app/modules/money/calc/dates.ts";

const anyCat = "c-food";
/** The whole household as of day T. */
export function household(T) {
const ym0 = addM(ymOf(T), -18);
const L = (id, x) => ({ id, name: id, updatedAt: 1, start: ym0, ...x });
const synthLoans = [
  L("float-emi", { kind: "emi", principal: 2500000, rate: 8.5, tenure: 120, rates: [{ ym: addM(ym0, 3), rate: 9.25, mode: "emi" }, { ym: addM(ym0, 9), rate: 8.1 }] }),
  L("float-tenure", { kind: "emi", principal: 1800000, rate: 9, tenure: 180, emi: 18256.33, rates: [{ ym: addM(ym0, 2), rate: 10.5 }, { ym: addM(ym0, -4), rate: 9.4, mode: "emi" }] }),
  L("prepaid", { kind: "emi", principal: 900000, rate: 10.25, tenure: 60 }),
  L("synced", { kind: "emi", principal: 600000, rate: 11, tenure: 48, syncs: [{ ym: addM(ym0, 5), bal: 512345.67 }, { ym: addM(ym0, 11), bal: 401000, mode: "emi" }] }),
  L("closed", { kind: "emi", principal: 300000, rate: 12, tenure: 36, closedOn: addM(ym0, 7) }),
  L("zero-rate", { kind: "cardemi", principal: 45999, rate: 0, tenure: 9 }),
  L("tiny", { kind: "emi", principal: 1000, rate: 14, tenure: 3 }),
  L("hybrid", { kind: "hybrid", bank: { principal: 1500000, rate: 8.75, tenure: 84, start: addM(ym0, -6), emi: 24000 }, plans: [] }),
  L("family", { kind: "family", plans: [] }),
];
const tx = (id, x) => ({ id, type: "loan", updatedAt: 1, ...x });
const synthTxns = [
  tx("p1", { loanId: "prepaid", act: "prepay", amount: 150000, date: `${addM(ym0, 4)}-15`, mode: "tenure" }),
  tx("p2", { loanId: "prepaid", act: "prepay", amount: 75000.5, date: `${addM(ym0, 4)}-02`, mode: "emi" }),
  tx("p3", { loanId: "prepaid", act: "prepay", amount: 50000, date: `${addM(ym0, -2)}-10` }),
  tx("p4", { loanId: "tiny", act: "prepay", amount: 999.6, date: `${addM(ym0, 1)}-01` }),
  tx("h1", { loanId: "hybrid", act: "borrow", part: "own", amount: 500000, date: `${ym0}-05` }),
  tx("h2", { loanId: "hybrid", act: "repay", part: "own", amount: 120000.25, date: `${addM(ym0, 6)}-05` }),
  tx("h3", { loanId: "hybrid", act: "missed", part: "bank", ym: addM(ym0, 2), amount: 24000, date: `${addM(ym0, 2)}-05` }),
  tx("h4", { loanId: "hybrid", act: "missed", part: "bank", ym: addM(ym0, 3), amount: 24000, date: `${addM(ym0, 3)}-05` }),
  tx("h5", { loanId: "hybrid", act: "catchup", part: "missed", covers: ["h3"], amount: 24000, date: `${addM(ym0, 8)}-05` }),
  tx("h6", { loanId: "hybrid", act: "prepay", part: "bank", amount: 200000, date: `${addM(ym0, 10)}-20`, mode: "emi" }),
  tx("f1", { loanId: "family", act: "borrow", amount: 300000, date: `${ym0}-01` }),
  tx("f2", { loanId: "family", act: "repay", amount: 300000, date: `${addM(ym0, 12)}-01` }),
  tx("x1", { loanId: "prepaid", act: "prepay", amount: 999999, date: `${ym0}-01`, deleted: true }),
];

const ymA = addM(ymOf(T), -5);
const A = (id, x) => ({ id, name: id, updatedAt: 1, ...x });
const synthAcc = [
  A("bank1", { type: "bank", opening: 125000.75 }),
  A("bank2", { type: "bank", opening: 0, openingDate: `${addM(ymA, 2)}-10` }),
  A("card31", { type: "card", opening: -15000, stmtDay: 31, dueDay: 20 }),
  A("card5", { type: "card", opening: 0, stmtDay: 5, dueDay: 25 }),
  A("cardNoDue", { type: "card", opening: -999.99, stmtDay: 15 }),
  A("mm-card", { type: "card", opening: -42000, stmtDay: 12, dueDay: 2 }),
  A("cardNoCycle", { type: "card", opening: -100 }),
  A("hidden", { type: "bank", opening: 5000, hidden: true }),
  A("cash", { type: "cash", opening: 2500 }),
];
const day = (k, dd) => `${addM(ymA, k)}-${String(dd).padStart(2, "0")}`;
let n2 = 0; const X = (x) => ({ id: `t${++n2}`, updatedAt: n2, ...x });
const synthTx = [
  X({ type: "income", amount: 90000, date: day(0, 1), accountId: "bank1" }),
  X({ type: "expense", amount: 1234.56, date: day(0, 3), accountId: "card31" }),
  X({ type: "expense", amount: 499, date: day(0, 31) > day(0, 28) ? day(0, 28) : day(0, 28), accountId: "card31" }),
  X({ type: "expense", amount: 2500, date: day(1, 5), accountId: "card5" }),
  X({ type: "expense", amount: 2600, date: day(1, 6), accountId: "card5" }),
  X({ type: "transfer", amount: 15000, date: day(1, 20), accountId: "bank1", toAccountId: "card31" }),
  X({ type: "transfer", amount: 2500, date: day(2, 24), accountId: "bank1", toAccountId: "card5" }),
  X({ type: "expense", amount: 300, date: day(2, 15), accountId: "cardNoDue" }),
  X({ type: "expense", amount: 700, date: day(3, 12), accountId: "mm-card" }),
  X({ type: "expense", amount: 8800, date: day(-1, 20), accountId: "mm-card", hist: true }),
  X({ type: "expense", amount: 450, date: day(2, 2), accountId: "bank1", paidBy: "spouse" }),
  X({ type: "investment", amount: 5000.5, date: day(2, 10), accountId: "bank1" }),
  X({ type: "loan", act: "borrow", amount: 20000, date: day(2, 12), accountId: "bank2" }),
  X({ type: "loan", act: "repay", amount: 5000, date: day(3, 12), accountId: "bank2" }),
  X({ type: "loan", act: "repay", amount: 100, date: day(3, 13), accountId: "ghost" }),
  X({ type: "carry", dir: "out", carry: 1500.25, amount: 1500.25, date: `${lastDay(addM(ymA, 1))}`, accountId: "bank1", ym: addM(ymA, 1) }),
  X({ type: "carry", dir: "in", carry: 1500.25, amount: 1500.25, date: day(2, 1), accountId: "bank1", ym: addM(ymA, 1) }),
  X({ type: "income", amount: 1000, date: day(4, 2), accountId: "card5" }),
  X({ type: "expense", amount: 60, date: day(4, 1), accountId: "hidden" }),
  X({ type: "expense", amount: 75, date: day(3, 9), accountId: "cash", deleted: true }),
  X({ type: "expense", amount: 333.33, date: ymOf(T) + "-01", accountId: "card5" }),
  X({ type: "transfer", amount: 50, date: day(4, 6), accountId: "card5", toAccountId: "cash" }),
];

const ymP = ymOf(T);

const R = (id, x) => ({ id, name: id, updatedAt: 1, type: "expense", amount: 1000, start: addM(ymP, -3), day: 5, accountId: "pb", categoryId: anyCat, ...x });
const synthRec = [
  R("monthly", { freq: "monthly", amount: 2499.5 }),
  R("quarterly", { freq: "quarterly", start: addM(ymP, -1), day: 31 }),
  R("half", { freq: "halfyearly", start: addM(ymP, -5) }),
  R("yearly-ends", { freq: "yearly", start: addM(ymP, -12), end: addM(ymP, 12) }),
  R("biennial", { freq: "biennial", start: addM(ymP, -24) }),
  R("triennial", { freq: "triennial", start: addM(ymP, 1) }),
  R("once", { freq: "once", start: addM(ymP, 2) }),
  R("ended", { freq: "monthly", end: addM(ymP, 1) }),
  R("ov", { freq: "monthly", ov: { [addM(ymP, 1)]: 0, [addM(ymP, 2)]: 3333.33, [ymP]: 1500 } }),
  R("budget", { freq: "monthly", budget: true, amount: 8000 }),
  R("sip-mf", { type: "investment", invType: "Mutual Fund", freq: "monthly", amount: 10000, day: 7, shift: "trading" }),
  R("sip-chg", { type: "investment", invType: "Stocks", freq: "monthly", amount: 5000, charges: 15.9, day: 14, shift: "trading" }),
  R("sip-zero", { type: "investment", invType: "Mutual Fund", freq: "monthly", amount: 3000, charges: "", day: 1 }),
  R("sip-odd", { type: "investment", invType: "Stocks", freq: "monthly", amount: 10, charges: 15, day: 2 }),
  R("salary", { type: "income", freq: "monthly", amount: 185000, day: 30 }),
  R("move", { type: "transfer", freq: "monthly", amount: 20000, accountId: "pb", toAccountId: "pc", day: 28 }),
  // money leaving the counted accounts for one left out of totals
  R("to-broker", { type: "transfer", freq: "monthly", amount: 15000, accountId: "pb", toAccountId: "pinv", day: 2 }),
  R("from-broker", { type: "transfer", freq: "quarterly", amount: 4000, accountId: "pinv", toAccountId: "pb", day: 9 }),
  R("holiday-shift", { type: "investment", invType: "Mutual Fund", freq: "monthly", amount: 2000, day: 24, shift: "trading" }),
  // month-end on a weekend or holiday: the next trading day is in the next month, so the day stays
  R("eom-shift", { type: "investment", invType: "Mutual Fund", freq: "monthly", amount: 1500, day: 31, shift: "trading" }),
  R("eom-shift-30", { type: "income", freq: "monthly", amount: 700, day: 30, shift: "trading" }),
];
const synthAcc2 = [
  { id: "pb", name: "Plan bank", type: "bank", opening: 50000, updatedAt: 1 },
  { id: "pc", name: "Plan card", type: "card", opening: -4200, stmtDay: 18, dueDay: 7, payFrom: "pb", updatedAt: 1 },
  { id: "pc2", name: "Plan card 2", type: "card", opening: 0, stmtDay: 3, dueDay: 23, updatedAt: 1 },
  { id: "pinv", name: "Brokerage (not in totals)", type: "invest", opening: 0, noTotal: true, updatedAt: 1 },
];
const synthLoans2 = [
  { id: "cemi", name: "Phone", kind: "cardemi", principal: 59999, rate: 15, tenure: 6, start: addM(ymP, -1), accountId: "pc", fee: 199, categoryId: anyCat, updatedAt: 1 },
  { id: "cemi2", name: "Laptop", kind: "cardemi", principal: 90000, rate: 13, tenure: 9, start: ymP, accountId: "pc2", gstRate: 0, updatedAt: 1 },
  { id: "fam", name: "Uncle", lender: "Uncle", kind: "family", updatedAt: 1, plans: [
    { id: "m", freq: "monthly", amount: 25000, start: ymP, end: addM(ymP, 10), accountId: "pb" },
    { id: "o", freq: "once", amount: 40000, start: addM(ymP, 3), accountId: "pb" } ] },
  // leaves 30 paise owed: too small for a final repayment
  { id: "fam-dust", name: "Aunt", lender: "Aunt", kind: "family", updatedAt: 1, plans: [{ id: "m", freq: "monthly", amount: 25000, start: ymP, accountId: "pb" }] },
  { id: "emi", name: "Car", kind: "emi", principal: 700000, rate: 9.1, tenure: 60, start: addM(ymP, -10), accountId: "pb", day: 10, updatedAt: 1 },
];
let n3 = 0; const Y = (x) => ({ id: `q${++n3}`, updatedAt: n3, ...x });
const synthTx2 = [
  Y({ type: "loan", loanId: "fam", act: "borrow", amount: 200000, date: `${addM(ymP, -6)}-01`, accountId: "pb" }),
  Y({ type: "loan", loanId: "fam-dust", act: "borrow", amount: 100000.3, date: `${addM(ymP, -2)}-01`, accountId: "pb" }),
  Y({ type: "loan", loanId: "fam", act: "repay", amount: 25000, date: `${ymP}-02`, accountId: "pb", link: `p:fam:m|${ymP}` }),
  Y({ type: "expense", amount: 1999, date: `${ymP}-02`, accountId: "pb", budgetId: "budget" }),
  // paid early: next month's and the month after's items already settled
  Y({ type: "expense", amount: 2499.5, date: `${ymP}-04`, accountId: "pb", link: `r:monthly|${addM(ymP, 1)}` }),
  Y({ type: "income", amount: 185000, date: `${ymP}-04`, accountId: "pb", link: `r:salary|${addM(ymP, 2)}` }),
  Y({ type: "transfer", amount: 500, date: `${ymP}-03`, accountId: "pb", toAccountId: "pc", budgetId: "budget" }),
  Y({ type: "expense", amount: 700, date: `${addM(ymP, -1)}-20`, accountId: "pb", budgetId: "budget" }),
  Y({ type: "expense", amount: 1234.5, date: `${addM(ymP, -1)}-20`, accountId: "pc" }),
  Y({ type: "expense", amount: 88.8, date: T, accountId: "pc" }),
  Y({ type: "expense", amount: 250, date: `${addM(ymP, -1)}-05`, accountId: "pc2" }),
];

const ymQ = ymOf(T);
const Pa = [
  { id: "rb", name: "Reserve bank", type: "bank", opening: 300000, reserve: true, updatedAt: 1 },
  { id: "mb", name: "HDFC", type: "bank", opening: 700000, updatedAt: 1 }, // its low point sits just above its minimum: a partly capped set-aside
];
const PL = [
  { id: "hl", name: "Home loan", lender: "SBI", kind: "emi", principal: 4000000, rate: 8.4, tenure: 240, start: addM(ymQ, -14), day: 5, accountId: "mb", updatedAt: 1 },
  { id: "hy", name: "Uncle loan", lender: "Uncle", kind: "hybrid", bank: { principal: 600000, rate: 9, tenure: 60, start: addM(ymQ, -10), emi: 12455, day: 7 }, plans: [], updatedAt: 1 },
  { id: "pl", name: "Personal loan", lender: "HDFC", kind: "emi", principal: 300000, rate: 12.5, tenure: 36, start: addM(ymQ, -8), updatedAt: 1 },
];
let n4 = 0; const Z = (x) => ({ id: `z${++n4}`, updatedAt: n4, ...x });
const PT = [
  Z({ id: "pt1", type: "expense", amount: 500000, date: `${addM(ymQ, -13)}-02`, accountId: "mb", funds: [{ loan: "hy", amt: 300000, part: "own" }, { loan: "hy", amt: 150000, part: "bank" }] }),
  Z({ id: "pt2", type: "income", amount: 2500, date: `${addM(ymQ, -12)}-11`, accountId: "mb" }),
  Z({ id: "pt3", type: "expense", amount: 80000, date: `${addM(ymQ, -11)}-04`, accountId: "mb", deleted: true }),
  Z({ id: "pt4", type: "expense", amount: 120000, date: `${addM(ymQ, -6)}-09`, accountId: "mb", fundLoan: "pl", fundAmt: 100000 }),
  Z({ type: "loan", loanId: "hy", act: "borrow", part: "own", amount: 400000, date: `${addM(ymQ, -13)}-01`, accountId: "mb" }),
  Z({ type: "loan", loanId: "hy", act: "repay", part: "own", amount: 50000.5, date: `${addM(ymQ, -3)}-01`, accountId: "mb" }),
  Z({ type: "loan", loanId: "hl", act: "prepay", amount: 200000, date: `${addM(ymQ, -2)}-15`, accountId: "mb" }),
  // before the bank statement's date: already inside the statement's figures
  Z({ type: "loan", loanId: "hl", act: "prepay", amount: 111111, date: `${addM(ymQ, -7)}-20`, accountId: "mb" }),
  Z({ type: "transfer", amount: 50000, date: `${addM(ymQ, -1)}-05`, accountId: "mb", toAccountId: "rb", pot: "prop:p2" }),
  Z({ type: "transfer", amount: 7000, date: `${ymQ}-02`, accountId: "rb", toAccountId: "mb", pot: "prop:p2" }),
];
const PI = [
  Z({ prop: "p1", cat: "token", amt: 100000, date: `${addM(ymQ, -15)}-20` }),
  // linked items carry the amount and date from when they were linked, as the planner saves them
  Z({ prop: "p1", cat: "agree", txnId: "pt1", amt: 500000, date: `${addM(ymQ, -13)}-02` }),
  Z({ prop: "p1", cat: "stamp", txnId: "pt2", amt: 2500, date: `${addM(ymQ, -12)}-11` }),
  Z({ prop: "p1", cat: "lawyer", txnId: "pt3", amt: 80000, date: `${addM(ymQ, -11)}-04` }),
  Z({ prop: "p1", cat: "bank", amt: 3600000, date: `${addM(ymQ, -14)}-01`, loanId: "hl" }),
  Z({ prop: "p1", cat: "lprepay", txnId: "pt4", amt: 120000, date: `${addM(ymQ, -6)}-09` }),
  Z({ prop: "p1", cat: "interior", amt: 350000, date: `${addM(ymQ, -4)}-10`, accountId: "mb" }),
  Z({ prop: "p1", cat: "cash", amt: 75000, date: `${addM(ymQ, -15)}-21` }),
  Z({ prop: "p1", cat: "pemi", amt: 18000.25, date: `${addM(ymQ, -14)}-28` }),
  Z({ prop: "p1", cat: "maint", amt: 4500, date: `${addM(ymQ, -1)}-03`, funds: [{ loan: "pl", amt: 9999 }] }),
  Z({ prop: "p1", cat: "mycat", amt: 1200, date: `${addM(ymQ, -1)}-03` }),
  // hybrid-loan money with no part given; a cost paid in full from the property's own loan via its funding rows
  Z({ prop: "p1", cat: "plc", amt: 60000, date: `${addM(ymQ, -9)}-06`, funds: [{ loan: "hy", amt: 60000 }] }),
  Z({ prop: "p1", cat: "inst", amt: 250000, date: `${addM(ymQ, -7)}-06`, funds: [{ loan: "hl", amt: 250000 }] }),
  Z({ prop: "p2", cat: "token", amt: 200000, date: `${addM(ymQ, -2)}-01`, loanId: "pl", loanAmt: 50000 }),
  Z({ prop: "p2", cat: "inst", amt: 900000, date: `${addM(ymQ, 2)}-01` }),
];
const PP = [
  { id: "propcats", rec: "cats", custom: [{ k: "mycat", g: "setup", name: "Curtains" }], hide: ["dg"], names: { token: "Booking amount" }, updatedAt: 1 },
  { id: "p1", name: "Flat", status: "possession", since: `${addM(ymQ, -14)}-01`, value: 5200000, cur: 6100000, curDate: `${addM(ymQ, -2)}-01`, nw: true, loanId: "hl",
    stmt: { asOf: `${addM(ymQ, -5)}-30`, through: addM(ymQ, -6), int: 210000.5, pemi: 18000.25, prin: 95000, out: 3700000 }, updatedAt: 1 },
  { id: "p2", name: "Plot", status: "booked", since: `${addM(ymQ, -2)}-01`, value: 2800000, nw: false, fund: { by: addM(ymQ, 8), ltv: 70, start: 25000 }, updatedAt: 1,
    plan: [
      { id: "a", name: "Agreement", amt: 312345, gst: 15617.25, when: `${addM(ymQ, 1)}-10`, who: "you", tds: true, paidOn: `${addM(ymQ, -1)}-12` },
      { id: "b", name: "Slab 1", amt: 500000, gst: 25000, when: `${addM(ymQ, 3)}-01`, who: "split", youAmt: 125000, bankAmt: 400000 },
      { id: "c", name: "Slab 2", amt: 500000, gst: 25000, when: addM(ymQ, 5), who: "bank" },
      { id: "d", name: "Registration", amt: 140000, gst: 0, when: "", who: "you", tds: false },
      { id: "e", name: "Paid", amt: 10000, gst: 0, when: `${ymQ}-01`, who: "you", done: true },
      { id: "f", name: "Bank only", amt: 400000, gst: 0, when: `${addM(ymQ, 4)}-15`, who: "bank", tds: true, paidOn: `${ymQ}-02`, tdsDone: true },
    ] },
  { id: "p3", name: "Land", status: "registered", since: `${addM(ymQ, 6)}-01`, value: 0, nw: true, updatedAt: 1 },
];
const RR = (id, x) => ({ id, name: id, updatedAt: 1, type: "expense", amount: 1000, start: ymQ, day: 10, accountId: "mb", ...x });
const PR = [
  RR("insurance", { freq: "yearly", amount: 42000, start: addM(ymQ, 3), day: 15 }),
  RR("car-ins", { freq: "yearly", amount: 18500.5, start: addM(ymQ, -11), day: 3 }),
  RR("school", { freq: "quarterly", amount: 60000, start: addM(ymQ, -1), day: 5 }),
  RR("paid-now", { freq: "halfyearly", amount: 9000, start: ymQ, day: 1 }),
  RR("rent", { freq: "monthly", amount: 45000, day: 1 }),
  RR("salary", { type: "income", freq: "monthly", amount: 210000, day: 28 }),
  RR("sip", { type: "investment", invType: "Mutual Fund", freq: "monthly", amount: 25000, day: 7, accountId: "mb" }),
  RR("groceries", { freq: "monthly", budget: true, amount: 15000 }),
];
PT.push(
  Z({ type: "transfer", amount: 30000, date: `${addM(ymQ, -2)}-05`, accountId: "mb", toAccountId: "rb", pot: "reserve" }),
  Z({ type: "transfer", amount: 12000, date: `${ymQ}-03`, accountId: "mb", toAccountId: "rb", pot: "reserve" }),
  Z({ type: "expense", amount: 18500.5, date: `${addM(ymQ, -1)}-03`, accountId: "rb", pot: "reserve" }),
  Z({ type: "expense", amount: 9000, date: `${ymQ}-01`, accountId: "mb", link: `r:paid-now|${ymQ}` }),
  Z({ type: "expense", amount: 6200, date: `${addM(ymQ, -3)}-14`, accountId: "mb", categoryId: anyCat }),
  Z({ type: "investment", amount: 25000, date: `${addM(ymQ, -1)}-07`, accountId: "mb", charges: 1.25, instrument: "Index fund" }),
  Z({ type: "income", amount: 210000, date: `${addM(ymQ, -1)}-28`, accountId: "mb" }),
);
// a high minimum on the main account: it can't spare the full set-aside this month, so the ask is capped
Pa[0].reserveStart = 20000; Pa[0].emTarget = 0; Pa[1].minBal = 70000;

const ymI = ymOf(T), dI = (k, dd) => `${addM(ymI, k)}-${String(dd).padStart(2, "0")}`;
const fyNowI = (() => { const m = +ymI.slice(5); const y = +ymI.slice(0, 4); return m >= 4 ? y : y - 1; })();
const H = (id, x) => ({ id, name: id, instrument: id, updatedAt: 1, ...x });
const epfRow = (k, wm, d, emp, er, eps, extra) => ({ k, wm, d, wage: 30000, epsw: 15000, emp, er, eps, ...extra });
const IH = [
  H("Axis Bluechip", { type: "Mutual Fund", openInvested: 100000, openUnits: 2000.5, price: 61.2345, priceDate: dI(0, 1), unitsAsOf: dI(-2, 1) }),
  H("Infosys", { type: "Stock", openInvested: 150000, openUnits: 100, price: 1834.55, priceDate: dI(-1, 28) }),
  H("Apple", { type: "US Stocks", ccy: "USD", openInvested: 210000, openUnits: 12.345, price: 187.42, fx: 83.4567, priceDate: dI(-1, 27) }),
  H("Nvidia", { type: "US Stocks", ccy: "USD", openInvested: 50000, openUnits: 3, price: 450.1, priceDate: dI(-1, 27) }),
  H("SGB", { type: "Gold", openInvested: 60000, openUnits: 10, price: 6900.25 }),
  H("FD", { type: "Fixed Deposit", value: 250000.75, valueDate: dI(-3, 10), openInvested: 200000, history: [{ date: dI(-12, 1), value: 210000 }] }),
  H("Old fund", { type: "Mutual Fund", openUnits: 5, price: 10, excludeNW: true }),
  H("NPS", { type: "NPS", npsMode: "units", unitsAsOf: dI(-2, 15), yearly: 50000,
    npsLines: [{ k: "E", units: 3456.789, price: 45.6789, priceDate: dI(-1, 20) }, { nm: "Scheme C - Tier I", units: 1200.1, price: 38.12, priceDate: dI(-1, 18) }, { nm: "Scheme G Tier I", units: 900, price: 29.5 }],
    nps: { alloc: { E: 75, C: 10, G: 15 }, retireAge: 60, dob: "1990-06-15", contrib: 300000, charges: 1234.5, stmtDate: dI(-2, 15) } }),
  H("PPF", { type: "PPF", rate: 7.1, yearly: 150000, ppf: { opened: `${fyNowI - 8}-05-10`, stmtDate: dI(-2, 25),
    rows: [{ k: "dep", d: `${fyNowI - 8}-05-10`, amt: 150000 }, { k: "int", d: `${fyNowI - 7}-03-31`, amt: 9876.5 }, { k: "dep", d: `${fyNowI - 2}-04-04`, amt: 150000 },
      { k: "wd", d: `${fyNowI - 1}-06-15`, amt: 40000 }, { k: "dep", d: dI(-3, 3), amt: 12500 }, { k: "dep", d: dI(-2, 7), amt: 12500 }],
    manual: [{ id: "m1", k: "dep", d: dI(-1, 4), amt: 12500 }, { id: "m2", k: "dep", d: dI(-4, 4), amt: 99 }] } }),
  H("EPF", { type: "EPF", epf: { rate: 8.25, raise: 5, retireAge: 58, dob: "1988-02-20",
    books: {
      OLD123: { est: "Old employer", fys: {
        [fyNowI - 3]: { ob: [100000, 80000, 30000], int: [8000, 6400, 0], close: [108000 + 3600, 86400 + 1100, 30000 + 1250], rows: [epfRow("cont", `${fyNowI - 3}-05`, `${fyNowI - 3}-06-15`, 3600, 1100, 1250)] },
        [fyNowI - 2]: { ob: [111600, 87500, 31250], int: [0, 0, 0], rows: [epfRow("dr", null, `${fyNowI - 2}-08-01`, 111600, 87500, 0)] } } },
      // Moved out with a small gap (within ₹10) and with a big gap (a withdrawal, not the transfer).
      OLD2: { est: "Second job", fys: { [fyNowI - 2]: { ob: [200, 100, 0], rows: [epfRow("dr", null, `${fyNowI - 2}-07-01`, 200, 100, 0)] } } },
      OLD3: { est: "Third job", fys: { [fyNowI - 2]: { ob: [40000, 10000, 0], rows: [epfRow("dr", null, `${fyNowI - 2}-07-02`, 40000, 10000, 0)] } } },
      NEW456: { est: "New employer", fys: {
        [fyNowI - 2]: { ob: [0, 0, 0], int: [9100, 7000, 0], rows: [epfRow("tin", null, `${fyNowI - 2}-09-01`, 111600, 87500, 0, { from: "OLD123" }), epfRow("tin", null, `${fyNowI - 2}-09-02`, 195, 97, 0, { from: "OLD2" }), epfRow("tin", null, `${fyNowI - 2}-09-03`, 30000, 5000, 0, { from: "OLD3" }), epfRow("cont", `${fyNowI - 2}-09`, `${fyNowI - 2}-10-15`, 3600, 1100, 1250)] },
        [fyNowI - 1]: { ob: [124300, 95600, 0], int: [10500, 8200, 0], rows: [epfRow("cont", `${fyNowI - 1}-04`, `${fyNowI - 1}-05-15`, 3800, 1150, 1250), epfRow("ipr", null, `${fyNowI - 1}-04-01`, 0, 0, 0)] },
        [fyNowI]: { ob: [138600, 104950, 0], rows: [epfRow("cont", `${addM(ymI, -3)}`, `${addM(ymI, -2)}-15`, 3800, 1150, 1250)] } } } },
    manual: [{ id: "x1", k: "cont", wm: addM(ymI, -2), d: `${addM(ymI, -1)}-15`, emp: 3800, er: 1150, eps: 1250, epsw: 15000 }, { id: "x2", k: "wd", d: dI(-1, 20), emp: 5000, er: 0, eps: 0 }, { id: "x3", k: "int", fy: fyNowI - 2, emp: 1, er: 1 }] } }),
  // Third year of PPF (loan window), a deposit on the 5th this year; EPF with no pension wage given.
  H("PPF young", { type: "PPF", rate: 7.1, ppf: { opened: `${fyNowI - 2}-06-01`, stmtDate: dI(-1, 28),
    rows: [{ k: "dep", d: `${fyNowI - 2}-06-01`, amt: 50000 }, { k: "dep", d: `${fyNowI - 1}-04-05`, amt: 50000 }, { k: "dep", d: dI(-1, 5), amt: 20000 }, { k: "dep", d: dI(-1, 6), amt: 1000 }] } }),
  H("EPF no wage", { type: "EPF", epf: { rate: 8.25, retireAge: 58, dob: "1975-01-10", books: { ABC9: { est: "Long job", fys: {
    [fyNowI - 1]: { ob: [900000, 700000, 400000], rows: [{ k: "cont", wm: `${fyNowI - 1}-04`, d: `${fyNowI - 1}-05-15`, wage: 0, epsw: 0, emp: 1800, er: 550, eps: 1250 }] } } } } } }),
  H("NPS Tier II", { type: "NPS", npsMode: "units", npsLines: [{ k: "E", units: 100, price: 40 }], nps: { dob: "1985-03-03" } }),
  H("EPF simple", { type: "EPF", value: 500000, rate: 8.1, epfEmp: 3600, epfEr: 1100, joined: addM(ymI, -30) }),
  H("PPF simple", { type: "PPF", value: 300000, rate: 7.1, yearly: 100000, opened: `${fyNowI - 9}-07-01` }),
];
let n5 = 0; const W = (x) => ({ id: `w${++n5}`, updatedAt: n5, accountId: "pb", ...x });
const IT = [
  W({ type: "investment", instrument: "Axis Bluechip", amount: 5000, units: 81.2, date: dI(-1, 7) }),
  W({ type: "investment", instrument: "Axis Bluechip", amount: 5000.25, charges: 0.25, date: dI(0, 7) }),
  W({ type: "investment", instrument: "Apple", amount: 16000, units: 1, date: dI(-1, 3) }),
  W({ type: "investment", instrument: "NPS", amount: 4166.67, date: dI(-1, 25) }),
  W({ type: "investment", instrument: "NPS", amount: 10000, date: dI(-3, 1) }),
  W({ type: "investment", instrument: "PPF", amount: 12500, date: dI(0, 3) }),
  W({ type: "investment", instrument: "FD", amount: 1000, date: dI(-13, 1) }),
  W({ type: "investment", instrument: "Infosys", amount: 9000, units: 5, date: dI(-2, 2), hist: true }),
  W({ type: "investment", instrument: "Unknown", amount: 700, date: dI(-2, 2), invType: "PPF" }),
];
const IR = [{ id: "nps2-sip", name: "NPS Tier II SIP", type: "investment", instrument: "NPS Tier II", invType: "NPS", amount: 9000, freq: "quarterly", start: addM(ymI, -9), day: 10, accountId: "pb", updatedAt: 1 }, { id: "nps-sip", name: "NPS SIP", type: "investment", instrument: "NPS", invType: "NPS", amount: 4166.67, freq: "monthly", start: addM(ymI, -6), day: 25, accountId: "pb", updatedAt: 1 }];

// the reserve's bank also earns interest daily, holds parked bill money and an emergency atom
Object.assign(Pa[0], { park: true, rate: 5, credit: "daily", intAuto: true, intFrom: dI(-1, 20), atoms: [{ id: "em", name: "Emergency" }, { id: "trip", name: "Trip" }],
  atomMoves: [{ id: "am1", date: dI(-1, 21), from: "", to: "em", amt: 60000 }, { id: "am2", date: dI(-1, 22), from: "em", to: "trip", amt: 5000 }, { id: "am3", date: dI(0, 1), from: "", to: "bb", amt: 4000 }] });
Object.assign(Pa[1], { rate: 3, credit: "quarterly", intAuto: true, intFrom: dI(-4, 1), main: true });
const more = [
  { id: "mv1", type: "transfer", date: dI(0, 1), amount: 21000, accountId: "mb", toAccountId: "rb", updatedAt: 1, parts: [{ pot: "reserve", amt: 9000 }, { park: ymI, keys: ["c:pc"], amt: 12000 }] },
  { id: "mv2", type: "transfer", date: dI(0, 2), amount: 3000, accountId: "rb", toAccountId: "mb", updatedAt: 1, parts: [{ back: "reserve", amt: 3000 }] },
  { id: "cs1", type: "expense", date: dI(-1, 9), amount: 4321, accountId: "pc", categoryId: anyCat, updatedAt: 1 },
  { id: "cs2", type: "expense", date: dI(-2, 9), amount: 18000, accountId: "pc", categoryId: "c-ins", pot: "reserve", updatedAt: 1 },
  { id: "rf1", type: "income", date: dI(-1, 25), amount: 640, accountId: "pc", updatedAt: 1 },
];
// on the edge: a PPF in its 7th year with money taken out this year, a flat registered and valued today with its loan's EMI and a part
// payment due today, a deposit on the statement's own day, months with no units yet, an EPF row with no date
IH.push(H("PPF seventh", { type: "PPF", rate: 7.1, ppf: { opened: `${fyNowI - 6}-04-01`, stmtDate: dI(-3, 10), rows: [{ k: "dep", d: `${fyNowI - 6}-04-01`, amt: 90000 }, { k: "dep", d: `${fyNowI - 4}-04-03`, amt: 60000 }, { k: "int", d: `${fyNowI - 1}-03-31`, amt: 12000 }, { k: "dep", d: dI(-12, 28), amt: 5000 }, { k: "wd", d: dI(-1, 12), amt: 7000 }, { k: "wd", d: dI(-2, 12), amt: 3000 }], manual: [{ id: "k1", k: "dep", d: dI(-3, 10), amt: 777 }, { id: "k2", k: "int", d: dI(-4, 1), amt: 55 }] } }),
  H("PPF simple 7", { type: "PPF", value: 210000, rate: 7.1, yearly: 0, opened: `${fyNowI - 6}-07-01` }), H("Fund edge", { type: "Mutual Fund", openUnits: 10, openInvested: 1000, price: 111.5, priceDate: T, unitsAsOf: dI(-1, 9) }));
IT.push(W({ type: "investment", instrument: "Fund edge", amount: 640, date: dI(-1, 9) }), W({ type: "investment", instrument: "Fund edge", amount: 350, date: dI(-1, 10) }), W({ type: "investment", instrument: "PPF seventh", amount: 4000, date: dI(-3, 10) }), W({ type: "investment", instrument: "PPF simple 7", amount: 20000, date: `${fyNowI - 1}-06-01` }), W({ type: "investment", instrument: "PPF simple 7", amount: 30000, date: `${fyNowI - 4}-06-01` }));
PL.push({ id: "h4", name: "Edge loan", lender: "Axis", kind: "emi", principal: 1000000, rate: 9, tenure: 100, start: addM(ymQ, -4), day: Math.min(28, Number(T.slice(8))), accountId: "mb", updatedAt: 1 });
PT.push(Z({ type: "loan", loanId: "h4", act: "prepay", amount: 20000, date: dI(-2, 20), accountId: "mb" }), Z({ type: "loan", loanId: "h4", act: "prepay", amount: 10000, date: dI(-2, 21), accountId: "mb" }));
PP.push({ id: "p4", name: "Edge flat", status: "registered", since: T, value: 1500000, cur: 1700000, curDate: T, nw: true, loanId: "h4", updatedAt: 1 },
  { id: "p5", name: "Edge plot", status: "booked", since: T, value: 900000, nw: true, updatedAt: 1 });
PI.push(Z({ prop: "p4", cat: "agree", amt: 1000000, date: dI(-4, 2), loanId: "h4" }), Z({ prop: "p4", cat: "stamp", amt: 90000, date: T, accountId: "mb" }), Z({ prop: "p5", cat: "token", amt: 50000, date: T }), Z({ prop: "p5", cat: "nosuch", amt: 10, date: T }));
const uniq = (l) => [...new Map(l.map((x) => [x.id, x])).values()];
return {
  accounts: uniq([...Pa, ...synthAcc2, ...synthAcc]), recurring: uniq([...PR, ...synthRec, ...IR]).map((r) => (["groceries", "monthly"].includes(r.id) ? { ...r, park: true } : r)), loans: uniq([...PL, ...synthLoans2, ...synthLoans]),
  txns: uniq([...PT, ...synthTx, ...synthTx2, ...synthTxns, ...IT, ...more]), props: PP, propItems: PI, holdings: IH,
  categories: [{ id: anyCat, name: "Food", kind: "expense" }, { id: "c-ins", name: "Insurance", kind: "expense" }, { id: "c-int", name: "Interest", kind: "income" }, { id: "c-sal", name: "Salary", kind: "income" }],
  settings: [{ id: "app", emMonths: 6, holidays: [`${ymP}-07`] }],
};
}
