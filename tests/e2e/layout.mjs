// Layout check: every page (and the sheets its buttons open) at phone, tablet and laptop widths, on the real
// shell. Reports: the page scrolling sideways, things cut off at the edge, things hidden under the tab bar,
// (what a closed fold holds is skipped); taps smaller than 40px on touch widths, text under 12px. Screenshots go to test-results/layout/.
// Seed data: what the Household, Habits, Documents and Health flows made (they leave it in test-results/seed).
// Fails on: sideways scrolling, things cut off, hidden under the tab bar or the + button, a page that won't open,
// errors. Small taps and small text are listed in test-results/layout/report.json.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const SEED = process.env.AV_SEED ?? "test-results/seed";
const seed = {};
if (SEED) for (const f of await readdir(SEED)) for (const [c, l] of Object.entries(JSON.parse(await readFile(join(SEED, f), "utf8")))) if (!["txns", "accounts", "categories", "recurring", "goals", "loans", "holdings", "settings", "payers", "snaps", "trades", "views", "propItems"].includes(c)) (seed[c] ??= []).push(...l);
// family days for the Calendar page (made up)
seed.famDays = [{ id: "fd1", kind: "birthday", name: "Amma", date: "1958-08-14", tithi: { m: 4, t: 6 }, byDate: true, byTithi: true, before: 2 }, { id: "fd2", kind: "anniversary", name: "Wedding", date: "2014-12-02", tithi: { m: 8, t: 10 }, byDate: true, byTithi: true }, { id: "fd3", kind: "shraddha", name: "Thatha", tithi: { m: 6, t: 24 }, byDate: false, byTithi: true }];
const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>').replace(/<link[^>]*fonts\.g[^>]*>/g, "");
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".wasm": "application/wasm", ".json": "application/json" };
// Bigger phone text (Phase 4, 23 Dec 2026): Android's WebView multiplies every font size by the phone's text size, whatever
// its unit, and line heights set in px. The browser has no such setting, so the served styles and scripts are multiplied.
let textScale = 1;
const enlarge = (t) => { const x = (n) => (n * textScale).toFixed(2); return textScale === 1 ? t : t
  .replace(/(font-size:\s*)([\d.]+)px/g, (_, a, n) => `${a}${x(n)}px`)
  .replace(/(font:[^;}"'`]*?\s|font:)([\d.]+)px(\/([\d.]+)px)?/g, (_, a, n, l, h) => `${a}${x(n)}px${l ? `/${x(h)}px` : ""}`)
  .replace(/font:[^;}"'`]*?(?:calc|min|max|clamp)\([^;}"'`]*/g, (m) => m.replace(/([\d.]+)(px|vw|cqw)\b/g, (_m, n, u) => x(n) + u))
  .replace(/font-size:\s*((?:calc|min|max|clamp)\([^;}]*\))(?=\s*[;}])/g, (_, v) => `font-size:${v.replace(/([\d.]+)(px|vw|cqw)\b/g, (_m, n, u) => x(n) + u)}`)
  .replace(/(line-height:\s*)([\d.]+)px/g, (_, a, n) => `${a}${x(n)}px`); };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/seed.json") return res.end(JSON.stringify(seed));
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(enlarge(harness));
  if (url === "/" || url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
  const file = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, ""));
  try { res.writeHead(200, { "content-type": T[extname(file)] ?? "application/octet-stream" }).end(file.endsWith(".css") ? enlarge(await readFile(file, "utf8")) : await readFile(file)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/shell.html`;
await mkdir("test-results/layout", { recursive: true });

const WIDTHS = [["small phone", 320, 640, true], ["phone", 390, 844, true], ["big phone", 430, 932, true], ["phone landscape", 844, 390, true], ["tablet", 768, 1024, true], ["laptop", 1280, 800, false], ["desktop", 1920, 1080, false],
  ["large text", 393, 851, true, 1.3], ["largest text", 393, 851, true, 2], ["small phone, large text", 320, 640, true, 1.3], ["phone dark", 390, 844, true],
  // the new look (redesign, Part 1, 24 Dec 2026), switched on: every page with its bar, +, colours and top
  ["new look", 360, 780, true, 1, true], ["new look, large text", 393, 851, true, 1.5, true], ["new look, foldable", 673, 841, true, 1, true], ["new look, sideways", 844, 390, true, 1, true], ["new look, laptop", 1280, 800, false, 1, true]];
const PAGES = [["today", "#/today"], ["money home", "#/money/home"], ["money activity", "#/money/activity"], ["money accounts", "#/money/accounts"], ["money plan", "#/money/plan"], ["money insights", "#/money/insights"], ["money advisor", "#/money/advisor"], ["money more", "#/money/more"],
  ["household due", "#/household/due"], ["household appliances", "#/household/appl"], ["household vehicles", "#/household/veh"], ["household lists", "#/household/lists"],
  ["habits", "#/habits"], ["habit page", "#/habits", null, "[data-habit]"], ["health", "#/health"], ["health lab", `#/health/lab/${seed.hlLabs?.[0]?.id}`], ["documents", "#/docs"], ["documents owner", "#/docs", null, ".row[data-owner]"], ["documents heading", "#/docs", null, ".dhl[data-owner]"], ["settings", "#/settings"], ["search", "#/search"], ["calendar", "#/calendar"], ["profile", "#/profile"], ["family", "#/family"], ["help", "#/help"], ["help article", "#/help/plan"], ["help questions", "#/help/faq"], ["help words", "#/help/words"]];

// W is the width that was set: on a phone the browser zooms out to fit a page that's too wide, and innerWidth then says it fits
const audit = ({ touch, W }) => {
  const H = innerHeight, out = { sideways: document.documentElement.scrollWidth > W + 1 ? document.documentElement.scrollWidth : 0, cut: [], under: [], small: [], tiny: [] };
  const vis = (e) => { if (e.checkVisibility && !e.checkVisibility()) return false; const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && +s.opacity !== 0; };
  const scroller = (e) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a); if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) return true; } return false; };
  const name = (e) => `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}${e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : ""} "${(e.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 28)}"`;
  const layer = document.querySelector("#mvLayer #modal > *");
  const root = layer ? document.querySelector("#mvLayer") : document.querySelector("#main") ?? document.body;
  const all = [...root.querySelectorAll("*")].filter(vis);
  for (const e of all) {
    const r = e.getBoundingClientRect();
    if ((r.right > W + 1 || r.left < -1) && !scroller(e)) out.cut.push(`${name(e)} ${Math.round(r.left)}–${Math.round(r.right)}`);
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own && parseFloat(getComputedStyle(e).fontSize) < 12) out.small.push(`${name(e)} ${getComputedStyle(e).fontSize}`);
    // a control's tap area can be bigger than it looks: an invisible ::after laid over it (inset: -10px)
    const grow = (() => { const a = getComputedStyle(e, "::after"); if (a.content === "none" || a.position !== "absolute") return 0; const t = parseFloat(a.top); return t < 0 ? -2 * t : 0; })();
    // …which must belong to the control itself: if it isn't positioned, the area spreads over the whole card (found 23 Dec 2026)
    { const a = getComputedStyle(e, "::after"); if (a.content !== "none" && a.position === "absolute" && e.matches("a[href],button,summary,[role=button]") && getComputedStyle(e).position === "static") out.cut.push(`${name(e)} tap area spreads`); }
    // a checkbox, switch or box inside its label is tapped anywhere on the label
    const lab = e.matches("input") ? e.closest("label") ?? (e.id ? document.querySelector(`label[for="${e.id}"]`) : null) : null;
    const rowTap = e.matches(".t[role=button]") && e.parentElement?.closest("[data-habit],[data-field],[data-place],[data-doc],[data-add]");   // a row's name is its button; the whole row can be tapped
    const big = !!rowTap || !!lab && (() => { const lr = lab.getBoundingClientRect(); return lr.height >= 32 && (lr.height >= 40 || lr.width >= 40); })();
    if (touch && !big && e.matches("a[href],button,[role=button],input:not([type=hidden]),select,textarea,[data-tick],label.chk") && (r.height + grow < 40 && r.width + grow < 40 || r.height + grow < 32) && !e.closest("p, .note, .hint")) out.tiny.push(`${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  // amounts and words cut off by a box that hides its overflow (not the "…" kind, and not something that scrolls)
  out.lost = [];
  for (const e of all) {
    if (e.closest("svg") || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || getComputedStyle(e).textOverflow === "ellipsis") continue;
    const r = e.getBoundingClientRect(); if (r.width <= 1) continue;
    let right = W;
    for (let a = e; a && a !== document.body; a = a.parentElement) { const s = getComputedStyle(a), x = s.overflowX; if (a.clientWidth <= 1) { right = 1e9; break; } if (/auto|scroll/.test(x) && a.scrollWidth > a.clientWidth + 1 && !a.matches("#moneyView,.sheet,#modal")) { right = 1e9; break; } if (s.textOverflow === "ellipsis") { right = 1e9; break; } if (/hidden|clip/.test(x)) right = Math.min(right, a.getBoundingClientRect().right); }
    if (r.right > right + 1.5) out.lost.push(`${name(e)} by ${Math.round(r.right - right)}px`);
  }
  // the last thing on the page, scrolled to the bottom, must sit above the tab bar
  const nav = document.querySelector("#nav");
  if (!layer && nav && getComputedStyle(nav).position === "fixed" && nav.getBoundingClientRect().width > W * 0.5) {
    scrollTo(0, document.documentElement.scrollHeight);
    const top = nav.getBoundingClientRect().top;
    if (top < H - 1) { const last = all.filter((e) => !e.children.length && !e.closest(".fab,.hbadd,.hhfab")).sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0]; if (last && last.getBoundingClientRect().bottom > top + 1) out.under.push(name(last)); }
    scrollTo(0, 0);
  }
  // the floating + button must not cover anything once the page is scrolled to its end
  out.fab = [];
  const fab = document.querySelector(".fab");
  if (!layer && fab && vis(fab)) {
    const sc = [document.querySelector("#moneyView"), document.scrollingElement].find((x) => x && x.scrollHeight > x.clientHeight + 2) ?? document.scrollingElement;
    sc.scrollTop = sc.scrollHeight;
    const f = fab.getBoundingClientRect();
    for (const e of [...root.querySelectorAll("button,a[href],input,select,b,strong,.amt,[class*=amt]")].filter(vis)) { if (fab.contains(e)) continue; const r = e.getBoundingClientRect(); if (r.right > f.left + 2 && r.left < f.right - 2 && r.bottom > f.top + 2 && r.top < f.bottom - 2) out.fab.push(name(e)); }
    sc.scrollTop = 0;
  }
  // for a screen reader and a keyboard (Phase 5, 23 Dec 2026)
  out.a11y = [];
  const ctl = "a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link]", label = (e) => (e.getAttribute("aria-label") || (e.getAttribute("aria-labelledby") ?? "").split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? "").join(" ") || (e.labels && [...e.labels].map((l) => l.textContent).join(" ")) || (e.matches("input,textarea,select") ? e.title || e.placeholder : e.textContent) || "").trim();
  for (const e of all) {
    if (e.matches(ctl)) {
      if (!/[\p{L}\p{N}]/u.test(label(e))) out.a11y.push(`${name(e)} has no name to read out`);
      if (e.parentElement?.closest("a[href],button,[role=button]")) out.a11y.push(`${name(e)} is inside another control`);
    }
  }
  if (!layer) {
    const H = [...document.querySelectorAll("h1,h2,h3,h4,[role=heading]")].filter(vis).map((h) => Number(h.getAttribute("aria-level") ?? h.tagName[1]));
    const bar = document.querySelector(".top");   // (a phone on its side has no title row on a page with tabs)
    if ((!bar || vis(bar)) && H.filter((x) => x === 1).length !== 1) out.a11y.push(`${H.filter((x) => x === 1).length} main headings`);
    if (H.some((x, i) => i && x - H[i - 1] > 1)) out.a11y.push(`headings skip a level: ${H.join(" ")}`);
  } else if (!layer.contains(document.activeElement)) out.a11y.push("the sheet opened but the focus stayed behind it");
  const ids = [...document.querySelectorAll("[id]")].map((e) => e.id), twice = ids.filter((x, i) => ids.indexOf(x) !== i); if (twice.length) out.a11y.push(`same id twice: ${twice[0]}`);
  for (const k of ["a11y", "cut", "lost", "small", "tiny"]) out[k] = [...new Set(out[k])];
  return out;
};

const browser = await chromium.launch();
const report = [];
for (const [wname, w, h, touch, scale = 1, sun = false] of WIDTHS.filter(([n]) => !process.env.ONLY || n.includes(process.env.ONLY))) {
  textScale = scale;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch && w < 900, colorScheme: wname.endsWith("dark") ? "dark" : "light" });
  await ctx.route(/fonts\.g/, (r) => r.abort());
  if (sun) await ctx.addInitScript(() => localStorage.setItem("av.look", '{"on":true,"sky":"night","color":"rose","city":"blr","calm":true}'));
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date(2026, 10, 26, 10, 0));
  const errors = []; p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(base + "#/today"); await p.waitForSelector("#drawer .dit", { state: "attached", timeout: 20000 });
  for (const [pname, hash, tab, open] of PAGES) {
    await p.evaluate((x) => { document.querySelector("#mvLayer #modal")?.replaceChildren(); location.hash = x; }, hash);
    await p.waitForTimeout(hash.startsWith("#/money") ? 900 : 300);
    if (tab) { await p.click(`[data-tab="${tab}"]`).catch(() => {}); await p.waitForTimeout(200); }
    if (open) { const ok = await p.locator(open).first().click({ timeout: 2000 }).then(() => true, () => false); if (!ok) { report.push({ w: wname, page: pname, missing: true }); continue; } await p.waitForTimeout(400); }
    const r = await p.evaluate(audit, { touch, W: w });
    report.push({ w: wname, page: pname, ...r });
    if (["phone", "phone dark", "laptop", "tablet"].includes(wname)) await p.screenshot({ animations: "disabled", path: `test-results/layout/${wname.replace(/ /g, "-")}-${pname.replace(/ /g, "-")}.png`, fullPage: true });
    // the sheets this page's own buttons open
    if (["small phone", "phone", "laptop"].includes(wname)) {
      const ids = await p.evaluate(() => [...document.querySelectorAll("#main button[id]")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.id));
      for (const id of ids) {
        await p.evaluate((i) => document.getElementById(i)?.click(), id);
        await p.waitForTimeout(250);
        if (await p.$("#mvLayer #modal > *")) {
          const s = await p.evaluate(audit, { touch, W: w });
          report.push({ w: wname, page: `${pname} › sheet #${id}`, ...s });
          if (wname === "phone") await p.screenshot({ animations: "disabled", path: `test-results/layout/sheet-${pname.replace(/ /g, "-")}-${id}.png` });
          await p.evaluate(() => document.querySelector("#mvLayer #modal")?.replaceChildren());
        }
        if (!(await p.evaluate((x) => location.hash.startsWith(x), hash))) break;
      }
    }
  }
  // typing with the keyboard up: the box being typed in is never under Save and Cancel
  if (scale > 1) for (const [pname, hash, btn] of [["add vehicle", "#/household/veh", "addVeh"], ["add transaction", "#/money/home", null]]) {
    await p.evaluate((x) => { document.querySelector("#mvLayer #modal")?.replaceChildren(); location.hash = x; }, hash); await p.waitForTimeout(900);
    await p.evaluate((b) => (b ? document.getElementById(b) : document.querySelector(".fab"))?.click(), btn); await p.waitForTimeout(400);
    await p.setViewportSize({ width: w, height: Math.round(h * 0.58) }); await p.waitForTimeout(500);
    const hid = await p.evaluate(async () => {
      const out = [], F = [...document.querySelectorAll("#mvLayer #modal input:not([type=hidden],[type=checkbox],[type=radio],[type=file]),#mvLayer #modal textarea")].filter((e) => e.offsetWidth > 1);
      if (!F.length) return ["no form opened"];
      for (const e of F) { document.body.classList.add("kb"); e.focus(); await new Promise((r) => setTimeout(r, 500)); const b = e.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); if (b.top < 0 || b.bottom > innerHeight + 1 || (t && t !== e && !e.contains(t) && !t.contains(e) && !t.closest("label")?.contains(e))) out.push(e.id || e.name || e.placeholder); }
      const s = document.querySelector("#mvLayer .sheet>.btns:last-child .btn")?.getBoundingClientRect(); if (!s || s.top < 0 || s.bottom > innerHeight) out.push("Save isn't in view");
      document.body.classList.remove("kb"); return out;
    });
    report.push({ w: wname, page: `${pname} › keyboard`, hid });
    await p.setViewportSize({ width: w, height: h }); await p.evaluate(() => document.querySelector("#mvLayer #modal")?.replaceChildren());
  }
  // Tab stays in a sheet, Escape closes it, and the button that opened it has the focus again
  if (wname === "laptop") {
    await p.evaluate(() => { document.querySelector("#mvLayer #modal")?.replaceChildren(); location.hash = "#/household/veh"; }); await p.waitForSelector("#addVeh"); await p.waitForTimeout(400);
    await p.focus("#addVeh"); await p.keyboard.press("Enter"); await p.waitForTimeout(400);
    let out = 0; for (let i = 0; i < 60; i++) { await p.keyboard.press(i < 40 ? "Tab" : "Shift+Tab"); if (!(await p.evaluate(() => document.querySelector("#mvLayer #modal")?.contains(document.activeElement)))) out++; }
    await p.keyboard.press("Escape"); await p.waitForTimeout(300);
    const at = await p.evaluate(() => document.activeElement?.id);
    report.push({ w: wname, page: "add vehicle › keyboard only", a11y: [...(out ? [`Tab left the sheet ${out} times`] : []), ...(at !== "addVeh" ? [`after closing, the focus is on ${at || "nothing"}`] : [])] });
  }
  if (errors.length) report.push({ w: wname, page: "errors", errors: [...new Set(errors)] });
  await ctx.close();
}
await browser.close(); server.close();
await writeFile("test-results/layout/report.json", JSON.stringify(report, null, 1));
const bad = report.filter((r) => r.sideways || r.cut?.length || r.lost?.length || r.hid?.length || r.a11y?.length || r.under?.length || r.fab?.length || r.missing || r.errors);
console.log(`${report.length} screens; sideways/cut/under/missing/errors on ${bad.length}; tiny taps on ${report.filter((r) => r.tiny?.length).length}; small text on ${report.filter((r) => r.small?.length).length}`);
if (bad.length) { for (const r of bad) console.error("  ✗", r.w, r.page, JSON.stringify({ sideways: r.sideways, cut: r.cut, lost: r.lost, hid: r.hid, a11y: r.a11y, under: r.under, fab: r.fab, missing: r.missing, errors: r.errors })); process.exit(1); }
console.log("layout: all passed");
