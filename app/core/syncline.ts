/**
 * The sync state line under the header (approved mockup, 18 Dec 2026): hidden while everything is sent; amber
 * "Waiting for network · N changes not sent yet" when offline; green "Syncing…" once it has been sending a while
 * online (a slow network); and, stuck for a long time, "Not synced for 2 hours · pull down to try now".
 */
import { ctx } from "./app.ts";
import { html } from "./dom.ts";
import { config, onUser, signIn } from "./firebase.ts";
import { isNew } from "./look.ts";
import { syncLine } from "../orbit/messages.ts";

export type SyncKind = "wait" | "sync" | "stuck" | "out";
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

const MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** " · showing 10:42am", or " · showing 18 Dec" on another day; nothing when it isn't known. */
function showing(at: number, now: number): string {
  const d = new Date(at), t = new Date(now);
  return !at ? "" : d.toDateString() === t.toDateString() ? ` · showing ${String(d.getHours() % 12 || 12)}:${String(d.getMinutes()).padStart(2, "0")}${d.getHours() < 12 ? "am" : "pm"}` : ` · showing ${String(d.getDate())} ${MN[d.getMonth()]!}`;
}
/** Opened on what this device had, the cloud not heard yet (approved mockup, 23 Dec 2026): after a second, "Updating…";
 *  with no internet it says so. */
export function openText(waited: number, from: number, online: boolean, now: number): { kind: SyncKind; text: string } | null {
  if (online && waited < 1000) return null;
  return online ? { kind: "sync", text: `Updating…${showing(from, now)}` } : { kind: "wait", text: `No internet${showing(from, now)}` };
}

/** Signed out while open (approved mockup, 22 Dec 2026): red, "Signed out · not syncing · showing 18 Dec", Sign in. */
export function outText(lastSynced: number, now: number): string {
  return `Signed out · not syncing${showing(lastSynced, now)}`;
}
let el: HTMLElement | null = null, unsub: (() => void) | null = null, timer = 0, out = false, opened = 0;
function draw(): void {
  const st = ctx.store;
  if (!el) return;
  if (out) {
    el.hidden = false; el.className = "syncline out";
    if (isNew()) { el.innerHTML = syncLine("out", outText((st as { lastSynced?(): number } | null)?.lastSynced?.() ?? 0, Date.now())); return; }
    el.innerHTML = html`<span class="sldot" aria-hidden="true"></span><span>${outText((st as { lastSynced?(): number } | null)?.lastSynced?.() ?? 0, Date.now())}</span><button type="button" class="lnk" id="slSignIn">Sign in</button>`;
    return;
  }
  const now = Date.now(), s = !st ? null : syncState(st.pending, st.pendingSince, navigator.onLine, now) ?? (st.answered === false ? openText(now - opened, st.openedFrom, navigator.onLine, now) : null);
  el.hidden = !s;
  if (s) { el.className = `syncline ${s.kind}`; el.innerHTML = isNew() ? syncLine(s.kind, s.text) : html`<span class="sldot" aria-hidden="true"></span><span>${s.text}</span>`; }
}
/** Once, after unlocking. */
export function installSyncLine(since = Date.now()): void {
  if (el) return;
  el = document.createElement("div");
  el.id = "syncLine"; el.hidden = true;
  el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
  document.querySelector("header.top")?.after(el);
  unsub?.(); unsub = ctx.store?.subscribe(() => draw()) ?? null;
  window.addEventListener("online", draw); window.addEventListener("offline", draw);
  timer = window.setInterval(draw, 5000);
  opened = since; window.setTimeout(draw, 1050);
  el.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest("#slSignIn")) return;
    // the same account catches up; another one is handled by the unlock screen after the reload
    void signIn().then((u) => { if (u) location.reload(); }).catch(() => {});
  });
  if (config().firebase) void onUser((u) => { const was = out; out = !u; if (was !== out) draw(); });
  draw();
}
export const stopSyncLine = (): void => { clearInterval(timer); unsub?.(); el?.remove(); el = null; };
