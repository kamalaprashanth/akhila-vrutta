/** A plain text PDF (A4, Helvetica): a title, a line under it, and label–value lines, wrapped, over as many pages
    as needed. For the Records Summary (11 Dec 2026). */
const WIN: Record<string, number> = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99 };
/** Text in a PDF string: WinAnsi bytes, escaped; ₹ as "Rs ", anything else outside WinAnsi as "?". */
function pdfStr(s: string): string {
  let out = "";
  for (const ch of s.replace(/₹\s?/g, "Rs ")) {
    let c = ch.codePointAt(0)!;
    if (WIN[ch]) c = WIN[ch]!; else if (c > 255 || (c >= 0x80 && c < 0xa0)) c = 63;
    out += c === 40 || c === 41 || c === 92 ? `\\${ch}` : c < 32 || c > 126 ? `\\${c.toString(8).padStart(3, "0")}` : ch;
  }
  return out;
}
/** Splits text into lines of about `w` characters at spaces. */
function wrap(s: string, w: number): string[] {
  const out: string[] = [];
  for (const para of s.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      if ((line + " " + word).trim().length > w && line) { out.push(line); line = word; } else line = (line ? line + " " : "") + word;
      while (line.length > w) { out.push(line.slice(0, w)); line = line.slice(w); }
    }
    out.push(line);
  }
  return out;
}
export function textPdf(title: string, sub: string, lines: [string, string][]): Uint8Array<ArrayBuffer> {
  const pages: string[] = [];
  let ops: string[] = [], y = 800;
  const text = (x: number, size: number, bold: boolean, s: string): void => { ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${x} ${y} Td (${pdfStr(s)}) Tj ET`); };
  const need = (h: number): void => { if (y - h < 50) { pages.push(ops.join("\n")); ops = []; y = 800; } };
  text(50, 18, true, title); y -= 22; text(50, 10, false, sub); y -= 28;
  for (const [k, v] of lines) {
    const vl = wrap(v, 80);
    need(16 + vl.length * 14);
    text(50, 9, true, k.toUpperCase()); y -= 14;
    for (const l of vl) { text(50, 11, false, l); y -= 14; }
    y -= 8;
  }
  pages.push(ops.join("\n"));
  return build(pages, 595, 842);
}
/** The file itself, from each page's drawing. */
function build(pages: string[], w: number, h: number): Uint8Array<ArrayBuffer> {
  // objects: 1 catalog, 2 pages, 3 F1, 4 F2, then a page and its content for each page
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ");
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  pages.forEach((c, i) => {
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
  });
  let body = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const out = new Uint8Array(body.length);
  for (let i = 0; i < body.length; i++) out[i] = body.charCodeAt(i) & 0xff;
  return out;
}

// Helvetica's letter widths, in thousandths of the size (space to ~)
const HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const wide = (t: string, size: number, bold = false): number => { let n = 0; for (const c of t) n += HW[c.charCodeAt(0) - 32] ?? 600; return (n * size * (bold ? 1.06 : 1)) / 1000; };
/** Words into lines no wider than `w`; a word that is wider itself is cut. */
function fit(t: string, w: number, size: number, bold: boolean): string[] {
  const out: string[] = []; let line = "";
  for (const word of t.split(" ")) { const x = line ? `${line} ${word}` : word; if (wide(x, size, bold) <= w) { line = x; continue; } if (line) out.push(line); line = word; while (wide(line, size, bold) > w && line.length > 1) { let k = line.length - 1; while (k > 1 && wide(line.slice(0, k), size, bold) > w) k--; out.push(line.slice(0, k)); line = line.slice(k); } }
  out.push(line); return out;
}
export interface PdfTable { title: string; cols: { h: string; w: number; right?: boolean }[]; rows: string[][]; /** rows in bold, such as a total */ bold?: number[] }
/** Tables one under the other on A4 lying down, each with its heading again on a new page; then label and value lines (2 Jan 2027, the tax return for a CA). */
export function tablePdf(title: string, sub: string, tables: PdfTable[], after: [string, string][] = []): Uint8Array<ArrayBuffer> {
  const W = 842, H = 595, M = 36, S = 8, LH = 10.5, pages: string[] = []; let ops: string[] = [], y = H - 46;
  const text = (x: number, size: number, bold: boolean, t: string): void => { ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${pdfStr(t)}) Tj ET`); }, next = (): void => { pages.push(ops.join("\n")); ops = []; y = H - 46; }, rule = (at: number, g: number): void => { ops.push(`${g} G 0.5 w ${M} ${at.toFixed(1)} m ${W - M} ${at.toFixed(1)} l S`); };
  text(M, 17, true, title); y -= 16; text(M, 9.5, false, sub); y -= 26;
  for (const t of tables) {
    const all = t.cols.reduce((a, c) => a + c.w, 0), cw = t.cols.map((c) => (c.w / all) * (W - 2 * M)), at = cw.map((_, i) => M + cw.slice(0, i).reduce((a, x) => a + x, 0));
    const cells = (r: string[], bold: boolean): string[][] => (r[0] && r.every((x, i) => !i || !x) ? [fit(r[0], W - 2 * M, S, bold)] : t.cols.map((_, i) => fit(r[i] ?? "", cw[i]! - 7, S, bold))), draw = (L: string[][], bold: boolean): void => { const n = Math.max(...L.map((x) => x.length)); for (let k = 0; k < n; k++) { L.forEach((x, i) => { const q = x[k]; if (q) text(t.cols[i]!.right ? at[i]! + cw[i]! - 7 - wide(q, S, bold) : at[i]!, S, bold, q); }); y -= LH; } rule(y + LH - 3.5, 0.85); y -= 2.5; };
    const head = cells(t.cols.map((c) => c.h), true), hh = Math.max(...head.map((x) => x.length)) * LH; if (y - hh - 46 < 36) next();
    text(M, 11.5, true, t.title); y -= 15; draw(head, true);
    t.rows.forEach((r, i) => { const b = !!t.bold?.includes(i), L = cells(r, b), h = Math.max(...L.map((x) => x.length)) * LH; if (y - h < 32) { next(); text(M, 9.5, true, `${t.title}, continued`); y -= 14; draw(head, true); } draw(L, b); });
    y -= 16;
  }
  for (const [k, v] of after) { const L = v.split("\n").flatMap((p) => fit(p, W - 2 * M, 9, false)); if (y - 26 < 32) next(); text(M, 9, true, k); y -= 12; for (const l of L) { if (y < 32) next(); text(M, 9, false, l); y -= 11.5; } y -= 6; }
  next(); return build(pages, W, H);
}
