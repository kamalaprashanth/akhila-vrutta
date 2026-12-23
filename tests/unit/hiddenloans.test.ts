// The secret key and hidden loans (approved 21 Dec 2026). Made-up sample.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ctx } from "../../app/core/app.ts";
import { META } from "../../app/core/store.ts";
import { adminVisible, clearKey, keySet, loansVisible, onRoute, setKey, tryKey } from "../../app/core/adminkey.ts";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { maskLoans, repairNames, unmask } from "../../app/modules/money/calc/hidden.ts";
import { loanSum } from "../../app/modules/money/calc/loans.ts";

const mem = new Map<string, Record<string, unknown>>();
(ctx as { store: unknown }).store = {
  get: (c: string, id: string) => mem.get(`${c}/${id}`),
  writeMany: (ops: { c: string; id: string; r: Record<string, unknown> | null }[]) => { for (const o of ops) if (o.r) mem.set(`${o.c}/${o.id}`, o.r); else mem.delete(`${o.c}/${o.id}`); },
};

test("Admin shows until a key is set; then only after the key is typed, until you leave it; loans until you leave Money", async () => {
  assert.equal(keySet(), false); assert.equal(adminVisible(), true); assert.equal(loansVisible(), false);
  await assert.rejects(setKey("abc"), /at least 4/);
  await setKey("  Mango Rain ");
  assert.equal(keySet(), true);
  assert.ok(!JSON.stringify(mem.get(`${META}/adminkey`)).toLowerCase().includes("mango"), "only a fingerprint is kept");
  onRoute("#/settings"); assert.equal(adminVisible(), false);
  assert.equal(await tryKey("mango"), false); assert.equal(adminVisible(), false);
  assert.equal(await tryKey("mango rain"), true, "case and spaces don't matter");
  assert.equal(adminVisible(), true); assert.equal(loansVisible(), true);
  onRoute("#/settings/admin/key"); assert.equal(adminVisible(), true);
  onRoute("#/money/accounts"); assert.equal(adminVisible(), false, "leaving Admin hides it"); assert.equal(loansVisible(), true, "Money keeps the loans named");
  onRoute("#/today"); assert.equal(loansVisible(), false, "leaving Money hides them");
  clearKey(); assert.equal(keySet(), false); assert.equal(adminVisible(), true);
});

test("a hidden loan on the screens: counted the same, named 'Other loan', its name gone from entries", () => {
  const cols: Record<string, Record<string, unknown>[]> = {
    loans: [{ id: "L", name: "TPL", kind: "family", lender: "Mona", hidden: true }, { id: "H", name: "Home loan", kind: "family", lender: "Bank" }],
    txns: [{ id: "b", type: "loan", loanId: "L", act: "borrow", amount: 1000000, date: "2026-11-06", note: "TPL from Mona" }],
    recurring: [{ id: "r", name: "TPL repayment", type: "expense", amount: 100000, freq: "monthly", start: "2026-12" }],
  };
  const raw = new MoneyData(structuredClone(cols) as never, "2026-12-21"), m = structuredClone(cols) as never; maskLoans(m);
  const shown = new MoneyData(m, "2026-12-21");
  const l = shown.byId<Record<string, unknown> & { id: string }>("loans", "L")!;
  assert.equal(l.name, "Other loan"); assert.equal(l.lender, "");
  assert.equal(shown.byId<Record<string, unknown> & { id: string }>("loans", "H")!.name, "Home loan");
  assert.equal(shown.byId<Record<string, unknown> & { id: string }>("txns", "b")!.note, "Other loan from Mona");
  assert.equal(shown.byId<Record<string, unknown> & { id: string }>("recurring", "r")!.name, "Other loan repayment");
  assert.equal(loanSum(shown, shown.byId("loans", "L") as never).out, loanSum(raw, raw.byId("loans", "L") as never).out, "still counted the same");
  assert.equal(raw.byId<Record<string, unknown> & { id: string }>("loans", "L")!.name, "TPL");
});

test("what a masked screen saves keeps the real names", () => {
  const cols: Record<string, Array<Record<string, unknown> & { id: string }>> = {
    loans: [{ id: "L", name: "TPL", kind: "hybrid", lender: "Mona", notes: "n", hidden: true, bank: { lender: "ICICI", emi: 5 } }],
    txns: [{ id: "b", type: "loan", loanId: "L", note: "TPL from Mona", amount: 1 }], recurring: [{ id: "r", name: "TPL repayment", amount: 1 }],
  };
  const all = (c: string) => (cols[c] ?? []) as never, m = structuredClone(cols) as never as typeof cols; maskLoans(m as never);
  const save = (c: string, r: Record<string, unknown>) => unmask([{ c, r: r as never }], all)[0]!.r as unknown as Record<string, unknown>;
  assert.equal(save("txns", { ...m.txns![0], amount: 2 }).note, "TPL from Mona");
  assert.equal(save("txns", { ...m.txns![0], note: "Other loan from Mona, part 2" }).note, "TPL from Mona, part 2");
  assert.equal(save("recurring", { ...m.recurring![0], amount: 2 }).name, "TPL repayment");
  assert.deepEqual(save("loans", { ...m.loans![0], amount: 9 }), { ...cols.loans![0], amount: 9 });
  assert.equal(save("loans", { ...m.loans![0], name: "New name" }).name, "New name", "a real rename is kept");
  assert.equal(save("txns", { id: "new", note: "Other loan repayment", link: "r:r|2026-12" }).note, "TPL repayment", "marking its plan item paid");
  assert.equal(save("txns", { id: "new2", note: "Other loan to a friend" }).note, "Other loan to a friend", "the owner's own words stay");
});

test("entries already saved as 'Other loan' get their name back where they say which loan", () => {
  const cols: Record<string, unknown[]> = { loans: [{ id: "L", name: "TPL", hidden: true }], txns: [{ id: "a", note: "Other loan EMI 1/12", cemi: "L" }, { id: "b", note: "Other loan to a friend" }, { id: "c", note: "TPL EMI 2/12", cemi: "L" }] };
  assert.deepEqual(repairNames((c) => (cols[c] ?? []) as never).map((o) => [o.r.id, (o.r as never as { note: string }).note]), [["a", "TPL EMI 1/12"]]);
});
