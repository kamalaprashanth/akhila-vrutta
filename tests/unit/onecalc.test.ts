// One calculation for every design (owner, 31 Dec 2026): a page's drawing never adds up money. The sums are in calc/, so
// Sunrise and the new design can't show different figures. Left out below: chart heights, a latest date, a largest payment, a count.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { sumBy } from "../../app/modules/money/calc/lists.ts";

const M = new URL("../../app/modules/money/", import.meta.url), read = (p: string): string => readFileSync(new URL(p, M), "utf8");
const ALLOWED: Record<string, number> = { "charts.ts": 4, "bank.ts": 2, "gains.ts": 1, "home.ts": 1, "kite.ts": 1, "sunhome.ts": 1, "us.ts": 1 };

test("the pages' drawings don't add up money: that's in calc/", () => {
  for (const f of readdirSync(new URL("views/", M))) {
    const n = (read(`views/${f}`).match(/\.reduce(<[^>]*>)?\(/g) ?? []).length;
    assert.ok(n <= (ALLOWED[f] ?? 0), `views/${f} adds something up ${n} times (${ALLOWED[f] ?? 0} known): put the sum in calc/ and use it from there`);
  }
});
test("calc/ knows nothing of the pages: it can serve any design", () => {
  for (const f of readdirSync(new URL("calc/", M))) for (const m of read(`calc/${f}`).matchAll(/^import (?!type).*from "([^"]+)"/gm)) assert.ok(!/\/(views|ui|sun)\//.test(m[1]!), `calc/${f} imports ${m[1]}`);
});
test("sumBy gives each function the item alone, never its place in the list", () => {
  const got: unknown[][] = [];
  assert.equal(sumBy([5, 6], (...a: unknown[]) => { got.push(a); return a[0] as number; }), 11); assert.deepEqual(got, [[5], [6]]);
});
