// This year's tax (approved mockups, 26 Dec 2026), the way a person would: a made-up payslip read from a PDF, the year estimated from
// it, an expected bonus, a month by hand, a US dividend in dollars, and what's still to pay.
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

const SHOTS = process.env.SHOTS;
const prev = (() => { const t = new Date(), x = new Date(t.getFullYear(), t.getMonth() - (t.getMonth() === 3 ? 0 : 1), 1); return { ym: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`, name: x.toLocaleDateString("en-GB", { month: "long", year: "numeric" }) }; })();
for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["laptop", { width: 1280, height: 860 }]]) {
  console.log(name);
  const ctx = await browser.newContext({ viewport: vp, ...(SHOTS ? { deviceScaleFactor: 2 } : {}) });
  await ctx.route(/fonts\.g/, (r) => r.abort());
  const p = await ctx.newPage(), errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${base}/harness.html#/money/home`);
  const V = "#moneyView #view", L = "#mvLayer", settle = () => p.waitForTimeout(450);
  const shot = async (n) => { if (SHOTS && name === "phone") { const h = await p.evaluate(() => Math.max(844, ...["#moneyView", "#mvLayer .sheet"].map((q) => document.querySelector(q)?.scrollHeight ?? 0)) + 40); await p.setViewportSize({ width: 390, height: Math.min(h, 2600) }); await settle(); await p.screenshot({ path: `${SHOTS}/${n}.png` }); await p.setViewportSize(vp); await settle(); } };
  const text = async (sel = V) => (await p.innerText(sel)).replace(/\s+/g, " ");
  await p.waitForSelector(`${V} .advbtn, ${V} .hero, ${V} .s-home`, { timeout: 15000 });
  // a made-up payslip as a real PDF
  const pg = await ctx.newPage(); await pg.setContent(`<style>td{padding:4px 14px}</style><h3>TEST COMPANY</h3><p>Payslip for the month of ${prev.name}</p><table><tr><td>Earnings<td>Amount<td>Deductions<td>Amount</tr><tr><td>Basic<td>60,000.00<td>Provident Fund<td>7,200.00</tr><tr><td>HRA<td>30,000.00<td>Professional Tax<td>200.00</tr><tr><td>Special Allowance<td>53,000.00<td>Income Tax<td>11,111.00</tr><tr><td>Gross Earnings<td>1,43,000.00<td>Total Deductions<td>18,511.00</tr></table><p>Net Pay 1,24,489.00</p>`);
  const pdf = await pg.pdf(); await pg.close();
  await p.evaluate(() => { for (const h of live("holdings")) if (h.type === "US Stocks") upsert("holdings", { ...h, deleted: true }); upsert("holdings", { id: "gu", type: "US Stocks", ccy: "USD", name: "US Test ETF", openUnits: 3, openInvested: 119000, price: 500, fx: 90, priceDate: today(), inclTo: today() }); });
  await p.evaluate(() => { go("insights"); }); await settle(); await p.click(`${V} [data-ins="tax"]`); await settle();
  ok(/Tax year 20\d\d-\d\d/i.test(await text()) && /Tax if you sell/.test(await text()) && /Interest and dividends/.test(await text()), "Insights has a Tax button, with every way in"); await shot("hub");
  await p.click(`${V} [data-taxded="1"]`); await settle(); ok(/Old tax regime only/.test(await text()) && /Section 123/.test(await text()), "Deductions open there"); await p.evaluate(() => history.back()); await settle(); ok(!/Section 123/.test(await text()) && /Tax if you sell/.test(await text()) && await p.evaluate(() => location.hash) === "#/money/insights", "…and the browser's Back returns to Tax (29 Dec 2026)");
  await p.click(`${V} [data-taxgo="gains"] >> nth=0`); await settle(); ok(/Tax-free long-term gain/.test(await text()), "Tax if you sell opens the funds and stocks"); await p.evaluate(() => go("insights")); await settle(); ok(/Tax if you sell/.test(await text()), "…and Insights comes back on Tax");
  await p.click(`${V} [data-taxgo="tax"]`); await settle();
  ok(/Start with one payslip/.test(await text()), "with no payslip it asks for one"); await shot("start");
  await p.setInputFiles("#slipFile", { name: "slip.pdf", mimeType: "application/pdf", buffer: pdf }); await p.waitForSelector(`${L} #f_pg`, { timeout: 15000 }); await settle();
  ok(/Read from your PDF/.test(await text(L)) && (await p.inputValue(`${L} #f_pg`)) === "1,43,000" && (await p.inputValue(`${L} #f_px`)) === "11,111" && (await p.inputValue(`${L} #f_pe`)) === "7,200" && (await p.inputValue(`${L} #f_pym`)) === prev.ym, "the PDF's gross, EPF, tax and month are read"); await shot("payslip");
  ok(/₹1,24,489/.test(await text(`${L} #psum`)), "…and the net pay adds up"); await p.click(`${L} #sv`); await settle();
  let t = await text(); ok(/1 month from payslips or by hand, 11 estimated/.test(t) && /₹17,16,000/.test(t) && /Which regime costs less/.test(t), "one payslip estimates the year"); await shot("tax");
  await p.click(`${V} [data-go="taxpay"]`); await settle(); ok(/Payslip/.test(await text()) && /Estimate/.test(await text()), "Salary, month by month"); await shot("salary");
  await p.click(`${V} [data-tact="bonus"]`); await settle(); await p.fill(`${L} #f_ba`, "50000"); await settle(); ok(/₹10,400/.test(await text(L)) && /₹39,600/.test(await text(L)), "a ₹50,000 bonus: ₹10,400 tax, ₹39,600 kept"); await shot("bonus");
  await p.click(`${L} #sv`); await settle(); ok(/₹17,66,000/.test(await text()), "…counted once in the year");
  await p.click(`${V} [data-tact="hand"]`); await settle(); ok((await p.inputValue(`${L} #f_pg`)) === "1,43,000" && /by hand/.test(await text(L)), "a month by hand starts from the nearest one"); await shot("hand");
  await p.fill(`${L} #f_px`, "200000"); await p.click(`${L} #sv`); await settle(); ok(await p.isVisible(`${L} #f_px`), "deductions above the pay aren't saved"); await p.fill(`${L} #f_px`, "12000"); await p.click(`${L} #sv`); await settle();
  ok(/By hand/.test(await text()), "…a right one is");
  await p.evaluate(() => go("taxint")); await settle(); await p.click(`${V} [data-tact="usdiv"]`); await settle();
  await p.fill(`${L} #f_ug`, "32"); await p.fill(`${L} #f_ur`, "92"); await settle();
  ok((await p.inputValue(`${L} #f_ut`)) === "8.00" && /₹2,944/.test(await text(L)) && /\$24\.00/.test(await text(L)), "a US dividend: 25% US tax filled in, $32 at ₹92 is ₹2,944"); await shot("usdiv");
  await p.click(`${L} #sv`); await settle(); ok(/US Test ETF/.test(await text()) && /US tax already cut/.test(await text()), "…and the US tax becomes a credit"); await shot("interest");
  // the same dividend on the stock's own page (27 Dec 2026)
  await p.evaluate(() => { S.gHold = "gu"; go("gainhold"); }); await settle(); t = await text();
  ok(/\$32\.00 at ₹92 · US tax \$8\.00/.test(t) && /₹2,944/.test(t) && /\$32\.00 of it in dollars/.test(t), "the dollar dividend is on the US stock's page, in dollars and rupees"); await shot("us-stock");
  await p.click(`${V} [data-gact="add"]`); await settle(); await p.click(`${L} #aD`); await settle(); ok(await p.inputValue(`${L} #f_uh`) === "gu", "Add a dividend there is for that stock, in dollars"); await p.fill(`${L} #f_ug`, "10"); await p.fill(`${L} #f_ur`, "90"); await p.click(`${L} #sv`); await settle();
  t = await text(); ok(/₹3,844/.test(t) && /\$42\.00 of it/.test(t), "…added to its year: ₹3,844, $42"); await p.click(`${V} [data-gudiv]:has-text("$10.00")`); await settle(); await p.click(`${L} #dl`); await settle(); await p.click(`${L} #cy`); await settle(); ok(!/₹3,844/.test(await text()), "…a tap edits or deletes it");
  await p.evaluate(() => go("gaindivs")); await settle(); ok(/US dividends, in dollars/i.test(await text()) && /US Test ETF/.test(await text()), "Dividends and their stocks lists the dollar ones too");
  await p.evaluate(() => { S.accTab = "invest"; go("accounts"); }); await settle(); if (!(await p.$(`${V} [data-ghold="gu"]`))) { await p.click(`${V} [data-hg="US Stocks"]`); await settle(); }
  await p.click(`${V} [data-ghold="gu"]`); await settle(); ok(/₹2,944 this tax year/.test(await text()) && /Everything that happened/i.test(await text()), "a stock opened from Invest has its own page, dividends in it"); await shot("holding");
  await p.click(`${V} [data-gact="open"]`); await settle(); ok(/₹2,944 of dividends this tax year/.test(await text(L)), "…Edit opens the holding"); await p.click(`${L} #hGains`); await settle(); ok(/Everything that happened/i.test(await text()), "…and back");
  await p.evaluate(() => go("tax")); await settle(); await shot("tax-full"); await p.click(`${V} [data-tact="other"]`); await settle(); await p.fill(`${L} #f_oa`, "5000"); await p.click(`${L} #sv`); await settle();
  ok(/− ₹5,000/.test(await text()), "advance tax paid comes off");
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "nothing runs off the side");
  ok(!errors.length, `no errors ${errors.join(" | ")}`);
  await ctx.close();
}
await browser.close(); server.close();
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log("This year's tax works");
