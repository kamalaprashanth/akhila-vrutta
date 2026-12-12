/**
 * Records: every item is its own encrypted Firestore document.
 *   homes/{home}/{collection}/{id} = { iv, ct, z?, at, by, del? }
 * The plaintext lives only in memory while the app is unlocked.
 * Sync is incremental: on open, decrypt what this device has cached, then listen for
 * anything newer than the latest change it has seen ("at" is the server time of each write).
 */
import { mark } from "./startup.ts";
import { open, openJSON, openRaw, seal, sealJSON, sealRaw, type Sealed } from "./crypto.ts";
import { initFirebase, type Fb } from "./firebase.ts";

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
export const RECORD_COLLECTIONS = ["rcNames", "rcHeads", "rcFields", "rcVals", "rcItems", "rcLog", "rcEvents", "rcDocs", "rcList", "rcPlaces"] as const;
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

/** A device that hasn't synced a collection for this long fetches it whole (the trash is emptied at 90 days). */
const STALE_MS = 60 * 86400000;

/* ---------- faster start-up (approved, 12 Dec 2026) ----------
   Opening used to unlock every record on the phone one by one (8,000+ for Money: seconds on a phone). Now the
   phone also keeps one locked bundle of what it has (sealed with the same key, never readable without it) and
   unlocks that at start, then takes only what's newer from Firestore. Forgetting the device removes it. */
const SNAP_DB = "akhila-vrutta-snap";
interface Snap { v: 1; colls: Record<string, Rec[]>; cur: Record<string, number> }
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
  return new Promise((res) => { try { const q = indexedDB.deleteDatabase(SNAP_DB); q.onsuccess = q.onerror = q.onblocked = () => res(); } catch { res(); } });
}

export class Store {
  private data = new Map<string, Map<string, Rec>>();
  private listeners = new Set<Listener>();
  private unsubs: (() => void)[] = [];
  /** How many writes are waiting for the server. */
  pending = 0;

  private fb: Fb;
  private dek: CryptoKey;
  private colls: readonly string[];
  private overlay: Overlay | null = null;
  /** the newest server time seen per collection (where "newer" starts next time) */
  private cur = new Map<string, number>();
  private snapTimer = 0;
  private started = false;
  readonly home: string;
  readonly uid: string;

  private constructor(fb: Fb, home: string, uid: string, dek: CryptoKey, colls: readonly string[]) {
    this.fb = fb;
    this.home = home;
    this.uid = uid;
    this.dek = dek;
    this.colls = colls;
    for (const c of colls) this.data.set(c, new Map());
  }

  static async open(home: string, uid: string, dek: CryptoKey, onProgress?: (msg: string) => void, colls: readonly string[] = COLLECTIONS): Promise<Store> {
    const fb = await initFirebase();
    if (!fb) throw new Error("Firebase isn't configured for this build.");
    const s = new Store(fb, home, uid, dek, colls);
    await s.start(onProgress);
    return s;
  }

  private col(c: string) {
    return this.fb.fs.collection!(this.fb.db, "homes", this.home, c);
  }

  /** Applies one document; returns true when it changed what the app sees. */
  private async apply(c: string, id: string, d: Doc | null): Promise<boolean> {
    const m = this.data.get(c)!;
    if (!d || d.del) return m.delete(id);
    try {
      m.set(id, await openJSON<Rec>(this.dek, d, `${c}/${id}`));
      return true;
    } catch {
      console.warn(`Couldn't decrypt ${c}/${id}`);
      return false;
    }
  }

  private snapKey(): string { return `${this.home}|${this.uid}`; }
  private async loadSnap(): Promise<Snap | null> {
    const sealed = await snapIO<Sealed | undefined>("readonly", (s) => s.get(this.snapKey())).catch(() => undefined);
    if (!sealed) return null;
    try { const x = await openJSON<Snap>(this.dek, sealed, `snap/${this.home}`); return x?.v === 1 ? x : null; } catch { return null; }
  }
  /** Saves the bundle a few seconds after things settle (and at once when the app goes to the background). */
  private snapSoon(now = false): void {
    if (!this.started) return;
    clearTimeout(this.snapTimer);
    this.snapTimer = window.setTimeout(() => { void this.saveSnap(); }, now ? 0 : 4000);
  }
  private async saveSnap(): Promise<void> {
    if (!this.started || !this.unsubs.length) return;
    const x: Snap = { v: 1, colls: {}, cur: {} };
    for (const c of this.colls) { x.colls[c] = [...(this.data.get(c)?.values() ?? [])]; x.cur[c] = this.cur.get(c) ?? 0; }
    const sealed = await sealJSON(this.dek, x, `snap/${this.home}`).catch(() => null);
    if (sealed) await snapIO("readwrite", (s) => s.put(sealed, this.snapKey())).catch(() => {});
  }
  private readonly onHide = (): void => { if (document.visibilityState === "hidden") this.snapSoon(true); };

  private async start(onProgress?: (msg: string) => void): Promise<void> {
    const { fs } = this.fb;
    // 1. What this device already has: the locked bundle (12 Dec 2026), else ciphertext in Firestore's cache.
    const cursors = new Map<string, number>();
    const bundle = await this.loadSnap();
    // all collections at once (start-up speed, 10 Dec 2026: one after another took seconds on a phone)
    await Promise.all(this.colls.map(async (c) => {
      const fromSnap = bundle?.colls[c];
      const snap = fromSnap ? null : await fs.getDocsFromCache!(this.col(c)).catch(() => null);
      let max = fromSnap ? bundle!.cur[c] ?? 0 : 0;
      if (fromSnap) { const m = this.data.get(c)!; for (const r of fromSnap) m.set(r.id, r); }
      if (snap) {
        const docs: { id: string; data(): Doc }[] = snap.docs;
        await Promise.all(docs.map((d) => { const x = d.data(); max = Math.max(max, x.at?.toMillis() ?? 0); return this.apply(c, d.id, x); }));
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
          await Promise.all(docs.map((d) => { const x = d.data(); max = Math.max(max, x.at?.toMillis() ?? 0); return this.apply(c, d.id, x); }));
        }
      }
      cursors.set(c, max); this.cur.set(c, max);
      onProgress?.(`Opening… ${this.count()} items`);
    }));
    mark(bundle ? "data-bundle" : "data-records");
    mark("data-cached");
    // 2. Anything newer from the cloud, now and as it happens.
    const first: Promise<void>[] = [];
    for (const c of this.colls) {
      const since = (fs.Timestamp as unknown as { fromMillis(ms: number): unknown }).fromMillis(cursors.get(c) ?? 0);
      const q = fs.query!(this.col(c), fs.where!("at", ">", since));
      first.push(new Promise((res) => {
        let done = false;
        this.unsubs.push(fs.onSnapshot!(q, async (snap: { metadata?: { fromCache: boolean }; docChanges(): { type: string; doc: { id: string; data(): Doc; metadata?: { hasPendingWrites: boolean } } }[] }) => {
          const keys: { c: string; id: string }[] = [];
          for (const ch of snap.docChanges()) {
            if (ch.doc.metadata?.hasPendingWrites) continue; // our own write, already applied in memory
            // "removed" only means it left this query: a record saved here has no server time yet, so it drops out
            // of "newer than" until the cloud stamps it (4 Dec 2026). Trashing is a 'del' record, never a removal.
            if (ch.type === "removed") continue;
            const at = ch.doc.data().at?.toMillis?.() ?? 0; if (at > (this.cur.get(c) ?? 0)) this.cur.set(c, at);
            if (await this.apply(c, ch.doc.id, ch.doc.data())) keys.push({ c, id: ch.doc.id });
          }
          if (keys.length && done) this.emit({ keys, local: false });
          if (keys.length) this.snapSoon();
          if (!done) { done = true; res(); }
          if (!snap.metadata?.fromCache) this.markSynced(c);
        }, (e: unknown) => { console.warn(`listen ${c}`, (e as { code?: string })?.code ?? e); if (!done) { done = true; res(); } }));
      }));
    }
    // Wait for the first answer, but don't hang forever when offline.
    await Promise.race([Promise.all(first), new Promise((r) => setTimeout(r, navigator.onLine ? 15000 : 1500))]);
    mark("data-live");
    this.started = true;
    document.addEventListener("visibilitychange", this.onHide);
    this.snapSoon();
  }

  /** When this device last heard from the cloud about a collection (kept per home on the device). */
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

  private async docFor(c: string, r: Rec): Promise<Record<string, unknown>> {
    const s = await sealJSON(this.dek, r, `${c}/${r.id}`);
    return { ...s, at: this.fb.fs.serverTimestamp!(), by: this.uid };
  }

  private track(p: Promise<unknown>): void {
    this.pending++;
    p.finally(() => { this.pending--; this.emit(); }).catch((e) => { console.warn("write failed", e); this.errorFns.forEach((f) => f(e)); });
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
    const { fs, db } = this.fb;
    const d = await this.docFor(c, r);
    this.data.get(c)!.set(r.id, structuredClone(r));
    this.emit({ keys: [{ c, id: r.id }], local: true });
    this.track(fs.setDoc!(fs.doc!(db, "homes", this.home, c, r.id), d));
  }

  /** Moves a record to the trash (emptied after 90 days by the daily job). */
  async remove(c: string, id: string): Promise<void> {
    if (this.overlay?.colls.has(c)) { this.writeMany([{ c, id, r: null }]); return; }
    this.noteEdits([{ c, id, r: null }]);
    const { fs, db } = this.fb;
    this.data.get(c)!.delete(id);
    this.emit({ keys: [{ c, id }], local: true });
    this.track(fs.updateDoc!(fs.doc!(db, "homes", this.home, c, id), { del: true, at: fs.serverTimestamp!(), by: this.uid }));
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

  /** Saves a set of changes in the background (batched); returns once they are on this device. */
  /** Writes here only, never through the attached store (moving records between the two). */
  writeOwn(ops: WriteOp[]): void {
    for (const op of ops) if (!this.data.has(op.c)) throw new Error(`Unknown collection ${op.c}`);
    const keep = ops.filter((op) => op.r || this.data.get(op.c)!.has(op.id));
    this.noteEdits(keep);
    if (keep.length) this.track(this.commit(keep));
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
    if (ops.length) this.track(this.commit(ops));
  }

  /**
   * Makes the cloud match `incoming` exactly in `scope` (the money collections and meta): writes new and
   * changed records, trashes the rest. Household records and files are never touched by an import.
   * Unchanged records cost nothing, so re-importing is cheap.
   */
  async replaceAll(incoming: Record<string, Rec[]>, onProgress?: (done: number, total: number) => void, scope: readonly string[] = IMPORT_SCOPE): Promise<{ written: number; removed: number }> {
    const { fs, db } = this.fb;
    const ops: { c: string; id: string; r: Rec | null }[] = [];
    for (const c of scope) {
      const next = new Map((incoming[c] ?? []).map((r) => [r.id, r]));
      const cur = this.data.get(c)!;
      for (const [id, r] of next) {
        const old = cur.get(id);
        if (!old || stableJSON(old) !== stableJSON(r)) ops.push({ c, id, r });
      }
      for (const id of cur.keys()) if (!next.has(id)) ops.push({ c, id, r: null });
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
