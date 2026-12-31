// Year in review (approved 31 Dec 2026): a year in a page. Made-up figures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { monthFigures } from "../../app/modules/money/calc/insights.ts";
import { reviewLines, yearReview } from "../../app/modules/money/calc/yearreview.ts";

const cats = [{ id: "sal", name: "Salary", kind: "income" }, { id: "rent", name: "Rent", kind: "expense" }, { id: "gift", name: "Gifts", kind: "expense" }, { id: "food", name: "Food", kind: "expense" }];
let n = 0; const tx = (date: string, type: string, amount: number, categoryId: string, note = "") => ({ id: `t${++n}`, date, type, amount, categoryId, note, accountId: "b" });
const mm = (m: number) => String(m).padStart(2, "0");
const year = (y: number, food: number) => Array.from({ length: 12 }, (_, i) => [tx(`${y}-${mm(i + 1)}-01`, "income", 10000000, "sal"), tx(`${y}-${mm(i + 1)}-02`, "expense", 2200000, "rent", `Rent ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][i]}`), tx(`${y}-${mm(i + 1)}-09`, "expense", food, "food", `Shop ${i % 2 ? "a" : "b"}`)]).flat();
const md = (txns: unknown[], today = "2026-12-31") => new MoneyData({ accounts: [{ id: "b", name: "Bank", type: "bank", main: true, opening: 0 }], txns, categories: cats } as never, today);

test("the year's totals are its months' added up, and its parts add up to what was spent", () => {
  const d = md([...year(2025, 900000), ...year(2026, 1000000), tx("2026-10-18", "expense", 2800000, "gift", "Festival gifts")]), r = yearReview(d, 2026);
  assert.equal(r.in, 120000000); assert.equal(r.spent, 12 * 3200000 + 2800000); assert.equal(r.kept, r.in - r.spent);
  assert.equal(r.spent, r.months.reduce((s, m) => s + monthFigures(d, m).expense, 0)); assert.equal(r.catTotal, r.spent);
  assert.deepEqual([r.heavy!.ym, r.heavy!.cat], ["2026-10", "gift"]); assert.equal(r.light!.v, 3200000); assert.notEqual(r.best, "2026-10");
  assert.deepEqual([r.day!.d, r.day!.v], ["2026-10-18", 2800000]);
  assert.equal(r.before!.spent, 12 * 3100000); assert.equal(r.before!.cats.get("food"), 12 * 900000);
});
test("what's paid every month isn't one of the largest things; one purchase is", () => {
  const d = md([...year(2026, 1000000), tx("2026-03-14", "expense", 1450000, "food", "Water purifier")]);
  assert.deepEqual(yearReview(d, 2026).large.map((x) => x.note), ["Water purifier"]);
});
test("this year stops at this month, and is set against the same months of last year", () => {
  const r = yearReview(md([...year(2025, 900000), ...year(2026, 1000000).filter((t) => t.date <= "2026-03-15")], "2026-03-15"), 2026);
  assert.equal(r.months.length, 3); assert.equal(r.whole, false); assert.equal(r.before!.in, 30000000); assert.notEqual(r.light?.ym, "2026-03", "a month still going isn't the lightest");
});
test("a year with nothing in it, and one still to come", () => { const d = md([]); assert.equal(yearReview(d, 2026).any, false); assert.equal(yearReview(d, 2027).any, false); assert.equal(yearReview(d, 2027).months.length, 0); });
test("its PDF says the same figures", () => {
  const r = yearReview(md(year(2026, 1000000)), 2026), L = reviewLines(r, { rs: (v) => String(v), cat: (k) => k, month: (m) => m, day: (x) => x });
  assert.equal(L.find(([k]) => k === "Spent")![1], String(r.spent)); assert.ok(L.find(([k]) => k === "Month by month")![1].split("\n").length === 12);
});
