/** Reading text tables and old .xls files into rows of cells, with no library (for bank statements, 27 Dec 2026). */
import type { Row } from "./bankread.ts";

export const rowsOf = (a: unknown[][]): Row[] => a.map((r) => [...(r ?? [])].map((v, x) => ({ x, v: typeof v === "number" ? v : String(v ?? "").trim() })).filter((c) => c.v !== ""));

/** Comma, tab, semicolon or pipe separated text, with quotes. */
export function textRows(t: string): Row[] {
  const L = t.split(/\r?\n/).slice(0, 60), n = (c: string): number => L.reduce((a, l) => a + Math.min(12, l.split(c).length - 1), 0), sep = ["\t", ",", ";", "|"].sort((a, b) => n(b) - n(a))[0]!;
  const out: string[][] = []; let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"' && !cur.trim()) { q = true; cur = ""; }
    else if (c === sep) { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); out.push(row); row = []; cur = ""; }
    else if (c !== "\r") cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  return rowsOf(out.map((r) => r.map((x) => x.replace(/^="(.*)"$/, "$1"))));
}

/** The first sheet of an old .xls that has anything in it: text and numbers only. */
export function xlsRows(buf: Uint8Array): Row[] {
  const R: unknown[][] = []; for (const [r, c, v] of xlsSheets(buf).find((s) => s.cells.length)?.cells ?? []) (R[r] ??= [])[c] = v;
  return rowsOf([...R].map((x) => x ?? []));
}
/** One cell of an old .xls: row, column, value, and whether it's a date. */
export type XlsCell = [row: number, col: number, value: string | number, date?: boolean];
/** Every sheet of an old .xls (BIFF8 in an OLE file). */
export function xlsSheets(buf: Uint8Array): { name: string; cells: XlsCell[] }[] {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), u16 = (p: number): number => dv.getUint16(p, true), u32 = (p: number): number => dv.getUint32(p, true);
  const ss = 1 << u16(30), mini = 1 << u16(32), sec = (n: number): number => (n + 1) * ss, END = 0xfffffffa;
  const fatSecs: number[] = []; for (let i = 0; i < 109; i++) { const s = u32(76 + i * 4); if (s < END) fatSecs.push(s); }
  for (let s = u32(68), n = 0; s < END && n < 1000; n++) { const p = sec(s); for (let i = 0; i < ss / 4 - 1; i++) { const f = u32(p + i * 4); if (f < END) fatSecs.push(f); } s = u32(p + ss - 4); }
  const fat = (s: number): number => { const f = fatSecs[Math.floor(s / (ss / 4))]; return f === undefined ? 0xffffffff : u32(sec(f) + (s % (ss / 4)) * 4); };
  const chain = (s0: number): Uint8Array<ArrayBuffer> => { const p: Uint8Array[] = []; for (let s = s0, n = 0; s < END && n < buf.length / ss + 2; s = fat(s), n++) p.push(buf.subarray(sec(s), sec(s) + ss)); const o = new Uint8Array(p.reduce((a, x) => a + x.length, 0)); let q = 0; for (const x of p) { o.set(x, q); q += x.length; } return o; };
  const dir = chain(u32(48)), dd = new DataView(dir.buffer); let wb: { s: number; n: number } | null = null, root = { s: 0, n: 0 };
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    const nl = dd.getUint16(p + 64, true), nm = new TextDecoder("utf-16le").decode(dir.subarray(p, p + Math.max(0, nl - 2))), e = { s: dd.getUint32(p + 116, true), n: dd.getUint32(p + 120, true) };
    if (dir[p + 66] === 5) root = e; else if (/^(Workbook|Book)$/i.test(nm)) wb = e;
  }
  if (!wb) throw new Error("no workbook");
  let W: Uint8Array;
  if (wb.n >= u32(56)) W = chain(wb.s).subarray(0, wb.n);
  else {   // a small file lives in the mini stream
    const ms = chain(root.s), mf = chain(u32(60)), md = new DataView(mf.buffer), o = new Uint8Array(Math.ceil(wb.n / mini) * mini);
    for (let s = wb.s, q = 0; s < END && q < o.length; s = md.getUint32(s * 4, true), q += mini) o.set(ms.subarray(s * mini, s * mini + mini), q);
    W = o.subarray(0, wb.n);
  }
  const w = new DataView(W.buffer, W.byteOffset, W.byteLength), sst: string[] = [], out: { name: string; cells: XlsCell[] }[] = [], names = new Map<number, string>(), fmts = new Map<number, string>(), xfs: number[] = [];
  let cells: XlsCell[] = [];
  /** Is a cell's look a date's? The built-in ones, or a format with a day, month or year in it. */
  const isDate = (xf: number): boolean => { const f = xfs[xf] ?? 0, t = fmts.get(f); return t === undefined ? (f >= 14 && f <= 17) || f === 22 : /[dy]|m{3}/i.test(t.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")) && !/[#0]/.test(t); };
  const rkv = (v: number): number => { if (v & 2) { const i = (v | 0) >> 2; return v & 1 ? i / 100 : i; } const b = new DataView(new ArrayBuffer(8)); b.setUint32(0, (v & 0xfffffffc) >>> 0); const f = b.getFloat64(0); return v & 1 ? f / 100 : f; };
  const plain = (p: number, n: number, wide: boolean): string => wide ? new TextDecoder("utf-16le").decode(W.subarray(p, p + n * 2)) : new TextDecoder("windows-1252").decode(W.subarray(p, p + n));
  let last: [number, number] | null = null;
  for (let p = 0; p + 4 <= W.length;) {
    const id = w.getUint16(p, true), n = w.getUint16(p + 2, true), b = p + 4; p = b + n;
    if (id === 0x809) { if (w.getUint16(b + 2, true) === 0x10) { cells = []; out.push({ name: names.get(b - 4) ?? `Sheet${out.length + 1}`, cells }); } }
    else if (id === 0x85) names.set(w.getUint32(b, true), plain(b + 8, W[b + 6]!, !!(W[b + 7]! & 1)));
    else if (id === 0x41e) fmts.set(w.getUint16(b, true), plain(b + 5, w.getUint16(b + 2, true), !!(W[b + 4]! & 1)));
    else if (id === 0xe0) xfs.push(w.getUint16(b + 2, true));
    else if (id === 0xfc) {   // shared strings, which run on into CONTINUE records
      const seg: [number, number][] = [[b, b + n]]; while (p + 4 <= W.length && w.getUint16(p, true) === 0x3c) { const m = w.getUint16(p + 2, true); seg.push([p + 4, p + 4 + m]); p += 4 + m; }
      let si = 0, q = b + 8; const total = w.getUint32(b + 4, true), hop = (): void => { while (q >= seg[si]![1] && si < seg.length - 1) { q = seg[++si]![0] + (q - seg[si - 1]![1]); } };
      for (let i = 0; i < total; i++) {
        hop(); if (q + 3 > W.length) break;
        let left = w.getUint16(q, true), fl = W[q + 2]!; q += 3; let rich = 0, ext = 0, s = "";
        if (fl & 8) { rich = w.getUint16(q, true); q += 2; } if (fl & 4) { ext = w.getUint32(q, true); q += 4; }
        while (left > 0) {
          if (q >= seg[si]![1]) { if (si >= seg.length - 1) break; q = seg[++si]![0]; fl = (fl & ~1) | (W[q]! & 1); q++; }
          const wide = !!(fl & 1), k = Math.min(left, Math.floor((seg[si]![1] - q) / (wide ? 2 : 1))); if (!k) { q = seg[si]![1]; continue; }
          s += plain(q, k, wide); q += k * (wide ? 2 : 1); left -= k;
        }
        q += rich * 4 + ext; sst.push(s);
      }
    } else if (out.length) {
      const r = (): number => w.getUint16(b, true), c = (): number => w.getUint16(b + 2, true), dt = (at = b + 4): boolean => isDate(w.getUint16(at, true));
      if (id === 0xfd) cells.push([r(), c(), sst[w.getUint32(b + 6, true)] ?? ""]);
      else if (id === 0x203) cells.push([r(), c(), w.getFloat64(b + 6, true), dt()]);
      else if (id === 0x27e) cells.push([r(), c(), rkv(w.getUint32(b + 6, true)), dt()]);
      else if (id === 0xbd) for (let i = 0; i < (n - 6) / 6; i++) cells.push([r(), c() + i, rkv(w.getUint32(b + 4 + i * 6 + 2, true)), dt(b + 4 + i * 6)]);
      else if (id === 0x204) { const l = w.getUint16(b + 6, true); cells.push([r(), c(), plain(b + 9, l, !!(W[b + 8]! & 1))]); }
      else if (id === 0x06) { if (w.getUint16(b + 12, true) !== 0xffff) cells.push([r(), c(), w.getFloat64(b + 6, true), dt()]); else if (W[b + 6] === 0) last = [r(), c()]; }
      else if (id === 0x207 && last) { cells.push([...last, plain(b + 3, w.getUint16(b, true), !!(W[b + 2]! & 1))]); last = null; }
    }
  }
  return out;
}

