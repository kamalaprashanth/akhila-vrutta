// A loan someone shares with you, in the new design (31 Dec 2026): the one amount it shows is the list's, and nothing can be changed.
import { test } from "node:test";
import assert from "node:assert/strict";
(globalThis as { document?: unknown }).document ??= undefined;
import { owedOn, type LoanSnap } from "../../app/modules/loanshare/data.ts";
import { newShared } from "../../app/orbit/shared.ts";
import { formatINR } from "../../app/core/money.ts";

const plan = Array.from({ length: 12 }, (_, i) => ({ ym: `${i < 6 ? 2026 : 2027}-${String(i < 6 ? i + 7 : i - 5).padStart(2, "0")}`, amount: 350000, st: (i < 5 ? "paid" : i === 5 ? "missed" : i === 6 ? "due" : "later") as "paid" }));
const snap: LoanSnap = { v: 1, name: "Car <b>loan", who: "Arjun Rao", kind: "family", owed: 23000000, out: 23000000, borrowed: 30000000, repaid: 7000000, pays: plan.slice(0, 5).map((p, i) => ({ id: `p${i}`, date: `${p.ym}-01`, amount: p.amount })), asOf: "2026-12-31", given: [{ id: "g", date: "2025-04-01", amount: 30000000 }], plan };
test("it shows what's owed, the same amount as the list, and escapes their words", () => {
  const h = newShared(snap, "Arjun Rao", false, false), t = h.replace(/<[^>]*>/g, "");
  assert.ok(t.includes(formatINR(owedOn(snap).amount, { paise: true }))); assert.ok(/Arjun Rao owes you/.test(t)); assert.ok(!h.includes("Car <b>loan")); assert.ok(/Missed/.test(t));
  assert.equal((h.match(/<button/g) ?? []).length, 1, "only Remove from my list");
});
test("stopped, or still loading", () => { assert.ok(/stopped sharing/.test(newShared(null, "Arjun", true, false))); assert.ok(/Loading/.test(newShared(null, "Arjun", false, false))); });
