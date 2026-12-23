// One-off audit (Phase 4, 23 Dec 2026): what Android's own text size setting does to the app's pages. Made-up sample data.
import { execFileSync } from "node:child_process";
import { _android } from "playwright";
const PKG = "in.kp.akhilavrutta", adb = (...a) => execFileSync("adb", a, { encoding: "utf8" }).trim(), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
adb("install", "-r", "-g", process.argv[2]);
const device = (await _android.devices())[0];
for (const scale of ["1.0", "1.3", "2.0"]) for (const density of ["", "540"]) {
  try {
    adb("shell", "settings", "put", "system", "font_scale", scale); adb("shell", "wm", "density", density || "reset"); await sleep(2500);
    adb("shell", "am", "force-stop", PKG); await sleep(1000); adb("shell", "am", "start", "-W", "-n", `${PKG}/.MainActivity`);
    const wv = await device.webView({ pkg: PKG }, { timeout: 60000 }), p = await wv.page(); await p.waitForSelector("#moneyView #view > *", { timeout: 40000 }); await sleep(2500);
    const out = await p.evaluate(async () => { const r = { ua: navigator.userAgent.match(/Chrome\/\d+/)[0], w: innerWidth, h: innerHeight, dpr: devicePixelRatio, pages: {}, big: document.documentElement.classList.contains("big"), ts: document.documentElement.style.getPropertyValue("--ts"), cap: document.documentElement.style.getPropertyValue("--cap") };
      const d = document.createElement("div"); d.style.cssText = "position:absolute;visibility:hidden;font:16px/20px Inter;white-space:nowrap"; d.textContent = "₹1,23,456"; document.body.append(d); r.probe = { css: getComputedStyle(d).fontSize, width: +d.getBoundingClientRect().width.toFixed(1), height: d.getBoundingClientRect().height }; d.remove();
      for (const v of ["home", "accounts", "insights", "activity"]) { window.go(v); await new Promise((x) => setTimeout(x, 900)); const lost = []; for (const e of document.querySelectorAll("#moneyView *")) { const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()); if (!own.length || getComputedStyle(e).textOverflow === "ellipsis") continue; const g = document.createRange(); g.selectNodeContents(e); const q = g.getBoundingClientRect(); if (q.width < 2) continue; let R = 1e9; for (let a = e; a && a !== document.body; a = a.parentElement) { const x = getComputedStyle(a).overflowX; if (/(hidden|clip)/.test(x)) R = Math.min(R, a.getBoundingClientRect().right); if (/(auto|scroll)/.test(x)) { R = Math.min(R, 1e9); break; } } if (q.right > R + 1.5) lost.push(`${e.textContent.trim().slice(0, 24)} by ${Math.round(q.right - R)}`); } r.pages[v] = { lost: lost.slice(0, 6), innerWidth }; }
      return r; });
    console.log(`AUDIT font ${scale} density ${density || "default"} ${JSON.stringify(out)}`);
  } catch (e) { console.log(`AUDIT font ${scale} density ${density} failed ${e.message.split("\n")[0]}`); }
}
process.exit(0);
