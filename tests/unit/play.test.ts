// Google Play: a version goes to internal and closed testing together, and never starts a running review over (29 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
const lib = "../../scripts/play.mjs", { send, closedTracks } = (await import(lib)) as { send: (o: object) => Promise<{ r: string; tracks: string[]; why?: string }>; closedTracks: (t: object[]) => string[] };
type T = { track: string; releases?: { status: string; versionCodes?: string[] }[] };
const rel = (n: number, status = "completed"): { status: string; versionCodes: string[] }[] => [{ status, versionCodes: [String(n)] }];
/** A made-up Play: edits are thrown away unless committed. */
function play(tracks: T[], o: { review?: boolean; reviewAll?: boolean; hand?: boolean; no?: string } = {}) {
  const S = { live: structuredClone(tracks), log: [] as string[], uploads: 0 }; let ed: T[] | null = null;
  const call = async (m: string, p: string, b?: T): Promise<unknown> => {
    S.log.push(`${m} ${p}`);
    if (p === "/edits") { ed = structuredClone(S.live); return { id: "e" }; } if (m === "DELETE") { ed = null; return {}; }
    if (p.endsWith("/tracks")) return { tracks: ed }; if (p.endsWith("/bundles")) return { bundles: [] };
    if (m === "PUT") { if (o.no === b!.track) throw new Error("403 no permission"); ed = [...ed!.filter((t) => t.track !== b!.track), b!]; return b; }
    assert.match(p, /ERROR_IF_IN_REVIEW/, "never cancels a review");
    if (o.review && (o.reviewAll !== false || at({ live: ed! }, "alpha") !== at({ live: S.live }, "alpha"))) throw new Error("400 CHANGES_ALREADY_IN_REVIEW"); if (o.hand && !/changesNotSentForReview=true/.test(p)) throw new Error("400 Please set the query parameter changesNotSentForReview to true");
    S.live = ed!; ed = null; return {};
  };
  return { S, go: (code: number) => send({ call, upload: async () => { S.uploads++; return code; }, code, name: `1.${code}` }) };
}
const at = (S: { live: T[] }, t: string): string | undefined => S.live.find((x) => x.track === t)?.releases?.[0]?.versionCodes?.[0];
test("both tracks get the version, in one edit", async () => {
  const p = play([{ track: "internal", releases: rel(5) }, { track: "alpha", releases: rel(3) }, { track: "production" }]), x = await p.go(6);
  assert.equal(x.r, "sent"); assert.equal(at(p.S, "internal"), "6"); assert.equal(at(p.S, "alpha"), "6"); assert.equal(at(p.S, "production"), undefined); assert.equal(p.S.uploads, 1); assert.equal((await p.go(6)).r, "have"); assert.equal(p.S.uploads, 1, "nothing is sent twice");
  assert.equal((await p.go(4)).r, "have", "an older version never replaces a newer one");
});
test("a closed test with the owner's own name; never open testing or production", () => {
  assert.deepEqual(closedTracks([{ track: "internal", releases: rel(1) }, { track: "alpha" }, { track: "Family", releases: rel(1) }, { track: "beta", releases: rel(1) }, { track: "production", releases: rel(1) }, { track: "wear:x", releases: rel(1) }]), ["Family"]);
  assert.deepEqual(closedTracks([{ track: "internal" }]), ["alpha"]);
});
test("while a review runs nothing changes; when it's done the newest goes", async () => {
  const T0: T[] = [{ track: "internal", releases: rel(5) }, { track: "alpha", releases: rel(5) }], o = { review: true }, p = play(T0, o);
  assert.equal((await p.go(6)).r, "review"); assert.deepEqual(p.S.live, T0); o.review = false; assert.equal((await p.go(8)).r, "sent"); assert.equal(at(p.S, "alpha"), "8");
});
test("a review of the closed test doesn't hold internal testing, when Google allows that", async () => {
  const o = { review: true, reviewAll: false }, p = play([{ track: "internal", releases: rel(5) }, { track: "alpha", releases: rel(5) }], o), x = await p.go(6);
  assert.equal(x.r, "internal"); assert.equal(at(p.S, "internal"), "6"); assert.equal(at(p.S, "alpha"), "5"); o.review = false; assert.equal((await p.go(6)).r, "sent"); assert.equal(at(p.S, "alpha"), "6");
});
test("when Google wants it sent by hand it says so, and a refused closed test still leaves internal testing", async () => {
  const h = play([{ track: "alpha", releases: rel(1) }], { hand: true }); assert.equal((await h.go(2)).r, "hand"); assert.equal(at(h.S, "alpha"), "2");
  const n = play([{ track: "alpha", releases: rel(1) }], { no: "alpha" }), x = await n.go(2); assert.equal(x.r, "internal"); assert.match(x.why!, /no permission/); assert.equal(at(n.S, "internal"), "2"); assert.equal(at(n.S, "alpha"), "1");
});
