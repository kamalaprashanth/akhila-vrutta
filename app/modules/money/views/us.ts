/** US stocks from a broker's statements: the Vested page, its dollar wallet, and what a CA needs (approved mockups 91 to 95, 30 Dec 2026). */
import { caGains, inrTotal, usFigures } from "../calc/stocks.ts";
import { sumBy } from "../calc/lists.ts";
import { esc } from "../../../core/dom.ts";
import { num, type MoneyData, type Rec } from "../calc/data.ts";
import { fyOf } from "../calc/invest.ts";
import { sbiRate } from "../calc/sbi.ts";
import { depKey, depRate, monthsOf, usCheck, usHolds, usRec, usSite, US_SITES, usWork, title, type UsLine } from "../calc/us.ts";
import { caPack, caYears, formNo, fyName, inrOf, rateOf, WHAT, type Amt, type CaLot, type CaPack } from "../calc/usca.ts";
import { caShare } from "../ui/cafile.ts";
import { closeModal, openSheet, toast } from "../ui/kit.ts";
import { on, TICK } from "../ui/kitefiles.ts";
import { long } from "../ui/npsset.ts";
import { sbiUpTo } from "../ui/sbi.ts";
import { editDep, issueText, loadUs, usd } from "../ui/usfiles.ts";
import { rs0 } from "./accounts.ts";
import { openStock } from "./gains.ts";
import type { Page } from "./pages.ts";
import { isNew } from "../../../core/look.ts";
import { newUs, newUsStart, newUsWallet } from "../../../orbit/broker.ts";
import { newUsPart, newUsReturn } from "../../../orbit/usreturn.ts";
import { copyText } from "../../../orbit/copy.ts";
import { money } from "./txlist.ts";

interface S1 { view: string; caFy?: number; caPart?: string; /** the purchase whose figures are open */ caLot?: string }
/** The statement's words without its codes and trailing dates. */
const clean = (t?: string): string => String(t ?? "").split(/[(_]/)[0]!.trim();
/** The broker whose page is open: set from the page's name each time it's drawn or tapped. */
let KEY = "ves";
const isInd = (): boolean => KEY === "ind", siteOf = (S: S1): void => { if (/^vested/.test(S.view)) KEY = "ves"; else if (/^indus/.test(S.view)) KEY = "ind"; };
const CHEV = '<span class="chev" style="transform:rotate(-90deg)" aria-hidden="true"></span>', MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" "), FULL = "January February March April May June July August September October November December".split(" ");
const mName = (x: string): string => `${FULL[+x.slice(5, 7) - 1]} ${x.slice(0, 4)}`, day = (x: string): string => `<span class="epd"><b>${+x.slice(8, 10)}</b>${MON[+x.slice(5, 7) - 1]}</span>`, n = (c: number, a: string): string => `${c} ${a}${c === 1 ? "" : "s"}`, rs = (v: number): string => money(Math.round(v * 100));
const row = (t: string, s: string, right = "", attrs = "", left = ""): string => `<div class="row${attrs ? " tap" : ""}${left ? " npy" : ""}" ${attrs ? `${attrs} role="button" tabindex="0"` : ""}>${left}<div class="main"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ""}</div>${right}</div>`, amt = (x: string): string => `<div class="amt">${x}</div>`;
const kv = (...L: [string, string, string?][]): string => `<div class="kv">${L.map(([a, b, s]) => `<span>${a}${s ? `<small>${s}</small>` : ""}</span><b>${b}</b>`).join("")}</div>`, sg = (v: number): string => `${v < 0 ? "−" : ""}${rs0(Math.abs(v))}`;
const pick = (label: string, cls: string): string => `<label class="${cls}" for="uF1" tabindex="0" role="button">${label}</label><input type="file" id="uF1" class="kfile" accept="${isInd() ? ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet," : ""}.pdf,application/pdf" multiple hidden>`;
const IND = ["Open the <b>US Stocks</b> tab in INDmoney and tap <b>Manage</b>", "Tap <b>US Stocks Reports</b>, then the <b>account statement</b>", "Download each month's PDF. The first time, take every month from your first one", "If a statement has an amount it doesn't explain, load the <b>Dividends Report</b> Excel too, from the same place"], VES = ["Sign in to Vested in your browser", "Open <b>Profile</b>, then <b>Account Statements</b>", "Tap a month to download its PDF. The first time, take every month from your first one"];
export function vestedHtml(d: MoneyData): string {
  const s = usSite(KEY), r = usRec(d, KEY), W = usWork(d, KEY);
  if (isNew() && (!r || !W)) return newUsStart(s.name, isInd() ? IND : VES, pick("Load statements", "o-gold"));
  if (!r || !W) return `<div class="card"><b>Load your account statements</b><ol class="gol">${(isInd() ? IND : VES).map((x) => `<li>${x}</li>`).join("")}</ol></div>${pick("Load statements", "btn pri epget")}<p class="cnote">You can choose many files at once. You see what changes before anything is saved.</p>`;
  const { rows: H, value: v, inv, fx, value$: v$, shares, lt, st, tax, sold: won, payouts: pays, divs: dv, charges: chg } = usFigures(d, s, r, W);
  const L = usCheck(r), iss = L.filter((x, i) => L.findIndex((y) => y.from === x.from && y.to === x.to) === i).slice(0, 4), bank = (id?: string): string => esc(String(d.byId<Rec & { name?: string }>("accounts", id ?? "")?.name ?? "Your bank"));
  if (isNew()) return newUs(d, s, r, W, { pick: pick("Load statements", "o-gold"), look: iss.map((x) => issueText(x) as [string, string]), wallet: isInd() ? "induswal" : "vestedwal", bank: (id) => String(d.byId<Rec & { name?: string }>("accounts", id ?? "")?.name ?? "your bank") });
  return `<div class="hero epfh"><div class="lbl">${n(H.length, "stock")}, ${usd(v$)} at ₹${fx.toFixed(2)}</div><div class="big">${rs0(v)}</div><div class="hrow epfsplit"><div><div class="k">Paid</div><div class="hv">${rs0(inv)}</div></div><div><div class="k">${v < inv ? "Loss" : "Profit"} now</div><div class="hv">${rs0(Math.abs(v - inv))}</div></div></div></div>
    <p class="cnote usplit">Of that, ${sg(shares)} is from the shares and ${sg(v - inv - shares)} from the dollar's rate.</p>
    <div class="btns epfacts">${pick("Load statements", "btn sm pri")}<button class="btn sm" type="button" data-us="how">Where to get them</button></div>
    ${iss.length ? `<h2>Need a look</h2><div class="list">${iss.map((x) => { const [t, q] = issueText(x); return row(t, q, '<span class="pill warn">Look</span>'); }).join("")}</div>` : ""}
    <h2>If you sold today</h2><div class="card">${kv(["LTCG, over 24 months", sg(lt)], ["STCG, 24 months or less", sg(st)], ["Tax", tax > 50 ? `about ${rs0(tax)}` : "None"])}</div>
    <h2>This tax year</h2><div class="card">${kv(...won.map((x): [string, string, string?] => { const p = pays.some((t) => t.d === x.d), g = x.lt + x.st; return [`${esc(x.name.replace(/\s*\(.*$/, ""))} ${p ? "payout" : "sold"}, ${x.lt ? "long" : "short"}-term`, sg(g), x.lt ? "Taxed at 12.5%" : "Taxed at your slab rate"]; }), ["Dividends, counted as income", rs(dv.inr), usd(dv.usd)], ["US tax already taken", rs(dv.taxInr), `${usd(dv.tax)}. Counts against your tax in India`])}</div>
    <h2>Stocks</h2><div class="list">${H.map(({ h, x }) => row(esc(String(h.name)), `${+x.units.toFixed(4)} ${x.units === 1 ? "share" : "shares"}`, amt(rs0(x.value)), `data-ghold="${esc(h.id)}"`)).join("")}</div>
    <h2>Where the money went</h2><div class="list">${W.deps.map((l) => { const x = r.dep[depKey(l)]; return row(`${bank(x?.bank)} → ${s.name} wallet`, x?.inr ? `${long(l.d)}. ${money(num(x.inr))} at ₹${depRate(x, l).toFixed(2)}` : `${long(l.d)}. At SBI's rate that day`, `<div class="amt usgo">${usd(l.amt)}${CHEV}</div>`, `data-usd="${esc(depKey(l))}"`); }).join("")}
      ${chg > 0.5 ? row("Charges", `GST and ${s.name}'s fee`, amt(rs(chg))) : ""}${row(`${s.name} wallet`, iss.length ? "Every line of each month" : "Matches the last statement", `<div class="amt usgo">${usd(W.cash)}${CHEV}</div>`, `data-go="${isInd() ? "induswal" : "vestedwal"}"`)}${row("Statements", `Up to ${mName(W.to)}, ${n(monthsOf(r).length, "month")}`, iss.length ? "" : TICK)}${row("For your CA", "Foreign assets, income and US tax", CHEV, 'data-go="usca"')}</div>`;
}
function lineRow(d: MoneyData, l: UsLine, L: UsLine[]): string {
  const r = usRec(d, KEY)!, x = r.dep[depKey(l)], a = `${l.amt > 0 ? "+" : ""}${usd(l.amt)}`, q = l.q ? `${+l.q.toFixed(4)} ${l.k === "split" ? "more shares" : `at ${usd(l.p ?? 0)}`}` : "", who = esc(l.sym ?? ""), many = L.filter((y) => y.k === "buy" && y.d === l.d);
  if (l.k === "buy" && many.length > 1) return many[0] !== l ? "" : row(`${many.length} purchases`, many.map((y) => esc(y.sym ?? "")).join(", "), amt(usd(many.reduce((b, y) => b + y.amt, 0))), "", day(l.d));
  const [t, s] = l.k === "in" ? [`From ${esc(String(d.byId<Rec & { name?: string }>("accounts", x?.bank ?? "")?.name ?? "your bank"))}`, x?.inr ? `${money(num(x.inr))} at ₹${depRate(x, l).toFixed(2)}` : ""] : l.k === "buy" ? [`Bought ${who}`, q] : l.k === "sell" ? [`Sold ${who}`, q] : l.k === "payout" ? [`${who} paid out in cash`, q] : l.k === "div" ? [`${who} dividend`, "Income"] : l.k === "tax" ? [`US tax on ${who}'s dividend`, ""] : l.k === "split" ? [`${who} split`, `${q}${l.text ? `. ${esc(l.text)}` : ""}`] : l.k === "fee" ? [`${usSite(KEY).name}'s fee`, "A charge"] : l.k === "bonus" ? [esc(clean(l.text) || "Bonus"), "Income"] : [esc(WHAT[l.k] ?? "Other"), l.k === "int" ? "Income" : esc(clean(l.text))];
  return row(t!, s ?? "", l.k === "split" ? "" : amt(a), "", day(l.d));
}
export function walletHtml(d: MoneyData): string {
  const r = usRec(d, KEY), W = usWork(d, KEY); if (!r || !W) return vestedHtml(d); const fx = num((usHolds(d, usSite(KEY))[0] as { fx?: number } | undefined)?.fx) || sbiRate(d, d.today)?.rate || 0, chk = usCheck(r), bad = new Set(chk.filter((x) => x.what === "cash").map((x) => x.to)), gap = new Set(chk.filter((x) => x.what === "gap").map((x) => x.to));
  if (isNew()) return newUsWallet(usSite(KEY), r, W, fx, (l) => { const x = r.dep[depKey(l)], q = l.q ? `${+l.q.toFixed(4)} ${l.k === "split" ? "more shares" : `at ${usd(l.p ?? 0)}`}` : "", who = l.sym ?? "";
    return l.k === "in" ? [`From ${String(d.byId<Rec & { name?: string }>("accounts", x?.bank ?? "")?.name ?? "your bank")}`, x?.inr ? `${money(num(x.inr))} at ₹${depRate(x, l).toFixed(2)}` : ""] : l.k === "buy" ? [`Bought ${who}`, q] : l.k === "sell" ? [`Sold ${who}`, q] : l.k === "payout" ? [`${who} paid out in cash`, q] : l.k === "div" ? [`${who} dividend`, "Income"] : l.k === "tax" ? [`US tax on ${who}'s dividend`, ""] : l.k === "split" ? [`${who} split`, `${q}${l.text ? `. ${l.text}` : ""}`] : l.k === "fee" ? [`${usSite(KEY).name}'s fee`, "A charge"] : l.k === "bonus" ? [clean(l.text) || "Bonus", "Income"] : [WHAT[l.k] ?? "Other", l.k === "int" ? "Income" : clean(l.text)]; });
  return `<div class="hero epfh"><div class="lbl">Dollars waiting in ${usSite(KEY).name}</div><div class="big">${usd(W.cash)}</div><div class="epfsub">${rs(W.cash * fx)} at today's rate, ₹${fx.toFixed(2)}</div></div>
    ${monthsOf(r).reverse().filter((m) => m.lines.length).map((m) => { const L = [...m.lines].sort((a, b) => a.d.localeCompare(b.d)); return `<h2>${mName(m.to)}</h2><div class="list">${L.map((l) => lineRow(d, l, L)).join("")}${row(`Ends at ${usd(m.cash)}`, bad.has(m.to) ? "The lines don't add up to it" : gap.has(m.from) ? "An earlier statement is missing" : `Same as ${FULL[+m.to.slice(5, 7) - 1]}'s statement`, bad.has(m.to) || gap.has(m.from) ? '<span class="pill warn">Look</span>' : TICK)}</div>`; }).join("")}`;
}
export const usBack = (view: string): string => (view === "induswal" || (view === "usca" && isInd()) ? "#/money/indus" : "#/money/vested");
/** The year to open on: the last full calendar year with statements. */
const caYear = (d: MoneyData, S: S1): number => { const Y = caYears(d); return S.caFy && Y.includes(S.caFy) ? S.caFy : Y.find((y) => `${y}-12-31` < d.today) ?? Y[0] ?? fyOf(d.today); };
const pack = (d: MoneyData, fy: number): CaPack => d.memo(`capack:${fy}`, () => caPack(d, fy));
export function caHtml(d: MoneyData, S: S1): string {
  const fy = caYear(d, S), P = pack(d, fy); if (!caYears(d).length) return vestedHtml(d); const rest = US_SITES.filter((s) => !usRec(d, s.key) && usHolds(d, s).length);
  if (isNew()) return newUsReturn(P, caYears(d), rest.map((s) => ({ name: s.name, go: s.key === "ind" ? "indus" : "vested" })));
  const part = (k: string, t: string, s: string): string => row(t, s, CHEV, `data-cap="${k}"`);
  return `<div class="card usyr"><div><span class="cnote">US stocks, for the return of</span><b>${fyName(fy)}</b></div><button class="btn sm" type="button" data-us="year">Change year</button></div><p class="cnote">Foreign assets go by calendar year: January to December ${fy}.</p>
    <h2>What's in it</h2><div class="list">${P.have.map((h) => row(h.site.name, `${n(h.n, "statement")} in ${fy}, up to ${mName(h.to)}`, P.missing.some((x) => x.startsWith(h.site.name)) ? "" : TICK)).join("")}${rest.map((s) => row(s.name, "Load its statements to add it", '<span class="pill warn">Load</span>', `data-go="${s.key === "ind" ? "indus" : "vested"}"`)).join("")}</div>
    ${P.missing.length ? `<div class="card kgap"><b>Not complete yet</b><p class="cnote">${P.missing.map((x) => esc(x.replace(/\d{4}-\d\d-\d\d/g, (y) => long(y)))).join(". ")}. The figures use what's loaded.</p></div>` : ""}
    <h2>The parts</h2><div class="list">${part("a2", "Accounts abroad", `Schedule FA, table A2. ${n(P.accounts.length, "account")}`)}${part("a3", "Shares abroad", `Schedule FA, table A3. ${n(P.lots.length, "purchase")}`)}${part("fsi", "Income from abroad", "Schedule FSI. Dividends and gains")}${part("tr", "US tax to claim back", `Schedule TR and ${formNo(fy)}`)}${part("sbi", "SBI rates used", "Every date and rate")}</div>
    <button class="btn pri epget" type="button" data-us="xlsx">Share Excel with your CA</button><button class="btn epget" type="button" data-us="pdf">Share as PDF</button><p class="cnote">The account number and company addresses aren't in the statements. They're left for your CA to fill in.</p>`;
}
export const CA_NAMES: Record<string, string> = { a2: "Accounts abroad", a3: "Shares abroad", fsi: "Income from abroad", tr: "US tax to claim back", sbi: "SBI rates used" };
export function caPartHtml(d: MoneyData, S: S1): string {
  if (isNew()) return newUsPart(pack(d, caYear(d, S)), S.caPart ?? "a3", S.caLot);
  const fy = caYear(d, S), P = pack(d, fy), k = S.caPart ?? "a3", v = (a: Amt): string => rs(inrOf(P, a)), how = (a: Amt): string => `${usd(a.usd)} on ${long(a.on)}, at ₹${rateOf(P, a.on).toFixed(2)}`, tot = (L: Amt[]): string => rs(inrTotal(P, L)), none = (t: string): string => `<div class="card"><p class="cnote" style="margin:0">${t}</p></div>`, yr = `<p class="cnote">Tax year ${fyName(fy)}. Rupees are at SBI's rate on the last day of the month before, as the return needs, so they can differ a little from the stocks' own pages.</p>`;
  if (k === "a2") return `<p class="cnote">Table A2, January to December ${fy}.</p>${P.accounts.map((a) => `<h2>${esc(a.site.name)}</h2><div class="card"><b>${esc(a.who)}</b><p class="cnote">${esc(a.at)}. It holds your ${esc(a.site.name)} account</p>${kv(["Highest in the year", v(a.peak), how(a.peak)], [`Value on 31 December`, v(a.close), how(a.close)], ["Dividends received", tot(a.cred.filter((c) => c.k === "div"))], ["Interest received", tot(a.cred.filter((c) => c.k === "int"))], ["Money from sales", tot(a.cred.filter((c) => c.k === "sale"))], ["Bonus and other", tot(a.cred.filter((c) => c.k === "other"))])}</div>`).join("") || none("No account abroad that year.")}<p class="cnote">The highest is from month-end statements. Your CA can change it in the Excel.</p>`;
  if (k === "a3") { const by = new Map<string, CaLot[]>(); for (const l of P.lots) by.set(l.name, [...(by.get(l.name) ?? []), l]); return `<p class="cnote">Table A3, January to December ${fy}. One line for each purchase, with its value on 31 December. Tap one to see how it was worked out.</p>${[...by].map(([nm, L]) => `<h2>${esc(title(nm))}</h2><div class="list">${L.map((l) => row(`${+l.q.toFixed(4)} ${l.q === 1 ? "share" : "shares"}`, `${l.d.slice(0, 4)}. Paid ${v(l.first)}`, amt(v(l.close)), `data-cal="${esc(l.id)}"`, day(l.d))).join("")}</div>`).join("") || none("No shares abroad that year.")}`; }
  if (k === "fsi") { const { each: g, short, long: longs } = caGains(P); return `${yr}<div class="card">${kv(["Dividends", tot(P.divs)], ["Short-term gains", rs(short)], ["Long-term gains", rs(longs)], ["Interest and bonus", tot(P.other)])}</div>
    ${P.gains.length ? `<h2>Sold or paid out</h2><div class="list">${P.gains.map((x, i) => row(esc(title(x.name)), `${x.sold.slice(0, 4)}. Received ${v(x.got)}, cost ${v(x.cost)}`, amt(rs(g[i]!)), "", day(x.sold))).join("")}</div>` : ""}${P.divs.length ? `<h2>Dividends</h2><div class="list">${P.divs.map((x) => row(esc(title(x.name)), `${x.d.slice(0, 4)}. ${usd(x.usd)} at ₹${rateOf(P, x.on).toFixed(2)}`, amt(v(x)), "", day(x.d))).join("")}</div>` : ""}${P.other.length ? `<h2>Interest and bonus</h2><div class="list">${P.other.map((x) => row(esc(x.what), `${x.d.slice(0, 4)}. ${usd(x.usd)}`, amt(v(x)), "", day(x.d))).join("")}</div>` : ""}`; }
  if (k === "tr") { const T = P.divs.filter((x) => x.tax > 0); return `${yr}<div class="card">${kv(["US tax taken", tot(T.map((x) => ({ usd: x.tax, on: x.on }))), usd(sumBy(T, (x) => x.tax))], ["On dividends of", tot(T)])}<p class="cnote">Your CA claims it in Schedule TR. ${formNo(fy)} has to be filed for it.</p></div>${T.length ? `<div class="list kgap">${T.map((x) => row(esc(title(x.name)), `${x.d.slice(0, 4)}. ${usd(x.tax)} of ${usd(x.usd)}`, amt(v({ usd: x.tax, on: x.on })), "", day(x.d))).join("")}</div>` : ""}`; }
  return `<p class="cnote">SBI's TT buying rate for each date used. On a holiday, it's the last one before.</p><div class="list">${P.rates.map((r) => row(long(r.want), r.on && r.on !== r.want ? `Rate of ${long(r.on)}` : r.rate ? "" : "Not known yet", amt(r.rate ? `₹${r.rate.toFixed(2)}` : ""))).join("")}</div>`;
}
function lotSheet(P: CaPack, id: string): void {
  const l = P.lots.find((x) => x.id === id); if (!l) return; const v = (a: Amt): string => rs(inrOf(P, a)), how = (a: Amt): string => `${usd(a.usd)} on ${long(a.on)}, at SBI ₹${rateOf(P, a.on).toFixed(2)}`, tot = (L: Amt[]): string => rs(inrTotal(P, L));
  openSheet(`${esc(l.sym)}, bought ${long(l.d)}`, `<div class="card kgap">${kv(["Paid", v(l.first), how(l.first)], ["Highest in the year", v(l.peak), how(l.peak)], ["Value on 31 December", v(l.close), l.close.usd ? how(l.close) : "Nothing left"], ["Dividends in the year", tot(l.divs)], ["Sold in the year", tot(l.sale)])}</div><p class="cnote">The highest is from month-end prices in the statements. Your CA can change it in the Excel.</p><div class="btns"><button class="btn pri" type="button" id="cD">Done</button></div>`, (s) => on(s, "cD", () => closeModal()));
}
let rated = 0;
export const usPage: Page = {
  html(d, h) { const S = h.state() as unknown as S1; siteOf(S); return S.view === "vestedwal" || S.view === "induswal" ? walletHtml(d) : S.view === "usca" ? caHtml(d, S) : S.view === "uscap" ? caPartHtml(d, S) : vestedHtml(d); },
  act(el, h, redraw) {
    const x = el.dataset, S = h.state() as unknown as S1, d = h.data(); siteOf(S);
    if (x.ghold) { openStock(h, x.ghold, isInd() ? "indus" : "vested"); return; } if (x.cap) { S.caPart = x.cap; S.caLot = undefined; h.go("uscap"); return; } if (x.cay) { S.caFy = +x.cay; S.caLot = undefined; redraw(); return; } if (x.tcopy !== undefined) { copyText(x.tcopy, el); return; }
    if (x.cal && isNew()) { S.caLot = x.cal; redraw(); document.querySelector<HTMLElement>("#moneyView")?.scrollTo({ top: 0 }); window.scrollTo({ top: 0 }); return; } if (x.cal) { lotSheet(pack(d, caYear(d, S)), x.cal); return; }
    if (x.usd) { editDep(KEY, x.usd); return; }
    if (x.us === "how") { openSheet(`${usSite(KEY).name}'s statements`, `<ol class="gol">${(isInd() ? IND : VES).map((t) => `<li>${t}</li>`).join("")}</ol><p class="cnote">The app never asks for your ${usSite(KEY).name} sign-in or PIN.</p><div class="btns"><button class="btn pri" type="button" id="cD">OK</button></div>`, (s) => on(s, "cD", () => closeModal())); return; }
    if (x.us === "year") { openSheet("Which return?", `<div class="list">${caYears(d).map((y) => row(fyName(y), `Assets of January to December ${y}`, y === caYear(d, S) ? TICK : "", `data-y="${y}"`)).join("")}</div>`, (s) => s.querySelectorAll<HTMLElement>("[data-y]").forEach((b) => { const go = (): void => { S.caFy = +b.dataset.y!; closeModal(); redraw(); }; b.addEventListener("click", go); b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }); })); return; }
    if (x.us === "xlsx" || x.us === "pdf") { void caShare(pack(d, caYear(d, S)), x.us); return; } return false;
  },
  change(el) { if (!el.classList.contains("kfile")) return false; const f = [...(el.files ?? [])]; el.value = ""; if (f.length) void loadUs(f, KEY); else toast("No file was chosen."); },
  after(_r, h) { const S = h.state() as unknown as S1, y = caYear(h.data(), S); if (S.view === "usca" && rated !== y) { rated = y; void sbiUpTo(`${y + 1}-03-31`); } },
};
