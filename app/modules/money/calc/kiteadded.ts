/**
 * What the app wrote from Kite's files, so a wrong Add can be found and taken back (approved mockups 76 and 77, 29 Dec 2026). A step older than
 * the wallet's first day here is only ever there because he tapped Add, and his balances most likely had it already; so did most dividends.
 */
import { accEff, balances } from "./accounts.ts";
import { num, type MoneyData, type Paise, type Rec } from "./data.ts";
import type { GHold } from "./gains.ts";
import { divTwice } from "./kitediv.ts";
import { holdsOf, kiteRec, txOf, walletCheck, type KEv, type KTxn } from "./kite.ts";

export interface Added { id: string; /** its step in Kite's list; none: a dividend */ key?: string; ev?: KEv; t: KTxn; group: "old" | "twice" | "div" | "app" | "fix"; /** an entry of his own that looks like the same money */ twin?: KTxn; tick: boolean }
type T1 = KTxn & { hist?: boolean; divOf?: string; paidBy?: string };
const gap = (a: string, b: string): number => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

export function addedFromKite(d: MoneyData): Added[] {
  const K = kiteRec(d), T = d.live<T1>("txns"), out: Added[] = [], linked = new Set(Object.values(K?.ev ?? {}).map((e) => e.tx).filter(Boolean));
  if (K) for (const [key, ev] of Object.entries(K.ev)) {
    const t = txOf(d, ev) as T1 | undefined; if (!t || ev.own || t.src !== "kite" || t.hist) continue;
    const group = key.startsWith("fix:") ? "fix" : ev.d < K.start ? "old" : "app", way = ev.k === "in" ? "accountId" : ev.k === "out" ? "toAccountId" : "";
    // the same money, typed by him another way: straight from the bank to the stock, or as spending
    const twin = way ? T.find((x) => x.id !== t.id && !linked.has(x.id) && x.src !== "kite" && !x.hist && !x.paidBy && num(x.amount) === ev.amt && gap(x.date ?? "", ev.d) <= 3 && (ev.k === "in" ? x.accountId === K.bank && x.type !== "income" : x.type === "transfer" ? x.toAccountId === K.bank : x.type === "income" && x.accountId === K.bank)) : undefined;
    out.push({ id: t.id, key, ev, t, group, ...(twin ? { twin } : {}), tick: group === "old" });
  }
  const dup = divTwice(d);
  for (const t of T) if (t.src === "kite" && !linked.has(t.id) && t.type === "income") { const own = dup.get(t.id); if (own) out.push({ id: t.id, t, group: "twice", twin: own, tick: true }); else if (!t.hist) out.push({ id: t.id, t, group: "div", tick: true }); }
  return out.sort((a, b) => String(b.t.date).localeCompare(String(a.t.date)));
}
/** What these entries did to each account. */
export function effectOf(d: MoneyData, L: Added[]): { id: string; name: string; eff: Paise; now: Paise }[] {
  const K = kiteRec(d), ids = [...new Set([K?.bank, K?.wallet, ...L.flatMap((x) => [x.t.accountId, x.t.toAccountId])].filter(Boolean) as string[])], B = balances(d);
  return ids.map((id) => ({ id, name: String(d.byId<Rec & { name?: string }>("accounts", id)?.name ?? "Account"), eff: L.reduce((a, x) => a + ((x.t as T1).hist ? 0 : accEff(id, x.t)), 0), now: B.get(id) ?? 0 })).filter((x) => x.eff);
}
/** How far the wallet would be from Kite's own statement once they're gone; null when no statement is loaded. */
export function walletAfter(d: MoneyData, L: Added[]): { d: string; diff: Paise } | null {
  const K = kiteRec(d), w = K && walletCheck(d, K); if (!K || !w) return null;
  const diff = w.kite - (w.app - L.filter((x) => String(x.t.date) <= w.d).reduce((a, x) => a + accEff(K.wallet, x.t), 0)); return { d: w.d, diff: Math.abs(diff) <= 5 ? 0 : diff };
}
/** Steps are taken out, and stay in Kite's list as not added; dividends stay, as money the balance already had. `back` puts it all as it was. */
export function takeBack(d: MoneyData, L: Added[]): { ops: { c: string; r: Rec }[]; back: { c: string; r: Rec }[]; out: number; kept: number; twice: number } {
  const ops: { c: string; r: Rec }[] = [], back: { c: string; r: Rec }[] = [], K = kiteRec(d), ev = { ...K?.ev }, twice = L.filter((x) => x.group === "twice").length, gone = new Set(L.filter((x) => x.key).map((x) => x.id));
  for (const x of L) {
    back.push({ c: "txns", r: x.t }); if (x.group === "twice") { ops.push({ c: "txns", r: { ...x.t, deleted: true } as unknown as Rec }); continue; } if (!x.key) { ops.push({ c: "txns", r: { ...x.t, hist: true } as unknown as Rec }); continue; }
    ops.push({ c: "txns", r: { ...x.t, deleted: true } as unknown as Rec }); const { tx: _t, ...e } = ev[x.key]!; if (x.group === "fix") delete ev[x.key]; else ev[x.key] = { ...e, no: true };
    // the holding that Add made for it, when nothing else is in it
    const lc = (s: unknown): string => String(s ?? "").trim().toLowerCase(), h = x.ev!.k === "buy" ? holdsOf(d, x.ev!).find((o) => lc(o.instrument || o.name) === lc(x.t.instrument)) as (GHold & { openUnits?: number; openInvested?: number; priceDate?: string }) | undefined : undefined;
    if (h && !num(h.openUnits) && !num(h.openInvested) && !h.history?.length && !ops.some((o) => o.r.id === h.id) && !d.live<T1>("txns").some((t) => !gone.has(t.id) && (t.divOf === h.id || (t.type === "investment" && lc(t.instrument) === lc(h.instrument || h.name))))) { back.push({ c: "holdings", r: h }); ops.push({ c: "holdings", r: { ...h, deleted: true } as Rec }); }
  }
  if (K && gone.size) { back.push({ c: "settings", r: K }); ops.push({ c: "settings", r: { ...K, ev } as Rec }); }
  return { ops, back, out: gone.size, kept: L.length - gone.size - twice, twice };
}
