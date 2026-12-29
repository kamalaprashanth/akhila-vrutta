// A private video, sealed in pieces, plays while it downloads through the service worker (11 Dec 2026): with its
// index at the start and at the end (as phone cameras often write it), and opens whole to the same bytes.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createHash, randomBytes } from "node:crypto";
import { closeSync, openSync, rmSync, writeSync } from "node:fs";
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
  if (u === "/") return res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><script type="module" src="/h.js"></script><video id="v" muted playsinline></video><input type="file" id="f">');
  if (u === "/h.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  if (u === "/pvsw.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(await readFile("static/pvsw.js"));
  if (u === "/up" || u === "/back") {   // Drive's upload address, and the opened file handed back
    const c = []; for await (const x of req) c.push(x); const b = Buffer.concat(c);
    if (u === "/back") { back.update(b); return res.writeHead(200).end(); }
    const [, a, z, t] = /bytes (\d+)-(\d+)\/(\d+)/.exec(req.headers["x-range"]).map(Number); if (a !== upAt || b.length !== z - a + 1) return res.writeHead(400).end(); upAt = z + 1;
    return upAt === t ? res.writeHead(200, { "content-type": "application/json" }).end('{"id":"F"}') : res.writeHead(308, { range: `bytes=0-${z}` }).end();
  }
  if (vids[u]) return res.writeHead(200, { "content-type": "video/mp4" }).end(await readFile(vids[u]));
  res.writeHead(404).end();
});
let upAt = 0; const back = createHash("sha256");
await new Promise((r) => server.listen(0, r));
// a real profile: a private one keeps its storage in memory, and runs out at about 450 MB
rmSync(`${dir}/profile`, { recursive: true, force: true });
const browser = await chromium.launchPersistentContext(`${dir}/profile`, { executablePath: "/usr/bin/google-chrome", args: ["--autoplay-policy=no-user-gesture-required", "--enable-precise-memory-info"] });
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
// a video over the old limit (30 Dec 2026): BIG_MB=1024 is the real thing (a few minutes); 130 MB here
{ const MB = Number(process.env.BIG_MB ?? 130), path = `${dir}/big.bin`, h = createHash("sha256"), fd = openSync(path, "w"); for (let i = 0; i < MB; i++) { const b = randomBytes(1048576); h.update(b); writeSync(fd, b); } closeSync(fd);
  await page.setInputFiles("#f", path); const t0 = Date.now(), r = await page.evaluate(() => window.big()); rmSync(path);
  ok(r.kept && r.size === MB * 1048576 && upAt === r.sealed && back.digest("hex") === h.digest("hex"), `${MB} MB: every piece kept and uploaded, and it opens to the same bytes (${r.steps} steps, ${Math.round((Date.now() - t0) / 1000)} s)`);
  console.log(`    (the page used at most ${Math.round(r.most / 1048576)} MB)`); if (MB >= 1000) ok(r.most < MB * 1048576 / 2, "…and never held it whole"); }
await browser.close(); server.close(); rmSync(`${dir}/profile`, { recursive: true, force: true });
console.log(failed ? `✗ ${failed} failed` : "streamflow: all passed");
process.exit(failed ? 1 : 0);
