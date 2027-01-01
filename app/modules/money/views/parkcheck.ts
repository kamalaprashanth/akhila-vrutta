/**
 * Money self-check (approved 8 Dec 2026, after two month-end bugs in parking): moving money between your own accounts
 * must never change the main account's month-end. Worked out twice: as shown, and as if nothing had been parked (every
 * park and bring-back undone, every bill paid from the main account), less money parked for good (kept as savings, or
 * more than this month's bills need). The two must agree to the rupee. The app reports a failure (no amounts, names or
 * entries) to Settings › Admin › Errors; the tests run it after every step of random sequences.
 * What legitimately moves the month-end: money kept as savings, parked beyond this month's bills (it stays), bills
 * the parking account pays without parked money behind them (from its own savings: the main account is spared them),
 * and the main account's interest on the money while it's parked (it earns in the parking account instead).
 */
import { sumBy } from "../calc/lists.ts";
import { MoneyData, num, type Paise, type Rec } from "../calc/data.ts";
import { MONEY_COLLECTIONS } from "../../../core/store.ts";
import { mainAcc } from "../calc/forecast.ts";
import { parkAcc, parkHeldRaw } from "../calc/properties.ts";
import { monthSetAside, parkNeed, parkOwnNeed } from "../calc/reserve.ts";
import { mainFigures } from "../calc/today.ts";

type T = Rec & { type?: string; accountId?: string; toAccountId?: string; amount?: Paise; date?: string; pot?: string; back?: string; parts?: { park?: string; amt: Paise; keys?: string[] }[] };

/** The same data with parking undone. */
export function unparked(d: MoneyData): MoneyData {
  const a = parkAcc(d)!, m = mainAcc(d)!;
  const cards = new Set(d.live<Rec & { type?: string }>("accounts").filter((x) => x.type === "card").map((x) => x.id));
  const first = d.live<T>("txns").filter((t) => t.type === "transfer" && t.toAccountId === a.id && t.parts?.some((p) => p.park)).map((t) => String(t.date)).sort()[0] ?? "9999";
  const txns: Rec[] = [];
  for (const t of d.live<T>("txns")) {
    if (t.type === "transfer" && t.back === "park") continue;
    const pk = t.type === "transfer" && t.toAccountId === a.id ? (t.parts ?? []).filter((p) => p.park) : [];
    if (pk.length) {
      const amt = num(t.amount) - sumBy(pk, (p) => num(p.amt)), parts = (t.parts ?? []).filter((p) => !p.park);
      if (amt > 0) txns.push({ ...t, amount: amt, parts });
      continue;
    }
    // bills paid from the parked money would have been paid from the main account
    if (t.accountId === a.id && String(t.date ?? "") >= first && ((t.type === "expense" && t.pot !== "reserve") || (t.type === "transfer" && t.toAccountId && cards.has(t.toAccountId) && !t.pot && !t.back && !t.parts?.length))) { txns.push({ ...t, accountId: m.id }); continue; }
    txns.push(t);
  }
  const accounts = d.live<Rec & { payFrom?: string }>("accounts").map((x) => {
    const o: Record<string, unknown> = { ...x };
    if (x.id === a.id) { delete o.park; delete o.parkKept; delete o.parkSkip; }
    delete o.pfx;
    if (x.payFrom === a.id) o.payFrom = m.id;
    return o as Rec;
  });
  const recurring = d.live<Rec & { park?: boolean; accountId?: string }>("recurring").map((r) => {
    if (!r.park) return r;
    const o: Record<string, unknown> = { ...r }; delete o.park; if (r.accountId === a.id) o.accountId = m.id; return o as Rec;
  });
  const cols: Record<string, Rec[]> = {};
  for (const c of MONEY_COLLECTIONS) cols[c] = d.live(c);
  return new MoneyData({ ...cols, txns, accounts, recurring }, d.today);
}

export interface ParkCheck { ok: boolean; diff: Paise; shown: Paise; expect: Paise }
/** null when parking isn't on. */
export function parkCheck(d: MoneyData): ParkCheck | null {
  const a = parkAcc(d), m = mainAcc(d);
  if (!a || !m || a.id === m.id) return null;
  // what other accounts need from the main one can differ with and without parking, so it's left out of both
  const own = (x: MoneyData): Paise => { const f = mainFigures(x); return f ? f.end + f.moveS : 0; }, shown = own(d);
  const kept = sumBy(Object.values(a.parkKept ?? {}), (v) => num(v)), h = parkHeldRaw(d);
  // the account's own bills still waiting for this month's park are funded by it (the Park card), not from its savings
  const msa = monthSetAside(d), pend = msa?.park ? Math.min(msa.bills, sumBy([...msa.park.cards, ...msa.park.budgets].filter((l) => l.acc !== m.id), (l) => l.amt)) : 0;
  const moved = kept + Math.max(0, h - parkNeed(d)) - Math.max(0, parkOwnNeed(d) - h - pend);
  // interest (20 Dec 2026, KP's phone): parked money earns in the parking account, not the main one, so the main
  // account's interest estimate is lower by what that money would have earned there. A real difference, not a fault.
  const u = mainFigures(unparked(d)), lost = (u?.intIn ?? 0) - (mainFigures(d)?.intIn ?? 0);
  const expect = (u ? u.end + u.moveS : 0) - lost - moved, diff = shown - expect;
  return { ok: Math.abs(diff) <= 100, diff, shown, expect };
}

/** Once a day on this device, when Money opens: report a failure, without amounts or names. */
export function parkSelfCheck(d: MoneyData, report: (e: Error) => void): void {
  try {
    const k = `av.pvc.${d.today}`;
    try { if (localStorage.getItem(k)) return; localStorage.setItem(k, "1"); } catch { /* no storage: check anyway */ }
    const c = parkCheck(d);
    if (c && !c.ok) report(new Error(`Month-end self-check failed: parked money counted ${c.diff < 0 ? "twice (main account lower)" : "short (main account higher)"}`));
  } catch { /* a check must never break Money */ }
}
