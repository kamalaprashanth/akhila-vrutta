// Bill reminders (8 Dec 2026): each regular item is reminded on its real due days, from its start month and every so
// many months; a yearly bill starting next July was reminded this month on its day of the month.
import { test } from "node:test";
import assert from "node:assert/strict";
(globalThis as Record<string, unknown>).document ??= { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
(globalThis as Record<string, unknown>).window ??= globalThis;
(globalThis as Record<string, unknown>).localStorage ??= { getItem() { return null; }, setItem() {}, removeItem() {} };
const { MoneyData } = await import("../../app/modules/money/calc/data.ts");
const { phoneItems, reminderItems } = await import("../../app/modules/money/views/more.ts");
const { phoneReminders } = await import("../../app/modules/money/ui/phone.ts");

const rec = (id: string, freq: string, start: string, day: number, extra = {}) => ({ id, name: id, type: "expense", amount: 100000, freq, start, day, ...extra });
const d = new MoneyData({ accounts: [], txns: [], categories: [], loans: [], recurring: [
  rec("Google One", "yearly", "2027-07", 8), rec("Amaze Insurance", "yearly", "2027-03", 9),
  rec("Netflix", "monthly", "2026-01", 20), rec("Broadband", "halfyearly", "2026-07", 15), rec("Old", "monthly", "2026-01", 3, { end: "2026-11" }),
] } as never, "2026-12-08");

test("each item's first reminder is its real next due day", () => {
  const by = Object.fromEntries(reminderItems(d).map((x) => [x.t, x.d]));
  assert.equal(by["Google One due"], "2027-07-08");
  assert.equal(by["Amaze Insurance due"], "2027-03-09");
  assert.equal(by["Netflix due"], "2026-12-20");
  assert.equal(by["Broadband due"], "2027-01-15");
  assert.equal(by["Old due"], undefined, "ended last month");
});

test("the phone gets no reminder this month for a yearly bill due next year", () => {
  const titles = phoneReminders(phoneItems(d), new Date(2026, 11, 8, 8, 0), 45).map((r) => `${r.title} ${r.at.getDate()}/${r.at.getMonth() + 1}`);
  assert.ok(!titles.some((t) => /Google One|Amaze/.test(t)), titles.join(", "));
  assert.ok(titles.includes("Netflix due today 20/12") && titles.includes("Broadband due tomorrow 14/1"), titles.join(", "));
});

test("a reminder's tap finds its item by name (10 Dec 2026)", async () => {
  const { findOf } = await import("../../app/core/reminders.ts");
  assert.equal(findOf("AC service due tomorrow"), "AC service");
  assert.equal(findOf("Sample rent due today"), "Sample rent");
  assert.equal(findOf("Passport · KP expires in 30 days"), "Passport · KP");
  assert.equal(findOf("Amma's birthday"), "Amma's birthday");
});

/* ---------- only what's still asked for (27 Dec 2026) ---------- */
const t0 = new Date(2026, 11, 8, 8, 0);
const with_ = (o: Record<string, unknown>): string[] => { const m = new MoneyData({ accounts: [{ id: "bk", name: "Bank", type: "bank", opening: 10000000 }], txns: [], categories: [], loans: [], recurring: [], ...o } as never, "2026-12-08"); return phoneReminders(phoneItems(m), t0, 45).map((r) => `${r.title} ${r.at.getDate()}/${r.at.getMonth() + 1}`); };
const net = (extra = {}): unknown => rec("Netflix", "monthly", "2026-01", 20, { accountId: "bk", ...extra });
test("a bill skipped this month isn't reminded this month, and is again next month", () => {
  assert.deepEqual(with_({ recurring: [net()] }), ["Netflix due tomorrow 19/12", "Netflix due today 20/12", "Netflix due tomorrow 19/1", "Netflix due today 20/1"]);
  assert.deepEqual(with_({ recurring: [net({ ov: { "2026-12": 0 } })] }), ["Netflix due tomorrow 19/1", "Netflix due today 20/1"]);
  assert.equal(with_({ recurring: [net({ ov: { "2026-12": 50000 } })] }).length, 4, "a changed amount still is");
  const skip = new MoneyData({ accounts: [], txns: [], categories: [], loans: [], recurring: [net({ ov: { "2026-12": 0 } })] } as never, "2026-12-08"); assert.equal(reminderItems(skip)[0]!.d, "2027-01-20", "the calendar file starts next month too");
});
test("a bill already marked paid isn't reminded for that month", () => {
  const paid = { id: "t1", type: "expense", date: "2026-12-07", amount: 100000, accountId: "bk", link: "r:Netflix|2026-12" };
  assert.deepEqual(with_({ recurring: [net()], txns: [paid] }), ["Netflix due tomorrow 19/1", "Netflix due today 20/1"]);
  assert.deepEqual(with_({ recurring: [net()], txns: [paid, { ...paid, id: "t2", link: "r:Netflix|2027-01" }] }), [], "nor one paid ahead");
});
test("a budget is reminded only while something is left of it; income never", () => {
  const b = rec("Groceries", "monthly", "2026-01", 20, { budget: true, accountId: "bk" }), spent = { id: "s", type: "expense", date: "2026-12-05", amount: 100000, accountId: "bk", budgetId: "Groceries" };
  assert.equal(with_({ recurring: [b] }).length, 4); assert.equal(with_({ recurring: [b], txns: [spent] }).filter((x) => x.endsWith("/12")).length, 0);
  assert.deepEqual(with_({ recurring: [rec("Salary", "monthly", "2026-01", 20, { type: "income", accountId: "bk" })] }), []);
});
