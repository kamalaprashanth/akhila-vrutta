/** The EPFO test's reading of what it collected (28 Dec 2026): the EPF page's own reader, and a report with no names, numbers or amounts. */
import { epfParse, type Book } from "./epfpdf.ts";

export interface EpfoFound { steps?: string[]; shapes?: string[]; hosts?: string[]; asks?: string[]; files?: string[] }
export interface EpfoRead { ok: boolean; fy: number | null; months: number; interest: boolean; adds: boolean | null; lines: string[] }

/** Words a passbook's own form uses; every other letter becomes "a" and every digit "0". */
const FORM = /^(epf|eps|passbook|member|id|name|establishment|financial|year|date|of|birth|uan|wage|wages|month|transaction|type|particulars|contribution|contributions|employee|employer|pension|share|balance|opening|closing|ob|int|interest|updated|upto|total|withdrawals?|transfers?|ins|vdrs|for|the|cont|cr|dr|due|taxable|non|data|and|only|ipr|back|period|summary|as|on|deposit|withdrawal|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)$/i;
export const maskLine = (l: string): string => l.replace(/[A-Za-z]+|\d/g, (w) => (/\d/.test(w) ? "0" : FORM.test(w) ? w : "a".repeat(Math.min(w.length, 8)))).replace(/[^\x20-\x7e]+/g, "~").slice(0, 160);

/** One passbook, as the EPF page would read it. */
export function judge(lines: string[]): EpfoRead {
  const B: Book = epfParse(lines), ok = !!B.acc && B.fy != null && !!B.ob;
  let adds: boolean | null = null;
  if (ok && B.close) {
    const v = [B.ob![0]!, B.ob![1]!];
    for (const r of B.rows) { const s = r.k === "dr" ? -1 : 1; v[0]! += s * r.emp; v[1]! += s * r.er; }
    if (B.int) { v[0]! += B.int[0]!; v[1]! += B.int[1]!; }
    adds = v[0] === B.close[0] && v[1] === B.close[1];
  }
  return { ok, fy: B.fy, months: B.rows.filter((r) => r.k === "cont").length, interest: !!B.int?.some((x) => x > 0), adds, lines: ok && adds !== false ? [] : lines.slice(0, 45).map(maskLine) };
}
const fyL = (y: number | null): string => (y == null ? "year not found" : `${y}-${String((y + 1) % 100).padStart(2, "0")}`);
export const readSays = (r: EpfoRead): string => (r.ok ? `${fyL(r.fy)}: read, ${r.months} month${r.months === 1 ? "" : "s"}${r.adds === false ? ", but it doesn't add up" : r.adds ? ", adds up" : ""}` : "Collected, but the app couldn't read it");

export function epfoReport(f: EpfoFound, R: EpfoRead[]): string {
  return ["EPFO test report 2", "", "Steps", ...(f.steps ?? []), "", "Other sites it uses", (f.hosts ?? []).join(", ") || "none", "", "What the pages ask for", ...(f.asks ?? []), "", "Pages", ...(f.shapes ?? []), "", "Passbooks", ...(R.length ? R.flatMap((r) => [readSays(r), ...r.lines]) : ["none collected"])].join("\n");
}
