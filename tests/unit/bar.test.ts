// The new look's bottom bar: three of your choice; the look before it still finds four (27 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
const m = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
const { barTabs, dockTabs, setBarTabs, withFourth } = await import("../../app/core/bar.ts");
test("three places saved, with a different fourth behind them", () => {
  assert.deepEqual(dockTabs(), ["today", "money", "habits"]);
  setBarTabs(withFourth(["today", "money", "records"])); assert.deepEqual([dockTabs(), barTabs()], [["today", "money", "records"], ["today", "money", "records", "docs"]]);
  setBarTabs(withFourth(["docs", "money", "records"])); assert.deepEqual([dockTabs(), barTabs()[3]], [["docs", "money", "records"], "today"]);
  setBarTabs(withFourth(["docs", "today", "habits"])); assert.equal(new Set(barTabs()).size, 4); assert.deepEqual(dockTabs(), ["docs", "today", "habits"]);
});
