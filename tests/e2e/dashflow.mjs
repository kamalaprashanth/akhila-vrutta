// The Dashboard and the Money changes (approved design, 27 Nov 2026), used the way a person would: the Dashboard's cards,
// the Calendar's bills, Add transaction's (i), calculator, borrowed money folded and used-up budgets listed last, a reserve bill paid by
// card brought back from the reserve's account on Pay by Tuesday, and Regular's filter. Phone.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>').replace(/<link[^>]*fonts\.g[^>]*>/g, "");
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/seed.json") return res.end("{}");
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/" || url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
  let file = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, "")); if (!extname(file)) file += ".html";
  try { res.writeHead(200, { "content-type": T[extname(file)] ?? "application/octet-stream" }).end(await readFile(file)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
let failed = 0;
const ok = (cond, what) => { if (cond) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what}`); } };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
await ctx.route(/fonts\.g/, (r) => r.abort());
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const settle = () => p.waitForTimeout(450);
const V = "#moneyView #view";
await p.goto(`${base}/shell.html#/today`);
await p.waitForSelector(".s-home", { timeout: 15000 });
// made-up data: a to-do, a habit, a reserve account, two budgets this month (one used up)
await p.evaluate(() => {
  const t = new Date(), d = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`, ym = d.slice(0, 7);
  const cat = FAKE.all("categories").find((c) => c.kind !== "income") ?? FAKE.all("categories")[0];
  FAKE.writeMany([
    { c: "hhItems", id: "td1", r: { id: "td1", list: "todo", text: "Call the plumber", added: d } },
    { c: "habits", id: "hb1", r: { id: "hb1", name: "Morning walk", kind: "check", start: "2026-01-01" } },
    { c: "accounts", id: "sav1", r: { id: "sav1", name: "Savings", type: "bank", opening: 5000000, reserve: true } },
    { c: "recurring", id: "bud1", r: { id: "bud1", name: "Groceries", type: "expense", budget: true, amount: 100000, freq: "monthly", start: ym, categoryId: cat.id } },
    { c: "recurring", id: "bud2", r: { id: "bud2", name: "Vaastu", type: "expense", budget: true, amount: 50000, freq: "once", start: ym, categoryId: cat.id } },
    { c: "txns", id: "vs1", r: { id: "vs1", type: "expense", amount: 50000, date: d, accountId: FAKE.all("accounts").find((a) => a.type === "bank").id, categoryId: cat.id, budgetId: "bud2" } },
  ]);
  window.CAT = cat.id;
});
await p.goto(`${base}/shell.html#/money/home`); await settle();
await p.goto(`${base}/shell.html#/today`); await settle();

console.log("Dashboard");
const dash = await p.innerText("#main");
ok(/^Good /.test(await p.innerText("#title")) && (await p.textContent('#nav [data-sub="main:today"]'))?.includes("Home"), "Home greets, and is called Home in the bottom bar");
ok(/Money/.test(dash) && !!(await p.$(".s-bal")) && /left at month end|Short by .* at month end/.test(await p.innerText(".s-bal")) && /spent this month/.test(await p.innerText(".s-bal")), "a Money card: today, month-end, Pay by Tuesday, spent this month");

// Money on the Dashboard (approved mockup, 17 Dec 2026): what to do, each amount's why on a tap, the buttons work here
ok(!(await p.$(".s-why")), "…no why shown until asked");
await p.click(".s-bal [data-why=end]"); await settle();
ok(/has ₹[\d,.]+ today\. ₹[\d,.]+ comes in and ₹[\d,.]+ goes out by .*, leaving ₹/.test(await p.innerText(".s-bal .s-why")), "…tapping the month-end amount says how it's worked out");
await p.click(".s-bal [data-why=end]"); await settle();
ok(!(await p.$(".s-bal .s-why")), "…and tapping again hides it");
// each bill once (approved mockup, 23 Dec 2026)
{ const names = await p.$$eval(".dbmc .s-row:has([data-ptpay],[data-pay]) .s-t b", (e) => e.map((x) => x.textContent)), rest = await p.$$eval(".s-card:not(.dbmc):not(:last-child) .s-row .s-t b", (e) => e.map((x) => x.textContent));
  ok(names.length > 0 && !names.some((n) => rest.includes(n)), `a bill in Pay by Tuesday or To confirm isn't listed under Also today again (${names.join(", ")})`);
  if (await p.$(".dbmc [data-ptpay]")) { await p.click(".dbmc [data-ptpay] >> nth=0"); await settle(); ok(!!(await p.$("#mvLayer .sheet")), "…and its Pay button opens the payment"); await p.keyboard.press("Escape"); await settle(); if (await p.$("#mvLayer .sheet")) await p.click("#mvLayer .scrim", { position: { x: 5, y: 5 } }).catch(() => {}); await settle(); } }
{ const n0 = await p.$$eval(".dbmc [data-pay]", (e) => e.length);
  if (n0) { await p.click(".dbmc [data-pay] >> nth=0"); await settle(); await p.waitForTimeout(600);
    const n1 = await p.$$eval(".dbmc [data-pay]", (e) => e.length);
    ok(n1 < n0 || !!(await p.$("#mvLayer .sheet")), `…Paid on a bill to confirm works from the Dashboard (${n0} → ${n1})`);
    await p.keyboard.press("Escape").catch(() => {}); await settle(); } }
ok(/Habits · 0 of 1 today/i.test(dash) && /Morning walk/.test(dash), "a Habits card with today's habits");
ok(/To do · 1/i.test(dash) && /Call the plumber/.test(dash), "a To do card from Household › Lists");
ok(/Next up/i.test(dash) && !/Nothing in the next 7 days/.test(dash) && (await p.$$(".s-card:has(> .s-h) .s-row")).length >= 1, "Next up shows what's next with its day");
await p.click('.s-box[data-todo="td1"]'); await settle();
ok(!!(await p.evaluate(() => FAKE.get("hhItems", "td1").doneOn)) && !/Call the plumber/.test(await p.innerText("#main")), "ticking a to-do marks it done");

console.log("Calendar");
await p.goto(`${base}/shell.html#/calendar`); await settle();
ok(!!(await p.$("#main .calmonth")) && (await p.$$("#main .cmd .k-bill")).length >= 1, "the Calendar opens on the month, with a dot on days that have bills (approved mockup, 10 Dec 2026)");
{ const billDay = await p.$("#main .cmd:has(.k-bill)"); if (billDay) { await billDay.click(); await settle(); } }
ok(/₹/.test(await p.innerText("#main .list:has(.cmic)").catch(() => "")), "…tapping such a day lists its bills");
await p.click('#main [data-ctab="days"]'); await settle();
ok(/Bills and payments · next 30 days/i.test(await p.innerText("#main")) && /Sample rent/.test(await p.innerText("#main")), "…and Family days still lists the bills due in the next 30 days");

console.log("Add transaction");
await p.goto(`${base}/shell.html#/money/home`); await settle();
// (the sample data has no subcategories: two groups get some, the way a person adds them)
await p.evaluate(() => { const all = FAKE.all("categories"), top = ["Groceries", "Shopping"].map((n) => all.find((c) => c.name === n));
  FAKE.writeMany(top.flatMap((c, i) => ["One", "Two"].map((x) => ({ c: "categories", id: `sub${i}${x}`, r: { ...c, id: `sub${i}${x}`, name: `${c.name} ${x}`, parentId: c.id, updatedAt: Date.now() } })))); });
await settle();
await p.click("#moneyAdd"); await settle();
// form v2 (approved 9 Dec 2026): Note and Tags up front, the rest behind More, which turns into Less
ok(await p.$eval("#mvLayer #txMoreBox", (e) => e.hidden) && (await p.innerText("#mvLayer #txMoreBtn")).trim() === "More", "a new entry opens with More closed");
const order = await p.$$eval("#mvLayer .sheet [id^=w_], #mvLayer .sheet #txMoreBtn", (l) => l.filter((e) => !e.hidden && !e.closest("[hidden]")).map((e) => e.id));
ok(order.indexOf("w_categoryId") < order.indexOf("w_note") && order.indexOf("w_note") < order.indexOf("w_tags") && order.indexOf("w_tags") < order.indexOf("txMoreBtn"), `Category, Note, Tags, then More (${order.join(" ")})`);
await p.click("#mvLayer #txMoreBtn"); await settle();
ok(!(await p.$eval("#mvLayer #txMoreBox", (e) => e.hidden)) && (await p.innerText("#mvLayer #txMoreBtn")).trim() === "Less", "More opens the rest and becomes Less");
ok(await p.isVisible("#mvLayer #w_hist") && await p.isVisible("#mvLayer #spl"), "…with Already in my balances and Split there");
// the category picker: groups closed, open on tap, opening one closes the other (accordion, approved 9 Dec 2026)
await p.click("#mvLayer #cp_btn"); await settle();
ok(/^Search \d+ categories$/.test(await p.getAttribute("#mvLayer #cp_q", "placeholder")), "the picker's search says how many categories there are");
ok(await p.locator("#mvLayer .cpgw.open").count() === 0 && await p.locator("#mvLayer .cpg[data-cpar]").count() >= 2, "groups start closed");
const g = await p.$$eval("#mvLayer .cpg[data-cpar]", (l) => l.map((b) => b.dataset.cpar));
await p.click(`#mvLayer .cpg[data-cpar="${g[0]}"]`); await settle();
ok(await p.getAttribute(`#mvLayer .cpg[data-cpar="${g[0]}"]`, "aria-expanded") === "true" && await p.locator("#mvLayer .cpsubs .cpi").count() > 1, "tapping a group opens it, with its (general) and subcategories");
await p.click(`#mvLayer .cpg[data-cpar="${g[1]}"]`); await settle();
ok(await p.getAttribute(`#mvLayer .cpg[data-cpar="${g[0]}"]`, "aria-expanded") === "false" && await p.getAttribute(`#mvLayer .cpg[data-cpar="${g[1]}"]`, "aria-expanded") === "true" && await p.locator("#mvLayer .cpgw.open").count() === 1, "opening another closes the first");
await p.click(`#mvLayer .cpg[data-cpar="${g[1]}"]`); await settle();
ok(await p.locator("#mvLayer .cpgw.open").count() === 0, "tapping an open group closes it");
await p.click(`#mvLayer .cpg[data-cpar="${g[1]}"]`); await settle();
const subId = await p.$eval("#mvLayer .cpsubs .cpi:nth-child(2)", (b) => b.dataset.cpick);
await p.click("#mvLayer .cpsubs .cpi:nth-child(2)"); await settle();
ok(await p.inputValue("#mvLayer #f_categoryId") === subId && await p.isHidden("#mvLayer #cp_panel"), "tapping a subcategory chooses it and closes the picker");
await p.click("#mvLayer #txMoreBtn"); await settle();
ok(await p.$eval("#mvLayer #txMoreBox", (e) => e.hidden) && (await p.innerText("#mvLayer #txMoreBtn")).trim() === "More", "Less folds it away again");
await p.click("#mvLayer #txMoreBtn"); await settle();
ok(await p.$eval("#mvLayer #why_hist", (e) => e.hidden) && /Already in my balances/.test(await p.innerText("#mvLayer #w_hist")), "Already in my balances is one line, its explanation hidden");
await p.click('#mvLayer [data-swi="hist"]'); await settle();
ok(await p.$eval("#mvLayer #why_hist", (e) => !e.hidden && /adding late/.test(e.textContent)), "(i) shows the explanation");
await p.click('#mvLayer label[for="f_hist"]'); await settle();
ok(await p.$eval("#mvLayer #f_hist", (e) => e.checked), "tapping the line switches it on");
await p.click('#mvLayer label[for="f_hist"]'); await settle();
ok(!(await p.$eval("#mvLayer #w_pot", (e) => e.hidden)), "Paid from the big-bills reserve is offered (there's a reserve account)");
ok(await p.$eval("#mvLayer #w_more", (e) => !e.open && !e.hidden) && /borrowed money/i.test(await p.innerText("#mvLayer #w_more summary")), "borrowed money is folded away");
ok(await p.$eval("#mvLayer #w_note", (e) => !e.hidden) && await p.$eval("#mvLayer #w_tags", (e) => !e.hidden), "Note and Tags are always there");
ok(await p.$eval("#mvLayer #calcPad", (e) => e.hidden), "the calculator is closed until asked for");
await p.click("#mvLayer #calcBtn"); await settle();
for (const k of ["4", "5", "0", "+", "1", "2", "0", "×", "2"]) await p.click(`#mvLayer [data-ck="${k}"]`);
ok(/= ₹690/.test(await p.innerText("#mvLayer #calcEq")), "450 + 120 × 2 = ₹690");
await p.click("#mvLayer #calcUse"); await settle();
ok((await p.inputValue("#mvLayer #f_amount")) === "690" && await p.$eval("#mvLayer #calcPad", (e) => e.hidden), "Use it puts ₹690 in the amount and closes it");
const opts = await p.$$eval("#mvLayer #f_budgetId option", (l) => l.map((o) => o.textContent));
const used = await p.$$eval("#mvLayer #f_budgetId optgroup[label='Used up'] option", (l) => l.map((o) => o.textContent));
ok(opts.some((o) => /Groceries/.test(o)) && used.some((o) => /Vaastu · (used up|over by)/.test(o)) && opts.indexOf(used[0]) > opts.findIndex((o) => /Groceries/.test(o)), `a used-up budget is offered below the rest, under Used up, marked over (${opts.join(" | ")})`);
// a big bill paid by card from the reserve
const setSel = (id, pick) => p.evaluate(([id, pick]) => { const s = document.querySelector(`#mvLayer #${id}`); const o = [...s.options].find((x) => x.value === pick || new RegExp(pick).test(x.textContent)); s.value = o.value; s.dispatchEvent(new Event("change", { bubbles: true })); }, [id, pick]);
await setSel("f_accountId", "Test Card");
await setSel("f_categoryId", await p.evaluate(() => CAT));
await p.fill("#mvLayer #f_note", "Hotstar");
await p.click('#mvLayer label[for="f_pot"]');
await p.click("#mvLayer #sv"); await p.waitForTimeout(900);
const tx = await p.evaluate(() => FAKE.all("txns").find((t) => t.note === "Hotstar"));
ok(tx && tx.pot === "reserve" && tx.amount === 69000, "the card spend is saved, paid from the reserve");

console.log("Pay by Tuesday: move it back from the reserve, in the week the card bill is due");
// the card's bill for today's spend is due next month: nothing to move yet
await p.evaluate(() => { const c = FAKE.all("accounts").find((a) => a.name === "Test Card"), day = new Date().getDate(); FAKE.writeMany([{ c: "accounts", id: c.id, r: { ...c, stmtDay: day, dueDay: day } }]); go("tue"); }); await settle();
ok(!/Savings → Test Bank/.test(await p.innerText(`${V} .s-steps`).catch(() => "")), "not shown while the card bill is weeks away");
// a card without bill dates: the bill is due straight away
await p.evaluate(() => { const c = FAKE.all("accounts").find((a) => a.name === "Test Card"); const { stmtDay, dueDay, ...rest } = c; FAKE.writeMany([{ c: "accounts", id: c.id, r: rest }]); go("tue"); }); await settle();
const card = await p.innerText(V).catch(() => "");
ok(/Savings → Test Bank/.test(card) && /690/.test(card) && /1 reserve bill · Test Card/.test(card) && !/Hotstar/.test(card), "in the card bill's week: Savings → Test Bank ₹690 · 1 reserve bill · Test Card (names in the ⓘ)");
await p.click(`${V} [data-rback]`); await settle();
const sh = await p.innerText("#mvLayer #modal .sheet").catch(() => "");
ok(/Savings → Test Bank/.test(sh) && /Test Card/.test(sh) && /Hotstar/.test(sh) && /690/.test(sh), "ⓘ lists the bills by card bill, and why");
await p.click("#mvLayer #bkMove"); await settle();
ok((await p.inputValue("#mvLayer #f_amount")) === "690", "Move opens the transfer for ₹690");
await p.click("#mvLayer #sv"); await p.waitForTimeout(900);
const back = await p.evaluate(() => FAKE.all("txns").find((t) => t.back === "reserve"));
ok(back && back.type === "transfer" && back.accountId === "sav1" && back.amount === 69000, "…saved as a transfer from Savings, marked as back from the reserve");
ok(!/Savings → Test Bank/.test(await p.innerText(`${V} .s-steps`).catch(() => "")), "…and the line goes away");

console.log("The month's set-aside, from the 1st");
await p.evaluate(() => {
  const t = new Date(), d = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  const due = new Date(t.getFullYear(), t.getMonth() + 4, 1), ym = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}`;
  const card = FAKE.all("accounts").find((a) => a.name === "Test Card");
  FAKE.writeMany([
    { c: "recurring", id: "big1", r: { id: "big1", name: "Car insurance", type: "expense", amount: 2400000, freq: "yearly", start: ym, categoryId: CAT } },
    { c: "txns", id: "rs2", r: { id: "rs2", type: "expense", amount: 150000, date: d, accountId: card.id, categoryId: CAT, pot: "reserve", note: "Netflix year" } },
  ]);
  go("home");
}); await settle();
const sa = await p.innerText(`${V} #setAside`).catch(() => "");
ok(/Set aside for/.test(sa) && /Savings → Test Bank|Test Bank → Savings/.test(sa) && /less than usual this month/.test(sa), `a Set aside card, one transfer, less than usual (${sa.replace(/\s+/g, " ").slice(0, 120)})`);
ok(!/Netflix year/.test(await p.innerText(`${V} .s-steps`).catch(() => "")) && !/Savings → Test Bank/.test(await p.innerText(`${V} .s-steps`).catch(() => "")), "…the card's reserve bill isn't moved back on Tuesday as well");
if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/sa1.png` });
await p.click(`${V} #setAside [data-sainfo]`); await settle();
if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/sa2.png` });
const info = await p.innerText("#mvLayer #modal .sheet").catch(() => "");
ok(/Big-bills reserve · this month's share/.test(info) && /Car insurance/.test(info) && /Comes back/.test(info) && /Netflix year/.test(info) && /Reserve this month/.test(info), "ⓘ: the share, what's netted off, the reserve this month");
await p.click("#mvLayer #cx"); await settle();
await p.click(`${V} #setAside [data-samove]`); await settle();
const rec = await p.evaluate(() => FAKE.all("txns").find((t) => Array.isArray(t.parts)));
ok(rec && rec.type === "transfer" && rec.accountId !== "sav1" && rec.toAccountId === "sav1" && rec.parts.some((x) => x.pot === "reserve") && rec.parts.some((x) => x.back === "reserve" && x.amt === 150000), "Move records one transfer with its parts");
ok(!(await p.$(`${V} #setAside`)), "…and the card goes away for the month");

console.log("Regular");
await p.evaluate(() => { S.planTab = "regular"; go("plan"); }); await settle();
ok((await p.$$(`${V} .rgh`)).length >= 4 && !(await p.$eval(`${V} .rgl`, (e) => !e.hidden)), "groups start folded");
await p.click(`${V} [data-rgf="once"]`); await settle();
ok(/Budgets/.test(await p.innerText(V)) && !/Bills & payments/.test(await p.innerText(V)), "the Once filter shows only groups with one-off items");
await p.click(`${V} [data-rgf="all"]`); await settle();
ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);

await browser.close(); server.close();
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log("dashflow: all good");
