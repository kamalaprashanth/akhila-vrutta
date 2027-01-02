// Two of the owner's asks of 24 Dec 2026, in the real shell over the sample data: photos at the PIN deleted
// several at a time (the private space's cloud is a stub, pv-stub.ts), and a swipe on Money's row of tabs.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const stub = resolve("tests/e2e/pv-stub.ts");
const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022",
  define: { __HEALTH__: "true" },
  plugins: [{ name: "act", setup(b) {   // the activity log's files, made up: what's listed and deleted
    b.onResolve({ filter: /core\/activity\.ts$|^\.\/activity\.ts$/ }, (a) => (a.namespace === "act" ? undefined : { path: resolve("app/core/activity.ts"), namespace: "act" }));
    b.onLoad({ filter: /.*/, namespace: "act" }, () => ({ loader: "ts", resolveDir: resolve("app/core"), contents: `export * from ${JSON.stringify(resolve("app/core/activity.ts"))}; let L = Array.from({ length: 6 }, (_, i) => ({ id: "a" + i, name: "a", made: Date.now() - i * 9 * 3600e3, size: 90000 + i * 7000 }));
      export const actAvailable = () => true, actOn = () => true, currentLog = () => "a0", flushActivity = async () => {}, startActivity = () => {}, notePrivate = () => {}, listLogs = async () => L, deleteLog = async (id: string) => { L = L.filter((x) => x.id !== id); };` })); } }, { name: "pv", setup(b) { b.onResolve({ filter: /private\.ts$/ }, (a) => (/core/.test(a.path) || a.importer.includes("/core/") ? { path: stub } : undefined)); } }] })).outputFiles[0].text;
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
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(`${base}#/today`); await p.waitForTimeout(1200);
  await p.evaluate(() => { Object.assign(window.PV, { pin: true, open: true, active: "" }); location.hash = "#/private"; }); await p.waitForSelector("#pvSet");
  await p.click("#pvSet"); await p.click("#pvShotsAll"); await p.waitForSelector(".pvshots");
  const n = () => p.locator("[data-shot]").count(), txt = () => p.innerText("#pvSh"), shot = async (x) => { if (process.argv.includes("--shots")) await p.screenshot({ path: `test-results/pv-${x}.png` }); };
  ok(await n() === 9 && /9 photos/.test(await txt()) && /wrong PIN/.test(await txt()), "nine photos, each with its time and whether the PIN was right"); await shot("shots");
  ok(await p.evaluate(() => { const r = [...document.querySelectorAll("[data-shot]")].map((e) => e.getBoundingClientRect()); return r[0].top === r[2].top && r[3].top > r[0].top; }), "three in a row");
  await p.click("[data-shot] >> nth=1"); ok(!!(await p.$(".pvshot.one")), "a tap opens one, larger"); await p.click("#shBack"); ok(await n() === 9, "…and Back returns to all of them");
  await p.click("#shAll"); ok(/9 selected/.test(await txt()), "Select all in one tap"); await p.click("#shNo");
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
  // a chat's photos, videos and files: Select in sight
  await p.evaluate(() => { Object.assign(window.PV, { active: "r1", media: true }); location.hash = "#/today"; }); await p.waitForTimeout(300); await p.evaluate(() => { location.hash = "#/private"; }); await p.waitForTimeout(500);
  await p.click("#pvMenu"); await p.click("#pvMedia"); await p.waitForSelector("#pvMSelOn"); const m = () => p.locator("[data-item]").count(), all = await m(); await shot("media");
  await p.click("#pvMSelAll"); ok(new RegExp(`${all} selected`).test(await p.innerText(".pvsel")), "a chat's photos: Select all in one tap"); await p.click("#pvMSelX");
  await p.fill("#pvMQ", "img"); await p.waitForTimeout(300); const few = await m(); await p.click("#pvMSelAll"); ok(few < all && new RegExp(`${few} selected`).test(await p.innerText(".pvsel")), "…with a search, only what's shown"); await p.click("#pvMSelX"); await p.fill("#pvMQ", ""); await p.waitForTimeout(300);
  await p.click("#pvMSelOn"); ok(/0 selected/.test(await p.innerText(".pvsel")) && await p.isDisabled("#pvMSelDel"), "a chat's photos: Select, nothing ticked yet");
  await p.click("[data-item] >> nth=0"); await p.click("[data-item] >> nth=1"); ok(/2 selected/.test(await p.innerText(".pvsel")) && await p.locator("[data-item].picked").count() === 2, "…two ticked"); await p.waitForTimeout(300); await shot("media-picked");
  await p.click("#pvMSelDel"); await p.click("#cy"); await p.waitForTimeout(400); ok(await m() === all - 2 && !(await p.$(".pvsel")), `…and deleted together (${all} to ${await m()})`);
  // the phone locks with a photo or a video open: it's gone at once, and still gone on coming back (2 Jan 2027)
  await p.evaluate(() => { location.hash = "#/today"; }); await p.waitForTimeout(300); await p.evaluate(() => { Object.assign(window.PV, { open: true, active: "r1", media: true }); location.hash = "#/private"; }); await p.waitForTimeout(500);
  await p.click("#pvMenu"); await p.click("#pvMedia"); await p.waitForSelector("#pvMSelOn");
  const lock = (h) => p.evaluate((v) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => v }); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (v ? "hidden" : "visible") }); document.dispatchEvent(new Event("visibilitychange")); }, h);
  for (const k of [0, 1]) { await p.click(`[data-item] >> nth=${k}`); await p.waitForSelector("#pvFull"); await lock(true); const gone = !(await p.$("#pvFull")); await lock(false); await p.waitForTimeout(300); ok(gone && !(await p.$("#pvFull")), `locking the phone hides ${k ? "the next one too" : "what's open"}, and it stays hidden after unlocking`); }
  // the activity log: in Admin's list, and Select in sight
  await p.evaluate(() => { localStorage.setItem("av.own.u1", "1"); localStorage.removeItem("av.admin.more"); CTX.session = { uid: "u1", home: "u1" }; CTX.store.own ??= () => []; location.hash = "#/settings/admin"; }); await p.waitForSelector("#acOpen");
  ok(!(await p.$('#adCard a[href$="/pv"]')), "Admin lists the Activity log without the 7 taps; Private space stays hidden"); await p.click("#acOpen"); await p.waitForSelector(".acrow"); await p.waitForTimeout(300); await shot("act");
  const l = () => p.locator(".acrow").count(); await p.click("#acSelOn"); await p.click(".acrow >> nth=0"); ok(/0 selected/.test(await p.innerText(".acsel")), "the open going on now can't be ticked");
  for (const i of [1, 3]) await p.click(`.acrow >> nth=${i}`); ok(/2 selected/.test(await p.innerText(".acsel")), "two opens ticked"); await shot("act-picked");
  await p.click("#acSelDel"); await p.click("#cy"); await p.waitForTimeout(400); ok(await l() === 4 && !(await p.$(".acsel")), "…and deleted together, asked once");
  await p.click("#acSelAll"); ok(/3 selected/.test(await p.innerText(".acsel")), "Select all: every one but the one going on now"); await p.click("#acSelX"); ok(!!(await p.$("#acSelOn")), "…✕ stops selecting");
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
