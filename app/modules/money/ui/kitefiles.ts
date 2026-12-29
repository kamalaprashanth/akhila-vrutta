/**
 * Kite's shares and wallet from Zerodha's Console (29 Dec 2026; mockups 55 and 58 to 63): he downloads the Tradebook, the Funds statement or
 * the dividends there, in a window of the app or in a browser, and the app matches them with his entries and adds what's new, with Edit and
 * Undo. Today's trades can come from his own key (kitekey.ts). It read Zerodha's emails for a day; the owner asked for that to go.
 * Reading and matching are calc/kite.ts.
 */
import { esc } from "../../../core/dom.ts";
import { ctx } from "../../../core/app.ts";
import { IDB } from "../../../core/idb.ts";
import { expectAway, isNative, nativeCall } from "../../../core/native.ts";
import type { MoneyData, Paise, Rec } from "../calc/data.ts";
import type { GHold } from "../calc/gains.ts";
import { csvRows, differs, entryOf, firstDay, guess, holdsOf, kiteRec, noPapers, readFunds, readLedger, readShares, readTradebook, saleOf, take, txOf, walletCheck, type KEv, type KiteRec, type KTxn, type Live, type Papers, type Taken } from "../calc/kite.ts";
import { money } from "../views/txlist.ts";
import { E, uid } from "./env.ts";
import { closeModal, openSheet, toast } from "./kit.ts";
import { long } from "./npsset.ts";
import { keyMount, keyRow } from "./kitekey.ts";
import { pdfRows } from "./pdf.ts";
import { readDivs, type KDiv } from "../calc/kitediv.ts";
import { takeDivFile } from "./kitediv.ts";
import { xlsxSheets } from "./trades.ts";

/* ---------- what the last file or look brought ---------- */
interface News { days: string[]; added: string[]; matched: number; made: { c: string; id: string }[]; before: { c: string; r: Rec }[]; opening: { was: Paise; now: Paise } | null; from: Paise | null; to: Paise | null; file: boolean; trades: number; live?: { at: string; live: Paise } }
let news: News | null = null;
/** What the email reading had kept on this phone (the PAN and the NPS statement's password, sealed) is deleted. */
export function forgetMail(): void { const u = ctx.session?.uid; if (u && isNative()) for (const k of ["kitemail", "npsmail"]) void IDB.del(`${k}.${u}`).catch(() => {}); }

/* ---------- into his data ---------- */
const same = (a: Paise | null, b: Paise | null): boolean => a === b;
export function put(p: Papers, file: boolean): { t: Taken; n: News | null } {
  const d = E().data(), K = kiteRec(d)!, w0 = walletCheck(d, K)?.now ?? null, t = take(d, K, p, uid), now = Date.now(), trades = t.made.filter((x) => x.c === "trades").length;
  E().write([...t.ops.map((o) => ({ c: o.c, r: { ...o.r, updatedAt: now } })), { c: "settings", r: { ...t.rec, updatedAt: now } }]);
  const d2 = E().data(), w1 = walletCheck(d2, t.rec)?.now ?? null, days = [...new Set(t.added.map((k) => t.rec.ev[k]!.d))].sort();
  return { t, n: t.added.length || t.matched.length || t.opening || trades || !same(w0, w1) ? { days, added: t.added, matched: t.matched.length, made: t.made, before: t.before, opening: t.opening, from: w0, to: w1, file, trades } : null };
}
/** Kite's own answer for today (kitekey.ts). */
export function takeLive(l: Live): boolean {
  const { n } = put({ ...noPapers(), live: l }, false); if (!n) return false;
  news = { ...n, live: { at: new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).toLowerCase(), live: l.live } }; return true;
}

/* ---------- Console's files ---------- */
/** Tradebooks and the funds statement, in any order. */
export async function loadFiles(files: Blob[]): Promise<void> {
  if (!files.length) return; const p = noPapers(), dv: KDiv[] = []; let bad = 0, good = 0, other = 0;
  for (const f of files) try {
    const b = new Uint8Array(await f.slice(0, 5).arrayBuffer()), h = String.fromCharCode(...b);
    if (h.startsWith("%PDF")) { const R = await pdfRows(f), L = readLedger(R), S = readShares(R); if (!L && !S.length) throw new Error("layout"); if (L) p.led.push(...L); p.shares.push(...S); }
    else {
      let any = false; for (const R of h.startsWith("PK") ? await xlsxSheets(f) : [csvRows(await f.text())]) { const t = readTradebook(R), l = t ? null : readFunds(R), v = t || l ? null : readDivs(R); if (t) p.trades.push(...t); else if (l) p.led.push(...l); else if (v) { dv.push(...v); any = true; continue; } else continue; any = true; other++; }
      if (!any) throw new Error("layout"); if (!other) { good++; continue; }
    }
    if (h.startsWith("%PDF")) other++; good++;
  } catch (e) { console.warn("kite file", (e as Error).message); bad++; }
  if (!good) { toast(bad === 1 ? "That isn't a Tradebook, dividend or Funds statement the app can read." : "The app can't read those files."); return; }
  if (!other) { if (dv.length) takeDivFile(dv); else toast("No dividends in that file."); return; }
  if (!kiteRec(E().data())) { setup(() => void loadFiles(files)); return; }
  p.led.sort((a, b) => a.d.localeCompare(b.d)); const { n } = put(p, true); news = n; E().refresh(); if (dv.length) { takeDivFile(dv); return; }
  if (n) kiteNews(bad); else toast(`Everything in ${good === 1 ? "that file" : "those files"} was already here.${bad ? ` ${bad} couldn't be read.` : ""}`);
}
/** Console in a window of the app: he signs in and taps Download there; the files come back here. */
export async function openConsole(): Promise<void> {
  if (!isNative()) { window.open("https://console.zerodha.com/reports/tradebook", "_blank", "noopener"); return; }
  const back = expectAway(); let f: string[] = [];
  try { f = (await nativeCall<{ files?: string[] }>("AkhilaNative", "epfoPage", { site: "kite" })).files ?? []; } catch (e) { toast(String((e as Error).message || "It couldn't open.")); return; } finally { back(); }
  if (!f.length) { toast("No file was downloaded. Nothing was changed."); return; } await loadFiles(f.map((x) => new Blob([Uint8Array.from(atob(x), (c) => c.charCodeAt(0))])));
}

/* ---------- the sheets ---------- */
export const on = (s: HTMLElement, id: string, f: () => void): void => { const b = s.querySelector<HTMLElement>("#" + id); if (b) b.onclick = f; };
export const note = (t: string, s: string): string => `<div class="card epn"><b>${t}</b><p class="cnote">${s}</p></div>`;
export const row = (t: string, s: string, r = ""): string => `<div class="row"><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${r}</div>`;
const TICK = '<span class="sp1 ok" role="img" aria-label="Matches"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';
/** The last day Kite's files or a wallet check cover. */
export const kitePast = (d: MoneyData, K: KiteRec): string => { const last = Object.values(K.ev).reduce((m, e) => (e.d > m ? e.d : m), ""), w = walletCheck(d, K); const up = w && w.d > last ? w.d : last; return up ? long(up) : ""; };
export const kq = (n: number): string => n.toLocaleString("en-IN", { maximumFractionDigits: 4 });
const nameOf = (d: MoneyData, e: KEv): string => String((txOf(d, e)?.instrument || holdsOf(d, e)[0]?.name) ?? e.sym ?? "");
/** What an event is called, and its details. */
export function said(d: MoneyData, e: KEv): [string, string] {
  if (e.k === "in") return ["Bank to Kite wallet", money(e.amt)]; if (e.k === "out") return ["Kite wallet to bank", money(e.amt)];
  if (e.k === "chg") return [e.amt < 0 ? "Money in" : e.est ? "Charges, estimated" : "Charges", `${money(Math.abs(e.amt))}${e.sym ? `. ${esc(e.sym)}` : e.est ? " until the Funds statement" : ""}`];
  return [`${e.k === "buy" ? "Bought" : "Sold"} ${esc(nameOf(d, e))}`, `${kq(e.q!)} at ${money(e.amt / e.q!)}`];
}
type A = Rec & { name?: string; type?: string; hidden?: boolean };
/** The first time: which account is the wallet, and the bank. */
export function setup(then: () => void): void {
  const d = E().data(), g = guess(d), L = d.live<A>("accounts").filter((a) => !a.hidden && ["bank", "wallet", "invest", "cash"].includes(String(a.type))), opt = (v: string): string => L.map((a) => `<option value="${esc(a.id)}" ${a.id === v ? "selected" : ""}>${esc(a.name ?? "")}</option>`).join("");
  openSheet("Your Kite wallet", `<div class="f"><label for="kW">Your Kite wallet's account in this app</label><select id="kW"><option value="">Make a new one, "Kite"</option>${opt(g.wallet)}</select></div><div class="f"><label for="kB">The bank you add money from</label><select id="kB">${opt(g.bank)}</select></div>
    <div class="btns"><button class="btn" type="button" id="kX">Cancel</button><button class="btn pri" type="button" id="kGo">Continue</button></div>`, (s) => {
    on(s, "kX", () => closeModal());
    on(s, "kGo", () => {
      let w = s.querySelector<HTMLSelectElement>("#kW")!.value; const bank = s.querySelector<HTMLSelectElement>("#kB")!.value || g.bank, now = Date.now(), ops: { c: string; r: Rec }[] = []; if (w && w === bank) { toast("The wallet and the bank are two accounts."); return; }
      if (!w) { w = uid(); ops.push({ c: "accounts", r: { id: w, name: "Kite", type: "wallet", opening: 0, updatedAt: now } as Rec }); }
      E().write([...ops, { c: "settings", r: { id: "kite", wallet: w, bank, start: firstDay(E().data(), w), ev: {}, led: {}, units: {}, updatedAt: now } as KiteRec }]); closeModal(); then();
    });
  });
}
/** What came in (mockups 58 and 63). */
export function kiteNews(bad = 0): void {
  const n = news, d = E().data(), K = kiteRec(d); if (!n || !K) return; news = null;
  const A = n.added.map((k) => [k, K.ev[k]!] as const).filter(([, e]) => e), deals = A.filter(([, e]) => e.k === "buy" || e.k === "sell"), sold = deals.filter(([, e]) => e.k === "sell"), w = walletCheck(d, K), asks = Object.keys(K.ask ?? {}).length;
  const title = sold.length === 1 && deals.length === 1 ? `Sold ${kq(sold[0]![1].q!)} ${esc(nameOf(d, sold[0]![1]))}` : A.length ? `${A.length} ${A.length === 1 ? "entry" : "entries"} added` : n.matched ? "Everything matches" : "Kite is up to date";
  const facts = [n.matched ? `${n.matched} matched ${n.matched === 1 ? "an entry" : "entries"} you already had.` : "", n.trades && n.file ? `${n.trades} ${n.trades === 1 ? "trade" : "trades"} kept for profit and tax.` : "", n.opening ? `The wallet's starting balance is now ${money(n.opening.now)}, as in Kite (it was ${money(n.opening.was)}).` : "", bad ? `${bad} file${bad > 1 ? "s" : ""} couldn't be read.` : ""].filter(Boolean).join(" ");
  const S1 = (f: (e: KEv) => number): Paise => A.reduce((a, [, e]) => a + f(e), 0), cin = S1((e) => (e.k === "in" || e.k === "sell" ? e.amt : e.k === "chg" && e.amt < 0 ? -e.amt : 0)), cout = S1((e) => (e.k === "out" || e.k === "buy" || (e.k === "chg" && e.amt > 0) ? e.amt : 0)), flow = A.length > 0;
  const many = A.length > 12, L = many ? A.slice(-12) : A;
  openSheet(title, `<div class="knews"><p class="note" style="margin-top:0">${n.days.length ? `${n.live ? "From Kite" : "From Console's files"}, ${n.days.length === 1 ? long(n.days[0]!) : `${long(n.days[0]!)} to ${long(n.days[n.days.length - 1]!)}`}${n.live ? `, ${n.live.at}` : ""}. ` : ""}${facts}</p>
    ${L.length ? `<div class="list">${L.map(([k, e]) => { const [t, s] = said(d, e); return row(t, n.days.length > 1 ? `${s}. ${long(e.d)}` : s, `<button class="btn sm" type="button" data-ked="${esc(k)}" aria-label="Edit ${t}">Edit</button>`); }).join("")}</div>` : ""}${many ? `<p class="note">And ${A.length - 12} more, under Every month's money.</p>` : ""}
    ${sold.length ? sold.map(([, e]) => saleHtml(d, e, sold.length > 1)).join("") : ""}
    ${w ? `<div class="card"><b>Kite wallet</b><div class="kv">${flow ? `<span>Before</span><b>${signed(w.now - cin + cout)}</b><span>Came in</span><b>${money(cin)}</b><span>Went out</span><b>${money(cout)}</b>` : ""}<span>${flow ? "Left" : "In the wallet now"}</span><b>${signed(w.now)}</b>${n.live ? "" : `<span>Kite's statement, ${long(w.d)}</span><b>${money(w.kite)}</b>`}</div><p class="cnote"${n.live && !w.diff ? " hidden" : ""}>${w.diff ? `Here it was ${money(w.app)} that day: ${money(Math.abs(w.diff))} ${w.diff > 0 ? "less" : "more"} than in Kite.` : "In sync with Kite."}</p></div>` : ""}
    ${n.live && w ? liveCard(d, K, n.live.live, w.now) : ""}${n.live && A.some(([, e]) => e.est) ? note("Console makes the charges final", "Prices are already final. When you next load the Funds statement, the app corrects the charges if they differ, and adds nothing twice.") : ""}</div>
    <div class="btns">${n.made.length || n.before.length ? `<button class="btn" type="button" id="kUn">Undo${A.length > 1 ? " all" : ""}</button>` : ""}<button class="btn pri" type="button" id="kOk">${asks ? "Next" : "Done"}</button></div>`, (s) => {
    on(s, "kOk", () => { closeModal(); if (asks) kiteAsk(); });
    s.querySelectorAll<HTMLElement>("[data-ked]").forEach((b) => { b.onclick = () => { closeModal(); kiteEdit(b.dataset.ked!); }; });
    on(s, "kUn", () => {
      closeModal(); const D = E().data(), now = Date.now(), R = kiteRec(D), was = new Set(n.before.map((b) => b.r.id)), ev = { ...R?.ev }; for (const k of n.added) if (ev[k]) { const { tx: _t, ...e } = ev[k]!; ev[k] = { ...e, no: true }; }
      E().write([...n.made.filter((m) => !was.has(m.id)).map((m) => ({ c: m.c, r: { ...(D.byId(m.c, m.id) ?? { id: m.id }), deleted: true, updatedAt: now } as Rec })), ...n.before.map((b) => ({ c: b.c, r: { ...b.r, updatedAt: now } as Rec })), ...(R ? [{ c: "settings", r: { ...R, ev, updatedAt: now } as Rec }] : [])]); E().refresh(); toast("Undone. They're under Every month's money, to add when you like.");
    });
  });
}
/** Kite's wallet this minute: today's charges are taken only at night. */
function liveCard(d: MoneyData, K: KiteRec, live: Paise, now: Paise): string {
  const day = d.today, est = Object.values(K.ev).filter((e) => e.est && e.d === day && txOf(d, e)).reduce((a, e) => a + e.amt, 0), off = live - est - now, ok = Math.abs(off) <= 5;
  return `<div class="card"><b>In Kite this minute</b><div class="kv"><span>${est ? "Before today's charges" : "In the wallet"}</span><b>${money(live)}</b>${est ? `<span>After ${money(est)} charges</span><b>${money(live - est)}</b>` : ""}</div><p class="cnote">${ok ? "The same as here." : `Here it's ${money(Math.abs(off))} ${off > 0 ? "less" : "more"}. An order still open, or money on its way, can be why.`}</p></div>`;
}
const signed = (v: number): string => `${v < 0 ? "−" : ""}${money(Math.abs(v))}`;
function saleHtml(d: MoneyData, e: KEv, name: boolean): string {
  const x = saleOf(d, e), K = kiteRec(d)!, c = K.ev[`chg:${e.d}`]?.amt ?? 0, one = Object.values(K.ev).filter((o) => o.d === e.d && (o.k === "buy" || o.k === "sell")).length === 1; if (!x) return "";
  return `<div class="card">${name ? `<b>${esc(nameOf(d, e))}</b>` : ""}<div class="kv"><span>Came to the wallet</span><b>${money(e.amt - (one ? c : 0))}</b><span>You had paid</span><b>${money(x.paid)}</b><span>Profit</span><b>${signed(x.profit)}</b></div><p class="cnote">${one && c ? `After ${money(c)} charges. The profit is before them. ` : ""}The oldest shares are sold first.</p>
    <b>For tax, estimated</b><div class="kv">${x.ltq ? `<span>Long-term, ${kq(x.ltq)} ${x.ltq === 1 ? "share" : "shares"}</span><b>${signed(x.lt)}</b>` : ""}${x.stq ? `<span>Short-term, ${kq(x.stq)} ${x.stq === 1 ? "share" : "shares"}</span><b>${signed(x.st)}</b>` : ""}</div>${x.short ? `<p class="cnote">${kq(x.short)} ${x.short === 1 ? "share has" : "shares have"} no buy date yet, so the profit leaves them out. Load the year's Tradebook under Older trades.</p>` : x.undated > 0.001 ? `<p class="cnote">${kq(x.undated)} ${x.undated === 1 ? "share has" : "shares have"} no buy date yet, so this can change. Load the Tradebooks under Older trades.</p>` : ""}</div>`;
}
const num = (v: string): number => parseFloat(v.replace(/,/g, "")), rs = (p: Paise): string => (Math.abs(p) / 100).toFixed(2);
const save = (K: KiteRec, key: string, e: Partial<KEv>, more: { c: string; r: Rec }[] = []): void => { const now = Date.now(), { [key]: _a, ...left } = K.ask ?? {}; E().write([...more.map((o) => ({ c: o.c, r: { ...o.r, updatedAt: now } })), { c: "settings", r: { ...K, ask: left, ev: { ...K.ev, [key]: { ...K.ev[key]!, ...e } }, updatedAt: now } as Rec }]); E().refresh(); };
/** One step: what Kite says beside his entry, and changing the entry (mockup 59). */
export function kiteEdit(key: string): void {
  const d = E().data(), K = kiteRec(d), e = K?.ev[key]; if (!K || !e) return; const t = txOf(d, e); if (!t) { kiteAdd(key); return; }
  const deal = e.k === "buy" || e.k === "sell", [name] = said(d, e), u = Math.abs(t.units ?? 0) || e.q || 0, amt = Math.abs(t.amount ?? 0), w = differs(e, t);
  openSheet(deal ? `Edit this ${e.k === "buy" ? "purchase" : "sale"}` : "Edit this entry", `<p class="note" style="margin-top:0">${name}. ${w ? `Different from Kite: ${w}.` : "As in Kite."}</p>${e.k === "sell" ? saleHtml(d, e, false) : ""}<div class="f"><label for="kD">Date</label><input id="kD" type="date" value="${esc(t.date ?? e.d)}"></div>
    ${deal ? `<div class="grid2"><div class="f"><label for="kU">Units</label><input id="kU" type="text" inputmode="decimal" value="${u}"></div><div class="f"><label for="kR">Price (₹)</label><input id="kR" type="text" inputmode="decimal" value="${u ? +(amt / 100 / u).toFixed(4) : ""}"></div></div>` : `<div class="f"><label for="kA">Amount (₹)</label><input id="kA" type="text" inputmode="decimal" value="${rs(amt)}"></div>`}
    <div class="f"><label for="kN">Note</label><input id="kN" type="text" value="${esc(t.note ?? "")}"></div>
    ${note(deal ? "If you change the date, units or price" : "If you change the date or amount", "It stays as you typed it, marked “Different from Kite”. The next update won't change it back.")}
    <div class="btns"><button class="btn" type="button" id="kX">Cancel</button><button class="btn pri" type="button" id="kGo">Save</button></div><div class="eplinks">${w ? '<button class="lnk" type="button" id="kK">Use Kite\'s figures</button>' : ""}<button class="lnk" type="button" id="kDel">Delete this entry</button></div>`, (s) => {
    const v = (id: string): string => s.querySelector<HTMLInputElement>("#" + id)?.value.trim() ?? "", write = (date: string, a: Paise, q: number, nt: string): void => {
      const neg = (t.amount ?? 0) < 0, o: KTxn = { ...t, date, amount: neg ? -a : a, note: nt }; if (deal) { o.units = e.k === "sell" ? -q : q; if (o.sale) o.salePrice = +(a / 100 / q).toFixed(4); }
      closeModal(); E().write([{ c: "txns", r: { ...o, updatedAt: Date.now() } as Rec }]); E().refresh(); toast("Saved");
    };
    const u0 = v("kU"), r0 = v("kR"); on(s, "kX", () => closeModal()); on(s, "kK", () => write(e.d, Math.abs(e.amt), e.q ?? 0, v("kN")));
    on(s, "kGo", () => {
      const date = v("kD"), q = num(v("kU")), r = num(v("kR")), a = deal ? (v("kU") === u0 && v("kR") === r0 ? amt : Math.round(q * r * 100)) : Math.round(num(v("kA")) * 100);
      if (!date) { toast("Pick the date."); return; } if (deal && !(q > 0)) { toast("Enter the units."); return; } if (!(a > 0)) { toast(deal ? "Enter the price." : "Enter the amount."); return; } write(date, a, q, v("kN"));
    });
    on(s, "kDel", () => { const b = s.querySelector<HTMLElement>("#kDel")!; if (!b.dataset.arm) { b.dataset.arm = "1"; b.textContent = "Tap again to delete"; return; } closeModal(); const { tx: _t, ...x } = e; const now = Date.now(); E().write([{ c: "txns", r: { ...t, deleted: true, updatedAt: now } as Rec }, { c: "settings", r: { ...K, ev: { ...K.ev, [key]: { ...x, no: true } }, updatedAt: now } as Rec }]); E().refresh(); toast("Deleted. It won't come back by itself."); });
  });
}
/** A step that isn't in his entries, added from Kite's figures. */
export function kiteAdd(key: string): void {
  const d = E().data(), K = kiteRec(d), e = K?.ev[key]; if (!K || !e) return; const h = e.k === "buy" || e.k === "sell" ? holdsOf(d, e)[0] : undefined, more: { c: string; r: Rec }[] = [];
  let hold: GHold | undefined = h; if (!h && e.k === "buy") { hold = { id: uid(), type: "Stock", name: e.sym, instrument: e.sym, platform: "Kite", openUnits: 0, openInvested: 0, price: +(e.amt / 100 / e.q!).toFixed(4), priceDate: e.d, ...(e.isin ? { px: `stk:${e.isin}` } : {}) } as unknown as GHold; more.push({ c: "holdings", r: hold as unknown as Rec }); }
  const t = entryOf(d, K, e, uid(), hold); save(K, key, { tx: t.id, no: false, own: false }, [...more, { c: "txns", r: t as unknown as Rec }]); toast("Added");
}
/** Two amounts near the same day (mockup 61). */
export function kiteAsk(): void {
  const d = E().data(), K = kiteRec(d), [key, id] = Object.entries(K?.ask ?? {})[0] ?? []; if (!K || !key || !id) return; const e = K.ev[key], t = d.byId<KTxn & { deleted?: boolean }>("txns", id); if (!e || !t || t.deleted) { save(K, key, {}); return; }
  const deal = e.k === "buy" || e.k === "sell", [a, b] = said(d, e), mine = deal ? `${t.units ? `${kq(Math.abs(t.units))} at ${money(Math.abs((t.amount ?? 0) / t.units))}` : money(Math.abs(t.amount ?? 0))}` : money(Math.abs(t.amount ?? 0));
  openSheet(deal ? "Is this the same purchase?".replace("purchase", e.k === "buy" ? "purchase" : "sale") : "Is this the same payment?", `<p class="note" style="margin-top:0">Both are near ${long(e.d)}, but they aren't equal.</p><div class="list">${row(`Kite: ${b}`, `${a}, ${long(e.d)}`)}${row(`Your entry: ${mine}`, `${long(t.date ?? "")}${t.note ? `. ${esc(t.note)}` : ""}`)}</div>
    <div class="btns"><button class="btn" type="button" id="kTwo">Two ${deal ? "different ones" : "payments"}</button><button class="btn pri" type="button" id="kSame">Same, use Kite's</button></div><div class="eplinks"><button class="lnk" type="button" id="kLater">Decide later</button></div>`, (s) => {
    const next = (): void => { closeModal(); if (Object.keys(kiteRec(E().data())?.ask ?? {}).length) kiteAsk(); };
    on(s, "kLater", () => closeModal());
    on(s, "kSame", () => { const neg = (t.amount ?? 0) < 0; save(K, key, { tx: t.id, own: true, no: false }, [{ c: "txns", r: { ...t, amount: neg ? -e.amt : e.amt, ...(deal ? { units: e.k === "sell" ? -e.q! : e.q } : {}) } as Rec }]); next(); });
    on(s, "kTwo", () => { save(K, key, {}); kiteAdd(key); next(); });
  });
}
/** The wallet isn't what Kite had that day: a correction, or leave it. */
export function kiteFix(): void {
  const d = E().data(), K = kiteRec(d), w = K && walletCheck(d, K); if (!K || !w?.diff) return;
  openSheet("The wallet and Kite differ", `<p class="note" style="margin-top:0">On ${long(w.d)}.</p><div class="card"><div class="kv"><span>In Kite</span><b>${money(w.kite)}</b><span>Here</span><b>${money(w.app)}</b><span>Difference</span><b>${signed(w.diff)}</b></div></div>${note("Look first", "An entry that isn't in Kite, or one marked “Different from Kite”, is the usual reason. They're under Every month's money.")}
    <div class="btns"><button class="btn" type="button" id="kX">Leave it</button><button class="btn pri" type="button" id="kGo">Add a correction</button></div>`, (s) => {
    on(s, "kX", () => closeModal()); on(s, "kGo", () => { closeModal(); const e: KEv = { k: "chg", d: w.d, amt: -w.diff, sym: "Correction to match Kite" }, k = `fix:${w.d}:${uid()}`, t = entryOf(d, K, e, uid()), now = Date.now(); E().write([{ c: "txns", r: { ...t, updatedAt: now } as unknown as Rec }, { c: "settings", r: { ...K, ev: { ...K.ev, [k]: { ...e, tx: t.id } }, updatedAt: now } as Rec }]); E().refresh(); toast("Corrected"); });
  });
}
export function kiteSettings(): void {
  const d = E().data(), K = kiteRec(d), L = d.live<A>("accounts").filter((a) => !a.hidden && ["bank", "wallet", "invest", "cash"].includes(String(a.type))), sel = (id: string, l: string, v?: string): string => `<div class="f"><label for="${id}">${l}</label><select id="${id}">${L.map((a) => `<option value="${esc(a.id)}" ${a.id === v ? "selected" : ""}>${esc(a.name ?? "")}</option>`).join("")}</select></div>`;
  openSheet("Kite settings", `${K ? sel("kW", "Kite wallet", K.wallet) + sel("kB", "The bank you add money from", K.bank) : '<p class="note">Load a file from Console to set it up.</p>'}${keyRow()}<div class="btns"><button class="btn pri" type="button" id="kX">Done</button></div>`, (s) => {
    keyMount(s);
    on(s, "kX", () => { const w = s.querySelector<HTMLSelectElement>("#kW")?.value, b = s.querySelector<HTMLSelectElement>("#kB")?.value; if (K && w && b && w === b) { toast("The wallet and the bank are two accounts."); return; } closeModal(); if (K && w && b && (w !== K.wallet || b !== K.bank)) { E().write([{ c: "settings", r: { ...K, wallet: w, bank: b, start: w === K.wallet ? K.start : firstDay(d, w), updatedAt: Date.now() } as Rec }]); E().refresh(); } });
  });
}
export { TICK };
