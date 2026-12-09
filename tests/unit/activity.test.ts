// The activity log (9 Dec 2026): actions in words with their amounts; the private space's own records (its keys)
// never; a bulk change counted, not listed; pages named plainly.
import "../../app/core/features.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { __test } from "../../app/core/activity.ts";
import { PRIVATE } from "../../app/core/store.ts";

test("an added, changed and deleted transaction, with amounts", () => {
  const add = __test.describe([{ c: "txns", id: "t1", after: { id: "t1", desc: "Groceries", amount: 123450, date: "2026-12-09" } }]);
  assert.equal(add.length, 1);
  assert.equal(add[0]!.k, "add");
  assert.match(add[0]!.s, /Added transaction: Groceries · ₹1,234\.50/);
  const edit = __test.describe([{ c: "txns", id: "t1", before: { id: "t1", desc: "Groceries", amount: 123450 }, after: { id: "t1", desc: "Groceries", amount: 150000 } }]);
  assert.match(edit[0]!.s, /Changed transaction: Groceries · ₹1,500(\.00)? \(₹1,234\.50 → ₹1,500(\.00)?\)/);
  const del = __test.describe([{ c: "txns", id: "t1", before: { id: "t1", desc: "Groceries", amount: 150000 }, after: null }]);
  assert.equal(del[0]!.k, "del");
  assert.match(del[0]!.s, /Deleted transaction: Groceries/);
});
test("the private space's own records are never logged", () => {
  assert.deepEqual(__test.describe([{ c: PRIVATE, id: "room:x", after: { id: "room:x", key: "secret-key", name: "Ravi" } }]), []);
});
test("a change with nothing but its timestamp isn't logged", () => {
  assert.deepEqual(__test.describe([{ c: "habits", id: "h", before: { id: "h", name: "Walk", up: 1 }, after: { id: "h", name: "Walk", up: 2 } }]), []);
});
test("an import is counted, not listed", () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ c: "txns", id: `t${i}`, after: { id: `t${i}`, amount: 100 } }));
  const d = __test.describe(many);
  assert.equal(d.length, 1);
  assert.match(d[0]!.s, /Changed 30 records \(Transaction 30\)/);
});
test("pages in words; the private space's address isn't", () => {
  assert.equal(__test.pageName("#/money/activity"), "Opened Money › Activity");
  assert.equal(__test.pageName(""), "Opened Today");
  assert.equal(__test.pageName("#/private"), "");
});
