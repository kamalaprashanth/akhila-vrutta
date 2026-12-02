// The Dashboard and the Money changes (approved design, 27 Nov 2026), used the way a person would: the Dashboard's cards,
// the Calendar's bills, Add transaction's (i), calculator, borrowed money folded and used-up budgets left out, a reserve bill paid by
// card brought back from the reserve's account on Pay by Tuesday, and Regular's filter. Phone.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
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
await p.goto(`${base}/shell.html#/today`); await p.waitForTimeout(2500);
await p.screenshot({ path: "/tmp/claude-0/-home-claude/cbee695a-69c2-5d91-b67b-7a7bac89e8a4/scratchpad/nh-dash.png" });
await p.evaluate(() => { location.hash = "#menu"; }); await p.waitForTimeout(1200);
await p.screenshot({ path: "/tmp/claude-0/-home-claude/cbee695a-69c2-5d91-b67b-7a7bac89e8a4/scratchpad/nh-menu.png" });
await p.goto(`${base}/shell.html#/help`); await p.waitForTimeout(1500);
await p.screenshot({ path: "/tmp/claude-0/-home-claude/cbee695a-69c2-5d91-b67b-7a7bac89e8a4/scratchpad/nh-help.png", fullPage: true });
await p.goto(`${base}/shell.html#/health`); await p.waitForTimeout(1200);
console.log("health route:", (await p.innerText("body")).slice(0, 120).replace(/\n/g, " | "));
console.log(errors);
await browser.close(); server.close();
