/**
 * The Android app (Capacitor). The native side puts window.Capacitor on the page, so the web code calls
 * its plugins directly and ships no npm package. In a browser all of this is off.
 *   AkhilaNative       ours: Google sign-in (Credential Manager), fingerprint key (Android Keystore)
 *   App                back button, app sent to the background / brought back, exit
 *   LocalNotifications bill reminders while the app is closed
 */

interface CapPlugin {
  [method: string]: ((opts?: unknown) => Promise<unknown>) | undefined;
}
interface Cap {
  isNativePlatform?: () => boolean;
  Plugins: Record<string, CapPlugin | undefined>;
}
declare global { interface Window { Capacitor?: Cap } }

export const isNative = (): boolean => !!window.Capacitor?.isNativePlatform?.();

/* ---------- leaving the app on purpose ---------- */
/** Paying with UPI, the camera, choosing a file, Google's sign-in or access screen, the share sheet: the app
    sends you away on purpose, and coming back shouldn't lock it (review 3 Dec 2026: a UPI payment or a photo can
    take more than the minute). Up to 15 minutes; after that it locks as usual. */
export const AWAY_OK_MS = 15 * 60 * 1000;
let awayOkUntil = 0, awayOkCount = 0;
export function expectAway(): () => void {
  awayOkCount++; awayOkUntil = Date.now() + AWAY_OK_MS;
  let done = false;
  return () => { if (done) return; done = true; awayOkCount = Math.max(0, awayOkCount - 1); if (!awayOkCount) awayOkUntil = Date.now() + 5000; };
}
/** True while a trip out of the app (above) is under way, or just ended. */
export const awayExpected = (): boolean => Date.now() < awayOkUntil;
// choosing a file or taking a photo: any file input, clicked by a person or by the page
if (typeof document !== "undefined") document.addEventListener("click", (e) => {
  const t = e.target as HTMLInputElement | null;
  if (t?.tagName === "INPUT" && t.type === "file") { const end = expectAway(); const off = (): void => { setTimeout(end, 1500); window.removeEventListener("focus", off); }; t.addEventListener("change", () => setTimeout(end, 1500), { once: true }); t.addEventListener("cancel", () => setTimeout(end, 1500), { once: true }); window.addEventListener("focus", off); }
}, true);
const AWAY_METHODS = new Set(["billingBuy", "googleSignIn", "googleAccess", "shareFile", "shareText", "epfoPage"]);

/** Calls a native plugin method. Rejects with { code, message } as the plugin does. */
export async function nativeCall<T = unknown>(plugin: string, method: string, opts: object = {}): Promise<T> {
  const p = window.Capacitor?.Plugins[plugin], fn = p?.[method];
  if (!fn) throw Object.assign(new Error(`${plugin}.${method} isn't available`), { code: "unavailable" });
  const end = AWAY_METHODS.has(method) ? expectAway() : null;
  try { return (await fn.call(p, opts)) as T; } finally { end?.(); }
}
/** Listens to a native plugin event. */
export async function nativeOn(plugin: string, event: string, cb: (data: unknown) => void): Promise<void> {
  const p = window.Capacitor?.Plugins[plugin] as unknown as { addListener?: (e: string, f: (d: unknown) => void) => unknown } | undefined;
  await p?.addListener?.(event, cb);
}

/* ---------- back button ---------- */

/** Something on screen that Back should close first (a sheet); returns true when it closed something. */
const closers: (() => boolean)[] = [];
export const onBackClose = (fn: () => boolean): void => { closers.push(fn); };

let exitArmed = 0;
/** Where Back goes (Phase 4, approved 23 Dec 2026; it used to step through up to 50 earlier pages): the page's own back
 *  arrow first (a loan to Accounts, Settings to More), then Home, then "" (closing the app). */
export function backTo(here: string, up: string, home: string): string {
  if (here === home || here === "" || here === "#/") return "";
  return up && up !== here ? up : home;
}
async function back(home: string, hint: (t: string) => void): Promise<void> {
  for (const c of closers) if (c()) return;
  // the page's own arrow, exactly as if tapped: a page inside a page (Plan, Cash flow) closes first (1 Jan 2027: it went to Today)
  const arrow = document.getElementById("backBtn"); if (arrow && !arrow.hidden && arrow.dataset.to) { arrow.click(); return; }
  const to = backTo(location.hash, document.getElementById("backBtn")?.dataset.to ?? "", home);
  if (to) { location.hash = to; return; }
  if (Date.now() - exitArmed < 2000) { await nativeCall("App", "exitApp"); return; }
  exitArmed = Date.now();
  hint("Press back again to close Akhila Vrutta");
}

/** The phone's own behaviour: Back, and locking after a minute away. */
export function installNative(o: { home: string; hint: (t: string) => void; lockAfterMs: number; lock: () => void; locks: () => boolean }): void {
  if (!isNative()) return;
  void nativeOn("App", "backButton", () => { void back(o.home, o.hint); });
  let away = 0;
  void nativeOn("App", "appStateChange", (d) => {
    const active = (d as { isActive?: boolean }).isActive;
    if (!active) { away = Date.now(); return; }
    if (away && o.locks() && Date.now() - away > o.lockAfterMs && !(awayExpected() && Date.now() - away < AWAY_OK_MS)) o.lock();
    away = 0;
  });
}
