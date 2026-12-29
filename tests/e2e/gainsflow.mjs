// Funds and stocks (approved mockups, 26 Dec 2026), the way a person would on made-up holdings: the list with LTCG, STCG
// and tax, "If I withdraw", a purchase and a sale by hand (money into the bank, units out), a dividend's stock, undoing a
// wrong link, and a tradebook sale's own form when it's opened from the list of entries.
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
  await p.evaluate(() => {
    const day = (n) => { const x = new Date(`${today()}T00:00:00Z`); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10); };
    // what the sample itself holds would mix into the sums
    for (const h of live("holdings")) if (["Mutual Fund", "Stock", "US Stocks", "Gold"].includes(h.type)) upsert("holdings", { ...h, deleted: true });
    for (const t of live("trades")) upsert("trades", { ...t, deleted: true });
    for (const t of live("txns")) if (t.type === "investment") upsert("txns", { ...t, deleted: true });
    upsert("holdings", { id: "gf", type: "Mutual Fund", name: "Test Index Fund", openUnits: 1000, openInvested: 256000, price: 320, priceDate: today(), inclTo: today() });
    upsert("holdings", { id: "gs", type: "Stock", name: "TESTCO", openUnits: 100, openInvested: 78000, price: 960, priceDate: today(), inclTo: today() });
    upsert("holdings", { id: "gu", type: "US Stocks", ccy: "USD", name: "US Test ETF", openUnits: 3, openInvested: 119000, price: 500, fx: 90, priceDate: today(), inclTo: today() });
    const buy = (id, hold, n, qty, price, more = {}) => upsert("trades", { id, hold, broker: "By hand", sym: "x", isin: "", date: day(n), side: "buy", qty, price, ...more });
    buy("b1", "gf", 1000, 300, 200); buy("b2", "gf", 800, 250, 250); buy("b3", "gf", 290, 250, 290);
    buy("b4", "gs", 700, 100, 780); buy("b5", "gu", 900, 2, 420, { ccy: "USD" }); buy("b6", "gu", 100, 1, 440, { ccy: "USD" });
    upsert("categories", { id: "gdv", name: "Dividends", kind: "income" });
    upsert("txns", { id: "d1", type: "income", amount: 600, date: day(20), accountId: mainId(), categoryId: "gdv", note: "TESTCO dividend" });
    upsert("txns", { id: "d2", type: "income", amount: 250, date: day(40), accountId: mainId(), categoryId: "gdv", note: "NACH credit" });
    S.accTab = "invest"; go("accounts");
  });
  await settle();
  ok(/Gains and tax/.test(await text()), "Accounts, Investments has the way in"); await shot("accounts");
  await p.click(`${V} [data-go="gains"]`); await settle();
  let t = await text();
  ok(/1,25,000 left until 31 March/.test(t) && /LTCG ₹53,500/.test(t) && /STCG ₹7,500/.test(t) && /₹1,560/.test(t), "the fund: LTCG ₹53,500, STCG ₹7,500 and ₹1,560 tax");
  ok(/200 units of Test Index Fund have no purchase date/.test(t), "units with no date are named, not guessed");
  ok(/LTCG ₹14,400/.test(t) && /STCG ₹5,400/.test(t), "US shares in rupees at the dollar rate"); await shot("list");
  await p.click(`${V} [data-ghold="gf"]`); await settle(); t = await text();
  ok(/Everything that happened/i.test(t) && /Bought 300 at ₹200/.test(t) && /Short-term/.test(t) && /Long-term from/.test(t), "the fund's page lists each purchase with its own date"); await shot("fund");
  await p.click(`${V} [data-gact="wd"]`); await settle();
  await p.fill(`${V} #gwIn`, "2,40,000"); await settle(); t = await text();
  ok(/STCG ₹6,000/.test(t) && /₹1,248/.test(t) && /You keep.*₹2,38,752/.test(t), "taking out ₹2,40,000: ₹1,248 tax, ₹2,38,752 kept");
  ok(/up to ₹1,76,000/.test(t), "…and how much could go with no tax"); await shot("withdraw");
  ok(await p.evaluate(() => document.activeElement?.id === "gwIn"), "typing keeps its place");
  await p.click(`${V} [data-gmode="all"]`); await settle();
  ok(/₹2,56,000/.test(await text()), "All of it: every dated unit"); await shot("withdraw-all");
  // the missing 200 units, by hand
  await p.evaluate(() => go("gaindates")); await settle(); ok(/200 left/.test(await text()), "Purchase dates says what's left"); await shot("dates");
  await p.click(`${V} [data-gact="buy"]`); await settle();
  await p.evaluate(() => { const s = document.querySelector("#mvLayer #f_ghold"); s.value = "gf"; s.dispatchEvent(new Event("change", { bubbles: true })); });
  const d115 = await p.evaluate(() => { const x = new Date(`${today()}T00:00:00Z`); x.setUTCDate(x.getUTCDate() - 115); return x.toISOString().slice(0, 10); });
  await p.fill(`${L} #f_gdate`, d115); await p.fill(`${L} #f_gqty`, "200"); await p.fill(`${L} #f_gprice`, "305"); await settle();
  ok(/₹61,000/.test(await text(L)), "a purchase by hand adds itself up"); await shot("addbuy");
  const before = await p.evaluate(() => JSON.stringify([byId("holdings", "gf").openUnits, monthEnd(ymOf(today()))]));
  await p.click(`${L} #sv`); await settle();
  ok(/All dated/.test(await text()) && before === await p.evaluate(() => JSON.stringify([byId("holdings", "gf").openUnits, monthEnd(ymOf(today()))])), "…gives the units their date and changes no balance");
  // a sale: money in, units out
  await p.click(`${V} [data-gact="sale"]`); await settle();
  await p.evaluate(() => { const s = document.querySelector("#mvLayer #f_ghold"); s.value = "gf"; s.dispatchEvent(new Event("change", { bubbles: true })); });
  await p.fill(`${L} #f_gqty`, "2000"); await p.fill(`${L} #f_gprice`, "310"); await p.click(`${L} #sv`); await settle();
  ok(await p.isVisible(`${L} #f_gqty`), "more than you hold isn't saved");
  await p.fill(`${L} #f_gqty`, "400"); await p.fill(`${L} #f_gprice`, "310"); await p.evaluate(() => { document.querySelector("#mvLayer #f_gacc").value = mainId(); }); await settle();
  ok(/LTCG ₹39,000 STCG ₹0/.test(await text(`${L} #gsum`)), "a sale shows its gain first: 300 × ₹110 and 100 × ₹60"); await shot("addsale");
  const m0 = await p.evaluate(() => monthEnd(ymOf(today()))); await p.click(`${L} #sv`); await settle();
  ok(Math.abs(await p.evaluate(() => monthEnd(ymOf(today()))) - m0 - 124000) < 0.01, "the bank gets ₹1,24,000");
  await p.evaluate(() => go("gains")); await settle(); t = await text();
  ok(/₹86,000 left/.test(t) && /Sold this year/i.test(t) && /Value ₹1,92,000/.test(t), "600 units left, ₹86,000 of the free gain left"); await shot("list-after");
  const sid = await p.evaluate(() => live("txns").find((x) => x.sale)?.id);
  await p.evaluate(() => { S.f = { ...S.f, period: "month", type: "all", q: "", cat: "", acc: "" }; go("activity"); }); await settle();
  ok(/Sold Test Index Fund/.test(await text()), "the sale is in the list of entries");
  await p.evaluate((id) => document.querySelector(`#moneyView [data-tx="${id}"]`).click(), sid); await settle();
  ok(/Edit a sale/.test(await text(L)) && (await p.inputValue(`${L} #f_gqty`)) === "400", "…and opens as a sale"); await p.click(`${L} #cx`); await settle();
  // dividends
  await p.evaluate(() => go("gaindivs")); await settle(); t = await text();
  ok(/Linked by itself/i.test(t) && /Not linked/i.test(t), "one dividend linked by its note, one not"); await shot("dividends");
  await p.click(`${V} [data-gundo="d1"]`); await settle();
  ok(await p.evaluate(() => byId("txns", "d1").divOf === "") && !/Linked by itself/i.test(await text()), "Undo unlinks it, and it stays unlinked");
  await p.click(`${V} [data-gdiv="d2"]`); await settle(); await p.selectOption(`${L} #f_gdiv`, "gs").catch(() => p.evaluate(() => { document.querySelector("#mvLayer #f_gdiv").value = "gs"; })); await p.click(`${L} #sv`); await settle();
  ok(await p.evaluate(() => byId("txns", "d2").divOf === "gs"), "a dividend can be given its stock");
  // the form
  await p.evaluate(() => document.querySelector(".fab, #moneyAdd").click()); await settle();
  await p.click(`${L} #tseg button[data-k="income"]`); await settle();
  ok(await p.isHidden(`${L} #w_divOf`), "Which stock? is only for dividends");
  await p.evaluate(() => { const s = document.querySelector("#mvLayer #f_categoryId"); s.value = "gdv"; s.dispatchEvent(new Event("change", { bubbles: true })); });
  await p.fill(`${L} #f_amount`, "600"); await p.fill(`${L} #f_note`, "TESTCO interim"); await settle();
  ok(await p.isVisible(`${L} #w_divOf`) && /From the note: TESTCO/.test(await p.evaluate(() => document.querySelector("#mvLayer #f_divOf").options[0].textContent)), "a new dividend finds its stock from the note"); await shot("form");
  await p.fill(`${L} #f_date`, await p.evaluate(() => byId("txns", "d1").date)); await p.click(`${L} #sv`); await settle();
  ok(await p.isVisible(`${L} #f_amount`), "the same dividend again is asked about once"); await p.click(`${L} #sv`); await settle();
  ok(await p.evaluate(() => live("txns").filter((x) => x.amount === 600 && x.categoryId === "gdv").length === 2), "…and saved on the second tap");
  await p.evaluate(() => { S.gHold = "gs"; go("gainhold"); }); await settle(); ok(/₹850/.test(await text()), "the stock's page adds up its dividends"); await shot("stock");
  await p.click(`${V} [data-gact="add"]`); await settle(); await p.click(`${L} #aD`); await settle(); ok(await p.inputValue(`${L} #f_divOf`) === "gs" && /dividend/i.test(await p.$eval(`${L} #f_categoryId`, (e) => e.selectedOptions[0]?.textContent ?? "")) && /dividend/.test(await p.inputValue(`${L} #f_note`)), "Add a dividend: income, in Dividends, already for this stock"); await p.fill(`${L} #f_amount`, "120"); await p.click(`${L} #sv`); await settle(); ok(/₹970/.test(await text()), "…₹970 now");
  await p.evaluate(() => { S.gHold = "gu"; go("gainhold"); }); await settle(); await shot("us");
  await p.evaluate(() => go("gainguide")); await settle(); ok(/camsonline/.test(await text()), "how to get the statements"); await shot("guide");
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "nothing runs off the side");
  ok(!errors.length, `no errors ${errors.join(" | ")}`);
  await ctx.close();
}
await browser.close(); server.close();
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log("Funds and stocks work");
