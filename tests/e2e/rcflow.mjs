// Records (11 Dec 2026), used the way the owner described it, on a phone, on a fixed day (Friday 11 Dec 2026):
// a name (Me); Details with fields of several types, one keeping history; Values over time with a range and a value
// outside it; a Routine item shown in Habits, with a count left, then stopped; an Events entry at a place, starting
// one item and stopping another, with files, a next step (on Home and Calendar (unit test)) and an amount added to Money; a
// Files entry with values typed from it; a List; the timeline; the Summary and its PDF; a second name copying the
// first's headings; no wording from a health area anywhere in the app.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const harness = (await build({ entryPoints: ["tests/e2e/rc-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022", define: { __HEALTH__: "false" } })).outputFiles[0].text;
const T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm" };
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

const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
await ctx.route(/fonts\.g/, (r) => r.abort());
const p = await ctx.newPage();
await p.clock.setFixedTime(new Date(2026, 11, 11, 10, 0));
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

// a name, and a Details heading with fields
await p.click(`${V} #rcAddName`); await fill("nm", "Me"); await save();
const me = (await recs("rcNames"))[0];
ok(me?.name === "Me" && (await p.evaluate(() => location.hash)) === `#/records/${me.id}`, "adds a name (Me) and opens it");
const addHead = async (title, kind) => { await p.click(`${V} #rcAddHead`); await fill("ht", title); await p.click(`${L} [data-k="${kind}"]`); await save(); return (await recs("rcHeads")).find((h) => h.title === title); };
const about = await addHead("About me", "details");
ok(about?.kind === "details" && (await p.evaluate(() => location.hash)).endsWith(`/h/${about.id}`), "adds a heading in his own words (About me, Details) and opens it");
const addField = async (label, type, more = async () => {}) => { await p.click(`${V} #rcAddField`); await fill("fl", label); if (type) await p.click(`${L} [data-t="${type}"]`); await more(); await save(); return (await recs("rcFields")).find((f) => f.label === label); };
const dob = await addField("Date of birth", "date");
const gender = await addField("Gender", "choice", async () => { await fill("fo", "Male\nFemale\nOther"); });
const weight = await addField("Weight", "number", async () => { await fill("fu", "kg"); await p.check(`${L} #f_fh`); await p.check(`${L} #f_fsum`); });
ok(dob?.type === "date" && gender?.options?.length === 3 && weight?.hist === 1 && weight?.unit === "kg", "fields of different types: a date, a choice of three, a number in kg keeping history");
// (with the keyboard: the row's name is its button)
await p.focus(`${V} [data-field="${dob.id}"] .t`); await p.keyboard.press("Enter"); await settle(); await fill("vv", "1988-03-04"); await save();
await p.click(`${V} [data-field="${gender.id}"]`); await p.click(`${L} .rcradio:has-text("Male")`); await save();
await p.click(`${V} [data-field="${weight.id}"]`); await fill("vv", "80.2"); await fill("vd", "2026-10-01"); await save();
await p.click(`${V} [data-field="${weight.id}"]`); await fill("vv", "78.4"); await save();
ok(/38 years/.test(await text()) && /Male/.test(await text()) && /78\.4 kg/.test(await text()), "values filled in: age worked out from the date of birth (38 years), the choice, the latest weight");
ok((await recs("rcVals")).filter((v) => v.field === weight.id).length === 2, "…the weight keeps both values, each with its date");

// Values over time, with his own range
// pin a Details heading as a card, with Show (approved 17 Dec 2026)
{ const det = (await recs("rcHeads")).find((h) => h.who === me.id && h.kind === "details");
  await go(`#/records/${me.id}/h/${det.id}`); await p.click(`${V} #rcEditHead`); await settle();
  await p.click(`${L} label:has(#f_hpin)`); await save();
  await go(`#/records/${me.id}`);
  const card = await p.$eval(`${V} .rcpin`, (e) => e.textContent).catch(() => "");
  ok(/38 years/.test(card) && /78\.4 kg/.test(card), `a pinned Details heading shows as a card at the top of the name's page (${card.replace(/\s+/g, " ").slice(0, 90)})`);
  await p.click(`${V} [data-showcard]`); await settle();
  ok(!!(await p.$(`${L} .rcbig`)) && /78\.4 kg/.test(await p.innerText(`${L} .rcbig`)), "…Show opens it in large text");
  await p.click(`${L} #cx`); await settle(); }
await go(`#/records/${me.id}`);
const params = await addHead("Parameters", "values");
await p.click(`${V} #rcAddField`); await fill("fl", "HbA1c"); await fill("fu", "%"); await fill("flo", "4"); await fill("fhi", "5.6"); await save();
const a1c = (await recs("rcFields")).find((f) => f.label === "HbA1c");
await p.click(`${V} a.row`); await settle();
ok((await p.evaluate(() => location.hash)).endsWith(`/f/${a1c.id}`), "a value to follow opens its own page");
for (const [v, d] of [["5.6", "2026-03-03"], ["5.9", "2026-08-01"], ["6.1", "2026-12-02"]]) { await p.click(`${V} #rcAddVal`); await fill("vv", v); await fill("vd", d); await save(); }
ok(!!(await p.$(`${V} .rcchart polyline`)) && !!(await p.$(`${V} .rcchart .band`)) && /6\.1 %? ▲/.test(await text()), "its history: a chart with his range shaded, the latest marked above the range");
await go(`#/records/${me.id}`);
ok(/1 outside your range/.test(await text()), "the name's page says one value is outside its range");

// Two numbers, tags and worked-out values (approved 17 Dec 2026)
await go(`#/records/${me.id}/h/${params.id}`);
await p.click(`${V} #rcAddField`); await fill("fl", "BP"); await p.click(`${L} [data-sh="pair"]`);
ok(!(await p.$eval(`${L} #frange2`, (e) => e.hidden)), "two numbers: a range for the second number appears");
await fill("fhi", "130"); await fill("fhi2", "85"); await fill("ftg", "Morning\nEvening"); await save();
const bp = (await recs("rcFields")).find((f) => f.label === "BP");
ok(bp?.shape === "pair" && bp.hi2 === 85 && bp.tags?.join() === "Morning,Evening", "…saved with both ranges and its tags");
await go(`#/records/${me.id}/f/${bp.id}`);
await p.click(`${V} #rcAddVal`); await fill("vv", "128"); await p.click(`${L} #cx`).catch(() => {}); await settle();
await p.click(`${V} #rcAddVal`); await fill("vv", "128"); await save();
ok(!!(await p.$(`${L} .sheet`)), "…only one number filled: it asks for both");
await fill("vv2", "90"); await p.click(`${L} .rcradio:has-text("Evening")`); await save();
const bv = (await recs("rcVals")).find((v) => v.field === bp.id);
ok(bv?.v === 128 && bv.v2 === 90 && bv.tag === "Evening", "…saved as 128/90 with its tag");
ok(/128\/90/.test(await text()) && /Evening/.test(await text()) && /▲/.test(await text()), "…shown as 128/90, its tag, and above the range by its second number");
await go(`#/records/${me.id}/h/${params.id}`);
await p.click(`${V} #rcAddField`); await fill("fl", "Weight x2"); await p.click(`${L} [data-sh="calc"]`); await fill("ff", "{Nope} * 2"); await save();
ok(!!(await p.$(`${L} .sheet`)), "worked out: a name that isn't a field is refused");
await fill("ff", "{Weight} * 2"); await save();
ok(/Weight x2[\s\S]*156\.8/.test(await text()) && /worked out/.test(await text()), "…worked out from the latest weight (78.4 × 2 = 156.8)");
await go(`#/records/${me.id}`);

// Routine, in Habits
const routine = await addHead("Daily items", "routine");
await p.click(`${V} #rcAddItem`); await fill("il", "Item A"); await fill("ifrom", "2026-11-01"); await p.click(`${L} .rcslot:has-text("Night")`); await fill("ileft", "30"); await fill("ialert", "5"); await save();
const itemA = (await recs("rcItems")).find((x) => x.label === "Item A");
const habA = (await recs("habits")).find((h) => h.id === itemA?.habit);
ok(itemA?.slots.join() === "Morning,Night" && habA?.kind === "amount" && habA?.target === 2 && habA?.name === "Item A", "a Routine item, morning and night, shows in Habits (two ticks a day)");
ok((await recs("rcLog")).some((l) => l.item === itemA.id && l.what === "start"), "…its history says it started");
await p.evaluate(([h]) => { const id = `${h}_2026-12-11`; window.FAKE.writeMany([{ c: "habitLog", id, r: { id, h, d: "2026-12-11", v: 2 } }]); }, [itemA.habit]);
await go(`#/records/${me.id}/h/${routine.id}`);
ok(/28 left/.test(await text()), "two ticks in Habits today: 28 left of 30");
ok(/28 left · 14 days/.test(await text()), "…and how long that lasts at two a day");
{ const box = await p.$eval(`${V} .rcfall .rcstock`, (e) => e.textContent ?? "").catch(() => "");
  ok(/Stock28 left · 14 days/.test(box) && /Refill reminderat 5 left · \d+ \w+/.test(box) && /Skipped this monthnone/.test(box), `…its history card shows stock, the refill date, and nothing skipped before the first tick (${box})`); }
ok((habA?.slots ?? []).join() === "Morning,Night", "…its habit keeps the times, each ticked on its own (12 Dec 2026)");
// your own time, an icon, and the history saying what changed (approved mockups, 12 Dec 2026)
await p.click(`${V} [data-item="${itemA.id}"]`); await settle();
await p.click(`${L} #iadd`); await p.fill(`${L} #inew`, "After lunch"); await p.click(`${L} #inewok`);
await p.click(`${L} [data-q="Night"]`);
await p.click(`${L} [data-icon="💊"]`);
await save();
const itemA2 = (await recs("rcItems")).find((x) => x.id === itemA.id), habA2 = (await recs("habits")).find((h) => h.id === itemA.habit);
ok(itemA2.slots.join() === "Morning,After lunch" && itemA2.icon === "💊" && habA2.slots.join() === "Morning,After lunch" && habA2.icon === "💊" && habA2.target === 2, `your own time added, Night taken off, an icon: the habit follows (${itemA2.slots.join()})`);
const chg = (await recs("rcLog")).find((l) => l.item === itemA.id && l.what === "change");
ok(chg?.ch?.some((c) => c.k === "Times changed" && c.a === "Morning, Night" && c.b === "Morning, After lunch") && chg.ch.some((c) => c.k === "Icon changed"), "…the history notes what changed, old → new");
await go(`#/records/${me.id}/h/${routine.id}`);
// folded (16 Dec 2026): the latest change in one line; opened, the waterfall
ok(/Last: .*Times changed/.test(await p.innerText(`${V} .rcfall summary`)) && !(await p.$eval(`${V} .rcfall`, (d) => d.open)), "…history starts folded, its latest change in one line");
await p.click(`${V} .rcfall summary`); await p.waitForTimeout(200);
ok(/Times changed[\s\S]*Morning, Night[\s\S]*Morning, After lunch/.test(await p.innerText(`${V} .rcfall`)) && /Running/.test(await p.innerText(`${V} .rcfall`)), "…shown as a waterfall under the item, with what it was and what it is now");

// Events: a place, an item started, one stopped, files, next step, amount to Money
await go(`#/records/${me.id}`);
const visits = await addHead("Visits", "events");
await p.click(`${V} #rcAddEvent`);
await fill("et", "Review"); await fill("ed", "2026-12-02"); await fill("en", "Keep going.\nSee again in January.");
await p.selectOption(`${L} #f_place`, "+"); await settle();
await fill("pn", "Sunrise Clinic"); await fill("pp", "080 4000 0000"); await save();
ok(await p.$eval(`${L} #f_place`, (s) => s.selectedOptions[0]?.textContent) === "Sunrise Clinic", "a new place added from the entry comes back chosen");
await p.setInputFiles(`${L} #eFilesPick`, { name: "note.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
await p.waitForSelector(`${L} #eFiles [data-file]`, { timeout: 10000 }).catch(() => {});
await p.check(`${L} [data-stop="${itemA.id}"]`);
await p.click(`${L} #eAdd`); await fill("nl0", "Item B"); await fill("nu0", "2026-12-31");
await fill("enext", "2026-12-15"); await fill("enw", "Follow-up"); await p.check(`${L} #f_enearly`);
await fill("dcost", "800");
await save();
const ev = (await recs("rcEvents")).find((e) => e.title === "Review");
if (!ev) console.error("  errors:", errors.join(" / "), "| sheet:", (await p.innerText(L).catch(() => "")).slice(0, 300));
const itemB = (await recs("rcItems")).find((x) => x.label === "Item B");
ok(!!ev?.place && ev.next === "2026-12-15" && ev.cost === 80000 && !!ev.txnId && (await recs("txns")).some((t) => t.id === ev.txnId && t.amount === 80000), "an entry: at a place, a next step, ₹800 added to Money");
ok(ev?.early === 1, "…and a reminder the day before too");
ok((await recs("files")).some((f) => f.owner?.c === "rcEvents" && f.owner.id === ev.id), "…with a file attached (sealed, in Drive)");
ok((await recs("rcItems")).find((x) => x.id === itemA.id)?.stopped === "2026-12-02" && (await recs("habits")).find((h) => h.id === itemA.habit)?.stopped === "2026-12-02", "…stopping Item A from that date (and in Habits)");
ok(itemB?.from === "2026-12-02" && itemB.until === "2026-12-31" && itemB.by === ev.id && !!itemB.habit, "…and starting Item B there, until 31 Dec, in Habits");
await p.click(`${V} [data-event="${ev.id}"]`); await settle();
ok(/started here/.test(await p.innerText(`${L} .rclinks`)) && /stopped here/.test(await p.innerText(`${L} .rclinks`)), "the entry shows what it started and stopped");
await p.click(`${L} #cx`); await settle();
await go(`#/records/${me.id}`);
ok(/Follow-up/.test(await p.innerText(`${V} .rcup`)), "Coming up, at the top of the name's page: the follow-up");

// Files with values typed from them
await go(`#/records/${me.id}`);
const files = await addHead("Reports", "files");
await p.click(`${V} #rcAddDoc`); await fill("dt", "Test, December"); await fill("dd", "2026-12-09");
await p.setInputFiles(`${L} #dFilesPick`, { name: "report.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
await p.waitForSelector(`${L} #dFiles [data-file]`, { timeout: 10000 }).catch(() => {});
await p.click(`${L} .rcvals summary`); await fill(`dv_${a1c.id}`, "6.0"); await save();
const doc = (await recs("rcDocs")).find((d) => d.title === "Test, December");
ok(!!doc && (await recs("rcVals")).some((v) => v.field === a1c.id && v.v === 6 && v.src === doc.id && v.date === "2026-12-09"), "a Files entry; a value typed from it goes into Parameters, dated with the file");
await go(`#/records/${me.id}/f/${a1c.id}`);
ok(/from “Test, December”/.test(await text()), "…and the value's history says which file it came from");
// read values from a PDF with Claude (step 5, approved mockup 17 Dec 2026): only the names and the file's text go
{ const lines = ["SAMPLE LAB", "Glycated haemoglobin (HbA1c) | 6.2 | %"];
  const content = lines.map((l, i) => `BT /F1 11 Tf 50 ${780 - i * 18} Td (${l}) Tj ET`).join("\n");
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  let pdf = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  await mkdir("test-results", { recursive: true }); await writeFile("test-results/rc-report.pdf", pdf); }
await go(`#/records/${me.id}/h/${files.id}`);
await p.click(`${V} #rcAddDoc`); await fill("dt", "Lab, later"); await fill("dd", "2026-12-10");
await p.setInputFiles(`${L} #dFilesPick`, "test-results/rc-report.pdf");
await p.waitForSelector(`${L} #dFiles [data-file]`, { timeout: 10000 }).catch(() => {});
await p.click(`${L} .rcvals summary`); await p.click(`${L} #dread`);
await p.waitForFunction(() => window.SENT.length > 0 && !document.querySelector("#mvLayer #dread")?.disabled, null, { timeout: 20000 }).catch(() => {});
{ const sent = await p.evaluate(() => window.SENT.at(-1) ?? "");
  ok(/- HbA1c/.test(sent) && /Glycated haemoglobin \(HbA1c\) \| 6\.2/.test(sent) && !/Me\b|Test, December|1988/.test(sent), "Read values with Claude sends the field names and the PDF's text, nothing else");
  ok(await p.inputValue(`${L} #f_dv_${a1c.id}`) === "6.2", "…and fills in the value it found, to check before saving"); }
await save();
ok((await recs("rcVals")).some((v) => v.field === a1c.id && v.v === 6.2 && v.date === "2026-12-10"), "…saved, dated with the file");

// List and Summary
await go(`#/records/${me.id}`);
const avoid = await addHead("Things to avoid", "list");
await p.click(`${V} #rcEditHead`); await p.check(`${L} #f_hsum`); await save();
await p.click(`${V} #rcAddList`); await fill("ll", "Item X"); await fill("ln", "rash"); await save();
// Due: by a date, an age, every so often (step 5, approved mockup 17 Dec 2026)
await go(`#/records/${me.id}`);
const dueH = await addHead("Due", "due");
await go(`#/records/${me.id}/h/${dueH.id}`);
await p.click(`${V} #rcAddDue`); await fill("dl_l", "Booster"); await fill("dl_d", "2026-12-08"); await save();
await p.click(`${V} #rcAddDue`); await fill("dl_l", "Check at 40"); await p.click(`${L} [data-how="age"]`); await fill("dl_ay", "40"); await save();
await p.click(`${V} #rcAddDue`); await fill("dl_l", "Eye check"); await p.click(`${L} [data-how="every"]`); await fill("dl_en", "1"); await p.selectOption(`${L} #f_dl_eu`, "y"); await fill("dl_f", "2026-01-15"); await save();
{ const tx = await text(), dues = await recs("rcDue");
  ok(dues.length === 3 && dues.find((x) => x.label === "Check at 40")?.age === 480 && dues.find((x) => x.label === "Eye check")?.every === 12, "three things due: a date, an age (in months), every year");
  ok(/Booster\s*overdue 3 days/.test(tx) && /Check at 40\s*at 40 yrs · Mar 2028/.test(tx) && /Eye check\s*every year · Jan 2027/.test(tx), "…shown as overdue, at an age from the date of birth, and every year");
  ok(tx.indexOf("Booster") < tx.indexOf("Eye check") && tx.indexOf("Eye check") < tx.indexOf("Check at 40"), "…soonest first"); }
await p.click(`${V} [data-due="${(await recs("rcDue")).find((x) => x.label === "Booster").id}"]`); await settle();
await fill("dl_done", "2026-12-10"); await p.click(`${L} #dmark`); await settle();
ok(/Booster\s*done 10 Dec/.test(await text()) && (await recs("rcDue")).find((x) => x.label === "Booster").done?.join() === "2026-12-10", "…marked done on a date, it says so");
// an episode: readings and what was given at times, ended, with a PDF (step 5, approved mockup 17 Dec 2026)
await go(`#/records/${me.id}`);
const illH = await addHead("Illness", "events");
await go(`#/records/${me.id}/h/${illH.id}`);
await p.click(`${V} #rcAddEvent`); await fill("et", "Fever"); await fill("ed", "2026-12-10"); await p.check(`${L} #f_eep`); await save();
const fever = (await recs("rcEvents")).find((e) => e.title === "Fever");
ok(fever?.ep === 1 && /Episode · Fever[\s\S]*since 10 Dec[\s\S]*Nothing logged yet/.test(await text()), "an episode starts as a card on top");
const logIt = async (w, v, u, at) => { await p.click(`${V} [data-eplog="${fever.id}"]`); await settle(); await fill("ew", w); if (v !== "") await fill("ev", v); if (u) await fill("eu", u); await fill("eat", at); await save(); };
await logIt("Temp", "101.2", "°F", "2026-12-10T08:00");
await logIt("Syrup", "5", "ml", "2026-12-10T08:15");
await logIt("Temp", "99.1", "°F", "2026-12-10T21:00");
await logIt("Syrup", "5", "ml", "2026-12-10T14:00");
{ const tx = await text();
  ok(/Temp\s*101\.2 → 99\.1°F · 2 readings/.test(tx) && /Syrup\s*5 ml · 8:15am, 2pm/.test(tx), `…readings show first → last, what was given shows its times (${tx.match(/Episode[\s\S]*?End episode/)?.[0]?.replace(/\s+/g, " ")})`); }
const [epdl] = await Promise.all([p.waitForEvent("download", { timeout: 10000 }).catch(() => null), p.click(`${V} [data-eppdf="${fever.id}"]`)]);
const epBytes = epdl ? await readFile(await epdl.path()) : Buffer.from("");
ok(!!epdl && epBytes.slice(0, 5).toString() === "%PDF-" && epBytes.includes("Temp 101.2") && epBytes.includes("Syrup 5 ml"), "…saved as a PDF, every line with its time");
await p.click(`${V} [data-epend="${fever.id}"]`); await settle();
ok(!(await p.$(`${V} .rcep`)) && /Episode till 11 Dec · Temp 101\.2 → 99\.1°F/.test(await text()) && (await recs("rcEvents")).find((e) => e.id === fever.id)?.end === "2026-12-11", "…ended, it joins the timeline with its summary");
await go(`#/records/${me.id}/summary`);
const sum = await text();
ok(/Weight[\s\S]*78\.4 kg/.test(sum) && /Things to avoid[\s\S]*Item X \(rash\)/.test(sum), "the Summary shows what he chose: the weight, the things to avoid");
const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 10000 }).catch(() => null), p.click(`${V} #rcPdf`)]);
const pdfPath = dl ? await dl.path() : null, pdfBytes = pdfPath ? await readFile(pdfPath) : Buffer.from("");
ok(!!dl && /\.pdf$/.test(dl.suggestedFilename()) && pdfBytes.slice(0, 5).toString() === "%PDF-" && pdfBytes.includes("Item X"), "…and saves as a PDF");

// timeline
await go(`#/records/${me.id}/timeline`);
const tl = await text();
ok(tl.indexOf("Test, December") < tl.indexOf("Review") && /Item B started/.test(tl) && /HbA1c: 6\.1/.test(tl), "one timeline across headings, newest first");
// one column (16 Dec 2026: the history waterfall's grid had laid it out in overlapping columns)
{ const xs = await p.$$eval(`${V} .rctle`, (es) => es.map((e) => Math.round(e.getBoundingClientRect().left)));
  ok(xs.length > 2 && new Set(xs).size === 1, `…entries one under another, not in columns (${[...new Set(xs)].join(", ")})`); }

// the timeline between two dates as a PDF for the doctor (step 5, approved mockup 17 Dec 2026)
await p.fill(`${V} #rcFrom`, "2026-12-01"); await p.fill(`${V} #rcTo`, "2026-12-10");
{ const [d] = await Promise.all([p.waitForEvent("download", { timeout: 10000 }).catch(() => null), p.click(`${V} #rcTlPdf`)]);
  const b = d ? await readFile(await d.path()) : Buffer.from("");
  ok(!!d && b.slice(0, 5).toString() === "%PDF-" && b.includes("Episode") && b.includes("Fever") && b.includes("HbA1c: 6.2") && !b.includes("Item A started"), "the timeline saves a chosen period as a PDF, only what's dated in it"); }

// a second name copying the first's headings, no values
await go("#/records");
await p.click(`${V} #rcAddName`); await fill("nm", "Dad"); await p.selectOption(`${L} #f_from`, me.id); await save();
const dad = (await recs("rcNames")).find((n) => n.name === "Dad");
const dadHeads = (await recs("rcHeads")).filter((h) => h.who === dad.id);
const allF = await recs("rcFields"), dadF = allF.filter((f) => dadHeads.some((h) => h.id === f.head));
ok(dadHeads.length === 8 && dadF.length === 6 && !(await recs("rcVals")).some((v) => dadF.some((f) => f.id === v.field)), "a second name copies the first's headings and fields, without values");
await go("#/records");
ok(/Places and people[\s\S]*1 saved/.test(await text()), "places and people: the clinic, saved once");

ok(!errors.length, `no page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
await browser.close(); server.close();
console.log(failed ? `✗ ${failed} failed` : "rcflow: all passed");
process.exit(failed ? 1 : 0);
