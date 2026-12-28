import { test } from "node:test";
import assert from "node:assert/strict";
(globalThis as Record<string, unknown>).document ??= { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
const { epfoReport, judge, maskLine, readSays } = await import("../../app/modules/money/ui/epforead.ts");

const BOOK = ["EPF Passbook [ Financial Year - 2026-2027 ]", "Establishment ID/Name | ABCDE1234567000 / MADE UP COMPANY LTD", "Member ID/Name | ABCDE12345670000012345 / SAMPLE PERSON", "Date of Birth | 01-01-1990",
  "OB Int. Updated upto 31/03/2026 | 1,00,000 | 90,000 | 20,000", "Apr-2026 | 08-05-2026 | CR | Cont. For Due-Month 052026 | 75,000 | 15,000 | 9,000 | 7,750 | 1,250", "May-2026 | 08-06-2026 | CR | Cont. For Due-Month 062026 | 75,000 | 15,000 | 9,000 | 7,750 | 1,250", "Closing Balance as on 31/03/2027 | 1,18,000 | 1,05,500 | 22,500"];

test("a passbook the EPF page reads: its year, months, and that it adds up", () => {
  const r = judge(BOOK);
  assert.deepEqual([r.ok, r.fy, r.months, r.adds, r.lines.length], [true, 2026, 2, true, 0]);
  assert.equal(readSays(r), "2026-27: read, 2 months, adds up");
});
test("one that doesn't add up, or can't be read, gives its shape without anything personal", () => {
  const bad = judge(BOOK.map((l) => l.replace("1,18,000", "1,19,000")));
  assert.equal(bad.adds, false);
  const rep = epfoReport({ steps: ["1s opened passbook.epfindia.gov.in"], shapes: [], hosts: [], asks: ["GET passbook.epfindia.gov.in/x"], files: [] }, [bad, judge(["Name | SAMPLE PERSON 9876"])]);
  for (const x of ["SAMPLE", "PERSON", "MADE", "COMPANY", "9876", "1,19,000", "ABCDE", "1990"]) assert.ok(!rep.includes(x), x);
  assert.match(rep, /What the pages ask for\nGET passbook/);
  assert.match(rep, /couldn't read it/);
  assert.match(rep, /Closing Balance as on 00\/00\/0000/);
});
test("masking: letters outside the form's words, digits and other scripts", () => {
  assert.equal(maskLine("Member ID/Name | ABCDE123 / Ravi K ॐ"), "Member ID/Name | aaaaa000 / aaaa a ~");
});
