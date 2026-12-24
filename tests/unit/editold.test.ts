// Changing, moving or deleting an older record (24 Dec 2026): every figure must end up exactly where it would be had
// the record been right from the start, and nothing else may move.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { balances, billLeft, cardInfo, monthActuals } from "../../app/modules/money/calc/accounts.ts";
import { carriesToRefresh, forecast, monthEndBalance } from "../../app/modules/money/calc/forecast.ts";
import { interestToMake } from "../../app/modules/money/calc/interest.ts";
import { bankOut, loanSum, schedule } from "../../app/modules/money/calc/loans.ts";
import { paidMap } from "../../app/modules/money/calc/plan.ts";
import { payTue, reserveHeld, reserveState } from "../../app/modules/money/calc/reserve.ts";
import { autoEntries } from "../../app/modules/money/ui/auto.ts";

type R = Record<string, any>;
const today = "2026-12-24";
const accounts: R[] = [{ id: "h", name: "HDFC", type: "bank", main: true, opening: 50000000 }, { id: "s", name: "Slice", type: "bank", opening: 10000000, reserve: true }, { id: "c", name: "Card", type: "card", opening: 0, stmtDay: 20, dueDay: 8 }];
const D = (txns: R[], more: R = {}): MoneyData => new MoneyData({ accounts, txns, ...more } as never, today);
const base: R[] = [
  { id: "sal", type: "income", date: "2026-09-01", amount: 20000000, accountId: "h" },
  { id: "food", type: "expense", date: "2026-09-10", amount: 300000, accountId: "h" },
  { id: "mv", type: "transfer", date: "2026-09-12", amount: 1000000, accountId: "h", toAccountId: "s" },
  { id: "shop", type: "expense", date: "2026-12-10", amount: 450000, accountId: "c" },
];
const edit = (id: string, to: R): R[] => base.map((t) => (t.id === id ? { ...t, ...to } : t));
const bal = (d: MoneyData): Record<string, number> => Object.fromEntries(["h", "s", "c"].map((k) => [k, balances(d).get(k) ?? 0]));

test("amount, account, kind, date or deleted: balances move by exactly that, in the right account", () => {
  const b0 = bal(D(base));
  const moved = (t: R[]): number[] => { const b = bal(D(t)); return ["h", "s", "c"].map((k) => b[k]! - b0[k]!); };
  assert.deepEqual(moved(edit("food", { amount: 350000 })), [-50000, 0, 0]);
  assert.deepEqual(moved(edit("food", { accountId: "s" })), [300000, -300000, 0]);
  assert.deepEqual(moved(edit("food", { type: "income" })), [600000, 0, 0]);
  assert.deepEqual(moved(edit("food", { date: "2026-08-10" })), [0, 0, 0]);
  assert.deepEqual(moved(edit("food", { deleted: true })), [300000, 0, 0]);
  assert.deepEqual(moved(edit("mv", { amount: 400000 })), [600000, -600000, 0]);
  assert.deepEqual(moved(edit("mv", { accountId: "s", toAccountId: "h" })), [2000000, -2000000, 0]);
});
test("a date moved to another month moves it between the two months' totals, and only those", () => {
  const m = (t: R[]): number[] => ["2026-08", "2026-09", "2026-10"].map((ym) => monthActuals(D(t), ym).expense);
  assert.deepEqual(m(base), [0, 300000, 0]); assert.deepEqual(m(edit("food", { date: "2026-08-31" })), [300000, 0, 0]);
});
test("random edits, 400 times: the order things were typed in never matters, and undoing brings everything back", () => {
  let seed = 7; const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const day = (): string => `2026-${String(1 + rnd(12)).padStart(2, "0")}-${String(1 + rnd(24)).padStart(2, "0")}`, acc = (): string => ["h", "s"][rnd(2)]!;
  const mk = (i: number): R => { const type = ["income", "expense", "transfer"][rnd(3)]!, a = acc(); return { id: `t${i}`, type, date: day(), amount: 100 + rnd(9000000), accountId: a, ...(type === "transfer" ? { toAccountId: a === "h" ? "s" : "h" } : {}) }; };
  for (let run = 0; run < 400; run++) {
    const list = Array.from({ length: 12 }, (_, i) => mk(i)), k = rnd(12), to = { ...mk(k), id: `t${k}` };
    const edited: R[] = list.map((t, i) => (i === k ? to : t)), fresh: R[] = [...edited].reverse();
    const all = (t: R[]): unknown => { const d = D(t); return [bal(d), monthEndBalance(d, "h", "2026-06"), forecast(d, 3).months.map((m) => [m.ym, Math.round((m as R).end ?? 0)])]; };
    assert.deepEqual(all(edited), all(fresh));
    assert.deepEqual(all(edited.map((t, i) => (i === k ? list[k]! : t))), all(list));
    const sum = bal(D(edited)); let want = 60000000;
    for (const t of edited) want += t.type === "income" ? t.amount : t.type === "expense" ? -t.amount : 0;
    assert.equal(sum.h! + sum.s!, want, "transfers never make or lose money");
  }
});
test("an old card spend changed after its statement: the bill and what's left to pay follow", () => {
  const d = D(base), i = cardInfo(d, accounts[2] as never)!, st = "2026-12-20";
  assert.ok(i); assert.equal(billLeft(d, accounts[2] as never, st).left, 450000);
  assert.equal(billLeft(D(edit("shop", { amount: 500000 })), accounts[2] as never, st).left, 500000);
  assert.equal(billLeft(D(edit("shop", { deleted: true })), accounts[2] as never, st).left, 0);
  assert.equal(billLeft(D(edit("shop", { accountId: "h" })), accounts[2] as never, st).left, 0);
});
test("the carry-over between months follows an edit in an earlier month", () => {
  const first = autoEntries(D(base), 0, true).filter((o) => o.c === "txns" && o.r.type === "carry").map((o) => o.r as R);
  assert.ok(first.length >= 2);
  const d = D([...edit("food", { amount: 350000 }), ...first]), fixed = carriesToRefresh(d) as unknown as R[];
  assert.ok(fixed.length >= 2);
  for (const t of fixed) assert.equal(t.carry, monthEndBalance(d, "h", t.ym));
  const by = new Map(fixed.map((t) => [t.id, t]));
  assert.equal(carriesToRefresh(D([...edit("food", { amount: 350000 }), ...first.map((t) => by.get(t.id) ?? t)])).length, 0, "settled in one go");
});
test("an old part payment changed or removed: the loan is as if it had always been so", () => {
  const loans = [{ id: "L", name: "Home", kind: "emi", principal: 100000000, rate: 9, tenure: 120, start: "2026-01", emi: 1266758 }];
  const pre = (amount: number, date: string): R => ({ id: "p", type: "loan", loanId: "L", act: "prepay", amount, date, accountId: "h" });
  const L = (t: R[]): MoneyData => D(t, { loans }), out = (d: MoneyData): number => loanSum(d, loans[0] as never).out;
  const none = out(L([])), big = out(L([pre(5000000, "2026-03-10")])), small = out(L([pre(1000000, "2026-03-10")])), late = out(L([pre(5000000, "2026-11-10")]));
  assert.ok(none > small && small > big && late > big, "paid earlier saves more");
  // March to December is 9 months of 0.75% saved on it
  assert.ok(Math.abs(none - big - 5000000 * 1.0075 ** 9) < 60000 || Math.abs(none - big - 5000000 * 1.0075 ** 10) < 60000, String(none - big));
  assert.equal(out(L([{ ...pre(5000000, "2026-03-10"), deleted: true }])), none);
  const s = schedule(L([pre(5000000, "2026-03-10")]), loans[0] as never)!;
  for (const r of s.rows) assert.ok(Math.abs(r.open + r.int - r.emi - r.bal) < 1, `${r.ym}: opening + interest − EMI = closing`);
  assert.ok(bankOut(L([]), loans[0] as never, "2026-02") < 100000000);
});
test("a bill paid earlier, then un-paid: it's due again; the big-bills reserve gets its money back", () => {
  const more = { recurring: [{ id: "ins", name: "Insurance", type: "expense", freq: "yearly", start: "2026-11", amount: 1200000 }] };
  const paid: R = { id: "x", type: "expense", date: "2026-11-05", amount: 1200000, accountId: "s", pot: "reserve", link: "r:ins|2026-11" }, put: R = { id: "in", type: "transfer", date: "2026-10-02", amount: 2000000, accountId: "h", toAccountId: "s", pot: "reserve" };
  assert.ok(paidMap(D([put, paid], more)).has("r:ins|2026-11")); assert.ok(!paidMap(D([put, { ...paid, deleted: true }], more)).has("r:ins|2026-11"));
  const held = (t: R[]): number => reserveHeld(D(t, more));
  const with0 = held([put, paid]);
  assert.equal(held([put, { ...paid, deleted: true }]) - with0, 1200000);
  assert.equal(held([put, { ...paid, amount: 1500000 }]) - with0, -300000);
  assert.equal(held([{ ...put, amount: 2500000 }, paid]) - with0, 500000);
  assert.equal(reserveState(D([put, paid], more)).held, with0);
});
test("Pay by Tuesday: from any day, the coming Tuesday", () => {
  for (let i = 1; i <= 31; i++) { const t = `2026-12-${String(i).padStart(2, "0")}`, p = payTue(new MoneyData({} as never, t)); assert.equal(new Date(`${p}T00:00`).getDay(), 2, t); const n = (Date.parse(p) - Date.parse(t)) / 864e5; assert.ok(n >= 0 && n <= 7, `${t} → ${p}`); }
});
test("known and meant: interest already recorded for past days stays as recorded when an older entry changes", () => {
  const acc = [{ id: "s", name: "Slice", type: "bank", opening: 36500000, rate: 1, credit: "daily", intAuto: true, intFrom: "2026-12-20" }];
  const mk = (t: R[]): MoneyData => new MoneyData({ accounts: acc, txns: t } as never, today);
  const made = interestToMake(mk([]), new Set()) as unknown as R[]; assert.equal(made.length, 4); assert.equal(made[0]!.amount, 1000);
  const again = interestToMake(mk([...made, { id: "old", type: "expense", date: "2026-12-01", amount: 10000000, accountId: "s" }]), new Set(made.map((t) => t.id)));
  assert.equal(again.length, 0);
});
