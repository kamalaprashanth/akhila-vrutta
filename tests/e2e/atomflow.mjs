// Atoms inside a savings account and auto-link (approved 9 Dec 2026), used the way a person would on the made-up
// sample: add an atom with money from savings, move money, an entry tagged to an atom, each day's interest shared
// by what the atom held, Cash flow's emergency fund as the Emergency atom, and a stock buy added with + settling
// that month's planned buy on Invest day.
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

for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["laptop", { width: 1280, height: 860 }]]) {
  console.log(name);
  const ctx = await browser.newContext({ viewport: vp });
  await ctx.route(/fonts\.g/, (r) => r.abort());
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${base}/harness.html#/money/home`);
  const V = "#moneyView #view", settle = () => p.waitForTimeout(500);
  await p.waitForSelector(`${V} .advbtn`, { timeout: 15000 });
  const sv = "sv", tdy = await p.evaluate(() => today());
  await p.evaluate(() => { for (const a of live("accounts")) if (a.reserve) upsert("accounts", { ...a, reserve: false }); upsert("accounts", { id: "sv", name: "Saver", type: "bank", opening: 100000, reserve: true, rate: 6, credit: "daily" }); });
  await p.evaluate(() => { location.hash = "#/money/accounts"; }); await settle();
  await p.locator("#moneyView button").filter({ hasText: /^Banks/ }).first().click(); await settle();
  ok(await p.isVisible(`${V} [data-atadd="${sv}"]`), "the reserve's account has + Add atom");
  // add Emergency with ₹40,000 from savings
  await p.click(`${V} [data-atadd="${sv}"]`); await settle();
  await p.fill("#mvLayer #f_an", "Emergency"); await p.fill("#mvLayer #f_aa", "40000"); await p.click("#mvLayer #sv"); await settle();
  let a = await p.evaluate((id) => byId("accounts", id), sv);
  const em = a.atoms?.find((x) => x.name === "Emergency");
  ok(!!em && a.atomMoves?.some((m) => m.to === em.id && m.from === "" && m.amt === 4000000), `Emergency added with ₹40,000 from savings (${JSON.stringify(a.atomMoves)})`);
  // a second atom, and a move that's too big is refused
  await p.click(`${V} [data-atadd="${sv}"]`); await settle();
  await p.fill("#mvLayer #f_an", "Travel"); await p.fill("#mvLayer #f_ag", "60000"); await p.click("#mvLayer #sv"); await settle();
  await p.click(`${V} [data-atmove="${sv}"]`); await settle();
  await p.selectOption("#mvLayer #f_mf", em.id); await p.fill("#mvLayer #f_ma", "50000"); await p.click("#mvLayer #sv"); await settle();
  ok(await p.isVisible("#mvLayer #f_ma"), "moving more than an atom holds is refused");
  const trId = (await p.evaluate((id) => byId("accounts", id), sv)).atoms.find((x) => x.name === "Travel").id;
  await p.selectOption("#mvLayer #f_mt", trId); await p.fill("#mvLayer #f_ma", "5000"); await p.click("#mvLayer #sv"); await settle();
  a = await p.evaluate((id) => byId("accounts", id), sv);
  const tr = a.atoms.find((x) => x.name === "Travel");
  ok(tr.goal === 6000000 && a.atomMoves.some((m) => m.from === em.id && m.to === tr.id && m.amt === 500000), "Travel has a ₹60,000 goal and ₹5,000 moved in from Emergency");
  // Big bills is a place in Move money (approved mockup, 21 Dec 2026): Free → Big bills inside; Big bills → the main account as a transfer
  { const held0 = await p.evaluate(() => reserveHeldNow());
    await p.click(`${V} [data-atmove="${sv}"]`); await settle();
    await p.selectOption("#mvLayer #f_mf", ""); await p.selectOption("#mvLayer #f_mt", "bb"); await p.fill("#mvLayer #f_ma", "10000"); await p.dispatchEvent("#mvLayer #f_ma", "input"); await settle();
    const nt = await p.innerText("#mvLayer #mnote");
    ok(/this month's set-aside (goes from ₹[\d,]+ to ₹[\d,]+|stays at ₹[\d,]+)/.test(nt) && /Not added to Transactions/.test(nt), `…the note says how this month's set-aside changes (${nt})`);
    await p.click("#mvLayer #sv"); await settle();
    ok(await p.evaluate(() => reserveHeldNow()) - held0 === 1000000, "Free → Big bills: big bills hold ₹10,000 more, no transaction");
    const main = await p.evaluate(() => mainId());
    await p.click(`${V} [data-atmove="${sv}"]`); await settle();
    await p.selectOption("#mvLayer #f_mf", "bb"); await p.selectOption("#mvLayer #f_mt", `acc:${main}`); await p.fill("#mvLayer #f_ma", "4000"); await p.click("#mvLayer #sv"); await settle();
    const tx = await p.evaluate((m) => live("txns").find((t) => t.type === "transfer" && t.toAccountId === m && t.pot === "reserve"), main);
    ok(!!tx && (tx.amount === 4000 || tx.amount === 400000) && await p.evaluate(() => reserveHeldNow()) - held0 === 600000, "Big bills → the main account: a transfer marked from the reserve, big bills ₹4,000 less");
    // moves are listed in Transactions and can be undone (21 Dec 2026)
    { const mv = (await p.evaluate((id) => byId("accounts", id), sv)).atomMoves.find((m) => m.to === "bb");
      await p.evaluate(() => { location.hash = "#/money/activity"; }); await settle();
      const sel = `${V} [data-tx="mv:${sv}:${mv.id}"]`;
      ok(/Saver: Free → Big bills/.test(await p.innerText(sel).catch(() => "")) && /no money moved/.test(await p.innerText(sel).catch(() => "")), "a move inside Saver is listed in Transactions");
      await p.click(sel); await settle();
      // ₹4,000 of it has since gone to the main account: it can't be undone whole, and says so
      ok(!(await p.$("#mvLayer #un")) && /can't be undone whole/.test(await p.innerText("#mvLayer")), "…a move that's since been spent can't be undone whole, and says why");
      await p.click("#mvLayer #cx"); await settle();
      await p.evaluate(() => { location.hash = "#/money/accounts"; }); await settle();
      await p.locator("#moneyView button").filter({ hasText: /^Banks/ }).first().click(); await settle();
      const am = (await p.evaluate((id) => byId("accounts", id), sv)).atomMoves.find((m) => m.to === trId);
      ok(!(await p.isVisible(`${V} [data-mvundo="${sv}|${am.id}"]`)) && await p.isVisible(`${V} [data-mvfold="${sv}"] summary`), "…Saver's box: Recent moves folded at first");
      await p.click(`${V} [data-mvfold="${sv}"] summary`); await settle();
      ok(await p.isVisible(`${V} [data-mvundo="${sv}|${am.id}"]`), "…tapped open: recent moves with Undo");
      await p.click(`${V} [data-mvundo="${sv}|${am.id}"]`); await settle(); await p.click("#mvLayer #un"); await settle();
      ok(!(await p.evaluate((id) => byId("accounts", id), sv)).atomMoves.some((m) => m.id === am.id), "…Undo takes a move back");
      await p.evaluate((x) => { const a = byId("accounts", "sv"); upsert("accounts", { ...a, atomMoves: [...a.atomMoves, x] }); }, am); await settle(); }
    // a transfer already into the account counted as big-bills money, part of it
    const tid = await p.evaluate((m) => { const id = uid(); upsert("txns", { id, type: "transfer", accountId: m, toAccountId: "sv", amount: 5000, date: today() }); return id; }, main);
    await p.evaluate(() => { location.hash = "#/money/activity"; }); await settle();
    await p.click(`${V} [data-tx="${tid}"]`).catch(async () => { await p.click(`${V} [data-id="${tid}"]`); }); await settle();
    await p.click("#mvLayer #mkRes"); await settle();
    await p.fill("#mvLayer #f_bba", "3000"); await p.click("#mvLayer #bbGo"); await settle();
    const t2 = await p.evaluate((id) => byId("txns", id), tid);
    ok(JSON.stringify(t2.parts ?? []).includes('"pot":"reserve"') && await p.evaluate(() => reserveHeldNow()) - held0 === 900000, `Count it as big-bills money: ₹3,000 of a ₹5,000 transfer into Saver (${JSON.stringify(t2.parts)})`);
    await p.evaluate(() => { location.hash = "#/money/accounts"; }); await settle();
    await p.locator("#moneyView button").filter({ hasText: /^Banks/ }).first().click(); await settle(); }
  const blk = await p.$eval(`${V} [data-atacc="${sv}"]`, (e) => e.textContent.replace(/\s+/g, " "));
  ok(/Savings balance/.test(blk) && /Atoms/.test(blk) && /Emergency\s*₹35,000/.test(blk) && /Travel · goal ₹60,000\s*₹5,000/.test(blk), `Banks shows savings and atoms (${blk.slice(0, 160)})`);
  // an atom's sheet: rename
  await p.click(`${V} [data-atom="${tr.id}"]`); await settle();
  await p.fill("#mvLayer #f_an", "Trips"); await p.click("#mvLayer #sv"); await settle();
  ok((await p.evaluate((id) => byId("accounts", id), sv)).atoms.some((x) => x.name === "Trips"), "an atom can be renamed");
  // an entry from the account picks savings or an atom
  await p.evaluate(() => { location.hash = "#/money/activity"; }); await settle();
  await p.click(".fab"); await settle();
  ok(await p.isHidden("#mvLayer #w_atom"), "an entry from an account without atoms doesn't ask");
  await p.click("#mvLayer #ap_btn_f_accountId"); await p.click('#mvLayer .aprow:has-text("Saver")'); await settle();
  ok(await p.isVisible("#mvLayer #w_atom"), "an entry from Saver asks: savings or an atom");
  const opts = await p.$$eval("#mvLayer #f_atom option", (l) => l.map((o) => o.textContent));
  ok(opts.join("|") === "Savings|Emergency|Trips", `…Savings, Emergency, Trips (${opts.join("|")})`);
  await p.click("#mvLayer #cx"); await settle();
  // each day's interest, shared by what Emergency held
  // (the moves made "a few days ago", so the atoms held money on the days that earn)
  await p.evaluate(({ id, t }) => { const x = new Date(`${t}T12:00`), ago = (n) => { const y = new Date(x); y.setDate(y.getDate() - n); return y.toISOString().slice(0, 10); }, a = byId("accounts", id);
    upsert("accounts", { ...a, atomMoves: a.atomMoves.map((m) => ({ ...m, date: ago(4) })), intAuto: true, intFrom: ago(2) }); }, { id: sv, t: tdy });
  await p.evaluate(() => { location.hash = "#/money/home"; }); await p.waitForTimeout(1200);
  const ints = await p.evaluate((id) => live("txns").filter((t) => String(t.id).startsWith(`int-${id}-`)), sv);
  ok(ints.length >= 1 && ints.every((t) => t.split && Object.values(t.split).every((v) => v > 0)), `the daily interest lines are shared with the atoms (${JSON.stringify(ints.map((t) => t.split))})`);
  // Cash flow: the emergency fund is the Emergency atom
  await p.evaluate(() => { location.hash = "#/money/plan"; }); await settle();
  await p.locator(`${V} [data-pt="cashflow"]`).click(); await settle();
  const cf = await p.$eval(V, (e) => e.textContent.replace(/\s+/g, " "));
  ok(/Emergency fund\s*₹35,0\d\d/.test(cf), `Cash flow's emergency fund is the Emergency atom (${(cf.match(/Emergency fund[^›]{0,40}/) || [""])[0]})`);
  // auto-link: a stock buy added with + settles this month's planned buy of the same instrument
  await p.evaluate(() => { const ym = ymOf(today()), m = live("accounts").find((x) => x.main) ?? live("accounts").find((x) => x.type === "bank" && !x.reserve);
    upsert("recurring", { id: "stk", name: "Flow stock", type: "investment", amount: 1000, freq: "monthly", start: addM(ym, -1), day: 1, accountId: m.id, instrument: "FLOWSTK", invType: "Stock" });
    upsert("txns", { id: "buy1", type: "investment", date: today(), accountId: "sv", amount: 1234.5, instrument: "FLOWSTK", invType: "Stock", units: 3 }); });
  await p.evaluate(() => { location.hash = "#/money/home"; }); await p.waitForTimeout(900);
  const inv = await p.$eval(`${V} .ptcard.inv`, (e) => e.textContent).catch(() => "");
  ok(!/Flow stock/.test(inv), `Invest day no longer asks for the stock bought with + (${inv.replace(/\s+/g, " ").slice(0, 80)})`);
  // a hidden loan (21 Dec 2026): counted, named "Other loan", not opened, until the secret key is typed
  { const lid = await p.evaluate(() => { const id = uid(); upsert("loans", { id, name: "Secret family loan", kind: "family", lender: "Someone", hidden: true }); upsert("txns", { id: uid(), type: "loan", loanId: id, act: "borrow", amount: 25000, date: today(), note: "Secret family loan cash" }); return id; });
    await p.evaluate(() => { location.hash = "#/money/accounts"; }); await settle();
    await p.click(`${V} .accseg [data-acct="loans"]`).catch(() => {}); await settle();
    const v = await p.innerText(V);
    ok(/Other loan/.test(v) && !/Secret family loan|Someone/.test(v) && /₹25,000/.test(v), "a hidden loan shows as 'Other loan', its amount still counted");
    { const el = await p.$(`${V} [data-loan="${lid}"]`); if (el) { await el.click(); await settle(); }
      ok(!/Secret family loan/.test(await p.innerText("body")), "…and can't be opened"); }
    await p.evaluate(() => { location.hash = "#/money/activity"; }); await settle();
    ok(!/Secret family loan/.test(await p.innerText(V)), "…its name is out of Transactions too"); }
  ok(errors.length === 0, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  await ctx.close();
}
await browser.close(); server.close();
console.log(failed ? `✗ ${failed} failed` : "atomflow: all passed");
process.exit(failed ? 1 : 0);
