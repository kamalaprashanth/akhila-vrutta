// Atoms inside a savings account (approved 9 Dec 2026): moves inside the account, tagged entries, each day's
// interest shared by what each atom held, and the Emergency atom as the emergency fund.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { atomBals, atomsTotal, interestSplit } from "../../app/modules/money/calc/atoms.ts";
import { interestToMake } from "../../app/modules/money/calc/interest.ts";
import { reserveState } from "../../app/modules/money/calc/reserve.ts";
import { parseOldExport } from "../../app/modules/money/import.ts";

const slice = (over = {}) => ({ id: "s", name: "Slice", type: "bank", reserve: true, opening: 3650000, rate: 6, credit: "daily", intAuto: true, intFrom: "2026-12-10",
  atoms: [{ id: "em", name: "Emergency" }, { id: "tr", name: "Travel", goal: 6000000 }],
  atomMoves: [{ id: "m1", date: "2026-12-09", from: "", to: "em", amt: 707922 }, { id: "m2", date: "2026-12-09", from: "", to: "tr", amt: 500000 }, { id: "m3", date: "2026-12-11", from: "tr", to: "em", amt: 100000 }], ...over });
const md = (txns: unknown[], today = "2026-12-12", acc = slice()) => new MoneyData({ accounts: [{ id: "h", name: "HDFC", type: "bank", main: true, opening: 0 }, acc], txns, categories: [] } as never, today);

test("an atom's balance: moves inside the account, entries tagged to it, and its share of interest", () => {
  const tx = [
    { id: "x1", type: "expense", accountId: "s", atom: "tr", amount: 120000, date: "2026-12-11" },
    { id: "x2", type: "transfer", accountId: "h", toAccountId: "s", toAtom: "tr", amount: 300000, date: "2026-12-11" },
    { id: "x3", type: "income", accountId: "s", amount: 3502, date: "2026-12-11", split: { em: 116, tr: 82 } },
    { id: "x4", type: "expense", accountId: "s", amount: 99999, date: "2026-12-11" },   // savings
  ];
  const d = md(tx), b = atomBals(d, slice() as never);
  assert.equal(b.get("em"), 707922 + 100000 + 116);
  assert.equal(b.get("tr"), 500000 - 100000 - 120000 + 300000 + 82);
  assert.equal(atomBals(d, slice() as never, "2026-12-10").get("tr"), 500000, "as of a day");
  assert.equal(atomsTotal(d, slice() as never), b.get("em")! + b.get("tr")!);
});

test("a day's interest: each atom by what it held that day, the rest is savings'", () => {
  const d = md([]), sp = interestSplit(d, slice() as never, "2026-12-10", 600);
  assert.deepEqual(sp, { em: Math.round(707922 * 6 / 36500), tr: Math.round(500000 * 6 / 36500) });
  const r = interestToMake(d, new Set());
  assert.ok(r.length === 2 && r.every((t) => (t as { split?: Record<string, number> }).split?.em! > 0), "the daily lines carry the split");
  const s11 = (r[1]! as unknown as { split: Record<string, number> }).split;
  assert.equal(s11.em, Math.round((707922 + 100000 + (r[0]! as unknown as { split: Record<string, number> }).split.em!) * 6 / 36500), "the 11th: after the move, plus the 10th's interest");
});

test("Cash flow's emergency fund is the Emergency atom; without atoms it's the free money as before", () => {
  const st = reserveState(md([]));
  assert.equal(st.emergency, 707922 + 100000);
  assert.equal(st.free, 3650000 - 707922 - 500000 - (st.held ?? 0) - (st.parked ?? 0));
  const plain = reserveState(md([], "2026-12-12", slice({ atoms: undefined, atomMoves: undefined })));
  assert.equal(plain.emergency, 3650000 - (plain.held ?? 0) - (plain.parked ?? 0));
});

test("files show atoms, moves and splits in rupees, and read them back", () => {
  const r = parseOldExport({ app: "KP Money Planner", partsRupees: true, data: { schema: 1,
    accounts: [{ id: "s", name: "Slice", type: "bank", opening: 100, atoms: [{ id: "tr", name: "Travel", goal: 60000 }], atomMoves: [{ id: "m", date: "2026-12-09", from: "", to: "tr", amt: 7079.22 }] }],
    txns: [{ id: "i", type: "income", accountId: "s", amount: 35.02, date: "2026-12-10", split: { tr: 1.16 } }] } });
  const a = r.records.accounts![0] as unknown as { atoms: { goal: number }[]; atomMoves: { amt: number }[] };
  assert.equal(a.atoms[0]!.goal, 6000000);
  assert.equal(a.atomMoves[0]!.amt, 707922);
  assert.deepEqual((r.records.txns![0] as unknown as { split: unknown }).split, { tr: 116 });
});
