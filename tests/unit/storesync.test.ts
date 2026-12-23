// Sync and start-up (review, 23 Dec 2026): a change being opened while the start-up bundle is saved isn't skipped next
// time, and a save the cloud refused isn't kept in the bundle. A pretend cloud; made-up records.
import { test } from "node:test";
import assert from "node:assert/strict";
Object.assign(globalThis, { window: globalThis, document: { addEventListener() {}, removeEventListener() {}, visibilityState: "visible" }, localStorage: { getItem: () => null, setItem() {} } });
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
const { Store } = await import("../../app/core/store.ts");
const { aesKey, sealJSON, rnd } = await import("../../app/core/crypto.ts");

type Any = any; // eslint-disable-line
const dek = await aesKey(rnd(32));
let listen: Any, refuse = false;
const no = Object.assign(new Error("denied"), { code: "permission-denied" });
const send = async (): Promise<void> => { if (refuse) throw no; };
const fs: Any = {
  collection: (_: unknown, ...p: string[]) => p.join("/"), doc: (_: unknown, ...p: string[]) => p.join("/"), getDocsFromCache: async () => ({ docs: [] }),
  Timestamp: { fromMillis: (n: number) => n }, where: () => 0, query: (c: unknown) => c, serverTimestamp: () => "ts", setDoc: send, updateDoc: send,
  onSnapshot: (_: unknown, f: Any) => { listen = f; f({ metadata: { fromCache: false }, docChanges: () => [] }); return () => {}; },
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
