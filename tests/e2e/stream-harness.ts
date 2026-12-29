// For streamflow.mjs: seals a video in pieces into a fake cloud, then plays it through the service worker.
import { CHUNK, chunkAad, pieces, pool, streamReady, streamUrl, openAll, cache, keepAll, sealedSrc } from "../../app/core/pvmedia.ts";
import { sendSteps } from "../../app/core/files.ts";
import { sealRaw, openRaw } from "../../app/core/crypto.ts";

const W = window as unknown as Record<string, unknown>;
const cloud = new Map<string, { iv: string; ct: Uint8Array<ArrayBuffer> }>();
let fetched = 0, delay = 0, lastAt = 0;
W.run = async (url: string, slowMs: number) => {
  delay = slowMs;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const st = {
    sealRawWith: (p: Uint8Array<ArrayBuffer>, a: string) => sealRaw(key, p, a),
    openRawWith: (iv: string, ct: Uint8Array<ArrayBuffer>, a: string) => openRaw(key, iv, ct, a),
    putBytes: async (_c: string, id: string, iv: string, ct: Uint8Array<ArrayBuffer>) => { cloud.set(id, { iv, ct: ct.slice() }); },
    getBytes: async (_c: string, id: string) => { fetched++; await new Promise((r) => setTimeout(r, delay)); lastAt = performance.now(); return cloud.get(id) ?? null; },
  } as never as import("../../app/core/store.ts").Store;
  const f = new Blob([await (await fetch(url)).arrayBuffer()], { type: "video/mp4" });
  const id = `v${Math.random().toString(36).slice(2, 8)}`, n = pieces(f.size), ivs: string[] = new Array(n);
  await pool(n, async (i) => {
    const plain = new Uint8Array(await f.slice(i * CHUNK, Math.min(f.size, (i + 1) * CHUNK)).arrayBuffer());
    const s = await (st as unknown as { sealRawWith: typeof sealRaw extends (k: CryptoKey, ...a: infer A) => infer R ? (...a: A) => R : never }).sealRawWith(plain, chunkAad(`pv/${id}`, i));
    ivs[i] = s.iv; await (st as never as { putBytes: (c: string, id: string, iv: string, ct: Uint8Array) => Promise<void> }).putBytes("famBlobs", `${id}-${i}`, s.iv, s.ct);
  });
  const r = { id, size: f.size, fam: n, ivs, v: 2 as const };
  // whole, opened: the same bytes as the original
  const whole = new Uint8Array(await (await openAll(st, { ...r, id: `${id}` }, `pv/${id}`, false)).arrayBuffer());
  const orig = new Uint8Array(await f.arrayBuffer());
  const same = whole.length === orig.length && whole.every((b, i) => b === orig[i]);
  fetched = 0;
  const ok = await streamReady();
  const u = streamUrl(id, { size: f.size, mime: "video/mp4", piece: async (i) => st.openRawWith(ivs[i]!, (await st.getBytes("famBlobs", `${id}-${i}`))!.ct, chunkAad(`pv/${id}`, i)) });
  void cache;
  return { n, same, ok, u };
};
/** A big file as the chat sends it: sealed onto this phone a piece at a time, uploaded in parts, opened again into a
    file. Nothing holds it whole: the most memory the page used is given back. */
W.big = async () => {
  const f = document.querySelector<HTMLInputElement>("#f")!.files![0]!, key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const st = { openRawWith: (iv: string, ct: Uint8Array<ArrayBuffer>, a: string) => openRaw(key, iv, ct, a) } as never as import("../../app/core/store.ts").Store;
  const id = `b${Math.random().toString(36).slice(2, 8)}`, n = pieces(f.size), ivs: string[] = new Array(n), mem = (): number => (performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize; let most = 0;
  const see = (): void => { most = Math.max(most, mem()); };
  await pool(n, async (i) => { const s = await sealRaw(key, new Uint8Array(await f.slice(i * CHUNK, Math.min(f.size, (i + 1) * CHUNK)).arrayBuffer()), chunkAad(id, i)); ivs[i] = s.iv; await cache.put(id, n, i, s.ct); await cache.mark(id, { ivs }); see(); });
  const r = { id, size: f.size, fam: 0, ivs, v: 2 as const, mime: "video/mp4" }, kept = await cache.has(id), src = sealedSrc(st, r); let steps = 0;
  await sendSteps(src, { start: async () => "/up", put: async (u, range, body) => { steps++; see(); return fetch(u, { method: "PUT", headers: { "x-range": range }, body }); }, fail: async (x) => String(x.status), whole: async () => { throw new Error("whole"); } }).catch((e) => { throw e; });
  await keepAll(st, r); const b = await openAll(st, r, id, true); see();
  for (let o = 0; o < b.size; o += 8388608) { await fetch("/back", { method: "POST", body: b.slice(o, o + 8388608) }); see(); }
  await cache.drop(id); return { n, kept, size: b.size, sealed: src.byteLength, steps, most };
};
W.fetchedCount = () => fetched;
W.lastAt = () => lastAt;
W.now = () => performance.now();
