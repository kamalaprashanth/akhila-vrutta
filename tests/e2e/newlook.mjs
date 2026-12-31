// The new design (Today, Money, Wealth, Life; approved 31 Dec 2026): off until it's picked in Settings › Look, the same amounts in both
// designs, the four places and their tabs, the + menu with the page's own add button, Today's taps, and nothing wider than the screen
// from 320 px and at large phone text. Made-up data.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022", define: { __HEALTH__: "false" } })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>');
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2" };
// the phone's larger text, as in layout.mjs: every font size is multiplied
let textScale = 1;
const enlarge = (t) => { const x = (n) => (n * textScale).toFixed(2); return textScale === 1 ? t : t
  .replace(/(font-size:\s*)([\d.]+)px/g, (_, a, n) => `${a}${x(n)}px`)
  .replace(/(font:[^;}"'`]*?\s|font:)([\d.]+)px(\/([\d.]+)px)?/g, (_, a, n, l, h) => `${a}${x(n)}px${l ? `/${x(h)}px` : ""}`)
  .replace(/font:[^;}"'`]*?(?:calc|min|max|clamp)\([^;}"'`]*/g, (m) => m.replace(/([\d.]+)(px|vw|cqw)\b/g, (_m, n, u) => x(n) + u))
  .replace(/font-size:\s*((?:calc|min|max|clamp)\([^;}]*\))(?=\s*[;}])/g, (_, v) => `font-size:${v.replace(/([\d.]+)(px|vw|cqw)\b/g, (_m, n, u) => x(n) + u)}`); };
const server = createServer(async (q, r) => {
  const u = decodeURIComponent((q.url ?? "/").split("?")[0]), type = { "content-type": T[extname(u)] ?? "application/octet-stream" };
  if (u === "/export.json") return r.end(await readFile("tests/fixtures/sample-export.json"));
  if (u === "/seed.json") return r.end("{}");
  if (u === "/harness.js") return r.writeHead(200, type).end(enlarge(harness));
  if (u === "/shell.html") return r.writeHead(200, type).end(shell);
  const f = join("dist", normalize(u).replace(/^(\.\.[/\\])+/, ""));
  try { r.writeHead(200, type).end(u.endsWith(".css") ? enlarge(await readFile(f, "utf8")) : await readFile(f)); } catch { r.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const url = `http://127.0.0.1:${server.address().port}/shell.html`, browser = await chromium.launch();
let failed = 0; const ok = (c, what) => { if (c) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what}`); } };
const errors = [];
async function open(w, h, look) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900, reducedMotion: "reduce", timezoneId: "Asia/Kolkata", locale: "en-IN" }), p = await ctx.newPage();
  await p.clock.setFixedTime(new Date("2026-12-17T10:00:00+05:30")); p.on("pageerror", (e) => errors.push(e.message));
  if (look) await p.addInitScript((l) => { if (!localStorage.getItem("av.look")) localStorage.setItem("av.look", l); }, JSON.stringify(look));
  await p.goto(`${url}#/today`); await p.waitForSelector(".s-home,.s-home2", { timeout: 20000 });
  await p.evaluate(() => FAKE.writeMany([{ c: "hhItems", id: "td1", r: { id: "td1", list: "todo", text: "Call the plumber", added: "2026-12-16", due: "2026-12-18" } }, { c: "hhJobs", id: "j1", r: { id: "j1", name: "Water filter service", home: "", due: "2026-12-20", every: 6 } },
    ...["Morning walk", "Read 20 minutes", "Drink water"].map((n, i) => ({ c: "habits", id: `hb${i}`, r: { id: `hb${i}`, name: n, kind: "check", start: "2026-12-01" } }))]));
  await p.waitForTimeout(500); return p;
}
const go = async (p, h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(450); };
const cls = (p) => p.evaluate(() => document.documentElement.classList.contains("orb"));

// 1. off until picked, on this device only
let p = await open(393, 852);
ok(!(await cls(p)) && !!(await p.$(".s-home")), "a device that hasn't picked it keeps the present design");
const old = await p.evaluate(() => ({ bank: document.querySelector(".s-big").textContent, end: /₹[\d,.]+/.exec(document.querySelector(".s-end").textContent)[0] }));
await go(p, "#/life"); ok(/^#\/more/.test(await p.evaluate(() => location.hash)), "in the present design Life's address opens All");
await go(p, "#/settings/look"); await p.click('[data-design="new"]'); await p.waitForTimeout(500);
ok(await cls(p), "Settings › Look turns it on");
ok(await p.evaluate(() => document.querySelector('[data-design="new"]').getAttribute("aria-pressed") === "true" && !document.querySelector("#lookSky")), "it's marked as picked; Sky and Colour are for the other design");
await p.click('[data-place="money"][data-pc="violet"]'); await p.waitForTimeout(200);
ok(await p.evaluate(() => JSON.parse(localStorage.getItem("av.look")).places.money === "violet" && getComputedStyle(document.documentElement).getPropertyValue("--p-money").includes("#CBB8FF")), "a place takes the colour picked for it");
await p.click("#lkReset"); await p.waitForTimeout(200);
ok(await p.evaluate(() => JSON.parse(localStorage.getItem("av.look")).places.money === "teal"), "Reset puts the usual colours back");
await p.reload(); await p.waitForSelector("#oAdd"); ok(await cls(p), "it's still on after opening the app again");
await p.evaluate(() => 0); await p.context().close();

// 2. Today: the same amounts, and its taps
p = await open(393, 852, { design: "new" });
const num = (s) => Number(s.replace(/[^\d.]/g, ""));
const now = await p.evaluate(() => ({ bank: document.querySelector(".o-disc .o-fig").textContent, end: document.querySelector(".o-disc .o-fig2").textContent, amts: [...document.querySelectorAll(".o-pg .o-amt,.o-disc .o-fig,.o-disc .o-fig2")].map((e) => e.textContent) }));
ok(num(now.bank) === num(old.bank) && num(now.end) === num(old.end), `the same bank and month-end amounts in both designs (${now.bank}, ${now.end})`);
ok(now.amts.length > 2 && now.amts.every((a) => /\.\d\d$/.test(a)), "every amount shows its paise");
ok(await p.evaluate(() => { const h = [...document.querySelectorAll(".o-sec h2")].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((e) => e.textContent); const o = ["Habits left today", "To do", "Home jobs due", "What's next"].map((x) => h.indexOf(x)); return o.every((x, i) => x >= 0 && (!i || x > o[i - 1])); }), "the sections come in the approved order");
ok(await p.evaluate(() => [...document.querySelectorAll(".o-name")].filter((e) => e.textContent === "Call the plumber").length === 1), "a to-do is shown once");
await p.click('[data-tk="habit"][data-id="hb0"]'); await p.waitForTimeout(400);
ok(await p.evaluate(() => document.querySelector('[data-id="hb0"]')?.getAttribute("aria-pressed") === "true" && /1 of 3 done/.test(document.querySelector("#tdHabits").textContent)), "a ticked habit stays, ticked, and counts");
await p.click('[data-id="hb0"]'); await p.waitForTimeout(400); ok(await p.evaluate(() => /0 of 3 done/.test(document.querySelector("#tdHabits").textContent)), "and can be unticked");
await p.click('[data-todo="td1"]'); await p.waitForTimeout(400); ok(await p.evaluate(() => !document.querySelector('[data-todo="td1"]')), "a to-do ticked is done");
if (await p.$("[data-ptpay]")) { await p.click("[data-ptpay]"); await p.waitForTimeout(500); ok(await p.evaluate(() => !!document.querySelector(".scrim .sheet, #modal > *")), "Paid opens the form that records it"); await p.keyboard.press("Escape"); await p.waitForTimeout(300); }

ok(await p.evaluate(() => [...document.querySelectorAll(".o-pg button")].every((b) => !/^(Paid|Moved|Received|Set aside)$/.test(b.textContent.trim())) && [...document.querySelectorAll(".o-tick:not(.on)")].every((b) => !b.querySelector("svg"))), "nothing still to do looks done: buttons say Mark paid, circles are empty");

// 3. the four places, their tabs, the page's own + in the menu
const spot = () => p.evaluate(() => ({ place: document.querySelector(".nav .tab.on")?.textContent.trim(), tab: document.querySelector(".subnav .o-chip.on")?.textContent.trim(), title: document.querySelector(".top h1").textContent.trim() }));
for (const [h, place, tab] of [["#/money/home", "Money", "Overview"], ["#/money/activity", "Money", "Entries"], ["#/money/plan", "Money", "Bills and plan"], ["#/money/banks", "Money", "Banks and cards"], ["#/money/insights", "Money", "Insights"], ["#/money/wealth", "Wealth", "Overview"], ["#/money/invest", "Wealth", "Investments"], ["#/money/loans", "Wealth", "Loans"], ["#/money/props", "Wealth", "Property"], ["#/money/taxes", "Wealth", "Tax"], ["#/life", "Life", "Life home"], ["#/habits", "Life", "Habits"], ["#/records", "Life", "Records"], ["#/docs", "Life", "Documents"], ["#/household", "Life", "Household"], ["#/calendar", "Life", "Calendar"]]) {
  await go(p, h); const s = await spot(); ok(s.place?.endsWith(place) && s.tab === tab, `${h}: ${place} › ${tab}${s.place?.endsWith(place) && s.tab === tab ? "" : ` (was ${JSON.stringify(s)})`}`);
}
await go(p, "#/household/veh"); await p.click("#oAdd"); await p.waitForTimeout(300);
ok((await p.textContent("#addHere")) === "Add vehicle", "a page's own add button leads the + menu");
await p.click("#addHere"); await p.waitForTimeout(400); ok(await p.evaluate(() => !document.querySelector("#addHere") && !!document.querySelector(".sheet input")), "and opens its form"); await p.keyboard.press("Escape"); await p.waitForTimeout(200);
await p.evaluate(() => document.querySelectorAll(".scrim").forEach((x) => x.remove()));
// Money: the ring, the bars and Insights say the same; Entries lists, filters and selects
await go(p, "#/money/home");
const mo = await p.evaluate(() => ({ left: document.querySelector(".o-disc .o-fig").textContent, io: [...document.querySelectorAll(".o-legend .o-key")].map((e) => e.textContent), all: Math.round(Number(/₹([\d,.]+\.\d\d)/.exec(document.querySelector(".o-bars .o-mut").textContent)[1].replace(/,/g, "")) * 100), bars: [...document.querySelectorAll(".o-bar .o-amt")].map((e) => e.textContent) }));
const cents = (s) => Math.round(num(s) * 100);
ok(cents(mo.io[0]) - cents(mo.io[1]) === cents(mo.left), `in less out is what's left (${mo.left})`); ok(cents(mo.left) === cents(now.end), "Money's ring and Today show the same month end"); ok(mo.bars.reduce((a, x) => a + cents(x), 0) === mo.all, "the bars add up to what goes out");
await go(p, "#/money/activity"); ok(await p.evaluate((l) => document.querySelector(".o-total .o-fig").textContent === l, mo.left), "Entries shows the same month");
await go(p, "#/money/insights"); ok(await p.evaluate((l) => document.querySelector(".o-total").textContent.includes(l), mo.left), "and Insights says how the bank ends the month beside its own total");
await go(p, "#/money/activity"); await p.evaluate(() => { const a = FAKE.all("accounts").find((x) => x.type === "bank"), c = FAKE.all("categories").find((x) => x.kind !== "income"); FAKE.writeMany([["n1", 12345, "Vegetables", "2026-12-16"], ["n2", 5000, "Bus", "2026-12-16"], ["n3", 70000, "Shoes", "2026-12-12"]].map(([id, amount, note, date]) => ({ c: "txns", id, r: { id, type: "expense", amount, note, date, accountId: a.id, categoryId: c.id } }))); }); await go(p, "#/money/home"); await go(p, "#/money/activity");
ok(await p.evaluate(() => { const h = [...document.querySelectorAll(".o-day")].map((e) => e.textContent); const i = h.indexOf("Wednesday, 16 December− ₹173.45"), j = h.indexOf("Saturday, 12 December− ₹700.00"); return i >= 0 && j > i || JSON.stringify(h.slice(0, 5)); }) === true, "each day has its total, the newest first");
await p.click('[data-ftype="income"]'); await p.waitForTimeout(300); ok(await p.evaluate(() => !document.querySelector('[data-tx="n1"]') && document.querySelector('[data-ftype="income"]').getAttribute("aria-pressed") === "true"), "Income shows income only"); await p.click('[data-ftype="all"]'); await p.waitForTimeout(300);
await p.fill("#txq", "shoes"); await p.waitForTimeout(500); ok(await p.evaluate(() => document.querySelectorAll("[data-tx]").length === 1 && document.activeElement.id === "txq"), "search finds an entry and keeps the cursor"); await p.fill("#txq", ""); await p.waitForTimeout(500);
await p.click("#txSel"); await p.waitForTimeout(200); await p.click('[data-tx="n1"]'); await p.waitForTimeout(200); ok(await p.evaluate(() => document.querySelector('[data-tx="n1"]').getAttribute("aria-pressed") === "true" && /1 selected/.test(document.querySelector(".bulkbar").textContent)), "entries can be selected"); await p.click('[data-bulk="done"]'); await p.waitForTimeout(200);
await p.click('[data-tx="n1"]'); await p.waitForTimeout(400); ok(await p.evaluate(() => !!document.querySelector("#mvLayer .sheet, .sheet")), "an entry opens its form"); await p.evaluate(() => closeModal()); await p.waitForTimeout(200);
// Bills and plan, Pay by Tuesday
await go(p, "#/money/plan"); ok(await p.evaluate(() => { const [, a, b] = /(\d+) of (\d+) done/.exec(document.querySelector(".o-total .o-fig").textContent); return +a <= +b && document.querySelectorAll(".o-seg i").length === +b && document.querySelectorAll(".o-seg i.on").length === +a; }), "Bills and plan counts what's done, one mark each");
ok(await p.evaluate(() => [...document.querySelectorAll("[data-pt]")].map((e) => e.dataset.pt).join() === "regular,cashflow,goals"), "and leads to Regular items, Cash flow and Goals"); await p.click('[data-pt="regular"]'); await p.waitForTimeout(300); ok((await p.textContent(".top h1")).trim() === "Regular items", "Regular items opens"); await p.click("#backBtn"); await p.waitForTimeout(400);
await go(p, "#/money/tue"); ok(await p.evaluate(() => { const c = (s) => Math.round(Number(s.replace(/[^\d.]/g, "")) * 100), rows = [...document.querySelectorAll("[data-ptpay]")].map((b) => c(b.closest(".o-row").querySelector(".o-amt").textContent)); return rows.length > 0 && rows.reduce((a, x) => a + x, 0) === c(document.querySelector(".o-total .o-fig").textContent); }), "Pay by Tuesday's bills add up to its total");
await p.click("[data-ptpay]"); await p.waitForTimeout(400); ok(!!(await p.$(".sheet")), "its Paid opens the form too"); await p.evaluate(() => closeModal()); await p.waitForTimeout(200);
ok(!(await p.evaluate(() => [...document.querySelectorAll(".o-pg button")].some((b) => /^Pay$/.test(b.textContent.trim())))), "no button says Pay: the app never sends money");
await go(p, "#/money/banks"); ok(await p.evaluate(() => { const c = (s) => Math.round(Number(s.replace(/[^\d.]/g, "")) * 100) * (/^−/.test(s) ? -1 : 1); return [...document.querySelectorAll(".o-pg [data-acc] .o-amt")].reduce((a, e) => a + c(e.textContent), 0) === c(document.querySelector(".o-total .o-fig").textContent); }), "Banks and cards: the accounts add up to the total");
await p.click(".o-pg [data-acc]"); await p.waitForTimeout(400); ok(!!(await p.$(".sheet")), "an account opens"); await p.evaluate(() => closeModal()); await p.waitForTimeout(200);
// Insights: its pages open from the month, each with its own name and arrow; a tap on a line shows that month; a category opens its entries
const title = () => p.evaluate(() => document.querySelector(".top h1").textContent.trim());
await go(p, "#/money/insights"); ok(await p.evaluate(() => { const c = (s) => Math.round(Number(s.replace(/[^\d.]/g, "")) * 100); return [...document.querySelectorAll(".o-bar .o-amt")].reduce((a, e) => a + c(e.textContent), 0) === c(document.querySelector(".o-total .o-fig").textContent); }), "the month's categories add up to what goes out");
for (const [t, name] of [["trends", "Trends"], ["year", "By year"], ["home", "By home"]]) { await p.click(`[data-ins="${t}"]`); await p.waitForTimeout(350); ok((await title()) === name, `${name} opens with its own name`);
  if (t === "trends") { const was = await p.evaluate(() => document.querySelector(".o-line [data-l]").textContent), b = await p.evaluate(() => { const s = document.querySelector(".o-line svg"); s.scrollIntoView({ block: "center" }); const r = s.getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; }); await p.mouse.click(b.x, b.y); const got = await p.evaluate(() => document.querySelector(".o-line [data-l]").textContent); ok(got !== was && /January 2026$/.test(got), `a tap on the line shows that month (${got})`); await p.focus(".o-line svg"); await p.keyboard.press("ArrowRight"); ok(/February 2026$/.test(await p.evaluate(() => document.querySelector(".o-line [data-l]").textContent)), "the arrow keys move along it"); }
  if (t === "year") { await p.click('[data-ytab="table"]'); await p.waitForTimeout(300); ok((await title()) === "Month by month" && !!(await p.$("table")), "the year's table opens"); await p.click("#backBtn"); await p.waitForTimeout(400); ok((await title()) === "By year", "and its arrow goes back to the year"); }
  await p.click("#backBtn"); await p.waitForTimeout(400); ok((await title()) === "Money" && !!(await p.$('[data-ins="trends"]')), `${name}'s arrow goes back to the month`); }
await p.click("[data-ymc]"); await p.waitForTimeout(400); ok(await p.evaluate(() => location.hash === "#/money/activity" && !!document.querySelector('[data-fclear="cat"]')), "a category opens its entries"); await p.click('[data-fclear="all"]'); await p.waitForTimeout(300);
await go(p, "#/money/plan"); await p.click('[data-pt="cashflow"]'); await p.waitForTimeout(300); ok((await title()) === "Cash flow", "Cash flow has its own name too"); ok(await p.evaluate(() => { const c = (s) => Math.round(Number(s.replace(/[^\d.−]/g, "").replace("−", "-")) * 100), t = [...document.querySelectorAll(".o-line")][0]; return !!t && Number.isFinite(c(t.querySelector("[data-v]").textContent)); }), "with a line of what's left at each month's end"); await p.click("[data-h=\"6\"]"); await p.waitForTimeout(300); ok(await p.evaluate(() => document.querySelector(".o-line svg").getAttribute("aria-valuemax") === "5"), "for as many months as picked"); await p.click("#backBtn"); await p.waitForTimeout(400); await p.click('[data-pt="goals"]'); await p.waitForTimeout(300); ok((await title()) === "Goals" && !!(await p.$("#addGoal")), "Goals opens"); await p.click("#backBtn"); await p.waitForTimeout(400); ok((await title()) === "Money", "and goes back to Bills and plan");
// one card: days in one column, the newest first, with the budget named
await p.evaluate(() => { const c = FAKE.all("categories").find((x) => x.kind !== "income"); FAKE.writeMany([{ c: "accounts", id: "cc1", r: { id: "cc1", name: "Test Card", type: "card", opening: 0, stmtDay: 1, dueDay: 20, limit: 10000000 } }, { c: "recurring", id: "budx", r: { id: "budx", name: "Upkeep", type: "expense", budget: true, amount: 100000, freq: "monthly", start: "2026-12", categoryId: c.id } }, ...[["c1", 10000, "2026-12-14", "budx"], ["c2", 20000, "2026-12-16"], ["c3", 5000, "2026-12-16"]].map(([id, amount, date, budgetId]) => ({ c: "txns", id, r: { id, type: "expense", amount, date, note: `Spend ${id}`, accountId: "cc1", categoryId: c.id, ...(budgetId ? { budgetId } : {}) } }))]); });
await go(p, "#/money/home"); await go(p, "#/money/banks"); await p.click('[data-card="cc1"]'); await p.waitForTimeout(400); await p.click('[data-ct="unbilled"]'); await p.waitForTimeout(300);
ok((await title()) === "Test Card" && await p.evaluate(() => { const h = [...document.querySelectorAll(".o-day")]; return h.length === 2 && h[0].textContent === "Wednesday, 16 December− ₹250.00" && h[1].textContent === "Monday, 14 December− ₹100.00" && h[0].getBoundingClientRect().left === h[1].getBoundingClientRect().left; }), "a card lists its days in one column, the newest first, each with its total");
ok(await p.evaluate(() => / · Upkeep budget/.test(document.querySelector('[data-tx="c1"]').textContent)), "an entry names the budget it counts towards");
// Wealth: net worth, investments, loans and property
await p.evaluate(() => FAKE.writeMany([["hw1", "Index fund", "Mutual Fund", 5000000, 6200000], ["hw2", "Second fund", "Mutual Fund", 1000000, 900000], ["hw3", "Gold coins", "Gold", 2000000, 2500050]].map(([id, name, type, invested, value]) => ({ c: "holdings", id, r: { id, name, type, openInvested: invested, openUnits: 100, price: value / 10000, history: [{ date: "2026-12-10", value }] } }))));
const paise = `((s) => Math.round(Number(s.replace(/−/g, "-").replace(/[^\\d.-]/g, "")) * 100))`;
await go(p, "#/money/wealth"); ok(await p.evaluate((f) => { const c = eval(f), t = (n) => c([...document.querySelectorAll(".o-stat")].find((x) => x.textContent.startsWith(n)).lastElementChild.textContent); return c(document.querySelector(".o-disc .o-fig, .o-disc p:nth-child(2)").textContent) === t("Owned") - t("Owed"); }, paise), "Wealth's ring is what's owned less what's owed");
const owedNw = await p.evaluate(() => [...document.querySelectorAll('a.o-row[href="#/money/loans"] .o-amt')][0].textContent);
await go(p, "#/money/invest"); ok(await p.evaluate((f) => { const c = eval(f), a = [...document.querySelectorAll("[data-hg] .o-amt, .o-row[data-hold] .o-amt, .o-row[data-ghold] .o-amt")].map((e) => c(e.textContent)); return a.length === 2 && a[0] === 7100000 && a[1] === 2500050 && c(document.querySelector(".o-disc p:nth-child(2)").textContent) === 9600050; }, paise), "Investments lists each kind, the largest first, adding up to the ring");
await p.click('[data-hg="Mutual Fund"]'); await p.waitForTimeout(300); ok(await p.evaluate(() => document.querySelectorAll(".o-inner .o-hold").length === 2 && /− ₹1,000\.00 \(−10\.0%\)/.test(document.querySelector(".o-inner").textContent)), "a kind opens its holdings, with what each has gained or lost");
await p.click(".o-inner .o-hold"); await p.waitForTimeout(400); ok(await p.evaluate(() => location.hash !== "#/money/invest" || !!document.querySelector(".modal, .sheet, [role=dialog]")), "and a holding opens"); await p.keyboard.press("Escape");
await p.evaluate(() => FAKE.writeMany([{ c: "holdings", id: "hs1", r: { id: "hs1", name: "TESTCO", type: "Stock", platform: "Kite", openInvested: 5000000, openUnits: 100, price: 750, history: [{ date: "2026-12-10", value: 7500000 }] } }, { c: "holdings", id: "hu1", r: { id: "hu1", name: "USCO", type: "US Stocks", platform: "Vested", ccy: "USD", fx: 90, price: 200, openInvested: 0, openUnits: 0, history: [{ date: "2026-12-10", value: 1800000 }] } }]));
await go(p, "#/money/home"); await go(p, "#/money/gains"); ok((await title()) === "Stocks and funds" && (await spot()).tab === "Investments", "Stocks and funds is under Investments");
const names = () => p.evaluate(() => [...document.querySelectorAll(".o-row[data-ghold] .o-name")].map((e) => e.textContent)); ok((await names()).includes("TESTCO") && (await names()).includes("Index fund"), "it lists every kind"); await p.click('[data-gsf="Stock"]'); await p.waitForTimeout(300); ok(JSON.stringify(await names()) === '["TESTCO"]' && await p.evaluate(() => /₹75,000/.test(document.querySelector(".o-total .o-fig").textContent)), "one kind alone, with its total"); await p.click('[data-gsf=""]'); await p.waitForTimeout(200);
await p.selectOption("#gsSort", "name"); await p.waitForTimeout(300); const by = await names(); ok(by.length > 2 && JSON.stringify(by) === JSON.stringify([...by].sort((a, b) => a.localeCompare(b))), "sorted by name when asked");
await p.click('[data-ghold="hs1"]'); await p.waitForTimeout(400); ok((await title()) === "TESTCO" && await p.evaluate(() => { const t = document.querySelector(".o-pg").textContent; return /₹75,000\.00/.test(t) && /\+ ₹25,000\.00 \(\+50\.0%\)/.test(t) && /without a purchase date/.test(t); }), "one stock shows its value, its profit and what's missing"); await p.click('[data-gact="add"]'); await p.waitForTimeout(300); ok(!!(await p.$("#aB")), "Add offers a purchase, a sale and a dividend"); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
await go(p, "#/money/home"); await go(p, "#/money/loans"); ok(await p.evaluate((o) => { const t = document.querySelector(".o-total").textContent; return t.includes(o); }, owedNw), "Loans says the figure net worth uses, beside what's owed now");
ok(!!(await p.$("#f_poExtra")) && !!(await p.$("#addLoan")), "with what paying extra does, and adding a loan"); await p.click("[data-loan]"); await p.waitForTimeout(400); ok(await p.evaluate(() => /loan/.test(location.hash) || !!document.querySelector(".o-pg, .mv")), "a loan opens");
ok((await title()) === "Sample loan" && await p.evaluate(() => { const t = [...document.querySelectorAll(".o-head h2")].map((e) => e.textContent); return t.includes("What is left, over time") && t.includes("Next payments") && ["prepay", "rate", "sync", "close", "edit"].every((a) => document.querySelector(`[data-la="${a}"]`)); }), "one loan shows how it falls, the next payments and everything you can do with it");
await p.evaluate(() => [...document.querySelectorAll(".o-more")].find((e) => /pay extra/.test(e.textContent)).querySelector("summary").click()); await p.fill("#f_spEx", "2000"); await p.click("#spGo"); await p.waitForTimeout(400); ok(await p.evaluate(() => { const e = [...document.querySelectorAll(".o-more")].find((x) => /pay extra/.test(x.textContent)); return e.open && /Interest saved/.test(e.textContent); }), "paying extra is worked out, and stays open");
await p.click('[data-la="prepay"]'); await p.waitForTimeout(300); ok(!!(await p.$("[role=dialog], .modal, .sheet")), "Record a part payment opens its form"); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
await p.evaluate(() => FAKE.writeMany([{ c: "props", id: "pp1", r: { id: "pp1", name: "Test flat", kind: "flat", place: "Whitefield", status: "construction", since: "2026-02-01", value: 900000000, plan: [{ id: "pl1", name: "First slab", amt: 5000000, when: "2027-02-15", who: "you" }] } }, { c: "propItems", id: "pi1", r: { id: "pi1", prop: "pp1", cat: "token", date: "2026-02-01", amount: 45000000 } }]));
await go(p, "#/money/home"); await go(p, "#/money/props"); await p.click('[data-prop="pp1"]'); await p.waitForTimeout(400); ok((await title()) === "Test flat" && await p.evaluate(() => /₹50,000\.00/.test(document.querySelector('[data-pplan="pl1"]').textContent) && !!document.querySelector('[data-pact="add"]')), "one property shows what's still expected"); 
for (const t of ["payments", "expected", "loan", "overview"]) { await p.click(`.o-chips [data-ptab="${t}"]`); await p.waitForTimeout(250); ok(await p.evaluate((k) => document.querySelector(`.o-chips [data-ptab="${k}"]`).getAttribute("aria-pressed") === "true" && document.querySelector(".o-pg").scrollWidth <= innerWidth, t), `its ${t} page opens`); }
await go(p, "#/money/home"); await go(p, "#/money/props"); ok(!!(await p.$('[data-pact="newprop"]')) && !!(await p.$('[data-pact="cats"]')), "Property has its two buttons");
// Tax: without a payslip, then with one
await go(p, "#/money/taxes"); ok(await p.evaluate(() => /Start with one payslip/.test(document.querySelector(".o-pg").textContent) && !document.querySelector(".o-ring")), "Tax asks for one payslip first");
await p.evaluate(() => FAKE.writeMany([{ c: "settings", id: "pay:2026-11", r: { id: "pay:2026-11", gross: 14300000, bonus: 0, epf: 720000, pt: 20000, tds: 1111100, other: 0, src: "hand" } }])); await go(p, "#/money/home"); await go(p, "#/money/taxes");
ok(await p.evaluate((f) => { const c = eval(f), t = (n) => c([...document.querySelectorAll(".o-stat")].find((x) => x.textContent.startsWith(n)).lastElementChild.textContent), k = document.querySelector(".o-legend").textContent, all = c(k.match(/Tax in all (₹[\d,.]+)/)[1]), left = c(document.querySelector(".o-disc .o-fig").textContent), refund = /Refund/.test(document.querySelector(".o-disc").textContent); return all > 0 && t("Paid") + (refund ? -left : left) === all; }, paise), "with one, the ring's paid and left add up to the year's tax");
await p.click(".o-hero .o-gold"); await p.waitForTimeout(300); ok(!!(await p.$("[role=dialog], .modal, .sheet")), "its button takes tax you've paid"); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
await p.click('[data-taxgo="taxpay"]'); await p.waitForTimeout(400); ok((await title()) === "Salary" && await p.evaluate(() => document.querySelectorAll("[data-tpay]").length >= 6), "Salary lists the months"); await p.click('[data-tact="all"]'); await p.waitForTimeout(300); ok(await p.evaluate(() => document.querySelectorAll("[data-tpay]").length === 12), "and all twelve when asked");
await go(p, "#/money/taxint"); ok((await title()) === "Interest and dividends" && !!(await p.$('[data-tact="usdiv"]')), "Interest and dividends has its own page");
// paise on every amount, also in the parts not drawn again
await p.evaluate(() => FAKE.writeMany([{ c: "holdings", id: "hp9", r: { id: "hp9", name: "PPF", type: "PPF", ppf: { bank: "Test Bank", opened: "2020-04-01", stmtDate: "2026-11-18", rows: [["2020-04-05", "dep", 10000000]] } } }])); await go(p, "#/money/home"); await go(p, "#/money/loans");
ok(await p.evaluate(() => !(document.querySelector("#moneyView .o-pg").textContent.match(/₹[\d,]+(?![\d,.]|\.\d)/g) ?? []).length), "every amount on Loans has its paise");
// a swipe stays in its place
const swipe = (dx) => p.evaluate(async (d) => { const e = document.querySelector("#moneyView #view > *"), t = (x) => new Touch({ identifier: 1, target: e, clientX: x, clientY: 500 }), f = (n, x) => e.dispatchEvent(new TouchEvent(n, { bubbles: true, cancelable: true, touches: n === "touchend" ? [] : [t(x)], changedTouches: [t(x)] })); f("touchstart", 200); for (const k of [.3, .6, 1]) f("touchmove", 200 + d * k); f("touchend", 200 + d); await new Promise((r) => setTimeout(r, 600)); }, dx);
await go(p, "#/money/loans"); await swipe(-190); ok((await spot()).tab === "Property", "a swipe in Wealth goes from Loans to Property"); await swipe(-190); ok((await spot()).tab === "Tax", "then to Tax"); await swipe(-190); ok((await spot()).tab === "Tax", "and stops at the last page");
// the other design again
await go(p, "#/settings/look"); await p.click('[data-design=""]'); await p.waitForTimeout(500); ok(!(await cls(p)) && !!(await p.$("#lookSky")), "Settings › Look turns it off again");
await go(p, "#/today"); const seen = () => p.evaluate(() => [...document.querySelectorAll(".o-pg")].some((e) => e.getClientRects().length)); ok(!!(await p.$(".s-home")) && !(await seen()), "and Home is as before"); await go(p, "#/money/taxes"); ok(!(await seen()), "and Money's pages too"); await p.context().close();

// 4. sizes: nothing wider than the screen, buttons big enough
for (const [w, h, s] of [[320, 640, 1], [393, 852, 1], [393, 852, 1.35], [393, 852, 2], [360, 740, 2], [844, 390, 1], [1024, 768, 1], [1440, 900, 1]]) {
  textScale = s; p = await open(w, h, { design: "new" }); const bad = [];
  for (const r of ["#/today", "#/life", "#/settings/look", "#/money/home", "#/money/activity", "#/money/plan", "#/money/tue", "#/money/banks", "#/money/insights", "#/money/wealth", "#/money/invest", "#/money/loans", "#/money/props", "#/money/gains", "#/money/taxes", "#/money/taxpay", "#/money/taxint", "#/habits", "#/household"]) {
    await go(p, r);
    bad.push(...await p.evaluate((r) => { const out = [], W = innerWidth; if (document.documentElement.scrollWidth > W + 1) out.push(`${r}: page ${document.documentElement.scrollWidth}`);
      for (const e of document.querySelectorAll(".o-pg *, .nav *, .top *")) { const b = e.getBoundingClientRect(); if (!b.width || e.closest(".o-hero") && !e.matches(".o-gold,.o-disc *")) continue; if (b.right > W + 1 || b.left < -1) out.push(`${r}: ${e.className || e.tagName} ${Math.round(b.left)}–${Math.round(b.right)}`); }
      const d = document.querySelector(".o-disc"); if (d) { const R = d.getBoundingClientRect(); for (const e of d.querySelectorAll("p")) { const g = document.createRange(); g.selectNodeContents(e); const b = g.getBoundingClientRect(); if (b.width > R.width * .66) out.push(`${r}: ring text ${Math.round(b.width)} of ${Math.round(R.width)}`); } }
      for (const e of document.querySelectorAll(".o-pg :is(button,.o-gold), .nav button, .nav a, .top button")) { const b = e.getBoundingClientRect(); if (b.width && !e.matches(".o-link") && (b.height < 44 || b.width < 40)) out.push(`${r}: small ${e.className} ${Math.round(b.width)}×${Math.round(b.height)}`); }
      return out.slice(0, 4); }, r));
  }
  ok(!bad.length, `${w}×${h}${s > 1 ? `, text ×${s}` : ""}: fits, with buttons big enough${bad.length ? ` — ${bad.slice(0, 6).join("; ")}` : ""}`); await p.context().close();
}
ok(!errors.length, `no errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
await browser.close(); server.close();
if (failed) { console.error(`${failed} failed`); process.exit(1); } console.log("new design checks passed"); process.exit(0);
