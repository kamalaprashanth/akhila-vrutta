// Only real payments pay off a card statement (owner, 22 Dec 2026). SBI Cashback: ₹18,500 billed on 6 Dec, the annual
// fee (on that bill) refunded on 15 Dec — Payable stays ₹18,500; the refund lowers what's owed and the next statement.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { cardInfo, type Account } from "../../app/modules/money/calc/accounts.ts";
import { planned } from "../../app/modules/money/calc/plan.ts";

const accounts = [
  { id: "hdfc", name: "HDFC", type: "bank", main: true, opening: 0, openDate: "2026-01-01" },
  { id: "sbi", name: "SBI Cashback", type: "card", stmtDay: 6, dueDay: 26, payFrom: "hdfc", opening: 0, openDate: "2026-01-01" },
];
const base = [
  { id: "s1", type: "expense", accountId: "sbi", date: "2026-11-20", amount: 1730000 },
  { id: "fee", type: "expense", accountId: "sbi", date: "2026-11-30", amount: 120000 },
  { id: "ref", type: "expense", accountId: "sbi", date: "2026-12-15", amount: -120000 },
  { id: "s2", type: "expense", accountId: "sbi", date: "2026-12-18", amount: 500000 },
];
const D = (txns: object[]) => new MoneyData({ accounts, recurring: [], txns, categories: [], payers: [] } as never, "2026-12-22");
const sbi = (d: MoneyData) => d.live<Account>("accounts").find((a) => a.id === "sbi")!;

test("a refund after the statement doesn't reduce Payable; it lowers what's owed", () => {
  const d = D(base), c = cardInfo(d, sbi(d))!;
  assert.equal(c.billed, 1850000);
  assert.equal(c.paid, 0);
  assert.equal(c.refunds, 120000);
  assert.equal(c.dueLeft, 1850000);
  assert.equal(c.owed, 1850000 - 120000 + 500000);
  assert.equal(c.unbilled, 500000 - 120000);
  const bill = planned(d, "2026-12").find((r) => r.key === "c:sbi|2026-12-06")!;
  assert.equal(bill.amount, 1850000);
});
test("a real payment (a transfer in) still pays it", () => {
  const d = D([...base, { id: "p1", type: "transfer", accountId: "hdfc", toAccountId: "sbi", date: "2026-12-20", amount: 1000000 }]), c = cardInfo(d, sbi(d))!;
  assert.equal(c.paid, 1000000);
  assert.equal(c.dueLeft, 850000);
});
test("cashback recorded as income is a refund, not a payment", () => {
  const d = D([...base.slice(0, 2), { id: "cb", type: "income", accountId: "sbi", date: "2026-12-10", amount: 20000 }]), c = cardInfo(d, sbi(d))!;
  assert.equal(c.paid, 0);
  assert.equal(c.refunds, 20000);
  assert.equal(c.dueLeft, 1850000);
});
