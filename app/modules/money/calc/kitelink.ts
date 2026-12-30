/**
 * HDFC → Kite wallet → each stock, and every dividend with its stock (approved mockups 82 to 86, 30 Dec 2026). What agrees is linked as things
 * stand, nothing written; what doesn't is asked: buys paid straight from the bank, one older payment for several shares, dividends with no
 * clear stock. Money from 1 April 2026. Paise.
 */
import { num, type MoneyData, type Paise, type Rec } from "./data.ts";
import type { Day } from "./dates.ts";
import { clearMatch, dividends, isDividend, stockCat, type Div, type GHold } from "./gains.ts";
import { divRows, noteSays } from "./kitediv.ts";
import { differs, entryOf, holdsOf, kiteRec, MATCH_FROM, txOf, type KEv, type KiteRec, type KTxn } from "./kite.ts";

type T1 = KTxn & { hist?: boolean; divOf?: string; paidBy?: string; opening?: Paise };
const lc = (s: unknown): string => String(s ?? "").trim().toLowerCase(), days = (a: Day, b: Day): number => (Date.parse(b) - Date.parse(a)) / 864e5;
const isBuy = (e: KEv): boolean => e.k === "buy", sum = <T>(L: T[], f: (x: T) => number): number => L.reduce((a, x) => a + f(x), 0);

/* ---------- dividends ---------- */
/** The stock of an entry that Console's list matched, wherever he keeps it. */
export const kiteStock = (d: MoneyData): Map<string, GHold> => d.memo("kitestock", () => new Map(divRows(d).filter((r) => r.tx && r.hold && !r.part).map((r) => [r.tx!.id, r.hold!])));
/** Every dividend with its stock: by his answer, else by Console's list, else by the note. Those kept under Stocks count too. */
export const allDivs = (d: MoneyData): Div[] => d.memo("alldivs", () => { const K = kiteStock(d), A = dividends(d), got = new Set(A.map((x) => x.t.id)); return [...A.map((x) => (K.has(x.t.id) && (x.auto || (!x.hid && (x.t as T1).divOf === undefined)) ? { ...x, hid: K.get(x.t.id)!.id, auto: false } : x)), ...d.live<T1>("txns").filter((t) => K.has(t.id) && !got.has(t.id) && t.divOf === undefined).map((t) => ({ t, hid: K.get(t.id)!.id, auto: false }))].sort((a, b) => String(b.t.date).localeCompare(String(a.t.date))); });
export interface Loose { t: T1; pick: { h: GHold; why: string }[] }
/** Income that's a stock's, but whose isn't clear; the likely ones first. */
export function looseDivs(d: MoneyData): Loose[] {
  return d.memo("kiteloose", () => {
    const K = kiteStock(d), hid = new Map(dividends(d).map((x) => [x.t.id, x.hid])), R = divRows(d), lump = new Set(R.filter((r) => r.part && r.tx).map((r) => r.tx!.id)), H = d.live<GHold>("holdings").filter((h) => ["Stock", "US Stocks", "Mutual Fund"].includes(String(h.type)));
    return d.live<T1>("txns").filter((t) => t.type === "income" && num(t.amount) > 0 && String(t.date) >= MATCH_FROM && t.divOf === undefined && !K.has(t.id) && !lump.has(t.id) && !hid.get(t.id) && (isDividend(d, t) || stockCat(d, t.categoryId))).sort((a, b) => String(b.date).localeCompare(String(a.date))).map((t) => {
      const pick: Loose["pick"] = [], add = (h: GHold | undefined, why: string): void => { if (h && !pick.some((p) => p.h.id === h.id)) pick.push({ h, why }); };
      for (const r of R) if (!r.tx && Math.abs(r.x.amt - num(t.amount)) <= 100 && days(r.x.d, t.date!) >= -3 && days(r.x.d, t.date!) <= 150) add(r.hold, `Paid ₹${(r.x.amt / 100).toFixed(2)} for ${r.x.q} shares`);
      const m = clearMatch(d, String(t.note ?? "")); if (m) add(d.byId<GHold>("holdings", m), "Your note names it"); for (const h of H) if (noteSays(t.note, h.name) || noteSays(t.note, h.instrument)) add(h, "Your note names it");
      return { t, pick: pick.slice(0, 3) };
    });
  });
}

/* ---------- money ---------- */
export interface Direct { id: string; day: Day; T: T1[]; E: [string, KEv][]; /** the money into Kite that paid for it, from its statement */ I: string[]; paid: Paise; spent: Paise }
export interface Older { t: T1; E: [string, KEv][]; spent: Paise }
/** Which steps each older payment made: his answers, and the ones Kite's statement has to the rupee (nothing written). */
export const paysOf = (d: MoneyData): Record<string, string[]> => d.memo("kitepays", () => {
  const K = kiteRec(d), P: Record<string, string[]> = { ...K?.pays }, used = new Set(Object.values(P).flat()); if (!K) return P;
  for (const t of d.live<T1>("txns").filter((t) => t.type === "expense" && !!t.hist && t.accountId === K.bank && String(t.date) >= MATCH_FROM && !K.keep?.[t.id] && stockCat(d, t.categoryId)).sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    const I = Object.entries(K.ev).filter(([k, e]) => e.k === "in" && !txOf(d, e) && !used.has(k) && Math.abs(days(t.date!, e.d)) <= 1), a = num(t.amount), one = I.find(([, e]) => e.amt === a), hit = one ? [one] : I.length && sum(I, ([, e]) => e.amt) === a ? I : []; if (!hit.length) continue;
    const E = P[t.id] ? [] : Object.entries(K.ev).filter(([k, e]) => isBuy(e) && !txOf(d, e) && !used.has(k) && days(t.date!, e.d) >= -1 && days(t.date!, e.d) <= 4), L = [...hit, ...(sum(E, ([, e]) => e.amt) <= a * 1.03 + 100 ? E : [])].map(([k]) => k); P[t.id] = [...(P[t.id] ?? []), ...L]; L.forEach((k) => used.add(k));
  }
  return P;
});
const taken = (d: MoneyData): Set<string> => new Set(Object.values(paysOf(d)).flat());
/** Buys he entered straight from the bank, though the money went through the wallet: days close together are one. */
export function directs(d: MoneyData): Direct[] {
  const K = kiteRec(d); if (!K) return []; const pays = taken(d), names = (e: KEv): Set<string> => new Set([...holdsOf(d, e).flatMap((h) => [lc(h.instrument || h.name), lc(h.name)]), lc(e.sym)]);
  const B = Object.entries(K.ev).filter(([k, e]) => isBuy(e) && e.d >= MATCH_FROM && !pays.has(k)), T = d.live<T1>("txns").filter((t) => t.type === "investment" && t.accountId === K.bank && !t.hist && !t.sale && num(t.amount) > 0 && String(t.date) >= MATCH_FROM && !K.keep?.[t.id]).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const out: Direct[] = [], used = new Set<string>();
  for (const t of T) {
    const E = B.filter(([k, e]) => !used.has(k) && Math.abs(days(t.date!, e.d)) <= 5 && names(e).has(lc(t.instrument)) && (!txOf(d, e) || e.tx === t.id)); if (!E.length || Math.abs(sum(E, ([, e]) => e.amt) - num(t.amount)) > num(t.amount) * 0.25 + 10000) continue;
    E.forEach(([k]) => used.add(k)); const g = out.find((x) => days(x.day, t.date!) <= 3); if (g) { g.T.push(t); g.E.push(...E); g.paid += num(t.amount); g.spent += sum(E, ([, e]) => e.amt); } else out.push({ id: t.id, day: t.date!, T: [t], E, I: [], paid: num(t.amount), spent: sum(E, ([, e]) => e.amt) });
  }
  for (const g of out) { const last = g.E.reduce((m, [, e]) => (e.d > m ? e.d : m), g.day); g.I = Object.entries(K.ev).filter(([k, e]) => e.k === "in" && !txOf(d, e) && !pays.has(k) && days(g.day, e.d) >= -4 && e.d <= last).map(([k]) => k); }
  return out;
}
/** One older payment from the bank, kept as spending under Stocks, that bought several shares: linked only, its amount stays. */
export function olders(d: MoneyData): Older[] {
  const K = kiteRec(d); if (!K) return []; const pays = taken(d), out: Older[] = [];
  for (const t of d.live<T1>("txns")) {
    if (t.type !== "expense" || t.accountId !== K.bank || String(t.date) < MATCH_FROM || paysOf(d)[t.id] || K.keep?.[t.id] || !stockCat(d, t.categoryId)) continue;
    const E = Object.entries(K.ev).filter(([k, e]) => isBuy(e) && !txOf(d, e) && !pays.has(k) && days(t.date!, e.d) >= -1 && days(t.date!, e.d) <= 4), s = sum(E, ([, e]) => e.amt), a = num(t.amount); if (E.length && s <= a * 1.03 + 100 && s >= a * 0.85) out.push({ t, E, spent: s });
  }
  return out;
}
export interface Fix { ops: { c: string; r: Rec }[]; back: { c: string; r: Rec }[]; moves: { d: Day; amt: Paise }[]; hdfc: Paise; opening: Paise }
/** Bank → wallet → each buy, in Kite's own figures. The payments are the statement's when it's loaded, else what he typed; the wallet's balance today stays. */
export function viaWallet(d: MoneyData, g: Direct, id: () => string): Fix | null {
  const K = kiteRec(d), w = K && d.byId<Rec & { opening?: Paise }>("accounts", K.wallet); if (!K || !w) return null;
  const ops: Fix["ops"] = [], back: Fix["back"] = [], ev = { ...K.ev }, now = (r: Rec): Rec => ({ ...r }), b = d.byId<Rec & { opening?: Paise }>("accounts", K.bank);
  const ins = g.I.map((k) => [k, K.ev[k]!] as const), moves = ins.length ? ins.map(([k, e]) => ({ k, d: e.d, amt: e.amt })) : [{ k: "", d: g.day, amt: g.paid }];
  for (const m of moves) { const x = id(); ops.push({ c: "txns", r: { id: x, type: "transfer", date: m.d, amount: m.amt, accountId: K.bank, toAccountId: K.wallet, note: "" } as unknown as Rec }); back.push({ c: "txns", r: { id: x, deleted: true } as unknown as Rec }); if (m.k) ev[m.k] = { ...ev[m.k]!, tx: x, own: true, no: false }; }
  const mine = [...g.T];
  for (const [k, e] of [...g.E].sort((a, b) => a[1].d.localeCompare(b[1].d))) {
    const hs = holdsOf(d, e), N = new Set([...hs.flatMap((h) => [lc(h.instrument || h.name), lc(h.name)]), lc(e.sym)]), i = mine.findIndex((t) => N.has(lc(t.instrument))), t = i >= 0 ? mine.splice(i, 1)[0]! : undefined, h = hs.find((x) => t && [lc(x.instrument || x.name), lc(x.name)].includes(lc(t.instrument))) ?? hs[0], x = t?.id ?? id(), { src: _s, ...made } = entryOf(d, K, e, x, h);
    ops.push({ c: "txns", r: now({ ...(t ?? {}), ...made, note: t?.note ?? "", ...(t ? { instrument: t.instrument } : {}) } as unknown as Rec) }); back.push({ c: "txns", r: t ?? ({ id: x, deleted: true } as unknown as Rec) }); ev[k] = { ...e, tx: x, own: true, no: false };
  }
  const moved = sum(moves, (m) => m.amt), opening = g.spent - moved;
  back.push({ c: "settings", r: K }); ops.push({ c: "settings", r: { ...K, ev, moved: true } as Rec }); if (opening) { back.push({ c: "accounts", r: w }); ops.push({ c: "accounts", r: { ...w, opening: num(w.opening) + opening } as Rec }); }
  // his bank balance is right as it is, so what the statement tells more or less goes to its starting balance
  const bank = moved - g.paid; if (bank && b) { back.push({ c: "accounts", r: b }); ops.push({ c: "accounts", r: { ...b, opening: num(b.opening) + bank } as Rec }); }
  return { ops, back, moves: moves.map((m) => ({ d: m.d, amt: m.amt })), hdfc: bank, opening };
}
export const linkOlder = (K: KiteRec, o: Older): KiteRec => ({ ...K, pays: { ...K.pays, [o.t.id]: o.E.map(([k]) => k) } });
/** The payment a step came from, by his answer. */
export const paidBy = (d: MoneyData, K: KiteRec, key: string): T1 | undefined => { const p = Object.entries(paysOf(d)).find(([, L]) => L.includes(key)); return p ? d.live<T1>("txns").find((t) => t.id === p[0]) : undefined; };

/* ---------- one step, start to end ---------- */
export interface Path { key: string; e: KEv; pay?: T1; via: boolean; sibs: [string, KEv][]; back?: T1 }
export function pathOf(d: MoneyData, key: string): Path | null {
  const K = kiteRec(d), e = K?.ev[key]; if (!K || !e) return null; const t = txOf(d, e), old = paidBy(d, K, key);
  if (old) return { key, e, pay: old, via: false, sibs: paysOf(d)[old.id]!.filter((k) => k !== key && K.ev[k] && isBuy(K.ev[k]!)).map((k) => [k, K.ev[k]!]) };
  const W = d.live<T1>("txns").filter((x) => x.type === "transfer" && !x.hist).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (e.k === "sell") return { key, e, via: true, sibs: [], ...(t ? { back: W.find((x) => x.accountId === K.wallet && x.date! >= e.d && days(e.d, x.date!) <= 10) } : {}) };
  if (!t) return { key, e, via: false, sibs: [] };
  if (t.accountId !== K.wallet) return { key, e, pay: t, via: false, sibs: [] };
  const I = W.filter((x) => x.toAccountId === K.wallet), i = I.filter((x) => x.date! <= t.date!).length - 1, pay = i >= 0 && days(I[i]!.date!, t.date!) <= 31 ? I[i] : undefined, next = I[i + 1]?.date;
  return { key, e, pay, via: true, sibs: pay ? Object.entries(K.ev).filter(([k, x]) => k !== key && isBuy(x) && !!txOf(d, x) && x.d >= pay.date! && (!next || x.d < next)) : [] };
}
/** Kite's step for a line of a stock's history. */
export function stepOf(d: MoneyData, h: GHold, side: string, day: Day, q: number, tx: string): string {
  const K = kiteRec(d); if (!K) return ""; const L = Object.entries(K.ev).filter(([, e]) => e.k === side && e.d === day && holdsOf(d, e).some((x) => x.id === h.id)); return (L.find(([, e]) => e.tx === tx) ?? L.find(([, e]) => Math.abs((e.q ?? 0) - q) < 1e-6) ?? L[0])?.[0] ?? "";
}

/** What the entry's own form says about Kite: a title and a line; null when there's nothing. */
export function kiteSays(d: MoneyData, id: string): [string, string] | null {
  const K = kiteRec(d); if (!K || !id) return null; const q = (n: number): string => n.toLocaleString("en-IN", { maximumFractionDigits: 4 }), rs = (p: number): string => `₹${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`, sh = (n: number): string => `${q(n)} ${n === 1 ? "share" : "shares"}`;
  const r = divRows(d).find((x) => x.tx?.id === id); if (r) return ["Matches Kite", `${r.x.q ? `${rs(r.x.amt / r.x.q)} a share, ${sh(r.x.q)}` : rs(r.x.amt)}`];
  const e = Object.values(K.ev).find((x) => x.tx === id), t = e && txOf(d, e); if (e && t) return differs(e, t) ? null : ["Matches Kite", e.q ? `${sh(e.q)} at ${rs(e.amt / e.q)}` : "Date and amount"];
  const p = paysOf(d)[id]; return p ? ["Linked to Kite", p.some((k) => K.ev[k] && isBuy(K.ev[k]!)) ? `Paid for ${[...new Set(p.map((k) => K.ev[k]).filter((x) => !!x && isBuy(x)).map((x) => holdsOf(d, x!)[0]?.name ?? x!.sym))].join(", ")}` : "The same money reached the Kite wallet"] : null;
}

/* ---------- how it stands ---------- */
export interface Links { ask: number; done: number; all: number; direct: Direct[]; older: Older[]; loose: Loose[]; buys: { n: number; amt: Paise }; sells: { n: number; amt: Paise }; moves: { n: number; amt: Paise }; pays: { n: number; steps: number; amt: Paise }; divs: { n: number; amt: Paise }; open: number }
export function links(d: MoneyData): Links {
  return d.memo("kitelinks", () => {
    const K = kiteRec(d), direct = directs(d), older = olders(d), loose = looseDivs(d), inAsk = new Set([...direct.flatMap((g) => g.I), ...[...direct, ...older].flatMap((g) => g.E.map(([k]) => k))]), E = Object.entries(K?.ev ?? {}).filter(([, e]) => e.k !== "chg" && e.d >= MATCH_FROM), P = K ? taken(d) : new Set<string>();
    const ok = E.filter(([k, e]) => !!txOf(d, e) && !inAsk.has(k)).map(([, e]) => e), of = (f: (e: KEv) => boolean): { n: number; amt: Paise } => { const L = ok.filter(f); return { n: L.length, amt: sum(L, (e) => e.amt) }; };
    const ids = new Set(allDivs(d).filter((x) => x.hid).map((x) => x.t.id)), D = d.live<T1>("txns").filter((t) => ids.has(t.id) && String(t.date) >= MATCH_FROM), pays = Object.entries(paysOf(d)).filter(([id]) => d.live<T1>("txns").some((t) => t.id === id));
    const M = K ? d.live<T1>("txns").filter((t) => t.type === "transfer" && !t.hist && String(t.date) >= MATCH_FROM && (t.accountId === K.wallet || t.toAccountId === K.wallet)) : [];
    const trades = ok.filter((e) => e.k === "buy" || e.k === "sell").length, steps = sum(pays, ([, L]) => L.filter((k) => K?.ev[k] && isBuy(K.ev[k]!)).length), open = E.filter(([k, e]) => !txOf(d, e) && !inAsk.has(k) && !P.has(k)).length, done = trades + M.length + steps + D.length, ask = direct.length + older.length + loose.length;
    return { ask, done, all: done + ask + open, direct, older, loose, buys: of(isBuy), sells: of((e) => e.k === "sell"), moves: { n: M.length, amt: sum(M, (t) => num(t.amount)) }, pays: { n: pays.length, steps, amt: sum(pays, ([id]) => num(d.byId<T1>("txns", id)?.amount)) }, divs: { n: D.length, amt: sum(D, (t) => num(t.amount)) }, open };
  });
}
