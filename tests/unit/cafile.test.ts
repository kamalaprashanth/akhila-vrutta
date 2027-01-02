// The CA's file and the return's details (approved 2 Jan 2027). Made-up figures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { boxOf, caFile, interestLines } from "../../app/modules/money/calc/cafile.ts";
import { afterLoss, freeIncome, isPpf } from "../../app/modules/money/calc/taxdetails.ts";
import { fileParts } from "../../app/modules/money/calc/taxfile.ts";
import { taxYear } from "../../app/modules/money/calc/tax.ts";
import { payYear, readSlip } from "../../app/modules/money/calc/salary.ts";
import { tablePdf } from "../../app/modules/records/pdf.ts";
import { XL } from "../../app/modules/money/ui/xlsxw.ts";

const cats = [{ id: "in", name: "Interest", kind: "income" }, { id: "bo", name: "Bonds", parentId: "in", kind: "income" }, { id: "pf", name: "PPF", parentId: "in", kind: "income" }, { id: "gi", name: "Gift Received", kind: "income" }];
const inc = (id: string, date: string, amount: number, categoryId: string, accountId = "b", note = "") => ({ id, type: "income", date, amount, categoryId, accountId, note });
const pay = (ym: string, more = {}) => ({ id: `pay:${ym}`, gross: 10220000, bonus: 0, epf: 600000, pt: 20000, tds: 500000, other: 0, meal: 220000, src: "hand", ...more });
const all = (fy: number) => Array.from({ length: 12 }, (_, i) => pay(`${i < 9 ? fy : fy + 1}-${String(((i + 3) % 12) + 1).padStart(2, "0")}`));
const md = (txns: unknown[], settings: unknown[] = [], today = "2026-12-31") => new MoneyData({ accounts: [{ id: "b", name: "Bank", type: "bank", main: true, opening: 0 }, { id: "p", name: "PPF", type: "invest", opening: 0 }], txns, categories: cats, holdings: [], settings } as never, today);
const T = (d: MoneyData, fy = 2025) => taxYear(d, fy, () => 0);

test("the meal card is taxed in the new regime until 2025-26, and free from 2026-27", () => {
  const all = (fy: number) => Array.from({ length: 12 }, (_, i) => pay(`${i < 9 ? fy : fy + 1}-${String(((i + 3) % 12) + 1).padStart(2, "0")}`, { gross: 20220000 })), no = (r: ReturnType<typeof pay>) => ({ ...r, gross: r.gross - 220000, meal: 0 }), plain = (r: ReturnType<typeof pay>) => ({ ...r, meal: 0 });
  const a = md([], all(2025)), b = md([], all(2025).map(no)), c = md([], all(2025).map(plain)), n = md([], all(2026), "2027-04-02"), m = md([], all(2026).map(no), "2027-04-02");
  assert.equal(T(a).newTax, T(c).newTax); assert.ok(T(a).newTax > T(b).newTax); assert.equal(T(a).oldTax, T(b).oldTax); assert.equal(T(a).best, "new"); assert.equal(T(a).meal, 0); assert.equal(T(a).card, 2640000);
  assert.equal(T(n, 2026).newTax, T(m, 2026).newTax); assert.equal(T(n, 2026).meal, 2640000); assert.equal(T(n, 2026).salary - T(n, 2026).meal, T(m, 2026).salary); assert.equal(payYear(a, 2025)[0]!.net, payYear(b, 2025)[0]!.net);
  assert.ok(caFile(a, 2025, T(a)).checks.some((x) => x.what === "Meal card")); assert.ok(!caFile(n, 2026, T(n, 2026)).checks.some((x) => x.what === "Meal card"));
  const s = readSlip(["Payslip Mar 2026", "Total Earnings | 1,02,200.00", "PF Employee | 6,000.00", "Professional Tax | 200.00", "Sodexo | 2,200.00", "Total Income Tax | 5,000.00", "Total Deductions | 13,400.00", "Net Salary Payable | 88,800.00"]); assert.equal(s.meal, 220000); assert.equal(s.other, 0); assert.ok(s.sure);
});
test("PPF interest isn't taxed, by its category or its account, and is listed apart", () => {
  const d = md([inc("a", "2025-07-01", 100000, "in"), inc("b", "2026-03-31", 4900000, "in", "p"), inc("c", "2026-03-31", 50000, "pf")]);
  assert.equal(T(d).interest, 100000); assert.deepEqual(freeIncome(d, 2025).map((x) => x.v), [4900000, 50000]); assert.ok(isPpf(d, { categoryId: "pf" })); assert.ok(!isPpf(d, { categoryId: "in", accountId: "b" }));
});
test("tax cut from bond interest is added back to the income and comes off the tax", () => {
  const t0 = T(md([inc("a", "2025-12-12", 90000, "bo")], all(2025))), d = md([inc("a", "2025-12-12", 90000, "bo")], [...all(2025), { id: "taxcut:1", kind: "bond", from: "Test Finance", tan: "BLRA12345B", date: "2025-12-12", income: 100000, tax: 10000 }]), t = T(d);
  assert.equal(t.interest, t0.interest + 10000); assert.equal(t.other, 10000); const L = interestLines(d, 2025); assert.equal(L.reduce((a, x) => a + x.full, 0), t.interest); assert.equal(L.reduce((a, x) => a + x.got, 0), 90000);
});
test("tax you paid comes off, in its own year only", () => { const r = { id: "taxpaid:1", kind: "self", fy: 2025, date: "2026-07-06", amount: 700000 }; assert.equal(T(md([], [...all(2025), r])).advance, 700000); assert.equal(T(md([], [...all(2025), r]), 2026).advance, 0); });
test("a bond sold counts as a gain of its kind, by when it was held", () => {
  const sale = (bought: string) => ({ id: "taxsale:1", name: "Test bond", bought, sold: "2025-07-01", cost: 1000000, got: 1030000, listed: true });
  assert.equal(T(md([], [...all(2025), sale("2025-01-01")])).gains.slab, 30000); assert.equal(T(md([], [...all(2025), sale("2023-01-01")])).gains.lt, 30000); assert.equal(boxOf({ kind: "equity", long: true }), "Schedule 112A, long-term");
});
test("the file has every part, adds up to the tax page, and says what's missing", () => {
  const d = md([inc("a", "2025-07-01", 100000, "in"), inc("b", "2025-07-20", 20000, "in"), inc("g", "2025-08-01", 6000000, "gi")], [...all(2025), { id: "taxsale:1", name: "Test bond", bought: "2025-01-01", sold: "2025-07-01", cost: 1000000, got: 1030000 }]), t = T(d), f = caFile(d, 2025, t), at = (n: string) => f.sheets.find((s) => s.name.startsWith(n))!;
  for (const n of ["Summary", "1 ", "2 ", "2b", "3 ", "3b", "4 ", "5 ", "7 ", "8 ", "9 "]) assert.ok(at(n), n); assert.equal(f.sheets.length, new Set(f.sheets.map((s) => s.name)).size); assert.ok(f.sheets.every((s) => s.name.length <= 31));
  assert.equal(at("1 ").rows.find((r) => r[0] === "Total")![1], t.salary / 100); assert.deepEqual(at("2b").rows[3]!.slice(1), [0, 300, 0, 0, 0, 300]); assert.equal(at("4 ").rows[0]![3], 1200);   // the month's two credits together
  assert.equal(t.interest, 120000); assert.ok(f.checks.some((c) => c.what === "Gifts" && /60,000/.test(c.why))); assert.ok(f.checks.some((c) => c.what === "Employer")); assert.ok(XL.book(f.sheets).length > 2000); assert.ok(f.tables.every((x) => x.rows.flat().every((v) => !/undefined|NaN|\[object/.test(v)))); const pdf = new TextDecoder("latin1").decode(tablePdf("T", "s", f.tables, [["a", "b"]])); assert.ok(pdf.startsWith("%PDF") && /31,?/.test(pdf) && !/NaN|undefined/.test(pdf));
});
test("rent answered no closes the House part", () => { const d = md([], [...all(2025), { id: "taxfile:2025", ans: { rent: "n" } }]); assert.equal(fileParts(d, 2025, T(d)).find((p) => p.id === "house")!.says, "No rent, you said"); assert.equal(fileParts(d, 2025, T(d)).find((p) => p.id === "asks")!.state, "look"); });

test("losses of last year's return come off this year's gains, the highest taxed first", () => {
  const sale = { id: "taxsale:1", name: "Test bond", isin: "", units: 1, bought: "2026-04-10", sold: "2026-06-01", cost: 5000000, got: 7000000, listed: true }, big = all(2026).map((r) => ({ ...r, gross: 20220000 }));
  const a = T(md([], [...big, sale], "2027-04-02"), 2026), none = T(md([], big, "2027-04-02"), 2026), b = T(md([], [...big, sale, { id: "taxdone:2025", lossSt: 2600000, lossLt: 100000 }], "2027-04-02"), 2026);
  assert.ok(a.newTax > none.newTax); assert.equal(b.newTax, none.newTax); assert.equal(b.lossSt, 2000000); assert.equal(b.lossLt, 0); assert.equal(b.gains.slab, 2000000); assert.equal(b.taxGains.slab, 0);
  const d = md([], [...big, sale, { id: "taxdone:2025", lossSt: 2600000 }], "2027-04-02"), g = fileParts(d, 2026, T(d, 2026)).find((p) => p.id === "gains")!.groups.find((x) => /earlier/.test(x.t))!; assert.deepEqual(g.lines.map((l) => l.v), [2000000, 600000]);
  assert.deepEqual(afterLoss({ st20: 100, slab: 0, ltFree: 50, lt: 70 }, { st: 0, lt: 100 }), { b: { st20: 100, slab: 0, ltFree: 20, lt: 0 }, st: 0, lt: 100 });
});
test("interest only the AIS knows is taxed, listed, and changes no balance", () => {
  const t0 = T(md([inc("a", "2025-07-01", 100000, "in")], all(2025))), d = md([inc("a", "2025-07-01", 100000, "in")], [...all(2025), { id: "taxinc:1", kind: "fd", from: "Test Bank", date: "2026-03-31", amount: 50000 }]), t = T(d);
  assert.equal(t.interest - t0.interest, 50000); const L = interestLines(d, 2025); assert.equal(L.reduce((a, x) => a + x.full, 0), t.interest); assert.ok(L.some((x) => x.from === "Test Bank" && x.got === 0));
});
