// Phase 2 review (approved 23 Dec 2026): the Android app carries the website's policy; a file made to do harm can't put
// text where the app expects numbers and dates. Made-up values.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error a build script, without types
import { pagePolicy, withPolicy } from "../../scripts/app-csp.mjs";
import { parseOldExport } from "../../app/modules/money/import.ts";

test("the policy goes first in the page, once, the same as the website's", () => {
  const p = pagePolicy(), page = withPolicy(withPolicy('<!doctype html><html><head><meta charset="utf-8"><script src="config.js"></script></head></html>'));
  assert.match(p, /script-src 'self' 'wasm-unsafe-eval'/); assert.doesNotMatch(p, /script-src[^;]*'unsafe-inline'/); assert.doesNotMatch(p, /frame-ancestors/);
  assert.equal(page.match(/Content-Security-Policy/g)!.length, 1);
  assert.ok(page.indexOf("Content-Security-Policy") < page.indexOf("<script"));
});

test("an imported file: harmful text in number and date fields is left out; names, notes and good numbers stay", () => {
  const X = '9<img src=x onerror="1">';
  const { records } = parseOldExport({ data: {
    accounts: [{ id: "a", name: "A & B <Bank>", type: "bank", rate: X, opening: 5 }],
    loans: [{ id: "l", name: "L", kind: "hybrid", bank: { day: X, start: `2026-01${X}`, rate: 9.5 } }],
    recurring: [{ id: "r", name: "R", type: "expense", amount: 5, day: X, start: "2026-01", freq: "monthly" }, { id: "s", name: "S", type: "expense", amount: 5, day: "7", start: "2026-01", freq: "monthly" }],
  } } as never);
  const r = records as unknown as Record<string, Array<Record<string, unknown>>>;
  assert.equal("rate" in r.accounts![0]!, false); assert.equal(r.accounts![0]!.name, "A & B <Bank>");
  assert.deepEqual(r.loans![0]!.bank, { rate: 9.5 });
  assert.equal("day" in r.recurring![0]!, false); assert.equal(r.recurring![1]!.day, "7"); assert.equal(r.recurring![0]!.start, "2026-01");
});
