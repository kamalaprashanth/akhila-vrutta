// The new look (redesign, Part 1, 24 Dec 2026), used the way a person would. It's on by default (25 Dec 2026), and the look before it is a switch away;
// Home shows the same amounts and does everything today's Home does; the sky, colours and city; the bar, + and Add something;
// every kind of screen, small and large text, and all four skies (nothing cut off, hidden or hard to read).
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>');
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
let textScale = 1;   // Android multiplies every font size by the phone's text size (layout.mjs)
const enlarge = (t) => { const x = (n) => (n * textScale).toFixed(2); return textScale === 1 ? t : t
  .replace(/(font-size:\s*)([\d.]+)px/g, (_, a, n) => `${a}${x(n)}px`)
  .replace(/(font:[^;}"'`]*?\s|font:)([\d.]+)px(\/([\d.]+)px)?/g, (_, a, n, l, h) => `${a}${x(n)}px${l ? `/${x(h)}px` : ""}`)
  .replace(/font:[^;}"'`]*?(?:calc|min|max|clamp)\([^;}"'`]*/g, (m) => m.replace(/([\d.]+)(px|vw|cqw)\b/g, (_m, n, u) => x(n) + u))
  .replace(/font-size:\s*((?:calc|min|max|clamp)\([^;}]*\))(?=\s*[;}])/g, (_, v) => `font-size:${v.replace(/([\d.]+)(px|vw|cqw)\b/g, (_m, n, u) => x(n) + u)}`)
  .replace(/(line-height:\s*)([\d.]+)px/g, (_, a, n) => `${a}${x(n)}px`); };
const asked = [];
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]); asked.push(url);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/seed.json") return res.end("{}");
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(enlarge(harness));
  if (url === "/" || url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
  const file = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, ""));
  try { const b = await readFile(file); res.writeHead(200, { "content-type": T[extname(file)] ?? "application/octet-stream" }).end(file.endsWith(".css") ? enlarge(b.toString("utf8")) : b); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/shell.html`, OUT = "test-results/sun";
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
let failed = 0;
const ok = (cond, what) => { if (cond) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what}`); } };
const errors = [];
const SEED = () => {
  const t = new Date(), d = (n = 0) => { const x = new Date(t.getFullYear(), t.getMonth(), t.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  FAKE.writeMany([
    { c: "hhItems", id: "td1", r: { id: "td1", list: "todo", text: "Call the plumber", added: d(-3), due: d(-1) } },
    { c: "hhItems", id: "td2", r: { id: "td2", list: "todo", text: "Buy a gift", added: d() } },
    { c: "hhHomes", id: "hm1", r: { id: "hm1", name: "Flat", updatedAt: 1 } },
    { c: "habits", id: "hb1", r: { id: "hb1", name: "Morning walk", kind: "check", start: "2026-01-01" } },
    { c: "habits", id: "hb2", r: { id: "hb2", name: "Surya namaskara", kind: "check", start: "2026-01-01" } },
    { c: "habits", id: "hb3", r: { id: "hb3", name: "Water", kind: "amount", target: 8, unit: "glasses", start: "2026-01-01" } },
    { c: "habits", id: "hb4", r: { id: "hb4", name: "Vitamin", kind: "check", slots: ["Morning", "Night"], start: "2026-01-01" } },
  ]);
};
async function open(o = {}) {
  textScale = o.text ?? 1;
  const ctx = await browser.newContext({ viewport: { width: o.w ?? 393, height: o.h ?? 852 }, hasTouch: !o.mouse, isMobile: !o.mouse && (o.w ?? 393) < 900, colorScheme: o.dark ? "dark" : "light", reducedMotion: "reduce", deviceScaleFactor: 1 });
  if (o.look !== null) await ctx.addInitScript((l) => { if (!sessionStorage.getItem("seen")) { sessionStorage.setItem("seen", "1"); localStorage.setItem("av.look", JSON.stringify(l)); } }, { on: true, sky: "dawn", color: "rose", city: "blr", calm: false, ...(o.look ?? {}) });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/404/.test(m.text())) errors.push(m.text()); });
  await p.goto(`${base}${o.hash ?? "#/today"}`);
  await p.waitForSelector(o.look?.on === false ? ".tdy" : o.hash ? "#main *" : ".s-home", { timeout: 20000 });
  await p.evaluate(SEED); await p.waitForTimeout(500);
  return p;
}
const settle = (p, ms = 350) => p.waitForTimeout(ms);
const close = (p) => p.context().close();

if (process.argv.includes("--shots")) {   // just pictures, while working on it
  for (const [n, o] of Object.entries({ home: {}, day: { look: { sky: "day", color: "ocean" } }, eve: { look: { sky: "eve" } }, night: { look: { sky: "night" } }, calm: { look: { sky: "night", calm: true }, dark: true }, s320: { w: 320, h: 640 }, big15: { text: 1.5 }, big2: { text: 2 }, fold: { w: 673, h: 841 }, laptop: { w: 1280, h: 800, mouse: true }, land: { w: 844, h: 390 },
    more: { hash: "#/more" }, look: { hash: "#/settings/look" }, money: { hash: "#/money/home", look: { sky: "night" } }, habits: { hash: "#/habits" }, docs: { hash: "#/docs" }, settings: { hash: "#/settings", look: { sky: "night" } } })) {
    const p = await open(o); await settle(p, 500); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: !["land", "money"].includes(n) }); await close(p);
  }
  const p = await open(); await p.click("#sunAdd"); await settle(p, 500); await p.screenshot({ path: `${OUT}/add.png` });
  await browser.close(); server.close(); console.log([...new Set(errors)].join("\n") || "no errors"); process.exit(0);
}

console.log("On by default, and the look before it");
{ const p = await open({ look: null }); ok(await p.evaluate(() => document.documentElement.classList.contains("sun") && localStorage.getItem("av.look") === null), "with nothing chosen, the new look shows");
  await p.goto(`${base}#/settings/look`); await settle(p); ok(await p.isChecked("#lkOn") && !!(await p.$("#lookSky")), "…and Settings › Look says it's on"); await close(p); }
{ asked.length = 0; const p = await open({ look: { on: false } });
  ok(!(await p.evaluate(() => document.documentElement.classList.contains("sun"))) && !!(await p.$(".dbmoney")) && !(await p.$(".s-home")), "switched off, the look before it shows");
  ok(!asked.some((u) => /^\/sun/.test(u) || /bricolage/.test(u)), "…and nothing of the new look loads (no styles, pictures or font)");
  ok((await p.$$("#nav .tab")).length === 5 && !(await p.$("#sunAdd")) && !!(await p.$("#tdAdd")), "…with the five places and the same +");
  await p.goto(`${base}#/settings`); await settle(p);
  await p.click('a[href="#/settings/look"]'); await settle(p);
  ok(!(await p.isChecked("#lkOn")) && !(await p.$("#lookSky")), "Settings › Look has the switch, off, and nothing else");
  await p.evaluate(() => { window.SAME = 1; }); await p.click("#lkOn"); await p.waitForSelector("#lookSky"); await settle(p, 600);
  ok(await p.evaluate(() => window.SAME === 1 && document.documentElement.classList.contains("sun") && !!document.querySelector("#sky .su") && document.querySelectorAll("#nav .tab").length === 4), "turned on: the new look comes at once, without reloading (or locking)");
  await p.goto(`${base}#/today`); await settle(p); ok(!!(await p.$(".s-home")), "…and Home is the new one");
  await p.reload(); await p.waitForSelector(".s-home"); ok(true, "…still on after opening the app again");
  await p.goto(`${base}#/settings/look`); await settle(p); await p.click("#lkOn"); await settle(p, 500);
  ok(await p.evaluate(() => !document.documentElement.classList.contains("sun") && !document.querySelector("#sky,#sunCss,#sunAdd,.s-pic") && document.querySelectorAll("#nav .tab").length >= 5), "turned off: today's look is back at once, nothing left behind");
  await p.goto(`${base}#/today`); await settle(p); ok(!!(await p.$(".dbmoney")) && !(await p.$(".s-home")), "…on Home too");
  await close(p); }

console.log("The same Home in both looks");
const facts = (p) => p.evaluate(() => {
  const m = document.querySelector("#main"), text = m.innerText;
  const sel = (q) => [...m.querySelectorAll(q)];
  return { text, money: (text.match(/₹[\d,]*\d(\.\d+)?/g) ?? []).sort(), acts: sel("[data-ptpay],[data-ptmove],[data-samove],[data-pay],[data-miss],[data-tk],[data-slot],[data-todo],[data-why],#tdAll").map((e) => ["ptpay", "ptmove", "samove", "pay", "miss", "tk", "slot", "name", "id", "time", "todo", "why"].map((k) => e.dataset[k] ?? "").join("|") + (e.id ? `#${e.id}` : "")).sort(),
    links: [...new Set(sel("a[href]").map((e) => e.getAttribute("href")))].sort() }; });
const MORE_DATA = () => {   // a bank that runs short, so there's something to move; a card bill; a park; many bills
  const t = new Date(), d = (n = 0) => { const x = new Date(t.getFullYear(), t.getMonth(), t.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const left = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate() - t.getDate(), off = (n) => Math.min(n % 3, left);   // all this month, also on its last day
  const cat = FAKE.all("categories").find((c) => c.kind !== "income"), main = FAKE.all("accounts").find((a) => a.type === "bank");
  FAKE.writeMany([{ c: "accounts", id: "sav9", r: { id: "sav9", name: "Savings", type: "bank", opening: 90000000, reserve: true } },
    ...[1, 2, 3, 4, 5].map((n) => ({ c: "recurring", id: `rb${n}`, r: { id: `rb${n}`, name: `Bill ${n}`, type: "expense", amount: 9000000 + n * 12345, freq: "monthly", start: d(off(n)).slice(0, 7), day: +d(off(n)).slice(8), categoryId: cat.id, accountId: main.id } }))]);
};
for (const [name, extra] of [["the sample data", null], ["a short bank, moves and many bills", MORE_DATA]]) {
  const got = [];
  for (const look of [null, {}]) { const p = await open({ look }); if (extra) await p.evaluate(extra); await settle(p, 500);
    if (look) await p.screenshot({ path: `${OUT}/${extra ? "short" : "home"}.png`, fullPage: true });
    const a = await facts(p); const n = await p.$$eval("[data-why]", (e) => e.map((x) => x.dataset.why));
    for (const w of n) { await p.click(`[data-why="${w}"]`); await settle(p, 60); }
    a.why = await p.$$eval(".dbwhy,.s-why", (e) => e.map((x) => x.innerText.replace(/\s+/g, " ")).sort()); if (await p.$("#tdAll")) { await p.click("#tdAll"); await settle(p, 80); } a.all = (await facts(p)).money; got.push(a); await close(p); }
  const [o, s] = got, same = (k) => JSON.stringify(o[k]) === JSON.stringify(s[k]);
  // the month-end figure of a short bank reads "Short by ₹x" in the new look and "−₹x" in the old: the same digits
  ok(same("money") && o.money.length > 4, `${name}: the same ${o.money.length} amounts${same("money") ? "" : `\n    old ${o.money.join(" ")}\n    new ${s.money.join(" ")}`}`);
  ok(same("acts") && o.acts.length > 4, `${name}: the same ${o.acts.length} things to tap${same("acts") ? "" : `\n    old ${o.acts.join(" ")}\n    new ${s.acts.join(" ")}`}`);
  ok(same("why") && o.why.length > 0, `${name}: the same explanations behind the amounts (${o.why.length})`);
  ok(same("all"), `${name}: the same amounts with everything coming up shown`);
  ok(o.links.every((x) => s.links.includes(x)), `${name}: every link is there${o.links.every((x) => s.links.includes(x)) ? "" : ` (missing ${o.links.filter((x) => !s.links.includes(x)).join(" ")})`}`);
  if (extra) ok(s.acts.some((x) => x.split("|")[1]) && /Short by ₹/.test(s.text), "…with money to move among them, and a bank that runs short");
}

console.log("Everything on Home works");
{ const p = await open();
  await p.click(".s-end"); await settle(p); ok(/comes in and ₹.* goes out/.test(await p.innerText(".s-bal .s-why")), "the month-end line says how it's worked out"); await p.click(".s-end"); await settle(p);
  await p.click("[data-ptpay] >> nth=0"); await settle(p, 500); ok(!!(await p.$("#mvLayer .sheet")), "Pay opens the payment"); await p.click("#mvLayer .scrim", { position: { x: 5, y: 5 } }); await settle(p);
  const n0 = (await p.$$("[data-pay]")).length; if (n0) { await p.click("[data-pay] >> nth=0"); await settle(p, 900); ok((await p.$$("[data-pay]")).length < n0 || !!(await p.$("#mvLayer .sheet")), "Paid works on a bill to confirm"); if (await p.$("#mvLayer .sheet")) await p.click("#mvLayer .scrim", { position: { x: 5, y: 5 } }); }
  await p.click('.s-chip [data-id="hb1"]'); await settle(p, 500);
  ok(await p.getAttribute('.s-chip [data-id="hb1"]', "aria-pressed") === "true" && (await p.$$(".s-petals path.on")).length === 1 && /1 of 4/.test(await p.innerText(".s-hab h2")), "a tap ticks a habit, and its petal lights");
  await p.click('.s-chip [data-id="hb1"]'); await settle(p, 500); ok((await p.$$(".s-petals path.on")).length === 0, "…and again unticks it");
  for (const s of ["Morning", "Night"]) { await p.click(`.s-hab [data-slot="hb4"][data-name="${s}"]`); await settle(p, 400); } ok(/1 of 4/.test(await p.innerText(".s-hab h2")), "a habit with times is done when both are ticked");
  await p.click('[data-todo="td2"]'); await settle(p, 500); ok(!!(await p.evaluate(() => FAKE.get("hhItems", "td2").doneOn)) && !/Buy a gift/.test(await p.innerText("#main")), "a to-do ticks off");
  // on the 1st or the last day the sample has fewer than four things coming up: a few more to-dos
  if (!(await p.$("#tdAll"))) { await p.evaluate(() => { const x = new Date(); x.setDate(x.getDate() + 2); const due = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; const t = FAKE.get("hhItems", "td2"); FAKE.writeMany([1, 2, 3, 4].map((n) => ({ c: "hhItems", id: `tdx${n}`, r: { ...t, id: `tdx${n}`, name: `Later ${n}`, due, doneOn: "" } }))); }); await settle(p, 500); }
  await p.click("#tdAll"); await settle(p); ok(/Show fewer/.test(await p.innerText("#tdAll")), "See all shows everything coming up");
  await close(p); }

console.log("The bar, All and Add something");
{ const p = await open();
  ok((await p.$$eval("#nav .tab", (e) => e.map((x) => x.innerText.trim()))).join() === "Home,Money,Habits,All", "Home, Money, Habits, All");
  for (const [i, hash, name] of [[1, "#/money", "Money"], [2, "#/habits", "Habits"], [3, "#/more", "Everything"], [0, "#/today", null]]) { await p.click(`#nav .tab >> nth=${i}`); await settle(p, 500);
    ok((await p.evaluate(() => location.hash)).startsWith(hash) && await p.$eval(`#nav .tab:nth-child(${i + 1})`, (e) => e.classList.contains("on")) && (!name || (await p.innerText("#title")) === name), `${name ?? "Home"} opens from the bar`); }
  await p.goto(`${base}#/more`); await settle(p); const all = await p.$$eval("[data-more]", (e) => e.map((x) => x.dataset.more));
  ok(["docs", "household", "calendar", "records", "profile", "settings", "help"].every((x) => all.includes(x)), `every section is one tap from All (${all.join(" ")})`);
  await p.click('[data-more="docs"]'); await settle(p, 500); ok(await p.isVisible("#backBtn") && await p.$eval("#nav .tab:last-child", (e) => e.classList.contains("on")), "Documents opens from All, with the way back"); await p.click("#backBtn"); await settle(p); ok((await p.evaluate(() => location.hash)) === "#/more", "…which goes to All");
  for (const [id, label, want] of [["spent", "Spent", "expense"], ["received", "Received", "income"], ["moved", "Moved", "transfer"]]) {
    await p.goto(`${base}#/today`); await settle(p); await p.click("#sunAdd"); await settle(p, 500); await p.click(`[data-add="${id}"]`); await settle(p, 700);
    const on = await p.evaluate(() => { const s = document.querySelector("#mvLayer .sheet"); return s ? { t: s.getAttribute("aria-label"), on: s.querySelector('[data-type].on,[data-ty].on,.seg [aria-pressed="true"],.seg .on')?.textContent?.trim() ?? "", type: s.querySelector("#f_type")?.value ?? "" } : null; });
    ok(on && /transaction/i.test(on.t) && new RegExp(want === "transfer" ? "transfer|move" : want === "income" ? "income|received" : "expense|spent", "i").test(`${on.on} ${on.type}`), `+ › ${label} opens the entry form on ${want} (${JSON.stringify(on)})`);
    await p.click("#mvLayer .scrim", { position: { x: 5, y: 5 } }); await settle(p); }
  for (const [id, hash, form] of [["doc", "#/docs", true], ["habit", "#/habits", true], ["job", "#/household", true], ["day", "#/calendar", true], ["record", "#/records", false]]) {
    await p.goto(`${base}#/today`); await settle(p); await p.click("#sunAdd"); await settle(p, 500); await p.click(`[data-add="${id}"]`); await settle(p, 900);
    ok((await p.evaluate(() => location.hash)).startsWith(hash) && (!form || !!(await p.$(".sheet"))), `+ › ${id} opens ${hash}${form ? " and its form" : ""}`);
    if (await p.$(".sheet")) { await p.click(".scrim", { position: { x: 5, y: 5 } }); await settle(p); } }
  await p.goto(`${base}#/money/home`); await settle(p, 600); ok(!(await p.$("#sunAdd")) && await p.isVisible("#moneyAdd"), "a section with a + of its own keeps it, in the same place");
  await close(p); }

console.log("Sky, colour and effects");
{ const p = await open({ hash: "#/settings/look" });
  for (const s of ["day", "eve", "night", "dawn"]) { await p.click(`[data-sky="${s}"]:is(button)`); await settle(p, 250); const v = await p.evaluate(() => ({ s: document.documentElement.dataset.sky, on: [...document.querySelectorAll("#sky .h:not(.night)")].filter((e) => e.style.opacity === "1").map((e) => e.className.slice(2)), sun: document.querySelector("#sky .su").style.opacity, moon: document.querySelector("#sky .mo").style.opacity })); ok(v.s === s && v.on.join() === (s === "night" ? "" : s) && v.sun === (s === "night" ? "0" : "1") && v.moon === (s === "night" ? "1" : "0"), `${s}: that sky alone shows, with its ${s === "night" ? "moon" : "sun"}`); }
  await p.click('[data-color="ocean"]'); await settle(p); ok(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--s-a").trim() === "#0B66B0") && await p.getAttribute('[data-color="ocean"]', "aria-pressed") === "true", "Ocean changes the app's colour");
  await p.click('button[data-sky="auto"]'); await p.selectOption("#lkCity", "del"); await settle(p); ok(await p.evaluate(() => { const l = JSON.parse(localStorage.getItem("av.look")); return l.sky === "auto" && l.city === "del" && l.color === "ocean"; }), "Follow the sun, and the city, are kept");
  await p.click("#lkCalm"); await settle(p); ok(await p.evaluate(() => document.documentElement.classList.contains("calm") && getComputedStyle(document.querySelector(".nav")).backdropFilter === "none"), "Lighter effects takes the blur away");
  await close(p); }

console.log("Readable on every sky");
{ const p = await open();
  // each card's glass laid over every part of the sky's picture: the words need 4.5 to 1 at least (WCAG AA)
  const low = await p.evaluate(async () => {
    const h = document.documentElement, lum = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
    const rgb = (t) => { const c = document.createElement("canvas").getContext("2d"); c.fillStyle = t; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); }, v = (n) => getComputedStyle(h).getPropertyValue(n).trim(), out = [];
    for (const calm of [false, true]) for (const s of ["dawn", "day", "eve", "night"]) {
      h.dataset.sky = s; h.classList.toggle("calm", calm);
      const [r, g, b, a] = v("--glass").match(/[\d.]+/g).map(Number);
      for (const wide of ["", "-wide"]) { const im = new Image(); im.src = `/sun/hills-${s}${wide}.webp`; await im.decode(); const k = document.createElement("canvas"); k.width = 24; k.height = 48; const c = k.getContext("2d"), gr = c.createLinearGradient(0, 0, 0, 48); for (const [, col, at] of [...getComputedStyle(document.querySelector(`#sky .k.${s}`)).backgroundImage.matchAll(/(rgb\([^)]*\))(?: ([\d.]+)%)?/g)]) gr.addColorStop((+(at ?? 0)) / 100, col); c.fillStyle = gr; c.fillRect(0, 0, 24, 48); c.drawImage(im, 0, 0, 24, 48); const d = c.getImageData(0, 0, 24, 48).data;
        for (const t of ["--ink", "--muted", "--neg", "--pos", "--warn"]) { const l = lum(rgb(v(t))); let min = 99; for (let i = 0; i < d.length; i += 4) { const x = lum([r * a + d[i] * (1 - a), g * a + d[i + 1] * (1 - a), b * a + d[i + 2] * (1 - a)]); min = Math.min(min, (Math.max(x, l) + 0.05) / (Math.min(x, l) + 0.05)); } if (min < 4.5) out.push(`${t} on ${s}${wide}${calm ? ", lighter effects" : ""}: ${min.toFixed(2)}`); } } }
    return out; });
  ok(!low.length, `every word on a card has enough contrast, on all four skies${low.length ? `:\n    ${low.join("\n    ")}` : ""}`); await close(p); }

console.log("On a laptop");
{ const p = await open({ w: 1280, h: 800, mouse: true });
  const go = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await settle(p, 500); };
  // a card without a heading (Hide details in a file) goes by its first words
  await go("#/docs"); const at = () => p.evaluate(() => [...document.querySelectorAll(".s-cols > div")].map((c) => [...c.children].map((e) => (e.querySelector("h2,h3,.sh") ?? e.querySelector("b") ?? e).textContent.trim())));
  const a = await at(); ok(a.length === 2 && a.every((c) => c.length), "cards stand in two columns");
  await p.setViewportSize({ width: 700, height: 800 }); await settle(p); const one = await p.evaluate(() => [...document.querySelectorAll("#main .s-sec")].map((e) => (e.querySelector("h2,h3,.sh") ?? e.querySelector("b") ?? e).textContent.trim()));
  const want = []; for (let i = 0; i < Math.max(a[0].length, a[1].length); i++) want.push(...[a[0][i], a[1][i]].filter((x) => x !== undefined));
  ok(!(await p.$(".s-cols")) && one.length === want.length && one.join() === want.join(), `narrower: one column again, in the same order (${one.join(", ")})`);
  await p.setViewportSize({ width: 1280, height: 800 }); await settle(p); ok(JSON.stringify(await at()) === JSON.stringify(a), "…and each card back on its side");
  await go("#/money/home"); await p.click('#subnav [data-sub="money:tue"]'); await settle(p, 500); ok(await p.evaluate(() => document.querySelector("#subnav .on")?.dataset.sub === "money:tue" && location.hash === "#/money/tue"), "Money's tabs have Pay by Tuesday, lit when open");
  const bad = []; for (const h of ["#/today", "#/money/home", "#/money/plan", "#/habits", "#/docs", "#/household/due", "#/calendar", "#/settings"]) { await go(h); const v = await p.evaluate(() => { const vis = (e) => e && e.getClientRects().length > 0, s = document.querySelector("#searchBtn"), f = [...document.querySelectorAll(".fab,.hbadd,.hhfab")].filter(vis); if (!vis(s) || f.length !== 1) return `search ${vis(s)}, ${f.length} Add`; const A = s.getBoundingClientRect(), B = f[0].getBoundingClientRect(); return A.right <= B.left && Math.abs(A.top - B.top) < 2 && B.right <= innerWidth ? "" : `${A.right} ${B.left} ${A.top} ${B.top}`; }); if (v) bad.push(`${h}: ${v}`); }
  ok(!bad.length, `Search and one Add at the top right of every page${bad.length ? `: ${bad.join("; ")}` : ""}`); await close(p); }

console.log("Unlocking");
{ const p = await open();
  const v = await p.evaluate(() => { const l = document.createElement("div"); l.id = l.className = "lock"; document.body.append(l); const s = document.querySelector("#sky"), r = s.getBoundingClientRect(), k = getComputedStyle(s.querySelector(".k.night"));
    const o = { above: getComputedStyle(s).zIndex, lock: getComputedStyle(l).zIndex, full: r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight, solid: k.opacity === "1" && !/rgba|transparent/.test(k.backgroundImage) && getComputedStyle(s).opacity === "1", top: document.elementsFromPoint(innerWidth / 2, innerHeight / 2)[0] === l };
    s.remove(); o.bare = getComputedStyle(l).backgroundColor; l.remove(); return o; });
  ok(v.above === "49" && v.lock === "50" && v.full && v.solid && v.top && v.bare === "rgb(154, 102, 210)", `nothing of the app shows behind the lock, with or without the sky`); await close(p); }

console.log("The living sky");
{ const p = await open({ look: { sky: "day" } });
  const state = () => p.evaluate(() => { const a = document.getAnimations().filter((x) => x instanceof CSSAnimation && x.effect?.target?.closest?.("#sky") && x.playState === "running").length; return { a, cloud: document.querySelector("#sky .cw i").getBoundingClientRect().left, under: getComputedStyle(document.querySelector("#sky")).pointerEvents, z: getComputedStyle(document.querySelector("#sky")).zIndex }; });
  await p.emulateMedia({ reducedMotion: "no-preference" }); await settle(p, 200); const a = await state(); await p.waitForTimeout(700); const b = await state();
  ok(a.a > 0 && b.cloud < a.cloud && b.under === "none" && b.z === "-1", "the clouds drift, behind the page, and taps go through");
  await p.emulateMedia({ reducedMotion: "reduce" }); await settle(p, 200); ok((await state()).a === 0, "nothing moves when the phone has animations off");
  await p.emulateMedia({ reducedMotion: "no-preference" }); await p.evaluate(() => document.documentElement.classList.add("calm")); await settle(p, 200); ok((await state()).a === 0, "nor with Lighter effects"); await close(p); }

console.log("Every screen size, text size and sky");
/** What's cut off, too wide, behind the bar at the end of the page, too small to tap, or hard to read against what's behind it. */
const faults = (W) => {
  const out = [], name = (e) => `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(" ")[0]} "${(e.innerText ?? "").trim().slice(0, 24)}"`;
  if (document.scrollingElement.scrollWidth > W + 1) out.push(`the page is ${document.scrollingElement.scrollWidth} wide`);
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; };
  for (const e of document.querySelectorAll("#main *, #nav *, .top *")) { if (!shown(e) || e.closest("svg,.s-lotus,.s-pic")) continue; const r = e.getBoundingClientRect();
    if (r.right > W + 1 || r.left < -1) out.push(`off the side: ${name(e)}`);
    if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth && /hidden|clip/.test(getComputedStyle(e).overflowX)) out.push(`cut off: ${name(e)}`);
    if (e.matches(".s-card, .s-chip, .btn, .tab") && [...e.querySelectorAll("*")].some((c) => shown(c) && !c.closest("svg,.s-pic") && (c.getBoundingClientRect().right > r.right + 1 || c.getBoundingClientRect().left < r.left - 1))) out.push(`sticks out of ${name(e)}`); }
  for (const e of document.querySelectorAll("#main :is(button,a), #nav a, .top :is(button,a), #sunAdd")) { if (!shown(e)) continue; const r = e.getBoundingClientRect(), a = getComputedStyle(e, "::after"), g = a.position === "absolute" && a.content !== "none" ? -2 * Math.min(0, parseFloat(a.top) || 0) : 0; if (Math.max(r.height + g, 0) < 39.5) out.push(`small to tap (${r.width | 0}×${r.height | 0}): ${name(e)}`); }
  return [...new Set(out)];
};
const SIZES = [["small phone", { w: 320, h: 640 }], ["360 phone", { w: 360, h: 780 }], ["phone", {}], ["big phone", { w: 430, h: 932 }], ["foldable, open", { w: 673, h: 841 }], ["tablet", { w: 800, h: 1280 }], ["laptop", { w: 1280, h: 800, mouse: true }], ["desktop", { w: 1920, h: 1080, mouse: true }], ["sideways", { w: 844, h: 390 }],
  ["small text", { text: 0.85 }], ["large text", { text: 1.3 }], ["Dad's text", { text: 1.5 }], ["largest text", { text: 2 }], ["small phone, large text", { w: 320, h: 640, text: 1.3 }], ["small phone, largest text", { w: 320, h: 640, text: 2 }]];
for (const [n, o] of SIZES) { const p = await open({ ...o, look: { sky: "auto" } }); await p.evaluate(MORE_DATA); await settle(p, 500); const f = await p.evaluate(faults, o.w ?? 393);
  // the last card clears the bar once scrolled to the end
  await p.evaluate(() => scrollTo(0, 1e6)); await settle(p, 150); const end = await p.evaluate(() => { const l = [...document.querySelectorAll(".s-card")].map((e) => e.getBoundingClientRect().bottom).sort((a, b) => b - a)[0], b = document.querySelector("#nav").getBoundingClientRect(); return b.width === 0 || b.height > innerHeight * 0.7 || l <= b.top + 1; });
  await p.screenshot({ path: `${OUT}/size-${n.replace(/\W+/g, "-")}.png` });
  ok(!f.length && end, `Home on ${n}${f.length ? `:\n    ${f.slice(0, 6).join("\n    ")}` : ""}${end ? "" : ": the last card is behind the bar"}`); await close(p); }
ok(!errors.length, `no errors${errors.length ? ": " + [...new Set(errors)].join(" | ") : ""}`);
await browser.close(); server.close();
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log("sunflow: all good");
