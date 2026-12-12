/**
 * Requests between two people who both use the app (owner, 10 Dec 2026): sharing a loan, or a private chat, is
 * asked for by the other person's sign-up email; they accept or decline.
 *
 * Finding someone: the whoIs function looks the email up in Firebase Auth and answers only their account id and
 * name (nothing is stored; no email is kept anywhere readable). It answers only for people who use the app.
 *
 * Keys: each account has its own key pair (ECDH P-256), made on its first unlock. The private half stays sealed in
 * the account's own home (myKeys/ecdh); the public half is published at pubkeys/{uid}. A request carries what the
 * other person needs (a loan's key, a chat's key) sealed with a key only the two of them can work out, so the cloud
 * holds a sealed box it can't open:
 *   requests/{id} = { from, to, kind: "loan" | "chat", at, epk (the sender's public key), box }
 * The box holds { name (the sender's sign-up name), what (a loan's or chat's name), ... the kind's own fields }.
 */
import { ctx } from "./app.ts";
import { open, seal, TD, TE, toB64, type Sealed } from "./crypto.ts";
import { callable, config, fullName, initFirebase, type Fb } from "./firebase.ts";
import { MY_KEYS, type Rec } from "./store.ts";
import { EC, pairKey } from "./pairkey.ts";

export type ReqKind = "loan" | "chat" | "family";
export interface Person { uid: string; name: string }
export interface Incoming { id: string; from: string; kind: ReqKind; at: number; body: Record<string, unknown> & { name: string; what: string } }
export interface Outgoing { id: string; to: string; kind: ReqKind; ref: string }
interface ReqDoc { from: string; to: string; kind: ReqKind; ref?: string; at?: { toMillis(): number }; epk: string; box: Sealed }
type KeyRec = Rec & { priv: JsonWebKey; pub: JsonWebKey };

let fbP: Promise<Fb> | null = null;
const fb = (): Promise<Fb> => (fbP ??= initFirebase().then((f) => { if (!f) throw new Error("No cloud here."); return f; }));
const me = (): string => ctx.session?.uid ?? "";

/* ---------- this account's key pair ---------- */
let mine: Promise<{ priv: CryptoKey; pubJ: string }> | null = null;
/** Your key pair: made once (on the first unlock after this version), its public half published for others. */
export function myKeys(): Promise<{ priv: CryptoKey; pubJ: string }> {
  return (mine ??= (async () => {
    const st = ctx.store; if (!st || !me()) throw new Error("Unlock first.");
    let k = st.own<KeyRec>(MY_KEYS).find((x) => x.id === "ecdh" && !(x as { deleted?: boolean }).deleted);
    if (!k) {
      const p = await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
      k = { id: "ecdh", priv: await crypto.subtle.exportKey("jwk", p.privateKey), pub: await crypto.subtle.exportKey("jwk", p.publicKey) };
      st.writeMany([{ c: MY_KEYS, id: "ecdh", r: k }]);
    }
    const pubJ = JSON.stringify({ kty: k.pub.kty, crv: k.pub.crv, x: k.pub.x, y: k.pub.y });
    const { fs, db } = await fb();
    const cur = await fs.getDoc!(fs.doc!(db, "pubkeys", me())).catch(() => null);
    // merged, so the find-by-email choice stays (13 Dec 2026)
    if (!cur?.exists() || (cur.data() as { pub?: string }).pub !== pubJ) await fs.setDoc!(fs.doc!(db, "pubkeys", me()), { pub: pubJ, at: fs.serverTimestamp!() }, { merge: true });
    return { priv: await crypto.subtle.importKey("jwk", k.priv, EC, false, ["deriveBits"]), pubJ };
  })().catch((e) => { mine = null; throw e; }));
}
const aad = (rid: string): string => `req/${rid}`;

/** Said when an email finds no one: nobody uses it, or they haven't let themselves be found. */
export const NOT_FOUND = "Couldn't find anyone with that email. If they use Akhila Vrutta, they can turn on Settings › Privacy › Let people find me by email.";

/* ---------- Settings › Privacy: Let people find me by email (approved, 13 Dec 2026; off until switched on) ---------- */
export async function findable(): Promise<boolean> {
  if (!me()) return false;
  const { fs, db } = await fb();
  const d = await fs.getDoc!(fs.doc!(db, "pubkeys", me())).catch(() => null);
  return !!d?.exists() && (d.data() as { find?: boolean }).find === true;
}
export async function setFindable(on: boolean): Promise<void> {
  await myKeys();   // the record exists first
  const { fs, db } = await fb();
  await fs.setDoc!(fs.doc!(db, "pubkeys", me()), { find: on, at: fs.serverTimestamp!() }, { merge: true });
}

/* ---------- finding someone ---------- */
/** Who signed up with this email and uses the app (null: nobody, or they haven't opened the app since this version). */
export async function findPerson(email: string): Promise<Person | null> {
  const e = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error("Type their full email, like name@gmail.com.");
  const fn = await callable("whoIs", 20000);
  const r = (await fn({ email: e })).data as { uid?: string; name?: string } | null;
  if (!r?.uid) return null;
  if (r.uid === me()) throw new Error("That's you.");
  return { uid: r.uid, name: r.name || "Someone" };
}

/* ---------- the security code (owner, 10 Dec 2026) ---------- */
/**
 * A 12-digit code from the two accounts' public keys, the same on both phones. Compared once (in person, or on a
 * call), it proves nobody swapped a key in between: if it matches, only the two of you can open what you share.
 */
export async function securityCode(a: string, b: string): Promise<string> {
  const { fs, db } = await fb();
  const pub = async (u: string): Promise<string> => { const d = await fs.getDoc!(fs.doc!(db, "pubkeys", u)); if (!d.exists()) throw new Error("No key yet."); return (d.data() as { pub: string }).pub; };
  const [x, y] = [a, b].sort(), all = `${x}:${await pub(x!)}|${y}:${await pub(y!)}`;
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", TE.encode(`akhila-vrutta safety v1|${all}`)));
  let n = ""; for (let i = 0; n.length < 12; i++) n += String(((h[i]! << 8) | h[i + 1]!) % 10000).padStart(4, "0").slice(0, 4), i++;
  return `${n.slice(0, 4)} ${n.slice(4, 8)} ${n.slice(8, 12)}`;
}

/* ---------- sending ---------- */
/** Sends a request: what the other person needs, sealed for them; they get one notification. Returns its id. */
export async function sendRequest(to: Person, kind: ReqKind, ref: string, body: Record<string, unknown> & { what: string }): Promise<string> {
  const { fs, db } = await fb(), k = await myKeys();
  const pk = await fs.getDoc!(fs.doc!(db, "pubkeys", to.uid));
  if (!pk.exists()) throw new Error(`${to.name} needs to open the app once first.`);
  const rid = toB64(crypto.getRandomValues(new Uint8Array(15))).replace(/[+/=]/g, "x");
  const key = await pairKey(k.priv, (pk.data() as { pub: string }).pub, rid);
  const box = await seal(key, TE.encode(JSON.stringify({ ...body, name: (await fullName().catch(() => "")) || "Someone" })), aad(rid));
  await fs.setDoc!(fs.doc!(db, "requests", rid), { from: me(), to: to.uid, kind, ref, at: fs.serverTimestamp!(), epk: k.pubJ, box });
  void callable("reqNudge", 15000).then((fn) => fn({ id: rid })).catch(() => {});
  return rid;
}
/** Takes back a request not yet answered. */
export async function cancelRequest(rid: string): Promise<void> {
  const { fs, db } = await fb();
  await fs.deleteDoc!(fs.doc!(db, "requests", rid)).catch(() => {});
}

/* ---------- receiving ---------- */
const inbox = new Map<string, Incoming>(), outbox = new Map<string, Outgoing>();
const listeners = new Set<() => void>();
export const onRequests = (f: () => void): (() => void) => { listeners.add(f); return () => listeners.delete(f); };
export const incoming = (kind?: ReqKind): Incoming[] => [...inbox.values()].filter((r) => !kind || r.kind === kind).sort((a, b) => b.at - a.at);
/** Requests you sent that are still waiting (by what they're about: a loan share's id, a chat's home). */
export const outgoing = (kind?: ReqKind): Outgoing[] => [...outbox.values()].filter((r) => !kind || r.kind === kind);
let started = false;
/** Listens for requests to you and from you (after unlock). */
export async function startRequests(): Promise<void> {
  if (started || !ctx.store || !me()) return;
  started = true;
  try {
    const k = await myKeys(), { fs, db } = await fb(), col = fs.collection!(db, "requests");
    fs.onSnapshot!(fs.query!(col, fs.where!("to", "==", me())), async (qs: { docs: { id: string; data(): unknown }[] }) => {
      const now = new Map<string, Incoming>();
      for (const d of qs.docs) {
        const r = d.data() as ReqDoc;
        const known = inbox.get(d.id);
        if (known) { now.set(d.id, known); continue; }
        try {
          const body = JSON.parse(TD.decode(await open(await pairKey(k.priv, r.epk, d.id), r.box, aad(d.id)))) as Incoming["body"];
          now.set(d.id, { id: d.id, from: r.from, kind: r.kind, at: r.at?.toMillis() ?? Date.now(), body });
        } catch (e) { if (config().emulators) console.warn("request can't be opened", e); }
      }
      inbox.clear(); for (const [i, v] of now) inbox.set(i, v);
      listeners.forEach((f) => f());
    });
    fs.onSnapshot!(fs.query!(col, fs.where!("from", "==", me())), (qs: { docs: { id: string; data(): unknown }[] }) => {
      outbox.clear();
      for (const d of qs.docs) { const r = d.data() as ReqDoc; outbox.set(d.id, { id: d.id, to: r.to, kind: r.kind, ref: r.ref ?? "" }); }
      listeners.forEach((f) => f());
    });
  } catch (e) { started = false; console.warn("requests", e); }
}
/** Done with a request (accepted or declined): it's removed for both. */
export async function closeRequest(rid: string): Promise<void> {
  const { fs, db } = await fb();
  await fs.deleteDoc!(fs.doc!(db, "requests", rid));
  inbox.delete(rid);
  listeners.forEach((f) => f());
}
