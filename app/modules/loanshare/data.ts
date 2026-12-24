/**
 * Shared loans (approved mockups LoanShareOwner / LoanShareViewer, 10 Dec 2026): what someone you share a loan with
 * sees, worked out from your Money, and the income their app records for each repayment that reaches them.
 * Pure: no cloud, no page. Amounts in paise.
 */
import { addM, ymOf, type Day, type YM } from "../money/calc/dates.ts";
import { num, type BankPart, type Loan, type MoneyData, type Paise, type Txn } from "../money/calc/data.ts";
import { isEmiLike, loanSum, loanTx } from "../money/calc/loans.ts";
import { famPlan, paidMap } from "../money/calc/plan.ts";

/** One repayment that reached the person (paid back in person, or missed EMIs they covered and you repaid). */
export interface Pay { id: string; date: Day; amount: Paise; purpose?: string }
/** What the person sees: the same figures as your loan page, as of `asOf`. */
export interface LoanSnap {
  v: 1;
  /** the loan's name, and who shared it (their name as they gave it) */
  name: string; who: string;
  /** emi | family | hybrid | cardemi */
  kind: string;
  /** what the borrower still owes the person it's shared with (0 for a bank-only loan) */
  owed: Paise;
  /** all that's still owed (bank part included) */
  out: Paise;
  borrowed: Paise; repaid: Paise;
  /** Only the payments are shared (owner, 11 Dec 2026): never the bank part, part payments, plans or notes.
      Older snapshots may still carry these two; they are not shown. */
  bank?: unknown; next?: unknown;
  pays: Pay[];
  asOf: Day;
  /** (approved mockup, 19 Dec 2026) the money they gave, with dates; the repayment plan month by month; what was missed */
  given?: Pay[];
  plan?: PlanRow[];
  missed?: MissRow[];
  /** (approved mockup, 21 Dec 2026) a loan taken on the borrower's behalf (hybrid): the bank loan in the lender's name,
      what's left of it, and each EMI: paid by the lender (to repay them, or repaid on a day), paid by the borrower, or due */
  bankLoan?: { lender: string; principal: Paise; rate: number; emi: Paise; day: number | null; start: YM; end: YM | null; left: Paise };
  emis?: EmiRow[];
}
export interface EmiRow { ym: YM; amount: Paise; st: "lender" | "repaid" | "borrower" | "due"; on?: Day }
/** One month of the repayment plan: paid (on a date), missed, due this month, or later. */
export interface PlanRow { ym: YM; amount: Paise; st: "paid" | "missed" | "due" | "later"; on?: Day }
/** A missed planned repayment, or a bank EMI they paid for you (with the day you repaid it, if you have). */
export interface MissRow { ym: YM; amount: Paise; kind: "plan" | "emi"; repaid?: Day }

/** The repayment plan from its first month to its last: past months paid or missed, then famPlan's months ahead. */
export function planRows(d: MoneyData, l: Loan): PlanRow[] {
  const plans = l.plans ?? [];
  if (isEmiLike(String(l.kind ?? "emi")) || !plans.length) return [];
  const now = ymOf(d.today), paid = paidMap(d), out: PlanRow[] = [];
  const first = plans.map((p) => p.start).sort()[0]!;
  // a repayment added straight to the loan (not ticked off the plan) still counts for its month: never a false "Missed"
  const loose = new Map<YM, Txn[]>();
  for (const t of loanTx(d, l.id)) if (t.act === "repay" && t.part !== "bank" && t.date && !(t as Txn & { link?: string }).link) { const k = ymOf(t.date); loose.set(k, [...(loose.get(k) ?? []), t]); }
  for (let ym = first; ym < now; ym = addM(ym, 1)) for (const p of plans) {
    const hit = p.freq === "monthly" ? ym >= p.start && (!p.end || ym <= p.end) : ym === p.start;
    if (!hit) continue;
    const t = paid.get(`p:${l.id}:${p.id}|${ym}`) ?? loose.get(ym)?.shift();
    out.push(t ? { ym, amount: num(t.amount), st: "paid", on: t.date } : { ym, amount: num(p.amount), st: "missed" });
  }
  if (!l.closedOn) for (const f of famPlan(d, l)) {
    const t = paid.get(f.key) ?? loose.get(f.ym)?.shift();
    out.push(t ? { ym: f.ym, amount: num(t.amount), st: "paid", on: t.date } : { ym: f.ym, amount: f.amount, st: f.ym === now ? "due" : "later" });
  }
  return out;
}

/** The snapshot of one loan for sharing (null: the loan is gone). */
export function snapOf(d: MoneyData, loanId: string, who: string): LoanSnap | null {
  const l = d.byId<Loan & { name?: string }>("loans", loanId);
  if (!l || l.deleted) return null;
  const x = loanSum(d, l), emiOnly = isEmiLike(x.k);
  const pays: Pay[] = loanTx(d, l.id)
    .filter((t: Txn) => t.part !== "bank" && (t.act === "repay" || t.act === "catchup") && num(t.amount) > 0)
    .map((t) => { const pur = String((t as Txn & { sharePurpose?: string }).sharePurpose ?? "").trim(); return { id: t.id, date: t.date ?? "", amount: num(t.amount), ...(pur ? { purpose: pur } : {}) }; })
    .sort((a, b) => b.date.localeCompare(a.date));
  const given: Pay[] = emiOnly ? [] : loanTx(d, l.id)
    .filter((t: Txn) => t.part !== "bank" && t.act === "borrow" && num(t.amount) > 0)
    .map((t) => { const pur = String((t as Txn & { sharePurpose?: string }).sharePurpose ?? "").trim(); return { id: t.id, date: t.date ?? "", amount: num(t.amount), ...(pur ? { purpose: pur } : {}) }; })
    .sort((a, b) => a.date.localeCompare(b.date));
  const plan = planRows(d, l);
  const missed: MissRow[] = [
    ...plan.filter((r) => r.st === "missed").map((r): MissRow => ({ ym: r.ym, amount: r.amount, kind: "plan" })),
    ...x.mi.list.map((m): MissRow => ({ ym: m.ym, amount: m.amount, kind: "emi", ...(m.by?.date ? { repaid: m.by.date } : {}) })),
  ].sort((a, b) => b.ym.localeCompare(a.ym));
  // a loan taken on the borrower's behalf: the bank loan and its EMIs (the lender pays from their account; "missed" in
  // the borrower's books is the lender paying it, which is the arrangement, not a miss)
  let bankLoan: LoanSnap["bankLoan"], emis: EmiRow[] | undefined;
  const hyb = x.k === "hybrid" && x.b;
  if (hyb) {
    const b = x.b! as BankPart & { emi?: unknown; day?: number; lender?: string };
    bankLoan = { lender: String(b.lender ?? "Bank"), principal: num(b.principal), rate: x.rateNow, emi: x.emiNow || num(b.emi), day: b.day ?? null, start: String(b.start ?? ""), end: x.end, left: Math.max(0, Math.round(x.bank / 100) * 100) };
    const rows = new Map<YM, EmiRow>();
    for (const m of x.mi.list) rows.set(m.ym, m.by ? { ym: m.ym, amount: m.amount, st: "repaid", on: m.by.date } : { ym: m.ym, amount: m.amount, st: "lender" });
    for (const t of loanTx(d, l.id)) if (t.part === "bank" && t.act === "emi" && t.date) { const ym = (t as Txn & { ym?: YM }).ym ?? ymOf(t.date); if (!rows.has(ym)) rows.set(ym, { ym, amount: num(t.amount), st: "borrower", on: t.date }); }
    // the next EMI: this month's if not yet recorded and its day hasn't passed, else next month's
    if (!l.closedOn && x.bank > 50) {
      const now = ymOf(d.today), day = Number(d.today.slice(8)), nx = !rows.has(now) && (b.day == null || day <= b.day) ? now : addM(now, 1);
      if (!x.end || nx <= x.end) rows.set(nx, { ym: nx, amount: bankLoan.emi, st: "due" });
    }
    emis = [...rows.values()].sort((a, c) => c.ym.localeCompare(a.ym));
  }
  return {
    v: 1, name: String(l.name ?? "Loan"), who, kind: x.k,
    ...(given.length ? { given } : {}), ...(plan.length ? { plan } : {}),
    ...(hyb ? { bankLoan, emis } : missed.length ? { missed } : {}),
    ...(hyb && missed.some((m) => m.kind === "plan") ? { missed: missed.filter((m) => m.kind === "plan") } : {}),
    owed: emiOnly ? 0 : x.own.out + x.missed, out: x.out,
    borrowed: x.own.borrowed, repaid: x.own.repaid,
    pays, asOf: d.today,
  };
}

/** The one figure a loan shared with you shows, in the list and on its page alike (24 Dec 2026: the list left out the
 *  bank loan taken in your name). mine: it's owed to you, rather than what's left of their own bank loan. */
export function owedOn(s: LoanSnap): { amount: Paise; mine: boolean } {
  if (s.bankLoan) return { amount: s.bankLoan.left + s.owed, mine: true };
  return s.owed > 50 ? { amount: s.owed, mine: true } : { amount: s.out, mine: false };
}

/** The same snapshot without its date: what decides whether it needs sending again. */
export const snapKey = (s: LoanSnap): string => JSON.stringify({ ...s, asOf: "" });

/** A repayment as it should be: a real day (not in the future), an amount above zero and below ₹100 crore. What
 *  arrives comes from someone else's app, so anything else is left out (23 Dec 2026, Phase 2 review). */
const MAX_PAY = 100_00_00_000_00;
export function goodPay(p: unknown, today: Day): p is Pay {
  const x = p as Partial<Pay> | null;
  if (!x || typeof x !== "object" || typeof x.id !== "string" || !/^[\w.:-]{1,100}$/.test(x.id)) return false;
  if (typeof x.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x.date) || Number.isNaN(Date.parse(x.date)) || x.date < "2000-01-01" || Date.parse(x.date) > Date.parse(today) + 864e5) return false;
  return typeof x.amount === "number" && Number.isFinite(x.amount) && x.amount > 0 && x.amount <= MAX_PAY && (x.purpose === undefined || (typeof x.purpose === "string" && x.purpose.length <= 200));
}
/** Repayments not yet recorded as income on this side. */
export const newPays = (s: LoanSnap, got: readonly string[], today: Day): Pay[] => (Array.isArray(s.pays) ? s.pays : []).filter((p) => goodPay(p, today) && !got.includes(p.id)).slice(0, 500);

/** Repayments already in this person's Money that the other side has since changed or removed (24 Dec 2026): asked about,
 *  never changed by themselves. `kept`: what they chose to keep, until it changes again. */
export interface PayChange { pid: string; txn: Txn; now: Pay | null; mark: string }
export function changedPays(s: LoanSnap, sid: string, txns: readonly Txn[], kept: Readonly<Record<string, string>>, today: Day): PayChange[] {
  if (!Array.isArray(s.pays)) return [];
  const out: PayChange[] = [], pre = `${sid}:`;
  for (const t of txns) {
    const ref = String((t as Txn & { lnShare?: string }).lnShare ?? "");
    if (!ref.startsWith(pre)) continue;
    const pid = ref.slice(pre.length), p = s.pays.find((x) => x?.id === pid) ?? null;
    if (p && (!goodPay(p, today) || (p.amount === num(t.amount) && p.date === t.date))) continue;
    const mark = p ? `${p.date}|${p.amount}` : "gone";
    if (kept[pid] !== mark) out.push({ pid, txn: t, now: p, mark });
  }
  return out;
}

/** The income one repayment becomes in the receiver's Money (marked so it's never added twice). */
export function incomeTxn(s: LoanSnap, sid: string, p: Pay, acc: string, categoryId: string | undefined, id: string, now: number): Txn & Record<string, unknown> {
  return {
    id, type: "income", date: p.date, amount: p.amount, accountId: acc,
    ...(categoryId ? { categoryId } : {}),
    note: p.purpose ? `${p.purpose} · ${s.who}` : `${s.who} repaid · ${s.name}`, lnShare: `${sid}:${p.id}`, updatedAt: now,
  };
}

/** The income category for repayments: one about loans or repayments, else "Other income", else none. */
export function repayCategory(d: MoneyData): string | undefined {
  const cats = d.live<{ id: string; name?: string; kind?: string; type?: string; parentId?: string | null }>("categories").filter((c) => (c.kind ?? c.type) === "income");
  return (cats.find((c) => /loan|repay|lent/i.test(c.name ?? "")) ?? cats.find((c) => /other income/i.test(c.name ?? "")))?.id;
}

/** What a share you made is at: "Can view", "Waiting for them to accept", "Declined", or "Stopped". */
export function shareState(doc: { viewers?: Record<string, boolean>; invited?: string | null } | undefined, waiting: boolean): { t: string; live: boolean } {
  if (!doc) return { t: "Stopped", live: false };
  if (Object.keys(doc.viewers ?? {}).length) return { t: "Can view", live: true };
  if (doc.invited && waiting) return { t: "Waiting for them to accept", live: true };
  return { t: "Declined", live: false };
}
