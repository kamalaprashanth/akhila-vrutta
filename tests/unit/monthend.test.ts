// A past month's end in the main account, and a data file's amounts (owner, 1 Jan 2027). Made-up figures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkFile } from "../../app/core/loadfile.ts";
import { MoneyData, type Rec } from "../../app/modules/money/calc/data.ts";
import { mainMonth } from "../../app/modules/money/calc/today.ts";

// the screen code needs a page to load (as in epfofetch.test.ts)
(globalThis as Record<string, unknown>).document ??= { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
(globalThis as Record<string, unknown>).window ??= globalThis;
const { jsonFile, restoreWrites } = await import("../../app/modules/money/ui/dataio.ts");

const A = [{ id: "a", name: "Bank", type: "bank", main: true, opening: 500000 }, { id: "s", name: "Savings", type: "bank", opening: 0 }];
const D = (txns: object[], accounts: object[] = A): MoneyData => new MoneyData({ accounts, txns, recurring: [], categories: [], holdings: [], loans: [] } as never, "2027-01-10");
const h = (id: string, type: string, date: string, amount: number, k: string, x: object = {}): object => ({ id, type, date, amount, accountId: "a", hist: true, ...(k ? { bank: { a: k } } : {}), ...x });
// a statement: 1,000.00, then +500.00, −200.00 and −100.00 on the 30th (listed out of order), then October's first line
const S = [h("1", "income", "2026-09-02", 50000, "2026-09-02|50000|150000"), h("3", "transfer", "2026-09-30", 10000, "2026-09-30|-10000|120000", { toAccountId: "s" }), h("2", "expense", "2026-09-30", 20000, "2026-09-30|-20000|130000"), h("4", "expense", "2026-10-02", 30000, "2026-10-02|-30000|90000")];
const live = { id: "l", type: "expense", date: "2026-12-05", amount: 100000, accountId: "a" };

test("a month of history ends at the bank's own balance, from the lines its entries are linked to", () => {
  const m = mainMonth(D([...S, live]), "2026-09")!;
  assert.equal(m.left, 120000); assert.equal(m.start, 100000); assert.equal(m.out, 30000); assert.equal(m.in, 150000); assert.equal(m.moved, 10000);
});
test("with no statement, or a line missing at its end, a month of history says nothing about the bank", () => {
  assert.equal(mainMonth(D([h("1", "income", "2026-09-02", 50000, ""), live]), "2026-09"), null);
  assert.equal(mainMonth(D([...S.slice(0, 3), h("4", "expense", "2026-10-02", 30000, "2026-10-02|-30000|40000"), live]), "2026-09"), null);
  assert.equal(mainMonth(D([live]), "2026-09"), null, "before the first entry that moves the balance");
});
test("a month kept here ends at the balance, not at nothing because it was carried over", () => {
  const c = (dir: string, date: string): object => ({ id: dir, type: "carry", dir, accountId: "a", ym: "2026-12", carry: 400000, amount: 400000, date }), m = mainMonth(D([live, c("out", "2026-12-31"), c("in", "2027-01-01")]), "2026-12")!;
  assert.equal(m.left, 400000); assert.equal(m.start, 500000); assert.equal(m.in - m.out, m.left);
});
test("a downloaded data file loads back the same, its pots, parts and interest splits too", () => {
  const accounts = [A[0]!, { ...A[1]!, atoms: [{ id: "p", name: "Pot", goal: 1200000 }], atomMoves: [{ id: "m", date: "2026-12-09", from: "", to: "p", amt: 707922 }], updatedAt: 5 }];
  const txns = [{ id: "i", type: "income", date: "2026-12-09", amount: 3504, accountId: "s", split: { p: 118 }, updatedAt: 5 }, { id: "t", type: "transfer", date: "2026-12-10", amount: 90000, accountId: "a", toAccountId: "s", parts: [{ pot: "p", amt: 45000 }], updatedAt: 5 }], d = D(txns, accounts);
  const old = D(txns.map((t) => ({ ...t, updatedAt: 1 })), accounts.map((a) => ({ ...a, updatedAt: 1 }))), W = new Map(restoreWrites(old, JSON.parse(jsonFile(d)), false).map((w) => [w.r.id, w.r as Rec & Record<string, unknown>]));
  assert.deepEqual(W.get("i")!.split, { p: 118 }); assert.equal((W.get("t")!.parts as { amt: number }[])[0]!.amt, 45000);
  assert.equal((W.get("s")!.atoms as { goal: number }[])[0]!.goal, 1200000); assert.equal((W.get("s")!.atomMoves as { amt: number }[])[0]!.amt, 707922);
});
test("the check page names a record in proper words when it has no name of its own", () => {
  const w = [{ c: "txns", r: { id: "1", date: "2026-12-09", amount: 100 } }, { c: "trades", r: { id: "2", sym: "FUND" } }, { c: "trades", r: { id: "3" } }] as unknown as { c: string; r: Rec }[], k = checkFile(w, () => [], () => 1, "", String);
  assert.deepEqual(k.groups.flatMap((g) => g.show.map((s) => s.name)), ["Entry", "FUND", "Purchase or sale"]);
});
