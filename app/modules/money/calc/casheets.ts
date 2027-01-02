/** The CA's Excel and PDF (approved mockup 95, 30 Dec 2026). In the Excel every rupee is a formula on the SBI rates sheet, so changing a rate there changes the figures. */
import { formNo, fyName, inrOf, rateOf, type Amt, type CaPack } from "./usca.ts";
import type { XlSheet } from "../ui/xlsxw.ts";

const r2 = (v: number): number => Math.round(v * 100) / 100, dm = (d: string): string => d.split("-").reverse().join("-"), R = "'SBI rates'!$C$";
export const CA_FILL = "To be filled in";
/** `cos`: addresses typed in, by the name on the sheet. The form numbers countries: the USA is 2. */
const land = (x: string): string => (/^united states/i.test(x) ? `2, ${x}` : x);
export function caSheets(P: CaPack, cos: Record<string, string> = {}): XlSheet[] {
  const addr = (k: string): string => cos[k] || CA_FILL;
  const at = new Map(P.rates.map((r, i) => [r.want, i + 2])), ref = (on: string): string => `${R}${at.get(on) ?? 1}`, rate = (on: string) => ({ f: ref(on), v: rateOf(P, on) });
  const sum = (L: Amt[]) => (L.length ? { f: `ROUND(${L.map((a) => `${+a.usd.toFixed(6)}*${ref(a.on)}`).join("+")},2)`, v: r2(L.reduce((s, a) => s + inrOf(P, a), 0)) } : 0), mul = (usd: string, rt: string, a: Amt) => ({ f: `ROUND(${usd}*${rt},2)`, v: r2(inrOf(P, a)) });
  const total = (cols: string[], n: number, L: (number | null)[]) => L.map((v, i) => (v === null || !n ? "" : { f: `SUM(${cols[i]}2:${cols[i]}${n + 1})`, v: r2(v) }));
  const S = (L: (Amt & { k?: string })[], k: string): Amt[] => L.filter((c) => c.k === k), inr = (L: Amt[]): number => L.reduce((a, x) => a + inrOf(P, x), 0);
  const a2: unknown[][] = P.accounts.map((a, i) => { const n = i + 2; return [land(a.at), a.who, addr(a.site.name), CA_FILL, "Owner", a.opened, a.peak.usd, a.peak.on, rate(a.peak.on), mul(`G${n}`, `I${n}`, a.peak), a.close.usd, rate(a.close.on), mul(`K${n}`, `L${n}`, a.close), sum(S(a.cred, "div")), sum(S(a.cred, "int")), sum(S(a.cred, "sale")), sum(S(a.cred, "other"))]; });
  const a3: unknown[][] = P.lots.map((l, i) => { const n = i + 2; return [land(l.site.at), l.name, l.sym, addr(l.name), l.etf ? "Exchange-traded fund" : "Listed company", l.d, l.q, l.first.usd, rate(l.first.on), mul(`H${n}`, `I${n}`, l.first), l.peak.usd, l.peak.on, rate(l.peak.on), mul(`K${n}`, `M${n}`, l.peak), l.close.usd, rate(l.close.on), mul(`O${n}`, `P${n}`, l.close), sum(l.divs), sum(l.sale), l.site.name]; });
  const inc: unknown[][] = [
    ...P.divs.map((v) => ["Dividend", v.name, "", v.d, r2(v.usd), v, null, r2(v.tax)] as const), ...P.gains.map((g) => [g.long ? "Long-term capital gain" : "Short-term capital gain", g.name, g.bought, g.sold, g.got.usd, g.got, g.cost, 0] as const), ...P.other.map((o) => [o.what === "Interest" ? "Interest" : "Other income", o.what, "", o.d, o.usd, o, null, 0] as const),
  ].map(([k, nm, b, s, got, g, c, tax], i) => { const n = i + 2, ga = { usd: got, on: g.on }; return [k, nm, b, s, got, rate(g.on), mul(`E${n}`, `F${n}`, ga), c ? c.usd : "", c ? rate(c.on) : "", c ? mul(`H${n}`, `I${n}`, c) : "", { f: `G${n}-N(J${n})`, v: r2(inrOf(P, ga)) - (c ? r2(inrOf(P, c)) : 0) }, tax || "", tax ? mul(`L${n}`, `F${n}`, { usd: tax, on: g.on }) : ""]; });
  const nI = inc.length; if (nI) inc.push(["Total", "", "", "", "", "", "", "", "", "", ...total(["K", "", "M"], nI, [P.divs.reduce((a, v) => a + inrOf(P, v), 0) + P.gains.reduce((a, g) => a + inrOf(P, g.got) - inrOf(P, g.cost), 0) + P.other.reduce((a, o) => a + inrOf(P, o), 0), null, inr(P.divs.map((v) => ({ usd: v.tax, on: v.on })))])]);
  const T = P.divs.filter((v) => v.tax > 0), tx: unknown[][] = T.map((v, i) => { const n = i + 2; return [land(v.site.at), v.name, v.d, r2(v.usd), rate(v.on), mul(`D${n}`, `E${n}`, v), r2(v.tax), mul(`G${n}`, `E${n}`, { usd: v.tax, on: v.on }), "Section 90"]; });
  if (T.length) tx.push(["Total", "", "", ...total(["D", "", "F", "G", "H"], T.length, [T.reduce((a, v) => a + v.usd, 0), null, inr(T), T.reduce((a, v) => a + v.tax, 0), inr(T.map((v) => ({ usd: v.tax, on: v.on })))]), ""]);
  const m = (h: string, w = 15) => ({ h, t: "m" as const, w }), n4 = (h: string, w = 11) => ({ h, t: "n" as const, w }), dt = (h: string) => ({ h, t: "d" as const, w: 13 }), s = (h: string, w = 18) => ({ h, w });
  return [
    { name: "Accounts abroad (A2)", cols: [s("Country", 24), s("Institution", 20), s("Address and ZIP", 20), s("Account number", 18), s("Status", 10), dt("First money in"), m("Peak ($)"), dt("Peak on"), n4("Rate"), m("Peak (₹)"), m("Closing 31 Dec ($)", 18), n4("Rate"), m("Closing 31 Dec (₹)", 18), m("Dividends credited (₹)", 21), m("Interest credited (₹)", 20), m("Sale money credited (₹)", 22), m("Other credited (₹)", 18)], rows: a2 },
    { name: "Shares abroad (A3)", cols: [s("Country", 24), s("Company or fund", 32), s("Ticker", 9), s("Address and ZIP", 18), s("Nature", 21), dt("Date acquired"), n4("Shares", 12), m("Initial value ($)", 16), n4("Rate"), m("Initial value (₹)", 16), m("Peak ($)", 12), dt("Peak on"), n4("Rate"), m("Peak (₹)"), m("Closing ($)", 12), n4("Rate"), m("Closing (₹)"), m("Dividends in the year (₹)", 23), m("Sale money in the year (₹)", 24), s("Held in", 12)], rows: a3 },
    { name: "Income (FSI)", cols: [s("Kind", 24), s("From", 32), dt("Bought"), dt("Paid or sold"), m("Received ($)", 13), n4("Rate"), m("Received (₹)"), m("Cost ($)", 12), n4("Rate"), m("Cost (₹)"), m("Income (₹)"), m("US tax ($)", 12), m("US tax (₹)", 12)], rows: inc },
    { name: `US tax (TR, ${formNo(P.fy)})`, cols: [s("Country", 24), s("From", 32), dt("Date"), m("Dividend ($)", 13), n4("Rate"), m("Dividend (₹)"), m("US tax ($)", 12), m("US tax (₹)", 12), s("Relief under", 14)], rows: tx },
    { name: "SBI rates", cols: [dt("Date wanted"), dt("Rate of"), n4("₹ for $1", 11), s("Source", 42)], rows: P.rates.map((r) => [r.want, r.on, r.rate, "SBI TT buying rate"]) },
    { name: "Every transaction", cols: [s("Broker", 11), dt("Date"), s("What", 28), s("Company or fund", 32), n4("Shares", 12), m("Price ($)", 12), m("Amount ($)", 13), s("In the statement", 44)], rows: P.lines.map((l) => [l.site, l.d, l.what, l.name, l.q || "", l.p || "", l.usd, l.text]) },
    { name: "Notes", cols: [s("Notes", 130)], rows: caNotes(P).map((x) => [x]) },
  ];
}
export function caNotes(P: CaPack): string[] {
  return [
    `Foreign assets are for January to December ${P.cal}. Income, gains and US tax are for the tax year ${fyName(P.fy)} (April to March).`, "Dollars and shares are from the broker's monthly account statements. Rupees are worked out at SBI's TT buying rate.",
    "Assets use the rate of the day itself, or the last day SBI gave one. Dividends, sale money and cost use the last day of the month before.", "To use another rate, change it on the sheet SBI rates. Every rupee figure follows.",
    "The peak is the highest of the purchase value, each month-end statement and any sale. The highest day inside a month can be a little more.", "If a share was bought in parts, a dividend is divided by the shares each part had that day. The oldest shares are taken as sold first.",
    `Not in the statements, so left to fill in: the account number and the addresses. "First money in" is the first deposit, not always the day the account was opened.`, "Bonus and interest from the broker are listed as other income.",
    ...P.accounts.filter((a) => /IFSC/.test(a.who)).map((a) => `${a.site.name}'s statements are now from ${a.who.split(", then ").at(-1)}, in GIFT City, India. The US shares are kept with a US custodian. Whether the account itself belongs in table A2 is for the CA to decide; the shares are in A3 either way.`),
    ...P.missing.map((x) => `Not complete: ${x.replace(/\d{4}-\d\d-\d\d/g, dm)}.`), ...P.rates.filter((r) => !r.rate).map((r) => `No SBI rate yet for ${dm(r.want)}. Its rupees show as 0.`), "Prepared from the owner's records to help with filing. The return itself is for the CA to check.",
  ];
}
export function caLines(P: CaPack, cos: Record<string, string> = {}): [string, string][] {
  const rs = (v: number): string => `Rs ${(Math.round(v * 100) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, a = (x: Amt): string => `${rs(inrOf(P, x))} ($${x.usd.toFixed(2)} at ${rateOf(P, x.on).toFixed(2)}, ${dm(x.on)})`, tot = (L: Amt[]): string => rs(L.reduce((s, x) => s + inrOf(P, x), 0)), of = (x: CaPack["accounts"][number], k: string): Amt[] => x.cred.filter((c) => c.k === k), gain = (g: CaPack["gains"][number]): number => inrOf(P, g.got) - inrOf(P, g.cost);
  return [
    ...P.accounts.map((x): [string, string] => [`Table A2: ${x.who} (${x.site.name}), ${x.at}`, `${cos[x.site.name] ? `Address: ${cos[x.site.name]!}\n` : ""}Peak: ${a(x.peak)}\nClosing: ${a(x.close)}\nCredited: dividends ${tot(of(x, "div"))}, interest ${tot(of(x, "int"))}, sale money ${tot(of(x, "sale"))}, other ${tot(of(x, "other"))}`]),
    ...P.lots.map((l): [string, string] => [`Table A3: ${l.name}, bought ${dm(l.d)}`, `${cos[l.name] ? `Address: ${cos[l.name]!}\n` : ""}${+l.q.toFixed(6)} shares. Initial: ${a(l.first)}\nPeak: ${a(l.peak)}\nClosing: ${a(l.close)}\nDividends ${tot(l.divs)}, sale money ${tot(l.sale)}`]),
    ...P.divs.map((v): [string, string] => [`Dividend: ${v.name}, ${dm(v.d)}`, `${a(v)}\nUS tax: ${a({ usd: v.tax, on: v.on })}`]),
    ...P.gains.map((g): [string, string] => [`${g.long ? "Long-term" : "Short-term"} gain: ${g.name}, sold ${dm(g.sold)}`, `Bought ${dm(g.bought)}. Received ${a(g.got)}\nCost ${a(g.cost)}\n${gain(g) < 0 ? "Loss" : "Gain"} ${rs(Math.abs(gain(g)))}`]),
    ...P.other.map((o): [string, string] => [`Other income: ${o.what}, ${dm(o.d)}`, a(o)]), ["Notes", caNotes(P).filter((x) => !/on the sheet/.test(x)).join("\n")],
  ];
}
