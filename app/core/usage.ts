/**
 * Admin › Firebase usage (approved mockup, 12 Dec 2026): the price worked out from the day-by-day counts the
 * adminUsage function reads from Google Cloud Monitoring. An estimate at Google's list prices (checked 12 Dec 2026,
 * Firestore Standard edition and Cloud Functions on the Blaze plan); the real bill is in the Firebase console.
 */
export interface UsageDay { day: string; reads: number; writes: number; deletes: number; calls: number }
export interface UsageReply { at: number; month: string; days: UsageDay[]; ai: { asks: number; inTok: number; outTok: number; cacheRead: number; cacheWrite: number } | null; err: string; errCode: string }

/** Free each day (Firestore), and the price of each 100,000 past it, in US dollars. */
export const FREE = { reads: 50_000, writes: 20_000, deletes: 20_000 } as const;
export const PER_100K = { reads: 0.03, writes: 0.09, deletes: 0.01 } as const;
/** Cloud Functions: 2 million calls a month free, then $0.40 a million (the running time has its own allowance). */
export const CALLS_FREE = 2_000_000, PER_M_CALLS = 0.4;

const over = (n: number, free: number): number => Math.max(0, n - free);
/** One day's Firestore price. */
export const dayCost = (d: UsageDay): number => (over(d.reads, FREE.reads) * PER_100K.reads + over(d.writes, FREE.writes) * PER_100K.writes + over(d.deletes, FREE.deletes) * PER_100K.deletes) / 100_000;

export interface UsageSummary {
  month: string;
  days: UsageDay[];              // this month's days so far, oldest first
  soFar: number;                 // dollars this month
  forecast: number;              // dollars by month end, if the last 7 days' pace carries on
  daysLeft: number;
  calls: number;                 // function calls this month
  callsCost: number;
  busiest: { reads: UsageDay | null; writes: UsageDay | null; deletes: UsageDay | null };
  overFree: number;              // days this month any free allowance was passed
}
const daysIn = (month: string): number => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y!, m!, 0)).getUTCDate(); };
export function summarise(r: UsageReply): UsageSummary {
  const all = [...r.days].sort((a, b) => a.day.localeCompare(b.day));
  const days = all.filter((d) => d.day.startsWith(r.month));
  const today = days.at(-1)?.day ?? `${r.month}-01`;
  const done = all.filter((d) => d.day < today).slice(-7);   // the last 7 whole days (last month's too, early in a month)
  const pace = done.length ? done.reduce((s, d) => s + dayCost(d), 0) / done.length : 0;
  const callPace = done.length ? done.reduce((s, d) => s + d.calls, 0) / done.length : 0;
  const daysLeft = Math.max(0, daysIn(r.month) - Number(today.slice(8, 10)));
  const calls = days.reduce((s, d) => s + d.calls, 0);
  const callsCost = (over(calls, CALLS_FREE) / 1e6) * PER_M_CALLS;
  const soFar = days.reduce((s, d) => s + dayCost(d), 0) + callsCost;
  const callsEnd = calls + callPace * daysLeft;
  const forecast = days.reduce((s, d) => s + dayCost(d), 0) + pace * daysLeft + (over(callsEnd, CALLS_FREE) / 1e6) * PER_M_CALLS;
  const top = (k: "reads" | "writes" | "deletes"): UsageDay | null => days.reduce<UsageDay | null>((m, d) => (!m || d[k] > m[k] ? d : m), null);
  return { month: r.month, days, soFar, forecast, daysLeft, calls, callsCost, busiest: { reads: top("reads"), writes: top("writes"), deletes: top("deletes") },
    overFree: days.filter((d) => d.reads > FREE.reads || d.writes > FREE.writes || d.deletes > FREE.deletes).length };
}
/** $0.00 for small sums, two decimals; "$0" when nothing at all. */
export const usd = (n: number): string => (n === 0 ? "$0" : n < 0.01 ? "under $0.01" : `$${n.toFixed(2)}`);
/** 12,345 with Indian grouping. */
export const count = (n: number): string => Math.round(n).toLocaleString("en-IN");
