// Looks at the private space's screens at phone size, without a cloud: core/private.ts is swapped for a stub
// (pv-stub.ts). Screenshots go to test-results/pvlook/. Not part of npm run check; a tool for checking the look.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const stub = resolve("tests/e2e/pv-stub.ts");
const harness = (await build({ entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022",
  define: { __HEALTH__: "true" },
  plugins: [{ name: "pv", setup(b) { b.onResolve({ filter: /private\.ts$/ }, (a) => (/core/.test(a.path) || a.importer.includes("/core/") ? { path: stub } : undefined)); } }] })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>');
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/seed.json") return res.end("{}");
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/" || url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
  try { res.writeHead(200, { "content-type": T[extname(url)] ?? "application/octet-stream" }).end(await readFile(join("dist", normalize(url)))); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}/shell.html`;
const OUT = "test-results/pvlook"; await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const errors = [];
for (const scheme of ["light", "dark"]) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: scheme, hasTouch: true, isMobile: true });
  page.on("pageerror", (e) => errors.push(String(e)));
  const shot = (n) => page.screenshot({ path: `${OUT}/${scheme}-${n}.png` });
  await page.goto(`${base}#/today`); await page.waitForTimeout(1500);
  const go = async (state, hash = "#/private") => { await page.evaluate(([s, h]) => { Object.assign(window.PV, s); location.hash = "#/today"; setTimeout(() => { location.hash = h; }, 50); }, [state, hash]); await page.waitForTimeout(700); };
  await go({ pin: true, open: false, active: "" }); await shot("01-pin");
  await go({ pin: true, open: true, active: "" }); await shot("02-list");
  await page.click("#pvSet").catch((e) => errors.push("pvSet " + e.message.split("\n")[0])); await page.waitForTimeout(300); await shot("03-settings");
  await page.click("#pvWordCh").catch((e) => errors.push("pvWordCh " + e.message.split("\n")[0])); await page.waitForTimeout(300); await shot("04-word");
  await go({ pin: true, open: true, active: "r1" }); await shot("05-chat");
  await page.click("#pvMenu").catch((e) => errors.push("pvMenu " + e.message.split("\n")[0])); await page.waitForTimeout(300); await shot("06-menu");
  await page.mouse.click(30, 600); await page.waitForTimeout(300);
  const m = await page.$('[data-msg="m3"]');
  if (m) { const b = await m.boundingBox(); await page.mouse.move(b.x + 20, b.y + 10); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up(); await page.waitForTimeout(400); }
  await shot("07-hold");
  const sel = await page.$("text=Select"); if (sel) { await sel.click(); await page.waitForTimeout(400); }
  await shot("08-selecting");
  // a photo full screen (21 Dec 2026): opened from Photos, menu, info, zoom, the next one
  await go({ pin: true, open: true, active: "r1", media: true });
  const tab = await page.$('[data-tab="photos"], #pvTabPhotos'); if (tab) { await tab.click(); await page.waitForTimeout(400); }
  const pic = await page.$('[data-open="i2"], [data-item="i2"], [data-view="i2"]');
  if (pic) { await pic.click(); await page.waitForTimeout(600); } else errors.push("no photo i2 to open");
  if (await page.$("#pvFull")) {
    await shot("10-full");
    await page.click('#pvFull [data-f="menu"]'); await page.waitForTimeout(300); await shot("11-full-menu");
    await page.click('#pvFull [data-f="info"]'); await page.waitForTimeout(300); await shot("12-full-info");
    await page.click('#pvFull [data-f="menux"]');
    const st = await page.$("#pvfStage"); const b = await st.boundingBox();
    await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(400); await shot("13-full-zoom");
    const z = await page.$eval("#pvfStage img", (i) => i.style.transform); if (!/scale\(2\.5\)/.test(z)) errors.push("double-tap didn't zoom: " + z);
    await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(300);
    await page.mouse.move(b.x + b.width * 0.8, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width * 0.2, b.y + b.height / 2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(400);
    if (!/3 of 4/.test(await page.textContent(".pvfwho"))) errors.push("swipe didn't go to the next one: " + (await page.textContent(".pvfwho")));
    await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(400);
    if (!/2 of 4/.test(await page.textContent(".pvfwho"))) errors.push("← didn't go back");
    await page.click('#pvFull [data-f="save"]'); await page.waitForTimeout(300); await shot("14-full-save-ask");
    if (!(await page.$("#cy"))) errors.push("Save didn't ask first");
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    if (await page.$("#cy")) errors.push("Escape didn't close the Save sheet");
    if (!(await page.$("#pvFull"))) errors.push("Escape on the sheet closed the viewer too");
    await page.keyboard.press("Escape"); await page.waitForTimeout(300);
    if (await page.$("#pvFull")) errors.push("Escape didn't close the viewer");
  } else errors.push("photo didn't open full screen");
  await page.close();
}
console.log(errors.length ? "errors:\n" + errors.join("\n") : "pvlook: done");
await browser.close(); server.close();
// Admin › Accounts rows (the markup account.ts makes), on the Settings page, light and dark
{
  const b2 = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
  for (const scheme of ["light", "dark"]) {
    const page = await b2.newPage({ viewport: { width: 390, height: 844 }, colorScheme: scheme, hasTouch: true, isMobile: true });
    const srv = createServer(async (req, res) => {
      const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
      if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
      if (url === "/seed.json") return res.end("{}");
      if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
      if (url === "/" || url === "/shell.html") return res.writeHead(200, { "content-type": T[".html"] }).end(shell);
      try { res.writeHead(200, { "content-type": T[extname(url)] ?? "application/octet-stream" }).end(await readFile(join("dist", normalize(url)))); } catch { res.writeHead(404).end(); }
    });
    await new Promise((r) => srv.listen(0, r));
    await page.goto(`http://127.0.0.1:${srv.address().port}/shell.html#/settings`); await page.waitForTimeout(1500);
    await page.evaluate(() => {
      const row = (p) => `<button type="button" class="row aurow" data-au="${p.uid}" ${p.you ? "disabled" : ""}><span class="lnav" aria-hidden="true">${p.you ? "Y" : p.name[0]}</span><span class="main"><span class="t">${p.you ? "You" : p.name}</span>${p.email ? `<span class="s auemail">${p.email}</span>` : ""}<span class="s">${p.plan} · ${p.ago}</span></span><span class="autag${p.android ? " app" : ""}">${p.tag}</span>${p.you ? "" : '<span class="pvchev" aria-hidden="true">›</span>'}</button>`;
      const people = [{ uid: "a", you: true, plan: "Everything", ago: "opened today", tag: "Android + web", android: 1 }, { uid: "b", name: "Ira Varma", email: "ira.varma.long.address@example.com", plan: "Web + Family · Claude", ago: "opened 3 days ago", tag: "Android", android: 1 }, { uid: "c", name: "Ravi K", email: "ravi@example.com", plan: "Free", ago: "never opened", tag: "Not yet known" }];
      document.querySelector("#main").innerHTML = `<section class="adpage" id="adCard"><div class="adsec" data-sec="acct"><section class="card"><div class="list" id="auList"><div class="austats"><span><span class="note">Android app</span><b>5</b></span><span><span class="note">Website only</span><b>2</b></span></div><p class="note auof">Of 7 accounts · 4 opened this week</p>${people.map(row).join("")}</div><p class="note">The name and email each person signed up with.</p></section></div></section>`;
    });
    await page.screenshot({ path: `${OUT}/${scheme}-09-accounts.png` });
    await page.close(); srv.close();
  }
  await b2.close();
}
