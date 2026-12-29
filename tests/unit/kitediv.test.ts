// Dividends from Console's file (29 Dec 2026), matched with the bank's entries and counted once for tax. Made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { divMissing, divRec, divRows, divTax, likelyDay, readDivs, takeDivs } from "../../app/modules/money/calc/kitediv.ts";
import { taxYear } from "../../app/modules/money/calc/tax.ts";
import { unclassified } from "../../app/modules/money/paise.ts";
const AA = "INE000A01011", BB = "INE000B01022", H = ["Symbol", "ISIN", "Ex-Date", "Quantity", "Dividend Per Share", "Net Dividend Amount"];
const F = [["Client ID", "MA0000"], [], H, ["ALPHA", AA, "2026-08-14", 40, 3, 120], ["BETA", BB, "2026-07-03", 10, 9, 90], ["ALPHA", AA, "2026-12-18", 24, 4, 96], ["Total", "", "", "", "", 306]];
const base = { categories: [{ id: "dv", name: "Dividends", kind: "income" }], accounts: [{ id: "h", name: "HDFC", type: "bank" }], holdings: [{ id: "a", type: "Stock", name: "Alpha Ltd", instrument: "Alpha Ltd", platform: "Kite", px: `stk:${AA}` }, { id: "b", type: "Stock", name: "Beta Foods", instrument: "Beta Foods", platform: "Kite", px: `stk:${BB}` }] };
const mk = (txns: object[], rec: object = takeDivs(divRec(new MoneyData({} as never, "2026-12-29")), readDivs(F)!, "2026-12-29").rec) => new MoneyData({ ...base, txns, settings: [rec] } as never, "2026-12-29");
const inc = (id: string, date: string, amount: number, o: object = {}) => ({ id, type: "income", date, amount, accountId: "h", categoryId: "dv", ...o });
test("the file: names of the columns vary, sums must hold", () => {
  assert.deepEqual(readDivs(F)!.map((x) => [x.sym, x.d, x.q, x.amt]), [["ALPHA", "2026-08-14", 40, 12000], ["BETA", "2026-07-03", 10, 9000], ["ALPHA", "2026-12-18", 24, 9600]]);
  assert.equal(readDivs([["symbol", "isin", "date", "quantity", "dividend_per_share", "net_dividend_amount"], ["ALPHA", AA, "14/08/2026", "40", "3", "120.00"]])![0]!.d, "2026-08-14");
  assert.equal(readDivs([H, ["ALPHA", AA, "2026-08-14", 40, 3, 500]]), null); assert.equal(readDivs([["Symbol", "Trade Type"], ["A", "buy"]]), null);
  const r = divRec(mk([])), again = takeDivs(r, readDivs(F)!, "2026-12-30"); assert.equal(again.added.length, 0); assert.deepEqual(unclassified("settings", r), []);
});
test("matched when it reaches the bank, also with the company's tax taken; the rest is due or missing", () => {
  const S = (d: MoneyData) => Object.fromEntries(divRows(d).map((r) => [r.x.d, [r.state, r.tx?.id, r.tds]]));
  assert.deepEqual(S(mk([])), { "2026-08-14": ["missing", undefined, 0], "2026-07-03": ["missing", undefined, 0], "2026-12-18": ["due", undefined, 0] });
  const d = mk([inc("1", "2026-08-05", 8100, { note: "Beta Foods dividend" }), inc("2", "2026-09-20", 12000)]); assert.deepEqual(S(d), { "2026-08-14": ["in", "2", 0], "2026-07-03": ["in", "1", 900], "2026-12-18": ["due", undefined, 0] });
  assert.equal(S(mk([inc("3", "2026-09-20", 12000, { note: "Beta Foods" })]))["2026-08-14"]![0], "missing", "another stock's isn't taken"); assert.equal(S(mk([inc("4", "2026-08-01", 12000)]))["2026-08-14"]![0], "missing", "nor one from before");
  assert.equal(S(mk([inc("5", "2026-09-20", 7000)]))["2026-08-14"]![0], "missing", "nor another amount with no stock's name");
});
test("he chooses, or says it isn't", () => {
  const r = divRec(mk([])), k = Object.keys(r.list).find((x) => x.includes("2026-08-14"))!, T = [inc("1", "2026-09-20", 12000), inc("2", "2026-10-20", 11000)], st = (pin: string) => divRows(mk(T, { ...r, list: { ...r.list, [k]: { ...r.list[k]!, pin } } })).find((x) => x.key === k)!;
  assert.equal(st("2").tx?.id, "2"); assert.equal(st("2").tds, 1000); assert.equal(st("").state, "missing"); assert.equal(st("gone").tx?.id, "1");
});
test("tax: the full amounts, once; the tax taken is a credit, not on top of what he typed", () => {
  const T = [inc("1", "2026-08-05", 8100, { note: "Beta Foods dividend" }), inc("2", "2026-09-20", 12000)], d = mk(T); assert.deepEqual(divTax(d, 2026), { full: 30600, tds: 900, more: 10500 });
  const Y = taxYear(d, 2026, () => 0); assert.equal(Y.indDiv, 30600); assert.equal(Y.other, 900); assert.equal(taxYear(new MoneyData({ ...base, txns: T } as never, "2026-12-29"), 2026, () => 0).indDiv, 20100, "without the file: as before");
});
test("one that never came is neither missing nor taxed; the likely day is five weeks on, never in the future", () => {
  const r = divRec(mk([])), k = Object.keys(r.list).find((x) => x.includes("2026-08-14"))!, d = mk([], { ...r, list: { ...r.list, [k]: { ...r.list[k]!, off: true } } });
  assert.deepEqual(divMissing(d).map((x) => x.x.d), ["2026-07-03"]); assert.equal(divRows(d).find((x) => x.key === k)!.state, "off");
  assert.equal(likelyDay(d, r.list[k]!), "2026-09-18"); assert.equal(likelyDay(d, { ...r.list[k]!, d: "2026-12-18" }), "2026-12-29");
});
