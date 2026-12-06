// Health report (7 Dec 2026, approved layout): how the live app is doing over the last 7 days, read with the deploy
// service account. Prints counts and scrubbed error messages only: never records, names, amounts, emails or user IDs
// (the repo is public, so this log is too).
//   GOOGLE_APPLICATION_CREDENTIALS=sa.json node scripts/health.mjs [days]
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

const P = "akhila-vrutta", DAYS = Math.max(1, Math.min(30, Number(process.argv[2]) || 7));
const sa = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, "utf8"));
const end = new Date(), start = new Date(end.getTime() - DAYS * 864e5);
const IST = (d) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const day = (d) => new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
const n = (x) => Math.round(x).toLocaleString("en-IN");
// no emails, long numbers, user IDs, tokens or addresses of documents
const scrub = (s, max = 110) => String(s ?? "").replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "@").replace(/\b[A-Za-z0-9]{20,}\b/g, "…").replace(/\d{4,}/g, "#")
  .replace(/(homes|users|invites|entitlements)\/[^\s/"']+/g, "$1/…").replace(/\s+/g, " ").trim().slice(0, max);

async function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "RS256", typ: "JWT" }), body = b64({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/cloud-platform", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 });
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(sa.private_key, "base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${head}.${body}.${sig}` });
  const j = await r.json();
  if (!j.access_token) throw new Error("couldn't sign in as the service account");
  return j.access_token;
}
const T = await token();
async function call(url, body) {
  const r = await fetch(url, { method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${T}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`${r.status} ${scrub(j?.error?.message ?? "", 160)}`), { status: r.status });
  return j;
}
const missing = new Set();
const why = (e, role) => { if (e.status === 403) { missing.add(role); return `can't read (needs the role ${role})`; } return `couldn't read: ${e.message}`; };

let build = "?";
try { build = (await (await fetch(`https://kp-${P}.web.app/config.js`)).text()).match(/build["']?\s*:\s*["']([\w.-]+)/)?.[1] ?? "?"; } catch { /* the site is checked elsewhere */ }
console.log(`Akhila Vrutta health · last ${DAYS} days (${day(start)} – ${day(end)}) · live build ${build}\n`);

/* ---------- app errors (what Settings › Admin › Errors shows) ---------- */
{
  const v = (f) => f?.stringValue ?? f?.integerValue ?? f?.timestampValue ?? "";
  try {
    const docs = (await call(`https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents/errors?pageSize=300`)).documents ?? [];
    const all = docs.map((d) => ({ msg: v(d.fields.msg), page: v(d.fields.page), plat: v(d.fields.plat), ver: v(d.fields.ver), n: Number(v(d.fields.n) || 1), people: d.fields.who?.arrayValue?.values?.length ?? 0, last: v(d.fields.last) }));
    const recent = all.filter((e) => e.last && new Date(e.last) >= start).sort((a, b) => b.n - a.n);
    console.log(`App errors (Admin › Errors)   ${recent.length} kinds in these days, ${n(recent.reduce((s, e) => s + e.n, 0))} times · ${all.length} kinds kept in all`);
    for (const e of recent.slice(0, 15)) console.log(`  ${String(e.n).padStart(3)}×  ${scrub(e.msg, 70).padEnd(70)}  ${(e.page || "-").padEnd(14)} ${e.plat} ${e.ver} · ${e.people} ${e.people === 1 ? "person" : "people"} · last ${IST(e.last)}`);
    if (!recent.length) console.log("  none");
  } catch (e) { console.log(`App errors: ${why(e, "Cloud Datastore Viewer")}`); }
  try {
    const t = (await call(`https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents/jobStatus/trash`)).fields ?? {};
    console.log(`  daily clean-up: last run ${t.at ? IST(v(t.at)) : "?"}${t.removed ? ` · removed ${n(Number(v(t.removed)))}` : ""}${Number(v(t.failed)) ? ` · ${n(Number(v(t.failed)))} failed` : ""}`);
  } catch { /* not there yet */ }
}

/* ---------- Cloud Monitoring ---------- */
async function series(type, groupBy = [], aligner = "ALIGN_SUM", period = 86400) {
  const q = new URLSearchParams({ filter: `metric.type = "${type}"`, "interval.startTime": start.toISOString(), "interval.endTime": end.toISOString(),
    "aggregation.alignmentPeriod": `${period}s`, "aggregation.perSeriesAligner": aligner, "aggregation.crossSeriesReducer": aligner === "ALIGN_SUM" ? "REDUCE_SUM" : "REDUCE_MAX" });
  for (const g of groupBy) q.append("aggregation.groupByFields", g);
  return (await call(`https://monitoring.googleapis.com/v3/projects/${P}/timeSeries?${q}`)).timeSeries ?? [];
}
const val = (p) => Number(p.value.int64Value ?? p.value.doubleValue ?? 0);
const total = (ts) => ts.reduce((s, x) => s + x.points.reduce((a, p) => a + val(p), 0), 0);
async function descriptors(prefix) {
  return ((await call(`https://monitoring.googleapis.com/v3/projects/${P}/metricDescriptors?filter=${encodeURIComponent(`metric.type = starts_with("${prefix}")`)}`)).metricDescriptors ?? []);
}

console.log("");
try {
  const ds = await descriptors("firestore.googleapis.com/document/");
  const pick = (w) => ds.find((x) => new RegExp(`/${w}_(ops_)?count$`).test(x.type))?.type;
  const kinds = [["reads", pick("read")], ["writes", pick("write")], ["deletes", pick("delete")]].filter(([, t]) => t);
  const per = {};
  for (const [k, t] of kinds) {
    const byDay = new Map();
    for (const s of await series(t)) for (const p of s.points) byDay.set(p.interval.endTime.slice(0, 10), (byDay.get(p.interval.endTime.slice(0, 10)) ?? 0) + val(p));
    per[k] = byDay;
  }
  const days = [...new Set(Object.values(per).flatMap((m) => [...m.keys()]))].sort();
  const busiest = days.reduce((b, d) => ((per.reads?.get(d) ?? 0) > (per.reads?.get(b) ?? -1) ? d : b), days[0]);
  const avg = (k) => (per[k] && days.length ? [...per[k].values()].reduce((a, b) => a + b, 0) / days.length : 0);
  console.log(`Firestore                  ${"reads".padStart(9)} ${"writes".padStart(9)} ${"deletes".padStart(9)}`);
  console.log(`  per day (average)        ${n(avg("reads")).padStart(9)} ${n(avg("writes")).padStart(9)} ${n(avg("deletes")).padStart(9)}`);
  if (busiest) console.log(`  busiest day (${day(busiest)})`.padEnd(27) + `${n(per.reads?.get(busiest) ?? 0).padStart(9)} ${n(per.writes?.get(busiest) ?? 0).padStart(9)} ${n(per.deletes?.get(busiest) ?? 0).padStart(9)}`);
  console.log(`  free limit per day       ${"50,000".padStart(9)} ${"20,000".padStart(9)} ${"20,000".padStart(9)}   → ${avg("reads") < 25000 && avg("writes") < 10000 ? "well inside" : avg("reads") < 50000 ? "inside, watch it" : "over the free limit"}`);
} catch (e) { console.log(`Firestore usage: ${why(e, "Monitoring Viewer")}`); }

console.log("");
try {
  const req = await series("run.googleapis.com/request_count", ["resource.label.service_name", "metric.label.response_code_class"]);
  const fn = new Map();
  for (const s of req) {
    const name = s.resource.labels.service_name, cls = s.metric.labels.response_code_class, c = s.points.reduce((a, p) => a + val(p), 0);
    const f = fn.get(name) ?? { calls: 0, err: 0 }; f.calls += c; if (cls === "5xx") f.err += c; fn.set(name, f);
  }
  let lat = new Map();
  try {
    for (const s of await series("run.googleapis.com/request_latencies", ["resource.label.service_name"], "ALIGN_PERCENTILE_95", DAYS * 86400)) lat.set(s.resource.labels.service_name, Math.max(...s.points.map(val)));
  } catch { lat = new Map(); }
  console.log(`Cloud functions            ${"calls".padStart(7)} ${"errors".padStart(7)}  slow (95%)`);
  for (const [k, f] of [...fn].sort((a, b) => b[1].calls - a[1].calls)) console.log(`  ${k.padEnd(24)} ${n(f.calls).padStart(7)} ${n(f.err).padStart(7)}  ${lat.has(k) ? `${(lat.get(k) / 1000).toFixed(1)} s` : "–"}`);
  if (!fn.size) console.log("  no calls");
} catch (e) { console.log(`Cloud functions: ${why(e, "Monitoring Viewer")}`); }

try {
  const filter = `severity>=ERROR AND (resource.type="cloud_run_revision" OR resource.type="cloud_function") AND timestamp>="${start.toISOString()}"`;
  const ents = (await call("https://logging.googleapis.com/v2/entries:list", { resourceNames: [`projects/${P}`], filter, orderBy: "timestamp desc", pageSize: 300 })).entries ?? [];
  const g = new Map();
  for (const e of ents) {
    const svc = e.resource?.labels?.service_name ?? e.resource?.labels?.function_name ?? "?";
    const msg = scrub(e.textPayload ?? e.jsonPayload?.message ?? e.protoPayload?.status?.message ?? "(no message)", 90);
    const k = `${svc}|${msg}`, x = g.get(k) ?? { svc, msg, c: 0, last: e.timestamp }; x.c++; g.set(k, x);
  }
  console.log(`  function errors in the logs: ${ents.length ? `${ents.length}${ents.length === 300 ? "+" : ""}` : "none"}`);
  for (const x of [...g.values()].sort((a, b) => b.c - a.c).slice(0, 10)) console.log(`    ${String(x.c).padStart(3)}×  ${x.svc.padEnd(18)} ${x.msg}  (last ${IST(x.last)})`);
} catch (e) { console.log(`  function errors: ${why(e, "Logs Viewer")}`); }

/* App Check and Hosting: whichever of their metrics the project has */
for (const [title, prefix] of [["App Check", "firebaseappcheck.googleapis.com/"], ["Website (Hosting)", "firebasehosting.googleapis.com/"]]) {
  console.log("");
  try {
    const ds = (await descriptors(prefix)).filter((d) => d.metricKind === "DELTA" && /INT64|DOUBLE/.test(d.valueType));
    if (!ds.length) { console.log(`${title}: no figures recorded`); continue; }
    console.log(title);
    for (const d of ds.slice(0, 6)) {
      const labels = (d.labels ?? []).map((l) => l.key).filter((k) => /result|verdict|status|code|service|outcome|app/i.test(k)).slice(0, 2);
      const ts = await series(d.type, labels.map((l) => `metric.label.${l}`));
      const tot = total(ts); if (!tot) continue;
      const nice = d.type.replace(prefix, "").replace(/_/g, " ");
      const parts = labels.length ? ts.map((s) => `${labels.map((l) => scrub(s.metric.labels?.[l] ?? "-", 30)).join("/")} ${/bytes/.test(d.type) ? `${(total([s]) / 1e9).toFixed(2)} GB` : n(total([s]))}`).join(" · ") : (/bytes/.test(d.type) ? `${(tot / 1e9).toFixed(2)} GB` : n(tot));
      console.log(`  ${nice}: ${parts}`);
    }
  } catch (e) { console.log(`${title}: ${why(e, "Monitoring Viewer")}`); }
}

if (missing.size) console.log(`\nTo see everything, add these read-only roles to ${sa.client_email.replace(/^[^@]+/, "the deploy service account")} in Google Cloud › IAM: ${[...missing].join(", ")}.`);
