/* Admin › Firebase usage (approved mockup, 12 Dec 2026): what the app used each day, read from Google Cloud
   Monitoring with this function's own service account (needs "Monitoring Viewer" on the project). Counts only,
   never anyone's data. Days are Pacific days, as Google's free allowance resets at midnight Pacific time.
   The app works out the price from these counts (app/core/usage.ts); the real bill is in the Firebase console. */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getFirestore } = require("firebase-admin/firestore");

const REGION = "asia-south1";
const PROJECT = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "akhila-vrutta";
const METRICS = {
  reads: "firestore.googleapis.com/document/read_ops_count",
  writes: "firestore.googleapis.com/document/write_ops_count",
  deletes: "firestore.googleapis.com/document/delete_ops_count",
  calls: "run.googleapis.com/request_count",   // the functions run on Cloud Run (2nd gen)
};

/** "2026-12-12" for a time, on the Pacific clock. */
const pacificDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));

/** Hourly points summed into Pacific days: { "2026-12-01": n, ... }. */
function byDay(series) {
  const out = {};
  for (const s of series || []) for (const p of s.points || []) {
    const v = Number(p.value?.int64Value ?? p.value?.doubleValue ?? 0), d = pacificDay(Date.parse(p.interval?.endTime) - 1000);
    out[d] = (out[d] || 0) + v;
  }
  return out;
}

async function token() {
  const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`no service account token (${r.status})`);
  return (await r.json()).access_token;
}
async function series(t, metric, start, end, extra = "") {
  const q = new URLSearchParams({
    filter: `metric.type="${metric}"${extra}`, "interval.startTime": new Date(start).toISOString(), "interval.endTime": new Date(end).toISOString(),
    "aggregation.alignmentPeriod": "3600s", "aggregation.perSeriesAligner": "ALIGN_SUM", "aggregation.crossSeriesReducer": "REDUCE_SUM",
  });
  const r = await fetch(`https://monitoring.googleapis.com/v3/projects/${PROJECT}/timeSeries?${q}`, { headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error?.message || `Cloud Monitoring said ${r.status}`); e.status = r.status; throw e; }
  return j.timeSeries || [];
}

module.exports = ({ OWNER_UID, genuine }) => {
  const adminUsage = onCall({ region: REGION, memory: "256MiB", maxInstances: 1, timeoutSeconds: 60 }, async (req) => {
    if (!req.auth || req.auth.uid !== OWNER_UID.value()) throw new HttpsError("permission-denied", "Only the app's owner can do that.");
    genuine(req);
    const end = Date.now(), start = end - 40 * 864e5;   // this month and enough before it for a weekly average
    const month = pacificDay(end).slice(0, 7);
    const ai = (await getFirestore().doc(`aiMonth/${month}`).get().catch(() => null))?.data() ?? null;
    const out = { at: end, month, days: [], ai: ai ? { asks: ai.asks || 0, inTok: ai.inTok || 0, outTok: ai.outTok || 0, cacheRead: ai.cacheRead || 0, cacheWrite: ai.cacheWrite || 0 } : null, err: "", errCode: "" };
    let t;
    try { t = await token(); } catch { out.err = "Usage is read from Google Cloud Monitoring, which these test servers don't have."; out.errCode = "local"; return out; }
    try {
      const [reads, writes, deletes, calls] = await Promise.all([
        series(t, METRICS.reads, start, end), series(t, METRICS.writes, start, end), series(t, METRICS.deletes, start, end),
        series(t, METRICS.calls, start, end, ' AND resource.type="cloud_run_revision"'),
      ]);
      const r = byDay(reads), w = byDay(writes), d = byDay(deletes), c = byDay(calls);
      const days = new Set([...Object.keys(r), ...Object.keys(w), ...Object.keys(d), ...Object.keys(c)]);
      for (let ms = start; ms <= end; ms += 864e5) days.add(pacificDay(ms));
      out.days = [...days].sort().map((day) => ({ day, reads: r[day] || 0, writes: w[day] || 0, deletes: d[day] || 0, calls: c[day] || 0 }));
    } catch (e) {
      out.errCode = e.status === 403 ? "denied" : "failed";
      out.err = e.status === 403 ? "This app's functions may not read Cloud Monitoring yet." : `Cloud Monitoring: ${String(e.message).slice(0, 200)}`;
    }
    return out;
  });
  return { adminUsage };
};
module.exports._test = { pacificDay, byDay };
