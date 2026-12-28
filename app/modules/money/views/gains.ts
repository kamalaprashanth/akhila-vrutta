/**
 * Funds and stocks: what you'd pay if you sold (approved mockups, 26 Dec 2026). The list, one holding, "If I withdraw",
 * where the purchase dates come from, dividends and their stocks, and how to get statements. Sums: calc/gains.ts.
 */
import { esc } from "../../../core/dom.ts";
import { num, type MoneyData, type Paise } from "../calc/data.ts";
import { epfOf } from "../calc/epftax.ts";
import { fyOf } from "../calc/invest.ts";
import { fmtD } from "../calc/plan.ts";
import { payYear } from "../calc/salary.ts";
import { dividends, freeUnits, GAIN_TYPES, holdGains, isLong, KIND_LBL, longFrom, LT_FREE, quote, slabOf, slabSet, yearGains, type Div, type GHold, type HoldGains, type Quote } from "../calc/gains.ts";
import { buyForm, divSheet, kindSheet, linkDiv, qty, saleForm, signed, slabSheet, unitName } from "../ui/gainforms.ts";
import { usDivs, usInr, type UsDiv } from "../calc/tax.ts";
import { addDividend, usDivForm } from "../ui/taxforms.ts";
import { importTradebooks } from "../ui/trades.ts";
import { holdingForm } from "../ui/holdform.ts";
import { money } from "./txlist.ts";
import type { Page } from "./pages.ts";

/** Each page and the one its back arrow goes to. */
export const GAIN_UP: Record<string, string> = { gains: "accounts", gainhold: "gains", gainwd: "gainhold", gaindates: "gains", gaindivs: "gains", gainguide: "gaindates" };
export const GAIN_NAMES: Record<string, string> = { gains: "Funds and stocks", gainwd: "If I withdraw", gaindates: "Purchase dates", gaindivs: "Dividends", gainguide: "Get your statements" };
interface GState { view: string; gHold?: string; gMode?: "amount" | "units" | "all"; gVal?: string; gAll?: boolean; gDivs?: boolean }

const holds = (d: MoneyData): GHold[] => d.live<GHold>("holdings").filter((h) => GAIN_TYPES.includes(String(h.type)));
const head = (t: string, b = ""): string => `<div class="sh"><h3 aria-level="2">${t}</h3>${b}</div>`;
const lt = (v: Paise): string => `<span class="pill good">LTCG ${signed(v)}</span>`, st = (v: Paise): string => `<span class="pill warn">STCG ${signed(v)}</span>`;
const taxTxt = (v: Paise): string => (v < -50 ? `${money(Math.round(-v / 100) * 100)} less` : signed(Math.max(0, v)));
/** A purchase's day, always with its year. */
const day = (x: string): string => new Date(`${x}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const span = (k: HoldGains["kind"]): string => (k === "equity" || k === "listed" ? "12 months" : "24 months");
const usNote = `<p class="note">US gains use today's dollar rate for both the purchase and the sale. The tax rules use the rate of each month, so the real gain can differ.</p>`;

/** The line on Accounts › Investments that opens it. */
export function gainsLine(d: MoneyData): string {
  if (!holds(d).length) return "";
  const Y = yearGains(d);
  return `<div class="list ginv"><div class="row tap" data-go="gains" role="button" tabindex="0"><div class="main"><div class="t">Tax if you sell</div><div class="s">LTCG and STCG for each fund and stock · ${money(Math.round(Y.freeLeft / 100) * 100)} of tax-free gain left</div></div><span class="chev" aria-hidden="true"></span></div></div>`;
}

function missing(g: HoldGains): string {
  const u = unitName(g.h, g.undated), m: string[] = [];
  if (g.undated > 0) m.push(`${qty(g.undated)} ${u} ${g.undated === 1 ? "has" : "have"} no purchase date`);
  if (g.over > 0) m.push(`${qty(g.over)} more ${unitName(g.h, g.over)} have dates than you hold`);
  return m.join(" · ");
}
function sellRow(d: MoneyData, g: HoldGains): string {
  const have = g.lots.reduce((a, l) => a + l.q, 0), q = quote(d, g, have), miss = missing(g);
  return `<div class="row tap" data-ghold="${esc(g.h.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(g.h.name)}</div><div class="s">Value ${signed(g.value)}</div>
    ${have > 0 ? `<div class="gpills">${q.lines.some((x) => x.long) ? lt(q.lt) : ""}${q.lines.some((x) => !x.long) ? st(q.st) : ""}</div>` : ""}${miss ? `<div class="s gwarn">${miss}</div>` : ""}</div>
    <div class="ccamt"><div class="s">Tax</div><div class="amt">${have > 0 && !g.fxMissing ? taxTxt(q.tax) : "—"}</div></div></div>`;
}

function listHtml(d: MoneyData): string {
  const Y = yearGains(d), H = holds(d).map((h) => holdGains(d, h)).filter((g) => g.units > 0).sort((a, b) => b.value - a.value), fy = fyOf(d.today);
  if (!holds(d).length) return `<div class="list"><div class="empty">Add your funds and stocks under Accounts, Investments. Their gains and tax show here.</div></div>`;
  const used = Math.min(LT_FREE, LT_FREE - Y.freeLeft), slab = Math.round(slabOf(d) * 100);
  const free = `<div class="card"><b>Tax-free long-term gain</b><div class="bar gbar" role="img" aria-label="${money(Math.round(used / 100) * 100)} of ₹1,25,000 used"><i style="width:${(used / LT_FREE * 100).toFixed(1)}%"></i></div>
    <div class="t"><b>${money(Math.round(Y.freeLeft / 100) * 100)} left until 31 March ${fy + 1}</b></div><div class="s">${used > 50 ? `${signed(used)} of ₹1.25 lakh used by this year's sales` : "None of the ₹1.25 lakh used yet"}. For Indian shares and equity funds.</div></div>`;
  const grp = (t: string, a: HoldGains[], note = ""): string => (a.length ? head(t) + `<div class="list">${a.map((g) => sellRow(d, g)).join("")}</div>${note}` : "");
  const by = (...t: string[]): HoldGains[] => H.filter((g) => t.includes(String(g.h.type)));
  const un = H.filter((g) => g.undated > 0);
  const sold = Y.rows.length ? head("Sold this year") + `<div class="list">${Y.rows.slice(0, 12).map((r) => `<div class="row ${r.hid ? "tap" : ""}" ${r.hid ? `data-ghold="${esc(r.hid)}" role="button" tabindex="0"` : ""}><div class="main"><div class="t">${esc(r.name)}</div><div class="s">${fmtD(d, r.d)} · ${qty(r.q)} sold</div><div class="gpills">${Math.abs(r.lt) > 50 ? lt(r.lt) : ""}${Math.abs(r.st) > 50 ? st(r.st) : ""}</div></div><div class="amt">${signed(r.got)}</div></div>`).join("")}
    <div class="row"><div class="main"><div class="t">Tax on these</div><div class="s">With 4% cess</div></div><div class="amt">${signed(Y.tax)}</div></div></div>` : "";
  const unk = Y.unknown.length ? `<div class="card gflag"><b>Some sales have no purchase</b><p class="cnote">${Y.unknown.map((x) => `${esc(x.name)}: ${qty(x.q)}`).join(" · ")}. Their gain is left out until the purchase is added.</p></div>` : "";
  const D = dividends(d), un2 = D.filter((x) => !x.hid).length, nUs = usDivs(d).length;
  return free + (un.length ? `<div class="card gflag"><b>${un.length === 1 ? `${qty(un[0]!.undated)} ${unitName(un[0]!.h, un[0]!.undated)} of ${esc(un[0]!.h.name)} have no purchase date` : `${un.length} holdings have units without a purchase date`}</b><p class="cnote">They're left out of the gains and the tax below, so the real tax can be higher.</p><div class="btns"><button class="btn pri" type="button" data-go="gaindates">Add the dates</button></div></div>` : "")
    + (H.length ? `<p class="note">If you sold each one today. Every row is on its own: selling several together uses up the tax-free amount sooner.</p>` : "")
    + grp("Mutual funds", by("Mutual Fund")) + grp("Indian stocks", by("Stock")) + grp("Gold", by("Gold")) + grp("US stocks", by("US Stocks"), `<p class="note">Long-term after 24 months, with no ₹1.25 lakh free.</p>${usNote}`) + sold + unk
    + head("More") + `<div class="list">
      ${epfOf(d) ? `<div class="row tap" data-go="epfwd" role="button" tabindex="0"><div class="main"><div class="t">EPF: if I withdraw</div><div class="s">The tax, what's left, and what it costs you later</div></div><span class="chev" aria-hidden="true"></span></div>` : ""}
      ${D.length + nUs ? `<div class="row tap" data-go="gaindivs" role="button" tabindex="0"><div class="main"><div class="t">Dividends and their stocks</div><div class="s">${D.length - un2 + nUs} linked${un2 ? ` · ${un2} not linked` : ""}</div></div><span class="chev" aria-hidden="true"></span></div>` : ""}
      <div class="row tap" data-go="gaindates" role="button" tabindex="0"><div class="main"><div class="t">Purchase dates</div><div class="s">Add purchases and sales, or import a statement</div></div><span class="chev" aria-hidden="true"></span></div>
      <div class="row tap" data-go="tax" role="button" tabindex="0"><div class="main"><div class="t">This year's tax</div><div class="s">Salary, interest, dividends and gains together</div></div><span class="chev" aria-hidden="true"></span></div>
      <div class="row tap" data-gact="slab" role="button" tabindex="0"><div class="main"><div class="t">Your tax slab: ${slab}%</div><div class="s">${slabSet(d) ? "Tap to change" : payYear(d, fy).length ? "From your payslips. Tap to change" : "Assumed. Tap to set yours"}</div></div><span class="chev" aria-hidden="true"></span></div></div>
    <p class="note">An estimate for tax year ${fy}-${String((fy + 1) % 100).padStart(2, "0")}, not a tax return. It leaves out any surcharge and exit load, and losses from earlier years. Check with your broker's tax statement or a CA before you file.</p>`;
}

const curHold = (d: MoneyData, S: GState): HoldGains | null => { const h = S.gHold ? d.byId<GHold>("holdings", S.gHold) : undefined; return h && !h.deleted && GAIN_TYPES.includes(String(h.type)) ? holdGains(d, h) : null; };
const two = (g: HoldGains, q: Quote): string => `<div class="g2"><div class="tile"><span class="pill good">LTCG</span><div class="v">${signed(q.lt)}</div><div class="ts">${g.kind === "debt" ? "Older units only" : `Held over ${span(g.kind)}`}</div></div><div class="tile"><span class="pill warn">STCG</span><div class="v">${signed(q.st)}</div><div class="ts">${g.kind === "debt" ? "Taxed at your slab" : `${span(g.kind)} or less`}</div></div></div>`;
const per = (g: HoldGains, p: number): string => (g.h.type === "US Stocks" && g.h.ccy === "USD" && num(g.h.fx) > 0 ? `$${(p / 100 / num(g.h.fx)).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : money(Math.round(p)));

function divRow(d: MoneyData, x: Div, named = false): string {
  const h = x.hid ? d.byId<GHold>("holdings", x.hid) : undefined;
  return `<div class="row tap" data-gdiv="${esc(x.t.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(named ? h?.name ?? (x.t.note || "Dividend") : fmtD(d, x.t.date ?? ""))}</div><div class="s">${esc(named ? `${fmtD(d, x.t.date ?? "")}${h && x.t.note ? ` · ${x.t.note}` : ""}` : x.t.note || "Dividend")}</div>${x.auto && named ? `<button type="button" class="lnk" data-gundo="${esc(x.t.id)}" aria-label="Undo the link to ${esc(h?.name)}">Undo the link</button>` : ""}</div><div class="amt in">${money(num(x.t.amount))}</div></div>`;
}

/** A US dividend kept in dollars: what it was, and what it counts as in rupees. */
const usRow = (d: MoneyData, x: UsDiv, named = false): string => `<div class="row tap" data-gudiv="${esc(x.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(named ? (x.hold && d.byId<GHold>("holdings", x.hold)?.name) || "US stock" : fmtD(d, x.date ?? ""))}</div><div class="s">${named ? `${fmtD(d, x.date ?? "")} · ` : ""}$${num(x.usd).toFixed(2)} at ₹${num(x.rate)}${num(x.usTax) > 0 ? ` · US tax $${num(x.usTax).toFixed(2)}` : ""}</div></div><div class="amt in">${money(usInr(x))}</div></div>`;
/** A stock's dividends, newest first: the ones entered as income, and the ones kept in dollars. `year`: this tax year's, before tax. */
export function stockDivs(d: MoneyData, hid: string): { rows: string[]; year: Paise; usd: number; n: number } {
  const fy = fyOf(d.today), A = dividends(d).filter((x) => x.hid === hid), U = usDivs(d).filter((x) => x.hold === hid), cur = U.filter((x) => fyOf(x.date ?? "") === fy);
  const all = [...A.map((x) => ({ at: String(x.t.date), h: divRow(d, x) })), ...U.map((x) => ({ at: String(x.date), h: usRow(d, x) }))].sort((a, b) => b.at.localeCompare(a.at));
  return { rows: all.map((x) => x.h), n: all.length, usd: cur.reduce((a, x) => a + num(x.usd), 0), year: A.filter((x) => fyOf(x.t.date ?? "") === fy).reduce((a, x) => a + num(x.t.amount), 0) + cur.reduce((a, x) => a + usInr(x), 0) };
}

function holdHtml(d: MoneyData, g: HoldGains, S: GState): string {
  const h = g.h, have = g.lots.reduce((a, l) => a + l.q, 0), q = quote(d, g, have), miss = missing(g), D = stockDivs(d, h.id);
  const lots = [...g.lots].reverse(), show = S.gAll ? lots : lots.slice(0, 6);
  const src = (l: HoldGains["lots"][number]): string => (l.src === "hand" ? "added by hand" : l.src === "broker" ? "from your tradebook" : "from your entry");
  return `<div class="card"><div class="k">Value today</div><div class="big gbig">${signed(g.value)}</div><div class="s">${qty(g.units)} ${unitName(h, g.units)}${g.price > 0 ? ` at ${per(g, g.price)}` : ""}</div>
    ${have > 0 ? two(g, q) + `<div class="kv"><span>Tax if you sold it all today</span><b>${taxTxt(q.tax)}</b></div><div class="btns"><button class="btn pri" type="button" data-gact="wd">If I withdraw</button></div>` : ""}</div>
    ${g.fxMissing ? `<div class="card gflag"><b>The dollar rate isn't set</b><p class="cnote">Open the holding and add it, so the gain can be worked out in rupees.</p></div>` : ""}
    ${miss ? `<div class="card gflag"><b>${miss}</b><p class="cnote">${g.undated > 0 ? "They're left out of the gain and the tax. Add when you bought them, or import a statement." : "A sale, or a purchase counted twice, may be the reason. The oldest units are taken as sold."}</p></div>` : ""}
    ${g.old ? `<div class="card gflag"><b>Some units are from before February 2018</b><p class="cnote">Their price on 31 January 2018 can count as the cost, which lowers the tax. That isn't worked out here.</p></div>` : ""}
    <div class="btns"><button class="btn" type="button" data-gact="buy">Add a purchase</button><button class="btn" type="button" data-gact="sale">Add a sale</button>${h.type === "Gold" ? "" : '<button class="btn" type="button" data-gact="div">Add a dividend</button>'}</div>
    <div class="list"><div class="row ${g.kind === "us" ? "" : "tap"}" ${g.kind === "us" ? "" : 'data-gact="kind" role="button" tabindex="0"'}><div class="main"><div class="t">Taxed as: ${KIND_LBL[g.kind]}</div><div class="s">${g.kind === "us" ? "Long-term after 24 months" : h.taxKind ? "Chosen by you" : "Guessed from its name. Tap to change"}</div></div>${g.kind === "us" ? "" : '<span class="chev" aria-hidden="true"></span>'}</div>
      <div class="row tap" data-gact="open" role="button" tabindex="0"><div class="main"><div class="t">Open the holding</div><div class="s">Units, price and platform</div></div><span class="chev" aria-hidden="true"></span></div></div>
    ${h.type === "Gold" ? "" : head("Dividends") + `<div class="list">${D.n ? (S.gDivs ? D.rows : D.rows.slice(0, 8)).join("") + `<div class="row tap" data-go="taxint" role="button" tabindex="0"><div class="main"><div class="t">This tax year</div><div class="s">${D.usd > 0 ? `$${D.usd.toFixed(2)} of it in dollars · ` : ""}Counted in your tax</div></div><div class="amt">${money(D.year)}</div><span class="chev" aria-hidden="true"></span></div>` : '<div class="empty">None yet. Tap Add a dividend.</div>'}</div>${!S.gDivs && D.n > 8 ? `<div class="btns"><button class="btn" type="button" data-gact="divs">Show all ${D.n}</button></div>` : ""}`}
    ${head("Purchases you still hold")}<div class="list">${show.length ? show.map((l) => { const L = longFrom(g.kind, l.d), on = isLong(g.kind, l.d, d.today); return `<div class="row ${l.src === "broker" ? "" : "tap"}" ${l.src === "hand" ? `data-ghand="${esc(l.id)}" role="button" tabindex="0"` : l.src === "entry" ? `data-tx="${esc(l.id)}" role="button" tabindex="0"` : ""}><div class="main"><div class="t">${day(l.d)}</div><div class="s">${qty(l.q)}${l.q0 - l.q > 0.0001 ? ` of ${qty(l.q0)}` : ""} at ${per(g, l.p)} · ${src(l)}</div>${on || !L ? "" : `<div class="s">Long-term from ${fmtD(d, L)}</div>`}</div><span class="pill ${on ? "good" : "warn"}">${on ? "Long-term" : L ? "Short-term" : "Slab"}</span></div>`; }).join("") : '<div class="empty">No purchase dates yet.</div>'}</div>
    ${lots.length > show.length ? `<div class="btns"><button class="btn" type="button" data-gact="all">Show all ${lots.length}</button></div>` : ""}${g.kind === "us" ? usNote : ""}`;
}

/* ---------- If I withdraw ---------- */
const readVal = (S: GState): number => { const v = parseFloat(String(S.gVal ?? "").replace(/,/g, "")); return isFinite(v) && v > 0 ? v : 0; };
function wdResult(d: MoneyData, g: HoldGains, S: GState): string {
  const have = g.lots.reduce((a, l) => a + l.q, 0), v = readVal(S), ask = S.gMode === "all" ? Math.max(have, g.units) : S.gMode === "units" ? v : g.price > 0 ? (v * 100) / g.price : 0;
  if (!(ask > 0)) return `<div class="card"><p class="note" style="margin:0">Type how much you'd take out to see the gain and the tax.</p></div>`;
  const q = quote(d, g, ask), short = ask > have + 0.001, F = freeUnits(d, g), fy = fyOf(d.today), Y = yearGains(d), nx = q.lines.filter((x) => !x.long && x.from && x.gain > 0).map((x) => x.from).sort().pop();
  const stN = g.kind === "equity" ? "20% and 4% cess" : `Your slab, ${Math.round(slabOf(d) * 100)}%, and 4% cess`;
  const freeV = Math.floor((F * g.price) / 100 + 0.001) * 100, tips: string[] = [];
  if (q.tax > 50 && F > 0.0001 && freeV >= 10000) tips.push(`Take out up to <b>${money(freeV)}</b> (${qty(Math.floor(F * 1000) / 1000)} ${unitName(g.h, F)}) now and pay no tax.`);
  if (q.tax > 50 && nx) tips.push(`Wait until <b>${fmtD(d, nx)}</b> and all of these ${unitName(g.h)} are long-term, taxed at 12.5%${g.kind === "equity" ? " above the free amount" : ""}.`);
  if (q.tax > 50 && g.kind === "equity" && q.lt > Y.freeLeft + 50) tips.push(`A new ₹1.25 lakh free starts on <b>1 April ${fy + 1}</b>. Selling part then uses it.`);
  if (q.tax >= 1000000) tips.push("If ₹10,000 or more of the year's tax is left after TDS, the rest is due as advance tax by 15 March.");
  const loss = q.lt + q.st < -50;
  return `${short ? `<div class="card gflag"><b>Only ${qty(have)} ${unitName(g.h, have)} have a purchase date</b><p class="cnote">The rest is left out here${g.undated > 0 ? "" : ": it's more than you hold"}.</p></div>` : ""}
    <div class="card">${two(g, q).replace('class="g2"', 'class="g2 gtop"')}<div class="kv">
      <span>You take out</span><b>${signed(q.value)}</b><span>Tax on LTCG</span><b>${taxTxt(q.ltTax)}</b><span>Tax on STCG<small>${stN}</small></span><b>${taxTxt(q.stTax)}</b><span class="tot">You keep<small>Before any exit load or charges</small></span><b class="tot">${signed(q.keep)}</b></div>
      ${loss ? `<p class="cnote">This is a loss. It lowers the tax on other gains this year, and what's left can be carried forward if you file on time.</p>` : ""}</div>
    ${tips.length ? `<div class="card gtips"><b>Ways to pay less</b>${tips.map((t) => `<p>${t}</p>`).join("")}</div>` : q.tax <= 50 && !loss ? `<div class="card gtips"><b>No tax on this</b><p>${g.kind === "equity" && q.lt > 50 ? `It uses ${signed(Math.min(q.lt, Y.freeLeft))} of the ${signed(Y.freeLeft)} tax-free gain left this year.` : "There's no taxable gain here."}</p></div>` : ""}
    ${head(`${unitName(g.h).replace(/^./, (c) => c.toUpperCase())} sold, oldest first`)}<div class="list">${q.lines.slice(0, 40).map((x) => `<div class="row"><div class="main"><div class="t">${day(x.d)}</div><div class="s">${qty(x.q)}${x.of - x.q > 0.0001 ? ` of ${qty(x.of)}` : ""} ${unitName(g.h, x.q)}, bought at ${per(g, x.p)}</div></div><div class="ccamt"><div class="amt">${signed(x.gain)}</div><span class="pill ${x.long ? "good" : "warn"}">${x.long ? "LTCG" : "STCG"}</span></div></div>`).join("")}${q.lines.length > 40 ? `<div class="empty">…and ${q.lines.length - 40} more purchases</div>` : ""}</div>${g.kind === "us" ? usNote : ""}
    <div class="btns"><button class="btn" type="button" data-gact="sold">I sold this: add the sale</button></div>`;
}
function wdHtml(d: MoneyData, g: HoldGains, S: GState): string {
  const m = S.gMode ?? (S.gMode = "amount");
  return `<div class="card"><b>${esc(g.h.name)}</b><div class="s">${qty(g.units)} ${unitName(g.h, g.units)} at ${per(g, g.price)} · value ${signed(g.value)}</div>
    <div class="seg" role="group" aria-label="How much" style="margin-top:12px">${([["amount", "Amount"], ["units", g.h.type === "Gold" ? "Grams" : g.h.type === "Mutual Fund" ? "Units" : "Shares"], ["all", "All of it"]] as const).map(([k, l]) => `<button type="button" data-gmode="${k}" aria-pressed="${m === k}">${l}</button>`).join("")}</div>
    ${m === "all" ? "" : `<div class="f" style="margin-top:12px"><label for="gwIn">${m === "units" ? "How many" : "Withdraw (₹)"}</label><input id="gwIn" type="text" inputmode="decimal" autocomplete="off" value="${esc(S.gVal ?? "")}" placeholder="0"></div>`}</div><div id="gwRes" aria-live="polite">${wdResult(d, g, S)}</div>`;
}

/* ---------- where the dates come from ---------- */
function datesHtml(d: MoneyData): string {
  const H = holds(d).map((h) => holdGains(d, h)).filter((g) => g.units > 0), T = d.live<{ id: string; broker?: string; hold?: string; date?: string }>("trades"), kite = T.filter((t) => !t.hold), hand = T.filter((t) => t.hold);
  const last = kite.reduce((m, t) => (String(t.date) > m ? String(t.date) : m), "");
  const row = (g: HoldGains): string => `<div class="row tap" data-ghold="${esc(g.h.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(g.h.name)}</div><div class="s">${qty(g.units - g.undated)} of ${qty(g.units)} ${unitName(g.h, g.units)} have a date</div></div><span class="pill ${g.undated > 0 ? "warn" : "good"}">${g.undated > 0 ? `${qty(g.undated)} left` : "All dated"}</span></div>`;
  return `<div class="card"><b>Each purchase keeps its own date</b><p class="cnote">Every SIP instalment has its own 12 months. The oldest units are taken as sold first, as the tax rules do.</p></div>
    <div class="btns"><button class="btn pri" type="button" data-gact="buy">Add a purchase</button><button class="btn" type="button" data-gact="sale">Add a sale</button></div>
    ${head("Import")}<div class="list"><div class="row"><div class="main"><div class="t">Kite tradebook</div><div class="s">${kite.length ? `${kite.length} trades, up to ${fmtD(d, last)}` : "Indian stocks, nothing imported yet"}</div></div><label class="btn sm" for="gtFile" tabindex="0" role="button">Import</label><input type="file" id="gtFile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" multiple hidden></div>
      <div class="row"><div class="main"><div class="t">Fund and US statements</div><div class="s">Importing these comes later. Add purchases by hand for now${hand.length ? `: ${hand.length} added` : ""}</div></div></div></div>
    <div class="btns"><button class="btn" type="button" data-go="gainguide">Where do I get these statements?</button></div>
    ${H.length ? head("Your holdings") + `<div class="list">${H.sort((a, b) => Number(b.undated > 0) - Number(a.undated > 0) || b.value - a.value).map(row).join("")}</div>` : ""}
    <p class="note">Investment entries that say how many units were bought already have their date.</p>`;
}
function divsHtml(d: MoneyData): string {
  const D = dividends(d), U = usDivs(d); if (!D.length && !U.length) return `<div class="list"><div class="empty">Dividends you add as income in the Dividends category show here.</div></div>`;
  const A = D.filter((x) => x.auto), N = D.filter((x) => !x.hid), M = D.filter((x) => x.hid && !x.auto), L = (t: string, a: Div[], n2: string): string => (a.length ? head(t) + `<div class="list">${a.map((x) => divRow(d, x, true)).join("")}</div><p class="note">${n2}</p>` : "");
  return L("Linked by itself", A, "The note names exactly one of your stocks or funds. Undo any that are wrong.") + L("Not linked", N, "Tap one to choose its stock.") + L("Linked by you", M, "Tap one to change it.")
    + (U.length ? head("US dividends, in dollars") + `<div class="list">${U.map((x) => usRow(d, x, true)).join("")}</div>` : "");
}
const ol = (...a: string[]): string => `<ol class="gol">${a.map((x) => `<li>${x}</li>`).join("")}</ol>`;
const guideHtml = (): string => `<div class="card"><b>Mutual funds: CAMS and KFintech</b><p class="cnote">One PDF for all your funds, sent by email</p>${ol("Open camsonline.com, then <b>Statements</b>", "Choose <b>CAS, CAMS + KFintech</b>", "Pick <b>Detailed</b>, from 1 January 1990 to today", "Include folios with a zero balance", "Set a password for the PDF")}</div>
  <div class="card"><b>Indian stocks: Kite</b><p class="cnote">An Excel file, at most 365 days in each. You can import this one now</p>${ol("Open console.zerodha.com", "<b>Reports</b>, then <b>Tradebook</b>", "Pick Equity and one year", "Download <b>XLSX</b>, and repeat for each year")}</div>
  <div class="card"><b>US stocks: INDmoney</b>${ol("Tap your profile picture", "<b>Tax and Other Reports</b>", "<b>Holding, Transaction &amp; Other Reports</b>", "Under US Stocks, pick the transactions report")}</div>
  <div class="card"><b>US stocks: Vested</b><p class="cnote">On the website</p>${ol("<b>Profile</b>, then <b>Transactions</b>", "Download, as Excel")}</div>
  <p class="note">These steps can change when a site is updated. The dates and units in the statement are what you need for "Add a purchase".</p>`;

export const gainsPage: Page = {
  html(d, h) {
    const S = h.state() as unknown as GState;
    if (S.view === "gainhold" || S.view === "gainwd") {
      const g = curHold(d, S);
      if (g) return `<div class="gpage">${S.view === "gainwd" ? wdHtml(d, g, S) : holdHtml(d, g, S)}</div>`;
      S.view = "gains";
    }
    return `<div class="gpage">${S.view === "gaindates" ? datesHtml(d) : S.view === "gaindivs" ? divsHtml(d) : S.view === "gainguide" ? guideHtml() : listHtml(d)}</div>`;
  },
  act(el, h, redraw) {
    const S = h.state() as unknown as GState, x = el.dataset, d = h.data(), hold = S.view === "gainhold" || S.view === "gainwd" ? S.gHold : undefined;
    if (x.gundo !== undefined) { linkDiv(x.gundo, ""); h.toast("Not linked any more"); return; }
    if (x.gdiv !== undefined) { divSheet(x.gdiv); return; }
    if (x.gudiv !== undefined) { usDivForm(x.gudiv); return; }
    if (x.ghold !== undefined) { S.gHold = x.ghold; S.gAll = S.gDivs = false; S.gVal = ""; S.gMode = "amount"; h.go("gainhold"); return; }
    if (x.ghand !== undefined) { const t = d.byId("trades", x.ghand); if (t) buyForm({ ...t }); return; }
    if (x.gmode !== undefined) { if (x.gmode !== S.gMode) { S.gVal = ""; S.gMode = x.gmode as GState["gMode"]; } redraw(); return; }
    switch (x.gact) {
      case "wd": h.go("gainwd"); return;
      case "buy": buyForm(hold ? { hold } : {}); return;
      case "sale": saleForm({}, { hold }); return;
      case "div": if (hold) addDividend(hold); return;
      case "divs": S.gDivs = true; redraw(); return;
      case "sold": { const g = curHold(d, S); if (!g) return; const have = g.lots.reduce((a, l) => a + l.q, 0), v = readVal(S), q = Math.min(have, S.gMode === "all" ? have : S.gMode === "units" ? v : (v * 100) / g.price); saleForm({}, { hold, units: Math.round(q * 1e4) / 1e4 }); return; }
      case "kind": if (hold) kindSheet(hold); return;
      case "slab": slabSheet(); return;
      case "open": { const H = hold ? d.byId<GHold>("holdings", hold) : undefined; if (H) holdingForm({ ...H } as never); return; }
      case "all": S.gAll = true; redraw(); return;
    }
    return false;
  },
  input(t, h) {
    if (t.id !== "gwIn") return false;
    const S = h.state() as unknown as GState, g = curHold(h.data(), S); S.gVal = t.value;
    const box = document.querySelector("#moneyView #gwRes"); if (g && box) box.innerHTML = wdResult(h.data(), g, S);
  },
  change(t) { if (t.id === "gtFile") { const f = [...(t.files ?? [])]; t.value = ""; void importTradebooks(f); } },
};
