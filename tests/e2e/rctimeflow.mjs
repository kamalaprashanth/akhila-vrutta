// Records: noting with times (approved mockups, 22 Dec 2026), on a phone, on Tue 22 Dec 2026 at 12:55: an item that
// notes an amount at three times; a value with two planned checks and a reminder 2 hours after a meal; a meal noted
// together with its amount and a value before; skipped with a reason; a past day; Habits' pills open the sheets and
// show what was noted; the Day / Week / Month view; no wording from a health area anywhere in these screens.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const harness = (await build({ entryPoints: ["tests/e2e/rc-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022", define: { __HEALTH__: "false" } })).outputFiles[0].text;
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/export.json") return res.end(await readFile("tests/fixtures/sample-export.json"));
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/harness.html") return res.writeHead(200, { "content-type": T[".html"] }).end('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/money/mv.css"><main id="main"></main><div id="toast"></div><script type="module" src="/harness.js"></script>');
  const file = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, ""));
  try { res.writeHead(200, { "content-type": T[extname(file)] ?? "application/octet-stream" }).end(await readFile(file)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
let failed = 0;
const ok = (cond, what) => { if (cond) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what}`); } };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, colorScheme: process.env.DARK ? "dark" : "light" });
await ctx.route(/fonts\.g/, (r) => r.abort());
const p = await ctx.newPage();
await p.clock.setFixedTime(new Date(2026, 11, 22, 12, 55));
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
await p.goto(`${base}/harness.html#/records`);
const V = "#rcView", L = "#mvLayer", settle = () => p.waitForTimeout(250);
await p.waitForSelector(`${V} #rcAddName`, { timeout: 15000 });
const recs = (c) => p.evaluate((c) => [...(window.FAKE.data.get(c)?.values() ?? [])], c);
const text = () => p.innerText(V);
const fill = async (id, v) => { await p.fill(`${L} #f_${id}`, String(v)); };
const save = async () => { await p.click(`${L} #sv`); await settle(); };
const go = async (h) => { await p.evaluate((h) => { location.hash = h; }, h); await settle(); };
const HEALTH = /insulin|sugar|glucose|diabet|dose|medic|blood|patient|mg\/dl|clinic|doctor/i;
const seen = [];   // every sheet's and page's words, checked at the end
let shotN = 0;
const look = async () => { seen.push(await p.innerText("body")); if (process.env.SHOTS) await p.screenshot({ path: `test-results/rctime/${String(++shotN).padStart(2, "0")}.png`, fullPage: true }); };
const own = async (name) => { await p.click(`${L} #iadd`); await p.fill(`${L} #inew`, name); await p.click(`${L} #inewok`); };

await p.click(`${V} #rcAddName`); await fill("nm", "Pa"); await save();
const pa = (await recs("rcNames")).find((n) => n.name === "Pa");
const addHead = async (title, kind) => { await go(`#/records/${pa.id}`); await p.click(`${V} #rcAddHead`); await fill("ht", title); await p.click(`${L} [data-k="${kind}"]`); await save(); return (await recs("rcHeads")).find((h) => h.title === title); };

// an item that notes an amount at three times of its own names
const hA = await addHead("Shots", "routine");
await p.click(`${V} #rcAddItem`); await fill("il", "Quick one");
await p.click(`${L} [data-q="Morning"]`); for (const z of ["Breakfast", "Lunch", "Dinner"]) await own(z);
await p.check(`${L} #f_iamt`); await fill("iunit", "u"); await look(); await save();
const quick = (await recs("rcItems")).find((x) => x.label === "Quick one");
ok(quick?.amt === "u" && quick.slots.join() === "Breakfast,Lunch,Dinner" && !!quick.habit, "an item with its own times notes an amount (u) each time, in Habits");

// a value with two planned checks
const hV = await addHead("Levels", "values");
await p.click(`${V} #rcAddField`); await fill("fl", "Level"); await fill("fu", "mg"); await fill("flo", "80"); await fill("fhi", "180");
await p.check(`${L} #f_fplan`); for (const z of ["Early", "After lunch"]) { await p.fill(`${L} #fpnew`, z); await p.click(`${L} #fpok`); }
await look(); await save();
const lvl = (await recs("rcFields")).find((f) => f.label === "Level");
ok(lvl?.plan?.join() === "Early,After lunch" && lvl.planFrom === "2026-12-22" && !!lvl.habit && (await recs("habits")).some((h) => h.id === lvl.habit && h.slots?.join() === "Early,After lunch"), "a value with planned checks (Early, After lunch), its checks in Habits");

// a meal noted together with the amount and a value before
const hM = await addHead("Meals", "routine");
await p.click(`${V} #rcAddItem`); await fill("il", "Meal");
await p.click(`${L} [data-q="Morning"]`); for (const z of ["Breakfast", "Lunch", "Dinner"]) await own(z);
await p.click(`${L} .rctog summary`);
await p.selectOption(`${L} [data-tp="Lunch"]`, `${quick.id}|Lunch`); await p.selectOption(`${L} [data-ta="Lunch"]`, lvl.id); await look(); await save();
const meal = (await recs("rcItems")).find((x) => x.label === "Meal");
ok(meal?.with?.Lunch?.parts?.[0]?.item === quick.id && meal.with.Lunch.ask === lvl.id, "the meal's Lunch is noted together with Quick one · Lunch, asking Level before");

// remind 2 hours after the meal's lunch
await go(`#/records/${pa.id}/f/${lvl.id}`); await p.click(`${V} [data-fedit="${lvl.id}"]`);
await p.selectOption(`${L} [data-af="After lunch"]`, `${meal.id}|Lunch`); await save();
ok((await recs("rcFields")).find((f) => f.id === lvl.id)?.after?.["After lunch"]?.mins === 120, "After lunch: remind 2 hours after Meal · Lunch");

// Habits: the meal's pill opens the together sheet; the amount at 12:55, the meal at 1:00
await go(`#/records/${pa.id}/h/${hA.id}`);
ok(await p.evaluate((id) => window.HOOKTAP(id, "2026-12-22", "Lunch"), meal.habit), "the meal's Lunch pill in Habits opens a sheet instead of a plain tick");
await settle(); await look();
ok(await p.isVisible(`${L} #npa0`) && await p.isVisible(`${L} #nask`), "the Lunch sheet: the meal, Quick one's amount and Level before");
await p.fill(`${L} #npa0`, "8"); await p.fill(`${L} #npt0`, "12:55"); await p.fill(`${L} #nat`, "13:00"); await save();
const tk = await recs("rcTakes"), logs = await recs("habitLog");
ok(tk.some((t) => t.item === quick.id && t.slot === "Lunch" && t.amt === 8 && t.at === "12:55") && tk.some((t) => t.item === meal.id && t.slot === "Lunch" && t.at === "13:00"), "saved: Quick one 8 u at 12:55 and the meal at 1pm, each with its own time");
ok(logs.some((l) => l.h === quick.habit && l.d === "2026-12-22" && l.s?.includes("Lunch")) && logs.some((l) => l.h === meal.habit && l.s?.includes("Lunch")), "both ticked in Habits");
ok(/Lunch · 8 u/.test(await p.evaluate((id) => window.CHIPS(id, "2026-12-22"), quick.habit)), "Habits' pill says Lunch · 8 u");
ok(!(await recs("rcVals")).some((v) => v.slot === "Before Lunch"), "nothing typed for the value before: nothing saved for it");

// the check: noted at 3pm; Early skipped with a reason
await p.clock.setFixedTime(new Date(2026, 11, 22, 15, 0));
await p.evaluate((id) => window.HOOKTAP(id, "2026-12-22", "After lunch"), lvl.habit); await settle(); await look();
await p.fill(`${L} #f_nv`, "198"); await save();
await p.evaluate((id) => window.HOOKTAP(id, "2026-12-22", "Early"), lvl.habit); await settle();
await p.click(`${L} .rcskip summary`); await p.click(`${L} [data-why="Not at home"]`); await settle();
const vs = await recs("rcVals");
ok(vs.some((v) => v.field === lvl.id && v.slot === "After lunch" && v.v === 198 && v.at === "15:00") && vs.some((v) => v.slot === "Early" && v.skip === "Not at home" && v.v === ""), "After lunch 198 at 3pm; Early skipped (not at home)");

// a past day, from the Day view
await go(`#/records/${pa.id}/day`); await look();
ok(/12:55pm[\s\S]*Lunch[\s\S]*8 u/.test(await text()) && /198 mg ▲/.test(await text()) && /skipped · not at home/.test(await text()), "Day: by time, 198 above the range, Early skipped");
ok(/Lunch: .*Quick one 12:55pm.*198 mg at 3pm \(2 h after\)|Lunch: .*Meal 1pm.*198 mg at 3pm \(2 h after\)/.test(await text()), "the plain fact: Lunch, the times, 198 at 3pm, 2 h after");
ok(await p.isVisible(`${V} svg.dvchart`), "the day's timeline is drawn");
await p.click(`${V} #rcPast`); await settle(); await look();
ok(await p.inputValue(`${L} #f_pd`) === "2026-12-21", "Add a past day starts on yesterday");
await p.fill(`${L} [data-v="v|${lvl.id}|Early"]`, "138"); await p.fill(`${L} [data-at="v|${lvl.id}|Early"]`, "07:30");
await p.fill(`${L} [data-v="t|${quick.id}|Breakfast"]`, "6"); await p.fill(`${L} [data-at="t|${quick.id}|Breakfast"]`, "08:35");
await p.click(`${L} #sv1`); await settle();
const v21 = (await recs("rcVals")).filter((v) => v.date === "2026-12-21"), t21 = (await recs("rcTakes")).filter((t) => t.date === "2026-12-21");
ok(v21.length === 1 && v21[0].v === 138 && v21[0].at === "07:30" && t21.length === 1 && t21[0].amt === 6, "the past day keeps what was typed and nothing else (blank = not noted)");

// the week: the average day
await p.click(`${V} [data-dayv="week"]`); await settle(); await look();
const wk = await text();
ok(/Checks noted\s*2 \/ 4/.test(wk), `Week: checks noted 2 of 4 (got ${wk.match(/Checks noted\s*\S+ \/ \S+/)?.[0]})`);
ok(/After lunch[\s\S]*198[\s\S]*1 reading/.test(wk) && /Early[\s\S]*138[\s\S]*1 skipped/.test(wk), "each check: its average, readings, skipped");
await p.click(`${V} [data-dayv="month"]`); await settle(); await look();
ok(/December 2026/.test(await text()), "Month: December 2026");
const dl = p.waitForEvent("download"); await p.click(`${V} #rcDayPdf`); const pdf = await dl;
ok(/Pa 2026-12-01 to 2026-12-31\.pdf/.test(pdf.suggestedFilename()), "the month saves as a PDF");

// the value's page lists the skipped one; deleting the item takes its times with it
await go(`#/records/${pa.id}/f/${lvl.id}`);
ok(/Skipped[\s\S]*Not at home/.test(await text()), "the value's page lists what was skipped");
// the Phase 1 review's fixes (23 Dec 2026): dates corrected, skipping, a missing amount, a past day, a renamed time
const day = async (d) => (await recs("rcTakes")).filter((t) => t.date === d && !t.deleted).map((t) => `${t.item === quick.id ? "Q" : "M"} ${t.slot} ${t.skip ?? t.amt ?? "-"}`).sort().join(", ");
const ticks = async (h, d) => ((await recs("habitLog")).find((l) => l.h === h && l.d === d && !l.deleted)?.s ?? []).join();
const tap = async (h, d, s) => { await p.evaluate(([h, d, s]) => window.HOOKTAP(h, d, s), [h, d, s]); await settle(); };
await tap(quick.habit, "2026-12-22", "Dinner"); await p.fill(`${L} #namt`, "7"); await save();
await tap(quick.habit, "2026-12-22", "Dinner"); await p.fill(`${L} #f_nd`, "2026-12-21"); await save();
ok(await day("2026-12-21") === "Q Breakfast 6, Q Dinner 7" && !/Dinner/.test(await day("2026-12-22")) && await ticks(quick.habit, "2026-12-22") === "Lunch" && await ticks(quick.habit, "2026-12-21") === "Breakfast,Dinner", `a corrected date moves the entry and its tick (${await day("2026-12-21")} | ${await day("2026-12-22")})`);
await tap(meal.habit, "2026-12-22", "Lunch"); await p.click(`${L} .rcskip summary`); await p.click(`${L} [data-why="Forgot"]`); await settle();
ok(await day("2026-12-22") === "M Lunch Forgot, Q Lunch 8", `skipping the meal keeps the amount already noted (${await day("2026-12-22")})`);
await tap(meal.habit, "2026-12-22", "Lunch"); await p.check(`${L} #np0`); await p.fill(`${L} #npa0`, ""); await save(); await look();
ok(/How much of Quick one\? Last time: 8 u/.test(await p.innerText(L)) && await p.isVisible(`${L} #sv0`) && await day("2026-12-22") === "M Lunch Forgot, Q Lunch 8", "a ticked item with no amount asks for it, and saves nothing yet");
await p.fill(`${L} #npa0`, "9"); await save();
ok(await day("2026-12-22") === "M Lunch -, Q Lunch 9", "…typing it and Save saves both");
await tap(quick.habit, "2026-12-22", "Breakfast"); await p.click(`${L} #sv`); await settle(); await p.click(`${L} #sv0`); await settle();
ok(/Q Breakfast -/.test(await day("2026-12-22")), "…or Save without the amount");
await tap(lvl.habit, "2026-12-22", "After lunch"); await p.fill(`${L} #f_nd`, "2026-12-21"); await save();
ok(await ticks(lvl.habit, "2026-12-22") === "" && await ticks(lvl.habit, "2026-12-21") === "Early,After lunch", "a check moved to another day takes its tick along");
await go(`#/records/${pa.id}/day`); await p.click(`${V} #rcPast`); await settle();
await p.fill(`${L} [data-v="t|${quick.id}|Dinner"]`, ""); await p.fill(`${L} [data-v="v|${lvl.id}|Early"]`, ""); await p.click(`${L} #sv1`); await settle();
ok(await day("2026-12-21") === "Q Breakfast 6" && !(await recs("rcVals")).some((v) => v.date === "2026-12-21" && v.slot === "Early") && await ticks(quick.habit, "2026-12-21") === "Breakfast", "Add a past day: clearing a number removes it, and its tick");
await p.click(`${V} #rcPast`); await settle(); await p.fill(`${L} [data-v="t|${quick.id}|Lunch"]`, "11"); await p.fill(`${L} #f_pd`, "2026-12-20"); await p.dispatchEvent(`${L} #f_pd`, "change"); await settle();
ok(await p.inputValue(`${L} [data-v="t|${quick.id}|Lunch"]`) === "11" && await p.inputValue(`${L} [data-v="t|${quick.id}|Breakfast"]`) === "" && await p.inputValue(`${L} #f_pd`) === "2026-12-20", "…changing the date keeps what was typed, and only that");
await p.click(`${L} #cx`); await settle();
await p.evaluate((id) => window.ITEMFORM(id), meal.id); await settle();
await p.click(`${L} [data-rm="Lunch"]`); await own("Midday"); await save(); await look();
ok(/Is this a new name for Lunch\?/.test(await p.innerText(L)) && /1 past entry and a reminder: After lunch, 2 hours later/.test(await p.innerText(L)), `a time taken off and another added: asks if it's a new name (${(await p.innerText(L)).slice(0, 160).replace(/\n+/g, " / ")})`);
await p.click(`${L} [data-to="0"]`); await settle();
{ const m = (await recs("rcItems")).find((x) => x.id === meal.id), f = (await recs("rcFields")).find((x) => x.id === lvl.id);
  ok(m.slots.includes("Midday") && !m.slots.includes("Lunch") && m.with?.Midday?.parts?.[0]?.item === quick.id && !m.with.Lunch && f.after?.["After lunch"]?.slot === "Midday" && /M Midday -/.test(await day("2026-12-22")) && await ticks(meal.habit, "2026-12-22") === "Midday", "…yes: entries, ticks, the reminder and what's noted together move to the new name"); }
const bad = seen.join("\n").match(HEALTH);
ok(!bad, `no health words on these screens${bad ? `: "${bad[0]}"` : ""}`);
ok(!errors.length, `no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
await browser.close(); server.close();
console.log(failed ? `✗ ${failed} failed` : "rctimeflow: all passed");
process.exit(failed ? 1 : 0);
