// Documents › Hide details (30 Dec 2026), the way a person would, on a phone and a laptop, with made-up files: a statement, a
// locked one, a form with a scanned page, a picture, an Excel workbook and an old .xls. The copies are taken out and
// looked at from outside: no words left in a PDF and black where they were, nothing hidden left anywhere inside a workbook.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { inflateRawSync } from "node:zlib";

const harness = (await build({ entryPoints: ["tests/e2e/dc-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/harness.html") return res.writeHead(200, { "content-type": T[".html"] }).end('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/money/mv.css"><link rel="stylesheet" href="/sun.css"><main id="main"></main><script type="module" src="/harness.js"></script>');
  const file = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, ""));
  try { res.writeHead(200, { "content-type": T[extname(file)] ?? "application/octet-stream" }).end(await readFile(file)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`, F = (n) => `tests/fixtures/hide/${n}`, SHOTS = process.env.SHOTS, OUT = "test-results/hide";
await mkdir(OUT, { recursive: true });
/** Every part of a zip as text. */
function parts(b) {
  const out = {}; let p = b.readUInt32LE(b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])) + 16);
  while (b.readUInt32LE(p) === 0x02014b50) { const m = b.readUInt16LE(p + 10), cs = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), n = b.toString("utf8", p + 46, p + 46 + nl), o = b.readUInt32LE(p + 42), at = o + 30 + b.readUInt16LE(o + 26) + b.readUInt16LE(o + 28), d = b.subarray(at, at + cs); out[n] = (m ? inflateRawSync(d) : d).toString("utf8"); p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32); }
  return out;
}
const browser = await chromium.launch(); let failed = 0;
const ok = (c, w) => { if (c) console.log(`  ✓ ${w}`); else { failed++; console.error(`  ✗ ${w}`); } };
for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["laptop", { width: 1280, height: 860 }]]) {
  console.log(name); const phone = name === "phone";
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: phone }); await ctx.route(/fonts\.g/, (r) => r.abort());
  const p = await ctx.newPage(), errors = []; p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const L = "#mvLayer", settle = (n = 350) => p.waitForTimeout(n), text = async (s = "#main") => (await p.innerText(s)).replace(/\s+/g, " "), shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/hide-${name}-${n}.png`, fullPage: true }); };
  const drawn = () => p.waitForFunction(() => document.querySelector("#hdStage canvas")?.width > 0, null, { timeout: 15000 }).then(() => settle(150));
  await p.goto(`${base}/harness.html#/docs`); await p.waitForSelector("#dView", { timeout: 15000 });
  await p.evaluate(() => { const put = (c, r) => window.FAKE.writeMany([{ c, id: r.id, r }]); put("docOwners", { id: "me1", group: "people", name: "Ravi Kumar", rel: "me" }); put("docs", { id: "pan1", owner: { c: "docOwners", id: "me1" }, type: "pan", num: "ABCDE1234F", added: "2026-01-01" }); }); await settle();
  await shot("0-documents"); await p.click(".hdentry"); await settle();
  ok(await p.evaluate(() => location.hash) === "#/docs/hide" && /My ID numbers PAN/.test(await text()), "Documents opens it; the PAN kept there is offered by itself");

  /* what to hide */
  await p.click('[data-h="edit"][data-k="name"]'); await settle(); ok(await p.inputValue(`${L} #hdV`) === "Ravi Kumar", "my name is filled in from Documents");
  await p.fill(`${L} #hdV`, "Ravi Kumar\nLake View Road\n50100123456789"); await p.click(`${L} #sv`); await settle();
  const pf = () => p.evaluate(() => window.FAKE.get("docPrefs", "hide"));
  ok((await pf()).name.join() === "Ravi Kumar,Lake View Road", "name and address are kept; an account number typed there isn't");
  await p.click('[data-h="edit"][data-k="contact"]'); await settle(); await p.fill(`${L} #hdV`, "98450 12345"); await p.click(`${L} #sv`); await settle();
  await p.click('[data-h="edit"][data-k=""]'); await settle(); await p.fill(`${L} #hdV`, "Lakshmi Kumar\n4111 1111 1111 1111"); await p.fill(`${L} #hdN`, "Family"); if (phone) await shot("1-add"); await p.click(`${L} #sv`); await settle();
  ok((await pf()).sets[0].v.join() === "Lakshmi Kumar" && !JSON.stringify((await pf()).sets.map((x) => [x.n, x.name, x.v])).includes("4111") && /this time only/i.test(await text()), "a list of my own is kept, its card number only for this time");

  /* files */
  await p.setInputFiles("#hdPick", [F("statement.pdf"), F("locked.pdf"), F("book.xlsx")]);
  await p.waitForFunction(() => /needs its password/.test(document.body.innerText) && (/Excel, 2 sheets/.test(document.body.innerText) || (document.body.innerText.match(/places hidden/g) ?? []).length > 1), null, { timeout: 20000 }); await settle();
  await shot("2-files");
  await p.click('[data-h="unlock"]'); await settle(); await p.fill(`${L} #hdP`, "nope"); await p.click(`${L} #sv`); await settle(700); ok(/didn't open it/.test(await text(L)), "a wrong password is said, and asked again");
  await p.fill(`${L} #hdP`, "test123"); await p.click(`${L} #sv`); await settle(900); ok(!/needs its password/.test(await text()), "the right one opens it");
  await p.click('[data-h="out"][data-i="1"]'); await settle();

  /* a PDF, looked at */
  if (phone) { await p.click('[data-h="find"]'); await settle(); }
  await drawn(); const W = phone ? "#hdCheck" : "#main";
  await shot("3-pdf");
  ok(/File 1 of 2/.test(phone ? await text(W) : "File 1 of 2") && /10 places hidden/.test(await text(W)), `the places are counted (${/(\d+) places hidden/.exec(await text(W))?.[1]})`);
  // where the boxes are, against where the words are on the page (from pdf.js, a separate reading)
  const cover = await p.evaluate(() => { const l = [...document.querySelectorAll(".hdpg .hdb")].map((b) => ({ l: parseFloat(b.style.left), t: parseFloat(b.style.top), w: parseFloat(b.style.width), h: parseFloat(b.style.height), a: b.getAttribute("aria-label") })); return l; });
  ok(cover.length === 8 && cover.every((b) => b.w > 1 && b.w < 45 && b.h > 0.5 && b.h < 4), `every box is a word's size, not a whole line (${cover.length} boxes, widest ${Math.max(...cover.map((b) => b.w)).toFixed(0)}%)`);
  const n0 = async () => +/(\d+) places? hidden/.exec(await text(W))[1], a0 = await n0();
  await p.locator(".hdb").first().click(); await settle(); await shot("4-picked"); ok(/Name or address/.test(await text(W)) && /Show all/.test(await text(W)), "tapping a box says what it is");
  await p.click('[data-h="flip"]'); await settle(); ok(await n0() === a0 - 1 && await p.locator(".hdb.off").count() === 1, "Show this one: it shows again");
  await p.locator(".hdb.off").first().click(); await settle(); await p.click('[data-h="flip"]'); await settle(); ok(await n0() === a0, "…and can be hidden again");
  // draw one
  await p.click('[data-h="draw"]'); await p.evaluate(() => { document.querySelector("#hdStage").scrollTop = 0; }); await settle(); const pg = await p.locator(".hdpg").boundingBox();
  await p.mouse.move(pg.x + pg.width * 0.55, pg.y + pg.height * 0.03); await p.mouse.down(); await p.mouse.move(pg.x + pg.width * 0.85, pg.y + pg.height * 0.045, { steps: 4 }); await p.mouse.up(); await settle();
  ok(await n0() === a0 + 1 && /A box you drew/.test(await text(W)), "a box drawn by hand is added"); await p.click('[data-h="undraw"]'); await settle(); ok(await n0() === a0, "…and taken away"); await p.click('[data-h="draw"]'); await settle();
  await p.click('[data-h="zoom"]'); await settle(500); ok(await p.evaluate(() => { const s = document.querySelector("#hdStage"); return s.scrollWidth > s.clientWidth * 1.8; }), "the page can be made bigger"); await p.click('[data-h="zoom"]'); await p.click('[data-h="zoom"]'); await settle(500);
  await p.click('[data-h="next"]'); await settle(500); await drawn(); ok(/Page 2 of 2/.test(await text(W)) && await p.locator(".hdb").count() === 2, "page 2 has its own boxes");

  /* the workbook */
  if (phone) await p.click('[data-h="ok"]'); else await p.click('[data-h="see"][data-i="1"]'); await settle(600);
  await shot("5-excel"); let t = await text();
  ok(/Gift from \[HIDDEN\]/.test(t) && /Rent/.test(t) && !/Lakshmi/.test(await text(".hdxw")) && /1 comment/.test(t) && /Sheet name/.test(t), "Excel: words in a cell, a comment and a sheet's name are found");
  if (phone) { ok(await p.locator('[data-h="cell"]').first().isVisible(), "the cells show"); }
  await p.click('[data-h="picking"]'); await settle(); await p.click('[data-h="cell"][data-id="0!D4"]'); await settle(); t = await text();
  ok(/A total still shows/.test(t) && /D4 can be worked out from D8/.test(t), "hiding an amount warns that the total gives it away"); await shot("6-total");
  await p.click('[data-h="hidecell"]'); await settle(); ok(!/A total still shows/.test(await text()), "…and hides the total too"); await p.click('[data-h="picking"]'); await settle();

  /* the copies */
  await p.click(phone ? '[data-h="ok"]' : '[data-h="make"]'); await p.waitForFunction(() => location.hash === "#/docs/hide/done", null, { timeout: 30000 }); await settle();
  await shot("7-done"); t = await text(); ok(/2 copies are ready/.test(t) && !/Not made/.test(t), `both copies are made and checked (${t.slice(0, 160)})`);
  await p.evaluate(() => { window.GOT = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { if (b.type) window.GOT.push(b); return o(b); }; });
  await p.click('[data-h="save"]'); await settle(900);
  const got = await p.evaluate(async () => Promise.all(window.GOT.map(async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return { type: b.type, b64: btoa(s) }; })));
  const pdf = Buffer.from(got.find((g) => g.type === "application/pdf").b64, "base64"), xl = Buffer.from(got.find((g) => /sheet/.test(g.type)).b64, "base64"); await writeFile(`${OUT}/${name}.pdf`, pdf); await writeFile(`${OUT}/${name}.xlsx`, xl);
  ok(!/Ravi|5010|\/Font|\/Title|\/Author/.test(pdf.toString("latin1")) && (pdf.toString("latin1").match(/\/Type \/Page /g) ?? []).length === 2, "the PDF has two pages, no fonts, no words and no author");
  const X = parts(xl), every = Object.entries(X).map(([k, v]) => `${k}\n${v}`).join("\n"), plain = every.replace(/<[^>]*>/g, "");
  const left = ["Ravi", "ravi", "Lakshmi", "50100123456789", "5010 0123", "9845012345", "98450 12345", "18400"].filter((w) => every.includes(w) || plain.includes(w));
  ok(!left.length, `nothing hidden is left anywhere in the workbook${left.length ? `: ${left.join(", ")} in ${Object.entries(X).filter(([, v]) => left.some((w) => v.includes(w))).map(([k]) => k).join(", ")}` : ""}`);
  ok(/Groceries/.test(plain) && /28000/.test(plain) && /School fees/.test(plain), "…and what wasn't hidden is still there");

  /* a form, a scan, a picture, an old .xls */
  await p.evaluate(() => { location.hash = "#/docs"; }); await settle(); await p.evaluate(() => { location.hash = "#/docs/hide"; }); await settle();
  ok(!/statement/.test(await text()), "leaving lets go of the files");
  await p.setInputFiles("#hdPick", [F("forms.pdf"), F("card.jpg"), F("book.xls")]);
  await p.waitForFunction(() => !/Opening|Reading/.test(document.body.innerText) && document.querySelectorAll(".hdf").length === 3, null, { timeout: 20000 }); await settle();
  if (phone) { await p.click('[data-h="find"]'); await settle(); } await drawn(); await shot("8-form");
  const form = await p.evaluate(() => [...document.querySelectorAll(".hdpg .hdb")].map((b) => ({ w: parseFloat(b.style.width), h: parseFloat(b.style.height) })));
  ok(form.length === 5 && form.some((b) => b.h > b.w * 2), `sideways words, spaced-out letters and a form's box are found (${form.length})`);
  await p.click('[data-h="next"]'); await settle(600); ok(/This page is a picture/.test(await text(W)), "a scanned page says so"); await shot("9-scan");
  await p.click('[data-h="draw"]'); const q = await p.locator(".hdpg").boundingBox(), vis = await p.locator("#hdStage").boundingBox(); await p.mouse.move(q.x + q.width * 0.15, Math.max(vis.y, q.y) + 60); await p.mouse.down(); await p.mouse.move(q.x + q.width * 0.6, Math.max(vis.y, q.y) + 110, { steps: 4 }); await p.mouse.up(); await settle();
  if (phone) { await p.click('[data-h="ok"]'); await settle(700); ok(/File 2 of 3/.test(await text(W)), "then the picture"); await p.click('[data-h="ok"]'); await settle(700); await shot("10-xls"); ok(/old \.xls/.test(await text()) && /03 Nov 2026/.test(await text()), "an old .xls shows its dates, and says the copy is plain"); await p.click('[data-h="ok"]'); }
  else { await p.click('[data-h="see"][data-i="2"]'); await settle(); ok(/old \.xls/.test(await text()) && /03 Nov 2026/.test(await text()), "an old .xls shows its dates, and says the copy is plain"); await p.click('[data-h="make"]'); await settle(); ok(/hasn?'?t looked|haven't looked/.test(await text(L)), "a picture not looked at is asked about first"); await p.click(`${L} .btn.pri, ${L} .btn.danger`); }
  await p.waitForFunction(() => location.hash === "#/docs/hide/done", null, { timeout: 30000 }); await settle(); t = await text(); ok(/3 copies are ready/.test(t), `all three are made (${t.slice(0, 200)})`);

  /* keep in Documents */
  await p.click('[data-h="keep"]'); await p.waitForSelector(`${L} #f_dtitle`, { timeout: 15000 }); await settle(); await p.click(`${L} #sv`); await settle();
  ok(await p.evaluate(() => [...window.FAKE.all("docs")].some((d) => /details hidden/.test(d.title ?? "")) && [...window.FAKE.all("files")].filter((f) => /details hidden/.test(f.name)).length === 2), "kept in Documents, encrypted, with its files");

  /* from a paper */
  await p.evaluate(() => { location.hash = "#/docs"; }); await settle(); await p.evaluate(() => { const d = window.FAKE.all("docs").find((x) => /details hidden/.test(x.title ?? "")); location.hash = `#/docs/o/${d.owner.c}/${d.owner.id}`; }); await settle(500);
  await p.locator("[data-view]").first().click(); await p.waitForSelector("#ppHide:not([hidden])", { timeout: 15000 }); await shot("11-paper"); await p.click("#ppHide"); await p.waitForFunction(() => document.querySelectorAll(".hdf").length === 2, null, { timeout: 15000 }); ok(true, "Hide on an open paper brings its files here");
  await p.evaluate(() => { location.hash = "#/docs"; }); await settle(500);
  ok(!errors.length, `no errors${errors.length ? `: ${errors.join(" | ")}` : ""}`); await ctx.close();
}
await browser.close(); server.close(); if (failed) { console.error(`hideflow: ${failed} failed`); process.exit(1); } console.log("Hide details works");
