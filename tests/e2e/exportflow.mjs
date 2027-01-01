// What had no test at all (Phase 5, approved 23 Dec 2026): Download my data (JSON and Excel, full and check-up), the
// bills' calendar file, a Kite tradebook, a builder's demand, closing, reopening and deleting a loan, and a pasted minus.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const seed = {};
for (const f of await readdir("test-results/seed").catch(() => [])) for (const [c, l] of Object.entries(JSON.parse(await readFile(join("test-results/seed", f), "utf8")))) if (!["txns", "accounts", "categories", "recurring", "goals", "loans", "holdings", "settings", "payers", "snaps", "trades", "views", "propItems"].includes(c)) (seed[c] ??= []).push(...l);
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


const { XL } = await import(`data:text/javascript;base64,${(await build({ entryPoints: ["app/modules/money/ui/xlsxw.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].contents.toString("base64")}`).catch(async () => { const t = (await build({ entryPoints: ["app/modules/money/ui/xlsxw.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text; return import(`data:text/javascript,${encodeURIComponent(t)}`); });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
await ctx.route(/fonts\.g/, (r) => r.abort());
const p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message));
const settle = (ms = 500) => p.waitForTimeout(ms), V = "#moneyView #view", L = "#mvLayer #modal";
await p.goto(`${base}#/money/home`); await p.waitForSelector(`${V} > *`, { timeout: 20000 }); await settle(800);
await p.evaluate(() => { const a = FAKE.all("accounts").find((x) => x.type === "bank"), now = new Date(), day = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  FAKE.writeMany([{ c: "txns", id: "ex1", r: { id: "ex1", type: "expense", amount: 12345, date: day(-1), accountId: a.id, note: `=1+1 & <b>"Ravi"</b> ₹` } },
    { c: "loans", id: "lf", r: { id: "lf", name: "From family", kind: "family", lender: "Uncle Test" } },
    { c: "holdings", id: "hx", r: { id: "hx", name: "TESTCO", instrument: "TESTCO", type: "Stock", platform: "Kite", units: 5, invested: 50000 } },
    { c: "props", id: "px", r: { id: "px", name: "Test flat", kind: "flat", status: "booked", since: "2026-01-05", plan: [{ id: "r1", name: "5th slab", amt: 1000000, gst: 50000, when: "", who: "split", status: "expected" }] } }]); });
await settle();

console.log("Download my data");
const down = async (btn, kind) => {
  await p.evaluate(() => { location.hash = "#/settings/data"; }); await p.waitForSelector(btn); await settle(300); await p.click(btn);
  await p.check(`${L} input[value="${kind}"]`); const [d] = await Promise.all([p.waitForEvent("download"), p.click(`${L} #xGo`)]); return { name: d.suggestedFilename(), bytes: await readFile(await d.path()) };
};
{ const { name, bytes } = await down("#dlMine", "readable"), j = JSON.parse(bytes), t = j.data.txns.find((x) => x.id === "ex1");
  const all = await p.evaluate(() => FAKE.all("txns").filter((x) => !x.deleted).length);
  ok(/^Akhila_Vrutta_Money_\d{4}-\d\d-\d\d_\d{4}\.json$/.test(name) && j.data.txns.filter((x) => !x.deleted).length === all && t.amount === 123.45, `the full copy has every entry, in rupees (${all} entries)`);
  const c = await down("#dlMine", "checkup"), k = JSON.parse(c.bytes);
  ok(/check-up/.test(c.name) && k.checkup === true && !/Ravi|Test flat|Uncle Test/.test(c.bytes.toString()) && k.data.txns.find((x) => x.amount === 123.45), "the check-up copy keeps amounts and leaves out names, lenders and notes (a share's public name stays)"); }
{ const { name, bytes } = await down("#dlMineX", "readable");
  // read back with the app's own .xlsx reader, through the page
  const rows = await p.evaluate(async (b64) => { const buf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); return window.XLSXROWS(new Blob([buf])); }, bytes.toString("base64"));
  const r = rows.find((x) => x?.some?.((c) => String(c).includes("Ravi")));
  ok(/\.xlsx$/.test(name) && rows[0][0] === "Date" && !!r && r.includes(123.45) && r.includes(`=1+1 & <b>"Ravi"</b> ₹`), `Excel opens with the entries; text that looks like a formula stays text (${rows.length - 1} rows)`); }

console.log("Bills as a calendar file");
await p.evaluate(() => { location.hash = "#/money/more/reminders"; }); await p.waitForSelector(`${V} #icsAll`); 
{ const [d] = await Promise.all([p.waitForEvent("download"), p.click(`${V} #icsAll`)]), t = (await readFile(await d.path())).toString();
  const n = (t.match(/BEGIN:VEVENT/g) ?? []).length;
  ok(/\.ics$/.test(d.suggestedFilename()) && t.startsWith("BEGIN:VCALENDAR\r\n") && t.trim().endsWith("END:VCALENDAR") && n >= 1 && n === (t.match(/END:VEVENT/g) ?? []).length && (t.match(/^DTSTART;VALUE=DATE:\d{8}\r$/gm) ?? []).length === n, `each bill is a whole-day event (${n})`); }

console.log("Kite tradebook");
await p.evaluate(() => { window.upsert("holdings", { id: "tbs", type: "Stock", name: "TESTCO", openUnits: 3, openInvested: 300, price: 110 }); window.S.accTab = "invest"; location.hash = "#/money/accounts"; }); await settle(700);
if (!(await p.$(`${V} #trFile`))) { await p.click(`${V} .accseg [data-acct="invest"], ${V} .accseg [data-acct="inv"]`); await settle(); }
const cols = ["Symbol", "ISIN", "Trade Date", "Exchange", "Trade Type", "Quantity", "Price", "Trade ID", "Order ID", "Order Execution Time"].map((h) => ({ h, w: 12, t: /Quantity|Price/.test(h) ? "n" : "s" }));
const book = (rows) => ({ name: "tb.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(XL.book([{ name: "Equity", cols, rows }])) });
const R1 = ["TESTCO", "INE000A01010", "2026-05-04", "NSE", "buy", 5, 100.5, "t1", "o1", "2026-05-04T10:00:00"], R2 = ["TESTCO", "INE000A01010", "2026-06-04", "NSE", "sell", 2, 110, "t2", "o2", "2026-06-04T10:00:00"], BAD = ["TESTCO", "", "", "NSE", "hold", 0, 1, "t3", "o3", ""];
const bal = () => p.evaluate(() => JSON.stringify(FAKE.all("txns").map((t) => t.id).sort()));
const b0 = await bal();
await p.setInputFiles(`${V} #trFile`, book([R1, R2, BAD])); await settle(900);
ok(await p.evaluate(() => { const t = FAKE.all("trades"); return t.length === 2 && t.some((x) => x.side === "buy" && x.qty === 5 && x.price === 100.5) && t.some((x) => x.side === "sell" && x.qty === 2); }), "a tradebook's buys and sells are kept; a broken line is left out");
await p.setInputFiles(`${V} #trFile`, book([R1, R2])); await settle(900);
ok(await p.evaluate(() => FAKE.all("trades").length === 2) && await bal() === b0, "…once each, and no transaction or balance changes");
await p.setInputFiles(`${V} #trFile`, { name: "x.xlsx", mimeType: "x", buffer: Buffer.from("not a file") }); await settle(700);
ok(/couldn't|not|isn't/i.test(await p.evaluate(() => [...document.querySelectorAll(".toast,#toast")].map((x) => x.textContent).join(" "))) && errors.length === 0, "a wrong file says so");

console.log("Property: a builder's demand");
await p.evaluate(() => { window.S.propId = "px"; window.S.propTab = "expected"; window.go("prop"); }); await settle(700);
await p.click(`${V} [data-pplan="r1"]`); await settle(); await p.click(`${L} #dm`); await settle();
ok(/^10,500/.test(await p.inputValue(`${L} #f_dA`)), "the demand starts from the instalment plus GST (₹10,500)");
await p.fill(`${L} #f_dD`, "2027-03-15"); await p.fill(`${L} #f_dB`, "8000"); await p.click(`${L} #sv`); await settle(700);
{ const x = await p.evaluate(() => FAKE.get("props", "px").plan[0]);
  ok(x.when === "2027-03-15" && x.status === "confirmed" && x.amt === 1000000 && x.gst === 50000, `…saved: due 15 Mar, confirmed (${JSON.stringify(x)})`); }

console.log("A loan: close, reopen, delete");
const loan = await p.evaluate(() => { const l = FAKE.all("loans").find((x) => !x.deleted && x.id !== "lf"); FAKE.writeMany([{ c: "txns", id: "lp1", r: { id: "lp1", type: "loan", act: "prepay", loanId: l.id, amount: 100000, date: "2026-11-15", mode: "tenure" } }]); return l; });
const open = async () => { await p.evaluate((id) => { window.S.loanId = id; window.go("loan"); }, loan.id); await settle(700); }, now = () => p.evaluate((id) => FAKE.get("loans", id), loan.id);
await open(); await p.click(`${V} [data-la="close"]`); await settle(); await p.click(`${L} .btn.pri`); await settle(700);
ok(!!(await now()).closedOn, "Mark as closed closes it");
await open(); await p.click(`${V} [data-la="reopen"]`); await settle(); await p.click(`${L} #cn`); await settle(300); ok(!!(await now()).closedOn, "…Reopen asks first");
await p.click(`${V} [data-la="reopen"]`); await settle(); await p.click(`${L} #cy`); await settle(700); ok(!(await now()).closedOn, "…and brings it back");
await open(); await p.click(`${V} [data-la="edit"]`); await settle(); await p.click(`${L} #dl`); await settle(); await p.click(`${L} #cn`); await settle(300); ok(!(await now()).deleted, "Delete asks first");
await p.click(`${V} [data-la="edit"]`); await settle(); await p.click(`${L} #dl`); await settle(); await p.click(`${L} #cy`); await settle(700);
ok((await now()).deleted === true && await p.evaluate((id) => FAKE.all("txns").filter((t) => t.loanId === id && !t.deleted).length === 0 && !FAKE.get("txns", "ex1").deleted, loan.id), "…then the loan and its own entries go, nothing else");

console.log("Typing");
await p.evaluate(() => window.go("home")); await settle(); await p.click("#moneyAdd"); await settle();
await p.fill(`${L} #f_amount`, "−₹1,500.50"); ok(await p.inputValue(`${L} #f_amount`) === "-1,500.50", "a pasted minus stays a minus");
await p.keyboard.press("Escape"); await p.evaluate(() => document.querySelectorAll("#mvLayer .scrim").forEach((x) => x.click())); await settle(300);
console.log("On the phone: the readable copy goes to Downloads, with the time in its name (1 Jan 2027)");
await p.evaluate(() => { window.PH = { parts: [], saved: [], shared: [], old: false }; window.Capacitor = { isNativePlatform: () => true, Plugins: { AkhilaNative: {
  filePiece: async (o) => { if (o.first) PH.parts = []; PH.parts.push(o.data); return {}; }, saveFile: async (o) => { if (PH.old) throw new Error("needs Android 10"); PH.saved.push({ ...o, text: PH.parts.map((x) => new TextDecoder().decode(Uint8Array.from(atob(x), (c) => c.charCodeAt(0)))).join("") }); return { folder: "Download/Akhila Vrutta" }; }, shareFile: async (o) => { PH.shared.push(o.name); return {}; } } } }; });
const make = async () => { await p.evaluate(() => { location.hash = "#/money/home"; }); await settle(300); await p.evaluate(() => { location.hash = "#/settings/data"; }); await p.waitForSelector("#dlMine"); await settle(300); await p.click("#dlMine"); await p.check(`${L} input[value="readable"]`); await p.click(`${L} #xGo`); await settle(900); };
await make();
{ const r = await p.evaluate(() => ({ n: PH.saved.length, name: PH.saved[0]?.name, data: PH.saved[0] && JSON.parse(PH.saved[0].text).data.txns.some((t) => t.id === "ex1"), shared: PH.shared.length, rows: document.querySelectorAll("#mvLayer .xrow").length }));
  ok(r.n === 1 && /^Akhila_Vrutta_Money_\d{4}-\d\d-\d\d_\d{4}\.json$/.test(r.name) && r.data && r.shared === 0, `saved whole to Downloads (${r.name})`);
  await p.click(`${L} .xrow [data-a="share"]`); await settle(300); ok(r.rows === 1 && await p.evaluate(() => PH.shared.length === 1), "and it can still be shared from there"); }
await p.evaluate(() => { PH.old = true; document.querySelectorAll("#mvLayer .scrim").forEach((x) => x.click()); }); await make(); ok(await p.evaluate(() => PH.saved.length === 1 && PH.shared.length === 2), "where the phone can't save there, the share sheet opens instead");
ok(errors.length === 0, `no errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
await browser.close(); server.close();
console.log(failed ? `✗ ${failed} failed` : "exportflow: all passed"); process.exit(failed ? 1 : 0);
