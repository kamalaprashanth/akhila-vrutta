// Dividends from Console's file (29 Dec 2026), matched with the bank's entries and counted once for tax. Made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { divMissing, divRec, divRows, divTax, likelyDay, readDivs, takeDivs, divTwice } from "../../app/modules/money/calc/kitediv.ts";
import { addedFromKite, effectOf, takeBack } from "../../app/modules/money/calc/kiteadded.ts";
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

test("older history: under Stocks, by a word of its own or the wrong stock's name; none is offered as missing", () => {
  const S = { ...base, categories: [...base.categories, { id: "st", name: "Stocks", kind: "income" }, { id: "fd", name: "Food", kind: "income" }] }, h = (id: string, date: string, amount: number, note: string, o: object = {}) => inc(id, date, amount, { note, categoryId: "st", hist: true, ...o });
  const F2 = [H, ["ALPHA", AA, "2026-05-10", 40, 2, 80], ["ALPHA", AA, "2026-08-14", 40, 3, 120], ["BETA", BB, "2026-07-03", 10, 9, 90]], r0 = takeDivs(divRec(new MoneyData({} as never, "2026-12-29")), readDivs(F2)!, "2026-12-29").rec, k = (x: string) => Object.keys(r0.list).find((y) => y.includes(x))!;
  const D = (txns: object[], r: object = r0) => new MoneyData({ ...S, txns, settings: [r] } as never, "2026-12-29"), ids = (d: MoneyData) => Object.fromEntries(divRows(d).map((r) => [r.x.d, r.tx?.id]));
  // May's he picked himself: its word, "Zeta", then names August's, with tax taken; July's is noted under Alpha's name
  const T = [h("m", "2026-06-01", 8000, "zeta"), h("a", "2026-08-30", 11500, "Zeta"), h("b", "2026-08-01", 9000, "Alpha Ltd")], r = { ...r0, list: { ...r0.list, [k("2026-05-10")]: { ...r0.list[k("2026-05-10")]!, pin: "m" } } };
  assert.deepEqual(ids(D(T, r)), { "2026-05-10": "m", "2026-08-14": "a", "2026-07-03": "b" }); assert.equal(divMissing(D(T, r)).length, 0);
  assert.equal(ids(D([h("x", "2026-08-01", 9000, "", { categoryId: "fd" })]))["2026-07-03"], undefined, "not from any category");
  // recorded all the same: found, taken out, and his own is matched again
  const w = { ...r0, list: { ...r0.list, [k("2026-07-03")]: { ...r0.list[k("2026-07-03")]!, pin: "K" } } }, d = D([T[2]!, inc("K", "2026-08-07", 9000, { note: "Beta dividend", src: "kite", hist: true })], w); assert.equal(divTwice(d).get("K")?.id, "b");
  const A = addedFromKite(d); assert.deepEqual(A.map((x) => [x.id, x.group, x.tick]), [["K", "twice", true]]); assert.deepEqual(effectOf(d, A), []); const R = takeBack(d, A); assert.deepEqual([R.out, R.kept, R.twice], [0, 0, 1]);
  const after = D([T[2]!, R.ops[0]!.r], w); assert.equal(ids(after)["2026-07-03"], "b"); assert.equal(addedFromKite(after).length, 0);
  assert.equal(divTwice(D([inc("K", "2026-08-07", 9000, { src: "kite", hist: true })], w)).size, 0, "one that only the app has stays");
});

test("a REIT pays more than its dividend part; an entry that names another stock, to the paisa, is that one's though picked", () => {
  const F3 = [H, ["EMBASSY", "", "2026-11-10", 20, 2.5, 50], ["OMEGA#", "", "2026-06-12", 5, 14, 70], ["EMBASSY", "", "2026-05-20", 28, 2.5, 70], ["ACME", "", "2026-05-20", 10, 10, 100]], r0 = takeDivs(divRec(new MoneyData({} as never, "2026-12-29")), readDivs(F3)!, "2026-12-29").rec, k = Object.keys(r0.list).find((x) => x.startsWith("EMBASSY:2026-05"))!;
  const d = new MoneyData({ ...base, categories: [{ id: "st", name: "Stocks", kind: "income" }], settings: [{ ...r0, list: { ...r0.list, [k]: { ...r0.list[k]!, pin: "i" } } }], txns: [["n", "2026-11-24", 5600, "EMBASSY-RR"], ["i", "2026-07-15", 7000, "Omega"], ["m", "2026-05-29", 8000, "Embassy"], ["c", "2026-06-02", 13000, "Acme"]].map(([id, date, amount, note]) => ({ ...inc(String(id), String(date), Number(amount)), note, categoryId: "st", hist: true })) } as never, "2026-12-29");
  assert.deepEqual(divRows(d).map((r) => [r.x.sym, r.tx?.id, r.tds]), [["EMBASSY", "n", 0], ["OMEGA#", "i", 0], ["EMBASSY", "m", 0], ["ACME", undefined, 0]]);
});
