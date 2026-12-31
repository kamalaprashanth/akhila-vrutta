// Reading Protean's NPS statement and taking it into the holding (28 Dec 2026). Made-up statements in both layouts.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error: a plain script, shared with the page test
import { rows } from "../android/npsstmt.mjs";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { holdingSum, type Holding } from "../../app/modules/money/calc/invest.ts";
import { samePran, npsHistory, npsYear, npsReads, periodIn, periodOf, putBack, readStatement, readYear, stmtUpTo, takeStatements, takeYears, yearsWanted } from "../../app/modules/money/calc/npsstmt.ts";

const NOV = { from: "2026-11-01", to: "2026-11-30" }, s = { E: [4812.331, 60.2914], C: [1204.118, 48.101], G: [905.442, 42.365] };
test("the period is in the email's subject", () => {
  assert.deepEqual(periodOf("Monthly Transaction Statement of your NPS account for the period 01-Nov-2026 TO 30-Nov-2026"), NOV); assert.equal(periodOf("Annual statement"), null);
});
for (const old of [false, true]) test(`${old ? "a column" : "a row"} per scheme: units, NAVs, what was paid in, return, payments`, () => {
  const S = readStatement(rows({ s, old, paid: [["06-Nov-", "2026", 10000], ["20-Nov-2026", "", 5000]] }), NOV)!;
  assert.deepEqual(S.schemes.map((x) => [x.k, x.units, x.nav]), [["E", 4812.331, 60.2914], ["C", 1204.118, 48.101], ["G", 905.442, 42.365]]);
  assert.deepEqual([S.contrib, S.xirr, S.navDate, S.pran], [30000000, 9.1, "2026-11-30", "110099887766"]);
  assert.deepEqual(S.paid, [{ d: "2026-11-06", amt: 1000000 }, { d: "2026-11-20", amt: 500000 }]);
});
test("the same PRAN, also when only its last digits are kept (his report, 29 Dec 2026)", () => {
  for (const k of [undefined, "", "…7766", "7766", "1100 9988 7766"]) assert.ok(samePran(k, "110099887766")); assert.ok(samePran("…7766", "")); for (const k of ["…1234", "110099887767"]) assert.ok(!samePran(k, "110099887766"));
});
test("figures that don't make each other are never taken", () => {
  for (const old of [false, true]) assert.equal(readStatement(rows({ s, old, broken: true }), NOV), null);
  assert.equal(readStatement([[{ x: 1, v: "Something else entirely" }]], NOV), null);
  assert.deepEqual(readStatement(rows({ s }), NOV)!.paid, []);
});
const hold = { id: "n", type: "NPS", name: "NPS", instrument: "NPS", npsMode: "units", unitsAsOf: "2026-08-31", openInvested: 27000000, inclTo: "2026-08-31", nps: { stmtDate: "2026-08-31", contrib: 27000000, alloc: { E: 75, C: 15, G: 10 } },
  npsLines: [{ k: "E", px: "nps:e", units: 4690.102, price: 60.5, priceDate: "2026-12-24" }, { k: "C", units: 1173.44, price: 47, priceDate: "2026-08-31" }, { k: "G", units: 882.11, price: 41, priceDate: "2026-08-31" }] } as unknown as Holding;
const t = (id: string, date: string, amount: number) => ({ id, type: "investment", instrument: "NPS", date, amount, accountId: "a" });
const mk = (tx: object[]) => new MoneyData({ holdings: [hold], txns: tx } as never, "2026-12-28");
test("into the holding: units, newer NAVs only, invested; payments against his entries; months with no email; and undo", () => {
  const d = mk([t("1", "2026-11-04", 1000000), t("2", "2026-10-03", 1000000), t("3", "2026-12-05", 1000000)]);
  const O = readStatement(rows({ s, paid: [["07-Oct-2026", "", 9980]] }), { from: "2026-10-01", to: "2026-10-31" })!, S = readStatement(rows({ s, paid: [["06-Nov-", "2026", 10000], ["20-Nov-2026", "", 5000]] }), NOV)!;
  const { h, news } = takeStatements(d, hold, [O, S], "2026-12-11");
  assert.deepEqual(h.npsLines!.map((l) => [l.k, l.units, l.price, l.priceDate, l.px]), [["E", 4812.331, 60.5, "2026-12-24", "nps:e"], ["C", 1204.118, 48.101, "2026-11-30", undefined], ["G", 905.442, 42.365, "2026-11-30", undefined]]);
  assert.deepEqual(news.paid, [{ d: "2026-10-07", amt: 998000, entry: "2026-10-03" }, { d: "2026-11-06", amt: 1000000, entry: "2026-11-04" }, { d: "2026-11-20", amt: 500000, entry: "" }]);
  assert.deepEqual([news.gaps, stmtUpTo(h), news.units[0]], [["2026-09"], "2026-11-30", { k: "E", was: 4690.102, now: 4812.331 }]);
  const x = holdingSum(new MoneyData({ holdings: [h], txns: d.all("txns") } as never, "2026-12-28"), h);
  assert.deepEqual([x.inv, x.atCost], [31000000, 1000000]);   // ₹3,00,000 in the statement and December's payment, at cost until the next one
  assert.deepEqual(putBack({ ...h, name: "Renamed" } as Holding, news), { ...hold, name: "Renamed" });
});

/* Get from Protean (29 Dec 2026): a year's statement as the rows of its page */
const table = (fy: number, to: string, paid: [string, string][], nav = "60.0000"): string[][] => [["", `NPS TRANSACTION STATEMENT April 01, ${fy} to ${to}`], ["PRAN", "110099887766"], ["Registration Date", "14-Sep-23"],
  ["Investment Details - Scheme Wise Summary"], ["Particulars", "Scheme wise Value (E = U * N)", "Total Units ( U )", "NAV ( N )"], ["SAMPLE PENSION FUND SCHEME E - TIER I", "60,000.00", "1,000.0000", nav],
  ["Contribution/Redemption Details during the selected period"], ["Date", "Particulars", "Uploaded By", "Contribution"], ...paid.map(([d, a]) => [d, "By Voluntary Contributions", "eNPS - Online (5000682),", a, "0.00", a]), ["Transaction Details"], ["10-Jun-2026", "By Contribution On Account of Subscriber Shifting", "1,00,000.00", "60.0000", "1666.6667"]];
test("a year's page: its dates, units and payments, and never the scheme's own movements as payments", () => {
  assert.deepEqual(periodIn("April 01, 2026 to December 28, 2026"), { from: "2026-04-01", to: "2026-12-28" }); assert.equal(periodIn("no dates"), null);
  const y = readYear(table(2026, "December 28, 2026", [["08-Dec-2026", "10,000.00"], ["09-Sep-2026", "500.00"]]))!;
  assert.deepEqual([y.fy, y.to, y.since, y.st?.schemes.map((x) => [x.k, x.units, x.nav])], [2026, "2026-12-28", "2023-09-14", [["E", 1000, 60]]]);
  assert.deepEqual([...y.paid!].sort((a, b) => a.d.localeCompare(b.d)), [{ d: "2026-09-09", amt: 50000 }, { d: "2026-12-08", amt: 1000000 }]);
  const bad = readYear(table(2025, "March 31, 2026", [["07-Jul-2025", "9,000.00"]], "61.9000"))!; assert.equal(bad.st, null); assert.equal(bad.paid!.length, 1);
  assert.equal(readYear([["Something else"]]), null);
  assert.equal(readYear(table(2026, "December 28, 2026", []).filter((r) => !/Redemption/.test(r[0]!)))!.paid, null);   // that part isn't there: not read, never "no payments"
});
test("which years are asked for: all the first time, then this one and any read before it had closed", () => {
  const L = [2026, 2025, 2024, 2023], h = (years: object): Holding => ({ ...hold, nps: { ...hold.nps, years } }) as Holding, y = (got: string) => ({ got, paid: [] });
  assert.deepEqual(yearsWanted(hold, L, "2026-12-29", false), L);
  const all = h({ 2026: y("2026-12-28"), 2025: y("2026-12-28"), 2024: y("2026-12-28"), 2023: y("2026-12-28") });
  assert.deepEqual(yearsWanted(all, L, "2026-12-29", false), [2026]); assert.deepEqual(yearsWanted(all, L, "2026-12-29", true), L);
  assert.deepEqual(yearsWanted(all, [2027, ...L], "2027-05-02", false), [2027, 2026]);
});
test("history: matched from 1 April 2026, older ones not called missing", () => {
  const h = takeYears(hold, [readYear(table(2026, "December 28, 2026", [["08-Dec-2026", "10,000.00"], ["09-Sep-2026", "500.00"]]))!, readYear(table(2025, "March 31, 2026", [["07-Jul-2025", "9,000.00"]]))!], "2026-12-29");
  const H = npsHistory(mk([t("1", "2026-12-05", 1000000)]), h);
  assert.deepEqual(H.map((y) => [y.fy, y.total]), [[2026, 1050000], [2025, 900000]]); assert.deepEqual(H[0]!.paid.map((p) => p.entry).sort(), ["", "2026-12-05"]); assert.equal(H[1]!.paid[0]!.entry, null);
});
test("a payment that older history has as spending under NPS isn't missing", () => {
  const h = takeYears(hold, [readYear(table(2026, "December 28, 2026", [["20-Aug-2026", "3,000.00"], ["09-Jul-2026", "2,000.00"]]))!], "2026-12-29"), e = (id: string, date: string, amount: number, categoryId: string) => ({ id, type: "expense", date, amount, categoryId, accountId: "b", hist: true });
  const D = (cat: string) => new MoneyData({ holdings: [hold], accounts: [], settings: [], categories: [{ id: "n", name: "NPS" }, { id: "f", name: "Food" }], txns: [e("1", "2026-08-18", 300000, cat), e("2", "2026-07-07", 200000, cat)] } as never);
  assert.deepEqual(npsHistory(D("n"), h)[0]!.paid.map((p) => p.entry), ["2026-08-18", "2026-07-07"]); assert.deepEqual(npsHistory(D("f"), h)[0]!.paid.map((p) => p.entry), ["", ""]);
});
test("what Protean's words after a sign-in mean: a doubtful one is never taken for the captcha alone", () => {
  for (const [w, r] of [["Captcha entered is incorrect", "captcha"], ["Invalid User ID or Password", "password"], ["Invalid User ID, Password or Captcha", "either"], ["Your password has expired", "expired"], ["Your account is locked", "locked"], ["Service unavailable", "other"]]) assert.equal(npsReads(w!), r);
});

test("this year's payments: Protean's, whether they're kept as investments or as NPS spending, and newer ones it doesn't show yet", () => {
  const pays: [string, string][] = [["08-Apr-2026", "3,000.00"], ["08-May-2026", "3,000.00"], ["09-Jun-2026", "3,000.00"], ["08-Jul-2026", "3,000.00"], ["10-Aug-2026", "3,000.00"], ["08-Sep-2026", "3,000.00"], ["08-Oct-2026", "3,000.00"], ["09-Nov-2026", "3,000.00"], ["08-Dec-2026", "3,000.00"]];
  const h = takeYears(hold, [readYear(table(2026, "December 28, 2026", pays))!], "2026-12-29"), iso = ["2026-04-05", "2026-05-05", "2026-06-05", "2026-07-05", "2026-08-05", "2026-09-05", "2026-10-05", "2026-11-05", "2026-12-05"];
  const spend = iso.slice(0, 7).map((date, i) => ({ id: `s${i}`, type: "expense", date, amount: 300000, categoryId: "n", accountId: "b" })), inv = iso.slice(7).map((date, i) => ({ ...t(`i${i}`, date, 300000) }));
  const D = (more: object[] = []) => new MoneyData({ holdings: [h], accounts: [], settings: [], categories: [{ id: "n", name: "NPS" }], txns: [...spend, ...inv, ...more] } as never, "2026-12-31");
  assert.equal(npsYear(D(), h, 2026), 2700000);   // all nine, not only the two kept as investments
  assert.equal(npsYear(D([t("late", "2026-12-30", 300000)]), h, 2026), 3000000);   // paid since: Protean doesn't show it yet
  assert.equal(npsYear(D([t("late", "2026-12-07", 300000)]), h, 2026), 2700000);   // before its last payment: not counted twice
  assert.equal(npsYear(new MoneyData({ holdings: [hold], accounts: [], settings: [], categories: [], txns: inv } as never, "2026-12-31"), hold, 2026), 600000);   // without Protean's year: his entries, as before
});
