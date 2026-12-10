/**
 * Shared loans (approved mockups LoanShareOwner / LoanShareViewer, 10 Dec 2026): what someone you share a loan with
 * sees, worked out from your Money, and the income their app records for each repayment that reaches them.
 * Pure: no cloud, no page. Amounts in paise.
 */
import { ymOf, type Day, type YM } from "../money/calc/dates.ts";
import { num, type Loan, type MoneyData, type Paise, type Txn } from "../money/calc/data.ts";
import { isEmiLike, loanSum, loanTx } from "../money/calc/loans.ts";
import { famPlan } from "../money/calc/plan.ts";

/** One repayment that reached the person (paid back in person, or missed EMIs they covered and you repaid). */
export interface Pay { id: string; date: Day; amount: Paise }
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
  /** the bank part, if any */
  bank: { bal: Paise; emi: Paise; rate: number; end: YM | null } | null;
  /** the next planned repayment to the person */
  next: { ym: YM; amount: Paise } | null;
  pays: Pay[];
  asOf: Day;
}

/** The snapshot of one loan for sharing (null: the loan is gone). */
export function snapOf(d: MoneyData, loanId: string, who: string): LoanSnap | null {
  const l = d.byId<Loan & { name?: string }>("loans", loanId);
  if (!l || l.deleted) return null;
  const x = loanSum(d, l), now = ymOf(d.today), emiOnly = isEmiLike(x.k);
  const pays: Pay[] = loanTx(d, l.id)
    .filter((t: Txn) => t.part !== "bank" && (t.act === "repay" || t.act === "catchup") && num(t.amount) > 0)
    .map((t) => ({ id: t.id, date: t.date ?? "", amount: num(t.amount) }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const plan = emiOnly ? [] : famPlan(d, l).filter((p) => p.ym >= now);
  return {
    v: 1, name: String(l.name ?? "Loan"), who, kind: x.k,
    owed: emiOnly ? 0 : x.own.out + x.missed, out: x.out,
    borrowed: x.own.borrowed, repaid: x.own.repaid,
    bank: x.b && x.s ? { bal: x.bank, emi: x.emiNow, rate: x.rateNow, end: x.end } : null,
    next: plan[0] ? { ym: plan[0].ym, amount: plan[0].amount } : null,
    pays, asOf: d.today,
  };
}

/** The same snapshot without its date: what decides whether it needs sending again. */
export const snapKey = (s: LoanSnap): string => JSON.stringify({ ...s, asOf: "" });

/** Repayments not yet recorded as income on this side. */
export const newPays = (s: LoanSnap, got: readonly string[]): Pay[] => s.pays.filter((p) => !got.includes(p.id));

/** The income one repayment becomes in the receiver's Money (marked so it's never added twice). */
export function incomeTxn(s: LoanSnap, sid: string, p: Pay, acc: string, categoryId: string | undefined, id: string, now: number): Txn & Record<string, unknown> {
  return {
    id, type: "income", date: p.date, amount: p.amount, accountId: acc,
    ...(categoryId ? { categoryId } : {}),
    note: `${s.who} repaid · ${s.name}`, lnShare: `${sid}:${p.id}`, updatedAt: now,
  };
}

/** The income category for repayments: one about loans or repayments, else "Other income", else none. */
export function repayCategory(d: MoneyData): string | undefined {
  const cats = d.live<{ id: string; name?: string; kind?: string; type?: string; parentId?: string | null }>("categories").filter((c) => (c.kind ?? c.type) === "income");
  return (cats.find((c) => /loan|repay|lent/i.test(c.name ?? "")) ?? cats.find((c) => /other income/i.test(c.name ?? "")))?.id;
}

/** A link's three parts: #/lnjoin/<share id>/<one-time code>/<key> (the key never reaches the cloud). */
export function parseLink(s: string): { sid: string; inv: string; key: string } | null {
  const m = /#\/lnjoin\/([A-Za-z0-9_-]{16,})\/([A-Za-z0-9_-]{16,})\/([A-Za-z0-9_-]{40,})/.exec(s.trim());
  return m ? { sid: m[1]!, inv: m[2]!, key: m[3]! } : null;
}

/** "Link sent · 3 days left" and the like, for a share you made. */
export function shareState(doc: { viewers?: Record<string, boolean>; inv?: string | null; exp?: number | null } | undefined, now: number): { t: string; live: boolean } {
  if (!doc) return { t: "Stopped", live: false };
  if (Object.keys(doc.viewers ?? {}).length) return { t: "Can view", live: true };
  if (doc.inv && doc.exp && doc.exp > now) { const d = Math.ceil((doc.exp - now) / 86400e3); return { t: `Link sent · ${d} day${d === 1 ? "" : "s"} left`, live: true }; }
  return { t: "Link expired", live: false };
}
