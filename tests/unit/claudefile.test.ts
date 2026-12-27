// Files for Claude: hiding details in a statement and in the Money copy, and reading what comes back (27 Dec 2026). All made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData, type Rec } from "../../app/modules/money/calc/data.ts";
import { undoOps, type BTxn } from "../../app/modules/money/calc/bankmatch.ts";
import { balOn, copyFor, helpOf, helpRec, readBack, settleBack, writesFor } from "../../app/modules/money/calc/claudefile.ts";
import { count, hideAll, Hider, newRules, otherSide, restore, visible } from "../../app/modules/money/calc/hidewords.ts";
import { checkupCols } from "../../app/modules/money/checkup.ts";

const who = () => ({ people: [] as string[], firms: [] as string[] }), hider = (words: string[] = [], more: object = {}, w = who()): Hider => new Hider({ ...newRules(), words, ...more }, w);
test("what's typed is hidden however the bank prints it", () => {
  const h = hider(["Kiran Rao", "50100012345678", "+91 98450 00000", "12 Lake Road"], { ids: false, refs: false, people: false });
  for (const t of ["IMPS-KIRAN RAO-RENT", "IMPS-Rao Kiran-RENT", "IMPS-KIRANRAO-RENT", "IMPS-KIRAN.RAO-RENT", "IMPS-KI RAN RAO-RENT", "IMPS-50100012345678-RENT", "IMPS-5010 0012 345678-RENT", "IMPS-9845000000-RENT", "IMPS-98450-00000-RENT", "IMPS-12, Lake  Road-RENT"]) assert.equal(h.line(t), "IMPS-Hidden-RENT", t);
  assert.equal(h.line("UPI-KIRANA STORE"), "UPI-KIRANA STORE"); assert.equal(h.line("UPI-SHANKIRAN RAO"), "UPI-SHANKIRAN RAO", "not inside another name");
  assert.equal(h.note("Lunch with Kiran"), "Lunch with Hidden");
  assert.equal(count("Kiran Rao", "KIRAN RAO, RAO KIRAN and Kiran"), 2); assert.equal(count("x", "x x"), 0);
});
test("UPI IDs, phones and references go, people become the same number, shops stay", () => {
  const w = who(), h = hider([], {}, w), out = hideAll(h, ["UPI-TEA SHOP-tea@ybl-522310447712-FOR MEENA IYER", "UPI-MEENA IYER-meena.i@okbank-5223104477", "TO TRANSFER-UPI/DR/520012345678/SUNITA /HDFC/sunita.s@ok/Payment", "UPI-GREEN BASKET-gb@upi-5223981120", "NEFT-HDFCN52026040112-EXAMPLE TECH PVT LTD-SALARY AUG 2026", "UPI-SRI BALAJI-paytmqr2810@paytm-1", "INTEREST PAID TILL 30-JUN-2026", "ACH D- HDFC HOME LOAN-123456"]);
  assert.deepEqual(w, { people: ["Meena Iyer", "Sunita"], firms: ["Example Tech Pvt Ltd"] });
  assert.equal(out[0], "UPI-TEA SHOP-FOR Person 1", "met later, hidden earlier"); assert.equal(out[1], "UPI-Person 1"); assert.match(out[2]!, /Person 2/); assert.equal(out[3], "UPI-GREEN BASKET"); assert.equal(out[4], "NEFT-Employer 1-SALARY AUG 2026"); assert.match(out[5]!, /SRI BALAJI/); assert.equal(out[6], "INTEREST PAID TILL 30-JUN-2026"); assert.equal(out[7], "ACH D - HDFC HOME LOAN");
  assert.ok(!out.some((t) => /@|\d{5}|meena|sunita|example/i.test(t)), out.join("\n"));
  assert.equal(otherSide("UPI-S MEENA-x@ybl")?.name, "S MEENA"); assert.equal(otherSide("UPI-SRI GROCERY-x@ybl")?.kind, "shop"); assert.equal(hider([], { show: ["SRI RAMA"] }).line("UPI-SRI RAMA-x@y-1"), "UPI-SRI RAMA-1");
  assert.equal(h.note("Paid Meena for trip, 9845012345"), "Paid Person 1 for trip"); assert.equal(h.note("sunita milk"), "Person 2 milk"); assert.equal(h.name("Test 50100012"), "Test");
  assert.deepEqual(visible(["UPI-GREEN BASKET", "UPI-Person 1-GREEN"]).map((x) => x[0]), ["GREEN", "BASKET"]);
  assert.equal(restore("Paid Person 1, Employer 1", w), "Paid Meena Iyer, Example Tech Pvt Ltd"); assert.equal(restore("Hidden trip", w), ""); assert.equal(restore("Person 9", w), "Person 9");
});
const T0 = Date.UTC(2026, 11, 1), made = Date.UTC(2026, 11, 20);
const D = (more: object[] = [], settings: object[] = []): MoneyData => new MoneyData({
  accounts: [{ id: "h", name: "Test 50100012345678", type: "bank", opening: 1000000 }, { id: "s", name: "Second", type: "bank", opening: 0 }],
  categories: [{ id: "g", name: "Groceries", kind: "expense" }, { id: "f", name: "Food", kind: "expense" }, { id: "i", name: "Interest", kind: "income" }],
  loans: [{ id: "l1", name: "Meena", kind: "family", lender: "Meena", notes: "private" }],
  txns: [{ id: "a", type: "expense", date: "2026-08-12", amount: 150000, accountId: "h", categoryId: "g", note: "Veg with Kiran", updatedAt: T0, geo: "secret" }, { id: "b", type: "expense", date: "2026-08-14", amount: 50000, accountId: "h", categoryId: "g", note: "Medicine", updatedAt: T0 }, { id: "c", type: "loan", act: "repay", date: "2026-08-15", amount: 20000, accountId: "h", loanId: "l1", updatedAt: T0 }, { id: "x", type: "expense", date: "2026-08-16", amount: 30000, accountId: "h", categoryId: "f", updatedAt: T0 }, { id: "o", type: "expense", date: "2026-02-01", amount: 100, accountId: "h", categoryId: "f", note: "old year", updatedAt: T0 }, ...more],
  settings: [{ id: "profile", pan: "ABCDE1234F" }, ...settings] } as unknown as Record<string, Rec[]>, "2026-12-27");
test("the Money copy holds only the listed fields, hidden", () => {
  const w = who(), c = copyFor(D(), hider(["Kiran"], {}, w), "2026-04-01", made), s = JSON.stringify(c.file);
  assert.equal(c.entries, 4); assert.ok(!/kiran|meena|secret|private|ABCDE|50100|old year/i.test(s), s); assert.deepEqual(w.people, ["Meena"]);
  const f = c.file as { txns: Record<string, unknown>[]; accounts: { id: string; balanceNow: number }[] }; assert.deepEqual(f.txns[0], { id: "a", date: "2026-08-12", type: "expense", amount: 1500, account: "h", category: "g", note: "Veg with Hidden" }); assert.equal(f.txns[2]!.keep, true); assert.equal(f.accounts[0]!.balanceNow, 7499);
});
const file = (changes: unknown[], more: object = {}): unknown => ({ app: "Akhila Vrutta", kind: "claude-changes", v: 1, made, changes, ...more });
const OK = [{ do: "split", id: "a", into: [{ date: "2026-08-10", amount: 400, note: "Veg" }, { date: "2026-08-11", amount: 600, category: "f", note: "Lunch with Person 1" }, { date: "2026-08-12", amount: 500 }] }, { do: "edit", id: "b", set: { amount: 487, note: "Hidden medicine" } }, { do: "add", date: "2026-08-20", type: "income", amount: 7.42, account: "h", category: "i", note: "Interest" }, { do: "remove", id: "x" }];
test("Claude's changes: read, names back, balance checked, saved once, undone", () => {
  const d = D(), w = { people: ["Meena Iyer"], firms: [] }, B = readBack(d, file(OK), w); assert.deepEqual(B.bad, []); assert.deepEqual(B.changes.map((c) => c.kind), ["split", "amount", "add", "remove"]);
  assert.equal(B.changes[0]!.now[1]!.note, "Lunch with Meena Iyer"); assert.equal(B.changes[1]!.now[0]!.note, "Medicine", "a hidden word never replaces the note"); assert.equal(B.changes[0]!.now[2]!.note, "Veg with Kiran");
  const bal = 1000000 - 100 - 150000 - 48700 - 20000 + 742, good = settleBack(d, B, { h: { to: "2026-12-26", bal } }), off = settleBack(d, B, { h: { to: "2026-12-26", bal: bal + 24000 } });
  assert.equal(good.use.length, 4); assert.ok(good.accounts[0]!.ok); assert.equal(off.use.length, 0); assert.equal(off.held.length, 4);
  const W = writesFor(d, good.use, made + 5), m = new Map(d.all("txns").map((t) => [t.id, t])); for (const o of W.ops) m.set(o.r.id, o.r);
  const after = new MoneyData({ accounts: d.all("accounts"), categories: d.all("categories"), txns: [...m.values()] } as unknown as Record<string, Rec[]>, d.today); assert.equal(balOn(after, "h", null, "2026-12-26"), bal); assert.equal(after.live("txns").length, 7);
  const again = readBack(after, file(OK), w); assert.equal(again.changes.length, 0); assert.equal(again.done, 4, "the same file twice adds nothing");
  const u = undoOps(after, W.was, W.add, made + 5, made + 9); for (const o of u.ops) m.set(o.r.id, o.r); assert.equal(u.kept, 0);
  const back = new MoneyData({ accounts: d.all("accounts"), txns: [...m.values()] } as unknown as Record<string, Rec[]>, d.today); assert.equal(back.live<BTxn>("txns").length, 5); assert.equal(balOn(back, "h", null, d.today), balOn(d, "h", null, d.today)); assert.equal(back.byId<BTxn>("txns", "a")!.note, "Veg with Kiran");
});
test("an entry changed since the copy is left alone, and wrong changes are refused one by one", () => {
  const B = readBack(D([{ id: "n", type: "expense", date: "2026-08-20", amount: 100, accountId: "h", updatedAt: made + 1 }]), file([{ do: "edit", id: "n", set: { amount: 5 } }, { do: "remove", id: "c" }, { do: "edit", id: "zz", set: { amount: 5 } }, { do: "edit", id: "b", set: { category: "i" } }, { do: "edit", id: "a", set: { hist: true } }, { do: "add", date: "2027-05-01", type: "expense", amount: 5, account: "h" }, { do: "add", date: "2026-05-01", type: "transfer", amount: 5, account: "h", to: "h" }, { do: "split", id: "x", into: [{ date: "2026-08-10", amount: 1 }] }, { do: "wipe" }, { do: "add", date: "2026-05-01", type: "expense", amount: "5", account: "h" }]), who());
  assert.equal(B.newer, 1); assert.equal(B.changes.length, 0); assert.equal(B.bad.length, 9, B.bad.join("\n"));
  for (const bad of [null, [], { kind: "claude-copy" }, file([], { v: 2 }), file([], { made: "x" }), { data: {} }]) assert.throws(() => readBack(D(), bad, who()));
});
test("a transfer holds back both accounts when one doesn't match", () => {
  const d = D(), B = readBack(d, file([{ do: "add", date: "2026-08-20", type: "transfer", amount: 100, account: "h", to: "s" }, { do: "edit", id: "b", set: { category: "f" } }]), who());
  const R = settleBack(d, B, { h: { to: "2026-12-26", bal: balOn(d, "h", null, "2026-12-26") - 10000 }, s: { to: "2026-12-26", bal: 5 } }); assert.equal(R.use.length, 0); assert.ok(R.accounts.every((a) => !a.ok));
});
test("the names are kept in one record, and the check-up copy leaves it and bank checks out", () => {
  const h = { who: { people: ["Meena"], firms: [] }, banks: { h: { to: "2026-12-26", bal: 5 } } }, r = helpRec(h, 1); assert.deepEqual(helpOf(D([], [r])), h); assert.deepEqual(helpOf(D()).who, who());
  const out = checkupCols({ settings: [r, { id: "bankdraft:h", lines: "[Meena]" }, { id: "bankdone:h", was: "Meena" }, { id: "bankcats", cats: "meena" }, { id: "claudedone", was: "Meena" }, { id: "app", emMonths: 6 }] as unknown as Rec[] }); assert.deepEqual(out.settings!.map((x) => x.id), ["app"]);
});
