// EPF and tax (approved mockups 23 to 30, 28 Dec 2026), the way a person would: the limit, taking money out, the years of service, a
// withdrawal typed twice, and payslips against the passbook. Made-up figures.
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

const SHOTS = process.env.SHOTS, NEW = "ABCDE12345670000012345", OLD = "FGHIJ76543210000054321";
for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["laptop", { width: 1280, height: 860 }]]) {
  console.log(name);
  const ctx = await browser.newContext({ viewport: vp }), p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${base}/harness.html#/money/home`); const V = "#moneyView #view", L = "#mvLayer", settle = () => p.waitForTimeout(400);
  const text = async (sel = V) => (await p.innerText(sel)).replace(/\s+/g, " "), shot = async (n) => { if (SHOTS && name === "phone") { await settle(); await p.screenshot({ path: `${SHOTS}/${n}.png` }); } };
  await p.waitForSelector(`${V} .advbtn, ${V} .hero, ${V} .s-home`, { timeout: 15000 });
  const seed = (emp, months, more = {}) => p.evaluate(([NEW, OLD, emp, months, more]) => {
    const t = new Date(), ym = (n) => { const x = new Date(t.getFullYear(), t.getMonth() - n, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`; }, fy = (d) => (+d.slice(5, 7) >= 4 ? +d.slice(0, 4) : +d.slice(0, 4) - 1);
    const bk = (rows, est) => { const fys = {}; let b = [0, 0, 0]; for (const y of [...new Set(rows.map((r) => fy(r.d)))].sort()) { const L = rows.filter((r) => fy(r.d) === y), o = [...b]; for (const r of L) { const s = r.k === "dr" ? -1 : 1; b = [b[0] + s * r.emp, b[1] + s * r.er, b[2] + s * r.eps]; } fys[y] = { ob: o, close: b, rows: L }; } return { est, fys }; };
    const c = (from, to, e) => Array.from({ length: from - to + 1 }, (_, i) => ({ k: "cont", wm: ym(from - i), d: `${ym(from - i - 1)}-08`, emp: e * 100, er: 775000, eps: 125000 }));
    const rows = c(months, 2, emp).filter((r) => r.wm !== ym(4)), books = { [NEW]: bk(more.old ? [...rows, { k: "tin", d: rows[2].d, emp: 1000000, er: 1000000, eps: 0, from: OLD }] : more.claim ? [...rows, { k: "dr", d: `${ym(1)}-04`, emp: 3000000, er: 2000000, eps: 0, note: "Claim" }].sort((a, b) => (a.d < b.d ? -1 : 1)) : rows, "MADE UP COMPANY LTD") };
    if (more.old) books[OLD] = bk(c(months + 40, months + 1, 1000), "SAMPLE TECHNOLOGIES");
    for (const h of live("holdings")) if (h.type === "EPF") upsert("holdings", { ...h, deleted: true });
    upsert("holdings", { id: "ge", type: "EPF", name: "EPF", epf: { rate: 8.25, raise: 0, retireAge: 58, dob: "1990-06-10", expected: false, manual: more.claim ? [{ id: "w1", k: "wd", d: `${ym(1)}-01`, emp: 50000, er: 0, note: "For housing" }] : [], books }, updatedAt: Date.now() }); S.epfId = "ge"; S.ewVal = ""; S.ewMode = "amount"; return [ym(4), ym(3), ym(2)];
  }, [NEW, OLD, emp, months, more]);
  // the harness's upsert takes rupees for a holding's money, and the passbooks above are in paise: put them in as stored
  const put = (r) => p.evaluate((r) => FAKE.writeMany([r]), r);
  const M = await seed(9000, 40, { old: true }); await p.evaluate(() => { const h = FAKE.get("holdings", "ge"), walk = (o) => { for (const y of Object.values(o.fys)) { for (const k of ["ob", "close"]) y[k] = y[k].map((v) => v / 100); for (const r of y.rows) for (const k of ["emp", "er", "eps"]) r[k] /= 100; } }; const big = Object.values(Object.values(h.epf.books)[0].fys)[0].rows[0].emp; if (big > 5e6) { for (const b of Object.values(h.epf.books)) walk(b); FAKE.writeMany([{ c: "holdings", id: "ge", r: { ...h, updatedAt: Date.now() } }]); } });
  for (const [ym, e] of [[M[0], 9000], [M[1], 9000], [M[2], 9000]]) await put({ c: "settings", id: `pay:${ym}`, r: { id: `pay:${ym}`, gross: 14300000, epf: e * 100, pt: 20000, tds: 1111100, other: 0, bonus: 0, src: "pdf", updatedAt: Date.now() } });
  await p.evaluate(() => { S.insTab = "tax"; go("insights"); }); await settle(); let t = await text();
  ok(/EPF Interest is tax-free\. ₹[\d,]+ left before the limit/.test(t) && /Payslip and passbook 1 month doesn't match/.test(t), "Insights, Tax: a row for EPF, and one for payslips against it"); await shot("1-hub");
  await p.click(`${V} [data-taxgo="epftax"]`); await settle(); t = await text(); ok(/Taxable interest ₹0/.test(t) && /5 years reached/.test(t) && /2 member IDs/.test(t), "EPF and tax: nothing taxed, five years reached over two member IDs"); await shot("2-epf");
  await p.click(`${V} [data-go="epfsvc"]`); await settle(); t = await text(); ok(/Moved to the next account/.test(t) && /Sample Technologies/.test(t), "how the service is counted"); await shot("3-service");
  await p.click(`${V} [data-ep="joined"]`); await p.fill(`${L} #f_joined`, "2015-02-01"); await p.click(`${L} #sv`); await settle(); ok(/Date you joined/.test(await text()), "a date joined is kept");
  await p.evaluate(() => go("epfwd")); await settle(); ok(/Type how much/.test(await text()), "If I withdraw starts empty"); await p.fill(`${V} #ewIn`, "100000"); await settle(); t = await text();
  ok(/Tax ₹0 ?More than 5 years|Tax More than 5 years of service ₹0/.test(t) && /You get ₹1,00,000/.test(t) && /Less at 58/.test(t) && await p.evaluate(() => document.activeElement.id === "ewIn"), "₹1,00,000: no tax, what it costs later, and typing isn't interrupted"); await shot("4-withdraw");
  await p.fill(`${V} #ewIn`, "99999999"); await settle(); ok(/The most you can take now/.test(await text()), "more than allowed: it says the most"); await p.click(`${V} [data-ew="most"]`); await settle(); ok(!(await p.$(`${V} #ewIn`)) && /Left in EPF/.test(await text()), "The most I can");
  await p.evaluate(() => go("epfslip")); await settle(); t = await text(); ok(/Not in your passbook/.test(t) && /Not found ₹9,000/.test(t) && /No payslip added/.test(t), "one month's EPF is missing from the passbook"); await shot("5-slips");
  await p.click(`${V} [data-epslip] >> nth=0`); await settle(); ok(await p.isVisible(`${L} #f_pg`), "Add opens that month's payslip"); await p.click(`${L} #cx`); await settle();
  // over the limit, and not five years yet
  await seed(40000, 20, { claim: true }); await p.evaluate(() => { const h = FAKE.get("holdings", "ge"); if (Object.values(Object.values(h.epf.books)[0].fys)[0].rows[0].emp > 5e6) { for (const b of Object.values(h.epf.books)) for (const y of Object.values(b.fys)) { for (const k of ["ob", "close"]) y[k] = y[k].map((v) => v / 100); for (const r of y.rows) for (const k of ["emp", "er", "eps"]) r[k] /= 100; } FAKE.writeMany([{ c: "holdings", id: "ge", r: { ...h, updatedAt: Date.now() } }]); } });
  await p.evaluate(() => go("epftax")); await settle(); t = await text(); ok(/It's taxed every year after this too/.test(t) && /5 years on/.test(t), "over the limit: the interest that's taxed"); await shot("6-over");
  await p.evaluate(() => go("tax")); await settle(); ok(/EPF interest, taxable part/.test(await text()), "…and it's in this year's tax"); await p.evaluate(() => go("epfwd")); await settle(); await p.fill(`${V} #ewIn`, "100000"); await settle(); t = await text(); ok(/Wait until/.test(t) && /Employer's share and its interest/.test(t) && /On top of this year's income/.test(t), "before five years: what's taxed, and when it's free"); await shot("7-before5");
  await p.evaluate(() => { S.epfTab = "overview"; go("epf"); }); await settle(); ok(/Is this the same withdrawal\?/.test(await text()), "the EPF page asks about a withdrawal typed twice"); await shot("8-twin"); await p.click(`${V} [data-eptwin]`); await settle(); await shot("9-twin");
  await p.click(`${L} #epYes`); await settle(); t = await text(); ok(!/Is this the same withdrawal/.test(t) && /Claim: For housing/.test(t), "Same one: one withdrawal, with his note"); ok(await p.evaluate(() => FAKE.get("holdings", "ge").epf.manual[0].same === "yes"), "…remembered");
  await p.evaluate(() => { S.epfTab = "projection"; go("home"); go("epf"); }); await settle(); ok(/Taxed until/.test(await text()), "the EPF page's own line is worked out, not fixed"); await p.click(`${V} [data-go="epfwd"] >> nth=0`); await settle(); ok(/Withdraw \(₹\)|Type how much/.test(await text()), "…with a way to try an amount");
  ok(await p.evaluate(() => document.querySelector("#moneyView").scrollWidth <= innerWidth), "nothing is wider than the screen"); ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`); await ctx.close();
}
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
