// Phase 3 of the revamp (10 Dec 2026), on a phone: sheets don't pop the keyboard (only a new transaction's amount
// takes the focus), Save stays at the foot of a long sheet, and pulling down at the top of a list refreshes it.
// Uses the shell over the sample Money
// data and what the Household, Habits, Documents and Health flows made (test-results/seed): Today lists what's
// due from every section and ticks medicines and habits in place; the side menu opens (button, edge swipe),
// closes (scrim, Escape) and moves between sections; a section's own tabs sit at the bottom on a phone.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const seed = {};
for (const f of await readdir("test-results/seed")) for (const [c, l] of Object.entries(JSON.parse(await readFile(join("test-results/seed", f), "utf8")))) if (!["txns", "accounts", "categories", "recurring", "goals", "loans", "holdings", "settings", "payers", "snaps", "trades", "views", "propItems"].includes(c)) (seed[c] ??= []).push(...l);
const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace('src="app.js"', 'src="/harness.js"').replace(/<link[^>]*fonts\.g[^>]*>/g, "");
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/seed.json") return res.end(JSON.stringify(seed));
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
  const file = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, ""));
  try { res.writeHead(200, { "content-type": T[extname(file)] ?? "application/octet-stream" }).end(await readFile(file)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/shell.html`;
const browser = await chromium.launch();
let failed = 0;
const ok = (c, w) => { if (c) console.log(`  ✓ ${w}`); else { failed++; console.error(`  ✗ ${w}`); } };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await ctx.route(/fonts\.g/, (r) => r.abort());
const p = await ctx.newPage();
const errors = []; p.on("pageerror", (e) => errors.push(e.message));
await p.clock.setFixedTime(new Date(2026, 11, 10, 10, 0));
await p.goto(base + "#/money/plan");
await p.waitForSelector("#moneyView [data-pt=\"regular\"]", { timeout: 20000 });
await p.click("#moneyView [data-pt=\"regular\"]"); await p.waitForTimeout(400);
const grp = await p.$eval("#moneyView [data-rec]", (e) => e.closest(".rgrp")?.querySelector("[data-rgo]")?.getAttribute("data-rgo")).catch(() => null);
if (grp && !(await p.$eval("#moneyView [data-rec]", (e) => !!e.offsetParent))) { await p.click(`#moneyView [data-rgo="${grp}"]`); await p.waitForTimeout(300); }
await p.locator("#moneyView [data-rec]").first().click(); await p.waitForTimeout(400);
ok(await p.evaluate(() => !["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName ?? "")), "editing a regular item on a phone doesn't open the keyboard by itself");
const sticky = await p.$eval("#mvLayer .sheet > .btns:last-child", (b) => getComputedStyle(b).position).catch(() => "none");
ok(sticky === "sticky", `…and its Save row stays at the foot of the sheet (${sticky})`);
await p.keyboard.press("Escape"); await p.evaluate(() => { const m = document.querySelector("#mvLayer #modal, #modal"); if (m) m.innerHTML = ""; });
await p.click(".fab"); await p.waitForTimeout(400);
ok(await p.evaluate(() => document.activeElement?.id === "f_amount"), "Add transaction puts the cursor in the amount");
await p.evaluate(() => { const m = document.querySelector("#mvLayer #modal, #modal"); if (m) m.innerHTML = ""; });
// pull down at the top of the page (tapping a row further down has scrolled it)
await p.evaluate(() => { const v = document.querySelector("#moneyView"); if (v) v.scrollTop = 0; }); await p.waitForTimeout(100);
let refreshed = false;
await p.exposeFunction("__refreshed", () => { refreshed = true; });
await p.evaluate(() => window.addEventListener("av:refresh", () => window.__refreshed()));
await p.evaluate(() => {
  const t = (y) => new Touch({ identifier: 1, target: document.querySelector("#moneyView") ?? document.body, clientX: 200, clientY: y });
  const fire = (type, y) => document.querySelector("#moneyView").dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === "touchend" ? [] : [t(y)], changedTouches: [t(y)] }));
  fire("touchstart", 150); fire("touchmove", 200); fire("touchmove", 260); fire("touchend", 260);
});
await p.waitForTimeout(800);
ok(refreshed, "pulling down at the top of a list refreshes it");
ok(errors.length === 0, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close(); server.close();
console.log(failed ? `✗ ${failed} failed` : "phoneflow: all passed");
process.exit(failed ? 1 : 0);
