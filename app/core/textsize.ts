/**
 * The phone's own text size (Phase 4, approved 23 Dec 2026: the app follows it, there's no setting of its own).
 * Android's WebView multiplies every font size by it, so it's measured from a 16px probe. `--cap` keeps the labels that
 * must fit side by side (bottom bar, Money's tabs) from growing past 1.15; `html.big` stacks rows once there's little
 * room for the text: a narrow phone, large text, or both. `--ts` is the scale itself: sizes tied to a width (vw, cqw) are
 * multiplied by the phone too, so they divide by it.
 */
const CAP = 1.15, ROOMY = 310;
/** What the page needs for a text scale and a width. */
export function fitFor(scale: number, width: number): { cap: number; big: boolean } {
  const s = scale > 0 && Number.isFinite(scale) ? scale : 1;
  return { cap: Math.round(Math.min(1, CAP / s) * 1000) / 1000, big: width / s < ROOMY };
}
function apply(): void {
  const p = document.createElement("span");
  p.style.cssText = "position:absolute;visibility:hidden;font-size:16px"; p.textContent = "x";
  document.body.append(p);
  const scale = parseFloat(getComputedStyle(p).fontSize) / 16; p.remove();
  const f = fitFor(scale, window.innerWidth), h = document.documentElement;
  h.style.setProperty("--ts", String(scale > 0 ? scale : 1)); h.style.setProperty("--cap", String(f.cap)); h.classList.toggle("big", f.big);
}
/** Once at start; again when the phone turns, folds, or the app comes back (the setting may have changed). */
export function installTextSize(): void {
  apply();
  window.addEventListener("resize", apply);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") apply(); });
}
