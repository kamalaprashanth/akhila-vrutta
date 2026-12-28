// EPF and tax, worked out by hand (28 Dec 2026). All figures are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { epfCalc, type Holding } from "../../app/modules/money/calc/invest.ts";
import { epfShare, service, slipCheck, withdraw } from "../../app/modules/money/calc/epftax.ts";
import { extraTax, taxYear } from "../../app/modules/money/calc/tax.ts";
import { addM } from "../../app/modules/money/calc/dates.ts";

const NEW = "ABCDE12345670000012345", OLD = "FGHIJ76543210000054321", R = 100;
const conts = (from: string, n: number, emp = 9000, er = 7750) => Array.from({ length: n }, (_, i) => { const wm = addM(from as never, i); return { k: "cont", wm, d: `${addM(wm, 1)}-08`, emp: emp * R, er: er * R, eps: 1250 * R }; });
const fyOf = (d: string): number => (+d.slice(5, 7) >= 4 ? +d.slice(0, 4) : +d.slice(0, 4) - 1);
/** Books by year out of rows, each closing where it should. */
function books(rows: { d: string; emp: number; er: number; eps: number; k: string }[], ob = [0, 0, 0]) {
  const fys: Record<string, unknown> = {}; let b = [...ob];
  for (const y of [...new Set(rows.map((r) => fyOf(r.d)))].sort()) { const L = rows.filter((r) => fyOf(r.d) === y), o = [...b]; for (const r of L) { const s = r.k === "dr" ? -1 : 1; b = [b[0]! + s * r.emp, b[1]! + s * r.er, b[2]! + s * r.eps]; } fys[y] = { ob: o, close: [...b], rows: L }; }
  return { est: "MADE UP COMPANY", fys };
}
const mk = (epf: object, settings: object[] = [], today = "2026-12-28") => { const h = { id: "e", type: "EPF", name: "EPF", epf: { rate: 8.25, raise: 0, retireAge: 58, ...epf } } as unknown as Holding, d = new MoneyData({ holdings: [h], settings } as never, today); return { d, h, e: epfCalc(d, h)! }; };

test("under the limit: nothing is taxed, and the year is counted to March", () => {
  const { e } = mk({ books: { [NEW]: books(conts("2025-04", 19)) } });   // April 2025 to October 2026
  const X = epfShare(e, 2026);
  assert.deepEqual([X.done, X.doneN, X.dueN, X.total, X.over, X.interest], [8 * 9000 * R, 8, 4, 12 * 9000 * R, 0, 0]);   // wage months March to February
});
test("over the limit: the interest on what's over, this year and every year after", () => {
  const { e, d } = mk({ books: { [NEW]: books(conts("2025-03", 12, 30000)) }, expected: false });   // ₹3,60,000 credited April 2025 to March 2026
  // the limit is crossed in the ninth month (₹20,000), then ₹30,000 in each of three: it earns from the month after
  const i1 = ((20000 + 50000 + 80000) * 0.0825) / 12, i2 = (110000 + i1) * 0.0825;
  const a = epfShare(e, 2025), b = epfShare(e, 2026);
  assert.equal(a.over, 110000 * R); assert.ok(Math.abs(a.interest - i1 * R) < 2, `${a.interest}`); assert.ok(Math.abs(b.interest - i2 * R) < 2, `${b.interest}`);
  assert.equal(b.total, 0); assert.equal(taxYear(d, 2026, () => 0).epfInt, b.interest);
});
test("service: member IDs joined by a transfer, one not moved left out, and a date joined", () => {
  const a = conts("2017-08", 50), tin = { k: "tin", d: "2021-12-10", emp: 450000 * R, er: 387500 * R, eps: 0, from: OLD }, b = conts("2021-10", 62);
  const moved = mk({ books: { [OLD]: books(a), [NEW]: books([...b, tin]) } }), S = service(moved.d, moved.h, moved.e);
  assert.deepEqual([S.months, S.five, S.past, S.parts.map((p) => p.months), S.left.length, S.earlier], [112, "2022-08", true, [50, 62], 0, false]);
  const not = mk({ books: { [OLD]: books(a), [NEW]: books(b.slice(0, 40)) }, expected: false }, [], "2025-02-20"), T = service(not.d, not.h, not.e);
  assert.deepEqual([T.months, T.past, T.five, T.left.map((p) => p.acc)], [40, false, "2026-10", [OLD]]);
  const j = mk({ books: { [NEW]: books(b, [100 * R, 100 * R, 0]) }, joined: "2019-06-15" }), J = service(j.d, j.h, j.e);
  assert.deepEqual([J.months, J.five], [28 + 62, "2024-06"]); assert.equal(service(j.d, { ...j.h, epf: { ...j.h.epf, joined: "" } }, j.e).earlier, true);
});
test("taking money out: free after five years; before that your own money isn't taxed", () => {
  const old = mk({ books: { [NEW]: books(conts("2020-04", 80)) }, dob: "1990-12-10" }), W = withdraw(old.d, old.h, old.e, 300000 * R);
  assert.deepEqual([W.tax, W.keep, W.free, W.left], [0, 300000 * R, true, old.e.epfBal - 300000 * R]);
  assert.ok(Math.abs(W.later! / R - 300000 * 1.0825 ** W.years) < 1 && W.years === 22);
  assert.equal(withdraw(old.d, old.h, old.e, 1e12).amt, Math.floor((old.e.epfBal * 0.75) / 100) * 100);
  const y = mk({ books: { [NEW]: books(conts("2024-04", 30, 10000, 10000)) }, manual: [{ id: "i", k: "int", fy: 2024, emp: 30000 * R, er: 30000 * R }] }, [{ id: "tax", slab: 30 }]), Y = withdraw(y.d, y.h, y.e, 100000 * R);
  assert.equal(Y.own + Y.ownInt + Y.er, Y.amt); assert.ok(Math.abs(Y.own - 100000 * R * (300000 / 660000)) < 200); assert.equal(Y.tax, Math.round((Y.amt - Y.own) * 0.3 * 1.04));
});
test("extra tax on top of the year's salary", () => {
  const pay = { id: "pay:2026-08", gross: 14300000, epf: 900000, pt: 0, tds: 0, other: 0, src: "pdf" }, { d } = mk({ books: { [NEW]: books(conts("2025-04", 19)) } }, [pay]);
  assert.equal(extraTax(d, 2026, 100000 * R), Math.round(100000 * R * 0.2 * 1.04));   // ₹16.41 lakh of income: the 20% part
  assert.equal(extraTax(mk({ books: { [NEW]: books(conts("2025-04", 19)) } }).d, 2026, 1), undefined);
});
test("a withdrawal typed by hand and one in the passbook: counted once until he says they differ", () => {
  const rows = [...conts("2025-04", 19), { k: "dr", d: "2026-11-04", emp: 30000 * R, er: 20000 * R, eps: 0, note: "Claim PARA 68B" }], m = (more = {}) => ({ id: "w", k: "wd", d: "2026-11-01", emp: 50000 * R, er: 0, note: "For housing", ...more });
  const bal = mk({ books: { [NEW]: books(rows) } }).e.epfBal, t = (x: object) => mk({ books: { [NEW]: books(rows) }, manual: [x] }).e;
  assert.deepEqual([t(m()).epfBal, t(m()).twins.length], [bal, 1]);
  assert.deepEqual([t(m({ same: "yes" })).epfBal, t(m({ same: "yes" })).twins.length], [bal, 0]); assert.ok(t(m({ same: "yes" })).rows.some((r) => r.note === "Claim PARA 68B: For housing"));
  assert.deepEqual([t(m({ same: "no" })).epfBal, t(m({ same: "no" })).twins.length], [bal - 50000 * R, 0]);
  assert.equal(t(m({ d: "2026-06-01" })).twins.length, 0); assert.equal(t(m({ emp: 80000 * R })).epfBal, bal - 80000 * R);   // another day, another amount: both count
});
test("payslips against the passbook", () => {
  const rows = conts("2026-04", 7).filter((r) => r.wm !== "2026-08").map((r) => (r.wm === "2026-09" ? { ...r, emp: 14000 * R } : r.wm === "2026-06" ? { ...r, emp: 8000 * R } : r)), p = (ym: string, other = 0) => ({ id: `pay:${ym}`, gross: 9000000, epf: 900000, pt: 0, tds: 0, other, src: "pdf" });
  const { d, h, e } = mk({ books: { [NEW]: books(rows) }, expected: false }, [p("2026-05"), p("2026-06"), p("2026-08"), p("2026-09", 500000), p("2026-10"), p("2026-11")]);
  assert.deepEqual(slipCheck(d, h, e).map((r) => [r.ym.slice(5), r.st]), [["11", "wait"], ["10", "ok"], ["09", "vpf"], ["08", "missing"], ["07", "noslip"], ["06", "less"], ["05", "ok"], ["04", "noslip"]]);
  assert.equal(slipCheck(d, { ...h, epf: { ...h.epf, got: "2026-12-28" } }, e)[0]!.st, "missing");   // fetched after it was due
});
