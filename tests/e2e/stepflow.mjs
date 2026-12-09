// A budget's new amount from a month on (approved 9 Dec 2026), the way a person would on the made-up sample: edit
// the amount, "New amount from" appears, next month is picked, and this month keeps the old amount.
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
  await p.goto(`${base}/harness.html#/money/home`);
  const V = "#moneyView #view", settle = () => p.waitForTimeout(500);
  await p.waitForSelector(`${V} .advbtn`, { timeout: 15000 });
  // a monthly budget that began two months ago (the sample has none); amounts here are in rupees, steps in paise
  const b = await p.evaluate(() => { const ym = ymOf(today()), c = live("categories").find((x) => x.kind === "expense"); upsert("recurring", { id: "bmt", name: "Maintenance", type: "expense", budget: true, amount: 25000, freq: "monthly", start: addM(ym, -2), day: 28, categoryId: c.id }); return byId("recurring", "bmt"); });
  await p.evaluate(() => { location.hash = "#/money/plan"; }); await settle();
  await p.locator(`${V} [data-pt="regular"]`).click(); await settle();
  const grp = await p.$eval(`${V} [data-rec="${b.id}"]`, (e) => e.closest(".rgrp")?.querySelector("[data-rgo]")?.getAttribute("data-rgo"));
  if (!(await p.$eval(`${V} [data-rec="${b.id}"]`, (e) => !!e.offsetParent))) { await p.click(`${V} [data-rgo="${grp}"]`); await settle(); }
  await p.locator(`${V} [data-rec="${b.id}"]`).first().click(); await settle();
  ok(await p.isVisible("#mvLayer #g_from") && /Change the amount above/.test(await p.textContent("#mvLayer #fromNote")), "New amount from is there as soon as the item opens (10 Dec 2026)");
  const old = b.amount, nu = old + 15000;
  await p.fill("#mvLayer #f_amount", String(nu)); await settle();
  ok(await p.isVisible("#mvLayer #g_from"), "changing a budget's amount: New amount from");
  const note = await p.textContent("#mvLayer #fromNote");
  ok(/stays? /.test(note) && /tagged spends stay/.test(note), `…and says which months keep the old amount (${note})`);
  await p.click("#mvLayer #sv"); await settle();
  const r = await p.evaluate((id) => byId("recurring", id), b.id), nx = await p.evaluate(() => addM(ymOf(today()), 1)), ym = await p.evaluate(() => ymOf(today()));
  ok(r.amount === old && r.steps && r.steps[nx] === nu * 100 && r.start === b.start, `saved from next month; the start and this month's amount stay (${JSON.stringify({ a: r.amount, s: r.steps, st: r.start })})`);
  const row = await p.$eval(`${V} [data-rec="${b.id}"]`, (e) => e.textContent.replace(/\s+/g, " "));
  ok(/until .* from /.test(row), `Regular shows both amounts (${row.slice(0, 110)})`);
  // not only budgets: a regular income from next month (saving without changing the amount changes nothing)
  const inc = await p.evaluate(() => { const ym = ymOf(today()), c = live("categories").find((x) => x.kind === "income"); upsert("recurring", { id: "sal", name: "Test salary", type: "income", amount: 100000, freq: "monthly", start: addM(ym, -3), day: 1, categoryId: c.id }); return byId("recurring", "sal"); });
  await settle();
  const g2 = await p.$eval(`${V} [data-rec="${inc.id}"]`, (e) => e.closest(".rgrp")?.querySelector("[data-rgo]")?.getAttribute("data-rgo"));
  if (!(await p.$eval(`${V} [data-rec="${inc.id}"]`, (e) => !!e.offsetParent))) { await p.click(`${V} [data-rgo="${g2}"]`); await settle(); }
  await p.locator(`${V} [data-rec="${inc.id}"]`).first().click(); await settle();
  ok(await p.isVisible("#mvLayer #g_from"), "an income shows New amount from too");
  await p.click("#mvLayer #sv"); await settle();
  ok(!(await p.evaluate((id) => byId("recurring", id).steps, inc.id)), "…saving without a new amount adds no change");
  await p.locator(`${V} [data-rec="${inc.id}"]`).first().click(); await settle();
  await p.fill("#mvLayer #f_amount", "120000"); await settle();
  await p.click("#mvLayer #sv"); await settle();
  const ri = await p.evaluate((id) => byId("recurring", id), inc.id);
  ok(ri.amount === inc.amount && ri.steps && ri.steps[nx] === 12000000, `…a new salary from next month keeps this month's (${JSON.stringify({ a: ri.amount, s: ri.steps })})`);
  // a correction: All months changes every month, past ones too
  await p.locator(`${V} [data-rec="${inc.id}"]`).first().click(); await settle();
  await p.fill("#mvLayer #f_amount", "110000"); await settle();
  await p.selectOption("#mvLayer #f_from", "all"); await settle();
  ok(/Every month gets the new amount/.test(await p.textContent("#mvLayer #fromNote")), "…All months (correcting it) says every month gets it");
  await p.click("#mvLayer #sv"); await settle();
  const rc = await p.evaluate((id) => byId("recurring", id), inc.id);
  ok(rc.amount === 110000 && !rc.steps, `…and saves it for every month (${JSON.stringify({ a: rc.amount, s: rc.steps })})`);
  ok(errors.length === 0, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  await ctx.close();
}
await browser.close(); server.close();
console.log(failed ? `✗ ${failed} failed` : "stepflow: all passed");
process.exit(failed ? 1 : 0);
