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
  // objects: 1 catalog, 2 pages, 3 F1, 4 F2, then a page and its content for each page
  const objs: string[] = [];
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ");
  objs.push("<< /Type /Catalog /Pages 2 0 R >>");
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objs.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  pages.forEach((c, i) => {
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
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
