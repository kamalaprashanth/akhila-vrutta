// One bank's page in the new design (31 Dec 2026): what its money is for always adds up to its balance.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { insideParts } from "../../app/modules/money/calc/inside.ts";
import { reserveState } from "../../app/modules/money/calc/reserve.ts";

const acc = (over = {}) => ({ id: "s", name: "Second bank", type: "bank", opening: 3650000, atoms: [{ id: "em", name: "Emergency" }, { id: "tr", name: "Travel", goal: 6000000 }],
  atomMoves: [{ id: "m1", date: "2026-12-09", from: "", to: "em", amt: 712000 }, { id: "m2", date: "2026-12-09", from: "", to: "tr", amt: 500000 }], ...over });
const md = (a: object) => new MoneyData({ accounts: [{ id: "h", name: "Main bank", type: "bank", main: true, opening: 0 }, a], txns: [], categories: [] } as never, "2026-12-12");
const sum = (p: { v: number }[]) => p.reduce((s, x) => s + x.v, 0);

test("atoms and the savings beside them add up to the balance", () => {
  const a = acc(), p = insideParts(md(a), a as never, 3650000);
  assert.deepEqual(p.map((x) => [x.name, x.v]), [["Savings", 3650000 - 712000 - 500000], ["Emergency", 712000], ["Travel", 500000]]);
  assert.equal(sum(p), 3650000);
});
test("with big bills in it, the free money is the one Cash flow uses", () => {
  const a = acc({ reserve: true, atomMoves: [{ id: "m1", date: "2026-12-09", from: "", to: "em", amt: 712000 }, { id: "m3", date: "2026-12-10", from: "", to: "bb", amt: 900000 }] }), d = md(a), p = insideParts(d, a as never, 3650000);
  assert.equal(p[0]!.name, "Free"); assert.equal(p[0]!.v, reserveState(d).free); assert.equal(p.find((x) => x.id === "bb")!.v, 900000); assert.equal(sum(p), 3650000);
});
test("nothing set aside: no parts", () => { const a = acc({ atoms: [], atomMoves: [] }); assert.equal(insideParts(md(a), a as never, 100).length, 0); });
