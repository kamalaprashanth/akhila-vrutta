// Parking bill money in the reserve's account (approved 7 Dec 2026), used the way a person would on the made-up
// sample: the park card with its two parts, Park, the Slice / main-account switch on a card bill, the folded moves in
// Transactions, and a parked budget's month sheet (not this month → keep as savings).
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
  const day = await p.evaluate(() => +today().slice(8, 10));
  const due = Math.min(28, day + 3), withCard = day <= 25;
  await p.evaluate(({ due }) => {
    const ym = ymOf(today()), card = live("accounts").find((a) => a.type === "card");
    upsert("accounts", { id: "sv", name: "Saver", type: "bank", reserve: true, park: true, rate: 6, opening: 50000, openDate: "2026-01-01" });
    upsert("accounts", { ...card, stmtDay: 1, dueDay: due });
    upsert("txns", { id: "pkswipe", type: "expense", accountId: card.id, date: `${addM(ym, -1)}-20`, amount: 9000, note: "Groceries" });
    upsert("recurring", { id: "lr", name: "Loan Repayment", type: "expense", budget: true, park: true, amount: 20000, freq: "monthly", start: ym, day: 28, accountId: "sv" });
  }, { due });
  await settle();
  await p.waitForSelector(`${V} .pkcard`, { timeout: 8000 }).catch(() => {});
  const card = await p.$eval(`${V} .pkcard`, (e) => e.textContent).catch(() => "");
  ok(/Park in Saver/.test(card) && /For bills · goes out this month/.test(card) && /Loan Repayment/.test(card), "the park card shows its bills part");
  ok(!withCard || /Test Card/.test(card), "…with this month's card bill");
  // untick the loan: Park records only the rest, then the loan shows as "Park ₹X more"
  const before = await p.$eval(`${V} .pkcard .satot b`, (e) => e.textContent);
  await p.click(`${V} .pkcard [data-pksel^="r:lr"]`); await settle();
  const after = await p.$eval(`${V} .pkcard .satot b`, (e) => e.textContent);
  ok(before !== after && /One move/.test(after), `unticking a line changes what Park records (${before.trim()} → ${after.trim()})`);
  await p.click(`${V} .pkcard [data-samove]`); await settle();
  const parked = await p.evaluate(() => live("txns").find((t) => t.type === "transfer" && (t.parts || []).some((x) => x.park)));
  ok(!!parked && parked.toAccountId === "sv" && !(parked.parts.find((x) => x.park).keys || []).some((k) => k.startsWith("r:lr")), "Park records one move into the reserve's account, without the unticked loan");
  await p.waitForSelector(`${V} .pkcard`, { timeout: 5000 }).catch(() => {});
  const more = await p.$eval(`${V} .pkcard`, (e) => e.textContent).catch(() => "");
  ok(/Park ₹20,000 more in Saver/.test(more) && /Loan Repayment/.test(more), "the left-out loan shows as Park ₹20,000 more");
  await p.click(`${V} .pkcard [data-samove]`); await settle();
  ok(!(await p.$(`${V} .pkcard`)), "…and once parked, the card goes away for the month");
  // the main account can't spare it (17 Dec 2026): it says why and offers only Not this month, which puts it away
  if (day <= 27) {
    await p.evaluate(() => {
      const m = live("accounts").find((a) => a.name === "Test Bank");
      upsert("txns", { id: "drain", type: "expense", accountId: m.id, date: today(), amount: 10000000, note: "big spend" });
      upsert("recurring", { id: "rent2", name: "Rent Two", type: "expense", budget: true, park: true, amount: 30000, freq: "monthly", start: ymOf(today()), day: 28, accountId: m.id });
    });
    await settle();
    const c2 = await p.$eval(`${V} .pkcard`, (e) => e.textContent).catch(() => "");
    ok(/can't spare this/.test(c2) && /Nothing to move/.test(c2) && !(await p.$(`${V} .pkcard [data-samove]`)) && !!(await p.$(`${V} .pkcard [data-pkskip]`)), `when the main account can't spare it, the card says so and offers only Not this month (${c2.replace(/\s+/g, " ").slice(0, 140)})`);
    await p.click(`${V} .pkcard [data-pkskip]`); await settle();
    ok(!(await p.$(`${V} .pkcard`)), "…Not this month puts it away");
    await p.evaluate(() => {
      const a = live("accounts").find((x) => x.id === "sv"); upsert("accounts", { ...a, parkSkip: undefined });
      for (const [c, id] of [["txns", "drain"], ["recurring", "rent2"]]) { const r = live(c).find((x) => x.id === id); if (r) upsert(c, { ...r, deleted: true }); }
    });
    await settle();
  }
  if (withCard && day + 3 <= 28) {
    ok(!(await p.$(`${V} .pksw`)) && !/Pay from/.test(await p.$eval(`${V} .ptcard`, (e) => e.textContent).catch(() => "")), "a card bill on Pay by Tuesday has no Pay from switch (11 Dec 2026)");
  } else ok(true, "(no card bill this week today)");
  await p.evaluate(() => { location.hash = "#/money/activity"; }); await p.waitForTimeout(900);
  ok(!(await p.$(`${V} #pkFold`)) && (await p.$$(`${V} .pktag`)).length >= 2, "Transactions shows each parked move as its own row, tagged Parked (10 Dec 2026)");
  await p.evaluate(() => { location.hash = "#/money/insights"; }); await p.waitForTimeout(900);
  const mi = await p.$(`${V} [data-mi^="lr|"]`);
  ok(!!mi, "the parked budget is in the month's list");
  if (mi) {
    await mi.click(); await settle();
    ok(!!(await p.$("#mvLayer #f_pkDay")) && !!(await p.$("#mvLayer #f_pkFrom")), "its sheet: pay on (a date) and pay from");
    await p.check("#mvLayer #pk_skip"); await p.check('#mvLayer input[name="pkw"][value="keep"]');
    await p.click("#mvLayer #pkSv"); await settle();
    const r = await p.evaluate(() => ({ lr: byId("recurring", "lr"), sv: byId("accounts", "sv"), ym: ymOf(today()) }));
    ok(r.lr.ov && r.lr.ov[r.ym] === 0, "not this month: skipped for this month");
    ok(r.sv.parkKept && r.sv.parkKept[r.ym] > 0, "…and kept as savings");
  }
  // parked money the main account needs back reads "Bring back", not "short" (8 Dec 2026)
  await p.evaluate(() => { const m = live("accounts").find((a) => a.main) ?? live("accounts").find((a) => a.type === "bank" && a.id !== "sv");
    upsert("recurring", { ...byId("recurring", "lr"), ov: {}, accountId: m.id });
    upsert("accounts", { ...byId("accounts", "sv"), parkKept: {} });
    upsert("accounts", { id: "x2", name: "Other Bank", type: "bank", opening: 100000, openDate: "2026-01-01" });
    upsert("txns", { id: "pkx", type: "transfer", date: today(), accountId: "x2", toAccountId: "sv", amount: 30000, parts: [{ park: "bills", amt: 30000 }] });
    upsert("txns", { id: "pkspend", type: "expense", date: today(), accountId: m.id, amount: 150000, note: "Big spend" }); });
  await p.evaluate(() => { location.hash = "#/money/home"; }); await p.waitForTimeout(900);
  // the Loan Repayment budget is on the 28th: from then to the month's end there's nothing left to bring back
  const late = await p.evaluate(() => +today().slice(8) >= 28);
  if (late) console.log("  · parked money coming back: not checked after the 28th (the bill is past)");
  else {
  // within a week of its move-by date it's on the Pay by Tuesday card instead of the alert (late in a month, always);
  // both say Bring back from the parked money's account (16 Dec 2026: the card used to pick another bank)
  const bb = await p.$eval(`${V} .rdyal`, (e) => `${e.className} ${e.textContent}`).catch(() => "");
  const sun = await p.evaluate(() => document.documentElement.classList.contains("sun")); if (sun && !bb) { await p.evaluate(() => { location.hash = "#/money/tue"; go("tue"); }); await p.waitForTimeout(300); }   // the new look: a page of its own
  const pt = bb ? "" : await p.$$eval(`${V} .ptrow`, (rs) => rs.map((r) => r.textContent).find((t) => /Bring back from/.test(t)) ?? "").catch(() => "");
  ok(bb ? /\bbb\b/.test(bb) && /Bring back/.test(bb) && /Parked for Loan Repayment/.test(bb) && !/short by/.test(bb) : /Bring back from Saver/.test(pt) && /parked for Loan Repayment/i.test(pt),
    `parked money coming back says Bring back (${(bb || pt).replace(/\s+/g, " ").slice(0, 120)})`);
  }
  ok(errors.length === 0, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(failed ? `✗ ${failed} failed` : "parkflow: all passed");
process.exit(failed ? 1 : 0);
