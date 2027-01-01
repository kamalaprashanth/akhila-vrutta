// The main account's month end, after what other accounts still need from it (owner, 1 Jan 2027). Made-up figures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { mainFigures, mainMonth, moveNames } from "../../app/modules/money/calc/today.ts";

const acc = [{ id: "a", name: "Main", type: "bank", main: true, opening: 1000000 }, { id: "b", name: "Second", type: "bank", opening: 20000 }];
const bill = { id: "r", name: "EMI", type: "expense", amount: 300000, freq: "monthly", day: 20, start: "2027-01", end: "2027-01", accountId: "b" };
const D = (txns: object[], recurring: object[] = [bill], accounts: object[] = acc): MoneyData => new MoneyData({ accounts, txns, recurring, categories: [], holdings: [], loans: [] } as never, "2027-01-10");

test("the month ends after the move another account needs, and says where it goes", () => {
  const d = D([]), f = mainFigures(d)!, m = mainMonth(d, "2027-01")!;
  assert.equal(f.moveS, 280000); assert.equal(moveNames(f.moves), "Second");
  assert.equal(f.end, 720000); assert.equal(f.cb + f.inS - f.outS, f.end); assert.equal(m.left, f.end); assert.equal(m.in - m.out, m.left);
});
test("marking the move moved changes nothing at month end: it's never counted twice", () => {
  const d = D([{ id: "t", type: "transfer", date: "2027-01-10", amount: 280000, accountId: "a", toAccountId: "b" }]), f = mainFigures(d)!;
  assert.equal(f.moveS, 0); assert.equal(f.end, 720000);
});
test("nothing to move when the other account has enough, or the bill is next month's", () => {
  assert.equal(mainFigures(D([], [bill], [acc[0]!, { ...acc[1]!, opening: 300000 }]))!.end, 1000000);
  assert.equal(mainFigures(D([], [{ ...bill, start: "2027-02", end: "2027-02" }]))!.end, 1000000);
});
