// Builds dist/: bundles app/main.ts and app/styles.css with esbuild, copies static/,
// and writes dist/config.js from the FIREBASE_WEB_CONFIG variable (the firebaseConfig
// object copied from the Firebase console; JS object syntax is fine).
import { build } from "esbuild";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { resolve } from "node:path";
import { scopeCss } from "./scope-css.mjs";
import { iconsHere, trimIcons } from "./icons-here.mjs";

const out = "dist";
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync("static", out, { recursive: true });

// The Health area: on for the website, off for the Android app (AV_MOBILE) unless AV_HEALTH=1 (a personal build).
const health = (process.env.AV_HEALTH ?? (process.env.AV_MOBILE === "1" ? "0" : "1")) === "1";
// The Android app carries only the icons its own code names; the rest load from the website once and stay on the phone
// (owner's choice, 29 Dec 2026: the app was 12 MB). Its copy has no source map either (5 MB that nothing on a phone reads).
const phone = process.env.AV_MOBILE === "1";
const here = phone ? iconsHere() : null;
const icons = here ? { host: process.env.ICON_HOST || "https://kp-akhila-vrutta.web.app", here: [...here].sort() } : null;
await build({
  entryPoints: { app: "app/main.ts", help: "app/help-public.ts" },
  bundle: true, format: "esm", target: "es2022", minify: true, sourcemap: !phone,
  outdir: out, logLevel: "info", define: { __HEALTH__: String(health), __ICONS__: JSON.stringify(icons) },
  // with Health off, imports of the Health area from elsewhere get its empty stand-in: none of its code ships
  plugins: health ? [] : [{ name: "no-health", setup(b) {
    b.onResolve({ filter: /health\/(index|data)\.ts$/ }, (a) => (a.importer.includes("/modules/health/") ? undefined : { path: resolve("app/modules/health/off.ts") }));
  } }],
});
console.log(`health: ${health ? "on" : "off (the Play Store app)"}`);
if (here) console.log(`icons: ${trimIcons(out, here)} carried in the app, the rest from ${icons.host}`);
await build({ entryPoints: { app: "app/styles.css", sun: "app/sun/sun.css", orbit: "app/orbit/orbit.css" }, bundle: true, external: ["/fonts/*", "/sun/*", "/icons/*"], minify: true, outdir: out, logLevel: "info" });

// The old planner, kept only as the reference the parity tests compare against: built beside the site
// (dist-planner/), never into it, so it is never deployed.
const LEG = "app/modules/money/legacy", REF = "dist-planner";
rmSync(REF, { recursive: true, force: true });
mkdirSync(`${REF}/money`, { recursive: true });
const parts = readdirSync(LEG).filter((f) => f.endsWith(".js")).sort();
writeFileSync(`${REF}/money/legacy.js`, parts.map((f) => `/* ${f} */\n${readFileSync(`${LEG}/${f}`, "utf8")}`).join("\n"));
writeFileSync(`${REF}/money/money.css`, readFileSync(`${LEG}/money.css`, "utf8") + "\n" + readFileSync(`${LEG}/embed.css`, "utf8"));
cpSync("tests/parity/planner.html", `${REF}/money/app.html`);
// Screens rewritten into the app keep the planner's look: its stylesheet, scoped to the money area.
writeFileSync(`${out}/money/mv.css`, scopeCss(readFileSync(`${LEG}/money.css`, "utf8")) + "\n" + readFileSync("app/modules/money/views/mv-fixes.css", "utf8"));

/** Reads `key: "value"` pairs out of a pasted firebaseConfig snippet. */
function parseConfig(text) {
  if (!text || !text.trim()) return null;
  const obj = {};
  for (const m of text.matchAll(/["']?([A-Za-z]+)["']?\s*:\s*["']([^"']*)["']/g)) obj[m[1]] = m[2];
  for (const k of ["apiKey", "projectId", "appId"]) if (!obj[k]) throw new Error(`FIREBASE_WEB_CONFIG is missing ${k}`);
  // Sign-in runs through our own address, so the popup stays on our own address.
  if (process.env.AUTH_DOMAIN) obj.authDomain = process.env.AUTH_DOMAIN;
  return obj;
}

let sha = process.env.GITHUB_SHA ?? "";
if (!sha) { try { sha = execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { sha = "local"; } }
// AV_EMULATORS=1 makes a test build that talks to the local Firebase emulators (never deployed).
const emulators = process.env.AV_EMULATORS === "1"
  ? { auth: "http://127.0.0.1:9099", firestoreHost: "127.0.0.1", firestorePort: 8080, functionsHost: "127.0.0.1", functionsPort: 5001 } : undefined;
const firebase = emulators
  ? { apiKey: "test-api-key", authDomain: "127.0.0.1", projectId: "demo-akhila-vrutta", appId: "test-app" }
  : parseConfig(process.env.FIREBASE_WEB_CONFIG);
// AV_MOBILE=1: the Android app's copy. It carries the Firebase SDK itself (mobile/sdk.mjs puts it in
// /firebase) and signs in with Google through Android, using the project's web OAuth client.
// App Check: APP_CHECK_SITE_KEY (reCAPTCHA Enterprise, the website); ANDROID_APP_ID and ANDROID_API_KEY (the
// Android app, Play Integrity; the key is read from Firebase in CI, never committed).
const androidCheck = process.env.ANDROID_APP_ID && process.env.ANDROID_API_KEY ? { appCheck: { android: { appId: process.env.ANDROID_APP_ID, apiKey: process.env.ANDROID_API_KEY } } } : {};
const webCheck = process.env.APP_CHECK_SITE_KEY ? { appCheck: { siteKey: process.env.APP_CHECK_SITE_KEY } } : {};
const mobile = process.env.AV_MOBILE === "1" ? { sdkBase: "/firebase", googleClientId: process.env.GOOGLE_WEB_CLIENT_ID || "", ...androidCheck }
  // AV_SELF_SDK=1: the site carries the SDK too (scripts/firebase-sdk.mjs copies it in), so no outside scripts load
  : process.env.AV_SELF_SDK === "1" ? { sdkBase: "/firebase", ...webCheck } : { ...webCheck };
const cfg = { firebase, build: sha.slice(0, 7) || "local", built: new Date().toISOString().slice(0, 10), ...mobile, ...(emulators ? { emulators } : {}) };
writeFileSync(`${out}/config.js`, `window.AV_CONFIG=${JSON.stringify(cfg)};\n`);
console.log(firebase ? `config: project ${firebase.projectId}` : "config: no Firebase (local build)");
