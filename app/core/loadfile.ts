/** Loading a data file (approved 31 Dec 2026): what a "Download data" file would change here, for the check page. Nothing here writes. */
import type { Rec } from "./store.ts";

export interface Change { c: string; name: string; note: string; isNew: boolean; r: Rec }
export interface FileCheck { ops: { c: string; id: string; r: Rec }[]; groups: { label: string; added: number; changed: number; gone: number; same: number; show: Change[] }[]; made: string; changes: number }
const LABEL: [string, string][] = [["txns", "Entries"], ["accounts", "Accounts and cards"], ["loans", "Loans"], ["holdings", "Investments"], ["trades", "Purchases and sales"], ["recurring", "Bills and regular items"], ["goals", "Goals"], ["categories", "Categories"], ["props", "Properties"], ["propItems", "Property payments"]];
/** One of each, for a record with no name of its own. */
const ONE: Record<string, string> = { txns: "Entry", accounts: "Account or card", loans: "Loan", holdings: "Investment", trades: "Purchase or sale", recurring: "Bill or regular item", goals: "Goal", categories: "Category", props: "Property", propItems: "Property payment" };
type Any = Rec & { name?: string; note?: string; date?: string; amount?: number; deleted?: boolean };
/** `writes`: what merging the file writes (the newer copy of each record wins). `now`: what's here. `inFile`: how many of each kind the file has. `money`: an amount in words. */
export function checkFile(writes: { c: string; r: Rec }[], now: (c: string) => Rec[], inFile: (c: string) => number, made: string, money: (p: number) => string): FileCheck {
  const by = new Map<string, { c: string; r: Rec }[]>(); for (const w of writes) by.set(w.c, [...(by.get(w.c) ?? []), w]);
  const kinds = [...new Set([...LABEL.map(([c]) => c), ...by.keys()])], names = new Map(LABEL), other = { label: "Other settings", added: 0, changed: 0, gone: 0, same: 0, show: [] as Change[] }, groups: FileCheck["groups"] = [];
  for (const c of kinds) {
    const w = by.get(c) ?? [], here = new Map(now(c).map((r) => [r.id, r as Any])), g = names.has(c) ? { label: names.get(c)!, added: 0, changed: 0, gone: 0, same: 0, show: [] as Change[] } : other;
    for (const x of w) { const r = x.r as Any, was = here.get(r.id), isNew = !was || !!was.deleted; if (r.deleted) { if (!isNew) g.gone++; continue; } if (isNew) g.added++; else g.changed++;
      if (g.show.length < 5) g.show.push({ c, r, isNew, name: String(r.name ?? r.note ?? (r as { sym?: string }).sym ?? "").trim() || (r as { instrument?: string }).instrument || ONE[c] || "Setting", note: [r.date ? new Date(`${r.date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "", typeof r.amount === "number" && c === "txns" ? money(r.amount) : ""].filter(Boolean).join(", ") }); }
    g.same += Math.max(0, inFile(c) - w.length); if (g !== other && (inFile(c) || w.length)) groups.push(g);
  }
  if (other.added + other.changed + other.gone + other.same) groups.push(other);
  return { ops: writes.map((w) => ({ c: w.c, id: w.r.id, r: w.r })), groups, made, changes: groups.reduce((a, g) => a + g.added + g.changed + g.gone, 0) };
}
