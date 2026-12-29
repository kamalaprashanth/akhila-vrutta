// Get from EPFO (28 Dec 2026), whole: the real screens, the real script that works EPFO's page (epfo_drive.js), and a made-up EPFO site
// in a second page, joined as the Android plugin joins them. First time, wrong captcha, OTP, only what's new, a wrong password.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { book, live } from "../android/epfosite.mjs";

const drive = await readFile("mobile/android/app/src/main/res/raw/epfo_drive.js", "utf8");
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
const now = new Date(), Y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1, NEW = "ABCDE12345670000012345", OLD = "FGHIJ76543210000054321";
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, ...(process.env.SHOTS ? { deviceScaleFactor: 2 } : {}) }), p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));

/* the plugin, over the second page */
const w = { uan: "100200300400", password: "Right#1", captcha: "7K4PX", otp: "123456", mids: [NEW, OLD], fys: [Y, Y - 1], book: (m, y) => (m === OLD ? book(y, 1, y < Y, OLD) : book(y, y === Y ? 3 : 4, y < Y)) };
let came = false, web = null, siteCtx = null, files = [], saved = null, sign = {}, finger = true, sms = null, site = live(w); const calls = [];
const stop = async () => { await siteCtx?.close().catch(() => {}); web = siteCtx = null; files = []; };
const plugin = {
  epfoSaved: () => ({ saved: !!saved, ends: saved ? saved.uan.slice(-4) : "" }), epfoForget: () => { saved = null; return {}; }, epfoStop: async () => { await stop(); sign = {}; return {}; },
  epfoStart: async (o) => {
    if (o.password) { sign = { uan: o.uan ?? sign.uan, password: o.password }; if (o.save) { if (!finger) throw "cancelled"; saved = { ...sign }; } } else { if (!saved) throw "missing"; if (!finger) throw "cancelled"; sign = { ...saved }; }
    await stop(); siteCtx = await browser.newContext(); web = await siteCtx.newPage(); web.on("pageerror", (e) => errors.push("site: " + e.message));
    await web.route("**/*", (r) => { const q = r.request(), a = site.answer(q.method(), q.url(), q.postData()); if (a.file) { files.push(a.file.toString("base64")); return r.fulfill({ status: 204, body: "" }); } return r.fulfill(a); });
    await web.goto("https://passbook.epfindia.gov.in/MemberPassBook/login").catch(() => {}); return {};
  },
  epfoDo: async ({ what, arg }) => {
    if (!web) throw "closed"; if (what === "again") { await web.goto("https://passbook.epfindia.gov.in/MemberPassBook/login"); return {}; }
    const a = JSON.stringify(arg ?? ""), go = what === "login" ? `login(${JSON.stringify(sign.uan)},${JSON.stringify(sign.password)},${a})` : `${what}(${a})`;
    let r = ""; try { r = await web.evaluate(`${drive};window.__avD?window.__avD.${go}:''`); } catch { /* the page was changing */ }
    return { r, files: files.length, trouble: w.down ? "down" : "", alert: "" };
  },
  epfoFile: () => ({ pdf: files.shift() }), epfoOtp: (o) => new Promise((d, b) => { sms?.b("none"); sms = { d, b, hold: o.hold, early: !w.seen?.p }; }), epfoOtpShow: () => { if (came) { setTimeout(() => sms.d({ code: w.otp }), 50); return { r: "shown" }; } sms.show = true; return { r: "waiting" }; }, epfoPage: () => ({ files: [book(Y, 4).toString("base64")] }),
};
await p.exposeFunction("__np", async (m, o) => { calls.push([m, o]); try { return { v: await plugin[m](o ?? {}) }; } catch (e) { return { code: typeof e === "string" ? e : "error", message: String(e?.message ?? e) }; } });
await p.goto(`${base}/harness.html#/money/home`); const V = "#moneyView #view", L = "#mvLayer .sheet";
await p.waitForSelector(`${V} .advbtn, ${V} .hero, ${V} .s-home`, { timeout: 15000 });
const settle = (ms = 400) => p.waitForTimeout(ms), txt = async (s = L) => (await p.innerText(s)).replace(/\s+/g, " "), epf = () => p.evaluate(() => live("holdings").find((h) => h.type === "EPF" && h.epf)?.epf);
const shot = async (n) => { if (process.env.SHOTS) { await settle(500); await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); } };
const sheetSays = (re, ms = 40000) => p.waitForFunction(([s, r]) => new RegExp(r, "i").test(document.querySelector(s)?.innerText ?? ""), [L, re.source], { timeout: ms }).then(() => true, async () => { console.log("  sheet:", await txt().catch(() => "none"), site.log.slice(-5)); return false; });
await p.evaluate(([y, acc]) => { for (const h of live("holdings")) if (h.type === "EPF") upsert("holdings", { ...h, deleted: true });
  upsert("holdings", { id: "ge", type: "EPF", name: "EPF", epf: { rate: 8.25, raise: 0, retireAge: 58, manual: [{ id: "m1", k: "cont", wm: `${y}-06`, d: `${y}-07-08`, emp: 9000, er: 7750, eps: 1250 }], books: { [acc]: { est: "MADE UP COMPANY LTD", fys: { [y - 1]: { ob: [100000, 90000, 20000], int: null, close: null, rows: [{ k: "cont", wm: `${y - 1}-04`, d: `${y - 1}-05-05`, emp: 9000, er: 7750, eps: 1250 }] } } } } } }); S.epfId = "ge"; go("epf"); }, [Y, NEW]); await settle();
ok(!(await p.$(`${V} [data-ea="get"]`)) && /Load passbooks/.test(await txt(V)), "on the website there's no Get from EPFO, and Load passbooks stays");
await p.evaluate(() => { CTXT.session = { uid: "u1", home: "u1" }; localStorage.setItem("av.own.u1", "0"); window.Capacitor = { isNativePlatform: () => true, Plugins: { AkhilaNative: new Proxy({}, { get: (_, m) => async (o) => { const r = await window.__np(m, o); if (r.code) throw Object.assign(new Error(r.message), { code: r.code }); return r.v; } }) } }; go("home"); go("epf"); }); await settle();
ok(!(await p.$(`${V} [data-ea="get"]`)) && /Load passbooks/.test(await txt(V)), "in the Android app, for someone else: not there either"); await p.evaluate(() => { localStorage.setItem("av.own.u1", "1"); go("home"); go("epf"); }); await settle();
ok(await p.isVisible(`${V} [data-ea="get"]`), "for the owner: Get from EPFO"); await shot("1-page");

console.log("The first time");
await p.click(`${V} [data-ea="get"]`); await p.waitForSelector(`${L} #epU`); await shot("2-setup"); ok(/not part of EPFO or the government/.test(await txt()) && /passbook\.epfindia\.gov\.in/.test(await txt()), "it says the app isn't EPFO's, and which site it opens"); 
await p.fill(`${L} #epU`, "12345"); await p.fill(`${L} #epP`, "x"); await p.click(`${L} #epGo`); ok(await p.isVisible(`${L} #epU`) && !web, "a UAN that isn't 12 digits doesn't start it");
await p.fill(`${L} #epU`, w.uan); await p.fill(`${L} #epP`, w.password); await p.click(`${L} #epGo`);
ok(await sheetSays(/Type the letters/), "EPFO opens behind, and only its captcha is shown"); await shot("3-captcha");
ok(await p.evaluate(() => { const i = document.querySelector("#mvLayer .epcap"); return i.src.startsWith("data:image/png") && i.naturalWidth > 0; }), "…as a picture"); ok(!(await txt()).includes(w.password) && saved?.uan === w.uan, "the password isn't on the page, and the phone keeps it");
await p.fill(`${L} #epC`, "WRONG"); await p.click(`${L} #epGo`); ok(await sheetSays(/didn't match the picture/), "a wrong captcha: a new picture, and it says so");
await p.fill(`${L} #epC`, w.captcha); await p.press(`${L} #epC`, "Enter"); ok(await sheetSays(/Tap it above your keyboard/), "then the OTP, from above the keyboard"); await p.waitForSelector(`${L} #epO`); await shot("4-otp"); ok(w.seen.u === w.uan && w.seen.p === w.password, "EPFO got the UAN and password that were typed");
await p.fill(`${L} #epO`, "999999"); ok(await sheetSays(/Incorrect OTP/), "a wrong OTP: EPFO's own words, and another go"); await p.waitForSelector(`${L} #epO`); await settle(300); ok(sms.hold === true, "Android's box waits until it's asked for"); await p.click(`${L} #epSms`); await settle(300); ok(/No SMS yet/.test(await txt("body")) && await p.isVisible(`${L} #epO`), "asked before the SMS came: it says so"); came = true; await p.click(`${L} #epSms`);
ok(await sheetSays(/Reading your passbook/), "Read the SMS once: Android's box gives the right one, and it goes on"); await shot("5-reading");
ok(await sheetSays(/new months? added/, 90000), "done"); await shot("6-done"); const t = await txt();
ok(/Adds up to EPFO's total/.test(t) && /Last year's interest .*₹30,000/.test(t), `…adding up, with last year's interest (${t.slice(0, 260)})`);
const e1 = await epf(), got1 = site.log.filter((x) => /download-file/.test(x)).length;
ok(got1 === 4 && Object.keys(e1.books[NEW].fys).length === 2 && Object.keys(e1.books[OLD].fys).length === 2, `both member IDs, both years (${got1} files)`); ok(e1.manual.length === 1 && e1.got, "what he typed by hand is still there, and the day is noted"); ok(!JSON.stringify(e1).includes(w.uan) && !JSON.stringify(e1).includes(w.password), "no UAN or password in the saved EPF"); ok(!web && site.log.some((x) => /login/.test(x)), "EPFO is signed out and closed");
await p.click(`${L} #epSee`); await settle(); ok(/Last fetched/.test(await txt(V)) && ((await txt(V)).match(/Jun \d{4} contribution/g) ?? []).length === 1 && !/Added by you/.test(await txt(V)), "See entries: the passbook, with the typed June replaced once");

console.log("The next time");
site = live(w); w.otp = ""; w.book = (m, y) => book(y, 4, y < Y); await p.click(`${V} [data-ea="get"]`); ok(await sheetSays(/Type the letters/), "no typing: a fingerprint, then the captcha"); await p.fill(`${L} #epC`, w.captcha); await p.click(`${L} #epGo`);
ok(await sheetSays(/1 new month added/, 90000), "only the new month is added"); ok(site.log.filter((x) => /download-file/.test(x)).length === 1, "only this year was fetched"); await p.click(`${L} #epOk`);
await p.click(`${V} [data-ea="get"]`); await sheetSays(/Type the letters/); await p.click(`${L} #epN`); await settle(1500); ok(await sheetSays(/Type the letters/), "New picture brings another"); await p.fill(`${L} #epC`, w.captcha); await p.click(`${L} #epGo`); ok(await sheetSays(/up to date/, 90000), "nothing new: it says so"); await p.click(`${L} #epOk`);

console.log("When it goes wrong");
const before = JSON.stringify((await epf()).books);
finger = false; await p.click(`${V} [data-ea="get"]`); await settle(600); ok(!(await p.$(L)), "no fingerprint, nothing happens"); finger = true;
await p.click(`${V} [data-ea="get"]`); await sheetSays(/Type the letters/); await p.mouse.click(200, 10); await settle(700); ok(!web && !(await p.$(L)), "closing the sheet stops it and closes EPFO");
w.password = "Changed#2"; site = live(w); await p.click(`${V} [data-ea="get"]`); await sheetSays(/Type the letters/); await p.fill(`${L} #epC`, w.captcha); await p.click(`${L} #epGo`);
ok(await sheetSays(/didn't accept the sign-in/) && /Invalid UAN or Password/.test(await txt()) && site.log.filter((x) => /checkLogin/.test(x)).length === 1, "a wrong password: tried once, in EPFO's words"); await shot("7-wrong"); ok(!saved, "…and the saved one is deleted");
await p.fill(`${L} #epP`, w.password); await p.click(`${L} #epGo`); await sheetSays(/Type the letters/); await p.fill(`${L} #epC`, w.captcha); await p.click(`${L} #epGo`); ok(await sheetSays(/up to date/, 90000) && saved.password === w.password && saved.uan === w.uan, "the new password, with the same UAN, works and is kept"); await p.click(`${L} #epOk`);
w.down = true; await p.click(`${V} [data-ea="get"]`); ok(await sheetSays(/isn't working now/), "EPFO is down: it says so"); ok(before === JSON.stringify((await epf()).books), "through all of it the passbooks didn't change"); await shot("8-down"); w.down = false;
await p.click(`${L} #epBy`); ok(await sheetSays(/up to date/, 20000), "by hand on EPFO's page: the files are read the same way"); await p.click(`${L} #epOk`);

console.log("Settings");
await p.click(`${V} [data-ea="set"]`); await p.waitForSelector(`${L} #epD`); await shot("9-settings"); ok(/UAN ends 0400/.test(await txt()), "the saved sign-in, by its last four digits");
await p.click(`${L} #epR`); ok((await epf()).remind === false, "the reminder can be turned off"); await p.click(`${L} #epD`); await p.click(`${L} #epD`); await settle(); ok(!saved && !(await p.$(L)), "Delete asks once, then it's gone");
ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing is wider than the phone"); console.log("Someone with no EPF yet");
saved = null; came = false; site = live(w); w.otp = ""; w.book = (m, y) => (m === OLD ? book(y, 1, y < Y, OLD) : book(y, 4, y < Y));
await p.evaluate(() => { document.querySelector("#mvLayer #scrim")?.click(); for (const h of live("holdings")) if (h.type === "EPF") upsert("holdings", { ...h, deleted: true }); S.epfId = ""; go("home"); upsert("holdings", { id: "nw", type: "EPF", name: "My EPF", value: 5000, valueDate: "2026-01-01" }); S.accTab = "invest"; go("accounts"); }); await settle();
await p.evaluate(() => { const b = document.querySelector('#moneyView [data-hold="nw"]'); if (b) b.click(); else { document.querySelectorAll("#moneyView .hgh").forEach((x) => x.click()); } }); await settle(); if (!(await p.$(`${L} #epfGet`))) { await p.evaluate(() => document.querySelector('#moneyView [data-hold="nw"]')?.click()); await settle(); }
ok(await p.isVisible(`${L} #epfGet`), "the EPF form offers Save and get from EPFO"); await shot("8-form"); await p.click(`${L} #epfGet`); await p.waitForSelector(`${L} #epU`); await p.click(`${L} #epX`); await settle(); ok(await p.evaluate(() => { const h = live("holdings").find((x) => x.id === "nw"); return !h.epf && h.value === 5000; }), "cancelled: the balance typed stays as it was");
await p.evaluate(() => document.querySelector('#moneyView [data-hold="nw"]')?.click()); await settle(); await p.click(`${L} #epfGet`); await p.waitForSelector(`${L} #epU`); await p.fill(`${L} #epU`, w.uan); await p.fill(`${L} #epP`, w.password); await p.click(`${L} #epNo`); ok(await sheetSays(/Type the letters/), "…and without saving the sign-in"); await p.fill(`${L} #epC`, w.captcha); await p.click(`${L} #epGo`);
ok(await sheetSays(/new months? added/, 90000) && !saved, "the passbooks come in"); await p.click(`${L} #epSee`); await settle(); ok(/Last fetched/.test(await txt(V)), "See entries opens the new EPF page");
ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await stop(); await browser.close(); server.close(); process.exit(failed ? 1 : 0);
