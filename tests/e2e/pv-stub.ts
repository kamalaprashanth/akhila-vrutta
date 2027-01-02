/* A stand-in for core/private.ts, for looking at the private space's screens without a cloud (pvlook.mjs).
   window.PV sets what it shows: no PIN yet, the PIN pad, the list, or a chat with a few messages. */
export interface PvItem { id: string; name: string; mime: string; size: number; by: string; added: number; iv: string; fam: number; once?: 1; thumb?: string; dur?: number; up?: 1 }
export interface PvMsg { id: string; by: string; at: number; text?: string; item?: string; gone?: 1; once?: 1; edited?: number; re?: string }
type S = { pin: boolean; open: boolean; active: string; msgs: PvMsg[]; owner: boolean };
const W = window as unknown as { PV: S };
const now = Date.now();
W.PV = W.PV ?? { pin: true, open: true, active: "", owner: true, msgs: [
  { id: "m1", by: "u2", at: now - 3600e3, text: "hello from the member" },
  { id: "m2", by: "me", at: now - 3000e3, text: "hi back" },
  { id: "m3", by: "u2", at: now - 2000e3, text: "A longer message to see how it wraps across the width of a phone screen." },
  { id: "m4", by: "me", at: now - 1000e3, text: "ok" },
] };
const S = (): S => W.PV;
let hidden = new Set<string>();
export const REACTS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;
export const MSG_MAX = 4000, TYPING_MS = 5000;
export const pvAvailable = (): boolean => true;
export const pvGate = (): boolean => true;
export const pvOpen = (): boolean => S().open;
export const pvActive = (): string => (S().open ? S().active : "");
export const pvSpace = () => ({ id: "space", role: "owner", word: "x", pinHash: S().pin ? "h" : undefined, shots: 1, shotsTold: 1 } as never);
export const pvRooms = () => [{ id: "room:r1", home: "r1", key: "k", name: "Ravi", role: S().owner ? "owner" : "member", made: now }] as never[];
export const roomInfo = (_h: string) => ({ name: "Ravi", last: S().msgs.at(-1), unread: 1, people: ["Ravi"], owner: S().owner });
const THUMB = (() => { const c = document.createElement("canvas"); c.width = 320; c.height = 240; const g = c.getContext("2d")!; const gr = g.createLinearGradient(0, 0, 320, 240); gr.addColorStop(0, "#d9a46b"); gr.addColorStop(1, "#3d2a1e"); g.fillStyle = gr; g.fillRect(0, 0, 320, 240); return c.toDataURL("image/jpeg", 0.7); })();
let ITEMS: PvItem[] = [
  { id: "i1", name: "VID_1.mp4", mime: "video/mp4", size: 52 * 1048576, by: "me", added: now, iv: "", fam: 58, thumb: THUMB, dur: 42 },
  { id: "i2", name: "IMG_2.jpg", mime: "image/jpeg", size: 2 * 1048576, by: "u2", added: now, iv: "", fam: 3, thumb: THUMB },
  { id: "i3", name: "VID_3.mp4", mime: "video/mp4", size: 74 * 1048576, by: "u2", added: now, iv: "", fam: 80, thumb: THUMB, dur: 72 },
  { id: "i4", name: "VID_4.mp4", mime: "video/mp4", size: 30 * 1048576, by: "u2", added: now, iv: "", fam: 33, thumb: THUMB, dur: 20, up: 1 } as PvItem,
];
export const sending = new Map<string, { done: number; n: number }>([["i1", { done: 23, n: 58 }]]);
export const fetchAhead = async (): Promise<void> => {};
export const keptHere = async (): Promise<boolean> => false;
export const onSending = (_f: unknown) => () => {};
export const onSendFail = (): (() => void) => () => {};
export const itemUrlWhole = async (): Promise<string> => "";
export const itemBlob = async (_r: unknown, link: string): Promise<Blob> => (await fetch(link)).blob();
export const deleteItem = async (r: PvItem): Promise<void> => { ITEMS = ITEMS.filter((x) => x.id !== r.id); };
export const pvItems = (): PvItem[] => (W.PV as S & { media?: boolean }).media ? ITEMS : [];
export const isMedia = (r: PvItem): boolean => /^(image|video)\//.test(r.mime);
export const pvMembers = () => [{ id: "me", name: "You" }, { id: "u2", name: "Ravi" }];
export const pvName = (u: string): string => (u === "me" ? "You" : "Ravi");
export const pvMe = (): string => "me";
export const pvMsgs = (): PvMsg[] => [...S().msgs, ...((W.PV as S & { media?: boolean }).media ? [
  { id: "x1", by: "me", at: now - 500e3, item: "i1" }, { id: "x2", by: "u2", at: now - 400e3, item: "i2" }, { id: "x3", by: "u2", at: now - 300e3, item: "i3" }, { id: "x4", by: "u2", at: now - 200e3, item: "i4" }] : [])].filter((m) => !hidden.has(m.id));
let shots = Array.from({ length: 9 }, (_, i) => ({ id: `shot:${i}`, at: now - i * 7 * 3600e3, ok: i % 4 !== 2, img: THUMB }));
export const pvShots = () => shots;
export const deleteShots = (ids: string[]): void => { shots = shots.filter((x) => !ids.includes(x.id)); };
export const pvWait = (): number => 0;
export const pvReacts = () => new Map();
export const shotsMine = (): boolean => true;
export const shotsOn = (): boolean => true;
export const shotsTold = (): boolean => true;
export const unread = (): number => 0;
export const whoTyping = (): string[] => [];
export const tickOf = (): "read" => "read";
export const seenBy = () => ({ seen: ["u2"], not: [] as string[] });
export const canEdit = (m: PvMsg): boolean => m.by === "me";
export const canOpenOnce = (): boolean => false;
export const openedBy = (): string[] => [];
export const searchMsgs = (q: string): PvMsg[] => pvMsgs().filter((m) => m.text?.includes(q));
const noop = (): void => {};
const anoop = async (): Promise<void> => {};
const tell = new Set<() => void>(), told = (): void => tell.forEach((f) => f());
export const onPrivate = (f: () => void) => { tell.add(f); return () => { tell.delete(f); }; };
export const enterRoom = (h: string): void => { S().active = h; told(); };
export const hideMsgs = (ids: string[]): void => { hidden = new Set([...hidden, ...ids]); };
export const checkPin = async (): Promise<boolean> => { S().open = true; return true; };
export const setPin = async (): Promise<void> => { S().pin = true; };
export { noop as poke, noop as closeSpace, noop as markSeen, noop as typing, noop as react, noop as sendMsg, noop as editMsg, noop as setShots, noop as dropUrl, noop as renameRoom };
export { anoop as addItem, anoop as addPerson, anoop as deleteMsg, anoop as deleteRoom, anoop as doneOnce, anoop as openSpace, anoop as takeShot, anoop as removeMember, anoop as changeWord, anoop as createSpace, anoop as freshStart, anoop as markDelivered, anoop as acceptChat };
export const itemUrl = async (r: PvItem): Promise<string> => (r.mime.startsWith("image/") ? (r.thumb ?? "") : "");
export const startChat = async (): Promise<string> => "r1";
export const fromSearch = async (): Promise<null> => null;
export const cantSend = new Set<string>();
export const driveReport = async () => ({ files: 14, inDrive: 11, copying: 2, notSent: 1, once: 2, relay: 3, tidied: 4 });
export const copyNow = async (): Promise<void> => {};
const stars = new Set<string>();
export const isStarred = (id: string): boolean => stars.has(id);
export const toggleStar = (id: string): boolean => { if (stars.has(id)) { stars.delete(id); return false; } stars.add(id); return true; };
