// The pickers that replaced Android's suggestion lists (approved 9 Dec 2026), the way a person would on the made-up
// sample: Investment in a new entry (search, pick a holding, its type filled in, a stock's charges suggested, + New),
// note, tags and "already in my balances" folded under More, the same picker in Plan › Regular and a holding's form,
// and tag chips in bulk Tag and a payer's "Always tag with".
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
  const L = "#mvLayer";
  // a stock holding to pick
  await p.evaluate(() => upsert("holdings", { id: "hstk", type: "Stock", name: "TESTCO (Kite)", instrument: "TESTCO", platform: "Kite", openUnits: 10, openInvested: 3000, price: 400 }));
  await p.click(".fab"); await settle();
  await p.click(`${L} #tseg button[data-k="investment"]`); await settle();
  ok(await p.isVisible(`${L} #ip_btn_f_instrument`) && (await p.getAttribute(`${L} #f_instrument`, "type")) === "hidden" && !(await p.$(`${L} datalist`)), "Investment is a picker, not a suggestion list");
  ok(await p.isVisible(`${L} #invMore`) && await p.isHidden(`${L} #w_note`) && await p.isHidden(`${L} #w_tags`) && await p.isHidden(`${L} #w_hist`), "note, tags and already-in-balances are folded under More");
  await p.fill(`${L} #f_amount`, "1000");
  await p.click(`${L} #ip_btn_f_instrument`); await settle();
  ok(await p.isVisible(`${L} .ipbody`), "tapping opens the list, every time");
  await p.fill(`${L} .cppanel:not([hidden]) input[type=search]`, "kite"); await settle();
  const rows = await p.$$eval(`${L} .ipbody [data-ipick]`, (l) => l.map((b) => b.textContent.replace(/\s+/g, " ")));
  ok(rows.some((r) => /TESTCO/.test(r) && /Stock · Kite/.test(r)), `search finds the holding by platform, shown with its type (${rows.join(" | ")})`);
  await p.click(`${L} .ipbody [data-ipick="TESTCO"]`); await settle();
  ok((await p.inputValue(`${L} #f_instrument`)) === "TESTCO" && (await p.inputValue(`${L} #f_invType`)) === "Stock", "picking it fills the name and the type");
  ok((await p.inputValue(`${L} #f_charges`)) === "1.19", `a stock's charges are suggested (${await p.inputValue(`${L} #f_charges`)})`);
  await p.click(`${L} #ip_btn_f_instrument`); await settle();
  await p.fill(`${L} .cppanel:not([hidden]) input[type=search]`, "Brand New Fund"); await settle();
  await p.click(`${L} .ipbody [data-ipnew]`); await settle();
  ok((await p.inputValue(`${L} #f_instrument`)) === "Brand New Fund", "+ New takes a name that isn't there yet");
  await p.click(`${L} #invMore`); await settle();
  ok(await p.isVisible(`${L} #w_note`) && await p.isVisible(`${L} #w_tags`) && await p.isVisible(`${L} #w_hist`), "More shows them");
  await p.click(`${L} #cx`); await settle();
  // Plan › Regular: the same picker, the type filled in
  await p.evaluate(() => { location.hash = "#/money/plan"; }); await settle();
  await p.locator(`${V} [data-pt="regular"]`).click(); await settle();
  await p.locator(`${V} button`).filter({ hasText: /^\+ Add/ }).first().click().catch(() => {}); await settle();
  if (await p.$(`${L} #rseg`)) {
    await p.click(`${L} #rseg button[data-k="investment"]`); await settle();
    await p.click(`${L} #ip_btn_f_instrument`); await settle();
    await p.click(`${L} .ipbody [data-ipick="TESTCO"]`); await settle();
    ok((await p.inputValue(`${L} #f_invType`)) === "Stock", "Plan › Regular: picking a holding fills its type");
    await p.click(`${L} #cx`); await settle();
  } else ok(false, "Plan › Regular's add form opens");
  // bulk Tag and a payer's "Always tag with": tag chips
  await p.evaluate(() => upsert("txns", { id: "tg1", type: "expense", amount: 10, date: today(), accountId: live("accounts")[0].id, categoryId: live("categories").find((c) => c.kind === "expense").id, tags: ["Trip"] }));
  await p.evaluate(() => { location.hash = "#/money/activity"; }); await settle();
  await p.click(`${V} .txdots>summary`); await p.click(`${V} #txSel`); await settle();   // Select is behind ⋯ (approved 10 Dec 2026)
  await p.click(`${V} .row[data-tx]`); await settle();
  await p.click(`${V} [data-bulk="tag"]`); await settle();
  ok(await p.isVisible(`${L} #tc_f_tag`) && !(await p.$(`${L} datalist`)), "bulk Tag shows your tags as chips");
  await p.click(`${L} #tc_f_tag [data-tchip="Trip"]`); await settle();
  ok((await p.inputValue(`${L} #f_tag`)) === "Trip", "…and a chip fills the tag");
  await p.click(`${L} #cx`); await settle();
  await p.click(`${V} .txdots>summary`).catch(() => {}); await p.click(`${V} #txSel`).catch(() => {}); await settle();
  await p.evaluate(() => { location.hash = "#/money/more/payers"; }); await settle();
  if (await p.$(`${V} #addPayer`)) {
    await p.click(`${V} #addPayer`); await settle();
    ok(await p.isVisible(`${L} #tc_f_tag`), "a payer's Always tag with shows your tags as chips");
    await p.click(`${L} #cx`); await settle();
  }
  ok(errors.length === 0, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  await ctx.close();
}
await browser.close(); server.close();
console.log(failed ? `✗ ${failed} failed` : "pickflow: all passed");
process.exit(failed ? 1 : 0);
