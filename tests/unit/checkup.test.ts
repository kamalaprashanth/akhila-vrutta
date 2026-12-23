// The check-up copy of the Money data (approved 13 Dec 2026): figures unchanged, what identifies a person gone.
// A made-up sample; never real data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { checkupCols } from "../../app/modules/money/checkup.ts";
import { netWorth } from "../../app/modules/money/calc/invest.ts";
import { monthFigures } from "../../app/modules/money/calc/insights.ts";

const sample = () => ({
  accounts: [
    { id: "mwk9a1b2c3d4e5", name: "Ravi's SBI Koramangala", type: "bank", main: true, opening: 5000000, atoms: [{ id: "mwatom0000001x", name: "Goa trip" }] },
    { id: "mwk9z9y8x7w6v5", name: "Amma card", type: "card", opening: 0, payFrom: "mwk9a1b2c3d4e5" },
  ],
  categories: [{ id: "mwcat000000001", name: "Ravi tuition", kind: "expense" }],
  payers: [{ id: "mwpay000000001", name: "Spouse" }],
  txns: [
    { id: "t-2026-11-05-mwk9a1b2c3d4e5", type: "expense", date: "2026-11-05", amount: 250000, accountId: "mwk9a1b2c3d4e5", categoryId: "mwcat000000001", cat: "Ravi tuition", note: "paid to Mrs Rao", tags: ["school"] },
    { id: "mwtx0000000002", type: "income", date: "2026-11-01", amount: 9000000, accountId: "mwk9a1b2c3d4e5", note: "salary from Acme", editedName: "Ravi", editedBy: "uid123" },
    { id: "mwtx0000000003", type: "loan", act: "repay", date: "2026-11-10", amount: 1500000, accountId: "mwk9a1b2c3d4e5", loanId: "mwloan00000001", link: "l:mwloan00000001|2026-11" },
  ],
  loans: [{ id: "mwloan00000001", name: "Flat in Hebbal", lender: "HDFC", principal: 300000000, rate: 8.5, start: "2024-01-05", tenure: 240 }],
  holdings: [
    { id: "mwhold00000001", name: "EPF", type: "EPF", isin: "INF000000000", epf: { dob: "1990-01-01", books: { MHBAN00000000000000123: { est: "x" } } } },
    { id: "mwhold00000002", name: "Nifty 50 Index Fund", type: "MF", scheme: "120716", ppf: { bank: "SBI Lakeside", acct: "1234" } },
  ],
  trades: [{ id: "kt:BSE:2026-10-01:1100000012345", sym: "INFY", name: "Infosys", date: "2026-10-01" }],
  settings: [{ id: "profile", dob: "1990-01-01", spouse: { name: "Priya", dob: "1992-02-02" }, salary: 9000000, propUse: { mwloan00000001: "self" } }],
});

test("check-up copy: same figures", () => {
  const s = sample(), a = new MoneyData(s as never, "2026-11-20"), b = new MoneyData(checkupCols(sample() as never) as never, "2026-11-20");
  assert.equal(netWorth(b).total, netWorth(a).total);
  const x = monthFigures(a, "2026-11"), y = monthFigures(b, "2026-11");
  assert.deepEqual([y.income, y.expense], [x.income, x.expense]);
});

test("check-up copy: names, notes, numbers and ids gone", () => {
  const cols = checkupCols(sample() as never), txt = JSON.stringify(cols);
  type R = Record<string, string>; type L = [R, R, R];
  const out = cols as unknown as { accounts: L; categories: L; txns: L; loans: L };
  for (const bad of ["Ravi", "Amma", "Koramangala", "Hebbal", "Mrs Rao", "Acme", "Spouse", "Priya", "Goa", "1990-01-01", "INF000000000", "MHBAN", "Lakeside", "1234", "uid123", "school", "mwk9", "mwloan", "1100000012345"])
    assert.ok(!txt.includes(bad), `still has ${bad}`);
  assert.equal(out.accounts[0].name, "Account 1");
  assert.equal(out.accounts[1].payFrom, out.accounts[0].id);
  const t = out.txns;
  assert.equal(t[0].accountId, out.accounts[0].id);
  assert.equal(t[0].cat, out.categories[0].name);
  assert.equal(t[2].link, `l:${out.loans[0].id}|2026-11`);
  // public market names stay: a price can't be checked without them
  assert.ok(txt.includes("Nifty 50 Index Fund") && txt.includes("Infosys") && txt.includes("HDFC"));
  // the loan's id as a settings key maps too
  assert.ok(txt.includes(`"${out.loans[0].id}":"self"`));
});
test("check-up copy: a lender, payee, employer and group become labels, the same one each time", () => {
  const c = checkupCols({ loans: [{ id: "loanaaaa1", name: "A", kind: "hybrid", lender: "Ravi Kumar", bank: { lender: "City Bank", principal: 5 } }, { id: "loanaaaa2", name: "B", kind: "family", lender: "ravi kumar " }], recurring: [{ id: "recaaaaa1", name: "Rent", provider: "Mrs Rao" }], holdings: [{ id: "holaaaaa1", name: "EPF", epf: { books: [{ est: "Example Tech" }] }, ppf: { rows: [{ via: "NEFT 123 RAVI", amt: 7 }] } }], accounts: [{ id: "accaaaaa1", name: "X", group: "Ravi's cards" }] } as never) as Record<string, Record<string, unknown>[]>;
  assert.deepEqual(c.loans!.map((l) => l.lender), ["Lender 1", "Lender 1"]); assert.deepEqual(c.loans![0]!.bank, { lender: "City Bank", principal: 5 });
  assert.equal(c.recurring![0]!.provider, "Payee 1"); assert.equal(c.accounts![0]!.group, "Group 1");
  const t = JSON.stringify(c); assert.ok(!/ravi|rao|example/i.test(t), t); assert.ok(t.includes('"amt":7'));
});
