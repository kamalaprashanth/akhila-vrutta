// Dividends by year in the new design (31 Dec 2026): Indian and US together, each in its tax year.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { divYears } from "../../app/modules/money/calc/divyears.ts";

const cats = [{ id: "dv", name: "Dividend", type: "income" }], hold = { id: "h1", name: "Malabar Bank", type: "Stock" };
const md = (txns: unknown[], settings: unknown[] = []) => new MoneyData({ accounts: [], txns, categories: cats, holdings: [hold], settings } as never, "2026-12-31");
const dv = (id: string, date: string, amount: number, divOf = "h1") => ({ id, type: "income", categoryId: "dv", note: "Dividend", date, amount, divOf });
test("each dividend is in its own tax year, the latest first, and adds up", () => {
  const Y = divYears(md([dv("a", "2026-12-12", 9600), dv("b", "2026-03-31", 5000), dv("c", "2026-05-05", 12000)], [{ id: "udiv:1", date: "2026-09-20", usd: 2, rate: 88, usTax: 0.5, hold: "h2" }]));
  assert.deepEqual(Y.map((y) => [y.fy, y.total, y.rows.map((r) => r.id)]), [[2026, 9600 + 17600 + 12000, ["a", "udiv:1", "c"]], [2025, 5000, ["b"]]]);
  assert.equal(Y[0]!.from, 2);
});
test("no dividends: this year, empty", () => assert.deepEqual(divYears(md([])).map((y) => [y.fy, y.total, y.rows.length]), [[2026, 0, 0]]));
