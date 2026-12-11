// A tour of every screen at phone size, light and dark, for looking at (not part of npm run check):
// the real shell over the sample data, a signed-in owner, and a stub for the private space's cloud (pv-stub.ts).
// Screenshots go to test-results/tour/; anything that scrolls sideways or throws is listed at the end.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, mkdir, rm } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const stub = resolve("tests/e2e/pv-stub.ts");
const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022", define: { __HEALTH__: "true" },
  plugins: [{ name: "pv", setup(b) { b.onResolve({ filter: /private\.ts$/ }, (a) => (/core/.test(a.path) || a.importer.includes("/core/") ? { path: stub } : undefined)); } }] })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>');
const seedDir = "test-results/seed", seed = {};
try { for (const f of (await import("node:fs")).readdirSync(seedDir)) for (const [c, l] of Object.entries(JSON.parse(await readFile(join(seedDir, f), "utf8")))) if (!["txns", "accounts", "categories", "recurring", "goals", "loans"].includes(c)) (seed[c] ??= []).push(...l); } catch { /* no seed */ }
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/seed.json") return res.end(JSON.stringify(seed));
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/" || url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
  try { res.writeHead(200, { "content-type": T[extname(url)] ?? "application/octet-stream" }).end(await readFile(join("dist", normalize(url)))); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/shell.html`;
const OUT = "test-results/tour"; await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true });
const ONLY = process.env.TOUR ? new RegExp(process.env.TOUR) : null;

const click = (sel) => async (p) => { await p.click(sel, { timeout: 4000 }); await p.waitForTimeout(500); };
const S = [
  ["today", "#/today"], ["money-home", "#/money/home"], ["money-hero-sheet", "#/money/home", click("#moneyView #heroMore")],
  ["money-tx", "#/money/activity"], ["money-tx-more", "#/money/activity", click("#moneyView #txMoreSum")], ["money-tx-filter", "#/money/activity", click("#moneyView #txFilters")],
  ["money-plan", "#/money/plan"], ["money-accounts", "#/money/accounts"], ["money-loans", "#/money/accounts", click('#moneyView [data-acct="loans"]')],
  ["money-loan", "#/money/accounts", async (p) => { await click('#moneyView [data-acct="loans"]')(p); await click("#moneyView [data-loan]")(p); }],
  ["money-insights", "#/money/insights"], ["money-advisor", "#/money/advisor"], ["money-more", "#/money/more"],
  ...["setup", "payers", "reminders", "tags", "expense", "income", "safety"].map((k) => [`money-more-${k}`, `#/money/more/${k}`]),
  ["calendar", "#/calendar"], ["calendar-days", "#/calendar", click('[data-ctab="days"]')], ["docs", "#/docs"], ["habits", "#/habits"], ["health", "#/health"],
  ["household-due", "#/household/due"], ["household-appl", "#/household/appl"], ["household-veh", "#/household/veh"], ["household-lists", "#/household/lists"],
  ["family", "#/family"], ["profile", "#/profile"], ["help", "#/help"], ["search", "#/search"], ["activity", "#/activity"], ["plans", "#/plans"], ["more", "#/more"],
  ["settings", "#/settings"], ...["about", "data", "acc", "sec", "plan", "req", "bk", "sk", "admin"].map((k) => [`settings-${k}`, `#/settings/${k}`]),
  ...["acct", "claude", "free", "pv", "err", "health"].map((k) => [`admin-${k}`, `#/settings/admin/${k}`]),
  ["pv-pin", "#/private", null, { pin: true, open: false, active: "" }], ["pv-list", "#/private", null, { pin: true, open: true, active: "" }],
  ["pv-settings", "#/private", click("#pvSet"), { pin: true, open: true, active: "" }],
  ["pv-word", "#/private", async (p) => { await click("#pvSet")(p); await click("#pvWordCh")(p); }, { pin: true, open: true, active: "" }],
  ["pv-chat", "#/private", null, { pin: true, open: true, active: "r1" }], ["pv-menu", "#/private", click("#pvMenu"), { pin: true, open: true, active: "r1" }],
  ["pv-people", "#/private", async (p) => { await click("#pvMenu")(p); await click("#pvRoomSet")(p); }, { pin: true, open: true, active: "r1" }],
  ["pv-media", "#/private", async (p) => { await click("#pvMenu")(p); await click("#pvMedia")(p); }, { pin: true, open: true, active: "r1" }],
  ["pv-search", "#/private", async (p) => { await click("#pvMenu")(p); await click("#pvFind")(p); }, { pin: true, open: true, active: "r1" }],
  ["pv-new", "#/private", click("#pvNewChat"), { pin: true, open: true, active: "" }],
  ["pv-media-chat", "#/private", async (p) => { await p.evaluate(() => { document.querySelector('[data-item="i1"]')?.scrollIntoView({ block: "start" }); }); }, { pin: true, open: true, active: "r1", media: true }],
];

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const problems = [];
for (const scheme of ["light", "dark"]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => { try { localStorage.setItem("av.own.own1", "1"); localStorage.setItem("av.admin.more", "1"); } catch { /* */ } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push(`${scheme}: error ${String(e).slice(0, 160)}`));
  await page.goto(`${base}#/today`); await page.waitForTimeout(2500);
  await page.evaluate(() => { window.CTX.session = { uid: "own1", home: "own1", dek: null, mode: "passphrase" }; });
  for (const [name, hash, act, pv] of S) {
    if (ONLY && !ONLY.test(name)) continue;
    await page.evaluate(([h, st]) => { const md = document.querySelector("#mvLayer #modal"); if (md) md.innerHTML = ""; if (st) Object.assign(window.PV, st); location.hash = "#/today"; return new Promise((r) => setTimeout(() => { location.hash = h; setTimeout(r, 900); }, 60)); }, [hash, pv ?? null]);
    if (act) await act(page).catch((e) => problems.push(`${scheme} ${name}: ${e.message.split("\n")[0]}`));
    const side = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 ? document.documentElement.scrollWidth : 0);
    if (side) problems.push(`${scheme} ${name}: scrolls sideways (${side}px)`);
    await page.screenshot({ path: `${OUT}/${scheme}-${name}.png` });
    await page.keyboard.press("Escape").catch(() => {});
  }
  await ctx.close();
}
console.log(problems.length ? problems.join("\n") : "tour: no problems listed");
await browser.close(); server.close();
