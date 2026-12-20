// Parking must never change the main account's month-end (8 Dec 2026, after two bugs found by KP's real use):
// random sequences of what a person does, in any order, checked by the self-check after every step.
import { test } from "node:test";
import assert from "node:assert/strict";

(globalThis as Record<string, unknown>).document ??= { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
(globalThis as Record<string, unknown>).window ??= globalThis;
(globalThis as Record<string, unknown>).localStorage ??= { getItem() { return null; }, setItem() {}, removeItem() {} };

const { MoneyData } = await import("../../app/modules/money/calc/data.ts");
const R = await import("../../app/modules/money/calc/reserve.ts");
const { parkCheck } = await import("../../app/modules/money/views/parkcheck.ts");

type Row = Record<string, unknown> & { id: string };
const rs = (x: number) => Math.round(x * 100);

/** A small world like KP's: HDFC main, Slice the reserve, cards paid from either, a budget to park. */
function world(seed: number) {
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const pick = <X,>(xs: X[]): X => xs[Math.floor(rnd() * xs.length)]!;
  const accounts: Row[] = [
    { id: "hdfc", name: "HDFC", type: "bank", main: true, opening: rs(150000), openDate: "2026-01-01" },
    { id: "slice", name: "Slice", type: "bank", reserve: true, opening: rs(200000), openDate: "2026-01-01" },
    { id: "sbi", name: "SBI", type: "card", stmtDay: 6, dueDay: 26, ...(rnd() < 0.5 ? { payFrom: "slice" } : {}) },
    { id: "cred", name: "CRED", type: "card", stmtDay: 22, dueDay: 12 },
    { id: "tata", name: "TataNeu", type: "card", stmtDay: 1, dueDay: 21, ...(rnd() < 0.3 ? { payFrom: "slice" } : {}) },
  ];
  const txns: Row[] = [
    { id: "s1", type: "expense", accountId: "sbi", date: "2026-11-20", amount: rs(20000 + Math.floor(rnd() * 10000)) },
    { id: "c1", type: "expense", accountId: "cred", date: "2026-11-10", amount: rs(5000 + Math.floor(rnd() * 8000)) },
    { id: "t1", type: "expense", accountId: "tata", date: "2026-11-25", amount: rs(3000 + Math.floor(rnd() * 5000)) },
    { id: "sal", type: "income", accountId: "hdfc", date: "2026-12-01", amount: rs(150000) },
  ];
  const recurring: Row[] = [
    { id: "lr", name: "Loan Repayment", type: "expense", budget: true, amount: rs(100000), freq: "monthly", start: "2026-01", day: pick([10, 20, 31]), accountId: pick(["hdfc", "slice"]) },
    { id: "mt", name: "Maintenance", type: "expense", budget: true, amount: rs(25000), freq: "monthly", start: "2026-01", day: 31, accountId: "hdfc" },
    { id: "emi", name: "Lakeview EMI", type: "expense", amount: rs(8450), freq: "monthly", start: "2026-01", day: 5, accountId: "hdfc" },
  ];
  return { accounts, txns, recurring, rnd, pick };
}

const ACTIONS = ["parkOn", "loanPark", "park", "parkPart", "editPark", "deletePark", "switchBill", "bringBack", "payBill", "payLoan", "skipLoan", "keepLoan", "nextDay"] as const;

test("parking never changes the main account's month-end, whatever the order (1,500 random sequences)", () => {
  const fails: string[] = [];
  for (let seed = 1; seed <= 1500; seed++) {
    const w = world(seed), steps: string[] = [];
    let day = 1 + Math.floor(w.rnd() * 6), n = 0;
    const today = () => `2026-12-${String(day).padStart(2, "0")}`;
    const data = () => new MoneyData({ accounts: w.accounts, txns: w.txns, recurring: w.recurring, categories: [] } as never, today());
    const acc = (id: string) => w.accounts.find((a) => a.id === id)!;
    const rec = (id: string) => w.recurring.find((r) => r.id === id)!;
    const parks = () => w.txns.filter((t) => Array.isArray(t.parts) && (t.parts as { park?: string }[]).some((p) => p.park));
    for (let i = 0; i < 14; i++) {
      const a = w.pick([...ACTIONS]);
      const d = data();
      switch (a) {
        case "parkOn": acc("slice").park = true; break;
        case "loanPark": rec("lr").park = true; break;
        case "park": case "parkPart": {
          const m = R.monthSetAside(d);
          if (!m?.park) continue;
          const lines = [...m.park.cards, ...m.park.budgets].filter((l) => a === "park" || w.rnd() < 0.5);
          if (!lines.length) continue;
          const want = lines.reduce((x, l) => x + l.amt, 0), bills = Math.max(0, want - m.park.carry);
          w.txns.push({ id: `pk${n++}`, type: "transfer", date: today(), accountId: "hdfc", toAccountId: "slice", amount: bills, parts: [{ park: "bills", amt: bills, keys: lines.map((l) => l.key) }] });
          break;
        }
        case "editPark": {
          // by hand: the amount changed, the list of bills lost (as KP did on 8 Dec)
          const p = parks().at(-1); if (!p) continue;
          const extra = rs(w.pick([0, 100000, 25000]));
          p.amount = Number(p.amount) + extra; p.parts = [{ park: "bills", amt: p.amount }];
          break;
        }
        case "deletePark": { const p = parks().at(-1); if (!p) continue; w.txns.splice(w.txns.indexOf(p), 1); break; }
        case "switchBill": {
          const c = acc(w.pick(["sbi", "cred", "tata"]));
          const bills = d.live("accounts").length ? R.parkPlan(d) : null; void bills;
          c.pfx = { ...((c.pfx as Record<string, string>) || {}), [`2026-12-${String(c.stmtDay).padStart(2, "0")}`]: w.pick(["hdfc", "slice"]) };
          break;
        }
        case "bringBack": {
          const h = R.parkHeld(d); if (h < 100) continue;
          const amt = Math.round(h * w.pick([0.2, 0.5, 1]));
          w.txns.push({ id: `bb${n++}`, type: "transfer", date: today(), accountId: "slice", toAccountId: "hdfc", amount: amt, back: "park" });
          break;
        }
        case "payBill": {
          const c = acc(w.pick(["sbi", "cred", "tata"]));
          const it = { src: "c", id: c.id, key: `c:${c.id}|2026-12-${String(c.stmtDay).padStart(2, "0")}` } as never;
          const from = R.itemAcc(d, it);
          const bill = R.parkPlan(d)?.cards.find((l) => l.id === c.id)?.amt ?? 0;
          const owed = bill || -d.live<Row & { accountId?: string; amount?: number; type?: string }>("txns").filter((t) => t.accountId === c.id).reduce((x, t) => x - Number(t.amount ?? 0), 0);
          if (owed < 100) continue;
          // (same-day order isn't recorded: a payment from Slice before anything was parked is dated the day before)
          const dt = from === "slice" && !parks().length ? "2026-11-30" : today();
          w.txns.push({ id: `pay${n++}`, type: "transfer", date: dt, accountId: from || "hdfc", toAccountId: c.id, amount: owed });
          break;
        }
        case "payLoan": {
          const r = rec("lr");
          if ((r.ov as Record<string, number> | undefined)?.["2026-12"] === 0) continue;
          const dt = r.accountId === "slice" && !parks().length ? "2026-11-30" : today();
          w.txns.push({ id: `lp${n++}`, type: "expense", date: dt, accountId: String(r.accountId), amount: Number(r.amount), budgetId: "lr" });
          r.ov = { ...((r.ov as object) || {}), "2026-12": 0 };   // paid: nothing more this month
          break;
        }
        case "skipLoan": rec("lr").ov = { ...((rec("lr").ov as object) || {}), "2026-12": 0 }; break;
        case "keepLoan": {
          const h = R.parkHeld(d); if (h < 100 || !acc("slice").park) continue;
          rec("lr").ov = { ...((rec("lr").ov as object) || {}), "2026-12": 0 };
          acc("slice").parkKept = { "2026-12": Math.min(h, Number(rec("lr").amount)) };
          break;
        }
        case "nextDay": day = Math.min(30, day + 1 + Math.floor(w.rnd() * 6)); break;
      }
      steps.push(`${a}@${day}`);
      const c = parkCheck(data());
      if (c && !c.ok) { fails.push(`seed ${seed}: ${steps.join(" → ")}: shown ${c.shown / 100}, expected ${c.expect / 100}`); break; }
      assert.ok(R.parkHeld(data()) >= 0);
    }
  }
  assert.equal(fails.length, 0, `${fails.length} sequences broke the month-end:\n${fails.slice(0, 8).join("\n")}`);
});

// KP's phone, 12 Dec 2026 ("counted twice (main account lower)"): one bill parked, then switched to the main account
// and paid from it; the money parked for it stays in the reserve's account as spare and lowers what's left to park.
// The month-end counted that spare twice: gone from the main account, and not taken off the rest still to park.
test("a parked bill switched to the main account and paid there: its parked money isn't counted twice", () => {
  const accounts: Row[] = [
    { id: "hdfc", name: "HDFC", type: "bank", main: true, opening: rs(150000), openDate: "2026-01-01" },
    { id: "slice", name: "Slice", type: "bank", reserve: true, park: true, opening: rs(200000), openDate: "2026-01-01" },
    { id: "sbi", name: "SBI", type: "card", stmtDay: 6, dueDay: 26, payFrom: "slice" },
    { id: "cred", name: "CRED", type: "card", stmtDay: 22, dueDay: 12 },
    { id: "tata", name: "TataNeu", type: "card", stmtDay: 1, dueDay: 21, payFrom: "slice", pfx: { "2026-12-01": "hdfc" } },
  ];
  const txns: Row[] = [
    { id: "s1", type: "expense", accountId: "sbi", date: "2026-11-20", amount: rs(20355) },
    { id: "c1", type: "expense", accountId: "cred", date: "2026-11-10", amount: rs(8507) },
    { id: "t1", type: "expense", accountId: "tata", date: "2026-11-25", amount: rs(4187) },
    { id: "sal", type: "income", accountId: "hdfc", date: "2026-12-01", amount: rs(150000) },
    { id: "pk", type: "transfer", date: "2026-12-06", accountId: "hdfc", toAccountId: "slice", amount: rs(4187), parts: [{ park: "bills", amt: rs(4187), keys: ["c:tata|2026-12-01"] }] },
    { id: "pay", type: "transfer", date: "2026-12-06", accountId: "hdfc", toAccountId: "tata", amount: rs(4187) },
  ];
  const d = new MoneyData({ accounts, txns, recurring: [], categories: [] } as never, "2026-12-06");
  assert.equal(R.parkPlan(d)?.carry, rs(4187));
  const c = parkCheck(d)!;
  assert.ok(c.ok, `shown ${c.shown / 100}, expected ${c.expect / 100}`);
});

// KP's phone, 19 Dec 2026 ("counted twice (main account lower)", ₹298.84 on his data): the main account earns interest
// (credited daily), so parking lowers its interest estimate by what the parked money would have earned there. That's
// real, not a fault: the check takes it out.
test("parking lowers the main account's interest estimate: not a self-check failure", () => {
  const accounts: Row[] = [
    { id: "hdfc", name: "HDFC", type: "bank", main: true, opening: rs(200000), openDate: "2026-01-01", rate: 7, credit: "daily" },
    { id: "slice", name: "Slice", type: "bank", reserve: true, park: true, opening: rs(50000), openDate: "2026-01-01" },
    { id: "sbi", name: "SBI", type: "card", stmtDay: 6, dueDay: 26 },
  ];
  const txns: Row[] = [
    { id: "s1", type: "expense", accountId: "sbi", date: "2026-11-20", amount: rs(90000) },
    { id: "pk", type: "transfer", date: "2026-12-08", accountId: "hdfc", toAccountId: "slice", amount: rs(90000), parts: [{ park: "bills", amt: rs(90000), keys: ["c:sbi|2026-12-06"] }] },
  ];
  const d = new MoneyData({ accounts, txns, recurring: [], categories: [] } as never, "2026-12-10");
  const c = parkCheck(d)!;
  assert.ok(c.ok, `shown ${c.shown / 100}, expected ${c.expect / 100}`);
});
