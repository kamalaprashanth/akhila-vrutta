// Transactions, drawn by Akhila Vrutta, used the way a person would: chips, search, months, opening and
// saving an entry (in the planner's form), selecting and tagging, filters, clean-up, other tabs, links
// from other pages, and the sheet faults that were fixed. Runs on the made-up sample, phone and laptop.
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
  await p.goto(`${base}/harness.html#/money/activity`);
  const f = p;   // the planner's names (S, go, upsert, byId…) are test hooks on the app's page; there is no frame
  const V = "#moneyView #view";
  await p.waitForSelector(`${V} .sumcard`, { timeout: 15000 });
  // The sample's entries are dated November 2026: show that month whatever today is.
  await f.waitForFunction(() => typeof S === "object" && !!S.data);
  await f.evaluate(() => { S.month = "2026-11"; go("activity"); });
  await p.waitForSelector(`${V} .dayhd`, { timeout: 15000 });
  // (from 1 Dec the month just ended also has its carried balance: not one of the sample's entries)
  const rows = () => p.$$eval(`${V} .row[data-tx] .t`, (es) => es.map((e) => e.textContent).filter((t) => !/money in − out this month|Last month balance|Carried to next month/.test(t ?? "")));
  const frameShown = async () => !!(await p.$("#moneyFrame"));   // never: the planner frame is gone
  const settle = () => p.waitForTimeout(450);

  ok(!(await frameShown()), "the page is drawn by the app; the planner frame is hidden");
  ok((await rows()).length === 5, "this month's 5 entries are listed");

  ok(!(await p.$(`${V} [data-ftype]`)), "the type chips moved into Filters (approved mockup, 10 Dec 2026)");
  await p.click(`${V} #txFilters`); await settle();
  await p.selectOption("#mvLayer #f_ftype", "expense"); await p.click("#mvLayer #sv"); await settle();
  ok((await rows()).every((t) => /expense/.test(t)) && (await rows()).length === 3, "Filters › Type Expense: only the 3 expenses");
  ok(await f.evaluate(() => S.f.type === "expense") && /1/.test(await p.innerText(`${V} #txFilters`)), "…the filter button shows 1 on, and the planner's filter follows");
  await p.click(`${V} [data-fclear="type"]`); await settle();
  ok(await f.evaluate(() => S.f.type === "all"), "…its chip clears it");

  await p.fill(`${V} #txq`, "18000"); await p.waitForTimeout(600);
  ok((await rows()).length === 1, "search by amount finds one entry");
  ok(await p.$eval(`${V} #txq`, (e) => e === document.activeElement && e.value === "18000"), "the search box keeps focus and text");
  await p.click(`${V} [data-fclear="q"]`); await settle();
  ok((await rows()).length === 5, "removing the search chip brings them all back");

  await p.click(`${V} [data-m="-1"]`); await settle();
  ok((await p.textContent(`${V} .monthbar`)).includes("Oct"), "previous month");
  await p.click(`${V} [data-m="1"]`); await settle();

  // Open an entry: the form is Akhila Vrutta's, over the whole screen, nothing covering its buttons.
  const L = "#mvLayer #modal";
  const sheetUp = () => p.$eval(L, (e) => !!e.querySelector(".sheet"));
  await p.click(`${V} .row[data-tx]:has-text("sample expense 18000")`); await settle();
  ok(await sheetUp() && (await p.textContent(`${L} h3`)) === "Edit transaction", "tapping an entry opens the form");
  ok(!(await frameShown()), "…drawn by the app (the planner's frame stays hidden)");
  ok(await p.$eval(`${L} .scrim`, (e) => { const r = e.getBoundingClientRect(); return r.top === 0 && Math.round(r.bottom) === innerHeight; }), "the sheet's backdrop covers the whole screen");
  ok(await p.$eval(`${L} .sheet`, (e) => innerWidth >= 700 || Math.round(e.getBoundingClientRect().bottom) === innerHeight), "on a phone the sheet reaches the bottom");
  ok(await p.$eval(".fab", (e) => getComputedStyle(e).display === "none"), "the + button is hidden while a sheet is open");
  {
    const b = await (await p.$(`${L} #dl`)).boundingBox();
    const hit = await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [b.x + b.width / 2, b.y + b.height / 2]);
    ok(hit === "dl", "the Delete button isn't covered by anything");
  }
  ok(await p.$eval(`${L} #cp_lbl`, (e) => e.textContent === "Rent & maintenance"), "the category picker shows the entry's category");
  const before = await p.evaluate(() => window.FAKE.writes.length);
  await p.fill(`${L} #f_amount`, "");
  await p.type(`${L} #f_amount`, "1850025");
  ok(await p.$eval(`${L} #f_amount`, (e) => e.value === "18,50,025"), "₹ amounts group Indian-style as you type");
  ok(await p.$eval(`${L} .inrh`, (e) => e.textContent === "₹ 18.5 lakh"), "…with lakh shown underneath");
  await p.fill(`${L} #f_amount`, "18,500.25");
  await p.click(`${L} #sv`); await p.waitForTimeout(900);
  ok(!(await sheetUp()) && !(await frameShown()), "saving closes the form");
  ok(await p.$eval(`${V}`, (e) => e.textContent.includes("18,500.25")), "the list shows the new amount straight away");
  const w = await p.evaluate((n) => window.FAKE.writes.slice(n).filter((x) => x.c === "txns" && x.r.type !== "carry").map((x) => x.r.amount), before);
  ok(w.length === 1 && w[0] === 1850025, `saved once, in paise (${JSON.stringify(w)})`);
  // the entry is in an earlier month: its carry-over pair follows the new month-end (9 Dec 2026)
  const cw = await p.evaluate((n) => window.FAKE.writes.slice(n).filter((x) => x.c === "txns" && x.r.type === "carry").map((x) => x.r.carry), before);
  // (a pair for every month-end since then: one in December, two in January)
  ok(cw.length % 2 === 0 && cw.every((x) => x === cw[0]), `…and its month's carry-over pair, if any, moves together (${JSON.stringify(cw)})`);
  ok(await f.evaluate(() => S.data.txns.some((t) => t.amount === 18500.25)), "…and the planner's pages have it too (in rupees)");

  // Add a new expense with the pickers, a tag and a note.
  await p.click(".fab"); await settle();
  ok((await p.textContent(`${L} h3`)) === "Add transaction", "+ opens the add form");
  await p.fill(`${L} #f_amount`, "250");
  await p.click(`${L} #cp_btn`); await p.fill(`${L} #cp_q`, "groc"); await p.press(`${L} #cp_q`, "Enter");
  ok(await p.$eval(`${L} #cp_lbl`, (e) => e.textContent === "Groceries"), "category search picks Groceries");
  await p.click(`${L} #ap_btn_f_accountId`);
  await p.click(`${L} .aprow:has-text("Test Card")`);
  ok(await p.$eval(`${L} #f_accountId`, (e) => e.selectedOptions[0].textContent.startsWith("Test Card")), "account picker picks the card");
  await p.fill(`${L} #f_note`, "sample exp");
  ok(await p.$eval(`${L} #noteSugg`, (e) => !e.hidden && e.textContent.includes("sample expense")), "the note suggests earlier notes");
  await p.fill(`${L} #f_note`, "veg market");
  await p.fill(`${L} #tagNew`, "Weekly"); await p.click(`${L} #tagAdd`);
  await p.click(`${L} #sv`); await p.waitForTimeout(900);
  await f.evaluate(() => { S.month = ymOf(today()); go("activity"); }); await settle();   // it's dated today
  ok(await p.$eval(V, (e) => e.textContent.includes("veg market") && e.textContent.includes("Weekly")), "the new expense is listed with its tag");
  const added = await p.evaluate(() => window.FAKE.writes.filter((x) => x.c === "txns" && x.r.note === "veg market").map((x) => x.r));
  ok(added.length === 1 && added[0].amount === 25000 && added[0].tags?.[0] === "Weekly" && !!added[0].categoryId, "saved once: ₹250 as 25000 paise, with category and tag");

  // Split it into two categories.
  await p.click(`${V} .row[data-tx]:has-text("veg market")`); await settle();
  if (await p.$eval(`${L} #txMoreBox`, (e) => e.hidden)) { await p.click(`${L} #txMoreBtn`); await settle(); }   // Split is behind More (form v2)
  await p.click(`${L} #spl`); await settle();
  ok((await p.textContent(`${L} h3`)) === "Split ₹250", "Split opens with the full amount");
  await p.fill(`${L} #f_sa0`, "150");
  await p.selectOption(`${L} #f_sc1`, { label: "Rent & maintenance" });
  await p.fill(`${L} #f_sa1`, "100");
  ok((await p.textContent(`${L} #splitLeft`)) === "✓ Adds up", "the parts add up");
  await p.click(`${L} #sv`); await p.waitForTimeout(900);
  ok((await p.$$eval(`${V} .row[data-tx] .s`, (es) => es.filter((e) => e.textContent.includes("split")).length)) === 2, "two split entries are listed");

  // Delete with a confirm step.
  await p.click(`${V} .row[data-tx]:has-text("veg market") >> nth=1`); await settle();
  await p.click(`${L} #dl`); await settle();
  ok((await p.textContent(`${L} h3`)) === "Are you sure?", "Delete asks first");
  await p.click(`${L} #cy`); await p.waitForTimeout(900);
  ok((await p.$$eval(`${V} .row[data-tx] .t`, (es) => es.filter((e) => e.textContent === "veg market").length)) === 1, "one part is deleted");
  ok(await p.evaluate(() => window.FAKE.writes.some((x) => x.c === "txns" && x.r.deleted === true)), "…kept as deleted so other devices learn of it");

  // Select two and tag them (back in the sample's month).
  await f.evaluate(() => { S.month = "2026-11"; go("activity"); }); await settle();
  ok(await p.isHidden(`${V} #txSel`) && await p.isHidden(`${V} #txClean`), "Select and Clean up wait behind ⋯ next to Filters");
  // money in and out on one line; the rest under More, remembered (11 Dec 2026)
  ok(await p.evaluate(() => { const c = document.querySelector("#moneyView .sumcard.txio"); return !!c && /In/.test(c.textContent) && /Out/.test(c.textContent) && !document.querySelector("#moneyView .catcard, #moneyView .cols.tx .sumcard .sr"); }), "Transactions shows money in and out on one line, the rest folded under More");
  await p.click(`${V} #txMoreSum`); await settle();
  ok(await p.evaluate(() => localStorage.getItem("av.tx.more") === "1"), "…More opens it, and it stays open next time");
  ok(await p.evaluate(() => { const t = [...document.querySelectorAll("#moneyView .cols.tx .sumcard .sr:not(.cnt)")].map((e) => Math.round(e.getBoundingClientRect().top)); return t.length >= 2 && new Set(t).size === 1; }), "the month's totals sit side by side");
  await p.click(`${V} #txMoreSum`); await settle();
  await p.click(`${V} .txdots>summary`); await p.click(`${V} #txSel`); await settle();   // Select is behind ⋯ (approved 10 Dec 2026)
  await p.click(`${V} .row[data-tx]:has-text("sample expense 499")`);
  await p.click(`${V} .row[data-tx]:has-text("sample income 85000")`); await settle();
  ok((await p.textContent(`${V} .bulkbar b`)) === "2 selected", "selecting picks rows instead of opening them");
  ok(!(await sheetUp()), "…without opening the form");
  const bar = await p.$eval(`${V} .bulkbar`, (e) => { const r = e.getBoundingClientRect(); return { bottom: r.bottom, top: r.top }; });
  ok(Math.round(vp.height - bar.bottom) === (vp.width < 900 ? (await p.evaluate(() => document.documentElement.classList.contains("sun")) ? 108 : 146) : 24), `the selection bar sits where it did, above the app's tabs (${Math.round(vp.height - bar.bottom)}px up)`);
  await p.click(`${V} [data-bulk="tag"]`); await settle();
  ok(await sheetUp(), "Add tag opens its sheet");
  await p.fill(`${L} #f_tag`, "Trip");
  await p.click(`${L} #sv`); await p.waitForTimeout(900);
  ok(!(await sheetUp()), "the sheet closes");
  ok((await p.$$eval(`${V} .tagmini`, (es) => es.filter((e) => e.textContent === "Trip").length)) === 2, "both entries show the new tag");
  ok(await p.$eval("#mvLayer", (e) => !!e.querySelector(".toast") && e.textContent.includes("Tagged 2")), "a message confirms it");
  await p.click(`${V} [data-bulk="done"]`); await settle();
  ok(!(await p.$(`${V} .bulkbar`)), "Done leaves selection mode");

  // Filters, and saving them as a view.
  await p.click(`${V} #txFilters`); await settle();
  ok((await p.textContent(`${L} h3`)) === "Filter transactions", "Filters opens");
  await p.selectOption(`${L} #f_period`, "all");
  ok(await p.$eval(`${L} #w_range`, (e) => e.hidden), "custom dates only show for a custom range");
  await p.fill(`${L} #f_vname`, "Everything");
  await p.click(`${L} #vsave`); await p.waitForTimeout(800);
  ok(await p.$eval(V, (e) => e.textContent.includes("All time ✕") && e.textContent.includes("★ Everything")), "the filter applies and the saved view shows as a chip");
  await p.click(`${V} [data-fclear="all"]`); await settle();
  await p.click(`${V} [data-view]`); await settle();
  ok(await p.$eval(V, (e) => e.textContent.includes("All time ✕")), "tapping the saved view brings its filter back");
  await p.click(`${V} [data-fclear="all"]`); await settle();

  ok(await p.$eval(`${V} .txdots`, (e) => !e.open), "the ⋯ menu doesn't stay open when the page is drawn again");
  await p.click(`${V} .txdots>summary`); await p.click(`${V} #txClean`); await settle();   // Clean up is behind ⋯
  ok((await p.textContent(`${L} h3`)) === "Clean up", "Clean up opens");
  await p.click(`${L} #cx`); await settle();
  ok(!(await sheetUp()), "…and closes");

  // Another tab and back (every money page is drawn by the app now).
  await p.evaluate(() => { location.hash = "#/money/more"; }); await p.waitForTimeout(700);
  ok(!(await frameShown()) && /Setup checklist/i.test(await p.textContent("#moneyView #view")), "Money settings is the app's page too");
  // A sheet over a page: above the tabs, the + button hidden while it's open, back to the page after.
  await f.evaluate(() => txFilterSheet()); await settle();
  ok(await p.$eval("#mvLayer #modal .sheet", (e) => !!e) && await p.evaluate(() => document.body.classList.contains("msheet")), "a sheet opens over the page (the + button hidden)");
  await f.evaluate(() => closeModal()); await settle();
  ok(!(await p.evaluate(() => document.body.classList.contains("msheet"))) && /Setup checklist/i.test(await p.textContent("#moneyView #view")), "…and closes back to the page");

  // A link from another page into Transactions, with its filter.
  await f.evaluate(() => { S.f = { type: "expense", cat: "", acc: "", tag: "", period: "custom", from: "2026-11-02", to: "2026-11-03", q: "" }; go("activity"); }); await p.waitForTimeout(700);
  ok(!(await frameShown()) && (await rows()).length === 2, "a link from another page opens Transactions with its filter");
  await f.evaluate(() => { S.f = null; }); await p.evaluate(() => { location.hash = "#/money/home"; }); await p.waitForTimeout(500);
  await p.evaluate(() => { location.hash = "#/money/activity"; }); await p.waitForTimeout(700);
  const nowIsNov = await f.evaluate(() => ymOf(today()) === "2026-11");   // the one added is dated today
  ok((await rows()).length === (nowIsNov ? 6 : 5), "back to the default view (November: the sample's 5, and the one added above when it is November)");

  // Keyboard: Enter on a row opens it.
  await p.focus(`${V} .row[data-tx]`); await p.keyboard.press("Enter"); await settle();
  ok(await p.$eval("#mvLayer #modal", (e) => !!e.querySelector(".sheet")), "Enter on a row opens it");
  await p.keyboard.press("Escape"); await settle();
  ok(!(await p.$eval("#mvLayer #modal", (e) => !!e.querySelector(".sheet"))), "Escape closes it");
  await p.focus(`${V} .row[data-tx]`); await p.keyboard.press("Enter"); await settle();
  await p.press("#mvLayer #modal #cx", "Enter"); await settle();

  // Make it a normal transfer (approved, 16 Dec 2026): a parked transfer keeps its accounts, date and amount; the
  // parked label comes off; the account stops parking only when ticked
  {
    // in the month the list shows (the sample's)
    const ym = await f.evaluate(() => S.data.txns.find((t) => /sample expense 18000/.test(t.note || "")).date.slice(0, 7));
    await f.evaluate((ym) => {
      const [a, b] = S.data.accounts.filter((x) => x.type !== "card" && !x.deleted);
      upsert("accounts", { ...b, park: true, updatedAt: Date.now() });
      upsert("txns", { id: "pk1", type: "transfer", date: `${ym}-08`, amount: 1200.50, accountId: a.id, toAccountId: b.id, note: "Parked for Dec's bills", parts: [{ park: "bills", amt: 1200.50, keys: ["x"] }], updatedAt: Date.now() });
    }, ym);
    await p.evaluate(() => { location.hash = "#/money/home"; }); await p.waitForTimeout(300);
    await p.evaluate(() => { location.hash = "#/money/activity"; }); await settle();
    await p.click(`${V} .row[data-tx="pk1"]`); await settle();
    ok(!!(await p.$(`${L} #mkNormal`)), "a parked transfer offers Make it a normal transfer");
    await p.click(`${L} #mkNormal`); await settle();
    ok(/Make it a normal transfer\?/.test(await p.textContent(`${L} h3`)) && !!(await p.$(`${L} #f_unpark`)) && !(await p.$eval(`${L} #f_unpark`, (e) => e.checked)), "…it asks first, with Also stop parking unticked");
    await p.click(`${L} #mnGo`); await settle();
    const t = await f.evaluate(() => S.data.txns.find((x) => x.id === "pk1"));
    const b = await f.evaluate(() => S.data.accounts.find((x) => x.id === S.data.txns.find((t) => t.id === "pk1").toAccountId));
    ok(t && !t.parts && t.note === "" && t.amount === 1200.50 && t.type === "transfer" && b.park === true, `…the label comes off; date, accounts and amount stay; the account still parks (${JSON.stringify({ parts: t?.parts, note: t?.note, amount: t?.amount, park: b?.park })})`);
    await p.click(`${V} .row[data-tx="pk1"]`); await settle();
    ok(!(await p.$(`${L} #mkNormal`)), "…and a normal transfer doesn't offer it");
    await p.click(`${L} #cx`); await settle();
  }

  // Swipe between Money's tabs (approved, 16 Dec 2026): left goes to the next tab, right back; a short drag settles
  {
    const swipe = (dx) => p.evaluate(async (dx) => {
      const b = document.querySelector("#moneyView"), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 200;
      const t = (cx) => new Touch({ identifier: 1, target: b, clientX: cx, clientY: y });
      b.dispatchEvent(new TouchEvent("touchstart", { touches: [t(x)], bubbles: true, cancelable: true }));
      for (let i = 1; i <= 8; i++) { b.dispatchEvent(new TouchEvent("touchmove", { touches: [t(x + (dx * i) / 8)], bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 16)); }
      b.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [t(x + dx)], bubbles: true, cancelable: true }));
    }, dx);
    // …through the pages inside Plan, Accounts and Insights, then on to the next tab (approved, 24 Dec 2026)
    const at = () => p.evaluate(() => `${location.hash.split("/")[2]}${["plan", "accounts", "insights"].includes(location.hash.split("/")[2]) ? `:${Object.values(document.querySelector('#view .seg [aria-pressed="true"]').dataset)[0]}` : ""}`);
    const WAY = ["home", "activity", "plan:month", "plan:regular", "plan:cashflow", "plan:goals", "accounts:overview", "accounts:banks", "accounts:invest", "accounts:loans", "accounts:props", "insights:month", "insights:trends", "insights:year", "insights:tax", "insights:home"];
    await p.evaluate(() => { location.hash = "#/money/home"; }); await settle();
    const there = [await at()]; for (let i = 1; i < WAY.length; i++) { await swipe(-260); await p.waitForTimeout(550); there.push(await at()); }
    ok(there.join() === WAY.join(), `swiping left goes through every page inside Plan, Accounts and Insights (${there.join(" ")})`);
    await swipe(-260); await p.waitForTimeout(500); ok(await at() === "insights:home", "…and the last one only gives a little");
    const back = [await at()]; for (let i = 1; i < WAY.length; i++) { await swipe(260); await p.waitForTimeout(550); back.push(await at()); }
    ok(back.reverse().join() === WAY.join(), `…and right comes back the same way (${back.join(" ")})`);
    await p.evaluate(() => { location.hash = "#/money/activity"; }); await settle();
    await swipe(-40); await p.waitForTimeout(500);
    ok(/#\/money\/activity$/.test(await p.evaluate(() => location.hash)) && await p.evaluate(() => !document.querySelector("#view").style.transform), "…a short drag settles back");
    await p.evaluate(() => { location.hash = "#/money/home"; }); await settle();
    await swipe(260); await p.waitForTimeout(500);
    ok(/#\/money\/home$/.test(await p.evaluate(() => location.hash)), "…and Overview, the first tab, only gives a little");
    ok(await p.evaluate(() => localStorage.getItem("av.mtab")) === "home", "…Money remembers the last tab");
  }

  // The phone's edges (16 Dec 2026): the values Capacitor passes on Android move the header, tab bar and sheets clear
  {
    await p.evaluate(() => { document.documentElement.style.setProperty("--safe-area-inset-top", "30px"); document.documentElement.style.setProperty("--safe-area-inset-bottom", "48px"); });
    await p.click(`${V} .row[data-tx]`); await settle();
    const m = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector("#mvLayer .sheet")).paddingBottom));
    ok(m >= 72, `Android's bottom edge keeps a sheet's buttons clear of the navigation bar (${m}px)`);
    // the button row itself (16 Dec 2026: Money's older rule won and it sat on the navigation bar)
    const br = await p.evaluate(() => { const b = [...document.querySelectorAll("#mvLayer .sheet .btns")].pop(), r = b.getBoundingClientRect(), last = [...b.querySelectorAll("button")].pop().getBoundingClientRect(); return { pad: parseFloat(getComputedStyle(b).paddingBottom), btnBottom: Math.round(last.bottom), right: Math.round(last.right), w: innerWidth, h: innerHeight }; });
    if (vp.width < 700) ok(br.pad >= 60 && br.btnBottom <= br.h - 48 && br.right <= br.w, `…the Save / Delete row sits above it and fits the width (${JSON.stringify(br)})`);
    // pull a sheet down to close it (approved, 16 Dec 2026)
    await p.evaluate(async () => {
      const s = document.querySelector("#mvLayer .sheet"), r = s.getBoundingClientRect(), x = r.left + 100, y = r.top + 30;
      const t = (cy) => new Touch({ identifier: 2, target: s, clientX: x, clientY: cy });
      s.dispatchEvent(new TouchEvent("touchstart", { touches: [t(y)], bubbles: true, cancelable: true }));
      for (let i = 1; i <= 8; i++) { s.dispatchEvent(new TouchEvent("touchmove", { touches: [t(y + 20 * i)], bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 16)); }
      s.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [t(y + 160)], bubbles: true, cancelable: true }));
    });
    await p.waitForTimeout(500);
    ok(!(await p.$(`${L} .sheet`)), "pulling a sheet down closes it");
    await p.evaluate(() => { document.documentElement.style.removeProperty("--safe-area-inset-top"); document.documentElement.style.removeProperty("--safe-area-inset-bottom"); });
  }

  ok(errors.length === 0, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(failed ? `✗ ${failed} failed` : "txflow: all passed");
process.exit(failed ? 1 : 0);
