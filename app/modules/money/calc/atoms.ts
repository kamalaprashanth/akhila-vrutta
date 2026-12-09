/**
 * Atoms: pots inside one savings account, as Slice has them (approved 9 Dec 2026).
 *
 * The account's balance is its savings balance plus its atoms. An atom's money comes from:
 * - moves inside the account (`atomMoves`: from savings or an atom, to savings or an atom; "" is savings). These are
 *   not transactions: the account's balance doesn't change;
 * - entries tagged to it: `atom` on the account's own side of an entry (income in, a spend or transfer out), `toAtom`
 *   on a transfer coming in;
 * - its share of each day's interest (`split` on the app's daily interest line: what the atom held that day earns).
 * Savings is what's left. The reserve's big bills and the parked bill money live in savings; their interest stays in
 * savings as free money, so they stay exact.
 */
import type { Day } from "./dates.ts";
import { num, type MoneyData, type Paise, type Txn } from "./data.ts";
import type { Account } from "./accounts.ts";

export interface Atom { id: string; name: string; goal?: Paise }
/** A move inside the account: from/to an atom's id, or "" for savings. */
export interface AtomMove { id: string; date: Day; from: string; to: string; amt: Paise }
export interface AtomAcc extends Account { atoms?: Atom[]; atomMoves?: AtomMove[]; rate?: number }
export interface AtomTxn extends Txn { atom?: string; toAtom?: string; split?: Record<string, Paise>; act?: string }

export const atomsOf = (a: AtomAcc | null | undefined): Atom[] => (a?.atoms ?? []).filter((x) => x && x.id);

/** Each atom's balance at the end of `upto` (or now), by id. */
export function atomBals(d: MoneyData, a: AtomAcc, upto?: Day): Map<string, Paise> {
  return d.memo(`atoms:${a.id}:${upto ?? ""}`, () => {
    const out = new Map<string, Paise>();
    const ids = new Set(atomsOf(a).map((x) => x.id));
    for (const id of ids) out.set(id, 0);
    const add = (id: string | undefined, v: number): void => { if (id && ids.has(id)) out.set(id, (out.get(id) ?? 0) + v); };
    for (const m of a.atomMoves ?? []) {
      if (upto && m.date > upto) continue;
      add(m.from, -num(m.amt)); add(m.to, num(m.amt));
    }
    for (const t of d.live<AtomTxn>("txns")) {
      if (upto && (t.date ?? "") > upto) continue;
      if (t.accountId === a.id) {
        if (t.split) for (const [id, v] of Object.entries(t.split)) add(id, num(v));
        if (t.atom) {
          const amt = num(t.amount);
          if (t.type === "income") add(t.atom, amt);
          else if (t.type === "expense" || t.type === "investment" || t.type === "transfer") add(t.atom, -amt);
          else if (t.type === "loan") add(t.atom, t.act === "borrow" ? amt : -amt);
        }
      }
      if (t.toAccountId === a.id && t.type === "transfer" && t.toAtom) add(t.toAtom, num(t.amount));
    }
    return out;
  });
}

export const atomsTotal = (d: MoneyData, a: AtomAcc | null | undefined, upto?: Day): Paise =>
  a ? [...atomBals(d, a, upto).values()].reduce((x, v) => x + v, 0) : 0;

/** The atom called Emergency, if there's one (Cash flow's emergency fund shows it). */
export const emergencyAtom = (a: AtomAcc | null | undefined): Atom | null => atomsOf(a).find((x) => /emergency/i.test(x.name)) ?? null;

/** How a day's interest is shared: each atom by what it held at that day's end, the rest to savings. */
export function interestSplit(d: MoneyData, a: AtomAcc, day: Day, amt: Paise, extra: Map<string, Paise> = new Map()): Record<string, Paise> {
  const rate = a.rate ?? 0, out: Record<string, Paise> = {};
  if (!atomsOf(a).length || rate <= 0) return out;
  let left = amt;
  for (const [id, b] of atomBals(d, a, day)) {
    const v = Math.min(left, Math.max(0, Math.round(Math.max(0, b + (extra.get(id) ?? 0)) * rate / 36500)));
    if (v >= 1) { out[id] = v; left -= v; }
  }
  return out;
}
