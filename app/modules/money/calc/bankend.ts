/**
 * What the bank itself held at a month's end, and what came and went, from the statement lines his entries are linked to
 * (owner, 1 Jan 2027: September said ₹1,17,403 where the bank had ₹64,063). History entries don't move balances, so those
 * months' real balance is known only from here. Each link says the day, the amount and the balance after it. In paise.
 */
import { lastDay, ymOf, type YM } from "./dates.ts";
import { num, type MoneyData, type Paise, type Rec, type Tx } from "./data.ts";
import { accEff } from "./accounts.ts";

type BTx = Tx & { bank?: Record<string, string> };
interface Line { d: string; amt: Paise; bal: Paise }
export interface BankMonth { end: Paise; in: Paise; out: Paise; /** went to his other accounts, not a card */ moved: Paise }

const linesOf = (d: MoneyData, acc: string): { lines: Map<string, Line>; by: Map<YM, Line[]>; last: YM } => d.memo(`banklines:${acc}`, () => {
  const lines = new Map<string, Line>(), by = new Map<YM, Line[]>(); let last = "" as YM;
  for (const t of d.live<BTx>("txns")) for (const k of (t.bank?.[acc] ?? "").split("\n")) {
    const [day, a, b] = k.split("|"); if (!day || a === undefined || b === undefined || b === "" || lines.has(k)) continue;
    const l = { d: day, amt: num(a), bal: num(b) }, ym = ymOf(day); lines.set(k, l); by.set(ym, [...(by.get(ym) ?? []), l]); if (ym > last) last = ym;
  }
  return { lines, by, last };
});
/** The balance after a day's last line: the one no other line of that day carries on from. With a line missing in between there can be
 *  two: then the one the next linked day starts from. */
function dayEnd(L: Line[], next: Line[]): Paise {
  const from = new Map<number, number>(); for (const l of L) { const b = l.bal - l.amt; from.set(b, (from.get(b) ?? 0) + 1); }
  const ends: Paise[] = []; for (const l of L) { const n = from.get(l.bal) ?? 0; if (n) from.set(l.bal, n - 1); else ends.push(l.bal); }
  return ends.find((e) => next.some((l) => l.bal - l.amt === e)) ?? ends[ends.length - 1] ?? L[L.length - 1]!.bal;
}
/** Null unless the linked lines cover the month: nearly all its entries have their line, and the next line carries on from its end. */
export function bankMonth(d: MoneyData, acc: string, ym: YM): BankMonth | null {
  const { lines, by, last } = linesOf(d, acc), L = by.get(ym); if (!L?.length || last <= ym) return null;
  let all = 0, linked = 0, moved = 0;
  for (const t of d.live<BTx>("txns")) {
    if (t.type === "carry") continue;
    const e = accEff(acc, t as never), ks = (t.bank?.[acc] ?? "").split("\n").filter((k) => lines.has(k));
    if (ymOf(ks.length ? lines.get(ks[0]!)!.d : t.date ?? "") !== ym || !e) continue;
    all += Math.abs(e); if (ks.length) linked += Math.abs(e);
    if (e < 0 && t.type === "transfer" && d.byId<Rec & { type?: string }>("accounts", t.toAccountId ?? "")?.type !== "card") moved -= e;
  }
  if (linked < all * 0.9) return null;
  const day = L.reduce((m, l) => (l.d > m ? l.d : m), ""), after = [...lines.values()].filter((l) => l.d > day), nd = after.reduce((m, l) => (!m || l.d < m ? l.d : m), "");
  const next = after.filter((l) => l.d === nd), end = dayEnd(L.filter((l) => l.d === day), next);
  // lines missing right at the month's end: what it ended with isn't certain (₹10 is let go, for the bank's own ₹1 checks)
  if (!next.some((l) => Math.abs(l.bal - l.amt - end) <= 1000)) return null;
  return { end, in: L.reduce((s, l) => s + Math.max(0, l.amt), 0), out: -L.reduce((s, l) => s + Math.min(0, l.amt), 0), moved };
}
/** A month that's mostly history on this account (or before its first entry that moves the balance): the balance here doesn't know how it ended. */
export function inHistory(d: MoneyData, acc: string, ym: YM): boolean {
  const M = d.memo(`histmonths:${acc}`, () => { const m = new Map<YM, [number, number]>(); let first = ""; for (const t of d.live<BTx>("txns")) { const e = t.type === "carry" ? 0 : Math.abs(accEff(acc, t as never)); if (!e) continue; const k = ymOf(t.date ?? ""), v = m.get(k) ?? [0, 0]; v[t.hist ? 0 : 1] += e; m.set(k, v); if (!t.hist && (!first || (t.date ?? "") < first)) first = t.date ?? ""; } return { m, first }; });
  const v = M.m.get(ym); return v ? v[0] > v[1] : !!M.first && lastDay(ym) < M.first;
}
