// Salary in early (owner's choice, 29 Dec 2026), the way a person would: a salary added on the 29th starts as "Counts
// for: <next month>", the entry says so in the list, and Money's month-end leaves it out while today's balance has it.
// An entry dated after today doesn't move today's balance.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const harness = (await build({ entryPoints: ["tests/parity/harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.writeHead(200, { "content-type": T[".json"] }).end(await readFile("tests/fixtures/sample-export.json"));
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
  const p = await ctx.newPage(), errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date(2026, 11, 29, 10, 0));   // 29 December
  await p.goto(`${base}/harness.html#/money/home`);
  const V = "#moneyView #view", L = "#mvLayer", settle = () => p.waitForTimeout(450);
  const set = (sel, v) => p.$eval(sel, (e, x) => { e.value = x; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, v);
  const text = async (sel = V) => (await p.innerText(sel)).replace(/\s+/g, " ");
  await p.waitForSelector(`${V} .hero, ${V} .s-home, ${V} .advbtn`, { timeout: 15000 });
  const salaryCat = await p.evaluate(() => S.data.categories.find((c) => c.kind === "income" && /salary/i.test(c.name))?.id);
  ok(!!salaryCat, "the sample data has a Salary category");
  const main = await p.evaluate(() => mainId());
  const before = await p.evaluate(() => monthEnd("2026-12"));

  // the form: income, Salary, on the 29th → Counts for January
  await p.click("#moneyAdd"); await p.waitForSelector(`${L} #f_amount`); await settle();
  ok(await p.isHidden(`${L} #w_forYm`), "an expense has no Counts for");
  await p.click(`${L} #tseg [data-k="income"]`); await settle();
  ok(await p.isVisible(`${L} #w_forYm`), "an income has Counts for");
  await p.fill(`${L} #f_amount`, "150000");
  await set(`${L} #f_categoryId`, salaryCat); await settle();
  ok(await p.inputValue(`${L} #f_forYm`) === "2027-01" && /Jan 2027/.test(await p.innerText(`${L} #f_forYm option:checked`)), "a salary on the 29th starts as Counts for: Jan 2027");
  await set(`${L} #f_date`, "2026-12-10"); await settle();
  ok(await p.inputValue(`${L} #f_forYm`) === "", "…on the 10th it's the month it came in");
  await set(`${L} #f_date`, "2026-12-29"); await settle();
  ok(await p.inputValue(`${L} #f_forYm`) === "2027-01", "…back on the 29th, January again");
  await set(`${L} #f_accountId`, main);
  await p.click(`${L} #sv`); await settle();
  const saved = await p.evaluate(() => S.data.txns.find((t) => t.type === "income" && t.amount === 150000 && t.date === "2026-12-29"));
  ok(saved?.forYm === "2027-01", "it's saved dated the 29th, for January");
  ok(await p.evaluate(() => monthEnd("2026-12")) === before, "December's month-end (its carry-over) leaves it out");

  // the list says so
  await p.evaluate(() => go("activity")); await settle();
  ok(/For Jan/.test(await text()), "Entries shows it 'For Jan'");

  // editing keeps the choice
  await p.evaluate((id) => document.querySelector(`#moneyView [data-tx="${id}"]`)?.click(), saved.id); await p.waitForSelector(`${L} #f_forYm`); await settle();
  ok(await p.inputValue(`${L} #f_forYm`) === "2027-01", "editing it keeps Counts for: January");
  await set(`${L} #f_forYm`, ""); await p.click(`${L} #sv`); await settle();
  ok(!(await p.evaluate((id) => S.data.txns.find((t) => t.id === id)?.forYm, saved.id)), "…and it can be set back to December");
  ok(await p.evaluate(() => monthEnd("2026-12")) === before + 150000, "…then December's month-end has it");

  // an entry dated after today: not in today's balance
  await p.evaluate(() => go("accounts")); await settle();
  const bal = async () => p.evaluate((m) => { const r = document.querySelector(`#moneyView [data-acc="${m}"] .amt`); return r ? r.textContent : ""; }, main);
  await p.click('#moneyView [data-acct="banks"]').catch(() => {}); await settle();
  const b0 = await bal();
  await p.evaluate((m) => upsert("txns", { id: uid(), type: "expense", accountId: m, date: "2027-01-05", amount: 12345, categoryId: S.data.categories.find((c) => c.kind === "expense")?.id }), main); await settle();
  ok(b0 && await bal() === b0, `an expense dated 5 January doesn't change today's balance (${b0})`);

  ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  await ctx.close();
}
await browser.close(); server.close();
if (failed) { console.error(`${failed} check(s) failed`); process.exit(1); }
console.log("Salary in early works");
