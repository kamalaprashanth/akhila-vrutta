// The page checks again on the days that have broken them: the 1st of next month and this month's last day
// (1 Dec 2026: three checks failed only because the month had turned). Run before a release, as part of CI.
//   node scripts/test-dates.mjs [--day next1|last] [e2e args…]   --day: only that one (CI runs each as its own job, side by
//   side with the usual checks: one after the other they made a release wait 45 minutes, 29 Dec 2026)
import { spawnSync } from "node:child_process";

const t = new Date(), p = (n) => String(n).padStart(2, "0");
const next1 = new Date(t.getFullYear(), t.getMonth() + 1, 1), last = new Date(t.getFullYear(), t.getMonth() + 1, 0);
const fmt = (d) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
// To save Actions minutes, CI runs these only in a month's last 6 days, before the month turns (AV_DATES=1: always).
if (process.env.CI && !process.env.AV_DATES && last.getDate() - t.getDate() > 5) {
  console.log(`test-dates: skipped (${last.getDate() - t.getDate()} days to the month's end; they run in its last 6 days)`);
  process.exit(0);
}
const args = process.argv.slice(2), di = args.indexOf("--day"), only = di >= 0 ? args.splice(di, 2)[1] : "";
const days = only === "next1" ? [fmt(next1)] : only === "last" ? [fmt(last)] : [fmt(next1), fmt(last)];
const bad = [];
for (const day of days) {
  console.log(`\n=== page checks on ${day} ===`);
  const r = spawnSync("npm", ["run", "-s", "test:e2e", "--", ...args], { stdio: "inherit", env: { ...process.env, AV_TODAY: day, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import ./tests/e2e/clock.mjs`.trim() } });
  if (r.status !== 0) bad.push(day);   // the other day is still checked, so everything to fix shows at once
}
if (bad.length) { console.error(`page checks failed on ${bad.join(" and ")}`); process.exit(1); }
console.log("\ntest-dates: the page checks pass on the 1st and the last day of the month");
