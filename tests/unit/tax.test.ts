// The year's income tax and reading a payslip, worked out by hand (26 Dec 2026). All figures are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { payYear, readSlip, salarySlab } from "../../app/modules/money/calc/salary.ts";
import { advanceDue, interestYear, regimeTax, taxYear } from "../../app/modules/money/calc/tax.ts";
import { slabOf } from "../../app/modules/money/calc/gains.ts";

const D = (x: object, today = "2026-12-26"): MoneyData => new MoneyData(x as never, today), L = 10000000, none = { st20: 0, slab: 0, ltFree: 0, lt: 0 };
const near = (a: number, b: number, by = 100): void => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const slip = (ym: string, gross: number, more = {}) => ({ id: `pay:${ym}`, gross: gross * 100, epf: 720000, pt: 20000, tds: 1111100, other: 0, bonus: 0, src: "pdf", ...more });

test("new regime: slabs, the rebate up to ₹12 lakh, and the relief just above it", () => {
  assert.equal(regimeTax(12 * L, none, false).tax, 0);
  near(regimeTax(12.1 * L, none, false).tax, 1040000);           // ₹10,000 above: tax is that ₹10,000, and cess
  near(regimeTax(13 * L, none, false).tax, 7800000);             // 60,000 + 15,000, and cess
  near(regimeTax(24 * L, none, false).tax, 31200000); near(regimeTax(30 * L, none, false).tax, 49920000);
});
test("old regime: ₹5 lakh rebate and 5, 20, 30%", () => {
  assert.equal(regimeTax(5 * L, none, true).tax, 0); near(regimeTax(10 * L, none, true).tax, 11700000); near(regimeTax(15 * L, none, true).tax, 27300000);
});
test("gains: 20% and 12.5% on top, never covered by the rebate, but by an unused no-tax slab", () => {
  near(regimeTax(11 * L, { ...none, st20: 5000000 }, false).tax, 1040000);
  near(regimeTax(2 * L, { ...none, st20: 25000000 }, false).tax, 1040000);     // ₹2 lakh of the free ₹4 lakh is left for it
  near(regimeTax(20 * L, { ...none, ltFree: 22500000 }, false).tax, 20800000 + 1300000);
});
test("the approved example: ₹18,16,000 salary, interest, dividends and gains", () => {
  // 1,43,000 a month and a ₹1,00,000 bonus in September
  const cats = [{ id: "i", name: "Interest", kind: "income" }, { id: "dv", name: "Dividends", kind: "income" }], t = (id: string, categoryId: string, rs: number, date = "2026-08-01", more = {}) => ({ id, type: "income", categoryId, amount: rs * 100, date, accountId: "b", ...more });
  const d = D({ accounts: [{ id: "b", name: "Bank", type: "bank" }], categories: cats, holdings: [{ id: "u", type: "US Stocks", name: "ETF", ccy: "USD" }],
    settings: [slip("2026-08", 143000), slip("2026-09", 243000, { bonus: 10000000, tds: 3191300 }), slip("2026-11", 143000), { id: "udiv:1", hold: "u", date: "2026-09-18", usd: 100, usTax: 25, rate: 97.54 }],
    txns: [t("1", "i", 18400), t("2", "dv", 1800)],
    trades: [{ id: "a", broker: "Kite", sym: "X", isin: "X", date: "2024-01-01", side: "buy", qty: 1, price: 1000 }, { id: "b", broker: "Kite", sym: "X", isin: "X", date: "2026-07-01", side: "sell", qty: 1, price: 65000 }, { id: "c", broker: "Kite", sym: "Y", isin: "Y", date: "2026-05-01", side: "buy", qty: 1, price: 1000 }, { id: "e", broker: "Kite", sym: "Y", isin: "Y", date: "2026-07-01", side: "sell", qty: 1, price: 23000 }] });
  const T = taxYear(d, 2026, () => 0);
  assert.equal(T.salary, 181600000); assert.equal(T.usDiv, 975400); assert.equal(T.slips, 3); assert.equal(T.est, 9);
  near(T.newTax, 16493400, 200); near(T.credit, 86600, 200); assert.equal(T.best, "new");
  assert.equal(T.tds, 1111100 * 11 + 3191300); near(T.left, T.newTax - T.tds - T.credit, 1);
  assert.equal(salarySlab(d, 2026), 0.2); assert.equal(slabOf(d), 0.2);
});
test("months: an estimate drops the bonus and its extra tax; March stays in its year; the bank is matched", () => {
  const d = D({ settings: [slip("2026-09", 243000, { bonus: 10000000, tds: 3191300 }), slip("2026-11", 143000)], categories: [{ id: "s", name: "Salary", kind: "income" }],
    txns: [{ id: "x", type: "income", categoryId: "s", amount: 12448900, date: "2026-12-01" }] }), M = payYear(d, 2026), at = (ym: string) => M.find((m) => m.ym === ym)!;
  assert.equal(M.length, 12); assert.equal(M[11]!.ym, "2027-03"); assert.equal(at("2026-10").gross, 14300000); assert.equal(at("2026-10").tds, 1111100); assert.equal(at("2026-10").kind, "estimate");
  assert.equal(at("2026-11").net, 12448900); assert.equal(at("2026-11").bank, 12448900);
  assert.equal(payYear(D({}), 2026).length, 0);
});
test("an expected bonus counts once, and its tax is taken as cut from it", () => {
  const base = [slip("2026-11", 143000)], a = taxYear(D({ settings: base }), 2026, () => 0), b = taxYear(D({ settings: [...base, { id: "bonus:2027-03", amount: 5000000 }] }), 2026, () => 0);
  assert.equal(b.salary - a.salary, 5000000); near(b.newTax - a.newTax, 1040000, 200); near(b.left, a.left, 200);
  const c = taxYear(D({ settings: [...base, { id: "bonus:2027-03", amount: 5000000 }, slip("2027-03", 193000, { bonus: 5000000 })] }), 2026, () => 0); assert.equal(c.salary, b.salary);
});
test("a month with no salary counts nothing", () => {
  const d = D({ settings: [slip("2026-11", 100000), { id: "pay:2026-04", gross: 0, src: "hand" }] }); assert.equal(payYear(d, 2026)[0]!.kind, "none"); assert.equal(taxYear(d, 2026, () => 0).salary, 110000000);
});
test("interest: only this tax year's, by account", () => {
  const t = (id: string, date: string, accountId: string) => ({ id, type: "income", categoryId: "i", amount: 100, date, accountId });
  const d = D({ accounts: [{ id: "a", type: "bank" }, { id: "b", type: "bank" }], categories: [{ id: "i", name: "Interest", kind: "income" }], txns: [t("1", "2026-04-01", "a"), t("2", "2026-05-01", "a"), t("3", "2026-03-31", "a"), t("4", "2026-06-01", "b")] });
  assert.deepEqual(interestYear(d, 2026).map((r) => [r.acc, r.got]), [["a", 200], ["b", 100]]);
});
test("one category for interest and dividends: each entry counts once", () => {
  const t = (id: string, note: string, more = {}) => ({ id, type: "income", categoryId: "m", amount: 10000, date: "2026-06-01", accountId: "a", note, ...more });
  const d = D({ accounts: [{ id: "a", type: "bank" }], holdings: [{ id: "h", type: "Stock", name: "ITC" }], categories: [{ id: "m", name: "Interest & dividend", kind: "income" }], txns: [t("1", "Slice interest"), t("2", ""), t("3", "ITC dividend"), t("4", "", { divOf: "h" }), t("5", "ITC")] }), T = taxYear(d, 2026, () => 0);
  assert.equal(T.interest, 20000); assert.equal(T.indDiv, 30000);
});
test("advance tax dates", () => { assert.deepEqual(advanceDue(D({}), 2026), { date: "2027-03-15", share: 1 }); assert.equal(advanceDue(D({}, "2026-06-16"), 2026).date, "2026-09-15"); assert.equal(advanceDue(D({}, "2027-03-16"), 2026).date, ""); });

const want = { ym: "2026-11", gross: 14300000, epf: 720000, pt: 20000, tds: 1111100, net: 12448900, other: 0, sure: true };
const same = (l: string[], w: object = want): void => { const r = readSlip(l) as unknown as Record<string, unknown>; for (const [k, v] of Object.entries(w)) assert.equal(r[k], v, `${k}: ${String(r[k])}`); };
test("payslips: earnings and deductions side by side, with yearly columns", () => {
  same(["Payslip for the month of November 2026", "PF Account No | KN/BNG/12345/678 | UAN | 100200300400", "Earnings | Amount | YTD | Deductions | Amount | YTD", "Basic | 60,000.00 | 4,80,000.00 | Provident Fund | 7,200.00 | 57,600.00", "HRA | 30,000.00 | 2,40,000.00 | Professional Tax | 200.00 | 1,600.00", "Special Allowance | 53,000.00 | 4,24,000.00 | Income Tax | 11,111.00 | 88,888.00", "Gross Earnings | 1,43,000.00 | 11,44,000.00 | Total Deductions | 18,511.00 | 1,48,088.00", "Net Pay | 1,24,489.00"]);
});
test("payslips: one label a line, ₹ signs, words after the numbers, employer's PF not taken", () => {
  same(["Pay Period: Nov-2026", "Gross Salary ₹ 1,43,000", "Employer PF Contribution ₹ 9,999", "EPF Contribution ₹ 7,200", "Prof. Tax ₹ 200", "TDS ₹ 11,111", "Total Deductions ₹ 18,511", "Net Salary Payable: ₹1,24,489 (Rupees One Lakh Twenty Four Thousand Only)"]);
});
test("payslips: a yearly tax sheet first doesn't confuse it; other deductions are what's left", () => {
  same(["Payslip November 2026", "Gross Salary | 17,16,000.00 | Taxable Income | 16,41,000.00", "Gross Pay | 1,43,000.00 | Gross Deductions | 19,511.00", "PF | 7,200.00", "Professional Tax | 200.00", "Income Tax | 11,111.00", "Net Pay | 1,23,489.00"], { ...want, net: 12348900, other: 100000 });
});
test("payslips: figures that don't add up are never called sure; no figures, nothing", () => {
  assert.equal(readSlip(["November 2026", "Gross Pay | 1,43,000", "Total Deductions | 500", "Net Pay | 1,24,489"]).sure, false);
  assert.equal(readSlip(["Hello"]).gross, undefined); assert.equal(readSlip([]).sure, false);
});
