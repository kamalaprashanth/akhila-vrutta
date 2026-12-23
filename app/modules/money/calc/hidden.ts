/**
 * Hidden loans on the screens (approved 21 Dec 2026): loans marked hidden are still counted everywhere but named
 * "Other loan" (their lender and notes blank, their name taken out of entries' notes and regular items' names) until
 * the secret key is typed in Search. Changes `cols` in place; anything that shares a loan reads it unmasked, and what a
 * screen saves gets the real names back first (unmask, 23 Dec 2026).
 */
import type { Rec } from "./data.ts";

const MASK = "Other loan";
type L = Rec & { name?: string; lender?: string; notes?: string; hidden?: boolean; bank?: Record<string, unknown> };
type X = Rec & { note?: string; name?: string; loanId?: string; cemi?: string; link?: string };
const hiddenLoans = (all: (c: string) => Rec[]): (L & { name: string })[] => (all("loans") as L[]).filter((l): l is L & { name: string } => !!l.hidden && !l.deleted && String(l.name ?? "").length >= 2);

/** The hidden loan an entry belongs to: its own, its card EMI's, or the one its plan item is for. */
function loanOf(x: X, all: (c: string) => Rec[], hid: (L & { name: string })[]): string | null {
  const [kind, id] = String(x.link ?? "").split("|")[0]!.split(":");
  const own = hid.find((l) => l.id === x.loanId || l.id === x.cemi || ((kind === "l" || kind === "p") && l.id === id));
  if (own) return own.name;
  const r = kind === "r" ? (all("recurring") as X[]).find((z) => z.id === id) : undefined;
  return r ? hid.find((l) => String(r.name ?? "").includes(l.name))?.name ?? null : null;
}

/** What a screen showing masked names is about to save, with the real names put back (`all` reads the stored records). */
export function unmask<T extends { c: string; r: Rec }>(ops: T[], all: (c: string) => Rec[]): T[] {
  const hid = hiddenLoans(all);
  if (!hid.length || !ops.some((o) => o.c === "loans" || o.c === "txns" || o.c === "recurring")) return ops;
  const text = (now: unknown, was: unknown, own: string | null): unknown => {
    if (typeof now !== "string" || !now.includes(MASK)) return now;
    const old = String(was ?? "");
    if (now === hid.reduce((x, l) => x.split(l.name).join(MASK), old)) return old;   // not touched
    const nm = hid.find((l) => old.includes(l.name))?.name ?? own;   // edited around the name
    return nm ? now.split(MASK).join(nm) : now;
  };
  return ops.map((o) => {
    const was = all(o.c).find((z) => z.id === o.r.id) as (L & X) | undefined;
    if (o.c === "loans") {
      const l = o.r as L;
      if (!was || !was.hidden) return o;
      const r: L = { ...l, ...(l.name === MASK ? { name: was.name } : {}), ...(!l.lender && was.lender ? { lender: was.lender } : {}), ...(!l.notes && was.notes ? { notes: was.notes } : {}) };
      if (l.bank && was.bank && l.bank.lender === "Bank" && was.bank.lender !== undefined) r.bank = { ...l.bank, lender: was.bank.lender };
      return { ...o, r };
    }
    const f = o.c === "txns" ? "note" : o.c === "recurring" ? "name" : null, x = o.r as X;
    if (!f || !String(x[f] ?? "").includes(MASK)) return o;
    return { ...o, r: { ...x, [f]: text(x[f], was?.[f], loanOf(x, all, hid)) } as Rec };
  });
}

/** Entries saved as "Other loan" before 23 Dec 2026: the name put back where the entry says which loan it is. */
export function repairNames(all: (c: string) => Rec[]): { c: string; r: Rec }[] {
  const hid = hiddenLoans(all);
  if (!hid.length || (all("loans") as L[]).some((l) => !l.deleted && l.name === MASK)) return [];
  return (all("txns") as X[]).flatMap((t) => { const nm = !t.deleted && t.note?.includes(MASK) ? loanOf(t, all, hid) : null; return nm ? [{ c: "txns", r: { ...t, note: t.note!.split(MASK).join(nm) } as Rec }] : []; });
}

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
