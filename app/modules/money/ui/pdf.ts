/**
 * Reading a PDF's text on this device with pdf.js (served with the app under /money/vendor/pdfjs; nothing is
 * uploaded). Each line is the text on one row of the page, its pieces left to right joined by " | ".
 */
interface PdfJs {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(o: { data: Uint8Array; verbosity: number; isEvalSupported: boolean; password?: string }): { promise: Promise<PdfDoc>; destroy(): Promise<void> };
}
interface PdfPage {
  getTextContent(): Promise<{ items: { str?: string; transform: number[] }[] }>;
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }): { promise: Promise<void> };
}
interface PdfDoc { numPages: number; getPage(n: number): Promise<PdfPage> }

/** A PDF kept open, for a page that shows and works on it (Documents › Hide details). */
export interface OpenPdf { pages: number; page(n: number): Promise<OpenPage>; close(): Promise<void> }
export interface OpenPage {
  getViewport(o: { scale: number }): { width: number; height: number; transform: number[] };
  getTextContent(): Promise<{ items: { str?: string; transform: number[]; width: number; height: number }[] }>;
  getAnnotations(): Promise<{ subtype?: string; fieldValue?: unknown; contentsObj?: { str?: string }; rect?: number[]; hidden?: boolean }[]>;
  render(o: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }): { promise: Promise<void> };
  cleanup?(): void;
}
/** Thrown when the PDF needs a password, or the one given is wrong. */
export class PdfLocked extends Error { wrong: boolean; constructor(wrong: boolean) { super(wrong ? "That password didn't open it." : "It needs its password."); this.wrong = wrong; } }
export async function openPdf(data: Uint8Array, password?: string): Promise<OpenPdf> {
  const pdfjs = await load(), task = pdfjs.getDocument({ data: data.slice(), verbosity: 0, isEvalSupported: false, ...(password ? { password } : {}) });
  let doc: PdfDoc;
  try { doc = await task.promise; } catch (e) { void task.destroy().catch(() => {}); if ((e as { name?: string }).name === "PasswordException") throw new PdfLocked((e as { code?: number }).code === 2); throw e; }
  return { pages: doc.numPages, page: async (n) => (await doc.getPage(n)) as unknown as OpenPage, close: async () => { try { await task.destroy(); } catch { /* already gone */ } } };
}

let lib: Promise<PdfJs> | null = null;
const load = (): Promise<PdfJs> => (lib ??= (async () => {
  const base = new URL("/money/vendor/pdfjs/", location.href).href;
  const m = (await import(/* @vite-ignore */ base + "pdf.min.mjs")) as PdfJs;
  m.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
  return m;
})());

/** Each row of the text, its pieces left to right with where they start. */
export async function pdfRows(file: Blob, password?: string): Promise<{ x: number; v: string }[][]> {
  const pdfjs = await load();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), verbosity: 0, isEvalSupported: false, ...(password ? { password } : {}) }), doc = await task.promise, out: { x: number; v: string }[][] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent(), rows: { y: number; its: [number, string][] }[] = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5]!; let r = rows.find((q) => Math.abs(q.y - y) <= 2);
      if (!r) { r = { y, its: [] }; rows.push(r); }
      r.its.push([it.transform[4]!, it.str]);
    }
    rows.sort((a, b) => b.y - a.y).forEach((r) => out.push(r.its.sort((a, b) => a[0] - b[0]).map(([x, v]) => ({ x, v: v.trim() }))));
  }
  try { await task.destroy(); } catch { /* already gone */ }
  return out;
}
export const pdfLines = async (file: Blob, password?: string): Promise<string[]> => (await pdfRows(file, password)).map((r) => r.map((c) => c.v).join(" | "));

/** Draws a PDF's pages (up to `max`) as canvases `width` CSS pixels wide, for viewing a bill on this device. */
export async function pdfCanvases(data: Uint8Array, width: number, max = 20): Promise<HTMLCanvasElement[]> {
  const pdfjs = await load();
  const task = pdfjs.getDocument({ data, verbosity: 0, isEvalSupported: false }), doc = await task.promise, out: HTMLCanvasElement[] = [];
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  for (let p = 1; p <= Math.min(doc.numPages, max); p++) {
    const page = await doc.getPage(p), v1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: (width / v1.width) * dpr });
    const c = document.createElement("canvas");
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    c.style.width = "100%";
    await page.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise;
    out.push(c);
  }
  try { await task.destroy(); } catch { /* already gone */ }
  return out;
}
