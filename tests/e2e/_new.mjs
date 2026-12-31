// The new design's page checks share this: the built app on made-up data, on 17 December 2026, at any size and text scale.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
/** Made-up answers from the cloud functions (window.AV_CALL), only in this test build. */
const calls = { name: "calls", setup(b) { b.onLoad({ filter: /core[/]firebase[.]ts$/ }, async (a) => ({ loader: "ts", contents: (await readFile(a.path, "utf8")).replace(/(export async function callable\([^{]*?\{ data: unknown \}>> \{)/, "$1 const f = (globalThis as any).AV_CALL?.[name]; if (f) return async (d: unknown) => ({ data: await f(d) });") })); } };
const harness = (await build({ plugins: [calls], entryPoints: ["tests/e2e/layout-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022", define: { __HEALTH__: "false" } })).outputFiles[0].text;
const shell = (await readFile("dist/index.html", "utf8")).replace(/<script src="config.js"><\/script>/, "").replace(/<script type="module" src="app.js"><\/script>/, '<script type="module" src="/harness.js"></script>');
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2" };
// the phone's larger text, as in layout.mjs: every font size is multiplied
let textScale = 1;
export const setScale = (n) => { textScale = n; };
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
export const url = `http://127.0.0.1:${server.address().port}/shell.html`, browser = await chromium.launch();

export const errors = [];
export async function open(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900, reducedMotion: "reduce", timezoneId: "Asia/Kolkata", locale: "en-IN" }), p = await ctx.newPage();
  await p.clock.setFixedTime(new Date("2026-12-17T10:00:00+05:30")); p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript((l) => { if (!localStorage.getItem("av.look")) localStorage.setItem("av.look", l); }, JSON.stringify({ sky: "dawn", color: "rose", city: "blr", calm: false, design: "new" }));
  await p.goto(`${url}#/today`); await p.waitForSelector(".s-home,.s-home2", { timeout: 20000 }); return p;
}
export const close = async () => { await browser.close(); server.close(); };
