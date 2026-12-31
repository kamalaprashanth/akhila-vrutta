/**
 * Matching an account's entries with its bank statement (approved mockups, 27 Dec 2026). Pure: works out what fits, and the
 * writes for what the owner chose. Every line ends up as one entry: the same, split out of one that covered several, corrected
 * to the bank's amount, or added. Nothing is removed unless chosen. Loans keep their state: their entries are only linked.
 * Older entries (before the account's starting balance) never move the balance, and what's added there is marked the same way.
 */
import { accEff, isHist, openDateOf, type Account, type BalTxn } from "./accounts.ts";
import { names, who, type Line } from "./bankread.ts";
import { MoneyData, num, type Paise, type Rec, type Txn } from "./data.ts";
import type { Day } from "./dates.ts";

export interface BTxn extends BalTxn { categoryId?: string; note?: string; tags?: string[]; instrument?: string; units?: number; funds?: unknown[]; parts?: unknown[]; splitOf?: string; link?: string; atom?: string; split?: unknown; bank?: Record<string, string>; sale?: boolean }
export const daysApart = (a: Day, b: Day): number => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

/* ---------- what the owner chose ---------- */
export type Kind = "expense" | "income" | "transfer" | "investment";
export interface AddAs { kind: Kind; cat?: string; acc?: string; hold?: string; off?: boolean }
export interface Choices {
  /** Entries said not to be a sum of lines, or line pairs said not to be the same payment. */
  no?: string[];
  /** Accepted splits: entry → its lines, with their categories. */
  split?: Record<string, { ks: string[]; cats: Record<string, string> }>;
  /** Accepted groups are the owner's own pick of lines ("choose the lines"). */
  fixed?: boolean; added?: boolean;
  add?: Record<string, AddAs>;
  only?: Record<string, string>;   // "remove" | "keep" | "acc:<id>"
}
export interface SplitP { t: BTxn; ks: string[]; clear: boolean; diff: Paise }
export interface FixP { t: BTxn; k: string; date: boolean }
export interface Plan {
  lines: Line[]; byK: Map<string, Line>;
  /** Line → the entries that are it (several when one payment is split across categories). */
  same: Map<string, BTxn[]>;
  /** Loan, SIP and planned entries that cover several lines: linked as they are. */
  group: { t: BTxn; ks: string[] }[];
  splits: SplitP[]; fixes: FixP[]; missing: Line[]; only: BTxn[]; twin: Map<string, BTxn>;
  /** Kept entries from the last days: the bank hasn't shown them yet, so they don't count against its balance. */
  later?: Set<string>;
}
const abs = Math.abs;
/** An entry that can't be cut into pieces without losing something (a loan's EMI, a SIP's units, borrowed money…). */
const whole = (t: BTxn): boolean => t.type === "loan" || num(t.units) !== 0 || !!t.key || !!t.link || !!t.funds?.length || !!t.parts?.length || !!t.split || t.sale === true;
const fixed = (t: BTxn): boolean => !!t.funds?.length || !!t.parts?.length || !!t.split;

/** Up to `most` ways to make `target` from the items (indexes), each of at least two; the work is capped. */
function sums(target: number, a: number[], size: number, most = 3): number[][] {
  const o = a.map((v, i) => [v, i] as const).filter(([v]) => v < target).sort((x, y) => y[0] - x[0]), rest = o.map(() => 0); for (let i = o.length - 1, s = 0; i >= 0; i--) rest[i] = s += o[i]![0];
  const out: number[][] = [], pick: number[] = []; let work = 60000;
  const go = (i: number, left: number): void => {
    if (left === 0) { if (pick.length > 1) out.push([...pick]); return; }
    if (i >= o.length || pick.length >= size || rest[i]! < left || --work < 0) return;
    for (let j = i; j < o.length && out.length < most && work > 0; j++) { if (rest[j]! < left) return; if (o[j]![0] > left) continue; pick.push(o[j]![1]); go(j + 1, left - o[j]![0]); pick.pop(); }
  };
  go(0, target); return work < 0 && out.length === 1 ? [out[0]!, out[0]!] : out;   // not all looked at: not certain
}

/* ---------- a line's likely category ---------- */
export interface Learned extends Rec { cats?: string }   // JSON: shop → category
const catsOf = (d: MoneyData): Record<string, string> => d.memo("bankcats", () => { try { return JSON.parse(String(d.byId<Learned>("settings", "bankcats")?.cats ?? "{}")) as Record<string, string>; } catch { return {}; } });
type Cat = Rec & { name?: string; kind?: string; parentId?: string | null };
const vote = (m: Map<string, number>): string => { const s = [...m].sort((a, b) => b[1] - a[1]); return s[0] && (s.length === 1 || s[0][1] > s[1]![1]) ? s[0][0] : ""; };
/** The category a line most likely has: remembered for this shop, from its matched payments, from past notes, or by its words. */
export function guessCat(d: MoneyData, l: Line, near?: Map<string, Map<string, number>>): string {
  const w = who(l.text), kind = l.amt > 0 ? "income" : "expense", good = (id: string | undefined): boolean => { const c = id ? d.byId<Cat>("categories", id) : undefined; return !!c && !c.deleted && (c.kind ?? "expense") === kind; };
  const k = catsOf(d)[`${kind[0]}:${w}`]; if (w && good(k)) return k!;
  const n = w ? near?.get(`${kind[0]}:${w}`) : undefined; if (n) { const v = vote(n); if (good(v)) return v; }
  const by = (re: RegExp): string => d.live<Cat>("categories").find((c) => c.kind === kind && re.test(String(c.name)))?.id ?? "";
  if (kind === "income") { if (/\bint(erest)?\b|int\.?\s?p(ai)?d|credit interest/i.test(l.text)) { const c = by(/interest/i); if (c) return c; } if (/salary|payroll/i.test(l.text)) { const c = by(/salary/i); if (c) return c; } if (/dividend|\bdiv\b/i.test(l.text)) { const c = by(/dividend/i); if (c) return c; } }
  const first = names(l.text).find((x) => x.length > 3); if (!first) return "";
  return d.memo(`bankguess:${kind}:${first}`, () => { const m = new Map<string, number>(); for (const t of d.live<BTxn>("txns")) if (t.type === kind && t.categoryId && String(t.note ?? "").toLowerCase().includes(first)) m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + 1); const v = vote(m); return good(v) ? v : ""; });
}

/* ---------- matching ---------- */
export function match(d: MoneyData, acc: string, lines: Line[], ch: Choices = {}): Plan {
  const byK = new Map(lines.map((l) => [l.k, l])), P: Plan = { lines, byK, same: new Map(), group: [], splits: [], fixes: [], missing: [], only: [], twin: new Map() };
  if (!lines.length) return P;
  const no = new Set(ch.no ?? []), from = lines[0]!.d, to = lines[lines.length - 1]!.d;
  const E = d.live<BTxn>("txns").filter((t) => t.type !== "carry" && !t.paidBy && accEff(acc, t) !== 0 && daysApart(t.date ?? "", from) >= -5 && daysApart(t.date ?? "", to) <= 31).sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  const eff = new Map(E.map((t) => [t.id, accEff(acc, t)])), left = new Set(lines.map((l) => l.k)), free = new Set(E.map((t) => t.id)), T = new Map(E.map((t) => [t.id, t]));
  const near = new Map<string, Map<string, number>>();
  const learn = (l: Line, t: BTxn): void => { const w = who(l.text); if (!w || !t.categoryId || (t.type !== "expense" && t.type !== "income")) return; const k = `${l.amt > 0 ? "i" : "e"}:${w}`, m = near.get(k) ?? new Map<string, number>(); m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + 1); near.set(k, m); };
  const take = (l: Line, ts: BTxn[]): void => { P.same.set(l.k, ts); left.delete(l.k); for (const t of ts) { free.delete(t.id); if (ts.length === 1) learn(l, t); } };
  const L = (): Line[] => lines.filter((l) => left.has(l.k)), F = (): BTxn[] => E.filter((t) => free.has(t.id));

  // linked in an earlier check, and still the same
  const linked = new Map<string, BTxn[]>();
  for (const t of E) { const k = t.bank?.[acc]; if (!k) continue; const ks = k.split("\n"); if (ks.length > 1) { if (ks.every((x) => left.has(x)) && abs(ks.reduce((a, x) => a + byK.get(x)!.amt, 0) - eff.get(t.id)!) < 1) { P.group.push({ t, ks }); ks.forEach((x) => left.delete(x)); free.delete(t.id); } } else if (left.has(k)) linked.set(k, [...(linked.get(k) ?? []), t]); }
  for (const [k, ts] of linked) if (abs(ts.reduce((a, t) => a + eff.get(t.id)!, 0) - byK.get(k)!.amt) < 1) take(byK.get(k)!, ts);
  // chosen splits first: their lines are spoken for
  for (const [id, s] of Object.entries(ch.split ?? {})) { const t = T.get(id); if (t && free.has(id) && s.ks.length && s.ks.every((k) => left.has(k))) { P.splits.push({ t, ks: s.ks, clear: true, diff: s.ks.reduce((a, k) => a + byK.get(k)!.amt, 0) - eff.get(id)! }); s.ks.forEach((k) => left.delete(k)); free.delete(id); } }

  // the same amount, nearest day first
  const odd = (l: Line, t: BTxn): boolean => { if (!t.categoryId || (t.type !== "expense" && t.type !== "income")) return false; const g = guessCat(d, l, near); return !!g && g !== t.categoryId; };
  const exact = (max: number, alone: boolean, agree = false): void => {
    const by = new Map<number, Line[]>(); for (const l of L()) by.set(l.amt, [...(by.get(l.amt) ?? []), l]);
    const pairs: { l: Line; t: BTxn; n: number; s: number }[] = [];
    for (const t of F()) { const c = (by.get(eff.get(t.id)!) ?? []).filter((l) => abs(daysApart(l.d, t.date ?? "")) <= max && !no.has(`${t.id}|${l.k}`) && !(agree && odd(l, t))); if (alone && c.length !== 1) continue; for (const l of c) pairs.push({ l, t, n: abs(daysApart(l.d, t.date ?? "")), s: names(l.text).some((w) => String(t.note ?? "").toLowerCase().includes(w)) ? 0 : 1 }); }
    for (const { l, t } of pairs.sort((a, b) => a.n - b.n || a.s - b.s || a.l.k.localeCompare(b.l.k))) if (left.has(l.k) && free.has(t.id)) { if (alone) { P.fixes.push({ t, k: l.k, date: true }); left.delete(l.k); free.delete(t.id); } else take(l, [t]); }
  };
  // (a day or two off and a shop of another category: left for last, it may be part of a sum or a rounded one)
  exact(1, false); exact(3, false, true);
  // one payment kept as several entries on the same day (split across categories)
  for (const l of L()) {
    const c = F().filter((t) => abs(daysApart(t.date ?? "", l.d)) <= 1 && Math.sign(eff.get(t.id)!) === Math.sign(l.amt)); if (c.length < 2) continue;
    const g = new Map<string, BTxn[]>(); for (const t of c) if (t.splitOf) g.set(t.splitOf, [...(g.get(t.splitOf) ?? []), t]);
    const whole1 = [...g.values()].find((ts) => ts.length > 1 && abs(ts.reduce((a, t) => a + eff.get(t.id)!, 0) - l.amt) < 1); if (whole1) { take(l, whole1); continue; }
    const same = c.filter((t) => t.date === l.d), s = sums(abs(l.amt), same.map((t) => abs(eff.get(t.id)!)), 5, 2); if (s.length === 1) take(l, s[0]!.map((i) => same[i]!));
  }
  // one entry that covers several payments
  const cover = (t: BTxn, pool: Line[], size: number, sure: boolean): boolean => {
    const s = sums(abs(eff.get(t.id)!), pool.map((l) => abs(l.amt)), size, 3); if (!s.length) return false;
    const ks = s.map((q) => q.map((i) => pool[i]!)).sort((a, b) => a.length - b.length)[0]!.sort((a, b) => a.d.localeCompare(b.d)).map((l) => l.k);
    if (whole(t)) { if (!sure || s.length > 1) return false; P.group.push({ t, ks }); } else P.splits.push({ t, ks, clear: sure && s.length === 1, diff: 0 });
    ks.forEach((k) => left.delete(k)); free.delete(t.id); return true;
  };
  const side = (t: BTxn, lo: number, hi: number): Line[] => L().filter((l) => { const n = daysApart(l.d, t.date ?? ""); return n >= lo && n <= hi && Math.sign(l.amt) === Math.sign(eff.get(t.id)!); });
  const mayCover = (): BTxn[] => F().filter((t) => !no.has(t.id));
  const alike = (t: BTxn, p: Line[]): Line[] => (t.categoryId ? p.filter((l) => guessCat(d, l, near) === t.categoryId) : []);
  for (const t of mayCover()) cover(t, side(t, -1, 1), 8, true);
  for (const t of mayCover()) cover(t, alike(t, side(t, -31, 7)), 12, true);
  // a small difference: rounded when it was typed in (the rounder the entry, the further off it may be)
  {
    const near10 = (e: Paise): Paise => Math.min(50000, e % 5000 === 0 ? Math.max(2000, e * 0.1) : e % 1000 === 0 ? Math.max(1000, e * 0.05) : Math.max(200, e * 0.01));
    const pairs: { l: Line; t: BTxn; c: number }[] = [];
    for (const t of F()) if (!fixed(t)) { const e = eff.get(t.id)!; for (const l of side(t, -5, 5)) { const g = abs(l.amt - e); if (g < 1 || no.has(`${t.id}|${l.k}`) || g > near10(abs(e))) continue; if (odd(l, t) && g > abs(e) * 0.02) continue; pairs.push({ l, t, c: g / abs(e) + abs(daysApart(l.d, t.date ?? "")) * 0.02 - (names(l.text).some((w) => String(t.note ?? "").toLowerCase().includes(w)) ? 0.1 : 0) - (t.categoryId && guessCat(d, l, near) === t.categoryId ? 0.05 : 0) }); } }
    for (const { l, t } of pairs.sort((a, b) => a.c - b.c)) if (left.has(l.k) && free.has(t.id)) { P.fixes.push({ t, k: l.k, date: abs(daysApart(l.d, t.date ?? "")) > 3 }); left.delete(l.k); free.delete(t.id); }
  }
  for (const t of mayCover()) if (abs(eff.get(t.id)!) % 5000 === 0) cover(t, side(t, -7, 3), 6, false);
  exact(3, false); exact(10, true);
  for (const t of mayCover()) cover(t, side(t, -7, 3), 6, false);
  for (const t of mayCover()) cover(t, side(t, -31, 7), 3, false);
  // several of one kind that come close to an entry's round figure
  for (const t of mayCover()) if (!whole(t)) { const e = eff.get(t.id)!, a = alike(t, side(t, -31, 3)), s = a.reduce((x, l) => x + l.amt, 0); if (a.length > 1 && abs(s - e) <= abs(e) * 0.05) { P.splits.push({ t, ks: a.map((l) => l.k), clear: false, diff: s - e }); a.forEach((l) => left.delete(l.k)); free.delete(t.id); } }

  P.missing = L();
  P.only = F().filter((t) => (t.date ?? "") >= from && (t.date ?? "") <= to);
  // doubles: the same amount within 3 days, already matched
  const M = [...P.same.values()].flat(); for (const t of P.only) { const x = M.find((m) => eff.get(m.id) === eff.get(t.id) && abs(daysApart(m.date ?? "", t.date ?? "")) <= 3); if (x) P.twin.set(t.id, x); }
  P.splits.sort((a, b) => Number(b.clear) - Number(a.clear) || (a.t.date ?? "").localeCompare(b.t.date ?? "")); P.fixes.sort((a, b) => (a.t.date ?? "").localeCompare(b.t.date ?? ""));
  (P as Plan & { near?: typeof near }).near = near;
  return P;
}
export const catFor = (d: MoneyData, P: Plan, l: Line): string => guessCat(d, l, (P as Plan & { near?: Map<string, Map<string, number>> }).near);

/** What a missing line is added as, until the owner says otherwise. */
export function addAs(d: MoneyData, acc: string, P: Plan, l: Line, ch: Choices): AddAs {
  const c = ch.add?.[l.k]; if (c) return c;
  // one of the owner's own accounts named in the text, or the other side already there as income or spending
  const other = twinSide(d, acc, l); if (other) return { kind: "transfer", acc: other.accountId };
  const t = l.text.toLowerCase(), own = d.live<Account>("accounts").find((a) => a.id !== acc && a.type !== "loan" && String(a.name ?? "").length > 3 && /self|own|\bto\b|\bfrom\b|transfer|trf/i.test(t) && t.includes(String(a.name).toLowerCase().split(/\s+/)[0]!));
  if (own) return { kind: "transfer", acc: own.id };
  return { kind: l.amt > 0 ? "income" : "expense", cat: catFor(d, P, l) };
}
/** The same money entered on its own in another of your accounts: together they're one transfer. */
export const twinSide = (d: MoneyData, acc: string, l: Line): BTxn | undefined => d.live<BTxn>("txns").find((t) => t.accountId && t.accountId !== acc && t.type === (l.amt > 0 ? "expense" : "income") && !t.key && !t.bank?.[acc] && Number(accEff(t.accountId, t)) === -l.amt && abs(daysApart(t.date ?? "", l.d)) <= 2 && /transfer|self|own|moved|sent to|from (hdfc|sbi|icici|slice|unity)/i.test(`${t.note ?? ""} ${d.byId<Cat>("categories", t.categoryId ?? "")?.name ?? ""}`));

/* ---------- the balance ---------- */
/** The first line that moves the app's balance: after the line whose balance is the account's starting one, else by date. */
export function liveFrom(d: MoneyData, acc: string, lines: Line[]): number {
  const a = d.byId<Account>("accounts", acc), od = a ? openDateOf(a) : null, N = od ?? d.live<BTxn>("txns").filter((t) => t.type !== "carry" && !t.paidBy && !isHist(t) && accEff(acc, t) !== 0).reduce((m, t) => (!m || (t.date ?? "") < m ? t.date ?? "" : m), "");
  if (!N) return lines.length;
  const open = num(a?.opening); let best = -1, gap = 13;
  lines.forEach((l, i) => { if (l.bal !== null && abs(l.bal - open) < 1) { const n = abs(daysApart(l.d, N)); if (n < gap && l.d <= N) { gap = n; best = i; } } });
  if (best >= 0) return best + 1;
  if (lines[0]?.bal != null && abs(lines[0].bal - lines[0].amt - open) < 1 && lines[0].d >= N) return 0;
  const i = lines.findIndex((l) => l.d >= N); return i < 0 ? lines.length : i;
}
export interface After { ops: { c: string; r: Rec }[]; undo: { was: Rec[]; add: string[] }; now: Paise; after: Paise; /** Kept entries on their way to the bank: in the app's balance, not in `after`. */ later: Paise; bank: Paise | null; older: boolean; todo: number; from: { fixed: Paise; split: Paise; added: Paise; only: Paise }; firstBad: Day; spend: { cat: string; was: Paise; now: Paise }[] }
/** The writes for everything chosen, and the balance and spending they lead to. `id` makes new ids. */
export function outcome(d: MoneyData, acc: string, P: Plan, ch: Choices, id: () => string, stamp: number): After {
  const live = liveFrom(d, acc, P.lines), idx = new Map(P.lines.map((l, i) => [l.k, i])), end = P.lines[P.lines.length - 1]!, W = new Map<string, BTxn>(), was: Rec[] = [], add: string[] = [];
  const cur = (t: BTxn): BTxn => W.get(t.id) ?? t;
  const put = (t: BTxn, x: BTxn, touched = true): void => { if (!W.has(t.id) && touched) was.push(t); W.set(x.id, { ...x, updatedAt: stamp } as BTxn); };
  const tie = (t: BTxn, ks: string[]): BTxn => ({ ...t, bank: { ...t.bank, [acc]: ks.join("\n") } });
  const sized = (t: BTxn, v: Paise): Paise => Math.sign(num(t.amount) || 1) * abs(v);
  P.later = new Set(P.only.filter((t) => ch.only?.[t.id] === "keep" && daysApart(end.d, t.date ?? "") <= 4).map((t) => t.id));
  const now = tally(d, acc, P, new Map(), end.d), from = { fixed: 0, split: 0, added: 0, only: 0 }, step = (k: keyof typeof from): void => { const v = tally(d, acc, P, W, end.d); from[k] = v - last; last = v; }; let last = now;
  for (const [k, ts] of P.same) for (const t of ts) if (t.bank?.[acc] !== k) put(t, tie(t, [k]));
  for (const { t, ks } of P.group) if (t.bank?.[acc] !== ks.join("\n")) put(t, tie(t, ks));
  let todo = 0;
  for (const s of P.splits) {
    const c = ch.split?.[s.t.id]; if (!c) { todo++; continue; }
    s.ks.forEach((k, i) => {
      const l = P.byK.get(k)!, cat = c.cats[k] || s.t.categoryId, base: BTxn = { ...s.t, date: l.d, amount: sized(s.t, l.amt), ...(s.t.type === "expense" || s.t.type === "income" ? { categoryId: cat } : {}) };
      if (!i) { put(s.t, tie(base, [k])); return; }
      const n: BTxn = { ...base, id: id(), bank: { [acc]: k } }; delete n.splitOf; delete n.key; delete n.link;
      add.push(n.id); W.set(n.id, { ...n, updatedAt: stamp } as BTxn);
    });
  }
  step("split");
  if (P.fixes.length && !ch.fixed) todo += P.fixes.length;
  else for (const f of P.fixes) { const l = P.byK.get(f.k)!; put(f.t, tie({ ...f.t, amount: sized(f.t, l.amt), ...(f.date ? { date: l.d } : {}) }, [f.k])); }
  step("fixed");
  if (P.missing.length && !ch.added) todo += P.missing.length;
  else for (const l of P.missing) {
    const a = addAs(d, acc, P, l, ch); if (a.off) continue;
    const hist = idx.get(l.k)! < live, tw = a.kind === "transfer" ? twinSide(d, acc, l) : undefined;
    if (tw && tw.accountId === a.acc && !W.has(tw.id)) {   // both sides typed in: one transfer
      const x: BTxn = tie({ ...tw, type: "transfer", amount: abs(l.amt), accountId: l.amt < 0 ? acc : tw.accountId!, toAccountId: l.amt < 0 ? tw.accountId! : acc }, [l.k]); delete x.categoryId; put(tw, x); continue;
    }
    const n: BTxn = { id: id(), type: a.kind, date: l.d, amount: abs(l.amt), accountId: acc, note: niceName(l.text), bank: { [acc]: l.k } } as BTxn;
    if (hist) n.hist = true;
    if (a.kind === "transfer") { if (!a.acc) { todo++; continue; } if (l.amt < 0) n.toAccountId = a.acc; else { n.accountId = a.acc; n.toAccountId = acc; } }
    else if (a.kind === "investment") { const h = d.byId<Rec & { name?: string; instrument?: string; type?: string }>("holdings", a.hold ?? ""); if (!h) { todo++; continue; } n.instrument = String(h.instrument || h.name); (n as BTxn & { invType?: string }).invType = h.type; }
    else { n.type = a.kind; if (a.cat) n.categoryId = a.cat; if ((a.kind === "income") !== (l.amt > 0)) n.amount = -abs(l.amt); }   // a refund: spending that came back
    add.push(n.id); W.set(n.id, { ...n, updatedAt: stamp } as BTxn);
  }
  step("added");
  for (const t of P.only) {
    const c = ch.only?.[t.id]; if (!c) { todo++; continue; }
    if (c === "remove") put(t, { ...t, deleted: true } as BTxn);
    else if (c.startsWith("acc:")) { const to = c.slice(4); put(t, { ...cur(t), ...(t.type === "transfer" && t.toAccountId === acc ? { toAccountId: to } : { accountId: to }) }); }
  }
  step("only");
  const L = P.later; P.later = new Set(); const later = tally(d, acc, P, W, end.d) - last; P.later = L;
  // where the balance first goes wrong and stays wrong
  const day = new Map<Day, Paise>(); P.lines.forEach((l, i) => { if (i >= live && l.bal !== null) day.set(l.d, l.bal); });
  let firstBad = ""; const days = [...day.keys()].sort().reverse();
  for (const x of days) { if (abs(tally(d, acc, P, W, x) - day.get(x)!) < 1) break; firstBad = x; }
  const sum = (M: Map<string, BTxn> | null): Map<string, Paise> => { const o = new Map<string, Paise>(), go = (t: BTxn): void => { if (t.deleted || t.type !== "expense" || (t.date ?? "") < P.lines[0]!.d || (t.date ?? "") > end.d) return; const c = d.byId<Cat>("categories", t.categoryId ?? ""), top = c?.parentId && d.byId("categories", c.parentId) ? c.parentId : c?.id ?? ""; o.set(top, (o.get(top) ?? 0) + num(t.amount)); }; const seen = new Set<string>(); for (const t of d.live<BTxn>("txns")) { seen.add(t.id); go(M?.get(t.id) ?? t); } if (M) for (const t of M.values()) if (!seen.has(t.id)) go(t); return o; };
  const a = sum(null), b = sum(W), spend = [...new Set([...a.keys(), ...b.keys()])].map((cat) => ({ cat, was: a.get(cat) ?? 0, now: b.get(cat) ?? 0 })).filter((x) => abs(x.was - x.now) > 50).sort((x, y) => abs(y.now - y.was) - abs(x.now - x.was));
  return { ops: [...W.values()].map((r) => ({ c: "txns", r })), undo: { was, add }, now, after: last, later, bank: end.bal, older: live >= P.lines.length, todo, from, firstBad, spend };
}
/** The account's balance at the end of a day, with the changes in: a linked entry counts on its line's day. */
export function tally(d: MoneyData, acc: string, P: Plan, W: Map<string, BTxn>, day: Day): Paise {
  let b = num(d.byId<Account>("accounts", acc)?.opening); const at = new Map<string, Day>();
  for (const [k, ts] of P.same) for (const t of ts) at.set(t.id, P.byK.get(k)!.d);
  for (const f of P.fixes) at.set(f.t.id, P.byK.get(f.k)!.d);
  const go = (t: BTxn): void => { if (t.deleted || t.paidBy || t.hist || P.later?.has(t.id) || (at.get(t.id) ?? t.date ?? "") > day) return; b += accEff(acc, t); }, seen = new Set<string>();
  for (const t of d.live<BTxn>("txns")) { seen.add(t.id); go(W.get(t.id) ?? t); }
  for (const t of W.values()) if (!seen.has(t.id)) go(t);
  return b;
}
const niceName = (text: string): string => names(text).slice(0, 3).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ") || text.replace(/\s+/g, " ").slice(0, 40);
/** Shops and the category each got, to remember for next time. */
export function learned(d: MoneyData, P: Plan, ops: { r: Rec }[], acc: string): string {
  const m = { ...catsOf(d) };
  for (const { r } of ops) { const t = r as BTxn, l = P.byK.get(t.bank?.[acc] ?? ""), w = l ? who(l.text) : ""; if (l && w && !t.deleted && t.categoryId && (t.type === "expense" || t.type === "income")) m[`${t.type === "income" ? "i" : "e"}:${w}`] = t.categoryId; }
  return JSON.stringify(Object.fromEntries(Object.entries(m).slice(-600)));
}
/** Takes one bank's saved check back: entries changed since are left alone (counted in `kept`). */
export function undoOps(d: MoneyData, was: Rec[], add: string[], stamp: number, now: number): { ops: { c: string; r: Rec }[]; kept: number } {
  let kept = 0; const ops: { c: string; r: Rec }[] = [], same = (id: string): (Rec & { updatedAt?: number }) | null => { const x = d.byId<Rec & { updatedAt?: number }>("txns", id); if (!x) return null; if (x.updatedAt !== stamp) { kept++; return null; } return x; };
  for (const r of was) if (same(r.id)) ops.push({ c: "txns", r: { ...r, updatedAt: now } as Rec });
  for (const id of add) { const x = same(id); if (x && !x.deleted) ops.push({ c: "txns", r: { ...x, deleted: true, updatedAt: now } as Rec }); }
  return { ops, kept };
}
export type { Txn };
