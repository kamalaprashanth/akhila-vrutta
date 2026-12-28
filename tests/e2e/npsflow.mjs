// NPS from his email (28 Dec 2026), whole: the real screens and PDF reading, a made-up Gmail and made-up locked statements.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const PDF = JSON.parse(await readFile("tests/fixtures/nps-statements.json", "utf8"));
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
const SHOTS = process.env.SHOTS, FROM = "Protean NPS Statement <nps-statements@mailer.proteantech.in>", V = "#moneyView #view", L = "#mvLayer .sheet";
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, ...(SHOTS ? { deviceScaleFactor: 2 } : {}) }), p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
await p.clock.install({ time: new Date("2026-12-28T10:00:00") });
/* a made-up Gmail */
const mail = (id, period, sent, pdf, from = FROM) => ({ id, internalDate: String(Date.parse(sent)), payload: { headers: [{ name: "From", value: from }, { name: "Subject", value: `Monthly Transaction Statement of your NPS account for the period ${period}` }], parts: [{ mimeType: "text/html", body: { size: 9 } }, { mimeType: "application/octet-stream", filename: "statement.pdf", body: { attachmentId: `at-${pdf}`, size: 900 } }] } });
let box = [mail("m2", "01-Nov-2026 TO 30-Nov-2026", "2026-12-11T14:44:06Z", "nov"), mail("m1b", "01-Oct-2026 TO 31-Oct-2026", "2026-11-12T18:31:19Z", "oct"), mail("m1", "01-Oct-2026 TO 31-Oct-2026", "2026-11-10T18:31:19Z", "odd"), mail("bad", "01-Dec-2026 TO 31-Dec-2026", "2026-12-12T18:31:19Z", "odd", "nps-statements@mailer.proteantech.in <someone@example.com>")];
let token = "good", mode = "ok"; const asked = [], quiets = [], stale = [];
await p.route("https://gmail.googleapis.com/**", (r) => {
  const u = new URL(r.request().url()), h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }; if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
  asked.push(u.pathname + u.search); const J = (o, status = 200) => r.fulfill({ status, headers: h, contentType: "application/json", body: JSON.stringify(o) });
  if (mode === "down") return r.abort(); if (mode === "off") return J({ error: { message: "Gmail API has not been used in project 1 before or it is disabled.", errors: [{ reason: "accessNotConfigured" }] } }, 403);
  if (r.request().headers().authorization !== `Bearer ${token}`) return J({ error: { message: "Invalid Credentials" } }, 401);
  const at = u.pathname.match(/attachments\/at-(\w+)$/); if (at) return J({ data: PDF[at[1]].replace(/\+/g, "-").replace(/\//g, "_") });
  const id = u.pathname.match(/messages\/(\w+)$/); if (id) return J(box.find((m) => m.id === id[1]));
  return J(box.length ? { messages: box.map((m) => ({ id: m.id })) } : {});
});
await p.exposeFunction("__tok", (quiet) => { quiets.push(quiet); return mode === "ask" && quiet ? "" : token; }); await p.exposeFunction("__stale", (t) => { stale.push(t); });
await p.goto(`${base}/harness.html#/money/home`); await p.waitForSelector(`${V} .advbtn, ${V} .hero, ${V} .s-home`, { timeout: 15000 });
const settle = (ms = 400) => p.waitForTimeout(ms), txt = async (s = L) => (await p.innerText(s)).replace(/\s+/g, " "), nps = () => p.evaluate(() => { const h = live("holdings").find((x) => x.id === "gn"); return { u: h.npsLines.map((l) => l.units), at: h.unitsAsOf, inv: h.openInvested }; });
const shot = async (n) => { if (SHOTS) { await settle(500); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } }, says = (re, ms = 15000) => p.waitForFunction(([s, r]) => new RegExp(r, "i").test(document.querySelector(s)?.innerText ?? ""), [L, re.source], { timeout: ms }).then(() => true, async () => { console.log("  sheet:", await txt().catch(() => "none")); return false; });
const show = async () => { await p.evaluate(() => { go("home"); go("nps"); }); await settle(); }, on = (sel) => p.click(sel);
await p.evaluate(async () => {
  for (const h of live("holdings")) if (h.type === "NPS") upsert("holdings", { ...h, deleted: true }); for (const t of live("txns")) if (t.type === "investment" && /nps/i.test(t.instrument ?? "")) upsert("txns", { ...t, deleted: true });
  upsert("holdings", { id: "gn", type: "NPS", name: "NPS", instrument: "NPS", npsMode: "units", unitsAsOf: "2026-08-31", openInvested: 280000, inclTo: "2026-08-31", nps: { stmtDate: "2026-08-31", contrib: 280000, alloc: { E: 75, C: 15, G: 10 }, dob: "1990-06-10" }, npsLines: [{ k: "E", units: 4690.102, price: 60.5, priceDate: "2026-12-24" }, { k: "C", units: 1173.44, price: 47, priceDate: "2026-08-31" }, { k: "G", units: 882.11, price: 41, priceDate: "2026-08-31" }] });
  for (const [id, d] of [["n1", "2026-10-05"], ["n2", "2026-11-04"], ["n3", "2026-12-05"]]) upsert("txns", { id, type: "investment", instrument: "NPS", invType: "NPS", date: d, amount: 10000, accountId: live("accounts").find((a) => a.type !== "card").id });
}); await show();
ok(!(await p.$(`${V} [data-nm]`)) && /Update from statement/.test(await txt(V)), "on the website: as it was, with no email button");
await p.evaluate(async () => { localStorage.setItem("av.own.u1", "1"); CTXT.session = { uid: "u1", home: "u1", dek: await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]) }; window.Capacitor = { isNativePlatform: () => true, Plugins: { AkhilaNative: {} } }; NPSPORT.token = async (q) => { const t = await __tok(q); if (!t) throw Object.assign(new Error("ask"), { code: "ask" }); return t; }; NPSPORT.stale = __stale; }); await show();
let t = await txt(V); ok(/Statement up to 31 August 2026/.test(t) && /Update from my email/.test(t) && /By hand/.test(t), "on his phone: Update from my email"); await shot("1-page");

console.log("The first time");
await on(`${V} [data-nm="get"]`); await settle(); t = await txt(); ok(/Google will ask to read all your email/.test(t) && /Kept only on this phone/.test(t) && !asked.length, "it says what Google will ask, before asking"); await shot("2-setup");
await p.fill(`${L} #npP`, "wrong"); await on(`${L} #npGo`); ok(await says(/didn't open the statement/), "a wrong password: it asks once more"); ok((await nps()).at === "2026-08-31", "…and nothing changed"); await shot("3-wrong");
await p.fill(`${L} #npP`, "ravi0512"); await on(`${L} #npGo`); ok(await says(/1 contribution isn't in your entries/), "November's statement: one payment isn't in his entries"); t = await txt();
ok(/₹5,000 20 November\. In the statement, not in the app/.test(t) && /4,690\.1020 to 4,812\.3310 units \+122\.2290/.test(t) && /₹10,000 on 6 November, matches your entry/.test(t) && /₹10,000 on 7 October, matches/.test(t) && /No statement came by email for Sep 2026/.test(t), "…with the units, the ones that match, and the month Protean didn't email"); await shot("4-news");
let N = await nps(); ok(N.u.join() === "4812.331,1204.118,905.442" && N.at === "2026-11-30" && N.inv === 300000, "units, date and total paid in are the statement's");
ok(asked.filter((a) => /q=/.test(a)).every((a) => /from%3Anps-statements%40mailer\.proteantech\.in/.test(a)) && !asked.some((a) => /at-odd/.test(a)), "Gmail is asked only for Protean's; an earlier copy and another sender's aren't opened");
ok(await p.evaluate(async () => { const all = await new Promise((r) => { const q = indexedDB.open("akhila-vrutta-device", 1); q.onsuccess = () => { const g = q.result.transaction("k").objectStore("k").getAll(); g.onsuccess = () => r(g.result); }; }); return !JSON.stringify([all, { ...localStorage }, live("holdings")]).includes("ravi0512"); }), "the password isn't readable anywhere on the phone, nor in his data");
await on(`${L} #npAdd`); await settle(); ok((await p.inputValue(`${L} #f_amt`)).replace(/,/g, "") === "5000" && await p.inputValue(`${L} #f_d`) === "2026-11-20", "Add the entry opens it filled in"); await on(`${L} #sv`); await settle(); ok(await p.evaluate(() => live("txns").some((x) => x.instrument === "NPS" && x.date === "2026-11-20" && x.amount === 5000)), "…and saves it");
await show(); t = await txt(V); ok(/Statement up to 30 November 2026\. Email checked today/.test(t) && /Check my email now/.test(t) && !(await p.$(L)), "the page: up to when, and checked today; the news isn't shown twice"); await shot("5-after");
await on(`${V} [data-nm="get"]`); await p.waitForFunction(() => /No newer statement yet/.test(document.body.innerText), null, { timeout: 8000 }).then(() => ok(true, "again: nothing newer"), () => ok(false, "again: nothing newer"));

console.log("By itself, once a day");
let n0 = asked.length; await p.evaluate(() => npsDaily()); ok(asked.length === n0, "not twice in a day");
await p.clock.setFixedTime(new Date("2027-01-12T10:00:00")); box.unshift(mail("m3", "01-Dec-2026 TO 31-Dec-2026", "2027-01-11T14:44:06Z", "dec")); token = "newer"; await p.evaluate(() => { go("home"); });
await p.evaluate(() => npsDaily()); await settle(); ok(stale.includes("good") && quiets.at(-1) === true, "an ended token is dropped and a new one taken, quietly"); N = await nps(); ok(N.at === "2026-12-31" && N.u[0] === 4901.5521 && !(await p.$(L)), "December's statement (the other layout) is in, with no sheet in the way");
await show(); ok(await says(/Updated from December's statement/), "the NPS page tells what changed"); await shot("6-done"); await on(`${L} #npUn`); await settle(); N = await nps(); ok(N.at === "2026-11-30" && N.u[0] === 4812.331, "Undo puts it back");
await p.clock.setFixedTime(new Date("2027-01-13T10:00:00")); await p.evaluate(() => npsDaily()); ok((await nps()).at === "2026-11-30", "…and the next day's look leaves it so"); await on(`${V} [data-nm="get"]`); ok(await says(/Updated from December/) && (await nps()).at === "2026-12-31", "…until he asks himself"); await on(`${L} #npX`); await settle();
box.unshift(mail("m4", "01-Jan-2027 TO 31-Jan-2027", "2027-02-10T14:44:06Z", "odd")); await p.clock.setFixedTime(new Date("2027-02-11T10:00:00")); await p.evaluate(() => npsDaily()); await show(); t = await txt(V); ok(/couldn't be read/.test(t) && (await nps()).at === "2026-12-31", "a layout it doesn't know: nothing changes, and the page says so"); await on(`${V} [data-nm="why"]`); await settle();
const rep = await p.inputValue(`${L} #npR`); ok(/Scheme Wise Summary/.test(rep) && !/SAMPLE|PERSON|1100998/.test(rep), "…with a report that has no name and no figure"); await shot("7-layout"); await on(`${L} #npX`); await settle();
n0 = asked.length; await p.clock.setFixedTime(new Date("2027-02-12T10:00:00")); await p.evaluate(() => npsDaily()); ok(asked.length === n0, "a problem isn't tried again by itself"); box.shift();
await on(`${V} [data-nm="get"]`); await settle(800); ok(!/couldn't be read/.test(await txt(V)), "checking again clears it");
mode = "off"; await on(`${V} [data-nm="get"]`); ok(await says(/Gmail isn't switched on for this app yet/), "Gmail API off: it says what to switch on"); await shot("8-off"); await on(`${L} #npX`); await settle(); mode = "down"; await on(`${V} [data-nm="get"]`); ok(await says(/Gmail couldn't be reached/), "no internet"); await on(`${L} #npX`); mode = "ok"; await settle();

console.log("Settings");
await on(`${V} [data-na="set"]`); await settle(); t = await txt(); ok(/Look for new statements/.test(t) && /Saved on this phone/.test(t) && /75% E, 15% C, 10% G\. 60/.test(t), "what's on, and the split"); await shot("9-settings");
await p.click(`${L} label.opt`); await on(`${L} #npOk`); n0 = asked.length; await p.clock.setFixedTime(new Date("2027-02-14T10:00:00")); await p.evaluate(() => npsDaily()); ok(asked.length === n0, "switched off: it doesn't look");
await on(`${V} [data-na="set"]`); await settle(); await on(`${L} #npS`); ok(/Tap again/.test(await txt()), "Stop asks for a second tap"); await on(`${L} #npS`); ok(await says(/The password is deleted/), "stopped"); await shot("10-stopped"); await on(`${L} #npOk`); await settle(); ok(/Update from my email/.test(await txt(V)) && (await nps()).at === "2026-12-31", "the figures stay, and it can be set up again");
ok(await p.evaluate(() => document.querySelector("#moneyView").scrollWidth <= innerWidth), "nothing is wider than the screen"); ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
