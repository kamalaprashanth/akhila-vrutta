// A private video, sealed in pieces, plays while it downloads through the service worker (11 Dec 2026): with its
// index at the start and at the end (as phone cameras often write it), and opens whole to the same bytes.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const js = (await build({ entryPoints: ["tests/e2e/stream-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
import { execFileSync } from "node:child_process";
import { mkdirSync, existsSync } from "node:fs";
// two 20-second videos made here (ffmpeg): the index at the end, as phone cameras often write it, and at the start
const dir = "test-results/stream"; mkdirSync(dir, { recursive: true });
try {
  if (!existsSync(`${dir}/end.mp4`)) execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "20", "-c:v", "libx264", "-preset", "ultrafast", "-b:v", "6M", "-maxrate", "6M", "-bufsize", "6M", "-c:a", "aac", "-pix_fmt", "yuv420p", `${dir}/end.mp4`]);
  if (!existsSync(`${dir}/start.mp4`)) execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", `${dir}/end.mp4`, "-c", "copy", "-movflags", "+faststart", `${dir}/start.mp4`]);
} catch { console.log("streamflow: skipped (no ffmpeg here)"); process.exit(0); }
const vids = { "/end.mp4": `${dir}/end.mp4`, "/start.mp4": `${dir}/start.mp4` };
const server = createServer(async (req, res) => {
  const u = (req.url ?? "/").split("?")[0];
  if (u === "/") return res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><script type="module" src="/h.js"></script><video id="v" muted playsinline></video>');
  if (u === "/h.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  if (u === "/pvsw.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(await readFile("static/pvsw.js"));
  if (vids[u]) return res.writeHead(200, { "content-type": "video/mp4" }).end(await readFile(vids[u]));
  res.writeHead(404).end();
});
await new Promise((r) => server.listen(0, r));
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
let failed = 0;
const ok = (c, m) => { console.log(`  ${c ? "✓" : "✗"} ${m}`); if (!c) failed++; };
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => typeof window.run === "function");
for (const [name, path] of [["index at the start", "/start.mp4"], ["index at the end", "/end.mp4"]]) {
  const r = await page.evaluate(async (p) => window.run(p, 1200), path);
  ok(r.same, `${name}: ${r.n} pieces open back to the same bytes`);
  ok(r.ok, `${name}: the service worker is ready`);
  const t0 = Date.now();
  await page.evaluate((u) => { const v = document.querySelector("#v"); v.src = u; void v.play(); }, r.u);
  const startedAt = await page.waitForFunction(() => document.querySelector("#v").currentTime > 0 ? window.now() : 0, null, { timeout: 60000, polling: 50 }).then((h) => h.jsonValue(), () => 0);
  const secs = (Date.now() - t0) / 1000, got = await page.evaluate(() => window.fetchedCount());
  ok(!!startedAt, `${name}: plays after ${secs.toFixed(1)} s (each piece takes 1.2 s to arrive, 6 at a time)`);
  await page.waitForTimeout(4000);
  const last = await page.evaluate(() => window.lastAt());
  ok(startedAt && startedAt < last, `${name}: playing started before the last piece arrived (${got} of ${r.n} fetched at the start)`);
  await page.evaluate(() => { const v = document.querySelector("#v"); v.currentTime = 15; });
  const sought = await page.waitForFunction(() => { const v = document.querySelector("#v"); return v.currentTime >= 15 && v.readyState >= 2; }, null, { timeout: 20000 }).then(() => true, () => false);
  ok(sought, `${name}: jumping ahead to 0:15 works`);
}
await browser.close(); server.close();
console.log(failed ? `✗ ${failed} failed` : "streamflow: all passed");
process.exit(failed ? 1 : 0);
