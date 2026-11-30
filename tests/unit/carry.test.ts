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
