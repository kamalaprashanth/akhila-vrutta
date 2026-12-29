// Kite from his email (29 Dec 2026), whole: the real screens and PDF reading, a made-up Gmail and made-up papers.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const PDF = JSON.parse(await readFile("tests/fixtures/kite-papers.json", "utf8"));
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
/* a made-up Gmail */
const NOTE = "Zerodha <no-reply-contract-notes@reportsmailer.zerodha.net>", WEEK = "Zerodha <no-reply-account-statement@reportsmailer.zerodha.net>", CASH = "Zerodha <noreply-cashier@mailer.zerodha.com>", SIP = "Zerodha <noreply@mailer.zerodha.com>", ALERT = "Zerodha <alerts@mailer.zerodha.com>";
const b64 = (t) => Buffer.from(t).toString("base64url"), H = (from, sub) => [{ name: "From", value: from }, { name: "Subject", value: sub }];
const pdfs = (id, from, sub, sent, ...names) => ({ id, internalDate: String(Date.parse(sent)), payload: { headers: H(from, sub), parts: [{ mimeType: "text/html", body: { size: 9 } }, ...names.map((n) => ({ mimeType: "application/pdf", filename: `${n}.pdf`, body: { attachmentId: `at-${n}`, size: 9 } }))] } });
const word = (id, from, sub, sent, html) => ({ id, internalDate: String(Date.parse(sent)), payload: { headers: H(from, sub), mimeType: "text/html", body: { data: b64(html) } } });
const dep = (id, rs, on, ref, sent) => word(id, CASH, `₹${rs} added to your Zerodha account`, sent, `<style>p{x:1}</style><p>Hi,</p><p>₹${rs} has been deposited to Zerodha equity from account 0000 through UPI on ${on}. Your transaction Reference number is ${ref}.</p>`);
const cn = (id, day, n) => pdfs(id, NOTE, `Combined Equity Contract Note for MA0000 - ${day}`, `${day}T16:40:00Z`, n), week = (id, sent, ...n) => pdfs(id, WEEK, "Weekly Account Statement for MA0000", sent, ...n);
let box = [week("w2", "2026-12-06T03:00:00Z", "fdec", "sdec"), cn("n3", "2026-12-03", "dec"), dep("d3", "2010.00", "3 Dec 2026", "600000000012", "2026-12-03T04:50:00Z"), week("w1", "2026-11-08T03:00:00Z", "fnov"), cn("n2", "2026-11-04", "nov"), cn("n1", "2026-10-05", "oct"), cn("bad", "2026-12-04", "odd"), word("x", "Someone <a@b.c>", "added", "2026-12-04T04:50:00Z", "₹9 has been deposited to Zerodha equity")];
box.find((m) => m.id === "bad").payload.headers[0].value = "Zerodha <no-reply-contract-notes@reportsmailer.zerodha.net.evil.example>";
let token = "good", mode = "ok"; const asked = [];
await p.route("https://gmail.googleapis.com/**", (r) => {
  const u = new URL(r.request().url()), h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }; if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
  asked.push(u.pathname + u.search); const J = (o, status = 200) => r.fulfill({ status, headers: h, contentType: "application/json", body: JSON.stringify(o) });
  if (mode === "down") return r.abort(); if (r.request().headers().authorization !== `Bearer ${token}`) return J({ error: { message: "Invalid Credentials" } }, 401);
  const at = u.pathname.match(/attachments\/at-(\w+)$/); if (at) return J({ data: PDF[at[1]].replace(/\+/g, "-").replace(/\//g, "_") });
  const id = u.pathname.match(/messages\/(\w+)$/); if (id) return J(box.find((m) => m.id === id[1]));
  return J({ messages: box.map((m) => ({ id: m.id })) });
});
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
let t = await txt(V); ok(/Load file/.test(t) && !/Get from Kite/.test(t), "on the website: files only, no email"); 
await p.evaluate(async () => { localStorage.setItem("av.own.u1", "1"); CTXT.session = { uid: "u1", home: "u1", dek: await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) }; window.Capacitor = { isNativePlatform: () => true, Plugins: { AkhilaNative: {} } }; NPSPORT.token = async () => "good"; NPSPORT.stale = () => {}; }); await show();
t = await txt(V); ok(/Get from Kite/.test(t) && /Not known yet/.test(t) && /Alpha 14 ×/.test(t), "on his phone: Get from Kite, the wallet not known yet, his shares"); await shot("1-page");

console.log("The first time");
await on(`${V} [data-kt="get"]`); await settle(); t = await txt(); ok(/No Kite password and no key/.test(t) && /Gmail bin/.test(t) && !asked.length && !(await p.$(`${L} #kW`)), "it says what it reads before asking Google; the wallet was found by itself"); await shot("2-setup");
await p.fill(`${L} #kP`, "abc"); await on(`${L} #kGo`); await settle(); ok(!!(await p.$(`${L} #kP`)) && !asked.length, "not a PAN: nothing happens");
await p.fill(`${L} #kP`, "ABCDE1234X"); await on(`${L} #kGo`); ok(await says(/didn't open Zerodha's contract note/), "a wrong PAN: it asks once more"); ok((await tx()).length === 3, "…and nothing changed");
await p.fill(`${L} #kP`, "abcde1234f"); await on(`${L} #kGo`); ok(await says(/4 entries added/), "four entries added: two charges and two purchases"); t = await txt(); await shot("3-added");
ok(/2 matched entries/.test(t) && /Bought Alpha 3 at ₹400/.test(t) && /Left ₹12\.35/.test(t) && /Bought BETA 10 at ₹80\.50/.test(t) && /₹2\.13/.test(t) && /starting balance is now ₹1/.test(t), "…with units, price and charges, and the starting balance from Kite's statement");
ok(asked.filter((a) => /q=/.test(a)).every((a) => /includeSpamTrash=true/.test(a) && /from%3Anoreply-cashier%40mailer\.zerodha\.com/.test(a) && !/label|has%3A/.test(a)), "Gmail is asked only for Zerodha's five senders, the bin too"); ok(!asked.some((a) => /at-odd/.test(a)), "a look-alike sender's file isn't opened");
ok(await p.evaluate(async () => { const all = await new Promise((r) => { const q = indexedDB.open("akhila-vrutta-device", 1); q.onsuccess = () => { const g = q.result.transaction("k").objectStore("k").getAll(); g.onsuccess = () => r(g.result); }; }); return !JSON.stringify([all, { ...localStorage }, [...FAKE.data.values()].map((m) => [...m.values()])]).includes("ABCDE1234F"); }), "the PAN isn't readable on the phone, and isn't in his data");

console.log("Is it the same payment?");
await on(`${L} #kOk`); ok(await says(/Is this the same payment/), "2,010 in Kite, 2,000 in his entry: it asks"); await shot("4-ask"); await on(`${L} #kSame`); await settle(); ok((await tx()).includes("transfer,2026-12-03,2010,0") && !(await p.$(L)), "Same: his entry is now ₹2,010, and there's still one");
await show(); t = await txt(V); ok(/Matches Kite, 3 December 2026/.test(t) && !/Need a look/i.test(t) && /₹22\.35/.test(t), "the wallet matches Kite's statement to the paisa"); await shot("5-after"); if (SHOTS) await p.setViewportSize({ width: 393, height: 1500 }), await shot("5b-after"), await p.setViewportSize({ width: 393, height: 852 });
await p.evaluate(() => go("kitemoney")); await settle(); t = await txt(V); ok(/December 2026/.test(t) && /November 2026 3 steps, all match/.test(t) && /October 2026 2 steps, 2 not in your entries/.test(t) && !/Need/.test(t), "every month: all match; before the wallet's first day, only shown"); await on(`${V} [data-kmon="2026-10"]`); await settle(); ok(/Not in your entries/.test(await txt(V)), "a month opens"); await shot("6-money", true);
ok((await units()) === 5, "October's purchase, already in his balances, isn't added again");
let n0 = asked.length; await show(); await on(`${V} [data-kt="get"]`); await p.waitForFunction(() => /Nothing new/.test(document.body.innerText), null, { timeout: 9000 }).then(() => ok(true, "again: nothing new"), () => ok(false, "again: nothing new")); ok(asked.length === n0 + 1, "…and no email is read twice");

console.log("Editing");
await p.evaluate(() => go("kitemoney")); await settle(); await find(`${V} [data-kev]`, "Bought Alpha").click(); await settle(); t = await txt(); ok(/As in Kite/.test(t), "a step opens beside Kite's figures"); await shot("7-edit"); await p.fill(`${L} #kR`, "401"); await on(`${L} #kGo`); await settle();
t = await txt(V); ok(/Different from Kite: amount/.test(t) && (await tx()).includes("investment,2026-12-03,1203,3"), "his own price stays, marked"); await shot("8-different"); await show(); t = await txt(V); ok(/The wallet differs by ₹3/.test(t), "and the page says the wallet differs"); await shot("9-differs");
await p.evaluate(() => go("kitemoney")); await settle(); await find(`${V} [data-kev]`, "Bought Alpha").click(); await settle(); await on(`${L} #kK`); await settle(); ok((await tx()).includes("investment,2026-12-03,1200,3") && !/Different/.test(await txt(V)), "Use Kite's figures puts it back");

console.log("By itself");
await p.evaluate(() => go("home")); await p.clock.setFixedTime(new Date("2027-01-04T11:00:00")); box.unshift(word("s4", SIP, "SIP order summary", "2027-01-04T04:00:00Z", "<table><tr><td>ALPHA</td><td>NSE BUY · Qty 3</td></tr></table>"), dep("d4", "3,300.00", "4 Jan 2027", "600000000013", "2027-01-04T04:47:00Z")); await p.evaluate(() => kiteDaily()); await settle(); ok((await tx()).includes("transfer,2027-01-04,3300,0") && !(await p.$(L)), "the buying day's money is in, with no sheet in the way");
n0 = asked.length; await p.evaluate(() => kiteDaily()); ok(asked.length === n0, "not again at once"); await show(); ok(await p.evaluate(() => /Ordered on 4 January 2027/.test(document.querySelector("#moneyView").innerText)), "the order shows until its price comes"); await shot("10-ordered");
await p.clock.setFixedTime(new Date("2027-01-04T23:00:00")); box.unshift(cn("n4", "2027-01-04", "jan")); await on(`${V} [data-kt="get"]`); ok(await says(/Sold 5 Alpha/), "a sale: what was sold"); t = await txt(); ok(/Came to the wallet ₹2,483\.60/.test(t) && /You had paid/.test(t) && /For tax, estimated/.test(t), "…what came, what he paid, and for tax"); await shot("11-sold");
ok((await units()) === 0, "the units go down"); await on(`${L} #kUn`); await settle(); ok((await units()) === 5 && !/Ordered on/.test(await txt(V)), "Undo takes it away"); await p.evaluate(() => go("kitemoney")); await settle(); const add = find(`${V} .row`, "Sold ALPHA").or(find(`${V} .row`, "Sold Alpha")).locator("[data-kadd]"); await add.click(); await settle(); ok((await units()) === 0, "…and Add puts it back");
await p.clock.setFixedTime(new Date("2027-01-06T10:00:00")); box.unshift(cn("n5", "2027-01-05", "odd")); await p.evaluate(() => kiteDaily()); await show(); t = await txt(V); ok(/couldn't be read/.test(t), "a layout it doesn't know: the page says so"); await on(`${V} [data-kt="why"]`); await settle(); const rep = await p.inputValue(`${L} #kR`); ok(/Trade Date/.test(rep) && !/SAMPLE|PERSON|77/.test(rep), "…with a report that has no name and no figure"); await shot("12-layout"); await on(`${L} #kX`); await settle(); box.shift();
mode = "down"; await on(`${V} [data-kt="get"]`); ok(await says(/couldn't be reached/), "no internet"); await on(`${L} #kX`); mode = "ok"; await settle();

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
ok(await says(/2 entries added/), "signed in: today's purchase and its charges"); t = await txt(); ok(/From Kite, 6 January 2027, \d+:\d\d [ap]m/.test(t) && /Charges, estimated ₹0\.45 until tonight/.test(t) && /Tonight's email makes it final/.test(t) && /The same as here/.test(t), "…charges estimated, and Kite's wallet the same as here"); await shot("22-now"); await on(`${L} #kOk`); await settle();
ok(sent[0].what === "save" && atob(sent[0].lock).length === 32 && sent[1].token === "requesttoken1" && sent[1].lock === sent[0].lock, "the server gets the secret once, and the phone's lock each time");
ok(await p.evaluate(async () => { const all = await new Promise((r) => { const q = indexedDB.open("akhila-vrutta-device", 1); q.onsuccess = () => { const g = q.result.transaction("k").objectStore("k").getAll(); g.onsuccess = () => r(g.result); }; }); return !/topsecret|apikey123/.test(JSON.stringify([all, { ...localStorage }, [...FAKE.data.values()].map((m) => [...m.values()])])); }), "the key isn't readable on the phone, and the secret isn't on it");
await on(`${V} [data-kt="now"]`); await p.waitForFunction(() => /Nothing new in Kite today/.test(document.body.innerText), null, { timeout: 9000 }).then(() => ok(true, "again: nothing twice"), () => ok(false, "again: nothing twice"));
st = "closed"; const s0 = sent.length; await on(`${V} [data-kt="now"]`); await settle(); st = "other"; await on(`${V} [data-kt="now"]`); await settle(); ok(sent.length === s0, "closed, or a sign-in that wasn't started here: nothing is asked"); st = "right"; bad = "token"; await on(`${V} [data-kt="now"]`); ok(await says(/didn't accept the sign-in/), "Kite refuses: it says so"); await shot("23-refused"); await on(`${L} #kX`); await settle(); bad = "";
await on(`${V} [data-kt="set"]`); await settle(); await p.waitForFunction((s) => document.querySelector(s)?.textContent === "Remove", `${L} #kKy`); await on(`${L} #kKy`); await on(`${L} #kKy`); await settle(); ok(sent.at(-1).what === "forget", "Remove deletes it from the server too"); await on(`${V} [data-kt="now"]`); await settle(); ok(/Set up your Kite key/.test(await txt()), "…and it asks for a key again"); await on(`${L} #kX`); await settle();

console.log("Settings");
await show(); await on(`${V} [data-kt="set"]`); await settle(); t = await txt(); ok(/Look for new emails/.test(t) && /Saved on this phone/.test(t), "what's on"); await shot("15-settings"); await on(`${L} #kS`); await on(`${L} #kS`); await settle(700); ok(!(await p.$(L)) && /Matches Kite|Differs/.test(await txt(V)), "Stop deletes the PAN; what was read stays");
await p.evaluate(() => { go("accounts"); }); await settle();
ok(await p.evaluate(() => document.querySelector("#moneyView").scrollWidth <= innerWidth), "nothing is wider than the screen"); ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
