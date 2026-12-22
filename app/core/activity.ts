/**
 * The activity log (approved 9 Dec 2026): the owner's account only, in the phone app. Each time the app is opened,
 * a front-camera photo and what was done until it's left for more than a minute, closed or locked: pages opened,
 * records added, changed and deleted, with their amounts. The private space is logged as actions only (opened, a
 * message sent), never what was said or shown. A return within a minute carries on the same log.
 *
 * Each open is one file, sealed with the account's own key (AES-256-GCM, like every record), in Google Drive
 * (Akhila Vrutta/Activity), never in the database. Settings › Admin › Activity log shows them and deletes them.
 */
import "./features.ts";   // __HEALTH__ (the Play Store app carries no Health words)
import { ctx } from "./app.ts";
import { isOwner } from "./ai.ts";
import { frontPhoto } from "./camera.ts";
import { TE, type Sealed } from "./crypto.ts";
import { config } from "./firebase.ts";
import { actDrive } from "./files.ts";
import { formatINR } from "./money.ts";
import { isNative } from "./native.ts";
import { BACKUP_LOG, PRIVATE, type Rec } from "./store.ts";

export interface ActEvent { t: number; k: "open" | "page" | "add" | "edit" | "del" | "private" | "away" | "back"; s: string }
export interface ActLog { v: 1; id: string; start: number; end: number; dev: string; photo?: string; ev: ActEvent[] }

const OFF_KEY = "av.act.off", MAX_EV = 2000;
/** On unless turned off on this phone (the owner only). */
export const actOn = (): boolean => { try { return localStorage.getItem(OFF_KEY) !== "1"; } catch { return true; } };
export function setActOn(on: boolean): void { try { if (on) localStorage.removeItem(OFF_KEY); else localStorage.setItem(OFF_KEY, "1"); } catch { /* private mode */ } }
/** Where it runs: the phone app (and the local test servers), for the owner. */
export const actAvailable = (): boolean => (isNative() || !!config().emulators) && isOwner();

let log: ActLog | null = null, fileId = "", saveT = 0, savedAt = 0, saving: Promise<void> | null = null, again = false;
const aad = (id: string): string => `act/${id}`;
const stamp = (t: number): string => { const d = new Date(t), p = (n: number): string => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`; };

/** Starts this open's log (once): the photo, then every action. */
export async function startActivity(): Promise<void> {
  if (log || !ctx.store || !ctx.session || !actAvailable() || !actOn()) return;
  const now = Date.now();
  log = { v: 1, id: now.toString(36) + Math.random().toString(36).slice(2, 6), start: now, end: now, dev: isNative() ? "Android app" : "Website", ev: [{ t: now, k: "open", s: "Opened the app" }] };
  note("page", pageName(location.hash));
  ctx.store.onEdit((edits) => { for (const e of describe(edits)) note(e.k, e.s); });
  window.addEventListener("hashchange", () => note("page", pageName(location.hash)));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { note("away", "Left the app"); void save(); }
    else note("back", "Came back");
  });
  window.addEventListener("pagehide", () => { void save(); });
  const photo = await frontPhoto();
  if (log && photo) log.photo = photo;
  if (log && !photo) note("open", "No photo (the camera wasn't available)");
  void save();
}

/** One line in the log; private.ts adds the private space's actions (never their content). */
export function note(k: ActEvent["k"], s: string): void {
  if (!log || !s) return;
  if (config().emulators) console.info(`activity: ${s}`);
  const t = Date.now(), last = log.ev[log.ev.length - 1];
  if (last?.k === k && last.s === s && (k === "page" || t - last.t < 60_000)) return;   // the same line again
  if (log.ev.length >= MAX_EV) log.ev.splice(1, 1);
  log.ev.push({ t, k, s });
  log.end = t;
  clearTimeout(saveT);
  // saved 4 seconds after the last action, and at least every 15 seconds while actions keep coming
  if (t - savedAt > 15_000) void save(); else saveT = window.setTimeout(() => void save(), 4000);
}
export const notePrivate = (s: string): void => note("private", `Private space: ${s}`);

/** Sealed with this account's key and written to Drive (the same file, over and over, for this open). One save at a
    time; one that hasn't finished in 20 seconds is given up on, so it can't hold up the ones after it. */
let savingSince = 0;
async function save(): Promise<void> {
  if (!log || !ctx.store) return;
  if (saving && Date.now() - savingSince < 20_000) { again = true; return saving; }
  savedAt = savingSince = Date.now();
  const n = log.ev.length, mine: Promise<void> = (async () => {
    try {
      const st = ctx.store!, plain = TE.encode(JSON.stringify(log));
      const s: Sealed = await st.sealWith(new Uint8Array(plain), aad(log!.id));
      if (config().emulators) console.info(`activity: sealed ${String(n)} lines`);
      const bytes = TE.encode(JSON.stringify({ av: "activity", v: 1, id: log!.id, start: log!.start, ...s }));
      fileId = await actDrive.put(`Activity ${stamp(log!.start)}.avlog`, new Uint8Array(bytes), fileId || undefined);
      if (config().emulators) console.info(`activity: saved ${String(n)} lines`);
    } catch (e) { console.warn("activity: couldn't save", e); }
  })();
  saving = mine;
  void mine.finally(() => { if (saving !== mine) return; saving = null; if (again) { again = false; void save(); } });
  return mine;
}

/** Writes this open's log now (the viewer reads it right after, with everything up to this moment). */
export async function flushActivity(): Promise<void> {
  if (!log) return;
  clearTimeout(saveT);
  await save();
  if (saving) await saving;
}
/** Reads one saved open back (this account's key only). */
export async function readLog(id: string): Promise<ActLog> {
  if (!ctx.store) throw new Error("Unlock first.");
  const f = JSON.parse(new TextDecoder().decode(await actDrive.download(id))) as Sealed & { av?: string; id: string };
  if (f.av !== "activity") throw new Error("Not an activity file.");
  const plain = await ctx.store.openWith({ iv: f.iv, ct: f.ct, ...(f.z ? { z: f.z } : {}) }, aad(f.id));
  return JSON.parse(new TextDecoder().decode(plain)) as ActLog;
}
export const listLogs = (): Promise<{ id: string; name: string; made: number; size: number }[]> => actDrive.list();
export const deleteLog = (id: string): Promise<void> => actDrive.remove(id);
/** This open's own file, so the viewer can mark it (and not delete it from under itself). */
export const currentLog = (): string => fileId;

/* ---------- what an action was, in words ---------- */
const NAMES: Record<string, string> = {
  txns: "Transaction", accounts: "Account", categories: "Category", recurring: "Plan item", loans: "Loan", holdings: "Investment",
  payers: "Payer", snaps: "Balance snapshot", goals: "Goal", views: "Saved view", trades: "Trade", props: "Property", propItems: "Property item",
  settings: "Money settings", hhHomes: "Home", hhJobs: "Household job", hhDone: "Job done", hhAppliances: "Appliance", hhItems: "List item",
  hhVehicles: "Vehicle", hhFuel: "Fuel entry", habits: "Habit", habitLog: "Habit check-in", habitPrefs: "Habit settings", docs: "Document",
  docOwners: "Person (Documents)", docPrefs: "Documents settings",
  rcNames: "Records name", rcHeads: "Records heading", rcFields: "Records field", rcVals: "Records value", rcItems: "Routine item", rcLog: "Routine change", rcEvents: "Records entry", rcDocs: "Records files", rcList: "List item (Records)", rcPlaces: "Place or person", rcDue: "Due item (Records)", rcTakes: "Routine time noted", famDays: "Calendar day", files: "File", meta: "Settings", family: "Family",
  // the Play Store app carries no Health words at all (2 Dec 2026)
  ...(__HEALTH__ ? { hlProfiles: "Health profile", hlReadings: "Health reading", hlLabs: "Lab report", hlMeds: "Medicine", hlMedLog: "Medicine taken", hlVisits: "Doctor visit", hlCheckups: "Check-up" } : {}),
};
const SKIP = new Set([PRIVATE, BACKUP_LOG]);   // the private space's own keys and records; backup bookkeeping
const str = (v: unknown): string => (typeof v === "string" ? v : "").replace(/\s+/g, " ").trim().slice(0, 60);
const nameOf = (r: Rec | undefined): string => {
  if (!r) return "";
  for (const k of ["name", "desc", "title", "label", "note", "payee", "item", "what"]) { const v = str(r[k]); if (v) return v; }
  return "";
};
const amtOf = (r: Rec | undefined): number | null => {
  if (!r) return null;
  for (const k of ["amount", "amt"]) if (typeof r[k] === "number") return r[k] as number;
  return null;
};
const refName = (c: string, id: unknown): string => (typeof id === "string" && id ? nameOf(ctx.store?.get(c, id)) : "");
function line(c: string, r: Rec | undefined): string {
  const bits: string[] = [], a = amtOf(r);
  const nm = nameOf(r); if (nm) bits.push(nm);
  if (a !== null) bits.push(formatINR(a));
  if (r && c === "txns") {
    const cat = refName("categories", r["categoryId"]), acc = refName("accounts", r["accountId"]), to = refName("accounts", r["toAccountId"]);
    if (cat) bits.push(cat);
    if (acc) bits.push(to ? `${acc} → ${to}` : acc);
    if (typeof r["date"] === "string") bits.push(r["date"] as string);
  }
  return bits.join(" · ");
}
const QUIET = new Set(["up", "at", "mod", "updated", "seen", "lastSeen"]);
function describe(edits: { c: string; id: string; before?: Rec; after: Rec | null }[]): { k: ActEvent["k"]; s: string }[] {
  const mine = edits.filter((e) => !SKIP.has(e.c));
  if (mine.length > 12) {   // an import, a restore or a bulk change: counted, not listed
    const by = new Map<string, number>();
    for (const e of mine) by.set(e.c, (by.get(e.c) ?? 0) + 1);
    return [{ k: "edit", s: `Changed ${String(mine.length)} records (${[...by].map(([c, n]) => `${NAMES[c] ?? c} ${String(n)}`).join(", ")})` }];
  }
  return mine.flatMap((e): { k: ActEvent["k"]; s: string }[] => {
    const what = NAMES[e.c] ?? e.c;
    if (!e.after) return [{ k: "del", s: `Deleted ${what.toLowerCase()}${line(e.c, e.before) ? `: ${line(e.c, e.before)}` : ""}` }];
    if (!e.before) return [{ k: "add", s: `Added ${what.toLowerCase()}${line(e.c, e.after) ? `: ${line(e.c, e.after)}` : ""}` }];
    const keys = [...new Set([...Object.keys(e.before), ...Object.keys(e.after)])].filter((k) => !QUIET.has(k) && JSON.stringify(e.before![k]) !== JSON.stringify(e.after![k]));
    if (!keys.length) return [];
    const a0 = amtOf(e.before), a1 = amtOf(e.after);
    const amt = a0 !== a1 && (a0 !== null || a1 !== null) ? ` (${a0 === null ? "no amount" : formatINR(a0)} → ${a1 === null ? "no amount" : formatINR(a1)})` : "";
    return [{ k: "edit", s: `Changed ${what.toLowerCase()}${line(e.c, e.after) ? `: ${line(e.c, e.after)}` : ""}${amt}${amt ? "" : ` (${keys.slice(0, 4).join(", ")})`}` }];
  });
}
/** "#/money/activity" → "Money › Activity". */
function pageName(hash: string): string {
  const parts = (hash || "#/today").replace(/^#\/?/, "").split(/[/?]/).filter(Boolean).slice(0, 3);
  if (parts[0] === "private") return "";   // the private space notes its own opening
  return `Opened ${parts.map((p) => decodeURIComponent(p).replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase())).join(" › ") || "Today"}`;
}

export const __test = { describe, pageName, stamp };
