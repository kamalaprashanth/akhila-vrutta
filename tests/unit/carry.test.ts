// The carried balance waits for the family space (1 Dec 2026): made before the shared items had joined, November's
// carry-over left them out (₹1,41,621 instead of ₹24,893). autoEntries makes no carry until they are in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { autoEntries } from "../../app/modules/money/ui/auto.ts";

const accounts = [{ id: "hdfc", name: "HDFC", type: "bank", main: true, opening: 0, openDate: "2026-01-01" }];
const own = [{ id: "sal", type: "income", accountId: "hdfc", date: "2026-11-01", amount: 20000000 }];
const shared = [{ id: "vaastu", type: "expense", accountId: "hdfc", date: "2026-11-03", amount: 5000000, tags: ["Home"], owner: "me" }];
const D = (txns: object[]) => new MoneyData({ accounts, txns, payers: [{ id: "cash", name: "Cash", own: true }], categories: [] } as never, "2026-12-01");
const carry = (ops: { c: string; r: { id: string; carry?: number } }[]) => ops.find((o) => o.r.id === "carry-out-hdfc-2026-11")?.r.carry;

test("with the shared items in, the carry is the whole month's net", () => {
  assert.equal(carry(autoEntries(D([...own, ...shared]), 0, true)), 15000000);
});
test("while the family space isn't shown yet, no carry is made (rather than a wrong one)", () => {
  assert.equal(carry(autoEntries(D(own), 0, false)), undefined);
});
test("the carry is the actual month-end balance, whatever an earlier carry said (owner's decision, 1 Dec 2026)", () => {
  const typed = [  // October's carry typed in by hand, ₹4,163.35 more than the balance
    { id: "carry-out-hdfc-2026-10", type: "carry", dir: "out", accountId: "hdfc", ym: "2026-10", carry: 1293957, amount: 1293957, date: "2026-10-31" },
    { id: "carry-in-hdfc-2026-10", type: "carry", dir: "in", accountId: "hdfc", ym: "2026-10", carry: 1293957, amount: 1293957, date: "2026-11-01" },
    { id: "oct", type: "income", accountId: "hdfc", date: "2026-10-05", amount: 877622 },
  ];
  const d = new MoneyData({ accounts, txns: [...typed, { id: "nov", type: "income", accountId: "hdfc", date: "2026-11-05", amount: 1195362 }], payers: [], categories: [] } as never, "2026-12-01");
  assert.equal(carry(autoEntries(d, 0, true)), 877622 + 1195362);   // ₹20,729.84, not ₹24,893.19
});

// A carry-over made before every entry was in is brought back in step (owner's decision, 9 Dec 2026).
import { carriesToRefresh } from "../../app/modules/money/calc/forecast.ts";
test("a dividend typed in after the 1st updates the carry-over pair; history months and deleted pairs are left alone", () => {
  const acc = [{ id: "h", name: "HDFC", type: "bank", main: true, opening: 2000000 }];
  const pair = (ym: string, end: string, nx: string, v: number, more = {}) => [
    { id: `carry-out-h-${ym}`, type: "carry", dir: "out", accountId: "h", ym, carry: v, amount: Math.abs(v), date: end, ...more },
    { id: `carry-in-h-${ym}`, type: "carry", dir: "in", accountId: "h", ym, carry: v, amount: Math.abs(v), date: `${nx}-01`, ...more }];
  const tx = [
    { id: "old", type: "expense", accountId: "h", date: "2026-11-03", amount: 500, hist: true },
    ...pair("2026-10", "2026-10-31", "2026-11", 1293957),
    ...pair("2026-11", "2026-11-30", "2026-12", 2000000),
    { id: "div", type: "income", accountId: "h", date: "2026-11-30", amount: 7650 },
  ];
  const r = carriesToRefresh(new MoneyData({ accounts: acc, txns: tx, categories: [] } as never, "2026-12-09"));
  assert.deepEqual(r.map((t) => [t.id, t.carry, t.amount]), [["carry-out-h-2026-11", 2007650, 2007650], ["carry-in-h-2026-11", 2007650, 2007650]]);
  const gone = tx.map((t) => (String(t.id).endsWith("-2026-11") ? { ...t, deleted: true } : t));
  assert.equal(carriesToRefresh(new MoneyData({ accounts: acc, txns: gone, categories: [] } as never, "2026-12-09")).length, 0);
  const fixed = tx.map((t) => (String(t.id).endsWith("-2026-11") ? { ...t, carry: 2007650, amount: 2007650 } : t));
  assert.equal(carriesToRefresh(new MoneyData({ accounts: acc, txns: fixed, categories: [] } as never, "2026-12-09")).length, 0);
});
