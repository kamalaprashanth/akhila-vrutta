/**
 * What's unticked on this month's Park card (8 Dec 2026), on this device until the page is reloaded: the bills you
 * didn't move in the bank, or "reserve". Park records only what's ticked; the rest shows again as "Park ₹X more".
 */
import type { MonthSetAside, ParkLine } from "../calc/reserve.ts";
import type { Paise } from "../calc/data.ts";

let ym = "", off = new Set<string>();
export function parkOff(now: string): Set<string> { if (ym !== now) { ym = now; off = new Set(); } return off; }

/** What Park would record with the current ticks. */
export function parkPick(m: MonthSetAside): { lines: ParkLine[]; reserveOn: boolean; bills: Paise; reserve: Paise; total: Paise } {
  const o = parkOff(m.ym), all = m.park ? [...m.park.cards, ...m.park.budgets] : [], lines = all.filter((l) => !o.has(l.key));
  const want = lines.reduce((x, l) => x + l.amt, 0), bills = m.park ? Math.max(0, want - m.park.carry) : 0;
  const reserve = m.total - m.bills, reserveOn = reserve <= 50 || !o.has("reserve");
  return { lines, reserveOn, bills, reserve, total: bills + (reserveOn ? reserve : 0) };
}
