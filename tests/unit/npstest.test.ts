// The NPS test's reading and report (29 Dec 2026): nothing personal in it. Made-up statements.
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error: a plain script, shared with the page tests
import { rows } from "../android/npsstmt.mjs";
import { npsJudge, npsReport, npsSays } from "../../app/modules/money/ui/npsread.ts";

const s = { E: [4812.331, 60.2914], C: [1204.118, 48.101], G: [905.442, 42.365] }, none = { steps: ["1s opened cra.nps-proteantech.in/CRA"], shapes: [], hosts: [], asks: ["POST cra.nps-proteantech.in/CRA/x.do"], files: [] };
test("a year's statement is read, and its layout told without names or figures", () => {
  const r = npsJudge(rows({ s, paid: [["06-Nov-2026", "", 10000], ["12-May-2026", "", 5000]] })); assert.equal(npsSays(r), "Read: 3 schemes, 2 contributions");
  const rep = npsReport(none, [r, npsJudge([[{ x: 1, v: "Ravi 98765" }]]), { st: null, locked: true, why: "PasswordException", shape: "" }]);
  for (const x of ["SAMPLE", "SHRI", "PERSON", "Ravi", "98765", "110099", "4,812", "10,000"]) assert.ok(!rep.includes(x), x);
  assert.match(rep, /POST cra\.nps/); assert.match(rep, /couldn't read it/); assert.match(rep, /locked with a password/); assert.match(rep, /Total Units/);
});
