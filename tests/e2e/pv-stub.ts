/* A stand-in for core/private.ts, for looking at the private space's screens without a cloud (pvlook.mjs).
   window.PV sets what it shows: no PIN yet, the PIN pad, the list, or a chat with a few messages. */
export interface PvItem { id: string; name: string; mime: string; size: number; by: string; added: number; iv: string; fam: number; once?: 1; thumb?: string; dur?: number }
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
export const pvItems = (): PvItem[] => [];
export const isMedia = (r: PvItem): boolean => /^(image|video)\//.test(r.mime);
export const pvMembers = () => [{ id: "me", name: "You" }, { id: "u2", name: "Ravi" }];
export const pvName = (u: string): string => (u === "me" ? "You" : "Ravi");
export const pvMe = (): string => "me";
export const pvMsgs = (): PvMsg[] => S().msgs.filter((m) => !hidden.has(m.id));
export const pvShots = () => [] as never[];
export const pvWait = (): number => 0;
export const pvReacts = () => new Map();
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
export const onPrivate = (_f: () => void) => noop;
export const enterRoom = (h: string): void => { S().active = h; };
export const hideMsgs = (ids: string[]): void => { hidden = new Set([...hidden, ...ids]); };
export const checkPin = async (): Promise<boolean> => { S().open = true; return true; };
export const setPin = async (): Promise<void> => { S().pin = true; };
export { noop as poke, noop as closeSpace, noop as markSeen, noop as typing, noop as react, noop as sendMsg, noop as editMsg, noop as deleteShot, noop as setShots, noop as dropUrl, noop as renameRoom };
export { anoop as addItem, anoop as addPerson, anoop as deleteItem, anoop as deleteMsg, anoop as deleteRoom, anoop as doneOnce, anoop as openSpace, anoop as takeShot, anoop as removeMember, anoop as changeWord, anoop as createSpace, anoop as freshStart, anoop as markDelivered, anoop as acceptChat };
export const itemUrl = async (): Promise<string> => "";
export const startChat = async (): Promise<string> => "r1";
export const fromSearch = async (): Promise<null> => null;
