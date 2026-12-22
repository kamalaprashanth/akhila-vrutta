// Big bills (approved mockup, 21 Dec 2026): Move money inside the reserve's account (Free ↔ Big bills), out to the main
// account, a transfer counted as big-bills money, and a bill paid for more than the reserve held refilled over the
// months ahead. Made-up sample.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { BB, reserveHeld, reserveState } from "../../app/modules/money/calc/reserve.ts";

const rs = (x: number): number => Math.round(x * 100);
const base = (extra: { slice?: Record<string, unknown>; txns?: Array<Record<string, unknown> & { id: string }> } = {}) => new MoneyData({
  accounts: [
    { id: "hdfc", name: "HDFC", type: "bank", main: true, opening: rs(200000), openDate: "2026-01-01" },
    { id: "slice", name: "Slice", type: "bank", reserve: true, opening: rs(150000), openDate: "2026-01-01", reserveStart: rs(20000), ...(extra.slice ?? {}) },
  ],
  recurring: [{ id: "ins", name: "Health insurance", type: "expense", amount: rs(36000), freq: "triennial", start: "2027-06" }],
  txns: extra.txns ?? [],
}, "2026-12-21");

test("Move money: Free → Big bills raises what's held and lowers the set-aside; Big bills → Free does the reverse", () => {
  const d0 = base(), s0 = reserveState(d0);
  const d1 = base({ slice: { atomMoves: [{ id: "m", date: "2026-12-21", from: "", to: BB, amt: rs(10000) }] } }), s1 = reserveState(d1);
  assert.equal(reserveHeld(d1) - reserveHeld(d0), rs(10000));
  assert.ok(s1.setAsideFull < s0.setAsideFull, `${s1.setAsideFull} < ${s0.setAsideFull}`);
  assert.equal(num0(s1.free) - num0(s0.free), -rs(10000), "the free money is that much less");
  const d2 = base({ slice: { atomMoves: [{ id: "m", date: "2026-12-21", from: BB, to: "", amt: rs(5000) }] } });
  assert.equal(reserveHeld(d2), rs(15000));
});

test("Big bills → HDFC is a transfer marked from the reserve; a transfer into Slice counted as big bills adds to it", () => {
  const out = base({ txns: [{ id: "t", type: "transfer", accountId: "slice", toAccountId: "hdfc", amount: rs(8000), date: "2026-12-21", pot: "reserve" }] });
  assert.equal(reserveHeld(out), rs(12000));
  const inn = base({ txns: [{ id: "t", type: "transfer", accountId: "hdfc", toAccountId: "slice", amount: rs(50000), date: "2026-11-30", parts: [{ pot: "reserve", amt: rs(30000) }] }] });
  assert.equal(reserveHeld(inn), rs(50000), "only the part counted; the rest stays free");
});

test("a big bill paid for more than the reserve held: the gap is asked for again over the months ahead", () => {
  const paidMore = base({ slice: { reserveStart: rs(5000) }, txns: [{ id: "x", type: "expense", accountId: "slice", amount: rs(9000), date: "2026-11-05", pot: "reserve" }] });
  const even = base({ slice: { reserveStart: rs(0) } });
  assert.equal(reserveHeld(paidMore), -rs(4000));
  assert.ok(reserveState(paidMore).monthly > reserveState(even).monthly, "the ₹4,000 gap raises the asks");
});

const num0 = (v: unknown): number => Number(v ?? 0);

// Insights' later months showed this month's ask (from what the reserve held when December began) after a move had
// filled most of the bill (22 Dec 2026). The same figure must show in Plan ("Next month") and in Insights for January.
test("after a move, Insights' January set-aside is Plan's next-month figure, not December's ask", async () => {
  const { setAsideOf } = await import("../../app/modules/money/calc/reserve.ts");
  const d = base({ slice: { atomMoves: [{ id: "m", date: "2026-12-21", from: "", to: BB, amt: rs(14000) }] } }), st = reserveState(d);
  assert.ok(st.nextMonth < st.monthly, `next ${st.nextMonth} < this month's ${st.monthly}`);
  assert.equal(setAsideOf(d, "2027-01"), st.nextMonth);
  assert.equal(setAsideOf(d, "2027-03"), st.nextMonth);
});

test("nothing moved: next month asks what this month asks (this month's set-aside taken as done)", () => {
  const st = reserveState(base());
  assert.ok(Math.abs(st.nextMonth - st.monthly) <= 100, `next ${st.nextMonth} ≈ this month's ${st.monthly}`);
});

test("a bill due this month comes round again: next month starts saving for its next one", () => {
  const d = new MoneyData({
    accounts: [{ id: "slice", name: "Slice", type: "bank", reserve: true, opening: 0, openDate: "2026-01-01", reserveStart: 0 }],
    recurring: [{ id: "tv", name: "Hotstar", type: "expense", amount: rs(1200), freq: "yearly", start: "2026-12" }],
    txns: [],
  }, "2026-12-10");
  const st = reserveState(d);
  assert.equal(st.monthly, rs(1200), "this month: the whole bill");
  assert.equal(st.nextMonth, rs(110), "next month: the next one spread over 11 months (₹109.09, rounded up)");
});
