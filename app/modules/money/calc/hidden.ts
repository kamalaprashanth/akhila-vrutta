/**
 * Hidden loans on the screens (approved 21 Dec 2026): loans marked hidden are still counted everywhere but named
 * "Other loan" (their lender and notes blank, their name taken out of entries' notes and regular items' names) until
 * the secret key is typed in Search. Changes `cols` in place; anything that writes or shares a loan reads it unmasked.
 */
import type { Rec } from "./data.ts";

export function maskLoans(cols: Record<string, Rec[]>): void {
  const hid = (cols.loans ?? []).filter((l) => (l as { hidden?: boolean }).hidden && !l.deleted) as (Rec & { name?: string })[];
  if (!hid.length) return;
  const ids = new Set(hid.map((l) => l.id)), names = hid.map((l) => String(l.name ?? "")).filter((x) => x.length >= 2);
  const has = (t: unknown): boolean => typeof t === "string" && names.some((nm) => t.includes(nm));
  const scrub = (t: unknown): unknown => (typeof t === "string" ? names.reduce((x, nm) => x.split(nm).join("Other loan"), t) : t);
  cols.loans = cols.loans!.map((l) => {
    if (!ids.has(l.id)) return l;
    const bank = (l as unknown as { bank?: Record<string, unknown> }).bank;
    return { ...l, name: "Other loan", lender: "", notes: "", ...(bank ? { bank: { ...bank, lender: "Bank" } } : {}) } as Rec;
  });
  cols.txns = (cols.txns ?? []).map((t) => (has((t as { note?: string }).note) ? ({ ...t, note: scrub((t as { note?: string }).note) } as Rec) : t));
  cols.recurring = (cols.recurring ?? []).map((r) => (has((r as { name?: string }).name) ? ({ ...r, name: scrub((r as { name?: string }).name) } as Rec) : r));
}
