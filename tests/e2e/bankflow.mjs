// Match with bank (approved mockups, 27 Dec 2026), the way a person would with a made-up statement: a PDF and a CSV, split, rounded,
// missing and extra entries, a balance that must match before anything is saved, a closed loan left closed, and Undo.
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
  // a made-up bank: ₹1,00,000 on 1 April (or this tax year's first days), and entries simplified the way people do
  const dy = await p.evaluate(() => { const t = today(), fy = +t.slice(5, 7) >= 4 ? +t.slice(0, 4) : +t.slice(0, 4) - 1; return { t, fy }; });
  const roomy = (Date.parse(dy.t) - Date.parse(`${dy.fy}-04-01`)) / 864e5; if (roomy < 24) { console.log("  (too few days in this tax year for this check)"); await ctx.close(); continue; }
  const D = (n) => new Date(Date.parse(`${dy.fy}-04-01`) + n * 864e5).toISOString().slice(0, 10), dmy = (x) => x.split("-").reverse().join("/");
  const T = [[1, "UPI-SRI GROCERY-sri@ybl", -640], [2, "UPI-RED CAFE-red@ybl", -200], [6, "UPI-SRI GROCERY-sri@ybl", -400], [7, "UPI-RED CAFE-red@ybl", -600], [8, "UPI-SRI GROCERY-sri@ybl", -500], [10, "UPI-MED PLUS-m@ybl", -487], [12, "INTEREST PAID", 742], [13, "UPI-CITY PARKING-p@ybl", -60], [15, "ACH-EMI LOAN", -8250], [16, "IMPS-TO SECOND BANK SELF", -2000], [18, "UPI-RED CAFE-red@ybl", -850], [22, "UPI-SRI GROCERY-sri@ybl", -100]];
  let bal = 100000; const LN = T.map(([n, t, v]) => [D(n), t, v, (bal += v)]), inr = (v) => v.toLocaleString("en-IN", { minimumFractionDigits: 2 });
  await p.evaluate(({ D1, x }) => {
    upsert("accounts", { id: "gb", name: "Test Bank", type: "bank", opening: 100000, openingDate: D1 }); upsert("accounts", { id: "gc", name: "Second Bank", type: "bank", opening: 0 });
    for (const [id, name, kind] of [["cg", "Test groceries", "expense"], ["cf", "Test food", "expense"], ["cm", "Test medicine", "expense"], ["ci", "Interest", "income"]]) upsert("categories", { id, name, kind });
    upsert("loans", { id: "gl", name: "Test closed loan", kind: "own", principal: 50000, closedOn: today().slice(0, 7) });
    for (const t of x) upsert("txns", { accountId: "gb", ...t });
  }, { D1: D(0), x: [{ id: "x1", type: "expense", date: D(1), amount: 640, categoryId: "cg", note: "Veg" }, { id: "x2", type: "expense", date: D(2), amount: 200, categoryId: "cf", note: "Tea" }, { id: "x3", type: "expense", date: D(8), amount: 1500, categoryId: "cg", note: "Groceries and food" }, { id: "x4", type: "expense", date: D(10), amount: 500, categoryId: "cm", note: "Medicine" }, { id: "x5", type: "loan", act: "repay", loanId: "gl", date: D(15), amount: 8250 }, { id: "x6", type: "expense", date: D(18), amount: 850, categoryId: "cf", note: "Dinner" }, { id: "x7", type: "expense", date: D(19), amount: 850, categoryId: "cf", note: "Dinner again" }, { id: "x8", type: "expense", date: D(22), amount: 100, categoryId: "cg", note: "Milk" }, { id: "x9", type: "expense", date: D(11), amount: 455, categoryId: "cg", note: "Odd one" }] });
  await p.evaluate(() => { S.accTab = "banks"; go("accounts"); }); await settle(); await p.click(`${V} [data-go="bank"]`); await settle();
  ok(/Test Bank/.test(await text()) && /No statement yet/.test(await text()), "Accounts, Banks leads to Match with bank");
  await p.click(`${V} [data-bkacc="gb"]`); await settle(); ok(/isn't uploaded/.test(await text()), "a bank asks for its statement");
  // with many banks the button must still be on the screen after tapping the last one
  await p.evaluate(() => { for (let i = 0; i < 14; i++) upsert("accounts", { id: "zz" + i, name: "Bank " + i, type: "bank", opening: 0 }); go("bank"); }); await settle();
  await p.click(`${V} [data-bkacc]:last-child`); await settle();
  ok(await p.evaluate(() => { const r = document.querySelector('label[for="bkFile"]').getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }), "with a long list, Choose a file is in view after tapping a bank"); if (SHOTS && name === "phone") await p.screenshot({ path: `${SHOTS}/start.png` });
  await p.evaluate(() => { for (let i = 0; i < 14; i++) upsert("accounts", { ...byId("accounts", "zz" + i), deleted: true }); go("bank"); }); await settle(); await p.click(`${V} [data-bkacc="gb"]`); await settle(); await shot("1-banks");
  // a PDF from a bank, the later half; then the whole as CSV: the lines in both count once
  const pg = await ctx.newPage(); await pg.setContent(`<style>td{padding:3px 12px;font:11px sans-serif}</style><h3>TEST BANK statement</h3><table><tr><td>Date<td>Narration<td>Withdrawal<td>Deposit<td>Closing Balance</tr>${LN.slice(5).map(([d, t, v, b]) => `<tr><td>${dmy(d)}<td>${t}<td>${v < 0 ? inr(-v) : ""}<td>${v > 0 ? inr(v) : ""}<td>${inr(b)}</tr>`).join("")}</table><p>Page 1 of 1</p>`); const pdf = await pg.pdf(); await pg.close();
  await p.setInputFiles("#bkFile", { name: "half.pdf", mimeType: "application/pdf", buffer: pdf }); await p.waitForSelector(`${V} .gbar`, { timeout: 15000 }); await settle(); ok(/7 lines in your statement/.test(await text()), "a PDF statement is read");
  await p.evaluate(() => go("bank")); await settle();
  // a file whose columns have odd names: it asks
  const csv = `When,What,Gone,Came,Left\n${LN.map(([d, t, v, b]) => `${dmy(d)},${t},${v < 0 ? -v : ""},${v > 0 ? v : ""},${b}`).join("\n")}\n`;
  await p.setInputFiles("#bkFile", { name: "all.csv", mimeType: "text/csv", buffer: Buffer.from(csv) }); await p.waitForSelector(`${V} #bkc_date`, { timeout: 15000 }); await settle();
  for (const [f, v] of [["date", "0"], ["text", "1"], ["out", "2"], ["in", "3"], ["bal", "4"]]) { await p.selectOption(`${V} #bkc_${f}`, v).catch(() => p.evaluate(([f, v]) => { const s = document.querySelector(`#bkc_${f}`); s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); }, [f, v])); await settle(); }
  ok(/12 lines found/.test(await text()) && /add up from the opening/.test(await text()), "columns it can't name are asked about, then checked"); await shot("2-columns"); await p.click(`${V} [data-bk="cols"]`); await settle();
  let t = await text(); ok(/12 lines in your statement/.test(t), "both files together: each line once"); ok(/Interest 1 missing|Interest 0 matched, 1 missing/.test(t), "what matters for tax is shown"); await shot("3-found");
  await p.click(`${V} [data-go="banksave"]`); await settle(); ok(/still to check/.test(await text()) && !(await p.$(`${V} [data-bk="save"]`)), "nothing can be saved while things are left"); await p.evaluate(() => go("banksum")); await settle();
  await p.click(`${V} [data-bk="next"]`); await settle(); t = await text(); ok(/Groceries and food/.test(t) && /Split into 3/.test(t) && /Test food/.test(t), "₹1,500 added as one is three payments, each with its category"); await shot("4-split");
  await p.click(`${V} [data-bksplit="x3"]`); await settle(); await p.click(`${V} [data-bk="next"]`); await settle(); t = await text(); ok(/500\.00/.test(t) && /487\.00/.test(t), "a rounded ₹500 is the bank's ₹487"); await shot("5-rounded");
  await p.click(`${V} [data-bk="fixed"]`); await settle(); await p.click(`${V} [data-bk="next"]`); await settle(); t = await text();
  ok(/Transfer to Second Bank/.test(t) && /Interest/.test(t) && /choose a category/.test(t), "missing: interest and a transfer are known, parking asks for its category"); await shot("6-missing");
  await p.click(`${V} .row:has-text("City Parking") [data-bkas]`); await settle(); await p.evaluate(() => { document.querySelector("#mvLayer #f_categoryId").value = "cm"; }); await shot("6b-what"); await p.click(`${L} #sv`); await settle(); ok(!/choose a category/.test(await text()), "…given one");
  await p.click(`${V} [data-bk="added"]`); await settle(); await p.click(`${V} [data-bk="next"]`); await settle(); t = await text(); ok(/Dinner again/.test(t) && /Looks like a double/.test(t), "a double is pointed out"); await shot("7-only");
  await p.click(`${V} [data-bkonly="x7"][data-v="remove"]`); await settle(); await p.click(`${V} [data-bkonly="x9"][data-v="keep"]`); await settle();
  await p.evaluate(() => go("banksave")); await settle(); t = await text(); ok(/₹455\.00 still to find/.test(t) && /First different on/.test(t) && !(await p.$(`${V} [data-bk="save"]`)), "keeping an entry the bank doesn't have: ₹455 off, and from which day"); await shot("8-off");
  await p.click(`${V} [data-bkday]`); await settle(); ok(/In the bank/.test(await text(L)), "that day, side by side"); await p.click(`${L} #cx`); await settle();
  // locked meanwhile: the check goes on from the saved lines
  await p.evaluate(() => go("bankonly")); await settle(); await p.click(`${V} [data-bkonly="x9"][data-v=""]`); await settle(); await p.click(`${V} [data-bkonly="x9"][data-v="remove"]`); await settle();
  await p.waitForTimeout(1700); ok(await p.evaluate(() => JSON.parse(byId("settings", "bankdraft:gb").lines).length === 12 && JSON.parse(byId("settings", "bankdraft:gb").ch).only.x9 === "remove"), "an unfinished check is kept");
  await p.evaluate(() => go("bankloan")); await settle(); ok(/Test closed loan/.test(await text()) && /1 payment matched/.test(await text()), "the closed loan's payment is linked"); await shot("9-loans");
  await p.evaluate(() => go("banksave")); await settle(); t = await text(); ok(/They match, so it's safe to save/.test(t) && /Test food/.test(t) && /1,650\.00/.test(t), "the balances match, and food goes to ₹1,650"); await shot("10-save");
  const was = await p.evaluate(() => JSON.stringify(live("txns").filter((x) => x.accountId === "gb").map((x) => [x.id, x.amount, x.date, x.categoryId]).sort()));
  await p.click(`${V} [data-bk="save"]`); await settle();
  const after = await p.evaluate(() => ({ n: live("txns").filter((x) => x.accountId === "gb").length, sum: live("txns").filter((x) => x.accountId === "gb").reduce((a, x) => a + (x.type === "income" ? x.amount : -x.amount), 0), loan: byId("loans", "gl").closedOn, emi: byId("txns", "x5").amount, draft: byId("settings", "bankdraft:gb").deleted }));
  ok(after.n === 12 && Math.abs(100000 + after.sum - bal) < 0.01, `saved: 12 entries for 12 lines, and the bank's balance (${after.n}, ${100000 + after.sum})`); ok(!!after.loan && after.emi === 8250 && after.draft === true, "the loan is still closed, and the statement's lines are gone");
  ok(/Matched up to/.test(await text()), "the bank shows as done"); await shot("11-done");
  await p.click(`${V} [data-bk="undo"]`); await settle(); await p.click(`${L} #cy`); await settle();
  ok(await p.evaluate(() => JSON.stringify(live("txns").filter((x) => x.accountId === "gb").map((x) => [x.id, x.amount, x.date, x.categoryId]).sort())) === was, "Undo puts every entry back");
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "nothing runs off the side");
  ok(!errors.length, `no errors ${errors.join(" | ")}`);
  await ctx.close();
}
await browser.close(); server.close();
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log("Match with bank works");
