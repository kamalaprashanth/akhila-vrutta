/**
 * The owner's secret key (approved 21 Dec 2026): once set, Admin is hidden everywhere until the key is typed in Search,
 * and loans marked hidden show only as "Other loans". Typed, Admin shows until you leave it, and hidden loans until
 * you leave Money. The key is kept as a salted hash in the account's own (encrypted) store, so it's the same on
 * every device; nothing about it shows anywhere.
 */
import { ctx } from "./app.ts";
import { META } from "./store.ts";

const REC = "adminkey";
const TE = new TextEncoder();
const norm = (w: string): string => w.toLowerCase().trim().replace(/\s+/g, " ");
async function hash(w: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", TE.encode(`akhila-vrutta admin key v1:${norm(w)}`)));
  let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s);
}
const rec = (): { h?: string; deleted?: boolean } | undefined => ctx.store?.get(META, REC) as never;
/** A key has been set (until then Admin shows as before, so it can be set). */
export const keySet = (): boolean => { const r = rec(); return !!r && !r.deleted && !!r.h; };

let adminOpen = false, loansOpen = false;
/** Admin can be shown: no key yet, or the key was typed and you haven't left Admin since. */
export const adminVisible = (): boolean => !keySet() || adminOpen;
/** Hidden loans can be named: the key was typed and you haven't left Money since. */
export const loansVisible = (): boolean => loansOpen;

export async function setKey(w: string): Promise<void> {
  if (norm(w).length < 4) throw new Error("Use at least 4 characters.");
  ctx.store?.writeMany([{ c: META, id: REC, r: { id: REC, h: await hash(w), at: Date.now() } }]);
  adminOpen = true;   // you're in Admin setting it
}
export function clearKey(): void { ctx.store?.writeMany([{ c: META, id: REC, r: null }]); }

/** Search calls this with what was typed; true when it's the key (Admin then opens). */
export async function tryKey(q: string): Promise<boolean> {
  if (!keySet() || norm(q).length < 4) return false;
  if ((await hash(q)) !== rec()!.h) return false;
  adminOpen = true; loansOpen = true;
  return true;
}
/** Every route change: leaving Admin hides it; leaving Money hides the loans again. */
export function onRoute(hash: string): void {
  if (!hash.startsWith("#/settings/admin") && !hash.startsWith("#/search")) adminOpen = false;
  if (!hash.startsWith("#/money") && !hash.startsWith("#/settings/admin") && !hash.startsWith("#/search")) loansOpen = false;
}
