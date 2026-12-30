/**
 * Hide details in a PDF or a picture (approved mockups, 30 Dec 2026). The page's words are read and searched; where each
 * found letter stands is taken from where the page really drew it, never guessed: when that can't be told, the whole piece
 * of text it's in is hidden. A finished page is a picture with the boxes painted in, so nothing is left under them.
 * Places are fractions of the page (0 to 1), so they hold at any size.
 */
import { openPdf, type OpenPage, type OpenPdf } from "../../money/ui/pdf.ts";
import type { Rules, Span } from "./rules.ts";

export interface Box { x: number; y: number; w: number; h: number }
export interface Hit { id: string; k: string; text: string; boxes: Box[] }
interface Item { s: string; /** its start, the way it runs and its size, in page points from the top left */ x: number; y: number; dx: number; dy: number; w: number; h: number; box?: Box }
interface Glyph { x: number; y: number; blank: boolean }
/** One page: a PDF's, or a picture on its own. */
export interface Page {
  w: number; h: number;
  /** What's written on it, joined for searching; each letter knows its piece. Empty: a picture, nothing to read. */
  text: string; at: ([item: number, i: number] | null)[]; items: Item[];
  /** why nothing could be read: a scan, or letters whose meaning the file doesn't say */
  blind: "" | "picture" | "letters";
  draw(c: HTMLCanvasElement, scale: number): Promise<Glyph[]>;
}
export interface Doc { pages: Page[]; close(): void }

const mul = (m: number[], n: number[]): number[] => [m[0]! * n[0]! + m[2]! * n[1]!, m[1]! * n[0]! + m[3]! * n[1]!, m[0]! * n[2]! + m[2]! * n[3]!, m[1]! * n[2]! + m[3]! * n[3]!, m[0]! * n[4]! + m[2]! * n[5]! + m[4]!, m[1]! * n[4]! + m[3]! * n[5]! + m[5]!];
/** Private-use and broken characters: the file draws them but doesn't say what they are. */
const ODD = /[\uE000-\uF8FF\uFFFD\u0000-\u0008\u000E-\u001F]/g;

/** Every piece of text in reading order: rows from the top, each from the left; a wide gap is a tab, a new row a line. */
export function join(items: Item[]): { text: string; at: ([number, number] | null)[] } {
  const rows: { y: number; h: number; l: number[] }[] = [];
  items.forEach((it, i) => {
    if (!it.s.trim()) return;
    const flat = Math.abs(it.dy) < 0.05 && it.dx > 0, r = flat ? rows.find((q) => q.h > 0 && Math.abs(q.y - it.y) <= Math.max(1.5, 0.35 * Math.min(q.h, it.h))) : undefined;
    if (r) r.l.push(i); else rows.push({ y: it.y, h: flat ? it.h : 0, l: [i] });
  });
  rows.sort((a, b) => a.y - b.y);
  let text = ""; const at: ([number, number] | null)[] = [], put = (s: string, i: number | null): void => { for (let k = 0; k < s.length; k++) at.push(i === null ? null : [i, k]); text += s; };
  for (const r of rows) {
    let end: number | null = null;
    for (const i of r.l.sort((a, b) => items[a]!.x - items[b]!.x)) {
      const it = items[i]!;
      if (end !== null) { const gap = it.x - end; if (gap > 1.2 * it.h) put("\t", null); else if (gap > 0.12 * it.h && !/\s$/.test(text) && !/^\s/.test(it.s)) put(" ", null); }
      put(it.s, i); end = it.x + it.w;
    }
    put("\n", null);
  }
  return { text, at };
}

async function pdfPage(doc: OpenPdf, n: number): Promise<Page> {
  const pg: OpenPage = await doc.page(n), v = pg.getViewport({ scale: 1 }), items: Item[] = [];
  for (const t of (await pg.getTextContent()).items) {
    if (!t.str) continue;
    const m = mul(v.transform, t.transform), h = Math.hypot(m[2]!, m[3]!) || 1, run = Math.hypot(m[0]!, m[1]!) || 1;
    items.push({ s: t.str, x: m[4]!, y: m[5]!, dx: m[0]! / run, dy: m[1]! / run, w: t.width, h });
  }
  // what's typed into a form's boxes, and notes on the page, is drawn but isn't in its text
  for (const a of await pg.getAnnotations().catch(() => [])) {
    const s = [a.fieldValue, a.subtype === "FreeText" ? a.contentsObj?.str : ""].flat().filter((x): x is string => typeof x === "string" && !!x.trim()).join(" ");
    if (!s || a.hidden || !a.rect) continue;
    const p = (x: number, y: number): [number, number] => [v.transform[0]! * x + v.transform[2]! * y + v.transform[4]!, v.transform[1]! * x + v.transform[3]! * y + v.transform[5]!], [x1, y1] = p(a.rect[0]!, a.rect[1]!), [x2, y2] = p(a.rect[2]!, a.rect[3]!);
    const x = Math.min(x1, x2), y = Math.min(y1, y2), w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
    items.push({ s, x, y: y + h * 0.75, dx: 1, dy: 0, w, h: Math.min(h, 14), box: { x: x / v.width, y: y / v.height, w: w / v.width, h: h / v.height } });
  }
  const all = items.map((i) => i.s).join(""), odd = (all.match(ODD) ?? []).length, seen = all.replace(/\s/g, "").length, j = join(items);
  return {
    w: v.width, h: v.height, items, ...j, blind: seen < 4 ? "picture" : odd > seen * 0.15 ? "letters" : "",
    async draw(c, scale) {
      const vp = pg.getViewport({ scale }); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      const g = c.getContext("2d")!, got: Glyph[] = [], fill = g.fillText.bind(g), line = g.strokeText.bind(g);
      const note = (t: string, x: number, y: number): void => { const m = g.getTransform(); got.push({ x: (m.a * x + m.c * y + m.e) / scale, y: (m.b * x + m.d * y + m.f) / scale, blank: !t.trim() }); };
      let last = "";
      g.fillText = (t: string, x: number, y: number, mw?: number) => { note(t, x, y); last = `${t}|${String(x)}|${String(y)}`; if (mw === undefined) fill(t, x, y); else fill(t, x, y, mw); };
      g.strokeText = (t: string, x: number, y: number, mw?: number) => { if (last !== `${t}|${String(x)}|${String(y)}`) note(t, x, y); if (mw === undefined) line(t, x, y); else line(t, x, y, mw); };
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: g, viewport: vp }).promise;
      return got;
    },
  };
}
export async function openDoc(bytes: Uint8Array<ArrayBuffer>, password: string | undefined, onPage?: (n: number, of: number) => void): Promise<Doc> {
  const d = await openPdf(bytes, password), pages: Page[] = [];
  try { for (let n = 1; n <= d.pages; n++) { pages.push(await pdfPage(d, n)); onPage?.(n, d.pages); } } catch (e) { await d.close(); throw e; }
  return { pages, close: () => void d.close() };
}
/** A photo or a scan kept as a picture: one page, boxes drawn by hand. */
export async function openPicture(b: Blob): Promise<Doc> {
  const im = await createImageBitmap(b, { imageOrientation: "from-image" }), k = Math.min(1, 3000 / Math.max(im.width, im.height)), w = im.width * k, h = im.height * k;
  const page: Page = { w, h, items: [], text: "", at: [], blind: "picture", draw: (c, s) => { c.width = Math.round(w * s); c.height = Math.round(h * s); const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); return Promise.resolve([]); } };
  return { pages: [page], close: () => im.close() };
}

/** What's found on a page: each place once, named by the letters it covers. */
export function findOn(p: Page, r: Rules): { id: string; span: Span; text: string }[] {
  return r.find(p.text).map((s) => { let a: [number, number] | null = null; for (let i = s.from; i < s.to && !a; i++) a = p.at[i] ?? null; return { id: `${a ? `${String(a[0])}.${String(a[1])}` : String(s.from)}-${String(s.to - s.from)}`, span: s, text: p.text.slice(s.from, s.to).replace(/\s+/g, " ").trim() }; });
}
/** The boxes for a found place, from where its letters were drawn. */
export function boxesFor(p: Page, span: Span, glyphs: Glyph[]): Box[] {
  const parts = new Map<number, number[]>();
  for (let i = span.from; i < span.to; i++) { const a = p.at[i]; if (a) { const l = parts.get(a[0]); if (l) l.push(a[1]); else parts.set(a[0], [a[1]]); } }
  const out: Box[] = [];
  for (const [n, idx] of parts) {
    const it = p.items[n]!; if (it.box) { out.push(it.box); continue; }
    // across the letters: up is a quarter turn back from the way the text runs
    const along = (g: { x: number; y: number }): number => (g.x - it.x) * it.dx + (g.y - it.y) * it.dy, off = (g: { x: number; y: number }): number => Math.abs((g.y - it.y) * it.dx - (g.x - it.x) * it.dy);
    const mine = glyphs.filter((g) => off(g) < 0.25 * it.h).map((g) => ({ a: along(g), blank: g.blank })).filter((g) => g.a > -0.2 * it.h && g.a < it.w + 0.05 * it.h).sort((a, b) => a.a - b.a), ink = mine.filter((g) => !g.blank);
    const letters = [...it.s].filter((c) => c.trim()).length;
    let from = 0, to = it.w;
    if (ink.length === letters && it.s.length === [...it.s].length) {
      const nth: number[] = []; let k = 0; for (const c of it.s) nth.push(c.trim() ? k++ : -1);
      const seen = idx.map((i) => nth[i]!).filter((i) => i >= 0);
      if (seen.length) { const a = Math.min(...seen), b = Math.max(...seen); from = ink[a]!.a; to = ink[b + 1] ? ink[b + 1]!.a : it.w; }
      // the space before the next word stays
      if (ink[Math.max(...seen) + 1] && /\s/.test(it.s[Math.max(...idx) + 1] ?? "")) to = Math.max(from, to - 0.16 * it.h);
    }
    const pad = 0.06 * it.h, x0 = from - pad, x1 = to + pad, up = 0.95 * it.h, down = 0.28 * it.h;
    const c = [[x0, -up], [x1, -up], [x0, down], [x1, down]].map(([u, v]) => [it.x + u! * it.dx - v! * it.dy, it.y + u! * it.dy + v! * it.dx] as const), xs = c.map((q) => q[0]), ys = c.map((q) => q[1]);
    const X = Math.max(0, Math.min(...xs)), Y = Math.max(0, Math.min(...ys)), X2 = Math.min(p.w, Math.max(...xs)), Y2 = Math.min(p.h, Math.max(...ys));
    if (X2 > X && Y2 > Y) out.push({ x: X / p.w, y: Y / p.h, w: (X2 - X) / p.w, h: (Y2 - Y) / p.h });
  }
  // pieces side by side on a row are one box
  out.sort((a, b) => a.y - b.y || a.x - b.x);
  const m: Box[] = [];
  for (const b of out) { const l = m[m.length - 1]; if (l && Math.abs(l.y - b.y) < 0.4 * b.h && b.x - (l.x + l.w) < 0.6 * b.h * (p.h / p.w) && b.x >= l.x) { const y2 = Math.max(l.y + l.h, b.y + b.h); l.w = Math.max(l.w, b.x + b.w - l.x); l.y = Math.min(l.y, b.y); l.h = y2 - l.y; } else m.push({ ...b }); }
  return m;
}
export function paint(c: HTMLCanvasElement, boxes: Box[]): void {
  const g = c.getContext("2d")!; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.fillStyle = "#000";
  for (const b of boxes) { const x = Math.floor(b.x * c.width), y = Math.floor(b.y * c.height); g.fillRect(x, y, Math.ceil((b.x + b.w) * c.width) - x, Math.ceil((b.y + b.h) * c.height) - y); }
}

/** The boxes of a page: what's found and not shown again by you, and the ones you drew. */
export interface Marks { off: Set<string>; drawn: Box[] }
export const boxesOf = (p: Page, r: Rules, m: Marks, glyphs: Glyph[]): Hit[] => findOn(p, r).filter((h) => !m.off.has(h.id)).map((h) => ({ id: h.id, k: h.span.k, text: h.text, boxes: boxesFor(p, h.span, glyphs) }));

const jpeg = (c: HTMLCanvasElement): Promise<Blob> => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("This page is too big to make here."))), "image/jpeg", 0.88));
/** A PDF of pictures, one a page, at the pages' own sizes. No title, author or other hidden details. */
export async function picturePdf(pages: { w: number; h: number; pw: number; ph: number; jpg: Blob }[]): Promise<Blob> {
  const te = new TextEncoder(), body: BlobPart[] = [], offs: number[] = []; let at = 0;
  const put = (x: string | Blob): void => { const p = typeof x === "string" ? te.encode(x) : x; body.push(p); at += typeof x === "string" ? (p as Uint8Array).length : x.size; };
  const obj = (n: number, f: () => void): void => { offs[n] = at; put(`${String(n)} 0 obj\n`); f(); put("\nendobj\n"); };
  put("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
  obj(1, () => put("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => put(`<< /Type /Pages /Count ${String(pages.length)} /Kids [${pages.map((_, i) => `${String(3 + i * 3)} 0 R`).join(" ")}] >>`));
  pages.forEach((p, i) => {
    const n = 3 + i * 3, draw = `q ${p.w.toFixed(2)} 0 0 ${p.h.toFixed(2)} 0 0 cm /I Do Q`;
    obj(n, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w.toFixed(2)} ${p.h.toFixed(2)}] /Resources << /XObject << /I ${String(n + 1)} 0 R >> >> /Contents ${String(n + 2)} 0 R >>`));
    obj(n + 1, () => { put(`<< /Type /XObject /Subtype /Image /Width ${String(p.pw)} /Height ${String(p.ph)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${String(p.jpg.size)} >>\nstream\n`); put(p.jpg); put("\nendstream"); });
    obj(n + 2, () => put(`<< /Length ${String(draw.length)} >>\nstream\n${draw}\nendstream`));
  });
  const x = at, count = 3 + pages.length * 3;
  put(`xref\n0 ${String(count)}\n0000000000 65535 f \n${Array.from({ length: count - 1 }, (_, i) => `${String(offs[i + 1]).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${String(count)} /Root 1 0 R >>\nstartxref\n${String(x)}\n%%EOF\n`);
  return new Blob(body, { type: "application/pdf" });
}
/** The finished copy, opened again and checked: as many pages, and no words in it at all. `n`: places hidden. */
export async function makeCopy(d: Doc, r: Rules, marks: Marks[], picture: boolean, onPage?: (n: number, of: number) => void): Promise<{ blob: Blob; n: number }> {
  const out: Parameters<typeof picturePdf>[0] = [], c = document.createElement("canvas"); let n = 0;
  for (const [i, p] of d.pages.entries()) {
    onPage?.(i + 1, d.pages.length);
    // about 200 dots an inch: small print stays readable
    const scale = picture ? 1 : Math.min(200 / 72, 3400 / Math.max(p.w, p.h)), m = marks[i]!, g = await p.draw(c, scale), h = boxesOf(p, r, m, g), left = h.find((x) => !x.boxes.length);
    if (left) throw new Error(`Something to hide on page ${String(i + 1)} couldn't be covered.`);
    paint(c, [...h.flatMap((x) => x.boxes), ...m.drawn]); n += h.length + m.drawn.length;
    out.push({ w: p.w, h: p.h, pw: c.width, ph: c.height, jpg: await jpeg(c) });
  }
  c.width = c.height = 0;
  if (picture) return { blob: out[0]!.jpg, n };
  const blob = await picturePdf(out), back = await openPdf(new Uint8Array(await blob.arrayBuffer()));
  try {
    if (back.pages !== d.pages.length) throw new Error("The copy didn't come out whole.");
    for (let k = 1; k <= back.pages; k++) if ((await (await back.page(k)).getTextContent()).items.some((t) => t.str?.trim())) throw new Error("Some words were left in the copy.");
  } finally { await back.close(); }
  return { blob, n };
}
