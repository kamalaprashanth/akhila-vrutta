/**
 * Hide details in an Excel file (approved mockups, 30 Dec 2026). An .xlsx is a zip of XML parts: only the parts that hold
 * something to hide are changed, so the rest of the workbook (looks, charts, macros) stays as it was. A hidden cell becomes
 * plain text with [HIDDEN] in it; its formula goes. The finished file is opened again and searched before it's given out.
 * Old .xls files are read and made into a plain .xlsx first.
 */
import { textRows, xlsSheets } from "../../money/calc/sheets.ts";
import { blank, MARK, type Rules } from "./rules.ts";
import { unzip, zip, type Parts } from "./zip.ts";

export interface Cell { ref: string; r: number; c: number; /** as shown, more or less */ show: string; /** other ways it could be written: a date's, a long number's */ also: string[]; num: number | null; date: boolean; formula: string }
export interface Sheet { name: string; path: string; cells: Cell[]; rows: number; cols: number }
export interface Book { parts: Parts; sheets: Sheet[]; warn: string[] }
/** `off`: found, but shown again by you; `add`: cells you hid. Both are "sheet number!cell". */
export interface CellMarks { off: Set<string>; add: Set<string> }
export interface Hidden { cells: Map<string, string>; other: { what: string; where: string }[]; totals: { sheet: number; ref: string; of: string }[] }

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const dec = (b: Uint8Array | undefined): string => (b ? new TextDecoder().decode(b) : "");
const parse = (t: string): Document => { const d = new DOMParser().parseFromString(t, "application/xml"); if (d.getElementsByTagName("parsererror").length) throw new Error("A part of this workbook can't be read."); return d; };
const all = (d: Document | Element, n: string): Element[] => [...d.getElementsByTagNameNS("*", n)];
const kids = (e: Element, n: string): Element[] => [...e.children].filter((x) => x.localName === n);
export const colName = (i: number): string => { let s = ""; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const colNo = (s: string): number => [...s].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
const refOf = (s: string): [number, number] => { const m = /^\$?([A-Z]+)\$?(\d+)$/.exec(s); return m ? [Number(m[2]) - 1, colNo(m[1]!)] : [0, 0]; };
/** All the text in an element that may be split over runs. */
const words = (e: Element): string => all(e, "t").filter((t) => t.parentElement?.localName !== "rPh").map((t) => t.textContent ?? "").join("");
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], p2 = (n: number): string => String(n).padStart(2, "0");
/** An Excel day number, written the ways people write dates. */
function dates(n: number, from1904: boolean): string[] {
  const d = new Date(Math.round((n + (from1904 ? 1462 : 0) - 25569) * 864e5)); if (isNaN(+d)) return [];
  const y = d.getUTCFullYear(), m = d.getUTCMonth(), a = d.getUTCDate(), M = MON[m]!, s = M.slice(0, 3);
  return [`${p2(a)} ${s} ${y}`, `${p2(a)}-${s}-${y}`, `${a}-${s}-${y}`, `${a} ${s} ${y}`, `${a} ${M} ${y}`, `${M} ${a}, ${y}`, `${p2(a)}/${p2(m + 1)}/${y}`, `${p2(a)}-${p2(m + 1)}-${y}`, `${a}/${m + 1}/${y}`, `${y}-${p2(m + 1)}-${p2(a)}`, `${p2(a)}-${s}-${p2(y % 100)}`, `${m + 1}/${a}/${y}`];
}
const plainNo = (n: number): string => (Number.isInteger(n) && Math.abs(n) < 1e21 ? BigInt(n).toString() : String(n));

function read(parts: Parts, warn: string[]): Book {
  const wbPath = [...parts.keys()].find((k) => /^xl\/workbook\.xml$/i.test(k)); if (!wbPath) throw new Error("This isn't an Excel workbook the app can open.");
  const wb = parse(dec(parts.get(wbPath))), rel = new Map(all(parse(dec(parts.get("xl/_rels/workbook.xml.rels"))), "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]));
  const from1904 = /^(1|true)$/.test(all(wb, "workbookPr")[0]?.getAttribute("date1904") ?? "");
  const shared = parts.has("xl/sharedStrings.xml") ? kids(parse(dec(parts.get("xl/sharedStrings.xml"))).documentElement, "si").map(words) : [];
  // each look's number format: is it a date, does it show paise
  const st = parts.has("xl/styles.xml") ? parse(dec(parts.get("xl/styles.xml"))) : null, code = new Map((st ? all(st, "numFmt") : []).map((f) => [f.getAttribute("numFmtId"), f.getAttribute("formatCode") ?? ""]));
  const xf = st ? kids(all(st, "cellXfs")[0] ?? st.documentElement, "xf").map((x) => { const id = x.getAttribute("numFmtId") ?? "0", c = (code.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""), n = Number(id); return { date: code.has(id) ? /[dy]|m{3}/i.test(c) && !/[#0]/.test(c) : (n >= 14 && n <= 17) || n === 22, two: code.has(id) ? /0\.00/.test(c) : [2, 4, 7, 8, 39, 40, 43, 44].includes(n), sep: code.has(id) ? /,/.test(c) : [3, 4, 37, 38, 39, 40, 41, 43].includes(n) }; }) : [];
  const sheets = all(wb, "sheet").flatMap((s): Sheet[] => {
    const id = [...s.attributes].find((a) => a.localName === "id")?.value ?? null, t = rel.get(id) ?? "", path = t.startsWith("/") ? t.slice(1) : `xl/${t.replace(/^\.\//, "")}`;
    if (!parts.has(path) || !/worksheets\//.test(path)) return [];
    const cells: Cell[] = []; let rows = 0, cols = 0, r = -1;
    for (const row of all(parse(dec(parts.get(path))), "row")) {
      r = row.getAttribute("r") ? Number(row.getAttribute("r")) - 1 : r + 1; let c = -1;
      for (const x of kids(row, "c")) {
        c = x.getAttribute("r") ? refOf(x.getAttribute("r")!)[1] : c + 1;
        const ty = x.getAttribute("t") ?? "n", v = kids(x, "v")[0]?.textContent ?? "", is = kids(x, "is")[0], f = xf[Number(x.getAttribute("s") ?? 0)], formula = kids(x, "f")[0]?.textContent ?? "";
        let show = "", also: string[] = [], num: number | null = null, date = false;
        if (ty === "s") show = shared[Number(v)] ?? ""; else if (ty === "inlineStr") show = is ? words(is) : ""; else if (ty === "b") show = v === "1" ? "TRUE" : v ? "FALSE" : ""; else if (ty === "str" || ty === "e" || ty === "d") show = v;
        else if (v !== "") {
          num = Number(v); date = !!f?.date; const pl = plainNo(num);
          if (date) { const d = dates(num, from1904); show = d[0] ?? v; also = [...d.slice(1), pl]; }
          else { const two = !!f?.two || (Math.abs(num) >= 1 && !Number.isInteger(num)); show = two ? num.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : f?.sep ? num.toLocaleString("en-IN", { maximumFractionDigits: 0 }) : pl; also = [pl]; }
        }
        if (show || formula) { cells.push({ ref: `${colName(c)}${r + 1}`, r, c, show, also, num, date, formula }); rows = Math.max(rows, r + 1); cols = Math.max(cols, c + 1); }
      }
    }
    return [{ name: s.getAttribute("name") ?? "Sheet", path, cells, rows, cols }];
  });
  if (!sheets.length) throw new Error("This workbook has no sheets to show.");
  const has = (re: RegExp): boolean => [...parts.keys()].some((k) => re.test(k));
  if (has(/\/media\//i)) warn.push("It has pictures. Words in them aren't read, so look at them yourself.");
  if (has(/\/embeddings\//i)) warn.push("It has other files inside it, which aren't checked.");
  if (has(/vbaProject\.bin$/i)) warn.push("It has macros, whose code isn't checked.");
  return { parts, sheets, warn };
}
const x = (s: unknown): string => String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** Rows of values as a plain workbook (an old .xls, or a table a bank named .xls). */
function plainBook(sheets: { name: string; cells: [number, number, string | number, boolean?][] }[]): Parts {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", P = "http://schemas.openxmlformats.org/package/2006", te = new TextEncoder(), out: Parts = new Map(), put = (n: string, t: string): void => { out.set(n, te.encode(head + t)); };
  put("[Content_Types].xml", `<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`);
  put("_rels/.rels", `<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  put("xl/workbook.xml", `<workbook xmlns="${NS}" xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || `Sheet${i + 1}`)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`);
  put("xl/_rels/workbook.xml.rels", `<Relationships xmlns="${P}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`);
  put("xl/styles.xml", `<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\ mmm\\ yyyy"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`);
  sheets.forEach((s, i) => {
    const rows = new Map<number, Map<number, [string | number, boolean]>>(); for (const [r, c, v, d] of s.cells) { if (v === "") continue; if (!rows.has(r)) rows.set(r, new Map()); rows.get(r)!.set(c, [v, !!d]); }
    put(`xl/worksheets/sheet${i + 1}.xml`, `<worksheet xmlns="${NS}"><sheetFormatPr defaultColWidth="18" defaultRowHeight="15"/><sheetData>${[...rows].sort((a, b) => a[0] - b[0]).map(([r, cs]) => `<row r="${r + 1}">${[...cs].sort((a, b) => a[0] - b[0]).map(([c, [v, d]]) => typeof v === "number" && isFinite(v) ? `<c r="${colName(c)}${r + 1}"${d ? ' s="1"' : Number.isInteger(v) ? "" : ' s="2"'}><v>${v}</v></c>` : `<c r="${colName(c)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`).join("")}</row>`).join("")}</sheetData></worksheet>`);
  });
  return out;
}
export async function openBook(b: Uint8Array<ArrayBuffer>): Promise<Book> {
  if (b[0] === 0x50 && b[1] === 0x4b) return read(await unzip(b), []);
  if (b[0] === 0xd0 && b[1] === 0xcf) {
    let s: ReturnType<typeof xlsSheets>; try { s = xlsSheets(b); } catch { throw new Error("This Excel file has a password, or isn't one the app can open. Take its password off in Excel and add it again."); }
    if (!s.some((q) => q.cells.length)) throw new Error("There's nothing to read in this file.");
    return read(plainBook(s), ["It's an old .xls file, so the copy is a plain .xlsx: the values, without colours, formulas or charts."]);
  }
  // some banks give a web page or plain text named .xls
  const t = b[0] === 0xff && b[1] === 0xfe ? new TextDecoder("utf-16le").decode(b) : new TextDecoder().decode(b), cells: [number, number, string | number][] = [];
  if (t.slice(0, 4000).includes("\u0000")) throw new Error("This isn't an Excel file the app can open.");
  if (/<(html|table|tr)\b/i.test(t.slice(0, 5000))) [...new DOMParser().parseFromString(t, "text/html").querySelectorAll("tr")].forEach((tr, r) => { let c = 0; for (const td of tr.children) { cells.push([r, c, (td.textContent ?? "").trim()]); c += Number(td.getAttribute("colspan") ?? 1) || 1; } });
  else textRows(t).forEach((r, i) => { for (const v of r) cells.push([i, v.x, v.v]); });
  if (!cells.length) throw new Error("There's nothing to read in this file.");
  return read(plainBook([{ name: "Sheet1", cells }]), ["It isn't a real Excel file inside, so the copy is a plain .xlsx with its values."]);
}

/** What a cell says once hidden: its text with the found places blanked, or [HIDDEN] for a number, a date or a cell you picked. */
function cellTo(c: Cell, r: Rules): string | null {
  if (c.num === null) { const s = r.find(c.show); if (s.length) return blank(c.show, s); if (c.formula && r.words(c.formula).length) return MARK; return null; }
  if (r.amounts && !c.date && (/\.\d\d$/.test(c.show) || !Number.isInteger(c.num))) return MARK;
  return [c.show, ...c.also].some((t) => r.find(t).length) || r.numbers.includes(Math.abs(c.num)) || (c.formula && r.words(c.formula).length) ? MARK : null;
}
/** The cells and ranges a formula reads, each with its sheet. */
interface Range { sheet: number; r1: number; r2: number; c1: number; c2: number }
function refsIn(f: string, b: Book, own: number): Range[] {
  const out: Range[] = [];
  for (const q of f.replace(/"[^"]*"/g, "").matchAll(/(?:'((?:[^']|'')+)'!|([\p{L}\p{N}_.]+)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?(?![\p{L}\p{N}(])/gu)) {
    const n = q[1]?.replace(/''/g, "'") ?? q[2], sheet = n === undefined ? own : b.sheets.findIndex((s) => s.name.toLowerCase() === n.toLowerCase()); if (sheet < 0) continue;
    const r = Number(q[4]) - 1, c = colNo(q[3]!), r9 = q[6] ? Number(q[6]) - 1 : r, c9 = q[5] ? colNo(q[5]) : c; out.push({ sheet, r1: Math.min(r, r9), r2: Math.max(r, r9), c1: Math.min(c, c9), c2: Math.max(c, c9) });
  }
  return out;
}
const cellsIn = (l: Cell[][], q: Range): Cell[] => (l[q.sheet] ?? []).filter((c) => c.r >= q.r1 && c.r <= q.r2 && c.c >= q.c1 && c.c <= q.c2);
const OTHER = /^xl\/(comments[^/]*|threadedComments\/[^/]*|persons\/[^/]*|drawings\/[^/]*|charts\/[^/]*)\.(xml|vml)$|^xl\/comments\/[^/]*\.xml$/i;
/** Pieces of text in a part that isn't a sheet: comments, text boxes, charts. */
const pieces = (d: Document): Element[] => { const g = [...all(d, "comment").flatMap((c) => all(c, "text")), ...all(d, "threadedComment").flatMap((c) => all(c, "text")), ...all(d, "p").filter((p) => all(p, "t").length)]; return g.length ? g : []; };
const sayOf = (e: Element): string => (all(e, "t").length ? words(e) : e.textContent ?? "");

/** Everything to hide in the workbook, as it stands. */
export function findIn(b: Book, r: Rules, m: CellMarks): Hidden {
  const cells = new Map<string, string>(), other: Hidden["other"] = [], totals: Hidden["totals"] = [];
  b.sheets.forEach((s, i) => {
    for (const c of s.cells) { const id = `${i}!${c.ref}`, to = m.add.has(id) ? MARK : cellTo(c, r); if (to !== null && !m.off.has(id)) cells.set(id, to); }
    if (r.find(s.name).length) other.push({ what: "Sheet name", where: `Sheet ${i + 1}, called ${s.name}` });
  });
  for (const [k, v] of b.parts) {
    if (!OTHER.test(k) || k.endsWith(".vml")) continue;
    const d = parse(dec(v)), n = pieces(d).filter((e) => r.find(sayOf(e)).length).length;
    if (n && !/threadedComments/i.test(k)) other.push({ what: /comments/i.test(k) ? `${n} comment${n === 1 ? "" : "s"}` : /charts\//i.test(k) ? "Words in a chart" : `${n} text box${n === 1 ? "" : "es"}`, where: "Hidden with the cells" });
  }
  // a cell whose formula only repeats a hidden one (=November!D4) goes with it, on any sheet, and so on down a chain
  const uses = b.sheets.flatMap((s, i) => s.cells.filter((c) => c.formula).map((c) => ({ i, c, refs: refsIn(c.formula, b, i) })));
  const gone = b.sheets.map((s, i) => s.cells.filter((c) => cells.has(`${i}!${c.ref}`)));   // only these are looked through, so a big book stays quick
  for (let more = true; more;) {
    more = false;
    for (const u of uses) {
      const id = `${u.i}!${u.c.ref}`; if (cells.has(id) || m.off.has(id) || (u.c.num === null && !u.c.show)) continue;
      const same = u.refs.some((q) => cellsIn(gone, q).some((g) => (g.num !== null ? g.num === u.c.num : g.show.length > 2 && u.c.show.includes(g.show))));
      if (same) { cells.set(id, MARK); gone[u.i]!.push(u.c); more = true; }
    }
  }
  // a hidden amount that a total still showing gives away
  for (const u of uses) {
    if (u.c.num === null || cells.has(`${u.i}!${u.c.ref}`)) continue;
    for (const q of u.refs) { const g = cellsIn(gone, q).find((x) => x.num !== null && !x.date); if (g) { totals.push({ sheet: u.i, ref: u.c.ref, of: q.sheet === u.i ? g.ref : `${g.ref} on ${b.sheets[q.sheet]!.name}` }); break; } }
  }
  return { cells, other, totals };
}
export const countOf = (h: Hidden): number => h.cells.size + h.other.length;

const out = (d: Document): Uint8Array<ArrayBuffer> => { const s = new XMLSerializer().serializeToString(d); return new TextEncoder().encode(s.startsWith("<?xml") ? s : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${s}`); };
class Stuck extends Error {}
const stuck = (what: string): never => { throw new Stuck(`Something to hide is also in ${what}, which the app can't change safely. Remove it in Excel and add the file again.`); };
/** Sheet names in a formula: 'My sheet'!A1 or Sheet!A1. */
function repoint(f: string, names: Map<string, string>): string { let t = f; for (const [a, b] of names) { const q = `'${a.replace(/'/g, "''")}'!`; t = t.replaceAll(q, `'${b}'!`); if (/^[\p{L}\p{N}_.]+$/u.test(a)) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}_.'])${a.replace(/[.]/g, "\\.")}!`, "gu"), `'${b}'!`); } return t; }

/** The finished copy: changed, zipped, opened again and searched. */
export async function makeBook(b: Book, r: Rules, m: CellMarks): Promise<{ blob: Blob; n: number }> {
  const h = findIn(b, r, m), P: Parts = new Map(b.parts), names = new Map<string, string>();
  b.sheets.forEach((s, i) => { if (r.find(s.name).length) names.set(s.name, `Sheet ${i + 1} (hidden name)`); });
  const goneNum = new Set<number>(), goneText = new Set<string>(); let formulas = false; const used = new Set<number>(), shared = P.has("xl/sharedStrings.xml") ? parse(dec(P.get("xl/sharedStrings.xml"))) : null;
  for (const [i, s] of b.sheets.entries()) {
    const d = parse(dec(P.get(s.path))), by = new Map(s.cells.map((c) => [c.ref, c])), broken = new Set<string>(), at = new Map<string, Element>(); let rr = -1;
    for (const row of all(d, "row")) { rr = row.getAttribute("r") ? Number(row.getAttribute("r")) - 1 : rr + 1; let cc = -1; for (const c of kids(row, "c")) { cc = c.getAttribute("r") ? refOf(c.getAttribute("r")!)[1] : cc + 1; at.set(`${colName(cc)}${rr + 1}`, c); } }
    const put = (el: Element, t: string): void => {
      const f = kids(el, "f")[0]; if (f) { formulas = true; if (f.getAttribute("t") === "shared") broken.add(f.getAttribute("si") ?? ""); if (f.getAttribute("t") === "array" && /:/.test(f.getAttribute("ref") ?? "")) stuck("a formula that fills several cells"); }
      while (el.firstChild) el.firstChild.remove();
      el.setAttribute("t", "inlineStr"); el.removeAttribute("cm"); el.removeAttribute("vm");
      const is = d.createElementNS(NS, "is"), tt = d.createElementNS(NS, "t"); tt.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve"); tt.textContent = t; is.append(tt); el.append(is);
    };
    const now = new Map<string, string>();
    for (const [ref, el] of at) { const to = h.cells.get(`${i}!${ref}`); if (to === undefined) continue; const c = by.get(ref)!; if (c.num !== null) goneNum.add(c.num); else goneText.add(c.show); put(el, to); now.set(ref, to); }
    // a formula filled down a column is kept once and shared: without it, the others keep their results as values
    if (broken.size) for (const el of at.values()) { const f = kids(el, "f")[0]; if (f?.getAttribute("t") === "shared" && broken.has(f.getAttribute("si") ?? "")) { f.remove(); formulas = true; } }
    // a table's headings are kept twice, in its cells and in the table: they must say the same, each only once
    const rp = s.path.replace(/([^/]+)$/, "_rels/$1.rels");
    if (now.size && P.has(rp)) for (const q of all(parse(dec(P.get(rp))), "Relationship")) {
      if (!/\/table$/.test(q.getAttribute("Type") ?? "")) continue;
      const tp = (q.getAttribute("Target") ?? "").replace(/^\.\.\//, "xl/").replace(/^\//, ""); if (!P.has(tp)) continue;
      const t = parse(dec(P.get(tp))), [r0, c0] = refOf((t.documentElement.getAttribute("ref") ?? "A1").split(":")[0]!), cols = all(t, "tableColumn"), had = new Set(cols.map((c) => c.getAttribute("name")));
      if (t.documentElement.getAttribute("headerRowCount") === "0") continue;
      let ch = false;
      cols.forEach((c, n) => { const ref = `${colName(c0 + n)}${r0 + 1}`, to = now.get(ref); if (to === undefined) return; const old = c.getAttribute("name") ?? ""; let nm = to; for (let k = 2; had.has(nm); k++) nm = `${to} ${k}`; had.add(nm); if (nm !== to) put(at.get(ref)!, nm); c.setAttribute("name", nm); ch = true; if ([...P].some(([k, v]) => /^xl\/(worksheets|tables)\//.test(k) && dec(v).includes(`[${x(old)}]`))) stuck("a table heading that formulas use"); });
      if (ch) P.set(tp, out(t));
    }
    for (const f of all(d, "f")) { const t = f.textContent ?? "", u = repoint(t, names); if (u !== t) f.textContent = u; }
    // the rest of the sheet: links, drop-down lists, colouring rules, print headers
    for (const l of all(d, "hyperlink")) for (const a of ["display", "tooltip", "location"]) { const v = l.getAttribute(a); if (v) { const u = repoint(v, names); l.setAttribute(a, r.find(u).length ? (a === "location" ? "A1" : blank(u, r.find(u))) : u); } }
    for (const e of [...all(d, "formula"), ...all(d, "formula1"), ...all(d, "formula2")]) { const u = repoint(e.textContent ?? "", names); if (u !== e.textContent) e.textContent = u; if (r.words(u).length) { if (u.startsWith('"')) e.textContent = blank(u, r.words(u)); else stuck("a colouring rule or drop-down list"); } }
    for (const e of all(d, "dataValidation")) for (const a of ["prompt", "promptTitle", "error", "errorTitle"]) { const v = e.getAttribute(a); if (v && r.find(v).length) e.setAttribute(a, blank(v, r.find(v))); }
    for (const e of [...all(d, "headerFooter")].flatMap((q) => [...q.children])) { const v = e.textContent ?? ""; if (r.find(v).length) e.textContent = blank(v, r.find(v)); }
    for (const e of [...all(d, "filter"), ...all(d, "customFilter")]) { const v = e.getAttribute("val") ?? ""; if (v && (r.find(v).length || goneText.has(v))) stuck("a filter that's switched on"); }
    for (const el of at.values()) if (el.getAttribute("t") === "s") used.add(Number(kids(el, "v")[0]?.textContent ?? -1));
    P.set(s.path, out(d));
  }
  // words no cell uses any more go from the list all the sheets share
  if (shared) { kids(shared.documentElement, "si").forEach((si, i) => { if (used.has(i)) return; while (si.firstChild) si.firstChild.remove(); si.append(shared.createElementNS(NS, "t")); }); P.set("xl/sharedStrings.xml", out(shared)); }
  if (formulas && P.has("xl/calcChain.xml")) {
    P.delete("xl/calcChain.xml");
    for (const [k, tag, at] of [["[Content_Types].xml", "Override", "PartName"], ["xl/_rels/workbook.xml.rels", "Relationship", "Target"]] as const) { const d = parse(dec(P.get(k))); for (const e of all(d, tag)) if (/calcChain\.xml$/.test(e.getAttribute(at) ?? "")) e.remove(); P.set(k, out(d)); }
  }
  for (const [k, v] of [...P]) {
    if (b.sheets.some((s) => s.path === k) || k === "xl/sharedStrings.xml" || k === "xl/styles.xml" || k.startsWith("xl/theme/") || k === "[Content_Types].xml") continue;
    if (k.endsWith(".vml")) { const t = dec(v), s = r.words(t); if (s.length) P.set(k, new TextEncoder().encode(blank(t, s))); continue; }
    if (!/\.(xml|rels)$/i.test(k)) continue;
    const d = parse(dec(v)), before = new XMLSerializer().serializeToString(d);
    if (k === "xl/workbook.xml") {
      for (const s of all(d, "sheet")) { const n = names.get(s.getAttribute("name") ?? ""); if (n) s.setAttribute("name", n); }
      for (const n of all(d, "definedName")) { n.textContent = repoint(n.textContent ?? "", names); if (r.words(`${n.getAttribute("name") ?? ""} ${n.textContent}`).length) stuck("a named range"); }
      for (const n of [...all(d, "fileSharing"), ...[...d.documentElement.children].filter((e) => e.localName === "AlternateContent")]) n.remove();   // who saved it, and the folder it was in
    } else if (/^docProps\/(core|app)\.xml$/.test(k)) {
      for (const e of [...d.documentElement.children]) { if (/^(creator|lastModifiedBy|title|subject|description|keywords|category|Company|Manager|HyperlinkBase)$/.test(e.localName)) e.textContent = ""; else if (/^(TitlesOfParts|HeadingPairs)$/.test(e.localName)) e.remove(); }
    } else if (k.endsWith(".rels")) {
      for (const e of all(d, "Relationship")) if (e.getAttribute("TargetMode") === "External" && r.find(decodeURIComponent((e.getAttribute("Target") ?? "").replace(/%(?![0-9a-f]{2})/gi, "%25"))).length) e.setAttribute("Target", "https://hidden.invalid/");
    } else if (/^xl\/(pivot|externalLinks\/)/i.test(k)) {
      const t = [...all(d, "*")].flatMap((e) => [...e.attributes].filter((a) => /^(v|name|caption|val|uniqueName|displayName)$/.test(a.localName)).map((a) => a.value)).concat(d.documentElement.textContent ?? "");
      if (t.some((q) => r.find(q).length || goneText.has(q))) stuck(/pivot/i.test(k) ? "a pivot table" : "numbers kept from another workbook"); continue;
    } else {
      for (const e of pieces(d)) { const t = sayOf(e), s = r.find(t); if (!s.length) continue; const l = all(e, "t"); if (l.length) l.forEach((q, i) => { q.textContent = i ? "" : blank(t, s); }); else e.textContent = blank(t, s); }
      for (const e of [...all(d, "author"), ...all(d, "person")]) { const v = e.localName === "person" ? e.getAttribute("displayName") ?? "" : e.textContent ?? ""; if (r.find(v).length) { if (e.localName === "person") for (const a of ["displayName", "userId"]) e.setAttribute(a, MARK); else e.textContent = MARK; } }
      if (/^xl\/charts\//i.test(k)) {
        for (const e of all(d, "f")) e.textContent = repoint(e.textContent ?? "", names);
        for (const e of all(d, "v")) { const t = e.textContent ?? "", nu = !!e.closest("numCache,numLit") || /^num/.test(e.parentElement?.parentElement?.localName ?? ""); if (nu ? goneNum.has(Number(t)) || r.numbers.includes(Number(t)) || r.find(t).length : goneText.has(t) || r.find(t).length) e.textContent = nu ? "0" : MARK; }
      }
      for (const e of all(d, "*")) for (const a of [...e.attributes]) if (/^(descr|title|name|displayName|caption)$/.test(a.localName) && !/^(tableColumn|table|font|latin)$/.test(e.localName) && r.find(a.value).length) a.value = blank(a.value, r.find(a.value));
      if (/^customXml\//i.test(k) && r.find(d.documentElement.textContent ?? "").length) stuck("details another program added");
      if (/^docProps\/custom/i.test(k)) for (const e of all(d, "*")) if (!e.children.length && r.find(e.textContent ?? "").length) e.textContent = MARK;
    }
    if (new XMLSerializer().serializeToString(d) !== before) P.set(k, out(d));
  }
  const blob = new Blob([await zip(P)], { type: b.parts.has("xl/vbaProject.bin") ? "application/vnd.ms-excel.sheet.macroEnabled.12" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  await check(new Uint8Array(await blob.arrayBuffer()), r, m, h);
  return { blob, n: countOf(h) };
}
/** Opens the finished copy and looks for anything that should be gone, in every part that can hold words. */
async function check(b: Uint8Array<ArrayBuffer>, r: Rules, m: CellMarks, h: Hidden): Promise<void> {
  const k = read(await unzip(b), []), left = findIn(k, r, { off: m.off, add: new Set() });
  for (const [id, to] of h.cells) { const [i, ref] = id.split("!"), c = k.sheets[Number(i)]?.cells.find((q) => q.ref === ref); if (!c || (c.show !== to && !c.show.startsWith(to)) || c.formula) throw new Error(`Cell ${ref ?? ""} wasn't hidden.`); }
  if (left.cells.size || left.other.length) throw new Error("Something you hid was still inside the copy.");
  // words that you chose to show again are allowed to stay where they are; anything else of yours, anywhere, isn't
  const kept = new Set(k.sheets.flatMap((s, i) => s.cells.filter((c) => m.off.has(`${i}!${c.ref}`)).map((c) => c.show)));
  for (const [n, v] of k.parts) {
    if (!/\.(xml|rels|vml)$/i.test(n) || /^xl\/(worksheets|theme)\/|^xl\/styles\.xml|^\[Content/i.test(n)) continue;
    const t = n.endsWith(".vml") ? [dec(v)] : ((d): string[] => all(d, n === "xl/sharedStrings.xml" ? "si" : "*").filter((e) => n === "xl/sharedStrings.xml" || !e.children.length).map((e) => e.textContent ?? ""))(parse(dec(v)));
    if (t.some((q) => q && !kept.has(q) && r.words(q).length)) throw new Error(`Something you hid was still inside the copy, in ${n.split("/").pop() ?? n}.`);
  }
}
