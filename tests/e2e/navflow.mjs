// Going back in Money (owner's choice, 29 Dec 2026): every page that isn't one of Money's tabs has the header's back arrow,
// on a phone and a laptop (Tax, Gains, NPS history… had none on a laptop), it goes to the page it's under, and the
// browser's Back steps the same way (it used to leave Money). A level inside a page (Insights › Tax › Deductions) has
// the arrow too, and keeps Money's tabs. Over the sample Money data in the real shell.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace('src="app.js"', 'src="/harness.js"').replace(/<link[^>]*fonts\.g[^>]*>/g, "");
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/seed.json") return res.end("{}");
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
  const file = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, ""));
  try { res.writeHead(200, { "content-type": T[extname(file)] ?? "application/octet-stream" }).end(await readFile(file)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/shell.html`;
const browser = await chromium.launch();
let failed = 0;
const ok = (c, w) => { if (c) console.log(`  ✓ ${w}`); else { failed++; console.error(`  ✗ ${w}`); } };

/** Pages opened by their address, and the page each goes back to. */
const PAGES = [["tax", "insights"], ["taxpay", "tax"], ["taxint", "tax"], ["epftax", "insights"], ["epfwd", "epftax"], ["gains", "accounts"], ["gaindates", "gains"], ["bank", "accounts"]];   // NPS history needs an NPS holding (the sample has none)

for (const [name, vp, touch] of [["phone", { width: 390, height: 844 }, true], ["laptop", { width: 1280, height: 800 }, false]]) {
  console.log(name);
  const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch });
  await ctx.route(/fonts\.g/, (r) => r.abort());
  const p = await ctx.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(base + "#/money/accounts");
  await p.waitForSelector("#moneyView #view .row, #moneyView #view .card", { timeout: 20000 });
  const settle = () => p.waitForTimeout(500), hash = () => p.evaluate(() => location.hash);
  const arrow = async () => (await p.isVisible("#backBtn")) ? await p.getAttribute("#backBtn", "data-to") : "";

  ok(await arrow() === "", "a Money tab (Accounts) has no back arrow");
  for (const [page, up] of PAGES) {
    await p.evaluate((h) => { location.hash = h; }, `#/money/${page}`); await settle();
    const at = await hash();
    if (at !== `#/money/${page}`) { ok(true, `${page}: not shown with this data (went to ${at})`); continue; }
    const to = await arrow();
    ok(to === `#/money/${up}`, `${page}: the back arrow is there and goes to ${up} (${to || "none"})`);
    if (!to) continue;
    await p.click("#backBtn"); await settle();
    ok(await hash() === `#/money/${up}`, `…tapping it opens ${up}`);
  }

  // a page opened from another: the arrow and the browser's Back both return, and Back doesn't leave Money
  await p.evaluate(() => { location.hash = "#/money/accounts"; }); await settle();
  const seg = await p.$('#moneyView [data-acct="banks"]'); if (seg) { await seg.click(); await settle(); }
  const card = await p.$("#moneyView [data-card]");
  if (card) {
    await card.click(); await settle();
    const inside = await hash();
    ok(inside !== "#/money/accounts" && await arrow() === "#/money/accounts", `a card opened from Accounts (${inside}) has the arrow back to Accounts`);
    await p.goBack(); await settle();
    ok(await hash() === "#/money/accounts", "…the browser's Back returns to Accounts (it used to leave Money)");
    await p.goForward(); await settle();
    ok(await hash() === inside, "…and Forward goes in again");
    await p.click("#backBtn"); await settle();
    ok(await hash() === "#/money/accounts", "…the arrow returns to Accounts");
    await p.goBack(); await settle();
    ok((await hash()).startsWith("#/money"), `…and Back after the arrow stays in Money (${await hash()})`);
  } else ok(true, "no account to open with this data");

  // a level inside a page: Insights › Tax › Deductions
  await p.evaluate(() => { location.hash = "#/money/insights"; }); await settle();
  await p.click('#moneyView [data-ins="tax"]'); await settle();
  ok(await arrow() === "", "Insights › Tax: no arrow (it's a tab's own button)");
  await p.click('#moneyView [data-taxded="1"]'); await settle();
  const text = async () => (await p.innerText("#moneyView #view")).replace(/\s+/g, " ");
  ok(/Section 123/.test(await text()) && await arrow() === "#/money/insights", "Deductions open with the back arrow");
  ok(!/‹ Tax/.test(await text()), "…and without the old ‹ Tax button");
  await p.click("#backBtn"); await settle();
  ok(!/Section 123/.test(await text()) && await hash() === "#/money/insights" && await arrow() === "", "the arrow closes Deductions, back on Tax");
  await p.click('#moneyView [data-taxded="1"]'); await settle();
  await p.goBack(); await settle();
  ok(!/Section 123/.test(await text()) && await hash() === "#/money/insights", "…and so does the browser's Back");
  await p.click('#moneyView [data-ins="month"]'); await settle();
  await p.click('#moneyView [data-ins="tax"]'); await settle(); await p.click('#moneyView [data-taxded="1"]'); await settle();
  await p.click('#moneyView [data-ins="month"]'); await settle();   // closed another way: Back mustn't need two presses
  await p.goBack(); await settle();
  ok(await hash() !== "#/money/insights" || !(await text()).includes("Section 123"), `a level closed another way leaves no dead Back (${await hash()})`);

  ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  await ctx.close();
}
await browser.close(); server.close();
if (failed) { console.error(`${failed} check(s) failed`); process.exit(1); }
console.log("Going back in Money works");
