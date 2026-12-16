// A tour of every screen at phone size, light and dark, for looking at (not part of npm run check):
// the real shell over the sample data, a signed-in owner, and a stub for the private space's cloud (pv-stub.ts).
// Screenshots go to test-results/tour/; anything that scrolls sideways or throws is listed at the end.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, mkdir, rm } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const stub = resolve("tests/e2e/pv-stub.ts");
const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022", define: { __HEALTH__: "true" },
  plugins: [{ name: "pv", setup(b) { b.onResolve({ filter: /private\.ts$/ }, (a) => (/core/.test(a.path) || a.importer.includes("/core/") ? { path: stub } : undefined)); } }] })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>');
const seedDir = "test-results/seed", seed = {};
try { for (const f of (await import("node:fs")).readdirSync(seedDir)) for (const [c, l] of Object.entries(JSON.parse(await readFile(join(seedDir, f), "utf8")))) if (!["txns", "accounts", "categories", "recurring", "goals", "loans"].includes(c)) (seed[c] ??= []).push(...l); } catch { /* no seed */ }
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/seed.json") return res.end(JSON.stringify(seed));
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/" || url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
  try { res.writeHead(200, { "content-type": T[extname(url)] ?? "application/octet-stream" }).end(await readFile(join("dist", normalize(url)))); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/shell.html`;
const OUT = "test-results/tour"; await rm(OUT, { recursive: true, force: true }); await mkdir(OUT, { recursive: true });
const ONLY = process.env.TOUR ? new RegExp(process.env.TOUR) : null;

const click = (sel) => async (p) => { await p.click(sel, { timeout: 4000 }); await p.waitForTimeout(500); };
const S = [
  ["today", "#/today"], ["money-home", "#/money/home"], ["money-hero-sheet", "#/money/home", click("#moneyView #heroMore")],
  ["money-tx", "#/money/activity"], ["money-tx-more", "#/money/activity", click("#moneyView #txMoreSum")], ["money-tx-filter", "#/money/activity", click("#moneyView #txFilters")],
  ["money-plan", "#/money/plan"], ["money-accounts", "#/money/accounts"], ["money-loans", "#/money/accounts", click('#moneyView [data-acct="loans"]')],
  ["money-loan", "#/money/accounts", async (p) => { await click('#moneyView [data-acct="loans"]')(p); await click("#moneyView [data-loan]")(p); }],
  ["money-insights", "#/money/insights"], ["money-advisor", "#/money/advisor"], ["money-more", "#/money/more"],
  ...["setup", "payers", "reminders", "tags", "expense", "income", "safety"].map((k) => [`money-more-${k}`, `#/money/more/${k}`]),
  ["calendar", "#/calendar"], ["calendar-days", "#/calendar", click('[data-ctab="days"]')], ["docs", "#/docs"], ["habits", "#/habits"], ["health", "#/health"],
  ["household-due", "#/household/due"], ["household-appl", "#/household/appl"], ["household-veh", "#/household/veh"], ["household-lists", "#/household/lists"],
  ["family", "#/family"], ["profile", "#/profile"], ["help", "#/help"], ["search", "#/search"], ["activity", "#/activity"], ["plans", "#/plans"], ["more", "#/more"],
  ["settings", "#/settings"], ...["about", "data", "acc", "sec", "plan", "req", "bk", "sk", "admin"].map((k) => [`settings-${k}`, `#/settings/${k}`]),
  ...["acct", "claude", "free", "drive", "pv", "err", "health", "use"].map((k) => [`admin-${k}`, `#/settings/admin/${k}`]),
  ["admin-use-end", "#/settings/admin/use", async (p) => { await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(300); }],
  ["today-habits", "#/today", async (p) => { await p.evaluate(() => document.querySelector("#tdH")?.scrollIntoView()); await p.waitForTimeout(200); }],
  ["rc-names", "#/records"], ["rc-history", "#/records/me/h/h3", async (p) => { await p.evaluate(() => document.querySelector(".rcfall")?.scrollIntoView()); await p.waitForTimeout(200); }], ["rc-me", "#/records/me"], ["rc-details", "#/records/me/h/h1"], ["rc-values", "#/records/me/h/h2"], ["rc-field", "#/records/me/f/f2"],
  ["rc-routine", "#/records/me/h/h3"], ["rc-events", "#/records/me/h/h4"], ["rc-files", "#/records/me/h/h5"], ["rc-list", "#/records/me/h/h6"],
  ["rc-timeline", "#/records/me/timeline"], ["rc-summary", "#/records/me/summary"], ["rc-places", "#/records/places"],
  ["settings-export", "#/settings/data", click("#dlMine")], ["settings-agree", "#/settings/agree"], ["settings-delete", "#/settings/acc", click("#acDel")], ["settings-privacy", "#/settings", async (p) => { await p.evaluate(() => document.querySelector("#findRow")?.scrollIntoView()); await p.waitForTimeout(300); }],
  ["rc-add-head", "#/records/me", click("#rcAddHead")], ["rc-add-field", "#/records/me/h/h1", click("#rcAddField")], ["rc-item", "#/records/me/h/h3", click('[data-item="i1"]')],
  ["rc-event", "#/records/me/h/h4", click('[data-event="e1"]')], ["rc-doc", "#/records/me/h/h5", click('[data-doc="d1"]')], ["rc-value", "#/records/me/h/h1", click('[data-field="f1"]')],
  ["pv-pin", "#/private", null, { pin: true, open: false, active: "" }], ["pv-list", "#/private", null, { pin: true, open: true, active: "" }],
  ["pv-settings", "#/private", click("#pvSet"), { pin: true, open: true, active: "" }],
  ["pv-drive", "#/private", async (p) => { await click("#pvSet")(p); await click("#pvDrive")(p); }, { pin: true, open: true, active: "" }],
  ["pv-word", "#/private", async (p) => { await click("#pvSet")(p); await click("#pvWordCh")(p); }, { pin: true, open: true, active: "" }],
  ["pv-chat", "#/private", null, { pin: true, open: true, active: "r1" }], ["pv-menu", "#/private", click("#pvMenu"), { pin: true, open: true, active: "r1" }],
  ["pv-people", "#/private", async (p) => { await click("#pvMenu")(p); await click("#pvRoomSet")(p); }, { pin: true, open: true, active: "r1" }],
  ["pv-media", "#/private", async (p) => { await click("#pvMenu")(p); await click("#pvMedia")(p); }, { pin: true, open: true, active: "r1" }],
  ["pv-search", "#/private", async (p) => { await click("#pvMenu")(p); await click("#pvFind")(p); }, { pin: true, open: true, active: "r1" }],
  ["pv-new", "#/private", click("#pvNewChat"), { pin: true, open: true, active: "" }],
  ["pv-media-chat", "#/private", async (p) => { await p.evaluate(() => { document.querySelector('[data-item="i1"]')?.scrollIntoView({ block: "start" }); }); }, { pin: true, open: true, active: "r1", media: true }],
];

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const problems = [];
for (const scheme of ["light", "dark"]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, hasTouch: true, isMobile: true });
  await ctx.addInitScript(() => { try { localStorage.setItem("av.own.own1", "1"); localStorage.setItem("av.admin.more", "1"); } catch { /* */ } });
  // Admin › Firebase usage with made-up counts (12 Dec 2026)
  await ctx.addInitScript(() => {
    const days = [];
    for (let d = 1; d <= 12; d++) days.push({ day: `2026-12-${String(d).padStart(2, "0")}`, reads: [21e3, 34e3, 18e3, 62e3, 29e3, 31e3, 44e3, 27e3, 71e3, 33e3, 25e3, 12e3][d - 1], writes: 3000 + d * 400, deletes: 200 + d * 30, calls: 140 + d * 9 });
    window.AV_USAGE = { at: Date.now(), month: "2026-12", days, ai: { asks: 37, inTok: 412000, outTok: 61000, cacheRead: 980000, cacheWrite: 120000 }, err: "", errCode: "" };
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push(`${scheme}: error ${String(e).slice(0, 160)}`));
  await page.goto(`${base}#/today`); await page.waitForTimeout(2500);
  await page.evaluate(() => { window.CTX.session = { uid: "own1", home: "own1", dek: null, mode: "passphrase" }; });
  // Records, typed in (11 Dec 2026)
  await page.evaluate(() => {
    const W = (c, r) => ({ c, id: r.id, r });
    window.FAKE.writeMany([
      W("rcNames", { id: "me", name: "Me", order: 0 }), W("rcNames", { id: "dad", name: "Dad", order: 1 }),
      W("rcHeads", { id: "h1", who: "me", title: "About me", kind: "details", order: 0 }), W("rcHeads", { id: "h2", who: "me", title: "Parameters", kind: "values", order: 1, sum: 1 }),
      W("rcHeads", { id: "h3", who: "me", title: "Daily items", kind: "routine", order: 2, sum: 1 }), W("rcHeads", { id: "h4", who: "me", title: "Visits", kind: "events", order: 3 }),
      W("rcHeads", { id: "h5", who: "me", title: "Reports", kind: "files", order: 4 }), W("rcHeads", { id: "h6", who: "me", title: "Things to avoid", kind: "list", order: 5, sum: 1 }),
      W("rcFields", { id: "f1", head: "h1", label: "Date of birth", type: "date", sum: 1 }), W("rcFields", { id: "f3", head: "h1", label: "Gender", type: "choice", options: ["Male", "Female"] }),
      W("rcFields", { id: "f4", head: "h1", label: "Weight", type: "number", unit: "kg", hist: 1, sum: 1 }),
      W("rcFields", { id: "f2", head: "h2", label: "HbA1c", type: "number", unit: "%", hist: 1, lo: 4, hi: 5.6 }), W("rcFields", { id: "f5", head: "h2", label: "Haemoglobin", type: "number", unit: "g/dL", hist: 1, lo: 13, hi: 17 }),
      W("rcVals", { id: "f1", field: "f1", v: "1988-03-04", date: "2026-12-01" }), W("rcVals", { id: "f3", field: "f3", v: "Male", date: "2026-12-01" }),
      W("rcVals", { id: "v1", field: "f4", v: 80.2, date: "2026-10-01" }), W("rcVals", { id: "v2", field: "f4", v: 78.4, date: "2026-12-01" }),
      W("rcVals", { id: "v3", field: "f2", v: 5.6, date: "2026-03-03" }), W("rcVals", { id: "v4", field: "f2", v: 5.9, date: "2026-08-01" }), W("rcVals", { id: "v5", field: "f2", v: 6.1, date: "2026-12-02", src: "d1" }),
      W("rcVals", { id: "v6", field: "f5", v: 14.2, date: "2026-12-02" }),
      W("rcItems", { id: "i1", head: "h3", label: "Item A 500", slots: ["Morning", "After lunch", "Night"], icon: "💊", from: "2026-12-02", left: 28, leftOn: "2026-12-02", alert: 5, habit: "hb1", by: "e1" }),
      W("habits", { id: "hb1", name: "Item A 500", kind: "amount", target: 3, unit: "times", start: "2026-12-02" }), W("habitLog", { id: "hb1_" + new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10), h: "hb1", d: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10), v: 1 }),
      W("rcItems", { id: "i2", head: "h3", label: "Item C", slots: ["Night"], from: "2026-08-01", stopped: "2026-12-02" }),
      W("rcLog", { id: "l1", item: "i1", date: "2026-12-02", what: "start", by: "e1", sum: "Morning, Night · from 2 Dec · 30 left" }),
      W("rcLog", { id: "l4", item: "i1", date: "2026-12-08", what: "change", ch: [{ k: "Times changed", a: "Morning, Night", b: "Morning, After lunch, Night" }, { k: "End date set", a: "none", b: "31 Dec" }] }),
      W("rcLog", { id: "l5", item: "i1", date: "2026-12-05", what: "change", ch: [{ k: "Renamed", a: "Item A", b: "Item A 500" }] }), W("rcLog", { id: "l2", item: "i2", date: "2026-12-02", what: "stop", by: "e1" }), W("rcLog", { id: "l3", item: "i2", date: "2026-08-01", what: "start" }),
      W("rcPlaces", { id: "p1", name: "Sunrise Clinic, Dr Rao", phone: "080 4000 0000", address: "12 MG Road" }),
      W("rcEvents", { id: "e1", head: "h4", title: "Dr Rao – review", date: "2026-12-02", place: "p1", notes: "Partial tear. Physio 3×/week.", next: "2027-01-20", nextWhat: "Follow-up" }),
      W("rcEvents", { id: "e2", head: "h4", title: "First visit", date: "2026-11-15", place: "p1", notes: "Asked for a scan and a test." }),
      W("rcDocs", { id: "d1", head: "h5", title: "Test, December", date: "2026-12-02", place: "p1" }),
      W("rcList", { id: "a1", head: "h6", label: "Item X", note: "rash" }),
    ]);
  });
  for (const [name, hash, act, pv] of S) {
    if (ONLY && !ONLY.test(name)) continue;
    await page.evaluate(([h, st]) => { const md = document.querySelector("#mvLayer #modal"); if (md) md.innerHTML = ""; if (st) Object.assign(window.PV, st); location.hash = "#/today"; return new Promise((r) => setTimeout(() => { location.hash = h; setTimeout(r, 900); }, 60)); }, [hash, pv ?? null]);
    if (act) await act(page).catch((e) => problems.push(`${scheme} ${name}: ${e.message.split("\n")[0]}`));
    const side = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 ? document.documentElement.scrollWidth : 0);
    if (side) problems.push(`${scheme} ${name}: scrolls sideways (${side}px)`);
    await page.screenshot({ path: `${OUT}/${scheme}-${name}.png` });
    await page.keyboard.press("Escape").catch(() => {});
  }
  await ctx.close();
}
console.log(problems.length ? problems.join("\n") : "tour: no problems listed");
await browser.close(); server.close();
