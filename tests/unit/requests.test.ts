// Requests (10 Dec 2026): what one account seals for another opens only with the other's key, for that request.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EC, pairKey } from "../../app/core/pairkey.ts";
import { open, seal, TD, TE } from "../../app/core/crypto.ts";

const pair = async (): Promise<{ priv: CryptoKey; pubJ: string }> => {
  const k = await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
  const j = await crypto.subtle.exportKey("jwk", k.publicKey);
  return { priv: k.privateKey, pubJ: JSON.stringify({ kty: j.kty, crv: j.crv, x: j.x, y: j.y }) };
};

test("a request sealed by one account opens for the other, and for nobody else", async () => {
  const a = await pair(), b = await pair(), c = await pair();
  const box = await seal(await pairKey(a.priv, b.pubJ, "r1"), TE.encode('{"what":"DPL","key":"k"}'), "req/r1");
  assert.equal(TD.decode(await open(await pairKey(b.priv, a.pubJ, "r1"), box, "req/r1")), '{"what":"DPL","key":"k"}');
  await assert.rejects(open(await pairKey(c.priv, a.pubJ, "r1"), box, "req/r1"));
  await assert.rejects(open(await pairKey(b.priv, a.pubJ, "r2"), box, "req/r1"), "another request's key doesn't open it");
});
