// Made-up papers in Zerodha's layout (29 Dec 2026), as rows of { x, v }: a contract note, the wallet's statement and the shares'. Every name and figure is invented.
const f = (n, d = 2) => Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }), neg = (n) => (n < 0 ? `(${f(n)})` : f(n));
const R = (...a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push({ x: a[i], v: String(a[i + 1]) }); return o; };
/** L: [isin, symbol, "B"|"S", units, price][]; chg in rupees */
export function noteRows(day, L, chg, { broken = false } = {}) {
  const [y, m, d] = day.split("-"), dm = `${d}/${m}/${y}`, val = L.reduce((a, l) => a + (l[2] === "B" ? -1 : 1) * l[3] * l[4], 0) + (broken ? 50 : 0);
  return [R(313, "CONTRACT NOTE CUM TAX INVOICE"), R(33, "Trade Date:", 402, dm, 630, "Settlement No:", 715, "2026999"), R(33, "SAMPLE PERSON"), R(33, "PAN:", 58, "ABCDE1234F"),
    R(52, "ISIN", 109, "Security Name /", 186, "Quantity", 243, "WAP", 285, "Brokerage per"),
    ...L.map(([isin, sym, s, q, p]) => { const v = f(q * p), b = s === "B"; return R(35, isin, 115, sym, 198, b ? q : 0, 237, b ? p.toFixed(4) : "0.0000", 298, "0.0000", 350, b ? p.toFixed(4) : "0.0000", 409, b ? v : "0.00", 470, b ? 0 : q, 513, b ? "0.0000" : p.toFixed(4), 569, "0.0000", 626, b ? "0.0000" : p.toFixed(4), 686, b ? "0.00" : v, 739, b ? q : -q, 774, `${b ? "−" : ""}${v}`); }),
    R(33, "Pay in/Pay out obligation (₹)", 455, neg(val), 634, "0.00", 770, neg(val)), R(33, "Net amount receivable/(payable by client) (", 246, "₹", 251, ")", 451, neg(val - chg), 632, "0.00", 766, neg(val - chg)),
    ...L.map(([isin, sym, s, q, p], i) => R(20, `12000000${10 + i}`, 90, "09:30:0" + i, 150, `5550${i}`, 200, "09:30:0" + i, 260, `${sym}-EQ / ${isin}`, 420, s, 440, "NSE", 480, q, 520, "0.0000", 560, p.toFixed(4), 610, p.toFixed(4), 700, s === "B" ? `(${f(q * p)})` : f(q * p)))];
}
/** L: [day, "add"|"bill"|"out"|"fee", rupees, ref?][]: money added, a day's settlement, sent back, a charge; from: the balance before */
export function ledRows(L, from = 0, { broken = false } = {}) {
  let bal = from; const out = [R(36, "Statement of Accounts"), R(26, "Trade", 90, "Settlement Date", 362, "Voucher No.", 474, "Particulars/Narration", 602, "Bill No.", 666, "Debit (Rs)", 714, "Credit (Rs.)", 762, "Balance (Rs.)"), R(26, "Date")];
  for (const [d, k, v, ref] of L) { bal = Math.round((bal + v) * 100) / 100; const t = { add: ["Funds added using UPI from MA0000", `with reference number ${ref}`], bill: ["Net settlement for Equity with", "settlement number: 2026999"], out: ["Funds transferred back as part of", "quarterly settlement"], fee: [ref ?? "DP Charges for Sale of SAMPLE", "on the day"] }[k];
    out.push(R(26, d, 362, "BR-26/27-10000", 426, "JV", 474, t[0], 602, "BR-26/27-10000", 666, v < 0 ? f(v) : "0.00", 714, v > 0 ? f(v) : "0.00", 762, neg(broken && out.length > 3 ? bal + 5 : bal)), R(154, "Capital Market", 474, t[1])); }
  return [...out, R(21, "Pending obligations as on the last day:"), R(26, "NA", 90, "NA")];
}
/** L: [day, isin, name, moved, held][] */
export const shareRows = (L) => [R(36, "Statement of Securities"), R(26, "Trade", 437, "Settlement", 473, "ISIN Code", 521, "Scrip Name", 618, "Quantity", 652, "Quantity", 686, "Balance", 719, "Sr. No."), ...L.map(([d, i, n, q, h]) => R(26, d, 67, d, 169, "EQ", 437, "2026999", 473, i, 521, n, 618, "0.000", 652, q.toFixed(3), 686, h.toFixed(3), 719, "100000")), R(21, "Pending obligations as on the last day:")];
