// Settings › Admin › NPS test (29 Dec 2026), in both looks: only in the Android app; what the phone side found (made up here) is
// read with the NPS page's own reader, and the report has nothing personal.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { npsSite, statement } from "../android/npssite.mjs";
import { extname, join, normalize, resolve } from "node:path";

const stub = resolve("tests/e2e/pv-stub.ts");
const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022",
  define: { __HEALTH__: "true" },
  plugins: [{ name: "pv", setup(b) { b.onResolve({ filter: /private\.ts$/ }, (a) => (/core/.test(a.path) || a.importer.includes("/core/") ? { path: stub } : undefined)); } }] })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>');
const T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2" };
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
  const found = { steps: ["2s opened cra.nps-proteantech.in/CRA", "40s collected a PDF"], shapes: ['{"p":"/"}'], hosts: [], files: [statement, Buffer.from("%PDF-nonsense")].map((b) => b.toString("base64")) };
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(`${base}#/today`); await p.waitForTimeout(1200);
  const open = () => p.evaluate(() => { localStorage.setItem("av.own.u1", "1"); CTX.session = { uid: "u1", home: "u1" }; CTX.store.own ??= () => []; location.hash = "#/today"; setTimeout(() => { location.hash = "#/settings/admin"; }, 50); });
  await open(); await p.waitForSelector("#akForm", { state: "attached" }); ok(!(await p.$('a[href$="/admin/nps"]')), "on the website Admin has no NPS test");
  await p.evaluate((f) => { window.__n = 0; window.Capacitor = { isNativePlatform: () => true, Plugins: { AkhilaNative: { npsTest: async () => { window.__n++; if (window.__bad) throw new Error("It's already open"); return f; } } } }; }, found);
  await open(); await p.waitForSelector('a[href$="/admin/nps"]'); const before = await p.evaluate(() => JSON.stringify(CTX.store.all?.("holdings") ?? null)); await p.click('a[href$="/admin/nps"]'); await p.waitForSelector("#ntGo", { state: "visible" });
  if (process.argv.includes("--shots")) await p.screenshot({ path: `test-results/${sun ? "sun" : "old"}-npst.png` });
  await p.click("#ntGo"); await p.waitForSelector("#ntRep"); const t = await p.innerText("#ntOut"), rep = await p.inputValue("#ntRep");
  ok(/Read: 3 schemes, 1 contribution/.test(t), "a statement collected on the phone is read"); ok(/couldn't read it/.test(t), "…and one that isn't a statement says so");
  ok(/opened cra/.test(rep) && !/SAMPLE|PERSON|110099|10,000/.test(rep), "the report has the steps, and nothing personal");
  ok(before === await p.evaluate(() => JSON.stringify(CTX.store.all?.("holdings") ?? null)), "no NPS figure changed");
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing is wider than the phone");
  if (process.argv.includes("--shots")) await p.screenshot({ path: `test-results/${sun ? "sun" : "old"}-npst2.png`, fullPage: true });
  await p.evaluate(() => { window.__bad = true; }); await p.click("#ntGo"); await p.waitForFunction(() => /couldn't start/.test(document.querySelector("#ntOut").innerText)); ok(await p.isEnabled("#ntGo"), "when it can't open, it says so and can be tried again");
  await ctx.close();
}
console.log("What it tells of the site's pages");
const probe = await readFile("mobile/android/app/src/main/res/raw/nps_probe.js", "utf8"), site = npsSite(false), q = await browser.newPage(), said = [];
await q.route("https://cra.nps-proteantech.in/**", (r) => { const m = site[new URL(r.request().url()).pathname]; return m ? r.fulfill({ contentType: m[0], body: Buffer.from(m[1], "base64") }) : r.fulfill({ status: 404 }); });
for (const path of ["/CRA/", "/CRA/home.do"]) { await q.goto(`https://cra.nps-proteantech.in${path}`); if (path === "/CRA/") await q.fill("#p", "TOPSECRET9"); said.push(await q.evaluate(probe)); }
ok(/can be shown in our own box: yes/.test(said[0]) && /userID/.test(said[0]) && /Submit/.test(said[0]), "the sign-in: its boxes, its button, and that the captcha can be shown apart");
ok(/Transaction Statement/.test(said[1]) && /finYear/.test(said[1]) && /post\|\/CRA\/generatePdf\.do/.test(said[1]) && /Total Units/.test(said[1]) && /0,000\.0000/.test(said[1]), "the statement page: its menu, choices, form and table");
ok(!/TOPSECRET|SECRETTOKEN|SAMPLE|PERSON|110099|4,812/.test(said.join()), "nothing typed, and no name or figure"); await q.close();
ok(!errors.length, `no errors on the pages${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
