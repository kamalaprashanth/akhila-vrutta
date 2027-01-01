/** Investments as one place to start (approved mockup 72, 29 Dec 2026): what needs a look, and where the money is kept. The holdings, charts and tax line are in accounts.ts. */
import { isNew } from "../../../core/look.ts";
import { tile } from "../../../orbit/parts.ts";
import { divsTotal } from "../calc/stocks.ts";
import { usCheck, usRec, usSite, usWork } from "../calc/us.ts";
import { long } from "../ui/npsset.ts";
import { esc } from "../../../core/dom.ts";
import type { MoneyData, Rec } from "../calc/data.ts";
import { holdingSum, type Holding } from "../calc/invest.ts";
import { links } from "../calc/kitelink.ts";
import { kiteRec, unitsOff, walletCheck } from "../calc/kite.ts";
import { divMissing } from "../calc/kitediv.ts";
import { divFix } from "../ui/kitediv.ts";
import { closeModal, openSheet } from "../ui/kit.ts";
import { kitePast, note, on, TICK } from "../ui/kitefiles.ts";
import { ownApp } from "../ui/npsset.ts";
import { undated, undatedFix, undatedTitle, type Unit } from "../ui/undated.ts";
import { onKite } from "./kite.ts";
import { money } from "./txlist.ts";

const CHEV = '<span class="chev" style="transform:rotate(-90deg)" aria-hidden="true"></span>';
const head = (t: string): string => `<div class="sh"><h3 aria-level="2">${t}</h3></div>`;
/** The new design's rows have a picture, like every other list there (1 Jan 2027). */
const pic = (attrs: string): string => (!isNew() ? "" : /ivf/.test(attrs) ? tile("warn", "amber") : /kite/.test(attrs) ? tile("line", "blue") : /vested|indus/.test(attrs) ? tile("globe", "aqua") : /data-hold/.test(attrs) ? tile("bank", "blue") : tile("bars", "pink"));
const tap = (t: string, s: string, attrs: string, right: string): string => `<div class="row tap" ${attrs} role="button" tabindex="0">${pic(attrs)}<div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${right}</div>`;
const fix = '<span class="pill warn">Fix</span>', n = (c: number, w: string): string => `${c} ${w}${c === 1 ? "" : "s"}`;

export function lookHtml(d: MoneyData): string {
  const D = divMissing(d), rows = undated(d).map((x) => tap(undatedTitle(x), `${n(x.H.length, x.u === "unit" ? "fund" : x.u === "gram" ? "holding" : "stock")}. ${x.H.length === 1 ? "Its" : "Their"} tax can't be worked out`, `data-ivf="${x.u}"`, fix));
  if (D.length) rows.push(tap(D.length === 1 ? "1 dividend isn't in your entries" : `${D.length} dividends aren't in your entries`, `${money(divsTotal(D))} from Kite's file`, 'data-ivf="div"', fix));
  return rows.length ? head("Need a look") + `<div class="list">${rows.join("")}</div>` : "";
}

/** The other brokers: files only, and their files can't be read yet. */
const SITES = {
  ind: { name: "INDmoney", re: /ind\s*money|indstocks|indwealth/i, steps: ["Tap your profile picture, <b>Tax and Other Reports</b>, <b>Download Report</b>, then <b>Other Reports</b>", "Pick <b>INDstocks</b>, then <b>Mutual Funds</b>, and get the transactions report of each"] },
} as const;
export function whereHtml(d: MoneyData): string {
  const H = d.live<Holding & { platform?: string }>("holdings").filter((h) => holdingSum(d, h).units > 1e-6 || h.type === "EPF" || h.type === "NPS"), out: string[] = [], K = kiteRec(d), kh = onKite(d).filter((h) => holdingSum(d, h).units > 1e-6);
  const trades = d.live<Rec & { broker?: string }>("trades").filter((t) => t.broker === "Kite").length, what = (L: Holding[]): string => { const f = L.filter((h) => h.type === "Mutual Fund").length, s = L.length - f; return [s ? n(s, "stock") : "", f ? n(f, "fund") : ""].filter(Boolean).join(" and "); };
  if (K) {
    const w = walletCheck(d, K), asks = Object.keys(K.ask ?? {}).length, off = unitsOff(d, K).length, up = kitePast(d, K), lk = links(d).ask, bad = asks ? `${n(asks, "payment")} to answer` : w?.diff ? `Wallet differs by ${money(Math.abs(w.diff))}` : off ? `${n(off, "stock")} with other units in Kite` : lk ? `${n(lk, "link")} to answer` : "";
    out.push(tap("Kite", `${what(kh) || "No stocks now"}. ${bad || (up ? `Up to ${up}` : "No file yet")}`, 'data-go="kite"', bad ? '<span class="pill warn">Look</span>' : up ? TICK : CHEV));
  } else if (ownApp() && kh.length) out.push(tap("Kite", `${what(kh)}. No file yet`, 'data-go="kite"', CHEV));
  // someone without the Kite pages still has the Tradebook import
  if (!K && (trades || H.some((h) => h.type === "Stock"))) out.push(`<div class="row"><div class="main"><div class="t">Kite Tradebook</div><div class="s">${trades ? `${n(trades, "trade")}, also in Transactions under Trades` : "Gives your Indian stocks their buy dates"}</div></div><label class="btn sm" for="trFile" tabindex="0" role="button">Load</label><input type="file" id="trFile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" multiple hidden></div>`);
  for (const [key, page] of [["ves", "vested"], ["ind", "indus"]] as const) {
    const s = usSite(key), L = H.filter((h) => h.type === "US Stocks" && s.re.test(String(h.platform ?? ""))), r = usRec(d, key), bad = r ? usCheck(r).length : 0, W = usWork(d, key);
    if (L.length || r) out.push(tap(key === "ind" ? "INDmoney US stocks" : s.name, `${what(L) || "No stocks now"}. ${bad ? "A statement is missing" : W ? `Up to ${long(W.to)}` : "No statement yet"}`, `data-go="${page}"`, bad ? '<span class="pill warn">Look</span>' : r ? TICK : '<span class="pill">Load</span>'));
  }
  for (const [k, s] of Object.entries(SITES)) { const L = H.filter((h) => h.type !== "US Stocks" && s.re.test(String(h.platform ?? ""))); if (L.length) out.push(tap(s.name, `${what(L)}. No file yet`, `data-ivs="${k}"`, '<span class="pill">Get file</span>')); }
  for (const [ty, from] of [["NPS", "Protean"], ["EPF", "EPFO"]] as const) for (const h of H.filter((x) => x.type === ty)) out.push(tap(h.name && h.name !== ty ? `${ty}: ${esc(h.name)}` : ty, `From ${from}`, `data-hold="${esc(h.id)}"`, CHEV));
  return out.length ? head("Where they are") + `<div class="list">${out.join("")}</div>` : "";
}
export function siteSheet(k: string): void {
  const s = SITES[k as keyof typeof SITES]; if (!s) return;
  openSheet(`Your ${s.name} report`, `<ol class="gol">${s.steps.map((x) => `<li>${x}</li>`).join("")}</ol>${note("The app can't read this file yet", "Keep it for now. Until then your stocks and values work as before, and you can add a purchase by hand.")}<div class="btns"><button class="btn pri" type="button" id="hK">OK</button></div>`, (x) => on(x, "hK", () => closeModal()));
}
/** The taps on those rows. */
export function hubAct(x: DOMStringMap): boolean {
  if (x.ivf !== undefined) { if (x.ivf === "div") divFix(); else undatedFix(x.ivf as Unit); return true; }
  if (x.ivs !== undefined) { siteSheet(x.ivs); return true; }
  return false;
}
