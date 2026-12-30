/**
 * The vault: files (bills, warranty cards, photos) encrypted on this device with the data key, then kept in
 * an "Akhila Vrutta" folder in your Google Drive. Drive only ever holds ciphertext named <id>.avf; the real
 * name and type live in the encrypted `files` record. The app asks Drive only for "files this app made", so
 * it can't see anything else there.
 *   files/{id} = { drive, name, mime, size, iv, z?, owner: { c, id }, added }
 */
import { ctx } from "./app.ts";
import { fromB64, open, seal, toB64 } from "./crypto.ts";
import { config, googleAccess, googleStale } from "./firebase.ts";
import { isNative, nativeCall } from "./native.ts";
import { FILES, type Rec } from "./store.ts";
import type { BackupDrive } from "./backup.ts";

export interface FileRec extends Rec { drive: string; name: string; mime: string; size: number; iv: string; z?: 0 | 1; owner: { c: string; id: string }; added: number; deleted?: boolean; fam?: number;
  /** a family file kept only in Drive (12 Dec 2026): the Drive file of whoever added it, fetched by link; off: link switched off */
  src?: string; off?: 1 }

/**
 * Files of items shared with the family (core/famfiles.ts): sealed with the family key, one copy in each
 * member's Drive (folder Akhila Vrutta/Family), carried across through the family space while the other phone
 * catches up. `fam` = how many relay pieces are waiting (0 or absent: none).
 */
export interface FamFiles {
  owns(owner: { c: string; id: string } | undefined): boolean;
  add(owner: { c: string; id: string }, plain: Uint8Array<ArrayBuffer>, meta: { name: string; mime: string; size: number }): Promise<FileRec>;
  read(r: FileRec): Promise<Uint8Array<ArrayBuffer>>;
  remove(r: FileRec): Promise<void>;
}
let famFiles: FamFiles | null = null;
export const setFamFiles = (f: FamFiles | null): void => { famFiles = f; };
/** A family file: it has relay pieces, or a family copy (no private Drive id). */
export const isFamFile = (r: FileRec): boolean => !r.drive;

/** Where the ciphertext is kept. Google Drive normally; tests swap in a stand-in. */
export interface Backend {
  upload(name: string, bytes: Uint8Array<ArrayBuffer>, sub?: "Family" | "Library"): Promise<string>;
  list?(sub?: "Family" | "Library"): Promise<string[]>;
  /** What's in a folder (the Akhila Vrutta folder itself when "" ), with when each was made: for the Drive check. */
  index?(sub: "" | "Family" | "Library"): Promise<{ id: string; made: number }[]>;
  download(id: string): Promise<Uint8Array<ArrayBuffer>>;
  remove(id: string): Promise<void>;
  /** A big upload in steps (resumable), with progress: chat photos and videos (12 Dec 2026). */
  uploadBig?(name: string, bytes: Uint8Array<ArrayBuffer> | ByteSrc, sub: "Family" | "Library", onStep?: (sent: number, total: number) => void, spot?: UploadSpot): Promise<string>;
  /** Anyone with the file's id can read it (the bytes are sealed): how the other phones fetch it. */
  share?(id: string): Promise<void>;
  unshare?(id: string): Promise<void>;
}

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const API = "https://www.googleapis.com/drive/v3/files", UP = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER = "Akhila Vrutta";

let token: { v: string; until: number } | null = null;
async function auth(): Promise<string> {
  if (token && Date.now() < token.until) return token.v;
  token = { v: await googleAccess(DRIVE_SCOPE), until: Date.now() + 50 * 60 * 1000 };
  return token.v;
}
/** Drive's own reason, in words: the Drive API switched off for the project, or the permission not given. */
async function driveError(r: Response): Promise<string> {
  let reason = "", msg = "";
  try { const j = (await r.json()) as { error?: { message?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] } }; msg = j.error?.message ?? ""; reason = j.error?.errors?.[0]?.reason ?? j.error?.details?.[0]?.reason ?? ""; } catch { /* no body */ }
  if (/accessNotConfigured|SERVICE_DISABLED/i.test(reason + msg)) return "Google Drive isn't switched on for this app yet (Drive API disabled in the Google Cloud project)";
  if (/insufficient|scope/i.test(reason + msg)) { token = null; return "Google Drive access wasn't given. Try again and allow access to the app's own files"; }
  return `Google Drive said ${r.status}${msg ? `: ${msg.slice(0, 160)}` : ""}`;
}
async function call(url: string, init: RequestInit = {}): Promise<Response> {
  for (let i = 0; i < 2; i++) {
    const r = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${await auth()}` } });
    if (r.status === 401 && i === 0) { const old = token?.v; token = null; if (old) await googleStale(old); continue; }   // expired: ask again once
    if (!r.ok) throw new Error(await driveError(r));
    return r;
  }
  throw new Error("Google Drive refused the sign-in");
}

let folder: Promise<string> | null = null;
const folderId = (): Promise<string> => (folder ??= (async () => {
  const q = encodeURIComponent(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const found = (await (await call(`${API}?q=${q}&fields=files(id)&spaces=drive`)).json()) as { files: { id: string }[] };
  if (found.files[0]) return found.files[0].id;
  const made = (await (await call(`${API}?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: FOLDER, mimeType: "application/vnd.google-apps.folder" }) })).json()) as { id: string };
  return made.id;
})().catch((e) => { folder = null; throw e; }));

async function uploadTo(parent: string, name: string, bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const meta = JSON.stringify({ name, parents: [parent], mimeType: "application/octet-stream" });
  const b = "av" + Math.random().toString(36).slice(2);
  const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/octet-stream\r\n\r\n`, bytes, `\r\n--${b}--`]);
  const r = (await (await call(`${UP}?uploadType=multipart&fields=id`, { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${b}` }, body })).json()) as { id: string };
  return r.id;
}
/** Bytes read a part at a time, so a video of up to 1 GB is never in memory whole (30 Dec 2026). */
export interface ByteSrc { byteLength: number; read(from: number, to: number): Promise<Uint8Array<ArrayBuffer>> }
const partOf = (b: Uint8Array<ArrayBuffer> | ByteSrc, from: number, to: number): Uint8Array<ArrayBuffer> | Promise<Uint8Array<ArrayBuffer>> => ("read" in b ? b.read(from, to) : b.subarray(from, to));
/** Where a big upload is kept while it's under way, so one cut short carries on instead of starting again (24 Dec 2026). */
export interface UploadSpot { get(): string; set(at: string): Promise<void> | void }
/** Resumable upload in 1 MB steps (it was 8: on a slow connection one step took over a minute, the chat closed, and a
    big video never got through). A spot kept from before is asked how far it got; one Drive forgot starts afresh. */
async function uploadSteps(parent: string, name: string, bytes: Uint8Array<ArrayBuffer> | ByteSrc, onStep?: (sent: number, total: number) => void, spot?: UploadSpot): Promise<string> {
  const total = bytes.byteLength;
  const start = async (): Promise<string> => (await call(`${UP}?uploadType=resumable&fields=id`, { method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "application/octet-stream", "X-Upload-Content-Length": String(total) }, body: JSON.stringify({ name, parents: [parent], mimeType: "application/octet-stream" }) })).headers.get("Location") ?? "";
  const put = (url: string, range: string, body?: Blob): Promise<Response> => fetch(url, { method: "PUT", headers: { "Content-Range": range }, ...(body ? { body } : {}) });
  return sendSteps(bytes, { start, put, fail: driveError, whole: async () => uploadTo(parent, name, await partOf(bytes, 0, total)) }, onStep, spot);
}
interface StepNet { start(): Promise<string>; put(url: string, range: string, body?: Blob): Promise<Response>; fail(r: Response): Promise<string>; whole(): Promise<string> }
export const UP_STEP = 1024 * 1024;
export async function sendSteps(bytes: Uint8Array<ArrayBuffer> | ByteSrc, net: StepNet, onStep?: (sent: number, total: number) => void, spot?: UploadSpot): Promise<string> {
  const total = bytes.byteLength, gotTo = (r: Response): number | null => { const m = /bytes=0-(\d+)/.exec(r.headers.get("Range") ?? ""); return m ? Number(m[1]) + 1 : null; };
  const lost = "Google Drive couldn't be reached. It carries on when the connection is back.";
  const doneId = async (r: Response): Promise<string> => { onStep?.(total, total); await spot?.set(""); return ((await r.json()) as { id: string }).id; };
  let at = spot?.get() ?? "", o = 0;
  if (at) {
    const r = await net.put(at, `bytes */${total}`).catch(() => null);
    if (!r) throw new Error(lost);
    if (r.ok) return doneId(r);   // it had all arrived
    if (r.status === 308) { o = gotTo(r) ?? 0; onStep?.(o, total); } else at = "";
  }
  if (!at) {
    at = await net.start();
    if (!at) return net.whole();   // the address wasn't shown to the page: in one go
    await spot?.set(at);
  }
  // a big one in longer steps while the connection is quick (up to 8 MB), and short ones again when it isn't
  let len = UP_STEP;
  while (o < total) {
    const end = Math.min(total, o + len), part = new Blob([await partOf(bytes, o, end)]), t0 = Date.now();
    let r: Response | null = null;
    for (let t = 0; t < 3 && !r; t++) r = await net.put(at, `bytes ${o}-${end - 1}/${total}`, part).catch(() => null);
    if (total > 100 * UP_STEP) { const ms = Date.now() - t0; if (r && ms < 2000) len = Math.min(8 * UP_STEP, len * 2); else if (!r || ms > 8000) len = Math.max(UP_STEP, len / 2); }
    if (!r) throw new Error(lost);
    if (r.status === 308) { o = gotTo(r) ?? end; onStep?.(o, total); continue; }
    if (!r.ok) { if (r.status < 500) await spot?.set(""); throw new Error(await net.fail(r)); }
    return doneId(r);
  }
  await spot?.set("");
  throw new Error("Google Drive didn't finish the upload");
}
const subs = new Map<string, Promise<string>>();
/** A folder inside Akhila Vrutta: "Family" (family copies) or "Library" (the private space's copies). */
const subFolder = (name: string): Promise<string> => {
  let p = subs.get(name);
  if (!p) {
    p = (async () => {
      const parent = await folderId();
      const q = encodeURIComponent(`name='${name}' and '${parent}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
      const found = (await (await call(`${API}?q=${q}&fields=files(id)&spaces=drive`)).json()) as { files: { id: string }[] };
      if (found.files[0]) return found.files[0].id;
      return ((await (await call(`${API}?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, parents: [parent], mimeType: "application/vnd.google-apps.folder" }) })).json()) as { id: string }).id;
    })().catch((e) => { subs.delete(name); throw e; });
    subs.set(name, p);
  }
  return p;
};
const drive: Backend = {
  async upload(name, bytes, sub) { return uploadTo(sub ? await subFolder(sub) : await folderId(), name, bytes); },
  async list(sub = "Family") {
    const q = encodeURIComponent(`'${await subFolder(sub)}' in parents and trashed=false`);
    return ((await (await call(`${API}?q=${q}&fields=files(id)&pageSize=1000&spaces=drive`)).json()) as { files: { id: string }[] }).files.map((f) => f.id);
  },
  async index(sub) {
    const parent = sub ? await subFolder(sub) : await folderId(), out: { id: string; made: number }[] = [];
    let page = "";
    do {
      const q = encodeURIComponent(`'${parent}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'`);
      const r = (await (await call(`${API}?q=${q}&fields=nextPageToken,files(id,createdTime)&pageSize=1000&spaces=drive${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`)).json()) as { files: { id: string; createdTime: string }[]; nextPageToken?: string };
      out.push(...r.files.map((f) => ({ id: f.id, made: Date.parse(f.createdTime) || 0 })));
      page = r.nextPageToken ?? "";
    } while (page);
    return out;
  },
  async download(id) { return new Uint8Array(await (await call(`${API}/${encodeURIComponent(id)}?alt=media`)).arrayBuffer()); },
  async uploadBig(name, bytes, sub, onStep, spot) { return uploadSteps(await subFolder(sub), name, bytes, onStep, spot); },
  async share(id) { await call(`${API}/${encodeURIComponent(id)}/permissions?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: "reader", type: "anyone", allowFileDiscovery: false }) }); },
  async unshare(id) { await call(`${API}/${encodeURIComponent(id)}/permissions/anyoneWithLink`, { method: "DELETE" }).catch((e) => { if (!/404/.test(String(e))) throw e; }); },
  // to Drive's Trash, not deleted outright: Google keeps it 30 days (review #8)
  async remove(id) { await call(`${API}/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) }).catch((e) => { if (!/404/.test(String(e))) throw e; }); },
};
/** The local test servers (emulators): a stand-in Drive kept in this tab's memory (each tab = one person's Drive). */
const testDrive = (): Backend => {
  const m = new Map<string, Uint8Array<ArrayBuffer>>(), in_ = new Map<string, string>(), made = new Map<string, number>();
  return {
    async upload(_n, b, sub) { const id = `t${m.size}-${Math.random().toString(36).slice(2, 8)}`; m.set(id, b.slice()); made.set(id, Date.now()); in_.set(id, sub ?? ""); return id; },
    async index(sub) { return [...in_].filter(([, s]) => s === sub).map(([id]) => ({ id, made: made.get(id) ?? 0 })); },
    async download(id) { const b = m.get(id); if (!b) throw new Error("Google Drive said 404"); return b.slice(); },
    async remove(id) { m.delete(id); in_.delete(id); },
    async list(sub = "Family") { return [...in_].filter(([, s]) => s === sub).map(([id]) => id); },
    async uploadBig(n, b, sub, onStep) { const id = await this.upload(n, "read" in b ? await b.read(0, b.byteLength) : b, sub); onStep?.(b.byteLength, b.byteLength); return id; },
    // a link: the bytes go to a stand-in every test phone reaches (the cloud tests answer TEST_LINKS)
    async share(id) { const b = m.get(id); if (!b) throw new Error("Google Drive said 404"); const r = await fetch(`${TEST_LINKS}${id}`, { method: "PUT", body: new Blob([b]) }); if (!r.ok) throw new Error(`Google Drive said ${r.status}`); },
    async unshare(id) { await fetch(`${TEST_LINKS}${id}`, { method: "DELETE" }).catch(() => {}); },
  };
};
const TEST_LINKS = "https://testdrive.invalid/files/";
let backend: Backend = drive;
let testBackend: Backend | null = null;
const famBackend = (): Backend => (config().emulators ? (testBackend ??= testDrive()) : backend);
/** Each member's own copies of family files, in Akhila Vrutta/Family in their Drive. */
export const famDrive = {
  /** Can this device use Drive now without asking (the Android app, or allowed this visit on the website)? */
  ready: (): boolean => famBackend() !== drive || isNative() || !!(token && Date.now() < token.until),
  upload: (name: string, bytes: Uint8Array<ArrayBuffer>): Promise<string> => famBackend().upload(name, bytes, "Family"),
  download: (id: string): Promise<Uint8Array<ArrayBuffer>> => famBackend().download(id),
  remove: (id: string): Promise<void> => famBackend().remove(id),
  list: (): Promise<string[]> => famBackend().list?.("Family") ?? Promise.resolve([]),
};
/** The private space's copies, in Akhila Vrutta/Library in each member's Drive (sealed bytes, named by id). */
export const pvDrive = {
  ready: (): boolean => famDrive.ready(),
  upload: (name: string, bytes: Uint8Array<ArrayBuffer>): Promise<string> => famBackend().upload(name, bytes, "Library"),
  download: (id: string): Promise<Uint8Array<ArrayBuffer>> => famBackend().download(id),
  remove: (id: string): Promise<void> => famBackend().remove(id),
  list: (): Promise<string[]> => famBackend().list?.("Library") ?? Promise.resolve([]),
  index: (): Promise<{ id: string; made: number }[]> => famBackend().index?.("Library") ?? Promise.resolve([]),
};
/** What's in the Akhila Vrutta folder itself (vault files), for the Drive check (11 Dec 2026). */
export const vaultIndex = (): Promise<{ id: string; made: number }[]> => { const b = config().emulators ? famBackend() : backend; return b.index ? b.index("") : Promise.reject(new Error("This can't check Drive here.")); };
/* ---------- Drive links (approved plan, 12 Dec 2026): chat and family files kept only in Drive ----------
   The sender's phone puts the sealed file in its own Drive and lets anyone with the file's id read it; the other
   phones fetch it by that id: with their own Google sign-in when Google allows it, else with the app's key. Once
   everyone has their own copy, the link is switched off. Where neither works, Firebase carries it meanwhile. */
export class LinkError extends Error {}
export interface LinkStats { own: number; key: number; failed: number; last: string; keyOk: boolean | null; keyAt: number }
const KEY_AT = "av.link.key";
const linkStats: LinkStats = (() => { let k: { ok: boolean; at: number } | null = null; try { k = JSON.parse(localStorage.getItem(KEY_AT) ?? "null") as { ok: boolean; at: number } | null; } catch { /* */ } return { own: 0, key: 0, failed: 0, last: "", keyOk: k?.ok ?? null, keyAt: k?.at ?? 0 }; })();
const rangeOf = (from?: number, to?: number): Record<string, string> => (from === undefined ? {} : { Range: `bytes=${String(from)}-${String(to ?? "")}` });
async function byKey(id: string, from?: number, to?: number, meta = false): Promise<Response> {
  if (config().emulators) return fetch(`${TEST_LINKS}${id}${meta ? "?meta=1" : ""}`, { headers: rangeOf(from, to) });
  // the page itself sends no Referer (the site's policy); a key kept to this site's address needs one
  return fetch(`${API}/${encodeURIComponent(id)}?${meta ? "fields=id" : "alt=media"}&key=${encodeURIComponent(config().firebase?.apiKey ?? "")}`, { headers: rangeOf(from, to), referrerPolicy: "strict-origin" });
}
export const linkDrive = {
  stats: (): LinkStats => ({ ...linkStats }),
  /** Your Drive can take the upload now (the phone app; the website once allowed). */
  ready: (): boolean => famDrive.ready(),
  upload: (sub: "Family" | "Library", name: string, bytes: Uint8Array<ArrayBuffer> | ByteSrc, onStep?: (sent: number, total: number) => void, spot?: UploadSpot): Promise<string> => { const b = famBackend(); return b.uploadBig ? b.uploadBig(name, bytes, sub, onStep, spot) : Promise.resolve(partOf(bytes, 0, bytes.byteLength)).then((x) => b.upload(name, x, sub)); },
  share: (id: string): Promise<void> => famBackend().share?.(id) ?? Promise.reject(new Error("Links aren't possible here.")),
  unshare: (id: string): Promise<void> => famBackend().unshare?.(id) ?? Promise.resolve(),
  /** Someone's linked file (all of it, or bytes from..to): your own sign-in first, then the app's key. */
  async get(id: string, from?: number, to?: number): Promise<Uint8Array<ArrayBuffer>> {
    const b = famBackend();
    if (famDrive.ready()) {
      try {
        if (b !== drive) { const all = await b.download(id); linkStats.own++; return from === undefined ? all : all.slice(from, (to ?? all.byteLength - 1) + 1); }
        const r = await fetch(`${API}/${encodeURIComponent(id)}?alt=media`, { headers: { Authorization: `Bearer ${await auth()}`, ...rangeOf(from, to) } });
        if (r.ok) { linkStats.own++; return new Uint8Array(await r.arrayBuffer()); }
      } catch { /* not readable with your sign-in: the key */ }
    }
    const r = await byKey(id, from, to).catch(() => null);
    if (r?.ok) { linkStats.key++; return new Uint8Array(await r.arrayBuffer()); }
    linkStats.failed++;
    linkStats.last = r ? (config().emulators ? `Google Drive said ${String(r.status)}` : await driveError(r)) : "Google Drive couldn't be reached";
    throw new LinkError(linkStats.last);
  },
  /** Someone couldn't read one of your links: send the next ones through Firebase too, until the next check. */
  distrust(): void { linkStats.keyOk = false; linkStats.keyAt = Date.now(); try { localStorage.setItem(KEY_AT, JSON.stringify({ ok: false, at: linkStats.keyAt })); } catch { /* */ } },
  /** The last Test Drive link result (kept while the app is open: the page may be drawn again). */
  lastTest: null as LinkTest | null,
  /** Can the app's key read a linked file (checked on your own new file, at most every 6 hours)? */
  async keyWorks(id: string): Promise<boolean> {
    if (linkStats.keyOk !== null && Date.now() - linkStats.keyAt < 6 * 3600e3) return linkStats.keyOk;
    const r = await byKey(id, undefined, undefined, true).catch(() => null);
    linkStats.keyOk = !!r?.ok; linkStats.keyAt = Date.now();
    if (r && !r.ok) linkStats.last = config().emulators ? `Google Drive said ${String(r.status)}` : await driveError(r);
    try { localStorage.setItem(KEY_AT, JSON.stringify({ ok: linkStats.keyOk, at: linkStats.keyAt })); } catch { /* */ }
    return linkStats.keyOk;
  },
};
export interface LinkTest { upload: string; share: string; key: string; ok: boolean }
/** Admin › Drive copies › Test Drive link: a small sealed-looking file up, linked, fetched both ways, removed. */
export async function testLink(): Promise<LinkTest> {
  const out: LinkTest = { upload: "", share: "", key: "", ok: false };
  const bytes = new Uint8Array(600 * 1024);
  for (let o = 0; o < bytes.length; o += 65536) crypto.getRandomValues(bytes.subarray(o, o + 65536));   // at most 64 KB a call
  let id = "";
  try { id = await linkDrive.upload("Library", `linktest-${Date.now().toString(36)}.avf`, bytes); out.upload = "ok"; } catch (e) { out.upload = String((e as Error).message ?? e); return out; }
  try {
    try { await linkDrive.share(id); out.share = "ok"; } catch (e) { out.share = String((e as Error).message ?? e); return out; }
    const same = (b: Uint8Array): boolean => b.byteLength === 1000 && b.every((x, i) => x === bytes[300_000 + i]);
    const r = await byKey(id, 300_000, 300_999).catch((e: unknown) => String((e as Error).message ?? e));
    if (typeof r === "string") out.key = r;
    else if (!r.ok) out.key = config().emulators ? `Google Drive said ${String(r.status)}` : await driveError(r);
    else out.key = same(new Uint8Array(await r.arrayBuffer())) ? "ok" : "the bytes came back wrong";
    linkStats.keyOk = out.key === "ok"; linkStats.keyAt = Date.now();
    try { localStorage.setItem(KEY_AT, JSON.stringify({ ok: linkStats.keyOk, at: linkStats.keyAt })); } catch { /* */ }
    out.ok = out.key === "ok";
    linkDrive.lastTest = out;
  } finally { await linkDrive.unshare(id).catch(() => {}); await famBackend().remove(id).catch(() => {}); }
  return out;
}
/** The Drive check needs a tap on the website first (not on the phone, nor on the test servers). */
export const driveCheckNeedsTap = (): boolean => !config().emulators && needsDriveTap();

/* ---------- the activity log: "Akhila Vrutta/Activity" (the owner's, 9 Dec 2026) ---------- */
export interface ActFile { id: string; name: string; made: number; size: number }
const testAct = new Map<string, { name: string; made: number; b: Uint8Array<ArrayBuffer> }>();
/** One sealed file per open of the app; written again as the open goes on (same file). */
export const actDrive = {
  async put(name: string, bytes: Uint8Array<ArrayBuffer>, id?: string): Promise<string> {
    if (config().emulators) { const k = id ?? `a${String(testAct.size)}-${Math.random().toString(36).slice(2, 8)}`; testAct.set(k, { name, made: testAct.get(k)?.made ?? Date.now(), b: bytes.slice() }); return k; }
    if (id) {
      try { await call(`${UP}/${encodeURIComponent(id)}?uploadType=media&fields=id`, { method: "PATCH", headers: { "Content-Type": "application/octet-stream" }, body: new Blob([bytes]) }); return id; }
      catch (e) { if (!/404/.test(String(e))) throw e; }   // deleted meanwhile: a new file
    }
    return uploadTo(await subFolder("Activity"), name, bytes);
  },
  async list(): Promise<ActFile[]> {
    if (config().emulators) return [...testAct].map(([id, f]) => ({ id, name: f.name, made: f.made, size: f.b.length })).sort((a, b) => b.made - a.made);
    const q = encodeURIComponent(`'${await subFolder("Activity")}' in parents and trashed=false`);
    const j = (await (await call(`${API}?q=${q}&fields=files(id,name,size,createdTime)&orderBy=createdTime desc&pageSize=500&spaces=drive`)).json()) as { files: { id: string; name: string; size?: string; createdTime: string }[] };
    return j.files.map((f) => ({ id: f.id, name: f.name, size: Number(f.size ?? 0), made: Date.parse(f.createdTime) }));
  },
  async download(id: string): Promise<Uint8Array<ArrayBuffer>> {
    if (config().emulators) { const f = testAct.get(id); if (!f) throw new Error("Google Drive said 404"); return f.b.slice(); }
    return drive.download(id);
  },
  async remove(id: string): Promise<void> { if (config().emulators) { testAct.delete(id); return; } await drive.remove(id); },
};

/** Deleting the account: the whole Akhila Vrutta folder goes to Drive's bin (files, chat and family copies, activity,
 *  backups); Google empties the bin after 30 days. Throws when it can't be done or can't be checked. */
export async function wipeDrive(): Promise<void> {
  if (config().emulators) { if ((window as unknown as { AV_DRIVE_FAIL?: boolean }).AV_DRIVE_FAIL) throw new Error("Google Drive said 503"); testAct.clear(); testBackend = null; return; }
  const q = encodeURIComponent(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const find = async (): Promise<string[]> => ((await (await call(`${API}?q=${q}&fields=files(id)&spaces=drive&pageSize=100`)).json()) as { files: { id: string }[] }).files.map((f) => f.id);
  for (const id of await find()) await drive.remove(id);
  if ((await find()).length) throw new Error("the folder is still there");
  folder = null; bfolder = null; subs.clear();
}

/* ---------- weekly backups: "Akhila Vrutta/Backups" ---------- */
let bfolder: Promise<string> | null = null;
const backupsFolder = (): Promise<string> => (bfolder ??= (async () => {
  const parent = await folderId();
  const q = encodeURIComponent(`name='Backups' and '${parent}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const found = (await (await call(`${API}?q=${q}&fields=files(id)&spaces=drive`)).json()) as { files: { id: string }[] };
  if (found.files[0]) return found.files[0].id;
  return ((await (await call(`${API}?fields=id`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Backups", parents: [parent], mimeType: "application/vnd.google-apps.folder" }) })).json()) as { id: string }).id;
})().catch((e) => { bfolder = null; throw e; }));
/** Google Drive for backups. Without a tap, the website can use Drive only if it was allowed this session. */
export const driveBackups: BackupDrive = {
  available: () => isNative() || !!(token && Date.now() < token.until),
  upload: async (name, bytes) => uploadTo(await backupsFolder(), name, bytes),
  async list() {
    const q = encodeURIComponent(`'${await backupsFolder()}' in parents and trashed=false`);
    const j = (await (await call(`${API}?q=${q}&fields=files(id,name,size,createdTime)&orderBy=createdTime desc&pageSize=50&spaces=drive`)).json()) as { files: { id: string; name: string; size?: string; createdTime: string }[] };
    return j.files.map((f) => ({ id: f.id, name: f.name, size: Number(f.size ?? 0), made: Date.parse(f.createdTime) }));
  },
  download: (id) => drive.download(id),
  remove: (id) => drive.remove(id),
};
/** Tests only: keep the ciphertext somewhere else. */
export const setFileBackend = (b: Backend): void => { backend = b; };

/**
 * On the web, Google's permission popup may only open straight from a tap; after a file has been read and
 * encrypted it is too late and the browser blocks it. So the form asks for access from the tap itself
 * when it isn't there yet (needsDriveTap), and offers a button if it was blocked anyway.
 */
export const needsDriveTap = (item?: { c: string; id: string }): boolean => backend === drive && !isNative() && !(token && Date.now() < token.until) && !famFiles?.owns(item);
let onDrive: (() => void) | null = null;
/** Called when Drive becomes usable on this device (the family copier then catches up). */
export const whenDriveReady = (fn: () => void): void => { onDrive = fn; };
export const connectDrive = async (): Promise<void> => { if (backend === drive && !config().emulators) await auth(); onDrive?.(); };
export const isPopupBlocked = (e: unknown): boolean => /popup-blocked|popup_blocked/i.test(String((e as { code?: string })?.code ?? "") + String((e as Error)?.message ?? ""));

const dek = (): CryptoKey => {
  const k = (ctx.session as { dek?: CryptoKey } | null)?.dek ?? (window as unknown as { AV_TEST_DEK?: CryptoKey }).AV_TEST_DEK;
  if (!k) throw new Error("The app is locked.");
  return k;
};
const uid = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Biggest file kept (photos from the camera are a few MB). */
export const MAX_FILE = 25 * 1024 * 1024;

/** Encrypts a file here, keeps the ciphertext in Drive and the record in the store; returns the record. */
export async function addFile(owner: { c: string; id: string }, f: File, item?: { c: string; id: string }): Promise<FileRec> {
  if (f.size > MAX_FILE) throw new Error(`${f.name} is over 25 MB`);
  const id = uid(), plain = new Uint8Array(await f.arrayBuffer());
  // an item shared with the family: sealed with the family key, into your Drive's Family folder and the relay
  if (famFiles && (famFiles.owns(owner) || famFiles.owns(item))) return famFiles.add(owner, plain, { name: f.name || "file", mime: f.type || "application/octet-stream", size: f.size });
  const s = await seal(dek(), plain, `file/${id}`);
  const driveId = await backend.upload(`${id}.avf`, fromB64(s.ct));
  const r: FileRec = { id, drive: driveId, name: f.name || "file", mime: f.type || "application/octet-stream", size: f.size, iv: s.iv, ...(s.z ? { z: s.z } : {}), owner, added: Date.now(), updatedAt: Date.now() };
  ctx.store!.writeMany([{ c: FILES, id, r }]);
  return r;
}
/** Fetches a file from Drive and decrypts it here. */
export async function readFile(r: FileRec): Promise<Blob> {
  if (isFamFile(r)) {
    if (!famFiles) throw new Error("This file is in the family space, which isn't open.");
    return new Blob([await famFiles.read(r)], { type: r.mime });
  }
  const ct = await backend.download(r.drive);
  const plain = await open(dek(), { iv: r.iv, ct: toB64(ct), ...(r.z ? { z: r.z } : {}) }, `file/${r.id}`);
  return new Blob([plain], { type: r.mime });
}
/** Removes it from Drive and from the store. */
export async function removeFile(r: FileRec): Promise<void> {
  if (isFamFile(r)) { if (famFiles) await famFiles.remove(r); return; }
  await backend.remove(r.drive);
  ctx.store!.writeMany([{ c: FILES, id: r.id, r: null }]);
}
export const filesOf = (owner: { c: string; id: string }): FileRec[] =>
  (ctx.store?.all<FileRec>(FILES) ?? []).filter((f) => !f.deleted && f.owner?.c === owner.c && f.owner?.id === owner.id).sort((a, b) => a.added - b.added);
export const fileSize = (n: number): string => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Your own file as plain bytes (for moving it into the family), and saving plain bytes as your own again. */
export async function plainOf(r: FileRec): Promise<Uint8Array<ArrayBuffer>> { return new Uint8Array(await (await readFile(r)).arrayBuffer()); }
export async function ownFrom(r: FileRec, plain: Uint8Array<ArrayBuffer>): Promise<FileRec> {
  const s = await seal(dek(), plain, `file/${r.id}`), driveId = await backend.upload(`${r.id}.avf`, fromB64(s.ct));
  const next: FileRec = { ...r, drive: driveId, iv: s.iv, updatedAt: Date.now() }; delete next.fam; delete next.src; delete next.off; if (s.z) next.z = s.z; else delete next.z;
  return next;
}
export const dropOwn = (r: FileRec): Promise<void> => backend.remove(r.drive).catch(() => {});

/* ---------- a decrypted copy out of the app: saved, or shared to another app ---------- */

const asB64 = (b: Blob): Promise<string> => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ""));
  r.onerror = () => no(r.error ?? new Error("Couldn't read the file"));
  r.readAsDataURL(b);
});
/** Hands a file to the Android side in pieces, so a big one never crosses as one huge string (review 3 Dec
    2026: a 25 MB file could run a small phone out of memory). Pieces are a multiple of 3 bytes, so each one's
    base64 stands alone. */
const PIECE_BYTES = 768 * 1024;
async function sendPieces(b: Blob): Promise<void> {
  let first = true;
  for (let i = 0; first || i < b.size; i += PIECE_BYTES) {
    await nativeCall("AkhilaNative", "filePiece", { data: await asB64(b.slice(i, i + PIECE_BYTES)), first });
    first = false;
  }
}

/** Share works in the Android app, and in browsers that can share files (most phone browsers). */
export const canShareFile = (r: FileRec): boolean => {
  if (isNative()) return true;
  try { return !!navigator.canShare?.({ files: [new File([], r.name, { type: r.mime })] }); } catch { return false; }
};
/** Saves a decrypted copy: Downloads/Akhila Vrutta on the phone, the browser's downloads elsewhere. Says where. */
export const saveCopy = (r: FileRec, b: Blob): Promise<string> => saveBlob(r.name, r.mime, b);
/** Saves bytes as a file: Downloads/Akhila Vrutta on the phone, the browser's downloads elsewhere. Says where. */
export async function saveBlob(name: string, mime: string, b: Blob): Promise<string> {
  const r = { name, mime };
  if (isNative()) {
    await sendPieces(b);
    const o = await nativeCall<{ folder?: string }>("AkhilaNative", "saveFile", { name: r.name, mime: r.mime, pieces: true });
    return `Saved to ${(o?.folder ?? "Download/Akhila Vrutta").replace(/^Download\b/, "Downloads")}`;
  }
  const url = URL.createObjectURL(b), a = document.createElement("a");
  a.href = url; a.download = r.name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "Saved to your downloads";
}
/** A PDF's pages as pictures (the Android app draws them; nothing leaves the app). Null where it can't. */
export async function pdfPages(b: Blob, width = 1080): Promise<{ pages: string[]; count: number } | null> {
  if (!isNative()) return null;
  await sendPieces(b);
  return nativeCall<{ pages: string[]; count: number }>("AkhilaNative", "pdfPages", { width, max: 30 });
}
/** Opens the share sheet with a decrypted copy. Resolves false when the person closed it without sharing. */
export async function shareCopy(r: FileRec, b: Blob): Promise<boolean> {
  if (isNative()) { await sendPieces(b); await nativeCall("AkhilaNative", "shareFile", { name: r.name, mime: r.mime, pieces: true }); return true; }
  try { await navigator.share({ files: [new File([b], r.name, { type: r.mime })], title: r.name }); return true; }
  catch (e) { if ((e as Error)?.name === "AbortError") return false; throw e; }
}
/** Several files to the share sheet at once (Documents › Hide details, 30 Dec 2026). */
const asFiles = (l: { name: string; blob: Blob }[]): File[] => l.map((x) => new File([x.blob], x.name, { type: x.blob.type }));
export function canShareBlobs(l: { name: string; blob: Blob }[]): boolean {
  if (isNative()) return true;
  try { return !!navigator.canShare?.({ files: asFiles(l) }); } catch { return false; }
}
export async function shareBlobs(l: { name: string; blob: Blob }[]): Promise<boolean> {
  if (isNative()) { for (const [i, x] of l.entries()) { await sendPieces(x.blob); await nativeCall("AkhilaNative", "shareFile", { name: x.name, mime: x.blob.type, pieces: true, more: i > 0, hold: i < l.length - 1 }); } return true; }
  try { await navigator.share({ files: asFiles(l) }); return true; } catch (e) { if ((e as Error)?.name === "AbortError") return false; throw e; }
}
