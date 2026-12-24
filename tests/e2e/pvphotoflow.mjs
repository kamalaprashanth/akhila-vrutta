// Two of the owner's asks of 24 Dec 2026, in the real shell over the sample data, in both looks: photos at the PIN deleted
// several at a time (the private space's cloud is a stub, pv-stub.ts), and a swipe on Money's row of tabs.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const stub = resolve("tests/e2e/pv-stub.ts");
const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022",
  define: { __HEALTH__: "true" },
  plugins: [{ name: "pv", setup(b) { b.onResolve({ filter: /private\.ts$/ }, (a) => (/core/.test(a.path) || a.importer.includes("/core/") ? { path: stub } : undefined)); } }] })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>');
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/seed.json") return res.end("{}");
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/" || url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
  try { res.writeHead(200, { "content-type": T[extname(url)] ?? "application/octet-stream" }).end(await readFile(join("dist", normalize(url)))); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/shell.html`;
const browser = await chromium.launch(), errors = []; let failed = 0;
const ok = (c, what) => { if (c) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what}`); } };
for (const sun of [false, true]) {
  console.log(sun ? "The new look" : "Today's look");
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  if (sun) await ctx.addInitScript(() => localStorage.setItem("av.look", JSON.stringify({ on: true, sky: "dawn", color: "rose", city: "blr", calm: false })));
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(`${base}#/today`); await p.waitForTimeout(1200);
  await p.evaluate(() => { Object.assign(window.PV, { pin: true, open: true, active: "" }); location.hash = "#/private"; }); await p.waitForSelector("#pvSet");
  await p.click("#pvSet"); await p.click("#pvShotsAll"); await p.waitForSelector(".pvshots");
  const n = () => p.locator("[data-shot]").count(), txt = () => p.innerText("#pvSh"), shot = async (x) => { if (process.argv.includes("--shots")) await p.screenshot({ path: `test-results/${sun ? "sun" : "old"}-${x}.png` }); };
  ok(await n() === 9 && /9 photos/.test(await txt()) && /wrong PIN/.test(await txt()), "nine photos, each with its time and whether the PIN was right"); await shot("shots");
  ok(await p.evaluate(() => { const r = [...document.querySelectorAll("[data-shot]")].map((e) => e.getBoundingClientRect()); return r[0].top === r[2].top && r[3].top > r[0].top; }), "three in a row");
  await p.click("[data-shot] >> nth=1"); ok(!!(await p.$(".pvshot.one")), "a tap opens one, larger"); await p.click("#shBack"); ok(await n() === 9, "…and Back returns to all of them");
  await p.click("#shSel"); ok(await p.isDisabled("#shDel") && /0 selected/.test(await txt()), "Select: nothing ticked yet, so nothing to delete");
  for (const i of [2, 3, 5]) await p.click(`[data-shot] >> nth=${i}`);
  ok(/3 selected/.test(await txt()) && /Delete 3/.test(await p.innerText("#shDel")) && await p.locator('[data-shot][aria-pressed="true"]').count() === 3, "three ticked"); await shot("picked");
  await p.click("#shDel"); ok(await n() === 9 && /Delete 3 photos\?/.test(await txt()), "it asks once before deleting"); await shot("ask");
  await p.click("#shNo"); ok(await n() === 9 && /3 selected/.test(await txt()), "…Cancel keeps them, still ticked");
  const keep = await p.$$eval('[data-shot][aria-pressed="false"]', (l) => l.map((e) => e.dataset.shot));
  await p.click("#shDel"); await p.click("#shDel"); ok(JSON.stringify(await p.$$eval("[data-shot]", (l) => l.map((e) => e.dataset.shot))) === JSON.stringify(keep), "…and only those three go");
  await p.click("[data-shot] >> nth=0"); await p.click("#shDel"); await p.click("#shDel"); ok(await n() === 5, "one alone can still be deleted, from its large view");
  { const b = await p.locator("[data-shot] >> nth=1").boundingBox(); await p.mouse.move(b.x + 30, b.y + 30); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up(); ok(/1 selected/.test(await txt()), "press and hold starts selecting, with that one"); }
  await p.waitForTimeout(400); await p.click("#shAll"); ok(/5 selected/.test(await txt()), "Select all"); await p.click("#shAll"); ok(/0 selected/.test(await txt()), "…and none"); await p.click("#shAll");
  await p.click("#shDel"); await p.click("#shDel"); ok(await n() === 0 && /None yet/.test(await txt()), "all of them, at once");
  await p.click("#cx");
  // the row of tabs: a whole tab at a time
  await p.evaluate(() => { location.hash = "#/money/plan"; }); await p.waitForTimeout(700);
  const row = (dx) => p.evaluate((d) => { const b = document.querySelector("#subnav"), r = b.getBoundingClientRect(), t = (x) => new Touch({ identifier: 1, target: b, clientX: x, clientY: r.top + 10 }); b.dispatchEvent(new TouchEvent("touchstart", { touches: [t(200)], bubbles: true })); b.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [t(200 + d)], bubbles: true })); }, dx);
  const at = () => p.evaluate(() => location.hash);
  await row(-90); await p.waitForTimeout(400); ok(await at() === "#/money/accounts", "a left swipe on Money's row of tabs goes from Plan to Accounts");
  await row(90); await p.waitForTimeout(400); ok(await at() === "#/money/plan", "…and right goes back"); await row(15); await p.waitForTimeout(300); ok(await at() === "#/money/plan", "…a small slip does nothing");
  await ctx.close();
}
ok(!errors.length, `no errors ${errors.join("; ")}`);
await browser.close(); server.close(); console.log(failed ? `${failed} failed` : "pvphotoflow: all passed"); process.exit(failed ? 1 : 0);
