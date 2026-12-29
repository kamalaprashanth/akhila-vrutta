// Kite from Console's files and his own key (29 Dec 2026), whole: the real screens, made-up files and a made-up Kite. Gmail is never asked.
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
const asked = []; await p.route("https://gmail.googleapis.com/**", (r) => { asked.push(r.request().url()); return r.abort(); });
/* Console's files, as CSV */
const file = (name, text) => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) }), A = "INE000A01011", B = "INE000B01022";
const book = (...L) => file("tradebook.csv", ["symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time", ...L.map(([d, s, i, side, q, r], n) => `${s},${i},${d},NSE,EQ,EQ,${side},false,${q},${r},${d.replace(/-/g, "")}${n},9${n},${d}T09:30:00`)].join("\n"));
const funds = (from, ...L) => { let b = from; return file("funds.csv", ["Particulars,Posting Date,Cost Center,Voucher Type,Debit,Credit,Net Balance", `Opening Balance,,,,0,0,${from}`, ...L.map(([d, t, v]) => { b = Math.round((b + v) * 100) / 100; return `${t},${d},NSE-EQ,Journal,${v < 0 ? -v : 0},${v > 0 ? v : 0},${b}`; })].join("\n")); };
const add = (r) => `Funds added using UPI with reference number 6000000000${r}`, net = "Net settlement for Equity with settlement number: 2026999";
const OLD = [["2026-10-05", "ALPHA", A, "buy", 2, 380], ["2026-11-04", "ALPHA", A, "buy", 2, 390], ["2026-12-03", "ALPHA", A, "buy", 3, 400], ["2026-12-03", "BETA", B, "buy", 10, 80.5]], MONEY = [["2026-11-04", add(11), 800], ["2026-11-04", net, -781.52], ["2026-12-03", add(12), 2010], ["2026-12-03", net, -2007.13]];
await p.goto(`${base}/harness.html#/money/home`); await p.waitForSelector(`${V} .advbtn, ${V} .hero, ${V} .s-home`, { timeout: 15000 });
const settle = (ms = 400) => p.waitForTimeout(ms), txt = async (s = L) => (await p.innerText(s)).replace(/\s+/g, " "), on = (sel) => p.click(sel), tx = () => p.evaluate(() => live("txns").filter((t) => t.accountId === "kw" || t.toAccountId === "kw").map((t) => [t.type, t.date, t.amount, t.units ?? 0].join())), units = () => p.evaluate(() => live("txns").filter((t) => t.instrument === "Alpha").reduce((a, t) => a + t.units, 0));
const shot = async (n, full) => { if (SHOTS) { await settle(500); await p.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: !!full }); } }, says = (re, ms = 15000) => p.waitForFunction(([s, r]) => new RegExp(r, "i").test(document.querySelector(s)?.innerText ?? ""), [L, re.source], { timeout: ms }).then(() => true, async () => { console.log("  sheet:", (await p.$(L)) ? (await txt()).slice(0, 900) : "none"); return false; });
const show = async (v = "kite") => { await p.evaluate((v) => { go("home"); go(v); }, v); await settle(); }, find = (s, re) => p.locator(s).filter({ hasText: re }).first();
await p.evaluate(() => {
  upsert("accounts", { id: "kw", name: "Kite", type: "wallet", opening: 0 }); upsert("accounts", { id: "hb", name: "HDFC Test", type: "bank", opening: 90000 });
  upsert("holdings", { id: "al", type: "Stock", name: "Alpha", instrument: "Alpha", platform: "Kite", px: "stk:INE000A01011", openUnits: 12, openInvested: 4200, price: 420, inclTo: "2026-10-31" });
  upsert("txns", { id: "t1", type: "transfer", date: "2026-11-04", amount: 800, accountId: "hb", toAccountId: "kw" }); upsert("txns", { id: "t2", type: "investment", date: "2026-11-04", amount: 780, units: 2, instrument: "Alpha", accountId: "kw" });
  upsert("txns", { id: "t3", type: "transfer", date: "2026-12-03", amount: 2000, accountId: "hb", toAccountId: "kw" });
}); await show();
await p.setViewportSize({ width: 393, height: 852 });
let t = await txt(V); ok(/Open Zerodha Console/.test(t) && /Load file/.test(t) && !/Today's prices now/.test(t) && !/email/i.test(t), "on the website: Console and its files");
await p.evaluate(async () => { localStorage.setItem("av.own.u1", "1"); CTXT.session = { uid: "u1", home: "u1", dek: await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) }; window.Capacitor = { isNativePlatform: () => true, Plugins: { AkhilaNative: {} } }; }); await show();
t = await txt(V); ok(/Open Zerodha Console/.test(t) && /Today's prices now/.test(t) && !/email|gmail/i.test(t) && /Not known yet/.test(t) && /Alpha 14 ×/.test(t), "on his phone: also today's prices; nothing about email"); await shot("1-page");

console.log("The first files");
await p.setInputFiles("#kF1", [book(...OLD), funds(1, ...MONEY)]); await settle(); t = await txt(); ok(/Your Kite wallet/.test(t) && await p.inputValue(`${L} #kW`) === "kw" && await p.inputValue(`${L} #kB`) === "hb", "the wallet and the bank were found by themselves"); await shot("2-setup"); ok((await tx()).length === 3, "nothing is added before he says yes");
await on(`${L} #kGo`); ok(await says(/4 entries added/), "four entries added: two charges and two purchases"); t = await txt(); await shot("3-added");
ok(/2 matched entries/.test(t) && /4 trades kept/.test(t) && /Bought Alpha 3 at ₹400/.test(t) && /Left ₹12\.35/.test(t) && /Bought BETA 10 at ₹80\.50/.test(t) && /₹2\.13/.test(t) && /starting balance is now ₹1/.test(t), "…with units, price and charges, and the starting balance from Kite's statement");

console.log("Is it the same payment?");
await on(`${L} #kOk`); ok(await says(/Is this the same payment/), "2,010 in Kite, 2,000 in his entry: it asks"); await shot("4-ask"); await on(`${L} #kSame`); await settle(); ok((await tx()).includes("transfer,2026-12-03,2010,0") && !(await p.$(L)), "Same: his entry is now ₹2,010, and there's still one");
await show(); t = await txt(V); ok(/Matches Kite, 3 December 2026/.test(t) && !/Need a look/i.test(t) && /₹22\.35/.test(t), "the wallet matches Kite's statement to the paisa"); await shot("5-after"); if (SHOTS) await p.setViewportSize({ width: 393, height: 1500 }), await shot("5b-after"), await p.setViewportSize({ width: 393, height: 852 });
await p.evaluate(() => go("kitemoney")); await settle(); t = await txt(V); ok(/December 2026/.test(t) && /November 2026 3 steps, all match/.test(t) && /October 2026 1 step, 1 not in your entries/.test(t) && !/Need/.test(t), "every month: all match; before the wallet's first day, only shown"); await on(`${V} [data-kmon="2026-10"]`); await settle(); ok(/Not in your entries/.test(await txt(V)), "a month opens"); await shot("6-money", true);
ok((await units()) === 5, "October's purchase, already in his balances, isn't added again");
await show(); await p.setInputFiles("#kF1", [funds(1, ...MONEY), book(...OLD)]); await p.waitForFunction(() => /already here/.test(document.body.innerText), null, { timeout: 9000 }).then(() => ok(true, "the same files again: nothing twice"), () => ok(false, "the same files again: nothing twice"));

console.log("Editing");
await p.evaluate(() => go("kitemoney")); await settle(); await find(`${V} [data-kev]`, "Bought Alpha").click(); await settle(); t = await txt(); ok(/As in Kite/.test(t), "a step opens beside Kite's figures"); await shot("7-edit"); await p.fill(`${L} #kR`, "401"); await on(`${L} #kGo`); await settle();
t = await txt(V); ok(/Different from Kite: amount/.test(t) && (await tx()).includes("investment,2026-12-03,1203,3"), "his own price stays, marked"); await shot("8-different"); await show(); t = await txt(V); ok(/The wallet differs by ₹3/.test(t), "and the page says the wallet differs"); await shot("9-differs");
await p.evaluate(() => go("kitemoney")); await settle(); await find(`${V} [data-kev]`, "Bought Alpha").click(); await settle(); await on(`${L} #kK`); await settle(); ok((await tx()).includes("investment,2026-12-03,1200,3") && !/Different/.test(await txt(V)), "Use Kite's figures puts it back");

console.log("A sale");
await show(); await p.clock.setFixedTime(new Date("2027-01-05T10:00:00")); await p.setInputFiles("#kF1", [book(["2027-01-04", "ALPHA", A, "sell", 5, 500]), funds(22.35, ["2027-01-04", add(13), 3300], ["2027-01-04", net, 2483.6])]); ok(await says(/Sold 5 Alpha/), "a sale: what was sold"); t = await txt(); ok(/Came to the wallet ₹2,483\.60/.test(t) && /You had paid/.test(t) && /For tax, estimated/.test(t), "…what came, what he paid, and for tax"); await shot("11-sold");
ok((await units()) === 0 && (await tx()).includes("transfer,2027-01-04,3300,0"), "the units go down, and the month's money is in"); await on(`${L} #kUn`); await settle(); ok((await units()) === 5, "Undo takes it away"); await p.evaluate(() => go("kitemoney")); await settle(); for (const w of ["Sold Alpha", "Bank to Kite wallet", "Charges"]) { await p.locator(`${V} .row`).filter({ hasText: w }).filter({ has: p.locator("[data-kadd]") }).first().locator("[data-kadd]").click(); await settle(); } ok((await units()) === 0, "…and Add puts it back");
await p.clock.setFixedTime(new Date("2027-01-06T10:00:00"));

console.log("Console's files");
await p.evaluate(() => go("kiteold")); await settle(); t = await txt(V); ok(/Tradebook 2026-27/i.test(t) && /Not loaded/.test(t) && /Still to match/i.test(t), "years to load, and what has no buy date"); await shot("13-old", true);
const csv = "symbol,isin,trade_date,exchange,segment,series,trade_type,auction,quantity,price,trade_id,order_id,order_execution_time\nALPHA,INE000A01011,2025-06-02,NSE,EQ,EQ,buy,false,12.000000,350.000000,1,11,2025-06-02T10:00:00\n";
await p.setInputFiles("#kFy2025", { name: "tradebook.csv", mimeType: "text/csv", buffer: Buffer.from(csv) }); await settle(700); ok(await says(/trades? kept for profit and tax/), "a Tradebook is read"); await shot("14-file"); await on(`${L} #kOk`); await settle(); t = await txt(V); ok(/2025-26 1 trade/.test(t), "the year shows as loaded"); ok((await units()) === 0, "older trades change no entry");
await p.setInputFiles("#kFl", { name: "x.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") }); await settle(500); ok(/isn't a Tradebook/.test(await p.innerText("body")), "another file: it says so");

console.log("Dividends");
await p.evaluate(() => { upsert("categories", { id: "dvc", name: "Dividends", kind: "income" }); upsert("txns", { id: "dt", type: "income", date: "2026-09-22", amount: 156, accountId: "hb", categoryId: "dvc", note: "Alpha dividend" }); go("kite"); }); await settle(); await on(`${V} [data-go="kitediv"]`); await settle(); ok(/Which file/.test(await txt(V)), "before a file: which one to get"); await shot("16-div-empty");
const dcsv = "Symbol,ISIN,Ex-Date,Quantity,Dividend Per Share,Net Dividend Amount\nALPHA,INE000A01011,2026-08-21,12,13,156\nBETA,INE000B01022,2026-08-14,10,12,120\nALPHA,INE000A01011,2026-12-18,12,8,96\n";
await p.setInputFiles("#dF1", { name: "dividends.csv", mimeType: "text/csv", buffer: Buffer.from(dcsv) }); ok(await says(/3 dividends read/), "a dividend file is read"); t = await txt(); ok(/1 matches an entry/.test(t) && /1 still to come/.test(t) && /1 isn't in your entries BETA, ₹120/.test(t), "one matched, one to come, one missing"); await shot("17-div-read");
await on(`${L} #dA`); await settle(); await shot("18-div-add"); await p.fill(`${L} #dD`, "2026-09-17"); await p.fill(`${L} #dM`, "130"); await on(`${L} #dK`); await settle(); ok(!!(await p.$(`${L} #dM`)), "more than the dividend isn't taken"); await p.fill(`${L} #dM`, "108"); await p.selectOption(`${L} #dB`, "hb"); await on(`${L} #dK`); await settle();
t = await txt(V); ok(/3 dividends\. 2 reached the bank/.test(t) && /The bank got ₹108, tax ₹12/.test(t) && !/Need a look/i.test(t), "added as income, with the tax the company took"); await shot("19-div", true); ok(await p.evaluate(() => live("txns").some((x) => x.type === "income" && x.amount === 108 && x.accountId === "hb" && x.divOf)), "…into the bank he chose");
await find(`${V} [data-dv]`, "Alpha, ₹156").click(); await settle(); ok(/Reached the bank/.test(await txt()), "a dividend opens"); await on(`${L} #dN`); await settle(); ok(/Need a look/i.test(await txt(V)), "Not this entry: it needs a look again"); await find(`${V} .row`, "Alpha, ₹156").locator("[data-dva]").click(); await settle(); await on(`${L} #dP`); await settle(); await find(`${L} .row`, "₹156").locator("[data-dp]").click(); await settle(); ok(!/Need a look/i.test(await txt(V)), "…and picking it matches it");
await p.evaluate(() => go("taxint")); await settle(); t = await txt(V); ok(/From your Kite shares/.test(t) && /₹372/.test(t) && /₹12/.test(t), "tax: the full amounts, and the tax taken"); await shot("20-div-tax", true);

console.log("Today's prices with the key");
const sent = []; let reply = { d: "2027-01-06", lines: [{ isin: "INE000B01022", sym: "BETA", side: "buy", q: 4, amt: 33000 }], chg: 45, payin: 0, live: 0 }, bad = "", signs = 0, st = "right"; await p.exposeFunction("__kserver", (o) => { sent.push(o); if (bad && o.what === "today") return { err: bad }; return { ok: o.what === "today" ? reply : { ok: true } }; }); await p.exposeFunction("__ksign", (k, s) => { signs++; return st === "closed" ? { token: "", state: "" } : { token: "requesttoken1", state: st === "right" ? s : "other" }; });
await p.evaluate(() => { KITEPORT.server = async (o) => { const r = await __kserver(o); if (r.err) throw new Error(r.err); return r.ok; }; KITEPORT.sign = (k, s) => __ksign(k, s); }); const w0 = await p.evaluate(() => live("txns").filter((t) => t.accountId === "kw" || t.toAccountId === "kw").reduce((a, t) => a + (t.toAccountId === "kw" ? t.amount : -t.amount), 1)); reply.live = Math.round((w0 - 330) * 100);
await show(); await on(`${V} [data-kt="now"]`); await settle(); t = await txt(); ok(/Set up your Kite key/.test(t) && /no way to buy, sell or move money/.test(t), "the first time: the key"); await shot("21-key"); await on(`${L} #kGo`); await settle(); ok(!sent.length, "empty boxes send nothing"); await p.fill(`${L} #kA`, "apikey123456"); await p.fill(`${L} #kZ`, "topsecret12345"); await on(`${L} #kGo`);
ok(await says(/2 entries added/), "signed in: today's purchase and its charges"); t = await txt(); ok(/From Kite, 6 January 2027, \d+:\d\d [ap]m/.test(t) && /Charges, estimated ₹0\.45 until the Funds statement/.test(t) && /Console makes the charges final/.test(t) && /The same as here/.test(t), "…charges estimated, and Kite's wallet the same as here"); await shot("22-now"); await on(`${L} #kOk`); await settle();
ok(sent[0].what === "save" && atob(sent[0].lock).length === 32 && sent[1].token === "requesttoken1" && sent[1].lock === sent[0].lock, "the server gets the secret once, and the phone's lock each time");
ok(await p.evaluate(async () => { const all = await new Promise((r) => { const q = indexedDB.open("akhila-vrutta-device", 1); q.onsuccess = () => { const g = q.result.transaction("k").objectStore("k").getAll(); g.onsuccess = () => r(g.result); }; }); return !/topsecret|apikey123/.test(JSON.stringify([all, { ...localStorage }, [...FAKE.data.values()].map((m) => [...m.values()])])); }), "the key isn't readable on the phone, and the secret isn't on it");
await on(`${V} [data-kt="now"]`); await p.waitForFunction(() => /Nothing new in Kite today/.test(document.body.innerText), null, { timeout: 9000 }).then(() => ok(true, "again: nothing twice"), () => ok(false, "again: nothing twice"));
st = "closed"; const s0 = sent.length; await on(`${V} [data-kt="now"]`); await settle(); st = "other"; await on(`${V} [data-kt="now"]`); await settle(); ok(sent.length === s0, "closed, or a sign-in that wasn't started here: nothing is asked"); st = "right"; bad = "token"; await on(`${V} [data-kt="now"]`); ok(await says(/didn't accept the sign-in/), "Kite refuses: it says so"); await shot("23-refused"); await on(`${L} #kX`); await settle(); bad = "";
await on(`${V} [data-kt="set"]`); await settle(); await p.waitForFunction((s) => document.querySelector(s)?.textContent === "Remove", `${L} #kKy`); await on(`${L} #kKy`); await on(`${L} #kKy`); await settle(); ok(sent.at(-1).what === "forget", "Remove deletes it from the server too"); await on(`${V} [data-kt="now"]`); await settle(); ok(/Set up your Kite key/.test(await txt()), "…and it asks for a key again"); await on(`${L} #kX`); await settle();

console.log("Settings");
await show(); await on(`${V} [data-kt="set"]`); await settle(); t = await txt(); ok(/Kite key/.test(t) && /The bank you add money from/.test(t) && !/email|PAN/i.test(t), "the key, the wallet and the bank; no email"); await shot("15-settings"); await on(`${L} #kX`); await settle();
await p.evaluate(() => { go("accounts"); }); await settle();
ok(await p.evaluate(() => document.querySelector("#moneyView").scrollWidth <= innerWidth), "nothing is wider than the screen"); ok(!asked.length, "Gmail was never asked"); ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
