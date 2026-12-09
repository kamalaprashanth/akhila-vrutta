// Parking bill money in the reserve's account (approved 7 Dec 2026): on the 1st, this month's card bills and the
// budgets marked "park" move in with the set-aside in one transfer; each bill is paid from there or brought back first;
// a budget not paid this month carries over or is kept as savings. The emergency fund never counts parked money.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { itemAcc, monthSetAside, parkComingBack, parkHeld, parkPlan, readiness, reserveBack, reserveState } from "../../app/modules/money/calc/reserve.ts";
import { potMoves } from "../../app/modules/money/calc/properties.ts";

const acc = (park = true) => [
  { id: "hdfc", name: "HDFC", type: "bank", main: true, opening: 30000000, openDate: "2026-01-01" },            // ₹3,00,000
  { id: "slice", name: "Slice", type: "bank", reserve: true, ...(park ? { park: true, rate: 6 } : {}), opening: 20000000, openDate: "2026-01-01" },   // ₹2,00,000
  { id: "sbi", name: "SBI", type: "card", stmtDay: 6, dueDay: 26, payFrom: "slice" },
  { id: "cred", name: "CRED", type: "card", stmtDay: 22, dueDay: 12 },                                            // paid from HDFC (main)
];
const swipe = (id: string, card: string, date: string, rs: number) => ({ id, type: "expense", accountId: card, date, amount: rs * 100 });
// SBI: statement 6 Dec, due 26 Dec → ₹25,000; CRED: statement 22 Nov, due 12 Dec → ₹10,000
const swipes = [swipe("s1", "sbi", "2026-11-20", 25000), swipe("c1", "cred", "2026-11-10", 10000)];
const loan = { id: "lr", name: "Loan Repayment", type: "expense", budget: true, park: true, amount: 10000000, freq: "monthly", start: "2026-01", day: 31, accountId: "slice" };
const D = (txns: object[] = [], recurring: object[] = [loan], today = "2026-12-01", park = true) =>
  new MoneyData({ accounts: acc(park), txns: [...swipes, ...txns], recurring, categories: [] } as never, today);

test("off unless the reserve's account opts in: nothing parked, the set-aside as before", () => {
  const d = D([], [loan], "2026-12-01", false);
  assert.equal(parkPlan(d), null);
  assert.equal(parkHeld(d), 0);
});

test("the 1st: card bills due this month and the parked budget, in one move with the set-aside", () => {
  const d = D(), p = parkPlan(d)!;
  assert.deepEqual(p.cards.map((c) => [c.name, c.amt / 100, c.acc]).sort(), [["CRED bill", 10000, "hdfc"], ["SBI bill", 25000, "slice"]]);
  assert.deepEqual(p.budgets.map((b) => [b.name, b.amt / 100, b.due]), [["Loan Repayment", 100000, "2026-12-31"]]);
  assert.equal(p.bills, 13500000);
  assert.ok(p.earns > 0, "shows roughly what it earns at 6%");
  const m = monthSetAside(d)!;
  assert.equal(m.bills, 13500000);
  assert.equal(m.total, m.reserve + 13500000);
});

const parkMove = (amt: number, date = "2026-12-01") => ({ id: "pk" + date, type: "transfer", date, accountId: "hdfc", toAccountId: "slice", amount: amt * 100, parts: [{ park: "bills", amt: amt * 100 }] });

test("parked: once a month; held money isn't the emergency fund", () => {
  const d = D([parkMove(135000)]);
  assert.equal(parkPlan(d), null, "done for December (an older park without a list covered the card bills, here all of it was there)");
  assert.equal(potMoves(d).filter((m) => m.park).length, 1);
  assert.equal(parkHeld(d), 13500000);
  const st = reserveState(d);
  assert.equal(st.parked, 13500000);
  assert.equal(st.emergency, st.bal - st.held - 13500000);
});

test("bills paid from it and money brought back come off what's parked", () => {
  const paySbi = { id: "p1", type: "transfer", date: "2026-12-22", accountId: "slice", toAccountId: "sbi", amount: 2500000 };
  const back = { id: "b1", type: "transfer", date: "2026-12-08", accountId: "slice", toAccountId: "hdfc", amount: 1000000, back: "park" };
  const repay = { id: "r1", type: "expense", date: "2026-12-31", accountId: "slice", amount: 10000000, budgetId: "lr" };
  assert.equal(parkHeld(D([parkMove(135000), paySbi, back])), 10000000);
  assert.equal(parkHeld(D([parkMove(135000), paySbi, back, repay])), 0);
});

test("a big bill paid from the reserve doesn't touch the parked money", () => {
  const big = { id: "x", type: "expense", date: "2026-12-05", accountId: "slice", amount: 500000, pot: "reserve" };
  assert.equal(parkHeld(D([parkMove(135000), big])), 13500000);
});

test("not this month: carried, next month's 1st parks only what's missing; kept as savings, it's emergency money", () => {
  const skip = { ...loan, ov: { "2026-12": 0 } };
  const paid = [parkMove(135000), { id: "p1", type: "transfer", date: "2026-12-22", accountId: "slice", toAccountId: "sbi", amount: 2500000 },
    { id: "b1", type: "transfer", date: "2026-12-08", accountId: "slice", toAccountId: "hdfc", amount: 1000000, back: "park" }];
  const jan = new MoneyData({ accounts: acc(), txns: [...swipes, ...paid], recurring: [skip], categories: [] } as never, "2027-01-01");
  const p = parkPlan(jan)!;
  assert.equal(p.carry, 10000000);
  assert.equal(p.bills, Math.max(0, [...p.cards, ...p.budgets].reduce((x, c) => x + c.amt, 0) - 10000000));
  const kept = new MoneyData({ accounts: acc().map((a) => (a.id === "slice" ? { ...a, parkKept: { "2026-12": 10000000 } } : a)), txns: [...swipes, ...paid], recurring: [skip], categories: [] } as never, "2026-12-31");
  assert.equal(parkHeld(kept), 0);
  assert.equal(reserveState(kept).parked, 0);
});

test("one bill paid from another account this time; a card paid from the reserve's account needs no move back", () => {
  const d = D([], [loan], "2026-12-01");
  const sbiItem = { src: "c", id: "sbi", key: "c:sbi|2026-12-06" } as never;
  assert.equal(itemAcc(d, sbiItem), "slice");
  const once = new MoneyData({ accounts: acc().map((a) => (a.id === "sbi" ? { ...a, pfx: { "2026-12-06": "hdfc" } } : a)), txns: swipes, recurring: [loan], categories: [] } as never, "2026-12-01");
  assert.equal(itemAcc(once, sbiItem), "hdfc");
  // a big bill paid by the SBI card from the reserve: SBI is paid from Slice, so nothing goes back to HDFC
  const big = { id: "x", type: "expense", date: "2026-11-20", accountId: "sbi", amount: 300000, pot: "reserve" };
  assert.equal(reserveBack(D([big]), "2026-12-31").length, 0);
});

test("readiness can bring parked money back to the main account when it runs short", () => {
  // HDFC left with ₹5,000 after parking ₹1,35,000 + more out; the CRED bill (₹10,000, from HDFC) on 12 Dec
  const drain = { id: "dr", type: "transfer", date: "2026-12-01", accountId: "hdfc", toAccountId: "slice", amount: 16000000 };
  const d = D([parkMove(135000), drain], [loan], "2026-12-01");
  const s = readiness(d, 30).find((x) => x.acc.id === "hdfc");
  assert.ok(s, "HDFC is short for the CRED bill");
  assert.equal(s!.from?.id, "slice", "the parked money is offered");
});

const parkKeys = (amt: number, keys: string[], date = "2026-12-01") => ({ id: "pk" + keys.join(), type: "transfer", date, accountId: "hdfc", toAccountId: "slice", amount: amt * 100, parts: [{ park: "bills", amt: amt * 100, keys }] });

test("8 Dec: what wasn't parked (unticked, or marked later) shows as Park ₹X more", () => {
  const d0 = D(), keys = parkPlan(d0)!.cards.map((c) => c.key);
  // only the card bills were parked; the loan was left out
  const d = D([parkKeys(35000, keys, "2026-12-02")], [loan], "2026-12-08");
  const p = parkPlan(d)!;
  assert.deepEqual(p.budgets.map((b) => b.name), ["Loan Repayment"]);
  assert.equal(p.cards.length, 0);
  assert.equal(p.bills, 10000000);
  assert.deepEqual(p.more, { on: "2026-12-02", amt: 3500000 });
  // "Not this month" hides it
  const skip = new MoneyData({ accounts: acc().map((a) => (a.id === "slice" ? { ...a, parkSkip: "2026-12" } : a)), txns: [...swipes, parkKeys(35000, keys, "2026-12-02")], recurring: [loan], categories: [] } as never, "2026-12-08");
  assert.equal(parkPlan(skip), null);
  // an older park without a list counts as the card bills
  const old = D([parkMove(35000, "2026-12-02")], [loan], "2026-12-08");
  assert.equal(parkPlan(old)!.bills, 10000000);
});

test("8 Dec: the main account's month-end gets back what's parked for the bills it pays", () => {
  const d0 = D(), keys = parkPlan(d0)!.cards.map((c) => c.key);
  const d = D([parkKeys(35000, keys)], [loan], "2026-12-08");
  // CRED (₹10,000) is paid from HDFC: its parked money comes back; SBI is paid from Slice
  assert.equal(parkComingBack(d), 1000000);
  // brought back already: only what's still parked comes back
  const back = { id: "b1", type: "transfer", date: "2026-12-09", accountId: "slice", toAccountId: "hdfc", amount: 1000000, back: "park" };
  const pay = { id: "p1", type: "transfer", date: "2026-12-10", accountId: "hdfc", toAccountId: "cred", amount: 1000000 };
  assert.equal(parkComingBack(D([parkKeys(35000, keys), back, pay], [loan], "2026-12-10")), 0);
});

test("8 Dec: a park edited to include a budget paid from the main account still comes back for it", () => {
  const hloan = { ...loan, accountId: "hdfc" };
  // ₹35,000 card bills + ₹1,00,000 loan parked in one entry with no list of bills (edited by hand)
  const d = D([parkMove(135000, "2026-12-08")], [hloan], "2026-12-08");
  // SBI (₹25,000) is paid from Slice; CRED (₹10,000) and the loan (₹1,00,000) from HDFC: both come back
  assert.equal(parkComingBack(d), 11000000);
  assert.equal(parkPlan(d), null, "nothing left to park");
});

test("9 Dec: parked money isn't offered to another account (ICICI's EMI); HDFC is asked instead", () => {
  const icici = { id: "icici", name: "ICICI", type: "bank", opening: 100000, openDate: "2026-01-01" };   // ₹1,000
  const emi = { id: "emi", name: "Lakeview EMI", type: "expense", amount: 845000, freq: "monthly", start: "2026-01", day: 10, accountId: "icici" };
  const d = new MoneyData({ accounts: [...acc(), icici], txns: [...swipes, parkMove(135000)], recurring: [loan, emi], categories: [] } as never, "2026-12-01");
  const s = readiness(d, 30).find((x) => x.acc.id === "icici");
  assert.ok(s, "ICICI is short for the EMI");
  assert.equal(s!.from?.id, "hdfc", "the main account, not the parked money");
});
