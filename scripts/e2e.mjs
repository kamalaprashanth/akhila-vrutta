// The page checks (tests/e2e), each in its own process. Every file runs even when one fails, and the failing ones are
// named at the end (23 Dec 2026: the list stopped at the first failure, hiding the rest).
//   node scripts/e2e.mjs [--part 1/3] [--sun] [names…]   --sun: with the new look on (without it: the look before it). --part: a share of the files, evenly by how long they take (CI runs 3 side by side)
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
/** Seconds each takes, roughly (only for sharing them out; others count as 20). */
const SECONDS = { layout: 330, sunflow: 110, skyflow: 240, dcflow: 86, txflow: 85, detflow: 77, hhflow: 60, hbflow: 160, rcflow: 60, shellflow: 60, catflow: 62, accflow: 58, planflow: 36, insflow: 29, bankflow: 45, claudeflow: 40 };
/** Tools and helpers, not checks. */
const NOT = new Set(["_nh", "_old", "_sun", "clock", "pvlook", "tour"]);
/** These choose the look themselves; the rest are run with the look before it (and again with --sun). */
const OWN = new Set(["sunflow", "iconflow"]);
/** These read the made-up data the four in SEEDS leave in test-results/seed: they run after them, in the same share. */
const LATER = ["skyflow", "shellflow", "phoneflow", "searchflow", "layout"];
const SEEDS = ["hhflow", "hbflow", "dcflow", "hlflow"];
const all = readdirSync("tests/e2e").filter((f) => f.endsWith(".mjs")).map((f) => f.slice(0, -4)).filter((n) => !NOT.has(n));
export function share(names, k, n) {
  const parts = Array.from({ length: n }, () => ({ t: 0, l: [] })), cost = (x) => SECONDS[x] ?? 20, put = (p, x) => { p.l.push(x); p.t += cost(x); };
  for (const x of [...SEEDS, ...LATER]) if (names.includes(x)) put(parts[0], x);   // together
  for (const x of names.filter((y) => !parts[0].l.includes(y)).sort((a, b) => cost(b) - cost(a) || a.localeCompare(b))) put(parts.reduce((a, b) => (b.t < a.t ? b : a)), x);
  return parts[k - 1].l;
}
if (process.argv[1]?.endsWith("e2e.mjs")) {
  const a = process.argv.slice(2), z = a.indexOf("--sun"), sun = z >= 0 && !!a.splice(z, 1), i = a.indexOf("--part"), [k, n] = i >= 0 ? a.splice(i, 2)[1].split("/").map(Number) : [1, 1];
  const list = a.length ? a : share(all, k, n), failed = [];
  for (const x of list) if (!existsSync(`tests/e2e/${x}.mjs`)) { console.error(`no tests/e2e/${x}.mjs`); process.exit(1); }
  for (const x of [...list.filter((y) => !LATER.includes(y)), ...list.filter((y) => LATER.includes(y))]) {
    console.log(`\n── ${x}`);
    const r = spawnSync(process.execPath, [...(sun ? ["--import", "./tests/e2e/_sun.mjs"] : OWN.has(x) ? [] : ["--import", "./tests/e2e/_old.mjs"]), `tests/e2e/${x}.mjs`], { stdio: "inherit", env: process.env, timeout: 600000 });
    if (r.status !== 0) failed.push(x);
  }
  if (failed.length) { console.error(`\n✗ page checks failed: ${failed.join(", ")}`); process.exit(1); }
  console.log(`\npage checks: all ${list.length} passed`);
}
