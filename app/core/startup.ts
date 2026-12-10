/**
 * Start-up timings (owner, 10 Dec 2026: "5 seconds after the fingerprint"): each step after the unlock, kept for the
 * last 5 starts on this device (no data, only milliseconds), shown in Settings › Admin › App Check and trash.
 */
const KEY = "av.startup";
let t0 = 0;
const run: [string, number][] = [];
/** Starts the clock (the fingerprint or passphrase was accepted). */
export function markStart(): void { t0 = performance.now(); run.length = 0; }
/** A step done: milliseconds since the start. */
export function mark(name: string): void { if (t0) run.push([name, Math.round(performance.now() - t0)]); }
/** The first page is on screen: this start is kept. */
export function markDone(): void {
  if (!t0) return;
  mark("first-page");
  try { const all = JSON.parse(localStorage.getItem(KEY) ?? "[]") as { at: number; steps: [string, number][] }[]; all.unshift({ at: Date.now(), steps: [...run] }); localStorage.setItem(KEY, JSON.stringify(all.slice(0, 5))); } catch { /* private mode */ }
  t0 = 0;
}
/** The last starts, newest first. */
export function lastStarts(): { at: number; steps: [string, number][] }[] { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } }
