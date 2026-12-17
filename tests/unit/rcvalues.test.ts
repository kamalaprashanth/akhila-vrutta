// Records values (approved 17 Dec 2026): two numbers, tags, and worked-out values. Made-up sample.
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcVals, evalFormula, offOf, rangeText, show, type Field, type Reader } from "../../app/modules/records/data.ts";

const store = (cols: Record<string, Array<Record<string, unknown>>>): Reader => ({
  all: (c) => (cols[c] ?? []) as never, get: (c, id) => (cols[c] ?? []).find((x) => x.id === id) as never,
});

test("formula: numbers, names, + − × ÷ ^ and brackets only", () => {
  assert.equal(evalFormula("{Weight} / ({Height} / 100) ^ 2", { weight: 78.4, height: 175 }), 25.6);
  assert.equal(evalFormula("({a} + {b}) × 2", { a: 1, b: 2 }), 6);
  assert.equal(evalFormula("{a} / 0", { a: 1 }), null);
  assert.equal(evalFormula("{missing} + 1", {}), null);
  assert.equal(evalFormula("alert(1)", {}), null);
  assert.equal(evalFormula("{a}; 1", { a: 1 }), null);
});

test("pair: shown as 128/84, either number outside its range counts", () => {
  const f = { id: "bp", head: "h", label: "BP", type: "number", shape: "pair", hi: 130, hi2: 85, unit: "mmHg" } as Field;
  assert.equal(show(f, { id: "1", field: "bp", v: 128, v2: 84, date: "2026-12-17" }), "128/84 mmHg");
  assert.equal(offOf(f, { id: "1", field: "bp", v: 128, v2: 90, date: "2026-12-17" }), "high");
  assert.equal(offOf(f, { id: "1", field: "bp", v: 128, v2: 80, date: "2026-12-17" }), "");
  assert.equal(rangeText(f), "up to 130 / up to 85");
});

test("worked out: one value per date its numbers changed, each with the latest of the others", () => {
  const r = store({
    rcHeads: [{ id: "hd", who: "me", title: "Details", kind: "details" }, { id: "hv", who: "me", title: "Values", kind: "values" }],
    rcFields: [
      { id: "ht", head: "hd", label: "Height", type: "number" },
      { id: "wt", head: "hv", label: "Weight", type: "number", hist: 1 },
      { id: "bmi", head: "hv", label: "BMI", type: "number", hist: 1, shape: "calc", formula: "{Weight} / ({Height} / 100) ^ 2" },
    ],
    rcVals: [{ id: "ht", field: "ht", v: 175, date: "2026-01-01" }, { id: "w1", field: "wt", v: 80, date: "2026-11-01" }, { id: "w2", field: "wt", v: 78.4, date: "2026-12-01" }],
  });
  const vs = calcVals(r, r.get<Field>("rcFields", "bmi")!);
  assert.deepEqual(vs.map((v) => [v.date, v.v]), [["2026-11-01", 26.12], ["2026-12-01", 25.6]]);
});
