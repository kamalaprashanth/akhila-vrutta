/**
 * Habits' side of the phone (25 Dec 2026): hands HabitPhone (Android) the reminders and the widgets' numbers after any change,
 * and saves what was tapped on a reminder while the app was locked. In a browser this does nothing.
 */
import { ctx } from "../../core/app.ts";
import { expectAway, isNative, nativeCall, nativeOn } from "../../core/native.ts";
import { dayOf, type Reader } from "./data.ts";
import { phonePlan, tapOps, type Tap } from "./alerts.ts";

export const hasPhone = (): boolean => isNative() && !!window.Capacitor?.Plugins.AkhilaNative?.habitPlan;
const call = <T = unknown>(m: string, o: object = {}): Promise<T> => nativeCall<T>("AkhilaNative", m, o);

/** Saves the Done and Day off taps, then tells the phone they're in. */
async function takeTaps(): Promise<void> {
  const { taps } = await call<{ taps: string }>("habitTaps"), l = JSON.parse(taps || "[]") as Tap[];
  if (!l.length || !ctx.store) return;
  const ops = tapOps(ctx.store as unknown as Reader, l);
  if (ops.length) ctx.store.writeMany(ops.map((o) => ({ c: o.c, id: o.id ?? o.r!.id, r: o.r ? { ...o.r, updatedAt: Date.now() } : null })));
  await call("habitTaken", { ids: l.map((x) => x.id).join(",") });
}
let timer = 0, busy = false, again = false;
export function phoneSync(wait = 1200): void {
  if (!hasPhone() || !ctx.store) return;
  clearTimeout(timer);
  timer = window.setTimeout(() => void (async () => {
    if (busy) { again = true; return; }
    busy = true;
    try {
      await takeTaps();
      if (ctx.store) await call("habitPlan", { plan: JSON.stringify(phonePlan(ctx.store as unknown as Reader, dayOf(new Date()))) });
    } catch (e) { console.warn("habits on the phone", e); }
    busy = false;
    if (again) { again = false; phoneSync(); }
  })(), wait);
}
let on = false;
export function startPhone(): void {
  if (on || !hasPhone() || !ctx.store) return;
  on = true;
  ctx.store.subscribe(() => phoneSync());
  void nativeOn("AkhilaNative", "habitTap", () => phoneSync(0));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") phoneSync(0); });   // a new day, or a tap meanwhile
  phoneSync(0);
}

/* ---------- alarms at their exact minute: a setting of the phone's own ---------- */
export const exactOk = async (): Promise<boolean> => (hasPhone() ? (await call<{ ok: boolean }>("exactState").catch(() => ({ ok: true }))).ok : true);
/** Opens that setting; the app doesn't lock over it, so what's typed in the form stays. */
export async function exactAsk(): Promise<void> {
  const end = expectAway(), back = (): void => { if (document.visibilityState !== "visible") return; end(); document.removeEventListener("visibilitychange", back); };
  document.addEventListener("visibilitychange", back);
  await call("exactAsk");
}
/** Android's own "Add to home screen" for a widget. */
export const pinWidget = (which: string): Promise<unknown> => call("habitPin", { which });
/** The timer's end, rung by the phone when the app isn't on the screen. */
export const phoneTimer = (at: number, title = "", body = ""): void => { if (hasPhone()) void call("habitTimer", { at: String(Math.round(at)), title, body }).catch(() => {}); };
let awake = false;
export const keepAwake = (x: boolean): void => { if (hasPhone() && x !== awake) { awake = x; void call("keepAwake", { on: x }).catch(() => {}); } };
