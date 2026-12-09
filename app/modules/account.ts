/**
 * Settings › Account (everyone): who's signed in (first name only, never the e-mail), the user ID to share
 * for Claude access, and deleting the account with all its data (Google Play requires it).
 * Settings › Admin (only the app's owner): account counts and who has Claude. Counts only, never data.
 */
import { actAvailable, actOn } from "../core/activity.ts";
import { createSpace, pvAvailable, pvSpace } from "../core/private.ts";
import { html, raw } from "../core/dom.ts";
import { ctx } from "../core/app.ts";
import { appCheckError, callable, signOutNow, userName } from "../core/firebase.ts";
import { isNative } from "../core/native.ts";
import { forgetDevice } from "../core/vault.ts";
import { connectDrive, driveBackups, famDrive, removeFile, type FileRec } from "../core/files.ts";
import { FILES } from "../core/store.ts";
import { appCheckSeen, isOwner } from "../core/ai.ts";
import { members, space } from "../core/family.ts";
import { askConfirm, toast } from "../core/ui.ts";

const short = (uid: string): string => (uid.length > 10 ? `${uid.slice(0, 4)}…${uid.slice(-4)}` : uid);
const err = (e: unknown): string => String((e as { message?: string })?.message ?? e).replace(/^.*?:\s*/, "");

export function accountCard(): string {
  const s = ctx.session;
  if (!s) return "";
  return html`<section class="card" id="acCard">
    <h2>Account</h2>
    <div class="acwho"><span class="acav" id="acAv">·</span><span><b id="acName">Signed in with Google</b><span class="note">Signed in with Google</span></span></div>
    <div class="acdel">
      <h3>Delete account</h3>
      <p class="note">Deletes everything: your records in the cloud, your encrypted files and backups in your Google Drive, and your sign-in. It can't be undone. Make a backup first if you might want it later.</p>
      <button class="btn danger" type="button" id="acDel">Delete my account and data</button>
      <div id="acDelArea"></div>
    </div>
  </section>`;
}

export function wireAccount(root: HTMLElement): void {
  const s = ctx.session;
  if (!s || !root.querySelector("#acCard")) return;
  void userName().then((n) => { if (!n) return; const a = root.querySelector("#acName"), v = root.querySelector("#acAv"); if (a) a.textContent = n; if (v) v.textContent = n[0]!.toUpperCase(); });
  root.querySelector("#acDel")?.addEventListener("click", () => {
    const area = root.querySelector<HTMLElement>("#acDelArea")!;
    // the owner of a family space with others in it hands it over first (or it would go for everyone)
    const sp = space();
    if (sp?.role === "owner" && members().length > 1) { area.innerHTML = html`<p class="note err">You own your family space. Make another member its owner (Profile › Family), or remove them, before deleting your account.</p>`; return; }
    area.innerHTML = html`<div class="confirm"><p><b>This deletes all your data for good.</b> Type <b>DELETE</b> to confirm.</p>
      <input class="skin" id="acDelIn" autocomplete="off" aria-label="Type DELETE to confirm"><div class="btns"><button class="btn danger" type="button" id="acDelGo">Delete everything</button><button class="btn" type="button" id="acDelNo">Cancel</button></div><p class="note" id="acDelSt"></p></div>`;
    area.querySelector("#acDelNo")!.addEventListener("click", () => { area.innerHTML = ""; });
    area.querySelector("#acDelGo")!.addEventListener("click", () => void (async () => {
      if (area.querySelector<HTMLInputElement>("#acDelIn")!.value.trim() !== "DELETE") { toast("Type DELETE to confirm"); return; }
      const st = area.querySelector<HTMLElement>("#acDelSt")!, go = area.querySelector<HTMLButtonElement>("#acDelGo")!;
      go.disabled = true;
      try {
        // 1. the encrypted files and backups in their Google Drive (the app made them, so it can delete them)
        const files = (ctx.store?.own<FileRec>(FILES) ?? []).filter((f) => !f.deleted);   // your own only, never the family's
        if (files.length) { st.textContent = `Deleting ${files.length} files from your Google Drive…`; await connectDrive(); for (const f of files) await removeFile(f).catch(() => {}); }
        // your copies of family files (the family keeps its own)
        try { if (famDrive.ready() || files.length) { for (const id of await famDrive.list()) await famDrive.remove(id).catch(() => {}); } } catch { /* no Family folder */ }
        try { st.textContent = "Deleting your backups…"; for (const b of await driveBackups.list()) await driveBackups.remove(b.id).catch(() => {}); } catch { /* no backups folder */ }
        // 2. everything in the cloud, and the sign-in
        st.textContent = "Deleting your data in the cloud…";
        await (await callable("deleteAccount", 300000))({ confirm: "DELETE" });
        // 3. this device
        await forgetDevice();
        try { localStorage.clear(); } catch { /* private mode */ }
        await signOutNow().catch(() => {});
        st.textContent = "Your account and data are deleted.";
        setTimeout(() => location.reload(), 1200);
      } catch (e) { go.disabled = false; st.textContent = `Couldn't finish: ${err(e)}. Nothing more was deleted; try again.`; }
    })());
  });
}

export function adminCard(): string {
  if (!ctx.session || !isOwner()) return "";
  return html`<section class="card" id="adCard">
    <h2>Admin <span class="chip">Only you</span></h2>
    <div class="adstats" id="adStats"><span><span class="note">Accounts</span><b>…</b></span><span><span class="note">Active this week</span><b>…</b></span><span><span class="note">Claude today</span><b>…</b></span></div>
    <p class="note" id="adTrash">Trash emptied: …</p>
    <p class="note" id="adAc">${appCheckSeen === null ? "App Check on this device: not checked yet (reopen the app)" : appCheckSeen ? "App Check on this device: verified ✓ (this device would keep working when it's enforced)" : "App Check on this device: NOT verified ✗ (this device would be blocked if it were enforced)"}${appCheckSeen === false ? appCheckError ? ` · ${isNative() ? "Play" : "reCAPTCHA"} said: ${appCheckError}` : " · this device got no error (its token didn't reach the server)" : ""}</p>
    <h3>Claude access</h3>
    <div id="adList"><p class="note">Loading…</p></div>
    <div class="adadd"><input class="skin" id="adUid" placeholder="Paste a user ID" aria-label="User ID" autocomplete="off"><input class="skin" id="adName" placeholder="Name" aria-label="A name only you see" autocomplete="off"><button class="btn pri" type="button" id="adAdd">Add</button></div>
    <p class="note">People find their user ID in Profile. Claude costs you per question, so it's off for everyone you don't add. You see counts only, never anyone's data.</p>
    <h3>Free Web &amp; family</h3>
    <p class="note">For family, friends and colleagues. No payment; you can take it back any time. Your wife needs nothing here: your family space covers her.</p>
    <div id="gfList"><p class="note">Loading…</p></div>
    <div class="gfadd"><input class="skin" id="gfUid" placeholder="Paste their user ID" aria-label="Their user ID" autocomplete="off"><input class="skin" id="gfName" placeholder="Name (only you see it)" aria-label="A name only you see" autocomplete="off">
      <div class="seg gfseg" role="radiogroup" aria-label="What to give"><button type="button" class="on" data-gfp="web" aria-pressed="true">Web</button><button type="button" data-gfp="web_family" aria-pressed="false">Web + Family</button></div>
      <button class="btn pri" type="button" id="gfAdd">Give free</button></div>
    <p class="note">They find their user ID in Profile and send it to you. Taking it back: their data stays; only the web, inviting and extra documents stop.</p>
    ${raw(pvAvailable() ? html`<h3>Private space</h3>${raw(pvSpace() ? html`<p class="note">Open it by typing its secret word in Search. Start chats with + New chat (each has its own lock); change the word and your PIN in its Settings.</p>` : html`<p class="note">Hidden from everyone: a place for photos and videos only you and the people you add can see. It opens by typing a secret word in Search.</p>
      <form class="gfadd" id="pvNew"><input class="skin" id="pvNewWord" type="text" placeholder="Secret word (at least 6 letters)" aria-label="Secret word" autocomplete="off"><button class="btn pri" type="submit" id="pvStart">Start the private space</button></form>`)}` : "")}
    ${raw(actAvailable() ? html`<h3>Activity log</h3><p class="note">A photo at each open of the app on this phone, and what was done, sealed in your Google Drive. ${actOn() ? "On" : "Off"} on this phone. <a class="lnk" href="#/activity" id="acOpen">See the activity log ›</a></p>` : "")}
    <h3>Errors</h3>
    <div id="erList"><p class="note">Loading…</p></div>
    <p class="note">When the app breaks for someone, what broke shows here: the message and where in the code, never their data. <button class="lnk" type="button" id="erClear">Clear</button></p>
  </section>`;
}

export function wireAdmin(root: HTMLElement): void {
  const card = root.querySelector<HTMLElement>("#adCard");
  if (!card) return;
  const list = async (): Promise<void> => {
    try {
      const r = (await (await callable("adminAiList"))({})).data as { people: { uid: string; name: string; on: boolean; today: number }[] };
      card.querySelector("#adList")!.innerHTML = html`<div class="adrow"><span><b>You</b><span class="note">Always on · 40 a day</span></span></div>${raw(r.people.map((p) => html`<div class="adrow"><span><b>${p.name || "No name"}</b><span class="note"><code>${short(p.uid)}</code>${p.today ? ` · ${p.today} today` : ""}</span></span><label class="adsw"><input type="checkbox" data-uid="${p.uid}" data-name="${p.name}" ${p.on ? "checked" : ""} aria-label="Claude for ${p.name || p.uid}"></label><button class="btn ghost" type="button" data-rm="${p.uid}" aria-label="Remove ${p.name || p.uid}">✕</button></div>`).join(""))}`;
    } catch (e) { card.querySelector("#adList")!.innerHTML = html`<p class="note err">Couldn't load: ${err(e)}</p>`; }
  };
  const set = async (data: Record<string, unknown>, msg: string): Promise<void> => {
    try { await (await callable("adminAiSet"))(data); toast(msg); await list(); } catch (e) { toast(`Couldn't save: ${err(e)}`); }
  };
  void (async () => {
    try {
      const r = (await (await callable("adminStats"))({})).data as { accounts: number; active: number; asksToday: number; trash: { at: number; removed: number; failed: number } | null };
      card.querySelector("#adStats")!.innerHTML = html`<span><span class="note">Accounts</span><b>${String(r.accounts)}</b></span><span><span class="note">Active this week</span><b>${String(r.active)}</b></span><span><span class="note">Claude today</span><b>${String(r.asksToday)}</b></span>`;
      // the nightly trash emptying (3 Dec 2026)
      const tr = r.trash, when = tr?.at ? new Date(tr.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
      card.querySelector("#adTrash")!.textContent = tr ? `Trash emptied: ${tr.removed} item${tr.removed === 1 ? "" : "s"}, ${when}${tr.failed ? ` · ${tr.failed} home${tr.failed === 1 ? "" : "s"} failed (see the function's log)` : ""}` : "Trash emptied: not yet (it runs at 3:40 am every night)";
    } catch { /* offline */ }
  })();
  void list();
  // free Web & family (3 Dec 2026)
  const gifts = async (): Promise<void> => {
    try {
      const r = (await (await callable("adminGiftList"))({})).data as { people: { uid: string; name: string; plan: string; since: number }[] };
      card.querySelector("#gfList")!.innerHTML = r.people.length ? r.people.map((p) => html`<div class="adrow"><span><b>${p.name || "No name"}</b><span class="note"><code>${short(p.uid)}</code>${p.since ? ` · since ${new Date(p.since).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}</span></span><span class="gfpill">${p.plan === "web_family" ? "Web + Family" : "Web"}</span><button class="btn ghost" type="button" data-gfrm="${p.uid}" data-gfname="${p.name}" aria-label="Take back from ${p.name || p.uid}">✕</button></div>`).join("") : html`<p class="note">Nobody yet.</p>`;
    } catch (e) { card.querySelector("#gfList")!.innerHTML = html`<p class="note err">Couldn't load: ${err(e)}</p>`; }
  };
  const give = async (data: Record<string, unknown>, msg: string): Promise<boolean> => {
    try { await (await callable("adminGiftSet"))(data); toast(msg); await gifts(); return true; } catch (e) { toast(`Couldn't save: ${err(e)}`); return false; }
  };
  void gifts();
  // error reports (3 Dec 2026)
  const errs = async (clear = false): Promise<void> => {
    try {
      const r = (await (await callable("adminErrors"))(clear ? { clear: true } : {})).data as { errors: { msg: string; where: string; plat: string; ver: string; page: string; n: number; people: number; last: number }[] };
      card.querySelector("#erList")!.innerHTML = r.errors.length ? r.errors.map((x) => html`<div class="adrow${/^Month-end self-check/.test(x.msg) ? " selfchk" : ""}"><span>${raw(/^Month-end self-check/.test(x.msg) ? `<span class="selftag">Money self-check</span><br>` : "")}<b>${x.msg}</b><span class="note">${x.plat === "android" ? "Android" : "Web"} · ${x.page || "?"} · ${String(x.n)}× · ${String(x.people)} ${x.people === 1 ? "person" : "people"} · ${x.last ? new Date(x.last).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""} · ${x.ver}<br><code>${x.where}</code></span></span></div>`).join("") : html`<p class="note">No errors reported.</p>`;
    } catch (e) { card.querySelector("#erList")!.innerHTML = html`<p class="note err">Couldn't load: ${err(e)}</p>`; }
  };
  void errs();
  card.addEventListener("change", (e) => { const i = e.target as HTMLInputElement; if (i.dataset.uid) void set({ uid: i.dataset.uid, name: i.dataset.name, on: i.checked }, i.checked ? "Claude switched on" : "Claude switched off"); });
  // a form, so a redraw while syncing never wipes the word being typed
  let starting = false;
  card.addEventListener("submit", (e) => {
    if ((e.target as HTMLElement).id !== "pvNew") return;
    e.preventDefault();
    if (starting) return;
    starting = true;
    const w = card.querySelector<HTMLInputElement>("#pvNewWord")!.value;
    void createSpace(w).then(() => { location.hash = "#/private"; }, (x) => toast(err(x))).finally(() => { starting = false; });
  });
  card.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const rm = t.closest<HTMLElement>("[data-rm]");
    if (rm) { void set({ uid: rm.dataset.rm, remove: true }, "Removed"); return; }
    if (t.closest("#erClear")) { void errs(true).then(() => toast("Errors cleared")); return; }
    const seg = t.closest<HTMLElement>("[data-gfp]");
    if (seg) { card.querySelectorAll<HTMLElement>("[data-gfp]").forEach((b) => { b.classList.toggle("on", b === seg); b.setAttribute("aria-pressed", String(b === seg)); }); return; }
    const grm = t.closest<HTMLElement>("[data-gfrm]");
    if (grm) {
      const who = grm.dataset.gfname || "them";
      askConfirm(`Take back Web & family from ${who}? Their data stays; the web, inviting and adding documents over 10 stop until they buy.`, "Take back", () => { void give({ uid: grm.dataset.gfrm, remove: true }, `Taken back from ${who}`); });
      return;
    }
    if (t.closest("#gfAdd")) {
      const uid = card.querySelector<HTMLInputElement>("#gfUid")!.value.trim(), name = card.querySelector<HTMLInputElement>("#gfName")!.value.trim();
      const plan = card.querySelector<HTMLElement>("[data-gfp].on")?.dataset.gfp ?? "web";
      if (!uid) { toast("Paste their user ID"); return; }
      void give({ uid, name, plan }, `${plan === "web_family" ? "Web + Family" : "Web"} given to ${name || "them"}`).then((done) => { if (done) { card.querySelector<HTMLInputElement>("#gfUid")!.value = ""; card.querySelector<HTMLInputElement>("#gfName")!.value = ""; } });
      return;
    }
    if (t.closest("#adAdd")) {
      const uid = card.querySelector<HTMLInputElement>("#adUid")!.value.trim(), name = card.querySelector<HTMLInputElement>("#adName")!.value.trim();
      if (!uid) { toast("Paste their user ID"); return; }
      void set({ uid, name, on: true }, `Claude switched on for ${name || "them"}`).then(() => { card.querySelector<HTMLInputElement>("#adUid")!.value = ""; card.querySelector<HTMLInputElement>("#adName")!.value = ""; });
    }
  });
}
