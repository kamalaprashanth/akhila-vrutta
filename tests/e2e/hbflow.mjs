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
  ok(await p.getAttribute(`${V} #addHabit`, "aria-label") === "Add habit" && await p.isVisible(`${V} #addHabit`), "adding a habit is the round + button (approved mockup RvHabits)");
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
  ok(await p.isVisible(`${L} #f_hbtimes`) && !(await p.isVisible(`${L} #f_hbtarget`)) && !(await p.isVisible(`${L} #hbGoalOn`)), "the form shows only what the kind needs (times a week)");
  await p.selectOption(`${L} #f_hbtimes`, "3");
  await p.click(`${L} [data-icon="🧘"]`);
  await p.click(`${L} #sv`); await settle();
  ok(/0 of 3 this week/.test(await text()), "Yoga, 3× a week: 0 of 3 this week");
  await row("Yoga").locator(".hbtick").click(); await settle();
  ok(/1 of 3 this week/.test(await text()), "…ticking it today: 1 of 3");

  await p.click(`${V} #addHabit`); await settle();
  await p.fill(`${L} #f_hbname`, "Surya namaskara");
  await p.check(`${L} #hbGoalOn`); await settle();
  ok(await p.isVisible(`${L} #f_hbgoal`) && !(await p.isVisible(`${L} #hbDays`)), "For a set number of days asks how many (and every day)");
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
  ok(/Stopped or finished/i.test(await text()) && !(await row("Yoga").count()), `Stop habit moves it under Stopped or finished (${(await text()).slice(-300).replace(/\s+/g, " ")})`);
  await p.click(`${V} .row[data-habit="${await habitId("Yoga")}"]`); await settle();
  await p.click(`${V} #hbRestart`); await settle();
  await p.click(`${V} #hbBack`); await settle();
  ok(await row("Yoga").count() === 1, "…Start again brings it back");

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
  const next = () => p.innerText(`${L} #hbNext`);
  const oft = async (k) => { await p.click(`${L} [data-oft="${k}"]`); };
  await oft("month"); ok(/Next: Tue 1 Dec, Fri 1 Jan 2027/.test(await next()), `some days of the month (${await next()})`);
  await p.click(`${L} [data-md="1"]`); await p.click(`${L} [data-md="last"]`); ok(/Mon 30 Nov, Thu 31 Dec, Sun 31 Jan 2027/.test(await next()), `the last day of the month (${await next()})`);
  await p.click(`${L} [data-md="last"]`); ok(/at least one day/.test(await next()), "no day picked: it says so");
  await p.click(`${L} #sv`); await settle(); ok(!!(await p.$(`${L} #hbNext`)), "…and doesn't save");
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

  if (name === "phone") { await p.screenshot({ path: "test-results/habits-phone.png", fullPage: true }); }
  ok(!errors.length, `no errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  // for the layout check: the records this flow made, as a starting point for every page
  if (name === "phone") { const dir = process.env.AV_DUMP ?? "test-results/seed"; await mkdir(dir, { recursive: true }); await writeFile(`${dir}/hbflow.json`, JSON.stringify(await p.evaluate(() => Object.fromEntries([...window.FAKE.data].map(([c, m]) => [c, [...m.values()]]))))); }
  await ctx.close();
}
await browser.close(); server.close();
if (failed) { console.error(`hbflow: ${failed} failed`); process.exit(1); }
console.log("hbflow: all passed");
