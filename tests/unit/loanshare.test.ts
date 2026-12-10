// Shared loans (10 Dec 2026): what the other person sees, and the income their app records for each repayment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { incomeTxn, newPays, parseLink, repayCategory, shareState, snapKey, snapOf } from "../../app/modules/loanshare/data.ts";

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
  const fresh = newPays(s, ["r1"]);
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

test("links: their three parts are read from anything pasted, and nothing else is taken for one", () => {
  const sid = "A".repeat(22), inv = "B".repeat(24), key = "C".repeat(43);
  assert.deepEqual(parseLink(`see https://kp-akhila-vrutta.web.app/#/lnjoin/${sid}/${inv}/${key} thanks`), { sid, inv, key });
  assert.equal(parseLink("https://kp-akhila-vrutta.web.app/#/money"), null);
});

test("what the share list says", () => {
  const now = Date.parse("2026-12-10T10:00:00Z");
  assert.deepEqual(shareState({ viewers: { u: true } }, now), { t: "Can view", live: true });
  assert.deepEqual(shareState({ viewers: {}, inv: "x", exp: now + 2.5 * 86400e3 }, now), { t: "Link sent · 3 days left", live: true });
  assert.deepEqual(shareState({ viewers: {}, inv: "x", exp: now - 1 }, now), { t: "Link expired", live: false });
  assert.deepEqual(shareState(undefined, now), { t: "Stopped", live: false });
});
