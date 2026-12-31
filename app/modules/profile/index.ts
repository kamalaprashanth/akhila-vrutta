/**
 * Profile (approved 26 Nov 2026): who you are in the app — first name, the user ID to share for Claude access —
 * and "About you" (age, family, income and tax, insurance, goals, property use, nominees), which Money's goals
 * and the Advisor use. Deleting the account stays in Settings › Account.
 */
import type { Module } from "../types.ts";
import { html, raw } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import { userName } from "../../core/firebase.ts";
import { moneyNow, startMoney } from "../money/index.ts";
import { ensureLayer, toast } from "../../core/ui.ts";
import { profileParts, profileSection } from "../money/views/more.ts";
import { isNew } from "../../core/look.ts";
import { newProfile } from "../../orbit/people.ts";
import { profForm } from "../money/ui/profform.ts";
import { members, sharedTags, space } from "../../core/family.ts";

const ICON = "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-4 15-4 16 0";
let rootEl: HTMLElement | null = null, name = "";

function draw(root: HTMLElement): void {
  const s = ctx.session;
  if (!ctx.store) { root.innerHTML = html`<section class="card"><h2>Profile</h2><p>Your profile opens once the app is unlocked.</p></section>`; return; }
  if (isNew()) {
    let A: ReturnType<typeof profileParts> = { parts: [], updated: "" };
    try { A = profileParts(moneyNow()); } catch { /* Money isn't set up yet */ }
    root.innerHTML = newProfile({ name, signed: !!s, ...A, family: space() ? `${members().length} ${members().length === 1 ? "person" : "people"}` : "Start a family space, or answer an invitation" }); return;
  }
  let about = "";
  try { about = profileSection(moneyNow()); } catch { about = ""; }
  // how much of About you is filled in (approved mockup, 10 Dec 2026)
  if (about) { const all = (about.match(/data-prof=/g) ?? []).length, todo = (about.match(/Not filled in/g) ?? []).length;
    if (all) about = about.replace(/(<h2>About you[\s\S]*?<\/h2>)/, `$1<div class="pfprog"><span>${all - todo} of ${all} filled in</span><i style="--w:${Math.round(((all - todo) / all) * 100)}%"></i></div>`); }
  root.innerHTML = html`<div class="mv pfv"><div class="wrap">
    ${raw(s ? html`<div class="list">
      <div class="row"><span class="acav" aria-hidden="true">${(name || "·")[0]!.toUpperCase()}</span><div class="main"><div class="t">${name || "You"}</div><div class="s">Signed in with Google</div></div></div>
    </div>` : "")}
    <h2>Family</h2>
    <div class="list"><a class="row tap" href="#/family" style="text-decoration:none;color:inherit"><div class="main"><div class="t">${space() ? `Family space · ${members().length} member${members().length === 1 ? "" : "s"}` : "Share with your family"}</div><div class="s">${space() ? `Sharing transactions tagged ${sharedTags().join(", ")}` : "Start a family space, or accept an invitation"}</div></div><span class="amt mut">›</span></a></div>
    ${raw(about || html`<h2>About you</h2><p class="note">Set up Money first; then your age, family, income and goals go here.</p>`)}
  </div></div>`;
}

function onTap(e: Event): void {
  if (document.body.dataset.mod !== "profile") return;
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-prof],#pfCopy");
  if (!el || !rootEl?.contains(el)) return;
  if (el.id === "pfCopy") { const uid = ctx.session?.uid ?? ""; void navigator.clipboard?.writeText(uid).then(() => toast("User ID copied"), () => toast(uid)); return; }
  if (el.dataset.prof) profForm(el.dataset.prof);
}
function onKey(e: KeyboardEvent): void {
  const t = e.target as HTMLElement, el = e.defaultPrevented || t.closest("button,a,input,select,textarea") ? null : t.closest<HTMLElement>('[role="button"]');   // a button in a row does its own thing, and one page's listener is enough
  if (el && rootEl?.contains(el) && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); el.click(); }
}

export const profile: Module = {
  id: "profile",
  label: "Profile",
  icon: ICON,
  render(root) {
    if (ctx.store) { ensureLayer(); startMoney(); }
    if (rootEl !== root) { rootEl = root; root.addEventListener("click", onTap); root.addEventListener("keydown", onKey); }
    if (!name) void userName().then((n) => { if (n) { name = n; if (document.body.dataset.mod === "profile" && rootEl) draw(rootEl); } });
    draw(root);
  },
};
