/**
 * Photos and videos in the private space, fast (approved mockup, 11 Dec 2026):
 *   - sealed in pieces of 900 KB, each on its own (its own iv, listed in the item), stored as raw bytes, so a piece
 *     opens without the rest: a video plays while the rest is still coming;
 *   - fetched and sent 6 pieces at a time;
 *   - kept on this phone once fetched, still sealed (IndexedDB, this app's own storage; Android's Files and other
 *     apps can't see it), up to 2 GB, the least recently opened going first;
 *   - played through a small service worker (/pvsw.js) that asks this page for the bytes a video needs.
 * Items made before this (one sealed blob in text pieces) still open the old way.
 */
import type { Store } from "./store.ts";
import { linkDrive, type ByteSrc } from "./files.ts";
import { config } from "./firebase.ts";

export const CHUNK = 900 * 1024;              // plain bytes in a piece (sealed: +16)
export const CACHE_MAX = 2 * 1024 ** 3;       // the owner's choice, 11 Dec 2026
const PARALLEL = 6;
/** Over this, it never goes through Firebase or memory whole, and copies are made on Wi-Fi only (1 GB videos, the owner's choice, 30 Dec 2026). */
export const BIG = 100 * 1048576;
export const isBig = (size: number): boolean => size > (config().emulators ? (window as unknown as { AV_BIG?: number }).AV_BIG ?? BIG : BIG);

export interface ChunkItem { id: string; size: number; fam: number; ivs?: string[]; v?: 2; src?: string; mime?: string }
export const isV2 = (r: { v?: number; ivs?: string[] }): boolean => r.v === 2 && Array.isArray(r.ivs);
/** How many pieces it has: its ivs (fam counts what's still in the relay, 0 once everyone has a copy). */
export const count = (r: ChunkItem): number => r.ivs?.length || r.fam;
export const pieces = (size: number): number => Math.max(1, Math.ceil(size / CHUNK));
export const ctLen = (size: number, i: number): number => Math.min(CHUNK, size - i * CHUNK) + 16;
export const chunkAad = (base: string, i: number): string => `${base}#${String(i)}`;

/** Runs fn over 0..n-1, `par` at a time, in order of starting. */
export async function pool(n: number, fn: (i: number) => Promise<void>, par = PARALLEL): Promise<void> {
  let next = 0, err: unknown = null;
  const worker = async (): Promise<void> => { while (next < n && !err) { const i = next++; try { await fn(i); } catch (e) { err = e; } } };
  await Promise.all(Array.from({ length: Math.min(par, n) }, worker));
  if (err) throw err;
}

/* ---------- this phone's copy: sealed pieces in IndexedDB ---------- */
type Meta = { id: string; n: number; have: number; bytes: number; used: number; sent?: 1; ivs?: string[]; src?: string; shared?: 1; fam?: number; at?: string; /** a big one's own Drive copy, made but not noted yet */ mine?: string };
let dbp: Promise<IDBDatabase> | null = null;
const openDb = (): Promise<IDBDatabase> => (dbp ??= new Promise((res, rej) => {
  const r = indexedDB.open("akhila-vrutta-media", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("piece"); r.result.createObjectStore("meta", { keyPath: "id" }); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
}));
function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => IDBRequest | void): Promise<T> {
  return openDb().then((d) => new Promise<T>((res, rej) => {
    const t = d.transaction(stores, mode), rq = fn(t);
    t.oncomplete = () => res((rq ? rq.result : undefined) as T); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
}
const key = (id: string, i: number): string => `${id}:${String(i)}`;
export const cache = {
  async get(id: string, i: number): Promise<Uint8Array<ArrayBuffer> | undefined> {
    try { const v = await tx<ArrayBuffer | undefined>(["piece"], "readonly", (t) => t.objectStore("piece").get(key(id, i))); return v ? new Uint8Array(v) : undefined; } catch { return undefined; }
  },
  async put(id: string, n: number, i: number, ct: Uint8Array): Promise<void> {
    try {
      await tx(["piece", "meta"], "readwrite", (t) => {
        const ps = t.objectStore("piece"), ms = t.objectStore("meta"), g = ms.get(id);
        g.onsuccess = () => {
          const m: Meta = (g.result as Meta | undefined) ?? { id, n, have: 0, bytes: 0, used: Date.now() };
          const k = key(id, i), c = ps.getKey(k);
          c.onsuccess = () => { if (c.result === undefined) { m.have++; m.bytes += ct.byteLength; } m.used = Date.now(); ps.put(ct.slice().buffer, k); ms.put(m); };
        };
      });
      void trim();
    } catch { /* full or private: it just isn't kept */ }
  },
  async meta(id: string): Promise<Meta | undefined> { try { return await tx<Meta | undefined>(["meta"], "readonly", (t) => t.objectStore("meta").get(id)); } catch { return undefined; } },
  async mark(id: string, patch: Partial<Meta>): Promise<void> {
    try { await tx(["meta"], "readwrite", (t) => { const ms = t.objectStore("meta"), g = ms.get(id); g.onsuccess = () => { if (g.result) ms.put({ ...(g.result as Meta), ...patch }); }; }); } catch { /* */ }
  },
  async has(id: string): Promise<boolean> { const m = await cache.meta(id); return !!m && m.have >= m.n; },
  async drop(id: string): Promise<void> {
    try { await tx(["piece", "meta"], "readwrite", (t) => { t.objectStore("piece").delete(IDBKeyRange.bound(`${id}:`, `${id}:￿`)); t.objectStore("meta").delete(id); }); } catch { /* */ }
  },
  async all(): Promise<Meta[]> { try { return await tx<Meta[]>(["meta"], "readonly", (t) => t.objectStore("meta").getAll()); } catch { return []; } },
};
let trimming = false;
/** Keeps this phone's copies under 2 GB: the least recently opened go first (they can be fetched again). */
async function trim(): Promise<void> {
  if (trimming) return; trimming = true;
  try {
    const all = (await cache.all()).sort((a, b) => a.used - b.used);
    let total = all.reduce((s, m) => s + m.bytes, 0);
    for (const m of all) { if (total <= CACHE_MAX) break; if ((m.sent === undefined && m.have < m.n) || (m.ivs && !m.sent)) continue; await cache.drop(m.id); total -= m.bytes; }
  } finally { trimming = false; }
}

/* ---------- fetching and sending pieces ---------- */
/** Where piece i starts in a Drive copy (the pieces back to back; every piece but the last is full). */
export const pieceAt = (i: number): number => i * (CHUNK + 16);
/** One sealed piece: this phone's copy, else the relay (only when Firebase had to carry it), else the sender's
    Drive file by its link (12 Dec 2026); kept here afterwards unless `keep` is false. */
export async function sealedPiece(st: Store, r: ChunkItem, i: number, keep = true): Promise<Uint8Array<ArrayBuffer>> {
  const c = await cache.get(r.id, i);
  if (c) return c;
  let ct: Uint8Array<ArrayBuffer> | undefined;
  if (r.fam) ct = (await st.getBytes("famBlobs", `${r.id}-${String(i)}`))?.ct;
  if (!ct && r.src) ct = await linkDrive.get(r.src, pieceAt(i), pieceAt(i) + ctLen(r.size, i) - 1);
  if (!ct) throw new Error("A piece of this is missing.");
  if (keep) await cache.put(r.id, count(r), i, ct);
  return ct;
}
/** Every sealed piece, 6 at a time, back to back (for a Drive copy). */
export async function allSealed(st: Store, r: ChunkItem, keep = true, onPiece?: (done: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const n = count(r), parts: Uint8Array[] = new Array(n);
  let done = 0;
  await pool(n, async (i) => { parts[i] = await sealedPiece(st, r, i, keep); onPiece?.(++done); });
  const out = new Uint8Array(parts.reduce((s, p) => s + p.byteLength, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}
/** The sealed pieces back to back, read a part at a time: what a big one's upload reads. */
export function sealedSrc(st: Store, r: ChunkItem, keep = true): ByteSrc {
  const S = CHUNK + 16, n = count(r); let last: { i: number; b: Uint8Array<ArrayBuffer> } | null = null;
  return { byteLength: r.size + 16 * n, async read(from, to) {
    const out = new Uint8Array(to - from);
    for (let i = Math.floor(from / S); i < n && i * S < to; i++) {
      const b: Uint8Array<ArrayBuffer> = last?.i === i ? last.b : await sealedPiece(st, r, i, keep); last = { i, b };
      const a = Math.max(from, i * S), z = Math.min(to, i * S + b.byteLength); out.set(b.subarray(a - i * S, z - i * S), a - from);
    }
    return out;
  } };
}
/** Every piece onto this phone, nothing held in memory. */
export const keepAll = (st: Store, r: ChunkItem): Promise<void> => pool(count(r), async (i) => { await sealedPiece(st, r, i, true); });
/** The whole thing, opened, 6 pieces at a time. A Blob of the pieces: the browser puts a big one on disk. */
export async function openAll(st: Store, r: ChunkItem, base: string, keep = true, onPiece?: (done: number) => void): Promise<Blob> {
  const parts: Blob[] = new Array(count(r));
  let done = 0;
  await pool(count(r), async (i) => { parts[i] = new Blob([await st.openRawWith(r.ivs![i]!, await sealedPiece(st, r, i, keep), chunkAad(base, i))]); onPiece?.(++done); });
  return new Blob(parts, { type: r.mime ?? "" });
}
/** Splits a Drive copy (the pieces back to back) and keeps them here. */
export async function keepFromCopy(r: ChunkItem, all: Uint8Array): Promise<void> {
  let o = 0;
  for (let i = 0; i < count(r); i++) { const n = ctLen(r.size, i); await cache.put(r.id, count(r), i, all.subarray(o, o + n)); o += n; }
}

/* ---------- playing while it downloads ---------- */
type Source = { size: number; mime: string; piece: (i: number) => Promise<Uint8Array<ArrayBuffer>> };
const sources = new Map<string, Source>();
const opened = new Map<string, Map<number, Promise<Uint8Array<ArrayBuffer>>>>();   // a few opened pieces per video
let swReady: Promise<boolean> | null = null;

/** Starts the little service worker once (phone app and website alike); false where there isn't one. */
export function streamReady(): Promise<boolean> {
  return (swReady ??= (async () => {
    if (!("serviceWorker" in navigator)) return false;
    try {
      navigator.serviceWorker.addEventListener("message", (e: MessageEvent) => void answer(e));
      await navigator.serviceWorker.register("/pvsw.js", { scope: "/" });
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
      if (!reg) return false;
      if (!navigator.serviceWorker.controller) await new Promise<void>((r) => { navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }); setTimeout(r, 3000); });
      return !!navigator.serviceWorker.controller;
    } catch { return false; }
  })());
}
/** A link a <video> plays from; the pieces are fetched as it asks for them. */
export function streamUrl(id: string, src: Source): string {
  const token = `${id}-${Math.random().toString(36).slice(2, 10)}`;
  sources.set(token, src); opened.set(token, new Map());
  return `/pvstream/${token}`;
}
export function endStream(url: string): void { const t = url.split("/").pop() ?? ""; sources.delete(t); opened.delete(t); }

async function answer(e: MessageEvent): Promise<void> {
  const d = e.data as { t?: string; token?: string; start?: number; end?: number } | null;
  const port = e.ports[0];
  if (!d || d.t !== "pvrange" || !port) return;
  const src = sources.get(d.token ?? ""), got = opened.get(d.token ?? "");
  if (!src || !got) { port.postMessage({ ok: false }); return; }
  try {
    const start = Math.max(0, Math.min(d.start ?? 0, src.size - 1));
    // at most 2 pieces per answer: the player asks again for the rest
    const last = Math.min(src.size - 1, d.end ?? src.size - 1, (Math.floor(start / CHUNK) + 2) * CHUNK - 1);
    const a = Math.floor(start / CHUNK), b = Math.floor(last / CHUNK);
    const get = (i: number): Promise<Uint8Array<ArrayBuffer>> => {
      let p = got.get(i);
      if (!p) { p = src.piece(i); got.set(i, p); if (got.size > 12) got.delete(got.keys().next().value!); }
      return p;
    };
    for (let i = b + 1; i <= Math.min(b + 3, Math.floor((src.size - 1) / CHUNK)); i++) void get(i).catch(() => {});   // read ahead
    const parts = await Promise.all(Array.from({ length: b - a + 1 }, (_, k) => get(a + k)));
    const out = new Uint8Array(last - start + 1);
    let o = 0;
    for (let k = 0; k < parts.length; k++) {
      const p = parts[k]!, from = k === 0 ? start - a * CHUNK : 0, to = Math.min(p.byteLength, last - (a + k) * CHUNK + 1);
      out.set(p.subarray(from, to), o); o += to - from;
    }
    port.postMessage({ ok: true, start, end: last, size: src.size, mime: src.mime, body: out.buffer }, [out.buffer]);
  } catch (err) { port.postMessage({ ok: false, msg: err instanceof Error ? err.message : String(err) }); }
}
