// The new design's Life pages with made-up habits and records (approved drawings, 31 Dec 2026). AV_TEXT, AV_SIZE as in newflows.
import { close, errors, open, setScale } from "./_new.mjs";
setScale(Number(process.env.AV_TEXT ?? 1));
let failed = 0, t = ""; const ok = (c, what) => { if (c) console.log(`  ✓ ${what}`); else { failed++; console.error(`  ✗ ${what} [${t.slice(0, 300)}]`); } };
const [W, H] = (process.env.AV_SIZE ?? "390,844").split(",").map(Number), p = await open(W, H), settle = () => p.waitForTimeout(400);
const text = async () => (await p.innerText("main")).replace(/\s+/g, " "), go = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await settle(); };
const fits = async (what) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${what}: nothing runs off the side`);
await p.evaluate(() => {
  const w = (c, r) => ({ c, id: r.id, r }), day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString("en-CA"); }, O = [];
  for (const [id, name] of [["w1", "Test <b>walk</b>"], ["w3", "Test reading"]]) { O.push(w("habits", { id, name, group: "Morning", kind: "check", start: day(40), ...(id === "w3" ? { timer: { mode: "down", min: 20 } } : {}) })); for (let n = 1; n < 40; n++) if (id === "w1" || n % 3) O.push(w("habitLog", { id: `${id}_${day(n)}`, h: id, d: day(n), v: 1 })); }
  O.push(w("rcNames", { id: "n9", name: "Test person", order: 9 }));
  for (const [id, title, kind] of [["k1", "Test details", "details"], ["k2", "Test readings", "values"], ["k3", "Test visits", "events"]]) O.push(w("rcHeads", { id, who: "n9", title, kind, order: 1 }));
  O.push(w("rcFields", { id: "g1", head: "k2", label: "Test sugar", type: "number", unit: "mg", lo: 70, hi: 110 }), w("rcVals", { id: "u1", field: "g1", date: day(20), v: "104" }), w("rcVals", { id: "u2", field: "g1", date: day(4), v: "118" }), w("rcEvents", { id: "e9", head: "k3", title: "Test check-up", date: day(9), notes: "All fine", place: "pp", next: day(-30), nextWhat: "Test eyes" }), w("rcEvents", { id: "e8", head: "k3", title: "Test old visit", date: day(200), next: day(100) }), w("rcPlaces", { id: "pp", name: "Test clinic", phone: "080 1111", address: "Made-up road" }), w("rcFields", { id: "g2", head: "k1", label: "Test group", type: "text" }), w("rcVals", { id: "u3", field: "g2", date: day(9), v: "Test answer" }));
  FAKE.writeMany(O);
});
await go("#/habits/stats"); t = await text(); ok(/Best streak/.test(t) && /Test <b>walk<\/b>/.test(t) && !/done in all/.test(t), "Statistics: the best run, and a name is only ever words"); await fits("Statistics");
await go("#/habits/week"); t = await text(); ok(/Every habit/.test(t) && /Each day/.test(t), "Your week, habit by habit and day by day"); await fits("Your week");
await go("#/habits/w3/timer"); t = await text(); ok(/20:00/.test(t), "the timer starts at its minutes"); await fits("the timer");
await go("#/habits/w1"); t = await text(); ok(/In a row/.test(t) && t.indexOf("tap a day to change it") < t.indexOf("Day off or a note"), "a habit's page: its streak, then its month"); await fits("a habit"); ok(await p.evaluate(() => [...document.querySelectorAll(".hbws b")].every((b) => b.getBoundingClientRect().right <= b.closest(".card").getBoundingClientRect().right)), "its weekly scores stay inside their panel");
await p.click("main [data-calm]"); await settle(); { const c = await p.$("main .hbmonth button.done"); const d = await c.getAttribute("data-cell"); await c.click(); await settle(); ok(await p.evaluate((x) => !document.querySelector(`main [data-cell="${x}"]`)?.classList.contains("done") || !!document.querySelector(".sheet,.modal,[role=dialog]"), d), "a day can be tapped to change it"); await p.keyboard.press("Escape"); await settle(); }
await go("#/profile"); t = await text(); ok(/About you/.test(t) && /filled in/.test(t), "Profile says how much is filled in"); await fits("Profile");
await go("#/family"); await fits("Family");
await go("#/records/n9/f/g1"); t = await text(); ok(/Your range is 70/.test(t) && /118/.test(t) && !!(await p.$("main svg")), "a value over time has its chart and range"); await fits("a value");
for (const h of ["h/k1", "h/k2", "h/k3", "timeline", "summary", "day"]) { await go(`#/records/n9/${h}`); await fits(`Records ${h}`); }
await go("#/records/n9/timeline"); ok(/Test check-up/.test(await text()), "the timeline has the visit");
await go("#/records/n9/h/k3"); t = await text(); ok(/Next one Test eyes/.test(t) && !/Test old visit after|After Test old visit/.test(t) && /Past entries 2/.test(t) && /All fine/.test(t), "visits: what's next, and the past ones; a visit made since isn't still due");
await p.click('main [data-event="e9"]'); await settle(); ok(/Test check-up/.test(await p.evaluate(() => [...document.querySelectorAll("input")].map((x) => x.value).join(" ")) + await p.innerText("body")), "an entry opens on a tap"); await p.keyboard.press("Escape"); await settle();
await go("#/records/n9/h/k1"); t = await text(); ok(/Test group Test answer/.test(t), "details: each with its answer"); await go("#/records/places"); t = await text(); ok(/Test clinic 1 visit, next on/.test(t) && !/080 1111|Made-up road/.test(t), "a place says its visits; its number waits until it's opened");
/* a person's papers */
await p.evaluate(() => { const o = { c: "docOwners", id: "o9" }; FAKE.writeMany([["docOwners", { id: "o9", group: "people", name: "Test <i>person</i>" }], ["docs", { id: "z1", owner: o, type: "aadhaar", num: "1111 2222 3333", added: "2026-12-01" }], ["docs", { id: "z2", owner: o, type: "passport", validTo: "2029-08-08", added: "2026-12-01" }]].map(([c, r]) => ({ c, id: r.id, r }))); });
await go("#/docs/o/docOwners/o9"); t = await text(); ok(/1 of 2/.test(t) && /Still to add 1 PAN card/.test(t) && /Passport/.test(t) && !/1111/.test(t), "a person's papers: how many are in place, what's missing, and the number hidden"); await fits("a person's papers");
await p.click('main [data-shownum="z1"]'); await settle(); ok(/1111/.test(await text()), "the number shows on a tap"); await p.click('main [data-na="pan"]'); await settle(); t = await text(); ok(/1 of 1/.test(t) && /Not needed 1 PAN card/.test(t), "one that isn't needed moves down and stops counting");
await p.click('main [data-need="pan"]'); await settle(); ok(/1 of 2/.test(await text()), "and can be put back"); await p.click('main [data-doc="z2"]'); await settle(); ok(await p.evaluate(() => [...document.querySelectorAll("input")].some((x) => x.value === "2029-08-08")), "a paper opens its form"); await p.keyboard.press("Escape"); await settle();
ok(!errors.length, `no errors ${errors.join(" | ")}`);
await close(); if (failed) { console.error(`${failed} failed`); process.exit(1); } console.log("new design, Life: all passed");
