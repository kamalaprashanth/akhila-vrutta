// The page checks again on the days that have broken them: the 1st of next month and this month's last day
// (1 Dec 2026: three checks failed only because the month had turned). Run before a release, as part of CI.
import { spawnSync } from "node:child_process";

const t = new Date(), p = (n) => String(n).padStart(2, "0");
const next1 = new Date(t.getFullYear(), t.getMonth() + 1, 1), last = new Date(t.getFullYear(), t.getMonth() + 1, 0);
const fmt = (d) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
// To save Actions minutes, CI runs these only in a month's last 6 days, before the month turns (AV_DATES=1: always).
if (process.env.CI && !process.env.AV_DATES && last.getDate() - t.getDate() > 5) {
  console.log(`test-dates: skipped (${last.getDate() - t.getDate()} days to the month's end; they run in its last 6 days)`);
  process.exit(0);
}
const bad = [];
for (const day of [fmt(next1), fmt(last)]) {
  console.log(`\n=== page checks on ${day} ===`);
  const r = spawnSync("npm", ["run", "-s", "test:e2e", "--", ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, AV_TODAY: day, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import ./tests/e2e/clock.mjs`.trim() } });
  if (r.status !== 0) bad.push(day);   // the other day is still checked, so everything to fix shows at once
}
if (bad.length) { console.error(`page checks failed on ${bad.join(" and ")}`); process.exit(1); }
console.log("\ntest-dates: the page checks pass on the 1st and the last day of the month");
