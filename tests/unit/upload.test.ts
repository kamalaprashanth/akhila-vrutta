import { test } from "node:test";
import assert from "node:assert/strict";
import { sendSteps, UP_STEP } from "../../app/core/files.ts";
import { PV_MAX, PV_VIDEO, tooBig } from "../../app/core/private.ts";

/** A stand-in for Drive's upload address: keeps what arrives; `cut` drops the connection from that step on. */
function drive(total: number) {
  const got = new Uint8Array(total); let have = 0;
  const net = { cut: Infinity, puts: 0, starts: 0, forgot: false, got, have: () => have,
    start: async () => { net.starts++; have = 0; return "https://up/1"; },
    put: async (_u: string, range: string, body?: Blob): Promise<Response> => {
      if (net.forgot) { net.forgot = false; return new Response("", { status: 404 }); }
      const at = (): Response => new Response(null, { status: 308, headers: have ? { Range: `bytes=0-${have - 1}` } : {} });
      if (range.startsWith("bytes */")) return have === total ? Response.json({ id: "F1" }) : at();
      if (++net.puts > net.cut) throw new TypeError("no connection");
      const m = /bytes (\d+)-(\d+)\//.exec(range)!;
      assert.equal(Number(m[1]), have, "each step starts where Drive has got to");
      got.set(new Uint8Array(await body!.arrayBuffer()), have); have = Number(m[2]) + 1;
      return have === total ? Response.json({ id: "F1" }) : at();
    },
    fail: async (r: Response) => `said ${r.status}`, whole: async () => "WHOLE" };
  return net;
}
const bytes = (n: number): Uint8Array<ArrayBuffer> => { const b = new Uint8Array(n); for (let i = 0; i < n; i += 997) b[i] = i % 251; return b; };
const spot = () => { let at = ""; return { get: () => at, set: (x: string) => { at = x; } }; };

test("a big upload cut short carries on from where it stopped, whole and in order (24 Dec 2026)", async () => {
  const b = bytes(5 * UP_STEP + 123), net = drive(b.length), sp = spot(), seen: number[] = [];
  net.cut = 2;
  await assert.rejects(sendSteps(b, net, (s) => seen.push(s), sp), /couldn't be reached/);
  assert.equal(net.have(), 2 * UP_STEP); assert.ok(sp.get());
  net.cut = Infinity;
  assert.equal(await sendSteps(b, net, (s) => seen.push(s), sp), "F1");
  assert.equal(net.starts, 1, "not started again");
  assert.deepEqual(net.got, b); assert.equal(sp.get(), "");
  assert.equal(seen.at(-1), b.length); assert.deepEqual([...seen].sort((x, y) => x - y), seen, "the ring only moves forward");
});
test("an upload Drive has forgotten starts afresh; one that had all arrived isn't sent twice", async () => {
  const b = bytes(UP_STEP + 5), net = drive(b.length), sp = spot();
  sp.set("https://up/old"); net.forgot = true;
  assert.equal(await sendSteps(b, net, undefined, sp), "F1"); assert.equal(net.starts, 1); assert.deepEqual(net.got, b);
  sp.set("https://up/1"); const n = net.puts;
  assert.equal(await sendSteps(b, net, undefined, sp), "F1"); assert.equal(net.puts, n);
});
test("a video over the limit says its size and what to do", () => {
  assert.equal(PV_MAX, 100 * 1048576); assert.equal(PV_VIDEO, 1024 * 1048576);
  assert.match(tooBig("trip.mp4", 1300 * 1048576), /^Not sent: trip\.mp4 is 1\.27 GB, and the most is 1 GB for a video\./);
  assert.match(tooBig("scan.pdf", 143 * 1048576, false), /^Not sent: scan\.pdf is 143 MB, and the most is 100 MB\./);
});

test("a big one is read in parts and goes in longer steps, in order; cut short, it carries on", async () => {
  const total = 130 * UP_STEP + 77, net = drive(total), sp = spot(); let most = 0; const want = bytes(total);
  const src = { byteLength: total, read: async (a: number, z: number) => { most = Math.max(most, z - a); return want.slice(a, z); } };
  net.cut = 5; await assert.rejects(sendSteps(src, net, undefined, sp), /couldn't be reached/); assert.ok(net.have() > 5 * UP_STEP); net.cut = Infinity;
  assert.equal(await sendSteps(src, net, undefined, sp), "F1"); assert.equal(net.starts, 1); assert.ok(most <= 8 * UP_STEP && net.puts < 40); assert.equal(Buffer.compare(net.got, want), 0);
});
