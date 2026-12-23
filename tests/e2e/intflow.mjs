// Bank interest (approved 9 Dec 2026), used the way a person would on the made-up sample: the account form's
// Interest section, a line a day made by itself and folded in Transactions, the account's interest under Banks, the
// atoms inside the reserve's account, and the estimate on the Overview's month-end.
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
  // a savings account that holds the reserve (the sample has none)
  await p.evaluate(() => { for (const a of live("accounts")) if (a.reserve) upsert("accounts", { ...a, reserve: false }); upsert("accounts", { id: "sv", name: "Saver", type: "bank", opening: 10000000, reserve: true }); });
  // the account form: rate, how it's credited, record it automatically
  await p.evaluate(() => { location.hash = "#/money/accounts"; }); await settle();
  await p.locator("#moneyView button").filter({ hasText: /^Banks/ }).first().click(); await settle();
  const sv = await p.evaluate(() => live("accounts").find((a) => a.reserve)?.id);
  await p.locator(`${V} [data-acc="${sv}"]`).first().click(); await settle();
  ok(await p.$("#mvLayer #g_int #f_credit") !== null, "the account form has an Interest section");
  await p.fill("#mvLayer #f_rate", "6"); await p.selectOption("#mvLayer #f_credit", "daily"); await settle();
  ok(await p.isVisible("#mvLayer #w_intAuto"), "…with Record it, once it's credited");
  await p.selectOption("#mvLayer #f_intAuto", "1");
  await p.click("#mvLayer #sv"); await settle();
  const a = await p.evaluate((id) => byId("accounts", id), sv);
  ok(a.rate === 6 && a.credit === "daily" && a.intAuto === true && a.intFrom === (await p.evaluate(() => today())), `saved: 6%, daily, automatically, from today (${JSON.stringify({ r: a.rate, c: a.credit, au: a.intAuto, f: a.intFrom })})`);
  // three finished days: three lines, folded into one
  await p.evaluate((id) => { const t = today(), x = new Date(`${t}T00:00`); x.setDate(x.getDate() - 3); const f = x.toISOString().slice(0, 10); upsert("accounts", { ...byId("accounts", id), intFrom: f }); }, sv);
  await p.evaluate(() => { location.hash = "#/money/activity"; }); await p.waitForTimeout(1200);
  const lines = await p.evaluate((id) => live("txns").filter((t) => String(t.id).startsWith(`int-${id}-`)), sv);
  ok(lines.length >= 1 && lines.every((t) => t.type === "income" && t.amount > 0 && t.auto === "int"), `a line a day, made by itself (${lines.length})`);
  // on the 1st the finished days are last month's, so that month is the one to look at
  await p.evaluate((ym) => { S.month = ym; go("activity"); }, lines.map((t) => t.date).sort().at(-1).slice(0, 7)); await settle();
  const fold = await p.$eval(`${V} [data-intfold]`, (e) => e.textContent.replace(/\s+/g, " ")).catch(() => "");
  ok(/Interest · .* · \w{3}/.test(fold) && /one a day/.test(fold), `folded into one line in Transactions (${fold.slice(0, 80)})`);
  await p.click(`${V} [data-intfold]`); await settle();
  ok(await p.getAttribute(`${V} [data-intfold]`, "aria-expanded") === "true", "…which opens");
  const again = await p.evaluate((id) => live("txns").filter((t) => String(t.id).startsWith(`int-${id}-`)).length, sv);
  ok(again === lines.length, "made once: redrawing doesn't add more");
  // Banks: the account's interest and the atoms inside it
  await p.evaluate(() => { location.hash = "#/money/accounts"; }); await settle();
  await p.locator("#moneyView button").filter({ hasText: /^Banks/ }).first().click(); await settle();
  const row = await p.$eval(`${V} [data-acc="${sv}"]`, (e) => e.textContent.replace(/\s+/g, " "));
  ok(/6% a year · interest daily/.test(row) && /Interest this month/.test(row) && /a day/.test(row), `Banks shows the interest (${row.slice(0, 120)})`);
  const ins = await p.$eval(`${V} [data-atacc="${sv}"]`, (e) => e.textContent.replace(/\s+/g, " ")).catch(() => "");
  ok(/Savings balance/.test(ins) && /Big bills/.test(ins) && /Free \(interest and the rest\)/.test(ins) && /Add atom/.test(ins), `…and what's inside it, with + Add atom (${ins.slice(0, 100)})`);
  // the main account quarterly: an estimate on the Overview's month-end when this month ends a quarter
  const qm = await p.evaluate(() => ["03", "06", "09", "12"].includes(today().slice(5, 7)));
  await p.evaluate(() => { const m = live("accounts").find((a) => a.main) ?? live("accounts").find((a) => a.type === "bank" && !a.reserve); upsert("accounts", { ...m, rate: 3.5, credit: "quarterly", intAuto: true, intFrom: today() }); });
  await p.evaluate(() => { location.hash = "#/money/home"; }); await p.waitForTimeout(900);
  await p.click(`${V} #heroMore`).catch(() => {}); await p.waitForTimeout(300);   // the hero's tap-through (11 Dec 2026)
  const hero = await p.$eval("#mvLayer .heroflow", (e) => e.textContent).catch(() => "");
  await p.click("#mvLayer #hfOk").catch(() => {});
  ok(qm ? /interest \(estimate\)/i.test(hero) : !/interest \(estimate\)/i.test(hero), `month-end counts the quarter's interest only in a quarter's last month (${hero.replace(/\s+/g, " ").slice(0, 90)})`);
  ok(errors.length === 0, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  await ctx.close();
}
await browser.close(); server.close();
console.log(failed ? `✗ ${failed} failed` : "intflow: all passed");
process.exit(failed ? 1 : 0);
