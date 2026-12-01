// Runs the page checks on another day (AV_TODAY=2027-01-01, say): every page the tests open, and these scripts
// themselves, see that day (the clock keeps ticking from it). Loaded before a test with
// NODE_OPTIONS="--import ./tests/e2e/clock.mjs"; scripts/test-dates.mjs runs every page check on the days that
// have broken them before: the 1st of a month (a new month's carry-over and set-aside) and the month's last day.
import { chromium } from "playwright";

const day = process.env.AV_TODAY;
if (day) {
  const at = new Date(`${day}T10:30:00+05:30`).getTime();
  const fake = (T) => {
    const off = T - Date.now(), D = Date;
    class FakeDate extends D {
      constructor(...a) { if (a.length) super(...a); else super(D.now() + off); }
      static now() { return D.now() + off; }
    }
    globalThis.Date = FakeDate;
  };
  fake(at);
  const init = `(${fake.toString()})(${at});`;
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (...a) => {
    const b = await launch(...a);
    const newContext = b.newContext.bind(b), newPage = b.newPage.bind(b);
    b.newContext = async (...o) => { const c = await newContext(...o); await c.addInitScript(init); return c; };
    b.newPage = async (...o) => { const p = await newPage(...o); await p.addInitScript(init); return p; };
    return b;
  };
}
