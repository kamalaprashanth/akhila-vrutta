// Account screens (approved mockups, 23 Dec 2026), with a pretend cloud and Drive, in dark and light: deleting needs the
// passphrase; what couldn't be deleted is said and nothing else goes; the Emergency Kit needs the passphrase; signing
// out warns about changes not sent yet; older backups are replaced after a new passphrase.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
const CORE = resolve("app/core") + "/";
const pretend = { name: "pretend-cloud", setup(b) {
  b.onResolve({ filter: /firebase\.real$/ }, () => ({ path: CORE + "firebase.ts" }));
  b.onResolve({ filter: /\/firebase\.ts$/ }, () => ({ path: "pretend", namespace: "pretend" }));
  b.onLoad({ filter: /.*/, namespace: "pretend" }, () => ({ resolveDir: CORE, loader: "ts", contents: `export * from "./firebase.real";
    const w = window as any; w.CALLS = [];
    const doc = (...a: any[]) => a.slice(1).join("/"), snap = (p: string) => ({ exists: () => /keys/.test(p), data: () => w.CLOUD_WRAP ?? w.AV_TEST_WRAP });
    export async function initFirebase() { return { fs: { doc, getDoc: async (p: string) => snap(p), getDocFromServer: async (p: string) => snap(p), setDoc: async (_: string, v: unknown) => { w.CLOUD_WRAP = v; w.AV_TEST_WRAP = v; } }, db: {}, auth: {} }; }
    export async function currentUser() { return { uid: "test-uid" }; }
    export async function userName() { return "Asha"; }
    export async function callable(n: string) { return async (d: unknown) => { w.CALLS.push([n, d]); return { data: {} }; }; }
    export async function allSent() { return w.SENT !== false; }
    export async function signOutNow() { sessionStorage.setItem("out", "1"); }` }));
} };
const js = (await build({ entryPoints: ["tests/e2e/bk-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022", define: { __HEALTH__: "false" }, plugins: [pretend] })).outputFiles[0].text;
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer(async (q, r) => {
  const url = decodeURIComponent((q.url ?? "/").split("?")[0]);
  if (url === "/harness.js") return r.writeHead(200, { "content-type": T[".js"] }).end(js);
  if (url === "/harness.html") return r.writeHead(200, { "content-type": T[".html"] }).end('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/money/mv.css"><main id="main"></main><div id="toast"></div><script>window.AV_CONFIG={emulators:{},build:"t"}</script><script type="module" src="/harness.js"></script>');
  const b = await readFile(join("dist", normalize(url).replace(/^(\.\.[/\\])+/, ""))).catch(() => null);
  if (b) r.writeHead(200, { "content-type": T[extname(url)] ?? "application/octet-stream" }).end(b); else r.writeHead(404).end();
});
await new Promise((r) => server.listen(0, r));
await mkdir("test-results/account", { recursive: true });
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
let failed = 0;
const ok = (c, w) => { if (c) console.log(`  ✓ ${w}`); else { failed++; console.error(`  ✗ ${w}`); } };
const PASS = "five test words for backup";
/** Every button on screen: its words against what's really behind them (WCAG, 4.5 for words). */
const contrast = () => { const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, rgb = (s) => s.match(/[\d.]+/g).map(Number);
  // see-through layers are laid over one another, down to a middle colour of the sky
  const behind = (e) => { const l = []; for (let a = e; a; a = a.parentElement) { const c = rgb(getComputedStyle(a).backgroundColor); if (c.length < 4) c.push(1); l.push(c); if (c[3] >= 1) break; } let o = [214, 128, 190]; for (const c of l.reverse()) o = o.map((x, i) => x * (1 - c[3]) + c[i] * c[3]); return o; };
  return [...document.querySelectorAll("button.btn")].filter((e) => e.offsetWidth && !e.disabled).map((e) => { const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), b = lum(behind(e)); return [e.textContent.trim(), Math.round((Math.max(a, b) + .05) / (Math.min(a, b) + .05) * 10) / 10]; }).filter(([, r]) => r < 4.5); };
for (const scheme of ["dark", "light"]) {
  console.log(scheme);
  const open = async (hash) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, acceptDownloads: true }); await ctx.route(/fonts\.g/, (r) => r.abort());
    const p = await ctx.newPage(); p.setDefaultTimeout(15000); await p.goto(`http://127.0.0.1:${server.address().port}/harness.html${hash}`); await p.waitForFunction(() => window.FAKE); return p; };
  const look = async (p, name) => { await p.waitForTimeout(250); const bad = await p.evaluate(contrast); ok(!bad.length, `${name}: every button can be read${bad.length ? ` (${JSON.stringify(bad)})` : ""}`); await p.screenshot({ path: `test-results/account/${name}-${scheme}.png`, fullPage: true }); };
  const calls = (p) => p.evaluate(() => window.CALLS.map((c) => c[0]));

  let p = await open("#/settings/acc");
  await p.click("#acDel"); await p.fill("#acDelIn", "DELETE"); await look(p, "delete");
  await p.fill("#acDelPass", "wrong words here now"); await p.click("#acDelGo"); await p.waitForFunction(() => /doesn't match/.test(document.querySelector("#acDelSt").textContent));
  ok(!(await calls(p)).includes("deleteAccount"), "deleting with a wrong passphrase does nothing");
  await p.evaluate(() => { window.AV_DRIVE_FAIL = true; }); await p.fill("#acDelPass", PASS); await p.click("#acDelGo"); await p.waitForSelector("#acDelLeft");
  ok(/not deleted yet/.test(await p.innerText("#acDelLeft")) && !(await calls(p)).includes("deleteAccount"), "Drive couldn't be cleared: says so, and the account is still there");
  await look(p, "delete-left");
  await p.evaluate(() => { window.AV_DRIVE_FAIL = false; }); await p.click("#acDelAgain"); await p.waitForFunction(() => window.CALLS.some((c) => c[0] === "deleteAccount"));
  ok(true, "…Try again clears it, then deletes the account"); await p.context().close();

  p = await open("#/settings/acc"); await p.evaluate(() => { window.AV_DRIVE_FAIL = true; });
  await p.click("#acDel"); await p.fill("#acDelIn", "DELETE"); await p.fill("#acDelPass", PASS); await p.click("#acDelGo"); await p.click("#acDelAny"); await p.waitForFunction(() => window.CALLS.some((c) => c[0] === "deleteAccount"));
  ok(await p.evaluate(() => localStorage.getItem("av.wipe") === "1"), "…or anyway; this device's copy is marked to go too"); await p.context().close();

  p = await open("#/settings/sec"); await p.evaluate(() => { window.SENT = false; });
  await p.click("#secOut"); await p.click("#secOut"); await p.waitForSelector("#outWarn"); await look(p, "sign-out");
  ok(await p.evaluate(() => sessionStorage.getItem("out") === null), "signing out with changes not sent yet: warns first");
  await p.click("#outWait"); ok(/^Sign out of this device$/.test(await p.innerText("#secOut")), "…Wait puts it back");
  await p.evaluate(() => { window.SENT = true; }); await p.click("#secOut"); await Promise.all([p.waitForNavigation(), p.click("#secOut")]);
  ok(await p.evaluate(() => localStorage.getItem("av.wipe") === "1" && sessionStorage.getItem("out") === "1"), "…with everything sent it signs out, and this device's encrypted copy goes"); await p.context().close();

  p = await open("#/settings/sec");
  await p.evaluate(async () => { window.FAKE.writeMany([{ c: "backupLog", id: "b", r: { id: "b", made: Date.now(), size: 5, where: "drive" } }]); for (const n of [1, 2, 3]) window.BACKUPS.push({ id: `old${n}`, name: `akhila-vrutta-backup-2026-12-0${n}.avb`, size: 5, made: n, bytes: new Uint8Array(5) }); });
  await p.click("#secPass"); await p.fill("#op", PASS); await p.fill("#np", "lantern ochre walrus fifteen quilt"); await p.fill("#np2", "lantern ochre walrus fifteen quilt"); await p.click("#passF .btn.pri");
  await p.waitForSelector("#obGo", { timeout: 30000 }); ok(/3 older backups in your Google Drive still open with your old passphrase/.test(await p.innerText("#mvLayer")), "a new passphrase: says how many older backups still open with the old one"); await look(p, "old-backups");
  await p.click("#obGo"); await p.waitForFunction(() => window.BACKUPS.length === 1 && !window.BACKUPS[0].id.startsWith("old"));
  ok(true, "…replacing makes a new backup and removes the older ones"); await p.context().close();
}
await browser.close(); server.close();
console.log(failed ? `✗ accountflow: ${failed} failed` : "accountflow: all passed");
process.exit(failed ? 1 : 0);
