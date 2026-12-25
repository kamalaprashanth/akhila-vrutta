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
const FIND = "av.find";
/**
 * A reminder tapped: once its page is drawn, the item it's about is scrolled to and lit for a moment (the row whose
 * text holds the reminder's name: a bill, a job, a paper, a habit, a family day).
 */
export function focusSoon(): void {
  let f = ""; try { f = sessionStorage.getItem(FIND) ?? ""; sessionStorage.removeItem(FIND); } catch { return; }
  if (!f) return;
  const want = f.toLowerCase();
  let tries = 0;
  const look = (): void => {
    const rows = [...document.querySelectorAll<HTMLElement>("#main .row, #main .card, #moneyView .row, #main .tdrow, #main [data-hb], #main [data-doc]")];
    const hit = rows.find((x) => x.offsetParent && (x.textContent ?? "").toLowerCase().includes(want));
    if (hit) { hit.scrollIntoView({ block: "center", behavior: "smooth" }); hit.classList.add("flash"); setTimeout(() => hit.classList.remove("flash"), 2400); return; }
    if (++tries < 12) setTimeout(look, 250);
  };
  setTimeout(look, 300);
}
const safeRoute = (r: unknown): string => (typeof r === "string" && /^#\/[a-z][\w/-]*$/.test(r) ? r : "");

/* ---------- the round + ---------- */
/** It covers what's under it, so it goes away while scrolling down, and is back on scrolling up, at the end of the page,
 *  and on another page (Phase 4, approved 23 Dec 2026). */
export function plusAway(y: number, was: number, end: number, away: boolean): boolean {
  if (y < 24 || y >= end - 4) return false;
  return Math.abs(y - was) < 8 ? away : y > was;
}
function installPlus(): void {
  const last = new WeakMap<Element, number>(), cl = document.body.classList, back = (): void => cl.remove("fabaway");
  document.addEventListener("scroll", (e) => {
    const el = e.target === document ? document.scrollingElement : e.target as Element;
    if (!el || (el !== document.scrollingElement && el.id !== "moneyView")) return;
    const y = el.scrollTop, was = last.get(el) ?? 0, end = el.scrollHeight - el.clientHeight;
    cl.toggle("fabaway", plusAway(y, was, end, cl.contains("fabaway")));
    if (Math.abs(y - was) >= 8) last.set(el, y);
  }, { capture: true, passive: true });
  window.addEventListener("hashchange", back); window.addEventListener("av:shell", back);
}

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
  installPlus();
  // the phone app resizes the page for the keyboard itself; only the website lifts things by --kb (the chat)
  document.documentElement.classList.toggle("native", isNative());
  if (isNative()) {
    void nativeOn("Keyboard", "keyboardDidShow", (d) => keyboard(true, (d as { keyboardHeight?: number })?.keyboardHeight ?? 0));
    void nativeOn("Keyboard", "keyboardDidHide", () => keyboard(false));
    // a habit's own reminder, or a widget (25 Dec 2026)
    void nativeOn("AkhilaNative", "habitOpen", (d) => {
      const r = safeRoute((d as { route?: unknown })?.route); if (!r) return;
      if (document.body.classList.contains("unlocked")) location.hash = r;
      else try { sessionStorage.setItem(PENDING, r); } catch { /* private mode */ }
    });
    void nativeOn("LocalNotifications", "localNotificationActionPerformed", (d) => {
      const ex = (d as { notification?: { extra?: { route?: unknown; find?: unknown } } })?.notification?.extra;
      const r = safeRoute(ex?.route), f = typeof ex?.find === "string" ? ex.find.slice(0, 80) : "";
      if (!r) return;
      try { if (f) sessionStorage.setItem(FIND, f); } catch { /* private mode */ }
      if (document.body.classList.contains("unlocked")) { location.hash = r; focusSoon(); }
      else try { sessionStorage.setItem(PENDING, r); } catch { /* private mode */ }
    });
  } else if (window.visualViewport) {
    // the web on a phone: the keyboard shrinks the visual viewport
    const vv = window.visualViewport, base = { h: vv.height };
    vv.addEventListener("resize", () => { const gap = window.innerHeight - vv.height; if (vv.height > base.h) base.h = vv.height; keyboard(gap > 150, gap); });
  }
  // The bar hides while the keyboard is up. Android doesn't always say the keyboard went away (a sheet closed
  // under it, the app sent to the background, the back gesture), which left the bar hidden: once nothing
  // takes typing any more, or the page changes, or the app comes back, the keyboard is taken as gone.
  const settle = (): void => { if (document.body.classList.contains("kb") && !typing(document.activeElement)) keyboard(false); };
  document.addEventListener("focusout", () => setTimeout(settle, 400));
  window.addEventListener("hashchange", () => setTimeout(settle, 400));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(settle, 400); });
  // a field focused while the keyboard is already up (Next, or a tap on another field)
  document.addEventListener("focusin", (e) => { if (document.body.classList.contains("kb") && typing(e.target as Element)) setTimeout(() => (e.target as HTMLElement).scrollIntoView({ block: "center", behavior: "smooth" }), 60); });
}

export const __test = { safeRoute };
