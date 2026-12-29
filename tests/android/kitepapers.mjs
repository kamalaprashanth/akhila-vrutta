// Made-up papers in Zerodha's layout (29 Dec 2026), as rows of { x, v }: the wallet's statement and the shares'. Every name and figure is invented.
const f = (n, d = 2) => Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }), neg = (n) => (n < 0 ? `(${f(n)})` : f(n));
const R = (...a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push({ x: a[i], v: String(a[i + 1]) }); return o; };
/** L: [day, "add"|"bill"|"out"|"fee", rupees, ref?][]: money added, a day's settlement, sent back, a charge; from: the balance before */
export function ledRows(L, from = 0, { broken = false } = {}) {
  let bal = from; const out = [R(36, "Statement of Accounts"), R(26, "Trade", 90, "Settlement Date", 362, "Voucher No.", 474, "Particulars/Narration", 602, "Bill No.", 666, "Debit (Rs)", 714, "Credit (Rs.)", 762, "Balance (Rs.)"), R(26, "Date")];
  for (const [d, k, v, ref] of L) { bal = Math.round((bal + v) * 100) / 100; const t = { add: ["Funds added using UPI from MA0000", `with reference number ${ref}`], bill: ["Net settlement for Equity with", "settlement number: 2026999"], out: ["Funds transferred back as part of", "quarterly settlement"], fee: [ref ?? "DP Charges for Sale of SAMPLE", "on the day"] }[k];
    out.push(R(26, d, 362, "BR-26/27-10000", 426, "JV", 474, t[0], 602, "BR-26/27-10000", 666, v < 0 ? f(v) : "0.00", 714, v > 0 ? f(v) : "0.00", 762, neg(broken && out.length > 3 ? bal + 5 : bal)), R(154, "Capital Market", 474, t[1])); }
  return [...out, R(21, "Pending obligations as on the last day:"), R(26, "NA", 90, "NA")];
}
/** L: [day, isin, name, moved, held][] */
export const shareRows = (L) => [R(36, "Statement of Securities"), R(26, "Trade", 437, "Settlement", 473, "ISIN Code", 521, "Scrip Name", 618, "Quantity", 652, "Quantity", 686, "Balance", 719, "Sr. No."), ...L.map(([d, i, n, q, h]) => R(26, d, 67, d, 169, "EQ", 437, "2026999", 473, i, 521, n, 618, "0.000", 652, q.toFixed(3), 686, h.toFixed(3), 719, "100000")), R(21, "Pending obligations as on the last day:")];
