// Your own icon and colour (redesign, Part 3), used the way a person would: open a habit, tap its picture, search, pick, and see it
// on the habit, in the list and on its petal; the two-tone set; Back and Close change nothing; today's look shows the same emoji.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>');
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2" }, asked = [];
const server = createServer(async (q, r) => { const u = decodeURIComponent((q.url ?? "/").split("?")[0]); asked.push(u);
  if (u === "/export.json") return r.end(await readFile("tests/fixtures/sample-export.json")); if (u === "/seed.json") return r.end("{}");
  if (u === "/harness.js") return r.writeHead(200, { "content-type": T[".js"] }).end(harness); if (u === "/shell.html") return r.writeHead(200, { "content-type": T[".html"] }).end(shell);
  try { const f = join("dist", normalize(u).replace(/^(\.\.[/\\])+/, "")); r.writeHead(200, { "content-type": T[extname(f)] ?? "application/octet-stream" }).end(await readFile(f)); } catch { r.writeHead(404).end(); } });
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/shell.html`, browser = await chromium.launch(); let failed = 0; const errors = [];
const ok = (c, w) => { if (c) console.log(`  ✓ ${w}`); else { failed++; console.error(`  ✗ ${w}`); } };
for (const [name, vp] of [["phone", { width: 393, height: 852 }], ["laptop", { width: 1280, height: 800 }]]) {
  console.log(name);
  const ctx = await browser.newContext({ viewport: vp, reducedMotion: "reduce" }); await ctx.addInitScript(() => { if (!localStorage.getItem("av.look")) localStorage.setItem("av.look", JSON.stringify({ on: true, sky: "dawn", color: "rose", city: "blr", calm: false })); });
  const p = await ctx.newPage(), wait = (ms = 300) => p.waitForTimeout(ms); p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${base}#/today`); await p.waitForSelector(".s-home");
  await p.evaluate(() => FAKE.writeMany([{ c: "habits", id: "h1", r: { id: "h1", name: "Morning walk", kind: "check", start: "2026-01-01", icon: "🚶" } }, { c: "habits", id: "h2", r: { id: "h2", name: "Water", kind: "check", start: "2026-01-01" } }, { c: "hhHomes", id: "hm", r: { id: "hm", name: "Flat" } }, { c: "hhAppliances", id: "a1", r: { id: "a1", name: "Washing machine", home: "hm" } }]));
  await p.evaluate(() => { location.hash = "#/habits/h1"; }); await wait(400); asked.length = 0;
  ok((await p.getAttribute("[data-own] img", "src")) === "/sun/f/1f6b6.webp", "a habit shows its emoji as a 3D picture");
  await p.click("[data-own]"); await p.waitForSelector(".s-pick"); await wait(500);
  ok((await p.$$(".s-icons button")).length === 120 && asked.filter((x) => x.startsWith("/sun/f/")).length < 140, "a tap opens the picker, which loads only the first icons");
  await p.evaluate(() => { const b = document.querySelector(".s-pickb"); b.scrollTop = b.scrollHeight; }); await wait(400); ok((await p.$$(".s-icons button")).length > 120, "…and more as you scroll");
  await p.fill("#pkQ", "shoe"); await wait(200); const labels = await p.$$eval(".s-icons button", (e) => e.map((x) => x.getAttribute("aria-label")));
  ok(labels.length > 1 && labels.length < 40 && labels.includes("running shoe"), `searching finds ${labels.length}, like the running shoe`);
  await p.fill("#pkQ", "aadhaar"); await wait(200); ok((await p.$$(".s-icons button")).length >= 1, "Indian words are found too (aadhaar)");
  await p.fill("#pkQ", "zzzz"); await wait(200); ok(/No icon/.test(await p.innerText("#pkNo")), "a word with no icon says so"); await p.fill("#pkQ", "shoe"); await wait(200);
  await p.click('[aria-label="running shoe"]'); await p.click('[data-tint="teal"]'); await p.keyboard.press("Escape"); await wait();
  ok(!(await p.$(".s-pick")) && (await p.evaluate(() => FAKE.get("habits", "h1").tint)) === undefined, "closing it changes nothing");
  await p.click("[data-own]"); await p.waitForSelector(".s-pick"); await p.fill("#pkQ", "shoe"); await wait(200); await p.click('[aria-label="running shoe"]'); await p.click('[data-tint="teal"]'); await p.screenshot({ path: `test-results/sun/pick-${name}.png` }).catch(() => {}); await p.click("[data-use]"); await wait(500);
  const h = await p.evaluate(() => FAKE.get("habits", "h1")); ok(h.icon === "👟" && h.tint === "teal" && !h.pic && h.name === "Morning walk" && h.start === "2026-01-01", "Use this keeps the icon and colour, and the rest of the habit as it was");
  await p.evaluate(() => { location.hash = "#/habits"; }); await wait(400); ok(!!(await p.$('.hbrow img[src="/sun/f/1f45f.webp"]')) && (await p.$$eval(".s-own", (e) => e.map((x) => x.getAttribute("style")).join())).includes("#0A7470"), "…and the list shows them");
  await p.click('[data-tick="h1"]'); await wait(400); ok(await p.$$eval(".s-petals path.on", (e) => e.some((x) => /0A7470/i.test(x.getAttribute("style") ?? ""))), "its petal has its colour when done");
  await p.evaluate(() => { location.hash = "#/household/appl"; }); await wait(400); await p.click('[data-appl="a1"]'); await wait(400); await p.click(".sheet [data-own]"); await p.waitForSelector(".s-pick"); await p.click('[data-set="p"]'); await p.fill("#pkQ", "washing"); await wait(200); await p.click(".s-icons button"); await p.click("[data-use]"); await wait(400);
  ok(/^p:washing/.test(await p.evaluate(() => FAKE.get("hhAppliances", "a1").pic)) && !!(await p.$(".sheet .s-own.two")), "the two-tone set works in a form, which stays open");
  await p.evaluate(() => localStorage.setItem("av.look", JSON.stringify({ on: false }))); await p.reload(); await p.waitForSelector("#main *"); await p.evaluate(() => { FAKE.writeMany([{ c: "habits", id: "h1", r: { id: "h1", name: "Morning walk", kind: "check", start: "2026-01-01", icon: "👟", tint: "teal" } }]); location.hash = "#/habits"; }); await wait(400);
  ok(/👟/.test(await p.innerText("#main")) && !(await p.$(".s-own,[data-own]")), "in today's look the habit shows the same icon, as an emoji"); await ctx.close();
}
ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`); await browser.close(); server.close(); if (failed) { console.error(`${failed} failed`); process.exit(1); } console.log("iconflow: all passed");
