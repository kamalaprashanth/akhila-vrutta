import { test } from "node:test";
import assert from "node:assert/strict";
(globalThis as Record<string, unknown>).document ??= { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
const { fyOf, reads, yearIn, yearsFor } = await import("../../app/modules/money/ui/epfofetch.ts");
const { remindOn } = await import("../../app/modules/money/calc/invest.ts");

const yr = (d: string, int = false) => ({ ob: [1, 1, 1], close: [1, 1, 1], int: int ? [5, 5, 0] : undefined, rows: [{ k: "cont", d, emp: 1, er: 1, eps: 1 }] });
const NEW = "ABCDE12345670000012345", OLD = "FGHIJ76543210000054321";
const books = { [NEW]: { fys: { 2025: yr("2026-03-08"), 2026: yr("2026-10-08") } }, [OLD]: { fys: { 2023: yr("2024-02-08", true) } } };

test("only the years that can have something new", () => {
  assert.deepEqual(yearsFor(books, NEW, [2025, 2026], 2026, false), [2026, 2025]);   // last year's interest isn't in yet
  const paid = { ...books, [NEW]: { fys: { ...books[NEW]!.fys, 2025: yr("2026-03-08", true) } } };
  assert.deepEqual(yearsFor(paid, NEW, [2025, 2026], 2026, false), [2026]);
  assert.deepEqual(yearsFor(paid, NEW, [2024, 2025, 2026], 2026, false), [2026, 2024]);   // one that's missing here
  assert.deepEqual(yearsFor(paid, OLD, [2023], 2026, false), []);   // an old member ID already here
  assert.deepEqual(yearsFor(paid, OLD, [2023], 2026, true), [2023]);   // all years again
  assert.deepEqual(yearsFor(undefined, NEW, [2025, 2026], 2026, false), [2026, 2025]);   // the first time
});
test("a wrong password is only one EPFO plainly says; anything else asks for a new captcha", () => {
  assert.equal(reads("Invalid Captcha"), "captcha"); assert.equal(reads("Invalid captcha or password"), "captcha");
  assert.equal(reads("Invalid UAN or Password"), "password"); assert.equal(reads("Password does not match"), "password");
  assert.equal(reads("Your account is locked for 24 hours"), "locked"); assert.equal(reads("Password expires in 5 days"), "other"); assert.equal(reads("Service unavailable"), "other");
});
test("years and dates", () => {
  assert.deepEqual([yearIn("2026-2027"), yearIn("Select"), fyOf("2026-12-28"), fyOf("2027-03-31"), fyOf("2027-04-01")], [2026, null, 2026, 2026, 2027]);
  assert.deepEqual([remindOn("2026-12-28"), remindOn("2026-08-31")], ["2027-06-28", "2027-02-28"]);
});
