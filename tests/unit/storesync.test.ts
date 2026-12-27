// Sync and start-up (review, 23 Dec 2026): a change being opened while the start-up bundle is saved isn't skipped next
// time, and a save the cloud refused isn't kept in the bundle. A pretend cloud; made-up records.
import { test } from "node:test";
import assert from "node:assert/strict";
Object.assign(globalThis, { window: globalThis, document: { addEventListener() {}, removeEventListener() {}, visibilityState: "visible" }, localStorage: { getItem: () => null, setItem() {} } });
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
const { Store, fetchEarly } = await import("../../app/core/store.ts");
const { aesKey, sealJSON, rnd } = await import("../../app/core/crypto.ts");

type Any = any; // eslint-disable-line
const dek = await aesKey(rnd(32));
let listen: Any, refuse = false;
const no = Object.assign(new Error("denied"), { code: "permission-denied" });
const send = async (): Promise<void> => { if (refuse) throw no; };
const fs: Any = {
  collection: (_: unknown, ...p: string[]) => p.join("/"), doc: (_: unknown, ...p: string[]) => p.join("/"), getDocsFromCache: async () => ({ docs: [] }),
  Timestamp: { fromMillis: (n: number) => n }, where: () => 0, query: (c: unknown) => c, serverTimestamp: () => "ts", setDoc: send, updateDoc: send,
  onSnapshot: (_: unknown, _o: Any, f: Any) => { listen = f; f({ metadata: { fromCache: false }, docChanges: () => [] }); return () => {}; },
  writeBatch: () => ({ set() {}, update() {}, delete() {}, commit: send }),
};
const names = await crypto.subtle.importKey("raw", rnd(32), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const open = async (bundle: Any, hashed = false): Promise<Any> => {
  const s: Any = new (Store as Any)({ fs, db: {} }, "home", "u", dek, ["txns"]);
  if (hashed) s.hk = names;
  s.loadSnap = async () => bundle;
  await s.start();
  clearTimeout(s.snapTimer);
  return s;
};
const saved = (s: Any): Any => { clearTimeout(s.snapTimer); return structuredClone(s.bundle()); };
const change = async (id: string, at: number, note: string): Promise<Any> => { const d = await sealJSON(dek, { id, note }, `txns/${id}`); return { type: "added", doc: { id, data: () => ({ ...d, at: { toMillis: () => at }, by: "x" }) } }; };
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 30));

test("the bundle saved while changes are being opened doesn't count them as seen", async () => {
  const s = await open(null), a = await change("a", 5000, "one"), b = await change("b", 6000, "two");
  const p = listen({ metadata: { fromCache: false }, docChanges: () => [a, b] });
  const mid = saved(s);
  assert.equal(mid.colls.txns.length, 0);
  assert.ok(mid.cur.txns < 5000, `next time asks from before the first of them (${mid.cur.txns})`);
  await p;
  const end = saved(s);
  assert.equal(end.colls.txns.length, 2);
  assert.equal(end.cur.txns, 6000);
});

for (const hashed of [false, true]) {
  test(`a refused save isn't in the bundle: new, changed and deleted (${hashed ? "scrambled" : "plain"} names)`, async () => {
    refuse = false;
    const s = await open(null, hashed); let told = 0; s.onWriteError(() => { told++; });
    s.writeMany([{ c: "txns", id: "old", r: { id: "old", amount: 1 } }, { c: "txns", id: "gone", r: { id: "gone", amount: 7 } }]); await settle();
    refuse = true;
    s.writeMany([{ c: "txns", id: "new", r: { id: "new", amount: 5 } }]);
    void s.put("txns", { id: "old", amount: 2 }); await settle();
    void s.put("txns", { id: "old", amount: 3 }); void s.remove("txns", "gone"); await settle();
    assert.ok(told >= 3);
    assert.equal(s.get("txns", "old").amount, 3, "still on screen until the app closes");
    const s2 = await open(saved(s), hashed);
    assert.equal(s2.get("txns", "new"), undefined);
    assert.equal(s2.get("txns", "old").amount, 1);
    assert.equal(s2.get("txns", "gone").amount, 7);
    if (hashed) assert.ok(!s2.hashed.has("txns/new"), "no scrambled name kept for a record that isn't in the cloud");
    // saved again, and accepted: kept
    refuse = false;
    void s.put("txns", { id: "old", amount: 4 }); await settle();
    assert.equal((await open(saved(s), hashed)).get("txns", "old").amount, 4);
  });
}

test("opening at once: the device's own data is there before the cloud answers, and what waits for the cloud waits", async () => {
  const quiet = fs.onSnapshot; let hear: Any; fs.onSnapshot = (_: unknown, _o: Any, f: Any) => { hear = f; return () => {}; };
  try {
    const make = (): Any => { const s: Any = new (Store as Any)({ fs, db: {} }, "home", "u", dek, ["txns"]); return s; };
    const s = make(); s.loadSnap = async () => ({ v: 1, colls: { txns: [{ id: "a", amount: 1 }] }, cur: { txns: 1000 } });
    await s.start(undefined, true); clearTimeout(s.snapTimer);
    assert.equal(s.get("txns", "a").amount, 1);
    assert.deepEqual([s.answered, s.caughtUp], [false, false]);
    let told = 0; s.subscribe(() => { told++; });
    // first what this device had (still being opened when the cloud says there's nothing more), then the cloud's word
    const p = hear({ metadata: { fromCache: true }, docChanges: () => [late] });
    void hear({ metadata: { fromCache: false }, docChanges: () => [] });
    assert.equal(s.answered, false, "not caught up while a change is still being opened");
    await p; await settle();
    assert.equal(s.get("txns", "b").note, "late"); assert.ok(told >= 2, "the screen hears about it");
    assert.deepEqual([s.answered, s.caughtUp], [true, true]);
    // nothing on the device: it waits, as before
    const e = make(); e.loadSnap = async () => null; let open = false; void e.start(undefined, true).then(() => { open = true; }); await settle();
    assert.equal(open, false); void hear({ metadata: { fromCache: false }, docChanges: () => [] }); await settle();
    assert.equal(open, true); clearTimeout(e.snapTimer);
  } finally { fs.onSnapshot = quiet; }
});
const late = await change("b", 7000, "late");

test("what's newer, asked for while the lock is on screen, is there when the store opens (28 Dec 2026)", async () => {
  const quiet = fs.onSnapshot, ls = (globalThis as Any).localStorage, asked: { from: number; f: Any; off: boolean }[] = [];
  let from = 0; fs.where = (_a: Any, _b: Any, n: number) => { from = n; return 0; };
  fs.onSnapshot = (_: unknown, _o: Any, f: Any) => { const x = { from, f, off: false }; asked.push(x); return () => { x.off = true; }; };
  const kept = new Map<string, string>(); (globalThis as Any).localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  const make = (cur: number): Any => { const s: Any = new (Store as Any)({ fs, db: {} }, "home", "u", dek, ["txns"]); s.loadSnap = async () => ({ v: 1, colls: { txns: [{ id: "a", amount: 1 }] }, cur: { txns: cur } }); return s; };
  try {
    await fetchEarly("home", { fs, db: {} } as Any); assert.equal(asked.length, 0, "nothing known yet: nothing asked");
    kept.set("av.cur.home", JSON.stringify({ txns: 1000 }));
    await fetchEarly("home", { fs, db: {} } as Any); await fetchEarly("home", { fs, db: {} } as Any); assert.equal(asked.length, 1, "asked once"); assert.equal(asked[0]!.from, 1000);
    asked[0]!.f({ metadata: { fromCache: false }, docChanges: () => [late] });   // answered before the fingerprint
    const s = make(1000); await s.start(undefined, true); await s.whenAnswered; clearTimeout(s.snapTimer);
    assert.equal(asked.length, 1, "not asked again"); assert.equal(s.get("txns", "b").note, "late"); assert.equal(s.answered, true); assert.equal(saved(s).cur.txns, 7000);
    asked[0]!.f({ metadata: { fromCache: false }, docChanges: () => [again] }); await settle(); assert.equal(s.get("txns", "c").note, "again", "it goes on from there");
    s.close(); assert.equal(asked[0]!.off, true, "and stops when the store closes");
    // asked from later than the saved copy has: it could miss something, so it's asked again
    kept.set("av.cur.home", JSON.stringify({ txns: 9000 })); await fetchEarly("home", { fs, db: {} } as Any);
    const t = make(1000); await t.start(undefined, true); clearTimeout(t.snapTimer); assert.equal(asked.length, 3); assert.deepEqual([asked[1]!.off, asked[2]!.from], [true, 1000]); t.close();
  } finally { fs.onSnapshot = quiet; fs.where = () => 0; (globalThis as Any).localStorage = ls; }
});
const again = await change("c", 8000, "again");
