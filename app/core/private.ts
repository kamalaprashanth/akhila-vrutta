/**
 * The private space (approved design V-Search…V-Admin, 4 Dec 2026; chats each with their own lock, 9 Dec 2026).
 * Hidden: no menu item, no Search result, not on Today, not in backups. Only the app's owner can start one and start
 * chats; since 10 Dec 2026 he asks someone by their sign-up email, and they accept (Settings › Your account ›
 * Requests), choosing their own secret word and PIN (it was 6 words he gave them; those chats were deleted). It opens when a member types its secret word in Search, then
 * their own PIN, every time (no fingerprint). For the app's owner only (25 Dec 2026), a front-camera photo is kept of every PIN typed.
 *
 * Each chat is a space of its own (homes/<id>) with its own key, like the family space, so people in one chat can't
 * read another's, even in principle:
 *   your home   pvSpace/space        { role, word (a hash), pin hash and salt, shots (photo at every PIN) }
 *               pvSpace/room:<home>  { home, key, name, role } one per chat you're in
 *               pvSpace/shot:<time>  { at, ok, img } the photo taken when a PIN was typed (only you see it)
 *   a chat      pvItems/{id}    a photo, video or file: name, type, size, who, when, a small preview, relay pieces
 *               pvMembers/{uid} first names     pvRules/rules  the secret word (a hash)
 *               pvCopies/{id}_{uid} "my Drive copy is X"   pvNeeds/{id}_{uid} "send it again"
 *               pvGrants/{home}_{uid}  (in a chat of just the owner and that person) "you're in chat X": its key
 *               and an invite, so the owner adds someone already in to a new chat without new words
 * Files are sealed once with the space key and kept only in Drive (approved plan, 12 Dec 2026): the sender's phone
 * puts them in its Drive (Akhila Vrutta/Library) and links them (item.src); the others fetch them by that link and
 * keep their own copy; once everyone has one, the link is switched off. Firebase (the relay, famBlobs/<id>-<n>)
 * carries one only when a link can't be read, until everyone has a copy. View once: fetched, never kept, and the
 * sender's Drive file is trashed after everyone has opened it. Deleting is for everyone. It closes when you leave the app, or after a minute without a tap (not while a video plays).
 */
import { nudge } from "./dot.ts";
import { notePrivate } from "./activity.ts";
import { frontPhoto } from "./camera.ts";
import { ctx } from "./app.ts";
import { aesKey, argon2Raw, fromB64, openJSON, rnd, sealJSON, TE, toB64, type Sealed } from "./crypto.ts";
import { config, initFirebase, userName } from "./firebase.ts";
import { inviteFor, letBack, takeOut } from "./family.ts";
import { cancelRequest, closeRequest, outgoing, sendRequest, type Incoming, type Person } from "./requests.ts";
import { linkDrive, LinkError, pvDrive } from "./files.ts";
import { allSealed, isBig, keepAll, sealedSrc, cache, CHUNK, chunkAad, ctLen, endStream, isV2, keepFromCopy, openAll, pieces, pool, sealedPiece, streamReady, streamUrl } from "./pvmedia.ts";
import { awayExpected, isNative, nativeCall } from "./native.ts";
import { PRIVATE, PRIVATE_COLLECTIONS, Store, type Rec } from "./store.ts";

export interface PvSpace extends Rec { role: "owner" | "member"; word: string; stars?: string[]; epoch?: number; pinSalt?: string; pinHash?: string; shots?: 0 | 1; shotsTold?: 1; home?: string; key?: string; bio?: string }
export interface PvRoom extends Rec { home: string; key: string; name: string; role: "owner" | "member"; made: number; v?: 2 }
export interface PvShot extends Rec { at: number; ok: boolean; img: string }
type Grant = Rec & { to: string; home: string; key: string; name: string; invite: string };
export interface PvItem extends Rec { name: string; mime: string; size: number; by: string; added: number; iv: string; z?: 0 | 1; fam: number; thumb?: string; dur?: number; w?: number; h?: number; chat?: 1; once?: 1;
  /** v2 (11 Dec 2026): sealed in 900 KB pieces, each with its own iv (ivs); up: still being sent */
  v?: 2; ivs?: string[]; up?: 1;
  /** Drive only (12 Dec 2026): the sender's Drive file the others fetch by link; off: the link was switched off */
  src?: string; off?: 1 }
/** A chat message: text, or a photo or video (an item, also in Photos); "gone" once that item was deleted. */
export interface PvMsg extends Rec { by: string; at: number; text?: string; item?: string; gone?: 1; once?: 1; edited?: number; re?: string }
/** A reaction: its own record (one per person per message), so reacting never rewrites someone else's message. */
export interface PvReact extends Rec { msg: string; by: string; e: string }
export const REACTS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;
type Seen = Rec & { upTo: number };
type Copy = Rec & { file: string; uid: string; drive: string; made: number };
type Need = Rec & { file: string; uid: string };

export const PV_MAX = 100 * 1048576;          // one photo or file, at most
export const PV_VIDEO = 1024 * 1048576;       // one video (the owner's choice, 30 Dec 2026: originals, up to 1 GB)
const PIECE = 600_000, BUDGET = 100 * 1048576, IDLE_MS = 60_000, TRIES = 5, WAIT_MS = 30 * 60_000;
const aad = (id: string): string => `pv/${id}`;
const newId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Phone app only (and the local test servers). */
/** The private space works on the phone and, since 10 Dec 2026 (owner), on the website too: the same sealing. */
export const pvAvailable = (): boolean => true;

/** Every chat's store while the space is open; pv is the chat on screen (null: the list of chats). */
const stores = new Map<string, Store>();
let pv: Store | null = null, active = "", open_ = false, me = "", idle = 0;
const listeners = new Set<() => void>();
export const onPrivate = (fn: () => void): (() => void) => { listeners.add(fn); return () => listeners.delete(fn); };
const changed = (): void => listeners.forEach((f) => f());

/** Your pointer to the private space (in your own home), or null. */
export const pvSpace = (): PvSpace | null => (ctx.store?.own<PvSpace>(PRIVATE).find((x) => x.id === "space" && !x.deleted) ?? null);
const saveSpace = (s: PvSpace): void => { ctx.store?.writeMany([{ c: PRIVATE, id: "space", r: s }]); };
/** The chats you're in, newest first. */
export const pvRooms = (): PvRoom[] => (ctx.store?.own<PvRoom>(PRIVATE).filter((x) => x.id.startsWith("room:") && !x.deleted) ?? []).sort((a, b) => b.made - a.made);
const saveRoom = (r: PvRoom | null, home: string): void => { ctx.store?.writeMany([{ c: PRIVATE, id: `room:${home}`, r }]); };
export const pvOpen = (): boolean => open_;
/** The chat on screen (its home), or "" for the list. */
export const pvActive = (): string => (pv ? active : "");
const ownIn = <T extends Rec>(st: Store | null | undefined, c: string): T[] => (st?.own<T>(c).filter((x) => !(x as { deleted?: boolean }).deleted) ?? []);
const own = <T extends Rec>(c: string): T[] => ownIn<T>(pv, c);
export const pvItems = (): PvItem[] => own<PvItem>("pvItems").sort((a, b) => b.added - a.added);
/** What the Photos and videos tab shows: not documents, voice notes or view-once ones. */
const isVid = (r: PvItem): boolean => r.mime.startsWith("video/");
/** What it is, in words (the activity log: what was done, never what it showed). */
const kindOf = (r: PvItem): string => (r.once ? `a view-once ${isVid(r) ? "video" : "photo"}` : r.mime.startsWith("audio/") ? "a voice note" : r.mime.startsWith("image/") ? "a photo" : isVid(r) ? "a video" : "a document");
export const isMedia = (r: PvItem): boolean => !r.once && /^(image|video)\//.test(r.mime);
export const pvMembers = (): { id: string; name: string }[] => own<Rec & { name: string }>("pvMembers").map((m) => ({ id: m.id, name: m.name }));
export const pvName = (uid: string): string => (uid === me ? "You" : pvMembers().find((m) => m.id === uid)?.name || "Them");
export const pvMe = (): string => me;

/* ---------- the secret word ---------- */
export const normWord = (w: string): string => w.toLowerCase().trim().replace(/\s+/g, " ");
export async function wordHash(w: string): Promise<string> {
  return toB64(new Uint8Array(await crypto.subtle.digest("SHA-256", TE.encode(`akhila-vrutta private word v1:${normWord(w)}`))));
}

/** Search calls this with what was typed: "open" (the word: ask for the PIN), or null. (6 words stopped, 10 Dec 2026.) */
export async function fromSearch(q: string): Promise<"open" | "joined" | null> {
  if (!pvAvailable() || !ctx.session) return null;
  const sp = pvSpace(), t = normWord(q);
  if (t.length < 3) return null;
  if (sp && (await wordHash(t)) === sp.word) { gate = true; return "open"; }
  return null;
}
/** Adds you to a chat with a live invite (yourself only, as the rules allow), and keeps its key in your home. */
async function joinRoom(home: string, key: string, name: string, invite: string): Promise<void> {
  const fb = await initFirebase(); if (!fb || !ctx.session) throw new Error("Firebase isn't set up for this build.");
  const { fs, db } = fb;
  await fs.updateDoc!(fs.doc!(db, "homes", home), { [`members.${ctx.session.uid}`]: "member", invite });
  await fs.deleteDoc!(fs.doc!(db, "invites", invite)).catch(() => {});
  saveRoom({ id: `room:${home}`, home, key, name, role: "member", made: Date.now() }, home);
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
  notePrivate("set or changed the PIN");
  const sp = pvSpace(); if (!sp) throw new Error("No private space.");
  if (!/^\d{6}$/.test(pin)) throw new Error("The PIN is 6 digits.");
  const salt = toB64(rnd(16));
  saveSpace({ ...sp, pinSalt: salt, pinHash: await pinHash(pin, salt) });
}
/** Checks the PIN; 5 wrong in a row and it (and Search's word) waits 30 minutes. The photo is taken either way. */
export async function checkPin(pin: string): Promise<boolean> {
  const sp = pvSpace(); if (!sp?.pinHash || !sp.pinSalt || pvWait()) return false;
  if ((await pinHash(pin, sp.pinSalt)) === sp.pinHash) { setN(triesKey, 0); return true; }
  const n = getN(triesKey) + 1;
  setN(triesKey, n >= TRIES ? 0 : n);
  if (n >= TRIES) { setN(untilKey, Date.now() + WAIT_MS); gate = false; if (config().emulators) console.info("private space: 5 wrong tries"); }
  return false;
}
/* the fingerprint was dropped (9 Dec 2026: the PIN, every time) */

/* ---------- a photo at every PIN (approved 9 Dec 2026; the app's owner only since 25 Dec 2026): front camera, kept in his own home ---------- */
/** Who has the photo at every PIN: the app's owner. Members never do; photos they already have stay theirs to see and delete. */
export const shotsMine = (): boolean => isOwner();
export const pvShots = (): PvShot[] => (ctx.store?.own<PvShot>(PRIVATE).filter((x) => x.id.startsWith("shot:") && !x.deleted) ?? []).sort((a, b) => b.at - a.at);
export const shotsOn = (): boolean => shotsMine() && (pvSpace()?.shots ?? 1) === 1;
export function setShots(on: boolean): void { const sp = pvSpace(); if (sp) saveSpace({ ...sp, shots: on ? 1 : 0, shotsTold: 1 }); }
/** Whether they've been told about the photo at every PIN (once, after their first open; no photo before that). */
export const shotsTold = (): boolean => pvSpace()?.shotsTold === 1;
export function deleteShots(ids: string[]): void { if (ids.length) ctx.store?.writeMany(ids.map((id) => ({ c: PRIVATE, id, r: null }))); }
/** Takes the photo (a still from the front camera) and keeps it; nothing if the camera says no. */
export async function takeShot(ok: boolean): Promise<void> {
  if (!shotsOn() || !shotsTold()) return;
  const img = await frontPhoto();
  if (!img) { if (config().emulators) console.info("private space: no photo"); return; }
  const at = Date.now();
  ctx.store?.writeMany([{ c: PRIVATE, id: `shot:${at}`, r: { id: `shot:${at}`, at, ok, img } }]);
}

/* ---------- opening and closing ---------- */
/** After the PIN: every chat's store opens (for the list), and what's waiting is done (a new chat you were added to). */
export async function openSpace(): Promise<void> {
  const sp = pvSpace(); if (!sp || !ctx.session) throw new Error("No private space.");
  me = ctx.session.uid;
  await startFresh(sp);
  open_ = true;
  await openRooms();
  await takeGrants();
  await dropWordChats();
  poke();
  changed();
  notePrivate("opened");
  void syncPrivate();
}
async function openRooms(): Promise<void> {
  const name = await userName().catch(() => "");
  for (const r of pvRooms()) {
    if (stores.has(r.home)) continue;
    try {
      const st = await Store.open(r.home, me, await aesKey(fromB64(r.key)), undefined, PRIVATE_COLLECTIONS);
      stores.set(r.home, st);
      void watchRecv(r.home);
      st.subscribe(() => { changed(); later(); if (ownIn<Grant>(st, "pvGrants").some((g) => g.to === me)) void takeGrants(); });   // a new chat can arrive while it's open
      const word = ownIn<Rec & { word: string; gone?: 1 }>(st, "pvRules").find((x) => x.id === "rules");
      if (word?.gone) { st.close(); stores.delete(r.home); saveRoom(null, r.home); continue; }   // the owner deleted it
      if (wanted === r.home) { wanted = ""; pv = st; active = r.home; changed(); }
      const sp = pvSpace();
      void sp;   // each person keeps their own word since 10 Dec 2026 (the chat no longer carries one)
      if (!ownIn<Rec & { name: string }>(st, "pvMembers").some((m) => m.id === me && m.name === name)) st.writeMany([{ c: "pvMembers", id: me, r: { id: me, name } }]);
    } catch (e) {
      // no longer in it (taken out, or deleted by the owner): it goes from your list
      console.warn("private chat", e);
      if (/permission|insufficient/i.test(String(e))) saveRoom(null, r.home);
    }
  }
}
/** Chats started with 6 words were deleted for everyone (owner, 10 Dec 2026): the owner's phone does it once. */
async function dropWordChats(): Promise<void> {
  if (!isOwner()) return;
  for (const r of pvRooms().filter((x) => x.role === "owner" && x.v !== 2)) {
    if (!stores.has(r.home)) { saveRoom(null, r.home); continue; }
    const back = active; enterRoomQuiet(r.home);
    try { await deleteRoom(true); } catch (e) { console.warn("old chat", e); }
    enterRoomQuiet(back && back !== r.home ? back : "");
  }
}
const enterRoomQuiet = (home: string): void => { pv = home ? stores.get(home) ?? null : null; active = pv ? home : ""; };
/** The owner added you to a new chat: its key and an invite wait in a chat of just you and the owner. */
let granting = false;
async function takeGrants(): Promise<void> {
  if (granting || !open_) return;
  granting = true;
  try { await takeGrants_(); } finally { granting = false; }
}
async function takeGrants_(): Promise<void> {
  for (const st of [...stores.values()]) for (const g of ownIn<Grant>(st, "pvGrants")) {
    if (g.to !== me) continue;
    try {
      if (!pvRooms().some((r) => r.home === g.home)) await joinRoom(g.home, g.key, g.name, g.invite);
      st.writeMany([{ c: "pvGrants", id: g.id, r: null }]);
    } catch (e) { console.warn("private grant", e); }
  }
  await openRooms();
}
/** The first open after chats got their own locks: the old shared space is emptied and let go (owner's choice: start fresh). */
async function startFresh(sp: PvSpace): Promise<void> {
  if (!sp.home || !sp.key) { if (sp.bio) { const { bio: _b, ...rest } = sp; saveSpace(rest as PvSpace); } return; }
  if (sp.role === "owner") {
    try {
      const st = await Store.open(sp.home, me, await aesKey(fromB64(sp.key)), undefined, PRIVATE_COLLECTIONS);
      const prev = pv; pv = st;
      for (const r of own<PvItem>("pvItems")) await deleteItem(r).catch(() => {});
      st.writeMany([...own<PvMsg>("pvMsgs").map((m) => ({ c: "pvMsgs", id: m.id, r: null })), { c: "pvRules", id: "rules", r: { id: "rules", word: "", gone: 1 } }]);
      pv = prev; st.close();
      const fb = await initFirebase(), snap = fb ? await fb.fs.getDoc!(fb.fs.doc!(fb.db, "homes", sp.home)).catch(() => null) : null;
      const others = Object.keys((snap?.data() as { members?: Record<string, string> } | undefined)?.members ?? {}).filter((u) => u !== me);
      if (fb && others.length) await fb.fs.updateDoc!(fb.fs.doc!(fb.db, "homes", sp.home), Object.fromEntries(others.map((u) => [`members.${u}`, fb.fs.deleteField!()]))).catch(() => {});
    } catch (e) { console.warn("private fresh start", e); }
  }
  const { home: _h, key: _k, bio: _b, ...rest } = sp;
  saveSpace({ ...(rest as PvSpace), shots: sp.shots ?? 1 });
}
/** Opens one chat (its messages and photos on screen); "" goes back to the list. */
let wanted = "";   // a chat tapped a moment before it finished opening: it opens when ready
export function enterRoom(home: string): void {
  pv = home ? stores.get(home) ?? null : null;
  wanted = home && !pv ? home : "";
  if (home && home !== active) notePrivate(`opened the chat "${roomInfo(home).name}"`);   // its current name (renamed or not)
  if (config().emulators) console.info(`private space: enter ${home ? `a chat (${pv ? "open" : "not open"}; ${String(stores.size)} open)` : "the list"}`);
  active = pv ? home : "";
  changed();
}
/** For the list: a chat's name, last message, unread and people. */
export function roomInfo(home: string): { name: string; last?: PvMsg; unread: number; people: string[]; owner: boolean } {
  const st = stores.get(home), r = pvRooms().find((x) => x.home === home);
  const ms = ownIn<PvMsg>(st, "pvMsgs").sort((a, b) => a.at - b.at), seen = ownIn<Seen>(st, "pvSeen").find((x) => x.id === me)?.upTo ?? 0;
  // a name given in the chat (anyone in it can rename it; approved mockup PvRename, 10 Dec 2026) wins over the one it was started with
  const given = ownIn<Rec & { name?: string }>(st, "pvRules").find((x) => x.id === "name")?.name;
  return { name: given || r?.name || "Chat", last: ms[ms.length - 1], unread: ms.filter((m) => m.by !== me && m.at > seen).length,
    people: ownIn<Rec & { name: string }>(st, "pvMembers").filter((m) => m.id !== me).map((m) => m.name || "Them"), owner: r?.role === "owner" };
}
/** Closes it: nothing of it stays on screen or in memory. */
export function closeSpace(why = "closed"): void {
  if (config().emulators) console.info(`private space: ${why}`);
  if (open_) notePrivate(`closed (${why})`);
  open_ = false; gate = false; wanted = "";
  clearTimeout(idle);
  for (const st of stores.values()) st.close();
  stores.clear(); pv = null; active = ""; stopRecv();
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

/* ---------- the owner: start, chats, invite, remove, the word ---------- */
export async function createSpace(word: string): Promise<void> {
  if (!ctx.session) throw new Error("Unlock first.");
  if (pvSpace()) throw new Error("There's a private space already.");
  if (normWord(word).length < 6) throw new Error("Make the secret word at least 6 letters.");
  saveSpace({ id: "space", role: "owner", word: await wordHash(word), shots: 1, epoch: EPOCH });
  gate = true;
}
/** Changes your secret word: the current one first, then the new one (approved mockup, 10 Dec 2026). */
export async function changeWord(current: string, next: string): Promise<void> {
  const sp = pvSpace(); if (!sp) throw new Error("No private space.");
  if ((await wordHash(current)) !== sp.word) throw new Error("That isn't your current word.");
  if (normWord(next).length < 6) throw new Error("Make the new word at least 6 letters.");
  if ((await wordHash(next)) === sp.word) throw new Error("That's the word you have now.");
  saveSpace({ ...sp, word: await wordHash(next) });
  notePrivate("changed the secret word");
}

// the emulator build only: lets the cloud test mark a space as made before the fresh start, then run it
if (typeof window !== "undefined" && config().emulators) Object.assign(window, { __pvOld: () => { const sp = pvSpace(); if (sp) saveSpace({ ...sp, epoch: 1 }); }, __pvFresh: () => freshStart(),
  // the cloud tests: a video the way it was sent before 11 Dec 2026 (one sealed file), and how many are left to convert
  __pvAddOldVideo: async (b64: string): Promise<string> => {
    const st = pv!, id = newId(), plain = fromB64(b64), sl = await st.sealWith(plain, aad(id)), n = await relayPut(id, sl, st);
    st.writeMany([{ c: "pvItems", id, r: { id, name: "old.mp4", mime: "video/mp4", size: plain.byteLength, by: me, added: Date.now(), iv: sl.iv, ...(sl.z ? { z: sl.z } : {}), fam: n, chat: 1 } }]);
    await keepCopy(id, sl.ct, st);
    return id;
  },
  __pvOldLeft: (): number => [...stores.values()].reduce((t, st) => t + oldVideos(st).length, 0),
  __pvDelete: async (id: string): Promise<void> => { const r = pv ? ownIn<PvItem>(pv, "pvItems").find((x) => x.id === id) : undefined; if (r) await deleteItem(r); },
  __pvItem: (id: string): PvItem | undefined => (pv ? ownIn<PvItem>(pv, "pvItems").find((x) => x.id === id) : undefined),
});
/* ---------- a fresh start for everyone (owner, 10 Dec 2026) ---------- */
/** Private spaces made before this number are emptied on each phone's next unlock, then made again. */
export const EPOCH = 2;
let resetting = false;
/**
 * Empties the private space on this phone, once: every chat you own is deleted for everyone (its photos, videos,
 * files and messages, from the relay and Drive); chats you're in are left (your Drive copies removed); your word,
 * PIN, PIN photos and chat list go. Runs after unlock; nothing shows until you start (or are invited) again.
 */
export async function freshStart(): Promise<void> {
  const sp = pvSpace();
  if (!sp || sp.epoch === EPOCH || resetting || !ctx.session) return;
  resetting = true;
  try {
    me = ctx.session.uid;
    await openRooms();
    const fb = await initFirebase();
    for (const r of pvRooms()) {
      const st = stores.get(r.home);
      if (st && r.role === "owner") { enterRoomQuiet(r.home); await deleteRoom(true).catch((e) => console.warn("fresh: chat", e)); continue; }
      if (st) {
        for (const c of ownIn<Copy>(st, "pvCopies").filter((x) => x.uid === me)) await pvDrive.remove(c.drive).catch(() => {});
        if (fb) await fb.fs.updateDoc!(fb.fs.doc!(fb.db, "homes", r.home), { [`members.${me}`]: fb.fs.deleteField!() }).catch(() => {});
        st.close(); stores.delete(r.home);
      }
      saveRoom(null, r.home);
    }
    for (const q of outgoing("chat")) await cancelRequest(q.id).catch(() => {});
    const mine = ctx.store?.own<Rec>(PRIVATE) ?? [];
    ctx.store?.writeMany(mine.map((x) => ({ c: PRIVATE, id: x.id, r: null })));   // the space, its PIN, the PIN photos, hidden lists
    for (const st of stores.values()) st.close();
    stores.clear(); pv = null; active = ""; open_ = false; gate = false;
    changed();
  } finally { resetting = false; }
}
const isOwner = (): boolean => pvSpace()?.role === "owner";
/** A new chat (owner only), with its own lock; returns its home. */
async function newRoom(name: string): Promise<string> {
  if (!isOwner() || !ctx.session || !open_) throw new Error("Only the owner starts chats.");
  const fb = await initFirebase(); if (!fb) throw new Error("Firebase isn't set up for this build.");
  const { fs, db } = fb, home = toB64(rnd(15)).replace(/[+/=]/g, "x"), sp = pvSpace()!;
  await fs.setDoc!(fs.doc!(db, "homes", home), { members: { [me]: "owner" }, schema: 1, created: fs.serverTimestamp!() });
  saveRoom({ id: `room:${home}`, home, key: toB64(rnd(32)), name: name.trim().slice(0, 40) || "Chat", role: "owner", made: Date.now(), v: 2 }, home);
  await openRooms();
  // each person has their own secret word now (10 Dec 2026): the chat keeps none
  void sp; stores.get(home)?.writeMany([{ c: "pvRules", id: "rules", r: { id: "rules", word: "" } }]);
  return home;
}
/** The people in your chats (for New chat): only those you share a chat of just the two of you with can be added
    without new words, as their key travels through that chat. */
export function pvPeople(): { id: string; name: string; direct: boolean }[] {
  const out = new Map<string, { id: string; name: string; direct: boolean }>();
  for (const [home, st] of stores) {
    const ms = ownIn<Rec & { name: string }>(st, "pvMembers"), others = ms.filter((m) => m.id !== me);
    for (const m of others) { const o = out.get(m.id) ?? { id: m.id, name: m.name || "Them", direct: false }; if (others.length === 1 && pvRooms().find((r) => r.home === home)?.role === "owner") o.direct = true; out.set(m.id, o); }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
/** New chat (owner): a name and someone found by email; they get a request with the chat's key sealed for them. */
export async function startChat(name: string, who: Person): Promise<string> {
  const home = await newRoom(name);
  await askToJoin(home, who);
  notePrivate(`started a chat "${name}"`);
  enterRoom(home);
  return home;
}
/** Asks one more person into the chat on screen (owner). */
export async function addPerson(who: Person): Promise<void> {
  const room = pvRooms().find((r) => r.home === active);
  if (!room || room.role !== "owner" || !ctx.session) throw new Error("Only the owner can add people.");
  if (pvMembers().length >= 5) throw new Error("A chat has 5 people at most.");
  await askToJoin(room.home, who);
  notePrivate("asked someone into a chat");
}
async function askToJoin(home: string, who: Person): Promise<void> {
  const room = pvRooms().find((r) => r.home === home)!;
  const given = ownIn<Rec & { name?: string }>(stores.get(home), "pvRules").find((x) => x.id === "name")?.name || room.name;
  await letBack(home, who.uid);
  // the invite lets them add themselves to the chat (as the family space's do); its 6 words are never shown
  const inv = await inviteFor(me, home, room.key, { kind: "private", name: given }, 7);   // 7 days to accept (owner, 10 Dec 2026)
  await sendRequest(who, "chat", home, { what: given, home, key: room.key, invite: inv.id });
}
/** Accepts a chat request: you're in; with no private space yet, it's made with your own secret word (then a PIN). */
export async function acceptChat(q: Incoming, word?: string): Promise<void> {
  if (!ctx.session) throw new Error("Unlock first.");
  const home = String(q.body.home ?? ""), key = String(q.body.key ?? ""), invite = String(q.body.invite ?? "");
  let sp = pvSpace();
  if (!sp) {
    if (!word || normWord(word).length < 6) throw new Error("Choose a secret word of at least 6 letters.");
    sp = { id: "space", role: "member", word: await wordHash(word), shots: 1, epoch: EPOCH };
  }
  try { await joinRoom(home, key, String(q.body.what || "Chat"), invite); }
  catch { await closeRequest(q.id).catch(() => {}); throw new Error("This invite isn't open any more. Ask for a new one."); }
  saveSpace(sp);
  const r = pvRooms().find((x) => x.home === home);
  if (r) saveRoom({ ...r, v: 2 }, home);
  await closeRequest(q.id).catch(() => {});
  notePrivate("joined a chat");
  gate = true;
}
export async function setWord(word: string): Promise<void> {
  notePrivate("changed the secret word");
  const sp = pvSpace(); if (!sp) throw new Error("No private space.");
  if (normWord(word).length < 6) throw new Error("Make the secret word at least 6 letters.");
  saveSpace({ ...sp, word: await wordHash(word) });   // your own word (10 Dec 2026): nobody else's changes
}
/** Takes someone out of the chat on screen. */
export async function removeMember(uid: string): Promise<void> {
  notePrivate("took someone out of a chat");
  const room = pvRooms().find((r) => r.home === active); if (!room || room.role !== "owner" || uid === me) return;
  const fb = await initFirebase(); if (!fb) return;
  await takeOut(fb.fs.doc!(fb.db, "homes", room.home), uid);
  pv?.writeMany([{ c: "pvMembers", id: uid, r: null }]);
}
/** Deletes the chat on screen for everyone (owner): its photos, videos and messages, and everyone else's way in. */
export async function deleteRoom(quiet = false): Promise<void> {
  if (!quiet) notePrivate("deleted a chat");
  const room = pvRooms().find((r) => r.home === active); if (!room || room.role !== "owner" || !pv) return;
  for (const r of own<PvItem>("pvItems")) await deleteItem(r).catch(() => {});
  pv.writeMany([...own<PvMsg>("pvMsgs").map((m) => ({ c: "pvMsgs", id: m.id, r: null })), ...own<PvReact>("pvReacts").map((r) => ({ c: "pvReacts", id: r.id, r: null })), ...own<Rec>("pvOpened").map((r) => ({ c: "pvOpened", id: r.id, r: null })), ...own<Rec>("pvTyping").map((r) => ({ c: "pvTyping", id: r.id, r: null })), { c: "pvRules", id: "rules", r: { id: "rules", word: "", gone: 1 } }]);
  const others = pvMembers().filter((m) => m.id !== me).map((m) => m.id), fb = await initFirebase();
  if (fb && others.length) await fb.fs.updateDoc!(fb.fs.doc!(fb.db, "homes", room.home), Object.fromEntries(others.map((u) => [`members.${u}`, fb.fs.deleteField!()]))).catch(() => {});
  st0(room.home);
}
function st0(home: string): void {
  const st = stores.get(home); if (pv === st) enterRoomQuiet("");
  st?.close(); stores.delete(home); stopRecv(home); saveRoom(null, home); changed();
}

/* ---------- the relay, copies, and the items ---------- */
async function relayPut(id: string, s: Sealed, st = pv): Promise<number> {
  const n = Math.max(1, Math.ceil(s.ct.length / PIECE));
  for (let i = 0; i < n; i++) await st!.putPiece("famBlobs", `${id}-${i}`, { iv: s.iv, ct: s.ct.slice(i * PIECE, (i + 1) * PIECE) });
  return n;
}
/** An older item's sealed text, its pieces fetched 6 at a time. */
async function relayGet(r: PvItem, st = pv): Promise<string> {
  const parts: string[] = new Array(r.fam);
  await pool(r.fam, async (i) => { const p = await st!.getPiece("famBlobs", `${r.id}-${i}`); if (!p) throw new Error("A piece of this is missing."); parts[i] = p.ct; });
  return parts.join("");
}
/** What goes into a Drive copy: an older item's sealed bytes, or a newer one's pieces back to back. */
async function copyBytes(r: PvItem, st: Store): Promise<Uint8Array<ArrayBuffer>> { return isV2(r) ? allSealed(st, r, !r.once) : fromB64(await relayGet(r, st)); }
async function relayDrop(r: PvItem, st = pv): Promise<void> { for (let i = 0; i < r.fam; i++) await st?.dropPiece("famBlobs", `${r.id}-${i}`); }
const copyOf = (file: string, who = me, st = pv): Copy | undefined => ownIn<Copy>(st, "pvCopies").find((c) => c.file === file && c.uid === who);
async function keepCopy(id: string, ct: string | Uint8Array<ArrayBuffer>, st = pv): Promise<void> {
  if (!pvDrive.ready() || !st) return;
  const drive = await pvDrive.upload(`${id}.avf`, typeof ct === "string" ? fromB64(ct) : ct);
  st.writeMany([{ c: "pvCopies", id: `${id}_${me}`, r: { id: `${id}_${me}`, file: id, uid: me, drive, made: Date.now() } }]);
}

/** A small preview (the grid), and a video's length, made on this phone before sealing. */
async function preview(f: File, type = f.type): Promise<{ thumb?: string; dur?: number; w?: number; h?: number }> {
  const draw = (src: CanvasImageSource, w: number, h: number): string => {
    const k = Math.min(1, 320 / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.6);
  };
  try {
    if (type.startsWith("image/")) {
      const b = await createImageBitmap(f);
      const out = { thumb: draw(b, b.width, b.height), w: b.width, h: b.height };
      b.close();
      return out;
    }
    if (type.startsWith("video/")) {
      const u = URL.createObjectURL(f), v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = u;
      try {
        // 20 s for a big phone video (it was 8: many came out with no picture), and the first frame if seeking fails
        await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(new Error("video")); setTimeout(() => rej(new Error("slow")), 20000); });
        const first = v.videoWidth ? draw(v, v.videoWidth, v.videoHeight) : undefined;
        let thumb = first;
        try {
          v.currentTime = Math.min(1, (v.duration || 2) / 2);
          const ok = await new Promise<boolean>((res) => { v.onseeked = () => res(true); setTimeout(() => res(false), 5000); });
          if (ok && v.videoWidth) thumb = draw(v, v.videoWidth, v.videoHeight);
        } catch { /* the first frame */ }
        return { ...(thumb ? { thumb } : {}), dur: Math.round(v.duration || 0), w: v.videoWidth, h: v.videoHeight };
      } finally { URL.revokeObjectURL(u); }
    }
  } catch { /* no preview: a plain tile */ }
  return {};
}

/** Why a file can't go, and what to do about it (24 Dec 2026: a phone video passes 100 MB in a minute or less). */
export const tooBig = (name: string, size: number, video = true): string => `Not sent: ${name} is ${size >= 1000 * 1048576 ? `${(size / 1073741824).toFixed(2)} GB` : `${String(Math.ceil(size / 1048576))} MB`}, and the most is ${video ? "1 GB for a video. Trim it or save it in a lower quality" : "100 MB. Make it smaller"}, then send it again.`;
/** Adds a photo, video or file (sealed on this phone; a video at most 1 GB, anything else 100 MB); returns its id. */
export async function addItem(f: File, onStep?: (msg: string) => void, fromChat = false, opt: { once?: boolean; dur?: number } = {}): Promise<string> {
  const once = !!opt.once;
  if (!pv || !open_) throw new Error("Open a chat first.");
  const video = mimeOf(f).startsWith("video/");
  if (f.size > (video ? PV_VIDEO : PV_MAX)) throw new Error(tooBig(f.name, f.size, video));
  if (isBig(f.size)) {   // said before it starts: these can't go through Firebase, and need room here while they go
    if (!linkDrive.ready()) throw new Error(`Not sent: a video over 100 MB goes through your Google Drive, and Drive isn't connected here. Connect it, then send ${f.name} again.`);
    const q = await navigator.storage?.estimate?.().catch(() => undefined);
    if (q?.quota && q.quota - (q.usage ?? 0) < f.size * 1.05) throw new Error(`Not sent: this phone has too little free space for ${f.name}. While it's sent, the app keeps a locked copy of the same size. Free some space and send it again.`);
  }
  if (!f.size) throw new Error(`${f.name} is empty here. If it's only in Google Photos, download it to this phone first.`);
  onStep?.("Sending…");
  return addItemV2(f, fromChat, { ...opt, once });   // view once too (12 Dec 2026): from your Drive, never kept on a phone
}

/* ---------- sending (11 Dec 2026; Drive only since 12 Dec 2026): the bubble first, then sealed in pieces, then one
   upload to your Drive, linked; Firebase carries it only when the link can't be read ---------- */
/** Uploads in progress on this phone: item id → pieces sent of how many. */
export const sending = new Map<string, { done: number; n: number }>();
const sendWatch = new Set<(id: string, done: number, n: number) => void>();
/** Progress of a send, as it goes (the ring on its bubble), without redrawing the chat. */
export const onSending = (fn: (id: string, done: number, n: number) => void): (() => void) => { sendWatch.add(fn); return () => sendWatch.delete(fn); };
const sendChanged = (id?: string): void => { const p = id ? sending.get(id) : undefined; if (id && p) for (const f of sendWatch) f(id, p.done, p.n); if (open_) poke(); };   // sending counts as a tap
/** Sends that can't carry on (their pieces aren't kept on this phone): "Not sent", to delete and send again. */
export const cantSend = new Set<string>();
/** Why the last send stopped, for the person to read (the page shows it). */
const failWatch = new Set<(msg: string) => void>();
export const onSendFail = (fn: (msg: string) => void): (() => void) => { failWatch.add(fn); return () => failWatch.delete(fn); };
const sendFailed = (id: string, name: string, why: string, final: boolean): void => { if (final) cantSend.add(id); for (const f of failWatch) f(`${name}: ${why}`); };
/** Is this chat's store still open (the space closing empties it: nothing in it can be read as deleted then). */
const isOpen = (st: Store): boolean => [...stores.values()].includes(st);
/** Adds it now (a bubble with a preview at once, `up` until it's in your Drive); the sealed pieces are kept on
    this phone first, so a send cut short (the space closing, the app stopped) carries on the next time it opens. */
async function addItemV2(f: File, fromChat: boolean, opt: { dur?: number; once?: boolean }): Promise<string> {
  const st = pv!, id = newId(), n = pieces(f.size), ivs: string[] = new Array(n).fill("");
  const base: PvItem = { id, name: f.name.slice(0, 120), mime: mimeOf(f), size: f.size, by: me, added: Date.now(), iv: "", fam: 0, v: 2, ivs, up: 1,
    ...(fromChat ? { chat: 1 as const } : {}), ...(opt.dur ? { dur: opt.dur } : {}), ...(opt.once ? { once: 1 as const } : {}) };
  sending.set(id, { done: 0, n: SEND_STEPS });
  let sealed = 0;
  changed();
  st.writeMany([{ c: "pvItems", id, r: { ...base, ivs: [] } }]);
  if (!fromChat) notePrivate(`added ${kindOf(base)} to Photos and videos`);
  inHand.set(id, { ...base, ivs: [] });
  // the preview is made beside the sending, never before it: for a video it can take 25 seconds on a phone, and the
  // send had not even begun (24 Dec 2026)
  void preview(f, base.mime).then((meta) => {
    if (!meta.thumb && !meta.dur) return;
    const add = { ...meta, ...(opt.dur ? { dur: opt.dur } : {}) }, h = inHand.get(id);
    if (h) inHand.set(id, { ...h, ...add });
    const now = isOpen(st) ? ownIn<PvItem>(st, "pvItems").find((x) => x.id === id) : undefined;
    if (now) st.writeMany([{ c: "pvItems", id, r: { ...now, ivs: now.ivs ?? [], ...add } }]);
  });
  if (isBig(f.size)) stayAwake(id, true);
  void (async () => {
    try {
      await pool(n, async (i) => {
        const plain = await readPiece(f, i * CHUNK, Math.min(f.size, (i + 1) * CHUNK));
        const s = await st.sealRawWith(plain, chunkAad(aad(id), i));
        ivs[i] = s.iv;
        await cache.put(id, n, i, s.ct);
        await cache.mark(id, { ivs });   // so a send cut short can carry on
        sealed++; step(id, Math.round((sealed / n) * SEAL_STEPS));
      });
      // every piece must be kept here before the upload: a phone with little room keeps a photo but not a video
      if (!(await cache.has(id))) { await cache.drop(id); if (isOpen(st) && ownIn<PvItem>(st, "pvItems").some((x) => x.id === id)) sendFailed(id, base.name, "not sent. This phone has too little free space for it. Free some, delete this message and send it again.", true); return; }
      await sendOut(st, id, ivs);
    } catch (e) {
      console.warn("private send", e);
      if (!isOpen(st)) { /* closed meanwhile: nothing is shown outside the private space */ }
      else if (sealed < n) sendFailed(id, base.name, "not sent. This phone couldn't read the file. If it's in Google Photos or the cloud, download it first, then send it again.", true);
      else sendFailed(id, base.name, /quota|storage/i.test(String(e)) ? "not sent yet. Your Google Drive is full. Free some space there; it carries on the next time you open this chat." : "not sent yet. It carries on the next time you open this chat.", false);
    } finally { stayAwake(id, false); sending.delete(id); inHand.delete(id); changed(); finishLater(st); }
  })();
  return id;
}
/** A big one takes minutes: the screen stays on while it goes, or Android stops the app halfway. */
const awakeFor = new Set<string>();
function stayAwake(id: string, on: boolean): void {
  const was = awakeFor.size; if (on) awakeFor.add(id); else awakeFor.delete(id);
  if (isNative() && !was !== !awakeFor.size) void nativeCall("AkhilaNative", "keepAwake", { on: awakeFor.size > 0 }).catch(() => {});
}
/** The records of sends under way: they can finish after the space closes, when the store keeps nothing (24 Dec 2026:
    a video stopped the moment the sender left the chat; a photo was through before that). */
const inHand = new Map<string, PvItem>();
const recOf = (st: Store, id: string): PvItem | undefined => (isOpen(st) ? ownIn<PvItem>(st, "pvItems").find((x) => x.id === id) : inHand.get(id));
/** Some phones give a video no type: its name's ending says it. */
const mimeOf = (f: File): string => f.type || ({ mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", "3gp": "video/3gpp", mkv: "video/x-matroska", webm: "video/webm", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", webp: "image/webp", pdf: "application/pdf" } as Record<string, string>)[f.name.split(".").pop()?.toLowerCase() ?? ""] || "application/octet-stream";
/** A piece of the file; a phone's picker can fail on a part of a video it can still give whole. */
async function readPiece(f: File, from: number, to: number): Promise<Uint8Array<ArrayBuffer>> {
  try { return new Uint8Array(await f.slice(from, to).arrayBuffer()); }
  catch (e) { if (isBig(f.size)) throw e; return new Uint8Array((await f.arrayBuffer()).slice(from, to)); }
}
/** The space closed during a send and was opened again meanwhile: what the closed one couldn't finish is finished now. */
const finishLater = (st: Store): void => { if (!isOpen(st)) for (const o of stores.values()) if (o.home === st.home) void resumeSends(o).catch(() => {}); };
/** The ring on a sending bubble: sealing is the first 20 of 100, the upload the rest. */
const SEND_STEPS = 100, SEAL_STEPS = 20;
const step = (id: string, done: number): void => { const p = sending.get(id); if (p && done !== p.done) { p.done = done; sendChanged(id); } };
/** The sealed pieces (kept here) into your Drive, linked for the others; Firebase too only when the link can't be
    read with the app's key (the owner's choice, 12 Dec 2026), or when this phone can't use Drive. */
async function sendOut(st: Store, id: string, ivs: string[]): Promise<void> {
  const r0 = recOf(st, id);
  if (!r0 && !isOpen(st)) return;   // the space closed meanwhile: it carries on from the pieces kept here (resumeSends)
  if (!r0) { await cache.drop(id); return; }   // deleted meanwhile
  const it = { id, size: r0.size, fam: 0, ivs, v: 2 as const }, big = isBig(r0.size);
  const m = await cache.meta(id);
  if (big && !linkDrive.ready()) throw new Error("Google Drive isn't connected here.");
  let src = m?.src ?? "";
  if (!src && linkDrive.ready()) {
    try {
      src = await linkDrive.upload("Library", `${id}.avf`, big ? sealedSrc(st, it) : await allSealed(st, it, true), (sent, total) => step(id, SEAL_STEPS + Math.round((sent / total) * (SEND_STEPS - SEAL_STEPS - 1))),
        { get: () => m?.at ?? "", set: (at) => cache.mark(id, { at }) });   // cut short, it carries on from there
      await cache.mark(id, { src });
      await linkDrive.share(src);
      await cache.mark(id, { shared: 1 });
    } catch (e) { console.warn("private drive", e); if (big) throw e; /* Firebase can't carry it: it carries on from here next time */ if (src && !(await cache.meta(id))?.shared) { await pvDrive.remove(src).catch(() => {}); src = ""; await cache.mark(id, { src: "" }); } }
  } else if (src && !m?.shared) { try { await linkDrive.share(src); await cache.mark(id, { shared: 1 }); } catch (e) { console.warn("private link", e); if (big) throw e; } }
  const linked = !!src && !!(await cache.meta(id))?.shared;
  let fam = 0;
  if (!big && (!linked || !(await linkDrive.keyWorks(src).catch(() => false)))) {
    let up = 0;   // the ring moves here too (and keeps the chat open: a minute without a step used to close it)
    if (sending.has(id)) step(id, SEAL_STEPS);
    await pool(ivs.length, async (i) => { await st.putBytes("famBlobs", `${id}-${i}`, ivs[i]!, (await cache.get(id, i))!); step(id, SEAL_STEPS + Math.round((++up / ivs.length) * (SEND_STEPS - SEAL_STEPS - 1))); });
    fam = ivs.length;
  }
  await cache.mark(id, { sent: 1, fam, src: linked ? src : "" });
  await finishSend(st, id, ivs, linked ? src : "", fam);
}
/** It's in your Drive (and Firebase, if it had to be): the item says so (with every piece's iv and the link). */
async function finishSend(st: Store, id: string, ivs: string[], src: string, fam: number): Promise<void> {
  const closed = !isOpen(st);
  let r = recOf(st, id);
  if (closed && !r) return;   // closed meanwhile: it finishes the next time the space opens (resumeSends)
  if (closed && !(await st.stillThere("pvItems", id))) r = undefined;   // the store is empty now: the cloud says if it was deleted
  if (!r) { await relayDrop({ id, fam } as PvItem, st); if (src) await pvDrive.remove(src).catch(() => {}); await cache.drop(id); return; }   // deleted meanwhile
  const done: PvItem = { ...r, ivs, fam, ...(src ? { src } : {}) }; delete done.up;
  const mine = src ? [{ c: "pvCopies", id: `${id}_${me}`, r: { id: `${id}_${me}`, file: id, uid: me, drive: src, made: Date.now() } }] : [];
  if (closed) await st.writeClosed([{ c: "pvItems", id, r: done }, ...mine]);
  else await st.writeNow([{ c: "pvItems", id, r: done }, ...mine]).catch(() => st.writeMany([{ c: "pvItems", id, r: done }, ...mine]));
  if (r.once) await cache.drop(id);   // view once: never kept on a phone, the sender's either
  else if (!src && !closed) await keepCopy(id, await allSealed(st, done), st).catch((e) => console.warn("private copy", e));
}
/** Sends still marked `up` that this phone started: carried on from the pieces kept here (11 Dec 2026). */
async function resumeSends(st: Store): Promise<void> {
  for (const r of ownIn<PvItem>(st, "pvItems")) {
    if (!r.up || r.by !== me || sending.has(r.id) || !isV2(r)) continue;
    const m = await cache.meta(r.id), n = pieces(r.size);
    const ivs = (m?.ivs ?? r.ivs ?? []).slice();
    if (!m || m.have < m.n || ivs.length < n || ivs.some((x) => !x)) { if (Date.now() - r.added > 120e3 && !cantSend.has(r.id)) { cantSend.add(r.id); changed(); } continue; }   // not kept here: it can't be finished
    sending.set(r.id, { done: SEAL_STEPS, n: SEND_STEPS }); inHand.set(r.id, r); if (isBig(r.size)) stayAwake(r.id, true);
    try {
      if (m.sent && m.src !== undefined) await finishSend(st, r.id, ivs, m.shared ? m.src : "", m.fam ?? 0);
      else if (m.sent) await finishSend(st, r.id, ivs, "", r.fam || n);   // started before Drive only: its pieces are in Firebase
      else await sendOut(st, r.id, ivs);
    } catch (e) { console.warn("private resend", e); } finally { stayAwake(r.id, false); sending.delete(r.id); inHand.delete(r.id); changed(); }
  }
}

const urls = new Set<string>();
/** The item's bytes, opened here (your Drive copy, else the relay), as a link the viewer plays. */
export async function itemUrl(r: PvItem, onPiece?: (done: number, n: number) => void): Promise<string> {
  if (!pv) throw new Error("It's closed.");
  if (isV2(r)) return itemUrlV2(r, onPiece);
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
export function dropUrl(u: string): void { if (u.startsWith("/pvstream/")) endStream(u); else URL.revokeObjectURL(u); urls.delete(u); }

/** A newer item: kept here, else the relay (pieces 6 at a time), else this phone's Drive copy. A video plays while it
    downloads when it can (a link the service worker answers); anything else is opened whole. View once is never
    kept on the phone. */
async function itemUrlV2(r0: PvItem, onPiece?: (done: number, n: number) => void): Promise<string> {
  const st = pv!, keep = !r0.once, base = aad(r0.id);
  let r = r0;
  // still being sent from the other phone: wait for it (up to 2 minutes) rather than turn the tap away
  for (let i = 0; r.up && r.by !== me && i < 240; i++) { await new Promise((res) => setTimeout(res, 500)); r = ownIn<PvItem>(st, "pvItems").find((x) => x.id === r0.id) ?? r; if (pv !== st) throw new Error("It's closed."); }
  if (r.up && r.by !== me) throw new Error("It's still being sent. It opens once it's all here.");
  const kept = await cache.has(r.id);
  const bigMine = !kept && isBig(r.size) && pvDrive.ready() ? copyOf(r.id) : undefined;
  if (bigMine) r = { ...r, src: bigMine.drive };   // your own copy, read a piece at a time
  else if (!kept && !r.fam && r.src) {   // Drive only: your own copy if you have one, else the sender's file by its link
    const mine = copyOf(r.id);
    if (mine && mine.drive !== r.src && pvDrive.ready()) await pvDrive.download(mine.drive).then((b) => keepFromCopy(r, b), () => undefined);
    else if (r.off) return needIt(st, r);   // the link is off and you have no copy: the sender sends it again
  } else if (!kept && !r.fam) {   // the relay was emptied: this phone's Drive copy, kept here afterwards
    const mine = copyOf(r.id);
    if (!mine || !pvDrive.ready()) { st.writeMany([{ c: "pvNeeds", id: `${r.id}_${me}`, r: { id: `${r.id}_${me}`, file: r.id, uid: me } }]); throw new Error("It isn't on this phone yet. The other phone sends it the next time the private space is opened there."); }
    await keepFromCopy(r, await pvDrive.download(mine.drive));
  }
  if (r.mime.startsWith("video/") && await streamReady()) {
    const u = streamUrl(r.id, { size: r.size, mime: r.mime, piece: async (i) => st.openRawWith(r.ivs![i]!, await sealedPiece(st, r, i, keep), chunkAad(base, i)) });
    urls.add(u);
    return u;
  }
  const plain = await openAll(st, r, base, keep, (d) => onPiece?.(d, r.ivs!.length)).catch((e: unknown) => { if (e instanceof LinkError) return needIt(st, r); throw e; });
  const u = URL.createObjectURL(plain);
  urls.add(u);
  return u;
}
/** Its link can't be read from this phone: Firebase carries it (the sender's app does that when it sees this). */
function needIt(st: Store, r: PvItem): never {
  st.writeMany([{ c: "pvNeeds", id: `${r.id}_${me}`, r: { id: `${r.id}_${me}`, file: r.id, uid: me } }]);
  throw new Error(`It couldn't be fetched from ${pvName(r.by)}'s Drive here. Their app sends it another way the next time it's open; try again then.`);
}
/** The whole thing opened at once (when playing while it downloads doesn't work on this phone). */
export async function itemUrlWhole(r: PvItem, onPiece?: (done: number, n: number) => void): Promise<string> {
  if (!pv) throw new Error("It's closed.");
  const st = pv;
  const u = URL.createObjectURL(await wholeOf(st, r, onPiece));
  urls.add(u);
  return u;
}
const wholeOf = (st: Store, r: PvItem, onPiece?: (done: number, n: number) => void): Promise<Blob> => {
  const mine = isBig(r.size) && pvDrive.ready() ? copyOf(r.id) : undefined, x = mine ? { ...r, src: mine.drive } : r;
  return openAll(st, x, aad(r.id), !r.once, (d) => onPiece?.(d, r.ivs?.length ?? r.fam)).catch((e: unknown) => { if (e instanceof LinkError) return needIt(st, r); throw e; });
};
/** All of it, to save, share or forward. A video that plays as it downloads is only ever read in parts there, so its
    link gave the first 2 MB: a saved or forwarded one was cut short (found 30 Dec 2026). */
export async function itemBlob(r: PvItem, link: string): Promise<Blob> {
  if (!link.startsWith("/pvstream/")) return (await fetch(link)).blob();
  if (!pv) throw new Error("It's closed."); return wholeOf(pv, r);
}
/** Whether it's on this phone already (opens at once). */
export const keptHere = (id: string): Promise<boolean> => cache.has(id);
/** Fetches it onto this phone in the background (a photo when it arrives; a video on Wi-Fi), for an instant open. */
export async function fetchAhead(r: PvItem): Promise<void> {
  if (!pv || !isV2(r) || r.up || r.once || isBig(r.size) || await cache.has(r.id)) return;   // a big one comes when it's opened, or with its Drive copy
  if (!r.fam && !(r.src && !r.off)) { const mine = copyOf(r.id); if (mine && pvDrive.ready()) await keepFromCopy(r, await pvDrive.download(mine.drive)).catch(() => {}); return; }
  await keepAll(pv, r).catch(() => {});
}

/** Deletes it for everyone: the relay, your copy, and the record (the others' phones delete their copies). */
export async function deleteItem(r: PvItem): Promise<void> {
  notePrivate(`deleted ${kindOf(r)}`);
  if (!pv) return;
  await relayDrop(r);
  void cache.drop(r.id);
  const mine = copyOf(r.id);
  if (mine) { await pvDrive.remove(mine.drive).catch(() => {}); pv.writeMany([{ c: "pvCopies", id: mine.id, r: null }]); }
  // its chat messages say "Photo deleted"
  const said = own<PvMsg>("pvMsgs").filter((m) => m.item === r.id).map((m) => { const { item: _i, ...rest } = m; return { c: "pvMsgs", id: m.id, r: { ...rest, gone: 1 as const } }; });
  pv.writeMany([{ c: "pvItems", id: r.id, r: null }, ...said]);
}

/* ---------- chat (approved 4 Dec 2026: no alerts, kept until deleted, seen ticks, edit for 15 minutes) ---------- */
export const EDIT_MS = 15 * 60_000;
export const MSG_MAX = 4000;
/** Messages you deleted for yourself only, per chat (in your own home; 10 Dec 2026). */
type Hidden = Rec & { ids: string[] };
const hiddenIn = (home: string): Set<string> => new Set(ctx.store?.own<Hidden>(PRIVATE).find((x) => x.id === `hide:${home}`)?.ids ?? []);
/** Starred messages (21 Dec 2026): yours only, kept in your own space record (encrypted), never seen by the others. */
export const isStarred = (id: string): boolean => !!pvSpace()?.stars?.includes(id);
export function toggleStar(id: string): boolean {
  const sp = pvSpace(); if (!sp) return false;
  const on = !sp.stars?.includes(id), stars = on ? [...(sp.stars ?? []), id] : (sp.stars ?? []).filter((x) => x !== id);
  saveSpace({ ...sp, stars }); return on;
}
export const pvMsgs = (): PvMsg[] => { const h = hiddenIn(active); return own<PvMsg>("pvMsgs").filter((m) => !h.has(m.id)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)); };
/** Delete for me: gone from your phone only (the others keep theirs). */
export function hideMsgs(ids: string[]): void {
  if (!active || !ids.length) return;
  const h = hiddenIn(active); for (const i of ids) h.add(i);
  const live = new Set(own<PvMsg>("pvMsgs").map((m) => m.id));
  ctx.store?.writeMany([{ c: PRIVATE, id: `hide:${active}`, r: { id: `hide:${active}`, ids: [...h].filter((i) => live.has(i)) } }]);
  notePrivate(ids.length === 1 ? "deleted a message for themselves" : `deleted ${ids.length} messages for themselves`);
  changed();
}
const seenUpTo = (uid: string): number => own<Seen>("pvSeen").find((x) => x.id === uid)?.upTo ?? 0;
/** Sends text, or a photo or video already added (its id). */
/** Messages from this phone the cloud hasn't confirmed yet: a clock instead of ✓ (approved mockup, 12 Dec 2026). */
const unsent = new Set<string>();
export function sendMsg(text: string, item?: string, re?: string): void {
  if (!pv || !open_) throw new Error("It's closed.");
  const t = text.trim().slice(0, MSG_MAX);
  if (!t && !item) return;
  const id = newId(), at = Date.now(), home = active;
  unsent.add(id);
  // on this phone at once; the clock goes once the cloud has it (it waits there while there's no connection)
  void pv.writeNow([{ c: "pvMsgs", id, r: { id, by: me, at, ...(t ? { text: t } : {}), ...(item ? { item } : {}), ...(re ? { re } : {}) } }])
    .then(() => { unsent.delete(id); changed(); nudge(home, at); }, (e) => console.warn("private message", e));
  typing(false);
  const it = item ? own<PvItem>("pvItems").find((x) => x.id === item) : undefined;
  notePrivate(it ? `sent ${kindOf(it)}` : re ? "replied to a message" : "sent a message");
  poke();
}
/** Only your own text, within 15 minutes of sending. */
export const canEdit = (m: PvMsg): boolean => m.by === me && !!m.text && Date.now() - m.at < EDIT_MS;
export function editMsg(m: PvMsg, text: string): void {
  notePrivate("edited a message");
  if (!pv) throw new Error("It's closed.");
  if (!canEdit(m)) throw new Error("A message can be changed for 15 minutes after sending.");
  const t = text.trim().slice(0, MSG_MAX);
  if (!t || t === m.text) return;
  pv.writeMany([{ c: "pvMsgs", id: m.id, r: { ...m, text: t, edited: Date.now() } }]);
}
/** Reactions on the chat on screen, by message. */
export function pvReacts(): Map<string, PvReact[]> {
  const out = new Map<string, PvReact[]>();
  for (const r of own<PvReact>("pvReacts")) { const l = out.get(r.msg) ?? []; l.push(r); out.set(r.msg, l); }
  return out;
}
/** Your reaction to a message: the same one again takes it off; another replaces it. */
export function react(m: PvMsg, e: string): void {
  notePrivate("reacted to a message");
  if (!pv || !open_ || !(REACTS as readonly string[]).includes(e)) return;
  const id = `${m.id}_${me}`, cur = own<PvReact>("pvReacts").find((r) => r.id === id);
  pv.writeMany([{ c: "pvReacts", id, r: cur?.e === e ? null : { id, msg: m.id, by: me, e } }]);
  poke();
}
/** Messages whose text has all the words searched for (any case), newest first. */
export function searchMsgs(q: string): PvMsg[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  // a message's text, or the name of the file it carries (approved mockup PvMedia, 10 Dec 2026)
  const names = new Map(pvItems().map((r) => [r.id, r.name.toLowerCase()]));
  return pvMsgs().filter((m) => { const t = `${m.text ?? ""} ${m.item && !m.gone ? names.get(m.item) ?? "" : ""}`.toLowerCase(); return words.every((w) => t.includes(w)); }).reverse();
}
/** Renames a chat for everyone in it (anyone in it can). */
export function renameRoom(home: string, name: string): void {
  const st = stores.get(home), n = name.trim().replace(/\s+/g, " ").slice(0, 40);
  if (!st) throw new Error("It's closed.");
  if (!n) throw new Error("Type a name.");
  st.writeMany([{ c: "pvRules", id: "name", r: { id: "name", name: n, by: me, at: Date.now() } }]);
  notePrivate("renamed a chat");
}
/** Your own message, for everyone (a photo or video goes from Photos too). */
export async function deleteMsg(m: PvMsg): Promise<void> {
  notePrivate("deleted a message");
  if (!pv || m.by !== me) return;
  pv.writeMany([{ c: "pvMsgs", id: m.id, r: null }, ...own<PvReact>("pvReacts").filter((r) => r.msg === m.id).map((r) => ({ c: "pvReacts", id: r.id, r: null }))]);
  const it = m.item ? pvItems().find((x) => x.id === m.item) : undefined;
  if (it) await deleteItem(it);
}
/* ---------- delivered (✓✓), 10 Dec 2026 ---------- */
type Got = Rec & { upTo: number };
const gotUpTo = (uid: string): number => own<Got>("pvGot").find((x) => x.id === uid)?.upTo ?? 0;
/** ✓ sent, ✓✓ delivered (on everyone else's phone), blue ✓✓ read by everyone else (like WhatsApp). */
export function tickOf(m: PvMsg): "wait" | "sent" | "delivered" | "read" {
  if (unsent.has(m.id)) return "wait";
  const others = pvMembers().filter((x) => x.id !== m.by);
  if (!others.length) return "sent";
  if (others.every((x) => seenUpTo(x.id) >= m.at)) return "read";
  const recv = recvIn.get(active);
  if (others.every((x) => Math.max(gotUpTo(x.id), seenUpTo(x.id), recv?.get(x.id) ?? 0) >= m.at)) return "delivered";
  return "sent";
}
/* Delivered when the notification reached their phone (12 Dec 2026): the server notes a time per person per chat
   (homes/<chat>/pvRecv/<uid>, a time only), read here while the chat's store is open. */
const recvIn = new Map<string, Map<string, number>>(), recvStop = new Map<string, () => void>();
async function watchRecv(home: string): Promise<void> {
  const fb = await initFirebase(); if (!fb || recvStop.has(home) || !fb.fs.onSnapshot || !stores.has(home)) return;
  const stop = fb.fs.onSnapshot(fb.fs.collection!(fb.db, "homes", home, "pvRecv"), (q: { docs: { id: string; data(): { upTo?: number } }[] }) => {
    recvIn.set(home, new Map(q.docs.map((d) => [d.id, Number(d.data().upTo) || 0])));
    changed();
  }, () => { /* not allowed (left the chat): no ✓✓ from it */ }) as () => void;
  recvStop.set(home, stop);
}
function stopRecv(home?: string): void { for (const [h, f] of [...recvStop]) if (!home || h === home) { f(); recvStop.delete(h); recvIn.delete(h); } }
const gotSent = new Map<string, number>();
/**
 * Says which messages reached this phone, in every chat you're in, without opening the private space: the newest
 * few messages are read just for their times (kept nowhere), and "delivered up to" is written for the others.
 * Runs when the app is unlocked or comes back, and every minute while it's open.
 */
export async function markDelivered(): Promise<void> {
  const fb = await initFirebase(); if (!fb || !ctx.session) return;
  const uid = ctx.session.uid, { fs, db } = fb;
  for (const r of pvRooms()) {
    try {
      const key = await aesKey(fromB64(r.key));
      const qs = await fs.getDocs!(fs.query!(fs.collection!(db, "homes", r.home, "pvMsgs"), fs.orderBy!("at", "desc"), fs.limit!(10))) as { docs: { id: string; data(): Sealed & { by?: string; del?: boolean } }[] };
      let upTo = 0;
      for (const d of qs.docs) {
        const x = d.data(); if (x.del || x.by === uid) continue;
        const m = await openJSON<PvMsg>(key, x, `pvMsgs/${d.id}`).catch(() => null);
        if (m && m.by !== uid) upTo = Math.max(upTo, m.at);
      }
      if (!upTo || upTo <= (gotSent.get(r.home) ?? 0)) continue;
      const box = await sealJSON(key, { id: uid, upTo }, `pvGot/${uid}`);
      await fs.setDoc!(fs.doc!(db, "homes", r.home, "pvGot", uid), { ...box, at: fs.serverTimestamp!(), by: uid });
      gotSent.set(r.home, upTo);
    } catch (e) { if (config().emulators) console.warn("delivered", e); }
  }
}

/** You've seen everything up to the latest message (written only when it moves on). */
export function markSeen(): void {
  if (!pv || !open_) return;
  const ms = pvMsgs(), last = ms.length ? ms[ms.length - 1]!.at : 0;
  if (last > seenUpTo(me)) pv.writeMany([{ c: "pvSeen", id: me, r: { id: me, upTo: last } }]);
}
/** Messages from the others you haven't seen. */
/* ---------- view once, typing (part 2, approved 9 Dec 2026) ---------- */
type Opened = Rec & { item: string; by: string; at: number };
/** Who (other than the sender) has opened a view-once photo or video. */
export const openedBy = (item: string): string[] => own<Opened>("pvOpened").filter((o) => o.item === item).map((o) => o.by);
/** Can I open it: not my own, and not opened by me yet. */
export const canOpenOnce = (r: PvItem): boolean => r.by !== me && !openedBy(r.id).includes(me);
/** Closed after viewing: it's marked opened; once everyone it was sent to has, it's gone from the relay and the chat says so. */
export async function doneOnce(r: PvItem): Promise<void> {
  if (r.by !== me) notePrivate(`opened a view-once ${isVid(r) ? "video" : "photo"}`);
  if (!pv || r.by === me) return;
  const id = `${r.id}_${me}`;
  pv.writeMany([{ c: "pvOpened", id, r: { id, item: r.id, by: me, at: Date.now() } }]);
  const others = pvMembers().map((m) => m.id).filter((u) => u !== r.by), seen = new Set([...openedBy(r.id), me]);
  if (others.every((u) => seen.has(u))) {
    await relayDrop(r).catch(() => {});
    const said = own<PvMsg>("pvMsgs").filter((m) => m.item === r.id).map((m) => { const { item: _i, ...rest } = m; return { c: "pvMsgs", id: m.id, r: { ...rest, gone: 1 as const, once: 1 as const } }; });
    pv.writeMany([{ c: "pvItems", id: r.id, r: null }, ...said, ...own<Opened>("pvOpened").filter((o) => o.item === r.id && o.by !== me).map((o) => ({ c: "pvOpened", id: o.id, r: null }))]);
  }
}
let typedAt = 0;
/** Typing: at most one note every 3 seconds; the others show "typing…" for 5 seconds after the last. */
export function typing(on: boolean): void {
  if (!pv || !open_) return;
  const now = Date.now();
  if (on && now - typedAt < 3000) return;
  if (!on && !typedAt) return;
  typedAt = on ? now : 0;
  pv.writeMany([{ c: "pvTyping", id: me, r: { id: me, at: on ? now : 0 } }]);
}
export const TYPING_MS = 5000;
/** Who else is typing in the chat on screen. */
const heard = new Map<string, { at: number; local: number }>();   // by this phone's clock (phones' clocks differ)
export function whoTyping(): string[] {
  const now = Date.now(), out: string[] = [];
  for (const t of own<Rec & { at: number }>("pvTyping")) {
    if (t.id === me) continue;
    const k = `${active}/${t.id}`, h = heard.get(k);
    if (!h) { heard.set(k, { at: t.at, local: now - TYPING_MS }); continue; }   // already there when it opened: old
    if (h.at !== t.at) heard.set(k, { at: t.at, local: t.at ? now : 0 });
    if (t.at && now - heard.get(k)!.local < TYPING_MS) out.push(pvName(t.id));
  }
  return out;
}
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
  if (!open_ || !stores.size) return;
  if (running) { again = true; return; }
  running = true;
  try {
    let budget = BUDGET;
    for (const st of [...stores.values()]) budget = await syncRoom(st, budget);
    await dropOldCopies().catch((e) => console.warn("private tidy", e));
    for (const st of [...stores.values()]) await convertOld(st).catch((e) => console.warn("private convert", e));
  } finally {
    running = false;
    if (again) { again = false; later(); }
  }
}
/* ---------- old videos into the newer kind (approved, 12 Dec 2026) ----------
   Videos sent before 11 Dec are one sealed file: opening one downloads all of it, every time. On Wi-Fi, while the
   app is open, this phone converts them one at a time into pieces (they stream, and are kept on the phone),
   in its own Drive and linked like a new send. The others' apps copy it into their Drive and drop their old copy
   (the hourly tidy-up). One phone at a time: the item notes who's converting (cv) for 30 minutes. */
const onWifi = (): boolean => { const c = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection; return !c?.saveData && (!c?.type || c.type === "wifi" || c.type === "ethernet"); };
let converted = 0;
export const oldVideos = (st = pv): PvItem[] => (st ? ownIn<PvItem>(st, "pvItems").filter((r) => !isV2(r) && !r.once && !r.up && /^video\//.test(r.mime)) : []);
async function convertOld(st: Store): Promise<void> {
  if (!onWifi() || document.hidden || !pvDrive.ready() || converted >= 400 * 1048576) return;
  const r = oldVideos(st).find((x) => !(x as PvItem & { cv?: { by: string; at: number } }).cv || Date.now() - (x as PvItem & { cv: { at: number } }).cv.at > 30 * 60e3);
  if (!r || !isOpen(st)) return;
  st.writeMany([{ c: "pvItems", id: r.id, r: { ...r, cv: { by: me, at: Date.now() } } }]);
  // the whole thing, as it opens today: this phone's Drive copy, else the relay
  const seal = (ct: string): Sealed => ({ iv: r.iv, ct, ...(r.z ? { z: r.z } : {}) });
  const mine = copyOf(r.id, me, st);
  let plain: Uint8Array<ArrayBuffer> | null = null;
  if (mine) plain = await st.openWith(seal(toB64(await pvDrive.download(mine.drive))), aad(r.id)).catch(() => null);
  if (!plain && r.fam) plain = await st.openWith(seal(await relayGet(r, st)), aad(r.id)).catch(() => null);
  if (!plain) return;   // not here: a phone that has it converts it
  const n = pieces(plain.byteLength), ivs: string[] = [];
  for (let i = 0; i < n; i++) {
    const sl = await st.sealRawWith(plain.slice(i * CHUNK, Math.min(plain.byteLength, (i + 1) * CHUNK)), `${aad(r.id)}#${String(i)}`);
    ivs.push(sl.iv); await cache.put(r.id, n, i, sl.ct);
  }
  plain.fill(0);
  await cache.mark(r.id, { ivs, sent: 1 });
  const it = { id: r.id, size: r.size, fam: 0, ivs, v: 2 as const };
  const src = await linkDrive.upload("Library", `${r.id}.avf`, await allSealed(st, it, true));
  await linkDrive.share(src);
  if (!isOpen(st)) { await pvDrive.remove(src).catch(() => {}); return; }
  await relayDrop(r, st);   // the old relay pieces share the new ones' names
  let fam = 0;
  if (!(await linkDrive.keyWorks(src).catch(() => false))) { await pool(n, async (i) => { await st.putBytes("famBlobs", `${r.id}-${i}`, ivs[i]!, (await cache.get(r.id, i))!); }); fam = n; }
  const cur = ownIn<PvItem>(st, "pvItems").find((x) => x.id === r.id);
  if (!cur) { await pvDrive.remove(src).catch(() => {}); await cache.drop(r.id); return; }   // deleted meanwhile
  const next: PvItem & { cv?: unknown } = { ...cur, v: 2, ivs, iv: "", fam, src }; delete next.z; delete next.cv; delete next.off;
  // everyone's old copy is let go (their apps copy the new one and tidy the old file away); this phone's is the new one
  const olds = ownIn<Copy>(st, "pvCopies").filter((c) => c.file === r.id);
  await st.writeNow([{ c: "pvItems", id: r.id, r: next }, ...olds.map((c) => ({ c: "pvCopies", id: c.id, r: null })),
    { c: "pvCopies", id: `${r.id}_${me}`, r: { id: `${r.id}_${me}`, file: r.id, uid: me, drive: src, made: Date.now() } }]);
  if (mine) await pvDrive.remove(mine.drive).catch(() => {});
  converted += r.size;
  changed(); later();   // the next one
}

/** A big one into your Drive, one at a time beside the rest, on Wi-Fi only; cut short, it carries on. */
let bigBusy = false;
async function copyBig(st: Store, r: PvItem): Promise<void> {
  if (bigBusy || !onWifi()) return; bigBusy = true;
  try {
    let id = (await cache.meta(r.id))?.mine ?? "";
    if (!id) {
      await sealedPiece(st, r, 0);   // its record here, to keep the upload's place in
      const at = (await cache.meta(r.id))?.at ?? "";
      id = await linkDrive.upload("Library", `${r.id}.avf`, sealedSrc(st, r), undefined, { get: () => at, set: (x) => cache.mark(r.id, { at: x }) });
      await cache.mark(r.id, { mine: id });
    }
    if (!isOpen(st)) return;   // closed meanwhile: noted the next time it opens
    if (!ownIn<PvItem>(st, "pvItems").some((x) => x.id === r.id)) { await pvDrive.remove(id).catch(() => {}); await cache.drop(r.id); return; }
    await st.writeNow([{ c: "pvCopies", id: `${r.id}_${me}`, r: { id: `${r.id}_${me}`, file: r.id, uid: me, drive: id, made: Date.now() } }]);
    await cache.mark(r.id, { mine: "" }); later();
  } catch (e) {
    console.warn("private copy", e);
    if (e instanceof LinkError && isOpen(st) && !ownIn<Need>(st, "pvNeeds").some((n) => n.file === r.id && n.uid === me)) st.writeMany([{ c: "pvNeeds", id: `${r.id}_${me}`, r: { id: `${r.id}_${me}`, file: r.id, uid: me } }]);
  } finally { bigBusy = false; }
}
async function syncRoom(st: Store, budget: number): Promise<number> {
  await resumeSends(st).catch(() => {});
  const ready = pvDrive.ready(), who = ownIn<Rec>(st, "pvMembers").map((m) => m.id);
  for (const r of ownIn<PvItem>(st, "pvItems")) {
    const mine = copyOf(r.id, me, st), needs = ownIn<Need>(st, "pvNeeds").filter((n) => n.file === r.id);
    if (r.up) continue;   // still being sent
    if (isBig(r.size)) { if (!mine && r.src && !r.off && ready && !r.once) void copyBig(st, r); }
    else if (!mine && (r.fam || (r.src && !r.off)) && ready && budget > 0 && !r.once) {
      try { await keepCopy(r.id, await copyBytes(r, st), st); budget -= r.size; }
      catch (e) {
        console.warn("private copy", e);
        // its link can't be read from here: the sender's app has Firebase carry it
        if (e instanceof LinkError && !needs.some((n) => n.uid === me)) st.writeMany([{ c: "pvNeeds", id: `${r.id}_${me}`, r: { id: `${r.id}_${me}`, file: r.id, uid: me } }]);
      }
    }
    if (isBig(r.size)) {   // Firebase can't carry it: the sender's link is switched on again for whoever lost theirs
      if (needs.some((n) => n.uid !== me) && r.by === me && mine && ready && r.off) {
        try { await linkDrive.share(mine.drive); const { off: _o, ...on } = r; st.writeMany([{ c: "pvItems", id: r.id, r: { ...on, src: mine.drive } }, ...needs.map((n) => ({ c: "pvNeeds", id: n.id, r: null }))]); } catch (e) { console.warn("private link on", e); }
        continue;
      }
    } else if (needs.some((n) => n.uid !== me) && !r.fam && mine && ready) {
      try {
        const all = await pvDrive.download(mine.drive);
        let fam = 0;
        if (isV2(r)) {
          let o = 0;
          for (let i = 0; i < r.ivs!.length; i++) { const n = ctLen(r.size, i); await st.putBytes("famBlobs", `${r.id}-${i}`, r.ivs![i]!, all.subarray(o, o + n)); o += n; }
          fam = r.ivs!.length;
        } else fam = await relayPut(r.id, { iv: r.iv, ct: toB64(all) }, st);
        st.writeMany([{ c: "pvItems", id: r.id, r: { ...r, fam } }, ...needs.map((n) => ({ c: "pvNeeds", id: n.id, r: null }))]);
        if (r.src && !r.off) linkDrive.distrust();   // they couldn't read its link: the next sends go through Firebase too
      } catch (e) { console.warn("private resend", e); }
      continue;
    }
    const has = (u: string): boolean => !!copyOf(r.id, u, st);
    if (r.fam && who.length > 1 && who.every(has) && !needs.length) { await relayDrop(r, st); st.writeMany([{ c: "pvItems", id: r.id, r: { ...r, fam: 0 } }]); }
    // everyone has their own copy: the link is switched off (only the sender's phone can)
    if (r.src && !r.off && !r.once && r.by === me && ready && who.length > 1 && who.every(has)) {
      try { await linkDrive.unshare(r.src); st.writeMany([{ c: "pvItems", id: r.id, r: { ...ownIn<PvItem>(st, "pvItems").find((x) => x.id === r.id) ?? r, off: 1 } }]); } catch (e) { console.warn("private link off", e); }
    }
  }
  if (ready) {
    const live = new Set(ownIn<PvItem>(st, "pvItems").map((r) => r.id));
    for (const c of ownIn<Copy>(st, "pvCopies")) if (c.uid === me && !live.has(c.file) && Date.now() - c.made > 10 * 60e3) {
      await pvDrive.remove(c.drive).catch(() => {});
      st.writeMany([{ c: "pvCopies", id: c.id, r: null }]);
    }
  }
  return budget;
}
/* ---------- the Drive check (approved mockup, 11 Dec 2026) ---------- */
let tidied = false;
/** Copies in Akhila Vrutta/Library that no chat of yours knows any more (chats deleted, the fresh start): removed
    on their own (owner, 11 Dec 2026), once a session, only with every chat open, and only copies over an hour old. */
async function dropOldCopies(force = false): Promise<number> {
  if ((tidied && !force) || !pvDrive.ready() || !open_ || stores.size < pvRooms().length) return 0;
  tidied = true;
  const known = new Set<string>();
  for (const st of stores.values()) for (const c of ownIn<Copy>(st, "pvCopies")) if (c.uid === me) known.add(c.drive);
  let n = 0;
  for (const f of await pvDrive.index()) if (!known.has(f.id) && Date.now() - f.made > 3600e3) { await pvDrive.remove(f.id).catch(() => {}); n++; }
  if (n) notePrivate(`removed ${n} old Drive cop${n === 1 ? "y" : "ies"}`);
  return n;
}
export interface DriveReport { files: number; inDrive: number; copying: number; notSent: number; once: number; relay: number; tidied: number ; old?: number}
/** Every chat's photos, videos and files against what's really in your Drive (only yours: others' Drives aren't seen). */
export async function driveReport(): Promise<DriveReport> {
  if (!open_) throw new Error("It's closed.");
  if (!pvDrive.ready()) throw new Error("Google Drive isn't connected on this phone.");
  const tidiedNow = await dropOldCopies(true);
  const there = new Set((await pvDrive.index()).map((f) => f.id));
  const rep: DriveReport = { files: 0, inDrive: 0, copying: 0, notSent: 0, once: 0, relay: 0, tidied: tidiedNow };
  for (const st of stores.values()) for (const r of ownIn<PvItem>(st, "pvItems")) {
    if (r.fam) rep.relay++;
    if (r.once) { rep.once++; continue; }
    rep.files++;
    const c = copyOf(r.id, me, st);
    if (c && there.has(c.drive)) rep.inDrive++;
    else if (c) {   // the copy went from Drive (removed by hand): forget it, so it's copied again (sent again if the relay is empty)
      st.writeMany([{ c: "pvCopies", id: c.id, r: null }, ...(r.fam ? [] : [{ c: "pvNeeds", id: `${r.id}_${me}`, r: { id: `${r.id}_${me}`, file: r.id, uid: me } }])]);
      rep.copying++;
    }
    else if (r.up && r.by === me && (cantSend.has(r.id) || !sending.has(r.id))) rep.notSent++;
    else rep.copying++;
  }
  rep.old = [...stores.values()].reduce((t, st) => t + oldVideos(st).length, 0);
  return rep;
}
/** Copy what's missing now (as far as the 100 MB a round allows; it carries on next time). */
export const copyNow = (): Promise<void> => syncPrivate();

const later = (ms = 3000): void => { clearTimeout(timer); timer = window.setTimeout(() => void syncPrivate(), ms); };

export const __test = { normWord, wordHash, pinHash };
