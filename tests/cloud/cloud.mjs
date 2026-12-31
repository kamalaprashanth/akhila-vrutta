// End-to-end test of the cloud parts, on Firebase's local emulators (Auth, Firestore, Hosting).
// Uses the real firebase.json (clean URLs, headers) and the real firestore.rules.
// Run through:  npm run test:cloud   (starts the emulators, needs Java and a build with AV_EMULATORS=1)
import { chromium } from "playwright";
import { mkdirSync, readFileSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFile } from "node:fs/promises";

const PROJECT = "demo-akhila-vrutta";
const OWNER_UID = "Qc1qDKgHAJgWaYnppeUni1hPxXr1"; // the allowed account in firestore.rules
const BASE = "http://localhost:5050"; // localhost, not 127.0.0.1: fingerprint (WebAuthn) needs a domain
const AUTH = "http://127.0.0.1:9099";
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const FN = `http://127.0.0.1:5001/${PROJECT}/asia-south1`;
const PASS1 = "first mango river kite lamp";
const PASS2 = "second tiger cloud orange bench";
const SHOTS = "test-results/cloud";
const SAMPLE = "tests/fixtures/sample-export.json";
mkdirSync(SHOTS, { recursive: true });

let failed = 0, step = 0;
let lastStep = "start";
const progress = (m) => { lastStep = m; console.log(`… ${m}`); };
// A stuck step must fail with details, never hang the pipeline.
const watchdog = setTimeout(async () => {
  console.error(`✗ watchdog: stuck after "${lastStep}" for too long`);
  for (const [name, page] of openPages) {
    const t = await page.locator("#lock").innerText({ timeout: 1000 }).catch(() => "(no lock screen)");
    console.error(`  ${name} screen: ${t.replace(/\s+/g, " ").slice(0, 300)}`);
    await page.screenshot({ path: `${SHOTS}/stuck-${name.replace(/\W/g, "")}.png` }).catch(() => {});
  }
  console.error("  console:\n    " + consoleLines.slice(-30).join("\n    "));
  process.exit(1);
}, 11 * 60 * 1000);   // (the unanswered-unlock step waits about 40 seconds on purpose)
watchdog.unref();
const ok = (m) => console.log(`✓ ${m}`);
const bad = (m) => { failed++; console.error(`✗ ${m}`); };
const check = (cond, m) => (cond ? ok(m) : bad(m));

const denied0 = async (label, p) => { const r = await p; check(r.status === 403, `${label} (HTTP ${r.status})`); };
async function api(url, opts = {}, token = "owner") {
  const auth = token ? { authorization: `Bearer ${token}` } : {};
  const r = await fetch(url, { signal: AbortSignal.timeout(30000), ...opts, headers: { "content-type": "application/json", ...auth, ...(opts.headers ?? {}) } });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  return { status: r.status, body };
}

/* ---------- emulator setup ---------- */
await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
for (const [localId, who] of [[OWNER_UID, "owner"], ["intruder-uid", "intruder"], ["visitor-uid", "visitor"], ...[1, 2, 3, 4].map((i) => [`m${i}-uid`, `m${i}`])]) {
  const r = await api(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts`, { method: "POST", body: JSON.stringify({ localId, email: `${who}@test.local`, password: "test-password-123", ...(who === "intruder" ? { displayName: "Ira Varma" } : {}) }) });
  if (r.status !== 200) throw new Error(`couldn't create test user ${who}: ${JSON.stringify(r.body)}`);
}
async function idToken(who) {
  const r = await api(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=test-api-key`, { method: "POST", body: JSON.stringify({ email: `${who}@test.local`, password: "test-password-123", returnSecureToken: true }) }, null);
  if (!r.body.idToken) throw new Error(`test sign-in failed for ${who}: ${JSON.stringify(r.body).slice(0, 200)}`);
  return r.body.idToken;
}

/** Calls a Cloud Function as a test account. */
async function fnCall(name, token, data) {
  const r = await fetch(`${FN}/${name}`, { signal: AbortSignal.timeout(60000), method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ data }) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
/** Family space by hand (the rules' side of Web & family): an invite, joining with it, leaving. */
const inviteDoc = (id, home, by, token) => api(`${FS}/invites?documentId=${id}`, { method: "POST", body: JSON.stringify({ fields: { home: { stringValue: home }, by: { stringValue: by }, exp: { timestampValue: new Date(Date.now() + 3600e3).toISOString() }, box: { mapValue: { fields: { iv: { stringValue: "AAAAAAAAAAAAAAAA" }, ct: { stringValue: "abc" } } } } } }) }, token);
const joinAs = (uid, home, inv, token) => api(`${FS}/homes/${home}?updateMask.fieldPaths=${encodeURIComponent(`members.\`${uid}\``)}&updateMask.fieldPaths=invite`, { method: "PATCH", body: JSON.stringify({ fields: { members: { mapValue: { fields: { [uid]: { stringValue: "member" } } } }, invite: { stringValue: inv } } }) }, token);
const leaveAs = (uid, home, token) => api(`${FS}/homes/${home}?updateMask.fieldPaths=${encodeURIComponent(`members.\`${uid}\``)}`, { method: "PATCH", body: JSON.stringify({ fields: {} }) }, token);

/* ---------- browser helpers ---------- */
// a fake front camera, so the private space can take its photo at every PIN (9 Dec 2026)
// the site's header blocks the camera on the web; the phone app is bundled (no header), so here the header isn't
// applied (pages are served without it; a rewritten page would otherwise lose its local-network standing) and the
// photo at every PIN is tested with Chromium's fake camera
const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests"] });
const pageErrors = [];
const consoleLines = [];
const openPages = [];

// Drive links (12 Dec 2026): a stand-in for linked Drive files that every test phone reaches; `linksBlocked` makes
// reading by link fail (as when the app's key can't read Drive), to test that Firebase carries the file then
const links = new Map(), linkLog = [];
let linksBlocked = false, linkDelay = 0;   // linkDelay: a slow connection (ms before the upload is answered)
async function linkRoute(route, who) {
  const rq = route.request(), u = new URL(rq.url()), id = u.pathname.split("/").pop();
  const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,PUT,DELETE,OPTIONS", "access-control-allow-headers": "*", "access-control-expose-headers": "content-range,content-length" };
  if (rq.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  if (rq.method() === "PUT") { if (linkDelay) await new Promise((r) => setTimeout(r, linkDelay)); links.set(id, { b: rq.postDataBuffer() ?? Buffer.alloc(0), by: who }); linkLog.push({ op: "put", id, who }); return route.fulfill({ status: 200, headers: cors, body: "{}" }); }
  if (rq.method() === "DELETE") { const had = links.get(id); links.delete(id); linkLog.push({ op: "del", id, who, owner: had?.by }); return route.fulfill({ status: 204, headers: cors }); }
  const f = links.get(id);
  if (linksBlocked) { linkLog.push({ op: "blocked", id, who }); return route.fulfill({ status: 403, headers: cors, body: "blocked" }); }
  if (!f) return route.fulfill({ status: 404, headers: cors, body: "not found" });
  linkLog.push({ op: "get", id, who });
  if (u.searchParams.get("meta")) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ id }) });
  const m = /bytes=(\d+)-(\d*)/.exec(rq.headers()["range"] ?? "");
  if (!m) return route.fulfill({ status: 200, headers: cors, body: f.b });
  const a = Number(m[1]), z = m[2] ? Math.min(Number(m[2]), f.b.length - 1) : f.b.length - 1;
  return route.fulfill({ status: 206, headers: { ...cors, "content-range": `bytes ${a}-${z}/${f.b.length}` }, body: f.b.subarray(a, z + 1) });
}
/** Every relay piece in the emulator, in every space (Firebase carrying files). */
async function relayPieces() {
  const r = await api(`${FS}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "famBlobs", allDescendants: true }], select: { fields: [] } } }) });
  return Array.isArray(r.body) ? r.body.filter((x) => x.document).length : -1;
}

async function device(name, { user, bio, forceSk, manualAgree } = {}) {
  // The emulator ports aren't in the production CSP; the real CSP is checked on the preview deploy.
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, bypassCSP: true, permissions: ["camera", "microphone"] });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await ctx.route(/^https:\/\/testdrive\.invalid\//, (r) => linkRoute(r, name));
  await ctx.route((u) => u.origin === new URL(BASE).origin, async (route) => {
    if (!route.request().isNavigationRequest()) return route.fallback();
    const r = await route.fetch(), headers = { ...r.headers() }; delete headers["permissions-policy"];
    await route.fulfill({ response: r, headers });
  });
  if (user) await ctx.addInitScript((u) => { window.AV_TEST_USER = u; }, user);
  if (forceSk) await ctx.addInitScript(() => { window.AV_FORCE_SK = true; });
  // "Before you start" (13 Dec 2026): the other test phones agree as a person would; device 1 checks it step by step
  if (!manualAgree) await ctx.addInitScript(() => {
    new MutationObserver(() => { const c = document.querySelector("#agreeChk"), g = document.querySelector("#agreeGo"); if (c && g && !c.checked) { c.click(); g.click(); } }).observe(document, { childList: true, subtree: true });
  });
  const page = await ctx.newPage();
  openPages.push([name, page]);
  page.on("console", (m) => { if (!/ERR_FAILED/.test(m.text())) consoleLines.push(`${name} [${m.type()}] ${m.text().slice(0, 300)}`); });
  page.on("pageerror", (e) => pageErrors.push(`${name}: ${e.message}`));
  page.on("response", (r) => { if (r.url().startsWith(BASE) && r.status() >= 400 && !/\/pvstream\//.test(r.url()) /* a video closed while it was being read */) pageErrors.push(`${name}: ${r.status()} ${r.url()}`); });
  if (bio) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", ctap2Version: "ctap2_1", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } });
  }
  return { ctx, page };
}
const shot = (page, label) => page.screenshot({ path: `${SHOTS}/${String(++step).padStart(2, "0")}-${label}.png` });
const lockText = (page) => page.locator("#lock").innerText({ timeout: 15000 });

async function signInAndSetup(page, { create, pass, mode = "pass", sk, newSk }) {
  await page.goto(BASE);
  await page.click("#lk_g");
  await page.waitForSelector("#lk_p");
  await page.fill("#lk_p", pass);
  if (create) await page.fill("#lk_p2", pass);
  await page.click("#lock .btn.pri");
  if (newSk) {   // a new account: the Secret Key step (Emergency Kit first, then its last 4 characters)
    await page.waitForSelector("#lk_kit", { timeout: 30000 });
    check(await page.isDisabled("#lk_skgo"), "a new account can't go on before downloading its Emergency Kit");
    await page.click("#lk_kit");
    await page.waitForSelector("#lk_skgo:not([disabled])", { timeout: 15000 });
    const key = (await page.innerText("#lk_key")).trim();
    await page.fill("#lk_last", "ZZZZ"); await page.click("#lk_skgo");
    check(/last 4/.test(await page.innerText("#lk_e")), "…and must type its key's last 4 characters correctly");
    await page.fill("#lk_last", key.slice(-4)); await page.click("#lk_skgo");
  }
  if (sk) {   // an account with a Secret Key: a new device asks for it
    await page.waitForSelector("#lk_skw:not([hidden])", { timeout: 30000 });
    await page.fill("#lk_sk", sk);
    await page.click("#lock .btn.pri");
  }
  await page.click(`#lock [data-m="${mode}"]`, { timeout: 20000 });
  await page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
}
async function unlockWithPass(page, pass) {
  await page.waitForSelector("#lk_p", { timeout: 20000 });
  await page.fill("#lk_p", pass);
  await page.click("#lock .btn.pri");
}
/** Opens a money page; the planner's names (S, go, upsert, uid) are test hooks on the app's page (emulator build only). */
async function moneyFrame(page, view = "accounts") {
  await page.goto(`${BASE}/#/money/${view}`);
  await page.waitForSelector("#moneyView #view > *", { timeout: 20000 });
  await page.waitForFunction(() => typeof S === "object" && !!S.data);
  return page;
}
const plannerTxns = (f) => f.evaluate(() => S.data.txns.filter((t) => !t.deleted).map((t) => ({ note: t.note, amount: t.amount })));

// Each part runs even when one before it stopped (Phase 5, 23 Dec 2026: the run used to end at the first missing button,
// hiding whatever came after). What later parts use is declared here; a part whose needs were never made is skipped.
let A, f, home, allowed, fA, B, owner, SK, intr, X, denied, xHome, famHome, pinIn, png, fnAs, C, xUser;
async function part(name, needs, run) {
  progress(name);
  const missing = Object.entries(needs()).filter(([, v]) => v === undefined).map(([k]) => k);
  if (missing.length) { bad(`${name}: skipped, an earlier part stopped before making ${missing.join(", ")}`); return; }
  try { await run(); } catch (e) {
    bad(`${name}: stopped: ${e.message.split("\n")[0]}${/waiting for (.*)/.exec(e.message)?.[0] ? ` (${/waiting for (.*)/.exec(e.message)[0].slice(0, 120)})` : ""}`);
    console.error("  at " + (/cloud\.mjs:\d+/.exec(e.stack ?? "")?.[0] ?? "?"));
    for (const [name, page] of openPages.filter(([, x]) => !x.isClosed())) {
      const t = await page.locator("#lock").innerText({ timeout: 1000 }).catch(() => "(no lock screen)");
      console.error(`  ${name} screen: ${t.replace(/\s+/g, " ").slice(0, 300)}`);
      const m = await page.evaluate(() => `${location.hash} ${document.querySelector("#main")?.textContent ?? ""} ${[...document.querySelectorAll(".toast")].map((x) => x.textContent).join(" | ")}`).catch(() => "");
      console.error(`  ${name} page: ${m.replace(/\s+/g, " ").slice(0, 300)}`);
      await page.screenshot({ path: `${SHOTS}/failed-${step}-${name.replace(/\W/g, "")}.png` }).catch(() => {});
    }
    console.error("  console:\n    " + consoleLines.slice(-25).join("\n    "));
  }
}

await part("first device", () => ({  }), async () => {
  /* 1. First device: sign in, create the passphrase, choose "passphrase every time" */
  A = await device("device 1", { manualAgree: true });
  await signInAndSetup(A.page, { create: true, pass: PASS1 });
  ok("first device: signed in, passphrase created, unlocked");
  // Google signed this device out (22 Dec 2026): it says so and asks to sign in again, instead of opening an old copy
  { await A.page.goto(`${BASE}/help`);
    await A.page.evaluate(async () => { for (const k of Object.keys(localStorage)) if (k.startsWith("firebase:")) localStorage.removeItem(k); await new Promise((r) => { const q = indexedDB.deleteDatabase("firebaseLocalStorageDb"); q.onsuccess = q.onerror = q.onblocked = () => r(); }); });
    await A.page.goto(BASE);
    await A.page.waitForSelector("#lk_so", { timeout: 30000 });
    await shot(A.page, "signed-out"); check(/Signed out on this device/.test(await lockText(A.page)), "a device Google signed out says so and asks to sign in again (no old copy opened)");
    // another account (23 Dec 2026): asks before this device's keys go; going back keeps them
    await A.page.evaluate(() => { window.AV_TEST_USER = "intruder"; }); await A.page.click("#lk_so2");
    await A.page.waitForSelector("#lk_back", { timeout: 30000 });
    await shot(A.page, "other-account"); check(/That's a different Google account/.test(await lockText(A.page)), "signing in with another account asks first; this device's keys stay");
    await A.page.click("#lk_back"); await A.page.waitForSelector("#lk_so", { timeout: 30000 });
    await A.page.evaluate(() => { window.AV_TEST_USER = "owner"; });
    await A.page.click("#lk_so");
    await unlockWithPass(A.page, PASS1); await A.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
    ok("…signing in again with the same account goes straight to the passphrase and unlocks");
    // no internet at start (23 Dec 2026): not "Signed out"
    const cut = /gstatic\.com\/firebasejs|\/firebase\/firebase-/; await A.page.route(cut, (r) => r.abort()); await A.page.goto(`${BASE}/help`); await A.page.goto(BASE);
    await A.page.waitForSelector("#lk_try", { timeout: 30000 }).then(() => ok("Google's files can't load at start: says it can't reach Google, not that you're signed out"), async () => bad(`no internet at start: ${(await lockText(A.page)).slice(0, 120)}`));
    await A.page.unroute(cut); await A.page.goto(`${BASE}/help`); await A.page.goto(BASE);
    await unlockWithPass(A.page, PASS1); await A.page.waitForSelector("#lock", { state: "detached", timeout: 30000 }); }
});

  // the secret key (21 Dec 2026): set in Admin, Admin leaves Settings, Search with the key opens it, leaving hides it
await part("secret key", () => ({ A }), async () => {
  await A.page.goto(`${BASE}/#/settings/admin/key`); await A.page.waitForSelector("#akWord", { timeout: 20000 });
  await A.page.fill("#akWord", "cloud key 21"); await A.page.press("#akWord", "Enter"); await A.page.waitForTimeout(1500);
  await A.page.goto(`${BASE}/#/settings`); await A.page.waitForTimeout(800);
  check(!(await A.page.$('a[href="#/settings/admin"]')), "secret key: once set, Admin is gone from Settings");
  await A.page.goto(`${BASE}/#/settings/admin`); await A.page.waitForTimeout(800);
  check(!(await A.page.$("#adCard")), "…and its address alone doesn't open it");
  await A.page.goto(`${BASE}/#/search`); await A.page.waitForSelector("#srIn");
  await A.page.fill("#srIn", "Cloud Key 21");
  await A.page.waitForFunction(() => location.hash.startsWith("#/settings/admin"), null, { timeout: 15000 }).then(() => ok("…typing the key in Search opens Admin"), () => bad("secret key: Search didn't open Admin"));
  await A.page.waitForSelector("#adCard", { timeout: 15000 }).catch(() => {});
  await A.page.evaluate(() => { location.hash = "#/settings/admin/key"; }); await A.page.waitForSelector("#akClear", { timeout: 15000 });
  await A.page.$eval("#akClear", (b) => b.click()); await A.page.waitForSelector("#cy", { timeout: 10000 }); await A.page.$eval("#cy", (b) => b.click()); await A.page.waitForTimeout(1200);
  await A.page.goto(`${BASE}/#/settings`); await A.page.waitForTimeout(800);
  check(!!(await A.page.$('a[href="#/settings/admin"]')), "…and removing it brings Admin back to Settings");
  // the start-up screen (18 Dec 2026) is gone once the app is unlocked, and nothing is waiting to sync
  check(!(await A.page.$("#boot")) && await A.page.$eval("#syncLine", (e) => e.hidden).catch(() => false), "…the start-up screen is gone, and the sync line is hidden with nothing waiting");
  { const D0 = await browser.newContext({ viewport: { width: 390, height: 844 }, bypassCSP: true }); const pg = await D0.newPage();
    await pg.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await pg.route(/gstatic\.com\/firebasejs|\/firebase\/firebase-/, async (r) => { await new Promise((z) => setTimeout(z, 6000)); await r.continue(); });   // a slow network
    await pg.goto(BASE);
    // until unlocked, the start-up screen or the lock covers the app at every moment (never the header and Dashboard)
    let bare = 0;
    for (let i = 0; i < 20; i++) { if (await pg.evaluate(() => !document.getElementById("boot") && !document.getElementById("lock"))) bare++; await pg.waitForTimeout(150); }
    check(bare === 0, `start-up: the start-up screen or the lock covers the app from the first moment (${bare} bare looks)`);
    await pg.waitForSelector("#lock", { timeout: 30000 }).catch(() => {});
    check(!(await pg.$("#boot")), "…and the start-up screen gives way to the lock screen");
    await D0.close(); }
  // Before you start (approved, 13 Dec 2026): once per account, can't go on without the tick, recorded
  { await A.page.waitForSelector("#agreeGo", { timeout: 20000 }).then(() => ok("“Before you start” shows after the first unlock"), () => bad("“Before you start” didn't show"));
    const txt = await A.page.innerText("#mvLayer #modal").catch(() => "");
    check(/encrypted/.test(txt) && /sign-up email/.test(txt) && /not financial advice/.test(txt), "…with the three points");
    await A.page.click("#agreeGo"); await A.page.waitForTimeout(500);
    check(!!(await A.page.$("#agreeGo")), "…Continue does nothing until I agree is ticked");
    await A.page.click("#agreeChk"); await A.page.click("#agreeGo");
    await A.page.waitForFunction(() => document.body.dataset.agree === "ok", null, { timeout: 10000 });
    let rec = null;
    for (let i = 0; i < 20 && !rec; i++) { await A.page.waitForTimeout(500); const r = await api(`${FS}/consents/${OWNER_UID}`); if (r.status === 200) rec = r.body.fields; }
    check(rec?.v?.stringValue === "2026-12-13" && !!rec?.at?.timestampValue, `…and the agreement is recorded with its version and date (${rec?.v?.stringValue})`);
    await A.page.reload(); await unlockWithPass(A.page, PASS1); await A.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
    await A.page.waitForTimeout(2500);
    check(!(await A.page.$("#agreeGo")), "…and isn't asked again"); }
  await shot(A.page, "unlocked");
});

await part("import", () => ({ A }), async () => {
  /* 2. Import the sample export */
  await A.page.goto(`${BASE}/#/settings/data`);
  // the first sync can redraw the page just after it opens (new keys are saved), which drops a chosen file: try again
  for (let i = 0; i < 4 && !(await A.page.$("#impGo")); i++) { await A.page.waitForTimeout(i ? 1500 : 800); await A.page.setInputFiles("#impFile", SAMPLE); await A.page.waitForSelector("#impGo", { timeout: 3000 }).catch(() => {}); }
  await A.page.click("#impGo");
  await A.page.waitForFunction(() => /Imported|up to date/.test(document.querySelector("#toast")?.textContent ?? ""), null, { timeout: 30000 });
  check(true, `import finished: "${await A.page.innerText("#toast")}"`);
  await shot(A.page, "imported");
  // Download my data (approved, 13 Dec 2026): a sheet with three kinds of copy; the check-up copy (the default)
  // keeps the amounts and takes out names and notes
  { await A.page.waitForSelector("#dlMine", { timeout: 20000 }); await A.page.click("#dlMine");
    await A.page.waitForSelector("#mvLayer #modal #xGo", { timeout: 20000 });
    const kinds = await A.page.$$eval("#mvLayer #modal input[name=xk]", (xs) => xs.map((x) => `${x.value}${x.checked ? "*" : ""}`));
    check(kinds.join(",") === "checkup*,readable,locked", `Download my data offers three kinds of copy, the check-up first (${kinds.join(", ")})`);
    // the first sync can still be filling Money in: give it a moment
    await A.page.waitForTimeout(3000);
    const [dl] = await Promise.all([A.page.waitForEvent("download", { timeout: 30000 }), A.page.click("#mvLayer #modal #xGo")]);
    const j = JSON.parse((await readFile(await dl.path())).toString("utf8")), txt = JSON.stringify(j);
    const tx = j.data?.txns ?? [];
    check(j.checkup === true && /check-up/.test(dl.suggestedFilename()) && tx.some((t) => t.amount === 1234.56) && !txt.includes("sample expense") && !txt.includes("Test Bank") && !tx.some((t) => "note" in t),
      `…the check-up copy has the amounts, without notes or account names (${dl.suggestedFilename()}, ${tx.length} transactions)`); }
});

await part("money frame", () => ({ A }), async () => {
  /* 3. The Money tab: the planner frame loads with its styles (today's bug) and shows the data */
  f = await moneyFrame(A.page);
  const styled = await f.evaluate(() => {
    const card = document.querySelector("#moneyView .s-sec, #moneyView .card"), font = card ? getComputedStyle(card).fontFamily : "";
    return { frame: !!document.querySelector("#moneyFrame, iframe[src*='money/app']"), radius: card ? getComputedStyle(card).borderRadius : "none", font };
  });
  check(!styled.frame && styled.radius !== "0px" && styled.radius !== "none", `Money is drawn by the app with the planner's look, and no planner frame is loaded (${JSON.stringify(styled)})`);
  { const pg = await fetch(`${BASE}/money/app`), js = await fetch(`${BASE}/money/legacy.js`), pt = await pg.text(), jt = await js.text();
    check(!pt.includes("legacy.js") && !jt.includes("01-core.js"), `the old planner isn't served (/money/app ${pg.status}, /money/legacy.js ${js.status})`); }
  await moneyFrame(A.page, "accounts");
  check(/Net worth/i.test(await A.page.innerText("#moneyView #view")) && /Test Bank|Net worth/.test(await A.page.innerText("#moneyView #view")), "Accounts (drawn by the app) shows the imported data");
  const fT = await moneyFrame(A.page, "activity");
  // The app makes what the planner used to fill in by itself: this month's net-worth snapshot, saved to the cloud.
  await A.page.waitForTimeout(1500);
  const snapYm = await fT.evaluate(() => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`; });
  check(await fT.evaluate((ym) => (S.data.snaps || []).some((x) => x.id === `nw-${ym}` && !x.deleted), snapYm), `this month's net-worth snapshot is made by the app when Money opens (nw-${snapYm})`);
  const imported = (await plannerTxns(fT)).find((t) => t.note === "sample expense 1234.56");
  check(imported?.amount === 1234.56, `an imported transaction is back in rupees (₹${imported?.amount})`);
  await shot(A.page, "money-accounts");
  await moneyFrame(A.page, "more");
  check(/Setup checklist/i.test(await A.page.innerText("#moneyView #view")) && /Expense categories\s*\d+/i.test(await A.page.innerText("#moneyView #view")), "Money settings (drawn by the app) shows the imported data");
  // A card's limit and fee are saved in paise (since paise-7) and read back as the same rupees after a reload.
  const fC = await moneyFrame(A.page, "accounts");
  await fC.evaluate(() => upsert("accounts", { id: "cloudcard", name: "Cloud card", type: "card", opening: -1000, limit: 50000, fee: 499, stmtDay: 5, dueDay: 25 }));
  await A.page.waitForTimeout(3000);
  await A.page.reload(); await unlockWithPass(A.page, PASS1); await A.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
  const fC2 = await moneyFrame(A.page, "accounts");
  await fC2.evaluate(() => { S.cardId = "cloudcard"; go("card"); }); await A.page.waitForTimeout(800);
  const cardTxt = await A.page.innerText("#moneyView #view");
  check(/of ₹50,000/.test(cardTxt) && /₹499/.test(cardTxt) && await fC2.evaluate(() => S.data.accounts.find((a) => a.id === "cloudcard")?.limit === 50000), "a card's ₹50,000 limit and ₹499 fee come back the same after a reload (stored in paise)");
  f = fC2;   // the page was reloaded: the planner's frame is a new one
  // An investment added with the app's own form is saved to the cloud in paise and comes back the same after a reload.
  { await moneyFrame(A.page, "accounts"); await A.page.click('#moneyView #view .accseg [data-acct="invest"]'); await A.page.waitForTimeout(500);
    await A.page.click("#moneyView #view #addHold"); await A.page.waitForSelector("#mvLayer #modal #f_name");
    await A.page.fill("#mvLayer #f_name", "Cloud Flexi Cap"); await A.page.fill("#mvLayer #f_openInvested", "25,000.50"); await A.page.fill("#mvLayer #f_openUnits", "250"); await A.page.fill("#mvLayer #f_price", "110");
    await A.page.click("#mvLayer #modal #sv"); await A.page.waitForTimeout(3000);
    await A.page.reload(); await unlockWithPass(A.page, PASS1); await A.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
    f = await moneyFrame(A.page, "accounts");
    const h = await f.evaluate(() => S.data.holdings.find((x) => x.name === "Cloud Flexi Cap" && !x.deleted));
    check(h && h.openInvested === 25000.5 && h.openUnits === 250 && h.price === 110, `an investment added with the app's form comes back the same after a reload (₹${h?.openInvested} invested, ${h?.openUnits} units at ₹${h?.price})`); }

  // The Advisor drawn by the app asks Claude itself: the call must reach askClaude as the owner (signed in),
  // and whatever comes back (an answer, or why Claude couldn't be reached here) is shown, not a sign-in error.
  // Claude is off until turned on in Settings › Privacy (approved, 13 Dec 2026), the owner included
  await moneyFrame(A.page, "advisor");
  check(await A.page.$eval("#moneyView [data-advq]", (b) => b.disabled).catch(() => false) && /Claude is off/.test(await A.page.innerText("#moneyView #view")), "Advisor: Claude is off at first, and it says where to turn it on");
  await A.page.goto(`${BASE}/#/settings`); await A.page.waitForSelector("#aiSw", { timeout: 20000 });
  check(!(await A.page.$eval("#aiSw", (x) => x.checked)), "…Settings › Privacy › Ask Claude starts off");
  await A.page.click("#aiRow");
  await A.page.waitForFunction(() => /Before you turn on Claude/.test(document.querySelector("#mvLayer #modal")?.textContent ?? ""), null, { timeout: 10000 }).then(() => ok("…turning it on first says what's sent"), () => bad("…no notice when turning Claude on"));
  await A.page.click("#mvLayer #modal #cnNo"); await A.page.waitForTimeout(500);
  check(!(await A.page.$eval("#aiSw", (x) => x.checked)), "…Not now leaves it off");
  await A.page.click("#aiRow"); await A.page.waitForSelector("#mvLayer #modal #cnGo", { timeout: 10000 }); await A.page.click("#mvLayer #modal #cnGo");
  await A.page.waitForFunction(() => document.querySelector("#aiSw")?.checked === true, null, { timeout: 10000 }).then(() => ok("…Turn on turns it on"), () => bad("…Turn on didn't"));
  await A.page.waitForTimeout(1500);
  await moneyFrame(A.page, "advisor");
  const pillOn = await A.page.$eval("#moneyView [data-advq]", (b) => !b.disabled).catch(() => false);
  check(pillOn, "Advisor (drawn by the app): the questions are enabled for the signed-in owner once Claude is on");
  if (pillOn) {
    await A.page.click("#moneyView [data-advq]");
    let said = "";
    for (let i = 0; i < 120 && !said; i++) { await A.page.waitForTimeout(500); said = await A.page.evaluate(() => { const t = document.querySelector("#mvLayer .toast"); const a = document.querySelector("#moneyView .adva:not(#advLive)"); return t ? "toast: " + t.textContent : a ? "answer" : ""; }); }
    check(!!said && !/permission|sign in|allowed/i.test(said), `Advisor: the app's own call reaches askClaude (${said || "nothing came back"})`);
  }
});

await part("edit and reload", () => ({ A, f }), async () => {
  /* 4. An edit in the planner is saved: encrypted, in paise, and comes back after a reload */
  await f.evaluate(() => upsert("txns", { id: uid(), type: "expense", amount: 777.77, date: new Date().toISOString().slice(0, 10), accountId: S.data.accounts.find((a) => a.name === "Test Bank").id, note: "cloud test 42", updatedAt: Date.now() }));
  await A.page.waitForTimeout(3000);
  owner = await idToken("owner");
  const users = await api(`${FS}/users/${OWNER_UID}`, {}, owner);
  home = users.body?.fields?.home?.stringValue;
  check(!!home, "the account points to its home");
  const raw = await api(`${FS}/homes/${home}/txns?pageSize=100`);
  const docs = raw.body.documents ?? [];
  check(docs.length >= 6, `the transactions are in the cloud (${docs.length} records)`);
  allowed = new Set(["iv", "ct", "z", "at", "by", "del"]);
  const shapes = docs.every((d) => Object.keys(d.fields).every((k) => allowed.has(k)));
  // Look inside the stored bytes: none of the plain text may appear (timestamps are allowed to contain digits).
  const plainHits = docs.filter((d) => {
    const bytes = Buffer.from(d.fields.ct?.stringValue ?? "", "base64").toString("latin1");
    return ["cloud test", "Test Bank", "sample expense", "777.77", "77777"].some((t) => bytes.includes(t));
  }).length;
  check(shapes && plainHits === 0, `records in the cloud hold only ciphertext (fields ${shapes ? "ok" : "unexpected"}, plain text found in ${plainHits})`);
  // Scrambled names (approved, 13 Dec 2026): the cloud sees h~… names, never a record's own id
  { const names = docs.map((d) => d.name.split("/").pop());
    check(names.every((n) => /^h~[A-Za-z0-9_-]{22}$/.test(n)), `records in your home have scrambled names, not their ids (${names.slice(0, 2).join(", ")}…)`);
    // a record saved under its plain name (as an older version did) moves once: backup first, then the new name,
    // read back from the cloud, then the old name goes; the record stays the same, here and on another phone
    const f0 = await moneyFrame(A.page, "activity");
    const acc = await f0.evaluate(() => S.data.accounts.find((a) => a.name === "Test Bank").id);
    const old = { id: "oldname-2026-01-05", type: "expense", amount: 4242, date: "2026-01-05", ym: "2026-01", accountId: acc, note: "saved by an older version", updatedAt: Date.now() };
    await A.page.evaluate((r) => window.__avPutPlain("txns", r), old);
    check((await api(`${FS}/homes/${home}/txns/${old.id}`)).status === 200, "…a record saved by an older version has its plain name");
    await A.page.reload(); await unlockWithPass(A.page, PASS1); await A.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
    const left0 = await A.page.evaluate(() => window.__avToMove());
    check(left0 >= 1, `…the app sees it still to move (${left0})`);
    await A.page.evaluate(() => window.__avMove());
    const nm = await A.page.evaluate(() => window.__avName("txns", "oldname-2026-01-05"));
    const [plainGone, newThere, left1] = [(await api(`${FS}/homes/${home}/txns/${old.id}`)).status === 404, (await api(`${FS}/homes/${home}/txns/${nm}`)).status === 200, await A.page.evaluate(() => window.__avToMove())];
    check(plainGone && newThere && left1 === 0, `…moved: the plain name is gone, the scrambled one is there (left to move: ${left1})`);
    const kept = await A.page.evaluate(async () => { const r = indexedDB.open("akhila-vrutta-device"); const db = await new Promise((res) => { r.onsuccess = () => res(r.result); }); return new Promise((res) => { const q = db.transaction("k").objectStore("k").getAllKeys(); q.onsuccess = () => res(q.result.filter((k) => String(k).startsWith("premove:")).length); }); });
    check(kept === 1, "…after a backup kept on this phone (Settings › Backup offers it)");
    const f1 = await moneyFrame(A.page, "activity");
    check(await f1.evaluate(() => (S.data.txns || []).some((t) => t.id === "oldname-2026-01-05" && t.amount === 42.42)), "…and the record is unchanged in Money");
    await A.page.reload(); await unlockWithPass(A.page, PASS1); await A.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
    const f2 = await moneyFrame(A.page, "activity");
    check(await f2.evaluate(() => (S.data.txns || []).some((t) => t.id === "oldname-2026-01-05")) && (await A.page.evaluate(() => window.__avToMove())) === 0, "…and after a reload it's read from its new name, nothing left to move");
    await f2.evaluate(() => upsert("txns", { ...S.data.txns.find((t) => t.id === "oldname-2026-01-05"), deleted: true, updatedAt: Date.now() })); }
  await A.page.reload();
  await unlockWithPass(A.page, "not the passphrase");
  await A.page.waitForSelector("#lk_e:not([hidden])", { timeout: 20000 });
  check(/doesn't match/.test(await A.page.innerText("#lk_e")), "a wrong passphrase is refused");
  await A.page.fill("#lk_p", PASS1);
  await A.page.click("#lock .btn.pri");
  await A.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
  fA = await moneyFrame(A.page, "activity");
  const back = (await plannerTxns(fA)).find((t) => t.note === "cloud test 42");
  check(back?.amount === 777.77, `after reload the edit is back as ₹777.77 (got ${back?.amount})`);

  /* 4a. The passphrase lock is Argon2id; an older (PBKDF2) one is upgraded at the next passphrase unlock */
  const CRY = await import("../../app/core/crypto.ts");
  const fromFs = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, "stringValue" in v ? v.stringValue : "integerValue" in v ? Number(v.integerValue) : "mapValue" in v ? fromFs(v.mapValue.fields ?? {}) : null]));
  const toFs = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? { stringValue: v } : typeof v === "number" ? { integerValue: String(v) } : { mapValue: toFs(v) }])) });
  const keyUrl = `${FS}/homes/${home}/keys/${OWNER_UID}`;
  let wrap = fromFs((await api(keyUrl, {}, owner)).body.fields ?? {});
  check(wrap.kdf === "argon2id" && wrap.m === 131072 && wrap.t === 3 && wrap.p === 1 && !("iter" in wrap), `the passphrase lock in the cloud is Argon2id, 128 MB, 3 passes (${wrap.kdf} m=${wrap.m} t=${wrap.t})`);
  const dekRaw = await CRY.unwrapWithPass(PASS1, wrap);
  check(!!dekRaw, "…and opens with the passphrase");
  const old = await CRY.wrapWithPass(PASS1, dekRaw, "pbkdf2");
  const put = await api(keyUrl, { method: "PATCH", body: JSON.stringify(toFs(old)) }, owner);
  check(put.status === 200, `rules: an older PBKDF2 lock is still accepted (HTTP ${put.status})`);
  await denied0("rules: a lock with an unknown method is refused", api(keyUrl, { method: "PATCH", body: JSON.stringify(toFs({ ...old, kdf: "md5" })) }, owner));
  await A.page.reload();
  await unlockWithPass(A.page, PASS1);
  await A.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
  await A.page.waitForTimeout(3000);
  wrap = fromFs((await api(keyUrl, {}, owner)).body.fields ?? {});
  check(wrap.kdf === "argon2id" && !("iter" in wrap) && !!(await CRY.unwrapWithPass(PASS1, wrap)), `after a passphrase unlock, the older lock was upgraded to Argon2id (${wrap.kdf ?? "pbkdf2"})`);
});

await part("household", () => ({ A, home, allowed }), async () => {
  /* 4b. Household: a home and a to-do are saved encrypted, survive a Money re-import, and come back after a reload */
  await A.page.goto(`${BASE}/#/household`);
  await A.page.waitForSelector("#hhView #addHome", { timeout: 20000 });
  await A.page.click("#hhView #addHome");
  await A.page.fill("#mvLayer #f_hname", "Cloud home");
  await A.page.click("#mvLayer #sv");
  await A.page.evaluate(() => { location.hash = "#/household/lists"; });
  await A.page.waitForSelector("#hhView #hhNew", { timeout: 20000 });
  await A.page.fill("#hhView #hhNew", "Cloud to-do 9");
  await A.page.press("#hhView #hhNew", "Enter");
  await A.page.waitForTimeout(3000);
  const hhDocs = [...((await api(`${FS}/homes/${home}/hhItems?pageSize=50`)).body.documents ?? []), ...((await api(`${FS}/homes/${home}/hhHomes?pageSize=50`)).body.documents ?? [])];
  const hhPlain = hhDocs.filter((d) => ["Cloud to-do", "Cloud home"].some((t) => Buffer.from(d.fields.ct?.stringValue ?? "", "base64").toString("latin1").includes(t))).length;
  check(hhDocs.length >= 2 && hhPlain === 0 && hhDocs.every((d) => Object.keys(d.fields).every((k) => allowed.has(k))), `household records are in the cloud as ciphertext only (${hhDocs.length} records)`);
  /* Habits: a habit and today's tick are saved encrypted too (checked again after the re-import and reload) */
  await A.page.goto(`${BASE}/#/habits`);
  await A.page.waitForSelector("#hbView #hbStarters", { timeout: 20000 });
  await A.page.click("#hbView #hbStarters");
  await A.page.check("#mvLayer #hs0");
  await A.page.click("#mvLayer #sv");
  await A.page.click("#hbView .hbrow .hbtick");
  // a note on today, from the habit's page (24 Dec 2026): kept encrypted like the tick
  await A.page.click("#hbView [data-habit]");
  await A.page.waitForSelector("#hbView [data-more]", { timeout: 20000 });
  await A.page.click("#hbView [data-more]");
  await A.page.fill("#mvLayer #f_dnote", "Cloud habit note");
  await A.page.click("#mvLayer #sv");
  await A.page.waitForFunction(() => /Cloud habit note/.test(document.querySelector("#hbView .hbnotes")?.textContent ?? ""), null, { timeout: 20000 });
  // paused for a week from tomorrow (26 Dec 2026)
  await A.page.click("#hbView #hbPause"); await A.page.click('#mvLayer [data-long="7"]'); await A.page.click("#mvLayer #sv");
  await A.page.waitForFunction(() => /Pauses tomorrow/.test(document.querySelector("#hbView")?.textContent ?? ""), null, { timeout: 20000 }); check(true, "a habit can be paused, from tomorrow when today is done");
  await A.page.waitForTimeout(3000);
  const hbDocs = [...((await api(`${FS}/homes/${home}/habits?pageSize=50`)).body.documents ?? []), ...((await api(`${FS}/homes/${home}/habitLog?pageSize=50`)).body.documents ?? [])];
  const hbPlain = hbDocs.filter((d) => ["Walk 30 min", "Cloud habit note", "habitLog", "pauses"].some((t) => Buffer.from(d.fields.ct?.stringValue ?? "", "base64").toString("latin1").includes(t))).length;
  check(hbDocs.length >= 2 && hbPlain === 0 && hbDocs.every((d) => Object.keys(d.fields).every((k) => allowed.has(k))), `a habit, its tick and a note on the day are in the cloud as ciphertext only (${hbDocs.length} records)`);
  /* Vehicles and Documents: a car, a person and their Aadhaar are saved encrypted (checked again after the reload) */
  const tap = async (sel) => { try { await A.page.click(sel, { timeout: 15000 }); } catch (e) { await shot(A.page, "tap-failed"); throw new Error(`tap ${sel}: ${e.message.split("\n")[0]} | screen: ${(await A.page.innerText("body").catch(() => "")).replace(/\s+/g, " ").slice(0, 300)}`); } };
  await A.page.goto(`${BASE}/#/household/veh`);
  await A.page.waitForSelector("#hhView #addVeh", { timeout: 20000 });
  await tap("#hhView #addVeh");
  await A.page.fill("#mvLayer #f_vname", "Cloud car");
  await tap("#mvLayer #sv");
  await tap("#mvLayer #cx");
  await A.page.goto(`${BASE}/#/docs`);
  await A.page.waitForSelector('#dView [data-addowner="people"]', { timeout: 20000 });
  await tap('#dView [data-addowner="people"]');
  await A.page.fill("#mvLayer #f_oname", "Cloud person");
  await tap("#mvLayer #sv");
  await A.page.waitForSelector('#dView [data-add="aadhaar"]', { timeout: 20000 });
  await tap('#dView [data-add="aadhaar"]');
  await A.page.fill("#mvLayer #f_dnum", "1234 5678 9012");
  await tap("#mvLayer #sv");
  await A.page.waitForTimeout(3000);
  // the full number is kept (owner's decision, 27 Nov 2026), shown hidden until 👁, and only as ciphertext in the cloud
  { const v = await A.page.innerText("#dView"); check(/•••• •••• 9012/.test(v) && !/1234 5678 9012/.test(v), "the Aadhaar number shows hidden: •••• •••• 9012"); }
  // a heading of your own, and a paper with its date under it for that person (26 Dec 2026)
  await A.page.goto(`${BASE}/#/docs`); await A.page.waitForSelector('#dView [data-addowner="other"]', { timeout: 20000 });
  await tap('#dView [data-addowner="other"]'); await A.page.fill("#mvLayer #f_oname", "Cloud papers"); await tap("#mvLayer #sv");
  await A.page.waitForSelector("#dView [data-paper]", { timeout: 20000 }); await tap("#dView [data-paper]");
  await A.page.fill("#mvLayer #f_dtitle", "Cloud visit"); await A.page.fill("#mvLayer #f_ddate", "2026-10-27"); await A.page.locator("#mvLayer [data-who]", { hasText: "Cloud person" }).first().click(); await tap("#mvLayer #sv");
  await A.page.waitForTimeout(3000);
  { const v = await A.page.innerText("#dView"); check(/October 2026/i.test(v) && /Cloud visit/.test(v) && /Cloud person/.test(v), "a paper under your own heading shows by its month, with whose it is"); }
  const dcDocs = [];
  for (const c of ["hhVehicles", "docs", "docOwners"]) dcDocs.push(...((await api(`${FS}/homes/${home}/${c}?pageSize=50`)).body.documents ?? []));
  const dcPlain = dcDocs.filter((d) => ["Cloud car", "Cloud person", "Cloud papers", "Cloud visit", "2026-10-27", "aadhaar", "9012", "123456789012", "1234 5678"].some((t) => Buffer.from(d.fields.ct?.stringValue ?? "", "base64").toString("latin1").includes(t))).length;
  check(dcDocs.length >= 5 && dcPlain === 0 && dcDocs.every((d) => Object.keys(d.fields).every((k) => allowed.has(k))), `a vehicle, a person, their Aadhaar, a heading and its paper are in the cloud as ciphertext only (${dcDocs.length} records)`);
  /* Health: a reading and a medicine for the person added above, saved encrypted */
  await A.page.goto(`${BASE}/#/health`);
  await A.page.waitForSelector("#hlView #hlPlus", { timeout: 20000 });
  await tap("#hlView #hlPlus"); await tap("#hlView #hlRead");
  await A.page.fill("#mvLayer #f_rv", "70.5");
  await tap("#mvLayer #sv");
  await tap("#hlView #hlPlus"); await tap("#hlView #hlMed");
  await A.page.fill("#mvLayer #f_mname", "Cloud vitamin");
  await tap("#mvLayer #sv");
  await A.page.waitForTimeout(3000);
  const hlDocs = [];
  for (const c of ["hlReadings", "hlMeds"]) hlDocs.push(...((await api(`${FS}/homes/${home}/${c}?pageSize=50`)).body.documents ?? []));
  const hlPlain = hlDocs.filter((d) => ["Cloud vitamin", "70.5", "weight"].some((t) => Buffer.from(d.fields.ct?.stringValue ?? "", "base64").toString("latin1").includes(t))).length;
  check(hlDocs.length >= 2 && hlPlain === 0 && hlDocs.every((d) => Object.keys(d.fields).every((k) => allowed.has(k))), `a reading and a medicine are in the cloud as ciphertext only (${hlDocs.length} records)`);
  /* Records (11 Dec 2026): a name and a heading, saved under the real rules as ciphertext */
  await A.page.goto(`${BASE}/#/records`);
  await A.page.waitForSelector("#rcView #rcAddName", { timeout: 20000 });
  await tap("#rcView #rcAddName"); await A.page.fill("#mvLayer #f_nm", "Cloud name"); await tap("#mvLayer #sv");
  await A.page.waitForSelector("#rcView #rcAddHead", { timeout: 10000 });
  await tap("#rcView #rcAddHead"); await A.page.fill("#mvLayer #f_ht", "Cloud heading"); await tap("#mvLayer #sv");
  await A.page.waitForTimeout(3000);
  const rcDocs = [];
  for (const c of ["rcNames", "rcHeads"]) rcDocs.push(...((await api(`${FS}/homes/${home}/${c}?pageSize=50`)).body.documents ?? []));
  const rcPlain = rcDocs.filter((d) => ["Cloud name", "Cloud heading"].some((t) => Buffer.from(d.fields.ct?.stringValue ?? "", "base64").toString("latin1").includes(t))).length;
  check(rcDocs.length >= 2 && rcPlain === 0 && rcDocs.every((d) => Object.keys(d.fields).every((k) => allowed.has(k))), `Records: a name and a heading are in the cloud as ciphertext only (${rcDocs.length} records)`);
  // Records Due (17 Dec 2026): its own collection, allowed by the rules, saved as ciphertext
  await A.page.evaluate(() => window.__avPut("rcDue", { id: "clouddue1", head: "x", label: "Cloud due", how: "date", date: "2027-01-01" }));
  await A.page.waitForTimeout(3000);
  { const d = await api(`${FS}/homes/${home}/rcDue/${await A.page.evaluate(() => window.__avName("rcDue", "clouddue1"))}`);
    const plain = Buffer.from(d.body?.fields?.ct?.stringValue ?? "", "base64").toString("latin1").includes("Cloud due");
    check(d.status === 200 && !!d.body?.fields?.ct && !plain && Object.keys(d.body.fields).every((k) => allowed.has(k)), `Records: a Due item is saved under the rules as ciphertext only (HTTP ${d.status})`); }
  // Records: a time noted with an amount (22 Dec 2026): its own collection, allowed by the rules, saved as ciphertext
  await A.page.evaluate(() => window.__avPut("rcTakes", { id: "cloudtake1", item: "x", slot: "Cloud lunch", date: "2026-12-22", at: "12:55", amt: 8 }));
  await A.page.waitForTimeout(3000);
  { const d = await api(`${FS}/homes/${home}/rcTakes/${await A.page.evaluate(() => window.__avName("rcTakes", "cloudtake1"))}`);
    const plain = Buffer.from(d.body?.fields?.ct?.stringValue ?? "", "base64").toString("latin1").includes("Cloud lunch");
    check(d.status === 200 && !!d.body?.fields?.ct && !plain && Object.keys(d.body.fields).every((k) => allowed.has(k)), `Records: a time noted is saved under the rules as ciphertext only (HTTP ${d.status})`); }
  /* Calendar: a family day (birthday by date and by tithi), saved encrypted */
  await A.page.goto(`${BASE}/#/calendar`);
  await A.page.waitForSelector("#calAdd", { timeout: 20000 });
  await tap("#calAdd");
  await A.page.fill("#mvLayer #f_fname", "Cloud Amma");
  await A.page.fill("#mvLayer #f_fdate", "1958-08-14");
  await tap("#mvLayer #sv");
  await A.page.waitForTimeout(3000);
  const calDocs = (await api(`${FS}/homes/${home}/famDays?pageSize=50`)).body.documents ?? [];
  const calPlain = calDocs.filter((d) => ["Cloud Amma", "1958", "birthday"].some((t) => Buffer.from(d.fields.ct?.stringValue ?? "", "base64").toString("latin1").includes(t))).length;
  check(calDocs.length >= 1 && calPlain === 0 && calDocs.every((d) => Object.keys(d.fields).every((k) => allowed.has(k))), `a family day is in the cloud as ciphertext only (${calDocs.length} records)`);
  /* Backup: a full backup downloads (made from the key the cloud keeps), and the weekly switch is saved encrypted */
  await A.page.goto(`${BASE}/#/settings/bk`);
  await A.page.waitForSelector("#bkCard #bkDown", { timeout: 20000 });
  const [bk] = await Promise.all([A.page.waitForEvent("download", { timeout: 30000 }), A.page.click("#bkCard #bkDown")]);
  const bkText = (await readFile(await bk.path())).toString("utf8");
  check(JSON.parse(bkText).kind === "akhila-vrutta-backup" && !/Cloud to-do|Walk 30 min/.test(bkText), `a full backup downloads, nothing readable in it (${bk.suggestedFilename()})`);
  await A.page.click("#bkCard #bkWeekly");
  await A.page.waitForTimeout(3000);
  const bkDocs = (await api(`${FS}/homes/${home}/backupLog?pageSize=50`)).body.documents ?? [];
  check(bkDocs.length >= 2 && bkDocs.every((d) => Object.keys(d.fields).every((k) => allowed.has(k))), `the backup log and the weekly switch are in the cloud as ciphertext (${bkDocs.length} records)`);
  await A.page.click("#bkCard #bkWeekly");
  await A.page.waitForTimeout(2000);   // its save redraws Settings
  await A.page.goto(`${BASE}/#/settings/data`);
  await A.page.setInputFiles("#impFile", SAMPLE);
  await A.page.click("#impGo");
  await A.page.waitForFunction(() => /Imported|up to date/.test(document.querySelector("#toast")?.textContent ?? ""), null, { timeout: 30000 });
  await A.page.reload();
  await unlockWithPass(A.page, PASS1);
  await A.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
  await A.page.goto(`${BASE}/#/household`);
  await A.page.waitForSelector("#hhView .hchip", { timeout: 20000 });
  await A.page.evaluate(() => { location.hash = "#/household/lists"; });
  await A.page.waitForTimeout(500);
  const hhText = await A.page.innerText("#hhView");
  check(/Cloud home/.test(hhText) && /Cloud to-do 9/.test(hhText), "after a Money re-import and a reload, the home and the to-do are still there");
  // faster start-up (12 Dec 2026): it opened from the locked bundle on the device, then took what was newer
  const steps = await A.page.evaluate(() => (JSON.parse(localStorage.getItem("av.startup") ?? "[]")[0]?.steps ?? []).map((x) => x[0]));
  check(steps.includes("data-bundle"), `…opened from the locked bundle on this device (${steps.join(", ")})`);
  const bundle = await A.page.evaluate(() => new Promise((res) => { const q = indexedDB.open("akhila-vrutta-snap"); q.onsuccess = () => { const t = q.result.transaction("s").objectStore("s").getAll(); t.onsuccess = () => res(JSON.stringify(t.result).slice(0, 200000)); t.onerror = () => res(""); }; q.onerror = () => res(""); }));
  check(!!bundle && !/Cloud home|Cloud to-do|Walk 30 min/.test(bundle), "…and the bundle is locked: nothing readable in it");
  await A.page.goto(`${BASE}/#/habits`);
  await A.page.waitForSelector("#hbView .hbrow", { timeout: 20000 });
  check(/Walk 30 min/.test(await A.page.innerText("#hbView")) && (await A.page.$$("#hbView .hbtick.on")).length === 1 && /Cloud habit note/.test(await A.page.innerText("#hbView")), "…and so are the habit, today's tick and the day's note");
  await A.page.goto(`${BASE}/#/docs`);
  await A.page.waitForSelector("#dView .row", { timeout: 20000 });
  const dv = await A.page.innerText("#dView");
  check(/Cloud car/.test(dv) && /Cloud person/.test(dv) && /Aadhaar/.test(dv), "…and so are the car, the person and the Aadhaar record");
  await A.page.goto(`${BASE}/#/health`);
  await A.page.waitForSelector("#hlView .hltile", { timeout: 20000 });
  check(/70\.5/.test(await A.page.innerText("#hlView")) && /Cloud vitamin/.test(await A.page.innerText("#hlView")), "…and so are the reading and the medicine");
  await moneyFrame(A.page, "activity");
});

   // back to Transactions for the next steps
await part("second device", () => ({ A, fA }), async () => {
  /* 5. Second device: "welcome back", same data, and changes flow between devices */
  B = await device("device 2");
  await signInAndSetup(B.page, { create: false, pass: PASS1 });
  const fB = await moneyFrame(B.page, "activity");
  check((await plannerTxns(fB)).length === (await plannerTxns(fA)).length, "second device sees the same transactions as the first");
  await fB.evaluate(() => upsert("txns", { id: uid(), type: "expense", amount: 12.5, date: new Date().toISOString().slice(0, 10), accountId: S.data.accounts[0].id, note: "from device 2", updatedAt: Date.now() }));
  let seen = false;
  for (let i = 0; i < 20 && !seen; i++) { await A.page.waitForTimeout(500); seen = (await plannerTxns(fA)).some((t) => t.note === "from device 2"); }
  check(seen, "a change on device 2 reaches device 1 without reloading");
  let drawn = false;
  for (let i = 0; i < 20 && !drawn; i++) { drawn = (await A.page.innerText("#moneyView #view").catch(() => "")).includes("from device 2"); if (!drawn) await A.page.waitForTimeout(500); }
  check(drawn, "…and shows on device 1's Transactions page (drawn by the app from the cloud data)");
  // The app's own add form (not the planner's): saved encrypted, reaches the other device.
  await A.page.click(".fab");
  await A.page.waitForSelector("#mvLayer #modal .sheet #f_amount", { timeout: 10000 });
  await A.page.fill("#mvLayer #f_amount", "321.5");
  await A.page.evaluate(() => { const s = document.querySelector("#mvLayer #f_categoryId"); s.value = [...s.options].find((o) => o.value).value; });
  await A.page.fill("#mvLayer #f_note", "added with the new form");
  await A.page.click("#mvLayer #sv");
  let formSeen = false;
  for (let i = 0; i < 30 && !formSeen; i++) { await B.page.waitForTimeout(500); formSeen = (await plannerTxns(fB)).some((t) => t.note === "added with the new form" && t.amount === 321.5); }
  check(formSeen, "an entry added with the app's own form reaches device 2 (₹321.50)");
  await shot(B.page, "device2");
});

await part("passphrase change", () => ({ A, B }), async () => {
  /* 6. Change the passphrase on device 1; device 2 must use the new one */
  await A.page.goto(`${BASE}/#/settings/sec`);
  await A.page.click("#secPass");
  await A.page.fill("#op", PASS1); await A.page.fill("#np", PASS2); await A.page.fill("#np2", PASS2);
  await A.page.click("#passF .btn.pri");
  await A.page.waitForFunction(() => /Passphrase changed/.test(document.querySelector("#toast")?.textContent ?? ""), null, { timeout: 20000 });
  check(true, "passphrase changed");
  await B.page.reload();
  await unlockWithPass(B.page, PASS1);
  await B.page.waitForSelector("#lk_e:not([hidden])", { timeout: 20000 });
  await B.page.fill("#lk_p", PASS2); await B.page.click("#lock .btn.pri");
  await B.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
  ok("device 2: old passphrase refused, new one works");
});

await part("secret key", () => ({ A, home, B, owner }), async () => {
  /* 6b. The Secret Key: turned on on device 1 (Emergency Kit downloaded), the key in the cloud needs it; device 2
     is asked for it once, then remembers it */
  await A.page.goto(`${BASE}/#/settings/sk`);
  await A.page.waitForSelector("#skCard #skOn", { timeout: 20000 });
  await A.page.click("#skCard #skOn");
  SK = (await A.page.innerText("#skCard #skKey")).trim();
  const [kit] = await Promise.all([A.page.waitForEvent("download", { timeout: 20000 }), A.page.click("#skCard #skDl")]);
  const kitText = (await readFile(await kit.path())).toString("latin1");
  check(/^A1-[0-9A-Z]{6}-[0-9A-Z]{6}-[0-9A-Z]{6}-[0-9A-Z]{6}-[0-9A-Z]{4}$/.test(SK) && kitText.startsWith("%PDF") && kitText.includes(SK), `a Secret Key is made, and its Emergency Kit downloads as a PDF with the key in it (${kit.suggestedFilename()})`);
  await A.page.fill("#skCard #skLast", SK.slice(-4));
  await A.page.fill("#skCard #skPass", PASS2);
  await A.page.click("#skF .btn.pri");
  await A.page.waitForFunction(() => /Secret Key is on/.test(document.querySelector("#toast")?.textContent ?? ""), null, { timeout: 30000 });
  const keyDoc = (await api(`${FS}/homes/${home}/keys/${OWNER_UID}`, {}, owner)).body.fields ?? {};
  check(keyDoc.sk?.integerValue === "1" && keyDoc.kdf?.stringValue === "argon2id", "the key in the cloud now needs the Secret Key too");
  await B.page.reload();
  await unlockWithPass(B.page, PASS2);
  await B.page.waitForSelector("#lk_skw:not([hidden])", { timeout: 30000 });
  check(/Secret Key/.test(await B.page.innerText("#lk_e")), "device 2: the passphrase alone isn't enough any more; it asks for the Secret Key");
  await B.page.fill("#lk_sk", "A1-AAAAAA-AAAAAA-AAAAAA-AAAAAA-AAAA");
  await B.page.click("#lock .btn.pri");
  await B.page.waitForTimeout(1500);
  check(/isn't right|doesn't match/.test(await B.page.innerText("#lk_e")), "…a wrong Secret Key is refused");
  await B.page.fill("#lk_sk", SK.toLowerCase().replace(/-/g, " "));
  await B.page.click("#lock .btn.pri");
  await B.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
  await B.page.reload();
  await unlockWithPass(B.page, PASS2);
  await B.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
  ok("…the right one (typed in any case, with spaces) unlocks it, and next time the passphrase is enough there");
});

await part("unlocking when the cloud doesn't answer", () => ({ SK }), async () => {
  /* 5b. A new device whose first unlock gets no answer from the database (2 Dec 2026: a fresh phone install sat on
     "Unlocking…" for minutes): it says what it's waiting for, gives up with a message keeping what was typed, and
     Unlock again works once the cloud answers */
  const D = await device("device 3");
  await D.page.goto(BASE);
  await D.page.click("#lk_g");
  await D.page.waitForSelector("#lk_p");
  const held = [], hold = (r) => { held.push(r); };
  await D.ctx.route(/127\.0\.0\.1:8080/, hold);   // every request to the database waits, unanswered
  await D.page.fill("#lk_p", PASS2);
  await D.page.click("#lock .btn.pri");
  await D.page.waitForSelector("#lk_s:not([hidden])", { timeout: 25000 });
  check(/Still working: (fetching your key|asking the cloud again)/.test(await D.page.innerText("#lk_s")), "a slow unlock says what it's waiting for");
  await D.page.waitForFunction(() => /Couldn't read your key from the cloud/.test(document.querySelector("#lk_e")?.textContent ?? ""), null, { timeout: 60000 });
  check(!(await D.page.isDisabled("#lock .btn.pri")) && (await D.page.inputValue("#lk_p")) === PASS2, "…then gives up with a message, Unlock ready again and the passphrase kept");
  await D.ctx.unroute(/127\.0\.0\.1:8080/, hold);
  for (const r of held) await r.continue().catch(() => {});
  await D.page.click("#lock .btn.pri");
  await D.page.waitForSelector("#lk_skw:not([hidden])", { timeout: 30000 });
  await D.page.fill("#lk_sk", SK);
  await D.page.click("#lock .btn.pri");
  await D.page.click('#lock [data-m="pass"]', { timeout: 30000 });
  await D.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
  ok("…and once the cloud answers, Unlock again opens it");
  await D.ctx.close();
});

await part("fingerprint", () => ({ SK }), async () => {
  /* 7. Fingerprint unlock (virtual authenticator with PRF) */
  C = await device("device 3", { bio: true });
  try {
    await signInAndSetup(C.page, { create: false, pass: PASS2, mode: "bio", sk: SK });
    await C.page.reload();
    await C.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
    ok("fingerprint: set up, and the app unlocks with it after a reload");
  } catch (e) {
    const t = await lockText(C.page).catch(() => "");
    if (/PRF/.test(t)) console.log("- fingerprint: skipped, this browser's test authenticator has no PRF");
    else bad(`fingerprint unlock: ${e.message.split("\n")[0]} | screen: ${t.replace(/\s+/g, " ").slice(0, 160)}`);
    await shot(C.page, "bio");
  }
});

await part("web and family purchases", () => ({  }), async () => {
  /* 8a. Web & family (2 Dec 2026): on the website, an account without Web sees only the Web access screen. A
     purchase is checked by the functions (made-up "test-" tokens in the emulator), counts for its own account only,
     and opens the website. */
  const V = await device("visitor", { user: "visitor" });
  await V.page.goto(BASE);
  await V.page.click("#lk_g");
  await V.page.waitForSelector("#lk_wa", { timeout: 30000 });
  const gate = await lockText(V.page);
  check(/Web access/.test(gate) && /isn't part of it yet/.test(gate) && /Settings › Web & family/.test(gate) && !(await V.page.$("#lk_p")), "the website, without Web: only the Web access screen (how to get it), no passphrase");
  await shot(V.page, "web-gate");
  const vis = await idToken("visitor"), intr0 = await idToken("intruder");
  const g0 = await fnCall("webAccess", vis, {});
  check(g0.body?.result?.web === false, `functions: no Web for an account that hasn't bought it (${JSON.stringify(g0.body?.result)})`);
  const p0 = await fnCall("verifyPurchase", vis, { product: "web", token: "test-other-v0" });
  check(p0.body?.error?.status === "FAILED_PRECONDITION", "functions: a purchase made for another account doesn't count");
  const p1 = await fnCall("verifyPurchase", vis, { product: "web", token: "test-web-v1" });
  check(p1.body?.result?.web === true && p1.body?.result?.family === false, `functions: buying Web gives the web (${JSON.stringify(p1.body?.result ?? p1.body)})`);
  const p2 = await fnCall("verifyPurchase", intr0, { product: "web", token: "test-web-v1" });
  check(p2.body?.error?.status === "PERMISSION_DENIED", "functions: the same purchase can't be used by another account");
  const p3 = await fnCall("verifyPurchase", intr0, { product: "family_upgrade", token: "test-up-x0" });
  check(p3.body?.error?.status === "FAILED_PRECONDITION", "functions: Add Family is only for accounts with Web");
  check((await api(`${FS}/entitlements/visitor-uid`, {}, vis)).status === 200 && (await api(`${FS}/entitlements/visitor-uid`, {}, intr0)).status === 403, "rules: an account reads only its own purchases");
  await denied0("rules: an account can't give itself Web + Family", api(`${FS}/entitlements/intruder-uid`, { method: "PATCH", body: JSON.stringify({ fields: { web: { booleanValue: true }, family: { booleanValue: true } } }) }, intr0));
  await V.page.click("#lk_wa");
  await V.page.waitForSelector("#lk_p", { timeout: 30000 }).then(() => ok("…after buying, Check again opens the website (Create a passphrase)"), () => bad("after buying, Check again didn't open the website"));
  await V.ctx.close();
  const px = await fnCall("verifyPurchase", intr0, { product: "web", token: "test-web-x1" });
  check(px.body?.result?.web === true, "the other test account buys Web too");
});

await part("intruder and rules", () => ({ home, owner }), async () => {
  /* 8. Open to everyone: another Google account sets up its own home, and still can't touch the owner's */
  X = await device("intruder", { user: "intruder", forceSk: true });
  await X.page.goto(BASE);
  check(/Only you can read it/.test(await lockText(X.page)) && /Terms/.test(await lockText(X.page)), "a new account sees the welcome: what the app is, privacy, Terms and Privacy policy");
  await signInAndSetup(X.page, { create: true, pass: "lantern ochre walrus fifteen quilt", newSk: true });
  await X.page.waitForSelector(".s-home", { timeout: 30000 });
  ok("another Google account sets up its own home and opens Home");
  // Help: a new account's pages explain themselves (the note on top), until hidden
  check(/Home\s+gathers what needs you/.test(await X.page.innerText(".avtip").catch(() => "")), "a new account sees the note on top of Home");
  await shot(X.page, "second-account");
  // a new user's Money: set up with the main account and the starting categories (no planner import)
  await X.page.goto(`${BASE}/#/money`);
  await X.page.waitForSelector("#frStart", { timeout: 30000 });
  check(!(await X.page.$("text=Import from KP Money Planner")), "a new user isn't offered the KP Money Planner import");
  await X.page.click("#frStart");
  await X.page.fill("#frName", "Test Savings"); await X.page.fill("#frBal", "45,000.50");
  await X.page.click("#frDone");
  await X.page.waitForSelector("#moneyView", { timeout: 30000 });
  check(/45,000\.50|45,001/.test(await X.page.innerText("body")), "…Money opens on the new account's balance (₹45,000.50)");
  await X.page.waitForSelector("#getStarted", { timeout: 15000 }).catch(() => {});
  check(/Get started · 1 of 5 done/.test(await X.page.innerText("#getStarted").catch(() => "")) && /Overview\s+is your money at a glance/.test(await X.page.innerText("#moneyView .avtip").catch(() => "")), "…with the Get started list (1 of 5 done) and the page's note");
  await X.page.click("#moneyView .avtip [data-tiphide]"); await X.page.waitForTimeout(3000);
  await X.page.reload(); await unlockWithPass(X.page, "lantern ochre walrus fifteen quilt"); await X.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
  await X.page.waitForSelector("#getStarted", { timeout: 30000 });
  check(!(await X.page.$("#moneyView .avtip")), "…a hidden note stays hidden after a reload (saved to the cloud, encrypted)");
  intr = await idToken("intruder");

  xUser = await api(`${FS}/users/intruder-uid`, {}, intr), xHome = xUser.body?.fields?.home?.stringValue;
  { const h = await api(`${FS}/homes/${xHome}/settings/${await X.page.evaluate(() => window.__avName("settings", "help"))}`, {}, intr); check(h.status === 200 && !!h.body?.fields?.ct && !h.body?.fields?.tips, "…its Help settings are saved encrypted, like every record"); }
  check(xUser.status === 200 && !!xHome && xHome !== home, `…its own home, not the owner's (${xHome})`);
  check((await api(`${FS}/homes/${xHome}`, {}, intr)).status === 200 && (await api(`${FS}/homes/${xHome}`, {}, owner)).status === 403, "…which it can read, and the owner can't");
  check((await api(`${FS}/homes/${xHome}/keys/intruder-uid`)).body?.fields?.sk?.integerValue === "1", "…and its key needs the Secret Key from the start");
  check(typeof intr === "string" && intr.length > 20 && typeof owner === "string" && owner.length > 20, "test sign-in tokens obtained");
  denied = async (label, p) => { const r = await p; check(r.status === 403, `rules: ${label} (HTTP ${r.status}${r.status === 403 ? "" : " " + JSON.stringify(r.body).slice(0, 160)})`); };
  await denied("another account can't read the home", api(`${FS}/homes/${home}`, {}, intr));
  await denied("another account can't list records", api(`${FS}/homes/${home}/txns?pageSize=5`, {}, intr));
  await denied("another account can't read the wrapped key", api(`${FS}/homes/${home}/keys/${OWNER_UID}`, {}, intr));
  await denied("another account can't read the owner's account record", api(`${FS}/users/${OWNER_UID}`, {}, intr));
  await denied("even the owner can't save an unencrypted record",
    api(`${FS}/homes/${home}/txns?documentId=plain1`, { method: "POST", body: JSON.stringify({ fields: { amount: { integerValue: "500" } } }) }, owner));
  await denied("records can't go into unknown collections",
    api(`${FS}/homes/${home}/secrets?documentId=x`, { method: "POST", body: JSON.stringify({ fields: { iv: { stringValue: "AAAAAAAAAAAAAAAA" }, ct: { stringValue: "abc" }, by: { stringValue: OWNER_UID } } }) }, owner));
  check((await api(`${FS}/prices/mf`, {}, intr)).status !== 403, "another account can read the public price lists");
  await denied("another account can't write a price watch list", api(`${FS}/priceWatch/intruder-uid`, { method: "PATCH", body: JSON.stringify({ fields: { us: { arrayValue: { values: [{ stringValue: "AAPL" }] } } } }) }, intr));
  const pw = await api(`${FS}/priceWatch/${OWNER_UID}`, { method: "PATCH", body: JSON.stringify({ fields: { us: { arrayValue: { values: [{ stringValue: "AAPL" }] } }, at: { stringValue: "now" } } }) }, owner);
  check(pw.status === 200, `rules: the owner can save their US ticker list (HTTP ${pw.status})`);
  fnAs = async (name, token, data) => {
    const r = await fetch(`${FN}/${name}`, { signal: AbortSignal.timeout(60000), method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ data }) });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  const a1 = await fnAs("askClaude", intr, { messages: [{ role: "user", content: "hi" }] });
  check(a1.status === 403 || a1.body?.error?.status === "PERMISSION_DENIED", `functions: another account can't ask Claude (HTTP ${a1.status} ${a1.body?.error?.status ?? ""})`);
  const a2 = await fnAs("refreshPricesNow", intr, {});
  check(a2.status === 403 || a2.body?.error?.status === "PERMISSION_DENIED", `functions: another account can't refresh prices (HTTP ${a2.status} ${a2.body?.error?.status ?? ""})`);
  // the owner's Kite key: locked with the phone's own word, unreadable by any app, and only the owner's
  { const lock = Buffer.alloc(32, 7).toString("base64"), sv = { what: "save", key: "apikey123456", secret: "topsecret12345", lock };
    const k1 = await fnAs("kiteKey", intr, sv); check(k1.status === 403 || k1.body?.error?.status === "PERMISSION_DENIED", "functions: another account can't save a Kite key");
    check((await fnAs("kiteKey", owner, sv)).body?.result?.ok === true, "functions: the owner's Kite key is saved"); await denied("not even the owner's app can read it back", api(`${FS}/kiteKey/${OWNER_UID}`, {}, owner)); await denied("…nor anyone else", api(`${FS}/kiteKey/${OWNER_UID}`, {}, intr));
    const k2 = await fnAs("kiteKey", owner, { what: "today", token: "request1234", lock: Buffer.alloc(32, 8).toString("base64") }); check(k2.body?.error?.message === "nokey", `functions: without the phone's lock the key doesn't open (${k2.body?.error?.message})`);
    await fnAs("kiteKey", owner, { what: "forget" }); check((await fnAs("kiteKey", owner, { what: "today", token: "request1234", lock })).body?.error?.message === "nokey", "functions: removed, it's gone"); }
  // Claude is on for the owner only (a public release: off unless switched on by hand in aiAccess/{uid})
  const s1 = await fnAs("aiStatus", owner, {}), s2 = await fnAs("aiStatus", intr, {});
  check(s1.body?.result?.on === true && s2.body?.result?.on === false, `functions: Claude is on for the owner and off for another account (${JSON.stringify(s1.body?.result)} / ${JSON.stringify(s2.body?.result)})`);
  await denied("an account can't switch Claude on for itself", api(`${FS}/aiAccess/intruder-uid`, { method: "PATCH", body: JSON.stringify({ fields: { on: { booleanValue: true } } }) }, intr));
  // Admin (owner only): counts, and switching Claude on for someone
  const st = await fnAs("adminStats", owner, {});
  check(st.body?.result?.accounts >= 2, `admin: the owner sees how many accounts there are (${JSON.stringify(st.body?.result)})`);
  for (const f of ["adminStats", "adminAiList", "adminAiSet"]) { const r = await fnAs(f, intr, { uid: "intruder-uid", on: true }); check(r.status === 403 || r.body?.error?.status === "PERMISSION_DENIED", `admin: another account can't use ${f}`); }
  await fnAs("adminAiSet", owner, { uid: "intruder-uid", name: "Test", on: true });
  const on2 = await fnAs("aiStatus", intr, {}), lst = await fnAs("adminAiList", owner, {});
  check(on2.body?.result?.on === true && lst.body?.result?.people?.some((p) => p.uid === "intruder-uid" && p.name === "Test" && p.on), "admin: the owner switches Claude on for another account, and it's on for them");
  await fnAs("adminAiSet", owner, { uid: "intruder-uid", remove: true });
  check((await fnAs("aiStatus", intr, {})).body?.result?.on === false, "…and off again");
});

  /* Family space: the owner starts one and invites by email; the other account accepts in Settings › Requests; a transaction tagged
     Home is shared (sealed with the family key), and the rules hold */
await part("family", () => ({ A, home, allowed, owner, intr, X, denied, xHome }), async () => {
  await A.page.goto(`${BASE}/#/family`);
  await A.page.waitForSelector("#fmNew", { timeout: 20000 });
  await A.page.click("#fmNew");
  await A.page.waitForSelector("#fmInvite:not([disabled])", { timeout: 45000 }).catch(async (e) => { throw new Error(`no Invite button after starting a family space | toast: ${await A.page.innerText("#toast").catch(() => "")} | page: ${(await A.page.innerText("main").catch(() => "")).replace(/\s+/g, " ").slice(0, 300)} | ${e.message.split("\n")[0]}`); });
  await A.page.click("#fmInvite");
  await A.page.fill("#mvLayer #f_fmEmail", "intruder@test.local");
  await A.page.click("#mvLayer #fmGo");
  await A.page.waitForFunction(() => /Ira Varma/.test(document.querySelector("#mvLayer #fmWho")?.textContent ?? ""), null, { timeout: 30000 }).catch(() => {});
  await A.page.click("#mvLayer #fmGo");
  await A.page.waitForFunction(() => !document.querySelector("#mvLayer #fmGo"), null, { timeout: 30000 }).then(() => ok("the owner starts a family space and invites by email"), () => bad("family: the email invitation didn't send"));
  const homesOf = async (uid) => ((await api(`${FS}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "homes" }], where: { fieldFilter: { field: { fieldPath: `members.\`${uid}\`` }, op: "EQUAL", value: { stringValue: "owner" } } } } }) })).body ?? []).map((x) => x.document?.name?.split("/").pop()).filter(Boolean);
  famHome = (await homesOf(OWNER_UID)).find((h) => h !== home);
  check(!!famHome, `…a second home, the family space (${famHome})`);
  check((await api(`${FS}/homes/${famHome}`, {}, intr)).status === 403, "rules: before joining, the other account can't read the family space");
  check((await api(`${FS}/invites?pageSize=5`, {}, intr)).status === 403, "rules: invites can't be listed");
  await X.page.goto(`${BASE}/#/settings/req`);
  await X.page.waitForSelector("#reqCard [data-famok]", { timeout: 40000 }).then(() => ok("…the other account sees the invitation in Settings › Requests"), () => bad("family: no invitation in Requests"));
  await X.page.click("#reqCard [data-famok]");
  await X.page.waitForSelector("#fmLeave", { timeout: 60000 }).catch(() => {});
  const fh = await api(`${FS}/homes/${famHome}`);
  check(fh.body?.fields?.members?.mapValue?.fields?.["intruder-uid"]?.stringValue === "member", "the other account accepts and joins, as a member");
  check(((await api(`${FS}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "invites" }] } }) })).body ?? []).filter((x) => x.document).length === 0, "…and the invite is used up");
  // Web & family: invites need Web + Family, and a family space has 5 people at most (the rules)
  await denied("an account with Web only can't invite anyone", inviteDoc("inv-x0", xHome, "intruder-uid", intr));
  // storage (review 3 Dec 2026): one home per account (more only with Web + Family), and records stay small
  const commit = (writes, token) => api(`${FS}:commit`, { method: "POST", body: JSON.stringify({ writes }) }, token);
  const docName = (path) => `projects/${PROJECT}/databases/(default)/documents/${path}`;
  const newHome = (id) => commit([{ update: { name: docName(`homes/${id}`), fields: { members: { mapValue: { fields: { "intruder-uid": { stringValue: "owner" } } } }, schema: { integerValue: "1" } } }, updateTransforms: [{ fieldPath: "created", setToServerValue: "REQUEST_TIME" }], currentDocument: { exists: false } }], intr);
  const sizedRec = (id, n) => commit([{ update: { name: docName(`homes/${xHome}/txns/${id}`), fields: { iv: { stringValue: "AAAAAAAAAAAAAAAA" }, ct: { stringValue: "A".repeat(n) }, by: { stringValue: "intruder-uid" } } }, updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }] }], intr);
  await denied("an account can't make a second home without Web + Family", newHome("xSecondHome01"));
  check((await sizedRec("sizeOk", 150000)).status === 200, "rules: a record of 150,000 characters saves");
  await denied("a record of 250,000 characters doesn't", sizedRec("sizeBig", 250000));
  await commit([{ update: { name: docName(`homes/${xHome}/txns/sizeOk`), fields: { iv: { stringValue: "AAAAAAAAAAAAAAAA" }, ct: { stringValue: "abc" }, by: { stringValue: "intruder-uid" }, del: { booleanValue: true } } }, updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }] }], intr);
  await api(`${FS}/homes/${xHome}/txns/sizeOk`, { method: "DELETE" }, intr);
  const mt = {};
  for (const i of [1, 2, 3, 4]) mt[i] = await idToken(`m${i}`);
  check((await fnCall("webAccess", mt[1], {})).body?.result?.web === false, "functions: no Web before joining a family");
  for (const i of [1, 2, 3]) check((await inviteDoc(`inv-m${i}`, famHome, OWNER_UID, owner)).status === 200, `rules: the owner (Web + Family) invites person ${i + 2}`);
  check((await joinAs("m1-uid", famHome, "inv-m1", mt[1])).status === 200 && (await joinAs("m2-uid", famHome, "inv-m2", mt[2])).status === 200, "…two more join (4 people)");
  check((await inviteDoc("inv-m4", famHome, OWNER_UID, owner)).status === 200, "…an invite while there's a place left");
  check((await joinAs("m3-uid", famHome, "inv-m3", mt[3])).status === 200, "…the fifth joins");
  const ga = await fnCall("webAccess", mt[1], {});
  check(ga.body?.result?.web === true && ga.body?.result?.via === "family", `functions: a member of a Web + Family space gets the web free (${JSON.stringify(ga.body?.result)})`);
  await denied("no invites once there are 5 people", inviteDoc("inv-m5", famHome, OWNER_UID, owner));
  await denied("nobody joins a family of 5, even with an invite", joinAs("m4-uid", famHome, "inv-m4", mt[4]));
  await denied("the owner can't add someone without an invite", api(`${FS}/homes/${famHome}?updateMask.fieldPaths=${encodeURIComponent("members.`m4-uid`")}`, { method: "PATCH", body: JSON.stringify({ fields: { members: { mapValue: { fields: { "m4-uid": { stringValue: "member" } } } } } }) }, owner));
  for (const i of [1, 2, 3]) await leaveAs(`m${i}-uid`, famHome, mt[i]);
  check(Object.keys((await api(`${FS}/homes/${famHome}`)).body?.fields?.members?.mapValue?.fields ?? {}).length === 2, "…and they leave again (2 people)");
  await api(`${FS}/invites/inv-m4`, { method: "DELETE" }, owner);
  const pu = await fnCall("verifyPurchase", intr, { product: "family_upgrade", token: "test-up-x1" });
  check(pu.body?.result?.family === true, `functions: Web plus Add Family gives Web + Family (${JSON.stringify(pu.body?.result)})`);
  check((await inviteDoc("inv-x1", xHome, "intruder-uid", intr)).status === 200, "rules: …and then it can invite");
  await api(`${FS}/invites/inv-x1`, { method: "DELETE" }, intr);
  // free Web & family from Settings › Admin (3 Dec 2026): only the app's owner can give it, and can take it back
  check((await fnCall("adminGiftSet", intr, { uid: "m4-uid", plan: "web_family" })).body?.error?.status === "PERMISSION_DENIED", "functions: only the app's owner can give Web & family free");
  const gg = await fnCall("adminGiftSet", owner, { uid: "m4-uid", name: "Colleague", plan: "web_family" });
  const ga4 = await fnCall("webAccess", mt[4], {});
  check(gg.body?.result?.ok === true && ga4.body?.result?.web === true && ga4.body?.result?.family === true && ga4.body?.result?.via === "gift", `functions: a gift of Web + Family gives the web and a family (${JSON.stringify(ga4.body?.result ?? gg.body)})`);
  const gl = await fnCall("adminGiftList", owner, {});
  check(gl.body?.result?.people?.some((x) => x.uid === "m4-uid" && x.name === "Colleague" && x.plan === "web_family"), "…listed in Admin with the name only the owner sees");
  await fnCall("adminGiftSet", owner, { uid: "m4-uid", remove: true });
  check((await fnCall("webAccess", mt[4], {})).body?.result?.web === false, "…and taking it back ends it");
  // error reports (review 3 Dec 2026): what broke reaches the owner, with numbers and addresses blanked
  await fnCall("logError", intr, { msg: "x is undefined for kp@example.com at 123456", where: "app.js:1:2", plat: "android", ver: "abc1234", page: "money/home" });
  await fnCall("logError", intr, { msg: "x is undefined for kp@example.com at 123456", where: "app.js:1:2", plat: "android", ver: "abc1234", page: "money/home" });
  check((await fnCall("adminErrors", intr, {})).body?.error?.status === "PERMISSION_DENIED", "functions: only the owner sees error reports");
  const er = (await fnCall("adminErrors", owner, {})).body?.result?.errors?.find((x) => x.where === "app.js:1:2");
  check(er && er.n === 2 && er.people === 1 && !/@example|123456/.test(er.msg) && er.ver === "abc1234", `functions: an error is counted once per kind, with no address or long number (${JSON.stringify(er)})`);
  // Mark as fixed (31 Dec 2026): it stays marked while the same version sends it, and opens again when a newer one does
  const erOf = (r) => r.body?.result?.errors?.find((x) => x.where === "app.js:1:2"), again = (ver) => fnCall("logError", intr, { msg: "x is undefined for kp@example.com at 123456", where: "app.js:1:2", plat: "android", ver, page: "money/home" });
  check((await fnCall("adminErrors", intr, { fixed: er?.id })).body?.error?.status === "PERMISSION_DENIED", "functions: only the owner marks an error as fixed");
  const erA = erOf(await fnCall("adminErrors", owner, { fixed: er?.id })); await again("abc1234"); const erB = erOf(await fnCall("adminErrors", owner, {})); await again("def5678"); const erC = erOf(await fnCall("adminErrors", owner, {}));
  check(erA?.fixed > 0 && erB?.fixed > 0 && erB.n === 3 && !erC?.fixed && erC?.back === true, `functions: marked as fixed, it opens again only when a newer version sends it (${JSON.stringify([erA?.fixed > 0, erB?.fixed > 0, erC?.fixed, erC?.back])})`);
  check((await api(`${FS}/errors/anything`, {}, intr)).status === 403, "rules: nobody reads error reports directly");
  const ast = (await fnCall("adminStats", owner, {})).body?.result;
  check(ast && "trash" in ast, `functions: Admin shows the nightly trash emptying (${JSON.stringify(ast?.trash)})`);
  await denied("a member can't make itself the owner", api(`${FS}/homes/${famHome}?updateMask.fieldPaths=${encodeURIComponent("members.`intruder-uid`")}`, { method: "PATCH", body: JSON.stringify({ fields: { members: { mapValue: { fields: { "intruder-uid": { stringValue: "owner" } } } } } }) }, intr));
  await A.page.goto(`${BASE}/#/money/activity`);
  await A.page.waitForFunction(() => typeof S === "object" && !!S.data, null, { timeout: 30000 });
  await A.page.evaluate(() => upsert("txns", { id: "famtx1", type: "expense", amount: 99, date: new Date().toISOString().slice(0, 10), accountId: S.data.accounts[0].id, note: "shared vegetables", tags: ["Home"], updatedAt: Date.now() }));
  let famTx = [];
  for (let i = 0; i < 30 && !famTx.length; i++) { await A.page.waitForTimeout(500); famTx = (await api(`${FS}/homes/${famHome}/txns?pageSize=20`)).body.documents ?? []; }
  const famPlain = famTx.filter((d) => ["shared vegetables", "Home", "9900"].some((t) => Buffer.from(d.fields.ct?.stringValue ?? "", "base64").toString("latin1").includes(t))).length;
  check(famTx.length >= 1 && famPlain === 0 && famTx.every((d) => Object.keys(d.fields).every((k) => allowed.has(k))), `a transaction tagged Home goes to the family space, as ciphertext only (${famTx.length})`);
  const priv = await api(`${FS}/homes/${home}/txns/${await A.page.evaluate(() => window.__avName("txns", "famtx1"))}`);
  check(priv.status === 404 || priv.body?.fields?.del?.booleanValue === true, "…and not into the owner's own home");
  let shared = "";
  for (let i = 0; i < 30 && !/₹99/.test(shared); i++) { await X.page.goto(`${BASE}/#/family`); await X.page.waitForTimeout(1000); shared = await X.page.innerText("main").catch(() => ""); }
  check(/₹99/.test(shared), "…and the member sees it (₹99 shared spending this month)");
  // the carried balance waits for the family space (1 Dec 2026): a month with an expense of yours, and one the member
  // shares while your app is closed; the carry-over (the month-end balance) made when you open it again must count
  // both (made before the family space opened, it counted only yours). Your app is closed first: with it open, the
  // shared one arriving would make the carry-over there and then.
  const cym = await A.page.evaluate(() => { const now = ymOf(today()); for (let k = 10; k > 2; k--) { const y = addM(now, -k); if (!live("txns").some((t) => t.ym === y)) return y; } return ""; });
  const aMain = await A.page.evaluate(() => mainId());
  await A.page.evaluate((ym) => rawPut("txns", { id: "owncarry1", type: "expense", amount: 10, date: `${ym}-11`, accountId: mainId(), note: "mine, long ago" }), cym);
  const ownName = await A.page.evaluate(() => window.__avName("txns", "owncarry1"));
  for (let i = 0; i < 30; i++) { await A.page.waitForTimeout(500); if ((await api(`${FS}/homes/${home}/txns/${ownName}`)).status === 200) break; }
  await A.page.waitForTimeout(1500);
  await A.page.goto("about:blank");
  const famN = ((await api(`${FS}/homes/${famHome}/txns?pageSize=50`)).body.documents ?? []).length;
  await X.page.goto(`${BASE}/#/money/activity`);
  await X.page.waitForFunction(() => typeof S === "object" && !!S.data && typeof rawPut === "function", null, { timeout: 30000 });
  await X.page.evaluate(([ym, acc]) => rawPut("txns", { id: "famcarry1", type: "expense", amount: 99, date: `${ym}-10`, accountId: acc, note: "shared, long ago", tags: ["Home"] }), [cym, aMain]);
  for (let i = 0; i < 30; i++) { await X.page.waitForTimeout(500); if (((await api(`${FS}/homes/${famHome}/txns?pageSize=50`)).body.documents ?? []).length > famN) break; }
  await A.page.goto(`${BASE}/#/money/activity`); await unlockWithPass(A.page, PASS2); await A.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
  await A.page.waitForFunction(() => typeof S === "object" && !!S.data, null, { timeout: 30000 });
  let carried = null;
  for (let i = 0; i < 40 && carried === null; i++) { await A.page.waitForTimeout(500); carried = await A.page.evaluate((ym) => { const t = byId("txns", `carry-out-${mainId()}-${ym}`); return t ? t.carry : null; }, cym); }
  const want = await A.page.evaluate((ym) => monthEnd(ym), cym);
  check(carried !== null && Math.abs(carried - want) < 0.01, `the carry-over for ${cym}, made on a fresh open, is the balance with the shared expense in (${carried}, expected ${want})`);
  // family days shared by the switch: the owner's family day moves to the family space and the member sees it
  await A.page.goto(`${BASE}/#/family`);
  await A.page.waitForSelector("#fmDays", { timeout: 20000 });
  await A.page.check("#fmDays");
  let famD = [];
  for (let i = 0; i < 30 && !famD.length; i++) { await A.page.waitForTimeout(500); famD = (await api(`${FS}/homes/${famHome}/famDays?pageSize=20`)).body.documents ?? []; }
  const famDPlain = famD.filter((d) => ["Cloud Amma", "1958"].some((t) => Buffer.from(d.fields.ct?.stringValue ?? "", "base64").toString("latin1").includes(t))).length;
  check(famD.length >= 1 && famDPlain === 0, `family days, once shared, are in the family space as ciphertext only (${famD.length})`);
  let cal = "";
  for (let i = 0; i < 20 && !/Cloud Amma/.test(cal); i++) { await X.page.goto(`${BASE}/#/calendar`); await X.page.waitForTimeout(1000); await X.page.click('[data-ctab="days"]').catch(() => {}); await X.page.waitForTimeout(300); cal = await X.page.innerText("main").catch(() => ""); }
  check(/Cloud Amma/.test(cal), "…and the member sees the owner's family day in their Calendar");
  // one item shared: the owner shares a person (with their Aadhaar); the member sees it and adds a file to it,
  // which goes into the family space in pieces sealed with the family key (no Drive needed)
  await A.page.goto(`${BASE}/#/docs`);
  await A.page.click('#dView .row[data-owner^="docOwners/"]');
  await A.page.waitForSelector("#dShare", { timeout: 20000 });
  await A.page.check("#dShare");
  let famO = [];
  for (let i = 0; i < 30 && !famO.length; i++) { await A.page.waitForTimeout(500); famO = (await api(`${FS}/homes/${famHome}/docOwners?pageSize=20`)).body.documents ?? []; }
  const famDocs = (await api(`${FS}/homes/${famHome}/docs?pageSize=20`)).body.documents ?? [];
  const oPlain = [...famO, ...famDocs].filter((d) => ["Cloud person", "aadhaar", "9012"].some((t) => Buffer.from(d.fields.ct?.stringValue ?? "", "base64").toString("latin1").includes(t))).length;
  check(famO.length >= 1 && famDocs.length >= 1 && oPlain === 0, `sharing a person moves them and their papers to the family space, as ciphertext only (${famO.length} + ${famDocs.length})`);
  let xdocs = "";
  for (let i = 0; i < 20 && !/Cloud person/.test(xdocs); i++) { await X.page.goto(`${BASE}/#/docs`); await X.page.waitForTimeout(1000); xdocs = await X.page.innerText("main").catch(() => ""); }
  check(/Cloud person/.test(xdocs), "…the member sees the shared person in Documents");
  await X.page.click('#dView .row[data-owner^="docOwners/"]');
  await X.page.waitForSelector('#dView [data-add="pan"]', { timeout: 20000 });
  await X.page.click('#dView [data-add="pan"]');
  await X.page.setInputFiles("#mvLayer #dPick", { name: "pan.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
  await X.page.waitForSelector("#mvLayer [data-file]", { timeout: 30000 }).catch(async (e) => { throw new Error(`no file tile | toast: ${await X.page.innerText("#toast").catch(() => "")} | files: ${(await X.page.innerText("#mvLayer #dFiles").catch(() => "")).replace(/\s+/g, " ")} | pieces: ${((await api(`${FS}/homes/${famHome}/famBlobs?pageSize=5`)).body.documents ?? []).length} | console: ${consoleLines.filter((l) => /intruder/.test(l)).slice(-4).join(" / ").slice(0, 400)} | ${e.message.split("\n")[0]}`); });
  await X.page.click("#mvLayer #sv");
  let fFiles = [], famLink = null;
  for (let i = 0; i < 30 && !(fFiles.length && famLink); i++) { await X.page.waitForTimeout(500); fFiles = (await api(`${FS}/homes/${famHome}/files?pageSize=20`)).body.documents ?? []; famLink = linkLog.find((l) => l.op === "put" && l.who === "intruder"); }
  const blobs = (await api(`${FS}/homes/${famHome}/famBlobs?pageSize=20`)).body.documents ?? [];
  check(fFiles.length >= 1 && !!famLink && blobs.length === 0 && ![...links.values()].some((f) => f.b.includes("PNG")), `…and adds a file to it: kept only in their Drive, linked for the family, encrypted, nothing in Firebase (${fFiles.length} record, ${blobs.length} pieces)${fFiles.length && famLink ? "" : ` | links: ${linkLog.map((l) => `${l.op}:${l.who}`).join(",")} | console: ${consoleLines.filter((l) => /^intruder/.test(l) && /family|link|drive|error|warn/i.test(l)).slice(-8).join(" / ").slice(0, 900)}`}`);
  // the owner's app fetches it by its link into their own Drive; once both have a copy, the link is switched off
  let notes = [], linkOff = false;
  for (let i = 0; i < 60 && (notes.length < 2 || !linkOff); i++) {
    await A.page.waitForTimeout(1000);
    notes = ((await api(`${FS}/homes/${famHome}/famCopies?pageSize=20`)).body.documents ?? []).filter((d) => !d.fields.del);
    linkOff = linkLog.some((l) => l.op === "del" && l.id === famLink?.id);
  }
  check(notes.length >= 2 && linkOff && linkLog.some((l) => l.op === "get" && l.id === famLink?.id && l.who === "device 1") && (await relayPieces()) === 0, `…the other member's app fetches it by the link into their own Drive, then the link is switched off; Firebase never held it (${notes.length} copies)`);
  /* the shared entries are in the first page's amounts (28 Dec 2026), with a cloud that answers 6 seconds late: the family
     space's saved copy joins before the first page */
  await A.ctx.addInitScript(() => { try { window.AV_SLOW = Number(localStorage.getItem("t.slow")) || 0; } catch { /* about:blank */ } });
  await A.page.goto(`${BASE}/#/money/activity`); await A.page.waitForFunction(() => typeof S === "object" && S.data?.txns.some((t) => t.id === "famtx1"), null, { timeout: 40000 }).catch(() => {});
  await A.page.waitForTimeout(6000);   // its saved copy is written
  await A.page.evaluate(() => localStorage.setItem("t.slow", "6000")); await A.page.goto("about:blank");
  await A.page.goto(`${BASE}/#/money/activity`); await unlockWithPass(A.page, PASS2);
  const f1 = await A.page.waitForFunction(() => document.querySelector("#lock") || typeof S !== "object" || !S.data ? null : { fam: S.data.txns.some((t) => t.id === "famtx1"), line: document.querySelector("#syncLine")?.innerText ?? "" }, null, { timeout: 30000, polling: 20 }).then((h) => h.jsonValue());
  check(f1.fam, `a shared entry is on the first page, before the cloud answers (the line: "${f1.line}")`);
  await A.page.evaluate(() => localStorage.removeItem("t.slow")); await A.page.waitForTimeout(8000);
  await X.page.goto(`${BASE}/#/family`); await X.page.waitForSelector("#fmLeave", { timeout: 20000 });
  await X.page.click("#fmLeave"); await X.page.click("#mvLayer #cy");
  let left = false;
  for (let i = 0; i < 20 && !left; i++) { await X.page.waitForTimeout(500); left = !(await api(`${FS}/homes/${famHome}`)).body?.fields?.members?.mapValue?.fields?.["intruder-uid"]; }
  check(left && (await api(`${FS}/homes/${famHome}`, {}, intr)).status === 403, "a member can leave, and then can't read the family space");
  // The family owner, alone again, leaves: the empty space is removed (no leftovers)
  await A.page.goto(`${BASE}/#/family`);
  await A.page.waitForSelector("#fmLeave", { timeout: 20000 });
  await A.page.click("#fmLeave"); await A.page.click("#mvLayer #cy");
  let gone = false;
  for (let i = 0; i < 30 && !gone; i++) { await A.page.waitForTimeout(1000); gone = (await api(`${FS}/homes/${famHome}`)).status === 404; }
  check(gone, "the owner, alone in the family space, leaves and the space is deleted");
});

  /* Shared loans (by email, 10 Dec 2026): + Share asks someone who uses the app by their sign-up email; they get a
     request under Accounts › Loans and accept it; then they see the loan, view only; the cloud holds only sealed
     boxes (the request's, the loan's); Stop takes it back at once */
await part("shared loans", () => ({ A, X }), async () => {
  { const oT = await idToken("owner"), iT = await idToken("intruder");
    // Settings › Privacy › Let people find me by email (approved, 13 Dec 2026): off until switched on
    const n0 = await fnCall("whoIs", iT, { email: "owner@test.local" });
    check(n0.status === 200 && !n0.body?.result, `find by email: someone who hasn't switched on “Let people find me” isn't found (${JSON.stringify(n0.body?.result ?? null)})`);
    const findSw = async (on) => {
      await A.page.goto(`${BASE}/#/settings`);
      await A.page.waitForSelector("#findSw:not([disabled])", { timeout: 20000 });
      if ((await A.page.$eval("#findSw", (x) => x.checked)) !== on) { await A.page.click("#findRow"); await A.page.waitForFunction((v) => { const x = document.querySelector("#findSw"); return x && !x.disabled && x.checked === v; }, on, { timeout: 20000 }); }
      await A.page.waitForTimeout(1000);
    };
    check(!(await (async () => { await A.page.goto(`${BASE}/#/settings`); await A.page.waitForSelector("#findSw:not([disabled])", { timeout: 20000 }); return A.page.$eval("#findSw", (x) => x.checked); })()), "…the switch starts off");
    await findSw(true);
    const n1 = await fnCall("whoIs", iT, { email: "owner@test.local" });
    check(n1.status === 200 && n1.body?.result?.uid === OWNER_UID, `…switched on in Settings › Privacy, they're found (${JSON.stringify(n1.body?.result ?? null)})`);
    const pk = await api(`${FS}/pubkeys/${OWNER_UID}`);
    check(pk.body?.fields?.find?.booleanValue === true && !!pk.body?.fields?.pub, "…the choice sits with their public key, which stays");
    await findSw(false);
    const n2 = await fnCall("whoIs", iT, { email: "owner@test.local" });
    check(n2.status === 200 && !n2.body?.result, "…and switched off again, they aren't");
    const w1 = await fnCall("whoIs", oT, { email: "intruder@test.local" });
    check(w1.status === 200 && w1.body?.result?.uid === "intruder-uid" && w1.body?.result?.name === "Ira Varma", `the app's owner finds anyone who uses the app (Admin › Accounts lists them anyway), with their sign-up name (${JSON.stringify(w1.body?.result)})`);
    const w2 = await fnCall("whoIs", oT, { email: "visitor@test.local" });
    check(w2.status === 200 && !w2.body?.result, "…someone who never opened the app isn't (no key yet)");
    const w3 = await fnCall("whoIs", oT, { email: "nobody@test.local" });
    check(w3.status === 200 && !w3.body?.result, "…nor an email nobody signed up with");
    check(!JSON.stringify(w1.body).includes("@"), "…and no email comes back"); }
  { // Admin › Drive copies (11 Dec 2026): each area's attached files against the Drive folder
    await A.page.evaluate(() => { location.hash = "#/settings/admin/drive"; });
    await A.page.waitForFunction(() => /Documents, Household[\s\S]*Records/.test(document.querySelector("#drvList")?.innerText ?? ""), null, { timeout: 30000 }).then(async () => ok(`Admin › Drive copies: ${(await A.page.innerText("#drvList")).replace(/\s+/g, " ").slice(0, 160)}`), async () => bad(`Admin › Drive copies: ${(await A.page.innerText("#drvList").catch(() => "")).slice(0, 160)}`));
    // Drive links (12 Dec 2026): Test Drive link uploads, links, reads it back the way the other phones do, removes it
    await A.page.click("#lkTest");
    await A.page.waitForFunction(() => /Read it by the link[\s\S]*Works/.test(document.querySelector("#lkList")?.innerText ?? ""), null, { timeout: 30000 }).then(() => ok("Admin › Drive copies › Test Drive link: the link reads back"), async () => bad(`Test Drive link: ${(await A.page.innerText("#lkList").catch(() => "")).replace(/\s+/g, " ").slice(0, 200)}`));
    const t = [...linkLog].reverse().find((l) => l.op === "put" && l.who === "device 1");
    check(!!t && !links.has(t.id), "…and the test file's link is gone afterwards");
    // Firebase usage (12 Dec 2026): owner only; on the test servers it says Cloud Monitoring isn't there
    check((await fnCall("adminUsage", await idToken("intruder"), {})).status !== 200, "Admin › Firebase usage: only you can read it");
    await A.page.evaluate(() => { location.hash = "#/settings/admin/use"; });
    await A.page.waitForFunction(() => /test servers[\s\S]*Waiting in Firebase[\s\S]*Claude/i.test(document.querySelector("#useBox")?.innerText ?? ""), null, { timeout: 30000 }).then(() => ok("…it opens, and says usage comes from Cloud Monitoring (not on the test servers)"), async () => bad(`Firebase usage: ${(await A.page.innerText("#useBox").catch(() => "")).replace(/\s+/g, " ").slice(0, 200)}`)); }
  { // Admin › Accounts (11 Dec 2026): everyone with their sign-up name and email; never the owner's email; owner only
    const r = await fnCall("adminUsers", await idToken("owner"), {}), ppl = r.body?.result?.people ?? [];
    const me = ppl.find((p) => p.you), ira = ppl.find((p) => p.uid === "intruder-uid");
    check(r.status === 200 && me && me.email === null && !JSON.stringify(r.body).includes("owner@test.local") && ira?.email === "intruder@test.local" && ira?.name === "Ira Varma" && typeof ira?.plan === "string", `Admin › Accounts lists everyone by name and email, never yours (${ppl.length} accounts)`);
    check((await fnCall("adminUsers", await idToken("intruder"), {})).status !== 200, "…and only you can list them");
    check(me?.web === true && !me?.android, `…and knows you opened it on the website, not the app (${JSON.stringify({ web: me?.web, android: me?.android })})`);
    await A.page.evaluate(() => { location.hash = "#/settings/admin/acct"; });
    await A.page.waitForFunction(() => document.querySelectorAll("#auList .aurow").length >= 2, null, { timeout: 30000 }).then(() => ok("…the Accounts page shows them"), () => bad("Admin › Accounts: nothing listed"));
    const txt = await A.page.innerText("#auList");
    check(/Android app/.test(txt) && /Website only/.test(txt) && /Website/.test(await A.page.innerText('#auList [data-au]:first-of-type')), "…with how many use the Android app or only the website, and a tag on each");
    check(/^Y\s*You/.test((await A.page.innerText("#auList [data-au]:first-of-type")).trim()) && /You/.test(txt) && !txt.includes("owner@test.local") && txt.includes("intruder@test.local"), "…You first (no email), the others with theirs");
    await A.page.click('#auList [data-au="intruder-uid"]');
    await A.page.waitForSelector("#mvLayer #auAi", { timeout: 10000 }).then(() => ok("…tapping someone offers Claude and a free plan"), () => bad("Admin › Accounts: tapping didn't open their sheet"));
    await A.page.click("#mvLayer #auDone"); }
  await moneyFrame(A.page, "accounts");
  await A.page.click('#moneyView [data-acct="loans"]'); await A.page.waitForTimeout(600);
  await A.page.click("#moneyView [data-loan]");
  await A.page.waitForSelector("#moneyView [data-lnshare]", { timeout: 20000 }).then(() => ok("shared loans: a loan's page has Shared with and + Share"), () => bad("shared loans: no + Share on the loan's page"));
  await A.page.click("#moneyView [data-lnshare]");
  await A.page.fill("#mvLayer #f_lnEmail", "intruder@test.local");
  await A.page.click("#mvLayer #lnGo");
  await A.page.waitForFunction(() => /Ira Varma/.test(document.querySelector("#mvLayer #lnWho")?.textContent ?? ""), null, { timeout: 30000 }).then(() => ok("…Share finds them by email and shows their sign-up name"), () => bad("shared loans: Find didn't show who it is"));
  await A.page.click("#mvLayer #lnGo");
  await A.page.waitForFunction(() => /Waiting for them to accept/.test(document.querySelector("#moneyView .lnlist")?.textContent ?? ""), null, { timeout: 30000 }).then(() => ok("…Send request: Shared with says Ira Varma: Waiting for them to accept"), () => bad("shared loans: the owner's list doesn't say waiting"));
  const lnShares = (await api(`${FS}/loanShares?pageSize=50`)).body?.documents ?? [];
  const lnDocA = lnShares.find((d) => d.fields?.invited?.stringValue === "intruder-uid"), lnSid = lnDocA?.name.split("/").pop() ?? "";
  check(!!lnDocA && !JSON.stringify(lnDocA).includes("Sample loan"), "…the cloud holds only a sealed box: no loan name");
  let lnReq = null;   // the app shows it waiting at once; the cloud has it a moment later
  for (let i = 0; i < 30 && !lnReq; i++) { lnReq = ((await api(`${FS}/requests?pageSize=50`)).body?.documents ?? []).find((d) => d.fields?.kind?.stringValue === "loan" && d.fields?.to?.stringValue === "intruder-uid"); if (!lnReq) await A.page.waitForTimeout(500); }
  check(!!lnReq && !JSON.stringify(lnReq).includes("Sample loan") && !!lnReq.fields?.box?.mapValue?.fields?.ct, "…the request is a sealed box too (the loan's name and key only the two of them can open)");
  { const vT = await idToken("visitor"), xT = await idToken("intruder"), rid = lnReq?.name.split("/").pop();
    check((await api(`${FS}/requests/${rid}`, {}, vT)).status !== 200, "…nobody else can read the request");
    check((await api(`${FS}/loanShares/${lnSid}`, {}, vT)).status !== 200, "…or the shared loan");
    const r1 = await fnCall("reqNudge", await idToken("owner"), { id: rid });
    check(r1.status === 200 && typeof r1.body?.result?.sent === "number", "…the person asked gets a notification (reqNudge)");
    check((await fnCall("reqNudge", xT, { id: rid })).status !== 200, "…only the sender can send that notification"); }
  await moneyFrame(X.page, "accounts"); await X.page.click('#moneyView [data-acct="loans"]');
  await X.page.waitForSelector("#moneyView [data-lnaccept]", { timeout: 40000 }).then(() => ok("…the other account sees the request under Accounts › Loans"), async () => bad(`shared loans: no request on the other side: ${(await X.page.locator("#moneyView").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300)}`));
  check(/wants to share a loan/.test(await X.page.innerText("#moneyView")) && /Sample loan/.test(await X.page.innerText("#moneyView")), "…saying who and which loan");
  await X.page.click("#moneyView [data-lnaccept]");
  await X.page.click("#mvLayer #lnAccept");
  await X.page.waitForSelector(".lnview .lnhero", { timeout: 30000 }).then(() => ok("…Accept shows it, view only"), () => bad("shared loans: accepting didn't show the loan"));
  check(/view only/.test(await X.page.innerText(".lnview")) && !(await X.page.$(".lnview input, .lnview [data-la]")), "…with nothing to change");
  { const v = await X.page.innerText(".lnview");   // what's owed, given, the plan, misses and payments (11 and 19 Dec 2026)
    // a bank loan and its rate show only for a loan taken on the borrower's behalf, in the lender's name (21 Dec 2026)
    check(/payments/i.test(v) && /owes you|still owed/i.test(v) && !/Bank part|Next planned/i.test(v) && (!/% a year|Interest/.test(v) || /loan in your name/.test(v)), `…what's owed and the payments; a bank loan and its rate only when it's in their name (${v.replace(/\s+/g, " ").slice(0, 200)})`); }
  const heroFig = /₹[\d,.]+/.exec(await X.page.innerText(".lnview .lnhero .v"))?.[0] ?? "none";
  await moneyFrame(X.page, "accounts"); await X.page.click('#moneyView [data-acct="loans"]'); await X.page.waitForTimeout(800);
  { const row = await X.page.innerText("#moneyView [data-lnopen]").catch(() => ""); check((/₹[\d,.]+/.exec(row)?.[0] ?? "") === heroFig, `…the list shows the same amount as the loan's page (24 Dec 2026): ${heroFig} (${row.replace(/\s+/g, " ")})`); }
  check(/Shared with you/i.test(await X.page.innerText("#moneyView")) && /Sample loan/.test(await X.page.innerText("#moneyView")) && !(await X.page.$("#moneyView [data-lnaccept]")), "…it's under Accounts › Loans › Shared with you, and the request is gone");
  check(((await api(`${FS}/requests?pageSize=50`)).body?.documents ?? []).every((d) => d.fields?.kind?.stringValue !== "loan"), "…and gone from the cloud");
  const xTok = await idToken("intruder");
  const box = { mapValue: { fields: { iv: { stringValue: "AAAAAAAAAAAAAAAA" }, ct: { stringValue: "x" } } } };
  check((await api(`${FS}/loanShares/${lnSid}?updateMask.fieldPaths=box`, { method: "PATCH", body: JSON.stringify({ fields: { box } }) }, xTok)).status !== 200, "…the person it's shared with can't change it in the cloud");
  check((await api(`${FS}/loanShares/${lnSid}?updateMask.fieldPaths=${encodeURIComponent("viewers.`visitor-uid`")}`, { method: "PATCH", body: JSON.stringify({ fields: { viewers: { mapValue: { fields: { "visitor-uid": { booleanValue: true } } } } } }) }, await idToken("visitor"))).status !== 200, "…and nobody else can add themselves");
  await A.page.waitForFunction(() => /Can view/.test(document.querySelector("#moneyView .lnlist")?.textContent ?? ""), null, { timeout: 20000 }).then(() => ok("…your side now says Ira Varma: Can view"), () => bad("shared loans: the owner's list didn't change to Can view"));
  await A.page.click("#moneyView [data-lnstop]"); await A.page.click("#mvLayer #cy");
  let lnGone = false;
  for (let i = 0; i < 20 && !lnGone; i++) { await A.page.waitForTimeout(500); lnGone = (await api(`${FS}/loanShares/${lnSid}`)).status === 404; }
  check(lnGone, "…Stop removes it from the cloud at once");
  await X.page.goto(`${BASE}/#/lnview/${lnSid}`);
  await X.page.waitForFunction(() => /stopped sharing/.test(document.querySelector(".lnview")?.textContent ?? ""), null, { timeout: 20000 }).then(() => ok("…and the other side says it was stopped"), () => bad("shared loans: the other side didn't see it stop"));
  await X.page.click("#lnLeave"); await X.page.click("#mvLayer #cy");
  await X.page.waitForFunction(() => location.hash.startsWith("#/money"), null, { timeout: 10000 }).catch(() => {});
});

  /* The private space (4 Dec 2026; chats each with their own lock, 9 Dec 2026; by email, 10 Dec 2026): only the
     owner starts it, from Settings › Admin, and starts chats by asking someone by their sign-up email; they accept in
     Settings › Your account › Requests, choosing their own secret word and PIN; it opens with that word in Search and
     the PIN, every time, and a photo is kept of every PIN typed; photos travel sealed per chat */
await part("private space", () => ({ A, X, famHome }), async () => {
  pinIn = async (pg, digits) => { for (const d of digits) await pg.click(`.pvkeys [data-k="${d}"]`); await pg.waitForTimeout(300); };
  await A.page.goto(`${BASE}/#/settings/admin/pv`);
  await A.page.waitForSelector("#pvStart", { timeout: 30000 });
  await A.page.fill("#pvNewWord", "mango rain");
  await A.page.click("#pvStart");
  await A.page.waitForSelector(".pvkeys", { timeout: 30000 });
  check(!(await A.page.$('.pvkeys [data-k="bio"]')), "the PIN pad has no fingerprint key (the PIN, every time)");
  await pinIn(A.page, "123456"); await pinIn(A.page, "123456");
  await A.page.waitForSelector("#pvNewChat", { state: "attached", timeout: 30000 }).then(() => ok("the owner starts the private space, chooses a PIN and sees the list of chats"), async () => { bad("the private space didn't open after choosing a PIN"); console.error(`  at ${await A.page.evaluate(() => location.hash)}: ${(await A.page.locator("#main").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300)}`); console.error("  console:\n    " + consoleLines.filter((l) => l.startsWith("device 1")).slice(-15).join("\n    ")); console.error("  page errors: " + pageErrors.join(" | ") + " · hidden: " + await A.page.evaluate(() => document.hidden)); });
  // told once about the photo at every PIN, before any is taken
  await A.page.waitForSelector("#mvLayer #pvShotKeep", { timeout: 10000 }).then(() => ok("…and is told once about the photo at every PIN (Keep on / Turn off)"), () => bad("no notice about the photo at every PIN"));
  await A.page.click("#mvLayer #pvShotKeep");
  // a chat with someone, asked by email: its own space, and a request
  await A.page.click("#pvNewChat");
  check(!(await A.page.$("#mvLayer #pvChatName")), "…New chat asks only for their email (no name to type)");
  await A.page.fill("#mvLayer #pvEmail", "intruder@test.local");
  await A.page.click("#mvLayer #pvGo");
  await A.page.waitForFunction(() => /Ira Varma/.test(document.querySelector("#mvLayer #pvWho")?.textContent ?? "") && /called Ira Varma/.test(document.querySelector("#mvLayer #pvWho")?.textContent ?? ""), null, { timeout: 30000 }).then(() => ok("…finds them by email; the chat takes their sign-up name"), () => bad("private: Find by email didn't show who it is"));
  await A.page.click("#mvLayer #pvGo");
  await A.page.waitForSelector("#pvName", { timeout: 40000 });
  await A.page.click("#pvName"); await A.page.fill("#mvLayer #pvNewName", "Ravi"); await A.page.click("#mvLayer #pvNameGo"); await A.page.waitForTimeout(500);
  let chatReq = null;
  for (let i = 0; i < 30 && !chatReq; i++) { await A.page.waitForTimeout(500); chatReq = ((await api(`${FS}/requests?pageSize=50`)).body?.documents ?? []).find((d) => d.fields?.kind?.stringValue === "chat" && d.fields?.to?.stringValue === "intruder-uid"); }
  check(!!chatReq && !JSON.stringify(chatReq).includes("Ravi"), "…sends a chat request: a sealed box (no chat name, no key)");
  check((await api(`${FS}/requests?pageSize=50`, { method: "POST", body: JSON.stringify({ fields: { from: { stringValue: "intruder-uid" }, to: { stringValue: OWNER_UID }, kind: { stringValue: "chat" }, ref: { stringValue: "x" }, epk: { stringValue: "{}" }, at: { timestampValue: new Date().toISOString() }, box: { mapValue: { fields: { iv: { stringValue: "AAAAAAAAAAAAAAAA" }, ct: { stringValue: "x" } } } } } }) }, await idToken("intruder"))).status !== 200, "rules: only the owner starts a private chat");
  png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGM4EaABRwzEcQASUhQBFGG4BQAAAABJRU5ErkJggg==", "base64");
  const dumpA = async (why) => { console.error(`  ${why} · owner at ${await A.page.evaluate(() => location.hash)}: ${(await A.page.locator("#main").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 400)}`); console.error("  console:\n    " + consoleLines.filter((l) => l.startsWith("device 1")).slice(-20).join("\n    ")); };
  await A.page.waitForSelector('.pvwrap[data-view="chat"]', { timeout: 20000 }).catch(() => dumpA("the new chat didn't open"));
  await A.page.click('[data-tab="photos"]');
  await A.page.waitForSelector('.pvwrap[data-view="photos"] #pvFile', { state: "attached", timeout: 20000 }).catch(() => dumpA("the chat's photos didn't open"));
  await A.page.setInputFiles("#pvFile", { name: "beach.png", mimeType: "image/png", buffer: png });
  await A.page.waitForSelector(".pvtile", { timeout: 30000 }).then(() => ok("…the owner adds a photo to that chat"), () => bad("the photo didn't appear in the chat's photos"));
  // the other account: the owner's word means nothing to it; it accepts the request in Settings › Requests
  await X.page.goto(`${BASE}/#/search`);
  await X.page.waitForSelector("#srIn");
  await X.page.fill("#srIn", "mango rain"); await X.page.waitForTimeout(1500);
  check(/#\/search/.test(X.page.url()), "the secret word does nothing for someone who isn't in it");
  await X.page.goto(`${BASE}/#/settings`);
  await X.page.waitForSelector('a.setrow[href="#/settings/req"]', { timeout: 40000 }).then(() => ok("…Settings shows them a Requests row"), () => bad("private: no Requests row in the other account's Settings"));
  await X.page.click('a.setrow[href="#/settings/req"]');
  await X.page.waitForSelector("#reqCard [data-reqsee]", { timeout: 20000 });
  check(/You have an invitation/.test(await X.page.innerText("#reqCard")) && !/private chat|Ravi/i.test(await X.page.innerText("#reqCard")), "…it says only \"You have an invitation\" until opened (neutral wording)");
  await X.page.click("#reqCard [data-reqsee]");
  await X.page.waitForFunction(() => /^\d{4} \d{4} \d{4}$/.test(document.querySelector("#mvLayer #reqCode")?.textContent ?? ""), null, { timeout: 20000 }).then(() => ok("…opened: a private chat, with a 12-digit security code to compare"), () => bad("private: no security code on the invitation"));
  const xCode = await X.page.innerText("#mvLayer #reqCode");
  await X.page.click("#mvLayer [data-reqok]");
  await X.page.fill("#mvLayer #reqWord", "lotus pond");
  await X.page.click("#mvLayer #reqGo");
  await X.page.waitForSelector(".pvkeys", { timeout: 60000 }).then(() => ok("…Accept: they choose their own secret word, then a PIN"), async () => bad(`accepting didn't open the PIN: ${(await X.page.locator("#main").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200)}`));
  await pinIn(X.page, "654321"); await pinIn(X.page, "654321");
  await X.page.waitForSelector('.pvroomrow:has-text("Ravi")', { timeout: 40000 }).then(() => ok("…they choose their own PIN and see the chat they were added to"), () => bad("the member doesn't see the chat"));
  check(!(await X.page.$("#mvLayer #pvShotKeep")), "…no photo at the PIN is offered to them (the app's owner only)");
  await X.page.click('.pvroomrow:has-text("Ravi")');
  await X.page.click('[data-tab="photos"]');
  await X.page.waitForSelector(".pvtile img", { timeout: 40000 }).then(() => ok("…and the chat's photo (its preview)"), async () => {
    bad("the other member doesn't see the photo");
    console.error(`  member at ${await X.page.evaluate(() => location.hash)}: ${(await X.page.locator("#main").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300)}`);
    console.error("  console:\n    " + consoleLines.filter((l) => /^(intruder|device 1) /.test(l)).slice(-20).join("\n    "));
  });
  await X.page.click(".pvtile");
  let shown = await X.page.waitForFunction(() => { const i = document.querySelector("#pvFull img"); return !!i && i.naturalWidth > 0; }, null, { timeout: 20000 }).then(() => true, () => false);
  if (!shown) {   // what the viewer says (before the minute without a tap closes it), then once more
    console.error(`  viewer after 20 s: ${(await X.page.locator("#mvLayer").innerText().catch(() => "(none)")).replace(/\s+/g, " ").slice(0, 300)}`);
    console.error(`  viewer html: ${await X.page.evaluate(async () => { const v = document.querySelector("#pvView"); const i = v?.querySelector("img"); let got = ""; if (i?.src) { try { const b = await (await fetch(i.src)).arrayBuffer(); got = ` fetched ${b.byteLength} bytes, starts ${[...new Uint8Array(b).slice(0, 8)].join(",")}`; } catch (e) { got = ` fetch failed: ${e}`; } } return (v?.innerHTML ?? "(no #pvView)").slice(0, 200) + got + (i ? ` complete=${i.complete} w=${i.naturalWidth}` : ""); })}`);
    await X.page.mouse.move(5, 5);
    shown = await X.page.waitForFunction(() => { const i = document.querySelector("#pvFull img"); return !!i && i.naturalWidth > 0; }, null, { timeout: 25000 }).then(() => true, () => false);
  }
  check(shown && !(await X.page.$("#pvFull a[download]")), "…and open it in the app's own viewer (unsealed with the chat's key; no download link)");
  if (!shown) {
    console.error(`  viewer: ${(await X.page.locator("#mvLayer").innerText().catch(() => "(none)")).replace(/\s+/g, " ").slice(0, 300)} | at ${await X.page.evaluate(() => location.hash)} | main: ${(await X.page.locator("#main").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200)}`);
    console.error("  console:\n    " + consoleLines.slice(-40).join("\n    "));
  }
  await X.page.click('#pvFull [data-f="delmenu"]'); await X.page.click('#pvFull [data-f="delall"]'); await X.page.click("#mvLayer #cy");
  await X.page.waitForFunction(() => !document.querySelector(".pvtile"), null, { timeout: 30000 }).then(() => ok("…Delete for both removes it"), () => bad("Delete for both didn't remove the photo"));
  // chat: the member says hello (the owner isn't in, so no alert, no seen tick yet)
  await X.page.click('[data-tab="chat"]');
  await X.page.fill("#pvText", "hello from the member");
  await X.page.press("#pvText", "Enter");
  await X.page.waitForSelector(".pvm.me .pvtxt", { timeout: 10000 }).then(() => ok("chat: the member sends a message"), () => bad("chat: the member's message didn't appear"));
  check(!(await X.page.$(".pvm.me .pvtk.seen")), "…one tick (sent): the owner hasn't seen it yet");
  check(!(await X.page.$("#pvNewChat")), "…a member can't start chats");
  await X.page.click("#pvMenu");
  { const items = await X.page.$$eval("#pvMenuBox button", (bs) => bs.map((b) => b.textContent.trim()));   // the ⋮ menu (11 Dec 2026)
    check(["People", "Media & files", "Search", "Clear chat"].every((t) => items.includes(t)), `the chat's ⋮ menu: People, Media & files, Search, Clear chat (${items.join(", ")})`); }
  await X.page.click("#pvRoomSet");
  await X.page.waitForFunction(() => /^\d{4} \d{4} \d{4}$/.test(document.querySelector("#mvLayer [data-code]")?.textContent ?? ""), null, { timeout: 20000 }).catch(() => {});
  const xCode2 = await X.page.innerText("#mvLayer [data-code]").catch(() => "");
  check(!(await X.page.$("#mvLayer #pvInv")) && !(await X.page.$("#mvLayer [data-rm]")) && xCode2 === xCode, `…or change who's in one; People shows the same security code (${xCode2})`);
  await X.page.click("#mvLayer #cx");
  await X.page.click("#pvClose");
  await X.page.goto(`${BASE}/#/private`); await X.page.waitForTimeout(1500);
  check(!(await X.page.$(".pvkeys, .pvgrid, #pvClose")), "typing the page's address doesn't open it (only Search does)");
  // the owner opens it again with the word and the PIN; a photo is kept of each PIN typed
  await A.page.click("#pvClose");
  await A.page.goto(`${BASE}/#/search`); await A.page.waitForSelector("#srIn");
  await A.page.fill("#srIn", "Mango Rain");
  await A.page.waitForSelector(".pvkeys", { timeout: 30000 });
  await pinIn(A.page, "000000");
  check(!(await A.page.$("#pvClose")), "a wrong PIN doesn't open it");
  await A.page.waitForTimeout(2500);
  // typed on a keyboard (approved, 16 Dec 2026): digits fill the dots, Backspace takes one back
  await A.page.keyboard.type("129"); await A.page.keyboard.press("Backspace");
  check(!!(await A.page.$('.pvlock [aria-label="2 of 6"]')), "the PIN can be typed on a keyboard, and Backspace takes a digit back");
  await A.page.keyboard.type("3456"); await A.page.waitForTimeout(300);
  await A.page.waitForSelector("#pvClose", { timeout: 30000 }).then(() => ok("…the right PIN typed on the keyboard opens it"), () => bad("…the typed PIN didn't open it"));
  await A.page.waitForSelector('.pvroomrow:has-text("Ravi") .pvdot', { timeout: 15000 }).then(() => ok("chat: the owner's list shows 1 unread on the chat (only inside the space)"), () => bad("chat: no unread count on the chat in the list"));
  let shotList = "";
  for (let i = 0; i < 8 && !(/wrong PIN/.test(shotList) && /right PIN/.test(shotList)); i++) {   // the camera takes a moment
    await A.page.waitForTimeout(1000);
    await A.page.click("#pvSet");
    await A.page.waitForSelector("#pvShots", { timeout: 10000 });
    if (await A.page.$("#pvShotsAll")) { await A.page.click("#pvShotsAll"); shotList = await A.page.innerText("#mvLayer").catch(() => ""); await A.page.click("#mvLayer #cx"); }
    await A.page.click("#pvSetBack");
  }
  check(/wrong PIN/.test(shotList) && /right PIN/.test(shotList), `…a photo was kept of the wrong PIN and of the right one (${(shotList.match(/(right|wrong) PIN/g) ?? []).join(", ")})`);
  // several deleted together (24 Dec 2026): gone here, and from the cloud's copy after opening again
  await A.page.click("#pvSet"); await A.page.click("#pvShotsAll"); await A.page.click("#shSel"); await A.page.click("#shAll"); await A.page.click("#shDel"); await A.page.click("#shDel");
  await A.page.waitForSelector("#pvSh:has-text('None yet')", { timeout: 10000 }).then(() => ok("…all of them are deleted together"), () => bad("the PIN photos weren't all deleted"));
  await A.page.click("#mvLayer #cx"); await A.page.click("#pvSetBack");
  // the owner sees the same security code for the member as the member saw on the invitation
  await A.page.click('.pvroomrow:has-text("Ravi")'); await A.page.click("#pvMenu"); await A.page.click("#pvRoomSet");
  await A.page.waitForFunction(() => /^\d{4} \d{4} \d{4}$/.test(document.querySelector("#mvLayer [data-code]")?.textContent ?? ""), null, { timeout: 20000 }).catch(() => {});
  check(await A.page.innerText("#mvLayer [data-code]").catch(() => "") === xCode, "security code: the same 12 digits on both phones");
  await A.page.click("#mvLayer #cx"); await A.page.click("#pvBack");
  const pvHome = (await api(`${FS}/homes?pageSize=100`)).body?.documents?.find((d) => d.fields?.members?.mapValue?.fields?.["intruder-uid"] && d.fields?.members?.mapValue?.fields?.[OWNER_UID] && !d.name.endsWith(famHome));
  check(!!pvHome, "rules: the chat is a space of its own with both members");
  await A.page.click('.pvroomrow:has-text("Ravi")');
  await A.page.waitForSelector(".pvm.them .pvtxt", { timeout: 15000 });
  check((await A.page.innerText(".pvm.them .pvtxt")) === "hello from the member", "…and reads the member's message");
  check((await A.page.$$('[data-tab="photos"]')).length === 1 && /· 0/.test(await A.page.innerText('[data-tab="photos"]')), "…what was deleted is gone for the owner too");
  await A.page.fill("#pvText", "hi back");
  await A.page.click("#pvSend");
  await A.page.waitForSelector(".pvm.me .pvtxt", { timeout: 10000 });
  const pvH = pvHome?.name.split("/").pop();
  let seenOk = false;
  for (let i = 0; i < 20 && !seenOk; i++) { await A.page.waitForTimeout(500); seenOk = ((await api(`${FS}/homes/${pvH}/pvSeen`)).body?.documents ?? []).length >= 1; }
  check(seenOk, "…reading it records the owner's seen mark (for the member's ticks)");
  let msgDocs = [];
  for (let i = 0; i < 20 && msgDocs.length < 2; i++) { await A.page.waitForTimeout(500); msgDocs = (await api(`${FS}/homes/${pvH}/pvMsgs`)).body?.documents ?? []; }
  check(msgDocs.length === 2 && !JSON.stringify(msgDocs).includes("hi back") && !JSON.stringify(msgDocs).includes("hello from"), `chat messages are in the chat's space as ciphertext only (${msgDocs.length})`);
  // delivered (10 Dec 2026): the member's app, unlocked but with the space shut, says what reached it (✓✓)
  let got = [];
  for (let i = 0; i < 40 && !got.length; i++) { await A.page.waitForTimeout(500); got = ((await api(`${FS}/homes/${pvH}/pvGot`)).body?.documents ?? []).filter((d) => d.fields?.by?.stringValue === "intruder-uid"); }
  check(got.length === 1 && !JSON.stringify(got).includes("hi back"), "…the member's phone marks it delivered without opening the space (sealed)");
  await A.page.waitForSelector(".pvm.me .pvtk:not(.seen)", { timeout: 20000 });
  await A.page.waitForFunction(() => [...document.querySelectorAll(".pvm.me .pvtk")].some((t) => t.textContent === "✓✓"), null, { timeout: 30000 }).then(() => ok("…the owner sees ✓✓ (delivered, not yet read)"), () => bad("chat: no delivered ticks"));
  // the chat's dot (10 Dec 2026): only you write your phones' tokens; only people in a chat can nudge it
  { const xT = await idToken("intruder"), vT = await idToken("visitor"), tok = { fields: { tokens: { arrayValue: { values: [{ stringValue: "fake-token-for-tests" }] } } } };
    check((await api(`${FS}/pushTokens/intruder-uid`, { method: "PATCH", body: JSON.stringify(tok) }, xT)).status === 200, "the chat's dot: someone keeps their phone's token");
    check((await api(`${FS}/pushTokens/${OWNER_UID}`, { method: "PATCH", body: JSON.stringify(tok) }, xT)).status !== 200, "…but can't write anyone else's");
    check((await api(`${FS}/pushTokens/intruder-uid`, {}, vT)).status !== 200, "…or read anyone else's");
    const at1 = Date.now() - 1000;
    const n1 = await fnCall("pvNudge", await idToken("owner"), { home: pvH, at: at1 });
    check(n1.status === 200 && typeof n1.body?.result?.sent === "number", `…writing in the chat nudges the others (${JSON.stringify(n1.body).slice(0, 120)})`);
    // delivered ✓✓ when the notification arrives (12 Dec 2026): a one-time code goes with it; the phone sends it back
    const rc = (await api(`${FS}/pushReceipts/${pvH}_intruder-uid`)).body?.fields?.codes?.mapValue?.fields ?? {};
    const code = Object.keys(rc).find((k) => Number(rc[k].integerValue ?? rc[k].doubleValue) === at1);
    check(!!code && !JSON.stringify(rc).includes("hi back"), "…with a delivery receipt for the other phone (a code and a time, nothing that was said)");
    const post = (k, r) => fetch(`${FN}/pvRcpt`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ k, r }) }).then((x) => x.status);
    check(await post(`${pvH}_intruder-uid`, "x".repeat(24)) === 404, "…a made-up code does nothing");
    check(await post(`${pvH}_intruder-uid`, code) === 204, "…the phone's app sends the code back");
    const rv = (await api(`${FS}/homes/${pvH}/pvRecv/intruder-uid`, {}, xT)).body?.fields;
    check(Number(rv?.upTo?.integerValue ?? rv?.upTo?.doubleValue) === at1 && Object.keys(rv ?? {}).every((k) => ["upTo", "at"].includes(k)), "…and the chat notes delivered up to that time (a time only), which its members can read");
    check(await post(`${pvH}_intruder-uid`, code) === 404, "…a code works once");
    check((await api(`${FS}/homes/${pvH}/pvRecv/intruder-uid`, {}, vT)).status !== 200, "…someone not in the chat can't read it");
    check((await api(`${FS}/homes/${pvH}/pvRecv/intruder-uid`, { method: "PATCH", body: JSON.stringify({ fields: { upTo: { integerValue: String(Date.now() + 9e9) } } }) }, xT)).status !== 200, "…and no one can write it from the app (only the server)");
    const pt = await fnCall("pushTest", xT, {});
    check(pt.status === 200 && pt.body?.result?.sent === 1, `…Send test reaches your own phones (${JSON.stringify(pt.body?.result)})`);
    const n2 = await fnCall("pvNudge", vT, { home: pvH });
    check(n2.status !== 200, "…someone not in the chat can't nudge it");
    const tk = await api(`${FS}/pushTokens/intruder-uid`);
    check(!JSON.stringify(tk.body).includes("hi back") && !JSON.stringify(tk.body).includes("hello from"), "…and nothing that was said reaches the server"); }
  // edit within 15 minutes (long-press, here a right-click)
  await A.page.click(".pvm.me", { button: "right" });
  await A.page.click("#mvLayer #pvMEdit");
  await A.page.fill("#pvText", "hi back, edited");
  await A.page.press("#pvText", "Enter");
  await A.page.waitForFunction(() => [...document.querySelectorAll(".pvm.me")].some((m) => /hi back, edited/.test(m.textContent) && /edited ·/.test(m.textContent)), null, { timeout: 10000 }).then(() => ok("…the owner edits their message: it says edited"), () => bad("chat: editing didn't change the message"));
  // a photo sent in the chat is in the chat's photos too; deleting it there leaves "Photo deleted" in the chat
  await A.page.setInputFiles("#pvChatFile", { name: "chat.png", mimeType: "image/png", buffer: png });
  await A.page.waitForSelector(".pvm.me .pvpic img", { timeout: 30000 }).then(() => ok("…sends a photo in the chat"), () => bad("chat: the photo didn't appear in the chat"));
  // sent in raw-byte pieces after the bubble shows (11 Dec 2026): the bubble stops saying it's sending
  await A.page.waitForFunction(() => { const b = document.querySelector(".pvm.me .pvpic"); return !!b && !b.classList.contains("pvup") && !b.querySelector(".pvring"); }, null, { timeout: 40000 }).then(() => ok("…its bubble shows at once and finishes sending"), () => bad("chat: the photo's bubble still says it's sending"));
  check((await relayPieces()) === 0 && linkLog.some((l) => l.op === "put" && l.who === "device 1"), "…into the sender's Drive, linked; nothing of it in Firebase (Drive only, 12 Dec 2026)");
  await A.page.click('[data-tab="photos"]');
  await A.page.waitForSelector(".pvtile .pvfrom", { timeout: 10000 }).then(() => ok("…and it's in the chat's photos, marked from chat"), () => bad("chat: the chat's photo isn't in its photos"));
  await A.page.click(".pvtile"); await A.page.click('#pvFull [data-f="delmenu"]'); await A.page.click('#pvFull [data-f="delall"]'); await A.page.click("#mvLayer #cy");
  await A.page.waitForFunction(() => !document.querySelector(".pvtile"), null, { timeout: 15000 });
  await A.page.click('[data-tab="chat"]');
  await A.page.waitForSelector(".pvm .pvgone", { timeout: 10000 }).then(() => ok("…deleted from the photos, the chat says Photo deleted"), () => bad("chat: the deleted photo's message didn't change"));
  // delete for both
  await A.page.click(".pvm.me:has(.pvtxt)", { button: "right" });
  await A.page.click("#mvLayer #pvMDel"); await A.page.click("#mvLayer #cy");
  await A.page.waitForFunction(() => ![...document.querySelectorAll(".pvm .pvtxt")].some((m) => /hi back/.test(m.textContent)), null, { timeout: 10000 }).then(() => ok("…and deletes a message for both"), () => bad("chat: Delete for both didn't remove the message"));
  await A.page.waitForTimeout(900);
  await A.page.click(".pvm.them", { button: "right" });
  await A.page.waitForSelector("#mvLayer #pvMCopy", { timeout: 5000 });
  check(!(await A.page.$("#mvLayer #pvMEdit")) && !(await A.page.$("#mvLayer #pvMDel")), "…someone else's message can only be copied, not edited or deleted");
  check(await A.page.isVisible("#mvLayer .pvhold .pvemo") && await A.page.isVisible("#mvLayer .pvhold .pvhcopy .pvm"), "…holding a message dims the chat, with the reactions and the message lifted above it (approved mockup)");
  await shot(A.page, "chat-hold");
  await A.page.mouse.click(5, 5); await A.page.waitForTimeout(300);
  check(!(await A.page.$("#mvLayer .pvhold")), "…a tap outside closes it");
  // delete for me (10 Dec 2026): select a message, Delete for me; it's gone only here
  const themN = await A.page.locator(".pvm.them").count(), cloudN = ((await api(`${FS}/homes/${pvH}/pvMsgs`)).body?.documents ?? []).length;
  await A.page.waitForTimeout(900);
  await A.page.click(".pvm.them", { button: "right" });
  await A.page.click("#mvLayer #pvMSel");
  await A.page.waitForSelector(".pvsel .pvselN", { timeout: 5000 });
  check((await A.page.innerText(".pvsel .pvselN")).trim() === "1" && !!(await A.page.$("#pvSelRe")) && !!(await A.page.$("#pvSelCopy")) && !!(await A.page.$(".pvmw.picked")), "…Select picks the message: a band on it, the count 1, reply, copy and delete at the top");
  await A.page.click("#pvSelDel");
  check(!(await A.page.$("#mvLayer #pvDelAll")) && !!(await A.page.$("#mvLayer #pvDelMe")), "…someone else's message: Delete for me only");
  await A.page.click("#mvLayer #pvDelMe");
  await A.page.waitForFunction((n) => document.querySelectorAll(".pvm.them").length === n - 1, themN, { timeout: 10000 }).then(() => ok("…Delete for me takes it off this phone"), () => bad("chat: Delete for me didn't remove it"));
  check(((await api(`${FS}/homes/${pvH}/pvMsgs`)).body?.documents ?? []).length === cloudN, "…and the others keep it (nothing deleted in the chat)");
  // a second chat with the same person, asked by email again
  await A.page.click("#pvBack");
  await A.page.click("#pvNewChat");
  await A.page.fill("#mvLayer #pvEmail", "intruder@test.local");
  await A.page.click("#mvLayer #pvGo");
  await A.page.waitForSelector("#mvLayer #pvWho:not([hidden])", { timeout: 30000 });
  await A.page.click("#mvLayer #pvGo");
  await A.page.waitForSelector("#pvName", { timeout: 40000 });
  await A.page.click("#pvName"); await A.page.fill("#mvLayer #pvNewName", "Plans"); await A.page.click("#mvLayer #pvNameGo"); await A.page.waitForTimeout(500);
  await A.page.waitForSelector('.pvroom b:has-text("Plans")', { timeout: 40000 }).then(() => ok("the owner starts a second chat with the same person"), async () => bad(`the second chat didn't start: ${(await A.page.locator("#mvLayer").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200)}`));
  await A.page.fill("#pvText", "second chat");
  await A.page.press("#pvText", "Enter");
  await A.page.waitForSelector(".pvm.me .pvtxt", { timeout: 10000 });
  await A.page.click("#pvClose");
  await X.page.goto(`${BASE}/#/settings/req`);
  await X.page.waitForSelector("#reqCard [data-reqsee]", { timeout: 40000 }).then(() => ok("…the second chat's request arrives too"), () => bad("private: no request for the second chat"));
  await X.page.click("#reqCard [data-reqsee]"); await X.page.click("#mvLayer [data-reqok]");
  await X.page.waitForTimeout(1500);
  await X.page.goto(`${BASE}/#/search`); await X.page.waitForSelector("#srIn");
  await X.page.fill("#srIn", "lotus pond");
  await X.page.waitForSelector(".pvkeys", { timeout: 30000 }).then(() => ok("…they open it with their own word"), () => bad("private: the member's own word didn't open it"));
  await pinIn(X.page, "654321");
  check(!(await X.page.$("#mvLayer #pvShotOff")), "…the notice comes only once");
  await X.page.waitForSelector('.pvroomrow:has-text("Plans")', { timeout: 60000 }).then(() => ok("…it appears for the member when they open the space"), async () => bad(`the member doesn't see the second chat: ${(await X.page.locator("#main").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200)}`));
  await X.page.click('.pvroomrow:has-text("Plans")');
  await X.page.waitForSelector(".pvm.them .pvtxt", { timeout: 20000 }).then(async () => check((await X.page.innerText(".pvm.them .pvtxt")) === "second chat", "…with its own messages"), async () => { bad("the member can't read the second chat"); console.error("  member console:\n    " + consoleLines.filter((l) => l.startsWith("intruder") && /private/.test(l)).slice(-15).join("\n    ")); });
  const homesBoth = ((await api(`${FS}/homes?pageSize=100`)).body?.documents ?? []).filter((d) => d.fields?.members?.mapValue?.fields?.["intruder-uid"] && d.fields?.members?.mapValue?.fields?.[OWNER_UID] && !d.name.endsWith(famHome));
  check(homesBoth.length === 2, `…each chat is a space of its own with its own lock (${homesBoth.length})`);
  await X.page.click("#pvBack");
  await X.page.click("#pvSet");
  await X.page.waitForSelector("#pvWordCh", { timeout: 10000 });
  check(!(await X.page.$("#pvShots")) && !(await X.page.$("#pvShotsAll")), "…a member's Settings has no Photo at every PIN, and none was taken (the owner only)");
  // change the secret word: the current one first, then the new one twice
  await X.page.click("#pvWordCh");
  await X.page.fill("#pvWordCur", "wrong word"); await X.page.fill("#pvWordNew", "river song"); await X.page.fill("#pvWordNew2", "river song");
  await X.page.click("#pvWordGo"); await X.page.waitForTimeout(800);
  check(!!(await X.page.$("#pvWordCur")), "…changing the word needs the current one (a wrong one is refused)");
  await X.page.fill("#pvWordCur", "lotus pond"); await X.page.click("#pvWordGo");
  await X.page.waitForFunction(() => !document.querySelector("#pvWordCur"), null, { timeout: 15000 }).then(() => ok("…with the right one, the new word is saved"), () => bad("private: changing the word failed"));
  await X.page.click("#pvSetBack");
  await X.page.click('.pvroomrow:has-text("Plans")');
  await X.page.waitForSelector(".pvm.them .pvtxt", { timeout: 20000 });
  // part 2 (9 Dec 2026): react, reply, search
  await X.page.click(".pvm.them", { button: "right" });
  await X.page.click('#mvLayer [data-react="❤️"]');
  await X.page.waitForSelector(".pvmw.them .pvrc.mine", { timeout: 10000 }).then(() => ok("chat: a member reacts to a message (❤️ under it)"), () => bad("chat: the reaction didn't show"));
  let rx = [];
  for (let i = 0; i < 20 && !rx.length; i++) { await X.page.waitForTimeout(500); for (const h of homesBoth) rx.push(...((await api(`${FS}/homes/${h.name.split("/").pop()}/pvReacts`)).body?.documents ?? [])); }
  check(rx.length === 1 && !JSON.stringify(rx).includes("❤"), `…kept as its own record, ciphertext only (${rx.length})`);
  await X.page.waitForTimeout(900);
  await X.page.click(".pvm.them", { button: "right" });
  await X.page.click("#mvLayer #pvMReply");
  check(await X.page.isVisible("#pvReplying"), "…Reply shows what's being replied to above the box");
  await X.page.fill("#pvText", "sounds good");
  await X.page.press("#pvText", "Enter");
  await X.page.waitForSelector(".pvm.me .pvre", { timeout: 10000 }).then(async () => check(/second chat/.test(await X.page.innerText(".pvm.me .pvre")) && /sounds good/.test(await X.page.innerText(".pvm.me")), "…the reply carries the quoted message"), () => bad("chat: the reply has no quote"));
  check(!(await X.page.isVisible("#pvReplying")), "…and the reply bar goes after sending");
  // like WhatsApp (approved mockups ChatMain / ChatHold, 10 Dec 2026)
  check(await X.page.isVisible("#pvMic") && await X.page.isHidden("#pvSend"), "chat: with the box empty the round button is the mic");
  await X.page.fill("#pvText", "x"); await X.page.waitForTimeout(100);
  check(await X.page.isVisible("#pvSend") && await X.page.isHidden("#pvMic"), "…with text it turns into Send");
  await X.page.fill("#pvText", "first line"); await X.page.press("#pvText", "Shift+Enter"); await X.page.type("#pvText", "second line");
  check((await X.page.inputValue("#pvText")) === "first line\nsecond line", "…Shift+Enter adds a new line on a computer (on a phone Enter does)");
  await X.page.click("#pvSend");
  await X.page.waitForFunction(() => [...document.querySelectorAll(".pvm.me .pvtxt")].some((m) => m.textContent === "first line\nsecond line"), null, { timeout: 10000 }).then(() => ok("…Send sends both lines as one message"), () => bad("chat: the two-line message didn't arrive as one"));
  check(await X.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && (() => { const b = document.querySelector("#pvMsgs"); return b.scrollWidth <= b.clientWidth + 1; })()), "…nothing scrolls sideways");
  await shot(X.page, "chat-whatsapp");
  await X.page.evaluate(() => { document.querySelector("#pvMsgs").scrollTop = 0; }); await X.page.waitForTimeout(300);
  check(await X.page.evaluate(() => ((t) => t > -2 && t <= 10)(document.querySelector(".pvhead").getBoundingClientRect().top) && !!document.querySelector(".pvhead .pvroom b")?.textContent), "…the header with the chat's name stays at the top while scrolling");
  if (await X.page.evaluate(() => { const b = document.querySelector("#pvMsgs"); return b.scrollHeight > b.clientHeight + 160; })) {
    check(await X.page.isVisible("#pvDown"), "…scrolled up, a ↓ button shows");
    await X.page.click("#pvDown"); await X.page.waitForTimeout(800);
    check(await X.page.isHidden("#pvDown"), "…and takes you back to the newest message");
  } else { await X.page.evaluate(() => { const b = document.querySelector("#pvMsgs"); b.scrollTop = b.scrollHeight; }); }
  await X.page.evaluate(() => { const el = document.querySelector(".pvm.them .pvtxt"), r = el.getBoundingClientRect(), y = r.top + r.height / 2;
    const ev = (t, x) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerType: "touch", clientX: x, clientY: y, pointerId: 7 }));
    ev("pointerdown", r.left + 10); for (const d of [20, 40, 60, 75]) ev("pointermove", r.left + 10 + d); ev("pointerup", r.left + 85); });
  await X.page.waitForTimeout(300);
  check(await X.page.isVisible("#pvReplying") && /second chat/.test(await X.page.innerText("#pvReplying")), "…swiping a message right starts a reply to it");
  await X.page.click("#pvReX");
  await X.page.click("#pvMenu"); await X.page.click("#pvFind");
  await X.page.fill("#pvQ", "SOUNDS");
  await X.page.waitForFunction(() => document.querySelectorAll("#pvMsgs .pvm").length === 1 && !!document.querySelector("#pvMsgs .pvm mark"), null, { timeout: 5000 }).then(() => ok("chat: search shows only matching messages, the words marked (any case)"), async () => bad(`chat: search didn't filter (${await X.page.locator("#pvMsgs").innerText()})`));
  await X.page.click("#pvMsgs .pvm.hit");
  await X.page.waitForFunction(() => document.querySelectorAll("#pvMsgs .pvm").length >= 2 && document.querySelector("#pvFindBar").hidden, null, { timeout: 5000 }).then(() => ok("…tapping a result goes to it in the chat"), () => bad("chat: tapping a search result didn't go back to the chat"));
});

  // the same person on a second device (18 Dec 2026: the owner's chats on the website weren't on his phone, or back)
await part("private chat on a second device", () => ({ A, B, X, pinIn, png }), async () => {
  await B.page.goto(`${BASE}/#/search`); await B.page.waitForSelector("#srIn", { timeout: 30000 });
  await B.page.fill("#srIn", "mango rain");
  await B.page.waitForSelector(".pvkeys", { timeout: 30000 }).then(() => ok("second device: the secret word opens the PIN pad"), () => bad("second device: the secret word didn't open the PIN pad"));
  await pinIn(B.page, "123456");
  await B.page.waitForSelector('.pvroomrow:has-text("Ravi")', { timeout: 30000 }).then(() => ok("…the PIN opens the same list of chats"), async () => bad(`second device: the chat isn't in its list (${(await B.page.innerText("#main").catch(() => "")).replace(/\s+/g, " ").slice(0, 200)})`));
  await B.page.click('.pvroomrow:has-text("Ravi")').catch(() => {});
  // what the first device shows (a message deleted for both, one deleted for me: the same person, so gone here too)
  await B.page.waitForFunction(() => /Photo deleted/.test(document.querySelector("#pvMsgs")?.textContent ?? ""), null, { timeout: 30000 })
    .then(() => ok("…and shows the chat as the first device has it (deleted for me is deleted on both)"), async () => bad(`second device: messages missing (${(await B.page.innerText("#pvMsgs").catch(() => "")).replace(/\s+/g, " ").slice(0, 200)})`));
  await B.page.fill("#pvText", "from my second device");
  await B.page.press("#pvText", "Enter");
  await B.page.waitForSelector('.pvm.me .pvtk:has-text("✓")', { timeout: 30000 }).then(() => ok("…what it sends reaches the cloud (✓)"), () => bad("second device: its message never reached the cloud"));
  await A.page.goto(`${BASE}/#/search`); await A.page.waitForSelector("#srIn");
  await A.page.fill("#srIn", "mango rain");
  await A.page.waitForSelector(".pvkeys", { timeout: 30000 });
  await pinIn(A.page, "123456");
  await A.page.waitForSelector('.pvroomrow:has-text("Ravi")', { timeout: 30000 }).catch(() => {});
  await A.page.click('.pvroomrow:has-text("Ravi")').catch(() => {});
  await A.page.waitForFunction(() => /from my second device/.test(document.querySelector("#pvMsgs")?.textContent ?? ""), null, { timeout: 30000 })
    .then(() => ok("…and the first device too"), async () => bad(`first device: the second device's message is missing (${(await A.page.innerText("#pvMsgs").catch(() => "")).replace(/\s+/g, " ").slice(-200)})`));
  await B.page.goto(`${BASE}/#/`);
  // part 2b (9 Dec 2026): typing, view once, documents, voice notes; both in the chat at once
  await A.page.goto(`${BASE}/#/search`); await A.page.waitForSelector("#srIn");
  await A.page.fill("#srIn", "mango rain");
  await A.page.waitForSelector(".pvkeys", { timeout: 30000 });
  await A.page.keyboard.press("Escape");
  await A.page.waitForFunction(() => !document.querySelector(".pvkeys"), null, { timeout: 5000 }).then(() => ok("…Esc closes the PIN screen"), () => bad("Esc didn't close the PIN screen"));
  await A.page.waitForSelector(".s-home"); await A.page.waitForTimeout(500);   // Esc goes to Home: once that page is in, it can't redraw over what's typed next
  await A.page.goto(`${BASE}/#/search`); await A.page.waitForSelector("#srIn");
  await A.page.fill("#srIn", "mango rain");
  await A.page.waitForSelector(".pvkeys", { timeout: 30000 });
  await pinIn(A.page, "123456");
  await A.page.waitForSelector('.pvroomrow:has-text("Plans")', { timeout: 30000 });
  await A.page.click('.pvroomrow:has-text("Plans")');
  await A.page.waitForSelector("#pvMsgs .pvm", { timeout: 20000 });
  // over the limit (24 Dec 2026; a video 1 GB and other files 100 MB since 30 Dec): it says why, and it stays on screen
  for (const [name, mb, box, re] of [["long-trip.mp4", 1300, "#pvChatFile", /long-trip\.mp4 is 1\.27 GB.*1 GB for a video/], ["scan.pdf", 143, "#pvDocFile", /scan\.pdf is 143 MB.*100 MB/]]) {
    const big = join(tmpdir(), name); writeFileSync(big, ""); truncateSync(big, mb * 1048576);
    await A.page.setInputFiles(box, big);
    await A.page.waitForSelector("#mvLayer #pvWhyOk", { timeout: 15000 }).catch(() => {}); await A.page.waitForTimeout(3500);
    const why = (await A.page.innerText("#mvLayer").catch(() => "")).replace(/\s+/g, " ");
    check(re.test(why), `chat: ${name} over the limit says why it wasn't sent (${why.slice(0, 160)})`);
    await A.page.click("#mvLayer #pvWhyOk").catch(() => {}); rmSync(big, { force: true }); }
  // a send cut short (11 Dec 2026): 3 MB sent in the chat, the space closed at once; it finishes when it opens again
  await A.page.setInputFiles("#pvChatFile", { name: "cut.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(3 * 1048576, 7) });
  await A.page.waitForSelector(".pvm.me .pvpic.pvup", { timeout: 15000 }).then(() => ok("a send cut short: its bubble shows at once"), () => bad("a send cut short: no bubble"));
  await A.page.goto(`${BASE}/#/search`); await A.page.waitForSelector("#srIn");
  await A.page.waitForTimeout(3000);
  await A.page.fill("#srIn", "mango rain");
  await A.page.waitForSelector(".pvkeys", { timeout: 30000 });
  await A.page.keyboard.press("Escape");
  await A.page.waitForFunction(() => !document.querySelector(".pvkeys"), null, { timeout: 5000 }).then(() => ok("…Esc closes the PIN screen"), () => bad("Esc didn't close the PIN screen"));
  await A.page.waitForSelector(".s-home"); await A.page.waitForTimeout(500);   // Esc goes to Home: once that page is in, it can't redraw over what's typed next
  await A.page.goto(`${BASE}/#/search`); await A.page.waitForSelector("#srIn");
  await A.page.fill("#srIn", "mango rain");
  await A.page.waitForSelector(".pvkeys", { timeout: 30000 });
  await pinIn(A.page, "123456");
  await A.page.waitForSelector('.pvroomrow:has-text("Plans")', { timeout: 30000 });
  await A.page.click('.pvroomrow:has-text("Plans")');
  await A.page.waitForFunction(() => { const v = [...document.querySelectorAll(".pvm.me .pvpic")]; return v.length > 0 && v.every((b) => !b.classList.contains("pvup")); }, null, { timeout: 90000 }).then(() => ok("…the space closed mid-send; it finished when the space opened again"), async () => bad(`a send cut short didn't finish: ${(await A.page.innerText("#pvMsgs").catch(() => "")).replace(/\s+/g, " ").slice(-200)}`));
  // Drive copies (11 Dec 2026): the chat's files against this phone's Drive
  await A.page.click("#pvBack").catch(() => {});
  await A.page.waitForSelector("#pvSet", { timeout: 10000 }).then(() => A.page.click("#pvSet")).catch(() => {});
  await A.page.waitForSelector("#pvDrive", { timeout: 10000 }).then(() => A.page.click("#pvDrive"), () => bad("private Settings: no Drive copies row"));
  await A.page.waitForFunction(() => /in Drive/.test(document.querySelector("#pvDrv")?.innerText ?? ""), null, { timeout: 30000 }).then(async () => ok(`private Settings › Drive copies: ${(await A.page.innerText("#pvDrv")).replace(/\s+/g, " ").slice(0, 160)}`), async () => bad(`Drive copies didn't check: ${(await A.page.innerText("#pvDrv").catch(() => "")).slice(0, 160)}`));
  await A.page.click("#pvSetBack").catch(() => {}); await A.page.click("#pvSetBack").catch(() => {});
  await A.page.waitForSelector('.pvroomrow:has-text("Plans")', { timeout: 10000 }).then(() => A.page.click('.pvroomrow:has-text("Plans")')).catch(() => {});
  await A.page.waitForSelector("#pvMsgs .pvm", { timeout: 20000 });
  // the test video goes again (the checks below count the chat's photos and videos)
  await A.page.click(".pvm.me .pvpic").catch(() => {});
  await A.page.click('#pvFull [data-f="delmenu"]', { timeout: 10000 }).then(() => A.page.click('#pvFull [data-f="delall"]')).then(() => A.page.click("#mvLayer #cy")).catch(() => {});
  await A.page.waitForFunction(() => !document.querySelector(".pvm .pvpic"), null, { timeout: 20000 }).catch(() => bad("the test video didn't go"));
  // an ordinary 4.5 MB video on a slow connection, and the sender leaves the chat meanwhile (owner's report, 24 Dec
  // 2026): it still gets there, without the sender opening the private space again
  linkDelay = 6000;
  await A.page.setInputFiles("#pvChatFile", { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(Math.round(4.5 * 1048576), 9) });
  await A.page.waitForSelector(".pvm.me .pvpic.pvup", { timeout: 15000 }).catch(() => bad("a 4.5 MB video: no bubble"));
  await A.page.evaluate(() => { location.hash = "#/today"; });
  const clip = (done) => [...document.querySelectorAll("#pvMsgs .pvm .pvpic")].some((b) => /4\.5 MB/.test(b.textContent) && (!done || !b.classList.contains("pvup")));
  await X.page.waitForFunction(clip, false, { timeout: 20000 }).catch(() => bad("a 4.5 MB video: the other phone doesn't show it's coming"));
  check(!(await X.page.evaluate(clip, true)) && !(await A.page.$("#pvMsgs")), "a 4.5 MB video on a slow connection: still on its way when the sender leaves the chat");
  await X.page.waitForFunction(clip, true, { timeout: 45000 })
    .then(() => ok("a 4.5 MB video arrives though the sender left the chat while it was going"), async () => bad(`a 4.5 MB video never arrived after the sender left the chat (${(await X.page.innerText("#pvMsgs").catch(() => "")).replace(/\s+/g, " ").slice(-120)})`));
  linkDelay = 0;
  // a big one (30 Dec 2026: up to 1 GB, Drive to Drive in parts; here "big" starts at 2 MB). AV_BIG lasts while the page does
  { const same = Buffer.from(Array.from({ length: 7 * 1048576 }, (_, i) => (i * 31 + (i >> 9)) & 255)), puts = linkLog.filter((l) => l.op === "put").length;
    await X.page.evaluate(() => { window.AV_BIG = 2 * 1048576; }); await X.page.setInputFiles("#pvChatFile", { name: "party.mp4", mimeType: "video/mp4", buffer: same });
    const party = (done) => { const L = [...document.querySelectorAll("#pvMsgs .pvm .pvpic")].filter((b) => /\b7(\.0)? MB/.test(b.textContent)); return L.some((b) => !done || !b.classList.contains("pvup")); };
    await X.page.waitForFunction(party, true, { timeout: 60000 }).then(() => ok("a big video: sent in parts"), async () => bad(`a big video wasn't sent (${(await X.page.innerText("body")).replace(/\s+/g, " ").slice(-200)})`));
    check(linkLog.filter((l) => l.op === "put").length > puts && (await relayPieces()) === 0, "…through the sender's Drive only, nothing in Firebase");
    await X.page.evaluate(() => { [...document.querySelectorAll("#pvMsgs .pvm.me .pvpic")].filter((b) => /\b7(\.0)? MB/.test(b.textContent)).pop()?.click(); }); await X.page.waitForSelector('#pvFull [data-f="menu"]', { timeout: 15000 }).catch(() => {});
    await X.page.click('#pvFull [data-f="menu"]').catch(() => {}); await X.page.click('#pvFull [data-f="save"]', { timeout: 8000 }).catch(() => {});
    const [dl] = await Promise.all([X.page.waitForEvent("download", { timeout: 30000 }).catch(() => null), X.page.click("#mvLayer #cy").catch(() => {})]), path = await dl?.path().catch(() => null);
    check(!!path && Buffer.compare(readFileSync(path), same) === 0, "a video saved while it plays is saved whole (it was cut to its first 2 MB)");
    await X.page.click('#pvFull [data-f="delmenu"]', { timeout: 10000 }).then(() => X.page.click('#pvFull [data-f="delall"]')).then(() => X.page.click("#mvLayer #cy")).catch(() => {});
    await X.page.waitForFunction(() => ![...document.querySelectorAll("#pvMsgs .pvm .pvpic")].some((b) => /\b7(\.0)? MB/.test(b.textContent)), null, { timeout: 20000 }).catch(() => bad("the big test video didn't go")); }
  await A.page.goto(`${BASE}/#/search`); await A.page.waitForSelector("#srIn");
  await A.page.fill("#srIn", "mango rain");
  await A.page.waitForSelector(".pvkeys", { timeout: 30000 });
  await pinIn(A.page, "123456");
  await A.page.waitForSelector('.pvroomrow:has-text("Plans")', { timeout: 30000 });
  await A.page.click('.pvroomrow:has-text("Plans")');
  await A.page.waitForSelector("#pvMsgs .pvm .pvpic", { timeout: 30000 }).catch(() => {});
  await A.page.click(".pvm.me .pvpic").catch(() => {});
  await A.page.click('#pvFull [data-f="delmenu"]', { timeout: 10000 }).then(() => A.page.click('#pvFull [data-f="delall"]')).then(() => A.page.click("#mvLayer #cy")).catch(() => {});
  await A.page.waitForFunction(() => !document.querySelector(".pvm .pvpic"), null, { timeout: 20000 }).catch(() => bad("the 4.5 MB test video didn't go"));
  await X.page.fill("#pvText", "typing something");
  await A.page.waitForSelector(".pvwho.typing", { timeout: 15000 }).then(async () => ok(`chat: the other phone shows "${await A.page.innerText(".pvwho")}"`), () => bad("chat: no typing… on the other phone"));
  await X.page.fill("#pvText", "");
  await A.page.waitForFunction(() => !document.querySelector(".pvwho.typing"), null, { timeout: 15000 }).then(() => ok("…and it goes when they stop"), () => bad("chat: typing… stayed"));
  // view once: A sends, X opens it once, then it's gone for both
  await A.page.setInputFiles("#pvOnceFile", { name: "once.png", mimeType: "image/png", buffer: png });
  await A.page.waitForSelector('.pvm.me .pvonce.done:has-text("not opened yet")', { timeout: 30000 }).then(() => ok("view once: the sender sees it, not opened yet"), () => bad("view once: the sender's message didn't show"));
  check(/· 0/.test(await A.page.innerText('[data-tab="photos"]')), "…it isn't in the chat's Photos and videos");
  await X.page.waitForSelector(".pvm.them [data-once]", { timeout: 30000 });
  await X.page.click(".pvm.them [data-once]");
  const onceShown = await X.page.waitForFunction(() => { const i = document.querySelector("#pvFull img"); return !!i && i.naturalWidth > 0; }, null, { timeout: 30000 }).then(() => true, () => false);
  check(onceShown, "…the other person opens it");
  check(linkLog.some((l) => l.op === "get" && l.who === "intruder"), "…fetched from the sender's Drive by its link");
  await X.page.click('#pvFull [data-f="close"]');
  await X.page.waitForSelector('.pvgone:has-text("View once · opened")', { timeout: 15000 }).then(() => ok("…closing it ends it: it can't be opened again"), async () => bad(`view once: still openable (${await X.page.locator("#pvMsgs").innerText()})`));
  await A.page.waitForSelector('.pvgone:has-text("View once · opened")', { timeout: 20000 }).then(() => ok("…and the sender sees it was opened"), () => bad("view once: the sender doesn't see it opened"));
  // a document, read inside the app
  await X.page.setInputFiles("#pvDocFile", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello doc\nsecond line") });
  await A.page.waitForSelector('.pvm.them .pvdoc:has-text("notes.txt")', { timeout: 30000 }).then(() => ok("documents: one sent in the chat shows with its name and size"), () => bad("documents: the document didn't arrive"));
  await A.page.click(".pvm.them .pvdoc");
  await A.page.waitForSelector("#pvView pre.pvtext", { timeout: 30000 }).then(async () => check(/hello doc/.test(await A.page.innerText("#pvView")), "…and opens inside the app"), () => bad("documents: it didn't open in the app"));
  await A.page.click("#mvLayer #pvVClose");
  { // Drive only (12 Dec 2026): the document came from X's Drive by link; once A has its own copy, X's app switches the link off
    const docLink = [...linkLog].reverse().find((l) => l.op === "put" && l.who === "intruder");
    let off = false;
    for (let i = 0; i < 60 && !off; i++) { await A.page.waitForTimeout(1000); off = linkLog.some((l) => l.op === "del" && l.id === docLink?.id); }
    check(!!docLink && off, "documents: fetched by its link, kept in each one's own Drive, then the link is switched off");
    // the link can't be read from the other phone (the app's key not allowed to read Drive): it asks, and the
    // sender's app has Firebase carry it until both have a copy
    linksBlocked = true;
    await A.page.setInputFiles("#pvChatFile", { name: "fallback.png", mimeType: "image/png", buffer: png });
    await X.page.waitForSelector(".pvm.them .pvpic:not(.pvup)", { timeout: 30000 }).then(() => X.page.click(".pvm.them .pvpic:not(.pvup)"));
    let pieces = 0;
    for (let i = 0; i < 40 && !pieces; i++) { await A.page.waitForTimeout(500); pieces = await relayPieces(); }
    check(pieces > 0 && linkLog.some((l) => l.op === "blocked" && l.who === "intruder"), `when a link can't be read on the other phone, Firebase carries the photo (${pieces} piece${pieces === 1 ? "" : "s"})`);
    await X.page.click('#pvFull [data-f="close"]').catch(() => {});
    await X.page.waitForTimeout(500);
    await X.page.click(".pvm.them .pvpic:not(.pvup)");
    await X.page.waitForFunction(() => { const i = document.querySelector("#pvFull img"); return !!i && i.naturalWidth > 0; }, null, { timeout: 30000 }).then(() => ok("…the other phone opens it from there"), () => bad("fallback: the photo didn't open on the other phone"));
    await X.page.click('#pvFull [data-f="close"]').catch(() => {});
    for (let i = 0; i < 60 && pieces; i++) { await A.page.waitForTimeout(1000); pieces = await relayPieces(); }
    check(pieces === 0, "…and it's removed from Firebase once both have their own Drive copy");
    linksBlocked = false;
    await A.page.evaluate(() => localStorage.removeItem("av.link.key"));
    await A.page.click(".pvm.me .pvpic").catch(() => {});
    await A.page.click('#pvFull [data-f="delmenu"]', { timeout: 10000 }).then(() => A.page.click('#pvFull [data-f="delall"]')).then(() => A.page.click("#mvLayer #cy")).catch(() => {});
    await A.page.waitForFunction(() => !document.querySelector(".pvm .pvpic"), null, { timeout: 20000 }).catch(() => bad("the fallback photo didn't go"));
    // old videos (sent before 11 Dec 2026 as one sealed file) are converted into pieces on Wi-Fi: they stream (12 Dec 2026)
    const oldId = await A.page.evaluate((b) => window.__pvAddOldVideo(b), Buffer.alloc(2_500_000, 7).toString("base64"));
    await A.page.waitForFunction(() => window.__pvOldLeft() === 0, null, { timeout: 90000 }).then(() => ok("old videos: converted into pieces on this phone"), async () => bad(`old videos: not converted (${await A.page.evaluate(() => window.__pvOldLeft())} left)`));
    const conv = await A.page.evaluate((id) => window.__pvItem(id), oldId);
    check(conv?.v === 2 && conv.ivs?.length === 3 && !!conv.src && !conv.z, `…the item is now the newer kind: 3 pieces, linked from Drive (v ${conv?.v}, ${conv?.ivs?.length} pieces)`);
    await X.page.waitForFunction((id) => window.__pvItem(id)?.v === 2, oldId, { timeout: 30000 }).then(() => ok("…the other phone sees it as the newer kind too"), () => bad("old videos: the other phone still sees the old kind"));
    await A.page.evaluate((id) => window.__pvDelete(id), oldId);
    await A.page.waitForFunction((id) => !window.__pvItem(id), oldId, { timeout: 20000 }).catch(() => bad("old videos: the test video didn't go"));
  }
  // a clock until the cloud has it (12 Dec 2026): sent with no connection, the clock shows; back online, ✓
  await A.ctx.setOffline(true);
  await A.page.fill("#pvText", "sent offline");
  await A.page.press("#pvText", "Enter");
  await A.page.waitForFunction(() => [...document.querySelectorAll(".pvm.me")].some((m) => /sent offline/.test(m.textContent) && m.querySelector(".pvtk.wait")), null, { timeout: 10000 }).then(() => ok("chat: with no connection, a sent message shows a clock"), () => bad("chat: no clock on a message sent offline"));
  await A.ctx.setOffline(false);
  await A.page.waitForFunction(() => [...document.querySelectorAll(".pvm.me")].some((m) => /sent offline/.test(m.textContent) && m.querySelector(".pvtk:not(.wait)")), null, { timeout: 30000 }).then(() => ok("…back online it reaches the cloud: ✓"), () => bad("chat: the clock stayed after coming back online"));
  // approved mockups PvMedia / PvRename / PvList (10 Dec 2026): files are listed and found; anyone renames the chat
  await A.page.click("#pvMenu"); await A.page.click("#pvFind"); await A.page.fill("#pvQ", "notes");
  await A.page.waitForFunction(() => document.querySelectorAll("#pvMsgs .pvm.hit").length === 1 && /notes\.txt/.test(document.querySelector("#pvMsgs .pvm.hit")?.textContent ?? ""), null, { timeout: 5000 }).then(() => ok("chat: search finds a file by its name"), () => bad("chat: search didn't find the file"));
  await A.page.click("#pvFindX");
  await A.page.click('[data-tab="photos"]');
  await A.page.waitForSelector(".pvfilerow", { timeout: 10000 }).then(async () => check(/notes\.txt/.test(await A.page.innerText(".pvfiles")) && /Media & files/.test(await A.page.innerText('[data-tab="photos"]')), "…Media & files lists files, with name, size and who"), () => bad("chat: no Files under Media & files"));
  await A.page.fill("#pvMQ", "zzz-nothing"); await A.page.waitForTimeout(300);
  check(!(await A.page.$(".pvfilerow")) && /No file matches/.test(await A.page.innerText("#pvMBody")), "…and its search narrows them");
  await A.page.fill("#pvMQ", "");
  await A.page.click('[data-tab="chat"]');
  await X.page.click("#pvName");
  await X.page.fill("#mvLayer #pvNewName", "Family plans"); await X.page.click("#mvLayer #pvNameGo");
  await A.page.waitForFunction(() => document.querySelector("#pvName b")?.textContent === "Family plans", null, { timeout: 20000 }).then(() => ok("chat: anyone in it renames it, and everyone sees the new name"), () => bad("chat: the new name didn't reach the other phone"));
  check(await X.page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), "…and the page itself doesn't scroll (only the messages do)");
  // a voice note (Chromium's fake microphone)
  await X.page.click("#pvMic");
  await X.page.waitForSelector("#mvLayer #micOk", { timeout: 5000 }).then(() => ok("voice notes: why the microphone, said once before Android asks"), () => bad("voice notes: no reason shown before the microphone"));
  await X.page.click("#mvLayer #micOk");
  await X.page.waitForSelector("#pvRec:not([hidden])", { timeout: 10000 }).then(() => ok("voice notes: 🎤 records, with a timer"), () => bad("voice notes: recording didn't start"));
  await X.page.waitForTimeout(2200);
  await X.page.click("#pvRecGo");
  await X.page.waitForSelector(".pvm.me .pvvoice", { timeout: 30000 }).then(() => ok("…Send puts it in the chat"), () => bad("voice notes: the note didn't appear"));
  await A.page.waitForSelector(".pvm.them .pvvoice", { timeout: 30000 });
  await A.page.click(".pvm.them .pvvoice");
  await A.page.waitForSelector(".pvvoice.on", { timeout: 20000 }).then(() => ok("…and it plays on the other phone"), () => bad("voice notes: it didn't play"));
  await A.page.click('[data-tab="photos"]'); await A.page.waitForSelector("#pvMBody", { timeout: 10000 }).catch(() => {});
  check(/Photos and videos · 0/i.test(await A.page.innerText("#pvMBody").catch(() => "")) && /Files · 1/i.test(await A.page.innerText("#pvMBody").catch(() => "")), "…a document is under Files, voice notes stay in the chat, and neither is among Photos and videos");
  await A.page.click('[data-tab="chat"]');
  await A.page.click("#pvClose");
});

  // the owner's activity log (9 Dec 2026): a photo at the open and what was done, read back from "Drive"
await part("activity log", () => ({ A, X }), async () => {
  await A.page.evaluate(() => { location.hash = "#/settings"; });   // the same open (a reload would be a new one)
  await A.page.waitForTimeout(600);
  // Private space: hidden until the version in About is tapped 7 times (11 Dec 2026); the Activity log is always listed (24 Dec 2026)
  await A.page.evaluate(() => { localStorage.removeItem("av.admin.more"); location.hash = "#/settings/admin"; });
  await A.page.waitForSelector("#adCard", { timeout: 30000 }); await A.page.waitForTimeout(400);
  check(!!(await A.page.$("#acOpen")) && !(await A.page.$('#adCard a[href="#/settings/admin/pv"]')), "Admin lists the Activity log, and hides Private space at first");
  await A.page.evaluate(() => { location.hash = "#/settings/about"; });
  await A.page.waitForSelector("#abVer", { timeout: 10000 });
  for (let i = 0; i < 7; i++) await A.page.click("#abVer");
  await A.page.evaluate(() => { location.hash = "#/settings/admin"; });
  await A.page.waitForSelector('#adCard a[href="#/settings/admin/pv"]', { timeout: 30000 }).then(() => ok("…7 taps on the version show Private space"), () => bad("7 taps didn't show Private space in Admin"));
  await A.page.click("#acOpen");
  await A.page.waitForSelector(".acrow", { timeout: 30000 }).then(async () => ok(`activity log: the opens are listed (${(await A.page.$$(".acrow")).length})`), async () => bad(`activity log: nothing listed (${(await A.page.locator("#main").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 200)})`));
  await A.page.click('.acrow:has-text("going on now")');
  await A.page.waitForSelector("#acView .acev", { timeout: 30000 }).catch(() => {});
  const actText = await A.page.innerText("#acView").catch(() => "");
  check(!!(await A.page.$("#acView img.acphoto")), "…this open has its front-camera photo");
  check(/Private space: opened/.test(actText) && /Private space: opened the chat "Plans"/.test(actText) && /Private space: sent a view-once photo/.test(actText) && /Opened Settings/.test(actText), "…and what was done, private space included as actions");
  if (!/Private space: sent a view-once photo/.test(actText)) { console.error(`  log: ${actText.replace(/\s+/g, " ").slice(0, 900)}`); console.error("  console:\n    " + consoleLines.filter((l) => l.startsWith("device 1") && /activity: (saved|sealed|couldn't)/.test(l)).slice(-40).join("\n    ")); }
  check(!/hi back|second chat|typing something|hello doc/.test(actText), "…never what was said in the private space");
  check(!(await A.page.$("#acView #acDel")), "…the open going on now can't be deleted from under itself");
  await A.page.click("#acView #cx");
  await X.page.goto(`${BASE}/#/activity`);
  await X.page.waitForSelector("#main .card", { timeout: 15000 }).catch(() => {});
  check(/Only for the app's owner/.test(await X.page.innerText("#main").catch(() => "")) && !(await X.page.$(".acrow")), "activity log: not for anyone else");
});

  // the fresh start (10 Dec 2026): a private space made before it is emptied once, everywhere
await part("private space: fresh start", () => ({ A, home, owner, intr, denied, xHome, famHome, fnAs }), async () => {
  await A.page.evaluate(async () => { window.__pvOld(); await window.__pvFresh(); });
  let pvLeft = 1;
  for (let i = 0; i < 30 && pvLeft; i++) { await A.page.waitForTimeout(500); pvLeft = ((await api(`${FS}/homes?pageSize=100`)).body?.documents ?? []).filter((d) => d.fields?.members?.mapValue?.fields?.["intruder-uid"] && d.fields?.members?.mapValue?.fields?.[OWNER_UID] && !d.name.endsWith(famHome)).length; }
  check(pvLeft === 0, "fresh start: every chat the owner made is emptied, the others taken out");
  await A.page.goto(`${BASE}/#/settings/admin/pv`);
  await A.page.waitForSelector("#pvStart", { timeout: 30000 }).then(() => ok("…and the owner's space is gone: Admin offers to start it again"), () => bad("fresh start: the owner's space is still there"));
  // Storage cap: a home marked full by the daily job can't add records, only remove them
  await api(`${FS}/homes/${xHome}?updateMask.fieldPaths=full`, { method: "PATCH", body: JSON.stringify({ fields: { full: { booleanValue: true } } }) });
  const rec = { fields: { iv: { stringValue: "AAAAAAAAAAAAAAAA" }, ct: { stringValue: "abc" }, by: { stringValue: "intruder-uid" }, at: { timestampValue: new Date().toISOString() } } };
  await denied("a home over the storage cap can't add records", api(`${FS}/homes/${xHome}/txns?documentId=capx`, { method: "POST", body: JSON.stringify(rec) }, intr));
  // the Phase 2 review's fixes (23 Dec 2026)
  const cm = (writes, tok) => api(`${FS}:commit`, { method: "POST", body: JSON.stringify({ writes }) }, tok), DOCS = `projects/${PROJECT}/databases/(default)/documents`;
  const capPut = (path, extra = {}) => ({ update: { name: `${DOCS}/${path}`, fields: { iv: { stringValue: "AAAAAAAAAAAAAAAA" }, ct: { stringValue: "abc" }, by: { stringValue: "intruder-uid" }, ...extra } }, updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }] });
  await denied("…not even one already marked deleted (that went round the cap)", cm([capPut(`homes/${xHome}/txns/capdel`, { del: { booleanValue: true } })], intr));
  await api(`${FS}/homes/${xHome}?updateMask.fieldPaths=full`, { method: "PATCH", body: JSON.stringify({ fields: { full: { booleanValue: false } } }) });
  check((await cm([capPut(`homes/${xHome}/txns/capok`)], intr)).status === 200, "…under the cap a record saves (the same write)");
  { // someone taken out of a family can't come back with an invite they still hold, until they're asked again
    const T = (ms) => ({ timestampValue: new Date(Date.now() + ms).toISOString() }), fam = "rejoinhome0001";
    const seed = (removed) => cm([{ update: { name: `${DOCS}/homes/${fam}`, fields: { members: { mapValue: { fields: { "visitor-uid": { stringValue: "owner" } } } }, schema: { integerValue: "1" }, created: T(0), ...(removed ? { removed: { mapValue: { fields: { "intruder-uid": { booleanValue: true } } } } } : {}) } } },
      { update: { name: `${DOCS}/invites/rejoininvite01`, fields: { home: { stringValue: fam }, by: { stringValue: "visitor-uid" }, exp: T(5 * 864e5), box: { mapValue: { fields: { iv: { stringValue: "AAAAAAAAAAAAAAAA" }, ct: { stringValue: "abc" } } } } } } }]);
    const join = () => cm([{ update: { name: `${DOCS}/homes/${fam}`, fields: { members: { mapValue: { fields: { "intruder-uid": { stringValue: "member" } } } }, invite: { stringValue: "rejoininvite01" } } }, updateMask: { fieldPaths: ["members.`intruder-uid`", "invite"] }, currentDocument: { exists: true } }], intr);
    await seed(true); await denied("someone taken out can't rejoin with an old invite", join());
    await seed(false); check((await join()).status === 200, "…asked again, the invite works");
    await api(`${FS}/homes/${fam}`, { method: "DELETE" }); await api(`${FS}/invites/rejoininvite01`, { method: "DELETE" });
  }
  const big = { iv: { stringValue: "AAAAAAAAAAAAAAAA" }, ct: { stringValue: "a".repeat(30000) } };
  await denied("a request can't carry a huge box", cm([{ update: { name: `${DOCS}/requests/bigrequest0001`, fields: { from: { stringValue: "intruder-uid" }, to: { stringValue: "visitor-uid" }, kind: { stringValue: "loan" }, ref: { stringValue: "x" }, epk: { stringValue: "k" }, box: { mapValue: { fields: big } } } }, updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }] }], intr));
  // Deleting an account removes everything of theirs, and nothing of anyone else's
  const del0 = await fnAs("deleteAccount", intr, {});
  check(del0.status === 400 || del0.body?.error?.status === "INVALID_ARGUMENT", "deleting an account needs the typed confirmation");
  const del = await fnAs("deleteAccount", intr, { confirm: "DELETE" });
  check(del.body?.result?.ok === true, `an account deletes itself (${JSON.stringify(del.body).slice(0, 120)})`);
  check((await api(`${FS}/homes/${xHome}`)).status === 404 && (await api(`${FS}/homes/${xHome}/keys/intruder-uid`)).status === 404 && (await api(`${FS}/users/intruder-uid`)).status === 404 && (await api(`${FS}/entitlements/intruder-uid`)).status === 404, "…its home, key, account record and purchases record are gone");
  { // …and everything else that named them (approved, 13 Dec 2026)
    const all = async (c) => ((await api(`${FS}/${c}?pageSize=300`)).body?.documents ?? []);
    const str = (d, k) => d.fields?.[k]?.stringValue;
    const reqs = (await all("requests")).filter((d) => str(d, "from") === "intruder-uid" || str(d, "to") === "intruder-uid");
    const shares = (await all("loanShares")).filter((d) => str(d, "owner") === "intruder-uid" || d.fields?.viewers?.mapValue?.fields?.["intruder-uid"]);
    const rest = [];
    for (const c of ["pubkeys", "pushTokens", "lookups", "aiAccess", "aiUsage", "seen", "priceWatch"]) if ((await api(`${FS}/${c}/intruder-uid`)).status !== 404) rest.push(c);
    check(!reqs.length && !shares.length && !rest.length, `…and nothing else names them: requests ${reqs.length}, shared loans ${shares.length}, left: ${rest.join(", ") || "none"}`); }
  check((await api(`${FS}/homes/${home}`)).status === 200, "…and the owner's home is untouched");
  const ownRead = await api(`${FS}/homes/${home}`, {}, owner);
  check(ownRead.status === 200, `rules: the owner can read their home (HTTP ${ownRead.status})`);
});

await part("opening at once", () => ({ A, B }), async () => {
  /* Approved mockup, 23 Dec 2026: device 2 opens on what it has while the cloud is slow, says so, then catches up */
  await A.page.goto(`${BASE}/#/`); await A.page.waitForFunction(() => window.__avPut);
  await B.page.goto(`${BASE}/#/`); await B.page.waitForTimeout(6000);   // its saved copy is written
  await B.ctx.addInitScript(() => { window.AV_SLOW = 9000; });
  await A.page.evaluate(() => window.__avPut("txns", { id: "whileaway", type: "expense", amount: 4321, date: "2026-12-01", note: "added while device 2 was away" }));
  await A.page.waitForTimeout(1500);
  const t0 = Date.now();
  await B.page.reload(); await unlockWithPass(B.page, PASS2);
  await B.page.waitForSelector("#lock", { state: "detached", timeout: 30000 });
  const openedIn = Date.now() - t0, has = () => B.page.evaluate(() => S.data.txns.some((t) => t.id === "whileaway")), many = await B.page.evaluate(() => S.data.txns.length);
  const line = await B.page.waitForFunction(() => /^Updating…/.test(document.querySelector("#syncLine")?.innerText ?? ""), null, { timeout: 5000 }).then(() => B.page.innerText("#syncLine"), () => "");
  check(many > 0 && !(await has()) && !!line, `device 2 opens on its own ${many} entries before the cloud answers (${openedIn} ms), and says "${line}"`);
  await B.page.waitForFunction(() => S.data.txns.some((t) => t.id === "whileaway"), null, { timeout: 30000 });
  await B.page.waitForFunction(() => document.querySelector("#syncLine")?.hidden, null, { timeout: 15000 }).then(() => ok("…then what was added elsewhere arrives and the line goes"), () => bad("the Updating line stayed"));
  /* the first page has the latest amounts (28 Dec 2026). The cloud here answers 2.5 seconds late, longer than the first page
     waits: what was added elsewhere is there from the start only because it's asked for while the lock is on screen. */
  await A.page.waitForTimeout(6000);
  await A.page.evaluate(() => localStorage.setItem("t.slow", "2500"));
  await A.page.goto("about:blank");
  await B.page.evaluate(() => window.__avPut("txns", { id: "whilelocked", type: "expense", amount: 1234, date: "2026-12-02", note: "added while device 1 was locked" }));
  await B.page.waitForTimeout(1500);
  const asked = await (async () => { await A.page.goto(`${BASE}/#/money/activity`); await A.page.waitForSelector("#lk_p", { timeout: 30000 }); await A.page.waitForTimeout(5000); return Date.now(); })();
  await unlockWithPass(A.page, PASS2);
  const first = await A.page.waitForFunction(() => document.querySelector("#lock") || typeof S !== "object" || !S.data ? null : { got: S.data.txns.some((t) => t.id === "whilelocked") }, null, { timeout: 30000, polling: 20 }).then((h) => h.jsonValue());
  check(first.got, `what was added on another device is on the first page (${Date.now() - asked} ms after unlocking began)`);
});

await part("signing out empties the device", () => ({ A, B, X, C }), async () => {
  /* Phase 2 review (23 Dec 2026): signing out also removes Firestore's own encrypted copy, not only this device's keys */
  const kept = () => B.page.evaluate(async () => {
    let n = 0;
    for (const { name } of await indexedDB.databases()) {
      if (!name?.startsWith("firestore/")) continue;
      const db = await new Promise((r, j) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
      const c = [...db.objectStoreNames].find((x) => /^remoteDocuments/.test(x));
      if (c) n += await new Promise((r) => { const q = db.transaction(c).objectStore(c).count(); q.onsuccess = () => r(q.result); });
      db.close();
    }
    return n;
  });
  await B.page.goto(`${BASE}/#/settings/sec`);
  await B.page.waitForSelector("#secOut", { timeout: 30000 });
  const before = await kept();
  await B.page.click("#secOut"); await B.page.click("#secOut");
  await B.page.waitForSelector("#lk_g", { timeout: 30000 });
  let after = await kept();   // the button shows while the page is still starting
  for (let i = 0; i < 20 && after; i++) { await B.page.waitForTimeout(500); after = await kept(); }
  check(before > 0 && after === 0, `device 2 signed out: its encrypted copy is gone (${before} records before, ${after} after)`);
});

for (const d of [A, B, C, X]) await d?.ctx.close().catch(() => {});
await browser.close();
const unclassifiedLines = consoleLines.filter((l) => /not classified as money/.test(l));
if (unclassifiedLines.length) bad(`number fields saved that aren't classified as money or not:\n  ${unclassifiedLines.join("\n  ")}`);
if (pageErrors.length) bad(`errors on the pages:\n  ${pageErrors.join("\n  ")}`);
console.log(failed ? `cloud: ${failed} check(s) failed` : "cloud: all passed");
process.exit(failed ? 1 : 0);
