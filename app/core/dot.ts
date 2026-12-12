/**
 * Notifications from the cloud (owner, 10 Dec 2026; was the chat's dot): when someone writes in a private chat, or
 * sends you a request (a shared loan, a private chat), each of your Android phones does what you chose for it:
 *   Off        nothing (the phone keeps no token in the cloud)
 *   Badge      a dot on the app icon and one silent line, hidden on the lock screen
 *   Sound      a notification with sound
 * The words are always "Akhila Vrutta · You have a new update" (never who, what or which chat). The server learns
 * only that something is new. Opening the app takes the notification away.
 */
import { callable, currentUser, initFirebase } from "./firebase.ts";
import { isNative, nativeCall } from "./native.ts";

export type PushMode = "off" | "badge" | "sound";
const MODE = "av.push.mode", OLD_ON = "av.pvdot", TOKEN = "av.pvdot.token";
const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null): void => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };

/** Can this phone get them at all (the Android app). */
export const dotAvailable = (): boolean => isNative();
/** This phone's choice (Badge unless changed; the old "dot off" switch counts as Off). */
export const pushMode = (): PushMode => { const m = get(MODE); return m === "off" || m === "badge" || m === "sound" ? m : get(OLD_ON) === "0" ? "off" : "badge"; };
const tagged = (mode: PushMode, token: string): string => `${mode === "sound" ? "s" : "b"}:${token}`;

async function tokens(op: "add" | "remove", entry: string): Promise<void> {
  const f = await initFirebase(), u = await currentUser().catch(() => null);
  if (!f || !u) return;
  const { fs, db } = f;
  await fs.setDoc!(fs.doc!(db, "pushTokens", u.uid), { tokens: op === "add" ? fs.arrayUnion!(entry) : fs.arrayRemove!(entry) }, { merge: true });
}

/** Is Android allowed to show this app's notifications (Android 13+ asks once)? */
export async function pushAllowed(): Promise<boolean> {
  if (!dotAvailable()) return false;
  try { return (await nativeCall<{ display: string }>("LocalNotifications", "checkPermissions")).display === "granted"; } catch { return false; }
}
/** Asks Android for permission to show notifications (once by itself; every time when you choose Badge or Sound). */
export async function askPushPermission(force = false): Promise<boolean> {
  if (!dotAvailable()) return false;
  if (await pushAllowed()) return true;
  const ASKED = "av.push.asked";
  if (!force && get(ASKED) === "1") return false;
  set(ASKED, "1");
  try { return (await nativeCall<{ display: string }>("LocalNotifications", "requestPermissions")).display === "granted"; } catch { return false; }
}

/** Asks Android for this phone's token and keeps it with this phone's choice (quietly does nothing elsewhere). */
export async function registerDot(): Promise<void> {
  if (!dotAvailable()) return;
  const mode = pushMode();
  try {
    const old = get(TOKEN);
    if (mode === "off") { if (old) { await tokens("remove", old).catch(() => {}); set(TOKEN, null); } return; }
    // without Android's permission the notifications were dropped silently (owner's report: "only sometimes")
    await askPushPermission();
    const { token } = await nativeCall<{ token: string }>("AkhilaNative", "pushToken");
    if (!token) return;
    const entry = tagged(mode, token);
    if (old && old !== entry) await tokens("remove", old).catch(() => {});
    if (old !== entry) await tokens("add", entry);
    set(TOKEN, entry);
  } catch { /* this build has no push, or no network: try again next time */ }
}

/** Changes this phone's choice. */
export async function setPushMode(mode: PushMode): Promise<void> {
  set(MODE, mode);
  if (mode !== "off") await askPushPermission(true);
  await registerDot();
}
/** Sends one to this account's phones now (Send test). */
export async function pushTest(): Promise<number> {
  const fn = await callable("pushTest", 15000);
  return ((await fn({})).data as { sent?: number } | null)?.sent ?? 0;
}

/** Opening the app takes the notification away. */
export function clearDot(): void { if (dotAvailable()) void nativeCall("AkhilaNative", "clearDot").catch(() => {}); }

const lastNudge = new Map<string, number>(), later = new Map<string, number>();
/** After writing in a chat: the others get the update (at most once every 3 seconds per chat from here). `at` is the
    newest message's time: the other phones send back that it arrived (delivered ✓✓, 12 Dec 2026); a message within
    the 3 seconds is nudged once they're over, so its time is sent too. */
export function nudge(home: string, at?: number): void {
  if (!home) return;
  const wait = 3e3 - (Date.now() - (lastNudge.get(home) ?? 0));
  if (wait > 0) {
    if (at) { clearTimeout(later.get(home)); later.set(home, window.setTimeout(() => nudge(home, at), wait + 50)); }
    return;
  }
  lastNudge.set(home, Date.now());
  void callable("pvNudge", 15000).then((fn) => fn({ home, ...(at ? { at } : {}) })).catch(() => {});
}
