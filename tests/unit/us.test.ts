// A US broker's statements, what they come to, and what a CA gets (30 Dec 2026). Made-up statements.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MoneyData, type Rec } from "../../app/modules/money/calc/data.ts";
import { holdGains, yearGains, type GHold } from "../../app/modules/money/calc/gains.ts";
import { sbiRate } from "../../app/modules/money/calc/sbi.ts";
import { addMonths, depKey, monthsOf, putUs, readDivs, readUs, US_SITES, usCheck, work, type Cell, type UsMonth, type UsRec } from "../../app/modules/money/calc/us.ts";
import { caPack, caYears, formNo, inrOf } from "../../app/modules/money/calc/usca.ts";
import { caLines, caSheets } from "../../app/modules/money/calc/casheets.ts";
// @ts-expect-error a plain script
import { DIVREPORT, INDSTORY, rows, rowsOf, STORY } from "../e2e/_statement.mjs";

const M = (): UsMonth[] => (STORY as unknown[]).map((s) => readUs(rows(s) as Cell[][])!), S = US_SITES[0]!, near = (a: number, b: number, e = 0.01): void => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const rec = (L = M()): UsRec => { const r = addMonths({ id: "us:ves", name: "Vested", months: {}, dep: {} }, L), d = L[0]!.lines.find((l) => l.k === "in"); if (d) r.dep[depKey(d)] = { bank: "b", inr: 867000, gst: 5000 }; return r; };
const data = (x: Record<string, unknown[]> = {}): MoneyData => new MoneyData({ settings: [], holdings: [], trades: [], txns: [], accounts: [], ...x } as never, "2026-12-06");
const apply = (d: MoneyData, ops: { c: string; r: Rec }[]): MoneyData => { const o: Record<string, Rec[]> = {}; for (const c of ["settings", "holdings", "trades", "txns", "accounts"]) { const m = new Map(d.live<Rec>(c).map((r) => [r.id, r])); for (const p of ops) if (p.c === c) m.set(p.r.id, p.r); o[c] = [...m.values()]; } return data(o); };

test("a statement is read: its cash, its shares and every line", () => {
  const [a, b] = M(); assert.deepEqual([a!.from, a!.to, a!.last, a!.cash], ["2025-01-01", "2025-01-31", 0, 1]); assert.deepEqual(a!.lines.map((l) => l.k), ["in", "buy", "buy", "fee"]);
  assert.equal(a!.hold.ALFA!.q, 2); assert.equal(a!.hold.ALFA!.p, 33); assert.deepEqual([a!.lines[1]!.sym, a!.lines[1]!.q, a!.lines[1]!.p, a!.lines[1]!.amt], ["ALFA", 2, 29.94, -60]); assert.deepEqual(b!.lines.map((l) => [l.k, l.amt]), [["div", 2], ["tax", -0.5]]);
  assert.ok(!a!.lines.some((l) => /Sample Securities/.test(l.text ?? "")), "the page's own words aren't taken in"); assert.equal(readUs([[{ x: 1, v: "Bank statement" }]]), null);
});
test("a line with a code not seen before is known by what it does", () => {
  const one = (t: string, text: string, q: number, a: number): string => readUs(rows({ ym: "2025-01", last: 0, cash: 0, act: [["2025-01-06", "2025-01-06", t, text, q, q ? "1.00" : 0, a]] }) as Cell[][])!.lines[0]!.k;
  assert.equal(one("ZZ1", "ALFA - ALFA MOTORS INC", 1, -1), "buy"); assert.equal(one("ZZ2", "ALFA - ALFA MOTORS INC", -1, 1), "sell"); assert.equal(one("ZZ3", "ALFA - Cash Dividend", 0, 1), "div"); assert.equal(one("ZZ4", "ALFA - Withholding", 0, -1), "tax"); assert.equal(one("ZZ5", "Something", 0, 1), "other");
});
test("months add up; months with nothing in them needn't be there; a missing one is named", () => {
  assert.deepEqual(usCheck(rec()), []); const L = M(); L.splice(1, 1); const x = usCheck(rec(L)); assert.equal(x[0]!.what, "gap"); assert.equal(x[0]!.off, 1.5); assert.equal(x[0]!.from, "2025-02-01");
  const y = M(); y[0]!.cash = 7; assert.ok(usCheck(rec(y)).some((i) => i.what === "cash" && i.off === 6)); assert.equal(monthsOf(addMonths(rec(), M())).length, 4, "a month read again isn't counted twice");
});
test("purchases cost the rupees he paid, and other dollars that day's rate", () => {
  const W = work(data(), rec(), "ves"); assert.deepEqual(W.trades.map((t) => [t.sym, t.side, t.payout]), [["ALFA", "buy", false], ["BETA", "buy", false], ["BETA", "sell", true]]); near(W.trades[0]!.rate, 85); assert.deepEqual(W.divs.map((v) => [v.usd, v.tax]), [[2, 0.5]]); assert.equal(W.splits[0]!.f, 2); assert.equal(W.odd.length, 0);
  const r = rec(); r.dep = {}; near(work(data(), r, "ves").trades[0]!.rate, sbiRate(data(), "2025-01-06")!.rate, 0.001);
});
test("the old figures are replaced, nothing else is, and it can be undone", () => {
  const d = data({ holdings: [{ id: "h1", type: "US Stocks", name: "ALFA (Alfa Motors)", platform: "Vested", px: "us:ALFA", openUnits: 4, openInvested: 999900, usdCost: 60, price: 26, fx: 90, inclTo: "2026-01-01" }, { id: "h2", type: "US Stocks", name: "OTHR", platform: "INDmoney", openUnits: 1 }], trades: [{ id: "t1", broker: "Vested", sym: "ALFA", side: "buy", date: "2025-01-01", qty: 4 }, { id: "t2", broker: "Kite", sym: "ALFA", side: "buy", date: "2025-01-01", qty: 4 }] });
  let i = 0; const P = putUs(d, rec(), S, () => `n${++i}`); assert.deepEqual(P.match, ["ALFA"]); const e = apply(d, P.ops), h = e.byId<GHold>("holdings", "h1")!; assert.equal((h as unknown as { openInvested: number }).openInvested, 510000); assert.deepEqual(e.live("trades").map((t) => t.id).filter((x) => /^t/.test(x)), ["t2"]); assert.deepEqual(e.byId("holdings", "h2"), d.byId("holdings", "h2"));
  const g = holdGains(e, h); near(g.lots[0]!.q, 4); assert.equal(g.undated, 0); near(yearGains(e, 2026).rows[0]!.got, 50 * sbiRate(e, "2026-05-05")!.rate * 100, 1);
  const f = apply(e, P.back); assert.deepEqual(f.byId("holdings", "h1"), d.byId("holdings", "h1")); assert.deepEqual(f.live("trades").map((t) => t.id).sort(), ["t1", "t2"]); assert.equal(f.live("settings").length, 0);
});
test("for the CA: assets by calendar year, income by tax year, at SBI's rates", () => {
  const d = data({ settings: [rec()] }), P = caPack(d, 2025); assert.deepEqual(caYears(d), [2026, 2025]); assert.equal(P.accounts.length, 1); const a = P.accounts[0]!; near(a.close.usd, 2.5 + 96 + 46); assert.equal(a.opened, "2025-01-06"); assert.ok(inrOf(P, a.peak) >= inrOf(P, a.close));
  const l = P.lots.find((x) => x.sym === "ALFA")!; assert.equal(l.first.usd, 60); near(l.close.usd, 96); near(l.divs[0]!.usd, 2); assert.equal(l.sale.length, 0); near(inrOf(P, l.first), 60 * sbiRate(d, "2025-01-06")!.rate); assert.ok(P.rates.every((r) => r.rate > 0));
  assert.deepEqual(P.divs.map((v) => [v.usd, v.tax, v.on]), [[2, 0.5, "2025-05-31"]]); assert.equal(P.gains.length, 0); assert.deepEqual(P.missing, []);
  const Q = caPack(d, 2026); assert.equal(Q.gains.length, 1); assert.equal(Q.gains[0]!.long, false); assert.equal(Q.lots.find((x) => x.sym === "BETA")!.close.usd, 0); near(Q.lots.find((x) => x.sym === "BETA")!.sale[0]!.usd, 50); assert.ok(Q.missing.length); assert.equal(formNo(2025), "Form 67"); assert.equal(formNo(2026), "Form 44");
});
test("the CA's Excel works each rupee out from the rates sheet", () => {
  const P = caPack(data({ settings: [rec()] }), 2025), B = caSheets(P); assert.deepEqual(B.map((s) => s.name), ["Accounts abroad (A2)", "Shares abroad (A3)", "Income (FSI)", "US tax (TR, Form 67)", "SBI rates", "Every transaction", "Notes"]);
  for (const s of B) for (const r of s.rows) assert.equal(r.length <= s.cols.length, true, s.name); const c = B[1]!.rows[0]![9] as { f: string; v: number }; assert.equal(c.f, "ROUND(H2*I2,2)"); assert.match((B[1]!.rows[0]![8] as { f: string }).f, /'SBI rates'!\$C\$\d+/);
  assert.ok(caLines(P).some(([k]) => /Table A3: ALFA/.test(k)));
});
const I = US_SITES.find((s) => s.key === "ind")!, IM = (): UsMonth[] => (INDSTORY as unknown[]).map((s) => readUs(rowsOf(s) as Cell[][])!);
const ir = (L = IM()): UsRec => addMonths({ id: "us:ind", name: "INDmoney", months: {}, dep: {} }, L);
test("INDmoney: both of its layouts are read, and whose statement it is", () => {
  const [a, , b] = IM(); assert.equal(a!.by, "ind"); assert.equal(b!.by, "ind"); assert.equal(a!.who, undefined); assert.match(b!.who!, /IFSC/); assert.deepEqual([b!.from, b!.to, b!.last, b!.cash], ["2026-04-01", "2026-04-30", 0, 2.4]); assert.deepEqual(b!.hold.GAMA, { q: 6.10203, cost: 92, p: 20, name: "Gama Tech ETF" });
  assert.deepEqual(b!.lines.map((l) => [l.k, l.d, l.amt]), [["div", "2026-04-10", 5], ["tax", "2026-04-10", -1.25], ["buy", "2026-04-13", -2], ["fee", "2026-04-30", -0.35], ["other", "2026-04-30", 1]]); assert.equal(M()[0]!.by, "");
});
test("a split written as two lines with an old date is one split, in its own month", () => {
  const b = IM()[1]!, L = b.lines.filter((l) => l.k === "split"); assert.equal(L.length, 1); assert.deepEqual([L[0]!.d, L[0]!.s, L[0]!.q, L[0]!.amt], ["2025-08-01", "2025-08-01", 3, 0]); assert.match(L[0]!.text!, /doesn't give the day/);
  const W = work(data(), ir(), "ind"); assert.equal(W.splits.length, 1); near(W.splits[0]!.f, 2, 1e-9); assert.equal(W.trades.filter((x) => x.side === "buy").length, 3);
});
test("the account's move: what was there isn't new money, and shares shown to two places are exact", () => {
  const r = ir(); assert.deepEqual(usCheck(r), []); const m = r.months["2026-04-01"]!; assert.equal(m.last, 0.7); assert.deepEqual(m.lines.filter((l) => l.k === "other").map((l) => l.amt), [0.3]); near(m.lines.find((l) => l.k === "buy")!.q!, 0.10203, 1e-9);
  assert.deepEqual(addMonths(r, IM()).months, r.months, "read again: the same"); assert.deepEqual(addMonths(ir([IM()[2]!]), IM().slice(0, 2)).months, r.months, "in any order"); assert.equal(work(data(), r, "ind").odd.length, 1);
});
test("a split nobody writes down is seen from the shares", () => {
  const L = IM(); L[1]!.lines = L[1]!.lines.filter((l) => l.k !== "split"); const r = ir(L); assert.deepEqual(usCheck(r), []); near(work(data(), r, "ind").splits[0]!.f, 2, 1e-6);
});
test("INDmoney's Indian shares are left alone, and the CA is told where the account is", () => {
  const r = addMonths({ id: "us:ind", name: "INDmoney", months: {}, dep: {} }, IM()), d = data({ trades: [{ id: "in1", broker: "INDmoney", sym: "NSEONE", side: "buy", date: "2025-01-01", qty: 4 }, { id: "us1", broker: "INDmoney", sym: "GAMA", side: "buy", date: "2025-02-04", qty: 2, ccy: "USD" }] }); const e = apply(d, putUs(d, r, I, () => "n").ops);
  assert.ok(e.live("trades").some((t) => t.id === "in1")); assert.ok(!e.live("trades").some((t) => t.id === "us1")); const P = caPack(e, 2026); assert.match(P.accounts[0]!.who, /IFSC/); assert.match(P.accounts[0]!.at, /GIFT City/); assert.equal(caPack(e, 2025).accounts[0]!.who, "DriveWealth, LLC");
});
test("the Dividends Report names what the statement calls Others", () => {
  const L = readDivs(DIVREPORT as unknown[][])!; assert.equal(L.length, 4); assert.deepEqual(L[1], { d: "2026-03-27", sym: "GAMA", name: "Gama Tech ETF", g: 0.4, t: 0.1 }); assert.equal(readDivs([["Holdings Report"], ["Symbol", "Name"]]), null);
  const r = addMonths({ ...ir(), divs: L }, []), m = r.months["2026-04-01"]!; assert.deepEqual(usCheck(r), []); assert.ok(!m.lines.some((l) => l.k === "other")); assert.deepEqual(m.lines.filter((l) => l.d === "2026-03-27").map((l) => [l.k, l.amt, l.s]), [["div", 0.4, "2026-04-01"], ["tax", -0.1, "2026-04-01"]]);
  const W = work(data(), r, "ind"); assert.equal(W.odd.length, 0); near(W.divs.reduce((a, v) => a + v.usd, 0), 6.3); near(W.divs.reduce((a, v) => a + v.tax, 0), 1.55); assert.equal(W.cash, 2.4);
  assert.deepEqual(addMonths(r, IM()).months, r.months, "loading the statements again keeps it"); assert.deepEqual(addMonths({ ...ir(), divs: [{ ...L[1]!, g: 0.41 }] }, []).months, ir().months, "an amount that isn't exactly it is left alone");
});
