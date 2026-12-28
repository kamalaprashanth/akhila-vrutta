// Protean's NPS statement, made up: both layouts seen in public samples (28 Dec 2026), as PDFs with each piece at its own place. Nobody's.
export function pdf(cells) {   // [x, y from the top, text]
  const esc = (s) => s.replace(/[\\()]/g, "\\$&"), body = `BT /F1 7 Tf ${cells.map(([x, y, t]) => `1 0 0 1 ${x} ${820 - y} Tm (${esc(t)}) Tj`).join(" ")} ET`;
  const objs = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>", `<</Length ${body.length}>>stream\n${body}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  let o = "%PDF-1.4\n"; const at = objs.map((x, i) => { const n = o.length; o += `${i + 1} 0 obj${x}\nendobj\n`; return n; }), x = o.length;
  return Buffer.from(`${o}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`, "latin1");
}
const f = (n, d) => n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
/** `s`: { E: [units, nav], … }; `paid`: [["06-Nov-", "2026", amount], …]; old: a column per scheme. */
export function cells({ s, paid = [], contrib = 300000, pran = "110099887766", nav = "30-Nov-2026", old = false, xirr = "9.10%", broken = false }) {
  const K = Object.keys(s), v = K.map((k) => Math.round(s[k][0] * s[k][1] * 100) / 100), tot = v.reduce((a, b) => a + b, 0), C = [[260, 20, "NPS TRANSACTION STATEMENT"], [40, 40, "PRAN"], [160, 40, pran], [40, 54, "Name"], [160, 54, "SHRI SAMPLE PERSON"],
    [40, 90, "Investment Summary"], [40, 104, "Value of your"], [140, 104, "Total Contribution"], [40, 112, "Holdings as on November 30, 2026"], [40, 130, f(tot, 2)], [120, 130, "14"], [160, 130, f(contrib, 2)], [260, 130, "0.00"], [330, 130, f(tot - contrib, 2)], [420, 130, "812.40"], [500, 130, xirr],
    [40, 150, "Current Scheme Preference"], ...K.map((k, i) => [40, 164 + i * 12, `SAMPLE PENSION FUND SCHEME ${k} - TIER I`]), ...K.map((k, i) => [400, 164 + i * 12, "33.00%"]), [40, 230, "Investment Details - Scheme Wise Summary"]];
  if (old) { K.forEach((k, i) => { C.push([200 + i * 120, 244, "SAMPLE PENSION"], [200 + i * 120, 252, `FUND SCHEME ${k} -`], [200 + i * 120, 260, "TIER I"]); }); C.push([40, 280, "Scheme wise Value of your Holdings(Investments) (in Rs)"], [40, 294, "Total Units"], [170, 294, "U"], [40, 308, `NAV as on ${nav}`], [170, 308, "N"], [170, 280, "E=U*N"]); K.forEach((k, i) => C.push([200 + i * 120, 280, f(v[i], 2)], [200 + i * 120, 294, f(s[k][0], 4)], [200 + i * 120, 308, f(s[k][1] * (broken ? 1.01 : 1), 4)])); }
  else { C.push([40, 244, "Particulars"], [220, 244, "Scheme wise Value of your Holdings(Investments)"], [380, 244, "Total Units ( U )"], [470, 244, `NAV as on ${nav} ( N )`]); K.forEach((k, i) => { const y = 270 + i * 24; C.push([40, y - 4, "SAMPLE PENSION FUND"], [40, y + 4, `SCHEME ${k} - TIER I POP`], [220, y, f(v[i], 2)], [380, y, f(s[k][0], 4)], [470, y, f(s[k][1] * (broken ? 1.01 : 1), 4)]); }); }
  C.push([40, 380, "Changes made during the selected period"], [40, 392, "No change affected in this period"], [40, 410, "Contribution/Redemption Details during the selected period"], [40, 424, "Date"], [120, 424, "Particulars"], [260, 424, "Uploaded By"], [420, 424, "Employee Contribution"], [520, 424, "Employer's Contribution"], [640, 424, "Total"]);
  paid.forEach(([a, b, n], i) => { const y = 450 + i * 30; C.push([40, y, a], [40, y + 9, b], [120, y, "By Voluntary Contributions"], [260, y, "SAMPLE Bank Limited (4050454),"], [420, y, f(n, 2)], [520, y, "0.00"], [640, y, f(n, 2)]); });
  C.push([40, 600, "Transaction Details"], [40, 614, "01-Nov-2026"], [120, 614, "Opening balance"], [420, 614, "4,690.1020"], [40, 628, "10-Nov-2026"], [120, 628, "By Voluntary Contributions"], [420, 628, "7,500.00"], [500, 628, "61.3604"], [580, 628, "122.2290"], [40, 660, "Notes"]);
  return C;
}
/** The rows pdfRows would give for it. */
export const rows = (o) => { const by = new Map(); for (const [x, y, v] of cells(o)) by.set(y, [...(by.get(y) ?? []), { x, v }]); return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, r]) => r.sort((a, b) => a.x - b.x)); };
