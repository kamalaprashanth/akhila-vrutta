// The splash pictures as WebP (29 Dec 2026): @capacitor/assets draws the purple gradient as a full-screen PNG for every
// screen density, upright and on its side, with the same again for dark mode — about 10 MB of the 14.5 MB app, as a
// gradient barely compresses in PNG. The same pictures as WebP are a few hundred KB; the look doesn't change.
//   node mobile/splash-webp.mjs [res folder]   (after capacitor-assets generate; sharp comes with @capacitor/assets)
import { createRequire } from "node:module";
import { readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const res = process.argv[2] ?? "mobile/android/app/src/main/res";
const req = createRequire(join(process.cwd(), "tools/package.json"));
const sharp = req(process.env.SHARP_FROM || "sharp");
let before = 0, after = 0, n = 0;
for (const dir of readdirSync(res).filter((d) => d.startsWith("drawable"))) {
  for (const f of readdirSync(join(res, dir)).filter((x) => /^splash\.png$/.test(x))) {
    const src = join(res, dir, f), out = join(res, dir, "splash.webp");
    before += statSync(src).size;
    await sharp(src).webp({ quality: 90, effort: 6 }).toFile(out);
    after += statSync(out).size; rmSync(src); n++;
  }
}
console.log(`splash: ${n} pictures, ${(before / 1e6).toFixed(2)} MB as PNG → ${(after / 1e6).toFixed(2)} MB as WebP`);
