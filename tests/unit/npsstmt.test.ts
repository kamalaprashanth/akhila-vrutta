// Reading Protean's NPS statement and taking it into the holding (28 Dec 2026). Made-up statements in both layouts.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error: a plain script, shared with the page test
import { rows } from "../android/npsstmt.mjs";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { holdingSum, type Holding } from "../../app/modules/money/calc/invest.ts";
import { masked, periodOf, putBack, readStatement, stmtUpTo, takeStatements } from "../../app/modules/money/calc/npsstmt.ts";

const NOV = { from: "2026-11-01", to: "2026-11-30" }, s = { E: [4812.331, 60.2914], C: [1204.118, 48.101], G: [905.442, 42.365] };
test("the period is in the email's subject", () => {
  assert.deepEqual(periodOf("Monthly Transaction Statement of your NPS account for the period 01-Nov-2026 TO 30-Nov-2026"), NOV); assert.equal(periodOf("Annual statement"), null);
});
for (const old of [false, true]) test(`${old ? "a column" : "a row"} per scheme: units, NAVs, what was paid in, return, payments`, () => {
  const S = readStatement(rows({ s, old, paid: [["06-Nov-", "2026", 10000], ["20-Nov-2026", "", 5000]] }), NOV)!;
  assert.deepEqual(S.schemes.map((x) => [x.k, x.units, x.nav]), [["E", 4812.331, 60.2914], ["C", 1204.118, 48.101], ["G", 905.442, 42.365]]);
  assert.deepEqual([S.contrib, S.xirr, S.navDate, S.pran], [30000000, 9.1, "2026-11-30", "110099887766"]);
  assert.deepEqual(S.paid, [{ d: "2026-11-06", amt: 1000000 }, { d: "2026-11-20", amt: 500000 }]);
});
test("figures that don't make each other are never taken", () => {
  for (const old of [false, true]) assert.equal(readStatement(rows({ s, old, broken: true }), NOV), null);
  assert.equal(readStatement([[{ x: 1, v: "Something else entirely" }]], NOV), null);
  assert.deepEqual(readStatement(rows({ s }), NOV)!.paid, []);
});
test("the layout report has no figure and no name", () => {
  const t = masked(rows({ s, paid: [["06-Nov-", "2026", 10000]] })); assert.match(t, /Total Units/); assert.match(t, /SCHEME E/); assert.doesNotMatch(t, /SAMPLE|SHRI|PERSON|[0-8]{2,}(?!\d*:)[.,]/); assert.doesNotMatch(t.replace(/(^|\| )\d+:/gm, "$1"), /[0-8]/);
});
const hold = { id: "n", type: "NPS", name: "NPS", instrument: "NPS", npsMode: "units", unitsAsOf: "2026-08-31", openInvested: 27000000, inclTo: "2026-08-31", nps: { stmtDate: "2026-08-31", contrib: 27000000, alloc: { E: 75, C: 15, G: 10 } },
  npsLines: [{ k: "E", px: "nps:e", units: 4690.102, price: 60.5, priceDate: "2026-12-24" }, { k: "C", units: 1173.44, price: 47, priceDate: "2026-08-31" }, { k: "G", units: 882.11, price: 41, priceDate: "2026-08-31" }] } as unknown as Holding;
const t = (id: string, date: string, amount: number) => ({ id, type: "investment", instrument: "NPS", date, amount, accountId: "a" });
const mk = (tx: object[]) => new MoneyData({ holdings: [hold], txns: tx } as never, "2026-12-28");
test("into the holding: units, newer NAVs only, invested; payments against his entries; months with no email; and undo", () => {
  const d = mk([t("1", "2026-11-04", 1000000), t("2", "2026-10-03", 1000000), t("3", "2026-12-05", 1000000)]);
  const O = readStatement(rows({ s, paid: [["07-Oct-2026", "", 9980]] }), { from: "2026-10-01", to: "2026-10-31" })!, S = readStatement(rows({ s, paid: [["06-Nov-", "2026", 10000], ["20-Nov-2026", "", 5000]] }), NOV)!;
  const { h, news } = takeStatements(d, hold, [O, S], "2026-12-11");
  assert.deepEqual(h.npsLines!.map((l) => [l.k, l.units, l.price, l.priceDate, l.px]), [["E", 4812.331, 60.5, "2026-12-24", "nps:e"], ["C", 1204.118, 48.101, "2026-11-30", undefined], ["G", 905.442, 42.365, "2026-11-30", undefined]]);
  assert.deepEqual(news.paid, [{ d: "2026-10-07", amt: 998000, entry: "2026-10-03" }, { d: "2026-11-06", amt: 1000000, entry: "2026-11-04" }, { d: "2026-11-20", amt: 500000, entry: "" }]);
  assert.deepEqual([news.gaps, stmtUpTo(h), news.units[0]], [["2026-09"], "2026-11-30", { k: "E", was: 4690.102, now: 4812.331 }]);
  const x = holdingSum(new MoneyData({ holdings: [h], txns: d.all("txns") } as never, "2026-12-28"), h);
  assert.deepEqual([x.inv, x.atCost], [31000000, 1000000]);   // ₹3,00,000 in the statement and December's payment, at cost until the next one
  assert.deepEqual(putBack({ ...h, name: "Renamed" } as Holding, news), { ...hold, name: "Renamed" });
});
