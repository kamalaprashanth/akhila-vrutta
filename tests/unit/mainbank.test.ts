// A month by the main account only (owner, 1 Jan 2027). Made-up figures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { bankExpenses, bankFigures, bankShares, cardCashback, endOn, plannedHere } from "../../app/modules/money/calc/mainbank.ts";
import { mainFigures } from "../../app/modules/money/calc/today.ts";

const accounts = [{ id: "a", name: "Main", type: "bank", main: true, opening: 100000 }, { id: "b", name: "Loans", type: "bank", opening: 20000 }, { id: "s", name: "Savings", type: "bank", opening: 500000 }];
const categories = [{ id: "e", name: "EMI", kind: "expense" }, { id: "f", name: "Food", kind: "expense" }, { id: "i", name: "Salary", kind: "income" }];
const recurring = [{ id: "r", name: "EMI", type: "expense", amount: 300000, freq: "monthly", day: 20, start: "2027-01", accountId: "b", categoryId: "e" }, { id: "p", name: "Pay", type: "income", amount: 1000000, freq: "monthly", day: 1, start: "2027-02", accountId: "a", categoryId: "i" }, { id: "q", name: "Savings interest", type: "income", amount: 5000, freq: "monthly", day: 28, start: "2027-01", accountId: "s", categoryId: "i" }];
const pay = { id: "t1", type: "income", date: "2027-01-01", amount: 1000000, accountId: "a", categoryId: "i" }, food = { id: "t2", type: "expense", date: "2027-01-05", amount: 200000, accountId: "a", categoryId: "f" }, own = { id: "t3", type: "expense", date: "2027-01-06", amount: 70000, accountId: "s", categoryId: "f" };
const D = (txns: object[] = [pay, food, own]): MoneyData => new MoneyData({ accounts, categories, txns, recurring, holdings: [], loans: [] } as never, "2027-01-10");

test("only the main account's money counts, and the end is the one Overview shows", () => {
  const d = D(), f = bankFigures(d, "2027-01");
  assert.equal(f.name, "Main"); assert.equal(f.income, 1000000);          // the savings interest isn't here
  assert.equal(f.byCat.get("e"), 280000); assert.equal(f.byCat.get("f"), 200000);   // the EMI as far as the main account pays for it; food paid from savings isn't here
  assert.equal(f.left, mainFigures(d)!.end); assert.equal(f.income - f.expense - f.investment - f.setAside - f.other, f.left);
  assert.equal(bankExpenses(d, "2027-01").reduce((s, [, g]) => s + g.total, 0), f.expense);
});
test("sending the money changes nothing", () => {
  const a = bankFigures(D(), "2027-01"), b = bankFigures(D([pay, food, own, { id: "t4", type: "transfer", date: "2027-01-10", amount: 280000, accountId: "a", toAccountId: "b" }]), "2027-01");
  assert.equal(b.left, a.left); assert.equal(b.expense, a.expense);
});
test("a coming month starts with what was left before it", () => {
  const d = D(), jan = bankFigures(d, "2027-01"), feb = bankFigures(d, "2027-02"), mar = bankFigures(d, "2027-03");
  assert.equal(feb.start, jan.left); assert.equal(feb.left, jan.left! + 1000000 - 300000); assert.equal(mar.left, feb.left! + 700000);
});
test("where it went adds up, and a loan received isn't spending", () => {
  const d = new MoneyData({ accounts, categories, recurring: [], holdings: [], loans: [], txns: [pay, food, { id: "t5", type: "transfer", date: "2027-01-03", amount: 400000, accountId: "s", toAccountId: "a" }] } as never, "2027-01-10"), f = bankFigures(d, "2027-01");
  assert.equal(f.other, -500000); assert.equal(f.left, 1300000); assert.equal(bankShares(d, "2027-01").total, 200000);   // 4,000 moved in, and the 1,000 it opened with
});
test("the month's end has one name", () => { assert.equal(endOn("Main", "2027-02"), "Left in Main on 28 February"); assert.equal(endOn("Main", "2027-01", true), "Short in Main on 31 January"); });
test("another account's planned income isn't in the main account's month, its bills are", () => { const d = D(), f = plannedHere(d, "2027-01"); assert.ok(!f({ type: "income", accountId: "s" })); assert.ok(f({ type: "income", accountId: "a" })); assert.ok(f({ type: "expense", accountId: "b" })); });
test("cashback on a card is named that; a refund to the bank isn't", () => {
  const cats = [...categories, { id: "g", name: "Gifts", kind: "expense" }, { id: "k", name: "Cashback", kind: "expense", parentId: "g" }], card = { id: "c", name: "Card", type: "card", opening: 0, stmtDay: 6, dueDay: 26 };
  const at = (accountId: string, categoryId: string): MoneyData => new MoneyData({ accounts: [...accounts, card], categories: cats, recurring: [], holdings: [], loans: [], txns: [pay, food, { id: "t7", type: "expense", date: "2027-01-04", amount: -11790, accountId, categoryId }] } as never, "2027-01-10");
  const d = at("c", "k"); assert.ok(cardCashback(d, ["2027-01"])); assert.deepEqual(bankShares(d, "2027-01").rows.at(-1), ["__back", -11790]); assert.equal(bankShares(d, "2027-01").total, 200000 - 11790);
  assert.ok(!cardCashback(at("a", "k"), ["2027-01"])); assert.ok(!cardCashback(at("c", "g"), ["2027-01"])); assert.ok(!cardCashback(D(), ["2027-01"]));
});
