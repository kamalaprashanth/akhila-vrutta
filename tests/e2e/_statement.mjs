// A made-up DriveWealth account statement, laid out as the real ones are: its rows for the unit tests, and a small PDF for the page checks.
const MON = "January February March April May June July August September October November December".split(" ");
const X = [24, 75, 136, 188, 229], us = (d) => `${d.slice(5, 7)}/${d.slice(8, 10)}/${d.slice(0, 4)}`, par = (v) => (v < 0 ? `(${(-v).toFixed(2)})` : v.toFixed(2)), D = (v) => `$${v.toFixed(2)}`;
/** { ym, last, cash, hold: [[sym, name, qty, cost, price]], act: [[day, settle, type, text, qty, price, amount]] } */
export function rows({ ym, last, cash, hold = [], act = [], by = "Sample Securities" }) {
  const [y, m] = ym.split("-").map(Number), end = new Date(Date.UTC(y, m, 0)).getUTCDate(), c = (...L) => L.map(([x, v]) => ({ x, v: String(v) }));
  const head = [c([443, by]), c([88, "Account Statement"]), c([88, `${MON[m - 1]} 01, ${y} - ${MON[m - 1]} ${end}, ${y}`]), c([26, "Account Number:"], [248, "Account Name:"])];
  return [...head, c([27, "Asset Allocation Summary"], [445, "Value Last Period"], [699, "Value This Period"]), c([26, "Cash & Cash Equivalents"], [491, D(last)], [747, D(cash)]), c([731, "Page 1 of 2"]), c([47, "Clearing and execution services provided by DriveWealth, LLC."]), ...head,
    c([24, "HOLDINGS"]), c([24, "Equity"]), c([25, "Description"], [303, "Symbol"], [385, "Quantity"], [444, "Unit Cost"], [501, "Total Cost"], [554, "Market Price"], [613, "Market Value"], [678, "Gain/ (Loss)"], [732, "A/C Type"]),
    ...hold.map(([s, n, q, cost, p]) => c([25, n], [122, "COM"], [303, s], [376, q], [455, (cost / q).toFixed(2)], [520, cost.toFixed(2)], [577, p.toFixed(2)], [643, (q * p).toFixed(2)], [703, par(q * p - cost)], [743, "C"])),
    ...(act.length ? [c([23, "ACTIVITY"]), c([24, "Trade Date"], [75, "Settle Date"], [127, "Currency"], [172, "Activity Type"], [229, "Symbol / Description"], [634, "Quantity"], [703, "Price"], [739, "Amount"]),
      ...act.map(([d, s, t, text, q, p, a]) => c([X[0], us(d)], [X[1], us(s)], [X[2], "USD"], [X[3], t], [X[4], text], ...(q ? [[624, q]] : []), ...(p ? [[689, p]] : []), [744, par(a)]))] : []), c([24, "SWEEP ACTIVITY"]), c([443, "Sample Securities"])];
}
/** Three stocks' story: a deposit, purchases, a bonus and a fee, a dividend with its tax, a split, a company paid out in cash. */
export const STORY = [
  { ym: "2025-01", last: 0, cash: 1, hold: [["ALFA", "ALFA MOTORS INC", 2, 60, 33], ["BETA", "BETA GAMES INC", 1, 40, 42]], act: [["2025-01-06", "2025-01-06", "CDEP", "External WIRE", 0, 0, 102], ["2025-01-06", "2025-01-07", "BUY", "ALFA - ALFA MOTORS INC COM - TRD ALFA B 2", 2, "29.94", -60], ["2025-01-06", "2025-01-07", "BUY", "BETA - BETA GAMES INC COM", 1, "40.00", -40], ["2025-01-07", "2025-01-07", "JNLC", "Deposit Platform Fee (PerPurchase)", 0, 0, -1]] },
  { ym: "2025-06", last: 1, cash: 2.5, hold: [["ALFA", "ALFA MOTORS INC", 2, 60, 40], ["BETA", "BETA GAMES INC", 1, 40, 45]], act: [["2025-06-10", "2025-06-10", "DIV", "ALFA - ALFA MOTORS INC COM", 0, 0, 2], ["2025-06-10", "2025-06-10", "DIVTAX", "ALFA - ALFA MOTORS INC COM", 0, 0, -0.5]] },
  { ym: "2025-09", last: 2.5, cash: 2.5, hold: [["ALFA", "ALFA MOTORS INC", 4, 60, 24], ["BETA", "BETA GAMES INC", 1, 40, 46]], act: [["2025-09-02", "2025-09-02", "SPLIT", "ALFA - ALFA MOTORS INC COM", 2, 0, 0]] },
  { ym: "2026-05", last: 2.5, cash: 52.5, hold: [["ALFA", "ALFA MOTORS INC", 4, 60, 26]], act: [["2026-05-05", "2026-05-05", "MAC", "BETA - BETA GAMES INC COM", -1, "50.00", 50]] },
];
/** INDmoney Global's own layout. { inc: [[day, type, sym, amount]], tx: [[day, side, sym, name, qty, price, amount]], dep: [[day, type, text, amount]] } */
export function indRows({ ym, last, cash, hold = [], inc = [], tx = [], dep = [], fee = 0, others = 0 }) {
  const [y, m] = ym.split("-").map(Number), end = new Date(Date.UTC(y, m, 0)).getUTCDate(), mon = MON[m - 1].slice(0, 3), c = (...L) => L.map(([x, v]) => ({ x, v: String(v) })), dm = (d) => `${d.slice(8, 10)} ${mon} ${y}`;
  return [c([540, "Statement Period"]), c([501, `01 ${mon} ${y} - ${end} ${mon} ${y}`]), c([13, "INDmoney Global (IFSC) Private Limited, Made up"]), c([13, "Monthly Account Statement"]), c([13, "Cash Summary (in USD)"]), c([19, "Beginning Balance (Trade Balance)"], [579, last.toFixed(2)]), c([19, "Net Commissions And Charges"], [577, `-${fee.toFixed(2)}`]), c([19, "Others"], [579, others.toFixed(2)]), c([19, "Closing Balance (Trade Balance)"], [579, cash.toFixed(2)]), c([13, "Account Summary (in USD)"]), c([19, "Equity Long"], [571, "9.00"]),
    c([13, "Holdings"]), c([302, "Invested"], [360, "Market"], [481, "Unrealized"]), c([19, "Symbol"], [56, "Name"], [184, "Quantity"], [234, "Cost Price"], [399, "Market Value"], [529, "Broker"]), c([313, "Value"], [366, "Price"], [491, "Returns"]),
    ...hold.flatMap(([s, n, q, cost, p]) => [c([529, "INDMONEY"]), c([19, s], [56, n], [176, q], [225, (cost / q).toFixed(6)], [282, cost.toFixed(9)], [366, p.toFixed(2)], [395, (q * p).toFixed(9)], [472, (q * p - cost).toFixed(9)]), c([529, "GLOBAL"])]),
    c([13, "Income"]), c([19, "Date"], [92, "Entry Type"], [224, "Symbol"], [442, "Amount (in USD)"], [511, "Broker"]), ...inc.map(([d, t, s, a]) => c([19, dm(d)], [92, t], [224, s], [470, a.toFixed(2)], [511, "INDMONEY GLOBAL"])),
    c([13, "Transactions"]), c([19, "Trade Date"], [102, "Side"], [147, "Symbol"], [209, "Name"], [290, "Quantity"], [371, "Price (in USD)"], [478, "Amount (in USD)"], [546, "Broker"]), ...tx.map(([d, side, s, n, q, p, a]) => c([19, dm(d)], [102, side], [147, s], [209, n], [292, q], [390, p], [505, a.toFixed(2)], [546, "INDMONEY GLOBAL"])),
    c([13, "Deposits & Withdrawals"]), c([19, "Date"], [84, "Entry Type"], [200, "Description"], [439, "Net Amount (in USD)"], [522, "Broker"]), ...dep.map(([d, t, x, a]) => c([19, dm(d)], [84, t], [200, x], [480, a.toFixed(2)], [522, "INDMONEY GLOBAL"])), c([13, "Disclosures"]), c([13, "Holdings:"], [44, "This section sets forth the details."])];
}
/** INDmoney: two payments and a split under the old layout, then the move to the new one. */
export const INDSTORY = [
  { ym: "2025-02", by: "INDmoney Global (IFSC) Limited", last: 0, cash: 0, hold: [["GAMA", "GAMA TECH ETF", 3, 90, 31]], act: [["2025-02-04", "2025-02-04", "CDEP", "External WIRE", 0, 0, 60], ["2025-02-04", "2025-02-05", "BUY", "GAMA - GAMA TECH ETF", 2, "30.00", -60], ["2025-02-18", "2025-02-18", "CDEP", "External WIRE", 0, 0, 30], ["2025-02-18", "2025-02-19", "BUY", "GAMA - GAMA TECH ETF", 1, "30.00", -30]] },
  // the split as DriveWealth writes it: two lines, dated by the last purchase
  { ym: "2025-08", by: "INDmoney Global (IFSC) Limited", last: 0, cash: 0.7, hold: [["GAMA", "GAMA TECH ETF", 6, 90, 16]], act: [["2025-02-18", "2025-02-19", "SSP", "GAMA - GAMA TECH ETF - CA-SSP. Surrender old.", -3, "30.00", 0], ["2025-02-18", "2025-02-19", "SSP", "GAMA - GAMA TECH ETF - CA-SSP. Add New.(GAMA:1->2)", 6, "15.00", 0], ["2025-08-12", "2025-08-12", "DIV", "GAMA - GAMA TECH ETF", 0, 0, 0.9], ["2025-08-12", "2025-08-12", "DIVNRA", "GAMA - GAMA TECH ETF", 0, 0, -0.2]] },
  // the account moves: it opens at nothing, "Others" brings the 0.70 over with 0.30 more, and shares are shown to two places
  { ym: "2026-04", ind: true, last: 0, cash: 2.4, others: 1, hold: [["GAMA", "Gama Tech ETF", 6.10203, 92, 20]], inc: [["2026-04-10", "Dividend", "GAMA", 5], ["2026-04-10", "Dividend Withholding Tax", "GAMA", -1.25]], tx: [["2026-04-13", "Buy", "GAMA", "Gama Tech ETF", "0.10", 20, 2]], fee: 0.35 },
];
/** INDmoney's Dividends Report as an Excel's rows: the made-up "Others" of 0.30 is GAMA's 0.40 less 0.10 of tax; the last one is after the statements. */
export const DIVREPORT = [["Dividends Report"], ["Period From", "2019-01-01"], ["Account Number", ""], ["Symbol", "Name", "Date of Credit", "($) Gross Dividend", "($) Tax Withheld", "($) Net Dividend"], ["GAMA", "Gama Tech ETF", "2025-08-13", 0.9, 0.2, 0.7], ["GAMA", "Gama Tech ETF", "2026-03-27", 0.4, 0.1, 0.3], ["GAMA", "Gama Tech ETF", "2026-04-11", 5, 1.25, 3.75], ["GAMA", "Gama Tech ETF", "2026-06-20", 0.08, 0.02, 0.06], ["Disclaimer:-"]];
export const rowsOf = (s) => (s.ind ? indRows(s) : rows(s));
const esc = (s) => s.replace(/([()\\])/g, "\\$1");
export function pdf(st) {
  const ops = rowsOf(st).map((r, i) => r.map((c) => `BT /F1 7 Tf ${c.x} ${600 - i * 9} Td (${esc(c.v)}) Tj ET`).join("\n")).join("\n");
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", `<< /Length ${ops.length} >>\nstream\n${ops}\nendstream`];
  let b = "%PDF-1.4\n"; const at = []; objs.forEach((o, i) => { at.push(b.length); b += `${i + 1} 0 obj\n${o}\nendobj\n`; }); const x = b.length;
  return Buffer.from(`${b}xref\n0 6\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`, "latin1");
}
