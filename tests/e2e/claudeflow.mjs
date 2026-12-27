// Get help from Claude (approved mockups, 27 Dec 2026) with a made-up PDF: what's typed is hidden, the downloaded files are searched
// for anything private, nothing is sent, and the file that comes back is checked against the bank, saved once and undone.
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
  const dy = await p.evaluate(() => { const t = today(), fy = +t.slice(5, 7) >= 4 ? +t.slice(0, 4) : +t.slice(0, 4) - 1; return { t, fy }; });
  if ((Date.parse(dy.t) - Date.parse(`${dy.fy}-04-01`)) / 864e5 < 24) { console.log("  (too few days in this tax year for this check)"); await ctx.close(); continue; }
  const D = (n) => new Date(Date.parse(`${dy.fy}-04-01`) + n * 864e5).toISOString().slice(0, 10), dmy = (x) => x.split("-").reverse().join("/"), inr = (v) => v.toLocaleString("en-IN", { minimumFractionDigits: 2 });
  const T = [[1, "UPI-SRI GROCERY-sri@ybl-522310440001", -640], [2, "UPI-MEENA IYER-meena.iyer@okbank-522310440002", -200], [6, "UPI-SRI GROCERY-sri@ybl-522310440003", -400], [7, "UPI-RED CAFE-red@ybl-522310440004", -600], [8, "NEFT-KIRAN RAO-SELF-522310440005", -500], [12, "INTEREST PAID", 742], [15, "NEFT-EXAMPLE TECH PVT LTD-SALARY-522310440006", 85000]];
  let bal = 100000; const LN = T.map(([n, t, v]) => [D(n), t, v, (bal += v)]);
  await p.evaluate(({ D1, x }) => {
    upsert("accounts", { id: "gb", name: "Test Bank", type: "bank", opening: 100000, openingDate: D1 });
    for (const [id, name, kind] of [["cg", "Test groceries", "expense"], ["cf", "Test food", "expense"], ["ci", "Interest", "income"], ["cs", "Salary", "income"]]) upsert("categories", { id, name, kind });
    for (const t of x) upsert("txns", { accountId: "gb", ...t });
  }, { D1: D(0), x: [{ id: "x1", type: "expense", date: D(1), amount: 640, categoryId: "cg", note: "Veg for Kiran" }, { id: "x2", type: "expense", date: D(2), amount: 200, categoryId: "cf", note: "Tea with Meena 9845012345" }, { id: "x3", type: "expense", date: D(8), amount: 1500, categoryId: "cg", note: "Groceries, food, cash" }, { id: "x5", type: "income", date: D(15), amount: 85000, categoryId: "cs", note: "Pay" }] });
  await p.evaluate(() => go("bank")); await settle(); await p.click(`${V} [data-go="claude"]`); await settle(); ok(/Nothing is sent from here/.test(await text()), "Match with bank leads to Get help from Claude"); await shot("1-start");
  // everything a page asks the network for from here on
  const asked = []; p.on("request", (r) => { if (!r.url().startsWith("blob:") && r.method() !== "GET") asked.push(r.url()); });
  const pg = await ctx.newPage(); await pg.setContent(`<style>td{padding:3px 12px;font:11px sans-serif}</style><h3>TEST BANK statement</h3><p>MR KIRAN RAO</p><p>12 LAKE ROAD</p><p>Account No 50100012345678</p><table><tr><td>Date<td>Narration<td>Withdrawal<td>Deposit<td>Closing Balance</tr>${LN.map(([d, t, v, b]) => `<tr><td>${dmy(d)}<td>${t}<td>${v < 0 ? inr(-v) : ""}<td>${v > 0 ? inr(v) : ""}<td>${inr(b)}</tr>`).join("")}</table><p>Page 1 of 1</p>`); const pdf = await pg.pdf({ format: "A4", landscape: true }); await pg.close();
  await p.setInputFiles("#clFile", { name: "s.pdf", mimeType: "application/pdf", buffer: pdf }); await p.waitForSelector(`${V} #f_clw`, { timeout: 15000 }); await settle(); ok(/7 lines/.test(await text()), "a PDF is read");
  const add = async (w) => { await p.fill(`${V} #f_clw`, w); await p.click(`${V} [data-cl="add"]`); await settle(); };
  await add("Kiran Rao"); await add("50100012345678"); await add("Kirann"); let t = await text();
  ok(/Kiran Rao Found 1 time/.test(t) && /left out already/.test(t) && /Not found\. Check the spelling/.test(t), "each typed value says how often it's in the file"); await shot("2-hide");
  await p.click(`${V} [data-cl="del"][data-i="2"]`); await settle(); await p.click(`${V} [data-cl="look"]`); await settle(); ok(!!(await p.$(`${V} #clAcc`)), "it asks which account first");
  await p.evaluate(() => { const s = document.querySelector("#clAcc"); s.value = "gb"; s.dispatchEvent(new Event("change", { bubbles: true })); }); await p.click(`${V} [data-cl="look"]`); await settle(); t = await text();
  ok(/UPI-Person 1/.test(t) && /Employer 1/.test(t) && /MEENA IYER/.test(t), "names become Person 1 and Employer 1"); await shot("3-look");
  await p.click(`${V} .clchips [data-clhide="CAFE"]`); await settle(); ok(/UPI-RED Hidden/.test(await text()), "a tapped word is hidden on every line"); await p.click(`${V} [data-cl="unhide"]`); await settle(); ok(/UPI-RED CAFE/.test(await text()), "…and shown again");
  const save = async (sel) => { const [f] = await Promise.all([p.waitForEvent("download"), p.click(sel)]); const b = await readFile(await f.path()); await settle(); return [f.suggestedFilename(), b.toString("utf8")]; };
  const secret = /kiran|\brao\b|meena|iyer|50100012|52231044|@ybl|okbank|lake road|example tech|98450/i;
  const [fn, x] = await save(`${V} [data-cl="xlsx"]`); ok(/^Statement Test Bank .*\.xlsx$/.test(fn) && /Person 1/.test(x) && /SRI GROCERY/.test(x) && !secret.test(x), `the Excel file has the lines and nothing private (${fn})`);
  await p.evaluate(() => go("clcopy")); await settle(); t = await text(); ok(/Still readable in your notes/.test(t), "the Money copy shows what notes still say"); await shot("4-copy"); await add("Kiran");
  const [, js] = await save(`${V} [data-cl="json"]`), copy = JSON.parse(js); ok(!secret.test(js) && /Tea with Person 1/.test(js) && copy.txns.some((q) => q.id === "x3" && q.amount === 1500), "the Money copy hides the same names, and nothing private is in it");
  ok(!asked.length, `nothing was sent anywhere ${asked.join(" ")}`);
  // what Claude would give back
  const file = (changes) => ({ name: "claude.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ app: "Akhila Vrutta", kind: "claude-changes", v: 1, made: copy.made, changes })) }), open = async (f) => { await p.setInputFiles("#clBack", f); await settle(); };
  const split = { do: "split", id: "x3", into: [{ date: D(6), amount: 400, category: "cg", note: "Groceries" }, { date: D(7), amount: 600, category: "cf", note: "Food with Person 1" }, { date: D(8), amount: 500, note: "Cash" }] }, int = { do: "add", date: D(12), type: "income", amount: 742, account: "gb", category: "ci", note: "Interest" };
  await p.evaluate(() => go("claude")); await settle(); await open({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(js) }); ok(/Money copy you downloaded/.test(await text()), "the wrong file is named, and nothing changes");
  await open(file([split])); t = await text(); ok(/742\.00 less than the bank/.test(t) && /held back/.test(t) && !(await p.$(`${V} [data-cl="save"]`)), "a balance that isn't the bank's can't be saved"); await shot("5-off");
  await p.click(`${V} [data-cl="shut"]`); await settle(); await open(file([split, int, { do: "edit", id: "nope", set: { amount: 1 } }])); t = await text(); ok(/2 changes/.test(t) && /Same as the bank/.test(t) && /1 can't be used/.test(t), "with the interest added it matches"); await shot("6-back");
  await p.click(`${V} [data-go="clall"]`); await settle(); ok(/Food with Meena Iyer/.test(await text()), "real names are back"); await shot("7-each"); await p.evaluate(() => go("clback")); await settle();
  const sum = () => p.evaluate(() => { const l = live("txns").filter((q) => q.accountId === "gb"); return [l.length, l.reduce((a, q) => a + (q.type === "income" ? q.amount : -q.amount), 100000)]; });
  await p.click(`${V} [data-cl="save"]`); await settle(); let s = await sum(); ok(s[0] === 7 && Math.abs(s[1] - bal) < 0.01, `saved: 7 entries for 7 lines, and the bank's balance (${s})`);
  await open(file([split, int])); ok(/2 more are already in the app/.test(await text()), "the same file again adds nothing"); await p.click(`${V} [data-cl="shut"]`); await settle();
  await p.click(`${V} [data-cl="undo"]`); await settle(); await p.click(`${L} #cy`); await settle(); s = await sum(); ok(s[0] === 4 && s[1] === 100000 - 640 - 200 - 1500 + 85000, `Undo puts it back (${s})`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "nothing runs off the side");
  ok(!errors.length, `no errors ${errors.join(" | ")}`);
  await ctx.close();
}
await browser.close(); server.close();
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log("Files for Claude work");
