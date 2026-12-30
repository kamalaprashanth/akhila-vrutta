/**
 * Hide details (approved mockups, 30 Dec 2026): what counts as something to hide, for PDFs and Excel files alike. Only
 * text goes in and places come out; nothing here touches a file.
 *   values    words of yours (names, addresses, phones, IDs): capital letters don't matter, spaces and line breaks between
 *             words may differ, and a number or an ID is found however it's spaced (1234 5678 9012, 123456789012)
 *   patterns  account and card numbers (any 9 to 18 digits), UPI IDs (name@bank), amounts (a number with paise)
 */
export interface Span { from: number; to: number; k: string }
export interface Want { k: string; values: string[]; /** not inside a longer word */ whole: boolean }
export interface Rules { find(text: string): Span[]; /** your words only, not the patterns */ words(text: string): Span[]; amounts: boolean; numbers: number[] }
export const MARK = "[HIDDEN]";

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
const L = "\\p{L}\\p{N}";
/** Digits, or an ID like ABCDE1234F: found with or without spaces and dashes in it. */
export const isCode = (v: string): boolean => { const c = v.replace(/[\s-]/g, ""); return c.length >= 6 && /^[a-z0-9+]+$/i.test(c) && /\d/.test(c) && (/^\+?\d+$/.test(c) || !/\s/.test(v.trim()) || /\d{4}/.test(c)); };
/** Long enough to be an account or card number: never kept in the app (the project's rule). A phone number isn't. */
export const isAccount = (v: string): boolean => { const c = v.replace(/[\s-]/g, ""); return /^\d{9,19}$/.test(c) && !/^(91|0)?[6-9]\d{9}$/.test(c); };
/** A plain amount or count, like 50000 or 50,000.00. */
const asNumber = (v: string): number | null => (/^[-+₹\s]*\d[\d,]*(\.\d+)?$/.test(v.trim()) && v.replace(/\D/g, "").length < 9 ? Number(v.replace(/[^\d.]/g, "")) : null);

function wordRe(v: string, whole: boolean): string {
  const t = v.trim();
  if (isCode(t)) {
    const c = [...t.replace(/[\s-]/g, "")].map(esc).join("[\\s-]{0,2}"), phone = /^[6-9]\d{9}$/.test(t.replace(/[\s-]/g, ""));
    return `(?<![${L}])${phone ? "(?:(?:\\+?91|0)[\\s-]{0,2})?" : ""}${c}(?![${L}])`;
  }
  const w = t.split(/[\s,]+/).filter(Boolean).map(esc).join("[\\s,]+");
  return whole ? `(?<![${L}])${w}(?![${L}])` : w;
}
/* 9 to 18 digits in one go, or in groups of 4; not part of an amount */
const ACCOUNT = /(?<![\d.,/-])(?:\d{9,18}|\d{4}(?:[ -]\d{4}){2,3}(?:[ -]\d{1,4})?|\d{4}[ -]\d{4}[ -]\d{1,4})(?![\d]|[.,]\d)/g;
const UPI = /(?<![\p{L}\p{N}._-])[\p{L}\p{N}][\p{L}\p{N}._-]{1,}@[a-z][a-z0-9]{1,}(?![\p{L}\p{N}-]|\.[a-z])/giu;
const AMOUNT = /(?<![\d.,])(?:₹\s?|Rs\.?\s?)?-?(?:\d{1,3}(?:,\d{2,3})+|\d+)\.\d{2}(?![\d]|\.\d)/gi;
const NUMBER = /(?<![\d.,])\d[\d,]*(?:\.\d+)?(?!\d)/g;

/** Overlapping places become one. */
export function merge(l: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of [...l].sort((a, b) => a.from - b.from || b.to - a.to)) { const p = out[out.length - 1]; if (p && s.from < p.to) p.to = Math.max(p.to, s.to); else out.push({ ...s }); }
  return out;
}
export function makeRules(want: Want[], on: { accounts: boolean; upi: boolean; amounts: boolean }): Rules {
  const res: { k: string; re: RegExp }[] = [], tight: { k: string; c: string; whole: boolean }[] = [], nums: { k: string; n: number }[] = [];
  for (const w of want) {
    const vals = [...new Set(w.values.map((v) => v.trim()).filter((v) => v.replace(/[\s,]/g, "").length > 0))].sort((a, b) => b.length - a.length);
    // one or two letters would match nearly everywhere: only as whole words
    if (vals.length) res.push({ k: w.k, re: new RegExp(vals.map((v) => wordRe(v, w.whole || v.length < 3)).join("|"), "giu") });
    for (const v of vals) {
      const n = asNumber(v), c = v.replace(/\s+/g, "").toLowerCase();
      if (n !== null) nums.push({ k: w.k, n });
      // words the page's text runs together or spaces out letter by letter
      if (c.length >= 5 && /[\s\d]/.test(v)) tight.push({ k: w.k, c, whole: w.whole });
    }
  }
  const scan = (re: RegExp, k: string, t: string, out: Span[]): void => { re.lastIndex = 0; for (const m of t.matchAll(re)) if (m[0]) out.push({ from: m.index, to: m.index + m[0].length, k }); };
  const alnum = new RegExp(`[${L}]`, "u");
  function words(t: string): Span[] {
    const out: Span[] = [];
    for (const r of res) scan(r.re, r.k, t, out);
    if (nums.length) for (const m of t.matchAll(NUMBER)) { const v = Number(m[0].replace(/,/g, "")), h = nums.find((x) => x.n === v); if (h) out.push({ from: m.index, to: m.index + m[0].length, k: h.k }); }
    if (tight.length) {
      let c = ""; const at: number[] = [];
      for (let i = 0; i < t.length; i++) if (!/\s/.test(t[i]!)) { const l = t[i]!.toLowerCase(); c += l.length === 1 ? l : t[i]!; at.push(i); }
      for (const w of tight) for (let i = c.indexOf(w.c); i >= 0; i = c.indexOf(w.c, i + 1)) {
        const from = at[i]!, to = at[i + w.c.length - 1]! + 1;
        if ((w.whole || isCode(w.c)) && ((from > 0 && alnum.test(t[from - 1]!)) || (to < t.length && alnum.test(t[to]!)))) continue;
        out.push({ from, to, k: w.k });
      }
    }
    return merge(out);
  }
  return {
    words, amounts: on.amounts, numbers: nums.map((x) => x.n),
    find(t) {
      const out = words(t);
      if (on.accounts) scan(ACCOUNT, "accounts", t, out);
      if (on.upi) scan(UPI, "upi", t, out);
      if (on.amounts) scan(AMOUNT, "amounts", t, out);
      return merge(out);
    },
  };
}
/** The text with every place replaced. */
export function blank(t: string, spans: Span[]): string { let o = "", p = 0; for (const s of merge(spans)) { o += t.slice(p, s.from) + MARK; p = s.to; } return o + t.slice(p); }
/** A file's own name can hold a name or a number too. */
export function safeName(name: string, r: Rules): string {
  const i = name.lastIndexOf("."), stem = i > 0 ? name.slice(0, i) : name, ext = i > 0 ? name.slice(i) : "";
  // names join words with _ and -: read them as spaces
  const s = stem.replace(/_/g, " "), sp = r.find(s);
  return (sp.length ? blank(s, sp).replaceAll(MARK, "hidden") : stem).trim() + ext;
}
