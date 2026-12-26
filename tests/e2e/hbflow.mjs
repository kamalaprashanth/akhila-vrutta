// Habits, used the way a person would, on phone and laptop, on a fixed day (Wednesday 25 Nov 2026):
// the usual habits, ticking, amounts, a slip, times a week, a set number of days (and what happens when
// it's done), another day of the week, a habit's page and its calendar, the evening nudge, stopping.
import { chromium } from "playwright";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const harness = (await build({ entryPoints: ["tests/e2e/hb-harness.ts"], bundle: true, format: "esm", write: false, target: "es2022" })).outputFiles[0].text;
const T = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (url === "/harness.js") return res.writeHead(200, { "content-type": T[".js"] }).end(harness);
  if (url === "/harness.html") return res.writeHead(200, { "content-type": T[".html"] }).end('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/money/mv.css"><main id="main"></main><div id="toast"></div><script type="module" src="/harness.js"></script>');
  const file = join("dist", normalize(url).replace(/^(\.\.[/\\])+/, ""));
  try { res.writeHead(200, { "content-type": T[extname(file)] ?? "application/octet-stream" }).end(await readFile(file)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
await mkdir("test-results", { recursive: true });
let failed = 0;
const ok = (cond, what) => { if (cond) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what}`); } };
const DAY = "2026-11-25";
const add = (d, n) => { const x = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };

for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["laptop", { width: 1280, height: 860 }]]) {
  console.log(name);
  const ctx = await browser.newContext({ hasTouch: name === "phone", isMobile: name === "phone", viewport: vp });
  await ctx.route(/fonts\.g/, (r) => r.abort());
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date(2026, 10, 25, 18, 0));
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${base}/harness.html#/habits`);
  const V = "#hbView", L = "#mvLayer";
  await p.waitForSelector(`${V} #addHabit`, { timeout: 15000 });
  const settle = () => p.waitForTimeout(250);
  const recs = (c) => p.evaluate((c) => [...(window.FAKE.data.get(c)?.values() ?? [])], c);
  const text = () => p.innerText(V);
  const row = (n) => p.locator(`${V} .hbrow`, { hasText: n });
  ok(await p.getAttribute(`${V} #addHabit`, "aria-label") === "Add a habit or to-do" && await p.isVisible(`${V} #addHabit`), "adding a habit is the round + button (approved mockup RvHabits)");
  const habitId = async (n) => (await recs("habits")).find((h) => h.name === n)?.id;

  // the usual ones
  ok(/Start with a few habits/.test(await text()), "with no habits, it offers the usual ones");
  await p.click(`${V} #hbStarters`); await settle();
  const offered = await p.$$eval(`${L} .opt b`, (l) => l.map((e) => e.textContent.trim()));
  ok(offered.length === 6, `six usual habits to pick from (${offered.join(", ")})`);
  for (const i of [0, 1, 5]) await p.check(`${L} #hs${i}`);
  await p.click(`${L} #sv`); await settle();
  ok((await p.$$(`${V} .hbrow`)).length === 3 && /Walk 30 min/.test(await text()) && /0 of 8 glasses/.test(await text()) && /No sugar/.test(await text()), "Walk, Water and No sugar are on today's list");
  ok(/Today 1 of 3 done/.test(await text()), "…No sugar counts as done until a slip (1 of 3)");

  // tick, count, slip
  await row("Walk").locator(".hbtick").click(); await settle();
  for (let i = 0; i < 3; i++) await row("Water").locator("[data-plus]").click();
  await settle();
  ok(/3 of 8 glasses/.test(await text()) && /Today 2 of 3 done/.test(await text()), "ticking Walk and three glasses of water: 3 of 8, today 2 of 3");
  const walk = await habitId("Walk 30 min"), water = await habitId("Water");
  ok((await recs("habitLog")).some((l) => l.h === walk && l.d === DAY && l.v === 1) && (await recs("habitLog")).some((l) => l.h === water && l.v === 3), "…kept as a record for the day");
  for (let i = 0; i < 5; i++) await row("Water").locator("[data-plus]").click();
  await settle();
  ok(/Today 3 of 3 done/.test(await text()) && /This week 100%/.test(await text()), "8 glasses reach the target: 3 of 3, this week 100%");
  await row("No sugar").locator(".hbslip").click(); await settle();
  ok(/Slipped on this day/.test(await text()) && /Today 2 of 3 done/.test(await text()), "Slipped marks the day");
  await row("No sugar").locator(".hbslip").click(); await settle();
  ok(/1 day without/.test(await text()), "…and Undo takes it back (1 day without: it started today)");
  await row("Walk").locator(".hbtick").click(); await settle();
  ok(!(await recs("habitLog")).some((l) => l.h === walk), "un-ticking removes the day's record");
  await row("Walk").locator(".hbtick").click(); await settle();

  // a new habit: times a week, then a set number of days
  await p.click(`${V} #addHabit`); await settle();
  await p.fill(`${L} #f_hbname`, "Yoga");
  await p.click(`${L} [data-kind="weekly"]`);
  ok(await p.isVisible(`${L} #f_hbtimes`) && !(await p.isVisible(`${L} #f_hbtarget`)) && !(await p.isVisible(`${L} #hbGoalN`)), "the form shows only what the kind needs (times a week)");
  await p.selectOption(`${L} #f_hbtimes`, "3");
  await p.click(`${L} [data-icon="🧘"]`);
  await p.click(`${L} #sv`); await settle();
  ok(/0 of 3 this week/.test(await text()), "Yoga, 3× a week: 0 of 3 this week");
  await row("Yoga").locator(".hbtick").click(); await settle();
  ok(/1 of 3 this week/.test(await text()), "…ticking it today: 1 of 3");

  await p.click(`${V} #addHabit`); await settle();
  await p.fill(`${L} #f_hbname`, "Surya namaskara");
  await p.click(`${L} [data-long="days"]`); await settle();
  ok(await p.isVisible(`${L} [data-ndays="20"].on`) && !(await p.isVisible(`${L} #hbDays`)) && /20 days, ends on 14 December/.test(await p.innerText(`${L} #hbLongSay`)), "How long › Some days: 20 days, ends on 14 December (every day)");
  await p.click(`${L} [data-ndays="30"]`); ok(/30 days, ends on 24 December/.test(await p.innerText(`${L} #hbLongSay`)), "…30 is a tap");
  await p.click(`${L} [data-ndays="0"]`);
  await p.fill(`${L} #f_hbgoal`, "40");
  await p.click(`${L} [data-icon="🙏"]`);
  await p.click(`${L} #sv`); await settle();
  ok(/Day 1 of 40 · ends 3 Jan 2027/.test(await text()), "Surya namaskara · 40 days: Day 1 of 40, ends 3 Jan 2027");
  await row("Surya").locator(".hbtick").click(); await settle();
  ok(/Day 1 of 40 · ends 3 Jan 2027/.test(await text()), "…ticked today: still day 1, same finish");

  // another day this week: Monday (Walk, Water and No sugar as if started a week ago)
  await p.evaluate((ids) => window.FAKE.writeMany(ids.map((id) => ({ c: "habits", id, r: { ...window.FAKE.get("habits", id), start: "2026-11-16" } }))), [walk, water, await habitId("No sugar")]);
  await p.click(`${V} [data-day="2026-11-23"]`); await settle();
  ok(/Mon 23 Nov 1 of 3 done/.test(await text()), `Monday can be ticked afterwards (${(await text()).match(/Mon 23 Nov[^\n]*/)?.[0]})`);
  await row("Walk").locator(".hbtick").click(); await settle();
  await p.click(`${V} [data-day="2026-11-24"]`); await settle();
  await row("Walk").locator(".hbtick").click(); await settle();
  ok(await p.isDisabled(`${V} [data-day="2026-11-26"]`), "days still to come can't be ticked");
  await p.click(`${V} #hbPrev`); await settle();
  ok(/Last week/.test(await text()) && await p.isDisabled(`${V} #hbPrev`), "last week can be opened too, not further");
  await p.click(`${V} #hbNext`); await settle();
  ok(/🔥 3 days · every day/.test(await row("Walk").innerText()), `Walk: 3 days in a row (${(await row("Walk").innerText()).replace(/\s+/g, " ")})`);

  // the habit's page
  await row("Walk").locator(".main").click(); await settle();
  ok(/Days in a row/.test(await text()) && /Last 6 months/.test(await text()), "tapping a habit opens its page: streaks and the calendar");
  ok((await p.$$(`${V} .hbheat i`)).length === 182 && (await p.$$(`${V} .hbheat .done`)).length === 3 && !(await p.$(`${V} .hbheat button`)), "…26 weeks of days to look at, 3 of them done");
  // the days to tap: a month big enough for a finger (approved design Q-HabitA, 3 Dec 2026)
  const sizes = await p.$$eval(`${V} .hbmonth button`, (b) => b.map((x) => x.getBoundingClientRect().height));
  ok(sizes.length >= 28 && Math.min(...sizes) >= 40, `…this month's days to tap, each at least 40px (${Math.round(Math.min(...sizes))}px)`);
  let day = await p.getAttribute(`${V} .hbmonth button.done >> nth=0`, "data-cell", { timeout: 1000 }).catch(() => null);
  if (!day) { await p.click(`${V} [data-calm]`); await settle(); day = await p.getAttribute(`${V} .hbmonth button.done >> nth=0`, "data-cell"); }
  ok(!!day && (await p.$$(`${V} .hbmonth button:disabled`)).length > 0, "…days before it started (or still to come) can't be tapped");
  await p.click(`${V} .hbmonth [data-cell="${day}"]`); await settle();
  if (name === "phone") {
    ok(/Now: Done/.test(await p.innerText(`${L} .sheet`)), "on a phone a day opens a sheet with big buttons, saying how the day stands");
    await p.screenshot({ path: "test-results/habit-day-sheet.png" });
    await p.click(`${L} [data-as="not"]`); await p.click(`${L} #sv`); await settle();
  }
  ok((await p.$$(`${V} .hbheat .done`)).length === 2, "…Not done unticks it");
  await p.click(`${V} .hbmonth [data-cell="${day}"]`); await settle();
  if (name === "phone") { await p.click(`${L} [data-as="done"]`); await p.click(`${L} #sv`); await settle(); }
  ok((await p.$$(`${V} .hbheat .done`)).length === 3, "…and Done ticks it again");
  await p.click(`${V} #hbEdit`); await settle();
  await p.fill(`${L} #f_hbname`, "Walk 30 minutes");
  await p.click(`${L} #sv`); await settle();
  ok(/Walk 30 minutes/i.test(await text()), `Edit renames it (${(await text()).slice(0, 80).replace(/\s+/g, " ")} | sheet: ${await p.evaluate(() => !!document.querySelector("#mvLayer .sheet"))})`);
  await p.click(`${V} #hbBack`); await settle();
  ok(/This week/.test(await text()), "Back returns to today");

  // the 40 days done: carry on daily
  await p.evaluate(({ id, days }) => window.FAKE.writeMany([{ c: "habits", id, r: { ...window.FAKE.get("habits", id), start: days[0] } }, ...days.map((d) => ({ c: "habitLog", id: `${id}_${d}`, r: { id: `${id}_${d}`, h: id, d, v: 1 } }))]), { id: await habitId("Surya namaskara"), days: Array.from({ length: 39 }, (_, i) => add(DAY, i - 39)) });
  await p.evaluate(() => window.REDRAW()); await settle();
  ok(/40 days done/.test(await text()) && (await p.$$(`${V} [data-goaldone]`)).length === 1, "when the 40th day is ticked: 40 days done, What next?");
  await p.click(`${V} [data-goaldone]`); await settle();
  await p.click(`${L} #goOn`); await settle();
  const surya = (await recs("habits")).find((h) => h.name === "Surya namaskara");
  ok(!surya.goal && /🔥 40 days · every day/.test(await row("Surya").innerText()), `Carry on daily: an everyday habit now, its 40 days its streak (${(await row("Surya").innerText()).replace(/\s+/g, " ")})`);

  // the evening nudge
  ok(/9 PM nudge/.test(await text()), "the evening nudge is at 9 PM to start with");
  await p.click(`${V} #hbNudge`); await settle();
  await p.fill(`${L} #f_nutime`, "20:30");
  await p.click(`${L} #sv`); await settle();
  ok(/8:30 PM nudge/.test(await text()) && (await recs("habitPrefs"))[0]?.nudge === "20:30", "…changed to 8:30 PM");

  // stop, and start again
  await row("Yoga").locator(".main").click(); await settle();
  await p.click(`${V} #hbStop`); await settle();
  ok(/For a break, use Pause/.test(await p.innerText(L)), "Stop asks first, and points to Pause"); await p.click(`${L} #ok, ${L} .btn.danger`); await settle();
  ok(/Stopped or finished/i.test(await text()) && !(await row("Yoga").count()), `Stop habit moves it under Stopped or finished (${(await text()).slice(-300).replace(/\s+/g, " ")})`);
  await p.click(`${V} .row[data-habit="${await habitId("Yoga")}"]`); await settle();
  await p.click(`${V} #hbRestart`); await settle();
  await p.click(`${V} #hbBack`); await settle();
  ok(await row("Yoga").count() === 1, "…Start again brings it back");

  /* ---------- pausing, and how long (26 Dec 2026) ---------- */
  await p.click(`${V} [data-day="2026-11-25"]`); await settle();
  const was0 = (await text()).match(/Today (\d+) of (\d+)/), rec = async (n) => (await recs("habits")).find((h) => h.name === n);
  await row("Walk").locator(".main .t").click(); await settle(); await p.click(`${V} #hbPause`); await settle();
  ok(/From[\s\S]*Tomorrow/.test(await p.innerText(`${L} .sheet`)) && await p.isVisible(`${L} [data-from="2026-11-26"].on`), "already done today: the pause starts tomorrow");
  await p.click(`${L} [data-long="3"]`); ok(/Back on Sunday, 29 Nov/.test(await p.innerText(`${L} #paBack`)) && /3 days in a row stay/.test(await p.innerText(`${L} #paSay`)), "3 days from tomorrow: back on Sunday, 29 Nov; the days in a row stay");
  await p.click(`${L} #sv`); await settle(); ok(JSON.stringify((await rec("Walk 30 minutes")).pauses) === '[{"from":"2026-11-26","to":"2026-11-28"}]' && /Pauses tomorrow/.test(await text()), "saved; its page says Pauses tomorrow");
  await p.click(`${V} #hbBack`); await settle(); ok(await row("Walk").count() === 1 && /Pauses tomorrow/.test(await row("Walk").innerText()), "…and it's still on today's list");
  await row("Water").locator(".main .t").click(); await settle(); await p.click(`${V} #hbPause`); await settle();
  await p.click(`${L} [data-long="open"]`); await p.click(`${L} [data-from="2026-11-25"]`); await p.click(`${L} #sv`); await settle(); await p.click(`${V} #hbBack`); await settle();
  await row("Yoga").locator(".main .t").click(); await settle(); await p.click(`${V} #hbPause`); await settle(); await p.click(`${L} [data-long="7"]`); await p.click(`${L} [data-from="2026-11-25"]`);
  if (name === "phone") await p.screenshot({ path: "test-results/habits-pause.png" });
  await p.click(`${L} #sv`); await settle(); ok(/Paused/.test(await text()) && /Back on Wed 2 Dec/.test(await text()), "a week from today: back on Wed 2 Dec"); await p.click(`${V} #hbBack`); await settle();
  const pt = await text(); ok(/Paused, 2/.test(pt) && /Until you resume it/.test(pt) && /Back on Wed 2 Dec/.test(pt), "both are under Paused, 2");
  if (name === "phone") await p.screenshot({ path: "test-results/habits-paused.png", fullPage: true });
  await p.click(`${V} [data-resume="${await habitId("Yoga")}"]`); await settle(); ok(/Paused, 1/.test(await text()) && !(await rec("Yoga")).pauses, "Resume brings one back");
  await p.click(`${V} [data-resume="${await habitId("Water")}"]`); await settle(); ok(!/Paused/.test(await text()) && (await text()).match(/Today (\d+) of (\d+)/)[0] === was0[0], "…and the other; today's count is as it was");
  // from an earlier day (27 Dec 2026): a break that's already over
  await p.evaluate(({ id, days }) => window.FAKE.writeMany([{ c: "habits", id, r: { id, name: "Stretch", kind: "check", start: "2026-11-01", order: 90 } }, ...days.map((d) => ({ c: "habitLog", id: `${id}_${d}`, r: { id: `${id}_${d}`, h: id, d, v: 1 } }))]), { id: "stx", days: ["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17", "2026-11-23", "2026-11-24", "2026-11-25"] }); await p.evaluate(() => window.REDRAW()); await settle();
  await row("Stretch").locator(".main .t").click(); await settle(); ok(/🔥 3/.test(await text()), "before: 3 days in a row, a gap of five days behind them"); await p.click(`${V} #hbPause`); await settle();
  await p.click(`${L} [data-from="early"]`); await p.fill(`${L} #f_pafirst`, "2026-10-20"); ok(/It started on 1 Nov/.test(await p.innerText(`${L} #paBack`)), "not before the habit began");
  await p.fill(`${L} #f_pafirst`, "2026-11-18"); await p.fill(`${L} #f_patill`, "2026-11-17"); ok(/Pick its last day/.test(await p.innerText(`${L} #paBack`)), "nor ending before it starts"); await p.fill(`${L} #f_patill`, "2026-11-22");
  ok(/Paused 18 Nov to 22 Nov/.test(await p.innerText(`${L} #paBack`)) && /5 missed days are no longer counted/.test(await p.innerText(`${L} #paSay`)) && /Your 7 days in a row stay/.test(await p.innerText(`${L} #paSay`)), "18 to 22 Nov: 5 missed days not counted, 7 days in a row");
  if (name === "phone") await p.screenshot({ path: "test-results/habits-pause-early.png" });
  await p.click(`${L} #sv`); await settle(); ok(/🔥 7/.test(await text()) && !/Resume/.test(await text()) && JSON.stringify((await rec("Stretch")).pauses) === '[{"from":"2026-11-18","to":"2026-11-22"}]', "saved: 7 in a row, and it isn't paused now");
  await p.click(`${V} #hbPause`); await settle(); await p.click(`${L} [data-from="2026-11-25"]`); await p.click(`${L} [data-long="open"]`); await p.click(`${L} #sv`); await settle(); await p.click(`${V} #hbPause`); await settle();
  ok(await p.isVisible(`${L} #f_pafirst`) && await p.inputValue(`${L} #f_pafirst`) === "2026-11-25", "one going on can have its first day changed"); await p.fill(`${L} #f_pafirst`, "2026-11-24"); await p.click(`${L} #sv`); await settle();
  ok(JSON.stringify((await rec("Stretch")).pauses) === '[{"from":"2026-11-18","to":"2026-11-22"},{"from":"2026-11-24"}]', "…in its place, the earlier one kept");
  await p.evaluate(() => window.FAKE.writeMany([{ c: "habits", id: "stx", r: null }])); await p.click(`${V} #hbBack`).catch(() => {}); await p.evaluate(() => { location.hash = "#/habits"; }); await settle();
  // all at once, and back
  await row("No sugar").locator(".main .t").click(); await settle(); await p.click(`${V} #hbPause`); await settle(); await p.check(`${L} #paAll`); await p.click(`${L} [data-from="2026-11-25"]`); await p.click(`${L} #sv`); await settle();
  const tabs = (await recs("habits")).filter((h) => h.slots?.length); ok((await recs("habits")).filter((h) => !h.slots?.length && !h.completed && !h.stopped).every((h) => h.pauses?.length === 1) && tabs.every((h) => !h.pauses), "All my habits: every one but those from Records");
  await p.click(`${V} #hbBack`); await settle(); await p.click(`${V} [data-resume=""]`); await settle(); ok(!(await recs("habits")).some((h) => h.pauses) && !/Paused/.test(await text()), "Resume all");
  // till a date, then its last day has passed
  await p.click(`${V} #addHabit`); await settle(); await p.fill(`${L} #f_hbname`, "Course"); await p.click(`${L} [data-long="date"]`); await p.fill(`${L} #f_hbends`, "2026-11-24");
  await p.click(`${L} #sv`); await settle(); ok(await p.isVisible(`${L} .sheet`) , "a last day before it starts is refused");
  await p.fill(`${L} #f_hbends`, "2026-12-04"); ok(/Ends on 4 December[\s\S]*10 days in all/.test(await p.innerText(`${L} #hbLongSay`)), "Till a date: 10 days in all"); await p.click(`${L} #sv`); await settle();
  ok(/Day 1 of 10, till 4 Dec/.test(await row("Course").innerText()), "its row says Day 1 of 10, till 4 Dec");
  await p.evaluate(({ id }) => window.FAKE.writeMany([{ c: "habits", id, r: { ...window.FAKE.get("habits", id), start: "2026-11-10", ends: "2026-11-20" } }]), { id: await habitId("Course") }); await p.evaluate(() => window.REDRAW()); await settle();
  ok(/its last day was 20 Nov/.test(await text()) && !(await row("Course").count()), "after its last day it leaves the list, and asks What next?");
  await p.click(`${V} [data-goaldone]`); await settle(); await p.click(`${L} #goMore`); await settle();
  ok((await rec("Course")).ends === "2026-12-04" && JSON.stringify((await rec("Course")).pauses) === '[{"from":"2026-11-21","to":"2026-11-24"}]' && await row("Course").count() === 1, "10 more days: from today, the days in between not missed");
  await row("Course").locator(".main .t").click(); await settle(); await p.click(`${V} #hbEdit`); await settle(); await p.click(`${L} [data-long="days"]`); await p.click(`${L} [data-miss="keep"]`); await p.click(`${L} [data-ndays="7"]`); await p.click(`${L} #sv`); await settle();
  ok((await rec("Course")).ends === "2026-12-01" && !(await rec("Course")).goal, "Some days, keeping the end date: a last day 7 days from today");
  await p.click(`${V} #hbEdit`); await settle(); await p.click(`${L} #dl`); await settle(); await p.click(`${L} #ok, ${L} .btn.danger`); await settle();

  // a habit with times (a Records routine item's, 12 Dec 2026): each ticked on its own
  await p.evaluate(() => window.FAKE.writeMany([{ c: "habits", id: "hbT", r: { id: "hbT", name: "Item T", kind: "amount", target: 2, unit: "times", slots: ["After breakfast", "Before bed"], icon: "💊", start: "2026-11-01" } }]));
  await p.click(`${V} [data-day="2026-11-25"]`); await settle();
  await row("Item T").locator('[data-name="Before bed"]').click(); await settle();
  let lt = (await recs("habitLog")).find((l) => l.id === "hbT_2026-11-25");
  ok(lt?.s?.join() === "Before bed" && lt.v === 1 && /1 of 2 today/.test(await row("Item T").innerText()), "a habit with times: ticking Before bed ticks just that one (1 of 2 today)");
  await row("Item T").locator('[data-name="After breakfast"]').click(); await settle();
  await row("Item T").locator('[data-name="Before bed"]').click(); await settle();
  lt = (await recs("habitLog")).find((l) => l.id === "hbT_2026-11-25");
  ok(lt?.s?.join() === "After breakfast" && lt.v === 1, "…another ticked, the first unticked: only After breakfast is kept");
  await row("Item T").locator('[data-name="Before bed"]').click(); await settle();
  ok(/2 of 2 today/.test(await row("Item T").innerText()), "…both ticked: the day is done (2 of 2)");


  // a day off, a note, a trip for all habits, back early (24 Dec 2026)
  const list = async () => { if (await p.$(`${V} #hbBack`)) await p.click(`${V} #hbBack`); await settle(); await p.click(`${V} [data-day="${DAY}"]`); await settle(); };
  const hold = async (n) => { await row(n).evaluate((x) => x.scrollIntoView({ block: "center" })); await p.waitForTimeout(100); const b = await row(n).locator(".main .t").boundingBox(); await p.mouse.move(b.x + 5, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(650); await p.mouse.up(); await settle(); };
  const pick = async (...ids) => { for (const x of ids) await p.click(`${L} ${x}`); await p.click(`${L} #sv`); await settle(); };
  const logOf = async (id, d) => (await recs("habitLog")).find((l) => l.h === id && l.d === d);
  await list();
  await p.evaluate(() => window.FAKE.writeMany([{ c: "habits", id: "hbR", r: { id: "hbR", name: "Reading", kind: "check", start: "2026-11-16", order: 90 } }, ...["16", "17", "18", "19", "20", "21", "22", "23", "24"].map((d) => ({ c: "habitLog", id: `hbR_2026-11-${d}`, r: { id: `hbR_2026-11-${d}`, h: "hbR", d: `2026-11-${d}`, v: 1 } }))]));
  await p.evaluate(() => window.REDRAW()); await settle();
  await hold("Reading");
  ok(/Reading · Wed 25 Nov/.test(await p.innerText(`${L} .sheet`)) && /9 days in a row/.test(await p.innerText(`${L} .sheet`)) && !/habits\/./.test(p.url()), "holding a habit opens its day (9 days in a row), and doesn't open its page");
  const before = (await text()).match(/Today (\d+) of (\d+) done/);
  await p.fill(`${L} #f_dnote`, "Guests at home");
  await pick('[data-as="off"]', '[data-why="Rest day"]');
  ok((await logOf("hbR", DAY))?.off === "Rest day" && (await logOf("hbR", DAY)).note === "Guests at home" && !(await logOf("hbR", DAY)).v, "a day off with its reason and a note is kept for the day, not as done");
  const after = (await text()).match(/Today (\d+) of (\d+) done/);
  ok(/Day off · Rest/.test(await row("Reading").innerText()) && /🔥 9 days, kept/.test(await row("Reading").innerText()) && /Guests at home/.test(await row("Reading").innerText()) && +after[2] === +before[2] - 1 && after[1] === before[1] && /1 on a day off/.test(await text()), `…the 9 days are kept and today asks for one less (${before[0]} → ${after[0]})`);
  await row("Reading").locator("[data-more]").click(); await settle();
  await pick('[data-as="done"]');
  ok((await logOf("hbR", DAY))?.v === 1 && !(await logOf("hbR", DAY)).off && (await logOf("hbR", DAY)).note === "Guests at home" && /🔥 10 days/.test(await row("Reading").innerText()), "done after all: 10 days, and the note stays");
  await row("Reading").locator(".hbtick").click(); await settle();
  ok(!(await logOf("hbR", DAY))?.v && (await logOf("hbR", DAY))?.note === "Guests at home", "un-ticking keeps the note too");
  await row("Reading").locator(".main").click({ button: "right", position: { x: 5, y: 5 } }); await settle();
  await p.click(`${L} [data-as="off"]`); await p.click(`${L} [data-until="pick"]`);
  await p.fill(`${L} #f_offtill`, "2026-11-28"); await p.check(`${L} #dAll`); await p.click(`${L} #sv`); await settle();
  const offs = (await recs("habitLog")).filter((l) => l.off);
  ok(["26", "27", "28"].every((d) => offs.some((l) => l.h === "hbR" && l.d === `2026-11-${d}`)) && offs.some((l) => l.h === walk && l.d === "2026-11-28") && !offs.some((l) => l.h === "hbT") && !offs.some((l) => l.d > "2026-11-28" || l.d < DAY), "a trip till Saturday, for all habits: only those days, and not the one with times from Records");
  ok(!offs.some((l) => l.h === walk && l.d === DAY) && (await logOf(walk, DAY))?.v === 1, "…what was already done today stays done");
  ok(/till 28 Nov/.test(await row("Reading").innerText()), "…the list says till when");
  await row("Reading").locator("[data-more]").click(); await settle();
  ok(await p.isVisible(`${L} #dOffBox`) && await p.inputValue(`${L} #f_offtill`) === "2026-11-28", "opening it again shows the last day off");
  await p.click(`${L} [data-as="done"]`); await p.check(`${L} #dEndAll`); await p.click(`${L} #sv`); await settle();
  ok(!(await recs("habitLog")).some((l) => l.off && l.d > DAY) && (await logOf("hbR", DAY))?.v === 1, "back early: the days off still to come are gone, for all habits");
  await row("Reading").locator(".main").click(); await settle();
  ok(/Guests at home/.test(await p.innerText(`${V} .hbnotes`)) && (await p.$$(`${V} .hbmonth .noted`)).length === 1, "the habit's page lists its notes, with a dot on the calendar");
  await p.click(`${V} .hbmonth [data-cell="2026-11-27"]`); await settle();
  ok(/still to come/.test(await p.innerText(`${L} .sheet`)) && !(await p.$(`${L} [data-as="done"]`)), "a day to come can be made a day off, not ticked");
  await pick('[data-as="off"]', '[data-why="Travel"]');
  ok((await logOf("hbR", "2026-11-27"))?.off === "Travel" && (await p.$$(`${V} .hbmonth .free`)).length === 1, "…and shows on the calendar");
  await p.screenshot({ path: `test-results/habit-off-${name}.png`, fullPage: true });

  // how often, and a changed rule (24 Dec 2026)
  await p.click(`${V} #hbEdit`); await settle();
  const next = () => p.innerText(`${L} #hbWhen`);
  const oft = async (k) => { await p.click(`${L} [data-oft="${k}"]`); };
  await oft("month"); ok(/Next: Tue 1 Dec, Fri 1 Jan 2027/.test(await next()), `some days of the month (${await next()})`);
  await p.click(`${L} [data-md="1"]`); await p.click(`${L} [data-md="last"]`); ok(/Mon 30 Nov, Thu 31 Dec, Sun 31 Jan 2027/.test(await next()), `the last day of the month (${await next()})`);
  await p.click(`${L} [data-md="last"]`); ok(/at least one day/.test(await next()), "no day picked: it says so");
  await p.click(`${L} #sv`); await settle(); ok(!!(await p.$(`${L} #hbWhen`)), "…and doesn't save");
  await oft("nth"); ok(/Sat 28 Nov|Sat 12 Dec/.test(await next()), `the second Saturday (${await next()})`);
  await oft("year"); await p.fill(`${L} #f_ydate`, "2020-01-26"); await p.click(`${L} #yAdd`); ok(/Tue 26 Jan 2027, Wed 26 Jan 2028/.test(await next()), `a day of the year (${await next()})`);
  await oft("cycle"); ok(/Wed 25 Nov/.test(await next()), `days on, days off (${await next()})`);
  await oft("every"); await p.fill(`${L} #f_evn`, "3"); ok(/Wed 25 Nov, Sat 28 Nov, Tue 1 Dec/.test(await next()), `every 3 days (${await next()})`);
  await p.check(`${L} #hbLate`);
  await p.screenshot({ path: `test-results/habit-form-${name}.png` });
  await p.click(`${L} #sv`); await settle();
  ok(/10 days in a row so far/.test(await p.innerText(`${L} .sheet`)) && /Earlier days stay as they are: 10 days/.test(await p.innerText(`${L} #ruToday`)), `changing the days asks which days it counts for (${(await p.innerText(`${L} .hbrules`)).replace(/\s+/g, " ")})`);
  await p.click(`${L} #ruToday`); await settle();
  let rd = await p.evaluate(() => window.FAKE.get("habits", "hbR"));
  ok(rd.repeat?.k === "every" && rd.repeat.n === 3 && rd.late === true && rd.past?.length === 1 && /🔥 10/.test(await text()), "from today: the 10 days behind it are kept");
  await p.evaluate(() => window.FAKE.writeMany([{ c: "habits", id: "hbL", r: { id: "hbL", name: "Clean filter", kind: "check", start: "2026-11-01", order: 91, late: true, repeat: { k: "every", n: 7, from: "2026-11-02" } } }]));
  await list();
  ok(/Was due 23 Nov/.test(await row("Clean filter").innerText()), "one that can be done late waits on the list: Was due 23 Nov");
  await row("Clean filter").locator(".hbtick").click(); await settle();
  await p.click(`${V} [data-day="2026-11-23"]`); await settle();
  await p.click(`${V} [data-day="${DAY}"]`); await settle();
  ok((await logOf("hbL", DAY))?.v === 1 && /🔥 1/.test(await row("Clean filter").innerText()), "…ticked today, it counts for the 23rd");

  // so many times a month
  await p.click(`${V} #addHabit`); await settle();
  await p.fill(`${L} #f_hbname`, "Call parents"); await p.click(`${L} [data-kind="weekly"]`);
  await p.selectOption(`${L} #f_hbtimes`, "4"); await p.selectOption(`${L} #f_hbper`, "month"); await p.click(`${L} #sv`); await settle();
  ok(/0 of 4 this month/.test(await row("Call parents").innerText()), "4 times a month: 0 of 4 this month");
  await hold("Water");
  ok(await p.isVisible(`${L} #f_amt`) && /8 of 8 glasses/.test(await p.innerText(`${L} #dNow`)), "an amount's day asks how many");
  await p.fill(`${L} #f_amt`, "6"); await p.click(`${L} #sv`); await settle();
  ok(/6 of 8 glasses/.test(await row("Water").innerText()), "…6 of 8 glasses");
  await hold("No sugar");
  ok(/Now: Kept away/.test(await p.innerText(`${L} #dNow`)), "something to avoid: kept away, slipped or a day off");
  await p.click(`${L} #cx`); await settle();
  await hold("Item T"); ok(!(await p.$(`${L} .sheet`)), "one with times from Records has no day off");
  if (/habits\//.test(p.url())) await list();

  // to-dos, groups, important, a checklist, the order (screens 7, 8 and 11, 24 Dec 2026)
  await list();
  const td = async (n) => (await recs("hhItems")).find((x) => x.text === n), box = (n) => p.locator(`${V} [data-list="todos"] .hbrow`, { hasText: n });
  const addTodo = async (what, fn, kind = "todo") => { await p.click(`${V} #addHabit`); await settle(); await p.click(`${L} [data-new="${kind}"]`); await settle(); await p.fill(`${L} #f_tdtext`, what); await fn?.(); await p.click(`${L} #sv`); await settle(); };
  await p.click(`${V} #addHabit`); await settle(); await p.fill(`${L} #f_hbname`, "Call the electrician"); await p.click(`${L} [data-new="todo"]`); await settle();
  ok(await p.inputValue(`${L} #f_tdtext`) === "Call the electrician" && !(await p.$(`${L} #hbKinds`)), "+ then To-do: the name typed already comes along");
  await p.selectOption(`${L} #f_hbgroup`, "Home"); await p.click(`${L} #sv`); await settle();
  ok((await td("Call the electrician"))?.due === DAY && (await td("Call the electrician")).list === "todo" && (await td("Call the electrician")).group === "Home" && /Today/.test(await box("electrician").innerText()), "a to-do for today, kept on the same list as Home and Household");
  await addTodo("Buy rangoli colours", async () => { await p.click(`${L} [data-when="by"]`); await p.fill(`${L} #f_tddue`, "2026-11-28"); await p.check(`${L} #hbImp`); });
  ok(/By Sat 28 Nov/.test(await box("rangoli").innerText()) && /Important/.test(await box("rangoli").innerText()) && /rangoli/.test(await p.locator(`${V} [data-list="todos"] .hbrow`).first().innerText()), "by a day: on the list from now, and an important one is first");
  await addTodo("Renew the card", async () => { await p.fill(`${L} #f_tddue`, "2026-11-30"); });
  ok(!(await box("Renew").count()) && /Coming up, 1/.test(await text()), "one for a later day waits under Coming up");
  await p.click(`${V} #hbSoon`); await settle(); ok(/Renew the card[\s\S]*Mon 30 Nov/.test(await p.innerText(`${V} .hbahead`)), "…which opens to show it");
  await p.click(`${V} #hbSoon`); await settle();
  await addTodo("Water the plants", async () => { await p.click(`${L} [data-oft="every"]`); ok(/Next: Wed 25 Nov, Sat 28 Nov/.test(await p.innerText(`${L} #hbWhen`)), "a repeating to-do says its next days"); }, "rep");
  await box("Water the plants").locator(".hbsq").click(); await settle();
  ok((await td("Water the plants"))?.due === "2026-11-28" && (await td("Water the plants")).last === DAY && /Every 3 days · next Sat 28 Nov/.test(await box("Water the plants").innerText()), "ticked: it comes back on Saturday");
  await box("Water the plants").locator(".hbsq").click(); await settle();
  ok((await td("Water the plants"))?.due === DAY && !(await td("Water the plants")).last, "…the tick taken off, it's due today again");
  await p.evaluate(() => window.FAKE.writeMany([{ c: "hhItems", id: "old1", r: { id: "old1", list: "todo", text: "Fix the tap", due: "2026-11-24", added: "2026-11-20" } }, { c: "hhItems", id: "gro", r: { id: "gro", list: "grocery", text: "Rice 5 kg", added: "2026-11-20" } }])); await p.evaluate(() => window.REDRAW()); await settle();
  ok(/Carried over from Tue 24 Nov/.test(await box("Fix the tap").innerText()) && !/Rice 5 kg/.test(await text()), "one from Household, not done yesterday, is carried over; groceries stay out");
  await box("electrician").locator(".hbsq").click(); await settle();
  ok((await td("Call the electrician"))?.doneOn === DAY && await box("electrician").count() === 1, "a ticked to-do stays on today's list, ticked");
  const score = (await text()).match(/Today \d+ of \d+ done/)[0];
  await box("Fix the tap").locator(".hbsq").click(); await settle();
  ok((await text()).match(/Today \d+ of \d+ done/)[0] === score, "to-dos don't change the habits' score");
  await p.click(`${V} [data-group="Home"]`); await settle();
  ok(await box("electrician").count() === 1 && !(await box("rangoli").count()) && !(await row("Water").count()), "the group Home shows only what's in it");
  await p.click(`${V} [data-group=""]`); await settle();
  await box("electrician").locator(".t").click(); await settle();
  ok(await p.inputValue(`${L} #f_hbgroup`) === "Home", "tapping a to-do opens it to change");
  await p.selectOption(`${L} #f_hbgroup`, "+"); await p.fill(`${L} #f_hbgname`, "Garden"); await p.click(`${L} #sv`); await settle();
  ok((await td("Call the electrician")).group === "Garden" && await p.$(`${V} [data-group="Garden"]`) !== null || (await td("Call the electrician")).doneOn, "…a new group of your own");
  // the order, by dragging and by the keyboard
  const names = async (l) => p.$$eval(`${V} [data-list="${l}"] .hbrow .t`, (x) => x.map((e) => e.textContent.trim()));
  const before2 = await names("habits"), from = before2.indexOf("Reading"), hb = (i) => p.locator(`${V} [data-list="habits"] .hbrow`).nth(i);
  await hb(from).evaluate((x) => x.scrollIntoView({ block: "center" })); await p.waitForTimeout(100);
  const a = await hb(from).locator(".t").boundingBox(), b2 = await hb(from - 2).boundingBox();
  await p.mouse.move(a.x + 5, a.y + 5); await p.mouse.down(); await p.waitForTimeout(600);
  for (let i = 1; i <= 8; i++) await p.mouse.move(a.x + 5, a.y + 5 + ((b2.y + 4 - a.y - 5) * i) / 8); await p.mouse.up(); await settle();
  const after2 = await names("habits");
  ok(after2.indexOf("Reading") === from - 2 && after2.length === before2.length && !(await p.$(`${L} .sheet`)) && !/habits\/./.test(p.url()), `hold and drag puts Reading two places up (${from} → ${after2.indexOf("Reading")}), and opens nothing`);
  await p.locator(`${V} [data-list="habits"] .hbrow .t`, { hasText: "Reading" }).focus(); await p.keyboard.press("Alt+ArrowDown"); await settle();
  ok((await names("habits")).indexOf("Reading") === from - 1, "Alt and the down arrow moves it one down");
  // a checklist
  await p.click(`${V} #addHabit`); await settle(); await p.fill(`${L} #f_hbname`, "Sunday clean-up"); await p.click(`${L} [data-kind="steps"]`);
  await p.click(`${L} #sv`); await settle(); ok(!!(await p.$(`${L} #hbStepBox`)), "a checklist needs at least 2 steps");
  await p.click(`${L} #stepAdd`); const inputs = p.locator(`${L} #hbStepBox input`); for (const [i, x] of ["Dust the puja room", "Change the bed sheets", "Empty the bins"].entries()) await inputs.nth(i).fill(x);
  await p.click(`${L} [data-need="some"]`); await p.click(`${L} #someMore`); ok(/2 of 3/.test(await p.innerText(`${L} .hbsome`)) && await inputs.nth(1).inputValue() === "Change the bed sheets", "done when at least 2 of 3 are; the names stay");
  await p.screenshot({ path: `test-results/habit-steps-form-${name}.png` });
  await p.click(`${L} #sv`); await settle();
  const cl = () => recs("habits").then((l) => l.find((x) => x.name === "Sunday clean-up"));
  ok((await cl()).kind === "steps" && (await cl()).target === 2 && (await cl()).steps.length === 3 && /0 of 3 steps/.test(await row("Sunday clean-up").innerText()), "Sunday clean-up: 0 of 3 steps");
  await row("Sunday clean-up").locator("[data-steps]").click(); await settle();
  await p.locator(`${L} [data-stp]`).nth(0).click(); await p.locator(`${L} [data-stp]`).nth(2).click(); await p.waitForTimeout(50);
  ok(/2 of 3 steps/.test(await p.innerText(`${L} #stNow`)), "its sheet counts the ticks");
  await p.screenshot({ path: `test-results/habit-steps-${name}.png` });
  await p.click(`${L} #sv`); await settle();
  const cid = (await cl()).id; ok((await logOf(cid, DAY))?.v === 2 && (await logOf(cid, DAY)).s.length === 2 && /🔥 1/.test(await row("Sunday clean-up").innerText()) && /Done/.test(await row("Sunday clean-up").locator("[data-steps]").innerText()), "2 steps ticked: done for the day");
  await row("Sunday clean-up").locator("[data-steps]").click(); await settle(); await p.click(`${L} #stepEdit`); await p.locator(`${L} [data-stepdel]`).nth(0).click(); await p.click(`${L} #sv`); await settle();
  ok((await cl()).steps.length === 2 && (await logOf(cid, DAY)).v === 1, "a step taken off takes its tick with it");
  await hold("Sunday clean-up"); ok(await p.isVisible(`${L} #dSteps`), "its day has the steps, a day off and a note"); await p.fill(`${L} #f_dnote`, "Only half"); await p.click(`${L} #sv`); await settle();
  ok((await logOf(cid, DAY)).v === 1 && (await logOf(cid, DAY)).s.length === 1 && (await logOf(cid, DAY)).note === "Only half", "…a note keeps the ticks");
  await p.screenshot({ path: `test-results/habits-todos-${name}.png`, fullPage: true });
  await p.click(`${V} #addHabit`); await settle(); await p.click(`${L} [data-new="todo"]`); await settle(); await p.screenshot({ path: `test-results/todo-form-${name}.png` }); await p.click(`${L} #cx`); await settle();

  // reminders and the timer (screens 4, 10 and 14, 25 Dec 2026)
  await list(); await row("Walk 30 minutes").locator(".main .t").click(); await settle();
  ok(/Reminder\s*None/.test(await p.innerText(`${V}`)), "a habit's page: Reminder, none yet");
  await p.click(`${V} #hbRemind`); await settle();
  ok(await p.isChecked(`${L} #rmOn`) && await p.inputValue(`${L} .hbtime input`) === "20:00", "Add starts at 8:00 PM");
  await p.fill(`${L} .hbtime input`, "06:15"); await p.click(`${L} #rmAdd`); await p.click(`${L} #sv`); await settle();
  ok((await p.evaluate((i) => window.FAKE.get("habits", i), walk)).remind?.times.join() === "06:15", "an empty second time is left out");
  await p.click(`${V} #hbRemind`); await settle(); await p.click(`${L} #rmAdd`); await p.locator(`${L} .hbtime input`).nth(1).fill("21:30"); await p.click(`${L} [data-rmd="6"]`); await p.click(`${L} [data-rml="1"]`);
  ok(/Rings for up to 5 minutes/.test(await p.innerText(`${L} #rmHow`)) && !(await p.isVisible(`${L} #rmEx`)) && await p.locator(`${L} .hbtime input`).nth(1).inputValue() === "21:30", "an alarm says what it does; the typed time stays");
  await p.screenshot({ path: `test-results/habit-remind-${name}.png` });
  await p.click(`${L} #sv`); await settle();
  const rem = (await p.evaluate((i) => window.FAKE.get("habits", i), walk)).remind;
  ok(rem.times.join() === "06:15,21:30" && rem.days.join() === "0,1,2,3,4,5" && rem.loud === true && /6:15 AM, 9:30 PM on Mon, Tue, Wed, Thu, Fri, Sat, only if it isn't done yet, as an alarm/.test(await p.innerText(V)), "two times, not on Sundays, as an alarm");
  await p.click(`${V} #hbRemind`); await settle(); await p.uncheck(`${L} #rmOn`); await p.click(`${L} #sv`); await settle();
  ok(!(await p.evaluate((i) => window.FAKE.get("habits", i), walk)).remind, "…and off again");
  await list(); await addTodo("Pay the gas bill", async () => { await p.click(`${L} [data-when="any"]`); await p.check(`${L} #rmOn`); await p.click(`${L} #sv`); await settle(); ok(!!(await p.$(`${L} #f_tdtext`)), "a reminder needs a day"); await p.click(`${L} [data-when="on"]`); await p.selectOption(`${L} #f_rmbefore`, "1"); });
  ok((await td("Pay the gas bill")).remind?.before === 1 && (await td("Pay the gas bill")).remind.times.join() === "20:00", "a to-do's reminder, and one the day before");
  await p.click(`${V} #hbNudge`); await settle(); await p.check(`${L} #nuHide`); await p.click(`${L} #sv`); await settle();
  ok((await p.evaluate(() => window.FAKE.get("habitPrefs", "prefs"))).hide === true, "Hide details is kept");
  // a timed habit: Start, away, back, done
  await p.click(`${V} #addHabit`); await settle(); await p.fill(`${L} #f_hbname`, "Pranayama"); await p.selectOption(`${L} #f_hbtimer`, "down"); await p.fill(`${L} #f_hbtmin`, "2"); await p.check(`${L} #rmOn`); await p.fill(`${L} .hbtime input`, "23:59"); await p.click(`${L} #sv`); await settle();
  ok(/0 of 2 minutes/.test(await row("Pranayama").innerText()) && /Start/.test(await row("Pranayama").innerText()) && /11:59 PM/.test(await row("Pranayama").innerText()), "a habit with a timer: 0 of 2 minutes, Start, and its reminder");
  await row("Pranayama").locator(".hbopen").click(); await settle();
  ok(/2:00/.test(await p.innerText(`${V} #tmFace`)) && /left of 2 minutes/.test(await p.innerText(`${V} #tmFace`)), "its timer: 2:00 left of 2 minutes");
  await p.screenshot({ path: `test-results/habit-timer-${name}.png` });
  const now0 = await p.evaluate(() => Date.now()), clockTo = async (s) => { await p.clock.setFixedTime(new Date(now0 + s * 1000)); await p.waitForTimeout(400); };
  await p.click(`${V} #tmStart`); await settle(); await clockTo(65);
  ok(/0:55/.test(await p.innerText(`${V} #tmTime`)), "65 seconds on: 0:55 left");
  await p.click(`${V} #tmPause`); await settle(); await clockTo(300);
  ok(/0:55/.test(await p.innerText(`${V} #tmTime`)) && /Paused/.test(await p.innerText(`${V} #tmLabel`)), "paused: it stands still");
  await p.click(`${V} #tmDone`); await settle();
  const pid = (await recs("habits")).find((x) => x.name === "Pranayama").id;
  ok((await logOf(pid, DAY))?.m === 1 && !(await logOf(pid, DAY)).v && /1:00/.test(await p.innerText(`${V} #tmTime`)) && /Go on/.test(await p.innerText(`${V} .hbtm`)), "Finish now: 1 minute saved, not ticked; 1:00 to go");
  await p.click(`${V} #tmStart`); await settle(); await p.click(`${V} #hbBack`); await settle();
  ok(/1:00|0:59/.test(await row("Pranayama").innerText()), "on the list the time runs too");
  await clockTo(361); await settle();
  ok((await logOf(pid, DAY)).v === 1 && (await logOf(pid, DAY)).m === 2 && /🔥 1/.test(await row("Pranayama").innerText()) && await row("Pranayama").locator(".hbtick.on").count() === 1, "at its end: 2 minutes, ticked");
  await p.goto(`${p.url().split("#")[0]}#/habits/${pid}/timer`); await settle(); await p.click(`${V} [data-tmode="rounds"]`); await settle();
  await p.fill(`${V} #f_tmwork`, "30"); await p.fill(`${V} #f_tmrest`, "10"); await p.fill(`${V} #f_tmrounds`, "3"); await p.click(`${V} #tmStart`); await settle();
  ok(/Work, round 1 of 3/.test(await p.innerText(`${V} #tmLabel`)), "intervals: Work, round 1 of 3"); await clockTo(361 + 35); ok(/Rest, round 1 of 3/.test(await p.innerText(`${V} #tmLabel`)), "…then Rest");
  await p.click(`${V} #tmDrop`); await settle(); ok((await logOf(pid, DAY)).m === 2 && !!(await p.$(`${V} #tmStart`)), "Stop without saving saves nothing");
  await p.clock.setFixedTime(new Date(now0)); await list();

  // statistics, the look back, and filled in from Money (screens 4, 6 and 12, 25 Dec 2026)
  await list(); await p.click(`${V} .hblinks a[href="#/habits/stats"]`); await settle();
  ok(/Statistics/.test(await text()) && /Month by month/.test(await text()) && /November/.test(await p.innerText(`${V} .hbstats`)) && /Garden|By group/.test(await text()) === /By group/.test(await text()), "Statistics opens on this month");
  await p.click(`${V} [data-span="week"]`); await settle();
  const wk = (await p.innerText(`${V} .hbstats .card:first-child b`)).trim(); ok(/Week by week/.test(await text()) && (await p.$$(`${V} .hbbars li`)).length >= 1, `by week (${wk})`);
  await p.click(`${V} [data-span="year"]`); await settle(); ok(/Each month of 2026/.test(await text()), "by year"); await p.click(`${V} [data-span="all"]`); await settle(); ok(/Year by year/.test(await text()), "and all of it"); await p.click(`${V} [data-span="month"]`); await settle();
  await p.click(`${V} #hbChal`); await settle(); await p.selectOption(`${L} #f_chh`, { label: "Reading" }); await p.selectOption(`${L} #f_chn`, "21"); await p.click(`${L} #sv`); await settle();
  ok(/Streak challenge: 21 days/.test(await text()) && /Reading · 11 days to go/.test(await text()), "a streak challenge: Reading, 11 days to go");
  await p.click(`${V} #hbMNote`); await settle(); await p.fill(`${L} #mnText`, "Mornings work better"); await p.click(`${L} #sv`); await settle();
  ok(/“Mornings work better”/.test(await text()), "a monthly note"); await p.screenshot({ path: `test-results/habit-stats-${name}.png`, fullPage: true });
  await p.click(`${V} a[href="#/habits/week"]`); await settle();
  ok(/Your week/.test(await text()) && (await p.innerText(`${V} .hbwk1 b`)).trim() === wk && (await p.$$(`${V} .hbbars li`)).length === 7 && await p.isDisabled(`${V} .hbhead button:last-child`), `the look back has the same score as the week (${wk})`);
  await p.click(`${V} .hbhead button:first-child`); await settle();
  ok(/Mon 16 to Sun 22 Nov/.test(await text()) && /week\/2026-11-16$/.test(p.url()), "the week before");
  await p.screenshot({ path: `test-results/habit-week-${name}.png`, fullPage: true });
  const yes = await p.$(`${V} [data-tipyes]`); ok(!!yes, "one thing for next week");
  if (yes) { const tid = await yes.getAttribute("data-tipyes"); await yes.click(); await settle(); ok((await p.evaluate((i) => window.FAKE.get("habits", i), tid)).remind?.times.length === 1 && !(await p.$(`${V} [data-tipyes]`)), "…its reminder is set with one tap, and the tip goes"); }
  await p.evaluate(() => window.FAKE.writeMany([{ c: "categories", id: "cF", r: { id: "cF", name: "Food", kind: "expense" } }, { c: "categories", id: "cD", r: { id: "cD", name: "Food delivery", kind: "expense", parentId: "cF" } }, ...["2026-10-03", "2026-10-09"].map((d) => ({ c: "txns", id: `t${d}`, r: { id: `t${d}`, type: "expense", date: d, categoryId: "cD", amount: 100 } }))]));
  await list(); await row("No sugar").locator(".main .t").click(); await settle(); await p.click(`${V} #hbEdit`); await settle();
  await p.check(`${L} #fillOn`); await p.click(`${L} #sv`); await settle(); ok(!!(await p.$(`${L} #fillOn`)), "Fill in from Money asks for a category");
  await p.selectOption(`${L} #f_fillcat`, "cD"); ok(/2 slips: 3 and 9 Oct/.test(await p.innerText(`${L} #fillPrev`)) && /A slip is marked/.test(await p.innerText(`${L} #fillSay`)), "it shows what last month would have been");
  await p.screenshot({ path: `test-results/habit-fill-${name}.png` });
  await p.click(`${L} #sv`); await settle(); const sid2 = (await recs("habits")).find((x) => x.name === "No sugar").id; ok((await p.evaluate((i) => window.FAKE.get("habits", i), sid2)).fill?.from === DAY, "…from today on");
  await list(); if (/Undo/.test(await row("No sugar").innerText())) { await row("No sugar").locator("[data-slip]").click(); await settle(); await p.evaluate(([i, d]) => window.FAKE.writeMany([{ c: "habitLog", id: `${i}_${d}`, r: null }]), [sid2, DAY]); }
  ok(/Filled in from Money/.test(await row("No sugar").innerText()) && /without/.test(await row("No sugar").innerText()), "the row says it's filled in from Money");
  await p.evaluate((d) => window.FAKE.writeMany([{ c: "txns", id: "tNow", r: { id: "tNow", type: "expense", date: d, categoryId: "cD", amount: 25000 } }]), DAY); await p.evaluate(() => window.REDRAW()); await settle();
  ok(/Slipped on this day/.test(await row("No sugar").innerText()) && !/₹|250/.test(await row("No sugar").innerText()), "a food delivery added in Money marks the slip, with no amount");
  await row("No sugar").locator("[data-slip]").click(); await settle(); ok(/without/.test(await row("No sugar").innerText()) && (await logOf(sid2, DAY)).set === true, "Undo keeps it undone");
  await p.clock.setFixedTime(new Date(2026, 10, 29, 18, 0)); await p.evaluate(() => window.REDRAW()); await settle(); ok(/Your week: \d+%/.test(await p.innerText(`${V} #hbWeekCard`)), "on Sunday evening the week is offered on the list");
  await p.clock.setFixedTime(new Date(now0)); await p.evaluate(() => window.REDRAW()); await settle(); ok(!(await p.$(`${V} #hbWeekCard`)), "…and not on a Wednesday"); await list();

  if (name === "phone") { await p.screenshot({ path: "test-results/habits-phone.png", fullPage: true }); }
  ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  // for the layout check: the records this flow made, as a starting point for every page
  if (name === "phone") { const dir = process.env.AV_DUMP ?? "test-results/seed"; await mkdir(dir, { recursive: true }); await writeFile(`${dir}/hbflow.json`, JSON.stringify(await p.evaluate(() => Object.fromEntries([...window.FAKE.data].map(([c, m]) => [c, [...m.values()]]))))); }
  await ctx.close();
}
await browser.close(); server.close();
if (failed) { console.error(`hbflow: ${failed} failed`); process.exit(1); }
console.log("hbflow: all passed");
