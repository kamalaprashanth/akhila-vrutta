/** Year in review as a PDF: the share sheet where there is one, saved as a file otherwise. */
import { canShareBlobs, saveBlob, shareBlobs } from "../../../core/files.ts";
import { formatINR } from "../../../core/money.ts";
import type { MoneyData } from "../calc/data.ts";
import { reviewLines, yearReview } from "../calc/yearreview.ts";
import { outName } from "../../../orbit/money.ts";
import { monthName } from "../../../orbit/parts.ts";
import { toast } from "./kit.ts";

export async function reviewPdf(d: MoneyData, y: number): Promise<void> {
  try {
    const r = yearReview(d, y), lines = reviewLines(r, { rs: (v) => formatINR(v, { paise: true }), cat: (k) => outName(d, k || "none", r.cashback), month: (m) => monthName(m), day: (x) => `${+x.slice(8)} ${monthName(x.slice(0, 7))}` });
    const name = `Year in review ${y}.pdf`, blob = new Blob([(await import("../../records/pdf.ts")).textPdf(`Year in review, ${y}`, r.whole ? "January to December" : `January to ${monthName(r.months[r.months.length - 1]!, false)}`, lines)], { type: "application/pdf" });
    if (canShareBlobs([{ name, blob }])) { await shareBlobs([{ name, blob }]); return; } toast(await saveBlob(name, blob.type, blob));
  } catch (e) { toast(`Couldn't save it: ${e instanceof Error ? e.message : String(e)}`); }
}
