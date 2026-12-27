// The Play Store app carries no Health area (owner's decision, 2 Dec 2026: Play needs an organisation account for
// health features): checks the app's build (dist/, built with AV_MOBILE=1) has none of its screens, words or route.
// The data's collection names (kept for sync and backups) are the only health words allowed.
import { readFileSync } from "node:fs";

const js = readFileSync(process.argv[2] ?? "dist/app.js", "utf8");
const banned = ["#/health", "Lab report", "lab report", "medicine", "Medicine", "blood pressure", "Is Health medical advice", "health records", 'area:"Health"', "Check-ups", "Prescription", "Discharge summary", "Vaccination record"];
const found = banned.filter((w) => js.includes(w));
if (/claude-copy|clchips/.test(js)) { console.error("✗ the Android app's build has Get help from Claude, which is only for the website"); process.exit(1); }
if (found.length) { console.error(`✗ the Play Store app's build still has Health: ${found.map((w) => JSON.stringify(w)).join(", ")}`); process.exit(1); }
console.log("✓ no Health area in the Play Store app's build");
