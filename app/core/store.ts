/**
 * Records: every item is its own encrypted Firestore document.
 *   homes/{home}/{collection}/{id} = { iv, ct, z?, at, by, del? }
 * Your own home names its documents by a keyed hash of the record's id (h~…, 13 Dec 2026), so the cloud can't read
 * dates or kinds from the names; the record's id is inside the ciphertext. Older plain names are moved once.
 * The plaintext lives only in memory while the app is unlocked.
 * Sync is incremental: on open, decrypt what this device has cached, then listen for
 * anything newer than the latest change it has seen ("at" is the server time of each write).
 */
import { mark } from "./startup.ts";
import { open, openJSON, openRaw, seal, sealJSON, sealRaw, type Sealed } from "./crypto.ts";
import { config, initFirebase, type Fb } from "./firebase.ts";

/** Collections the money planner uses (names match the old app's data). */
export const MONEY_COLLECTIONS = [
  "accounts", "categories", "txns", "recurring", "loans", "holdings", "payers",
  "snaps", "goals", "views", "trades", "props", "propItems", "settings",
] as const;
/** Household: homes not in Money, maintenance jobs, what was done, appliances, to-do and grocery lists. */
export const HOUSEHOLD_COLLECTIONS = ["hhHomes", "hhJobs", "hhDone", "hhAppliances", "hhItems", "hhVehicles", "hhFuel"] as const;
/** Files kept encrypted in Google Drive: what they are and where (the vault). */
export const HABIT_COLLECTIONS = ["habits", "habitLog", "habitPrefs"] as const;
/** Documents: each document (type, year, valid till, last 4 of its number) and the people/policies they belong to. */
export const DOC_COLLECTIONS = ["docs", "docOwners", "docPrefs"] as const;
/** Calendar: family days (birthdays, anniversaries, shraddha), each by its English date and its tithi. */
export const CAL_COLLECTIONS = ["famDays"] as const;
/** This account's family space (its id and key, kept encrypted here). */
export const FAMILY = "family";
/** Health: profiles (height), readings, lab reports, medicines and doses taken, doctor visits, check-ups. */
export const HEALTH_COLLECTIONS = ["hlProfiles", "hlReadings", "hlLabs", "hlMeds", "hlMedLog", "hlVisits", "hlCheckups"] as const;
/** Records (11 Dec 2026): names, their headings, fields and values, routine items and their history, entries, files, lists, places. */
export const RECORD_COLLECTIONS = ["rcNames", "rcHeads", "rcFields", "rcVals", "rcItems", "rcLog", "rcEvents", "rcDocs", "rcList", "rcPlaces", "rcDue", "rcTakes"] as const;
export const FILES = "files";
/** The private space (4 Dec 2026): where it is, its key and this person's PIN, in your own home. Never backed up. */
export const PRIVATE = "pvSpace";
/** What the private space holds: its items, members' names, its secret word, and the Drive copies. */
export const PRIVATE_COLLECTIONS: readonly string[] = ["pvItems", "pvMembers", "pvRules", "pvCopies", "pvNeeds", "pvMsgs", "pvSeen", "pvGrants", "pvReacts", "pvOpened", "pvTyping", "pvGot"];
/** Shared loans (10 Dec 2026): the shares you made (and their keys), and the loans shared with you (keys, account). */
export const LOANSHARE_COLLECTIONS = ["lnShares", "lnSeen"] as const;
/** This account's key pair for requests (10 Dec 2026): the private half, sealed like everything else. Not backed up. */
export const MY_KEYS = "myKeys";
/** When backups were made, and the weekly setting (not itself backed up). */
export const BACKUP_LOG = "backupLog";
/** Housekeeping: schema versions and where the data came from. */
export const META = "meta";
export const COLLECTIONS: readonly string[] = [...MONEY_COLLECTIONS, ...HOUSEHOLD_COLLECTIONS, ...HABIT_COLLECTIONS, ...DOC_COLLECTIONS, ...CAL_COLLECTIONS, ...HEALTH_COLLECTIONS, ...RECORD_COLLECTIONS, ...LOANSHARE_COLLECTIONS, FILES, BACKUP_LOG, META, FAMILY, PRIVATE, MY_KEYS];
/** What a family space holds: shared transactions, its members' names and what is shared. */
export const FAMILY_COLLECTIONS: readonly string[] = ["txns", "famMembers", "famRules", "famDays", "hhItems", "docs", "docOwners", "hhVehicles", "hhAppliances", "files", "famOwners", "famCopies", "famNeeds"];
/** What a KP Money Planner import replaces (never Household or files). */
export const IMPORT_SCOPE: readonly string[] = [...MONEY_COLLECTIONS, META];

export interface Rec {
  id: string;
  [k: string]: unknown;
}

interface Doc extends Sealed {
  at: { toMillis(): number } | null;
  by: string;
  del?: true;
}

/** What changed: the records, and whether this device made the change. */
export interface Changes {
  keys: { c: string; id: string }[];
  local: boolean;
}
type Listener = (ch: Changes) => void;
/**
 * Another store shown together with this one (the family space): its records join this one's in `colls`, and
 * writes to those collections go through `route`, which saves what belongs there and returns what stays here.
 */
export interface Overlay {
  colls: ReadonlySet<string>;
  all(c: string): Rec[];
  get(c: string, id: string): Rec | undefined;
  route(op: WriteOp, here: (c: string, id: string) => boolean): WriteOp[];
}
export interface WriteOp {
  c: string;
  id: string;
  /** null moves the record to the trash */
  r: Rec | null;
}

/** A record as it was before a change: itself, and the times of its scrambled and plain documents. */
interface Was { r?: Rec; h?: number; p?: number }

/** A device that hasn't synced a collection for this long fetches it whole (the trash is emptied at 90 days). */
const STALE_MS = 60 * 86400000;

/* ---------- faster start-up (approved, 12 Dec 2026) ----------
   Opening used to unlock every record on the phone one by one (8,000+ for Money: seconds on a phone). Now the
   phone also keeps one locked bundle of what it has (sealed with the same key, never readable without it) and
   unlocks that at start, then takes only what's newer from Firestore. Forgetting the device removes it. */
const SNAP_DB = "akhila-vrutta-snap";
interface Snap { v: 1; colls: Record<string, Rec[]>; cur: Record<string, number>; h?: Record<string, [string, string, number][]>; p?: Record<string, [string, number][]> }
/** A scrambled document name starts with this; a record's own id never does. */
export const HASHED = "h~";
const TE = new TextEncoder();
const b64url = (u: Uint8Array): string => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** The key for document names, worked out from the data key (which can't be read out): the AES keystream for one
 *  fixed nonce, used for nothing else, made into an HMAC key. */
async function nameKey(dek: CryptoKey): Promise<CryptoKey> {
  const ks = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: new Uint8Array(12).fill(0xa5), additionalData: TE.encode("akhila-vrutta document names v1") }, dek, new Uint8Array(32)));
  return crypto.subtle.importKey("raw", ks.slice(0, 32), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
function snapDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const q = indexedDB.open(SNAP_DB, 1); q.onupgradeneeded = () => q.result.createObjectStore("s"); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
async function snapIO<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await snapDb();
  try { return await new Promise<T>((res, rej) => { const r = fn(db.transaction("s", mode).objectStore("s")); r.onsuccess = () => res(r.result as T); r.onerror = () => rej(r.error); }); }
  finally { db.close(); }
}
/** Forgetting the device: the bundles go too. */
export function dropSnapshots(): Promise<void> {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith("av.cur.") || k === FAM_HOME) localStorage.removeItem(k); } catch { /* private mode */ }
  return new Promise((res) => { try { const q = indexedDB.deleteDatabase(SNAP_DB); q.onsuccess = q.onerror = q.onblocked = () => res(); } catch { res(); } });
}

/* ---------- what's newer, fetched while the lock is on screen (28 Dec 2026) ----------
   It used to be asked for only after the fingerprint, so the first page showed old amounts for a second or two. What comes
   is locked like everything else and waits in memory until the store opens. Only where to start from is kept on the
   device, unlocked: the server time of the newest change its bundle has, per collection. */
export const FAM_HOME = "av.famhome";
type Snapped = { metadata?: { fromCache: boolean }; docChanges(): { type: string; doc: { id: string; data(): Doc; metadata?: { hasPendingWrites: boolean } } }[] };
interface Early { since: number; got: Snapped[]; failed?: unknown; to?: (s: Snapped) => void; fail?: (e: unknown) => void; off: () => void }
const early = new Map<string, Early>();
const newer = (fb: Fb, home: string, c: string, since: number): unknown => fb.fs.query!(fb.fs.collection!(fb.db, "homes", home, c), fb.fs.where!("at", ">", (fb.fs.Timestamp as unknown as { fromMillis(ms: number): unknown }).fromMillis(since)));
/** Test servers only: a cloud that answers late. */
const lateBy = (): number => (config().emulators ? Number((window as unknown as { AV_SLOW?: number }).AV_SLOW) || 0 : 0);
export async function fetchEarly(home: string | null | undefined, fb0?: Fb): Promise<void> {
  if (!home) return;
  let cur: Record<string, number>;
  try { cur = JSON.parse(localStorage.getItem(`av.cur.${home}`) ?? "{}") as Record<string, number>; } catch { return; }
  const fb = fb0 ?? await initFirebase(); if (!fb) return;
  for (const [c, since] of Object.entries(cur)) {
    const k = `${home}/${c}`; if (early.has(k) || !(since >= 0)) continue;
    const e: Early = { since, got: [], off: () => { /* set below */ } }; early.set(k, e);
    const listen = (): void => { if (early.get(k) !== e && !e.to) return; e.off = fb.fs.onSnapshot!(newer(fb, home, c, since), { includeMetadataChanges: true }, (s: Snapped) => { if (e.to) e.to(s); else e.got.push(s); }, (x: unknown) => { if (e.fail) e.fail(x); else e.failed = x; }) as () => void; };
    const late = lateBy(); if (late) setTimeout(listen, late); else listen();
  }
}

export class Store {
  private data = new Map<string, Map<string, Rec>>();
  private listeners = new Set<Listener>();
  private unsubs: (() => void)[] = [];
  /** How many writes are waiting for the server, and since when (the oldest; for the sync line, 18 Dec 2026). */
  pending = 0;
  pendingSince = 0;

  private fb: Fb;
  private dek: CryptoKey;
  private colls: readonly string[];
  private overlay: Overlay | null = null;
  /** the newest server time seen per collection (where "newer" starts next time) */
  private cur = new Map<string, number>();
  /** server times of changes being opened right now, per collection: not "seen" until they're in memory (23 Dec 2026) */
  private opening = new Map<string, number[]>();
  /** what a record was before a save the cloud refused: that is what the bundle keeps (23 Dec 2026) */
  private refused = new Map<string, Was>();
  private snapTimer = 0;
  private started = false;
  /* Opening at once (approved mockup, 23 Dec 2026): with data already on this device the app opens on it, and the cloud
     catches up behind it. What the app writes by itself waits for that, or it would write from old records. */
  /** Every collection has been compared with the cloud since opening. */
  answered = false;
  /** Answered, or waited long enough (offline, or a very slow network). */
  caughtUp = false;
  private catchUp: () => void = () => { /* set below */ };
  /** Resolves when caughtUp. */
  readonly whenCaughtUp = new Promise<void>((res) => { this.catchUp = () => { this.caughtUp = true; res(); }; });
  private heardAll: () => void = () => { /* set below */ };
  /** Resolves when answered. */
  readonly whenAnswered = new Promise<void>((res) => { this.heardAll = res; });
  /** When what was opened had last been compared with the cloud (0: not known). */
  openedFrom = 0;
  readonly home: string;
  readonly uid: string;
  /* scrambled names (your own home only) */
  private hk: CryptoKey | null = null;
  private nameCache = new Map<string, string>();   // c/id → its scrambled name
  private back = new Map<string, string>();        // c/name → id
  private hashed = new Map<string, number>();      // c/id → server time of its scrambled document
  private plain = new Map<string, number>();       // c/id → server time of a plain-named document still there

  private constructor(fb: Fb, home: string, uid: string, dek: CryptoKey, colls: readonly string[]) {
    this.fb = fb;
    this.home = home;
    this.uid = uid;
    this.dek = dek;
    this.colls = colls;
    for (const c of colls) this.data.set(c, new Map());
  }

  /** Is there a saved copy of this home on the device? */
  static async hasSaved(home: string, uid: string): Promise<boolean> { return !!(await snapIO<unknown>("readonly", (s) => s.count(`${home}|${uid}`)).catch(() => 0)); }
  static async open(home: string, uid: string, dek: CryptoKey, onProgress?: (msg: string) => void, colls: readonly string[] = COLLECTIONS, hashNames = false, atOnce = false): Promise<Store> {
    const fb = await initFirebase();
    if (!fb) throw new Error("Firebase isn't configured for this build.");
    const s = new Store(fb, home, uid, dek, colls);
    if (hashNames) s.hk = await nameKey(dek);
    await s.start(onProgress, atOnce);
    return s;
  }

  private col(c: string) {
    return this.fb.fs.collection!(this.fb.db, "homes", this.home, c);
  }

  /** Applies one document; returns true when it changed what the app sees. */
  private async apply(c: string, id: string, d: Doc | null): Promise<boolean> {
    const m = this.data.get(c)!, at = d?.at?.toMillis?.() ?? 0;
    if (id.startsWith(HASHED)) {
      const bk = `${c}/${id}`;
      if (!d || d.del) {
        const rid = this.back.get(bk); if (rid === undefined) return false;
        const k = `${c}/${rid}`; this.hashed.delete(k);
        // a plain copy saved after it was trashed (an older phone) stays; otherwise both go
        if ((this.plain.get(k) ?? -1) > at) return false;
        this.plain.delete(k); this.refused.delete(k); return m.delete(rid);
      }
      try {
        const r = await openJSON<Rec>(this.dek, d, bk), k = `${c}/${r.id}`;
        this.back.set(bk, r.id); this.nameCache.set(k, id); this.hashed.set(k, at);
        // a plain copy saved later (by a phone still on an older version) wins until it is moved
        if ((this.plain.get(k) ?? -1) > at) return false;
        m.set(r.id, r); this.refused.delete(k);
        return true;
      } catch { console.warn(`Couldn't decrypt ${c}/(scrambled)`); return false; }
    }
    const k = `${c}/${id}`;
    if (this.hk && this.hashed.has(k)) {
      // moved already: the old name going is the move itself; an older copy is ignored; a newer one is taken
      if (!d || d.del) { this.plain.delete(k); return false; }
      if (at && at <= this.hashed.get(k)!) { this.plain.set(k, at); return false; }
    }
    if (!d || d.del) { this.plain.delete(k); this.refused.delete(k); return m.delete(id); }
    try {
      m.set(id, await openJSON<Rec>(this.dek, d, k)); this.refused.delete(k);
      if (this.hk) this.plain.set(k, at || Date.now());
      return true;
    } catch {
      console.warn(`Couldn't decrypt ${c}/${id}`);
      return false;
    }
  }
  /** A record's scrambled document name. */
  async nameOf(c: string, id: string): Promise<string> {
    const k = `${c}/${id}`, have = this.nameCache.get(k);
    if (have) return have;
    const n = HASHED + b64url(new Uint8Array(await crypto.subtle.sign("HMAC", this.hk!, TE.encode(k)))).slice(0, 22);
    this.nameCache.set(k, n);
    return n;
  }
  /** Test servers only: saves a record the way an older version did (plain name), to test the move. */
  async putPlainForTest(c: string, r: Rec): Promise<void> {
    const { fs, db } = this.fb;
    await fs.setDoc!(fs.doc!(db, "homes", this.home, c, r.id), await this.docFor(c, r));
  }
  /** Records still under a plain name (moved once, after a backup: see rename.ts). */
  toMove(): number { return this.hk ? this.plain.size : 0; }
  /** Moves records from plain names to scrambled ones: writes each under its new name, reads it back from the
   *  cloud and opens it, and only then removes the old name. Returns how many moved. */
  async moveNames(onProgress?: (done: number, total: number) => void): Promise<number> {
    if (!this.hk) return 0;
    const { fs, db } = this.fb, keys = [...this.plain.keys()];
    let done = 0;
    for (let i = 0; i < keys.length; i += 200) {
      const split = keys.slice(i, i + 200).map((k) => { const j = k.indexOf("/"); return { k, c: k.slice(0, j), id: k.slice(j + 1) }; });
      // already moved by another phone (this one saw both names): only an old name still there, and not newer, goes
      const seen = split.filter((x) => this.hashed.has(x.k)), part = split.filter((x) => !this.hashed.has(x.k) && this.data.get(x.c)?.has(x.id));
      const gone = fs.writeBatch!(db);
      await Promise.all(seen.map(async (x) => {
        const d = await fs.getDocFromServer!(fs.doc!(db, "homes", this.home, x.c, x.id)).catch(() => null);
        const at = (d?.exists() ? (d.data() as Doc).at?.toMillis() : 0) ?? 0;
        if (!d?.exists()) { this.plain.delete(x.k); return; }
        if (at <= (this.hashed.get(x.k) ?? 0)) { gone.delete(fs.doc!(db, "homes", this.home, x.c, x.id)); this.plain.delete(x.k); }
        else part.push(x);   // newer than the moved copy: moved again
      }));
      await gone.commit();
      done += seen.length - part.filter((x) => this.hashed.has(x.k)).length;
      const b = fs.writeBatch!(db), names: string[] = [];
      for (const x of part) { const n = await this.nameOf(x.c, x.id); names.push(n); b.set(fs.doc!(db, "homes", this.home, x.c, n), await this.docFor(x.c, this.data.get(x.c)!.get(x.id)!, n)); }
      await b.commit();
      // checked from the cloud before the old names go
      const ok = await Promise.all(part.map(async (x, j) => {
        const d = await fs.getDocFromServer!(fs.doc!(db, "homes", this.home, x.c, names[j]!)).catch(() => null);
        if (!d?.exists()) return false;
        const r = await openJSON<Rec>(this.dek, d.data() as Doc, `${x.c}/${names[j]}`).catch(() => null);
        return !!r && r.id === x.id;
      }));
      const del = fs.writeBatch!(db);
      part.forEach((x, j) => {
        if (!ok[j]) return;
        del.delete(fs.doc!(db, "homes", this.home, x.c, x.id));
        this.back.set(`${x.c}/${names[j]}`, x.id); this.hashed.set(x.k, Date.now()); this.plain.delete(x.k);
      });
      await del.commit();
      done += ok.filter(Boolean).length;
      onProgress?.(done, keys.length);
    }
    this.snapSoon();
    return done;
  }

  /** Applies a set of documents: plain names first, then scrambled ones. Returns the newest server time. */
  private async applyAll(c: string, docs: { id: string; data(): Doc }[]): Promise<number> {
    let max = 0;
    const one = (d: { id: string; data(): Doc }): Promise<boolean> => { const x = d.data(); max = Math.max(max, x.at?.toMillis() ?? 0); return this.apply(c, d.id, x); };
    await Promise.all(docs.filter((d) => !d.id.startsWith(HASHED)).map(one));
    await Promise.all(docs.filter((d) => d.id.startsWith(HASHED)).map(one));
    return max;
  }
  private snapKey(): string { return `${this.home}|${this.uid}`; }
  private async loadSnap(): Promise<Snap | null> {
    const sealed = await snapIO<Sealed | undefined>("readonly", (s) => s.get(this.snapKey())).catch(() => undefined);
    if (!sealed) return null;
    try {
      const x = await openJSON<Snap>(this.dek, sealed, `snap/${this.home}`);
      // a bundle from before scrambled names doesn't know which name each record has: start from Firestore once
      if (this.hk && !x?.h) return null;
      return x?.v === 1 ? x : null;
    } catch { return null; }
  }
  /** Saves the bundle once things settle and the phone has a quiet moment, and at once when the app goes to the background
   *  (half a second's work on a slow phone, 23 Dec 2026). An older bundle loses nothing: what's newer comes from the cloud. */
  private snapSoon(now = false): void {
    if (!this.started) return;
    clearTimeout(this.snapTimer);
    const save = (): void => { void this.saveSnap(); };
    this.snapTimer = window.setTimeout(() => { if (!now && "requestIdleCallback" in window) window.requestIdleCallback(save, { timeout: 5000 }); else save(); }, now ? 0 : config().emulators ? 4000 : 12_000);
  }
  /** What the bundle holds now: what's in memory, less what the cloud refused; "newest seen" stops before anything
   *  still being opened. */
  private bundle(): Snap {
    const x: Snap = { v: 1, colls: {}, cur: {} };
    for (const c of this.colls) {
      const m = new Map(this.data.get(c)!);
      for (const [k, w] of this.refused) if (k.startsWith(`${c}/`)) { const id = k.slice(c.length + 1); if (w.r) m.set(id, w.r); else m.delete(id); }
      x.colls[c] = [...m.values()];
      x.cur[c] = Math.min(this.cur.get(c) ?? 0, ...(this.opening.get(c) ?? []).map((at) => at - 1));
    }
    if (this.hk) {
      const h = new Map(this.hashed), pl = new Map(this.plain);
      for (const [k, w] of this.refused) { if (w.h != null) h.set(k, w.h); else h.delete(k); if (w.p != null) pl.set(k, w.p); else pl.delete(k); }
      x.h = {}; x.p = {};
      for (const [k, at] of h) { const j = k.indexOf("/"), c = k.slice(0, j), id = k.slice(j + 1), n = this.nameCache.get(k); if (n) (x.h[c] ??= []).push([id, n, at]); }
      for (const [k, at] of pl) { const j = k.indexOf("/"); (x.p[k.slice(0, j)] ??= []).push([k.slice(j + 1), at]); }
    }
    return x;
  }
  private async saveSnap(): Promise<void> {
    if (!this.started || !this.unsubs.length) return;
    const x = this.bundle();
    const sealed = await sealJSON(this.dek, x, `snap/${this.home}`).catch(() => null);
    const kept = !!sealed && await snapIO("readwrite", (s) => s.put(sealed, this.snapKey())).then(() => true, () => false);
    // where the lock screen starts asking from next time (your own home and the family space only)
    if (kept && (this.colls === COLLECTIONS || this.colls === FAMILY_COLLECTIONS)) try { localStorage.setItem(`av.cur.${this.home}`, JSON.stringify(x.cur)); } catch { /* private mode */ }
  }
  private readonly onHide = (): void => { if (document.visibilityState === "hidden") this.snapSoon(true); };

  private async start(onProgress?: (msg: string) => void, atOnce = false): Promise<void> {
    const { fs } = this.fb;
    this.openedFrom = this.lastSynced();
    // 1. What this device already has: the locked bundle (12 Dec 2026), else ciphertext in Firestore's cache.
    const cursors = new Map<string, number>();
    const bundle = await this.loadSnap();
    // all collections at once (start-up speed, 10 Dec 2026: one after another took seconds on a phone)
    await Promise.all(this.colls.map(async (c) => {
      const fromSnap = bundle?.colls[c];
      const snap = fromSnap ? null : await fs.getDocsFromCache!(this.col(c)).catch(() => null);
      let max = fromSnap ? bundle!.cur[c] ?? 0 : 0;
      if (fromSnap) {
        const m = this.data.get(c)!; for (const r of fromSnap) m.set(r.id, r);
        for (const [id, n, at] of bundle!.h?.[c] ?? []) { this.nameCache.set(`${c}/${id}`, n); this.back.set(`${c}/${n}`, id); this.hashed.set(`${c}/${id}`, at); }
        for (const [id, at] of bundle!.p?.[c] ?? []) this.plain.set(`${c}/${id}`, at);
      }
      if (snap) {
        const docs: { id: string; data(): Doc }[] = snap.docs;
        max = Math.max(max, await this.applyAll(c, docs));
      }
      // A device away for a long time (re-review 3 Dec 2026): records trashed meanwhile may already be gone from
      // the cloud (the trash is emptied after 90 days), so it starts this collection again from the cloud.
      const synced = this.syncedAt(c);
      if (max && synced && synced < Date.now() - STALE_MS) {
        const all = await fs.getDocsFromServer!(this.col(c)).catch(() => null);
        if (all) {
          this.data.get(c)!.clear();
          max = 0;
          const docs: { id: string; data(): Doc }[] = all.docs;
          max = await this.applyAll(c, docs);
        }
      }
      cursors.set(c, max); this.cur.set(c, max);
      onProgress?.(`Opening… ${this.count()} items`);
    }));
    mark(bundle ? "data-bundle" : "data-records");
    mark("data-cached");
    // 2. Anything newer from the cloud, now and as it happens.
    const first: Promise<void>[] = [], live: Promise<void>[] = [];
    const late = lateBy();
    for (const c of this.colls) {
      let heard: () => void, server = false, busy = 0;   // heard once the cloud answered and all it sent is in memory
      live.push(new Promise((r) => { heard = r; }));
      first.push(new Promise((res) => {
        let done = false;
        // with metadata changes, so that "nothing new" is heard too when the first answer came from this device
        const take = async (snap: Snapped): Promise<void> => {
          busy++;
          const keys: { c: string; id: string }[] = [];
          const all = snap.docChanges(), now = this.opening.get(c) ?? []; this.opening.set(c, now);
          const ats = all.filter((ch) => ch.type !== "removed" && !ch.doc.metadata?.hasPendingWrites).map((ch) => ch.doc.data().at?.toMillis?.() ?? 0).filter((at) => at > 0);
          now.push(...ats);   // a bundle saved before these are opened starts before them next time
          for (const ch of all) {
            if (ch.doc.metadata?.hasPendingWrites) continue; // our own write, already applied in memory
            // "removed" only means it left this query: a record saved here has no server time yet, so it drops out
            // of "newer than" until the cloud stamps it (4 Dec 2026). Trashing is a 'del' record, never a removal.
            if (ch.type === "removed") {
              // a plain name removed while its record has a scrambled one is that record being moved
              if (this.hk && !ch.doc.id.startsWith(HASHED) && this.hashed.has(`${c}/${ch.doc.id}`)) this.plain.delete(`${c}/${ch.doc.id}`);
              continue;
            }
            const at = ch.doc.data().at?.toMillis?.() ?? 0; if (at > (this.cur.get(c) ?? 0)) this.cur.set(c, at);
            if (await this.apply(c, ch.doc.id, ch.doc.data())) keys.push({ c, id: ch.doc.id });
          }
          for (const at of ats) now.splice(now.indexOf(at), 1);
          // (started: a first answer that came after the wait at the start ended is news too)
          if (keys.length && (done || this.started)) this.emit({ keys, local: false });
          if (keys.length) this.snapSoon();
          if (!done) { done = true; res(); }
          if (!snap.metadata?.fromCache) { server = true; this.markSynced(c); }
          if (!--busy && server) heard();
        };
        const fail = (e: unknown): void => { console.warn(`listen ${c}`, (e as { code?: string })?.code ?? e); heard(); if (!done) { done = true; res(); } };
        const k = `${this.home}/${c}`, e = early.get(k); early.delete(k);
        // asked while the lock was on screen, from no later than what's here: what came is taken, and it goes on from there
        if (e && !e.failed && e.since <= (cursors.get(c) ?? 0)) { e.to = (s) => void take(s); e.fail = fail; this.unsubs.push(() => e.off()); for (const s of e.got.splice(0)) void take(s); return; }
        e?.off();
        const listen = (): void => void this.unsubs.push(fs.onSnapshot!(newer(this.fb, this.home, c, cursors.get(c) ?? 0), { includeMetadataChanges: true }, take, fail));
        if (late) setTimeout(listen, late); else listen();
      }));
    }
    // Wait for the first answer, but don't hang forever when offline.
    const enough = new Promise<void>((r) => setTimeout(r, navigator.onLine ? 15000 : 1500));
    void Promise.all(live).then(() => { this.answered = true; this.heardAll(); this.catchUp(); this.emit({ keys: [], local: false }); });
    void enough.then(() => this.catchUp());
    if (!atOnce || !this.count()) { await Promise.race([Promise.all(first), enough]); mark("data-live"); }
    this.started = true;
    document.addEventListener("visibilitychange", this.onHide);
    this.snapSoon();
  }

  /** When this device last heard from the cloud about a collection (kept per home on the device). */
  /** When this device last heard from the cloud (any collection); 0 if never (22 Dec 2026, the signed-out line). */
  lastSynced(): number { return Math.max(0, ...this.colls.map((c) => this.syncedAt(c))); }
  private syncedAt(c: string): number { try { return Number(localStorage.getItem(`av.sync.${this.home}.${c}`)) || 0; } catch { return 0; } }
  private markSynced(c: string): void { try { localStorage.setItem(`av.sync.${this.home}.${c}`, String(Date.now())); } catch { /* private mode */ } }

  close(): void {
    clearTimeout(this.snapTimer);
    if (this.started) void this.saveSnap();   // before the records leave memory (it copies them first)
    this.started = false;
    document.removeEventListener("visibilitychange", this.onHide);
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    for (const m of this.data.values()) m.clear();
  }

  /** Shows another store's records with this one's (null takes it away). */
  attach(o: Overlay | null): void { this.overlay = o; this.emit({ keys: [], local: false }); }
  /** Tells this store's listeners that the attached one changed. */
  overlayChanged(keys: { c: string; id: string }[]): void { this.emit({ keys, local: false }); }
  /** Only this store's own records (not the attached one's). */
  own<T extends Rec = Rec>(c: string): T[] { return [...(this.data.get(c)?.values() ?? [])] as T[]; }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  /** Goes up on every change (for work that's kept until something changes). */
  rev = 0;
  private emit(ch: Changes = { keys: [], local: true }): void {
    this.rev++;
    if (ch.local) this.snapSoon();
    this.listeners.forEach((fn) => fn(ch));
  }

  all<T extends Rec = Rec>(c: string): T[] {
    const mine = [...(this.data.get(c)?.values() ?? [])] as T[];
    if (!this.overlay?.colls.has(c)) return mine;
    // one copy of a record (a restored backup may hold a shared one too: the family's wins)
    const fam = this.overlay.all(c) as T[], ids = new Set(fam.map((x) => x.id));
    return [...mine.filter((x) => !ids.has(x.id)), ...fam];
  }
  get<T extends Rec = Rec>(c: string, id: string): T | undefined {
    return (this.data.get(c)?.get(id) ?? (this.overlay?.colls.has(c) ? this.overlay.get(c, id) : undefined)) as T | undefined;
  }
  /** Writes for the attached store go there; the rest stay here. */
  private routed(ops: WriteOp[]): WriteOp[] {
    const o = this.overlay;
    if (!o) return ops;
    const here = (c: string, id: string): boolean => !!this.data.get(c)?.has(id);
    return ops.flatMap((op) => (o.colls.has(op.c) ? o.route(op, here) : [op]));
  }
  count(c?: string): number {
    if (c) return this.data.get(c)?.size ?? 0;
    let n = 0;
    for (const m of this.data.values()) n += m.size;
    return n;
  }

  private async docFor(c: string, r: Rec, name = r.id): Promise<Record<string, unknown>> {
    const s = await sealJSON(this.dek, r, `${c}/${name}`);
    return { ...s, at: this.fb.fs.serverTimestamp!(), by: this.uid };
  }

  /** Records as they are now, before a change (taken before memory changes). */
  private was(keys: { c: string; id: string }[]): Map<string, Was> {
    return new Map(keys.map(({ c, id }) => { const k = `${c}/${id}`; return [k, { r: this.data.get(c)?.get(id), h: this.hashed.get(k), p: this.plain.get(k) }]; }));
  }
  private track(p: Promise<unknown>, was: Map<string, Was>): void {
    p.then(() => { for (const k of was.keys()) this.refused.delete(k); }, () => { for (const [k, w] of was) if (!this.refused.has(k)) this.refused.set(k, w); this.snapSoon(); });
    if (this.pending++ === 0) this.pendingSince = Date.now();
    p.finally(() => { this.pending--; if (!this.pending) this.pendingSince = 0; this.emit(); }).catch((e) => { console.warn("write failed", e); this.errorFns.forEach((f) => f(e)); });
  }
  private errorFns = new Set<(e: unknown) => void>();
  /** Changes made on this device, with what each record was before (the activity log, 9 Dec 2026). */
  private editFns = new Set<(edits: { c: string; id: string; before?: Rec; after: Rec | null }[]) => void>();
  onEdit(fn: (edits: { c: string; id: string; before?: Rec; after: Rec | null }[]) => void): () => void { this.editFns.add(fn); return () => this.editFns.delete(fn); }
  private noteEdits(ops: WriteOp[]): void {
    if (!this.editFns.size || !ops.length) return;
    const edits = ops.map((op) => ({ c: op.c, id: op.id, before: this.get(op.c, op.id), after: op.r }));
    this.editFns.forEach((f) => { try { f(edits); } catch { /* a listener never stops a save */ } });
  }
  /** A change the cloud refused (rules, App Check, quota): shown to the person, not only logged (review #4). */
  onWriteError(fn: (e: unknown) => void): () => void { this.errorFns.add(fn); return () => this.errorFns.delete(fn); }

  async put(c: string, r: Rec): Promise<void> {
    if (!this.data.has(c)) throw new Error(`Unknown collection ${c}`);
    if (!this.overlay?.colls.has(c)) this.noteEdits([{ c, id: r.id, r }]);
    if (this.overlay?.colls.has(c)) { this.writeMany([{ c, id: r.id, r }]); return; }
    if (this.hk) { const was = this.was([{ c, id: r.id }]); this.data.get(c)!.set(r.id, structuredClone(r)); this.emit({ keys: [{ c, id: r.id }], local: true }); this.track(this.sendHashed([{ c, id: r.id, r }]), was); return; }
    const { fs, db } = this.fb;
    const d = await this.docFor(c, r), was = this.was([{ c, id: r.id }]);
    this.data.get(c)!.set(r.id, structuredClone(r));
    this.emit({ keys: [{ c, id: r.id }], local: true });
    this.track(fs.setDoc!(fs.doc!(db, "homes", this.home, c, r.id), d), was);
  }

  /** Moves a record to the trash (emptied after 90 days by the daily job). */
  async remove(c: string, id: string): Promise<void> {
    if (this.overlay?.colls.has(c)) { this.writeMany([{ c, id, r: null }]); return; }
    this.noteEdits([{ c, id, r: null }]);
    const { fs, db } = this.fb;
    const was = this.was([{ c, id }]);
    this.data.get(c)!.delete(id);
    this.emit({ keys: [{ c, id }], local: true });
    if (this.hk) { this.track(this.sendHashed([{ c, id, r: null }]), was); return; }
    this.track(fs.updateDoc!(fs.doc!(db, "homes", this.home, c, id), { del: true, at: fs.serverTimestamp!(), by: this.uid }), was);
  }

  /** Writes many records in batches; memory is updated batch by batch as each is sealed. */
  private async commit(ops: WriteOp[], onProgress?: (done: number, total: number) => void): Promise<void> {
    const { fs, db } = this.fb;
    onProgress?.(0, ops.length);
    const inFlight: Promise<unknown>[] = [];
    for (let i = 0; i < ops.length; i += 400) {
      const slice = ops.slice(i, i + 400);
      // in memory first (what the app shows at once), then sealed and sent
      for (const op of slice) {
        if (op.r) this.data.get(op.c)!.set(op.id, structuredClone(op.r));
        else this.data.get(op.c)!.delete(op.id);
      }
      this.emit({ keys: slice.map(({ c, id }) => ({ c, id })), local: true });
      if (this.hk) {
        const p = this.sendHashed(slice);
        if (onProgress) { await p; onProgress(Math.min(ops.length, i + 400), ops.length); } else inFlight.push(p);
        continue;
      }
      const b = fs.writeBatch!(db);
      for (const op of slice) {
        const ref = fs.doc!(db, "homes", this.home, op.c, op.id);
        if (op.r) b.set(ref, await this.docFor(op.c, op.r));
        else b.update(ref, { del: true, at: fs.serverTimestamp!(), by: this.uid });
      }
      // With progress (imports) wait for each batch; otherwise queue them all (works offline too).
      if (onProgress) { await b.commit(); onProgress(Math.min(ops.length, i + 400), ops.length); }
      else inFlight.push(b.commit());
    }
    await Promise.all(inFlight);
  }

  /** Sends changes under scrambled names; a record still under its plain name moves at the same time. At most 200
   *  records a batch (each may be two writes). */
  private async sendHashed(ops: WriteOp[]): Promise<void> {
    const { fs, db } = this.fb, all: Promise<unknown>[] = [];
    for (let i = 0; i < ops.length; i += 200) {
      const b = fs.writeBatch!(db);
      for (const op of ops.slice(i, i + 200)) {
        const k = `${op.c}/${op.id}`, n = await this.nameOf(op.c, op.id), ref = fs.doc!(db, "homes", this.home, op.c, n), old = this.plain.has(k);
        if (op.r) {
          b.set(ref, await this.docFor(op.c, op.r, n));
          if (old) b.delete(fs.doc!(db, "homes", this.home, op.c, op.id));
          this.back.set(`${op.c}/${n}`, op.id); this.hashed.set(k, Date.now()); this.plain.delete(k);
        } else {
          if (this.hashed.has(k)) b.update(ref, { del: true, at: fs.serverTimestamp!(), by: this.uid });
          if (old) b.delete(fs.doc!(db, "homes", this.home, op.c, op.id));
          this.plain.delete(k);
        }
      }
      all.push(b.commit());
    }
    await Promise.all(all);
  }

  /** Saves a set of changes in the background (batched); returns once they are on this device. */
  /** Writes here only, never through the attached store (moving records between the two). */
  writeOwn(ops: WriteOp[]): void {
    for (const op of ops) if (!this.data.has(op.c)) throw new Error(`Unknown collection ${op.c}`);
    const keep = ops.filter((op) => op.r || this.data.get(op.c)!.has(op.id));
    this.noteEdits(keep);
    if (keep.length) { const was = this.was(keep); this.track(this.commit(keep), was); }
  }
  /** Seals with this store's key (for big files kept in pieces beside the records). */
  sealWith = (plain: Uint8Array<ArrayBuffer>, aad: string) => seal(this.dek, plain, aad);
  openWith = (s: Sealed, aad: string) => open(this.dek, s, aad);
  sealRawWith = (plain: Uint8Array<ArrayBuffer>, aad: string) => sealRaw(this.dek, plain, aad);
  openRawWith = (iv: string, ct: Uint8Array<ArrayBuffer>, aad: string) => openRaw(this.dek, iv, ct, aad);
  /** A piece as raw bytes (Firestore Bytes): a third smaller than text, up to ~1 MB (11 Dec 2026). */
  async putBytes(c: string, id: string, iv: string, ct: Uint8Array): Promise<void> {
    const { fs, db } = this.fb, B = fs.Bytes as unknown as { fromUint8Array(u: Uint8Array): unknown };
    await fs.setDoc!(fs.doc!(db, "homes", this.home, c, id), { iv, ct: B.fromUint8Array(ct), at: fs.serverTimestamp!(), by: this.uid });
  }
  async getBytes(c: string, id: string): Promise<{ iv: string; ct: Uint8Array<ArrayBuffer> } | null> {
    const { fs, db } = this.fb, d = await fs.getDoc!(fs.doc!(db, "homes", this.home, c, id));
    if (!d.exists()) return null;
    const x = d.data() as { iv: string; ct: { toUint8Array(): Uint8Array<ArrayBuffer> } | string };
    return typeof x.ct === "string" ? null : { iv: x.iv, ct: x.ct.toUint8Array() };
  }
  /** Is the record still in the cloud, not deleted? Asked straight there: works after close() too (24 Dec 2026). */
  async stillThere(c: string, id: string): Promise<boolean> {
    const { fs, db } = this.fb, at = async (n: string): Promise<boolean> => { const d = await fs.getDoc!(fs.doc!(db, "homes", this.home, c, n)); return d.exists() && !(d.data() as { del?: boolean }).del; };
    return (!!this.hk && await at(await this.nameOf(c, id))) || at(id);
  }
  /** Sends records after close(), keeping nothing of them in memory: a send that was under way finishes. */
  async writeClosed(ops: { c: string; id: string; r: Rec }[]): Promise<void> {
    if (this.hk) return this.sendHashed(ops);
    const { fs, db } = this.fb, b = fs.writeBatch!(db);
    for (const op of ops) b.set(fs.doc!(db, "homes", this.home, op.c, op.id), await this.docFor(op.c, op.r));
    await b.commit();
  }
  /** Raw pieces in a collection the store doesn't keep in memory (famBlobs: files in the family space). */
  async putPiece(c: string, id: string, s: Sealed): Promise<void> { const { fs, db } = this.fb; await fs.setDoc!(fs.doc!(db, "homes", this.home, c, id), { ...s, at: fs.serverTimestamp!(), by: this.uid }); }
  async getPiece(c: string, id: string): Promise<Sealed | null> { const { fs, db } = this.fb; const d = await fs.getDoc!(fs.doc!(db, "homes", this.home, c, id)); return d.exists() ? (d.data() as Sealed) : null; }
  /** A piece every phone has copied: emptied, then removed (re-review 3 Dec 2026: it used to stay, full size). */
  async dropPiece(c: string, id: string): Promise<void> {
    const { fs, db } = this.fb, ref = fs.doc!(db, "homes", this.home, c, id);
    await fs.setDoc!(ref, { iv: "AAAAAAAAAAAAAAAA", ct: "-", del: true, at: fs.serverTimestamp!(), by: this.uid }).then(() => fs.deleteDoc!(ref)).catch(() => {});
  }

  /** Writes here and waits until the cloud has it (when something else must come after it). */
  async writeNow(ops: WriteOp[]): Promise<void> { await this.commit(ops.filter((op) => op.r || this.data.get(op.c)!.has(op.id))); }

  writeMany(ops0: WriteOp[]): void {
    for (const op of ops0) if (!this.data.has(op.c)) throw new Error(`Unknown collection ${op.c}`);
    this.noteEdits(ops0.filter((op) => op.r || this.get(op.c, op.id)));
    // a trashed record that is only in the attached store has nothing to trash here
    const ops = this.routed(ops0).filter((op) => op.r || this.data.get(op.c)!.has(op.id));
    if (ops.length) { const was = this.was(ops); this.track(this.commit(ops), was); }
  }

  /**
   * Makes the cloud match `incoming` exactly in `scope` (the money collections and meta): writes new and
   * changed records, trashes the rest. Household records and files are never touched by an import.
   * Unchanged records cost nothing, so re-importing is cheap.
   */
  async replaceAll(incoming: Record<string, Rec[]>, onProgress?: (done: number, total: number) => void, scope: readonly string[] = IMPORT_SCOPE): Promise<{ written: number; removed: number }> {
    await this.whenCaughtUp;   // compared with what the cloud has now
    const { fs, db } = this.fb;
    const ops: { c: string; id: string; r: Rec | null }[] = [];
    for (const c of scope) {
      const next = new Map((incoming[c] ?? []).map((r) => [r.id, r]));
      const cur = this.data.get(c)!;
      for (const [id, r] of next) {
        const old = cur.get(id);
        if (!old || stableJSON(old) !== stableJSON(r)) ops.push({ c, id, r });
      }
      // meta holds more than the import's own record (what was agreed, Claude on or off: 16 Dec 2026): only the
      // records the import brings are replaced there
      if (c !== META) for (const id of cur.keys()) if (!next.has(id)) ops.push({ c, id, r: null });
    }
    this.noteEdits(ops);
    await this.commit(ops, onProgress);
    return { written: ops.filter((o) => o.r).length, removed: ops.filter((o) => !o.r).length };
  }
}

/** JSON with sorted keys, so two equal records always compare equal. */
export function stableJSON(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJSON).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableJSON((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}
