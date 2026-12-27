/**
 * Opens a bank statement on this device: PDF, .xlsx, the old .xls (what Indian banks mostly give), and the text or web page
 * some banks name .xls. Nothing is uploaded; only rows of cells come out (calc/bankread.ts reads them).
 */
import type { Row } from "../calc/bankread.ts";
import { rowsOf, textRows, xlsRows } from "../calc/sheets.ts";
import { pdfRows } from "./pdf.ts";
import { xlsxRows } from "./trades.ts";

function pageRows(t: string): Row[] {
  const doc = new DOMParser().parseFromString(t, "text/html");
  return rowsOf([...doc.querySelectorAll("tr")].map((tr) => [...tr.children].flatMap((td) => [td.textContent ?? "", ...Array<string>(Math.max(0, (+(td.getAttribute("colspan") ?? 1) || 1) - 1)).fill("")])));
}

export async function statementRows(file: File, password?: string): Promise<{ rows: Row[]; pdf: boolean }> {
  const b = new Uint8Array(await file.arrayBuffer()), h = String.fromCharCode(...b.subarray(0, 1024));
  if (h.includes("%PDF-")) return { rows: await pdfRows(file, password), pdf: true };
  if (h.startsWith("PK")) return { rows: rowsOf(await xlsxRows(file)), pdf: false };
  if (b[0] === 0xd0 && b[1] === 0xcf) return { rows: xlsRows(b), pdf: false };
  const t = b[0] === 0xff && b[1] === 0xfe ? new TextDecoder("utf-16le").decode(b) : new TextDecoder().decode(b);
  return { rows: /<(html|table|tr)\b/i.test(t.slice(0, 5000)) ? pageRows(t) : textRows(t), pdf: false };
}
