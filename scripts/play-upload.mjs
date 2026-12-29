// Sends a signed app bundle to Google Play's internal testing and closed testing (Android Publisher API), as the deploy
// service account; the rules are in play.mjs. Used by the release (ci.yml) and, for what had to wait, by play.yml.
//   GOOGLE_APPLICATION_CREDENTIALS=sa.json node scripts/play-upload.mjs <app.aab> <release name, 1.<version code>>
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { send } from "./play.mjs";

const [aab, name = ""] = process.argv.slice(2), code = Number(name.split(".").pop());
if (!aab || !Number.isInteger(code) || code < 1) throw new Error("play-upload.mjs <app.aab> <1.version code>");
const PKG = "in.kp.akhilavrutta";
const sa = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, "utf8"));

/** A token for the Android Publisher API from the service account's key (a signed JWT). */
async function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "RS256", typ: "JWT" }), body = b64({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 });
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(sa.private_key, "base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${head}.${body}.${sig}` });
  const j = await r.json();
  if (!j.access_token) throw new Error(`token: ${JSON.stringify(j)}`);
  return j.access_token;
}
const T = await token(), HOST = "https://androidpublisher.googleapis.com", APP = `/androidpublisher/v3/applications/${PKG}`;
async function ask(method, url, body, type) {
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${T}`, ...(body ? { "Content-Type": type } : {}) }, body }), text = await r.text();
  if (!r.ok) throw Object.assign(new Error(`${method} ${url.replace(HOST + APP, "")}: ${r.status} ${text.slice(0, 600)}`), { status: r.status });
  return text ? JSON.parse(text) : {};
}
const call = (method, path, body) => ask(method, `${HOST}${APP}${path}`, body && JSON.stringify(body), "application/json");
const upload = async (id) => (await ask("POST", `${HOST}/upload${APP}/edits/${id}/bundles?uploadType=media`, readFileSync(aab), "application/octet-stream")).versionCode;

const say = (kind, t) => console.log(`::${kind} title=Google Play::${t}`), x = await send({ call, upload, code, name });
const on = x.tracks.join(" and ");
if (x.why) say("warning", `The closed test didn't take version ${code}: ${x.why.replace(/\s+/g, " ").slice(0, 300)}`);
if (x.r === "sent") say("notice", `Version ${code} is sent to ${on}. Google reviews it for the closed test, then it goes out by itself (with Managed publishing off).`);
else if (x.r === "internal" && x.waits) say("notice", `Version ${code} is on internal testing. The closed test waits: Google is still reviewing an earlier version there (play.yml looks every hour).`);
else if (x.r === "internal") say("notice", `Version ${code} is on internal testing only.`);
else if (x.r === "hand") say("warning", `Version ${code} is on ${on}, waiting: Google wants it sent by hand this time (Publishing overview › Send for review).`);
else if (x.r === "review") say("notice", `Google is still reviewing an earlier version, so version ${code} waits. It's sent by itself when that's done (play.yml looks every hour).`);
else say("notice", `Version ${code} or a newer one is already there.`);
