// Transactions › spending by category (approved design, 30 Nov 2026): the trail back up (All › Utilities › Electricity),
// the subcategories kept on screen when one is picked, and the chart (last 12 months or a year, You / spouse under a tag,
// a bar opens that month). Phone.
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
await p.goto(`${base}/shell.html#/money/home`);
await p.waitForSelector("#moneyView", { timeout: 15000 });
await p.evaluate(() => {
  const t = new Date(), ym = (k) => { const x = new Date(t.getFullYear(), t.getMonth() - k, 5); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`; };
  const acc = FAKE.all("accounts").find((a) => a.type === "bank").id;
  const W = [
    { c: "categories", id: "cU", r: { id: "cU", name: "Utilities", kind: "expense" } },
    { c: "categories", id: "cE", r: { id: "cE", name: "Electricity", kind: "expense", parentId: "cU" } },
    { c: "categories", id: "cW", r: { id: "cW", name: "Water", kind: "expense", parentId: "cU" } },
    { c: "categories", id: "cG", r: { id: "cG", name: "Garden", kind: "expense" } },
  ];
  for (let k = 0; k < 4; k++) {
    W.push({ c: "txns", id: `e${k}`, r: { id: `e${k}`, type: "expense", amount: 200000 + k * 10000, date: `${ym(k)}-05`, accountId: acc, categoryId: "cE", tags: ["Home"] } });
    W.push({ c: "txns", id: `w${k}`, r: { id: `w${k}`, type: "expense", amount: 70000, date: `${ym(k)}-06`, accountId: acc, categoryId: "cW", tags: ["Home"] } });
  }
  ["Fuel", "Doctor", "Books", "Gifts", "Pets", "Repairs"].forEach((n, i) => {
    W.push({ c: "categories", id: `cx${i}`, r: { id: `cx${i}`, name: n, kind: "expense" } });
    W.push({ c: "txns", id: `x${i}`, r: { id: `x${i}`, type: "expense", amount: 10000 * (6 - i), date: `${ym(0)}-08`, accountId: acc, categoryId: `cx${i}`, tags: ["Home"] } });
  });
  W.push({ c: "txns", id: "g0", r: { id: "g0", type: "expense", amount: 150000, date: `${ym(0)}-07`, accountId: acc, categoryId: "cG", tags: ["Home"] } });
  FAKE.writeMany(W);
});
await p.goto(`${base}/shell.html#/money/activity`); await settle();
const card = () => p.innerText(`${V} #catCard`).catch(() => "");
let c = "";

console.log("Spending by category");
await p.click(`${V} #txFilters`); await settle(); await p.selectOption("#mvLayer #f_tag", "Home"); await p.click("#mvLayer #sv"); await settle();
if (!(await p.$(`${V} #catCard`))) { await p.click(`${V} #txMoreSum`); await settle(); }   // folded under More (11 Dec 2026)
await p.click(`${V} #catCard summary`); await settle();
ok(/Utilities/.test(await card()) && /Garden/.test(await card()), "under the Home tag, the card lists the main categories");
await p.click(`${V} #catCard [data-fcat="cU"]`); await settle();
ok(/All\s*›\s*Utilities/.test(await card()) && /Electricity/.test(await card()) && /Water/.test(await card()), "a main category opens its subcategories, with a trail back (All › Utilities)");
await p.click(`${V} #catCard [data-fcat="cE"]`); await settle();
c = await card();
ok(/All\s*›\s*Utilities\s*›\s*Electricity/.test(c) && /Water/.test(c) && !!(await p.$(`${V} #catCard .row.on`)), "picking a subcategory keeps the card, the main category and the other subcategories (Electricity ticked)");
ok(/Utilities › Electricity/.test(await p.innerText(V)), "the filter chip names the main category too");
await p.click(`${V} #catCard .cattrail [data-fcat="cU"]`); await settle();
ok(!(await p.$(`${V} #catCard .row.on`)) && /Utilities by subcategory/.test(await card()), "the trail goes back up to all of Utilities");

console.log("Share");
await p.click(`${V} .cattrail [data-fcat=""]`); await settle();
await p.click(`${V} #catCard [data-ccv="share"]`); await settle();
c = await card();
ok(!!(await p.$(`${V} #catCard svg.donut`)) && /Month/.test(c) && /Other \(2\)/.test(c), "Share: a donut of this month's categories, six slices and Other (2)");
ok((await p.$$(`${V} #catCard svg.donut path`)).length === 7 && /%/.test(c), "a slice for each, with amounts and %");
await p.dispatchEvent(`${V} #catCard svg.donut path[data-fcat="cU"]`, "click"); await settle();
c = await card();
ok(/All\s*›\s*Utilities/.test(c) && /Electricity/.test(c) && /Water/.test(c) && !!(await p.$(`${V} #catCard svg.donut`)), "tapping a slice shows its subcategories as a donut, same month");
await p.click(`${V} #catCard [data-ccp="12"]`); await settle();
ok(/last 12 months/i.test(await card()) && /₹11,400/.test(await card()), "12 months: the subcategories over the last 12 months");
await p.click(`${V} #catCard [data-ccp="yr"]`); await settle();
ok(!!(await p.$(`${V} #catCard [data-ccsy]`)), "Year has ‹ › for the year");
await p.click(`${V} #catCard [data-ccp="month"]`); await settle();
await p.click(`${V} .cattrail [data-fcat=""]`); await settle();
await p.click(`${V} #catCard .dleg[data-ccother]`); await settle();
c = await card();
ok(/All\s*›\s*Other/.test(c) && /Pets/.test(c) && /Repairs/.test(c) && !/Utilities/.test(c), "Other opens the categories it holds");
await p.click(`${V} .cattrail [data-fcat=""]`); await settle();
await p.click(`${V} #catCard [data-ccsm="-1"]`); await settle();
ok(/Electricity|Utilities/.test(await card()) && !/Garden/.test(await card()), "‹ goes to last month (the page follows)");
await p.click(`${V} #catCard [data-ccsm="1"]`); await settle();
await p.click(`${V} #catCard .dleg[data-fcat="cU"]`); await settle();
ok(/All\s*›\s*Utilities/.test(await card()), "a line in the legend opens the category too");

console.log("Trend");
await p.click(`${V} #catCard [data-ccv="trend"]`); await settle();
ok(!!(await p.$(`${V} #catCard svg[data-ch]`)) && /12 months/.test(await card()) && /avg/.test(await card()), "Chart shows the last 12 months with the average");
ok((await p.$$(`${V} #catCard [data-ccm]`)).length === 4, "one tappable bar for each month with spending");
await p.click(`${V} #catCard [data-ccr="yr"]`); await settle();
ok(new RegExp(String(new Date().getFullYear())).test(await card()) && !!(await p.$(`${V} #catCard [data-ccy]`)), "Year shows the calendar year with ‹ › to change it");
await p.click(`${V} #catCard [data-ccr="12"]`); await settle();
const bars = await p.$$eval(`${V} #catCard [data-ccm]`, (e) => e.map((x) => x.getAttribute("data-ccm")));
await p.dispatchEvent(`${V} #catCard [data-ccm="${bars[0]}"]`, "click"); await settle();
ok(new RegExp(["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][+bars[0].slice(5) - 1]).test(await p.innerText(`${V} .monthbar`)), "tapping a bar opens that month's transactions");
await p.click(`${V} #catCard [data-ccv="list"]`); await settle();
ok(!(await p.$(`${V} #catCard svg[data-ch]`)) && /Electricity/.test(await card()), "List goes back to the list");
console.log("Laptop: the filters column scrolls on its own");
await p.setViewportSize({ width: 1300, height: 560 }); await settle();
await p.click(`${V} #catCard [data-fcat="cU"]`).catch(() => {}); await settle();
const side = await p.$eval(`${V} .cols.tx>div:first-child`, (e) => { const h = [e.scrollHeight, e.clientHeight]; e.scrollTop = 9999; return [...h, e.scrollTop]; });
ok(side[0] > side[1] && side[2] > 0, `when it is taller than the window, the filters column scrolls (${side.join(" / ")})`);
ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await p.screenshot({ path: "test-results/catflow.png", fullPage: false });

await browser.close(); server.close();
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log("catflow: all good");
