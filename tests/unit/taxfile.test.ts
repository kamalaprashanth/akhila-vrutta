// File it yourself: an ended year's return, part by part (approved 31 Dec 2026). Made-up figures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { divDays, endedYears, fileParts, spans, whole } from "../../app/modules/money/calc/taxfile.ts";
import { regimeTax, taxYear } from "../../app/modules/money/calc/tax.ts";

const cats = [{ id: "dv", name: "Dividend", type: "income" }, { id: "in", name: "Interest", type: "income" }];
const inc = (id: string, date: string, amount: number, categoryId: string) => ({ id, type: "income", date, amount, categoryId, accountId: "b", ...(categoryId === "dv" ? { divOf: "h", note: "Dividend" } : {}) });
const md = (txns: unknown[], settings: unknown[] = [], today = "2026-12-31") => new MoneyData({ accounts: [{ id: "b", name: "Bank", type: "bank", main: true, opening: 0 }], txns, categories: cats, holdings: [{ id: "h", name: "Malabar Bank", type: "Stock" }], settings } as never, today);
const T = (d: MoneyData, fy = 2025) => taxYear(d, fy, () => 0);

test("only years that have ended, from 2025-26, are offered", () => {
  assert.deepEqual(endedYears(md([])), [2025]); assert.deepEqual(endedYears(md([], [], "2027-04-01")), [2026, 2025]); assert.deepEqual(endedYears(md([], [], "2026-03-31")), []);
});
test("the five spans cover the year, a day after a day", () => {
  const S = spans(2025); assert.equal(S[0]![0], "2025-04-01"); assert.equal(S[4]![1], "2026-03-31");
  for (let i = 1; i < 5; i++) assert.equal(Date.parse(S[i]![0]) - Date.parse(S[i - 1]![1]), 864e5);
});
test("dividends fall in their span, and add up to the tax page's", () => {
  const d = md([inc("a", "2025-06-15", 37000, "dv"), inc("b", "2025-06-16", 64000, "dv"), inc("c", "2026-03-31", 1000, "dv"), inc("e", "2026-04-01", 99900, "dv"), inc("i", "2025-10-01", 6000000, "in")], [{ id: "udiv:1", date: "2025-12-15", usd: 2, rate: 88, usTax: .5, hold: "u" }]), t = T(d), p = fileParts(d, 2025, t).find((x) => x.id === "other")!;
  assert.deepEqual(p.groups[1]!.lines.map((l) => l.v), [37000, 64000, 17600, 0, 1000]);
  assert.equal(divDays(d, 2025).reduce((a, x) => a + x.v, 0), t.indDiv + t.usDiv); assert.equal(p.groups[0]!.lines[0]!.v, 6000000);
});
test("with no payslip the salary part asks for one, and nothing is offered to copy", () => { const d = md([]), p = fileParts(d, 2025, T(d)); assert.equal(p[0]!.state, "look"); assert.equal(p[0]!.groups.length, 0); assert.equal(p.find((x) => x.id === "shares")!.state, "none"); });
test("a part marked as filled in stays so", () => { const d = md([], [{ id: "taxfile:2025", filled: { sal: 1 } }]); assert.deepEqual(fileParts(d, 2025, T(d)).filter((x) => x.filled).map((x) => x.id), ["sal"]); });
test("Copy gives whole rupees", () => { assert.equal(whole(134625), "1346"); assert.equal(whole(134650), "1347"); assert.equal(whole(-27000), "-270"); assert.equal(whole(0), "0"); });
test("2025-26 in the new regime: no tax up to 12 lakh, and the slabs above it", () => { const none = { st20: 0, slab: 0, ltFree: 0, lt: 0 }; assert.equal(regimeTax(120000000, none, false).tax, 0); assert.equal(regimeTax(240000000, none, false).tax, Math.round(30000000 * 1.04)); });
