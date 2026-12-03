/**
 * Web & family (approved 2 Dec 2026). The phone app is free for everyone; the website and a family space are
 * one-time purchases in the Android app, with Google Play:
 *   web            ₹499  the website
 *   web_family     ₹999  the website, and a family space for up to 5 people (who join free and get the website)
 *   family_upgrade ₹500  adds the family space to Web
 * The app's owner has everything, and people in a family space whose owner has Web + Family get the website.
 * The functions decide (webAccess, verifyPurchase); the answer is kept on this device per account, so the app
 * knows straight away next time. Local and test builds (no account) have everything.
 */
import { ctx } from "./app.ts";
import { callable } from "./firebase.ts";
import { isNative, nativeCall } from "./native.ts";

export interface Plan { web: boolean; family: boolean; via: "owner" | "bought" | "gift" | "family" | "" }
export type Product = "web" | "web_family" | "family_upgrade";
export const PRICES: Record<Product, string> = { web: "₹499", web_family: "₹999", family_upgrade: "₹500" };
export const FAMILY_MAX = 5;
/** Documents in the free app (approved 3 Dec 2026): one paper = one document; "not needed" items don't count. */
export const DOC_FREE = 10;

const key = (uid: string): string => `av.plan.${uid}`;
const ALL: Plan = { web: true, family: true, via: "owner" };

/** What this device last heard for the account, or null. */
export function cachedPlan(uid: string): Plan | null {
  try {
    const j = JSON.parse(localStorage.getItem(key(uid)) ?? "null") as Plan | null;
    if (j && typeof j.web === "boolean") return j;
  } catch { /* private mode, or nothing kept */ }
  // the app's owner, known from an earlier unlock (aiStatus)
  try { if (localStorage.getItem(`av.own.${uid}`) === "1") return ALL; } catch { /* private mode */ }
  return null;
}
function keep(uid: string, p: Plan): void {
  try { localStorage.setItem(key(uid), JSON.stringify(p)); } catch { /* private mode */ }
}

/** The signed-in account's plan (local and test builds: everything). */
export function plan(): Plan {
  const uid = ctx.session?.uid;
  if (!uid) return ALL;
  return cachedPlan(uid) ?? { web: !isNative(), family: false, via: "" };
}

const asPlan = (d: unknown): Plan => {
  const x = (d ?? {}) as Partial<Plan>;
  return { web: x.web === true, family: x.family === true, via: x.via === "owner" || x.via === "bought" || x.via === "gift" || x.via === "family" ? x.via : x.web ? "bought" : "" };
};

/** How many documents this account may keep, or null for no limit: anyone with Web (bought, a gift, the owner,
    a family member). Until the app has heard from the functions once, there's no limit (never block on a guess). */
export function docLimit(): number | null {
  const uid = ctx.session?.uid;
  if (!uid) return null;
  const p = cachedPlan(uid);
  return p && !p.web ? DOC_FREE : null;
}

/** Asks the functions (throws when they can't be reached). */
export async function fetchPlan(uid: string, timeout = 20000): Promise<Plan> {
  const fn = await callable("webAccess", timeout);
  const p = asPlan((await fn({})).data);
  keep(uid, p);
  return p;
}

/** After unlocking: asks again; true when the answer changed what the app shows. */
export async function refreshPlan(): Promise<boolean> {
  const uid = ctx.session?.uid;
  if (!uid) return false;
  const was = JSON.stringify(plan());
  try { await fetchPlan(uid); } catch { return false; }   // offline: keep what we knew
  return was !== JSON.stringify(plan());
}

/** The hash of the account id that goes to Google Play with a purchase (so it can't count for another account). */
export async function accountTag(uid: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uid)));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Prices from Google Play, in the buyer's currency (falls back to the rupee prices). */
export async function playPrices(): Promise<Record<Product, string>> {
  if (!isNative()) return PRICES;
  try {
    const r = await nativeCall<{ prices?: Record<string, string> }>("AkhilaNative", "billingProducts", { ids: Object.keys(PRICES) });
    return { ...PRICES, ...(r.prices ?? {}) };
  } catch { return PRICES; }
}

interface Bought { product: string; token: string; state: "purchased" | "pending" | "other"; acknowledged?: boolean }

/** The functions check a purchase with Google Play and record it. */
async function verify(p: Bought): Promise<void> {
  const fn = await callable("verifyPurchase", 45000);
  const d = asPlan({ ...((await fn({ product: p.product, token: p.token })).data as object), via: "bought" });
  const uid = ctx.session?.uid;
  if (uid && cachedPlan(uid)?.via !== "owner") keep(uid, d);
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^(functions\/[a-z-]+|FirebaseError):?\s*/i, "");

/** Buys with Google Play. "done", "pending" (UPI and the like can take a while) or "cancelled"; throws with a
    message to show when it fails. */
export async function buy(product: Product): Promise<"done" | "pending" | "cancelled"> {
  const uid = ctx.session?.uid;
  if (!uid || !isNative()) throw new Error("Buy it in the Akhila Vrutta app on your Android phone.");
  let p: Bought;
  try { p = await nativeCall<Bought>("AkhilaNative", "billingBuy", { product, account: await accountTag(uid) }); }
  catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "cancelled") return "cancelled";
    if (code === "owned") { await restore(); return "done"; }
    throw new Error(message(e));
  }
  if (p.state === "pending") return "pending";
  try { await verify(p); } catch (e) { throw new Error(message(e)); }
  return "done";
}

/** What this Google account bought, checked again (a new phone, a pending payment that has since gone through).
    Returns how many purchases were found; throws with a message to show when it fails. */
export async function restore(): Promise<number> {
  if (!isNative()) return 0;
  const r = await nativeCall<{ purchases?: Bought[] }>("AkhilaNative", "billingOwned", {});
  const done = (r.purchases ?? []).filter((p) => p.state === "purchased");
  let err: unknown = null;
  for (const p of done) { try { await verify(p); } catch (e) { err = e; } }
  if (err && done.length === 1) throw new Error(message(err));
  return done.length;
}

/** When the app opens: a purchase not yet recorded (paid while offline, or a pending payment that went through). */
export async function syncPurchases(): Promise<boolean> {
  if (!isNative() || !ctx.session) return false;
  try {
    const r = await nativeCall<{ purchases?: Bought[] }>("AkhilaNative", "billingOwned", {});
    const todo = (r.purchases ?? []).filter((p) => p.state === "purchased" && !p.acknowledged);
    for (const p of todo) await verify(p).catch((e) => console.warn("purchase", e));
    return todo.length > 0;
  } catch { return false; }
}
