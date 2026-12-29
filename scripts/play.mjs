// Google Play, the part without the network (tests/unit/play.test.ts): one version goes to internal testing and to the closed
// test together, in one edit, sent for review (owner, 29 Dec 2026). Google cancels a review that's running when anything new is
// committed, unless told not to; so while one is running nothing is committed, and .github/workflows/play.yml tries again later
// with the newest version. That way a busy day's releases can't keep starting the review over.
const OPEN = new Set(["internal", "beta", "production"]);
const top = (t) => Math.max(0, ...(t?.releases ?? []).filter((r) => r.status !== "draft").flatMap((r) => (r.versionCodes ?? []).map(Number)));
/** The closed-testing tracks in use: "alpha" is Play's own, others are named by the owner. With none in use yet, "alpha". */
export function closedTracks(tracks) {
  const used = tracks.filter((t) => !OPEN.has(t.track) && !t.track.includes(":") && (t.releases ?? []).length).map((t) => t.track);
  return used.length ? used : ["alpha"];
}
/**
 * call(method, path, body?) reaches the app's edits; upload(editId) sends the bundle and gives its version code.
 * → { r: "sent" | "hand" | "review" | "have" | "internal", code, tracks }: sent for review; waiting for "Send for review" in Play
 * Console; not now, a review is running; already there; only internal testing took it (with why).
 */
export async function send({ call, upload, code, name }) {
  const attempt = async (closed) => {
    const edit = await call("POST", "/edits"), E = `/edits/${edit.id}`, drop = () => call("DELETE", E).catch(() => {});
    try {
      const all = (await call("GET", `${E}/tracks`)).tracks ?? [], tracks = closed ? ["internal", ...closedTracks(all)] : ["internal"];
      const need = tracks.filter((t) => top(all.find((x) => x.track === t)) < code);
      if (!need.length) { await drop(); return { r: "have", code, tracks }; }
      const there = ((await call("GET", `${E}/bundles`)).bundles ?? []).some((b) => Number(b.versionCode) === code);
      if (!there) { const got = Number(await upload(edit.id)); if (got !== code) throw new Error(`the bundle says ${got}, not ${code}`); }
      for (const t of need) await call("PUT", `${E}/tracks/${encodeURIComponent(t)}`, { track: t, releases: [{ name, versionCodes: [String(code)], status: "completed" }] });
      const wait = "changesInReviewBehavior=ERROR_IF_IN_REVIEW";
      try { await call("POST", `${E}:commit?${wait}`); return { r: closed ? "sent" : "internal", code, tracks: need }; }
      catch (e) { if (!/changesNotSentForReview/.test(e.message)) throw e; }
      await call("POST", `${E}:commit?changesNotSentForReview=true&${wait}`); return { r: "hand", code, tracks: need };
    } catch (e) {
      await drop();
      if (/ALREADY_IN_REVIEW|IN_REVIEW|in review/i.test(e.message)) return { r: "review", code, tracks: [] };
      throw e;
    }
  };
  // a review of the closed test needn't hold internal testing, which Google doesn't review (owner, 29 Dec 2026): tried alone, with
  // the same promise not to touch the running review. If Google says no to that too, all of it waits.
  try { const x = await attempt(true); if (x.r !== "review") return x; const i = await attempt(false).catch(() => x); return i.r === "review" ? x : { ...i, r: "internal", waits: true }; }
  catch (e) { const x = await attempt(false); return { ...x, why: e.message }; }   // the closed test refused it: internal testing still gets it
}
