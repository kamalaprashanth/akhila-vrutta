/**
 * The sync state line under the header (approved mockup, 18 Dec 2026): hidden while everything is sent; amber
 * "Waiting for network · N changes not sent yet" when offline; green "Syncing…" once it has been sending a while
 * online (a slow network); and, stuck for a long time, "Not synced for 2 hours · pull down to try now".
 */
import { ctx } from "./app.ts";
import { html } from "./dom.ts";

export type SyncKind = "wait" | "sync" | "stuck";
const SHOW_AFTER = 10_000, STUCK_AFTER = 30 * 60_000;
const ago = (ms: number): string => { const m = Math.round(ms / 60_000); return m < 60 ? `${String(m)} min` : `${String(Math.round(m / 60))} ${Math.round(m / 60) === 1 ? "hour" : "hours"}`; };
const changes = (n: number): string => `${String(n)} ${n === 1 ? "change" : "changes"}`;

/** What the line says; null hides it. */
export function syncState(pending: number, since: number, online: boolean, now: number): { kind: SyncKind; text: string } | null {
  if (pending <= 0) return null;
  const waited = now - since;
  if (waited >= STUCK_AFTER) return { kind: "stuck", text: `Not synced for ${ago(waited)} · pull down to try now` };
  if (!online) return { kind: "wait", text: `Waiting for network · ${changes(pending)} not sent yet` };
  if (waited >= SHOW_AFTER) return { kind: "sync", text: `Syncing… ${changes(pending)}` };
  return null;
}

let el: HTMLElement | null = null, unsub: (() => void) | null = null, timer = 0;
function draw(): void {
  const st = ctx.store;
  const s = st ? syncState(st.pending, st.pendingSince, navigator.onLine, Date.now()) : null;
  if (!el) return;
  el.hidden = !s;
  if (s) { el.className = `syncline ${s.kind}`; el.innerHTML = html`<span class="sldot" aria-hidden="true"></span><span>${s.text}</span>`; }
}
/** Once, after unlocking. */
export function installSyncLine(): void {
  if (el) return;
  el = document.createElement("div");
  el.id = "syncLine"; el.hidden = true;
  el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
  document.querySelector("header.top")?.after(el);
  unsub?.(); unsub = ctx.store?.subscribe(() => draw()) ?? null;
  window.addEventListener("online", draw); window.addEventListener("offline", draw);
  timer = window.setInterval(draw, 5000);
  draw();
}
export const stopSyncLine = (): void => { clearInterval(timer); unsub?.(); el?.remove(); el = null; };
