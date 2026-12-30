// Kite links: HDFC, the wallet and each stock (mockups 82 to 86, 30 Dec 2026). The real screens, made-up data.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const harness = (await build({ entryPoints: ["tests/parity/harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json" };
const sun = process.argv.includes("--sun");
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.writeHead(200, { "content-type": T[".json"] }).end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/harness.html") return res.writeHead(200, { "content-type": T[".html"] }).end('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/money/mv.css"><main id="main"></main><script type="module" src="/harness.js"></script>');
  try { const f = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, "")); res.writeHead(200, { "content-type": T[extname(f)] ?? "application/octet-stream" }).end(await readFile(f)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch(); let failed = 0;
const ok = (c, what) => { if (c) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what}`); } };
const SHOTS = process.env.SHOTS, V = "#moneyView #view", L = "#mvLayer .sheet";
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, ...(SHOTS ? { deviceScaleFactor: 2 } : {}) }), p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
await p.clock.install({ time: new Date("2026-12-06T10:00:00") });
await p.goto(`${base}/harness.html#/money/home`); await p.waitForSelector(`${V} .advbtn, ${V} .hero, ${V} .s-home`, { timeout: 15000 });
const settle = (ms = 400) => p.waitForTimeout(ms), txt = async (s = L) => (await p.innerText(s)).replace(/\s+/g, " "), on = (sel) => p.click(sel), shot = async (n, full) => { if (SHOTS) { await settle(500); if (full) await p.setViewportSize({ width: 393, height: 1500 }); await settle(200); await p.screenshot({ path: `${SHOTS}/${n}.png` }); if (full) await p.setViewportSize({ width: 393, height: 852 }); } };
const mv = (s = "#moneyView") => p.evaluate((s) => document.querySelector(s).scrollWidth <= innerWidth, s), bals = () => p.evaluate(() => ["hb", "kw"].map((id) => Math.round((live("accounts").find((a) => a.id === id).opening + live("txns").filter((x) => !x.hist).reduce((a, x) => a + (x.type === "transfer" ? (x.accountId === id ? -x.amount : x.toAccountId === id ? x.amount : 0) : x.accountId === id ? (x.type === "income" ? x.amount : -x.amount) : 0), 0)) * 100) / 100)), at = async (v) => { await p.evaluate((v) => { go("home"); go(v); }, v); await settle(); };
await p.evaluate(() => {
  const A = "INE000A01011", B = "INE000B01022", buy = (d, sym, isin, q, amt, o) => ({ k: "buy", d, sym, isin, q, amt, ...o });
  upsert("accounts", { id: "kw", name: "Kite", type: "wallet", opening: 50 }); upsert("accounts", { id: "hb", name: "HDFC Test", type: "bank", opening: 90000 }); upsert("categories", { id: "stc", name: "Stocks", kind: "income" });
  upsert("holdings", { id: "al", type: "Stock", name: "Alpha Motors", instrument: "Alpha Motors", platform: "Kite", px: "stk:" + A, openUnits: 30, openInvested: 9000, price: 420, inclTo: "2026-11-01" }); upsert("holdings", { id: "be", type: "Stock", name: "Beta Trust", instrument: "Beta Trust", platform: "Kite", px: "stk:" + B, openUnits: 15, openInvested: 1300, price: 95, inclTo: "2026-11-01" });
  const inv = (id, date, amount, units, instrument, accountId) => upsert("txns", { id, type: "investment", date, amount, units, instrument, accountId, invType: "Stock" });
  upsert("txns", { id: "x1", type: "expense", date: "2026-09-08", amount: 1200, accountId: "hb", categoryId: "stc", hist: true }); inv("i1", "2026-10-15", 1500, 4, "Alpha Motors", "hb"); inv("i2", "2026-10-15", 900, 10, "Beta Trust", "hb");
  upsert("txns", { id: "tt", type: "transfer", date: "2026-12-03", amount: 2300, accountId: "hb", toAccountId: "kw" }); inv("k1", "2026-12-03", 1600, 4, "Alpha Motors", "kw"); inv("k2", "2026-12-03", 630, 7, "Beta Trust", "kw");
  upsert("txns", { id: "v1", type: "income", date: "2026-08-20", amount: 240, accountId: "hb", categoryId: "stc", hist: true }); upsert("txns", { id: "v2", type: "income", date: "2026-07-20", amount: 50, accountId: "hb", categoryId: "stc", note: "Beta", hist: true }); upsert("txns", { id: "v3", type: "income", date: "2026-07-25", amount: 7, accountId: "hb", categoryId: "stc", hist: true });
  upsert("settings", { id: "kdiv", list: { a: { d: "2026-07-16", isin: A, sym: "ALPHA", q: 30, amt: 24000 } }, fys: {} });
  upsert("settings", { id: "kite", wallet: "kw", bank: "hb", start: "2026-12-03", led: {}, units: {}, ev: { o1: buy("2026-09-08", "ALPHA", A, 2, 70000, { no: true }), o2: buy("2026-09-08", "BETA", B, 5, 45000, { no: true }), n1: buy("2026-10-15", "ALPHA", A, 3, 111000, { no: true }), n2: buy("2026-10-16", "ALPHA", A, 1, 38000, { no: true }), n3: buy("2026-10-15", "BETA", B, 10, 92000, { no: true, tx: "i2", own: true }), d1: buy("2026-12-03", "ALPHA", A, 4, 160000, { tx: "k1" }), d2: buy("2026-12-03", "BETA", B, 7, 63000, { tx: "k2" }) } });
});
const b0 = await bals(); await at("kite"); let t = await txt(V); ok(/Kite links 4 things need your answer/.test(t), "the Kite page says what's waiting"); await on(`${V} [data-go="kitelinks"]`); await settle(); t = await txt(V);
ok(/4 of 8 linked/.test(t) && /October: 3 purchases skipped the wallet HDFC Test paid ₹2,400\. Kite shows ₹2,410/.test(t) && /September: one payment, 2 stocks/.test(t) && /2 dividends: which stock/.test(t) && /2 purchases/.test(t) && /1 dividend /.test(t), "what's linked, and the three questions"); await shot("1-links", true); ok(await mv(), "it fits");

console.log("October through the wallet");
await on(`${V} [data-kln]`); await settle(); t = await txt(); ok(/HDFC Test → Kite/.test(t) && /Kite → Alpha Motors 2 days, 4 units ₹1,490/.test(t) && /₹10 came from what was already in it/.test(t) && (t.match(/No change/g) ?? []).length === 2 && /Funds statement first/.test(t), "now and after, before it changes"); await shot("2-oct", true);
await on(`${L} #lY`); await settle(); ok(/Changed/.test(await txt()) && String(await bals()) === String(b0), "changed: both balances are as before"); await on(`${L} #lU`); await settle(); ok(await p.evaluate(() => live("txns").find((x) => x.id === "i1").accountId) === "hb" && String(await bals()) === String(b0), "Undo puts it back");
await on(`${V} [data-kln]`); await settle(); await on(`${L} #lY`); await settle(); await on(`${L} #lD`); await settle(); ok(!/skipped the wallet/.test(await txt(V)), "and it isn't asked again");

console.log("September: one payment, two stocks");
await on(`${V} [data-klo]`); await settle(); t = await txt(); ok(/Link ₹1,200 to these/.test(t) && /₹50 more went out/.test(t), "what it paid for"); await shot("3-sep"); await on(`${L} #oY`); await settle(); ok(/2 older purchases/.test(await txt(V)) && String(await bals()) === String(b0), "linked; no balance changed");
await at("kitemoney"); if (await p.$(`${V} [data-kmon="2026-09"][aria-expanded="false"]`)) await on(`${V} [data-kmon="2026-09"]`); await settle(); t = await txt(V); ok(/Paid by ₹1,200 on 8 September 2026/.test(t) && !(await p.$(`${V} [data-kadd]`)), "Every month's money shows it, with nothing to add"); await shot("4-months", true);

console.log("Dividends");
await at("kitelinks"); await on(`${V} [data-kld]`); await settle(); t = await txt(); ok(/₹7 into HDFC Test/.test(t) && /It has no note/.test(t) && /1 of 2/.test(t), "one with no note: pick, or not a dividend"); await shot("5-div"); await on(`${L} #lL`); ok(!!(await p.$(`${L} #lqS`)), "nothing chosen: it waits"); await on(`${L} input[name=lq][value=""]`); await on(`${L} #lL`); await settle();
t = await txt(); ok(/Your note: “Beta”/.test(t) && /Beta Trust Your note names it/.test(t) && await p.isChecked(`${L} input[value="be"]`) && /2 of 2/.test(t), "the next: the stock the note names is ticked"); await shot("6-div2"); await on(`${L} #lL`); await settle(); t = await txt(V); ok(/All linked/i.test(t) && !/Need your answer/i.test(t) && String(await bals()) === String(b0), "all linked"); await shot("7-all", true);

console.log("The entry, the stock's page and one purchase");
const edit = async (id) => { await p.evaluate((id) => { S.gHold = "al"; go("home"); go("gainhold"); }, id); await settle(); };
await edit("v1"); t = await txt(V); ok(/Dividend, ₹240/.test(t) && /Bought 3 at ₹370/.test(t), "the stock's page has the dividend kept under Stocks"); await shot("8-stock", true);
await on(`${V} [data-tx="v1"]`); await settle(); t = await txt(); ok(/Stock/.test(t) && await p.isVisible(`${L} #f_divOf`) && /From Kite: Alpha Motors/.test(await p.innerText(`${L} #f_divOf`)) && /Matches Kite ₹8 a share, 30 shares/.test(t), "its entry: the Stock dropdown, and what Kite says"); await shot("9-entry", true); await p.evaluate(() => closeModal()); await settle();
await on(`${V} [data-klp="d1"]`); await settle(); t = await txt(V); ok(/Bought 3 December 2026 ₹1,600/.test(t) && /HDFC Test → Kite One transfer for 2 purchases ₹2,300/.test(t) && /Same transfer: Beta Trust/.test(t) && /Matches Kite/.test(t), "one purchase from start to end"); await shot("10-path", true);
await on(`${V} [data-klk]`); await settle(); ok(/As in Kite/.test(await txt()), "it opens to edit"); await p.evaluate(() => closeModal()); await on(`${V} [data-klp="d2"]`); await settle(); ok(/₹630/.test(await txt(V)), "the other one from the same transfer opens");
await p.evaluate(() => { S.kPath = "o1"; go("home"); go("kitepath"); }); await settle(); ok(/One payment for 2 purchases/.test(await txt(V)) && /In Kite's own file/.test(await txt(V)), "an older one: its payment, as entered");

console.log("Bigger text");
await p.evaluate(() => { const h = document.documentElement; h.classList.add("big"); h.style.setProperty("--ts", "1.35"); }); for (const v of ["kitelinks", "kitepath", "gainhold"]) { await at(v); ok(await mv(), `${v} fits`); await shot(`11-big-${v}`, true); }
ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`); await browser.close(); server.close(); process.exit(failed ? 1 : 0);
