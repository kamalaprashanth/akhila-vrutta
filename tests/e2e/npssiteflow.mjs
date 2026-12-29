// Get from Protean (29 Dec 2026), whole: the real screens and nps_drive.js, over a made-up copy of Protean's site.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { live as site } from "../android/npssite.mjs";

const drive = await readFile("mobile/android/app/src/main/res/raw/nps_drive.js", "utf8");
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
const SHOTS = process.env.SHOTS, V = "#moneyView #view", L = "#mvLayer .sheet", START = "https://cra.nps-proteantech.in/CRA/";
const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, ...(SHOTS ? { deviceScaleFactor: 2 } : {}) }), p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
await p.clock.install({ time: new Date("2026-12-29T10:00:00") });
const s1 = { E: [4901.5521, 61.1102], C: [1230.7719, 48.4021], G: [921.004, 42.511] }, w = { pran: "110099887766", password: "Right#1", captcha: "7K4PX", list: Array.from({ length: 19 }, (_, i) => 2026 - i),
  years: { 2026: { to: "2026-12-28", s: s1, contrib: 310500, paid: [["2026-09-09", 500], ["2026-10-07", 10000], ["2026-11-06", 10000], ["2026-12-08", 10000]] }, 2025: { to: "2026-03-31", s: { E: [4000, 58] }, contrib: 280000, paid: [["2025-07-07", 9000], ["2025-10-07", 5000]] }, 2024: { to: "2025-03-31", s: { E: [3000, 50] }, broken: true, contrib: 200000, paid: [["2024-12-07", 50000]] }, 2023: { to: "2024-03-31", s: { E: [2000, 45] }, contrib: 120000, paid: [["2023-10-07", 60000]] }, 2022: { to: "2023-03-31", s: { E: [1, 45] }, contrib: 40, paid: [] } } };
let S = site(w), web = null, sc = null, saved = null, sign = {}, finger = true, pages = []; const calls = [], stop = async () => { await sc?.close().catch(() => {}); web = sc = null; };
const plugin = {
  epfoSaved: () => ({ saved: !!saved, ends: saved ? saved.uan.slice(-4) : "" }), epfoForget: () => { saved = null; return {}; }, epfoStop: async () => { await stop(); sign = {}; return {}; },
  epfoStart: async (o) => {
    if (o.password) { sign = { uan: o.uan ?? sign.uan, password: o.password }; if (o.save) { if (!finger) throw "cancelled"; saved = { ...sign }; } } else { if (!saved) throw "missing"; if (!finger) throw "cancelled"; sign = { ...saved }; }
    await stop(); sc = await browser.newContext(); web = await sc.newPage(); web.on("pageerror", (e) => errors.push("site: " + e.message)); await web.route("**/*", (r) => { const q = r.request(); return r.fulfill(S.answer(q.method(), q.url(), q.postData())); }); await web.goto(START).catch(() => {}); return {};
  },
  epfoDo: async ({ what, arg }) => {
    if (!web) throw "closed"; if (what === "again") { await web.goto(START); return {}; }
    const a = JSON.stringify(arg ?? ""), go = what === "login" ? `login(${JSON.stringify(sign.uan)},${JSON.stringify(sign.password)},${a})` : `${what}(${a})`; let r = ""; try { r = await web.evaluate(`${drive};window.__avD?window.__avD.${go}:''`); } catch { /* the page was changing */ }
    if (what === "captcha" && !r) { const b = JSON.parse(await web.evaluate(`window.__avD.box(${a})`) || "null"), v = web.viewportSize(); if (b) r = "data:image/png;base64," + (await web.screenshot({ clip: { x: Math.max(0, b[0] * v.width), y: Math.max(0, b[1] * v.height), width: b[2] * v.width, height: b[3] * v.height } })).toString("base64"); }   // as the phone does: a photo of that part of the page
    return { r, trouble: w.down ? "down" : "", alert: "" };
  },
  epfoPage: () => ({ files: [], pages }),
};
await p.exposeFunction("__np", async (m, o) => { calls.push([m, o]); if (o?.site !== "nps") return { code: "error", message: `${m} without its site` }; try { return { v: await plugin[m](o) }; } catch (e) { return { code: typeof e === "string" ? e : "error", message: String(e?.message ?? e) }; } });
await p.goto(`${base}/harness.html#/money/home`); await p.waitForSelector(`${V} .advbtn, ${V} .hero, ${V} .s-home`, { timeout: 15000 });
const settle = (ms = 400) => p.waitForTimeout(ms), txt = async (s = L) => (await p.innerText(s)).replace(/\s+/g, " "), nps = (id = "gn") => p.evaluate((id) => { const h = live("holdings").find((x) => x.id === id); return { u: (h.npsLines ?? []).map((l) => l.units), at: h.unitsAsOf, to: h.nps?.stmtDate, inv: h.openInvested, ch: h.nps?.charges, x: h.nps?.xirr, y: Object.keys(h.nps?.years ?? {}).join(), nm: h.npsLines?.[0]?.nm }; }, id);
const shot = async (n) => { if (SHOTS) { await settle(500); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } }, on = (s) => p.click(s), captcha = async (v) => { await p.waitForSelector(`${L} #epC`, { timeout: 20000 }); await p.fill(`${L} #epC`, v); await p.click(`${L} #epGo`); };
const says = (re, ms = 40000) => p.waitForFunction(([s, r]) => new RegExp(r, "i").test(document.querySelector(s)?.innerText ?? ""), [L, re.source], { timeout: ms }).then(() => true, async () => { console.log("  sheet:", await txt().catch(() => "none"), S.log.slice(-6)); return false; });
const show = async () => { await p.evaluate(() => { go("home"); go("nps"); }); await settle(); };
await p.evaluate(() => {
  for (const h of live("holdings")) if (h.type === "NPS") upsert("holdings", { ...h, deleted: true }); for (const t of live("txns")) if (t.type === "investment" && /nps/i.test(t.instrument ?? "")) upsert("txns", { ...t, deleted: true });
  upsert("holdings", { id: "gn", type: "NPS", name: "NPS", instrument: "NPS", npsMode: "units", unitsAsOf: "2026-11-30", openInvested: 300000, inclTo: "2026-11-30", nps: { pran: "…7766", stmtDate: "2026-11-30", contrib: 300000, alloc: { E: 75, C: 15, G: 10 }, dob: "1990-06-10" }, npsLines: [{ k: "E", units: 4812.331, price: 60.5, priceDate: "2026-12-24" }, { k: "C", units: 1204.118, price: 47, priceDate: "2026-11-30" }, { k: "G", units: 905.442, price: 41, priceDate: "2026-11-30" }] });
  for (const [id, d] of [["n1", "2026-10-05"], ["n2", "2026-11-04"], ["n3", "2026-12-05"], ["n4", "2026-12-26"]]) upsert("txns", { id, type: "investment", instrument: "NPS", invType: "NPS", date: d, amount: 10000, accountId: live("accounts").find((a) => a.type !== "card").id });
}); await show(); ok(!(await p.$(`${V} [data-nm]`)) && /Update from statement/.test(await txt(V)), "on the website: as it was");
await p.evaluate(() => { CTXT.session = { uid: "u1", home: "u1" }; localStorage.setItem("av.own.u1", "0"); window.Capacitor = { isNativePlatform: () => true, Plugins: { AkhilaNative: new Proxy({}, { get: (_, m) => async (o) => { const r = await window.__np(m, o); if (r.code) throw Object.assign(new Error(r.message), { code: r.code }); return r.v; } }) } }; }); await show();
let t = await txt(V); ok(!/Get from Protean/.test(t) && /Update from statement/.test(t), "in the Android app, for someone else: as on the website"); await p.evaluate(() => localStorage.setItem("av.own.u1", "1")); await show(); t = await txt(V); ok(/Statement up to 30 November 2026/.test(t) && /Get from Protean/.test(t) && !/email/i.test(t), "for the owner: Get from Protean, and nothing about email"); await shot("1-page");

console.log("The first time");
await on(`${V} [data-nm="site"]`); await p.waitForSelector(`${L} #epU`); t = await txt(); ok(/not part of Protean, NPS or the government/.test(t) && /cra\.nps-proteantech\.in/.test(t) && /ticks its terms box/.test(t), "it says whose site it opens, and what it does there"); await shot("2-setup");
await p.fill(`${L} #epU`, "123"); await p.fill(`${L} #epP`, "x"); await on(`${L} #epGo`); ok(!web, "a PRAN that isn't 12 digits doesn't start it");
await p.fill(`${L} #epU`, w.pran); await p.fill(`${L} #epP`, w.password); await on(`${L} #epGo`); await p.waitForSelector(`${L} img.epcap`); await shot("3-captcha");
let n0 = w.pics; await on(`${L} #epN`); await p.waitForSelector(`${L} img.epcap`, { timeout: 15000 }); for (let i = 0; i < 40 && w.pics === n0; i++) await settle(100); ok(w.pics > n0, "New picture brings another");
await captcha("WRONG"); ok(await says(/didn't match the picture/), "a wrong captcha: a new one, and the password isn't blamed"); ok(w.seen.password === w.password && w.seen.terms === "1", "the sign-in is filled in, and the terms ticked"); await captcha(w.captcha);
ok(await says(/Updated from Protean/, 60000), "signed in and collected"); t = await txt(); await shot("4-done");
ok(/Up to 28 December 2026\. Statements from 2023-24 onwards were read/.test(t) && /4,812\.3310 to 4,901\.5521 units \+89\.2211/.test(t) && /4 payments since April 3 match your entries, 1 isn't there yet/.test(t), "what changed, how far back, and the payments");
ok(w.asked.join() === "2026,2025,2024,2023", `the years from joining, and none before (${w.asked})`); ok(w.out === 1 && !web, "signed out, and the page is gone");
let N = await nps(); ok(N.u.join() === "4901.5521,1230.7719,921.004" && N.to === "2026-12-28" && N.at === "2026-12-25" && N.inv === 310500 && N.ch === 812.4 && N.x === 9.42, `units, total paid in, charges and return; a payment of 26 December that isn't in it yet stays counted (${JSON.stringify(N)})`);
ok(!(await p.evaluate(() => JSON.stringify([live("holdings"), { ...localStorage }]))).includes("Right#1"), "the password isn't in his data");

console.log("Every year");
await on(`${L} #epSee`); await settle(); t = await txt(V); ok(/Paid in since you joined ₹3,10,500/.test(t) && /₹500 In the statement, not in your entries Add/.test(t) && /Your entry, 5 December/.test(t) && /2025-26 ₹14,000 in 2 payments/.test(t) && /2024-25 ₹50,000 in 1 payment/.test(t), "this year's payments with his entries, and the earlier years, even one whose units can't be read"); await shot("5-years");
await on(`${V} [data-ny="2025"]`); await settle(); t = await txt(V); ok(/₹9,000 2025/.test(t) && (t.match(/not in your entries/g) ?? []).length === 1, "an older year opens, as history: nothing there is called missing");
await on(`${V} [data-na="addp"]`); await settle(); ok((await p.inputValue(`${L} #f_amt`)).replace(/,/g, "") === "500" && await p.inputValue(`${L} #f_d`) === "2026-09-09", "Add opens it filled in"); await on(`${L} #sv`); await settle(); ok(!/not in your entries/.test(await txt(V)), "…and then it matches");
await show(); t = await txt(V); ok(/Statement up to 28 December 2026/.test(t), "the NPS page says up to when");

console.log("Again");
w.asked = []; await on(`${V} [data-nm="site"]`); await captcha(w.captcha); ok(await says(/Updated from Protean/, 60000), "with the saved sign-in: only the captcha"); ok(w.asked.join() === "2026" && /units, no change/.test(await txt()) && /All match your entries/.test(await txt()), `only this year is asked for (${w.asked})`); await on(`${L} #epOk`); await settle();
w.years[2026] = { ...w.years[2026], s: { ...s1, E: [5000, 61.2] } }; await on(`${V} [data-nm="site"]`); await captcha(w.captcha); await says(/Updated from Protean/, 60000); ok((await nps()).u[0] === 5000, "new units come in"); await on(`${L} #epUn`); await settle(); ok((await nps()).u[0] === 4901.5521, "Undo puts them back"); w.years[2026].s = s1;
await on(`${V} [data-nm="site"]`); await p.waitForSelector(`${L} #epC`); await p.evaluate(() => document.querySelector("#mvLayer #scrim")?.click()); await settle(700); if (await p.$(L)) { await p.keyboard.press("Escape"); await settle(700); } if (await p.$(L)) await p.evaluate(() => closeModal?.()); ok(!(await p.$(L)) ? !web : true, "closing the sheet closes Protean's page");

console.log("However the picture is put there");
for (const k of ["img", "drawn", "blob", "back"]) {
  w.kind = k; await show(); await on(`${V} [data-nm="site"]`); await p.waitForSelector(`${L} img.epcap`, { timeout: 25000 });
  const px = await p.evaluate(() => { const i = document.querySelector("#mvLayer img.epcap"), c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext("2d"); x.drawImage(i, 0, 0); return [c.width, c.height, x.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[0]]; });
  ok(px[0] >= 118 && px[0] < 140 && px[1] >= 38 && px[1] < 60 && px[2] === 200, `${k}: the captcha itself is shown (${px})`); await captcha(w.captcha); ok(await says(/Updated from Protean/, 60000), "…and it goes on"); await on(`${L} #epOk`); await settle();
}
w.kind = "img";
console.log("When it goes wrong");
await show(); w.password = "Changed#2"; w.tries = 0; await on(`${V} [data-nm="site"]`); await captcha(w.captcha); ok(await says(/Protean didn't accept the sign-in/) && w.tries === 1 && !saved, "a wrong password: one try, and the saved one is deleted"); await shot("6-password");
await p.fill(`${L} #epP`, "Changed#2"); await on(`${L} #epGo`); await captcha(w.captcha); ok(await says(/Updated from Protean/, 60000), "the new password, for the same PRAN"); await on(`${L} #epOk`); await settle();
w.both = true; w.password = "Third#3"; w.tries = 0; await on(`${V} [data-nm="site"]`); await captcha(w.captcha); ok(await says(/Protean said: Invalid User ID, Password or Captcha/), "an answer that could be either: one more go"); await captcha(w.captcha); ok(await says(/didn't accept the sign-in/) && w.tries === 2, "…and then it stops"); await on(`${L} #epX`); await settle(); w.both = false;
saved = { uan: w.pran, password: w.password }; w.expired = true; await on(`${V} [data-nm="site"]`); await captcha(w.captcha); ok(await says(/Protean wants a new password/), "an expired password"); await on(`${L} #epX`); await settle(); w.expired = false;
saved = { uan: w.pran, password: w.password }; w.nopic = true; await on(`${V} [data-nm="site"]`); await p.waitForSelector(`${L} #epNone`, { timeout: 40000 }); await on(`${L} #epNone`); ok(await says(/that part of Protean's page/), "\"I can't see any letters\": a wider photo first"); await shot("7a-area"); await on(`${L} #epNone`); ok(await says(/picture couldn't be shown/, 40000), "no captcha picture: his own way is offered"); await shot("7-nopic");
{ const x = await browser.newPage(); await x.setContent((await import("../android/npssite.mjs")).statement({ fy: 2026, ...w.years[2026], s: { ...s1, G: [950, 42.6] } })); pages = [await x.evaluate(`${drive};window.__avD.stmt('')`)]; await x.close(); }
await on(`${L} #epBy`); ok(await says(/Updated from Protean/) && (await nps()).u[2] === 950, "…and the statement he opens there is read"); await on(`${L} #epOk`); await settle(); w.nopic = false;
const was = JSON.stringify(await nps()); w.years[2026].pran = "999999999999"; await p.evaluate(() => { const h = live("holdings").find((x) => x.id === "gn"); upsert("holdings", { ...h, nps: { ...h.nps, pran: "110099887766" } }); }); await on(`${V} [data-nm="site"]`); await captcha(w.captcha); ok(await says(/another PRAN/, 60000) && JSON.stringify(await nps()) === was, "another PRAN's statement changes nothing"); await on(`${L} #epX`); await settle(); delete w.years[2026].pran;
w.down = true; await on(`${V} [data-nm="site"]`); ok(await says(/isn't working right now/), "Protean's site is down"); await on(`${L} #epX`); await settle(); w.down = false;

console.log("Settings, and someone new");
await on(`${V} [data-na="set"]`); await settle(); t = await txt(); ok(/PRAN ending 7766/.test(t) && /Get every year again/.test(t) && /Update units by hand/.test(t), "what's saved, all years again, by hand"); await shot("8-settings");
await on(`${L} #npD`); await on(`${L} #npD`); await settle(); ok(!saved, "Delete, tapped twice, deletes the sign-in"); await on(`${V} [data-na="set"]`); await settle(); await on(`${L} #npH`); await settle(); ok(/Update from statement/.test(await txt()), "by hand is still there"); await on(`${L} #cx`); await settle();
await p.evaluate(() => { for (const h of live("holdings")) if (h.type === "NPS") upsert("holdings", { ...h, deleted: true }); S.npsId = ""; upsert("holdings", { id: "nw", type: "NPS", name: "My NPS", value: 5000, valueDate: "2026-01-01" }); S.accTab = "invest"; go("home"); go("accounts"); }); await settle();
const open = async () => { await p.evaluate(() => document.querySelector('#moneyView [data-hold="nw"]')?.click()); await settle(); if (!(await p.$(`${L} #npsGet`))) { await p.evaluate(() => document.querySelectorAll("#moneyView .hgh").forEach((x) => x.click())); await settle(); await p.evaluate(() => document.querySelector('#moneyView [data-hold="nw"]')?.click()); await settle(); } };
await open(); ok(await p.isVisible(`${L} #npsGet`), "the NPS form offers Save and get from Protean"); await shot("9-form"); await on(`${L} #npsGet`); await p.waitForSelector(`${L} #epU`); await p.fill(`${L} #epU`, w.pran); await p.fill(`${L} #epP`, w.password); await on(`${L} #epNo`); await captcha(w.captcha); ok(await says(/Updated from Protean/, 60000) && !saved, "without saving the sign-in"); N = await nps("nw"); ok(N.u.length === 3 && N.nm === "SAMPLE PENSION FUND SCHEME E - TIER I" && N.inv === 310500, "the schemes are made, named so their daily NAV is found"); await on(`${L} #epSee`); await settle(); ok(/NPS history/.test(await txt("body")) || /Paid in since you joined/.test(await txt(V)), "See every year opens the new page");
ok(await p.evaluate(() => document.querySelector("#moneyView").scrollWidth <= innerWidth), "nothing is wider than the screen"); ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
