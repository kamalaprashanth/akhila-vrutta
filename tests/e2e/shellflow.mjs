// The shell, used the way a person would on a phone and a laptop (Thursday 26 Nov 2026), over the sample Money
// data and what the Household, Habits, Documents and Health flows made (test-results/seed): Today lists what's
// due from every section and ticks medicines and habits in place. Since the revamp shell (10 Dec 2026): the bottom bar
// is Home, Money, Habits, Documents, More everywhere; a section's own pages are tabs at the top; sections not in the
// bar open from More with a back arrow; no side menu or edge swipe on a phone; a fixed side list on a laptop.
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

for (const [name, vp, touch] of [["phone", { width: 390, height: 844 }, true], ["laptop", { width: 1280, height: 800 }, false]]) {
  console.log(name);
  const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, isMobile: touch });
  await ctx.route(/fonts\.g/, (r) => r.abort());
  const p = await ctx.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.clock.setFixedTime(new Date(2026, 10, 26, 10, 0));
  await p.goto(base + "#/today");
  await p.waitForSelector(".tdy .tdcard", { timeout: 20000 });
  const text = () => p.innerText("#main");
  const t = await text();
  ok(/Good morning/.test(t) && /Thursday, 26 November/.test(t), "Today greets with the date");
  ok(/Sample rent/.test(t) && /₹18,000/.test(t), "…lists a bill from Money with its amount");
  ok(await p.locator('.tdtick[data-tk="med"]').count() > 0, "…today's medicines from Health, with a tick");
  ok(await p.locator('.tdtick[data-tk="habit"]').count() > 0, "…and today's habits, with a tick");
  // tick a habit right here
  const hb = p.locator('.tdtick[data-tk="habit"][aria-pressed="false"]').first();
  const hid = await hb.getAttribute("data-id");
  await hb.click(); await p.waitForTimeout(300);
  ok(await p.getAttribute(`.tdtick[data-tk="habit"][data-id="${hid}"]`, "aria-pressed") === "true", "ticking a habit on Today marks it done");
  const md = p.locator('.tdtick[data-tk="med"]').first(), mid = await md.getAttribute("data-id"), mt = await md.getAttribute("data-time");
  const was = await md.getAttribute("aria-pressed");
  await md.click(); await p.waitForTimeout(300);
  ok(await p.getAttribute(`.tdtick[data-tk="med"][data-id="${mid}"][data-time="${mt}"]`, "aria-pressed") !== was, "…and ticking a medicine records the dose");
  ok(/\d/.test(await p.innerText("#drawer .dit.on i").catch(() => "")), "the side menu shows how many things today still needs");

  const bar = () => p.$$eval("#nav .tab", (l) => l.map((a) => a.textContent.trim()).join(","));
  const onTab = (sel) => p.getAttribute(sel, "aria-current").then((v) => v === "page").catch(() => false);
  const hash = () => p.evaluate(() => location.hash);
  if (touch) {
    ok(await bar() === "Home,Money,Habits,Documents,More" && await onTab('#nav [data-sub="main:today"]'), `the bottom bar is Home, Money, Habits, Documents, More, Home lit (${await bar()})`);
    ok(await p.isHidden("#drawer") && !(await p.$("#menuBtn")) && !(await p.$("#navMenu")), "…no side menu and no menu button on a phone");
    ok(!(await p.$(".tdsearch")) && await p.isVisible("#searchBtn"), "…Home has no Search box; Search is the header icon");
    ok(await p.isHidden("#subnav") && await p.isHidden("#backBtn"), "…Home has no top tabs and no back arrow");
    await p.evaluate(() => { const t = (x) => new Touch({ identifier: 1, target: document.body, clientX: x, clientY: 400 }); document.dispatchEvent(new TouchEvent("touchstart", { touches: [t(8)], changedTouches: [t(8)] })); document.dispatchEvent(new TouchEvent("touchmove", { touches: [t(120)], changedTouches: [t(120)] })); document.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [t(120)] })); });
    await p.waitForTimeout(300);
    ok(await p.isHidden("#drawer") && await hash() === "#/today", "swiping in from the left edge does nothing now");
    await p.click('#nav [data-sub="main:money"]'); await p.waitForTimeout(1200);
  } else {
    ok(await p.isHidden("#nav") && await p.isVisible("#drawer"), "on a laptop the side list is always there, no bottom bar");
    const items = await p.$$eval("#drawer .dit, #drawer .dgrp", (l) => l.map((a) => a.textContent.trim().replace(/\d+$/, "")).join(","));
    ok(/^Home,Money,Habits,Documents,More,Household,Calendar,(Health,)?Records,Profile and Family,Settings,Help/.test(items), `…Home, Money, Habits, Documents, then More's sections, Settings, Help (${items})`);
    await p.click('#drawer a.dit[href="#/money"]'); await p.waitForTimeout(1200);
  }
  ok(await p.innerText("#title") === "Money", "Money opens");
  const tabs = await p.$$eval("#subnav .stab", (l) => l.map((a) => a.textContent.trim()).join(","));
  ok(tabs === "Overview,Transactions,Plan,Accounts,Insights" && await p.isVisible("#subnav"), `Money's own pages are tabs at the top: Overview, Transactions, Plan, Accounts, Insights (${tabs})`);
  ok(!touch || await onTab('#nav [data-sub="main:money"]'), "…Money is lit in the bottom bar");
  const mvTop = await p.evaluate(() => document.querySelector("#moneyView")?.getBoundingClientRect().top ?? 0);
  const tabsBottom = await p.evaluate(() => document.querySelector("#subnav")?.getBoundingClientRect().bottom ?? 0);
  ok(Math.abs(mvTop - tabsBottom) <= 2, `…and the Money page starts right under the tabs (${Math.round(mvTop)} vs ${Math.round(tabsBottom)})`);
  await p.click('#subnav [data-sub="money:plan"]'); await p.waitForTimeout(800);
  ok(await hash() === "#/money/plan" && await onTab('#subnav [data-sub="money:plan"]'), "…Plan opens from them and shows as the open one");
  // approved mockups (10 Dec 2026): Plan leads with what's still to go; Accounts' hero leads with net worth
  await p.evaluate(() => { location.hash = "#/money/plan"; }); await p.waitForTimeout(800);
  ok(await p.evaluate(() => { const c = document.querySelector("#moneyView .planseg+.sumcard"); if (!c) return false; const tot = c.querySelector(".sr.tot").getBoundingClientRect().top; return [...c.querySelectorAll(".sr:not(.tot)")].every((e) => e.getBoundingClientRect().top > tot); }), "Plan's month card leads with what's still to go");
  await p.evaluate(() => { location.hash = "#/money/accounts"; }); await p.waitForTimeout(800);
  ok(await p.evaluate(() => { const h = document.querySelector("#moneyView .nwh"); return !!h && h.querySelector(".hrow").getBoundingClientRect().top < h.querySelector(".nwg").getBoundingClientRect().top; }), "Accounts' hero leads with net worth");
  // a loan's own page (23 Dec 2026): its name and a back arrow in the header, no tabs above it
  const loanOn = await p.evaluate(() => { const l = window.CTX?.store?.all("loans").find((x) => !x.deleted); if (!l) return ""; window.S.loanId = l.id; window.go("loan"); return l.name; });
  if (loanOn) {
    await p.waitForTimeout(700);
    ok(await p.innerText("#title") === loanOn && await p.isVisible("#backBtn") && await p.isHidden("#subnav"), "a loan's page has its name on top and a back arrow");
    // the round + goes away while scrolling down and comes back on the way up
    if (touch) {
      const plus = async (y) => { await p.evaluate((v) => { document.querySelector("#moneyView").scrollTop = v; }, y); await p.waitForTimeout(350); return p.evaluate(() => document.body.classList.contains("fabaway")); };
      ok(await plus(260) && !(await plus(160)), "…the + goes away while scrolling down, and is back on the way up");
      await plus(0);
    }
    await p.click("#backBtn"); await p.waitForTimeout(700);
    ok(await hash() === "#/money/accounts" && await p.isVisible('#subnav [data-sub="money:accounts"]'), "…the arrow goes to Accounts");
  } else console.log("  (no sample loan here)");
  await p.click('#subnav [data-sub="money:insights"]'); await p.waitForTimeout(800);
  ok(await hash() === "#/money/insights" && await onTab('#subnav [data-sub="money:insights"]'), "Insights is its own tab");
  ok(await p.evaluate(() => { const n = document.querySelector("#subnav"), t = n.querySelector(".stab.on").getBoundingClientRect(), r = n.getBoundingClientRect(); return t.left >= r.left - 1 && t.right <= r.right + 1; }), "…and the open tab is fully in view, even when the row is wider than the phone");
  ok(await p.isVisible('#moneyView .advbtn[data-go="advisor"]'), "…with Ask your advisor at its top");
  await p.click('#moneyView .advbtn[data-go="advisor"]'); await p.waitForTimeout(800);
  ok(await hash() === "#/money/advisor" && await onTab('#subnav [data-sub="money:insights"]'), "…the Advisor opens under Insights");
  await p.click('#subnav [data-sub="money:activity"]'); await p.waitForTimeout(800);
  ok(await hash() === "#/money/activity" && /Transactions/.test(await p.innerText('#subnav [data-sub="money:activity"]')), "Transactions opens from its tab");
  // Money settings is a Settings page now
  await p.evaluate(() => { location.hash = "#/settings"; }); await p.waitForTimeout(500);
  ok(await p.isVisible("#moneySet"), "Settings has a Money row");
  await p.click("#moneySet"); await p.waitForTimeout(1000);
  ok(await p.innerText("#title") === "Money settings" && await p.isHidden("#subnav"), "…it opens Money settings, without Money's tabs");
  ok(!touch || (await onTab('#nav [data-sub="main:more"]') && await p.isVisible("#backBtn")), "…More lit and a back arrow (phone)");
  ok(touch || (await p.getAttribute('#drawer a.dit[href="#/settings"]', "class"))?.includes("on"), "…Settings lit in the side list (laptop)");
  if (touch) { await p.click("#backBtn"); await p.waitForTimeout(500); ok(await hash() === "#/settings", "…the back arrow returns to Settings"); }
  // the bar comes back when Android never said the keyboard closed (10 Dec 2026 bug: no bottom bar on Home)
  if (touch) {
    await p.evaluate(() => { document.body.classList.add("kb"); location.hash = "#/today"; }); await p.waitForTimeout(900);
    ok(await p.isVisible("#nav"), "…the bottom bar is back after a missed keyboard-closed");
  }
  // Settings as grouped rows (approved mockup RvSettings, 10 Dec 2026)
  await p.evaluate(() => { location.hash = "#/settings"; }); await p.waitForTimeout(500);
  const sText = await p.innerText("#main");
  ok(/This phone|Your data/i.test(sText) && /Account/i.test(sText) && /About/.test(sText), "Settings: rows in groups");
  ok(await p.isHidden("#pvCard"), "…the privacy story is folded into one row");
  await p.click("#pvFold"); await p.waitForTimeout(200);
  ok(await p.isVisible("#pvCard"), "…and opens on a tap");
  await p.click('a.setrow[href="#/settings/about"]'); await p.waitForTimeout(600);
  ok(await p.innerText("#title") === "About" && await p.isVisible("#aboutCard"), "…a row opens its section (About)");
  if (touch) { await p.click("#backBtn"); await p.waitForTimeout(500); ok(await hash() === "#/settings", "…and the back arrow returns to Settings"); }
  await p.evaluate(() => { location.hash = "#/money/home"; }); await p.waitForTimeout(800);
  ok(await p.innerText("#title") === "Money" && await p.isVisible("#subnav"), "back in Money, its title and tabs return");
  if (touch) {
    await p.click('#nav [data-sub="main:habits"]'); await p.waitForTimeout(500);
    ok(await p.innerText("#title") === "Habits" && await onTab('#nav [data-sub="main:habits"]') && await p.isHidden("#subnav"), "Habits opens from the bar, lit, without top tabs");
    await p.click('#nav [data-sub="main:docs"]'); await p.waitForTimeout(500);
    ok(await p.innerText("#title") === "Documents" && await onTab('#nav [data-sub="main:docs"]'), "Documents opens from the bar");
    // Documents (approved mockups, 10 Dec 2026): line icons, a paper's owner as its own page with a back arrow
    ok(await p.locator("#main .dico svg").count() > 0 && !/[\u{1F3E0}\u{1F697}\u{1F9D1}]/u.test(await p.innerText("#main")), "Documents uses line icons, no emoji");
    const owner = await p.$("#main .row[data-owner]"); const oname = (await owner.innerText()).split("\n")[0].split(" · ")[0];
    await owner.click(); await p.waitForTimeout(600);
    ok((await p.innerText("#title")).startsWith(oname) && await p.isVisible("#backBtn"), `an owner's page has its name on top and a back arrow (${await p.innerText("#title")})`);
    await p.click("#backBtn"); await p.waitForTimeout(500);
    ok(await hash() === "#/docs" && await p.innerText("#title") === "Documents" && await p.isHidden("#backBtn"), "…the arrow returns to Documents");
    await p.click('#nav [data-sub="main:more"]'); await p.waitForTimeout(500);
    const rows = await p.$$eval("#main .morow .t", (l) => l.map((a) => a.textContent.trim()).join(","));
    ok(/^Household,Calendar,(Health,)?Records,Profile and Family,Settings,Help$/.test(rows), `More lists Household, Calendar, Records, Profile and Family, Settings, Help (${rows})`);
    ok(await p.isHidden("#backBtn"), "…More itself has no back arrow");
    await p.click('#main [data-more="household"]'); await p.waitForTimeout(500);
    ok(await p.innerText("#title") === "Household" && await onTab('#nav [data-sub="main:household"]') && await p.isVisible('#nav [data-sub="main:more"]'), "Household opens from More: its own tab lit next to More (12 Dec 2026)");
    ok(await p.isVisible("#backBtn"), "…and a back arrow in the header");
    const ht = await p.$$eval("#subnav .stab", (l) => l.map((a) => a.textContent.trim()).join(","));
    ok(/Appliances/.test(ht) && /Vehicles/.test(ht), `…its own pages are tabs at the top (${ht})`);
    await p.click("#backBtn"); await p.waitForTimeout(400);
    ok(await hash() === "#/more", "…the back arrow returns to More");
    ok((await p.$$("#nav .tab")).length === 5 && await onTab('#nav [data-sub="main:more"]'), "…and the bar is back to five, More lit");
    // Settings › Bottom bar (12 Dec 2026): your four tabs; a chosen section is lit in its own place, with no extra tab
    await p.evaluate(() => { location.hash = "#/settings"; }); await p.waitForTimeout(400);
    await p.click("#barRow"); await p.waitForTimeout(300);
    await p.selectOption("#mvLayer #bar3", "records"); await p.click("#mvLayer #barSv"); await p.waitForTimeout(400);
    await p.evaluate(() => { location.hash = "#/records"; }); await p.waitForTimeout(500);
    const labels = await p.$$eval("#nav .tab", (l) => l.map((a) => a.textContent.trim()).join(","));
    ok(labels === "Home,Money,Habits,Records,More" && await onTab('#nav [data-sub="main:records"]') && await p.isHidden("#backBtn"), `Bottom bar: Records in place of Documents, lit there, no back arrow (${labels})`);
    await p.evaluate(() => { location.hash = "#/docs"; }); await p.waitForTimeout(500);
    ok((await p.$$("#nav .tab")).length === 6 && await onTab('#nav [data-sub="main:docs"]'), "…Documents, no longer in the bar, gets its own tab next to More");
    await p.evaluate(() => { location.hash = "#/settings"; }); await p.waitForTimeout(400);
    await p.click("#barRow"); await p.waitForTimeout(300); await p.click("#mvLayer #barDef"); await p.waitForTimeout(400);
    ok(/Home, Money, Habits, Documents and More/.test(await p.innerText("#barRow")), "…Back to the usual restores it");
    for (const id of ["calendar", "settings", "help", "profile"]) {
      await p.evaluate((h) => { location.hash = "#/" + h; }, id); await p.waitForTimeout(300);
      ok((await p.$$("#nav .tab")).length === 6, `${id}: six tabs while in it`);
      ok(await onTab(`#nav [data-sub="main:${id}"]`) && await p.isVisible('#nav [data-sub="main:more"]') && await p.isVisible("#backBtn"), `${id} sits under More (its own tab lit next to More, back arrow)`);
    }
  }
  await p.evaluate(() => { location.hash = "#/household/veh"; }); await p.waitForTimeout(400);
  ok(await p.innerText("#title") === "Household" && !!(await p.$("#hhView #addVeh")), "Household opens on the tab in the address (Vehicles)");
  ok(await onTab('#subnav [data-sub="household:veh"]'), "…with Vehicles shown as the open tab");
  // The phone's edges (16 Dec 2026): the values Capacitor passes on Android move the header and bottom bar clear
  if (vp.width < 700) {
    await p.evaluate(() => { document.documentElement.style.setProperty("--safe-area-inset-top", "30px"); document.documentElement.style.setProperty("--safe-area-inset-bottom", "48px"); });
    const m = await p.evaluate(() => ({ top: document.querySelector(".top").getBoundingClientRect().height, pad: parseFloat(getComputedStyle(document.querySelector(".top")).paddingTop), nav: parseFloat(getComputedStyle(document.querySelector("#nav")).paddingBottom) }));
    ok(m.top >= 86 && m.pad >= 30 && m.nav >= 48, `Android's edges keep the header under the status bar and the bottom bar above the navigation bar (${JSON.stringify(m)})`);
    await p.evaluate(() => { document.documentElement.style.removeProperty("--safe-area-inset-top"); document.documentElement.style.removeProperty("--safe-area-inset-bottom"); });
  }
  ok(errors.length === 0, `no errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await ctx.close();
}
await browser.close(); server.close();
if (failed) { console.error(`shellflow: ${failed} failed`); process.exit(1); }
console.log("shellflow: all passed");
