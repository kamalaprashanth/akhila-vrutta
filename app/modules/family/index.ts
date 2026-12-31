/**
 * Profile › Family (approved design, 26 Nov 2026; restyled and invites by email, approved mockup 10 Dec 2026): start a
 * family space, its people, invites by sign-up email (they accept in Settings › Requests), which tags are shared,
 * and this month's shared spending. The space itself: core/family.ts.
 */
import type { Module } from "../types.ts";
import { html, raw } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import { formatINR } from "../../core/money.ts";
import { connectDrive, famDrive } from "../../core/files.ts";
import { notInMyDrive, syncFamilyFiles } from "../../core/famfiles.ts";
import { createFamily, familyOpen, forgetFamily, handOver, inviteByEmail, lostAccess, refreshRole, retryFamily, setShared, shares, leaveFamily, members, myUid, onFamily, removeMember, setSharedTags, sharedTags, space, togetherThisMonth } from "../../core/family.ts";
import { isNew } from "../../core/look.ts";
import { incoming } from "../../core/requests.ts";
import { newFamilyPage, newLostFamily, newNoFamily } from "../../orbit/people.ts";
import { askConfirm, closeModal, ensureLayer, openSheet, toast } from "../../core/ui.ts";
import { findPerson, NOT_FOUND, type Person } from "../../core/requests.ts";
import { FAMILY_MAX, plan } from "../../core/plan.ts";

const ICON = "M8 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM16 8a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM2 20c.8-3.5 11.2-3.5 12 0M13 20c.6-2.6 7.4-2.6 8 0";
const err = (e: unknown): string => (e instanceof Error ? e.message : String(e));
let rootEl: HTMLElement | null = null, busy = false;
const ym = (): string => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
/** Every tag used in your transactions, and the shared ones. */
const allTags = (): string[] => { const s = new Set<string>(sharedTags()); for (const t of ctx.store?.all<{ id: string; tags?: string[]; deleted?: boolean }>("txns") ?? []) if (!t.deleted) for (const g of t.tags ?? []) s.add(g); return [...s].sort((a, b) => a.localeCompare(b)); };

function draw(root: HTMLElement): void {
  if (!ctx.store) { root.innerHTML = html`<section class="card"><h2>Family</h2><p>Opens once the app is unlocked.</p></section>`; return; }
  const sp = space();
  if (isNew() && !sp) { root.innerHTML = newNoFamily({ can: plan().family, max: FAMILY_MAX, req: incoming("family").length }); return; }
  if (isNew() && lostAccess()) { root.innerHTML = newLostFamily(); return; }
  if (!sp) {
    root.innerHTML = html`<div class="mv fmv"><div class="wrap">
      <h2>Family</h2>
      <p class="note">A shared space for your family. What you share is end-to-end encrypted with the family's own key; everything else stays private to each of you.</p>
      <div class="list">${raw(plan().family ? html`<button type="button" class="row tap fmbtn" id="fmNew"><div class="main"><div class="t">Start a family space</div><div class="s">Then invite your family by their email (up to ${FAMILY_MAX} people)</div></div><span class="amt mut">›</span></button>` : "")}
      <a class="row tap fmbtn" href="#/settings/req"><div class="main"><div class="t">Invited to a family?</div><div class="s">Invitations wait in Settings › Requests</div></div><span class="amt mut">›</span></a></div>
      ${raw(plan().family ? "" : planCard())}
    </div></div>`;
    return;
  }
  if (lostAccess()) {
    root.innerHTML = html`<div class="mv fmv"><div class="wrap">
      <h2>Family</h2>
      <p class="note">The family space couldn't be opened just now. Usually that's the connection or the app's security check; it can also mean you were taken out of it. Nothing has been deleted.</p>
      <div class="btns"><button type="button" class="btn pri" id="fmRetry">Try again</button><button type="button" class="btn danger" id="fmForget">I was removed: forget it</button></div>
    </div></div>`;
    return;
  }
  const ms = members(), me = myUid(), owner = sp.role === "owner", tg = sharedTags(), mo = togetherThisMonth(ym());
  if (isNew()) {
    const left = FAMILY_MAX - ms.length, nf = notInMyDrive();
    root.innerHTML = newFamilyPage({ people: ms.map((m) => ({ id: m.id, name: m.id === me ? m.name || "You" : m.name || "Member", says: m.id === me ? (owner ? "You, the owner" : "You") : owner ? "Sees what's shared below" : "Family", more: owner && m.id !== me })), max: FAMILY_MAX, busy, open: familyOpen(), invite: owner && left > 0 && plan().family ? `By their sign-up email. ${left} place${left === 1 ? "" : "s"} left. They must accept before anything is shared` : "", plan: owner && !plan().family,
      files: nf ? { n: nf, ask: !famDrive.ready(), says: famDrive.ready() ? "Copying now; they open meanwhile. If it stays, your Google Drive may be full" : "They open meanwhile. This device can save them to your Drive" } : null, tags: allTags().map((t) => ({ t, on: tg.includes(t) })), days: shares("days"), lists: shares("lists"), month: new Date().toLocaleDateString("en-IN", { month: "long" }), by: mo.by.map((x) => ({ name: x.name, v: x.amount })), total: mo.total, leave: !(owner && ms.length > 1) });
    return;
  }
  const ownerName = ms.find((m) => sp.role === "owner" ? m.id === me : m.id !== me)?.name || "Your";
  root.innerHTML = html`<div class="mv fmv"><div class="wrap">
    <div class="fmhero"><b>${sp.role === "owner" ? (ms.find((m) => m.id === me)?.name || "Your") : ownerName}'s family</b><span>${String(ms.length)} of ${String(FAMILY_MAX)} people · end-to-end encrypted</span></div>
    ${raw(familyOpen() ? "" : html`<p class="note err">The family space couldn't be opened just now. Check your connection.</p>`)}
    <h2>People</h2>
    <div class="list fmpeople">${raw(ms.map((m) => html`<div class="row"><span class="acav" aria-hidden="true">${(m.name || "?")[0]!.toUpperCase()}</span><div class="main"><div class="t">${m.id === me ? (m.name || "You") : m.name || "Member"}</div><div class="s">${m.id === me ? `You${owner ? " · owner" : ""}` : owner ? "Member" : "Family"}</div></div>${raw(owner && m.id !== me ? html`<button type="button" class="btn sm ghost fmmore" data-mact="${m.id}" aria-label="More for ${m.name || "them"}">⋯</button>` : "")}</div>`).join("") || html`<div class="empty">Only you so far.</div>`)}
      ${raw(owner && ms.length < FAMILY_MAX && plan().family ? html`<button type="button" class="row tap fminvrow" id="fmInvite" ${busy ? "disabled" : ""}><span class="acav fmplus" aria-hidden="true">+</span><div class="main"><div class="t">Invite by email</div><div class="s">${String(FAMILY_MAX - ms.length)} place${FAMILY_MAX - ms.length === 1 ? "" : "s"} left</div></div></button>` : "")}</div>
    ${raw(owner && !plan().family ? planCard() : "")}
    ${raw(notInMyDrive() ? html`<div class="list"><div class="row"><div class="main"><div class="t">${String(notInMyDrive())} family file${notInMyDrive() === 1 ? "" : "s"} not in your Drive yet</div><div class="s">${famDrive.ready() ? "Copying now; they open meanwhile. If it stays, your Google Drive may be full." : "They open meanwhile; tap to let this device save them to your Drive."}</div></div>${raw(famDrive.ready() ? "" : html`<button type="button" class="btn sm" id="fmDrive">Save to Drive</button>`)}</div></div>` : "")}
    <h2>Shared in Money</h2>
    <p class="note">Transactions with these tags are shared as soon as either of you saves them. Both of you can see and change them, and both count them as household spending; only the payer's balance changes.</p>
    <div class="fmtags" role="group" aria-label="Shared tags">${raw(allTags().map((g) => html`<button type="button" data-tag="${g}" class="${tg.includes(g) ? "on" : ""}" aria-pressed="${String(tg.includes(g))}">${g}</button>`).join(""))}</div>
    <h2>This month, together</h2>
    <div class="list"><div class="row"><div class="main"><div class="t">${formatINR(mo.total)} shared spending</div><div class="s">${mo.by.map((x) => `${x.name} ${formatINR(x.amount)}`).join(" · ") || "Nothing shared yet this month"}</div></div></div></div>
    <h2>Also share</h2>
    <div class="list">
      <label class="row dchk"><div class="main"><div class="t">Family days</div><div class="s">Birthdays, anniversaries and shraddha, with reminders on both phones</div></div><input type="checkbox" id="fmDays" ${shares("days") ? "checked" : ""} aria-label="Share family days"></label>
      <label class="row dchk"><div class="main"><div class="t">Groceries and to-do lists</div><div class="s">Household › Lists, one list for both of you</div></div><input type="checkbox" id="fmLists" ${shares("lists") ? "checked" : ""} aria-label="Share the lists"></label>
    </div>
    <p class="note">Documents, appliances, vehicles and properties: share each one from its own page (in the next update).</p>
    <div class="btns" style="margin-top:12px">${raw(owner && ms.length > 1 ? "" : html`<button type="button" class="btn danger" id="fmLeave">Leave the family space</button>`)}</div>
  </div></div>`;
}

/** Without Web + Family: what it is, and where to get it (approved design P-Family, 2 Dec 2026). */
const planCard = (): string => html`<div class="fmplan"><b>Without Web + Family</b>
  <p class="note">A family space for up to ${FAMILY_MAX} people is part of Web + Family.</p>
  <a class="btn" href="#/plans">See Web &amp; family</a>
  <p class="note">If you were invited, you join without paying.</p></div>`;

/** Invite by email (10 Dec 2026; was 6 words): find them, then send; they accept in Settings › Requests. */
function inviteSheet(): void {
  let who: Person | null = null;
  openSheet("Invite to the family", html`<div class="f"><label for="f_fmEmail">Their email (the one they signed up with)</label><input id="f_fmEmail" type="email" autocomplete="off" placeholder="name@gmail.com"></div>
    <div class="lnwho" id="fmWho" hidden></div>
    <p class="note">They see what's shared with the family; nothing else of yours. The invitation is sealed for them and lasts 7 days.</p>
    <div class="btns"><button class="btn pri" type="button" id="fmGo">Find</button><button class="btn" type="button" id="cx">Cancel</button></div>`, (s) => {
    const go = s.querySelector<HTMLButtonElement>("#fmGo")!, box = s.querySelector<HTMLElement>("#fmWho")!, em = s.querySelector<HTMLInputElement>("#f_fmEmail")!;
    em.addEventListener("input", () => { who = null; box.hidden = true; go.textContent = "Find"; });
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
    go.onclick = () => void (async () => {
      go.disabled = true;
      try {
        if (!who) {
          go.textContent = "Looking…"; who = await findPerson(em.value);
          if (!who) { go.textContent = "Find"; toast(NOT_FOUND); return; }
          box.innerHTML = html`<span class="lnav" aria-hidden="true">${who.name.slice(0, 1).toUpperCase()}</span><div><b>${who.name}</b><div class="note">They'll be asked to accept</div></div>`;
          box.hidden = false; go.textContent = "Send invitation"; return;
        }
        go.textContent = "Sending…"; await inviteByEmail(who); closeModal(); toast(`Invitation sent to ${who.name}`);
      } catch (x) { go.textContent = who ? "Send invitation" : "Find"; toast(err(x)); }
      finally { go.disabled = false; }
    })();
  });
}
/** ⋯ on someone (owner): make them owner, or remove them. */
function personSheet(uid: string): void {
  const m = members().find((x) => x.id === uid); if (!m) return;
  openSheet(m.name || "Member", html`<div class="btns" style="flex-direction:column"><button class="btn" type="button" data-own="${uid}">Make owner</button><button class="btn danger" type="button" data-rm="${uid}">Remove from the family</button><button class="btn" type="button" id="cx">Cancel</button></div>`, (s) => {
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
    s.querySelectorAll<HTMLElement>("[data-own],[data-rm]").forEach((b) => { b.onclick = () => { closeModal(); act(b); }; });
  });
}

function onTap(e: Event): void {
  if (document.body.dataset.mod !== "family" || busy) return;
  const el = (e.target as HTMLElement).closest<HTMLElement>("#fmNew,#fmInvite,#fmLeave,#fmDrive,#fmRetry,#fmForget,[data-tag],[data-rm],[data-own],[data-mact]");
  if (!el || !rootEl?.contains(el)) return;
  if (el.dataset.mact) { personSheet(el.dataset.mact); return; }
  act(el);
}
function act(el: HTMLElement): void {
  const run = (fn: () => Promise<void>, ok?: string): void => { busy = true; void fn().then(() => { if (ok) toast(ok); }, (x) => toast(err(x))).finally(() => { busy = false; if (rootEl) draw(rootEl); }); };
  if (el.id === "fmNew") return run(createFamily, "Family space started");
  if (el.id === "fmRetry") return run(retryFamily);
  if (el.id === "fmForget") return askConfirm("Forget the family space on this account? Its files are moved to your Drive's Trash. Do this only if you were removed.", "Forget it", () => run(forgetFamily, "Family space forgotten"));
  if (el.id === "fmDrive") return run(async () => { await connectDrive(); await syncFamilyFiles(); }, "Saving family files to your Drive");
  if (el.dataset.own) return askConfirm("Make them the owner of the family space? You stay a member; they can invite and remove people.", "Make owner", () => run(() => handOver(el.dataset.own!), "Ownership handed over"));
  if (el.id === "fmInvite") { inviteSheet(); return; }
  if (el.id === "fmLeave") return askConfirm("Leave the family space? What's shared stays with the family; you won't see it any more, and its files are deleted from your Drive.", "Leave", () => run(leaveFamily, "You've left the family space"));
  if (el.dataset.rm) return askConfirm("Remove them from the family space? They won't see new shared items; what they already saw can't be taken back.", "Remove", () => run(() => removeMember(el.dataset.rm!), "Removed"));
  if (el.dataset.tag) { const t = el.dataset.tag, cur = sharedTags(); return run(() => setSharedTags(cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]), cur.includes(t) ? `${t} is no longer shared` : `${t} is shared`); }
}

function onChange(e: Event): void {
  const i = e.target as HTMLInputElement;
  if (document.body.dataset.mod !== "family" || !["fmDays", "fmLists"].includes(i.id)) return;
  const what = i.id === "fmDays" ? "days" : "lists", label = what === "days" ? "Family days" : "The lists";
  busy = true;
  void setShared(what, i.checked).then(() => toast(i.checked ? `${label} shared with the family` : `${label} no longer shared`), (x) => toast(err(x))).finally(() => { busy = false; if (rootEl) draw(rootEl); });
}

let unsub: (() => void) | null = null;
export const family: Module = {
  id: "family",
  label: "Family",
  icon: ICON,
  hidden: true,
  render(root) {
    if (ctx.store) ensureLayer();
    if (rootEl !== root) { rootEl = root; root.addEventListener("click", onTap); root.addEventListener("change", onChange); }
    unsub ??= onFamily(() => { if (document.body.dataset.mod === "family" && rootEl) draw(rootEl); });
    draw(root);
    void refreshRole();   // a hand-over made on another phone shows here at once
  },
};
