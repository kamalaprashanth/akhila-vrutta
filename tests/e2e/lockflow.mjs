// The signed-out lock screens (approved mockups, 22 and 23 Dec 2026), the real lock.ts with a pretend Google sign-in:
// closing Google's window keeps this device's keys; another account asks before they go; no internet doesn't say
// "Signed out".
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { resolve } from "node:path";
const CORE = resolve("app/core") + "/";
const pretend = { name: "pretend-google", setup(b) {
  b.onResolve({ filter: /firebase\.real$/ }, () => ({ path: CORE + "firebase.ts" }));
  b.onResolve({ filter: /\/firebase\.ts$/ }, () => ({ path: "pretend", namespace: "pretend" }));
  b.onLoad({ filter: /.*/, namespace: "pretend" }, () => ({ resolveDir: CORE, loader: "ts", contents: `export * from "./firebase.real";
    const w = window as any;
    export async function currentUser() { if (w.USER === "offline") throw new TypeError("Failed to fetch dynamically imported module"); return w.USER; }
    export async function signIn() { if (w.PICK === "close") throw Object.assign(new Error("closed"), { code: "auth/popup-closed-by-user" }); w.USER = { uid: w.PICK }; return w.USER; }
    export async function signOutNow() { w.USER = null; w.OUT = true; }` }));
} };
const js = (await build({ stdin: { contents: `import { unlock } from "./lock.ts"; import { IDB } from "./idb.ts";
  const w = window as any; w.IDB = IDB; w.GO = () => { void unlock(); };`, resolveDir: CORE, loader: "ts" }, bundle: true, format: "esm", write: false, target: "es2022", define: { __HEALTH__: "false" }, plugins: [pretend] })).outputFiles[0].text;
const server = createServer((q, r) => (q.url === "/a.js" ? r.writeHead(200, { "content-type": "text/javascript" }).end(js)
  : r.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><meta name=viewport content='width=device-width'><body><div id=app></div><script>window.AV_CONFIG={}</script><script type=module src=/a.js></script>")));
await new Promise((r) => server.listen(0, r));
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
let failed = 0;
const ok = (cond, what) => { if (cond) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what}`); } };
async function on(user, pick, fn) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } }), p = await ctx.newPage(); p.setDefaultTimeout(8000);
  await p.goto(`http://127.0.0.1:${server.address().port}/`); await p.waitForFunction(() => window.GO);
  await p.evaluate(async ([u, k]) => { window.USER = u; window.PICK = k; await window.IDB.set("device", { uid: "first", home: "h", mode: "pass", secretKey: "SAMPLE" }); window.GO(); }, [user, pick]);
  const has = () => p.evaluate(async () => (await window.IDB.get("device"))?.uid ?? null), text = () => p.innerText("body");
  try { await fn(p, has, text); } catch (e) { ok(false, String(e.message).split("\n")[0]); }
  await ctx.close();
}
await on(null, "close", async (p, has, text) => {
  await p.click("#lk_so2"); await p.waitForSelector("#lk_e:not([hidden])");
  ok(await has() === "first" && /Sign-in didn't finish/.test(await text()), "Use another Google account, then Google's window closed: this device keeps its keys");
});
await on(null, "second", async (p, has, text) => {
  await p.click("#lk_so"); await p.waitForSelector("#lk_back");
  ok(/That's a different Google account/.test(await text()) && await has() === "first", "another account: asks first, nothing removed yet");
  await p.click("#lk_back"); await p.waitForSelector("#lk_so");
  ok(await has() === "first" && await p.evaluate(() => window.OUT === true), "…going back signs the other account out and asks for the first one again");
  await p.evaluate(() => { window.PICK = "first"; }); await p.click("#lk_so"); await p.waitForFunction(() => !document.querySelector("#lk_so"));
  ok(await has() === "first", "…and the first account carries on with its keys");
});
await on(null, "second", async (p, has) => {
  await p.click("#lk_so2"); await p.waitForSelector("#lk_new"); await Promise.all([p.waitForNavigation(), p.click("#lk_new")]);
  await p.waitForFunction(() => window.IDB);
  ok(await has() === null && await p.evaluate(() => localStorage.getItem("av.wipe") === "1"), "…setting this device up for the new account removes the first one's keys and copy, and starts again");
});
await on("offline", "close", async (p, has, text) => {
  await p.waitForSelector("#lk_try"); const t = await text();
  ok(/Can't reach Google/.test(t) && !/Signed out/.test(t) && await has() === "first", "no internet at start: says it can't reach Google, not that you're signed out");
});
await browser.close(); server.close();
if (failed) { console.error(`lockflow: ${failed} failed`); process.exit(1); }
console.log("lockflow: all passed");
