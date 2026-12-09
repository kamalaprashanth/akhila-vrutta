// An account short over several payments with nothing coming in (1 Dec 2026: ICICI's ₹720 and two Lakeview EMIs): the
// shortfall says what's short on the first day and what's short at the lowest point, and lists the payments.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { readiness } from "../../app/modules/money/calc/reserve.ts";

const accounts = [
  { id: "hdfc", name: "HDFC", type: "bank", main: true, opening: 50000000, openDate: "2026-01-01" },
  { id: "icici", name: "ICICI", type: "bank", opening: 72000, openDate: "2026-01-01" },
];
const emi = { id: "emi", name: "Lakeview EMI", type: "expense", amount: 845000, freq: "monthly", start: "2026-12", day: 10, accountId: "icici" };
const D = (recurring: object[]) => new MoneyData({ accounts, txns: [], recurring, categories: [] } as never, "2026-12-01");

test("two EMIs with nothing coming in: ₹7,730 short on 10 Dec, ₹16,180 by 10 Jan", () => {
  const s = readiness(D([emi]), 45).find((x) => x.acc.id === "icici")!;
  assert.equal(s.date, "2026-12-10");
  assert.equal(s.first, 773000);
  assert.equal(s.need, 1618000);
  assert.equal(s.last, "2027-01-10");
  assert.deepEqual(s.outs.map((o) => o.name), ["Lakeview EMI", "Lakeview EMI"]);
});
test("money in before the second EMI: two separate one-day shortfalls", () => {
  const top = { id: "top", name: "Top up ICICI", type: "transfer", amount: 845000, freq: "monthly", start: "2027-01", day: 8, accountId: "hdfc", toAccountId: "icici" };
  const s = readiness(D([emi, top]), 45).filter((x) => x.acc.id === "icici");
  assert.equal(s.length, 2);
  for (const x of s) { assert.equal(x.first, x.need); assert.equal(x.last, x.date); }
});
test("a monthly top-up before each EMI: never short", () => {
  const top = { id: "top", name: "Top up ICICI", type: "transfer", amount: 845000, freq: "monthly", start: "2026-12", day: 8, accountId: "hdfc", toAccountId: "icici" };
  assert.equal(readiness(D([emi, top]), 45).filter((x) => x.acc.id === "icici").length, 0);
});

test("9 Dec: nothing spare today, but the main account has it after the 1st's salary: it's asked, by the Tuesday before", async () => {
  const { MoneyData } = await import("../../app/modules/money/calc/data.ts");
  const { readiness } = await import("../../app/modules/money/calc/reserve.ts");
  const accounts = [{ id: "hdfc", name: "HDFC", type: "bank", main: true, opening: 100000 }, { id: "icici", name: "ICICI", type: "bank", opening: 50000 }];
  const recurring = [
    { id: "sal", name: "Salary", type: "income", amount: 10000000, freq: "monthly", start: "2026-01", day: 1, accountId: "hdfc" },
    { id: "emi", name: "Lakeview EMI", type: "expense", amount: 845000, freq: "monthly", start: "2027-01", day: 10, accountId: "icici" },
  ];
  const d = new MoneyData({ accounts, recurring, txns: [], categories: [] } as never, "2026-12-20");
  const s = readiness(d, 30).find((x) => x.acc.id === "icici" && x.date === "2027-01-10");
  assert.ok(s, "ICICI is short on 10 Jan");
  assert.equal(s!.from?.id, "hdfc");
  assert.equal(s!.by, "2027-01-05");
});
