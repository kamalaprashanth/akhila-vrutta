// The icons the Android app carries inside it (owner's choice, 29 Dec 2026: the app was 12 MB, nearly all of it the two
// icon sets). Kept: every 3D icon the app's own code names (the icons things start with and the ones guessed from a
// name). The rest of both sets load from the website the first time they're shown, and the phone keeps them.
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

/** An emoji's file name in sun/f: its code points without the "shown as a picture" mark (as app/sun/own.ts names it). */
export const emojiFile = (e) => [...e].map((c) => c.codePointAt(0).toString(16)).filter((c) => c !== "fe0f").join("-");

function sources(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (f !== "legacy") sources(p, out); } else if (p.endsWith(".ts")) out.push(readFileSync(p, "utf8"));
  }
  return out;
}
/** The 3D icons (sun/f file names) the app's code names. */
export function iconsHere(app = "app", have = new Set(readdirSync("static/sun/f").map((f) => f.replace(/\.webp$/, "")))) {
  const seg = new Intl.Segmenter("en", { granularity: "grapheme" }), out = new Set();
  for (const s of sources(app)) for (const { segment } of seg.segment(s)) {
    if (segment.charCodeAt(0) < 0x2000 && segment.length < 2) continue;
    const k = emojiFile(segment); if (have.has(k)) out.add(k);
  }
  return out;
}
/** Takes every icon the app doesn't carry out of a built copy; returns how many are kept. */
export function trimIcons(dist, here) {
  for (const f of readdirSync(join(dist, "sun/f"))) if (!here.has(f.replace(/\.webp$/, ""))) rmSync(join(dist, "sun/f", f));
  rmSync(join(dist, "sun/p"), { recursive: true, force: true });
  return here.size;
}
