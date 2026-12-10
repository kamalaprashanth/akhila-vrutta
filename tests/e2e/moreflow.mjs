// Money settings, drawn by Akhila Vrutta, used the way a person would: the checklist, the profile, payers,
// reminders, tags and categories, whose forms still open in the planner. Phone and laptop. (Its Backup part left
// for Settings in the revamp, 10 Dec 2026.)
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const EXPORT = "tests/fixtures/sample-export.json";
const harness = (await build({ entryPoints: ["tests/parity/harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.writeHead(200, { "content-type": T[".json"] }).end(await readFile(EXPORT));
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/harness.html") return res.writeHead(200, { "content-type": T[".html"] }).end('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/money/mv.css"><main id="main"></main><script type="module" src="/harness.js"></script>');
  let file = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, "")); if (!extname(file)) file += ".html";
  try { res.writeHead(200, { "content-type": T[extname(file)] ?? "application/octet-stream" }).end(await readFile(file)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
let failed = 0;
const ok = (cond, what) => { if (cond) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what}`); } };

for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["laptop", { width: 1280, height: 860 }]]) {
  console.log(name);
  const ctx = await browser.newContext({ viewport: vp });
  await ctx.route(/fonts\.g/, (r) => r.abort());
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${base}/harness.html#/money/more`);
  const f = p;   // the planner's names (S, go, upsert, byId…) are test hooks on the app's page; there is no frame
  const V = "#moneyView #view";
  await p.waitForSelector(`${V} .msrow`, { timeout: 15000 });
  await f.waitForFunction(() => typeof S === "object" && !!S.data);
  const settle = () => p.waitForTimeout(500);
  const frameShown = async () => !!(await p.$("#moneyFrame"));   // never: the planner frame is gone
  const plannerSheet = () => f.evaluate(() => !!document.querySelector("#modal .sheet, #modal h3"));
  const closeIt = async () => { await f.evaluate(() => closeModal()); await settle(); };
  ok(!(await frameShown()), "Money settings is drawn by the app");
  ok((await p.$$(`${V} .msrow`)).length >= 6 && !!(await p.$(`${V} .mshero`)), "…as grouped rows with the setup checklist on top (approved mockup, 10 Dec 2026)");
  const part = async (k) => { await p.evaluate((k) => { location.hash = `#/money/more/${k}`; }, k); await settle(); };
  await p.click(`${V} .msrow[href="#/money/more/tags"]`); await settle();
  ok(await p.evaluate(() => location.hash) === "#/money/more/tags" && /^tags/i.test((await p.innerText(V)).trim()) && !(await p.$(`${V} .msrow`)), "…a row opens its own page");
  ok(!(await p.$(`${V} [data-prof]`)), "the profile isn't here any more (it's the Profile page)");
  ok(!(await p.$(`${V} #syncNow`)) && !(await p.$(`${V} #imp25`)), "no Drive or old import sections here");
  const appSheet = () => p.$eval("#mvLayer #modal", (e) => !!e.querySelector(".sheet")).catch(() => false);
  for (const [sel, what, k] of [[`${V} #addPayer`, "Add payer", "payers"], [`${V} [data-payer]`, "a payer", "payers"], [`${V} #addCat`, "Add category", "expense"]]) {
    await part(k);
    if (!(await p.$(sel))) { ok(false, `${what}: not on the page`); continue; }
    await p.evaluate((s) => { const el = document.querySelector(s); el.closest("details")?.setAttribute("open", ""); el.scrollIntoView(); }, sel);
    await p.click(sel); await settle();
    ok(await appSheet() && !(await frameShown()), `${what} opens the app's form`);
    await p.click("#mvLayer #modal #cx"); await settle();
    ok(!(await appSheet()), "…and closes");
  }
  // The Backup part (Restore, JSON and Excel downloads) left Money settings in the revamp (owner, 9 Dec 2026):
  // Settings › Backup and Settings › Your data (Download my data, Excel) have them.
  ok(!(await p.$(`${V} #restore`)) && !(await p.$(`${V} #xlsx`)) && !/Restore from backup/.test(await p.innerText(V)), "Money settings no longer has its own Backup part");
  // A category from the list.
  await part("expense");
  await p.evaluate(() => document.querySelectorAll("#moneyView details.fm").forEach((d) => d.setAttribute("open", "")));
  await p.click(`${V} .row[data-cat]`); await settle();
  ok(await appSheet() && /Edit category/.test(await p.textContent("#mvLayer #modal h3")), "a category opens its form"); await p.click("#mvLayer #modal #cx"); await settle();
  // Something the app saves elsewhere, drawn again here: a new payer saved through the planner shows up.
  await part("payers");
  const before = (await p.$$(`${V} [data-payer]`)).length;
  await p.click(`${V} #addPayer`); await settle();
  await p.fill("#mvLayer #modal #f_name", "Test payer"); await p.click('#mvLayer #modal input[name="own"][value="0"]'); await p.fill("#mvLayer #modal #f_tag", "Home");
  await p.click("#mvLayer #modal #sv"); await settle(); await settle();
  const np = await f.evaluate(() => S.data.payers.find((x) => x.name === "Test payer"));
  ok(np && np.own === false && np.tag === "Home", "…saved as someone else's money, tagged Home");
  ok((await p.$$(`${V} [data-payer]`)).length === before + 1 && (await p.innerText(V)).includes("Test payer"), "a new payer shows on the page");
  ok(errors.length === 0, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(failed ? `✗ ${failed} failed` : "moreflow: all passed");
process.exit(failed ? 1 : 0);
