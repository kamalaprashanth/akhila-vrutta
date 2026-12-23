// What a change does to the looks (Phase 5, approved 23 Dec 2026): compares the layout check's screenshots with those of
// the version on main, and makes one page with before, after and the changed parts marked. It never fails a run: a change
// can be wanted. It says what changed, so nothing changes without being seen.
//   node scripts/looks.mjs <before dir> <after dir> <out dir>
import { chromium } from "playwright";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [A, B, OUT] = process.argv.slice(2);
const say = (t) => { console.log(t); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${t}\n`); };
const pngs = (d) => (d && existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".png")).sort() : []);
const a = new Set(pngs(A)), b = pngs(B);
if (!a.size) { say("Looks: no screenshots of main's version to compare with."); process.exit(0); }
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(), page = await browser.newPage();
/** Pixels that differ by more than a shade, and the picture of `after` with them marked. */
const compare = (x, y) => page.evaluate(async ([p, q]) => {
  const img = async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); return i; }, i = await img(p), j = await img(q);
  const w = Math.max(i.width, j.width), h = Math.max(i.height, j.height), px = (im) => { const c = new OffscreenCanvas(w, h), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0); return g.getImageData(0, 0, w, h); };
  const m = px(i), n = px(j); let d = 0;
  for (let k = 0; k < m.data.length; k += 4) { const off = Math.abs(m.data[k] - n.data[k]) + Math.abs(m.data[k + 1] - n.data[k + 1]) + Math.abs(m.data[k + 2] - n.data[k + 2]) + Math.abs(m.data[k + 3] - n.data[k + 3]); if (off > 48) { d++; n.data[k] = 230; n.data[k + 1] = 30; n.data[k + 2] = 90; n.data[k + 3] = 255; } }
  if (!d) return { d: 0 };
  const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").putImageData(n, 0, 0); return { d, share: d / (w * h), pic: c.toDataURL("image/png").split(",")[1] };
}, [x, y]);
const changed = [], fresh = b.filter((f) => !a.has(f)), gone = [...a].filter((f) => !b.includes(f));
for (const f of b.filter((x) => a.has(x))) {
  const x = readFileSync(join(A, f)), y = readFileSync(join(B, f)); if (x.equals(y)) continue;
  const r = await compare(x.toString("base64"), y.toString("base64")); if (r.d < 12) continue;   // a few pixels: smoothing
  changed.push({ f, ...r }); for (const [n, buf] of [["before", x], ["after", y], ["marked", Buffer.from(r.pic, "base64")]]) writeFileSync(join(OUT, `${f.slice(0, -4)}.${n}.png`), buf);
}
await browser.close();
changed.sort((x, y) => y.share - x.share);
writeFileSync(join(OUT, "index.html"), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>What changed on the screens</title><style>body{font:15px system-ui;margin:24px;background:#f4f5f0;color:#10201b}section{margin:0 0 40px}div{display:flex;gap:12px;overflow-x:auto}figure{margin:0}img{width:300px;border:1px solid #ccc}</style><h1>${changed.length} screens changed</h1>${changed.map((c) => `<section><h2>${c.f.slice(0, -4)} · ${(c.share * 100).toFixed(2)}%</h2><div>${["before", "after", "marked"].map((n) => `<figure><figcaption>${n}</figcaption><img loading="lazy" src="${c.f.slice(0, -4)}.${n}.png"></figure>`).join("")}</div></section>`).join("")}`);
say(`### Looks: ${changed.length} of ${b.length} screens changed\n`);
if (changed.length) say(`Before and after are in the \`looks\` download of this run.\n\n${changed.slice(0, 40).map((c) => `- ${c.f.slice(0, -4)}: ${(c.share * 100).toFixed(2)}% of the picture`).join("\n")}${changed.length > 40 ? `\n- and ${changed.length - 40} more` : ""}`);
if (fresh.length) say(`\nNew: ${fresh.map((f) => f.slice(0, -4)).join(", ")}`);
if (gone.length) say(`\nNo longer there: ${gone.map((f) => f.slice(0, -4)).join(", ")}`);
