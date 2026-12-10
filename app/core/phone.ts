/**
 * Phone behaviour (Phase 3 of the revamp, approved 10 Dec 2026):
 * - haptics: a light vibration on ticking a habit or to-do, Pay / Paid / Save, and each PIN key;
 * - keyboard: the field being typed in is scrolled into view above the keyboard, and the bottom bar and the
 *   floating ＋ step aside while it's open (Capacitor's Keyboard plugin on the phone; the visual viewport on the web);
 * - notification taps: open the page of what was reminded, after unlocking;
 * - pull to refresh: on every page's list, pulling down at the top reconnects to the cloud and redraws.
 * None of this changes data.
 */
import { isNative, nativeOn } from "./native.ts";

/* ---------- haptics ---------- */
const HAPTIC = "#sv, [data-pay], [data-ptpay], [data-cpay], [data-tick], .tdtick, [data-todo], .pvkeys [data-k]";
/** A light tap of the phone's vibration motor (nothing on the web, or when the phone has it off). */
export function haptic(ms = 12): void {
  if (!isNative()) return;
  try { navigator.vibrate?.(ms); } catch { /* not allowed */ }
}

/* ---------- keyboard ---------- */
const typing = (el: Element | null): el is HTMLElement =>
  !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|file|range|color)$/.test((el as HTMLInputElement).type)) || (el as HTMLElement).isContentEditable);
function keyboard(open: boolean, height = 0): void {
  document.body.classList.toggle("kb", open);
  document.documentElement.style.setProperty("--kb", `${Math.max(0, Math.round(height))}px`);
  if (open) setTimeout(() => { const a = document.activeElement; if (typing(a)) a.scrollIntoView({ block: "center", behavior: "smooth" }); }, 60);
}

/* ---------- notification taps ---------- */
const PENDING = "av.route";
/** Where a tapped notification asked to go, once the app is unlocked (read once). */
export function takePendingRoute(): string {
  try { const r = sessionStorage.getItem(PENDING) ?? ""; sessionStorage.removeItem(PENDING); return r; } catch { return ""; }
}
const safeRoute = (r: unknown): string => (typeof r === "string" && /^#\/[a-z][\w/-]*$/.test(r) ? r : "");

/* ---------- pull to refresh ---------- */
let onRefresh: (() => Promise<void>) | null = null;
/** What a pull does (the shell sets it: reconnect to the cloud, redraw, and tell pages to reload their lists). */
export const setRefresh = (fn: () => Promise<void>): void => { onRefresh = fn; };
const scroller = (t: EventTarget | null): HTMLElement | null => (t instanceof Element ? t.closest<HTMLElement>("#moneyView") : null);
function installPull(): void {
  let y0 = -1, pulled = 0, busy = false;
  const tip = document.createElement("div");
  tip.className = "ptr"; tip.setAttribute("role", "status"); tip.setAttribute("aria-live", "polite");
  document.body.appendChild(tip);
  const atTop = (t: EventTarget | null): boolean => { const s = scroller(t); return s ? s.scrollTop <= 0 : window.scrollY <= 0; };
  const blocked = (): boolean => busy || document.body.classList.contains("dopen") || document.body.classList.contains("kb")
    || !!document.querySelector("#modal .scrim, #mvLayer .scrim, #scrim:not([hidden])") || document.body.dataset.mod === "private";
  document.addEventListener("touchstart", (e) => { y0 = !blocked() && e.touches.length === 1 && atTop(e.target) ? e.touches[0]!.clientY : -1; pulled = 0; }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (y0 < 0) return;
    pulled = e.touches[0]!.clientY - y0;
    if (pulled > 12) { tip.textContent = pulled > 80 ? "Release to refresh" : "Pull to refresh"; tip.classList.add("on"); tip.style.setProperty("--pull", `${Math.min(pulled, 110)}px`); }
    else tip.classList.remove("on");
  }, { passive: true });
  document.addEventListener("touchend", () => {
    if (y0 < 0) return;
    y0 = -1;
    if (pulled <= 80 || !onRefresh) { tip.classList.remove("on"); return; }
    busy = true; tip.textContent = "Refreshing…"; haptic(10);
    void onRefresh().catch(() => {}).finally(() => { tip.textContent = "Up to date"; setTimeout(() => { tip.classList.remove("on"); busy = false; }, 700); });
  }, { passive: true });
}

/** Called once at start, before unlocking (a notification tap that opened the app arrives early). */
export function installPhone(): void {
  document.addEventListener("click", (e) => { if ((e.target as Element | null)?.closest?.(HAPTIC)) haptic(); }, true);
  installPull();
  // the phone app resizes the page for the keyboard itself; only the website lifts things by --kb (the chat)
  document.documentElement.classList.toggle("native", isNative());
  if (isNative()) {
    void nativeOn("Keyboard", "keyboardDidShow", (d) => keyboard(true, (d as { keyboardHeight?: number })?.keyboardHeight ?? 0));
    void nativeOn("Keyboard", "keyboardDidHide", () => keyboard(false));
    void nativeOn("LocalNotifications", "localNotificationActionPerformed", (d) => {
      const r = safeRoute((d as { notification?: { extra?: { route?: unknown } } })?.notification?.extra?.route);
      if (!r) return;
      if (document.body.classList.contains("unlocked")) location.hash = r;
      else try { sessionStorage.setItem(PENDING, r); } catch { /* private mode */ }
    });
  } else if (window.visualViewport) {
    // the web on a phone: the keyboard shrinks the visual viewport
    const vv = window.visualViewport, base = { h: vv.height };
    vv.addEventListener("resize", () => { const gap = window.innerHeight - vv.height; if (vv.height > base.h) base.h = vv.height; keyboard(gap > 150, gap); });
  }
  // a field focused while the keyboard is already up (Next, or a tap on another field)
  document.addEventListener("focusin", (e) => { if (document.body.classList.contains("kb") && typing(e.target as Element)) setTimeout(() => (e.target as HTMLElement).scrollIntoView({ block: "center", behavior: "smooth" }), 60); });
}

export const __test = { safeRoute };
