import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { emojiFile, guess, ownTile, TINTS, withLook } from "../../app/sun/own.ts";
import { ICONS, STARTERS } from "../../app/modules/habits/data.ts";

const src = readFileSync("app/sun/own.ts", "utf8"), sets = JSON.parse(readFileSync("static/sun/icons.json", "utf8")) as { f: string[][]; p: string[][] };
test("every icon in the picker has its picture", () => {
  assert.ok(sets.f.length > 1500 && sets.p.length > 1500);
  for (const [k] of sets.f) assert.ok(existsSync(`static/sun/f/${k}.webp`), String(k));
  for (const [k] of sets.p) assert.ok(existsSync(`static/sun/p/${k}.svg`), String(k));
});
test("every icon the app picks by itself, and today's habit icons, are in the 3D set", () => {
  const used = [...src.matchAll(/\/i?, "([^"]+)"\]/g)].map((m) => m[1]!);
  assert.ok(used.length > 40);
  for (const e of [...used, ...ICONS, ...STARTERS.map((s) => (s as { icon?: string }).icon ?? "💧"), "🧑", "📄", "🪷", "🔌", "🔧", "✅", "🏠", "🚗", "🛵", "🏍️", "🛡️", "💳", "🏦", "🪪", "📈", "💊", "🗓️", "📁", "📋", "⏰"]) assert.ok(existsSync(`static/sun/f/${emojiFile(e)}.webp`), `${e} ${emojiFile(e)}`);
});
test("a name finds an icon that fits", () => {
  assert.equal(guess("Passport"), "🛂"); assert.equal(guess("AC service"), "❄️"); assert.equal(guess("Pest control"), "🐜"); assert.equal(guess("Something else", "📋"), "📋");
});
test("a picked look is kept on the thing, and nothing odd gets into the page", () => {
  const r = withLook({ id: "a", icon: "🚶", pic: "p:drop" } as { id: string; icon?: string; pic?: string; tint?: string }, { icon: "💧", tint: "ocean" });
  assert.deepEqual(r, { id: "a", icon: "💧", tint: "ocean" });
  assert.match(ownTile({ pic: "p:drop", tint: "teal" }, "📄"), /\/sun\/p\/drop\.svg/);
  assert.doesNotMatch(ownTile({ pic: 'p:x");background:url(//bad', tint: "nope" }, "📄"), /bad|nope/);
  assert.ok(TINTS.length === 10);
});
