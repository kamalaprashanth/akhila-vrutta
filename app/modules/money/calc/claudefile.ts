/**
 * The Money copy the owner shares with Claude, and the file of changes that comes back (approved mockups, 27 Dec 2026). Pure.
 * The copy is made from a short list of fields, so nothing else can slip in. Coming back, only listed changes to entries are
 * read: nothing is replaced as a whole, an entry changed in the app since the copy was made is left alone, and an account
 * whose balance wouldn't be the bank's is held back with everything that touches it.
 */
import { accEff, openDateOf, type Account } from "./accounts.ts";
import type { BTxn } from "./bankmatch.ts";
import { num, type MoneyData, type Paise, type Rec } from "./data.ts";
import type { Day } from "./dates.ts";
import { restore, type Hider, type Who } from "./hidewords.ts";

export interface BankEnd { to: Day; bal: Paise }
export interface Help { who: Who; banks: Record<string, BankEnd> }
export const helpOf = (d: MoneyData): Help => { try { const x = JSON.parse(String(d.byId<Rec & { v?: string }>("settings", "claudehelp")?.v ?? "")) as Help; return { who: { people: [...x.who.people], firms: [...x.who.firms] }, banks: { ...x.banks } }; } catch { return { who: { people: [], firms: [] }, banks: {} }; } };
export const helpRec = (h: Help, now: number): Rec => ({ id: "claudehelp", v: JSON.stringify(h), updatedAt: now } as Rec);

type Cat = Rec & { name?: string; kind?: string; parentId?: string | null };
type Loan = Rec & { name?: string; kind?: string; closedOn?: string; lender?: string };
const R = (p: unknown): number => Math.round(num(p)) / 100, P = (r: number): Paise => Math.round(r * 100);
/** An entry whose kind or shape other things depend on: it can be corrected, not split or turned into something else. */
const whole = (t: BTxn): boolean => t.type === "loan" || t.type === "investment" || num(t.units) !== 0 || !!t.key || !!t.link || !!t.funds?.length || !!t.parts?.length || !!t.split || t.sale === true;

/* ---------- the copy ---------- */
export const HOW = [
  "This is a copy of the owner's entries for matching with bank statements (separate Excel files). Amounts are rupees. Dates are yyyy-mm-dd.",
  "\"Person 1\", \"Employer 1\" stand for the same name in every file. \"Hidden\" is something taken out, often the owner's own name. Never guess what they stand for.",
  "Goal: every statement line is one entry with the bank's date and amount, and each account's balance on the statement's last day equals the bank's.",
  "Answer with one JSON file: {\"app\":\"Akhila Vrutta\",\"kind\":\"claude-changes\",\"v\":1,\"made\":<the same made as here>,\"changes\":[...]}. List only what changes.",
  "{\"do\":\"edit\",\"id\":..,\"set\":{date,amount,category,account,to,note,type}} with only the fields that change.",
  "{\"do\":\"split\",\"id\":..,\"into\":[{date,amount,category,note}, ...]} when one entry covers several lines (two or more parts).",
  "{\"do\":\"add\",\"date\":..,\"type\":\"expense|income|transfer\",\"amount\":..,\"account\":..,\"to\":.. (transfer only),\"category\":..,\"note\":..}. Put \"old\":true when it's from before the account's balance starts (startsOn).",
  "{\"do\":\"remove\",\"id\":..} only for a clear double. Ask about anything unclear instead of guessing.",
  "Use ids from this file for id, account, to and category. A category's kind must fit the entry's type. Amounts are positive; a refund of spending is an expense with a negative amount.",
  "Entries marked keep can be corrected but not split, removed or given another type. Entries marked old don't move the balance. Money between two of the owner's accounts is one transfer, not two entries.",
];
export function copyFor(d: MoneyData, h: Hider, from: Day, made: number): { file: Record<string, unknown>; entries: number; notes: string[] } {
  const drop = <T extends object>(o: T): T => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined || o[k] === "" || o[k] === false) delete o[k]; return o; };
  const T = d.live<BTxn>("txns").filter((t) => t.type !== "carry" && (t.date ?? "") >= from && (t.date ?? "") <= d.today).sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.id.localeCompare(b.id));
  const L = d.live<Loan>("loans").map((l) => drop({ id: l.id, name: ["family", "hybrid"].includes(String(l.kind)) && h.rules.people ? h.label(h.name(String(l.name ?? "Loan")), "person") : h.name(String(l.name ?? "Loan")), closed: !!l.closedOn }));
  const notes: string[] = [];
  const txns = T.map((t) => { const note = t.note ? h.note(String(t.note)) : ""; if (note) notes.push(note);
    return drop({ id: t.id, date: t.date, type: t.type, amount: R(t.amount), account: t.accountId, to: t.toAccountId, category: t.categoryId, note, act: t.act, loan: t.loanId, investment: t.instrument, noBalance: !!t.paidBy, old: !!t.hist, keep: whole(t) }); });
  const before = new Date(Date.parse(from) - 864e5).toISOString().slice(0, 10);
  return { entries: T.length, notes, file: { app: "Akhila Vrutta", kind: "claude-copy", v: 1, made, from, to: d.today, how: HOW,
    accounts: d.live<Account>("accounts").map((a) => drop({ id: a.id, name: h.name(String(a.name ?? "Account")), type: a.type, startsOn: openDateOf(a) ?? undefined, balanceBefore: R(balOn(d, a.id, null, before)), balanceNow: R(balOn(d, a.id, null, d.today)) })),
    categories: d.live<Cat>("categories").map((c) => drop({ id: c.id, name: h.name(String(c.name ?? "Category")), kind: c.kind ?? "expense", under: c.parentId ?? undefined })), loans: L, txns } };
}

/* ---------- what comes back ---------- */
export type Kind = "split" | "amount" | "add" | "category" | "remove" | "other";
export interface Change { i: number; kind: Kind; was: BTxn | null; now: BTxn[]; accs: string[]; id: string }
export interface Back { changes: Change[]; bad: string[]; newer: number; done: number }
type Raw = Record<string, unknown>;
const obj = (x: unknown): x is Raw => !!x && typeof x === "object" && !Array.isArray(x);
const CAN: Record<string, string[]> = { edit: ["do", "id", "set"], split: ["do", "id", "into"], add: ["do", "date", "type", "amount", "account", "to", "category", "note", "old"], remove: ["do", "id"] };

/** Reads the file: throws when it isn't one, and lists what can't be used. */
export function readBack(d: MoneyData, j: unknown, who: Who): Back {
  if (!obj(j)) throw new Error("This isn't a file from Claude.");
  if (j.kind === "claude-copy") throw new Error("This is the Money copy you downloaded, not the file Claude gives back.");
  if (j.kind !== "claude-changes" || !Array.isArray(j.changes)) throw new Error("This isn't a file of changes from Claude.");
  if (j.v !== 1) throw new Error("This file is for another version of the app.");
  const made = Number(j.made); if (!Number.isFinite(made) || made < Date.UTC(2026, 0, 1)) throw new Error("This file doesn't say which Money copy it's for. Ask Claude to add it.");
  const out: Back = { changes: [], bad: [], newer: 0, done: 0 }, used = new Set<string>(), low = "2000-01-01";
  const acc = (v: unknown): string | null => (typeof v === "string" && d.live<Account>("accounts").some((a) => a.id === v) ? v : null);
  const day = (v: unknown): Day | null => (typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && v >= low && v <= d.today && !isNaN(Date.parse(v)) && new Date(Date.parse(v)).toISOString().slice(0, 10) === v ? v : null);
  const amt = (v: unknown): Paise | null => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e10 && P(v) !== 0 ? P(v) : null);
  /** The fields asked for, checked, put on an entry; a string says what's wrong. */
  const fill = (t: BTxn, s: Raw, fresh: boolean): BTxn | string => {
    const n: BTxn = { ...t }; for (const k of Object.keys(s)) if (!["date", "amount", "category", "account", "to", "note", "type"].includes(k)) return `has "${k.slice(0, 20)}", which can't be changed`;
    if ("type" in s && s.type !== t.type) { if (!["expense", "income", "transfer"].includes(String(s.type))) return "has an unknown type"; if (!fresh && whole(t)) return "can't become another type"; n.type = String(s.type); if (n.type === "transfer") delete n.categoryId; else delete n.toAccountId; }
    if ("date" in s) { const v = day(s.date); if (!v) return "has a date that isn't right"; n.date = v; }
    if ("amount" in s) { const v = amt(s.amount); if (v === null || (v < 0 && n.type !== "expense")) return "has an amount that isn't right"; n.amount = v; }
    if ("account" in s) { const v = acc(s.account); if (!v) return "names an account that isn't here"; n.accountId = v; }
    if ("to" in s && s.to) { const v = acc(s.to); if (!v || n.type !== "transfer") return "names an account that isn't here"; n.toAccountId = v; }
    if ("category" in s && s.category) { const c = d.byId<Cat>("categories", String(s.category)); if (!c || c.deleted || (n.type !== "expense" && n.type !== "income") || (c.kind ?? "expense") !== n.type) return "has a category that doesn't fit"; n.categoryId = c.id; }
    if (n.type !== t.type && (n.type === "expense" || n.type === "income") && !("category" in s)) delete n.categoryId;
    if (n.type === "transfer" && (!n.toAccountId || n.toAccountId === n.accountId)) return "is a transfer without two accounts";
    if ("note" in s && typeof s.note === "string") { const v = restore(s.note.slice(0, 500), who); if (v) n.note = v; }
    return n;
  };
  const F = ["type", "date", "amount", "accountId", "toAccountId", "categoryId", "note"] as const, same = (a: BTxn, b: BTxn): boolean => F.every((k) => (a[k] ?? "") === (b[k] ?? ""));
  j.changes.forEach((c0: unknown, i: number) => {
    const no = (why: string): void => { out.bad.push(`Change ${i + 1} ${why}`); };
    if (!obj(c0)) return no("can't be read"); const op = String(c0.do), can = CAN[op]; if (!can) return no("isn't a kind the app knows");
    const extra = Object.keys(c0).find((k) => !can.includes(k)); if (extra) return no(`has "${extra.slice(0, 20)}", which the app doesn't know`);
    const id = (k: number): string => `cl${made.toString(36)}-${i}-${k}`, put = (kind: Kind, was: BTxn | null, now: BTxn[]): void => { out.changes.push({ i, kind, was, now, id: was?.id ?? now[0]!.id, accs: [...new Set([was, ...now].flatMap((t) => (t ? [t.accountId, t.toAccountId] : [])).filter((x): x is string => !!x))] }); };
    if (op === "add") {
      const had = d.byId("txns", id(0)); if (had) { if (had.deleted) out.newer++; else out.done++; return; }
      const { do: _d, old, ...s } = c0; void _d; if (!("date" in s && "type" in s && "amount" in s && "account" in s)) return no("is missing its date, type, amount or account");
      const n = fill({ id: id(0), type: "", date: "", amount: 0 } as unknown as BTxn, s, true); if (typeof n === "string") return no(n); const od = openDateOf(d.byId<Account>("accounts", n.accountId!)!); if (old === true || (od && n.date! < od)) n.hist = true; return put("add", null, [n]);
    }
    const t = typeof c0.id === "string" ? d.byId<BTxn & { updatedAt?: number }>("txns", c0.id) : undefined;
    if (!t || t.type === "carry") return no("is for an entry that isn't here");
    if (used.has(t.id)) return no("is for an entry that another change already covers"); used.add(t.id);
    const cut = op === "split" ? d.byId("txns", id(1)) : undefined; if (cut) { if (cut.deleted) out.newer++; else out.done++; return; }
    if (t.deleted) { if (op === "remove") out.done++; else out.newer++; return; }
    const late = num(t.updatedAt) > made;
    if (op === "remove") { if (whole(t)) return no("would remove a loan, investment or planned entry"); if (late) { out.newer++; return; } return put("remove", t, [{ ...t, deleted: true } as BTxn]); }
    if (op === "edit") {
      if (!obj(c0.set)) return no("doesn't say what to change"); const n = fill(t, c0.set, false); if (typeof n === "string") return no(n);
      if (same(n, t)) { out.done++; return; } if (late) { out.newer++; return; }
      const sum = n.amount !== t.amount; return put(sum ? "amount" : n.categoryId !== t.categoryId && n.type === t.type && n.date === t.date && n.accountId === t.accountId ? "category" : "other", t, [n]);
    }
    if (!Array.isArray(c0.into) || c0.into.length < 2 || c0.into.length > 60) return no("isn't split into two or more"); if (whole(t)) return no("would split a loan, investment or planned entry"); if (late) { out.newer++; return; }
    const parts: BTxn[] = [];
    for (const [k, s] of (c0.into as unknown[]).entries()) { if (!obj(s) || !("date" in s && "amount" in s) || Object.keys(s).some((q) => !["date", "amount", "category", "note"].includes(q))) return no("has a part without its date and amount"); const n = fill(t, s, false); if (typeof n === "string") return no(n); if (k) { n.id = id(k); delete n.splitOf; delete n.bank; } parts.push(n); }
    put("split", t, parts);
  });
  return out;
}

/** An account's balance at the end of a day, with changes in. */
export function balOn(d: MoneyData, acc: string, W: Map<string, BTxn> | null, day: Day): Paise {
  let b = num(d.byId<Account>("accounts", acc)?.opening); const go = (t: BTxn): void => { if (!t.deleted && !t.paidBy && !t.hist && (t.date ?? "") <= day) b += accEff(acc, t); }, seen = new Set<string>();
  for (const t of d.live<BTxn>("txns")) { seen.add(t.id); go(W?.get(t.id) ?? t); }
  if (W) for (const t of W.values()) if (!seen.has(t.id)) go(t);
  return Math.round(b);
}
export interface Seen { acc: string; bank: BankEnd | null; was: Paise; now: Paise; ok: boolean }
export interface Result { use: Change[]; held: Change[]; accounts: Seen[] }
/** Which changes can be saved: an account that wouldn't equal its bank is held back, with everything that touches it. */
export function settleBack(d: MoneyData, B: Back, banks: Record<string, BankEnd>): Result {
  const at = (a: string): Day => banks[a]?.to ?? d.today, all = [...new Set(B.changes.flatMap((c) => c.accs))], map = (cs: Change[]): Map<string, BTxn> => new Map(cs.flatMap((c) => c.now.map((t) => [t.id, t] as const)));
  const full = map(B.changes), fits = (a: string, W: Map<string, BTxn>): boolean => !banks[a] || Math.abs(balOn(d, a, W, at(a)) - banks[a].bal) < 1;
  const accounts = all.map((a): Seen => ({ acc: a, bank: banks[a] ?? null, was: balOn(d, a, null, at(a)), now: balOn(d, a, full, at(a)), ok: fits(a, full) }));
  const stop = new Set(accounts.filter((x) => !x.ok).map((x) => x.acc)); let use = B.changes.filter((c) => !c.accs.some((a) => stop.has(a)));
  // without a held-back account's transfers, another one may no longer fit
  for (;;) { const W = map(use), next = all.find((a) => !stop.has(a) && !fits(a, W)); if (!next) break; stop.add(next); use = use.filter((c) => !c.accs.includes(next)); }
  for (const x of accounts) if (stop.has(x.acc)) x.ok = false;
  const on = new Set(use); return { use, held: B.changes.filter((c) => !on.has(c)), accounts };
}
export function writesFor(d: MoneyData, use: Change[], stamp: number): { ops: { c: string; r: Rec }[]; was: Rec[]; add: string[] } {
  const was: Rec[] = [], add: string[] = [], ops: { c: string; r: Rec }[] = [];
  for (const c of use) for (const t of c.now) { const old = d.byId<BTxn>("txns", t.id); if (old) was.push(old); else add.push(t.id); ops.push({ c: "txns", r: { ...t, updatedAt: stamp } as Rec }); }
  return { ops, was, add };
}
