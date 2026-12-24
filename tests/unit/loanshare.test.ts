// Shared loans (10 Dec 2026): what the other person sees, and the income their app records for each repayment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { changedPays, incomeTxn, goodPay, newPays, repayCategory, shareState, owedOn, snapKey, snapOf } from "../../app/modules/loanshare/data.ts";

const data = (): MoneyData => new MoneyData({
  loans: [{ id: "L1", name: "Amma's loan", kind: "family", lender: "Amma" }],
  txns: [
    { id: "b1", type: "loan", loanId: "L1", act: "borrow", amount: 50000000, date: "2026-01-05" },
    { id: "r1", type: "loan", loanId: "L1", act: "repay", amount: 2500000, date: "2026-10-10" },
    { id: "r2", type: "loan", loanId: "L1", act: "repay", amount: 2500000, date: "2026-11-10" },
  ],
  categories: [{ id: "c1", name: "Salary", kind: "income" }, { id: "c2", name: "Other income", kind: "income" }],
}, "2026-12-10");

test("the shared figures: what's owed to them, borrowed, repaid, and each repayment, newest first", () => {
  const s = snapOf(data(), "L1", "KP")!;
  assert.equal(s.who, "KP");
  assert.equal(s.name, "Amma's loan");
  assert.equal(s.borrowed, 50000000);
  assert.equal(s.repaid, 5000000);
  assert.equal(s.owed, 45000000);
  assert.deepEqual(s.pays.map((p) => p.id), ["r2", "r1"]);
  assert.equal(snapOf(data(), "nope", "KP"), null);
});

test("only repayments not yet recorded become income, into the chosen account, marked so they're never added twice", () => {
  const s = snapOf(data(), "L1", "KP")!;
  const fresh = newPays(s, ["r1"], "2026-12-23");
  assert.deepEqual(fresh.map((p) => p.id), ["r2"]);
  const t = incomeTxn(s, "S1", fresh[0]!, "acc1", repayCategory(data()), "t1", 5);
  assert.equal(t.type, "income");
  assert.equal(t.amount, 2500000);
  assert.equal(t.accountId, "acc1");
  assert.equal(t.categoryId, "c2");   // no loan category: Other income
  assert.equal(t.lnShare, "S1:r2");
  assert.equal(t.date, "2026-11-10");
});

test("a new snapshot is sent only when something but the date changed", () => {
  const a = snapOf(data(), "L1", "KP")!, b = { ...a, asOf: "2026-12-11" };
  assert.equal(snapKey(a), snapKey(b));
});

test("what the share list says", () => {
  assert.deepEqual(shareState({ viewers: { u: true } }, false), { t: "Can view", live: true });
  assert.deepEqual(shareState({ viewers: {}, invited: "u" }, true), { t: "Waiting for them to accept", live: true });
  assert.deepEqual(shareState({ viewers: {}, invited: "u" }, false), { t: "Declined", live: false });
  assert.deepEqual(shareState(undefined, false), { t: "Stopped", live: false });
});

test("only payments are shared (11 Dec 2026): date, amount and the purpose given for them; no bank part, plans or notes", () => {
  const d = new MoneyData({
    loans: [{ id: "L2", name: "TPL", kind: "hybrid", lender: "M" }],
    txns: [
      { id: "b1", type: "loan", loanId: "L2", act: "borrow", amount: 10000000, date: "2026-01-05", part: "own" },
      { id: "p1", type: "loan", loanId: "L2", act: "prepay", amount: 500000, date: "2026-02-05", part: "bank" },
      { id: "r1", type: "loan", loanId: "L2", act: "repay", amount: 200000, date: "2026-03-10", note: "my private note", sharePurpose: "March rent" },
    ],
  }, "2026-12-10");
  const s = snapOf(d, "L2", "KP")!;
  assert.deepEqual(s.pays, [{ id: "r1", date: "2026-03-10", amount: 200000, purpose: "March rent" }]);
  assert.equal("bank" in s, false);
  assert.equal("next" in s, false);
  assert.equal(JSON.stringify(s).includes("my private note"), false);
  const t = incomeTxn(s, "S1", s.pays[0]!, "acc1", undefined, "t1", 5);
  assert.equal(t.note, "March rent · KP");
});

test("what they also see (19 Dec 2026): the money they gave, the plan month by month, and what was missed", () => {
  const d = new MoneyData({
    loans: [{ id: "L1", name: "Amma's loan", kind: "family", lender: "Amma", plans: [{ id: "p", amount: 2500000, freq: "monthly", start: "2026-09" }] }],
    txns: [
      { id: "b1", type: "loan", loanId: "L1", act: "borrow", amount: 30000000, date: "2026-01-05", sharePurpose: "Down payment" },
      { id: "b2", type: "loan", loanId: "L1", act: "borrow", amount: 20000000, date: "2026-06-02" },
      { id: "r1", type: "loan", loanId: "L1", act: "repay", amount: 2500000, date: "2026-09-04", link: "p:L1:p|2026-09" },
      { id: "r2", type: "loan", loanId: "L1", act: "repay", amount: 2500000, date: "2026-11-10" },   // added straight to the loan
    ],
  }, "2026-12-10");
  const s = snapOf(d, "L1", "KP")!;
  assert.deepEqual(s.given?.map((g) => [g.date, g.amount, g.purpose ?? ""]), [["2026-01-05", 30000000, "Down payment"], ["2026-06-02", 20000000, ""]]);
  assert.deepEqual(s.plan?.slice(0, 5).map((r) => [r.ym, r.st, r.on ?? ""]), [["2026-09", "paid", "2026-09-04"], ["2026-10", "missed", ""], ["2026-11", "paid", "2026-11-10"], ["2026-12", "due", ""], ["2027-01", "later", ""]]);
  assert.deepEqual(s.missed?.map((m) => [m.ym, m.kind, m.amount]), [["2026-10", "plan", 2500000]]);
  // a bank-only loan carries none of these
  const e = snapOf(new MoneyData({ loans: [{ id: "E", name: "Car", kind: "emi", principal: 100000000, rate: 9, tenure: 60, start: "2026-01" }] }, "2026-12-10"), "E", "KP")!;
  assert.equal(e.given, undefined); assert.equal(e.plan, undefined); assert.equal(e.missed, undefined);
});

test("a loan taken on their behalf (21 Dec 2026): the bank loan in their name, its EMIs, and the breakdown", () => {
  const d = new MoneyData({
    loans: [{ id: "M", name: "TPL", kind: "hybrid", lender: "Mona", bank: { principal: 60000000, rate: 10, tenure: 72, start: "2026-10", emi: 1120000, day: 10, lender: "HDFC" } }],
    txns: [
      { id: "g1", type: "loan", loanId: "M", act: "borrow", part: "own", amount: 8000000, date: "2026-11-06" },
      { id: "g0", type: "loan", loanId: "M", act: "borrow", part: "bank", amount: 60000000, date: "2026-11-06" },
      { id: "m1", type: "loan", loanId: "M", act: "missed", part: "bank", amount: 1120000, ym: "2026-11", date: "2026-11-10" },
      { id: "m2", type: "loan", loanId: "M", act: "missed", part: "bank", amount: 1120000, ym: "2026-12", date: "2026-12-10" },
      { id: "c1", type: "loan", loanId: "M", act: "catchup", amount: 1120000, covers: ["m1"], date: "2026-12-15" },
    ],
  }, "2026-12-21");
  const s = snapOf(d, "M", "KP")!;
  assert.equal(s.bankLoan?.lender, "HDFC"); assert.equal(s.bankLoan?.rate, 10); assert.equal(s.bankLoan?.emi, 1120000); assert.equal(s.bankLoan?.day, 10);
  assert.ok(s.bankLoan!.left > 50000000 && s.bankLoan!.left < 60000000 && s.bankLoan!.left % 100 === 0);
  assert.deepEqual(s.emis?.map((e) => [e.ym, e.st, e.on ?? ""]), [["2027-01", "due", ""], ["2026-12", "lender", ""], ["2026-11", "repaid", "2026-12-15"]]);
  assert.equal(s.missed, undefined, "no 'Missed' for the lender paying the EMI: that's the arrangement");
  assert.equal(s.owed, 8000000 + 1120000, "what they gave, plus the EMI they paid not yet repaid");
});

test("what someone else's app sends is checked: only real repayments become income", () => {
  const ok = { id: "a1", date: "2026-12-20", amount: 5000 }, t = "2026-12-23";
  const bad = [{ ...ok, amount: -90000000 }, { ...ok, amount: 1e15 }, { ...ok, amount: "5000" }, { ...ok, amount: 0 }, { ...ok, amount: NaN }, { ...ok, date: "2027-03-01" }, { ...ok, date: "<img src=x>" }, { ...ok, date: undefined }, { ...ok, id: "a b\"><i>" }, { ...ok, purpose: { x: 1 } }, null, "x"];
  assert.equal(goodPay(ok, t), true);
  for (const p of bad) assert.equal(goodPay(p, t), false, JSON.stringify(p));
  assert.deepEqual(newPays({ pays: [...bad, ok] } as never, [], t), [ok]);
  assert.deepEqual(newPays({} as never, [], t), []);
});

test("the list and the loan's page show one figure (24 Dec 2026): the bank loan taken in their name is part of it", () => {
  const books = (loan: Record<string, unknown>, txns: Record<string, unknown>[] = []) => snapOf(new MoneyData({ loans: [{ id: "M", name: "TPL", ...loan }], txns: txns as never }, "2026-12-21"), "M", "KP")!;
  const borrow = { id: "g1", type: "loan", loanId: "M", act: "borrow", part: "own", amount: 8000000, date: "2026-11-06" };
  const hyb = books({ kind: "hybrid", bank: { principal: 60000000, rate: 10, tenure: 72, start: "2026-10", emi: 1120000, day: 10, lender: "HDFC" } }, [borrow]);
  const bankOnly = books({ kind: "hybrid", bank: { principal: 60000000, rate: 10, tenure: 72, start: "2026-10", emi: 1120000, day: 10, lender: "HDFC" } });
  const family = books({ kind: "family" }, [{ ...borrow, part: undefined }]);
  const bank = books({ kind: "emi", principal: 60000000, rate: 10, tenure: 72, start: "2026-10", emi: 1120000 });
  assert.deepEqual(owedOn(hyb), { amount: hyb.bankLoan!.left + 8000000, mine: true });
  assert.ok(owedOn(hyb).amount > 60000000, "not just the money they gave");
  assert.deepEqual(owedOn(bankOnly), { amount: bankOnly.bankLoan!.left, mine: true });
  assert.deepEqual(owedOn(family), { amount: 8000000, mine: true });
  assert.deepEqual(owedOn(bank), { amount: bank.out, mine: false });
  for (const s of [hyb, bankOnly, family, bank]) assert.ok(Math.abs(owedOn(s).amount - s.out) <= 100, "the same as the borrower's own total");
});

test("a repayment they changed or removed later is asked about, once, and never changed by itself (24 Dec 2026)", () => {
  const s = snapOf(data(), "L1", "KP")!, mine = s.pays.map((p, i) => incomeTxn(s, "S1", p, "acc1", undefined, `t${i}`, 5));
  const ask = (x: typeof s, kept = {}) => changedPays(x, "S1", mine as never, kept, "2026-12-10").map((c) => [c.pid, c.now?.amount ?? null, c.mark]);
  assert.deepEqual(ask(s), []);
  const less = { ...s, pays: s.pays.map((p) => (p.id === "r1" ? { ...p, amount: 2000000 } : p)) }, gone = { ...s, pays: s.pays.filter((p) => p.id !== "r1") };
  assert.deepEqual(ask(less), [["r1", 2000000, "2026-10-10|2000000"]]);
  assert.deepEqual(ask(less, { r1: "2026-10-10|2000000" }), [], "kept: not asked again");
  assert.deepEqual(ask(gone, { r1: "2026-10-10|2000000" }), [["r1", null, "gone"]], "changed again: asked again");
  assert.deepEqual(ask({ ...s, pays: s.pays.map((p) => ({ ...p, amount: -5 })) }), [], "a figure that can't be right is never offered");
  assert.deepEqual(changedPays(less, "S2", mine as never, {}, "2026-12-10"), [], "another share's entries aren't touched");
});
