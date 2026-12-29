// Capital gains, worked out by hand (26 Dec 2026): dates, oldest sold first, the year's tax, and dividend links.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import { holdingSum, type Holding } from "../../app/modules/money/calc/invest.ts";
import { clearMatch, dividends, fifo, freeUnits, holdGains, isLong, kindOfTax, longFrom, quote, taxOn, yearGains, type GHold } from "../../app/modules/money/calc/gains.ts";

const near = (a: number, b: number, by = 1): void => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const D = (x: object, today = "2026-12-26"): MoneyData => new MoneyData(x as never, today);
const G = (d: MoneyData, id = "h") => holdGains(d, d.byId<GHold>("holdings", id)!);
const hand = (id: string, date: string, qty: number, price: number, side = "buy") => ({ id, hold: "h", broker: "By hand", sym: "X", date, side, qty, price });
const fund = { id: "h", type: "Mutual Fund", name: "Index fund", openUnits: 1000, openInvested: 25600000, price: 320, inclTo: "2026-12-01" };
const buys = [hand("a", "2024-01-10", 300, 200), hand("b", "2024-08-05", 250, 250), hand("c", "2026-03-12", 250, 290), hand("e", "2026-09-03", 200, 305)];

test("long-term starts the day after 12 or 24 months; a debt fund bought from April 2023 never gets there", () => {
  assert.equal(longFrom("equity", "2025-12-26"), "2026-12-27");
  assert.equal(isLong("equity", "2025-12-26", "2026-12-26"), false); assert.equal(isLong("equity", "2025-12-25", "2026-12-26"), true);
  assert.equal(longFrom("us", "2024-02-29"), "2026-03-01"); assert.equal(longFrom("equity", "2024-02-29"), "2025-03-01");
  assert.equal(longFrom("debt", "2023-04-01"), ""); assert.equal(longFrom("debt", "2023-03-31"), "2025-04-01");
});
test("the approved example: ₹3,20,000 of an index fund, and a part of it", () => {
  // ₹64,000 of the ₹1.25 lakh is used by a sale earlier this year
  const d = D({ holdings: [fund, { id: "s", type: "Mutual Fund", name: "Small cap fund", openUnits: 0, price: 310 }],
    trades: [...buys, { ...hand("x", "2023-01-02", 400, 150), hold: "s" }, { ...hand("y", "2026-06-10", 400, 310, "sell"), hold: "s" }] });
  assert.equal(yearGains(d).b.ltFree, 6400000); assert.equal(yearGains(d).freeLeft, 6100000); assert.equal(yearGains(d).tax, 0);
  const all = quote(d, G(d), 1000);
  near(all.lt, 5350000); near(all.st, 1050000); near(all.tax, 218400); near(all.ltTax, 0); near(all.keep, 31781600);
  const part = quote(d, G(d), 750);
  near(part.value, 24000000); near(part.st, 600000); near(part.tax, 124800); assert.deepEqual(part.lines.map((x) => [x.d, x.q, x.of]), [["2024-01-10", 300, 300], ["2024-08-05", 250, 250], ["2026-03-12", 200, 250]]);
  near(freeUnits(d, G(d)), 550, 0.02);
});
test("above ₹1.25 lakh: 12.5% and cess; gold and US shares have no free amount", () => {
  near(taxOn({ st20: 0, slab: 0, ltFree: 22500000, lt: 0 }, 0.3), 1300000);
  near(taxOn({ st20: 0, slab: 0, ltFree: 0, lt: 10000000 }, 0.3), 1300000);
  near(taxOn({ st20: 1000000, slab: 1000000, ltFree: 0, lt: 0 }, 0.3), 520000);
});
test("losses: short-term comes off anything, long-term only off long-term", () => {
  assert.equal(taxOn({ st20: -1000000, slab: 0, ltFree: 0, lt: 1000000 }, 0.3), 0);
  near(taxOn({ st20: 1000000, slab: 0, ltFree: 0, lt: -5000000 }, 0.3), 208000);
  assert.equal(taxOn({ st20: 0, slab: 0, ltFree: -5000000, lt: 5000000 }, 0.3), 0);
});
test("units without a date are left out and counted; more dates than units: the oldest are taken as sold", () => {
  const d = D({ holdings: [fund], trades: buys.slice(0, 2) }), g = G(d);
  near(g.undated, 450, 1e-6); assert.equal(g.over, 0); near(quote(d, g, 1000).q, 550, 1e-6);
  const o = G(D({ holdings: [{ ...fund, openUnits: 700 }], trades: buys })); near(o.over, 300, 1e-6); assert.equal(o.lots[0]!.d, "2024-08-05"); assert.equal(o.undated, 0);
});
test("investment entries bring their own dates, also ones the units already include", () => {
  const t = (id: string, date: string, units: number, amount: number, more = {}) => ({ id, type: "investment", instrument: "Index fund", date, units, amount, ...more });
  const d = D({ holdings: [{ ...fund, openUnits: 10 }], txns: [t("1", "2024-05-01", 10, 200000), t("2", "2026-12-10", 5, 160100, { charges: 100 }), { ...t("3", "2026-12-11", 0, 50000), units: undefined }] }), g = G(d);
  assert.equal(g.units, 15); assert.deepEqual(g.lots.map((l) => [l.d, l.q, Math.round(l.p)]), [["2024-05-01", 10, 20000], ["2026-12-10", 5, 32000]]); assert.equal(g.undated, 0); assert.equal(g.noUnits, 1);
});
test("a tradebook covers the entries it already has: nothing is counted twice; day trades are left out", () => {
  const k = (id: string, date: string, side: string, qty: number, price: number) => ({ id, broker: "Kite", sym: "ABC-E", isin: "INE1", date, side, qty, price });
  const d = D({ holdings: [{ id: "h", type: "Stock", name: "ABC", platform: "Kite", openUnits: 15, price: 100 }], trades: [k("1", "2025-01-01", "buy", 20, 50), k("2", "2026-05-05", "buy", 7, 90), k("3", "2026-05-05", "sell", 7, 95), k("4", "2026-06-01", "sell", 5, 80)],
    txns: [{ id: "t", type: "investment", instrument: "ABC", units: 20, amount: 100000, date: "2025-01-02" }] }), g = holdGains(d, { ...d.byId<GHold>("holdings", "h")! });
  assert.deepEqual(g.lots.map((l) => [l.d, l.q]), [["2025-01-01", 15]]); assert.equal(g.intra, 7); near(yearGains(d).b.ltFree, 15000);
  assert.equal(yearGains(d).b.st20, 0);
});
test("shares sold out completely still count this year; a sale with no purchase is named, not guessed", () => {
  const k = (id: string, sym: string, date: string, side: string, qty: number, price: number) => ({ id, broker: "Kite", sym, isin: sym, date, side, qty, price });
  const Y = yearGains(D({ holdings: [], trades: [k("1", "OLD", "2026-01-05", "buy", 10, 100), k("2", "OLD", "2026-07-01", "sell", 10, 130), k("3", "WHO", "2026-08-01", "sell", 4, 10)] }));
  near(Y.b.st20, 30000); near(Y.tax, 6240); assert.deepEqual(Y.unknown, [{ name: "WHO", q: 4 }]);
});
test("a sale: the units go, what was invested falls in step, and the bank gets the money", () => {
  const d = D({ holdings: [{ ...fund, inclTo: "2026-03-31" }], trades: buys.slice(0, 2), txns: [{ id: "s", type: "investment", sale: true, instrument: "Index fund", invType: "Mutual Fund", date: "2026-12-20", units: -250, amount: -8000000 }] });
  const x = holdingSum(d, d.byId<Holding>("holdings", "h")!); assert.equal(x.units, 750); near(x.inv, 19200000); assert.equal(x.value, 24000000);
  near(yearGains(d).b.ltFree, 3000000); near(yearGains(d).freeLeft, 9500000);
  // sold on the very day the units were typed in: it still goes out, until the units are brought up to date
  const same = (inclTo: string): number => { const e = D({ holdings: [{ ...fund, inclTo }], txns: [{ id: "s", type: "investment", sale: true, instrument: "Index fund", date: "2026-12-01", units: -250, amount: -8000000, pastIncl: "2026-12-01" }] }); return holdingSum(e, e.byId<Holding>("holdings", "h")!).units; };
  assert.equal(same("2026-12-01"), 750); assert.equal(same("2026-12-25"), 1000);
  const old = D({ holdings: [fund], txns: [{ id: "s", type: "investment", sale: true, hist: true, instrument: "Index fund", date: "2026-12-20", units: -250, amount: -8000000 }] });
  assert.equal(holdingSum(old, old.byId<Holding>("holdings", "h")!).units, 1000);
});
test("how a holding is taxed is guessed from its name, and your choice wins", () => {
  const k = (type: string, name: string, more = {}): string => kindOfTax({ id: "x", type, name, ...more } as GHold);
  assert.deepEqual([k("Mutual Fund", "Navi Nifty 50"), k("Mutual Fund", "HDFC Liquid Fund"), k("Mutual Fund", "Nasdaq 100 FoF"), k("Stock", "GOLDBEES"), k("Stock", "GOLDIAM"), k("Stock", "Global Health"), k("Stock", "NIFTYBEES"), k("Stock", "LIQUIDBEES"), k("Gold", "Digital gold"), k("US Stocks", "VOO"), k("Mutual Fund", "Navi Nifty 50", { taxKind: "debt" })],
    ["equity", "debt", "other", "listed", "equity", "equity", "equity", "debt", "other", "us", "debt"]);
});
test("a dividend is linked by itself only when its note clearly names one holding", () => {
  const H = [{ id: "i", type: "Stock", name: "ITC" }, { id: "t", type: "Stock", name: "Tata Steel" }, { id: "p", type: "Stock", name: "Tata Power" }, { id: "v", type: "US Stocks", name: "VOO", instrument: "Vanguard S&P 500" }, { id: "b", type: "Stock", name: "HDFC Bank Ltd" }];
  const d = D({ holdings: H, categories: [{ id: "dv", name: "Dividends", kind: "income" }, { id: "sl", name: "Salary", kind: "income" }],
    txns: [{ id: "1", type: "income", categoryId: "dv", note: "ITC dividend", date: "2026-08-01", amount: 100 }, { id: "2", type: "income", categoryId: "dv", note: "ITC dividend", date: "2026-09-01", amount: 100, divOf: "" }, { id: "3", type: "income", categoryId: "dv", note: "", date: "2026-07-01", amount: 100, divOf: "p" }, { id: "4", type: "income", categoryId: "sl", note: "ITC", date: "2026-07-01", amount: 100 }] });
  assert.deepEqual(["ITC dividend", "div from tata steel", "Tata dividend", "voo", "Vanguard S&P 500 Q3", "pitch fee", "Bank interest", "HDFC Bank dividend", "ITC and VOO"].map((x) => clearMatch(d, x)), ["i", "t", "", "v", "v", "", "", "b", ""]);
  assert.deepEqual(dividends(d).map((x) => [x.t.id, x.hid, x.auto]), [["2", "", false], ["1", "i", true], ["3", "p", false]]);
});
test("nothing bought before a sale: it's left short, never turned into a gain", () => {
  const f = fifo([{ d: "2026-01-02", side: "sell", q: 5, p: 10, src: "hand", id: "s" }, { d: "2026-02-02", side: "buy", q: 5, p: 8, src: "hand", id: "b" }]);
  assert.equal(f.sold.length, 0); assert.equal(f.short[0]!.q, 5); assert.equal(f.open[0]!.q, 5);
});
test("a split keeps each purchase's day and lowers its price; bonus shares are a purchase at ₹0", () => {
  const h = { id: "h", type: "Stock", name: "X", openUnits: 70, openInvested: 1000000, price: 300, inclTo: "2026-12-01" };
  const T = [hand("a", "2024-01-10", 10, 1000), hand("s", "2025-02-01", 5, 0, "split"), hand("n", "2026-09-01", 20, 0)], g = G(D({ holdings: [h], trades: T }));
  assert.deepEqual(g.lots.map((l) => [l.d, l.q, l.p]), [["2024-01-10", 50, 20000], ["2026-09-01", 20, 0]]); assert.equal(g.undated, 0);
  const q = quote(D({ holdings: [h], trades: T }), g, 70); near(q.lt, 500000); near(q.st, 600000);
  // a sale after the split is in the new shares; the year's sums never take the split for a purchase
  const d = D({ holdings: [{ ...h, openUnits: 60 }], trades: [...T, hand("z", "2026-10-01", 10, 250, "sell")] }); assert.equal(G(d).undated, 0); near(yearGains(d).b.ltFree, 50000); near(yearGains(D({ trades: T })).tax, 0); assert.equal(yearGains(D({ trades: T })).rows.length, 0);
});
