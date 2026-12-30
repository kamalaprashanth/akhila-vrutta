/**
 * A paper full screen, straight from its page icon (approved 26 Dec 2026): every picture and every PDF page of its files,
 * one at a time. Pinch, double-tap or the wheel to zoom, drag when zoomed, swipe or the arrows for the next one.
 * Files are fetched and decrypted here, one after the other, and let go of when it closes. Saving or sharing makes a
 * copy that isn't encrypted, so it asks first, as the file's own page does.
 */
import { html, raw } from "../../core/dom.ts";
import { isNative, onBackClose } from "../../core/native.ts";
import { canShareFile, fileSize, readFile, saveCopy, shareCopy, type FileRec } from "../../core/files.ts";
import { askConfirm, ensureLayer, toast } from "../../core/ui.ts";
import { pdfCanvases } from "../money/ui/pdf.ts";

interface Page { f: FileRec; b: Blob; el: HTMLElement; url?: string }
let hide: ((l: { name: string; blob: Blob }[]) => void) | null = null;
let box: HTMLElement | null = null, pages: Page[] = [], at = 0, left = 0, run = 0, more: (() => void) | null = null, hooked = false, back: HTMLElement | null = null;
let scale = 1, tx = 0, ty = 0;
const why = (e: unknown): string => (e instanceof Error ? e.message : "error");
const q = <T extends HTMLElement = HTMLElement>(s: string): T => box!.querySelector<T>(s)!;

export function closePaper(): void {
  if (!box) return;
  run++; box.remove(); box = null;
  for (const p of pages) if (p.url) URL.revokeObjectURL(p.url);
  pages = []; more = hide = null;
  window.removeEventListener("keydown", onKey, true); window.removeEventListener("hashchange", closePaper);
  if (back?.isConnected) back.focus({ preventScroll: true }); back = null;
}
const asking = (): boolean => !!document.querySelector("#mvLayer #modal")?.firstElementChild;

/** Opens a paper's files. `details`: its form; `toHide`: Hide details, with the files as they are. */
export function openPaper(files: FileRec[], name: string, sub: string, details: () => void, toHide?: (l: { name: string; blob: Blob }[]) => void): void {
  closePaper();
  if (!files.length) return;
  ensureLayer();
  if (!hooked) { hooked = true; onBackClose(() => { if (!box || asking()) return false; closePaper(); return true; }); }
  back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  more = details; hide = toHide ?? null; at = 0; left = files.length;
  const I = (d: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  box = document.createElement("div"); box.className = "pvfs dpview"; box.id = "paperView";
  box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", name);
  box.innerHTML = html`<div class="pvftop"><button type="button" class="pvfb" data-p="close" aria-label="Back">${raw(I("M15 5l-7 7 7 7"))}</button><div class="pvfwho"><b>${name}</b><span>${sub}</span></div></div>
    <div class="pvfstage" id="ppStage"><p class="pvfnote" role="status">Opening…</p></div>
    <div class="dpnav"><button type="button" class="pvfb" data-p="prev" aria-label="The one before">${raw(I("M15 5l-7 7 7 7"))}</button><span id="ppAt" aria-live="polite"></span><button type="button" class="pvfb" data-p="next" aria-label="The next one">${raw(I("M9 5l7 7-7 7"))}</button></div>
    <div class="pvfbar"><button type="button" data-p="share" id="ppShare" hidden>${raw(I("M12 15V3M7 8l5-5 5 5M5 13v8h14v-8"))}<span>Share</span></button><button type="button" data-p="hide" id="ppHide" hidden>${raw(I("M3 3l18 18M10.6 6.1A9 9 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3 3.4M6.5 7.6A16 16 0 0 0 2 12s4 6 10 6a9.600 9.600 0 0 0 4-.9M9.900 9.900a3 3 0 0 0 4.200 4.200"))}<span>Hide</span></button><button type="button" data-p="save" disabled>${raw(I("M12 4v11M7 10l5 5 5-5M5 20h14"))}<span>Save</span></button><button type="button" data-p="more">${raw(I("M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6"))}<span>Details</span></button></div>`;
  document.body.appendChild(box);
  box.addEventListener("click", onClick); wire(q("#ppStage"));
  window.addEventListener("keydown", onKey, true); window.addEventListener("hashchange", closePaper);
  q('[data-p="close"]').focus({ preventScroll: true });
  void load(files, ++run); nav();
}
async function load(files: FileRec[], mine: number): Promise<void> {
  const text = (t: string): HTMLElement => { const p = document.createElement("p"); p.className = "pvfnote"; p.textContent = t; return p; };
  for (const f of files) {
    const got: Page[] = [];
    try {
      const b = await readFile(f); if (mine !== run) return;
      if (f.mime.startsWith("image/")) {
        const im = new Image(), url = URL.createObjectURL(b); im.alt = f.name; im.draggable = false; im.src = url; got.push({ f, b, el: im, url });
      } else if (f.mime === "application/pdf") {
        const l = await pdfCanvases(new Uint8Array(await b.arrayBuffer()), Math.min(1000, Math.max(600, (box?.clientWidth ?? 400) * 1.5))); if (mine !== run) return;
        for (const c of l) { c.style.width = ""; got.push({ f, b, el: c }); }
      } else got.push({ f, b, el: text(`${f.name} · ${fileSize(f.size)}. This kind of file can't be shown here; save or share it to open it in another app.`) });
    } catch (e) { if (mine !== run) return; got.push({ f, b: new Blob([]), el: text(`Couldn't open ${f.name}: ${why(e)}`) }); }
    const first = !pages.length; pages.push(...got); left--;
    if (first) show(0); else nav();
  }
}
function show(i: number): void {
  if (!box || !pages[i]) return;
  at = i; scale = 1; tx = ty = 0; pages[i].el.style.transform = "";
  q("#ppStage").replaceChildren(pages[i].el); nav();
}
function nav(): void {
  if (!box) return;
  const p = pages[at], n = pages.length, ok = !!p && p.b.size > 0;
  q("#ppAt").textContent = !p ? "" : left ? `Page ${at + 1}, opening the rest…` : n > 1 ? `Page ${at + 1} of ${n}` : "";
  q<HTMLButtonElement>('[data-p="prev"]').disabled = !p || at === 0; q<HTMLButtonElement>('[data-p="next"]').disabled = !p || at >= n - 1;
  q(".dpnav").classList.toggle("one", !left && n < 2);
  q<HTMLButtonElement>('[data-p="save"]').disabled = !ok; q("#ppShare").hidden = !ok || !canShareFile(p.f);
  q("#ppHide").hidden = !hide || !!left || !pages.some(canHide);
}
const canHide = (p: Page): boolean => p.b.size > 0 && (p.f.mime === "application/pdf" || /^image\/(jpeg|png|webp)$/.test(p.f.mime));
function onClick(e: Event): void {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-p]"); if (!b || b.disabled) return;
  const p = pages[at], f = b.dataset.p;
  if (f === "close") return closePaper();
  if (f === "prev") return show(at - 1);
  if (f === "next") return show(at + 1);
  if (f === "more") { const go = more; closePaper(); go?.(); return; }
  if (f === "hide") { const go = hide, l = [...new Map(pages.filter(canHide).map((x) => [x.f.id, { name: x.f.name, blob: x.b }])).values()]; closePaper(); go?.(l); return; }
  if (!p) return;
  if (f === "save") askConfirm(`Save ${p.f.name}? This copy won't be encrypted. ${isNative() ? "Anyone who can open your phone's Downloads can read it." : "Anyone who can open your downloads can read it."}`, "Save copy", () => void saveCopy(p.f, p.b).then(toast, (x) => toast(`Couldn't save: ${why(x)}`)));
  if (f === "share") askConfirm(`Share ${p.f.name}? This copy won't be encrypted. The app you share it to, and anyone it reaches, can read it.`, "Share", () => void shareCopy(p.f, p.b).catch((x) => toast(`Couldn't share: ${why(x)}`)));
}
function onKey(e: KeyboardEvent): void {
  if (!box || asking()) return;   // the question over it takes the keys
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePaper(); }
  else if (e.key === "ArrowRight") show(at + 1);
  else if (e.key === "ArrowLeft") show(at - 1);
  else if (e.key === "+" || e.key === "=") zoom(scale * 1.25);
  else if (e.key === "-") zoom(scale / 1.25);
  else if (e.key === "Tab") {   // stays inside
    const l = [...box.querySelectorAll<HTMLButtonElement>("button")].filter((x) => !x.disabled && x.offsetParent), i = l.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault(); l[(i + (e.shiftKey ? -1 : 1) + l.length) % l.length]?.focus();
  }
}

/* ---------- zoom, drag, swipe ---------- */
const place = (): void => { const x = pages[at]?.el; if (x) x.style.transform = `translate(${String(tx)}px, ${String(ty)}px) scale(${String(scale)})`; };
/** Keeps the point under the fingers where it is. */
function zoom(to: number, cx = 0, cy = 0): void {
  const n = Math.min(5, Math.max(1, to));
  tx = cx - ((cx - tx) * n) / scale; ty = cy - ((cy - ty) * n) / scale; scale = n;
  if (n === 1) tx = ty = 0;
  place();
}
function wire(st: HTMLElement): void {
  const pts = new Map<number, { x: number; y: number }>();
  let x0 = 0, y0 = 0, tx0 = 0, ty0 = 0, gap = 0, s0 = 1, moved = false, two = false, tap = 0;
  const mid = (): { x: number; y: number } => { const r = st.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const apart = (): number => { const [a, b] = [...pts.values()]; return Math.hypot(a!.x - b!.x, a!.y - b!.y); };
  st.addEventListener("pointerdown", (e) => {
    try { st.setPointerCapture(e.pointerId); } catch { /* already up */ }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { two = true; gap = apart(); s0 = scale; } else if (pts.size === 1) { two = moved = false; x0 = e.clientX; y0 = e.clientY; tx0 = tx; ty0 = ty; }
  });
  st.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && gap) { const [a, b] = [...pts.values()], c = mid(); moved = true; zoom((s0 * apart()) / gap, (a!.x + b!.x) / 2 - c.x, (a!.y + b!.y) / 2 - c.y); return; }
    if (pts.size !== 1 || two) return;   // the second finger lifted: no jump
    const dx = e.clientX - x0, dy = e.clientY - y0; if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
    if (scale > 1) { tx = tx0 + dx; ty = ty0 + dy; place(); } else { const x = pages[at]?.el; if (x) x.style.transform = `translateX(${String(dx)}px)`; }
  });
  const up = (e: PointerEvent): void => {
    if (!pts.delete(e.pointerId) || pts.size) return;
    const dx = e.clientX - x0, c = mid();
    if (!moved) { const now = Date.now(); if (now - tap < 300) { tap = 0; zoom(scale > 1 ? 1 : 2.5, e.clientX - c.x, e.clientY - c.y); } else tap = now; return; }
    if (scale > 1 || two) return;
    const to = at + (dx < 0 ? 1 : -1); if (e.type === "pointerup" && Math.abs(dx) > 60 && pages[to]) show(to); else place();
  };
  st.addEventListener("pointerup", up); st.addEventListener("pointercancel", up);
  st.addEventListener("wheel", (e) => { e.preventDefault(); const c = mid(); zoom(scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - c.x, e.clientY - c.y); }, { passive: false });
}
