/** Hands the CA's Excel or PDF over (what is in them: calc/casheets.ts). */
import { canShareBlobs, saveBlob, shareBlobs } from "../../../core/files.ts";
import { caLines, caSheets } from "../calc/casheets.ts";
import { fyName, type CaPack } from "../calc/usca.ts";
import { toast } from "./kit.ts";
import { XL } from "./xlsxw.ts";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** Makes the file and opens the share sheet; where there isn't one, it's saved. */
export async function caShare(P: CaPack, kind: "xlsx" | "pdf"): Promise<void> {
  try {
    const name = `US stocks for CA ${fyName(P.fy)}.${kind}`, blob = kind === "xlsx" ? new Blob([XL.book(caSheets(P)) as BlobPart], { type: XLSX }) : new Blob([(await import("../../records/pdf.ts")).textPdf(`US stocks, ${fyName(P.fy)}`, `Foreign assets for January to December ${P.cal}`, caLines(P))], { type: "application/pdf" });
    if (canShareBlobs([{ name, blob }])) { await shareBlobs([{ name, blob }]); return; } toast(await saveBlob(name, blob.type, blob));
  } catch (e) { toast(`Couldn't share it: ${e instanceof Error ? e.message : String(e)}`); }
}
