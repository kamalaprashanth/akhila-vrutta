/** SBI's dollar rate for days after the ones in the app (calc/sbi.ts): read from the public record when needed, kept for next time. Nothing about the person is sent. */
import { SBI_TO, type SbiRec } from "../calc/sbi.ts";
import { E, upsert } from "./env.ts";
const URL_ = "https://raw.githubusercontent.com/sahilgupta/sbi-fx-ratekeeper/main/csv_files/SBI_REFERENCE_RATES_USD.csv";
let asked = "";
/** Makes sure the rates reach `day`; true when new ones came. Offline or not there: the last known rate is used. */
export async function sbiUpTo(day: string): Promise<boolean> {
  const d = E().data(), rec = d.byId<SbiRec>("settings", "sbi"), have = Object.keys(rec?.r ?? {}).reduce((a, b) => (b > a ? b : a), SBI_TO()), want = day > d.today ? d.today : day;
  if (want <= have || asked === d.today) return false; asked = d.today;
  try {
    const res = await fetch(URL_, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(15000) }); if (!res.ok) return false;
    const L = (await res.text()).split(/\r?\n/), i = (L[0] ?? "").split(",").indexOf("TT BUY"), r: Record<string, number> = { ...rec?.r }; if (i < 0) return false; let n = 0;
    for (const x of L.slice(1)) { const c = x.split(","), k = (c[0] ?? "").slice(0, 10), v = parseFloat(c[i] ?? ""); if (/^\d{4}-\d\d-\d\d$/.test(k) && k > SBI_TO() && v > 20 && v < 500 && !r[k]) { r[k] = v; n++; } }
    if (n) upsert("settings", { ...rec, id: "sbi", r } as SbiRec); return n > 0;
  } catch { return false; }
}
