// Hide details (30 Dec 2026): what's found and what isn't, on made-up text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { blank, isAccount, isCode, makeRules, safeName, type Want } from "../../app/modules/documents/hide/rules.ts";

const off = { accounts: false, upi: false, amounts: false };
const R = (values: string[], whole = false, on = off) => makeRules([{ k: "x", values, whole } as Want], on);
const hid = (t: string, r = R([])): string => blank(t, r.find(t));

test("names: any capitals, spaces and line breaks; whole words only when asked", () => {
  assert.equal(hid("Paid to RAVI  KUMAR on Monday", R(["Ravi Kumar"])), "Paid to [HIDDEN] on Monday");
  assert.equal(hid("Ravi\nKumar", R(["ravi kumar"])), "[HIDDEN]");
  assert.equal(hid("Annual fee, Ann", R(["Ann"], true)), "Annual fee, [HIDDEN]");
  assert.equal(hid("Annual", R(["Ann"])), "[HIDDEN]ual");
  assert.equal(hid("Al paid all of it", R(["Al"])), "[HIDDEN] paid all of it");   // two letters: whole words, always
});
test("letters spaced out or run together are found; a longer word around them isn't", () => {
  assert.equal(hid("R a v i K u m a r", R(["Ravi Kumar"], true)), "[HIDDEN]");
  assert.equal(hid("RAVIKUMAR", R(["Ravi Kumar"], true)), "[HIDDEN]");
  assert.equal(hid("SRAVIKUMARAN", R(["Ravi Kumar"], true)), "SRAVIKUMARAN");
});
test("an address: commas and lines between its words may differ", () => {
  assert.equal(hid("12 Lake View Road\nBangalore", R(["Lake View Road, Bangalore"])), "12 [HIDDEN]");
});
test("IDs and phones, however they're spaced", () => {
  for (const t of ["1234 5678 9012", "123456789012", "1234-5678-9012"]) assert.equal(hid(`Aadhaar ${t}.`, R(["1234 5678 9012"])), "Aadhaar [HIDDEN].", t);
  assert.equal(hid("PAN abcde1234f", R(["ABCDE1234F"])), "PAN [HIDDEN]");
  for (const t of ["98450 12345", "9845012345", "+91 98450 12345", "+919845012345", "09845012345"]) assert.equal(hid(`Call ${t} now`, R(["9845012345"])), "Call [HIDDEN] now", t);
  assert.equal(hid("Ref 99845012345", R(["9845012345"])), "Ref 99845012345");
});
test("a number you name is found however it's written", () => {
  for (const t of ["50000", "50,000", "50,000.00"]) assert.equal(hid(`Paid ${t}`, R(["50000"])), "Paid [HIDDEN]", t);
  assert.equal(hid("150000 and 500001", R(["50000"], true)), "150000 and 500001");
});
test("account and card numbers: long numbers, not amounts, dates or years", () => {
  const r = R([], false, { ...off, accounts: true });
  for (const t of ["50100123456789", "5010 0123 4567 89", "4111 1111 1111 1111", "4111-1111-1111-1111", "123456789"]) assert.equal(hid(`A/c ${t} x`, r), "A/c [HIDDEN] x", t);
  for (const t of ["1,20,000.00", "12345678", "01-11-2026", "2024-2025", "123456789.50", "30/11/2026"]) assert.equal(hid(t, r), t, t);
  assert.equal(hid("2024\t2025\t2026", r), "2024\t2025\t2026");   // columns
});
test("UPI IDs, not e-mail addresses; amounts with paise", () => {
  const r = R([], false, { ...off, upi: true });
  assert.equal(hid("UPI/ravi.kumar@okbank/rent", r), "UPI/[HIDDEN]/rent");
  assert.equal(hid("ravi@example.com", r), "ravi@example.com");
  const a = R([], false, { ...off, amounts: true });
  assert.equal(hid("Rent 28,000.00 on 05 Nov, 799.50", a), "Rent [HIDDEN] on 05 Nov, [HIDDEN]");
  assert.equal(hid("Version 1.2.10, 2026", a), "Version 1.2.10, 2026");
});
test("overlapping finds are one place", () => { assert.equal(R(["Ravi", "Ravi Kumar"]).find("Ravi Kumar").length, 1); });
test("account numbers are told from phones and IDs (they're never kept)", () => {
  assert.ok(isAccount("5010 0123 4567 89")); assert.ok(isAccount("4111111111111111")); assert.ok(!isAccount("98450 12345")); assert.ok(!isAccount("+91 98450 12345".replace("+", ""))); assert.ok(!isAccount("560001"));
  assert.ok(isCode("ABCDE1234F")); assert.ok(!isCode("Flat B-204")); assert.ok(!isCode("Ravi Kumar"));
});
test("a file's name is cleaned too", () => {
  assert.equal(safeName("Ravi_Kumar_Nov.pdf", R(["Ravi Kumar"])), "hidden Nov.pdf");
  assert.equal(safeName("Statement_50100123456789.pdf", R([], false, { ...off, accounts: true })), "Statement hidden.pdf");
  assert.equal(safeName("Rent_Nov.pdf", R(["Ravi"])), "Rent_Nov.pdf");
});
