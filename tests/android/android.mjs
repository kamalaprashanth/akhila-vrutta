// The Android app on an emulator (CI). Drives its WebView through Playwright's Android support (debug builds only).
//   (CI: "test" on a branch that touches the Android app, before it is merged; both on main)
//   node tests/android/android.mjs test <test.apk>   Money test page: native plugins, pages, reminders, Back, auto-lock
//   node tests/android/android.mjs app  <app.apk>    the real app: opens to the sign-in screen with its own Firebase SDK
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { _android } from "playwright";
import { site } from "./epfosite.mjs";
import { npsSite } from "./npssite.mjs";

const [mode, apk] = process.argv.slice(2);
const PKG = "in.kp.akhilavrutta";
const adb = (...a) => execFileSync("adb", a, { encoding: "utf8" }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) fails++; };
mkdirSync("test-results", { recursive: true });

async function launch() {
  adb("shell", "am", "start", "-W", "-n", `${PKG}/.MainActivity`);
  return connect();
}
// Playwright's Android support finds the app's WebView through adb and gives a page for it.
let device = null;
async function connect() {
  device ??= (await _android.devices())[0];
  if (!device) throw new Error("no emulator found");
  const wv = await device.webView({ pkg: PKG }, { timeout: 60000 });
  const p = await wv.page();
  await p.waitForLoadState();
  return { b: { close: async () => {} }, p };
}
const running = () => { try { return !!adb("shell", "pidof", PKG); } catch { return false; } };
const back = () => adb("shell", "input", "keyevent", "4");

// when something goes wrong, what Android said (a crash, the WebView's renderer going away)
const androidLog = () => { try { return adb("logcat", "-d", "-v", "brief", "AndroidRuntime:E", "chromium:W", "cr_*:W", "Capacitor:W", "ActivityManager:I", "*:S").split("\n").filter((l) => /akhilavrutta|FATAL|crash|renderer|Kill|died|chromium|Capacitor/i.test(l)).slice(-40).join("\n   "); } catch (e) { return String(e); } };
process.on("uncaughtException", (e) => { console.log(`✗ stopped: ${e.message.split("\n")[0]}\n  Android log:\n   ${androidLog()}`); process.exit(1); });
process.on("unhandledRejection", (e) => { console.log(`✗ stopped: ${String(e?.message ?? e).split("\n")[0]}\n  Android log:\n   ${androidLog()}`); process.exit(1); });
adb("logcat", "-c");
adb("install", "-r", "-g", apk);
adb("shell", "am", "force-stop", PKG);

if (mode === "test") {
  // a start can replace its page once while it opens (a WebView left from before): try again then
  const opened = async (how) => {
    for (let i = 0; ; i++) {
      try { const r = await how(); await r.p.waitForSelector("#moneyView #view > *", { timeout: 30000 }); return r; }
      catch (e) { if (i === 2) throw e; console.log("  (the app's page went away while opening; again)"); await sleep(3000); }
    }
  };
  let { b, p } = await opened(launch);
  // the emulator sometimes drops the connection to the WebView: reconnect and try once more
  const ev = async (f, arg) => {
    try { return await p.evaluate(f, arg); }
    catch (e) { if (!/closed/.test(e.message)) throw e; console.log("  (lost the connection to the page; reconnecting)"); await sleep(2000); ({ p } = await connect()); return p.evaluate(f, arg); }
  };
  const logs = []; p.on("console", (m) => logs.push(`${m.type()}: ${m.text()}`)); p.on("pageerror", (e) => logs.push(`error: ${e.message}`));
  process.on("exit", () => { if (fails) console.log("  page log:\n   " + logs.filter((l) => !/getPending|console\.groupEnd/.test(l)).slice(-40).join("\n   ")); });
  await p.waitForSelector("#moneyView #view > *", { timeout: 30000 });
  ok(await ev(() => window.Capacitor?.isNativePlatform?.() === true), "runs as the Android app (Capacitor)");
  const win = adb("shell", "dumpsys", "window", "windows").split(/\n(?=\s*Window #)/).find((b) => b.includes(`${PKG}/${PKG}.MainActivity`) || b.includes(`${PKG}/.MainActivity`)) ?? "";
  ok(/\bSECURE\b/.test(win), "the app's window is marked secure (blank in recent apps, no screenshots)");
  const bio = await ev(() => window.Capacitor.Plugins.AkhilaNative.bioAvailable().then((r) => r, (e) => ({ err: e.message })));
  ok(typeof bio.available === "boolean", `the app's own plugin answers (fingerprint available on this emulator: ${bio.available})`);
  const miss = await ev(() => window.Capacitor.Plugins.AkhilaNative.bioSecret().then(() => "unlocked?", (e) => e.code));
  ok(miss === "missing", `no fingerprint key yet: unlocking with it says so (${miss})`);
  const ov = await p.innerText("#moneyView #view");
  ok(/Net worth|This month|Overview|Balance/i.test(ov), "Overview is drawn");
  if (!/Net worth|This month|Overview|Balance/i.test(ov)) console.log("  page text:", ov.slice(0, 400).replace(/\s+/g, " "), "| hash", await ev(() => location.hash), "| body", (await p.innerText("body")).slice(0, 300).replace(/\s+/g, " "));
  await p.screenshot({ path: "test-results/android-overview.png" });

  // reminders: scheduled on the phone, names only
  console.log("  permission:", JSON.stringify(await ev(() => window.Capacitor.Plugins.LocalNotifications.checkPermissions())));
  let pend = [];
  for (let i = 0; i < 20 && !pend.length; i++) { await sleep(1000); pend = (await ev(() => window.Capacitor.Plugins.LocalNotifications.getPending())).notifications; }
  ok(pend.length > 0, `bill reminders are scheduled on the phone (${pend.length})`);
  ok(pend.every((n) => !/₹|\d{3}/.test(`${n.title} ${n.body}`)), `…naming the bill only, no amounts (e.g. "${pend[0]?.title}")`);
  ok(pend.every((n) => new Date(n.schedule?.at).getHours() === 9), "…at 9 AM");
  // a bill skipped that month loses its reminder (27 Dec 2026)
  const list = async () => (await ev(() => window.Capacitor.Plugins.LocalNotifications.getPending())).notifications.map((n) => `${n.title} ${new Date(n.schedule?.at).toDateString()}`);
  const bill = await ev(() => { const x = window.dueItems().find((i) => / due$/.test(i.t) && window.live("recurring").some((r) => `${r.name} due` === i.t && !r.budget) && new Date(`${i.d}T09:00`) > new Date()); return x && { d: x.d, r: window.live("recurring").find((r) => `${r.name} due` === x.t) }; });
  const mark = bill && `${bill.r.name} due today ${new Date(`${bill.d}T09:00`).toDateString()}`;
  ok(!!bill && (await list()).includes(mark), `the phone holds a reminder for a bill (${mark})`);
  if (bill) {
    await ev(({ r, d }) => window.upsert("recurring", { ...r, ov: { ...(r.ov ?? {}), [d.slice(0, 7)]: 0 } }), bill);
    ok(await (async () => { for (let i = 0; i < 24; i++) { if (!(await list()).includes(mark)) return true; await sleep(500); } return false; })(), "…skipped that month, it's gone from the phone");
    await ev(({ r }) => window.upsert("recurring", r), bill);
    ok(await (async () => { for (let i = 0; i < 24; i++) { if ((await list()).includes(mark)) return true; await sleep(500); } return false; })(), "…and back when it isn't skipped any more");
  }

  const until = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 250) { if (await fn().catch(() => false)) return true; await sleep(250); } return false; };

  // a vault file out of the app: a decrypted copy saved to Downloads/Akhila Vrutta, or handed to the share sheet
  const name = `av-test-${Date.now()}.txt`, text = "Akhila Vrutta: a decrypted copy";
  const saved = await ev(([n, t]) => window.Capacitor.Plugins.AkhilaNative.saveFile({ name: n, mime: "text/plain", data: btoa(t) }).then((r) => r, (e) => ({ err: e.message })), [name, text]);
  let onDisk = ""; try { onDisk = adb("shell", "cat", `"/sdcard/Download/Akhila Vrutta/${name}"`); } catch (e) { onDisk = String(e).slice(0, 200); }
  ok(!saved.err && onDisk === text, `Save to phone puts the file in Downloads/Akhila Vrutta (${saved.err ?? saved.folder}; on disk: ${onDisk.slice(0, 60)})`);
  adb("shell", "rm", "-f", `"/sdcard/Download/Akhila Vrutta/${name}"`);
  const sh = await ev(([n, t]) => window.Capacitor.Plugins.AkhilaNative.shareFile({ name: n, mime: "text/plain", data: btoa(t) }).then(() => "ok", (e) => e.message), [name, text]);
  const focus = () => adb("shell", "dumpsys", "window").split("\n").filter((l) => /mCurrentFocus/.test(l)).join(" ");
  let chooser = false; for (let i = 0; i < 20 && !chooser; i++) { await sleep(500); chooser = /Chooser|Resolver|intentresolver/i.test(focus()); }
  ok(sh === "ok" && chooser, `Share opens Android's share sheet (${sh}; ${focus().trim().slice(0, 120)})`);
  let mine = false; for (let i = 0; i < 6 && !mine; i++) { back(); await sleep(1000); mine = focus().includes(PKG); }
  ok(mine, "…and Back from it returns to the app");
  await sleep(1000);

  // habits on the phone (25 Dec 2026): a reminder at its minute, Done and In 10 min tapped on it, an alarm that rings, the widgets
  const call = (m, o = {}) => ev(([m2, o2]) => window.Capacitor.Plugins.AkhilaNative[m2](o2).then((r) => r ?? {}, (e) => ({ err: e.message })), [m, o]);
  adb("shell", "appops", "set", PKG, "SCHEDULE_EXACT_ALARM", "allow"); await sleep(1500);
  if (!running()) { ({ b, p } = await opened(launch)); }
  ok((await call("exactState")).ok === true, "with Alarms & reminders on, alarms come at their minute");
  const p2 = (n) => String(n).padStart(2, "0"), [Y, Mo, Da, H, Mi, Se] = adb("shell", "date", "+%Y:%m:%d:%H:%M:%S").split(":").map(Number);
  if (Se > 40) await sleep((62 - Se) * 1000);
  const at = (min) => { const x = new Date(Y, Mo - 1, Da, H, Mi + (Se > 40 ? 1 : 0) + min); return { d: `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`, time: `${p2(x.getHours())}:${p2(x.getMinutes())}` }; };
  const today = at(0).d, plan = { alerts: [{ key: "h:read", ...at(1), title: "Read ten pages", body: "Not done yet today.", acts: ["done", "later", "off"] }, { key: "h:lamp", ...at(2), title: "Light the lamp", body: "Not done yet today.", loud: true, acts: ["done", "later", "off"] }, { key: "h:gone", ...at(-3), title: "Too late", body: "", acts: [] }], open: ["h:read", "h:lamp", "h:gone"], days: { [today]: { due: 5, done: 2, left: ["h:read", "h:lamp"], todos: ["t:x"], streak: 12 } } };
  const setAt = Date.now(), planned = await call("habitPlan", { plan: JSON.stringify(plan) });
  const shade = () => adb("shell", "dumpsys", "notification", "--noredact"), seen = (t) => shade().split("NotificationRecord").some((r) => r.includes(PKG) && r.includes(t));
  ok(!planned.err && !seen("Too late"), `the plan is taken (${planned.err ?? "ok"}); one set for a minute already gone doesn't come`);
  ok(/Next alarm clock|mNextAlarmClock/i.test(adb("shell", "dumpsys", "alarm")) && adb("shell", "dumpsys", "alarm").includes("HABIT_FIRE"), "the next ones are set with Android");
  adb("shell", "input", "keyevent", "3");
  ok(await until(async () => seen("Read ten pages"), 90000), `its reminder comes with the app away (after ${Math.round((Date.now() - setAt) / 1000)} s)`);
  const nodes = () => { try { adb("shell", "uiautomator", "dump", "/sdcard/ui.xml"); return adb("shell", "cat", "/sdcard/ui.xml"); } catch { return ""; } };
  const press = async (re) => { for (let i = 0; i < 12; i++) { const m = nodes().match(new RegExp(`<node[^>]*(?:text|content-desc)="(?:${re})"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, "i")); if (m) { adb("shell", "input", "tap", String((+m[1] + +m[3]) >> 1), String((+m[2] + +m[4]) >> 1)); return true; } await sleep(700); } return false; };
  const snap = (n) => { try { writeFileSync(`test-results/${n}.png`, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 5e7 })); } catch { /* only a picture */ } };
  adb("shell", "cmd", "statusbar", "expand-notifications"); await sleep(1500); snap("android-reminder");
  ok(await press("Done"), "Done is on the reminder"); await sleep(1500);
  ok(!seen("Read ten pages"), "…tapped, it goes away");
  adb("shell", "cmd", "statusbar", "collapse");
  const lampAt = Date.now();
  ok(await until(async () => seen("Light the lamp"), 100000), "the alarm comes at its minute");
  const rec = shade().split("NotificationRecord").find((r) => r.includes("Light the lamp")) ?? "";
  ok(/habitalarm/.test(rec) && /INSISTENT|flags=0x[0-9a-f]*[4-7c-f]\b/i.test(rec), `…and rings until it's tapped (${(rec.match(/flags=[^ ]+/) ?? [""])[0]})`);
  adb("shell", "cmd", "statusbar", "expand-notifications"); await sleep(1500); snap("android-alarm");
  ok(await press("In 10 min"), "In 10 min is on it"); await sleep(1200); ok(!seen("Light the lamp"), "…tapped, it stops"); adb("shell", "cmd", "statusbar", "collapse"); void lampAt;
  adb("shell", "am", "start", "-n", `${PKG}/.MainActivity`); await sleep(1500);
  const taps = JSON.parse((await call("habitTaps")).taps ?? "[]");
  ok(taps.length === 1 && taps[0].key === "h:read" && taps[0].as === "done" && taps[0].d === today, `the app finds what was tapped (${JSON.stringify(taps)})`);
  // the widgets, placed with Android's own "Add to home screen"
  const onHome = async (which, re) => { const r = await call("habitPin", { which }); if (r.err) return r.err; await sleep(1500); await press("Add to home screen|Add automatically|Add"); await sleep(1500); adb("shell", "input", "keyevent", "3"); await sleep(2000); let ui = ""; for (let i = 0; i < 8 && !re.test(ui); i++) { ui = nodes(); if (!re.test(ui)) { adb("shell", "input", "swipe", "900", "900", "150", "900", "200"); await sleep(1200); } } snap(`android-widget-${which}`); adb("shell", "am", "start", "-n", `${PKG}/.MainActivity`); await sleep(1500); return re.test(ui) ? "" : `not seen: ${[...ui.matchAll(/text="([^"]+)"/g)].map((m) => m[1]).join(", ").slice(0, 200)}`; };
  const w1 = await onHome("today", /3 of 5/); ok(!w1, `the widget says 3 of 5: the tap is counted before the app has saved it (${w1 || "ok"})`);
  const w2 = await onHome("streak", /days in a row/); ok(!w2, `the other says 12 days in a row (${w2 || "ok"})`);
  await call("habitTaken", { ids: taps.map((x) => x.id).join(",") }); ok((await call("habitTaps")).taps === "[]", "saved ones aren't given again");
  await call("habitTimer", { at: String(Date.now() + 6000), title: "Yoga: time's up", body: "" }); adb("shell", "input", "keyevent", "3");
  ok(await until(async () => seen("Yoga: time's up"), 25000), "a timer rings when the app is away");
  adb("shell", "am", "start", "-n", `${PKG}/.MainActivity`); await sleep(1500);
  await call("habitForget"); ok((await until(async () => !seen("Yoga: time's up"), 5000)) && !adb("shell", "dumpsys", "notification", "--noredact").includes("Light the lamp"), "signing out leaves nothing of it");
  if (!(await ev(() => !!document.querySelector("#moneyView #view > *")))) { ({ b, p } = await opened(connect)); }

  // Back: closes a sheet, then goes to Overview (the first page here), then twice closes the app.
  // (The emulator delivers Back a moment later, so each step waits for its result.)
  const hash = () => ev(() => `${location.hash} (Backs seen ${window.__backs ?? "?"})`).catch(() => "the app's page closed");
  await p.click("#moneyAdd");
  ok(await until(() => ev(() => !!document.querySelector("#mvLayer #modal .sheet"))), "+ opens the add form");
  // the form puts the cursor in a field, and Android's first Back only hides the keyboard
  const ime = () => /mInputShown=true|isInputViewShown=true/.test(adb("shell", "dumpsys", "input_method"));
  await sleep(1500);
  // with the keyboard up, the page shrinks by the keyboard once (not twice: no blank band, the form keeps its size)
  if (ime()) { const g = await ev(() => ({ ih: innerHeight, sh: screen.height, ah: Math.round(document.querySelector("#mvLayer #f_amount")?.getBoundingClientRect().height ?? 0) }));
    ok(g.ih >= g.sh * 0.4 && g.ah >= 36, `with the keyboard up the page keeps most of the screen and the amount box its size (page ${g.ih} of ${g.sh}, box ${g.ah}px)`); }
  if (ime()) { back(); await until(async () => !ime(), 5000); await sleep(500); }
  await ev(() => { window.__backs = 0; window.Capacitor.Plugins.App.addListener("backButton", () => { window.__backs++; }); });
  back();
  ok(await until(() => ev(() => !document.querySelector("#mvLayer #modal .sheet"))), `Back closes the form (Back seen by the page: ${await ev(() => window.__backs)}, keyboard shown: ${ime()})`);
  await ev(() => { location.hash = "#/money/activity"; }); await sleep(800);
  await ev(() => { location.hash = "#/money/plan"; }); await sleep(800);
  back();
  ok(await until(async () => /home/.test(await hash())), `Back goes to the first page, not through every page before (${await hash()})`);
  // (closing finishes the app's screen; Android may keep the process around, so look at what's on screen)
  const onScreen = () => adb("shell", "dumpsys", "window").split("\n").some((l) => /mCurrentFocus|mFocusedApp/.test(l) && l.includes(PKG));
  back();
  const hinted = await until(() => ev(() => /Press back again/.test(document.querySelector("#toast")?.textContent ?? "")), 8000);
  ok(hinted && onScreen(), "at Overview, one Back doesn't close the app (it says to press again)");
  back();
  ok(await until(async () => !onScreen(), 8000), "…a second Back straight after does");
  await b.close().catch(() => {});

  // auto-lock: a few seconds away keeps the page; more than a minute away locks (reloads) it
  // closing kept the process (and its old WebView); start clean
  adb("shell", "am", "force-stop", PKG); await sleep(1000);
  ({ b, p } = await opened(launch));
  await ev(() => { window.__still = 1; });
  adb("shell", "input", "keyevent", "3"); await sleep(5000);
  adb("shell", "am", "start", "-n", `${PKG}/.MainActivity`); await sleep(2000);
  ok(await ev(() => window.__still === 1), "5 seconds away: still open");
  // Get from EPFO (28 Dec 2026): EPFO's address hidden behind the app, here with made-up pages: signed in, a year picked, its once-only file taken
  {
    const N = (m, o = {}) => ev(([m, o]) => window.Capacitor.Plugins.AkhilaNative[m](o).then((r) => r ?? {}, (e) => ({ err: e.code || e.message })), [m, o]);
    const st = async () => { const r = await N("epfoDo", { what: "state" }); return { ...r, ...(r.r ? JSON.parse(r.r) : {}) }; }, act = async (what, arg = "") => (await N("epfoDo", { what, arg })).r;
    const till = async (f, ms = 30000) => { let s = {}; for (const t = Date.now(); Date.now() - t < ms; await sleep(400)) { s = await st(); if (f(s)) return s; } console.log("  epfo:", JSON.stringify(s).slice(0, 500)); return null; };
    ok(!(await N("googleStale", { token: "made-up" })).err, "a Google token that ended can be dropped"); const q = await N("googleAccess", { scope: "https://www.googleapis.com/auth/gmail.readonly", quiet: true }); ok(!!q.err, `with no Google account, the daily look for NPS gives up without asking (${q.err})`);
    ok((await N("epfoOtpShow")).r === "none", "the SMS box: nothing to show when it isn't listening");
    ok((await N("epfoSaved")).saved === false && (await N("epfoStart")).err === "missing", "no EPFO sign-in is saved to begin with");
    await N("epfoStart", { uan: "100200300400", password: "TOPSECRET9", save: false, madeUp: site() });
    ok(!!(await till((s) => s.form && s.cap)), "EPFO's sign-in page opens behind the app"); ok(/MainActivity/.test(focus()) && !/UAN Number/.test(nodes()), "…and isn't seen");
    ok(/^data:image\/png;base64,/.test(await act("captcha")), "its captcha comes as a picture");
    ok(await act("login", "7K4PX") === "ok" && !!(await till((s) => s.otp === 6)), "signed in as far as the OTP's six boxes");
    await act("otp", "123456"); ok(!!(await till((s) => s.at === "home2")), "the OTP is accepted");
    await act("passbook"); ok(!!(await till((s) => s.mids?.length === 1 && s.fys?.length === 2 && s.pdf && !s.busy)), "the passbook page, with its member ID and years");
    await act("make"); await till((s) => s.file && !s.busy); await act("get"); ok(!!(await till((s) => s.files === 1)), "a file given only once is taken");
    const f = (await N("epfoFile")).pdf ?? ""; ok(Buffer.from(f, "base64").toString("latin1").includes("Financial Year - 2026-2027"), "…and it's the passbook");
    await N("epfoStop"); ok((await N("epfoDo", { what: "state" })).err === "closed", "then EPFO's page is gone");
    // the way round: the same site in a window of its own
    await ev((m) => { window.__epfo = null; void window.Capacitor.Plugins.AkhilaNative.epfoPage({ madeUp: m }).then((r) => { window.__epfo = r; }, (e) => { window.__epfo = { err: e.message }; }); }, site());
    await sleep(4000); ok(/EpfoActivity/.test(focus()), "or in a window of its own");
    const ew = adb("shell", "dumpsys", "window", "windows").split(/\n(?=\s*Window #)/).find((x) => /EpfoActivity/.test(x)) ?? ""; ok(/\bSECURE\b/.test(ew), "…with no screenshots");
    ok(await press("Finish"), "…closed with Finish"); await sleep(2500); ok((await ev(() => window.__epfo))?.files?.length === 0, "…which gives back what was downloaded");
    // Get from Protean (29 Dec 2026): the same way, on Protean's own address and with its own saved sign-in; the statement is read from the page
    const P = (m, o = {}) => N(m, { ...o, site: "nps" }), pst = async () => { const r = await P("epfoDo", { what: "state" }); return { ...r, ...(r.r ? JSON.parse(r.r) : {}) }; }, pact = async (what, arg = "") => (await P("epfoDo", { what, arg })).r;
    const ptill = async (f, ms = 30000) => { let s = {}; for (const t = Date.now(); Date.now() - t < ms; await sleep(400)) { s = await pst(); if (f(s)) return s; } console.log("  protean:", JSON.stringify(s).slice(0, 500)); return null; };
    ok((await P("epfoSaved")).saved === false && (await P("epfoStart")).err === "missing", "no Protean sign-in is saved to begin with");
    await P("epfoStart", { uan: "110099887766", password: "TOPSECRET9", save: false, madeUp: npsSite() });
    ok(!!(await ptill((s) => s.ready && s.form && s.cap)), "Protean's sign-in page opens behind the app"); ok(/MainActivity/.test(focus()), "…and isn't seen");
    const cp = await pact("captcha"), px = await ev((u) => new Promise((d) => { const i = new Image(); i.onload = () => { const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const x = c.getContext("2d"); x.drawImage(i, 0, 0); d([c.width, c.height, ...x.getImageData(c.width >> 1, c.height >> 1, 1, 1).data]); }; i.onerror = () => d(null); i.src = u; }), cp);
    ok(px && px[2] === 200 && px[3] === 200, `its captcha, a background under a notice, is photographed (${px})`);
    ok(await pact("login", "7K4PX") === "ok" && !!(await ptill((s) => s.ready && s.menu)), "signed in, to its menu");
    ok(await pact("open") === "ok", "the statement's page is asked for"); const ys = (await ptill((s) => s.ready && s.years?.length))?.years ?? []; ok(ys.length === 2, "…with its years");
    ok(await pact("year", ys[0]?.[0]) === "ok" && !!(await ptill((s) => s.ready && s.stmt)), "a year's statement opens"); const rows = await pact("stmt"); ok(/4,901\.5521/.test(rows) && /08-Dec-2026/.test(rows), "…and is read from the page");
    await P("epfoStop"); ok((await P("epfoDo", { what: "state" })).err === "closed", "then Protean's page is gone");
    // Zerodha's Console (29 Dec 2026): a window where he downloads himself; a file made in the page, and one from an address
    const b64 = (t) => Buffer.from(t).toString("base64"), con = { "/reports/tradebook": ["text/html", b64(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><button style="display:block;width:100%;height:140px;font-size:28px" onclick="var a=document.createElement('a'),u=window.URL.createObjectURL(new Blob(['symbol,made in the page'],{type:'text/csv'}));a.href=u;a.download='t.csv';document.body.append(a);a.click();window.URL.revokeObjectURL(u)">Made here</button><button style="display:block;width:100%;height:140px;font-size:28px" onclick="location.href='/api/file.csv'">From address</button>`)], "/api/file.csv": ["application/octet-stream", b64("symbol,from an address")] };
    await ev((m) => { window.__kite = null; void window.Capacitor.Plugins.AkhilaNative.epfoPage({ site: "kite", madeUp: m }).then((r) => { window.__kite = r; }, (e) => { window.__kite = { err: e.message }; }); }, con);
    await sleep(4000); ok(/EpfoActivity/.test(focus()), "Zerodha's Console opens in a window of its own"); ok(await press("Made here"), "…a file made in the page"); await sleep(3000); ok(await press("From address"), "…and one from an address"); await sleep(3000);
    ok(await press("Finish"), "…closed with Finish"); await sleep(2500); const kf = ((await ev(() => window.__kite))?.files ?? []).map((f) => Buffer.from(f, "base64").toString()); ok(kf.includes("symbol,made in the page") && kf.includes("symbol,from an address"), `…and both files came to the app (${JSON.stringify(kf)})`);
    // Kite's own sign-in: its one-time word comes back to the app, and the window closes by itself
    await ev((m) => { window.__kin = null; void window.Capacitor.Plugins.AkhilaNative.epfoPage({ site: "kitein", key: "apikey123456", state: "St4te", madeUp: m }).then((r) => { window.__kin = r; }, (e) => { window.__kin = { err: e.message }; }); }, { "/connect/login": ["text/html", b64(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><button style="display:block;width:100%;height:160px;font-size:28px" onclick="location.href='https://kp-akhila-vrutta.web.app/kite?status=success&request_token=REQ12345&state='+new URLSearchParams(new URLSearchParams(location.search).get('redirect_params')).get('state')+'&k='+new URLSearchParams(location.search).get('api_key')">Sign me in</button>`)] });
    await sleep(4000); ok(/EpfoActivity/.test(focus()), "Kite's sign-in opens in a window"); ok(await press("Sign me in"), "…signed in"); await sleep(3500); const kin = await ev(() => window.__kin); ok(kin?.token === "REQ12345" && kin?.state === "St4te" && /MainActivity/.test(focus()), `…it closes by itself, with the one-time word (${JSON.stringify(kin)})`);
  }

  adb("shell", "input", "keyevent", "3"); await sleep(65000);
  adb("shell", "am", "start", "-n", `${PKG}/.MainActivity`); await sleep(3000);
  await b.close().catch(() => {});
  ({ b, p } = await opened(connect));
  ok(await ev(() => window.__still === undefined), "over a minute away: locked (opened afresh)");
  await b.close().catch(() => {});
}

if (mode === "app") {
  const { b, p } = await launch();
  await p.waitForSelector("#lock", { timeout: 30000 });
  await p.waitForSelector("#lk_g", { timeout: 30000 });
  ok(/Sign in with Google/.test(await p.innerText("#lock")), "opens to the sign-in screen");
  await sleep(1500);
  const res = await p.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name));
  ok(res.some((u) => /\/firebase\/firebase-auth\.js$/.test(u)) && !res.some((u) => /gstatic\.com\/firebasejs/.test(u)), "Firebase comes from inside the app, not the internet");
  ok(await p.evaluate(() => !!window.AV_CONFIG?.googleClientId), "the Google sign-in client is set");
  // the website's policy is in the app too (23 Dec 2026): a script written into the page doesn't run
  ok(await p.evaluate(async () => { const d = document.createElement("div"); d.innerHTML = '<img src=x onerror="window.__ran=1">'; document.body.append(d); await new Promise((r) => setTimeout(r, 1200)); d.remove(); return window.__ran !== 1; }), "a script put into the page by data doesn't run");
  await p.screenshot({ path: "test-results/android-lock.png" });
  await b.close().catch(() => {});
}

console.log(fails ? `android ${mode}: ${fails} failed` : `android ${mode}: all passed`);
process.exit(fails ? 1 : 0);
