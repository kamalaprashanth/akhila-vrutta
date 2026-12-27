/**
 * Reminders on the Android phone: each area (Money's bills, Household's jobs and warranties) gives what it
 * wants shown; after any change the whole set is replaced. Notifications name the thing only, never an
 * amount, as they can show on the lock screen. In a browser this does nothing.
 */
import "./features.ts";   // __HEALTH__
import { isNative, nativeCall } from "./native.ts";

export interface Note { title: string; body?: string; at: Date; route?: string; find?: string }
/** The page a tapped reminder opens (after unlocking), by the section that made it. */
const ROUTE: Record<string, string> = { money: "#/money/plan", household: "#/household/due", habits: "#/habits", calendar: "#/calendar", documents: "#/docs", ...(__HEALTH__ ? { health: "#/health" } : {}) };   // the Play app has no Health
const sources = new Map<string, () => Note[]>();
export const setReminderSource = (name: string, fn: () => Note[]): void => { sources.set(name, fn); };

/** What a reminder is about, from its title: "AC service due tomorrow" → "AC service" (the tap finds that item). */
export const findOf = (title: string): string => title.replace(/\s+(is\s+|was\s+)?(due|expires?|expired|ends?|ended|renew\w*|today|tomorrow|overdue|left|in \d+ days?)\b.*$/i, "").replace(/[·:,-]\s*$/, "").trim();
/** Everything to schedule, soonest first, at most 120 (with ids). */
export function allNotes(now = new Date()): (Note & { id: number })[] {
  const list: Note[] = [];
  for (const [name, fn] of sources) { try { list.push(...fn().map((n) => ({ ...n, route: n.route ?? ROUTE[name], find: n.find ?? findOf(n.title) }))); } catch (e) { console.warn("reminders", e); } }
  return list.filter((n) => n.at > now).sort((a, b) => +a.at - +b.at).slice(0, 120).map((n, i) => ({ ...n, id: 1000 + i }));
}

let timer = 0;
let asked = false;
/** Replaces the phone's scheduled reminders (debounced: called after every change). */
export function scheduleReminders(wait = 3000): void {
  if (!isNative()) return;
  clearTimeout(timer); waiting = run;
  timer = window.setTimeout(run, wait);
}
/** Leaving the app before the wait is over: replace them now, or a bill just paid or skipped would still be reminded (27 Dec 2026). */
export const flushReminders = (): void => { if (!waiting) return; clearTimeout(timer); waiting(); };
let waiting: (() => void) | null = null;
function run(): void {
  waiting = null;
  void (async () => {
    try {
      // Android 13+ asks once whether the app may show notifications
      const perm = await nativeCall<{ display: string }>("LocalNotifications", "checkPermissions");
      if (perm.display !== "granted") {
        if (asked) return;
        asked = true;
        if ((await nativeCall<{ display: string }>("LocalNotifications", "requestPermissions")).display !== "granted") return;
      }
      const pend = await nativeCall<{ notifications: { id: number }[] }>("LocalNotifications", "getPending");
      if (pend.notifications.length) await nativeCall("LocalNotifications", "cancel", { notifications: pend.notifications.map((n) => ({ id: n.id })) });
      const list = allNotes();
      // inexact (Android times it, around 9 AM): Play allows exact alarms only for alarm and calendar apps,
      // and asking for them sends you to the "Alarms & reminders" settings screen
      if (list.length) await nativeCall("LocalNotifications", "schedule", { notifications: list.map((r) => ({ id: r.id, title: r.title, body: r.body ?? "Open Akhila Vrutta to see it.", ...(r.route ? { extra: { route: r.route, ...(r.find ? { find: r.find } : {}) } } : {}), schedule: { at: r.at.toISOString(), allowWhileIdle: true }, isExactNotification: false })) });
    } catch (e) { console.warn("reminders", e); }
  })();
}
if (typeof document !== "undefined") document.addEventListener?.("visibilitychange", () => { if (document.visibilityState === "hidden") flushReminders(); });
