/** Wealth › Update this month: each place investments come from, the last day the app has for it, and whether it needs its next file. */
import { epfCalc, type Holding } from "./invest.ts";
import type { MoneyData } from "./data.ts";
import { addM, dayDiff, ymOf, type Day, type YM } from "./dates.ts";
import { kiteRec, walletCheck } from "./kite.ts";
import { stmtUpTo } from "./npsstmt.ts";
import { monthsOf, usHolds, usRec, US_SITES } from "./us.ts";
import { holdings, isStale } from "./wealth.ts";

export interface Source { id: "kite" | "ves" | "ind" | "nps" | "epf" | "rest"; name: string; view: string; /** the last day, or month, the app has */ upTo: Day | YM | ""; ok: boolean; left?: string[] }
type H = Holding & { platform?: string; name?: string; type?: string };
/**
 * Kite and NPS: up to date for 31 days, as a value is. A US broker gives one statement a month, so last month's is the newest there
 * can be. EPFO credits a month in the middle of the next, so one month still expected is normal. The rest: values you type, or whose
 * price stopped.
 */
export function sources(d: MoneyData): Source[] {
  const L = d.live<H>("holdings"), out: Source[] = [], fresh = (x: string): boolean => !!x && dayDiff(x, d.today) <= 31, last = addM(ymOf(d.today), -1), mine = new Set<string>();
  const put = (s: Source, hs: { id: string }[]): void => { out.push(s); hs.forEach((h) => mine.add(h.id)); };
  const K = kiteRec(d);
  if (K) { const w = walletCheck(d, K), e = Object.values(K.ev).reduce((m, x) => (x.d > m ? x.d : m), ""), upTo = w && w.d > e ? w.d : e; put({ id: "kite", name: "Kite", view: "kite", upTo, ok: fresh(upTo) }, []); }
  for (const s of US_SITES) { const r = usRec(d, s.key), hs = usHolds(d, s); if (!r && !hs.length) continue; const to = r ? monthsOf(r).at(-1)?.to ?? "" : ""; put({ id: s.key as "ves" | "ind", name: s.name, view: s.key === "ves" ? "vested" : "indus", upTo: to, ok: !!to && ymOf(to) >= last }, []); }
  const nps = L.find((h) => h.type === "NPS"); if (nps) { const to = stmtUpTo(nps); put({ id: "nps", name: "NPS", view: "nps", upTo: to, ok: fresh(to) }, [nps]); }
  const epf = L.find((h) => h.type === "EPF"); if (epf) { const e = epfCalc(d, epf, { noProj: true }); if (e) put({ id: "epf", name: "EPF", view: "epf", upTo: String(e.lastWm ?? ""), ok: !!e.lastWm && e.expected.length <= 1 }, [epf]); }
  const rest = holdings(d).filter(([h]) => !mine.has(h.id));
  if (rest.length) { const left = rest.filter(([, x]) => isStale(x)).map(([h]) => String(h.name)); out.push({ id: "rest", name: "Prices and other values", view: "invest", upTo: "", ok: !left.length, left }); }
  return out;
}
