/**
 * A bank statement's rows → its lines (approved mockups, 27 Dec 2026). Works on rows of cells from a PDF (x = position) or a
 * sheet (x = column). Money in or out comes from the running balance wherever there is one, so a bank's own layout matters
 * little; the lines are checked by adding them up from the opening to the closing balance. Amounts in paise, money in positive.
 */
import type { Day } from "./dates.ts";
import type { Paise } from "./data.ts";

export interface Cell { x: number; v: string | number }
export type Row = Cell[];
export interface Line { k: string; d: Day; text: string; amt: Paise; bal: Paise | null }
export type Field = "date" | "text" | "out" | "in" | "amt" | "type" | "bal";
export type Cols = Partial<Record<Field, number>>;
export interface Read { lines: Line[]; cols: Cols; head: number; sure: boolean; breaks: Day[] }

const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const iso = (y: number, m: number, d: number): Day => { const yy = y < 100 ? 2000 + y : y; const t = new Date(Date.UTC(yy, m - 1, d)); return t.getUTCFullYear() === yy && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && yy > 1999 && yy < 2100 ? t.toISOString().slice(0, 10) : ""; };
const DATE = /^\s*(?:(\d{4})-(\d\d)-(\d\d)|(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4}|\d\d)|(\d{1,2})[\s-]*([A-Za-z]{3})[a-z]*[\s,'’-]*(\d{4}|\d\d))(?!\d)(?:[T\s,]+\d{1,2}:\d\d(?::\d\d)?(?:\s*[AaPp][Mm])?)?/;
/** A date at the start of a cell, day first as Indian banks write it: [date, what follows]. */
export function dateAt(v: string | number | undefined): [Day, string] {
  if (typeof v === "number") return v > 36000 && v < 73000 ? [new Date(Math.round((Math.floor(v) - 25569) * 864e5)).toISOString().slice(0, 10), ""] : ["", ""];
  const m = DATE.exec(v ?? ""); if (!m) return ["", ""];
  const d = m[1] ? iso(+m[1], +m[2]!, +m[3]!) : m[4] ? iso(+m[6]!, +m[5]!, +m[4]) : iso(+m[9]!, MON.indexOf(m[8]!.toLowerCase()) + 1, +m[7]!);
  return d ? [d, (v as string).slice(m[0].length).trim()] : ["", ""];
}
/** An amount in a cell, with its sign when it says Dr, Cr, minus or brackets. */
export function amount(v: string | number | undefined): { a: Paise; s: -1 | 0 | 1 } | null {
  if (typeof v === "number") return isFinite(v) ? { a: Math.abs(Math.round(v * 100)), s: v < 0 ? -1 : 0 } : null;
  const t = (v ?? "").replace(/₹|rs\.?|inr/gi, "").replace(/\s+/g, " ").trim(), m = /^([-−(]?)\s*(\d[\d,]*(?:\.\d{1,2})?)\)?\s*([-−+]?)\s*\(?(cr|dr|c|d)?\.?\)?$/i.exec(t); if (!m) return null;
  const c = (m[4] ?? "").toLowerCase();
  return { a: Math.round(parseFloat(m[2]!.replace(/,/g, "")) * 100), s: c.startsWith("d") || m[1] || /[-−]/.test(m[3] ?? "") ? -1 : c.startsWith("c") || m[3] === "+" || /^\+/.test(t) ? 1 : 0 };
}
const str = (v: string | number | undefined): string => (v === undefined ? "" : String(v)).replace(/\s+/g, " ").trim();

interface Raw { d: Day; text: string; a: Paise; s: -1 | 0 | 1; bal: Paise | null; x: number }
/** Puts the lines oldest first and settles money in or out from the balance; days where the balance doesn't follow are kept. */
function settle(R: Raw[], opening: Paise | null): { lines: Line[]; breaks: Day[]; ok: number } {
  const fits = (r: Raw, prev: Paise | null): boolean => prev !== null && r.bal !== null && Math.abs(Math.abs(r.bal - prev) - r.a) < 1;
  let up = 0, down = 0;
  for (let i = 0; i < R.length; i++) { if (i && fits(R[i]!, R[i - 1]!.bal)) up++; if (i < R.length - 1 && fits(R[i]!, R[i + 1]!.bal)) down++; }
  const S = down > up || (down === up && R.length > 1 && R[0]!.d > R[R.length - 1]!.d) ? [...R].reverse() : R;
  const sign: (-1 | 0 | 1)[] = S.map((r, i) => { const p = i ? S[i - 1]!.bal : opening; return fits(r, p) && r.a > 0 ? (r.bal! > p! ? 1 : -1) : 0; });
  // what the balance can't tell (the first line, a gap): what the cell says, else the column the others of its kind are in
  const mean = (k: number): number | null => { const a = S.filter((_, i) => sign[i] === k).map((r) => r.x); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }, mi = mean(1), mo = mean(-1);
  const breaks: Day[] = []; let ok = 0;
  const seen = new Map<string, number>(), lines = S.map((r, i): Line => {
    let s = sign[i]!; const p = i ? S[i - 1]!.bal : opening;
    if (s) ok++; else {
      s = r.s || (mi !== null && mo !== null ? (Math.abs(r.x - mi) < Math.abs(r.x - mo) ? 1 : -1) : mi !== null ? (Math.abs(r.x - mi) < 12 ? 1 : -1) : mo !== null ? (Math.abs(r.x - mo) < 12 ? -1 : 1) : -1);
      if (p !== null && r.bal !== null && Math.abs(p + s * r.a - r.bal) > 1) breaks.push(r.d); else ok++;
    }
    const k0 = `${r.d}|${s * r.a}|${r.bal ?? ""}`, n = seen.get(k0) ?? 0; seen.set(k0, n + 1);
    return { k: n ? `${k0}|${n}` : k0, d: r.d, text: r.text.replace(/\s+/g, " ").trim().slice(0, 160), amt: s * r.a, bal: r.bal };
  });
  return { lines, breaks, ok };
}

/* ---------- a sheet: columns by their headings ---------- */
const HEAD: [Field, RegExp][] = [
  ["bal", /balance/i], ["type", /^(dr\s*\/\s*cr|cr\s*\/\s*dr|type|txn type|transaction type|debit\s*\/\s*credit)$/i], ["out", /withdraw|debit|paid out|money out|spent|^dr\.?$/i], ["in", /deposit|credit|paid in|money in|received|^cr\.?$/i],
  ["text", /narration|description|particular|remark|detail/i], ["date", /\bdate\b/i], ["amt", /amount/i],
];
/** Which column is which, from a heading row; null when it isn't one. */
export function heading(r: Row): Cols | null {
  const c: Cols = {}; let value: number | undefined;
  for (const { x, v } of r) {
    const t = str(v); if (!t || t.length > 40) continue;
    const f = HEAD.find(([, re]) => re.test(t))?.[0]; if (!f) continue;
    if (f === "date" && /value|post/i.test(t)) { value ??= x; continue; }
    c[f] ??= x;
  }
  c.date ??= value;
  return c.date !== undefined && (c.out !== undefined || c.in !== undefined || c.amt !== undefined) ? c : null;
}
export const at = (r: Row | undefined, x: number | undefined): string | number | undefined => (x === undefined ? undefined : r?.find((c) => c.x === x)?.v);
export function readSheet(rows: Row[], given?: Cols): Read {
  let head = -1, cols: Cols | null = given ?? null;
  if (!cols) for (let i = 0; i < Math.min(rows.length, 80); i++) { cols = heading(rows[i]!); if (cols) { head = i; break; } }
  const c = cols ?? {}, R: Raw[] = []; let opening: Paise | null = null;
  for (const r of rows.slice(head + 1)) {
    const [d] = dateAt(at(r, c.date)), text = str(at(r, c.text)), bal0 = amount(at(r, c.bal)), bal = bal0 ? (bal0.s < 0 ? -bal0.a : bal0.a) : null;
    if (/opening balance|brought forward|\bb\/f\b/i.test(r.map((q) => str(q.v)).join(" ")) && !R.length && bal !== null) { opening = bal; continue; }
    const out = amount(at(r, c.out)), inn = amount(at(r, c.in)), one = amount(at(r, c.amt)), ty = str(at(r, c.type)).toLowerCase();
    if (!d) { if (R.length && text && !out && !inn && !one && bal === null) R[R.length - 1]!.text += " " + text; continue; }
    const a = out?.a ? { a: out.a, s: -1 as const } : inn?.a ? { a: inn.a, s: 1 as const } : one?.a ? { a: one.a, s: one.s || (/^(d|w)/.test(ty) ? -1 as const : /^(c|dep)/.test(ty) ? 1 as const : 0 as const) } : null;
    if (a) R.push({ d, text, a: a.a, s: a.s, bal, x: out?.a ? c.out! : c.in ?? c.amt ?? 0 });
  }
  const s = settle(R, opening);
  return { lines: s.lines, cols: c, head, sure: s.lines.length > 0 && s.breaks.length <= Math.floor(s.lines.length / 50) && s.lines.every((l) => l.text) && s.lines.some((l) => l.bal !== null), breaks: s.breaks };
}

/* ---------- a PDF: every line starts with its date and ends with the balance ---------- */
const MONEY = /^[-−(]?\s*₹?\s*\d[\d,]*\.\d\d\)?\s*[-−+]?\s*(\(?(cr|dr)\)?\.?)?$/i;
const NOISE = /page \d|page no|statement (of|from|summary|date)|closing balance|computer.generated|registered office|contents of this|\bdate\b.*\bbalance\b|gstin|\*\*end|customer care|toll.free|does not require/i;
export function readPdf(rows: Row[]): Read {
  const R: Raw[] = []; let opening: Paise | null = null, wait: { d: Day; text: string } | null = null, quiet = true;
  for (const r0 of rows) {
    // "1,234.00 5,678.00" in one piece, and a lone Cr or Dr after its amount
    const r: { x: number; s: string }[] = [];
    for (const c of r0) for (const p of /^[\d,.\s₹-]+$/.test(str(c.v)) && /\.\d\d\s+[\d₹]/.test(str(c.v)) ? str(c.v).split(" ") : [str(c.v)]) { if (!p) continue; if (/^\(?(cr|dr)\)?\.?$/i.test(p) && r.length && MONEY.test(r[r.length - 1]!.s)) r[r.length - 1]!.s += " " + p; else r.push({ x: c.x, s: p }); }
    if (!r.length) continue;
    const all = r.map((c) => c.s).join(" ");
    let i = 0; if (/^\d{1,5}$/.test(r[0]!.s) && r[1] && dateAt(r[1].s)[0]) i = 1;
    let [d, rest] = dateAt(r[i]!.s);
    if (!d && r[i + 1] && r[i]!.s.length < 7) { const j = dateAt(r.slice(i, i + 3).map((c) => c.s).join(" ")); if (j[0] && /[A-Za-z]{3}/.test(r[i]!.s + r[i + 1]!.s)) { d = j[0]; rest = ""; i += dateAt(`${r[i]!.s} ${r[i + 1]!.s}`)[0] ? 1 : 2; } }
    const tail = d ? [...(rest ? [{ x: r[i]!.x, s: rest }] : []), ...r.slice(i + 1)] : r, nums = tail.filter((c) => MONEY.test(c.s)), words = tail.filter((c) => !MONEY.test(c.s)).map((c) => (dateAt(c.s)[0] ? dateAt(c.s)[1] : c.s)).filter(Boolean).join(" ");
    if (/opening balance|brought forward|\bb\/f\b/i.test(all) && nums.length === 1 && !R.length) { const o = amount(nums[0]!.s)!; opening = o.s < 0 ? -o.a : o.a; continue; }
    if (d || (wait && nums.length)) {
      const day: Day = d || wait!.d, before: string = d ? "" : wait!.text + " ";
      if (nums.length >= 2) {
        const b = amount(nums[nums.length - 1]!.s)!, m = nums.slice(0, -1).map((c) => ({ ...amount(c.s)!, x: c.x + c.s.length * 4 })).filter((q) => q.a > 0).pop();
        if (m) { R.push({ d: day, text: before + words, a: m.a, s: m.s, bal: b.s < 0 ? -b.a : b.a, x: m.x }); quiet = false; }
        wait = null; continue;
      }
      if (d && !nums.length && words && !NOISE.test(all)) { wait = { d, text: words }; continue; }
    }
    if (NOISE.test(all)) { quiet = true; continue; }
    if (wait) wait.text += " " + words; else if (!quiet && R.length && !nums.length && R[R.length - 1]!.text.length < 160) R[R.length - 1]!.text += " " + words;
  }
  const s = settle(R, opening);
  return { lines: s.lines, cols: {}, head: -1, sure: s.lines.length > 0 && s.breaks.length <= Math.floor(s.lines.length / 50), breaks: s.breaks };
}

/** Several files of one account as one list: a line in two of them counts once. `gaps`: days the balance jumps between them. */
export function joinLines(files: Line[][]): { lines: Line[]; gaps: Day[] } {
  const seen = new Set<string>(), out: { l: Line; n: number }[] = []; let n = 0;
  for (const f of files.filter((x) => x.length).sort((a, b) => a[0]!.d.localeCompare(b[0]!.d) || b.length - a.length)) for (const l of f) if (!seen.has(l.k)) { seen.add(l.k); out.push({ l, n: n++ }); }
  const lines = out.sort((a, b) => a.l.d.localeCompare(b.l.d) || a.n - b.n).map((x) => x.l), gaps: Day[] = [];
  // two files that share a day: keep each day's lines in the order their balances follow
  for (let i = 1; i < lines.length; i++) {
    const p = lines[i - 1]!, ok = (l: Line): boolean => p.bal === null || l.bal === null || Math.abs(p.bal + l.amt - l.bal) <= 1;
    if (ok(lines[i]!)) continue;
    let j = i + 1; while (j < lines.length && lines[j]!.d === lines[i]!.d && !ok(lines[j]!)) j++;
    if (j < lines.length && lines[j]!.d === lines[i]!.d) lines.splice(i, 0, ...lines.splice(j, 1)); else gaps.push(lines[i]!.d);
  }
  return { lines, gaps };
}

/* ---------- who a line is for ---------- */
export const STOP = new Set("upi neft imps rtgs ach nach ecs pos atm the and for from ref txn payment paid pay sent received transfer trf tfr bank ltd limited pvt private india mumbai bangalore bengaluru inb mmt vps ips bil onl inft dep wdl debit credit card merchant collect request okhdfcbank okicici oksbi okaxis ybl ibl axl paytm phonepe gpay razorpay mandate autopay hdfc icic icici sbin sbi utib slice null not applicable remarks being".split(" "));
/** The names in a line's text: "UPI-SRI GROCERY-shop@ybl-…" → ["sri", "grocery"]. */
export function names(text: string): string[] {
  return text.toLowerCase().replace(/[^\s/-]*@[^\s/-]*/g, " ").split(/[^a-z0-9&]+/).filter((w) => w.length > 2 && !/\d/.test(w) && !STOP.has(w));
}
export const who = (text: string): string => names(text).slice(0, 2).join(" ");
export const showName = (text: string): string => names(text).slice(0, 3).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ") || text.replace(/\s+/g, " ").slice(0, 32) || "Bank entry";
