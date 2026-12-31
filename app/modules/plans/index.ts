/**
 * Settings › Web & family (approved design P-Buy / P-Upgrade, 2 Dec 2026; ₹499 and ₹999, no offer): the two
 * one-time options, paid with Google Play in the Android app; Add Family for ₹500 once you have Web; restoring
 * a purchase. The purchase itself: core/plan.ts.
 */
import type { Module } from "../types.ts";
import { html, raw, toast } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import { isNew } from "../../core/look.ts";
import { newPlan, type PlanView } from "../../orbit/admin.ts";
import { isNative } from "../../core/native.ts";
import { buy, DOC_FREE, plan, playPrices, PRICES, refreshPlan, restore, type Product } from "../../core/plan.ts";

const ICON = "M3 5h18v12H3zM8 21h8M12 17v4";
let rootEl: HTMLElement | null = null, busy = false, prices: Record<Product, string> = PRICES, asked = false;

const tick = (t: string, s = ""): string => html`<div class="pnown">✓ ${t}${raw(s ? html`<span>${s}</span>` : "")}</div>`;
const buyBtn = (p: Product, label: string, pri: boolean): string => isNative()
  ? html`<button type="button" class="btn ${pri ? "pri" : ""} pnbuy" data-buy="${p}" ${busy ? "disabled" : ""}>${label} · ${prices[p]}</button>`
  : "";

function draw(root: HTMLElement): void {
  const p = plan(), app = isNative();
  if (isNew()) {
    document.body.dataset.drawn = "1";
    const fam = p.via === "owner" || (p.family && (p.via === "gift" || p.via === "bought")), has = p.via !== "owner" && p.via !== "gift" && p.via !== "bought" && p.via !== "family" ? "" : p.via === "family" ? "family" : fam ? "both" : "web";
    const BOTH = ["A family space for up to 5 people", "Everyone you add gets the website too"], buyTxt = (k: Product, t: string): string => (app ? `${t}, ${prices[k]}` : "");
    const more: PlanView["more"] = [];
    if (!has) more.push({ title: "Web", price: prices.web, note: "Once, for one person", has: ["The website on your laptop, with everything in step", "Papers without a limit"], buy: buyTxt("web", "Buy Web"), key: "web" });
    if (!has || has === "family") more.push({ title: "Web and Family", price: prices.web_family, note: "Once, for up to 5 people", has: ["Everything in Web", ...BOTH], buy: buyTxt("web_family", "Buy Web and Family"), key: "web_family" });
    if (has === "web" && p.via === "bought") more.push({ title: "Add Family", price: prices.family_upgrade, note: "Only the difference", has: BOTH, buy: buyTxt("family_upgrade", "Add Family"), key: "family_upgrade" });
    root.innerHTML = newPlan({ name: has === "both" ? "Web and Family" : has === "web" ? "Web" : has === "family" ? "Web, through your family" : "Free app", line: p.via === "owner" ? "Included for you" : p.via === "gift" ? "Given to you free" : p.via === "bought" ? "Paid once. No monthly fee and no ads" : p.via === "family" ? "Free, as a member" : "On your phone. No ads",
      has: ["The app on your phone", ...(has ? ["The website, with everything in step", "Papers without a limit"] : [`Up to ${String(DOC_FREE)} papers`]), ...(has === "both" ? ["A family space for up to 5 people"] : [])], more, family: has === "both" || has === "family", where: !app && more.length > 0, restore: app && p.via !== "owner" && p.via !== "gift", busy });
    return;
  }
  const web = html`<div class="pnpk"><h3>Web</h3><div class="pnpr"><b>${prices.web}</b></div>
    <ul><li>Use Akhila Vrutta on your laptop, with everything synced</li><li>Unlimited documents</li><li>For you (1 person)</li></ul>${raw(buyBtn("web", "Buy Web", false))}</div>`;
  const both = html`<div class="pnpk best"><span class="pntag">Best for households</span><h3>Web + Family</h3><div class="pnpr"><b>${prices.web_family}</b></div>
    <ul><li>Everything in Web, with unlimited documents</li><li>A family space for up to 5 people: shared money, papers and to-dos</li><li>Everyone you add gets the app, the web and unlimited documents too</li></ul>${raw(buyBtn("web_family", "Buy Web + Family", true))}</div>`;
  const up = html`<div class="pnpk best"><span class="pntag">Upgrade</span><h3>Add Family</h3><div class="pnpr"><b>${prices.family_upgrade}</b><span>the difference</span></div>
    <ul><li>A family space for up to 5 people</li><li>Everyone you add gets the app and the web</li></ul>${raw(buyBtn("family_upgrade", "Upgrade", true))}</div>`;
  const where = app ? "" : html`<p class="note pnc">Buy in the <b>Akhila Vrutta</b> app on your Android phone: Settings › Web &amp; family.</p>`;
  const foot = app ? html`<p class="note pnc">One-time · no ads, no subscription · paid with Google Play (UPI, cards) · your data stays end-to-end encrypted<br><button type="button" class="lnk" id="pnRestore" ${busy ? "disabled" : ""}>Restore a purchase</button></p>` : "";
  let body: string;
  if (p.via === "owner") body = tick("Web and family are included for you");
  else if (p.via === "gift") body = html`${raw(tick(p.family ? "You have Web + Family" : "You have Web", "a gift"))}<p class="note">${p.family ? "Unlimited documents, the web, and a family space for up to 5 people. Everyone you add gets the app and the web too." : "Unlimited documents and the web."}</p>${raw(p.family ? html`<a class="btn" href="#/family">Open Family</a>` : "")}`;
  else if (p.via === "bought" && p.family) body = html`${raw(tick("You have Web + Family"))}<p class="note">Your family space is in Profile › Family: up to 5 people, and everyone you add gets the app and the web.</p><a class="btn" href="#/family">Open Family</a>`;
  else if (p.via === "bought") body = html`${raw(tick("You have Web"))}${raw(up)}${raw(where)}`;
  else if (p.via === "family") body = html`${raw(tick("You have the web through your family", "free, as a member"))}<p class="note">To start a family space of your own, buy Web + Family.</p>${raw(both)}${raw(where)}`;
  else body = html`<p class="note">The app is free on your phone, with up to ${String(DOC_FREE)} documents. Add these once, for good.</p>${raw(web)}${raw(both)}${raw(where)}`;
  root.innerHTML = html`<div class="pnv"><h2>Web &amp; family</h2>${raw(body)}${raw(p.via === "owner" || p.via === "gift" ? "" : foot)}</div>`;
}

function onTap(e: Event): void {
  if (document.body.dataset.mod !== "plans" || busy || !rootEl) return;
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-buy],#pnRestore");
  if (!el || !rootEl.contains(el)) return;
  busy = true; draw(rootEl);
  const done = (): void => { busy = false; if (rootEl) draw(rootEl); };
  if (el.id === "pnRestore") {
    void restore().then((n) => toast(n ? "Purchase restored" : "This Google account hasn't bought anything in Akhila Vrutta yet"), (x) => toast(x instanceof Error ? x.message : String(x))).finally(done);
    return;
  }
  const p = el.dataset.buy as Product;
  void buy(p).then((r) => {
    if (r === "done") toast(p === "web" ? "Thank you! Web is yours: sign in at kp-akhila-vrutta.web.app" : "Thank you! Web + Family is yours");
    else if (r === "pending") toast("Payment pending. It unlocks as soon as Google Play confirms it.");
  }, (x) => toast(x instanceof Error ? x.message : String(x))).finally(done);
}

export const plans: Module = {
  id: "plans",
  label: "Web & family",
  icon: ICON,
  hidden: true,
  render(root) {
    if (rootEl !== root) { rootEl = root; root.addEventListener("click", onTap); }
    draw(root);
    if (!asked && ctx.session) {
      asked = true;
      void Promise.all([playPrices().then((x) => { prices = x; }), refreshPlan()]).then(() => { if (document.body.dataset.mod === "plans" && rootEl) draw(rootEl); });
    }
  },
};
