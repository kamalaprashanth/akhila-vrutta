/** The NPS test's reading of what it collected (29 Dec 2026): the NPS page's own reader, and a report with no names, numbers or amounts. */
import { masked, periodOf, readStatement, type Cells, type Statement } from "../calc/npsstmt.ts";

export interface NpsFound { steps?: string[]; shapes?: string[]; hosts?: string[]; asks?: string[]; files?: string[] }
export interface NpsRead { st: Statement | null; locked: boolean; why: string; shape: string }

/** One statement, as the NPS page would read it. Its layout goes in the report either way: a year's may differ from a month's. */
export function npsJudge(rows: Cells[]): NpsRead {
  const P = rows.map((r) => periodOf(r.map((c) => c.v).join(" "))).find(Boolean) ?? { from: "2009-05-01", to: "2099-12-31" };
  return { st: readStatement(rows, P), locked: false, why: "", shape: masked(rows, 160) };
}
export const npsSays = (r: NpsRead): string => (r.locked ? "Collected, but it's locked with a password" : !r.st ? "Collected, but the app couldn't read it"
  : `Read: ${r.st.schemes.length} scheme${r.st.schemes.length === 1 ? "" : "s"}, ${r.st.paid ? `${r.st.paid.length} contribution${r.st.paid.length === 1 ? "" : "s"}` : "contributions not read"}${r.st.contrib ? "" : ", total paid in not read"}`);
export function npsReport(f: NpsFound, R: NpsRead[]): string {
  return ["NPS test report 1", "", "Steps", ...(f.steps ?? []), "", "Other sites it uses", (f.hosts ?? []).join(", ") || "none", "", "What the pages ask for", ...(f.asks ?? []), "", "Pages", ...(f.shapes ?? []), "", "Statements", ...(R.length ? R.flatMap((r) => [npsSays(r) + (r.why ? ` (${r.why})` : ""), r.shape]) : ["none collected"])].join("\n");
}
