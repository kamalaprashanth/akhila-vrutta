/** Every dividend, Indian and US, by tax year: what reached you, the latest first. */
import type { MoneyData, Paise } from "./data.ts";
import { num } from "./data.ts";
import { fyOf } from "./invest.ts";
import { allDivs } from "./kitelink.ts";
import { usDivs, usInr } from "./tax.ts";

export interface YearDiv { id: string; us: boolean; date: string; amt: Paise; hid: string; note: string; usd?: number; rate?: number; usTax?: number }
export interface DivYear { fy: number; rows: YearDiv[]; total: Paise; from: number }
export function divYears(d: MoneyData): DivYear[] {
  const all: YearDiv[] = [
    ...allDivs(d).map((x) => ({ id: x.t.id, us: false, date: String(x.t.date ?? ""), amt: num(x.t.amount), hid: x.hid, note: String(x.t.note ?? "") })),
    ...usDivs(d).map((x) => ({ id: x.id, us: true, date: String(x.date ?? ""), amt: usInr(x), hid: String(x.hold ?? ""), note: "", usd: num(x.usd), rate: num(x.rate), usTax: num(x.usTax) })),
  ].filter((x) => x.date);
  const by = new Map<number, YearDiv[]>(); for (const x of all) { const y = fyOf(x.date); by.set(y, [...(by.get(y) ?? []), x]); }
  const now = fyOf(d.today); if (!by.has(now)) by.set(now, []);
  return [...by].sort((a, b) => b[0] - a[0]).map(([fy, L]) => ({ fy, rows: L.sort((a, b) => b.date.localeCompare(a.date)), total: L.reduce((s, x) => s + x.amt, 0), from: new Set(L.map((x) => x.hid).filter(Boolean)).size }));
}
