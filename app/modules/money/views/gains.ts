/**
 * Funds and stocks: what you'd pay if you sold (approved mockups, 26 Dec 2026). The list, one holding, "If I withdraw",
 * where the purchase dates come from, dividends and their stocks, and how to get statements. Sums: calc/gains.ts.
 */
import { divTotals, saleGain, unitsLeft } from "../calc/stocks.ts";
import { esc } from "../../../core/dom.ts";
import { num, type MoneyData, type Paise } from "../calc/data.ts";
import { epfOf } from "../calc/epftax.ts";
import { fyOf, holdingSum } from "../calc/invest.ts";
import { divRows } from "../calc/kitediv.ts";
import { fmtD } from "../calc/plan.ts";
import { payYear } from "../calc/salary.ts";
import { freeUnits, GAIN_TYPES, holdGains, holdTrades, isLong, KIND_LBL, longFrom, LT_FREE, quote, slabOf, slabSet, yearGains, type Div, type GHold, type HoldGains, type Quote } from "../calc/gains.ts";
import { buyForm, divSheet, kindSheet, linkDiv, qty, saleForm, signed, slabSheet, unitName } from "../ui/gainforms.ts";
import { bonusForm, openHand, undatedFix } from "../ui/undated.ts";
import { divOpen } from "../ui/kitediv.ts";
import { TICK } from "../ui/kitefiles.ts";
import { closeModal, openSheet } from "../ui/kit.ts";
import { usDivs, usInr, type UsDiv } from "../calc/tax.ts";
import { addDividend, usDivForm } from "../ui/taxforms.ts";
import { importTradebooks } from "../ui/trades.ts";
import { holdingForm } from "../ui/holdform.ts";
import { money } from "./txlist.ts";
import { newDates, newGuide, newSell, newSellResult } from "../../../orbit/investpages.ts";
import type { Page, PageHost } from "./pages.ts";
import { isNew } from "../../../core/look.ts";
import { newDivs, newStock, newStocks } from "../../../orbit/stocks.ts";

/** Each page and the one its back arrow goes to. */
export const GAIN_UP: Record<string, string> = { gains: "accounts", gainhold: "gains", gainwd: "gainhold", gaindates: "gains", gaindivs: "gains", gainguide: "gaindates" };
export const GAIN_NAMES: Record<string, string> = { gains: "Funds and stocks", gainwd: "If I withdraw", gaindates: "Purchase dates", gaindivs: "Dividends", gainguide: "Get your statements" };
import { allDivs, stepOf } from "../calc/kitelink.ts";
interface GState { view: string; gHold?: string; gMode?: "amount" | "units" | "all"; gVal?: string; gAll?: boolean; ghUp?: string; gsType?: string; gsBrk?: string; gsSort?: string }

const holds = (d: MoneyData): GHold[] => d.live<GHold>("holdings").filter((h) => GAIN_TYPES.includes(String(h.type)));
const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const head = (t: string, b = ""): string => `<div class="sh"><h3 aria-level="2">${t}</h3>${b}</div>`;
const lt = (v: Paise): string => `<span class="pill good">LTCG ${signed(v)}</span>`, st = (v: Paise): string => `<span class="pill warn">STCG ${signed(v)}</span>`;
const taxTxt = (v: Paise): string => (v < -50 ? `${money(Math.round(-v / 100) * 100)} less` : signed(Math.max(0, v)));
/** A purchase's day, always with its year. */
const day = (x: string): string => new Date(`${x}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const span = (k: HoldGains["kind"]): string => (k === "equity" || k === "listed" ? "12 months" : "24 months");
const usNote = `<p class="note">US gains use today's dollar rate for both the purchase and the sale. The tax rules use the rate of each month, so the real gain can differ.</p>`;

/** With the broker's statements, each purchase has its own day's rate. */
const usNoteOf = (d: MoneyData, g: HoldGains): string => (holdTrades(d, g.h).some((t) => num(t.rate) > 0) ? `<p class="note">Each purchase uses the dollar rate you paid, or SBI's that day. The tax rules use the rate of the month before, so the tax can differ a little.</p>` : usNote);

/** The line on Accounts › Investments that opens it. */
export function gainsLine(d: MoneyData): string {
  if (!holds(d).length) return "";
  const Y = yearGains(d);
  return `<div class="list ginv"><div class="row tap" data-go="gains" role="button" tabindex="0"><div class="main"><div class="t">Gains and tax</div><div class="s">LTCG, STCG and dividends, this year · ${money(Math.round(Y.freeLeft / 100) * 100)} of tax-free gain left</div></div><span class="chev" aria-hidden="true"></span></div></div>`;
}

function missing(g: HoldGains): string {
  const u = unitName(g.h, g.undated), m: string[] = [];
  if (g.undated > 0) m.push(`${qty(g.undated)} ${u} ${g.undated === 1 ? "has" : "have"} no purchase date`);
  if (g.over > 0) m.push(`${qty(g.over)} more ${unitName(g.h, g.over)} have dates than you hold`);
  return m.join(" · ");
}
function sellRow(d: MoneyData, g: HoldGains): string {
  const have = unitsLeft(g), q = quote(d, g, have), miss = missing(g);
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
  const D = allDivs(d), un2 = D.filter((x) => !x.hid).length, nUs = usDivs(d).length;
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
const per = (g: HoldGains, p: number, u?: number): string => (u && g.h.type === "US Stocks" ? `$${u.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : g.h.type === "US Stocks" && g.h.ccy === "USD" && num(g.h.fx) > 0 ? `$${(p / 100 / num(g.h.fx)).toLocaleString("en-US", { maximumFractionDigits: 2 })}` : money(Math.round(p)));

function divRow(d: MoneyData, x: Div, named = false): string {
  const h = x.hid ? d.byId<GHold>("holdings", x.hid) : undefined;
  return `<div class="row tap" data-gdiv="${esc(x.t.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(named ? h?.name ?? (x.t.note || "Dividend") : fmtD(d, x.t.date ?? ""))}</div><div class="s">${esc(named ? `${fmtD(d, x.t.date ?? "")}${h && x.t.note ? ` · ${x.t.note}` : ""}` : x.t.note || "Dividend")}</div>${x.auto && named ? `<button type="button" class="lnk" data-gundo="${esc(x.t.id)}" aria-label="Undo the link to ${esc(h?.name)}">Undo the link</button>` : ""}</div><div class="amt in">${money(num(x.t.amount))}</div></div>`;
}

/** A US dividend kept in dollars: what it was, and what it counts as in rupees. */
const usRow = (d: MoneyData, x: UsDiv, named = false): string => `<div class="row tap" data-gudiv="${esc(x.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(named ? (x.hold && d.byId<GHold>("holdings", x.hold)?.name) || "US stock" : fmtD(d, x.date ?? ""))}</div><div class="s">${named ? `${fmtD(d, x.date ?? "")} · ` : ""}$${num(x.usd).toFixed(2)} at ₹${num(x.rate)}${num(x.usTax) > 0 ? ` · US tax $${num(x.usTax).toFixed(2)}` : ""}</div></div><div class="amt in">${money(usInr(x))}</div></div>`;
/** A stock's dividends, newest first: the ones entered as income, and the ones kept in dollars. `year`: this tax year's, before tax. */
export function stockDivs(d: MoneyData, hid: string): { rows: string[]; year: Paise; /** every year */ all: Paise; usd: number; n: number } {
  const { bank: A, dollars: U, parts: P, all: sum, year, usd } = divTotals(d, hid);
  const all = [...P.map((r) => ({ at: r.tx!.date!, h: `<div class="row tap" data-gkd="${esc(r.key)}" role="button" tabindex="0"><div class="main"><div class="t">${fmtD(d, r.tx!.date!)}</div><div class="s">Part of ${money(num(r.tx!.amount))}</div></div><div class="amt in">${money(r.x.amt)}</div></div>` })), ...A.map((x) => ({ at: String(x.t.date), h: divRow(d, x) })), ...U.map((x) => ({ at: String(x.date), h: usRow(d, x) }))].sort((a, b) => b.at.localeCompare(a.at));
  return { rows: all.map((x) => x.h), n: all.length, all: sum, usd, year };
}

/** Opens a stock's page; its back arrow returns to where it was opened from. */
export function openStock(h: PageHost, id: string, from = ""): void { const S = h.state() as unknown as GState; S.gHold = id; S.ghUp = from; S.gAll = false; S.gVal = ""; S.gMode = "amount"; h.go("gainhold"); }

/** Everything that happened to one holding, newest first (approved mockup 73, 29 Dec 2026). */
function happened(d: MoneyData, g: HoldGains): string[] {
  const h = g.h, out: { at: string; o: number; html: string }[] = [], hand = new Map(holdTrades(d, h).map((t) => [t.id, t]));
  const put = (at: string, o: number, t: string, s: string, attrs = "", right = ""): void => { out.push({ at, o, html: `<div class="row npy ${attrs ? "tap" : ""}" ${attrs}${attrs ? ' role="button" tabindex="0"' : ""}><span class="epd"><b>${+at.slice(8, 10)}</b>${MON[+at.slice(5, 7) - 1]}</span><div class="main"><div class="t">${t}</div><div class="s">${at.slice(0, 4)}. ${s}</div></div>${right}</div>` }); };
  const src = (e: HoldGains["evs"][number]): string => (e.src === "hand" ? "Added by hand" : e.src === "broker" ? (g.h.type === "US Stocks" && num(hand.get(e.id)?.rate) > 0 ? `${money(Math.round(e.p * e.q))} at ₹${num(hand.get(e.id)!.rate).toFixed(2)}` : "From your tradebook") : "From your entry"), at = (e: HoldGains["evs"][number]): string => { const k = e.src === "hand" ? "" : stepOf(d, h, e.side, e.d, e.q, e.id); return k ? `data-klp="${esc(k)}"` : (e.src === "hand" ? `data-ghand="${esc(e.id)}"` : e.src === "entry" ? `data-tx="${esc(e.id)}"` : ""); };
  for (const e of g.evs) {
    if (e.side === "buy") {
      const l = g.lots.find((x) => x.id === e.id && x.d === e.d), L = longFrom(g.kind, e.d), on = isLong(g.kind, e.d, d.today);
      put(e.d, 1, e.p > 0 ? `Bought ${qty(e.q)} at ${per(g, e.p, e.u)}` : `${qty(e.q)} bonus ${unitName(h, e.q)}`, `${src(e)}${l ? (e.q - l.q > 0.0001 ? `, ${qty(l.q)} left` : "") : ", since sold"}${l && l.p < e.p - 0.5 ? `. Cost now ${per(g, l.p)}, as ${esc(g.offs.filter((o) => e.d < o.d).map((o) => o.to).join(" and "))} was split off` : ""}${l && L && !on ? `. Long-term from ${day(L)}` : ""}`, at(e), l ? `<span class="pill ${on ? "good" : "warn"}">${on ? "Long-term" : L ? "Short-term" : "Slab"}</span>` : "");
    } else {
      const S = g.sold.filter((x) => x.id === e.id), v = saleGain(S), lg = S.filter((x) => isLong(g.kind, x.bought, x.d)).length, miss = g.short.some((x) => x.id === e.id);
      put(e.d, 2, `Sold ${qty(e.q)} at ${per(g, e.p, e.u)}`, S.length ? `${v < -50 ? "Loss" : "Profit"} ${money(Math.round(Math.abs(v) / 100) * 100)}, ${lg === S.length ? "long-term" : lg ? "part long-term" : "short-term"}${miss ? ". Some have no purchase" : ""}` : miss ? "Its purchase isn't here, so there's no profit yet" : `${src(e)}. Bought and sold the same day`, at(e));
    }
  }
  for (const t of hand.values()) if (t.side === "split") put(String(t.date), 0, `Split: each share became ${qty(num(t.qty))}`, "Added by hand", `data-ghand="${esc(t.id)}"`);
  const acc = (id: unknown): string => { const n = d.byId<{ id: string; name?: string }>("accounts", String(id ?? ""))?.name; return n ? `In ${esc(n)}` : "Dividend"; };
  for (const x of allDivs(d)) if (x.hid === h.id) put(String(x.t.date), 3, `Dividend, ${money(num(x.t.amount))}`, acc(x.t.accountId), `data-tx="${esc(x.t.id)}"`, TICK);
  for (const x of usDivs(d)) if (x.hold === h.id) put(String(x.date), 3, `Dividend, ${money(usInr(x))}`, `$${num(x.usd).toFixed(2)} at ₹${num(x.rate)}${num(x.usTax) > 0 ? ` · US tax $${num(x.usTax).toFixed(2)}` : ""}`, `data-gudiv="${esc(x.id)}"`, TICK);
  for (const r of divRows(d)) if (r.hold?.id === h.id && r.tx && r.part) put(r.tx.date!, 3, `Dividend, ${money(r.x.amt)}`, `Part of ${money(num(r.tx.amount))}`, `data-gkd="${esc(r.key)}"`, TICK);
  for (const r of divRows(d)) if (r.hold?.id === h.id && !r.tx) put(r.x.d, 3, `Dividend, ${money(r.x.amt)}`, r.state === "due" ? "Not in the bank yet" : r.state === "off" ? "You said it never came" : "Not in your entries", `data-gkd="${esc(r.key)}"`, r.state === "due" ? '<span class="pill">Due</span>' : r.state === "off" ? "" : '<span class="pill warn">Fix</span>');
  return out.sort((a, b) => b.at.localeCompare(a.at) || b.o - a.o).map((x) => x.html);
}

function holdHtml(d: MoneyData, g: HoldGains, S: GState): string {
  const h = g.h, x = holdingSum(d, h), have = unitsLeft(g), q = quote(d, g, have), miss = missing(g), D = stockDivs(d, h.id), u = unitName(h, g.units);
  const L = happened(d, g), show = S.gAll ? L : L.slice(0, 12), gold = h.type === "Gold";
  return `<div class="card"><div class="s">${qty(g.units)} ${u}${h.platform ? ` in ${esc(h.platform)}` : ""}${g.price > 0 ? `, at ${per(g, g.price)}` : ""}</div><div class="big gbig">${signed(g.value)}</div>
    <div class="kv"><span>Paid</span><b>${signed(x.inv - x.atCost)}</b><span>Gain now${x.inv > 0 ? `<small>${(x.gain / x.inv * 100).toFixed(1)}%</small>` : ""}</span><b class="${x.gain < -50 ? "neg" : "in"}">${signed(x.gain)}</b>${gold || (h.type === "Mutual Fund" && !D.all) ? "" : `<span>Dividends so far<small>${money(D.year)} this tax year${D.usd > 0 ? `, $${D.usd.toFixed(2)} of it in dollars` : ""}</small></span><b>${money(D.all)}</b>`}</div></div>
    ${g.fxMissing ? `<div class="card gflag"><b>The dollar rate isn't set</b><p class="cnote">Tap Edit and add it, so the gain can be worked out in rupees.</p></div>` : ""}
    ${miss ? `<div class="card gflag"><b>${miss}</b><p class="cnote">${g.undated > 0 ? "They're left out of the gain and the tax below." : "A sale, or a purchase counted twice, may be the reason. The oldest units are taken as sold."}</p>${g.undated > 0 ? '<div class="btns"><button class="btn pri" type="button" data-gact="undated">Fix</button></div>' : ""}</div>` : ""}
    ${have > 0 ? head("If you sold today") + `<div class="card">${two(g, q).replace('class="g2"', 'class="g2 gtop"')}<div class="kv"><span>Tax</span><b>${taxTxt(q.tax)}</b></div></div>` : ""}
    ${g.old ? `<div class="card gflag"><b>Some units are from before February 2018</b><p class="cnote">Their price on 31 January 2018 can count as the cost, which lowers the tax. That isn't worked out here.</p></div>` : ""}
    <div class="btns"><button class="btn pri" type="button" data-gact="add">Add</button>${have > 0 ? '<button class="btn" type="button" data-gact="wd">If I withdraw</button>' : ""}<button class="btn" type="button" data-gact="open">Edit</button></div>
    ${head("Everything that happened")}<div class="list">${show.length ? show.join("") : `<div class="empty">Nothing yet. Tap Add for a purchase, a sale${gold ? "" : " or a dividend"}.</div>`}</div>
    ${L.length > show.length ? `<div class="btns"><button class="btn" type="button" data-gact="all">Show all ${L.length}</button></div>` : ""}
    <div class="list kgap"><div class="row ${g.kind === "us" ? "" : "tap"}" ${g.kind === "us" ? "" : 'data-gact="kind" role="button" tabindex="0"'}><div class="main"><div class="t">Taxed as: ${KIND_LBL[g.kind]}</div><div class="s">${g.kind === "us" ? "Long-term after 24 months" : h.taxKind ? "Chosen by you" : "Guessed from its name. Tap to change"}</div></div>${g.kind === "us" ? "" : '<span class="chev" aria-hidden="true"></span>'}</div></div>${g.kind === "us" ? usNoteOf(d, g) : ""}`;
}
/** Add, on a stock's page: one of four. */
function addSheet(g: HoldGains): void {
  const h = g.h, id = h.id, stk = h.type === "Stock" || h.type === "US Stocks", r = (b: string, t: string, s: string): string => `<div class="row"><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div><button class="btn sm" type="button" id="${b}" aria-label="Add: ${t}">Add</button></div>`;
  openSheet(`Add to ${h.name}`, `<div class="list">${r("aB", "A purchase", `Gives ${unitName(h)} you hold their day and price`)}${r("aS", "A sale", "Money into the bank")}${h.type === "Gold" ? "" : r("aD", "A dividend", "Counts as income")}${stk ? r("aX", "Bonus or split", "Shares you got without paying") : ""}</div><div class="btns"><button class="btn" type="button" id="aC">Cancel</button></div>`, (s) => {
    const on = (b: string, f: () => void): void => { const e = s.querySelector<HTMLElement>("#" + b); if (e) e.onclick = f; };
    on("aC", () => closeModal()); on("aB", () => buyForm({ hold: id })); on("aS", () => saleForm({}, { hold: id })); on("aD", () => addDividend(id)); on("aX", () => bonusForm({ hold: id }));
  });
}

/* ---------- If I withdraw ---------- */
const readVal = (S: GState): number => { const v = parseFloat(String(S.gVal ?? "").replace(/,/g, "")); return isFinite(v) && v > 0 ? v : 0; };
function wdResult(d: MoneyData, g: HoldGains, S: GState): string {
  const have = unitsLeft(g), v = readVal(S), ask = S.gMode === "all" ? Math.max(have, g.units) : S.gMode === "units" ? v : g.price > 0 ? (v * 100) / g.price : 0;
  if (!(ask > 0) && isNew()) return newSellResult(null);
  if (!(ask > 0)) return `<div class="card"><p class="note" style="margin:0">Type how much you'd take out to see the gain and the tax.</p></div>`;
  const q = quote(d, g, ask), short = ask > have + 0.001, F = freeUnits(d, g), fy = fyOf(d.today), Y = yearGains(d), nx = q.lines.filter((x) => !x.long && x.from && x.gain > 0).map((x) => x.from).sort().pop();
  const stN = g.kind === "equity" ? "20% and 4% cess" : `Your slab, ${Math.round(slabOf(d) * 100)}%, and 4% cess`;
  const freeV = Math.floor((F * g.price) / 100 + 0.001) * 100, tips: string[] = [];
  if (q.tax > 50 && F > 0.0001 && freeV >= 10000) tips.push(`Take out up to <b>${money(freeV)}</b> (${qty(Math.floor(F * 1000) / 1000)} ${unitName(g.h, F)}) now and pay no tax.`);
  if (q.tax > 50 && nx) tips.push(`Wait until <b>${fmtD(d, nx)}</b> and all of these ${unitName(g.h)} are long-term, taxed at 12.5%${g.kind === "equity" ? " above the free amount" : ""}.`);
  if (q.tax > 50 && g.kind === "equity" && q.lt > Y.freeLeft + 50) tips.push(`A new ₹1.25 lakh free starts on <b>1 April ${fy + 1}</b>. Selling part then uses it.`);
  if (q.tax >= 1000000) tips.push("If ₹10,000 or more of the year's tax is left after TDS, the rest is due as advance tax by 15 March.");
  const loss = q.lt + q.st < -50;
  if (isNew()) { const none = q.tax <= 50 && !loss; return newSellResult({ few: short ? `Only ${qty(have)} ${unitName(g.h, have)} have a purchase date` : "", out: q.value, keep: q.keep, tax: q.tax, loss, lt: q.lt, st: q.st, ltTax: q.ltTax, stTax: q.stTax, ltNote: g.kind === "debt" ? "Older units only" : `Held over ${span(g.kind)}`, stNote: `Taxed at ${stN[0]!.toLowerCase()}${stN.slice(1)}`, tips,
    free: !none || tips.length ? "" : g.kind === "equity" && q.lt > 50 ? `It uses ${money(Math.min(q.lt, Y.freeLeft))} of the ${money(Y.freeLeft)} tax-free gain left this year` : "There's no taxable gain here", unit: unitName(g.h).replace(/^./, (c) => c.toUpperCase()), lines: q.lines.slice(0, 40).map((x) => ({ d: x.d, says: `${qty(x.q)}${x.of - x.q > 0.0001 ? ` of ${qty(x.of)}` : ""} ${unitName(g.h, x.q)}, bought at ${per(g, x.p, x.u)}`, gain: x.gain, long: x.long })), more: Math.max(0, q.lines.length - 40), note: g.kind === "us" ? usNoteOf(d, g).replace(/<[^>]*>/g, "") : "" }); }
  return `${short ? `<div class="card gflag"><b>Only ${qty(have)} ${unitName(g.h, have)} have a purchase date</b><p class="cnote">The rest is left out here${g.undated > 0 ? "" : ": it's more than you hold"}.</p></div>` : ""}
    <div class="card">${two(g, q).replace('class="g2"', 'class="g2 gtop"')}<div class="kv">
      <span>You take out</span><b>${signed(q.value)}</b><span>Tax on LTCG</span><b>${taxTxt(q.ltTax)}</b><span>Tax on STCG<small>${stN}</small></span><b>${taxTxt(q.stTax)}</b><span class="tot">You keep<small>Before any exit load or charges</small></span><b class="tot">${signed(q.keep)}</b></div>
      ${loss ? `<p class="cnote">This is a loss. It lowers the tax on other gains this year, and what's left can be carried forward if you file on time.</p>` : ""}</div>
    ${tips.length ? `<div class="card gtips"><b>Ways to pay less</b>${tips.map((t) => `<p>${t}</p>`).join("")}</div>` : q.tax <= 50 && !loss ? `<div class="card gtips"><b>No tax on this</b><p>${g.kind === "equity" && q.lt > 50 ? `It uses ${signed(Math.min(q.lt, Y.freeLeft))} of the ${signed(Y.freeLeft)} tax-free gain left this year.` : "There's no taxable gain here."}</p></div>` : ""}
    ${head(`${unitName(g.h).replace(/^./, (c) => c.toUpperCase())} sold, oldest first`)}<div class="list">${q.lines.slice(0, 40).map((x) => `<div class="row"><div class="main"><div class="t">${day(x.d)}</div><div class="s">${qty(x.q)}${x.of - x.q > 0.0001 ? ` of ${qty(x.of)}` : ""} ${unitName(g.h, x.q)}, bought at ${per(g, x.p, x.u)}</div></div><div class="ccamt"><div class="amt">${signed(x.gain)}</div><span class="pill ${x.long ? "good" : "warn"}">${x.long ? "LTCG" : "STCG"}</span></div></div>`).join("")}${q.lines.length > 40 ? `<div class="empty">…and ${q.lines.length - 40} more purchases</div>` : ""}</div>${g.kind === "us" ? usNoteOf(d, g) : ""}
    <div class="btns"><button class="btn" type="button" data-gact="sold">I sold this: add the sale</button></div>`;
}
function wdHtml(d: MoneyData, g: HoldGains, S: GState): string {
  const m = S.gMode ?? (S.gMode = "amount");
  if (isNew()) return newSell({ name: String(g.h.name ?? ""), value: g.value, says: `${qty(g.units)} ${unitName(g.h, g.units)} at ${per(g, g.price)}`, mode: m, unit: g.h.type === "Gold" ? "Grams" : g.h.type === "Mutual Fund" ? "Units" : "Shares", typed: String(S.gVal ?? "") }, wdResult(d, g, S));
  return `<div class="card"><b>${esc(g.h.name)}</b><div class="s">${qty(g.units)} ${unitName(g.h, g.units)} at ${per(g, g.price)} · value ${signed(g.value)}</div>
    <div class="seg" role="group" aria-label="How much" style="margin-top:12px">${([["amount", "Amount"], ["units", g.h.type === "Gold" ? "Grams" : g.h.type === "Mutual Fund" ? "Units" : "Shares"], ["all", "All of it"]] as const).map(([k, l]) => `<button type="button" data-gmode="${k}" aria-pressed="${m === k}">${l}</button>`).join("")}</div>
    ${m === "all" ? "" : `<div class="f" style="margin-top:12px"><label for="gwIn">${m === "units" ? "How many" : "Withdraw (₹)"}</label><input id="gwIn" type="text" inputmode="decimal" autocomplete="off" value="${esc(S.gVal ?? "")}" placeholder="0"></div>`}</div><div id="gwRes" aria-live="polite">${wdResult(d, g, S)}</div>`;
}

/* ---------- where the dates come from ---------- */
function datesHtml(d: MoneyData): string {
  const H = holds(d).map((h) => holdGains(d, h)).filter((g) => g.units > 0), T = d.live<{ id: string; broker?: string; hold?: string; date?: string }>("trades"), kite = T.filter((t) => !t.hold), hand = T.filter((t) => t.hold);
  const last = kite.reduce((m, t) => (String(t.date) > m ? String(t.date) : m), "");
  if (isNew()) return newDates({ kite: kite.length ? `${kite.length} trades, up to ${fmtD(d, last)}` : "Indian stocks, nothing loaded yet", hand: hand.length, file: '<label class="o-ob sm" for="gtFile" tabindex="0" role="button">Load</label><input type="file" id="gtFile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" multiple hidden>',
    rows: H.sort((a, b) => b.value - a.value).map((g) => ({ id: g.h.id, name: String(g.h.name ?? ""), dated: `${qty(g.units - g.undated)} of ${qty(g.units)} ${unitName(g.h, g.units)} have one`, left: g.undated > 0 ? qty(g.undated) : "" })) });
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
  const D = allDivs(d), U = usDivs(d); if (!D.length && !U.length) return `<div class="list"><div class="empty">Dividends you add as income in the Dividends category show here.</div></div>`;
  const A = D.filter((x) => x.auto), N = D.filter((x) => !x.hid), M = D.filter((x) => x.hid && !x.auto), L = (t: string, a: Div[], n2: string): string => (a.length ? head(t) + `<div class="list">${a.map((x) => divRow(d, x, true)).join("")}</div><p class="note">${n2}</p>` : "");
  return L("Linked by itself", A, "The note names exactly one of your stocks or funds. Undo any that are wrong.") + L("Not linked", N, "Tap one to choose its stock.") + L("Linked by you", M, "Tap one to change it.")
    + (U.length ? head("US dividends, in dollars") + `<div class="list">${U.map((x) => usRow(d, x, true)).join("")}</div>` : "");
}
const ol = (...a: string[]): string => `<ol class="gol">${a.map((x) => `<li>${x}</li>`).join("")}</ol>`;
const guideHtml = (): string => `<div class="card"><b>Mutual funds: CAMS and KFintech</b><p class="cnote">One PDF for all your funds, sent by email</p>${ol("Open camsonline.com, then <b>Statements</b>", "Choose <b>CAS, CAMS + KFintech</b>", "Pick <b>Detailed</b>, from 1 January 1990 to today", "Include folios with a zero balance", "Set a password for the PDF")}</div>
  <div class="card"><b>Indian stocks: Kite</b><p class="cnote">An Excel file, at most 365 days in each. You can import this one now</p>${ol("Open console.zerodha.com", "<b>Reports</b>, then <b>Tradebook</b>", "Pick Equity and one year", "Download <b>XLSX</b>, and repeat for each year")}</div>
  <div class="card"><b>US stocks: INDmoney</b>${ol("Open the <b>US Stocks</b> tab, then <b>Manage</b>", "<b>US Stocks Reports</b>, then <b>US Trades Report</b>", "Choose <b>Since inception</b>. It comes to your email")}</div>
  <div class="card"><b>US stocks: Vested</b><p class="cnote">On the website</p>${ol("<b>Profile</b>, then <b>Transactions</b>", "Download, as Excel")}</div>
  <p class="note">These steps can change when a site is updated. The dates and units in the statement are what you need for "Add a purchase".</p>`;

const GUIDE = [{ t: "Mutual funds: CAMS and KFintech", s: "One PDF for all your funds, sent by email", steps: ["Open camsonline.com, then <b>Statements</b>", "Choose <b>CAS, CAMS + KFintech</b>", "Pick <b>Detailed</b>, from 1 January 1990 to today", "Include folios with a zero balance", "Set a password for the PDF"] },
  { t: "Indian stocks: Kite", s: "An Excel file, at most 365 days in each. You can load this one now", steps: ["Open console.zerodha.com", "<b>Reports</b>, then <b>Tradebook</b>", "Pick Equity and one year", "Download <b>XLSX</b>, and repeat for each year"] },
  { t: "US stocks: INDmoney", s: "", steps: ["Open the <b>US Stocks</b> tab, then <b>Manage</b>", "<b>US Stocks Reports</b>, then <b>US Trades Report</b>", "Choose <b>Since inception</b>. It comes to your email"] }, { t: "US stocks: Vested", s: "On the website", steps: ["<b>Profile</b>, then <b>Transactions</b>", "Download, as Excel"] }];
export const gainsPage: Page = {
  html(d, h) {
    const S = h.state() as unknown as GState;
    if (S.view === "gainhold" || S.view === "gainwd") {
      const g = curHold(d, S);
      if (g && isNew() && S.view === "gainhold") return newStock(d, g, happened(d, g), g.kind === "us" ? usNoteOf(d, g) : "");
      if (g && isNew()) return wdHtml(d, g, S);
      if (g) return `<div class="gpage">${S.view === "gainwd" ? wdHtml(d, g, S) : holdHtml(d, g, S)}</div>`;
      S.view = "gains";
    }
    if (isNew() && S.view === "gains") return newStocks(d, S);
    if (isNew() && S.view === "gaindivs") return newDivs(d, (S as { dvFy?: number }).dvFy, `<div class="gpage">${divsHtml(d)}</div>`);
    if (isNew() && S.view === "gaindates") return datesHtml(d);
    if (isNew() && S.view === "gainguide") return newGuide(GUIDE);
    return `<div class="gpage">${S.view === "gaindates" ? datesHtml(d) : S.view === "gaindivs" ? divsHtml(d) : S.view === "gainguide" ? guideHtml() : listHtml(d)}</div>`;
  },
  act(el, h, redraw) {
    if (el.dataset.dvfy) { (h.state() as { dvFy?: number }).dvFy = +el.dataset.dvfy; redraw(); return; }
    const S = h.state() as unknown as GState, x = el.dataset, d = h.data(), hold = S.view === "gainhold" || S.view === "gainwd" ? S.gHold : undefined;
    if (x.gundo !== undefined) { linkDiv(x.gundo, ""); h.toast("Not linked any more"); return; }
    if (x.gdiv !== undefined) { divSheet(x.gdiv); return; }
    if (x.gudiv !== undefined) { usDivForm(x.gudiv); return; }
    if (x.gsf !== undefined) { S.gsType = x.gsf; redraw(); return; }
    if (x.ghold !== undefined) { openStock(h, x.ghold); return; }
    if (x.ghand !== undefined) { const t = d.byId("trades", x.ghand); if (t) openHand({ ...t }); return; }
    if (x.klp) { (h.state() as unknown as { kPath?: string }).kPath = x.klp; h.go("kitepath"); return; }
    if (x.gkd !== undefined) { divOpen(x.gkd); return; }
    if (x.gmode !== undefined) { if (x.gmode !== S.gMode) { S.gVal = ""; S.gMode = x.gmode as GState["gMode"]; } redraw(); return; }
    switch (x.gact) {
      case "wd": h.go("gainwd"); return;
      case "buy": buyForm(hold ? { hold } : {}); return;
      case "sale": saleForm({}, { hold }); return;
      case "add": { const g = curHold(d, S); if (g) addSheet(g); return; }
      case "undated": { const h0 = hold ? d.byId<GHold>("holdings", hold) : undefined; if (h0) undatedFix(h0.type === "Mutual Fund" ? "unit" : h0.type === "Gold" ? "gram" : "share", h0.id); return; }
      case "sold": { const g = curHold(d, S); if (!g) return; const have = unitsLeft(g), v = readVal(S), q = Math.min(have, S.gMode === "all" ? have : S.gMode === "units" ? v : (v * 100) / g.price); saleForm({}, { hold, units: Math.round(q * 1e4) / 1e4 }); return; }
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
  change(t, h, redraw) { if (t.id === "gsBrk" || t.id === "gsSort") { const S = h.state() as unknown as GState; if (t.id === "gsBrk") S.gsBrk = t.value; else S.gsSort = t.value; redraw(); return; } if (t.id === "gtFile") { const f = [...(t.files ?? [])]; t.value = ""; void importTradebooks(f); } },
};
