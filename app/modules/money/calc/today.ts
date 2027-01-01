/** The main account and this week's bills, worked out once for every page and both designs. In paise. Nothing here draws. */
import { addDays, dayDiff, lastDay, ymOf, type Day, type YM } from "./dates.ts";
import { num, type MoneyData, type Paise, type Rec, type Tx } from "./data.ts";
import { accEff, balances } from "./accounts.ts";
import { bankMonth, inHistory } from "./bankend.ts";
import { balancesToday, earlyIn, forecast, mainAcc, type ForecastRow } from "./forecast.ts";
import { monthSetAside, obligations, parkAcc, parkComingBack, payTue, readiness, reserveState } from "./reserve.ts";
import { reserveAcc } from "./properties.ts";
import { sumBy } from "./lists.ts";

type Row = ForecastRow;
export interface MainFigures { name: string; cb: Paise; inS: Paise; outS: Paise; end: Paise; back: Paise; intIn: Paise; later: Paise; early: Paise; /** part of `outS`: what other accounts still need from it this month */ moves: MoveOut[]; moveS: Paise; /** part of `outS`: parked for bills another account pays (they leave for good) */ parked: Paise }
export interface MoveOut { to: string; amt: Paise; by: Day }
/** What the main account must still give his other accounts this month, so that their EMIs, bills and purchases can go out: the moves the
 *  app itself asks for (owner, 1 Jan 2027). Once a move is recorded, the other account has the money and it leaves this list. */
export function movesOut(d: MoneyData): MoveOut[] {
  const m = mainAcc(d); if (!m) return [];
  // while bills wait to be parked, that move already counts what the parking account needs
  const end = lastDay(ymOf(d.today)), pk = monthSetAside(d)?.park ? parkAcc(d)?.id : undefined;
  return readiness(d, Math.max(1, dayDiff(d.today, end))).filter((s) => s.from?.id === m.id && s.acc.id !== m.id && s.acc.id !== pk && s.date <= end).map((s) => ({ to: String(s.acc.name), amt: s.last <= end ? s.need : s.first, by: s.by && s.by > d.today ? s.by : d.today }));
}
/** "Kite and ICICI": where that money goes, each account once. */
export const moveNames = (M: MoveOut[]): string => { const n = [...new Set(M.map((x) => x.to))]; return n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]!}` : n[0] ?? ""; };
/** The main account today and at month-end: what's still coming in and going out this month. */
export function mainFigures(d: MoneyData): MainFigures | null {
  const m = mainAcc(d);
  if (!m) return null;
  const cur = forecast(d, 1).months[0]!;
  // today's balance leaves out entries dated after today; those dated later this month still count by month-end, and
  // income in early for next month (a salary on the 29th) doesn't (owner's choice, 29 Dec 2026)
  const cbToday = balancesToday(d).get(m.id) ?? 0, later = (balances(d, lastDay(ymOf(d.today))).get(m.id) ?? 0) - cbToday, early = earlyIn(d, m.id, ymOf(d.today));
  const on = (id?: string | null): boolean => !id || id === m.id, isIn = (r: Row): boolean => r.type === "income" || (r.type === "transfer" && r.toAccountId === m.id);
  const pend = (cur.rows as Row[]).filter((r) => !r.paid && (r.type === "transfer" ? (r.accountId === m.id) !== (r.toAccountId === m.id) && (r.accountId === m.id || r.toAccountId === m.id) : on(r.accountId)));
  // the reserve's set-aside this month, less what it nets off (that money stays in the main account for the card bills)
  const ra = reserveAcc(d), msa = monthSetAside(d), sa = ra ? (msa && msa.from.id === m.id ? msa.reserve : reserveState(d).setAside) : 0;
  // parked bills paid from the reserve's account leave the main account for good (7 Dec 2026); those it pays itself come back
  // (12 Dec 2026: what's left to park is net of money already parked and spare; only the part for the main account's own
  // bills comes back, so the rest is what leaves: counting the reserve account's bills in full counted the spare twice)
  const pk = msa?.park ? msa.bills - Math.min(msa.bills, sumBy([...msa.park.cards, ...msa.park.budgets].filter((c) => c.acc === m.id), (c) => c.amt)) : 0;
  // and money already parked for bills the main account pays comes back for them (8 Dec 2026: it was counted out twice)
  const back = parkComingBack(d);
  const saOut = ra && ra.id !== m.id ? sa + pk : 0, saIn = ra && ra.id === m.id ? sa : 0;
  const amt = (r: Row): Paise => num(r.amount);
  const inS = sumBy(pend.filter(isIn), amt) + saIn + back, moves = movesOut(d), moveS = sumBy(moves, (x) => x.amt), outS = sumBy(pend.filter((r) => !isIn(r)), amt) + saOut + moveS;
  const intIn = sumBy(pend.filter((r) => r.src === "i"), amt);
  return { name: String(m.name), cb: cbToday, inS, outS, end: cbToday + later + inS - outS - early, back, intIn, later, early, moves, moveS, parked: ra && ra.id !== m.id ? pk : 0 };
}

/** The main account's month (owner, 31 Dec 2026): what it had and got, what goes out of it, and what's left at the month's end, which is
 *  Today's own month-end figure. Money moved to his other accounts is out of this one; `moved` is how much. A month that's over ends at
 *  the balance here, the carry-overs left out; a month of history at the bank's own balance, when its entries are linked to a statement
 *  (1 Jan 2027). Null for history with no statement: its real balance isn't known. */
export function mainMonth(d: MoneyData, ym: YM): { name: string; in: Paise; out: Paise; left: Paise; moved: Paise; used: number; /** part of `in`: what the month began with */ start: Paise } | null {
  const m = mainAcc(d), f = mainFigures(d), now = ymOf(d.today); if (!m || !f || ym > now) return null;
  const say = (inn: Paise, out: Paise, left: Paise, moved: Paise, start: Paise): NonNullable<ReturnType<typeof mainMonth>> => ({ name: f.name, in: inn, out, left, moved, start, used: inn > 0 ? Math.max(0, Math.min(1, out / inn)) : out > 0 ? 1 : 0 });
  const cur = ym === now;
  if (!cur && inHistory(d, m.id, ym)) { const b = bankMonth(d, m.id, ym); return b && say(b.end + b.out, b.out, b.end, b.moved, b.end - b.in + b.out); }
  const all = d.live<Tx>("txns"), T = all.filter((t) => ymOf(t.date ?? "") === ym && (cur || (t.type !== "carry" && !(t as { hist?: boolean }).hist))), e = T.map((t) => accEff(m.id, t as never)), got = sumBy(e.filter((v) => v > 0), (v) => v), gone = -sumBy(e.filter((v) => v < 0), (v) => v);
  const upto = lastDay(ym), end = cur ? f.cb + f.later : (balances(d, upto).get(m.id) ?? 0) - sumBy(all.filter((t) => t.type === "carry" && (t.date ?? "") <= upto && !(t as { hist?: boolean }).hist), (t) => accEff(m.id, t as never)), start = end - got + gone;   // what it had before the month's entries
  const inn = start + got + (cur ? f.inS - f.early : 0), out = gone + (cur ? f.outS : 0);
  const carried = sumBy(T.filter((t, i) => t.type === "carry" && e[i]! > 0), (t) => num(t.amount));
  const moved = sumBy(T.filter((t, i) => e[i]! < 0 && t.type === "transfer" && d.byId<Rec & { type?: string }>("accounts", t.toAccountId ?? "")?.type !== "card"), (t) => num(t.amount));
  return say(inn, out, cur ? f.end : end, moved, start + carried);
}
type Due = ReturnType<typeof obligations>[number];
/** What Pay by Tuesday holds: the bills to pay before the Tuesday after it, those that pay themselves, and next week's. */
export function weekBills(d: MoneyData): { pay: Due[]; total: Paise; auto: Due[]; next: Due[]; nextTotal: Paise; nextT: Day } {
  const T = payTue(d), end = addDays(T, 6), O = obligations(d, 21), bill = (o: Due): boolean => o.type !== "income" && o.type !== "investment" && !o.budget;
  const pay = O.filter((o) => !o.auto && bill(o) && o.date <= end), auto = O.filter((o) => o.auto && bill(o) && o.date >= d.today && o.date <= end);
  const next = O.filter((o) => !o.auto && bill(o) && o.date > end && o.date <= addDays(end, 7));
  return { pay, total: sumBy(pay, (o) => o.amount), auto, next, nextTotal: sumBy(next, (o) => o.amount), nextT: addDays(T, 7) };
}
/** What the bank pays by itself before the Tuesday after, together. */
export const autoTotal = (d: MoneyData): Paise => sumBy(weekBills(d).auto, (o) => o.amount);
/** Spent in a month, by the date it was spent (not history brought in from before). */
export const spentIn = (d: MoneyData, ym: YM): Paise => sumBy(d.live<Tx & { hist?: boolean }>("txns").filter((t) => t.type === "expense" && !t.hist && ymOf(t.date ?? "") === ym), (t) => num(t.amount));
