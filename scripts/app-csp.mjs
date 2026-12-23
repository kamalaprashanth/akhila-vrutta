// The website's Content-Security-Policy (firebase.json), put into the Android app's pages too (23 Dec 2026, Phase 2
// review): the app is served from inside the phone, so it never gets the website's headers. Same list for both, so a
// page can't run a script that isn't the app's own.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The policy as a page's own tag (a tag can't carry frame-ancestors; only a header can). */
export function pagePolicy(firebaseJson = JSON.parse(readFileSync("firebase.json", "utf8"))) {
  const v = firebaseJson.hosting.headers.flatMap((h) => h.headers).find((h) => h.key === "Content-Security-Policy")?.value;
  if (!v) throw new Error("firebase.json has no Content-Security-Policy");
  return v.split(";").map((x) => x.trim()).filter((x) => x && !x.startsWith("frame-ancestors")).join("; ");
}
/** Puts the policy first in the page's head, before anything that could load. */
export function withPolicy(html, policy = pagePolicy()) {
  const tag = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
  const s = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/gi, "");
  const at = /<meta charset="?[^>]*>/i.exec(s) ?? /<head[^>]*>/i.exec(s) ?? /<!doctype html>/i.exec(s);
  if (!at) throw new Error("no place for the policy in the page");
  return s.slice(0, at.index + at[0].length) + tag + s.slice(at.index + at[0].length);
}
/** Every page in a folder (its top level). */
export function policyInto(dir) {
  const pages = readdirSync(dir).filter((f) => f.endsWith(".html"));
  for (const f of pages) writeFileSync(join(dir, f), withPolicy(readFileSync(join(dir, f), "utf8")));
  return pages.length;
}
