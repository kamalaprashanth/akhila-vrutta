// Runs any page check with the new look switched on (redesign, Part 2, 24 Dec 2026):
//   node scripts/e2e.mjs --sun txflow …     (or: node --import ./tests/e2e/_sun.mjs tests/e2e/txflow.mjs)
// The checks tap and type as before, so what works in today's look is shown to work in the new one. Many of them use a small
// page of their own without the app's shell: the look and the cards are put on it here, as main.ts does.
import { chromium } from "playwright";
import { build } from "esbuild";
const js = (await build({ stdin: { resolveDir: ".", loader: "ts", contents: `
  import { installLook } from "./app/core/look.ts"; import { gather, installGroups, onSky } from "./app/sun/group.ts"; import { ownTile } from "./app/sun/own.ts"; void ownTile;
  if (!localStorage.getItem("av.look")) localStorage.setItem("av.look", JSON.stringify({ on: true, sky: "dawn", color: "rose", city: "blr", calm: false }));
  if (location.protocol.startsWith("http")) {
    const w = setInterval(() => { if (document.documentElement) { clearInterval(w); document.documentElement.classList.add("sun"); } }, 0); document.documentElement?.classList.add("sun");
    document.addEventListener("DOMContentLoaded", () => {
      if (document.getElementById("nav")) return;   // the real shell does it itself
      const mod = () => { document.body.dataset.mod = location.hash.split("/")[1] || document.body.dataset.mod || "money"; document.body.classList.toggle("onsky", onSky(document.body.dataset.mod)); };
      if (innerWidth >= 900 && !document.querySelector(".top")) { const t = document.createElement("div"); t.style.height = "72px"; document.body.prepend(t); }   // the header's place: on a laptop Search and Add sit in it
      mod(); addEventListener("hashchange", mod); installLook(); installGroups();
      const box = setInterval(() => { if (document.querySelector("#moneyView, #main > *")) { clearInterval(box); gather(); } }, 20);
    });
    addEventListener("load", () => { window.__SUN = () => document.documentElement.classList.contains("sun") && !!document.querySelector(".s-sec,.s-card,.s-bar,.s-home"); });
  }` }, bundle: true, format: "iife", write: false, target: "es2022" })).outputFiles[0].text;
const real = chromium.launch.bind(chromium);
let seen = 0;
chromium.launch = async (...a) => {
  const b = await real(...a), make = b.newContext.bind(b);
  b.newContext = async (...o) => {
    const c = await make(...o); await c.addInitScript(js);
    const shut = c.close.bind(c); c.close = async (...x) => { for (const p of c.pages()) if (await p.evaluate(() => window.__SUN?.()).catch(() => false)) seen++; return shut(...x); };
    return c;
  };
  b.newPage = async (...o) => (await b.newContext(...o)).newPage();
  const shutB = b.close.bind(b); b.close = async (...x) => { for (const c of b.contexts()) await c.close().catch(() => {}); return shutB(...x); };
  return b;
};
// a check that never showed the new look has shown nothing: it must not pass
process.on("exit", (code) => { if (!code && !seen) { console.error("✗ the new look was never on the page"); process.exitCode = 1; } else console.log(`(new look on ${seen} page${seen === 1 ? "" : "s"})`); });
