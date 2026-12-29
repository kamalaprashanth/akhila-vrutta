/** Kite: his stocks there and the wallet (approved mockup 55), every month's money from the bank to Kite to the stocks (60), and older trades from files (62). 29 Dec 2026. */
import { esc } from "../../../core/dom.ts";
import { isNative } from "../../../core/native.ts";
import type { MoneyData, Rec } from "../calc/data.ts";
import { divRows } from "../calc/kitediv.ts";
import { holdGains, type GHold } from "../calc/gains.ts";
import { fyOf, holdingSum } from "../calc/invest.ts";
import { differs, kiteRec, MATCH_FROM, txOf, unitsOff, walletCheck, type KEv, type KiteRec } from "../calc/kite.ts";
import { kiteAdd, kiteAsk, kiteEdit, kiteFix, kiteGet, kiteProblem, kiteSettings, kiteState, kiteWhy, kq, loadFiles, openConsole, said, TICK } from "../ui/kitemail.ts";
import { kiteNow } from "../ui/kitekey.ts";
import { canMail, long } from "../ui/npsmail.ts";
import { E } from "../ui/env.ts";
import { toast } from "../ui/kit.ts";
import { txnForm } from "../ui/txform.ts";
import { rs0, shortR } from "./accounts.ts";
import type { Page } from "./pages.ts";
import { money } from "./txlist.ts";

interface S1 { view: string; kMon?: string | null; kUp?: boolean }
const CHEV = '<span class="chev" style="transform:rotate(-90deg)" aria-hidden="true"></span>';
const FULL = "January February March April May June July August September October November December".split(" "), MON = FULL.map((m) => m.slice(0, 3));
const mName = (ym: string): string => `${FULL[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`, fyLbl = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const go = (t: string, s: string, attrs: string, right = CHEV): string => `<div class="row tap" ${attrs} role="button" tabindex="0"><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${right}</div>`;
export const onKite = (d: MoneyData): GHold[] => d.live<GHold>("holdings").filter((h) => /kite|zerodha/i.test(String(h.platform ?? "")) && ["Stock", "Gold", "Mutual Fund"].includes(String(h.type)));
/** Accounts, Investments: the way in. Shown to someone who has Kite shares, or has set it up. */
export function kiteLine(d: MoneyData): string {
  const K = kiteRec(d); if (!K && !(canMail() && onKite(d).length)) return ""; const w = K && walletCheck(d, K);
  return `<div class="list" style="margin-bottom:12px">${go("Kite", w ? `Wallet ${money(w.now)}. ${w.diff ? "Differs from Kite" : "In sync with Kite"}` : "Your stocks there, and the wallet", 'data-go="kite"')}</div>`;
}
export const fileBox = (id: string, label: string, cls = "btn sm"): string => `<label class="${cls}" for="${id}" tabindex="0" role="button">${label}</label><input type="file" id="${id}" class="kfile" accept=".xlsx,.csv,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" multiple hidden>`;

const dvLine = (d: MoneyData): string => { const R = divRows(d), y = R.filter((r) => fyOf(r.x.d) === fyOf(d.today)), m = R.filter((r) => r.state === "missing").length; return R.length ? `${money(y.reduce((a, r) => a + r.x.amt, 0))} this year${m ? `. ${m} not in your entries` : ""}` : "Matched with your bank, from Console's file"; };
export function kiteHtml(d: MoneyData): string {
  const K = kiteRec(d), H = onKite(d).map((h) => [h, holdingSum(d, h)] as const).filter(([, x]) => x.units > 1e-6).sort((a, b) => b[1].value - a[1].value), v = H.reduce((a, [, x]) => a + x.value, 0), inv = H.reduce((a, [, x]) => a + x.inv, 0), mail = canMail(), M = mail ? kiteState() : null, w = K ? walletCheck(d, K) : null;
  const E1 = K ? Object.values(K.ev) : [], last = E1.reduce((m, e) => (e.d > m ? e.d : m), ""), up = w && w.d > last ? w.d : last, today = M?.at && new Date(M.at).toDateString() === new Date().toDateString();
  const asks = Object.keys(K?.ask ?? {}).length, off = K ? unitsOff(d, K) : [], bad = M?.trouble ? `<div class="banner epget1" role="status"><b>${esc(kiteWhy(M.trouble))}</b><button class="btn sm" type="button" data-kt="why">See</button></div>` : "";
  const look = [asks ? go(`${asks} ${asks === 1 ? "payment needs" : "payments need"} your answer`, "Kite and your entry aren't equal", 'data-kt="ask"') : "", w?.diff ? go(`The wallet differs by ${money(Math.abs(w.diff))}`, `In Kite ${money(w.kite)}, here ${money(w.app)} on ${long(w.d)}`, 'data-kt="fix"') : "", ...off.map((o) => `<div class="row"><div class="main"><div class="t">${esc(o.name)}: ${kq(o.kite)} in Kite</div><div class="s">Here it's ${kq(o.app)}. A bonus, a split or a missing entry can be why.</div></div></div>`)].join("");
  return `<div class="hero epfh"><div class="lbl">Stocks in Kite</div><div class="big">${rs0(v)}</div><div class="epfsub">${up ? `Up to ${long(up)}` : "As in your entries"}${M?.pan && M.at ? `. Email checked ${today ? "today" : `on ${long(new Date(M.at + 198e5).toISOString().slice(0, 10))}`}` : ""}</div><div class="hrow epfsplit"><div><div class="k">Invested</div><div class="hv">${shortR(inv)}</div></div><div><div class="k">Gain</div><div class="hv">${v - inv < 0 ? "−" : "+"}${shortR(Math.abs(v - inv))}${inv > 0 ? ` (${((v - inv) / inv * 100).toFixed(1)}%)` : ""}</div></div></div></div>
    ${bad}${mail ? `<button class="btn pri epget" type="button" data-kt="get"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>Get from Kite</button><button class="btn epget kgap" type="button" data-kt="now">Today's prices now</button>` : ""}
    <div class="btns epfacts">${fileBox("kF1", "Load file")}<button class="btn sm" type="button" data-kt="add">Add</button><button class="btn sm" type="button" data-kt="set">Settings</button></div>
    ${look ? `<h2>Need a look</h2><div class="list">${look}</div>` : ""}
    <h2>Kite wallet</h2><div class="list">${w ? `<div class="row"><div class="main"><div class="t">${money(w.now)}</div><div class="s">${w.diff ? "Differs from Kite" : "Matches Kite"}, ${long(w.d)}</div></div>${w.diff ? "" : TICK}</div>` : `<div class="row"><div class="main"><div class="t">Not known yet</div><div class="s">${mail ? "Shows after Get from Kite" : "Shows after the first file"}</div></div></div>`}${K?.ord ? `<div class="row"><div class="main"><div class="t">Ordered on ${long(K.ord.d)}</div><div class="s">${K.ord.L.map((o) => `${o.side === "sell" ? "Sell" : "Buy"} ${kq(o.q)} ${esc(o.sym)}`).join(", ")}. The price comes that night</div></div></div>` : ""}${go("Every month's money", "Bank to Kite, Kite to stocks", 'data-go="kitemoney"')}${go("Dividends", dvLine(d), 'data-go="kitediv"')}${go("Older trades", "For profit and tax, from Console's files", 'data-go="kiteold"')}</div>
    <h2>Stocks</h2><div class="list">${H.map(([h, x]) => `<div class="row tap" data-hold="${esc(h.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(h.name)}</div><div class="s">${kq(x.units)} × ${money(x.units ? x.value / x.units : 0)}</div></div><div class="amt">${rs0(x.value)}</div></div>`).join("") || '<div class="empty">No shares marked as held in Kite yet.</div>'}</div>`;
}
/** How a step stands beside his entries. */
function step(d: MoneyData, K: KiteRec, key: string, e: KEv): { html: string; look: boolean } {
  const t = txOf(d, e), w = t ? differs(e, t) : "", [a, b] = said(d, e), asked = !!K.ask?.[key], day = `<span class="epd"><b>${+e.d.slice(8, 10)}</b>${MON[+e.d.slice(5, 7) - 1]}</span>`;
  const s = t ? (w ? `Different from Kite: ${w}` : e.own ? "Your entry matches" : "Added from Kite") : asked ? "Needs your answer" : "Not in your entries";
  return { look: !!w || asked, html: `<div class="row npy ${t ? "tap" : ""}" ${t ? `data-kev="${esc(key)}" role="button" tabindex="0"` : ""}>${day}<div class="main"><div class="t">${a}</div><div class="s">${b}</div><div class="s">${s}</div></div>${t ? (w ? '<span class="chip w">Look</span>' : TICK) : asked ? '<button class="btn sm" type="button" data-kt="ask">Answer</button>' : `<button class="btn sm" type="button" data-kadd="${esc(key)}">Add</button>`}</div>` };
}
export function kiteMoneyHtml(d: MoneyData, S: S1): string {
  const K = kiteRec(d), w = K && walletCheck(d, K), L = K ? Object.entries(K.ev).filter(([, e]) => e.d >= MATCH_FROM).sort((a, b) => b[1].d.localeCompare(a[1].d) || "chg out sell buy in".indexOf(a[1].k) - "chg out sell buy in".indexOf(b[1].k)) : [];
  if (!K || !L.length) return `<div class="card"><p class="cnote" style="margin:0">The money shows here after Get from Kite, or after you load Console's files.</p></div>`;
  const by = new Map<string, [string, KEv][]>(); for (const x of L) { const m = x[1].d.slice(0, 7); by.set(m, [...(by.get(m) ?? []), x]); } const [top, ...rest] = [...by.entries()], old = L.some(([, e]) => e.d < K.start);
  const month = ([ym, X]: [string, [string, KEv][]]): string => { const R = X.map(([k, e]) => step(d, K, k, e)), n = R.filter((r) => r.look).length, miss = X.filter(([, e]) => !txOf(d, e)).length, on = S.kMon === ym; return go(mName(ym), `${X.length} ${X.length === 1 ? "step" : "steps"}${n ? `, ${n} need a look` : miss ? `, ${miss} not in your entries` : ", all match"}`, `data-kmon="${ym}" aria-expanded="${on}"`, `<span class="chev" ${on ? "" : 'style="transform:rotate(-90deg)"'} aria-hidden="true"></span>`) + (on ? R.map((r) => r.html).join("") : ""); };
  return `<div class="hero epfh"><div class="lbl">In the wallet now</div><div class="big">${w ? money(w.now) : "Not known yet"}</div>${w ? `<div class="epfsub">${w.diff ? `${money(Math.abs(w.diff))} ${w.diff > 0 ? "less" : "more"} than Kite had` : "Matches Kite"}, ${long(w.d)}</div>` : ""}</div>
    <h2>${mName(top![0])}</h2><div class="list">${top![1].map(([k, e]) => step(d, K, k, e).html).join("")}</div>
    ${rest.length ? `<h2>Earlier</h2><div class="list">${rest.map(month).join("")}</div>` : ""}
    <div class="card"><b>Matching starts from 1 April 2026</b><p class="cnote">${old ? `Steps before ${long(K.start)}, the wallet's first day here, are never added by themselves, because your balances already include them. ` : ""}Trades before April are kept for profit and tax only.</p></div>`;
}
export function kiteOldHtml(d: MoneyData): string {
  const T = d.live<Rec & { broker?: string; date?: string; note?: boolean }>("trades").filter((t) => t.broker === "Kite"), by = new Map<number, number>(); for (const t of T) if (t.date && !t.note) by.set(fyOf(t.date), (by.get(fyOf(t.date)) ?? 0) + 1);
  const now = fyOf(d.today), first = Math.min(now - 2, ...by.keys()), Y = Array.from({ length: now - first + 1 }, (_, i) => now - i), K = kiteRec(d), led = K ? Object.keys(K.led).sort() : [];
  const miss = onKite(d).map((h) => holdGains(d, h)).filter((g) => g.units > 1e-6 && g.undated > 1e-6);
  return `<div class="card"><p class="cnote" style="margin:0">Profit and tax need the day and price of every share you still hold. Zerodha gives one file for each year, from your first trade.</p></div>
    <h2>Tradebook</h2><div class="list">${Y.map((y) => `<div class="row"><div class="main"><div class="t">${fyLbl(y)}</div><div class="s">${by.get(y) ? `${by.get(y)} ${by.get(y) === 1 ? "trade" : "trades"}` : "Not loaded"}</div></div>${by.get(y) ? TICK : fileBox(`kFy${y}`, "Load")}</div>`).join("")}</div>
    <h2>Funds statement</h2><div class="list"><div class="row"><div class="main"><div class="t">From 1 April 2026</div><div class="s">${led.length ? `Kite's balance is known from ${long(led[0]!)} to ${long(led[led.length - 1]!)}` : "Not loaded. It shows the money of the months before the emails"}</div></div>${fileBox("kFl", "Load")}</div></div>
    <button class="btn pri epget" type="button" data-kt="console">Open Zerodha Console</button>
    <div class="card kgap"><b>You sign in and tap Download</b><p class="cnote">${isNative() ? "Console opens in a window here. The app doesn't fill anything in or press anything. It only takes the file you download." : "Console opens in a new tab. Download the files there, then load them here."} The Tradebook is under Reports, the statement under Funds.</p></div>
    ${miss.length ? `<h2>Still to match</h2><div class="list">${miss.map((g) => `<div class="row"><div class="main"><div class="t">${esc(g.h.name)}</div><div class="s">${kq(g.units)} held, ${kq(+(g.units - g.undated).toFixed(4))} with a buy date</div></div><button class="btn sm" type="button" data-kfix="${esc(g.h.id)}">Fix</button></div>`).join("")}</div>
    <div class="card"><b>Bonus shares and splits</b><p class="cnote">They add shares without a purchase, so they aren't in a Tradebook. Add them by hand under Fix.</p></div>` : ""}`;
}
export const kitePage: Page = {
  html(d, h) { const v = (h.state() as unknown as S1).view; return v === "kitemoney" ? kiteMoneyHtml(d, h.state() as unknown as S1) : v === "kiteold" ? kiteOldHtml(d) : kiteHtml(d); },
  act(el, h, redraw) {
    const x = el.dataset;
    if (x.kt) { if (x.kt === "get") void kiteGet(); else if (x.kt === "now") void kiteNow(); else if (x.kt === "set") void kiteSettings(); else if (x.kt === "ask") kiteAsk(); else if (x.kt === "fix") kiteFix(); else if (x.kt === "console") void openConsole(); else if (x.kt === "add") txnForm({}, { type: "investment", accountId: kiteRec(h.data())?.wallet } as never); else if (x.kt === "why") kiteProblem(kiteState()?.trouble || "app"); return; }
    if (x.kev) { kiteEdit(x.kev); return; } if (x.kadd) { kiteAdd(x.kadd); return; }
    if (x.kmon) { const S = h.state() as unknown as S1; S.kMon = S.kMon === x.kmon ? null : x.kmon; redraw(); return; }
    if (x.kfix) { const S = h.state() as unknown as Record<string, unknown>; S.gHold = x.kfix; h.go("gainhold"); return; }
    return false;
  },
  change(el) { if (!el.classList.contains("kfile")) return false; const f = [...(el.files ?? [])]; el.value = ""; if (f.length) void loadFiles(f); else toast("No file was chosen."); },
};
