/** Kite links: what is linked by itself and what needs his answer (approved mockups 82 to 84), and one step from start to end (86). 30 Dec 2026. Rules: calc/kitelink.ts. */
import { sumBy } from "../calc/lists.ts";
import { esc } from "../../../core/dom.ts";
import { balances } from "../calc/accounts.ts";
import { num, type MoneyData, type Paise, type Rec } from "../calc/data.ts";
import type { GHold } from "../calc/gains.ts";
import { holdingSum } from "../calc/invest.ts";
import { differs, holdsOf, kiteRec, txOf, type KEv } from "../calc/kite.ts";
import { links, linkOlder, pathOf, viaWallet, type Direct, type Links, type Loose, type Older } from "../calc/kitelink.ts";
import { E, uid, upsert } from "../ui/env.ts";
import { linkDiv } from "../ui/gainforms.ts";
import { closeModal, openSheet, toast } from "../ui/kit.ts";
import { kiteEdit, kq, note, on, openConsole, row, said, TICK } from "../ui/kitefiles.ts";
import { long } from "../ui/npsset.ts";
import { isNew } from "../../../core/look.ts";
import { newKiteLinks, newKitePath } from "../../../orbit/investpages.ts";
import type { Page } from "./pages.ts";
import { money } from "./txlist.ts";

interface S1 { view: string; kPath?: string; ghUp?: string }
type Op = { c: string; r: Rec };
const FULL = "January February March April May June July August September October November December".split(" "), CHEV = '<span class="chev" style="transform:rotate(-90deg)" aria-hidden="true"></span>', LOOK = '<span class="pill warn">Look</span>';
const n = (c: number, a: string, b = `${a}s`): string => `${c} ${c === 1 ? a : b}`, amt = (v: Paise): string => `<div class="amt">${money(v)}</div>`, mon = (day: string): string => FULL[+day.slice(5, 7) - 1]!;
const ask = (t: string, s: string, attrs: string): string => `<div class="row tap" ${attrs} role="button" tabindex="0"><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${LOOK}</div>`, done = (t: string, s: string, v: Paise): string => `<div class="row">${TICK}<div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${amt(v)}</div>`;
const accName = (d: MoneyData, id: unknown): string => esc(d.byId<Rec & { name?: string }>("accounts", String(id ?? ""))?.name ?? "Bank");
const accPlain = (d: MoneyData, id: unknown): string => d.byId<Rec & { name?: string }>("accounts", String(id ?? ""))?.name ?? "Bank", stockPlain = (d: MoneyData, e: KEv): string => String(holdsOf(d, e)[0]?.name ?? e.sym ?? "");
const stock = (d: MoneyData, e: KEv): string => esc(holdsOf(d, e)[0]?.name ?? e.sym ?? "");
const write = (L: Op[], at = Date.now()): void => { E().write(L.map((o) => ({ c: o.c, r: { ...o.r, updatedAt: at } }))); E().refresh(); };

/** One line for the Kite page. */
export const linkLine = (L: Links): string => (L.ask ? `${n(L.ask, "thing needs", "things need")} your answer` : `${L.done} linked`);
export function kiteLinksHtml(d: MoneyData): string {
  if (isNew()) {
    const K = kiteRec(d), L = links(d); if (!K || !L.all) return newKiteLinks(null); const bank = accPlain(d, K.bank), wal = accPlain(d, K.wallet);
    return newKiteLinks({ done: L.done, all: L.all, open: L.open, need: [...L.direct.map((g): [string, string, string] => [`${mon(g.day)}: ${n(g.E.length, "purchase")} skipped the wallet`, `${bank} paid ${money(g.paid)}. Kite shows ${money(g.spent)}`, `data-kln="${esc(g.id)}"`]), ...L.older.map((o): [string, string, string] => [`${mon(o.t.date!)}: one payment, ${n(new Set(o.E.map(([, e]) => e.isin || e.sym)).size, "stock")}`, `${money(num(o.t.amount))} from ${bank} on ${long(o.t.date!)}`, `data-klo="${esc(o.t.id)}"`]), ...(L.loose.length ? [[`${n(L.loose.length, "dividend")}: which stock?`, "The note doesn't say, or more than one could be right", 'data-kld="1"'] as [string, string, string]] : [])],
      did: ([[L.buys.n, n(L.buys.n, "purchase"), "Same date, units and amount", L.buys.amt], [L.sells.n, n(L.sells.n, "sale"), "Same date, units and amount", L.sells.amt], [L.moves.n, `Money between ${bank} and ${wal}`, n(L.moves.n, "transfer"), L.moves.amt], [L.pays.n, L.pays.steps ? n(L.pays.steps, "older purchase") : "Older money into Kite", `With ${n(L.pays.n, "payment")} from ${bank}`, L.pays.amt], [L.divs.n, n(L.divs.n, "dividend"), "Each with its stock", L.divs.amt]] as [number, string, string, Paise][]).filter(([c]) => c).map(([, a, b, v]) => [a, b, v]) });
  }
  const K = kiteRec(d), L = links(d); if (!K || !L.all) return `<div class="card"><p class="cnote" style="margin:0">The links show here after you load Console's Tradebook.</p></div>`;
  const bank = accName(d, K.bank), wal = accName(d, K.wallet), need = [
    ...L.direct.map((g) => ask(`${mon(g.day)}: ${n(g.E.length, "purchase")} skipped the wallet`, `${bank} paid ${money(g.paid)}. Kite shows ${money(g.spent)}`, `data-kln="${esc(g.id)}"`)),
    ...L.older.map((o) => ask(`${mon(o.t.date!)}: one payment, ${n(new Set(o.E.map(([, e]) => e.isin || e.sym)).size, "stock")}`, `${money(num(o.t.amount))} from ${bank} on ${long(o.t.date!)}`, `data-klo="${esc(o.t.id)}"`)),
    ...(L.loose.length ? [ask(`${n(L.loose.length, "dividend")}: which stock?`, "The note doesn't say, or more than one could be right", 'data-kld="1"')] : [])];
  const did = [L.buys.n ? done(n(L.buys.n, "purchase"), "Same date, units and amount", L.buys.amt) : "", L.sells.n ? done(n(L.sells.n, "sale"), "Same date, units and amount", L.sells.amt) : "", L.moves.n ? done(`Money between ${bank} and ${wal}`, n(L.moves.n, "transfer"), L.moves.amt) : "", L.pays.n ? done(L.pays.steps ? n(L.pays.steps, "older purchase") : "Older money into Kite", `Linked to ${n(L.pays.n, "payment")} from ${bank}`, L.pays.amt) : "", L.divs.n ? done(n(L.divs.n, "dividend"), "Each with its stock", L.divs.amt) : ""].join("");
  return `<div class="card"><b>${L.done} of ${L.all} linked</b><div class="bar gbar" role="img" aria-label="${L.done} of ${L.all} linked"><i style="width:${Math.round((L.done / L.all) * 100)}%"></i></div><p class="cnote">From 1 April 2026. Linking doesn't change a balance.</p></div>
    ${need.length ? `<h2>Need your answer</h2><div class="list">${need.join("")}</div>` : ""}
    ${did ? `<h2>${need.length ? "Linked by itself" : "All linked"}</h2><div class="list">${did}</div>` : ""}
    ${L.open ? `<h2>Not in your entries</h2><div class="list"><div class="row tap" data-go="kitemoney" role="button" tabindex="0"><div class="main"><div class="t">${n(L.open, "step")} only in Kite's files</div><div class="s">See them under Every month's money</div></div>${CHEV}</div></div>` : ""}
    <button class="btn pri epget kgap" type="button" data-klc="1">Open Zerodha Console</button>`;
}
export function kitePathHtml(d: MoneyData, key: string): string {
  if (isNew()) {
    const P = pathOf(d, key), K = kiteRec(d); if (!P || !K) return newKitePath(null);
    const { e, pay } = P, t = txOf(d, e), w = t ? differs(e, t) : "", bank = accPlain(d, pay?.accountId ?? K.bank), wal = accPlain(d, K.wallet), nm = stockPlain(d, e), sold = e.k === "sell", each = `${kq(e.q ?? 0)} ${e.q === 1 ? "share" : "shares"} at ${money(e.amt / (e.q || 1))}`, val = t ? Math.abs(num(t.amount)) : e.amt, st = (a: string, b: string, c: string, v: Paise): { d: string; t: string; s: string; v: Paise } => ({ d: a, t: b, s: c, v });
    const way = sold ? [st(e.d, `${nm} to ${wal}`, each, val), ...(P.back ? [st(P.back.date!, `${wal} to ${accPlain(d, P.back.toAccountId)}`, "The next money that went back", num(P.back.amount))] : [])]
      : P.via ? [...(pay ? [st(pay.date!, `${bank} to ${wal}`, P.sibs.length ? `One transfer for ${P.sibs.length + 1} purchases` : "One transfer", num(pay.amount))] : []), st(e.d, `${wal} to ${nm}`, each, val)]
        : pay ? [st(pay.date!, `${bank} to ${nm}`, P.sibs.length ? `One payment for ${P.sibs.length + 1} purchases. It stays as you entered it` : "Straight from the bank in your entries", num(pay.amount)), st(e.d, "Bought in Kite", each, e.amt)] : [];
    return newKitePath({ sold, d: e.d, amt: val, key, way, differs: w ? w[0]!.toUpperCase() + w.slice(1) : "", mine: t ? "y" : null, kin: P.sibs.map(([k, x]) => ({ k, d: x.d, t: stockPlain(d, x), s: `${kq(x.q ?? 0)} at ${money(x.amt / (x.q || 1))}`, v: x.amt })),
      none: way.length ? (P.via && !pay && !sold ? ["No transfer just before it", `It was paid from what was already in ${wal}`] : null) : ["Not linked to a payment", "Kite's file has this step, but none of your entries does. If your balances already include it, there's nothing to do"] });
  }
  const P = pathOf(d, key), K = kiteRec(d); if (!P || !K) return `<div class="card"><p class="cnote" style="margin:0">This step isn't in Kite's files any more.</p></div>`;
  const { e, pay } = P, t = txOf(d, e), w = t ? differs(e, t) : "", bank = accName(d, pay?.accountId ?? K.bank), wal = accName(d, K.wallet), nm = stock(d, e), sell = e.k === "sell", day = (x: string): string => `<span class="epd"><b>${+x.slice(8, 10)}</b>${mon(x).slice(0, 3)}</span>`;
  const ln = (x: string, a: string, b: string, v: Paise): string => `<div class="row npy">${day(x)}<div class="main"><div class="t">${a}</div><div class="s">${b}</div></div>${amt(v)}</div>`, each = `${kq(e.q ?? 0)} ${e.q === 1 ? "share" : "shares"} at ${money(e.amt / (e.q || 1))}`, val = t ? Math.abs(num(t.amount)) : e.amt;
  const way = sell ? [ln(e.d, `${nm} → ${wal}`, each, val), P.back ? ln(P.back.date!, `${wal} → ${accName(d, P.back.toAccountId)}`, "The next money that went back", num(P.back.amount)) : ""]
    : P.via ? [pay ? ln(pay.date!, `${bank} → ${wal}`, P.sibs.length ? `One transfer for ${P.sibs.length + 1} purchases` : "One transfer", num(pay.amount)) : "", ln(e.d, `${wal} → ${nm}`, each, val)]
      : pay ? [ln(pay.date!, `${bank} → ${nm}`, P.sibs.length ? `One payment for ${P.sibs.length + 1} purchases. It stays as you entered it` : "Straight from the bank in your entries", num(pay.amount)), ln(e.d, `Bought in Kite`, each, e.amt)] : [];
  const kin = P.sibs.map(([k, x]) => `<div class="row npy tap" data-klp="${esc(k)}" role="button" tabindex="0">${day(x.d)}<div class="main"><div class="t">Same ${P.via ? "transfer" : "payment"}: ${stock(d, x)}</div><div class="s">${kq(x.q ?? 0)} at ${money(x.amt / (x.q || 1))}</div></div>${amt(x.amt)}</div>`);
  return `<div class="card"><p class="cnote" style="margin:0">${sell ? "Sold" : "Bought"} ${long(e.d)}</p><div class="big kpbig">${money(val)}</div></div>
    ${way.length ? `<h2>${sell ? "Where the money went" : "Where the money came from"}</h2><div class="list">${way.join("")}${kin.join("")}</div>${P.via && !pay && !sell ? note("No transfer just before it", `It was paid from what was already in ${wal}.`) : ""}` : note("Not linked to a payment", "Kite's file has this step, but none of your entries does. If your balances already include it, there's nothing to do.")}
    <div class="list kgap">${t ? `<div class="row tap" data-klk="${esc(key)}" role="button" tabindex="0">${w ? "" : TICK}<div class="main"><div class="t">${w ? "Different from Kite" : "Matches Kite"}</div><div class="s">${w ? w[0]!.toUpperCase() + w.slice(1) : "Date, units and amount"}</div></div>${w ? LOOK : CHEV}</div>` : `<div class="row">${TICK}<div class="main"><div class="t">In Kite's own file</div><div class="s">Date, units and amount are Kite's</div></div></div>`}</div>`;
}

/* ---------- his answers ---------- */
/** Buys that skipped the wallet: now and after, before anything changes. */
function novSheet(g: Direct): void {
  const d = E().data(), K = kiteRec(d), F = viaWallet(d, g, uid); if (!K || !F) return; const bank = accName(d, K.bank), wal = accName(d, K.wallet), B = balances(d), noStmt = !Object.keys(K.led).length, more = g.spent - sumBy(F.moves, (m) => m.amt);
  const by = new Map<string, { q: number; v: Paise; days: Set<string>; nm: string }>(); for (const [, e] of g.E) { const k = e.isin || e.sym || "", x = by.get(k) ?? { q: 0, v: 0, days: new Set<string>(), nm: stock(d, e) }; x.q += e.q ?? 0; x.v += e.amt; x.days.add(e.d); by.set(k, x); }
  const w0 = B.get(K.wallet) ?? 0, h0 = B.get(K.bank) ?? 0;
  openSheet(`${mon(g.day)}: through the Kite wallet`, `<h2 style="margin-top:0">Now</h2><div class="list">${g.T.map((t) => row(`${bank} → ${esc((t as { instrument?: string }).instrument)}`, long(t.date!), amt(num(t.amount)))).join("")}</div>
    <h2>After</h2><div class="list">${F.moves.map((m) => row(`${bank} → ${wal}`, long(m.d), amt(m.amt))).join("")}${[...by.values()].map((x) => row(`${wal} → ${x.nm}`, `${x.days.size > 1 ? `${x.days.size} days, ` : ""}${kq(x.q)} ${x.q === 1 ? "unit" : "units"}`, amt(x.v))).join("")}</div>
    <div class="card kgap"><div class="kv" style="margin-top:0"><span>${bank}<small>${money(h0)}</small></span><b>No change</b><span>${wal}${more ? `<small>${more > 0 ? `${money(more)} came from what was already in it` : `${money(-more)} stayed in it, and is in today's balance`}</small>` : ""}</span><b>No change</b></div>${F.hdfc ? `<p class="cnote">Kite received ${money(Math.abs(F.hdfc))} ${F.hdfc > 0 ? "more" : "less"} than you had entered. ${bank}'s starting balance takes the difference, so today's balance stays.</p>` : ""}</div>
    ${noStmt ? note("Load the Funds statement first, if you can", `Then the transfers are Kite's own figures. Without it, the ${money(g.paid)} you typed is used.`) : ""}
    <div class="btns"><button class="btn" type="button" id="lN">Leave it</button><button class="btn pri" type="button" id="lY">Change it</button></div>`, (s) => {
    on(s, "lN", () => { closeModal(); upsert("settings", { ...K, keep: { ...K.keep, ...Object.fromEntries(g.T.map((t) => [t.id, true])) } } as Rec); toast("Left as it was"); });
    on(s, "lY", () => { write(F.ops); const a = balances(E().data()); openSheet("Changed", `<div class="card"><div class="kv" style="margin-top:0"><span>${bank}</span><b>${money(a.get(K.bank) ?? 0)}</b><span>${wal}</span><b>${sgn(a.get(K.wallet) ?? w0)}</b></div></div><div class="btns"><button class="btn" type="button" id="lU">Undo</button><button class="btn pri" type="button" id="lD">Done</button></div>`, (q) => { on(q, "lD", () => closeModal()); on(q, "lU", () => { closeModal(); write(F.back); toast("Undone. It's as it was."); }); }); });
  });
}
const sgn = (v: Paise): string => `${v < 0 ? "−" : ""}${money(Math.abs(v))}`;
function octSheet(o: Older): void {
  const d = E().data(), K = kiteRec(d); if (!K) return; const bank = accName(d, K.bank), left = num(o.t.amount) - o.spent;
  openSheet(`Link ${money(num(o.t.amount))} to these?`, `<p class="note" style="margin-top:0">From ${bank} on ${long(o.t.date!)}. The entry and its amount stay as they are.</p><div class="list">${o.E.map(([, e]) => row(stock(d, e), `${kq(e.q ?? 0)} on ${long(e.d)}`, amt(e.amt))).join("")}</div>${left ? `<p class="cnote">${money(Math.abs(left))} ${left > 0 ? "more went out than these cost" : "less went out than these cost"}. That can be charges or the wallet's own money.</p>` : ""}
    <div class="btns"><button class="btn" type="button" id="oN">Don't link</button><button class="btn pri" type="button" id="oY">Link</button></div>`, (s) => {
    on(s, "oY", () => { closeModal(); upsert("settings", linkOlder(K, o) as Rec); toast("Linked. No balance changed."); });
    on(s, "oN", () => { closeModal(); upsert("settings", { ...K, keep: { ...K.keep, [o.t.id]: true } } as Rec); toast("Not linked"); });
  });
}
/** One dividend after another; the ones he skips come back next time. */
function divSheet(skip: string[] = [], at = 1, of = 0): void {
  const d = E().data(), A = links(d).loose, x: Loose | undefined = A.find((l) => !skip.includes(l.t.id)); if (!x) { closeModal(); toast(skip.length ? `${skip.length} skipped` : "Every dividend has its stock"); return; } const total = of || A.length, H = d.live<GHold>("holdings").filter((h) => ["Stock", "US Stocks", "Mutual Fund"].includes(String(h.type))).sort((a, b) => String(a.name).localeCompare(String(b.name))), kin = (h: GHold): string => (h.platform && x.pick.length > 1 ? ` · ${esc(h.platform)}` : "");
  const opt = (v: string, t: string, s: string, c: boolean): string => `<label class="row tap"><input type="radio" name="lq" value="${esc(v)}" ${c ? "checked" : ""}><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div></label>`;
  openSheet("Which stock paid this?", `<p class="note" style="margin-top:0">${money(num(x.t.amount))} into ${accName(d, x.t.accountId)} on ${long(x.t.date!)}. ${x.t.note ? `Your note: “${esc(x.t.note)}”` : "It has no note."}</p>
    <div class="list kradio">${x.pick.map((p, i) => opt(p.h.id, esc(p.h.name) + kin(p.h), esc(p.why), !i)).join("")}${opt("?", "Another stock", "Pick from your list", !x.pick.length)}${opt("", "Not a dividend", "It stays as income only", false)}</div>
    <div class="f" id="lqW" ${x.pick.length ? "hidden" : ""}><label for="lqS">Stock</label><select id="lqS"><option value="">Choose</option>${H.map((h) => `<option value="${esc(h.id)}">${esc(h.name)}${h.platform ? ` · ${esc(h.platform)}` : ""}${holdingSum(d, h).units > 1e-6 ? "" : " · sold"}</option>`).join("")}</select></div>
    <p class="cnote">${at} of ${total}. The amount and date don't change.</p><div class="btns"><button class="btn" type="button" id="lS">Skip</button><button class="btn pri" type="button" id="lL">Link</button></div>`, (s) => {
    const cur = (): string => s.querySelector<HTMLInputElement>("input[name=lq]:checked")?.value ?? "?"; s.querySelectorAll("input[name=lq]").forEach((r) => r.addEventListener("change", () => { s.querySelector<HTMLElement>("#lqW")!.hidden = cur() !== "?"; }));
    on(s, "lS", () => divSheet([...skip, x.t.id], at + 1, total));
    on(s, "lL", () => { const v = cur() === "?" ? s.querySelector<HTMLSelectElement>("#lqS")!.value : cur(); if (cur() === "?" && !v) { toast("Choose the stock."); return; } linkDiv(x.t.id, v); divSheet(skip, at + 1, total); });
  });
}
export const kiteLinksPage: Page = {
  html(d, h) { const S = h.state() as unknown as S1; return S.view === "kitepath" ? kitePathHtml(d, S.kPath ?? "") : kiteLinksHtml(d); },
  act(el, h, redraw) {
    const x = el.dataset, L = links(h.data());
    if (x.kln) { const g = L.direct.find((o) => o.id === x.kln); if (g) novSheet(g); return; }
    if (x.klo) { const o = L.older.find((q) => q.t.id === x.klo); if (o) octSheet(o); return; }
    if (x.kld) { divSheet(); return; } if (x.klc) { void openConsole(); return; } if (x.klk) { kiteEdit(x.klk); return; }
    if (x.klp) { (h.state() as unknown as S1).kPath = x.klp; redraw(); return; }
    return false;
  },
};
/** The step's name, for the top of its page. */
export const pathName = (d: MoneyData, key: string): string => { const e = kiteRec(d)?.ev[key]; return e ? String(holdsOf(d, e)[0]?.name ?? said(d, e)[0]) : "Kite"; };
