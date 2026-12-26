// The new look's pages against today's (redesign, Part 2 on, 24 Dec 2026): on every page, the same amounts and the same words, and
// everything that can be tapped or filled in is still there; nothing is left outside a card on the sky; on every size of screen
// nothing is cut off. (What the buttons do is checked by the page checks run with the new look on: e2e.mjs --sun.)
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
import { readdir } from "node:fs/promises";
const seed = {}; for (const f of await readdir("test-results/seed").catch(() => [])) for (const [c, l] of Object.entries(JSON.parse(await readFile(`test-results/seed/${f}`, "utf8")))) if (!["txns", "accounts", "categories", "recurring", "goals", "loans", "holdings", "settings", "payers", "snaps", "trades", "views", "propItems"].includes(c)) (seed[c] ??= []).push(...l);
seed.famDays = [{ id: "fd1", kind: "birthday", name: "Amma", date: "1958-08-14", tithi: { m: 4, t: 6 }, byDate: true, byTithi: true, before: 2 }];
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile(process.env.EXPORT ?? "tests/fixtures/sample-export.json"));
  if (url === "/seed.json") return res.end(JSON.stringify(seed));
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(enlarge(harness));
  if (url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
  const file = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, ""));
  try { const b = await readFile(file); res.writeHead(200, { "content-type": T[extname(file)] ?? "application/octet-stream" }).end(file.endsWith(".css") ? enlarge(b.toString("utf8")) : b); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/shell.html`, browser = await chromium.launch();
let failed = 0; const errors = [];
const ok = (c, what) => { if (c) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what}`); } };
// a bank that runs short, so there's something to move; a card bill; big bills; many payments
const MORE_DATA = () => {
  const t = new Date(), d = (n = 0) => { const x = new Date(t.getFullYear(), t.getMonth(), t.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const cat = FAKE.all("categories").find((c) => c.kind !== "income"), main = FAKE.all("accounts").find((a) => a.type === "bank");
  FAKE.writeMany([{ c: "accounts", id: "sav9", r: { id: "sav9", name: "Savings", type: "bank", opening: 90000000, reserve: true } },
    { c: "goals", id: "gl1", r: { id: "gl1", name: "Holiday", target: 20000000, by: `${t.getFullYear() + 1}-06` } }, { c: "holdings", id: "hd1", r: { id: "hd1", name: "Index fund", type: "Mutual Fund", invested: 5000000, value: 6200000 } },
    { c: "recurring", id: "yb1", r: { id: "yb1", name: "Car insurance", type: "expense", amount: 1500000, freq: "yearly", start: d(70).slice(0, 7), day: +d(70).slice(8), accountId: main.id, categoryId: cat.id } },
    ...[1, 2, 3, 4, 5].map((n) => ({ c: "recurring", id: `rb${n}`, r: { id: `rb${n}`, name: `Bill ${n}`, type: "expense", amount: 9000000 + n * 12345, freq: "monthly", start: d(n % 3).slice(0, 7), day: +d(n % 3).slice(8), accountId: main.id, categoryId: cat.id } }))]);
};
/** [name, address, taps]. "also": the new look's page of its own that holds the rest of it. */
const PAGES = [
  ["Money", "#/money/home", [], { also: "#/money/tue" }], ["Entries", "#/money/activity", []],
  ...["overview", "banks", "invest", "loans", "props"].map((k) => [`Accounts, ${k}`, "#/money/accounts", [`[data-acct="${k}"]`]]),
  ...["month", "regular", "cashflow", "goals"].map((k) => [`Plan, ${k}`, "#/money/plan", [`[data-pt="${k}"]`]]),
  ...["month", "trends", "year", "tax", "home"].map((k) => [`Insights, ${k}`, "#/money/insights", [`[data-ins="${k}"]`]]),
  ["Advisor", "#/money/advisor", []], ["A loan", "#/money/accounts", ['[data-acct="loans"]', "#view [data-loan]"]], ["A property", "#/money/accounts", ['[data-acct="props"]', "#view .pcard"]], ["Money settings", "#/money/more", []],
  ["Habits", "#/habits", [], { said: ["today"] }], ["A habit", "#/habits", ["[data-habit] .t"]], ["Documents", "#/docs", []], ["A property's papers", "#/docs", [".row[data-owner]"]], ["A heading's papers", "#/docs", [".dhl"]], ...["due", "appl", "veh", "lists"].map((k) => [`Household, ${k}`, `#/household/${k}`, []]),
  ["Records", "#/records", []], ["Places", "#/records/places", []], ["Calendar", "#/calendar", []], ["Family", "#/family", []], ["Profile", "#/profile", []], ["Search", "#/search", []], ["Health", "#/health", []],
  ["Settings", "#/settings", [], { said: ["try", "documents", "more"] }], ["Settings, backup", "#/settings/bk", []], ["Settings, your data", "#/settings/data", []], ["Settings, About", "#/settings/about", []], ["Help", "#/help", []], ["A help page", "#/help/plan", [], { said: ["help"] }], ["Everything", "#/more", [], { said: ["more"] }],
  ["Admin", "#/settings/admin", []], ...["acct", "claude", "free", "drive", "err", "health", "key"].map((k) => [`Admin, ${k}`, `#/settings/admin/${k}`, []]),
];
async function open(o = {}) {
  textScale = o.text ?? 1;
  const ctx = await browser.newContext({ viewport: { width: o.w ?? 393, height: o.h ?? 852 }, hasTouch: (o.w ?? 393) < 900, reducedMotion: "reduce" });
  if (o.look) await ctx.addInitScript((l) => localStorage.setItem("av.look", JSON.stringify(l)), { on: true, sky: "dawn", color: "rose", city: "blr", calm: false, ...o.look });
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${base}#/today`); await p.waitForSelector("#main *", { timeout: 20000 }); await p.evaluate(MORE_DATA); await p.evaluate(() => { localStorage.setItem("av.own.u1", "1"); CTX.session = { uid: "u1", home: "u1" }; CTX.store.own ??= () => []; }); await p.waitForTimeout(400);
  return p;
}
async function show(p, hash, taps) {
  await p.evaluate((h) => { location.hash = "#/search"; location.hash = h; }, hash); await p.waitForTimeout(hash.includes("money") ? 350 : 250);
  for (const t of taps) { await p.locator(t).first().click({ timeout: 4000 }); await p.waitForTimeout(250); }
}
const facts = (p) => p.evaluate(() => {
  const r = document.querySelector(document.body.dataset.mod === "money" ? "#moneyView #view" : "#main"), t = r.innerText;
  const act = (e) => [...e.attributes].filter((a) => /^data-(?!n$|title|ci|ch|note)|^(id|href)$/.test(a.name)).map((a) => `${a.name}=${a.value.replace(/^m[a-z0-9]{12,15}$/, "*")}`).join(" ");
  return { money: (t.match(/[₹$][\d,]*\d(\.\d+)?[LkC]?r?/g) ?? []).sort(), acts: [...new Set([...r.querySelectorAll("a,button,input,select,textarea,summary,[role=button],[data-ci]")].map(act).filter(Boolean))].sort(),
    words: [...new Set(t.toLowerCase().match(/[a-z]{3,}/g) ?? [])].sort(), loose: [...r.querySelectorAll("*")].filter((e) => [...e.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim()) && e.getClientRects().length && !e.closest(".s-sec,.s-card,.s-bar,.fab,.hhfab,.hbadd,.bulkbar,.toast,.s-title")).map((e) => `${e.tagName}.${e.className} "${e.textContent.trim().slice(0, 30)}"`),
    empty: [...r.querySelectorAll(".s-sec,.s-card")].filter((e) => e.getClientRects().length && !e.innerText.trim() && !e.querySelector("svg,canvas,input,img")).length }; });
const only = process.env.ONLY ?? "", LIST = PAGES.filter(([n]) => n.includes(only));
console.log("The same on every page");
{ const a = await open(), b = await open({ look: {} });
  for (const [name, hash, taps, x = {}] of LIST) {
    await show(a, hash, taps); const o = await facts(a); await show(b, hash, taps); let n = await facts(b);
    if (x.also) { await show(b, x.also, []); const m = await facts(b); const set = (k) => [...new Set([...n[k], ...m[k]])].sort(); n = { money: set("money"), acts: set("acts"), words: set("words"), loose: [...n.loose, ...m.loose], empty: n.empty + m.empty }; o.money = [...new Set(o.money)]; }
    const miss = (k) => o[k].filter((v) => !n[k].includes(v)), m = x.also ? miss("money") : JSON.stringify(o.money) === JSON.stringify(n.money) ? [] : [...miss("money"), `${o.money.length} and ${n.money.length}`], c = miss("acts").filter((v) => !(x.gone ?? []).some((g) => v.includes(g))), w = miss("words").filter((v) => !(x.said ?? ["until", "balance", "track", "tuesday", "auto"]).includes(v));
    ok(!m.length && !c.length && !w.length && !n.loose.length && !n.empty, `${name}: ${o.money.length} amounts, ${o.acts.length} things to tap${m.length ? `\n    amounts: ${m.slice(0, 8).join(" ")}` : ""}${c.length ? `\n    can't be tapped: ${c.slice(0, 8).join(" | ")}` : ""}${w.length ? `\n    words gone: ${w.slice(0, 12).join(" ")}` : ""}${n.loose.length ? `\n    not on a card: ${n.loose.slice(0, 5).join(" | ")}` : ""}${n.empty ? `\n    ${n.empty} empty cards` : ""}`);
  }
  await a.context().close(); await b.context().close(); }

console.log("Nothing cut off, on any screen");
const faults = (W) => {
  const out = [], r = document.querySelector(document.body.dataset.mod === "money" ? "#moneyView #view" : "#main"), name = (e) => `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(" ").slice(0, 2).join(".")} "${(e.innerText ?? "").trim().slice(0, 24)}"`;
  const shown = (e) => { const q = e.getBoundingClientRect(); return q.width > 1 && q.height > 1 && getComputedStyle(e).visibility !== "hidden"; };
  const slides = (e) => { for (let x = e; x && x !== r; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth) return true; return false; };
  for (const e of r.querySelectorAll("*")) { if (e.closest("svg,.s-pic,select,.fab,.hhfab,.hbadd") || !shown(e) || slides(e)) continue; const q = e.getBoundingClientRect(), c = getComputedStyle(e);
    if (q.right > W + 1 || q.left < -1) out.push(`off the side: ${name(e)}`);
    if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth && /hidden|clip/.test(c.overflowX) && (e.innerText ?? "").trim()) out.push(`cut off: ${name(e)}`);
    if (e.matches(".btn,button,.chip,.pill,.tile,.s-sec,.s-card") && [...e.querySelectorAll("*")].some((k) => shown(k) && !k.closest("svg,.s-pic,.fab,.hhfab,.hbadd") && !slides(k) && (k.getBoundingClientRect().right > q.right + 2 || k.getBoundingClientRect().left < q.left - 2))) out.push(`sticks out of ${name(e)}`); }
  // words closer than 6 px to the edge of a rounded card or bar that clips (Admin's rows, a card's "Unbilled": 24 Dec 2026)
  for (const b of r.querySelectorAll("*")) { const c = getComputedStyle(b); if (!shown(b) || !/hidden|clip|auto/.test(c.overflowX) || parseFloat(c.borderTopLeftRadius) < 14 || b.closest(".cmgrid,.heat") || b.scrollWidth > b.clientWidth + 2 && /auto/.test(c.overflowX)) continue; const q = b.getBoundingClientRect();
    for (const e of b.querySelectorAll("*")) if (shown(e) && !e.closest("svg,.s-pic,select,details:not([open]) > :not(summary)") && !slides(e) && [...e.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim())) { const g = document.createRange(); g.selectNodeContents(e); const k = g.getBoundingClientRect(); if (k.width && (k.left < q.left + 6 || k.right > q.right - 6)) { out.push(`at the edge of its card: ${name(e)}`); break; } } }
  return [...new Set(out)]; };
const SIZES = [["small phone", { w: 320, h: 640 }], ["phone", {}], ["phone, large text", { text: 1.3 }], ["Dad's text", { text: 1.5 }], ["small phone, largest text", { w: 320, h: 640, text: 2 }], ["foldable, open", { w: 673, h: 841 }], ["tablet", { w: 800, h: 1280 }], ["sideways", { w: 844, h: 390 }], ["laptop", { w: 1280, h: 800 }]];
for (const [sz, o] of SIZES.filter(([n]) => !process.env.SIZE || n === process.env.SIZE)) { const p = await open({ ...o, look: {} }), bad = [];
  for (const [name, hash, taps, x = {}] of LIST) for (const h of [hash, ...(x.also ? [x.also] : [])]) { await show(p, h, h === hash ? taps : []); const f = await p.evaluate(faults, o.w ?? 393); if (f.length) bad.push(`${name}: ${f.slice(0, 3).join(" | ")}`); }
  ok(!bad.length, `${sz}: ${LIST.length} pages${bad.length ? `\n    ${bad.join("\n    ")}` : ""}`); await p.context().close(); }
if (!only) { console.log("Money's details (owner, 24 Dec 2026)");
  for (const [sz, o] of [["phone", { w: 360, h: 800 }], ["Dad's text", { text: 1.5 }], ["laptop", { w: 1280, h: 800 }]]) { const p = await open({ ...o, look: {} }), px = (q) => p.evaluate((x) => { const e = document.querySelector(x); return e ? parseFloat(getComputedStyle(e).fontSize) : 0; }, q);
    await show(p, "#/money/plan", []); const top = await px("#subnav .stab span"), sub = await px("#view .seg button");
    ok(top > 0 && Math.abs(top - sub) < 0.3 && await p.evaluate(() => [...document.querySelectorAll("#subnav .stab")].filter((e) => e.getClientRects().length).every((e) => e.querySelector("svg").getBoundingClientRect().width >= 18)), `${sz}: the tabs have icons, and the same size of name as the pages inside (${top.toFixed(1)}, ${sub.toFixed(1)})`);
    await show(p, "#/money/activity", []); await p.click(".txdots summary"); await p.waitForTimeout(150);
    ok(await p.evaluate(() => [..."Sel Clean".split(" ")].every((k) => { const q = document.querySelector(`#tx${k}`).getBoundingClientRect(), e = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return e?.closest(`#tx${k}`); })), `${sz}: Entries' ⋯ opens, with Select and Clean up in reach`);
    ok(await p.evaluate(() => /svg/.test(getComputedStyle(document.querySelector("#txq")).backgroundImage)), `${sz}: its search box has the glass`);
    await show(p, "#/money/accounts", ['[data-acct="banks"]']); const off = await p.evaluate(() => { const at = (r) => [...r.querySelectorAll(".cv")].map((e) => Math.round(e.getBoundingClientRect()[document.documentElement.classList.contains("big") ? "left" : "right"])).join(); const l = [...document.querySelectorAll(".cct .cchd,.cct .ccr")].map(at); return l.length > 1 && l.every((x) => x === l[0]) ? "" : l.join(" | "); });
    ok(!off, `${sz}: a card's bill due and unbilled stand under their headings ${off}`); await p.context().close(); } }
ok(!errors.length, `no errors${errors.length ? ": " + [...new Set(errors)].join(" | ") : ""}`);
await browser.close(); server.close();
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log("skyflow: all good");
