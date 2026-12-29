// The icons the Android app carries (owner's choice, 29 Dec 2026): every icon the app's own code names stays inside, so
// what things start with shows without the internet; the rest load from the website, which lets the app have them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-expect-error a build script, without types
import { emojiFile, iconsHere } from "../../scripts/icons-here.mjs";
import { emojiFile as appEmojiFile, guess } from "../../app/sun/own.ts";
// @ts-expect-error a build script, without types
import { pagePolicy } from "../../scripts/app-csp.mjs";

const here = iconsHere() as Set<string>;

test("the build names icon files as the app does", () => {
  for (const e of ["📄", "❤️", "🏋️", "1️⃣", "🧑‍💻"]) assert.equal((emojiFile as (x: string) => string)(e), appEmojiFile(e));
});
test("every icon guessed from a name, and the usual fallbacks, are carried", () => {
  const names = ["call mom", "buy milk", "plants", "steps", "walk", "run", "yoga", "read", "gym", "sleep", "passport", "aadhaar", "degree", "insulin", "tablets", "blood test", "doctor", "eye", "dentist", "bp", "insurance", "tax", "sale deed", "bank", "card", "ac", "pest", "fridge", "washing", "water", "cleaning", "bike", "car", "house", "photo", "allergy", "report", "birthday", "address"];
  for (const n of names) assert.ok(here.has(appEmojiFile(guess(n))), `${n} → ${guess(n)} is carried`);
  assert.ok(here.has(appEmojiFile("📄")), "the fallback paper is carried");
  assert.ok(here.size >= 60 && here.size < 400, `a small set (${here.size})`);
});
test("the app may show the website's icons, and the website lets it", () => {
  assert.match((pagePolicy as () => string)(), /img-src[^;]*https:\/\/kp-akhila-vrutta\.web\.app/);
  const fb = JSON.parse(readFileSync("firebase.json", "utf8")) as { hosting: { headers: { source: string; headers: { key: string; value: string }[] }[] } };
  const sun = fb.hosting.headers.find((h) => h.source === "sun/@(f|p)/**")?.headers ?? [];
  assert.equal(sun.find((h) => h.key === "Access-Control-Allow-Origin")?.value, "*", "masks (the two-tone set) need it");
  assert.match(sun.find((h) => h.key === "Cache-Control")?.value ?? "", /max-age=31536000/);
});
