// US stocks from a broker's statements, and the CA's report (mockups 87 to 95, 30 Dec 2026). The real screens and made-up PDFs.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { INDSTORY, pdf, STORY } from "./_statement.mjs";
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
  upsert("accounts", { id: "kw", name: "Kite", type: "wallet", opening: 50 }); upsert("accounts", { id: "hb", name: "HDFC Test", type: "bank", opening: 90000 });
  upsert("txns", { id: "e1", type: "expense", date: "2026-11-02", amount: 100, accountId: "hb" });
  upsert("holdings", { id: "u1", type: "US Stocks", name: "ALFA (Alfa Motors)", instrument: "ALFA (Alfa Motors)", platform: "Vested", px: "us:ALFA", ccy: "USD", openUnits: 4, openInvested: 9999, usdCost: 60, price: 27, fx: 92, inclTo: "2026-01-01" });
  upsert("txns", { id: "e2", type: "expense", date: "2025-01-05", amount: 8900, accountId: "hb", note: "Fridge", hist: true });
  upsert("trades", { id: "old1", broker: "Vested", sym: "ALFA", side: "buy", date: "2025-01-01", qty: 4, price: 15, ccy: "USD" });
});
const files = (L) => L.map((s) => ({ name: `${s.ym}.pdf`, mimeType: "application/pdf", buffer: pdf(s) })), load = async (list) => { await p.setInputFiles(`${V} #uF1`, files(list)); await p.waitForSelector(`${L} .btns`, { timeout: 20000 }); await settle(); };
const bank = () => bals().then((b) => b[0]), before = await bank(); let t;

console.log("Loading the statements");
await at("accounts"); if (await p.$(`${V} [data-acctab="invest"]`)) await on(`${V} [data-acctab="invest"]`); await at("vested"); t = await txt(V); ok(/Load your account statements/.test(t) && /Account Statements/.test(t), "where to get them"); await shot("1-start", true);
await load([STORY[0]]); t = await txt(); ok(/Up to January 2025 only/.test(t) && !(await p.$(`${L} #uY`)), "only the oldest one: it asks for the rest, and saves nothing"); await on(`${L} #uN`); await settle();
await load([STORY[0], STORY[2], STORY[3]]); t = await txt(); ok(/3 statements read/.test(t) && /A statement is missing: February 2025 to September 2025/.test(t) && /\$1\.50 came in/.test(t), "a missing one is named, with what's off"); ok(!(await p.$(`${L} #uY`)) && /Nothing is saved yet/.test(t), "and nothing can be saved without it"); await shot("1-gap", true);
await p.setInputFiles(`${L} #uMore`, files([STORY[1]])); await p.waitForSelector(`${L} #uY`, { timeout: 20000 }); await settle(); t = await txt(); ok(/4 statements read/.test(t) && /No month is missing/.test(t) && /1 stock matches/.test(t) && /2 purchases, 1 dividend/.test(t) && /1 fee, 1 payout/.test(t) && /Your banks and everything else No change/.test(t), "what they say, before anything is saved"); await shot("2-read", true);
ok(await p.evaluate(() => !!live("trades").find((x) => x.id === "old1")), "nothing is saved yet"); await on(`${L} #uY`); await settle();
t = await txt(); ok(/What did the \$102\.00 cost you/.test(t) && await p.$eval(`${L} #f_ubank`, (e) => e.value) === "hb" && (await p.$eval(`${L} #f_upre`, (e) => e.value)) === "", "asks what the dollars cost, HDFC first; an entry about something else isn't taken by itself"); await on(`${L} #dN`); await settle(); ok(/What did the/.test(await txt()), "not without an amount");
await p.fill(`${L} #f_uinr`, "8670"); await p.fill(`${L} #f_ugst`, "36"); await settle(); t = await txt(); ok(/₹85\.00 a dollar/.test(t) && /₹8,706/.test(t) && /₹121/.test(t) && /balance doesn't change/.test(t), "his rate, and the charges kept apart"); await shot("3-cost", true); await on(`${L} #dN`); await settle();
t = await txt(); ok(/BETA: paid out in cash/.test(t) && /5 May 2026/.test(t) && /1 at \$50\.00/.test(t) && /short-term/.test(t), "a company paid out in cash: shown, not guessed"); await shot("4-payout", true); await on(`${L} #pY`); await settle(); t = await txt(); ok(/Vested is up to date/.test(t) && /\$52\.50 in the wallet/.test(t), "done");
const s = await p.evaluate(() => ({ old: !!live("trades").find((x) => x.id === "old1"), w: live("accounts").filter((a) => a.name === "Vested wallet").length, tr: live("txns").filter((x) => x.type === "transfer" && x.toAccountId && x.hist && x.amount === 8670).length, gst: live("txns").filter((x) => x.amount === 36 && x.hist).length, inv: live("holdings").find((h) => h.id === "u1").openInvested }));
ok(!s.old && s.w === 1 && s.tr === 1 && s.gst === 1 && s.inv === 5100 && (await bank()) === before, `the old figures are replaced and the bank is as it was (${JSON.stringify(s)})`);
await on(`${L} #zU`); await settle(); ok(await p.evaluate(() => !!live("trades").find((x) => x.id === "old1") && live("holdings").find((h) => h.id === "u1").openInvested === 9999 && !live("accounts").some((a) => a.name === "Vested wallet")) && (await bank()) === before, "Undo puts everything back");
await load(STORY); await on(`${L} #uY`); await settle(); await p.fill(`${L} #f_uinr`, "8670"); await p.fill(`${L} #f_ugst`, "36"); await on(`${L} #dN`); await settle(); await on(`${L} #pY`); await settle(); await on(`${L} #zD`); await settle();

console.log("The page, the wallet and next month");
t = await txt(V); ok(/1 stock, \$108\.00 at ₹92\.00/.test(t) && /Paid ₹5,100/.test(t) && /₹9,936/.test(t) && /BETA payout, short-term/.test(t) && /HDFC Test → Vested wallet/.test(t) && /Charges GST and Vested's fee ₹121/.test(t), `value, profit, the payout's tax and where the money went${failed ? t : ""}`); await shot("5-page", true); ok(await mv(), "it fits");
await on(`${V} [data-go="vestedwal"]`); await settle(); t = await txt(V); ok(/\$52\.50/.test(t) && /BETA paid out in cash/.test(t) && /US tax on ALFA's dividend/.test(t) && /2 purchases ALFA, BETA/.test(t) && (t.match(/Same as/g) ?? []).length === 4, "the wallet has every line, and ends as the statement does"); await shot("6-wallet", true);
await at("vested"); await load([{ ym: "2026-06", last: 52.5, cash: 53.5, hold: [["ALFA", "ALFA MOTORS INC", 4, 60, 27]], act: [["2026-06-10", "2026-06-10", "DIV", "ALFA - ALFA MOTORS INC COM", 0, 0, 1]] }, STORY[3]]); await on(`${L} #uY`); await settle(); t = await txt(); ok(/Vested is up to date/.test(t) && /June 2026/.test(t), "a new month: nothing asked again"); await on(`${L} #zD`); await settle();
ok(await p.evaluate(() => live("accounts").filter((a) => a.name === "Vested wallet").length === 1 && live("txns").filter((x) => x.amount === 8670).length === 1) && (await bank()) === before, "one wallet, one transfer, however often it's loaded");

console.log("For the CA");
await on(`${V} [data-go="usca"]`); await settle(); t = await txt(V); ok(/2025-26/.test(t) && /January to December 2025/.test(t) && /Table A2|table A2/.test(t) && /Form 67/.test(t), "the last full year first"); await shot("7-ca", true); ok(await mv(), "it fits");
await on(`${V} [data-cap="a3"]`); await settle(); t = await txt(V); ok(/Alfa Motors/i.test(t) && /Beta Games/i.test(t), "one line for each purchase"); await shot("8-a3", true); await p.locator(`${V} [data-cal]`).first().click(); await settle(); t = await txt(); ok(/Highest in the year/.test(t) && /at SBI ₹/.test(t) && !/₹0\.00/.test(t), "how one was worked out"); await shot("9-lot", true); await on(`${L} #cD`); await settle();
for (const k of ["a2", "fsi", "tr", "sbi"]) { await at("usca"); await on(`${V} [data-cap="${k}"]`); await settle(); t = await txt(V); ok(k === "a2" ? /DriveWealth/.test(t) : k === "fsi" ? /Dividends/.test(t) : k === "tr" ? /\$0\.50/.test(t) : /31 December 2025/.test(t), `the ${k} part`); await shot(`10-${k}`, true); }
await at("usca"); for (const [k, ext] of [["xlsx", "xlsx"], ["pdf", "pdf"]]) { await p.evaluate(() => { Object.defineProperty(navigator, "canShare", { value: () => false, configurable: true }); }); const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 15000 }), on(`${V} [data-us="${k}"]`)]); ok(dl.suggestedFilename() === `US stocks for CA 2025-26.${ext}`, `the ${ext} file`); }
await on(`${V} [data-us="year"]`); await settle(); await p.locator(`${L} [data-y="2026"]`).click(); await settle(); t = await txt(V); ok(/2026-27/.test(t) && /Form 44/.test(t) && /Not complete yet/.test(t), "this year says it isn't complete");
await p.evaluate(() => { const h = document.documentElement; h.classList.add("big"); h.style.setProperty("--ts", "1.35"); }); for (const v of ["vested", "vestedwal", "usca", "uscap"]) { await at(v); ok(await mv(), `${v} fits with big text`); await shot(`20-${v}-big`, true); }

console.log("INDmoney, the same way");
await p.evaluate(() => { const h = document.documentElement; h.classList.remove("big"); h.style.removeProperty("--ts"); upsert("holdings", { id: "u9", type: "US Stocks", name: "GAMA (Gama Tech ETF)", instrument: "GAMA (Gama Tech ETF)", platform: "INDmoney", px: "us:GAMA", ccy: "USD", openUnits: 6.1, openInvested: 8000, usdCost: 92, price: 20, fx: 92, inclTo: "2026-01-01" }); upsert("txns", { id: "pay1", type: "expense", date: "2025-02-03", amount: 5300, accountId: "hb", note: "US Stocks", hist: true }); });
await at("indus"); await p.setInputFiles(`${V} #uF1`, files([STORY[0]].map((s) => ({ ...s, by: "VF Securities" })))); await settle(1500); ok(/That's a Vested statement/.test(await p.innerText("body")) && !(await p.$(`${L} #uY`)), "Vested's statement isn't taken here"); await load(INDSTORY); t = await txt(); ok(/2 statements read/.test(t) && /No month is missing/.test(t) && /1 stock matches/.test(t) && /3 purchases, 1 dividend/.test(t), "both layouts"); await on(`${L} #uY`); await settle();
t = await txt(); ok(/\$60\.00 cost you/.test(t) && await p.$eval(`${L} #f_upre`, (e) => e.value) === "pay1" && await p.$eval(`${L} #f_uinr`, (e) => e.value.replace(/,/g, "")) === "5300", "his own payment is found and used"); await p.fill(`${L} #f_ugst`, "50"); await settle(); t = await txt(); ok(/₹87\.50 a dollar/.test(t) && /₹5,300/.test(t) && /isn't counted twice/.test(t), "the GST is taken out of it"); await shot("30-ind-cost", true); await on(`${L} #dN`); await settle();
ok(/\$30\.00 cost you/.test(await txt()) && !(await p.$(`${L} #f_upre`)), "the second one has no entry"); await on(`${L} #dX`); await settle(); ok(/INDmoney is up to date/.test(await txt()), "done"); await on(`${L} #zD`); await settle();
ok(await p.evaluate(() => { const x = live("txns").find((q) => q.id === "pay1"), w = live("accounts").find((a) => a.name === "INDmoney wallet"); return x.type === "transfer" && x.toAccountId === w.id && x.amount === 5300; }) && (await bank()) === before, "it became a move to the wallet; the bank is the same"); t = await txt(V); ok(/GAMA/.test(t) && /INDmoney wallet/.test(t), "its page"); await shot("31-ind", true); await on(`${V} [data-go="induswal"]`); await settle(); ok(/GAMA split/.test(await txt(V)), "its wallet, with the split"); await shot("32-ind-wallet", true);
await at("usca"); t = await txt(V); ok(/Vested/.test(t) && /INDmoney/.test(t) && /2 accounts/.test(t), "both are in the CA's report"); await at("accounts"); await p.evaluate(() => { go("home"); S.accTab = "invest"; go("accounts"); }); await settle(); ok(/INDmoney US stocks 1 stock\. Up to 30 April 2026/i.test(await txt(V)), "and in Where they are");
ok(!errors.length, `no errors ${errors.join("; ")}`); await browser.close(); server.close(); if (failed) { console.error(`${failed} failed`); process.exit(1); } console.log("US stocks: all good");
