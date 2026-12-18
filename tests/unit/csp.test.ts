// The website's Content-Security-Policy (18 Dec 2026): chat videos and voice notes play from blob: links (opened
// whole after decrypting) and from /pvstream/ (the service worker). Without media-src the default ('self') blocked
// every blob: video on the website, while the phone app (no such header) played them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("CSP lets the website play decrypted media", () => {
  const fb = JSON.parse(readFileSync("firebase.json", "utf8")) as { hosting: { headers: { source: string; headers: { key: string; value: string }[] }[] } };
  const csp = fb.hosting.headers.flatMap((h) => h.headers).find((h) => h.key === "Content-Security-Policy")!.value;
  const media = csp.split(";").map((x) => x.trim()).find((x) => x.startsWith("media-src"));
  assert.ok(media, "a media-src rule");
  assert.ok(media.includes("'self'") && media.includes("blob:"), media);
  assert.ok(!/media-src[^;]*\*/.test(csp), "no wildcard");
});
