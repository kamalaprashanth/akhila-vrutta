// Bank statements: reading them and matching them with what's in the app (27 Dec 2026). All made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData, type Rec } from "../../app/modules/money/calc/data.ts";
import { balances } from "../../app/modules/money/calc/accounts.ts";
import { amount, dateAt, joinLines, readPdf, readSheet, showName, type Line, type Row } from "../../app/modules/money/calc/bankread.ts";
import { readFileSync } from "node:fs";
import { textRows, xlsRows } from "../../app/modules/money/calc/sheets.ts";
import { liveFrom, match, outcome, undoOps, type BTxn, type Choices, type Plan } from "../../app/modules/money/calc/bankmatch.ts";

let n = 0; const id = (): string => `new${++n}`;
const rows = (a: (string | number)[][]): Row[] => a.map((r) => r.map((v, x) => ({ x, v })).filter((c) => c.v !== ""));
const pdf = (a: [number, string][][]): Row[] => a.map((r) => r.map(([x, v]) => ({ x, v })));
const cats = [{ id: "g", name: "Groceries", kind: "expense" }, { id: "f", name: "Food", kind: "expense" }, { id: "u", name: "Fuel", kind: "expense" }, { id: "i", name: "Interest", kind: "income" }];
const line = (d: string, amt: number, bal: number, text = "UPI-SHOP"): Line => ({ k: `${d}|${amt}|${bal}`, d, amt, bal, text });
/** Lines from [day, amount, text], with their balances. */
const bank = (open: number, a: [string, number, string?][]): Line[] => { let b = open; return a.map(([d, v, t]) => line(d, v, (b += v), t)); };
const D = (txns: object[], more: object = {}, acc: object = {}): MoneyData => new MoneyData({ accounts: [{ id: "h", name: "HDFC", type: "bank", opening: 0, ...acc }, { id: "s", name: "Slice", type: "bank", opening: 0 }], categories: cats, txns, ...more } as never, "2026-12-26");
const e = (id0: string, date: string, amt: number, more: object = {}): object => ({ id: id0, type: "expense", date, amount: amt, accountId: "h", categoryId: "g", ...more });
const all = (d: MoneyData, P: Plan, ch: Choices = {}): Choices => ({ fixed: true, added: true, ...ch, split: { ...Object.fromEntries(P.splits.map((s) => [s.t.id, { ks: s.ks, cats: {} }])), ...ch.split } });
const run = (d: MoneyData, L: Line[], ch: Choices) => outcome(d, "h", match(d, "h", L, ch), ch, id, 5);
/** The data after the writes. */
const saved = (d: MoneyData, ops: { r: Rec }[]): MoneyData => { const w = new Map(ops.map((o) => [o.r.id, o.r])), t = d.all("txns").map((x) => w.get(x.id) ?? x); for (const [k, r] of w) if (!d.byId("txns", k)) t.push(r); return new MoneyData({ accounts: d.all("accounts"), categories: cats, holdings: d.all("holdings"), txns: t } as never, d.today); };

test("dates and amounts as banks write them", () => {
  for (const x of ["01/04/26", "01/04/2026", "1-Apr-2026", "01 Apr 26", "2026-04-01", "01-04-2026 10:22:11", "1 April 2026"]) assert.equal(dateAt(x)[0], "2026-04-01", x);
  assert.equal(dateAt(46113)[0], "2026-04-01"); assert.equal(dateAt("31/02/2026")[0], ""); assert.equal(dateAt("4123/12/99")[0], ""); assert.deepEqual(dateAt("01/04/26 UPI-SHOP"), ["2026-04-01", "UPI-SHOP"]);
  assert.deepEqual([amount("1,23,456.70"), amount("₹ 50.00 Dr"), amount("(20.00)"), amount("30.00 CR"), amount(12.345), amount("ABC1")], [{ a: 12345670, s: 0 }, { a: 5000, s: -1 }, { a: 2000, s: -1 }, { a: 3000, s: 1 }, { a: 1235, s: 0 }, null].map((x) => x && (x.a === 1235 ? { a: 1235, s: 0 } : x)));
});
test("a sheet: its columns by name, newest first or oldest first, two-row descriptions", () => {
  const r = readSheet(rows([["ICICI"], ["S No.", "Value Date", "Transaction Date", "Transaction Remarks", "Withdrawal Amount (INR )", "Deposit Amount (INR )", "Balance (INR )"], [1, "03/04/2026", "03/04/2026", "UPI/CAFE", 120.5, 0, 1379.5], [2, "02/04/2026", "02/04/2026", "Int.Pd", 0, 500, 1500], ["", "", "", "to 31 March"], [3, "01/04/2026", "01/04/2026", "Shop", 200, 0, 1000]]));
  assert.deepEqual(r.lines.map((l) => [l.d, l.amt, l.bal]), [["2026-04-01", -20000, 100000], ["2026-04-02", 50000, 150000], ["2026-04-03", -12050, 137950]]); assert.equal(r.sure, true); assert.equal(r.lines[1]!.text, "Int.Pd to 31 March");
});
test("a sheet with one amount column and Dr or Cr", () => {
  const r = readSheet(rows([["Date", "Particulars", "Amount", "Dr/Cr", "Balance"], ["01-04-2026", "A", "100.00", "DR", "900.00"], ["02-04-2026", "B", "50.00", "CR", "950.00"]])); assert.deepEqual(r.lines.map((l) => l.amt), [-10000, 5000]);
});
test("a sheet it can't name asks, and reads with the columns you give", () => {
  const s = rows([["When", "What", "Gone", "Came", "Left"], ["01/04/2026", "A", "10.00", "", "90.00"], ["02/04/2026", "B", "", "5.00", "95.00"]]);
  assert.equal(readSheet(s).sure, false); assert.deepEqual(readSheet(s, { date: 0, text: 1, out: 2, in: 3, bal: 4 }).lines.map((l) => l.amt), [-1000, 500]);
});
test("text files: SBI's tabs, quotes and commas in amounts", () => {
  const r = readSheet(textRows("Account Name\tX\nTxn Date\tValue Date\tDescription\tRef No./Cheque No.\tDebit\tCredit\tBalance\n1 Apr 2026\t1 Apr 2026\tTO TRANSFER-UPI/DR/1/SHOP\t \t1,250.00\t \t8,750.00\n2 Apr 2026\t2 Apr 2026\tBY SALARY\t\t\t5,000.00\t13,750.00\n")); assert.deepEqual(r.lines.map((l) => l.amt), [-125000, 500000]); assert.equal(r.sure, true);
  assert.deepEqual(textRows('Date,Text\n1,"a, ""b"""')[1]!.map((c) => c.v), ["1", 'a, "b"']);
});
test("an old .xls, as the banks' sites give (made up, saved by a spreadsheet program)", () => {
  const r = readSheet(xlsRows(new Uint8Array(readFileSync("tests/fixtures/bank-statement.xls")))); assert.equal(r.lines.length, 60); assert.equal(r.sure, true); assert.equal(r.breaks.length, 0);
  assert.deepEqual([r.lines[0]!, r.lines[59]!].map((l) => [l.d, l.amt, l.bal]), [["2026-04-01", -159115, 4840885], ["2026-05-14", -250584, 4963]]);
});
test("a PDF: money in or out from the balance, wrapped descriptions, page headings left out", () => {
  const P = pdf([[[30, "Statement of account"]], [[30, "Date"], [80, "Narration"], [300, "Withdrawal Amt."], [380, "Deposit Amt."], [460, "Closing Balance"]], [[30, "01/04/26"], [80, "UPI-SRI GROCERY-X@YBL"], [250, "01/04/26"], [310, "640.00"], [460, "84,360.00"]], [[80, "0001234-UPI"]], [[30, "02/04/26"], [80, "NEFT CR-ACME"], [390, "1,000.00"], [460, "85,360.00"]], [[30, "Page 1 of 2"]], [[30, "HDFC BANK registered office"]], [[30, "03/04/26"], [80, "ATM"], [310, "360.00"], [460, "85,000.00"]]]), r = readPdf(P);
  assert.deepEqual(r.lines.map((l) => [l.d, l.amt]), [["2026-04-01", -64000], ["2026-04-02", 100000], ["2026-04-03", -36000]]); assert.equal(r.lines[0]!.text, "UPI-SRI GROCERY-X@YBL 0001234-UPI"); assert.equal(r.sure, true); assert.equal(showName(r.lines[0]!.text), "Sri Grocery");
});
test("a PDF with the opening balance, both amounts shown, and the newest first", () => {
  const r = readPdf(pdf([[[1, "1"], [30, "03 Apr 2026"], [80, "C"], [300, "0.00"], [380, "10.00"], [460, "95.00"]], [[1, "2"], [30, "02 Apr 2026"], [80, "B"], [300, "5.00"], [380, "0.00"], [460, "85.00"]], [[1, "3"], [30, "01 Apr 2026"], [80, "A"], [300, "10.00"], [380, "0.00"], [460, "90.00"]]])); assert.deepEqual(r.lines.map((l) => l.amt), [-1000, -500, 1000]);
});
test("two files that overlap: a line in both counts once, a gap is found", () => {
  const L = bank(100000, [["2026-04-01", -100], ["2026-04-02", -200], ["2026-04-02", -200], ["2026-04-03", -300], ["2026-04-09", -400]]);
  assert.deepEqual(joinLines([L.slice(2), L.slice(0, 4)]), { lines: L, gaps: [] }); assert.deepEqual(joinLines([L.slice(0, 2), L.slice(4)]).gaps, ["2026-04-09"]);
});

test("the approved example: ₹1,500 of groceries and food is three payments", () => {
  const L = bank(1000000, [["2026-08-01", -20000, "UPI-CAFE RED"], ["2026-08-10", -40000, "UPI-SRI GROCERY"], ["2026-08-11", -60000, "UPI-CAFE RED"], ["2026-08-12", -50000, "UPI-SRI GROCERY"]]), d = D([e("a", "2026-08-01", 20000, { categoryId: "f" }), e("b", "2026-08-12", 150000, { note: "Groceries and food", tags: ["Home"] })], {}, { opening: 1000000 });
  const P = match(d, "h", L); assert.equal(P.same.size, 1); assert.equal(P.splits.length, 1); assert.equal(P.splits[0]!.ks.length, 3); assert.equal(P.missing.length + P.only.length, 0);
  const ch: Choices = { split: { b: { ks: P.splits[0]!.ks, cats: { [L[2]!.k]: "f" } } } }, o = run(d, L, ch), s = saved(d, o.ops), t = s.live<BTxn>("txns").filter((x) => x.id !== "a").sort((x, y) => x.date!.localeCompare(y.date!));
  assert.deepEqual(t.map((x) => [x.date, x.amount, x.categoryId, x.note, x.tags?.[0]]), [["2026-08-10", 40000, "g", "Groceries and food", "Home"], ["2026-08-11", 60000, "f", "Groceries and food", "Home"], ["2026-08-12", 50000, "g", "Groceries and food", "Home"]]);
  assert.equal(o.todo, 0); assert.equal(o.after, o.bank); assert.equal(balances(s).get("h"), balances(d).get("h"));
  assert.deepEqual(o.spend, [{ cat: "f", was: 20000, now: 80000 }, { cat: "g", was: 150000, now: 90000 }]);
  // read again: everything is linked, nothing to do
  const again = match(s, "h", L); assert.equal(again.same.size, 4); assert.equal(again.splits.length + again.fixes.length + again.missing.length + again.only.length, 0);
});
test("rounded amounts take the bank's figure, and what made up for them goes", () => {
  const L = bank(100000, [["2026-04-04", -48700, "UPI-MED"], ["2026-04-11", -10000, "UPI-X"]]), d = D([e("a", "2026-04-04", 50000), e("b", "2026-04-11", 10000), e("c", "2026-04-10", 700000, { note: "wrong" })], {}, { opening: 100000 });
  const P = match(d, "h", L); assert.deepEqual(P.fixes.map((f) => [f.t.id, f.k]), [["a", L[0]!.k]]); assert.deepEqual(P.only.map((t) => t.id), ["c"]);
  const o = run(d, L, { fixed: true }); assert.equal(o.todo, 1); assert.notEqual(o.after, o.bank);
  const f = run(d, L, { fixed: true, only: { c: "remove" } }); assert.equal(f.after, f.bank); assert.equal(f.todo, 0); assert.equal(f.from.fixed, 1300); assert.equal(f.from.only, 700000);
});
test("missing lines are added, interest in its category, a move to your own bank as a transfer", () => {
  const L = bank(500000, [["2026-06-30", 74200, "INTEREST PAID TILL 30-JUN"], ["2026-08-02", -200000, "UPI-TRANSFER TO SLICE SELF"]]), d = D([], {}, { opening: 500000, openingDate: "2026-06-01" }), o = run(d, L, { added: true }), s = saved(d, o.ops), t = s.live<BTxn>("txns");
  assert.deepEqual(t.map((x) => [x.type, x.amount, x.categoryId, x.toAccountId]), [["income", 74200, "i", undefined], ["transfer", 200000, undefined, "s"]]); assert.equal(o.after, o.bank); assert.equal(balances(s).get("s"), 200000);
});
test("the same move typed into both banks becomes one transfer", () => {
  const L = bank(500000, [["2026-08-02", -200000, "IMPS 1"]]), d = D([{ id: "x", type: "income", date: "2026-08-03", amount: 200000, accountId: "s", categoryId: "", note: "Moved from HDFC" }], {}, { opening: 500000, openingDate: "2026-06-01" }), o = run(d, L, { added: true }), s = saved(d, o.ops), t = s.live<BTxn>("txns");
  assert.equal(t.length, 1); assert.deepEqual([t[0]!.type, t[0]!.accountId, t[0]!.toAccountId], ["transfer", "h", "s"]); assert.equal(balances(s).get("s"), 200000); assert.equal(balances(s).get("h"), 300000);
});
test("a transfer matches in both banks", () => {
  const t = { id: "x", type: "transfer", date: "2026-08-02", amount: 5000, accountId: "h", toAccountId: "s" }, d = D([t]); const a = outcome(d, "h", match(d, "h", bank(10000, [["2026-08-02", -5000]])), {}, id, 1), s = saved(d, a.ops), P = match(s, "s", bank(0, [["2026-08-03", 5000]]));
  assert.equal(P.same.size, 1); const b = outcome(s, "s", P, {}, id, 2).ops[0]!.r as BTxn; assert.deepEqual(Object.keys(b.bank!), ["h", "s"]);
});
test("older entries never move today's balance, and what's added there is marked the same", () => {
  // the account started at ₹1,000 on 10 November; before that it's history
  const L = bank(150000, [["2026-04-05", -30000, "UPI-A"], ["2026-05-05", -20000, "UPI-B"], ["2026-11-20", -10000, "UPI-C"]]), d = D([e("o", "2026-04-05", 29000, { hist: true }), e("n", "2026-11-20", 10000)], {}, { opening: 100000 });
  assert.equal(liveFrom(d, "h", L), 2); const o = run(d, L, { fixed: true, added: true }), s = saved(d, o.ops);
  assert.equal(balances(s).get("h"), balances(d).get("h")); assert.equal(balances(s).get("h"), 90000); assert.equal(o.after, o.bank); assert.equal(s.live<BTxn>("txns").find((t) => t.date === "2026-05-05")!.hist, true); assert.equal((s.byId("txns", "o") as BTxn).amount, 30000);
});
test("a loan's entries are linked, never cut up; two EMIs entered as one stay one", () => {
  const L = bank(9000000, [["2026-04-05", -825000, "ACH EMI"], ["2026-05-05", -825000, "ACH EMI"], ["2026-05-06", -825000, "ACH EMI"]]), loan = (i: string, date: string, amount: number): object => ({ id: i, type: "loan", act: "repay", loanId: "L", accountId: "h", date, amount }), d = D([loan("a", "2026-04-05", 825000), loan("b", "2026-05-06", 1650000)], {}, { opening: 9000000 });
  const P = match(d, "h", L); assert.equal(P.same.size, 1); assert.deepEqual(P.group.map((g) => [g.t.id, g.ks.length]), [["b", 2]]); assert.equal(P.splits.length, 0); const o = run(d, L, {}); assert.equal(o.after, o.bank); const b = o.ops.find((x) => x.r.id === "b")!.r as BTxn; assert.deepEqual([b.amount, b.date, b.type, b.loanId], [1650000, "2026-05-06", "loan", "L"]);
});
test("one payment kept as several categories is already right", () => {
  const L = bank(100000, [["2026-04-05", -30000]]), d = D([e("a", "2026-04-05", 10000, { splitOf: "a" }), e("b", "2026-04-05", 20000, { splitOf: "a", categoryId: "f" })], {}, { opening: 100000 }); const P = match(d, "h", L); assert.equal(P.same.get(L[0]!.k)!.length, 2); assert.equal(P.only.length + P.missing.length, 0);
});
test("doubles are named, and only what you say is removed; moving one to another bank keeps it", () => {
  const L = bank(100000, [["2026-08-17", -8500], ["2026-08-30", -100]]), d = D([e("a", "2026-08-17", 8500), e("b", "2026-08-18", 8500), e("z", "2026-08-30", 100)], {}, { opening: 100000 }), P = match(d, "h", L); assert.deepEqual(P.only.map((t) => t.id), ["b"]); assert.equal(P.twin.get("b")!.id, "a");
  const s = saved(d, run(d, L, { only: { b: "acc:s" } }).ops); assert.equal((s.byId("txns", "b") as BTxn).accountId, "s"); assert.equal(balances(s).get("h"), 91400);
});
test("saying two aren't the same payment puts them on both lists; a rejected sum too", () => {
  const L = bank(100000, [["2026-04-04", -48700]]), d = D([e("a", "2026-04-04", 50000)], {}, { opening: 100000 }), P = match(d, "h", L, { no: [`a|${L[0]!.k}`] }); assert.deepEqual([P.fixes.length, P.missing.length, P.only.length], [0, 1, 1]);
});
test("a wrong balance: the first day it goes wrong", () => {
  const L = bank(100000, [["2026-10-01", -1000], ["2026-10-14", -24000], ["2026-10-20", -500]]), d = D([e("a", "2026-10-01", 1000), e("c", "2026-10-20", 500)], {}, { opening: 100000 }), o = run(d, L, { added: true, add: { [L[1]!.k]: { kind: "expense", off: true } } }); assert.equal(o.after - o.bank!, 24000); assert.equal(o.firstBad, "2026-10-14");
});
test("undo puts everything back, but not what you changed since", () => {
  const L = bank(100000, [["2026-04-04", -48700], ["2026-04-06", -100], ["2026-04-20", -99900]]), d = D([e("a", "2026-04-04", 50000), e("b", "2026-04-20", 99900)], {}, { opening: 100000 }), o = run(d, L, { fixed: true, added: true }), s = saved(d, o.ops), u = undoOps(s, o.undo.was, o.undo.add, 5, 9);
  const b = saved(s, u.ops); assert.equal(u.kept, 0); assert.equal(balances(b).get("h"), balances(d).get("h")); assert.equal(b.live("txns").length, 2); assert.equal((b.byId("txns", "a") as BTxn).bank, undefined);
  const s2 = saved(s, [{ r: { ...s.byId("txns", "a")!, amount: 1, updatedAt: 7 } as Rec }]); assert.equal(undoOps(s2, o.undo.was, o.undo.add, 5, 9).kept, 1);
});
test("200 made-up banks, simplified the way people do: every line ends as one entry and the balance is the bank's", () => {
  let seed = 7; const rnd = (a: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * a); }, day = (k: number): string => new Date(Date.UTC(2026, 3, 1 + k)).toISOString().slice(0, 10);
  let auto = 0, total = 0;
  for (let q = 0; q < 200; q++) {
    const open = 5000000, T: [string, number, string][] = [], X: object[] = []; let k = 0, x = 0;
    for (let i = 0; i < 40; i++) {
      k += rnd(4); const w = ["SRI GROCERY", "CITY FUEL", "RED CAFE", "BIG BAZAAR"][rnd(4)]!, r = rnd(10), c = w === "CITY FUEL" ? "u" : w === "RED CAFE" ? "f" : "g", a = 5000 + rnd(200000);
      if (r < 6) { T.push([day(k), -a, `UPI-${w}`]); X.push(e(`t${x++}`, day(k + rnd(2)), a, { categoryId: c })); }
      else if (r < 8) { const b = 5000 + rnd(90000); T.push([day(k), -a, `UPI-${w}`], [day(k + 1), -b, `UPI-${w}`]); X.push(e(`t${x++}`, day(k + 1), a + b, { categoryId: c })); k++; }
      else if (r < 9) { T.push([day(k), -a, `UPI-${w}`]); X.push(e(`t${x++}`, day(k), Math.round(a / 5000) * 5000 || 5000, { categoryId: c })); }
      else T.push([day(k), -a, `UPI-${w}`]);
    }
    const L = bank(open, T.sort((a, b) => a[0].localeCompare(b[0]))), d = D(X, {}, { opening: open, openingDate: "2026-04-01" }), P = match(d, "h", L), ch = all(d, P, { only: Object.fromEntries(P.only.map((t) => [t.id, "remove"])) }), o = run(d, L, ch), s = saved(d, o.ops);
    assert.equal(o.todo, 0); assert.equal(o.after, o.bank); assert.equal(balances(s).get("h"), o.bank);
    assert.deepEqual(s.live<BTxn>("txns").map((t) => -t.amount!).sort((a, b) => a - b), L.map((l) => l.amt).sort((a, b) => a - b));
    total += L.length; auto += P.same.size + P.fixes.length + P.splits.reduce((a, z) => a + z.ks.length, 0);
  }
  assert.ok(auto / total > 0.85, `${auto} of ${total}`);
});
