// The Play Store app has no Health area (owner's decision, 2 Dec 2026): built as that app is, no Health in the
// menus, the bottom bar (Habits takes its place), Search or Help, and #/health opens nothing of it. Phone.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

// built as the Play Store app is: __HEALTH__ false, the Health area's imports pointed at its empty stand-in
const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022", define: { __HEALTH__: "false" },
  plugins: [{ name: "no-health", setup(b) { b.onResolve({ filter: /health\/(index|data)\.ts$/ }, (a) => (a.importer.includes("/modules/health/") ? undefined : { path: resolve("app/modules/health/off.ts") })); } }] })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>').replace(/<link[^>]*fonts\.g[^>]*>/g, "");
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/seed.json") return res.end("{}");
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/" || url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
  let file = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, "")); if (!extname(file)) file += ".html";
  try { res.writeHead(200, { "content-type": T[extname(file)] ?? "application/octet-stream" }).end(await readFile(file)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
let failed = 0;
const ok = (cond, what) => { if (cond) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what}`); } };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/fonts\.g/, (r) => r.abort());
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const settle = () => p.waitForTimeout(450);
const V = "#moneyView #view";
const SHOT = process.env.SHOT;
await p.goto(`${base}/shell.html#/today`);
await p.waitForSelector(".tdy", { timeout: 15000 });
await settle();
if (SHOT) await p.screenshot({ path: `${SHOT}/nh-dash.png` });
const bar = await p.$$eval("nav a, .tabbar a, [data-sub]", (e) => e.map((x) => x.textContent.trim()).filter(Boolean));
ok(!bar.some((t) => /^Health$/.test(t)), "no Health in the menus or the bottom bar");
ok(bar.some((t) => /^Habits$/.test(t)), "Habits takes its place in the bottom bar");
await p.goto(`${base}/shell.html#/health`); await settle();
ok(!/Whose health|Lab report|Medicines/.test(await p.innerText("body")), "#/health opens nothing of Health");
await p.goto(`${base}/shell.html#/search`); await settle();
ok(!(await p.$$eval("button, [role=button]", (e) => e.map((x) => x.textContent.trim()))).includes("Health"), "Search has no Health filter");
await p.goto(`${base}/shell.html#/help`); await settle();
const help = await p.innerText("body");
if (SHOT) await p.screenshot({ path: `${SHOT}/nh-help.png`, fullPage: true });
ok(!/Readings, lab reports|Is Health medical advice|medicines/.test(help) && /Habits/.test(help), "Help has no Health article, question or mention");
ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close(); server.close();
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log("nohealthflow: all good");
