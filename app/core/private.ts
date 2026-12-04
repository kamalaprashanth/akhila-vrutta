/**
 * The private space (approved design V-Search…V-Admin, 4 Dec 2026). Hidden: no menu item, no Search result, not
 * on Today, not in backups. Only the app's owner can start one; people join with 6 words he gives them. It opens
 * when a member types its secret word in Search, then their own PIN (or fingerprint). Phone app only.
 *
 * It is a space of its own (homes/<id>) with its own key, like the family space:
 *   your home   pvSpace/space   { home, key, role, word (a hash), pin hash and salt, fingerprint }
 *   the space   pvItems/{id}    a photo, video or file: name, type, size, who, when, a small preview, relay pieces
 *               pvMembers/{uid} first names     pvRules/rules  the secret word (a hash)
 *               pvCopies/{id}_{uid} "my Drive copy is X"   pvNeeds/{id}_{uid} "send it again"
 * Files travel like family files: sealed once with the space key, through the relay (famBlobs/<id>-<n>) into each
 * member's own Drive (Akhila Vrutta/Library), and the relay is emptied once everyone has a copy. Deleting is for
 * everyone. It closes when you leave the app, or after a minute without a tap (not while a video plays).
 */
import { ctx } from "./app.ts";
import { aesKey, argon2Raw, fromB64, rnd, TE, toB64, type Sealed } from "./crypto.ts";
import { config, initFirebase, userName } from "./firebase.ts";
import { inviteFor, normCode, readInvite } from "./family.ts";
import { pvDrive } from "./files.ts";
import { awayExpected, isNative, nativeCall } from "./native.ts";
import { PRIVATE, PRIVATE_COLLECTIONS, Store, type Rec } from "./store.ts";

export interface PvSpace extends Rec { home: string; key: string; role: "owner" | "member"; word: string; pinSalt?: string; pinHash?: string; bio?: string }
export interface PvItem extends Rec { name: string; mime: string; size: number; by: string; added: number; iv: string; z?: 0 | 1; fam: number; thumb?: string; dur?: number; w?: number; h?: number; chat?: 1 }
/** A chat message: text, or a photo or video (an item, also in Photos); "gone" once that item was deleted. */
export interface PvMsg extends Rec { by: string; at: number; text?: string; item?: string; gone?: 1; edited?: number }
type Seen = Rec & { upTo: number };
type Copy = Rec & { file: string; uid: string; drive: string; made: number };
type Need = Rec & { file: string; uid: string };

export const PV_MAX = 100 * 1048576;          // one photo or video, at most
const PIECE = 600_000, BUDGET = 100 * 1048576, IDLE_MS = 60_000, TRIES = 5, WAIT_MS = 30 * 60_000;
const aad = (id: string): string => `pv/${id}`;
const newId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Phone app only (and the local test servers). */
export const pvAvailable = (): boolean => isNative() || !!config().emulators;

let pv: Store | null = null, open_ = false, me = "", idle = 0;
const listeners = new Set<() => void>();
export const onPrivate = (fn: () => void): (() => void) => { listeners.add(fn); return () => listeners.delete(fn); };
const changed = (): void => listeners.forEach((f) => f());

/** Your pointer to the private space (in your own home), or null. */
export const pvSpace = (): PvSpace | null => (ctx.store?.own<PvSpace>(PRIVATE).find((x) => x.id === "space" && !x.deleted) ?? null);
const saveSpace = (s: PvSpace): void => { ctx.store?.writeMany([{ c: PRIVATE, id: "space", r: s }]); };
export const pvOpen = (): boolean => open_ && !!pv;
const own = <T extends Rec>(c: string): T[] => (pv?.own<T>(c).filter((x) => !(x as { deleted?: boolean }).deleted) ?? []);
export const pvItems = (): PvItem[] => own<PvItem>("pvItems").sort((a, b) => b.added - a.added);
export const pvMembers = (): { id: string; name: string }[] => own<Rec & { name: string }>("pvMembers").map((m) => ({ id: m.id, name: m.name }));
export const pvName = (uid: string): string => (uid === me ? "You" : pvMembers().find((m) => m.id === uid)?.name || "Them");
export const pvMe = (): string => me;

/* ---------- the secret word ---------- */
export const normWord = (w: string): string => w.toLowerCase().trim().replace(/\s+/g, " ");
export async function wordHash(w: string): Promise<string> {
  return toB64(new Uint8Array(await crypto.subtle.digest("SHA-256", TE.encode(`akhila-vrutta private word v1:${normWord(w)}`))));
}

/** Search calls this with what was typed: "open" (the word: ask for the PIN), "joined" (6 words: in), or null. */
const tried = new Set<string>();
export async function fromSearch(q: string): Promise<"open" | "joined" | null> {
  if (!pvAvailable() || !ctx.session) return null;
  const sp = pvSpace(), t = normWord(q);
  if (t.length < 3) return null;
  if (sp && (await wordHash(t)) === sp.word) { gate = true; return "open"; }
  // 6 words from the owner: join (once per typed code; Argon2 takes a moment)
  if (!sp && t.split(" ").length === 6 && !tried.has(t)) {
    tried.add(t);
    const inv = await readInvite(normCode(t)).catch(() => null);
    if (!inv || inv.got.kind !== "private") return null;
    const fb = await initFirebase(); if (!fb) return null;
    const { fs, db } = fb;
    await fs.updateDoc!(fs.doc!(db, "homes", inv.got.home), { [`members.${ctx.session.uid}`]: "member", invite: inv.id });
    await fs.deleteDoc!(fs.doc!(db, "invites", inv.id)).catch(() => {});
    saveSpace({ id: "space", home: inv.got.home, key: inv.got.key, role: "member", word: inv.got.word ?? "" });
    gate = true;
    return "joined";
  }
  return null;
}
/** Only a trip through Search (the word, or joining) opens the page; a typed address shows nothing. */
let gate = false;
export const pvGate = (): boolean => gate;

/* ---------- the PIN (and fingerprint) ---------- */
const triesKey = "av.pv.tries", untilKey = "av.pv.until";
const getN = (k: string): number => { try { return Number(localStorage.getItem(k)) || 0; } catch { return 0; } };
const setN = (k: string, v: number): void => { try { localStorage.setItem(k, String(v)); } catch { /* private mode */ } };
/** Minutes left of the wait after 5 wrong PINs (0: none). */
export const pvWait = (): number => Math.max(0, Math.ceil((getN(untilKey) - Date.now()) / 60_000));
const pinHash = async (pin: string, salt: string): Promise<string> => toB64(await argon2Raw(`pv-pin:${pin}`, salt, 65536, 3, 1));

export async function setPin(pin: string): Promise<void> {
  const sp = pvSpace(); if (!sp) throw new Error("No private space.");
  if (!/^\d{6}$/.test(pin)) throw new Error("The PIN is 6 digits.");
  const salt = toB64(rnd(16));
  saveSpace({ ...sp, pinSalt: salt, pinHash: await pinHash(pin, salt) });
}
/** Checks the PIN; 5 wrong in a row and it (and Search's word) waits 30 minutes. */
export async function checkPin(pin: string): Promise<boolean> {
  const sp = pvSpace(); if (!sp?.pinHash || !sp.pinSalt || pvWait()) return false;
  if ((await pinHash(pin, sp.pinSalt)) === sp.pinHash) { setN(triesKey, 0); return true; }
  const n = getN(triesKey) + 1;
  setN(triesKey, n >= TRIES ? 0 : n);
  if (n >= TRIES) { setN(untilKey, Date.now() + WAIT_MS); gate = false; if (config().emulators) console.info("private space: 5 wrong tries"); }
  return false;
}
const bioHash = async (secret: string): Promise<string> => toB64(new Uint8Array(await crypto.subtle.digest("SHA-256", TE.encode(`pv-bio:${secret}`))));
export async function bioPossible(): Promise<boolean> {
  if (!isNative()) return false;
  try { return (await nativeCall<{ available: boolean }>("AkhilaNative", "bioAvailable", {})).available; } catch { return false; }
}
export async function bioOn(): Promise<void> {
  const sp = pvSpace(); if (!sp) return;
  const r = await nativeCall<{ secret: string }>("AkhilaNative", "bioEnroll", { slot: "pv" });
  saveSpace({ ...sp, bio: await bioHash(r.secret) });
}
export async function bioOff(): Promise<void> {
  const sp = pvSpace(); if (!sp) return;
  await nativeCall("AkhilaNative", "bioForget", { slot: "pv" }).catch(() => {});
  const { bio: _b, ...rest } = sp; saveSpace(rest as PvSpace);
}
export async function bioCheck(): Promise<boolean> {
  const sp = pvSpace(); if (!sp?.bio || pvWait()) return false;
  try { const r = await nativeCall<{ secret: string }>("AkhilaNative", "bioSecret", { slot: "pv" }); return (await bioHash(r.secret)) === sp.bio; }
  catch (e) { if ((e as { code?: string }).code === "changed" || (e as { code?: string }).code === "missing") await bioOff(); return false; }
}

/* ---------- opening and closing ---------- */
export async function openSpace(): Promise<void> {
  const sp = pvSpace(); if (!sp || !ctx.session) throw new Error("No private space.");
  me = ctx.session.uid;
  if (!pv) {
    pv = await Store.open(sp.home, me, await aesKey(fromB64(sp.key)), undefined, PRIVATE_COLLECTIONS);
    pv.subscribe(() => { changed(); later(); });
  }
  open_ = true;
  const rules = own<Rec & { word: string }>("pvRules").find((r) => r.id === "rules");
  if (rules && rules.word && rules.word !== sp.word) saveSpace({ ...sp, word: rules.word });   // the owner changed the word
  const name = await userName().catch(() => "");
  if (!pvMembers().some((m) => m.id === me && m.name === name)) pv.writeMany([{ c: "pvMembers", id: me, r: { id: me, name } }]);
  poke();
  changed();
  void syncPrivate();
}
/** Closes it: nothing of it stays on screen or in memory. */
export function closeSpace(why = "closed"): void {
  if (config().emulators) console.info(`private space: ${why}`);
  open_ = false; gate = false;
  clearTimeout(idle);
  pv?.close(); pv = null;
  for (const u of urls) URL.revokeObjectURL(u);
  urls.clear();
  changed();
}
/** A tap (or a video playing): the minute without a tap starts again. */
export function poke(): void {
  clearTimeout(idle);
  if (open_) idle = window.setTimeout(() => closeSpace("a minute without a tap"), IDLE_MS);
}
// leaving the app closes it, except a trip it sent you on (choosing a photo or video to add)
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { if (document.hidden && open_ && !awayExpected()) closeSpace("the app was left"); });

/* ---------- the owner: start, invite, remove, the word ---------- */
export async function createSpace(word: string): Promise<void> {
  if (!ctx.session) throw new Error("Unlock first.");
  if (pvSpace()) throw new Error("There's a private space already.");
  if (normWord(word).length < 6) throw new Error("Make the secret word at least 6 letters.");
  const fb = await initFirebase(); if (!fb) throw new Error("Firebase isn't set up for this build.");
  const { fs, db } = fb, home = toB64(rnd(15)).replace(/[+/=]/g, "x"), w = await wordHash(word);
  await fs.setDoc!(fs.doc!(db, "homes", home), { members: { [ctx.session.uid]: "owner" }, schema: 1, created: fs.serverTimestamp!() });
  saveSpace({ id: "space", home, key: toB64(rnd(32)), role: "owner", word: w });
  await openSpace();
  pv!.writeMany([{ c: "pvRules", id: "rules", r: { id: "rules", word: w } }]);
  gate = true;
}
/** 6 words that let one person in (24 hours, once). */
export async function invite(): Promise<string> {
  const sp = pvSpace(); if (!sp || sp.role !== "owner" || !ctx.session) throw new Error("Only the owner can add people.");
  return (await inviteFor(ctx.session.uid, sp.home, sp.key, { kind: "private", word: sp.word })).code;
}
export async function setWord(word: string): Promise<void> {
  const sp = pvSpace(); if (!sp || sp.role !== "owner" || !pv) throw new Error("Only the owner can change the word.");
  if (normWord(word).length < 6) throw new Error("Make the secret word at least 6 letters.");
  const w = await wordHash(word);
  pv.writeMany([{ c: "pvRules", id: "rules", r: { id: "rules", word: w } }]);
  saveSpace({ ...sp, word: w });
}
export async function removeMember(uid: string): Promise<void> {
  const sp = pvSpace(); if (!sp || sp.role !== "owner" || uid === me) return;
  const fb = await initFirebase(); if (!fb) return;
  await fb.fs.updateDoc!(fb.fs.doc!(fb.db, "homes", sp.home), { [`members.${uid}`]: fb.fs.deleteField!() });
  pv?.writeMany([{ c: "pvMembers", id: uid, r: null }]);
}

/* ---------- the relay, copies, and the items ---------- */
async function relayPut(id: string, s: Sealed): Promise<number> {
  const n = Math.max(1, Math.ceil(s.ct.length / PIECE));
  for (let i = 0; i < n; i++) await pv!.putPiece("famBlobs", `${id}-${i}`, { iv: s.iv, ct: s.ct.slice(i * PIECE, (i + 1) * PIECE) });
  return n;
}
async function relayGet(r: PvItem): Promise<string> {
  let ct = "";
  for (let i = 0; i < r.fam; i++) { const p = await pv!.getPiece("famBlobs", `${r.id}-${i}`); if (!p) throw new Error("A piece of this is missing."); ct += p.ct; }
  return ct;
}
async function relayDrop(r: PvItem): Promise<void> { for (let i = 0; i < r.fam; i++) await pv?.dropPiece("famBlobs", `${r.id}-${i}`); }
const copyOf = (file: string, who = me): Copy | undefined => own<Copy>("pvCopies").find((c) => c.file === file && c.uid === who);
async function keepCopy(id: string, ct: string): Promise<void> {
  if (!pvDrive.ready() || !pv) return;
  const drive = await pvDrive.upload(`${id}.avf`, fromB64(ct));
  pv.writeMany([{ c: "pvCopies", id: `${id}_${me}`, r: { id: `${id}_${me}`, file: id, uid: me, drive, made: Date.now() } }]);
}

/** A small preview (the grid), and a video's length, made on this phone before sealing. */
async function preview(f: File): Promise<{ thumb?: string; dur?: number; w?: number; h?: number }> {
  const draw = (src: CanvasImageSource, w: number, h: number): string => {
    const k = Math.min(1, 320 / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.6);
  };
  try {
    if (f.type.startsWith("image/")) {
      const b = await createImageBitmap(f);
      const out = { thumb: draw(b, b.width, b.height), w: b.width, h: b.height };
      b.close();
      return out;
    }
    if (f.type.startsWith("video/")) {
      const u = URL.createObjectURL(f), v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = u;
      try {
        await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(new Error("video")); setTimeout(() => rej(new Error("slow")), 8000); });
        v.currentTime = Math.min(1, (v.duration || 2) / 2);
        await new Promise<void>((res) => { v.onseeked = () => res(); setTimeout(res, 3000); });
        return { thumb: draw(v, v.videoWidth, v.videoHeight), dur: Math.round(v.duration || 0), w: v.videoWidth, h: v.videoHeight };
      } finally { URL.revokeObjectURL(u); }
    }
  } catch { /* no preview: a plain tile */ }
  return {};
}

/** Adds a photo, video or file (sealed on this phone; at most 100 MB); returns its id. */
export async function addItem(f: File, onStep?: (msg: string) => void, fromChat = false): Promise<string> {
  if (!pv || !open_) throw new Error("It's closed.");
  if (f.size > PV_MAX) throw new Error(`${f.name} is over 100 MB.`);
  onStep?.("Sealing…");
  const id = newId(), meta = await preview(f), plain = new Uint8Array(await f.arrayBuffer());
  const s = await pv.sealWith(plain, aad(id));
  plain.fill(0);
  onStep?.("Sending…");
  const n = await relayPut(id, s);
  const r: PvItem = { id, name: f.name.slice(0, 120), mime: f.type || "application/octet-stream", size: f.size, by: me, added: Date.now(), iv: s.iv, ...(s.z ? { z: s.z } : {}), fam: n, ...meta, ...(fromChat ? { chat: 1 as const } : {}) };
  pv.writeMany([{ c: "pvItems", id, r }]);
  await keepCopy(id, s.ct).catch((e) => console.warn("private copy", e));
  return id;
}

const urls = new Set<string>();
/** The item's bytes, opened here (your Drive copy, else the relay), as a link the viewer plays. */
export async function itemUrl(r: PvItem): Promise<string> {
  if (!pv) throw new Error("It's closed.");
  const seal = (ct: string): Sealed => ({ iv: r.iv, ct, ...(r.z ? { z: r.z } : {}) });
  let plain: Uint8Array<ArrayBuffer> | null = null;
  const mine = copyOf(r.id);
  if (mine && pvDrive.ready()) {
    try { plain = await pv.openWith(seal(toB64(await pvDrive.download(mine.drive))), aad(r.id)); }
    catch { pv.writeMany([{ c: "pvCopies", id: mine.id, r: null }]); }
  }
  if (!plain && r.fam) plain = await pv.openWith(seal(await relayGet(r)), aad(r.id));
  if (!plain) {
    pv.writeMany([{ c: "pvNeeds", id: `${r.id}_${me}`, r: { id: `${r.id}_${me}`, file: r.id, uid: me } }]);
    throw new Error("It isn't on this phone yet. The other phone sends it the next time the private space is opened there.");
  }
  const u = URL.createObjectURL(new Blob([plain], { type: r.mime }));
  urls.add(u);
  return u;
}
export function dropUrl(u: string): void { URL.revokeObjectURL(u); urls.delete(u); }

/** Deletes it for everyone: the relay, your copy, and the record (the others' phones delete their copies). */
export async function deleteItem(r: PvItem): Promise<void> {
  if (!pv) return;
  await relayDrop(r);
  const mine = copyOf(r.id);
  if (mine) { await pvDrive.remove(mine.drive).catch(() => {}); pv.writeMany([{ c: "pvCopies", id: mine.id, r: null }]); }
  // its chat messages say "Photo deleted"
  const said = own<PvMsg>("pvMsgs").filter((m) => m.item === r.id).map((m) => { const { item: _i, ...rest } = m; return { c: "pvMsgs", id: m.id, r: { ...rest, gone: 1 as const } }; });
  pv.writeMany([{ c: "pvItems", id: r.id, r: null }, ...said]);
}

/* ---------- chat (approved 4 Dec 2026: no alerts, kept until deleted, seen ticks, edit for 15 minutes) ---------- */
export const EDIT_MS = 15 * 60_000;
export const MSG_MAX = 4000;
export const pvMsgs = (): PvMsg[] => own<PvMsg>("pvMsgs").sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
const seenUpTo = (uid: string): number => own<Seen>("pvSeen").find((x) => x.id === uid)?.upTo ?? 0;
/** Sends text, or a photo or video already added (its id). */
export function sendMsg(text: string, item?: string): void {
  if (!pv || !open_) throw new Error("It's closed.");
  const t = text.trim().slice(0, MSG_MAX);
  if (!t && !item) return;
  const id = newId();
  pv.writeMany([{ c: "pvMsgs", id, r: { id, by: me, at: Date.now(), ...(t ? { text: t } : {}), ...(item ? { item } : {}) } }]);
  poke();
}
/** Only your own text, within 15 minutes of sending. */
export const canEdit = (m: PvMsg): boolean => m.by === me && !!m.text && Date.now() - m.at < EDIT_MS;
export function editMsg(m: PvMsg, text: string): void {
  if (!pv) throw new Error("It's closed.");
  if (!canEdit(m)) throw new Error("A message can be changed for 15 minutes after sending.");
  const t = text.trim().slice(0, MSG_MAX);
  if (!t || t === m.text) return;
  pv.writeMany([{ c: "pvMsgs", id: m.id, r: { ...m, text: t, edited: Date.now() } }]);
}
/** Your own message, for everyone (a photo or video goes from Photos too). */
export async function deleteMsg(m: PvMsg): Promise<void> {
  if (!pv || m.by !== me) return;
  pv.writeMany([{ c: "pvMsgs", id: m.id, r: null }]);
  const it = m.item ? pvItems().find((x) => x.id === m.item) : undefined;
  if (it) await deleteItem(it);
}
/** You've seen everything up to the latest message (written only when it moves on). */
export function markSeen(): void {
  if (!pv || !open_) return;
  const ms = pvMsgs(), last = ms.length ? ms[ms.length - 1]!.at : 0;
  if (last > seenUpTo(me)) pv.writeMany([{ c: "pvSeen", id: me, r: { id: me, upTo: last } }]);
}
/** Messages from the others you haven't seen. */
export const unread = (): number => { const s = seenUpTo(me); return pvMsgs().filter((m) => m.by !== me && m.at > s).length; };
/** Who (besides its sender) has seen a message, and who hasn't yet. */
export function seenBy(m: PvMsg): { seen: string[]; not: string[] } {
  const others = pvMembers().filter((x) => x.id !== m.by);
  return { seen: others.filter((x) => seenUpTo(x.id) >= m.at).map((x) => pvName(x.id)), not: others.filter((x) => seenUpTo(x.id) < m.at).map((x) => pvName(x.id)) };
}
/** Two ticks: everyone else has seen it. */
export const allSeen = (m: PvMsg): boolean => { const s = seenBy(m); return s.seen.length > 0 && s.not.length === 0; };

/* ---------- the copier (as family files) ---------- */
let running = false, again = false, timer = 0;
export async function syncPrivate(): Promise<void> {
  if (!pv || !open_) return;
  if (running) { again = true; return; }
  running = true;
  try {
    const ready = pvDrive.ready(), who = pvMembers().map((m) => m.id);
    let budget = BUDGET;
    for (const r of own<PvItem>("pvItems")) {
      const mine = copyOf(r.id), needs = own<Need>("pvNeeds").filter((n) => n.file === r.id);
      if (!mine && r.fam && ready && budget > 0) {
        try { await keepCopy(r.id, await relayGet(r)); budget -= r.size; } catch (e) { console.warn("private copy", e); }
      }
      if (needs.some((n) => n.uid !== me) && !r.fam && mine && ready) {
        try {
          const ct = toB64(await pvDrive.download(mine.drive));
          pv.writeMany([{ c: "pvItems", id: r.id, r: { ...r, fam: await relayPut(r.id, { iv: r.iv, ct }) } }, ...needs.map((n) => ({ c: "pvNeeds", id: n.id, r: null }))]);
        } catch (e) { console.warn("private resend", e); }
        continue;
      }
      const has = (u: string): boolean => !!copyOf(r.id, u);
      if (r.fam && who.length > 1 && who.every(has) && !needs.length) { await relayDrop(r); pv.writeMany([{ c: "pvItems", id: r.id, r: { ...r, fam: 0 } }]); }
    }
    if (ready) {
      const live = new Set(own<PvItem>("pvItems").map((r) => r.id));
      for (const c of own<Copy>("pvCopies")) if (c.uid === me && !live.has(c.file) && Date.now() - c.made > 10 * 60e3) {
        await pvDrive.remove(c.drive).catch(() => {});
        pv.writeMany([{ c: "pvCopies", id: c.id, r: null }]);
      }
    }
  } finally {
    running = false;
    if (again) { again = false; later(); }
  }
}
const later = (ms = 3000): void => { clearTimeout(timer); timer = window.setTimeout(() => void syncPrivate(), ms); };

export const __test = { normWord, wordHash, pinHash };
