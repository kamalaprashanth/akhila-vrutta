/**
 * Settings › Account (everyone): who's signed in (first name only, never the e-mail), the user ID to share
 * for Claude access, and deleting the account with all its data (Google Play requires it).
 * Settings › Admin (only the app's owner): account counts and who has Claude. Counts only, never data.
 */
import { adAccounts, adClaude, adDrive, adDriveAsk, adErrors, adGifts, adLinks, adTrash, adUse, adWrong, failed, newAdmin, type AdError, type AdUse } from "../orbit/admin.ts";
import { actAvailable } from "../core/activity.ts";
import { clearKey, keySet, setKey } from "../core/adminkey.ts";
import { createSpace, pvAvailable, pvSpace } from "../core/private.ts";
import { findPerson, NOT_FOUND } from "../core/requests.ts";
import { lastStarts } from "../core/startup.ts";
import { html, raw } from "../core/dom.ts";

import { pic } from "../sun/parts.ts";
import { ctx } from "../core/app.ts";
import { isNew } from "../core/look.ts";
import { isNative } from "../core/native.ts";
import { newAccount } from "../orbit/setpages.ts";
import { callable, config, currentUser, signOutNow, userName } from "../core/firebase.ts";
import { forgetDevice, passphraseRight, SecretKeyNeeded } from "../core/vault.ts";
import { connectDrive, driveCheckNeedsTap, linkDrive, testLink, vaultIndex, wipeDrive, type FileRec } from "../core/files.ts";
import { count, FREE, summarise, usd, CALLS_FREE, type UsageReply } from "../core/usage.ts";
import { FILES } from "../core/store.ts";
import { appCheckSeen, isOwner } from "../core/ai.ts";
import { famOwn, familyOpen, members, space } from "../core/family.ts";
import { askConfirm, closeModal, openSheet, toast } from "../core/ui.ts";

const short = (uid: string): string => (uid.length > 10 ? `${uid.slice(0, 4)}…${uid.slice(-4)}` : uid);
const err = (e: unknown): string => String((e as { message?: string })?.message ?? e).replace(/^.*?:\s*/, "");

export function accountCard(): string {
  const s = ctx.session;
  if (!s) return "";
  if (isNew()) return newAccount(isNative() ? "Android phone" : /Android|iPhone|iPad/i.test(navigator.userAgent) ? "Phone browser" : "Computer browser");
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
  // signed out on this device (22 Dec 2026): say so rather than "Signed in with Google"
  void currentUser().then((u) => { if (u || !config().firebase) return; const a = root.querySelector("#acName"), nt = root.querySelector(".acwho .note"); if (a) a.textContent = "Not signed in on this device"; if (nt) nt.textContent = "Not syncing · sign in from the line at the top"; }).catch(() => {});
  void userName().then((n) => { if (!n) return; const a = root.querySelector("#acName"), v = root.querySelector("#acAv"); if (a) a.textContent = n; if (v) v.textContent = n[0]!.toUpperCase(); });
  if (isNew()) {   // the drawn page has a name, how it's signed in, and the user ID once asked for
    void currentUser().then((u) => { if (u || !config().firebase) return; const w = root.querySelector("#acWith"); if (w) w.textContent = "Not signed in here"; }).catch(() => {});
    root.querySelector<HTMLButtonElement>("#acShow")?.addEventListener("click", (e) => { const b = e.currentTarget as HTMLElement, u = root.querySelector("#acUid"), on = b.textContent === "Show"; if (u) u.textContent = on ? s.uid : "Needed only if you ask for help"; b.textContent = on ? "Hide" : "Show"; });
  }
  root.querySelector("#acDel")?.addEventListener("click", () => {
    const area = root.querySelector<HTMLElement>("#acDelArea")!;
    // the owner of a family space with others in it hands it over first (or it would go for everyone)
    const sp = space();
    if (sp?.role === "owner" && members().length > 1) { area.innerHTML = html`<p class="note err">You own your family space. Make another member its owner (Profile › Family), or remove them, before deleting your account.</p>`; return; }
    // what goes, said plainly (approved mockup, 13 Dec 2026)
    const gone = ["Your home and every record in it", "The Akhila Vrutta folder in your Google Drive: files, chat copies and backups", "Your notification setup on each phone",
      "Your public key, so nobody can find or invite you", "Requests you sent or received; loans you shared stop", "Chats you started (with everyone in them); you leave the others",
      "Delivered marks, look-up counts, purchases on this account"];
    area.innerHTML = html`<div class="confirm"><p><b>This deletes all your data for good:</b></p><ul class="delist">${raw(gone.map((g) => html`<li>${g}</li>`).join(""))}</ul>
      <p class="note">A family space with others in it stays: the next person becomes its owner.</p><p>Type <b>DELETE</b> to confirm.</p>
      <input class="skin" id="acDelIn" autocomplete="off" aria-label="Type DELETE to confirm">
      <label for="acDelPass">Your passphrase</label><input class="skin" id="acDelPass" type="password" autocomplete="current-password">
      <div id="acDelSkW" hidden><label for="acDelSk">Secret Key (from your Emergency Kit)</label><input class="skin" id="acDelSk" type="text" autocomplete="off" spellcheck="false"></div>
      <div class="btns"><button class="btn danger" type="button" id="acDelGo">Delete everything</button><button class="btn" type="button" id="acDelNo">Cancel</button></div><p class="note" id="acDelSt" role="status"></p>
      <p class="note">Files in your Google Drive go to its bin, which Google empties after 30 days.</p></div>`;
    area.querySelector("#acDelNo")!.addEventListener("click", () => { area.innerHTML = ""; });
    const val = (id: string): string => area.querySelector<HTMLInputElement>(id)?.value.trim() ?? "";
    const say = (t: string): void => { const e = area.querySelector<HTMLElement>("#acDelSt"); if (e) e.textContent = t; };
    /** The account itself: the cloud, the sign-in, this device. */
    const rest = async (): Promise<void> => {
      say("Deleting your data in the cloud…");
      await (await callable("deleteAccount", 300000))({ confirm: "DELETE" });
      try { localStorage.clear(); } catch { /* private mode */ }
      await forgetDevice();
      await signOutNow().catch(() => {});
      say("Your account and data are deleted.");
      setTimeout(() => location.reload(), 1200);
    };
    const finish = (b: HTMLButtonElement): void => { b.disabled = true; void rest().catch((e) => { b.disabled = false; say(`Couldn't finish: ${err(e)}. Try again.`); }); };
    /** Drive first, while the account can still be used to try again. */
    const start = async (b: HTMLButtonElement): Promise<void> => {
      b.disabled = true; say("Removing the Akhila Vrutta folder from your Google Drive…");
      try { await connectDrive(); await wipeDrive(); } catch (e) { return notAll(err(e)); }
      finish(b);
    };
    // something is still there (approved mockup, 23 Dec 2026): said plainly, and nothing else goes until they choose
    const notAll = (why: string): void => {
      area.innerHTML = html`<div class="confirm" id="acDelLeft"><p><b>Not everything was deleted</b></p><ul class="acsteps"><li class="bad"><span aria-hidden="true">⚠</span><span>Your files, chat copies and backups may still be in your Google Drive (${why}).</span></li></ul>
        <p>Your account is not deleted yet, so you can try again.</p>
        <div class="btns"><button class="btn pri" type="button" id="acDelAgain">Try again</button><button class="btn danger" type="button" id="acDelAny">Delete the account anyway</button></div><p class="note" id="acDelSt" role="status"></p>
        <p class="note">You can remove them yourself: the Akhila Vrutta folder in Google Drive.</p></div>`;
      area.querySelector<HTMLButtonElement>("#acDelAgain")!.addEventListener("click", (e) => void start(e.currentTarget as HTMLButtonElement));
      area.querySelector<HTMLButtonElement>("#acDelAny")!.addEventListener("click", (e) => finish(e.currentTarget as HTMLButtonElement));
    };
    area.querySelector("#acDelGo")!.addEventListener("click", () => void (async () => {
      if (val("#acDelIn") !== "DELETE") { toast("Type DELETE to confirm"); return; }
      const go = area.querySelector<HTMLButtonElement>("#acDelGo")!, skW = area.querySelector<HTMLElement>("#acDelSkW")!, pass = area.querySelector<HTMLInputElement>("#acDelPass")!.value;
      if (!pass) { toast("Type your passphrase"); return; }
      go.disabled = true; say("Checking your passphrase…");
      try {
        if (!(await passphraseRight(s, pass, skW.hidden ? undefined : val("#acDelSk")))) { go.disabled = false; say("That passphrase doesn't match."); return; }
      } catch (e) {
        go.disabled = false;
        if (e instanceof SecretKeyNeeded) { skW.hidden = false; say("This device doesn't have your Secret Key: type it from your Emergency Kit."); } else say(err(e));
        return;
      }
      await start(go);
    })());
  });
}

/** Admin's own page (approved mockup, 10 Dec 2026): counts, then grouped rows; each row opens its part
    (#/settings/admin/<part>). People are added by their sign-up email. */
const ADMIN_PARTS: [string, string, string, string][] = [
  ["acct", "Accounts", "Everyone who uses the app", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-5-6"], ["claude", "Claude access", "Who can ask Claude · add by email", "M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"], ["free", "Free Web & family", "Given without payment · add by email", "M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C10 3 6 4 7 7M12 7c2-4 6-3 5 0"],
  ["pv", "Private space", "Your hidden chats", "M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3"], ["act", "Activity log", "Each open of the app on this phone", "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2"],
  ["drive", "Drive copies", "Your files against what's in your Drive", "M4 15a4 4 0 0 1 2-7.5A6 6 0 0 1 17.5 9 4 4 0 0 1 18 17H6a2 2 0 0 1-2-2zM12 11v5M9.5 13.5L12 16l2.5-2.5"], ["err", "Errors", "When the app breaks for someone", "M12 3l10 18H2zM12 10v5M12 18v.01"], ["health", "App Check, trash and speed", "Is this device genuine; the daily clean-up; start-up time", "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8 12l3 3 5-5"],
  ["use", "Firebase usage", "Cost so far and this month's forecast", "M4 20V10M10 20V4M16 20v-7M22 20H2"],
  ["key", "Secret key", "Hides Admin and the loans you mark hidden", "M15 7a4 4 0 1 1-3.9 5H4v3H2v-5h9.1A4 4 0 0 1 15 7z"],
];
/** The glass picture for each part. */
const AD_PIC: Record<string, string> = { acct: "people", claude: "bulb", free: "star", pv: "lock", act: "records", drive: "cloud", err: "hammer", health: "shield", use: "bars", key: "key" };
/** Private space stays out of Admin's list until the version in About is tapped 7 times (owner, 11 Dec 2026); its page still
    opens by its address. The Activity log is always in the list on the phone (24 Dec 2026: he couldn't find it). */
const MORE_KEY = "av.admin.more";
export const adminMore = (): boolean => { try { return localStorage.getItem(MORE_KEY) === "1"; } catch { return false; } };
export function toggleAdminMore(): boolean { const on = !adminMore(); try { if (on) localStorage.setItem(MORE_KEY, "1"); else localStorage.removeItem(MORE_KEY); } catch { /* private window */ } return on; }
export const adminPart = (): string => { const p = location.hash.replace(/^#\/?/, "").split("/")[2] ?? ""; return ADMIN_PARTS.some(([k]) => k === p) ? p : ""; };
const NEW_PARTS: Record<string, string> = { free: "Free plans", health: "App check, trash and speed" };
export const adminTitle = (): string => (isNew() ? NEW_PARTS[adminPart()] : "") || (ADMIN_PARTS.find(([k]) => k === adminPart())?.[1] ?? "Admin");
export function adminCard(): string {
  if (!ctx.session || !isOwner()) return "";
  const part = adminPart(), sec = (k: string, body: string): string => html`<div class="adsec" data-sec="${k}" ${part === k ? "" : "hidden"}>${raw(body)}</div>`;
  const prv = [...(adminMore() ? ["pv"] : []), ...(actAvailable() ? ["act"] : [])];
  const rows = (keys: string[]): string => html`<section class="card setgrp">${raw(keys.map((k) => { const [, t, d] = ADMIN_PARTS.find(([x]) => x === k)!; return html`<a class="row morow setrow" href="${k === "act" ? "#/activity" : `#/settings/admin/${k}`}" ${raw(k === "act" ? 'id="acOpen"' : "")}>${raw(pic(AD_PIC[k] ?? "gear", 44))}<span class="main"><span class="t">${t}</span><span class="s">${d}</span></span><span class="chev" aria-hidden="true">›</span></a>`; }).join(""))}</section>`;
  if (isNew()) return newAdmin({ part, names: Object.fromEntries(ADMIN_PARTS.map(([k, t]) => [k, NEW_PARTS[k] ?? t])), priv: prv, keySet: keySet(), pv: !pvAvailable() ? "" : pvSpace() ? "open" : "none", check: appCheckSeen,
    starts: lastStarts().map((x) => ({ at: new Date(x.at).toLocaleString("en-IN", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }), secs: (x.steps.find(([k]) => k === "first-page")?.[1] ?? 0) / 1000, steps: x.steps.map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}s`).join(", ") })) });
  return html`<section class="adpage" id="adCard">
    <div class="adstats" id="adStats" ${part ? "hidden" : ""}><span><span class="note">Accounts</span><b>…</b></span><span><span class="note">Active this week</span><b>…</b></span><span><span class="note">Claude today</span><b>…</b></span></div>
    <div ${part ? "hidden" : ""}><div class="sh setsh"><h3 aria-level="2">People</h3></div>${raw(rows(["acct", "claude", "free"]))}${raw(prv.length ? html`<div class="sh setsh"><h3 aria-level="2">Private</h3></div>${raw(rows(prv))}` : "")}<div class="sh setsh"><h3 aria-level="2">Health of the app</h3></div>${raw(rows(["drive", "use", "err", "health"]))}<div class="sh setsh"><h3 aria-level="2">Privacy</h3></div>${raw(rows(["key"]))}</div>
    ${raw(sec("acct", html`<section class="card"><div class="list" id="auList"><p class="note">Loading…</p></div>
      <p class="note">The name and email each person signed up with. Tap someone to switch Claude on or give a free plan.</p></section>`))}
    ${raw(sec("claude", html`<section class="card"><div id="adList"><p class="note">Loading…</p></div>
      <div class="adadd"><input class="skin" id="adEmail" type="email" placeholder="Their sign-up email" aria-label="Their email" autocomplete="off"><input class="skin" id="adName" placeholder="Name (only you see it)" aria-label="A name only you see" autocomplete="off"><button class="btn pri" type="button" id="adAdd">Add</button></div>
      <p class="note">Claude costs you per question, so it's off for everyone you don't add. You see counts only, never anyone's data.</p></section>`))}
    ${raw(sec("free", html`<section class="card"><div id="gfList"><p class="note">Loading…</p></div>
      <div class="gfadd"><input class="skin" id="gfEmail" type="email" placeholder="Their sign-up email" aria-label="Their email" autocomplete="off"><input class="skin" id="gfName" placeholder="Name (only you see it)" aria-label="A name only you see" autocomplete="off">
      <div class="seg gfseg" role="radiogroup" aria-label="What to give"><button type="button" class="on" data-gfp="web" aria-pressed="true">Web</button><button type="button" data-gfp="web_family" aria-pressed="false">Web + Family</button></div>
      <button class="btn pri" type="button" id="gfAdd">Give free</button></div>
      <p class="note">For family, friends and colleagues. No payment; you can take it back any time (their data stays; only the web, inviting and extra documents stop). Your wife needs nothing here: your family space covers her.</p></section>`))}
    ${raw(sec("pv", html`<section class="card">${raw(pvAvailable() ? (pvSpace() ? html`<p class="note">Open it by typing its secret word in Search. Start chats with + (each has its own lock); change your word and PIN in its Settings.</p>` : html`<p class="note">Hidden from everyone: chats, photos and videos only you and the people you invite see. Choose a secret word (typed in Search, it opens the space), then a PIN.</p>
      <form class="gfadd" id="pvNew"><input class="skin" id="pvNewWord" type="text" placeholder="Secret word (at least 6 letters)" aria-label="Secret word" autocomplete="off"><button class="btn pri" type="submit" id="pvStart">Start the private space</button></form>`) : "")}</section>`))}
    ${raw(sec("drive", html`<section class="card"><div class="list" id="drvList"><p class="note">Checking your Drive…</p></div>
      <p class="note">Files you attached are kept only in your Drive, in the Akhila Vrutta folder (encrypted). Private chats are checked inside the private space: its Settings › Drive copies.</p></section>
      <div class="sh setsh"><h3 aria-level="2">Drive links</h3></div>
      <section class="card"><div class="list" id="lkList"></div>
      <div class="btns"><button type="button" class="btn" id="lkTest">Test Drive link</button></div>
      <p class="note">Chat and family files go from the sender's Drive to the others' by a link (the files are encrypted). The test puts a small file in your Drive, reads it back the way the other phones do, and removes it.</p></section>`))}
    ${raw(sec("use", html`<section class="card" id="useBox"><p class="note">Reading this month's usage…</p></section>`))}
    ${raw(sec("key", html`<section class="card"><p class="note">${keySet() ? "A secret key is set. Admin is hidden everywhere until you type the key in Search, and shows until you leave it. Loans you mark hidden show as \u201cOther loans\u201d until then, and until you leave Money." : "Set a secret key and Admin disappears from Settings. Type the key in Search to open it again. Loans you mark hidden (on each loan) stay as \u201cOther loans\u201d until you type it."}</p>
      <form class="gfadd" id="akForm"><input class="skin" id="akWord" type="password" placeholder="${keySet() ? "New secret key" : "Secret key (at least 4 characters)"}" aria-label="Secret key" autocomplete="off"><button class="btn pri" type="submit">${keySet() ? "Change key" : "Set key"}</button></form>
      ${raw(keySet() ? html`<div class="btns"><button class="btn" type="button" id="akClear">Remove the key</button></div>` : "")}
      <p class="note">Only a salted fingerprint of the key is kept, encrypted with your data; nobody, not even the app, can read it back. Keep it somewhere safe: without it, Admin can't be opened.</p></section>`))}
    ${raw(sec("err", html`<section class="card"><div id="erList"><p class="note">Loading…</p></div>
      <p class="note">What broke, and where in the code: never anyone's data. <button class="lnk" type="button" id="erClear">Clear</button></p></section>`))}
    ${raw(sec("health", html`<section class="card"><p class="note" id="adAc">${appCheckSeen === null ? "App Check on this device: not checked yet (reopen the app)" : appCheckSeen ? "App Check on this device: verified ✓ (this device would keep working when it's enforced)" : "App Check on this device: NOT verified ✗ (this device would be blocked if it were enforced)"}</p><p class="note" id="adTrash">Trash emptied: …</p></section>
      <section class="card"><h3>Start-up on this device</h3>${raw(lastStarts().length ? html`<div class="list">${raw(lastStarts().map((r) => html`<div class="row"><div class="main"><div class="t">${(r.steps.find(([k]) => k === "first-page")?.[1] ?? 0) / 1000}s to the first page</div><div class="s">${new Date(r.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })} · ${r.steps.map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}s`).join(" · ")}</div></div></div>`).join(""))}</div>` : html`<p class="note">Nothing measured yet: lock and open the app once.</p>`)}
      <p class="note">From the fingerprint (or passphrase) to the first page: opening your data from this phone, then the cloud's latest.</p></section>`))}
  </section>`;
}

export function wireAdmin(root: HTMLElement): void {
  const card = root.querySelector<HTMLElement>("#adCard");
  if (!card) return;
  // the secret key (21 Dec 2026)
  card.querySelector<HTMLFormElement>("#akForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const w = card.querySelector<HTMLInputElement>("#akWord")!.value;
    void setKey(w).then(() => { toast("Secret key set. Admin is hidden once you leave it; type the key in Search to open it."); window.dispatchEvent(new HashChangeEvent("hashchange")); }, (x: unknown) => toast(x instanceof Error ? x.message : String(x)));
  });
  card.querySelector("#akClear")?.addEventListener("click", () => askConfirm("Remove the secret key? Admin shows in Settings again, and hidden loans show by name.", "Remove", () => { clearKey(); toast("Secret key removed"); window.dispatchEvent(new HashChangeEvent("hashchange")); }));
  // the new design: what's loaded also shows on Admin's own page, beside each part's name
  const say = (k: string, t: string): void => { const el = card.querySelector(`#ad-${k}`); if (el) el.textContent = t; };
  const bad = (id: string, e: unknown): void => { const el = card.querySelector(id); if (el) el.innerHTML = isNew() ? failed(`Couldn't load: ${err(e)}`) : html`<p class="note err">Couldn't load: ${err(e)}</p>`; };
  const list = async (): Promise<void> => {
    try {
      const r = (await (await callable("adminAiList"))({})).data as { people: { uid: string; name: string; on: boolean; today: number }[] };
      if (isNew()) { card.querySelector("#adList")!.innerHTML = adClaude(r.people); say("claude", `${r.people.filter((p) => p.on).length + 1} can ask`); return; }
      card.querySelector("#adList")!.innerHTML = html`<div class="adrow"><span><b>You</b><span class="note">Always on · 40 a day</span></span></div>${raw(r.people.map((p) => html`<div class="adrow"><span><b>${p.name || "No name"}</b><span class="note"><code>${short(p.uid)}</code>${p.today ? ` · ${p.today} today` : ""}</span></span><label class="adsw"><input type="checkbox" data-uid="${p.uid}" data-name="${p.name}" ${p.on ? "checked" : ""} aria-label="Claude for ${p.name || p.uid}"></label><button class="btn ghost" type="button" data-rm="${p.uid}" aria-label="Remove ${p.name || p.uid}">✕</button></div>`).join(""))}`;
    } catch (e) { bad("#adList", e); }
  };
  const set = async (data: Record<string, unknown>, msg: string): Promise<void> => {
    try { await (await callable("adminAiSet"))(data); toast(msg); await list(); } catch (e) { toast(`Couldn't save: ${err(e)}`); }
  };
  void (async () => {
    try {
      const r = (await (await callable("adminStats"))({})).data as { accounts: number; active: number; asksToday: number; trash: { at: number; removed: number; failed: number } | null };
      if (isNew()) {
        const x = r.trash; say("acct", `${r.accounts} ${r.accounts === 1 ? "person" : "people"}, ${r.active} active this week`); card.querySelector("#adStats")!.textContent = `Claude today: ${r.asksToday}`;
        card.querySelector("#adTrash")!.innerHTML = adTrash(x?.at ? { removed: x.removed, failed: x.failed, when: new Date(x.at).toLocaleString("en-IN", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }) } : null); return;
      }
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
      if (isNew()) { say("free", r.people.length ? `${r.people.length} given` : "None given"); card.querySelector("#gfList")!.innerHTML = adGifts(r.people.map((p) => ({ uid: p.uid, name: p.name, plan: p.plan === "web_family" ? "Web and Family" : "Web", since: p.since ? new Date(p.since).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "" }))); return; }
      card.querySelector("#gfList")!.innerHTML = r.people.length ? r.people.map((p) => html`<div class="adrow"><span><b>${p.name || "No name"}</b><span class="note"><code>${short(p.uid)}</code>${p.since ? ` · since ${new Date(p.since).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}</span></span><span class="gfpill">${p.plan === "web_family" ? "Web + Family" : "Web"}</span><button class="btn ghost" type="button" data-gfrm="${p.uid}" data-gfname="${p.name}" aria-label="Take back from ${p.name || p.uid}">✕</button></div>`).join("") : html`<p class="note">Nobody yet.</p>`;
    } catch (e) { bad("#gfList", e); }
  };
  const give = async (data: Record<string, unknown>, msg: string): Promise<boolean> => {
    try { await (await callable("adminGiftSet"))(data); toast(msg); await gifts(); return true; } catch (e) { toast(`Couldn't save: ${err(e)}`); return false; }
  };
  void gifts();
  // Accounts (approved mockup, 11 Dec 2026): everyone, by sign-up name and email; tap for Claude or a free plan
  type AU = { uid: string; you: boolean; name: string; email: string | null; plan: string; gift: string | null; claude: boolean; seen: number; android?: boolean; web?: boolean };
  let people: AU[] = [];
  const ago = (ms: number): string => { if (!ms) return "never opened"; const d = Math.floor((Date.now() - ms) / 864e5); return d <= 0 ? "opened today" : d === 1 ? "opened yesterday" : d < 30 ? `opened ${d} days ago` : `opened ${new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`; };
  const accounts = async (): Promise<void> => {
    const el = card.querySelector<HTMLElement>("#auList"); if (!el) return;
    try {
      people = ((await (await callable("adminUsers"))({})).data as { people: AU[] }).people;
      const tag = (p: AU): string => p.android && p.web ? "Android + web" : p.android ? "Android" : p.web ? "Website" : "Not yet known";
      const nA = people.filter((p) => p.android).length, nW = people.filter((p) => p.web && !p.android).length, wk = people.filter((p) => p.seen > Date.now() - 7 * 864e5).length;
      if (isNew()) { el.innerHTML = adAccounts(people.map((p) => ({ uid: p.uid, you: p.you, name: p.name, plan: p.plan, claude: p.claude, seen: ago(p.seen).replace(/^o/, "O").replace(/^n/, "N"), on: tag(p) })), wk, nA, nW); return; }
      const head = html`<div class="austats"><span><span class="note">Android app</span><b>${String(nA)}</b></span><span><span class="note">Website only</span><b>${String(nW)}</b></span></div><p class="note auof">Of ${String(people.length)} accounts · ${String(wk)} opened this week</p>`;
      el.innerHTML = head + people.map((p) => html`<button type="button" class="row aurow" data-au="${p.uid}" ${p.you ? "disabled" : ""}><span class="lnav" aria-hidden="true">${(p.you ? "Y" : p.name || p.email || "?").slice(0, 1).toUpperCase()}</span><span class="main"><span class="t">${p.you ? "You" : p.name || "No name"}</span>${raw(p.email ? html`<span class="s auemail">${p.email}</span>` : "")}<span class="s">${p.plan}${p.claude && !p.you ? " · Claude" : ""} · ${ago(p.seen)}</span></span><span class="autag${p.android ? " app" : ""}">${tag(p)}</span>${raw(p.you ? "" : '<span class="pvchev" aria-hidden="true">›</span>')}</button>`).join("") || html`<p class="note">Nobody yet.</p>`;
    } catch (e) { el.innerHTML = isNew() ? failed(`Couldn't load: ${err(e)}`) : html`<p class="note err">Couldn't load: ${err(e)}</p>`; }
  };
  if (adminPart() === "acct") void accounts();
  // Drive copies (approved mockup, 11 Dec 2026): each area's attached files against the Akhila Vrutta folder
  const drvCheck = async (): Promise<void> => {
    const el = card.querySelector<HTMLElement>("#drvList"); if (!el) return;
    if (driveCheckNeedsTap()) { el.innerHTML = isNew() ? adDriveAsk() : html`<div class="row"><div class="main"><div class="t">Google Drive needs your OK on this browser</div></div><button type="button" class="btn sm" id="drvAllow">Allow Drive</button></div>`; el.querySelector("#drvAllow")!.addEventListener("click", () => void connectDrive().then(drvCheck, (e) => toast(err(e)))); return; }
    try {
      const there = new Set((await vaultIndex()).map((f) => f.id));
      const groups = new Map<string, { n: number; ok: number }>();
      const area = (c: string): string => (/^rc/.test(c) ? "Records" : /^hl/.test(c) ? (__HEALTH__ ? "Health" : "Other") : /^(doc|hh)/.test(c) ? "Documents, Household" : "Other");
      for (const f of (ctx.store?.all<FileRec>(FILES) ?? []).filter((x) => !x.deleted && x.drive)) {
        const g = groups.get(area(f.owner?.c ?? "")) ?? { n: 0, ok: 0 };
        g.n++; if (there.has(f.drive)) g.ok++;
        groups.set(area(f.owner?.c ?? ""), g);
      }
      for (const k of ["Documents, Household", "Records"]) if (!groups.has(k)) groups.set(k, { n: 0, ok: 0 });
      if (isNew()) { el.innerHTML = adDrive([...groups].map(([k, g]) => ({ name: k.replace(", ", " and "), n: g.n, ok: g.ok }))); return; }
      el.innerHTML = [...groups].map(([k, g]) => html`<div class="row"><span class="drvok ${g.ok === g.n ? "ok" : "bad"}" aria-hidden="true">${g.ok === g.n ? "✓" : "!"}</span><div class="main"><div class="t">${k}</div><div class="s">${g.n ? `${g.n} file${g.n === 1 ? "" : "s"} · ${g.ok === g.n ? `all ${g.n}` : `${g.ok}`} in Drive${g.ok < g.n ? ` · ${g.n - g.ok} missing (removed from Drive?)` : ""}` : "No files"}</div></div></div>`).join("");
    } catch (e) { el.innerHTML = html`<p class="note err">Couldn't check: ${err(e)}</p>`; }
  };
  if (adminPart() === "drive") void drvCheck();
  // Drive links (approved plan, 12 Dec 2026): can the other phones read a linked file; what's waiting in Firebase
  const famWaiting = (): { n: number; bytes: number } => { const w = familyOpen() ? famOwn<FileRec>(FILES).filter((f) => (f.fam ?? 0) > 0) : []; return { n: w.length, bytes: w.reduce((t, f) => t + f.size, 0) }; };
  const mb = (b: number): string => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  const lkDraw = (test = linkDrive.lastTest): void => {
    const el = card.querySelector<HTMLElement>("#lkList"); if (!el) return;
    const st = linkDrive.stats(), w = famWaiting();
    const row = (ok: boolean | null, t: string, sub: string): string => isNew() ? adLinks([{ ok, t, sub: sub.replace(/ · /g, ", ") }]).replace(/^<div class="o-panel">|<\/div>$/g, "") : html`<div class="row"><span class="drvok ${ok === null ? "" : ok ? "ok" : "bad"}" aria-hidden="true">${ok === null ? "·" : ok ? "✓" : "!"}</span><div class="main"><div class="t">${t}</div><div class="s">${sub}</div></div></div>`;
    const step = (v: string): boolean => v === "ok";
    const rowsHtml = (test ? [
      row(step(test.upload), "Put a test file in your Drive", step(test.upload) ? "Done" : test.upload),
      ...(test.upload === "ok" ? [row(step(test.share), "Made a link to it", step(test.share) ? "Done" : test.share)] : []),
      ...(test.share === "ok" ? [row(step(test.key), "Read it by the link, as another phone would", step(test.key) ? "Works: chat and family files stay out of Firebase" : `${test.key}. Until this works, Firebase carries each file until the other phones have their own copy.`)] : []),
    ] : [row(st.keyOk, "Other phones can read a linked file", st.keyOk === null ? `Not checked yet: tap ${isNew() ? "Test now" : "Test Drive link"}` : st.keyOk ? `Yes (checked ${new Date(st.keyAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })})` : `No: ${st.last || "the app's key can't read Drive"}. Firebase carries files meanwhile.`)]).join("")
      + row(w.n === 0, "Family files waiting in Firebase", w.n ? `${String(w.n)} (${mb(w.bytes)}), until every member has their own copy` : "None")
      + (st.own + st.key + st.failed ? row(st.failed === 0, "Fetched by link on this phone", `${String(st.own)} with your sign-in · ${String(st.key)} with the app's key${st.failed ? ` · ${String(st.failed)} couldn't` : ""}`) : "");
    el.innerHTML = isNew() ? `<div class="o-panel">${rowsHtml}</div>` : rowsHtml;
  };
  if (adminPart() === "drive") lkDraw();
  card.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("#lkTest");
    if (!b || b.disabled) return;
    if (driveCheckNeedsTap()) { void connectDrive().then(() => b.click(), (x) => toast(err(x))); return; }
    b.disabled = true; b.textContent = "Testing…";
    void testLink().then((t) => lkDraw(t), (x) => toast(err(x))).finally(() => { b.disabled = false; b.textContent = isNew() ? "Test now" : "Test Drive link"; });
  });
  // Firebase usage (approved mockup, 12 Dec 2026): an estimate at list prices, from Cloud Monitoring's counts
  const useLoad = async (): Promise<void> => {
    const el = card.querySelector<HTMLElement>("#useBox"); if (!el) return;
    try {
      // the look check (tests/e2e/tour.mjs) hands in made-up counts; the app asks the function
      const r = (window as { AV_USAGE?: UsageReply }).AV_USAGE ?? (await (await callable("adminUsage"))({})).data as UsageReply;
      const sm = summarise(r), w = famWaiting(), monthName = new Date(`${r.month}-15T12:00:00Z`).toLocaleDateString("en-IN", { month: "long" });
      const lastDay = new Date(Date.UTC(Number(r.month.slice(0, 4)), Number(r.month.slice(5, 7)), 0)).getUTCDate();
      const when = (d: string): string => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
      const meter = (k: "reads" | "writes" | "deletes", label: string): string => {
        const d = sm.busiest[k], n = d?.[k] ?? 0, pct = Math.round((n / FREE[k]) * 100);
        return html`<div class="userow"><div class="usehd"><b>${label}</b><span class="note">${count(n)} of ${count(FREE[k])} free${d ? ` · ${when(d.day)}` : ""}</span></div><div class="usebar${pct > 100 ? " over" : ""}" role="img" aria-label="${label}: ${String(pct)}% of the free daily allowance"><i style="width:${String(Math.min(100, Math.max(n ? 2 : 0, pct)))}%"></i></div></div>`;
      };
      const maxR = Math.max(FREE.reads, ...sm.days.map((d) => d.reads));
      const chart = sm.days.length ? html`<div class="usechart" role="img" aria-label="Reads each day this month, against the free 50,000">${raw(sm.days.map((d) => html`<span title="${when(d.day)}: ${count(d.reads)} reads, ${count(d.writes)} writes" class="${d.reads > FREE.reads ? "over" : ""}"><i style="height:${String(Math.max(d.reads ? 2 : 0, Math.round((d.reads / maxR) * 100)))}%"></i></span>`).join(""))}<em style="bottom:${String(Math.round((FREE.reads / maxR) * 100))}%"></em></div><p class="note usekey">Reads each day · the line is the free 50,000</p>` : "";
      const ai = r.ai;
      if (isNew()) {
        const m = (k: "reads" | "writes" | "deletes", name: string): AdUse["meters"][number] => { const d = sm.busiest[k], n = d?.[k] ?? 0; return { name, used: count(n), free: count(FREE[k]), pct: Math.round((n / FREE[k]) * 100), day: d ? when(d.day) : "" }; };
        el.innerHTML = adUse({ month: monthName, soFar: usd(sm.soFar), forecast: usd(sm.forecast), by: `${String(lastDay)} ${monthName}`, inside: sm.overFree ? `Past the free limit on ${String(sm.overFree)} day${sm.overFree === 1 ? "" : "s"}` : "Inside the free daily limit on every day", err: r.err, denied: r.errCode === "denied",
          meters: [m("reads", "Reads"), m("writes", "Writes"), m("deletes", "Deletes")], days: sm.days.map((d) => ({ h: Math.max(d.reads ? 2 : 0, Math.round((d.reads / maxR) * 100)), over: d.reads > FREE.reads, says: `${when(d.day)}: ${count(d.reads)} reads` })), line: Math.round((FREE.reads / maxR) * 100), first: sm.days[0] ? when(sm.days[0].day) : "", last: sm.days.length ? when(sm.days[sm.days.length - 1]!.day) : "",
          calls: count(sm.calls), callsFree: `Free: ${CALLS_FREE / 1e5} lakh a month${sm.callsCost ? `. ${usd(sm.callsCost)} past that` : ""}`, waiting: w.n ? `${String(w.n)} (${mb(w.bytes)})` : "None", asks: ai ? `${count(ai.asks)} question${ai.asks === 1 ? "" : "s"}` : "None yet", tokens: ai ? `${count(ai.inTok + ai.cacheRead + ai.cacheWrite)} tokens in, ${count(ai.outTok)} out` : "" });
        return;
      }
      el.outerHTML = html`<div id="useBox">
        ${raw(r.err ? html`<section class="card"><p class="note err">${r.err}</p>${raw(r.errCode === "denied" ? html`<p class="note">To allow it: Google Cloud console › IAM & Admin › IAM › the "Default compute service account" › Edit › Add another role › <b>Monitoring Viewer</b> › Save. Then open this again.</p>` : "")}</section>` : html`
        <div class="adstats usestats"><span><span class="note">So far in ${monthName}</span><b>${usd(sm.soFar)}</b></span><span><span class="note">Forecast by ${String(lastDay)} ${monthName.slice(0, 3)}</span><b>${usd(sm.forecast)}</b></span></div>
        <p class="note">${sm.overFree ? `The free daily allowance was passed on ${String(sm.overFree)} day${sm.overFree === 1 ? "" : "s"} this month.` : "Within the free daily allowance every day this month."} The forecast assumes the last 7 days' pace for the ${String(sm.daysLeft)} day${sm.daysLeft === 1 ? "" : "s"} left. An estimate at Google's list prices; the real bill is in the Firebase console › Usage and billing.</p>
        <div class="sh setsh"><h3 aria-level="2">Busiest day against the free daily allowance</h3></div>
        <section class="card">${raw(meter("reads", "Reads"))}${raw(meter("writes", "Writes"))}${raw(meter("deletes", "Deletes"))}${raw(chart)}</section>
        <div class="sh setsh"><h3 aria-level="2">Cloud Functions</h3></div>
        <section class="card"><div class="row"><div class="main"><div class="t">${count(sm.calls)} calls this month</div><div class="s">${CALLS_FREE / 1e5} lakh a month are free${sm.callsCost ? ` · ${usd(sm.callsCost)} past that` : ""}</div></div></div></section>`)}
        <div class="sh setsh"><h3 aria-level="2">Waiting in Firebase</h3></div>
        <section class="card"><div class="row"><div class="main"><div class="t">Family files: ${w.n ? `${String(w.n)} (${mb(w.bytes)})` : "none"}</div><div class="s">Only when a Drive link couldn't be read; removed once everyone has their own copy. Private chats: their Settings › Drive copies.</div></div></div></section>
        <div class="sh setsh"><h3 aria-level="2">Claude (billed by Anthropic, not Google)</h3></div>
        <section class="card"><div class="row"><div class="main"><div class="t">${ai ? `${count(ai.asks)} question${ai.asks === 1 ? "" : "s"} this month` : "No questions counted yet this month"}</div><div class="s">${ai ? `${count(ai.inTok + ai.cacheRead + ai.cacheWrite)} tokens in (${count(ai.cacheRead)} from the cache) · ${count(ai.outTok)} out · ` : "Counted from 12 Dec 2026 · "}its bill is in the Claude Console</div></div></div></section>
      </div>`;
    } catch (e) { el.innerHTML = isNew() ? failed(`Couldn't load: ${err(e)}`) : html`<p class="note err">Couldn't load: ${err(e)}</p>`; }
  };
  if (adminPart() === "use") void useLoad();
  const personSheet = (p: AU): void => {
    const nm = p.name || p.email || "them";
    openSheet(nm, html`<p class="note">${p.email ?? ""}</p>
      <div class="list"><div class="row"><div class="main"><div class="t">Claude</div><div class="s">Costs you per question</div></div><button type="button" class="pvswitch${p.claude ? " on" : ""}" id="auAi" role="switch" aria-checked="${String(p.claude)}" aria-label="Claude"><span class="pvsr">${p.claude ? "On" : "Off"}</span></button></div></div>
      <h3>Free plan</h3><div class="seg" role="radiogroup" aria-label="Free plan" id="auGift">${raw([["", "None"], ["web", "Web"], ["web_family", "Web + Family"]].map(([k, t]) => html`<button type="button" data-g="${k}" aria-pressed="${String((p.gift ?? "") === k)}" class="${(p.gift ?? "") === k ? "on" : ""}">${t}</button>`).join(""))}</div>
      <div class="btns"><button type="button" class="btn" id="auDone">Done</button></div>`, (s) => {
      s.querySelector("#auDone")!.addEventListener("click", () => closeModal());
      s.querySelector("#auAi")!.addEventListener("click", () => { const on = !p.claude; void set({ uid: p.uid, name: nm, on }, on ? `Claude switched on for ${nm}` : `Claude switched off for ${nm}`).then(() => { p.claude = on; const b = s.querySelector<HTMLElement>("#auAi")!; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); b.querySelector(".pvsr")!.textContent = on ? "On" : "Off"; void accounts(); }); });
      s.querySelectorAll<HTMLElement>("#auGift [data-g]").forEach((b) => b.addEventListener("click", () => {
        const g = b.dataset.g ?? "";
        if (g === (p.gift ?? "")) return;
        void give(g ? { uid: p.uid, name: nm, plan: g } : { uid: p.uid, remove: true }, g ? `${g === "web_family" ? "Web + Family" : "Web"} given to ${nm}` : `Free plan taken back from ${nm}`).then((done) => {
          if (!done) return; p.gift = g || null; s.querySelectorAll<HTMLElement>("#auGift [data-g]").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on)); }); void accounts();
        });
      }));
    });
  };
  // error reports (3 Dec 2026)
  type Err = { id?: string; fixed?: number; back?: boolean; msg: string; where: string; plat: string; ver: string; page: string; n: number; people: number; last: number };
  const errRow = (x: Err): string => { const self = /^Month-end self-check/.test(x.msg); return html`<div class="adrow${self ? " selfchk" : ""}"><span>${raw(self ? `<span class="selftag">Money self-check</span><br>` : "")}<b>${x.msg}</b><span class="note">${x.back ? "Came back after it was fixed · " : ""}${x.plat === "android" ? "Android" : "Web"} · ${x.page || "?"} · ${String(x.n)}× · ${String(x.people)} ${x.people === 1 ? "person" : "people"} · ${x.last ? new Date(x.last).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : ""} · ${x.ver}<br><code>${x.where}</code></span></span>${raw(x.id ? html`<button type="button" class="btn sm" data-er${raw(x.fixed ? "open" : "fix")}="${x.id}">${x.fixed ? "Open again" : "Mark as fixed"}</button>` : "")}</div>`; };
  const errs = async (ask: { clear?: true; fixed?: string; open?: string } = {}): Promise<void> => {
    try {
      const r = (await (await callable("adminErrors"))(ask)).data as { errors: Err[] }, now = r.errors.filter((x) => !x.fixed), done = r.errors.filter((x) => x.fixed);
      if (isNew()) {
        const mk = (x: Err): AdError => ({ id: x.id ?? "", fixed: !!x.fixed, self: /^Month-end self-check/.test(x.msg), back: !!x.back, msg: x.msg, when: x.last ? new Date(x.last).toLocaleString("en-IN", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" }) : "", page: `${x.page || "?"}, ${x.plat === "android" ? "Android" : "Web"}`, n: x.n, people: x.people, where: x.where, ver: x.ver });
        card.querySelector("#erList")!.innerHTML = adErrors(now.map(mk), done.map(mk)); card.querySelector("#adWrong")!.innerHTML = adWrong(now.length); say("err", now.length ? `${now.length} to look at` : "Nothing to look at"); return;
      }
      card.querySelector("#erList")!.innerHTML = (now.length ? now.map(errRow).join("") : html`<p class="note">${done.length ? "Nothing left to fix." : "No errors reported"}</p>`) + (done.length ? html`<details class="erdone"><summary>Fixed, ${String(done.length)}</summary>${raw(done.map(errRow).join(""))}</details>` : "");
    } catch (e) { bad("#erList", e); const w = card.querySelector("#adWrong"); if (w) w.innerHTML = adWrong(null); }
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
    const au = t.closest<HTMLElement>("[data-au]");
    if (au) { const p = people.find((x) => x.uid === au.dataset.au); if (p && !p.you) personSheet(p); return; }
    const ef = t.closest<HTMLElement>("[data-erfix],[data-eropen]");
    if (ef) { (ef as HTMLButtonElement).disabled = true; const id = ef.dataset.erfix; void errs(id ? { fixed: id } : { open: ef.dataset.eropen! }).then(() => toast(id ? "Marked as fixed" : "Open again")); return; }
    if (t.closest("#erClear")) { void errs({ clear: true }).then(() => toast("Errors cleared")); return; }
    const seg = t.closest<HTMLElement>("[data-gfp]");
    if (seg) { card.querySelectorAll<HTMLElement>("[data-gfp]").forEach((b) => { b.classList.toggle("on", b === seg); b.setAttribute("aria-pressed", String(b === seg)); }); return; }
    const grm = t.closest<HTMLElement>("[data-gfrm]");
    if (grm) {
      const who = grm.dataset.gfname || "them";
      askConfirm(`Take back Web & family from ${who}? Their data stays; the web, inviting and adding documents over 10 stop until they buy.`, "Take back", () => { void give({ uid: grm.dataset.gfrm, remove: true }, `Taken back from ${who}`); });
      return;
    }
    // people are added by their sign-up email (10 Dec 2026; was a pasted user ID)
    const byEmail = async (id: string): Promise<{ uid: string; name: string } | null> => {
      const p = await findPerson(card.querySelector<HTMLInputElement>(id)!.value).catch((x) => { toast(err(x)); return undefined; });
      if (p === null) toast(NOT_FOUND);
      return p ?? null;
    };
    if (t.closest("#gfAdd")) {
      const plan = card.querySelector<HTMLElement>("[data-gfp].on")?.dataset.gfp ?? "web";
      void byEmail("#gfEmail").then((p) => { if (!p) return; const name = card.querySelector<HTMLInputElement>("#gfName")!.value.trim() || p.name;
        void give({ uid: p.uid, name, plan }, `${plan === "web_family" ? "Web + Family" : "Web"} given to ${name}`).then((done) => { if (done) { card.querySelector<HTMLInputElement>("#gfEmail")!.value = ""; card.querySelector<HTMLInputElement>("#gfName")!.value = ""; } }); });
      return;
    }
    if (t.closest("#adAdd")) {
      void byEmail("#adEmail").then((p) => { if (!p) return; const name = card.querySelector<HTMLInputElement>("#adName")!.value.trim() || p.name;
        void set({ uid: p.uid, name, on: true }, `Claude switched on for ${name}`).then(() => { card.querySelector<HTMLInputElement>("#adEmail")!.value = ""; card.querySelector<HTMLInputElement>("#adName")!.value = ""; }); });
    }
  });
}
