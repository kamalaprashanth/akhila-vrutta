/** The key two accounts share for one request (10 Dec 2026): ECDH P-256 between one's private key and the other's
    public key, then SHA-256 with the request's id, so each request has its own key. See core/requests.ts. */
import { aesKey, TE } from "./crypto.ts";

export const EC = { name: "ECDH", namedCurve: "P-256" } as const;
export async function pairKey(priv: CryptoKey, otherPubJ: string, rid: string): Promise<CryptoKey> {
  const pub = await crypto.subtle.importKey("jwk", JSON.parse(otherPubJ) as JsonWebKey, EC, false, []);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, priv, 256));
  const info = TE.encode(`akhila-vrutta request v1:${rid}`), all = new Uint8Array(bits.length + info.length);
  all.set(bits); all.set(info, bits.length);
  return aesKey(new Uint8Array(await crypto.subtle.digest("SHA-256", all)));
}
