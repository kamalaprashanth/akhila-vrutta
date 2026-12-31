// Wealth › Update this month (31 Dec 2026): what's up to date, and what needs its next file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { sources } from "../../app/modules/money/calc/updates.ts";

const us = (to: string) => ({ id: "us:ves", name: "Vested", dep: {}, months: { [to.slice(0, 7)]: { from: `${to.slice(0, 7)}-01`, to, last: 0, cash: 0, hold: {}, lines: [] } } });
const at = (today: string, o: { holdings?: unknown[]; settings?: unknown[] }) => sources(new MoneyData({ accounts: [], txns: [], categories: [], holdings: o.holdings ?? [], settings: o.settings ?? [] } as never, today)).map((s) => [s.id, s.ok]);

test("a US broker's last month is the newest there can be", () => {
  assert.deepEqual(at("2026-12-31", { settings: [us("2026-11-30")] }), [["ves", true]]);
  assert.deepEqual(at("2027-01-01", { settings: [us("2026-11-30")] }), [["ves", false]]);
});
test("NPS and Kite: up to date for 31 days", () => {
  const nps = (d: string) => ({ id: "n", name: "NPS", type: "NPS", unitsAsOf: d }), kite = (d: string) => ({ id: "kite", wallet: "", bank: "", start: "2026-04-01", ev: { a: { k: "in", d, amt: 100 } }, led: {}, units: {} });
  assert.deepEqual(at("2026-12-31", { holdings: [nps("2026-11-30")], settings: [kite("2026-12-28")] }), [["kite", true], ["nps", true]]);
  assert.deepEqual(at("2026-12-31", { holdings: [nps("2026-11-29")], settings: [kite("2026-11-20")] }), [["kite", false], ["nps", false]]);
});
test("a value typed long ago is named; one from this month isn't", () => {
  const S = sources(new MoneyData({ accounts: [], txns: [], categories: [], settings: [], holdings: [{ id: "a", name: "Old gold", type: "Gold", value: 100000, valueDate: "2026-09-01" }] } as never, "2026-12-31"));
  assert.equal(S.length, 1); assert.equal(S[0]!.id, "rest"); assert.deepEqual(S[0]!.left, ["Old gold"]);
});
test("nothing yet: nothing to update", () => assert.deepEqual(at("2026-12-31", {}), []));
