// Runs any page check with the look before Sunrise, which people can still go back to (Settings › Look; the new look is
// everyone's since 25 Dec 2026). A check that sets av.look itself still has its way: this only fills in when nothing is kept.
import { chromium } from "playwright";
const real = chromium.launch.bind(chromium);
chromium.launch = async (...a) => {
  const b = await real(...a), make = b.newContext.bind(b);
  b.newContext = async (...o) => {
    const c = await make(...o);
    await c.addInitScript(() => { try { if (!localStorage.getItem("av.look")) localStorage.setItem("av.look", '{"on":false}'); } catch { /* no storage on this page */ } });
    return c;
  };
  b.newPage = async (...o) => (await b.newContext(...o)).newPage();
  return b;
};
