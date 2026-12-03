/**
 * Error reports (review 3 Dec 2026). When something breaks on someone's phone or browser, its message and where
 * in the code it happened go to the app's owner (Settings › Admin › Errors). Never data: no amounts, names or
 * records, only what the code said; the functions also blank long numbers and email addresses.
 * At most 5 a session; the same error is sent once.
 */
import { ctx } from "./app.ts";
import { callable, config } from "./firebase.ts";
import { isNative } from "./native.ts";

const sent = new Set<string>();
let count = 0;
const MAX = 5;
// noise that isn't the app's fault: a dropped connection, a cancelled request, the browser's own layout warning
const NOISE = /ResizeObserver loop|AbortError|The operation was aborted|Failed to fetch|NetworkError|Load failed|offline|unavailable|deadline-exceeded|Couldn't reach|cancelled/i;

/** The top of the stack, without the website's address (only file:line:col). */
const where = (stack: string): string => (stack.split("\n").find((l) => /\.js:\d+/.test(l)) ?? "").replace(/https?:\/\/[^/\s)]+/g, "").trim().slice(0, 200);

export function report(e: unknown): void {
  try {
    if (!ctx.session || !config().firebase || count >= MAX) return;
    const err = e instanceof Error ? e : new Error(typeof e === "string" ? e : (e as { message?: string })?.message ?? "Unknown error");
    const msg = String(err.message || err.name || "error").slice(0, 300);
    if (NOISE.test(msg)) return;
    const stack = (err.stack ?? "").replace(/https?:\/\/[^/\s)]+/g, "").slice(0, 1500);
    const key = `${msg}|${where(stack)}`;
    if (sent.has(key)) return;
    sent.add(key); count++;
    const page = (location.hash.replace(/^#\/?/, "").split("/").slice(0, 2).join("/") || "today").slice(0, 40);
    void callable("logError", 15000).then((fn) => fn({ msg, where: where(stack), stack, plat: isNative() ? "android" : "web", ver: config().build, page })).catch(() => {});
  } catch { /* reporting must never break anything */ }
}

/** Listens for errors nobody caught. */
export function installErrorReports(): void {
  window.addEventListener("error", (ev) => { if (ev.error || ev.message) report(ev.error ?? ev.message); });
  window.addEventListener("unhandledrejection", (ev) => report(ev.reason));
}
