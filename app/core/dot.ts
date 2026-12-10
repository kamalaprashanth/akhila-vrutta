/**
 * The chat's dot (approved mockup BadgeOnly, 10 Dec 2026): when someone writes in a private chat, the others'
 * Android apps get a dot on the icon and one silent line, "Akhila Vrutta" (no sound, nothing on the lock screen,
 * no name, no text). The server learns only that a chat has something new. Per phone, on by default; the switch is
 * in the private space's Settings. Opening the app takes the dot away.
 */
import { callable, currentUser, initFirebase } from "./firebase.ts";
import { isNative, nativeCall } from "./native.ts";

const ON = "av.pvdot", TOKEN = "av.pvdot.token";
const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string | null): void => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };

/** Can this phone show the dot at all (the Android app). */
export const dotAvailable = (): boolean => isNative();
export const dotOn = (): boolean => get(ON) !== "0";

async function tokens(op: "add" | "remove", token: string): Promise<void> {
  const f = await initFirebase(), u = await currentUser().catch(() => null);
  if (!f || !u) return;
  const { fs, db } = f;
  await fs.setDoc!(fs.doc!(db, "pushTokens", u.uid), { tokens: op === "add" ? fs.arrayUnion!(token) : fs.arrayRemove!(token) }, { merge: true });
}

/** Asks Android for this phone's token and keeps it, so the dot can come (quietly does nothing elsewhere). */
export async function registerDot(): Promise<void> {
  if (!dotAvailable() || !dotOn()) return;
  try {
    const { token } = await nativeCall<{ token: string }>("AkhilaNative", "pushToken");
    if (!token) return;
    const old = get(TOKEN);
    if (old && old !== token) await tokens("remove", old).catch(() => {});
    await tokens("add", token);
    set(TOKEN, token);
  } catch { /* this build has no push, or no network: try again next time */ }
}

/** Turns the dot on or off for this phone. */
export async function setDot(on: boolean): Promise<void> {
  set(ON, on ? "1" : "0");
  if (on) { await registerDot(); return; }
  const t = get(TOKEN);
  if (t) { await tokens("remove", t).catch(() => {}); set(TOKEN, null); }
}

/** Opening the app takes the dot and its line away. */
export function clearDot(): void { if (dotAvailable()) void nativeCall("AkhilaNative", "clearDot").catch(() => {}); }

const lastNudge = new Map<string, number>();
/** After writing in a chat: the others may get their dot (at most once a minute per chat from here). */
export function nudge(home: string): void {
  if (!home || Date.now() - (lastNudge.get(home) ?? 0) < 60e3) return;
  lastNudge.set(home, Date.now());
  void callable("pvNudge", 15000).then((fn) => fn({ home })).catch(() => {});
}
