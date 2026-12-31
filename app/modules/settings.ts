import { isNew } from "../core/look.ts";
import { newAbout, newAccount, newData, newPlanCard, newPrivacy, newRequests, newSettings, newUnlock } from "../orbit/setpages.ts";
import { accountCard, adminCard, adminPart, adminTitle, toggleAdminMore, wireAccount, wireAdmin } from "./account.ts";
import { pic } from "../sun/parts.ts";
import { agreed, POINTS } from "../core/consent.ts";
import { claudeOn, setClaude } from "../core/claudeswitch.ts";
import { turnOnClaude } from "../core/claudenotice.ts";
import { privacyCard } from "./privacy.ts";
import type { Module } from "./types.ts";
import { aiOn, isOwner } from "../core/ai.ts";
import { adminVisible } from "../core/adminkey.ts";
import { plan } from "../core/plan.ts";
import { isNative, nativeCall } from "../core/native.ts";
import { scheduleReminders } from "../core/reminders.ts";
import { closeRequest, findable, incoming, onRequests, securityCode, setFindable } from "../core/requests.ts";
import { acceptChat, pvSpace } from "../core/private.ts";
import { acceptFamily } from "../core/family.ts";
import { askConfirm, closeModal, openSheet } from "../core/ui.ts";
import { exportSheet } from "./money/ui/exportsheet.ts";
import { startMoney } from "./money/index.ts";
import { html, raw, toast } from "../core/dom.ts";
import { allSent, config, signOutNow } from "../core/firebase.ts";
import { backupDrive, lastBackup, type LogRec } from "../core/backup.ts";
import { replaceBackups } from "../core/backup-auto.ts";
import { connectDrive } from "../core/files.ts";
import { ctx } from "../core/app.ts";
import { bioCapable, changePassphrase, forgetDevice, MODE_LABEL, setMode, type UnlockMode } from "../core/vault.ts";
import { confirmPassphrase } from "../core/lock.ts";
import { BACKUP_LOG, META } from "../core/store.ts";
import { BAR_CHOICES, barLabel, dockTabs, setBarTabs, withFourth } from "../core/bar.ts";
import { MORE_SECTIONS } from "./more/index.ts";
/** The areas this build has (Health only on the website). */
const MODULES_IDS = (): string[] => ["today", "money", "habits", "docs", ...MORE_SECTIONS.map((x) => x.id)];
import { attachMeter, strength } from "../core/strength.ts";
import { backupCard, wireBackup } from "./backupcard.ts";
import { skCard, wireSk } from "./skcard.ts";
import { lookCard, wireLook } from "./lookcard.ts";
import { SecretKeyNeeded } from "../core/crypto.ts";
import { isEncryptedBackup, openOldBackup, parseOldExport, type Parsed } from "./money/import.ts";

const ICON = "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.5-1.5L17 5l-3-1-1 2h-2l-1-2-3 1 .5 1.8L6 8.3 4 8l-1 3 2 1v0l-2 1 1 3 2-.3 1.5 1.5L7 19l3 1 1-2h2l1 2 3-1-.5-1.8 1.5-1.5 2 .3 1-3z";

const LABELS: Record<string, string> = {
  txns: "transactions", accounts: "accounts", holdings: "investments", categories: "categories",
  recurring: "regular payments", loans: "loans", props: "properties", propItems: "property costs",
  trades: "broker trades", goals: "goals", payers: "payers", snaps: "month-end snapshots", settings: "settings",
};
const n = (x: number) => x.toLocaleString("en-IN");
const when = (iso: unknown) => typeof iso === "string" ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";

/** "26 Nov 2026 · f238961": the day it was built and its code (the same on the website and the phone). */
const version = (cfg: { build: string; built?: string }): string => `${cfg.built ? new Date(`${cfg.built}T00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) + " · " : ""}${cfg.build}`;

function dataCard(): string {
  const s = ctx.store;
  if (!s) return "";
  const meta = s.get(META, "money");
  const main = ["txns", "accounts", "holdings", "categories"].map((c) => `${n(s.count(c))} ${LABELS[c]}`).join(" · ");
  const imp = config().emulators ? html`<label class="btn ${meta ? "" : "pri"}" for="impFile">Import (test servers only)</label>
    <input id="impFile" type="file" accept=".json,application/json" hidden>` : "";
  if (isNew()) return newData({ has: !!meta, says: main.replaceAll(" · ", ", "), saving: s.pending ? `Saving ${n(s.pending)} change${s.pending === 1 ? "" : "s"}…` : "Everything is saved, encrypted, in your cloud", imp });
  return html`<section class="card" id="dataCard">
    <h2>Your data</h2>
    ${raw(meta ? html`<p>${main}</p>` : html`<p>Nothing in Money yet. Open Money to set it up.</p>`)}
    <p class="note">${s.pending ? `Saving ${n(s.pending)} change${s.pending === 1 ? "" : "s"}…` : "Everything is saved, encrypted, in your cloud."}</p>
    <div class="btns">${raw(meta ? html`<button type="button" class="btn" id="dlMine">Download my data</button><button type="button" class="btn" id="dlMineX">Excel</button>` : "")}${raw(imp)}</div>
    <div id="impArea"></div>
  </section>`;
}

/** Web & family (2 Dec 2026): what this account has, and the page to get it. */
function planCard(): string {
  if (!ctx.session) return "";
  const p = plan();
  const now = p.via === "owner" ? "Included for you" : p.via === "family" ? "Web, through your family" : p.via === "gift" ? (p.family ? "You have Web + Family (a gift)" : "You have Web (a gift)") : p.family ? "You have Web + Family" : p.web && p.via === "bought" ? "You have Web" : "The app is free; add the web and a family space, once";
  if (isNew()) return newPlanCard(p, now, p.via === "owner" || p.family ? "Details" : "See Web and family");
  return html`<section class="card" id="planCard">
    <h2>Web &amp; family</h2>
    <p>${now}</p>
    <div class="btns"><a class="btn ${p.via === "" && isNative() ? "pri" : ""}" href="#/plans">${p.via === "owner" || p.family ? "Details" : "See Web & family"}</a></div>
  </section>`;
}

function securityCard(): string {
  const s = ctx.session;
  if (!s) return "";
  if (isNew()) return newUnlock(s.mode, skCard());
  return html`<section class="card" id="secCard">
    <h2>Security</h2>
    <dl class="kv"><dt>This device</dt><dd>${MODE_LABEL[s.mode]}</dd></dl>
    <div class="btns">
      <button class="btn" type="button" id="secMode">Change how this device unlocks</button>
      <button class="btn" type="button" id="secPass">Change passphrase</button>
      <button class="btn" type="button" id="secLock">Lock now</button>
      <button class="btn ghost" type="button" id="secOut">Sign out of this device</button>
    </div>
    <div id="secArea"></div>
  </section>`;
}

async function wireImport(root: HTMLElement): Promise<void> {
  const input = root.querySelector<HTMLInputElement>("#impFile");
  const area = root.querySelector<HTMLElement>("#impArea");
  if (!input || !area) return;
  input.addEventListener("change", async () => {
    const f = input.files?.[0];
    input.value = "";
    if (!f) return;
    let j: unknown;
    try { j = JSON.parse(await f.text()); } catch { area.innerHTML = html`<p class="lockm err">That file isn't readable JSON.</p>`; return; }
    if (isEncryptedBackup(j)) {
      const enc = j;
      area.innerHTML = html`<form class="inl" id="impPassF"><label for="impPass">This is an encrypted backup. Enter your KP Money Planner passphrase:</label>
        <input id="impPass" type="password" autocomplete="off" required><button class="btn pri" type="submit">Open</button></form>`;
      area.querySelector("form")!.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const b = area.querySelector<HTMLButtonElement>("button")!;
        b.disabled = true; b.textContent = "Opening…";
        const x = await openOldBackup(enc, area.querySelector<HTMLInputElement>("#impPass")!.value);
        if (!x) { b.disabled = false; b.textContent = "Open"; toast("That passphrase doesn't open this backup."); return; }
        review(area, x);
      });
      return;
    }
    review(area, j);
  });
}

function review(area: HTMLElement, j: unknown): void {
  let p: Parsed;
  try { p = parseOldExport(j); } catch (e) { area.innerHTML = html`<p class="lockm err">${e instanceof Error ? e.message : "Couldn't read that file."}</p>`; return; }
  const list = Object.entries(p.counts).filter(([, v]) => v > 0).map(([k, v]) => `${n(v)} ${LABELS[k] ?? k}`).join(" · ");
  area.innerHTML = html`<div class="confirm"><p><b>In this file:</b> ${list}${p.exported ? ` (exported ${when(p.exported)})` : ""}.</p>
    <p>Importing <b>replaces everything</b> in Akhila Vrutta's money data with this file. Your KP Money Planner isn't touched.</p>
    <div class="btns"><button class="btn pri" type="button" id="impGo">Replace with this file</button><button class="btn ghost" type="button" id="impNo">Cancel</button></div>
    <p class="note" id="impProg"></p></div>`;
  area.querySelector("#impNo")!.addEventListener("click", () => { area.innerHTML = ""; });
  area.querySelector("#impGo")!.addEventListener("click", async () => {
    const store = ctx.store;
    if (!store) return;
    area.querySelectorAll("button").forEach((b) => (b.disabled = true));
    const prog = area.querySelector<HTMLElement>("#impProg")!;
    try {
      const r = await store.replaceAll(p.records, (d, t) => { prog.textContent = t ? `Encrypting and saving… ${n(d)} of ${n(t)}` : "Nothing has changed since the last import."; });
      toast(r.written + r.removed ? `Imported: ${n(r.written)} saved, ${n(r.removed)} removed` : "Already up to date");
      ctx.rerender();
    } catch (e) {
      prog.textContent = `Import stopped: ${e instanceof Error ? e.message : String(e)}. Run it again to finish; done parts aren't repeated.`;
      area.querySelectorAll("button").forEach((b) => (b.disabled = false));
    }
  });
}

async function wireSecurity(root: HTMLElement): Promise<void> {
  const s = ctx.session;
  const area = root.querySelector<HTMLElement>("#secArea");
  if (!s || !area) return;
  root.querySelector("#secLock")?.addEventListener("click", () => location.reload());
  root.querySelector("#secOut")?.addEventListener("click", (ev) => {
    const b = ev.currentTarget as HTMLButtonElement;
    if (!b.dataset.arm) { b.dataset.arm = "1"; b.textContent = "Tap again: sign out and remove this device's copy"; b.classList.add("danger"); return; }
    const out = async (): Promise<void> => { ctx.store?.close(); await forgetDevice(); await signOutNow(); location.reload(); };
    void (async () => {
      b.disabled = true;
      // changes that haven't reached the cloud would go with this device's copy (owner's choice, 23 Dec 2026: warn)
      if (!ctx.store?.pending && await allSent()) return out();
      b.disabled = false;
      area.innerHTML = html`<div class="confirm" id="outWarn"><p><b>Some changes haven't reached the cloud yet.</b></p><p>If you sign out now, they're lost. Check your connection and wait a moment, then try again.</p>
        <div class="btns"><button class="btn pri" type="button" id="outWait">Wait</button><button class="btn danger" type="button" id="outAny">Sign out anyway</button></div></div>`;
      area.querySelector("#outWait")!.addEventListener("click", () => { area.innerHTML = ""; delete b.dataset.arm; b.textContent = "Sign out of this device"; b.classList.remove("danger"); });
      area.querySelector("#outAny")!.addEventListener("click", () => void out());
    })();
  });
  /** Another way to open this device: the passphrase first, except to go back to typing it every time. */
  const change = async (m: UnlockMode): Promise<void> => {
    if (m === s.mode) return;
    let rawKey: Uint8Array<ArrayBuffer> | null = null;
    if (m !== "pass") {
      rawKey = await confirmPassphrase(s, `Enter your passphrase to switch to “${MODE_LABEL[m]}”.`);
      if (!rawKey) return;
    }
    try { await setMode(s, m, rawKey ?? undefined); s.mode = m; toast(`Saved: ${MODE_LABEL[m]}`); ctx.rerender(); }
    catch (e) { toast(`Couldn't set that up: ${e instanceof Error ? e.message : String(e)}`); }
    finally { rawKey?.fill(0); }
  };
  // new design: the three ways are on the page itself; the fingerprint one only where the device has it
  const ways = root.querySelectorAll<HTMLButtonElement>("[data-um]");
  if (ways.length) {
    ways.forEach((b) => b.addEventListener("click", () => void change(b.dataset.um as UnlockMode)));
    void bioCapable().then((y) => { if (!y && s.mode !== "bio") root.querySelector("[data-um=\"bio\"]")?.remove(); });
  }
  root.querySelector("#secMode")?.addEventListener("click", async () => {
    const canBio = await bioCapable();
    const modes: UnlockMode[] = canBio ? ["bio", "remember", "pass"] : ["remember", "pass"];
    area.innerHTML = html`<form class="inl" id="modeF">${modes.map((m) => raw(html`<label class="opt"><input type="radio" name="um" value="${m}" ${raw(s.mode === m ? "checked" : "")}> ${MODE_LABEL[m]}</label>`))}
      ${raw(canBio ? "" : html`<p class="note">Fingerprint unlock isn't available in this browser.</p>`)}
      <div class="btns"><button class="btn pri" type="submit">Save</button><button class="btn ghost" type="button" id="mx">Cancel</button></div></form>`;
    area.querySelector("#mx")!.addEventListener("click", () => { area.innerHTML = ""; });
    area.querySelector("form")!.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const m = area.querySelector<HTMLInputElement>('input[name="um"]:checked')?.value as UnlockMode | undefined;
      if (!m || m === s.mode) { area.innerHTML = ""; return; }
      await change(m);
    });
  });
  root.querySelector("#secPass")?.addEventListener("click", () => {
    area.innerHTML = html`<form class="inl" id="passF" autocomplete="off">
      <input type="text" name="username" value="akhila-vrutta" autocomplete="username" hidden>
      <label for="op">Current passphrase</label><input id="op" type="password" autocomplete="current-password" required>
      <label for="np">New passphrase (10+ characters; 5 or more words is best)</label><input id="np" type="password" autocomplete="new-password" required><div id="npm"></div>
      <label for="np2">New passphrase again</label><input id="np2" type="password" autocomplete="new-password" required>
      <div id="npskw" hidden><label for="npsk">Secret Key (from your Emergency Kit)</label><input id="npsk" type="text" autocomplete="off" spellcheck="false" class="skin"></div>
      <p class="note">Only the key is re-locked, so this is quick. Your other devices keep their fingerprint unlock.</p>
      <div class="btns"><button class="btn pri" type="submit">Change</button><button class="btn ghost" type="button" id="px">Cancel</button></div></form>`;
    area.querySelector("#px")!.addEventListener("click", () => { area.innerHTML = ""; });
    attachMeter(area.querySelector<HTMLInputElement>("#np")!, area.querySelector<HTMLElement>("#npm")!);
    area.querySelector("form")!.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const v = (id: string) => area.querySelector<HTMLInputElement>(`#${id}`)!.value;
      if (v("np").length < 10) return toast("Use at least 10 characters.");
      if (strength(v("np")).level === 0) return toast("That would be quick to guess. Add another unrelated word or two.");
      if (v("np") !== v("np2")) return toast("The new passphrases don't match.");
      const b = area.querySelector<HTMLButtonElement>(".btn.pri")!;
      b.disabled = true; b.textContent = "Changing…";
      try {
        const skw = area.querySelector<HTMLElement>("#npskw")!;
        if (await changePassphrase(s, v("op"), v("np"), skw.hidden ? undefined : v("npsk"))) { area.innerHTML = ""; toast("Passphrase changed"); void oldBackups(); }
        else { toast("The current passphrase is wrong."); }
      } catch (e) {
        if (e instanceof SecretKeyNeeded) { area.querySelector<HTMLElement>("#npskw")!.hidden = false; toast("This device doesn't have your Secret Key yet: type it from your Emergency Kit."); }
        else toast(e instanceof Error ? e.message : String(e));
      }
      b.disabled = false; b.textContent = "Change";
    });
  });
}

/** Older backups open with the passphrase they were made with, so changing it doesn't lock them (approved mockup, 23 Dec
 *  2026): offers to replace them. Nothing is asked when none was ever put in Drive. */
async function oldBackups(): Promise<void> {
  const d = backupDrive();
  if (!d || !(ctx.store?.all<LogRec>(BACKUP_LOG) ?? []).some((x) => x.where === "drive")) return;
  const n = d.available() ? await d.list().then((l) => l.filter((f) => f.name.endsWith(".avb")).length, () => -1) : -1;
  if (!n) return;
  openSheet("Passphrase changed", html`<p>${n > 0 ? `${String(n)} older backup${n === 1 ? "" : "s"} in your Google Drive still open${n === 1 ? "s" : ""} with your old passphrase.` : "Older backups in your Google Drive still open with your old passphrase."}</p>
    <div class="lockopts"><button class="btn pri" type="button" id="obGo">Replace them with a new backup</button><button class="btn" type="button" id="obNo">Keep them</button></div>
    <p class="note">Replacing makes one new backup, then moves the old ones to Drive's bin. Copies you downloaded still need the old passphrase.</p>`, (s) => {
    s.querySelector<HTMLElement>("#obNo")!.onclick = closeModal;
    s.querySelector<HTMLButtonElement>("#obGo")!.onclick = (e) => void (async () => {
      const b = e.currentTarget as HTMLButtonElement; b.disabled = true; b.textContent = "Replacing…";
      try { await connectDrive(); const left = await replaceBackups(); closeModal(); toast(left ? `New backup made. ${String(left)} older one${left === 1 ? "" : "s"} couldn't be removed.` : "Backups replaced"); }
      catch (x) { b.disabled = false; b.textContent = "Replace them with a new backup"; toast(`Couldn't replace them: ${x instanceof Error ? x.message : String(x)}`); }
    })();
  });
}

/** The sections behind Settings' rows (approved mockup RvSettings, 10 Dec 2026): #/settings/<key>. */
const SECTIONS: Record<string, [string, () => string]> = {
  sec: ["Unlock and sign out", () => securityCard()],
  bk: ["Backup", () => backupCard()],
  data: ["Your data", () => dataCard()],
  sk: ["Passphrase and Secret Key", () => (isNew() ? securityCard() : skCard())],
  plan: ["Web & family", () => planCard()],
  acc: ["Your account", () => accountCard()],
  admin: ["Admin", () => adminCard()],
  about: ["About", () => aboutCard()],
  req: ["Requests", () => requestsCard()],
  agree: ["Privacy policy and terms", () => agreeCard()],
  look: ["Look", () => lookCard()],
  priv: ["Privacy", () => privacyPage()],
};
/** Settings › Privacy › Privacy policy and terms: what was agreed, and when. */
function agreeCard(): string {
  const a = agreed();
  return html`<section class="card"><p class="note">${a?.at ? `You agreed on ${new Date(a.at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}.` : "Not agreed yet."}</p>${raw(POINTS())}
    <div class="btns"><a class="btn" href="/privacy" target="_blank" rel="noopener">Privacy policy</a><a class="btn" href="/terms" target="_blank" rel="noopener">Terms of use</a></div></section>`;
}
/** Settings › Privacy in the new design: the two choices, where things are kept, and what to read. */
function privacyPage(): string {
  const a = agreed();
  return newPrivacy({ ai: aiOn(), claude: claudeOn(), signed: !!ctx.session, agreed: a?.at ? new Date(a.at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "" });
}
const sub = (): string => { const k = location.hash.replace(/^#\/?/, "").split("/")[1] ?? ""; return SECTIONS[k] ? k : ""; };
const SI: Record<string, string> = {
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4", lock: "M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3", cloud: "M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 18z",
  rupee: "M7 5h10M7 9h10M9 5c5 0 5 8 0 8H7l7 7", down: "M12 4v11M7 10l5 5 5-5M5 20h14", key: "M8 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 12h9M18 12v3M21 12v2",
  web: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18", user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
  bar: "M4 18h16M4 18V6h16v12M8 14h.01M12 14h.01M16 14h.01",
  star: "M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z", info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5v.5",
};
/** The glass picture for each row. */
const SPIC: Record<string, string> = { bell: "bell", lock: "lock", cloud: "cloud", rupee: "wallet", down: "papers", key: "key", web: "grid", user: "people", sun: "star", bar: "house", star: "star", info: "chat" };
const srow = (href: string, ic: string, t: string, s: string, id = ""): string =>
  html`<a class="row morow setrow" href="${href}" ${raw(id ? `id="${id}"` : "")}>${raw(pic(SPIC[ic] ?? "gear", 44))}<span class="main"><span class="t">${t}</span>${raw(s ? html`<span class="s">${s}</span>` : "")}</span><span class="chev" aria-hidden="true">›</span></a>`;
const group = (h: string, rows: string[]): string => (rows.filter(Boolean).length ? html`<div class="sh setsh"><h3 aria-level="2">${h}</h3></div><section class="card setgrp">${raw(rows.filter(Boolean).join(""))}</section>` : "");

function aboutCard(): string {
  if (isNew()) return newAbout(version(config()), `mailto:akhilavrutta.support@gmail.com?subject=${encodeURIComponent(`Akhila Vrutta feedback (${version(config())})`)}`);
  return html`<section class="card" id="aboutCard">
        <h2>About</h2>
        <dl class="kv">
          <dt>Version</dt><dd id="abVer">${version(config())}</dd>
          <dt>Privacy and terms</dt><dd><a href="/privacy" target="_blank" rel="noopener">Privacy policy</a> · <a href="/terms" target="_blank" rel="noopener">Terms</a></dd>
          <dt>Help and feedback</dt><dd>akhilavrutta.support@gmail.com</dd>
          <dt>Deleting your account</dt><dd><a href="/delete-account" target="_blank" rel="noopener">How it works</a></dd>
        </dl>
        <div class="btns"><a class="btn" id="fbSend" href="mailto:akhilavrutta.support@gmail.com?subject=${encodeURIComponent(`Akhila Vrutta feedback (${version(config())})`)}">Send feedback</a></div>
      </section>`;
}

/** Requests to you (10 Dec 2026): a private chat (accept here), or a shared loan (accepted under Loans). */
function requestsCard(): string {
  const l = incoming();
  if (isNew()) return newRequests(l.map((q) => q.kind === "chat" ? { name: q.body.name, says: "Sent you an invitation. Open it to see what it is", btns: html`<button type="button" class="o-ob sm" data-reqsee="${q.id}">See</button>` }
    : q.kind === "family" ? { name: q.body.name, says: "Wants to add you to their family space. You'll see what's shared with the family, and nothing else of yours is shared", btns: html`<button type="button" class="o-ob sm" data-famok="${q.id}">Accept</button><button type="button" class="o-ob sm" data-reqno="${q.id}">Decline</button>` }
      : { name: q.body.name, says: `Wants to share a loan, “${q.body.what}”. View only`, btns: html`<a class="o-ob sm" style="text-decoration:none;display:inline-flex;align-items:center" href="#/money/loans">Open in Loans</a>` }));
  if (!l.length) return html`<section class="card" id="reqCard"><p class="note">No requests. When someone asks to share a loan or a private chat with you, it shows here.</p></section>`;
  return html`<section class="card" id="reqCard">${raw(l.map((q) => q.kind === "chat"
    ? html`<div class="reqrow"><b>You have an invitation</b><p class="note">From ${q.body.name}. Tap to see it.</p><div class="btns"><button type="button" class="btn pri" data-reqsee="${q.id}">See</button></div></div>`
    : q.kind === "family" ? html`<div class="reqrow"><b>${q.body.name} invited you to their family space</b><p class="note">You'll see what's shared with the family (like transactions tagged Home); nothing else of yours is shared.</p><div class="btns"><button type="button" class="btn pri" data-famok="${q.id}">Accept</button><button type="button" class="btn" data-reqno="${q.id}">Decline</button></div></div>`
    : html`<div class="reqrow"><b>${q.body.name} wants to share a loan</b><p class="note">“${q.body.what}” · view only</p><div class="btns"><a class="btn pri" href="#/money/accounts">Open in Money</a></div></div>`).join(""))}</section>`;
}
function wireRequests(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>("[data-reqno]").forEach((b) => b.addEventListener("click", () => askConfirm("Decline this invitation?", "Decline", () => { closeModal(); void closeRequest(b.dataset.reqno!).catch(() => toast("Couldn't decline it. Try again.")); })));
  root.querySelectorAll<HTMLButtonElement>("[data-famok]").forEach((b) => b.addEventListener("click", () => {
    const q = incoming("family").find((x) => x.id === b.dataset.famok); if (!q) return;
    b.disabled = true; void acceptFamily(q).then(() => { toast("You've joined the family space"); location.hash = "#/family"; }, (e) => { b.disabled = false; toast(e instanceof Error ? e.message : String(e)); });
  }));
  // a chat invitation says what it is only once opened (owner, 10 Dec 2026), with the security code to compare
  root.querySelectorAll<HTMLButtonElement>("[data-reqsee]").forEach((b) => b.addEventListener("click", () => {
    const q = incoming("chat").find((x) => x.id === b.dataset.reqsee); if (!q) return;
    openSheet("Invitation", html`<p><b>${q.body.name}</b> invited you to a private chat.</p>
      <div class="seccode"><span class="note">Security code</span><b id="reqCode">…</b><span class="note">Compare it with ${q.body.name} once, in person or on a call. If it matches, only the two of you can read the chat.</span></div>
      <div class="btns"><button type="button" class="btn pri" data-reqok="${q.id}">Accept</button><button type="button" class="btn" data-reqno="${q.id}">Decline</button></div>`, (sh) => {
      void securityCode(ctx.session?.uid ?? "", q.from).then((c) => { const el = sh.querySelector("#reqCode"); if (el) el.textContent = c; }, () => { const el = sh.querySelector("#reqCode"); if (el) el.textContent = "not available"; });
      wireRequests(sh);
    });
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-reqok]").forEach((b) => b.addEventListener("click", () => {
    const q = incoming("chat").find((x) => x.id === b.dataset.reqok); if (!q) return;
    const go = (word?: string): void => { b.disabled = true; void acceptChat(q, word).then(() => { closeModal(); location.hash = "#/private"; }, (e) => { b.disabled = false; toast(e instanceof Error ? e.message : String(e)); }); };
    if (pvSpace()) { go(); return; }
    openSheet("Your secret word", html`<p class="note">Typed in Search, it opens your private chats (then your PIN). Pick something nobody would search for: at least 6 letters. Only you use it.</p>
      <div class="f"><label for="reqWord">Secret word</label><input id="reqWord" type="text" autocomplete="off" spellcheck="false"></div>
      <div class="btns"><button type="button" class="btn pri" id="reqGo">Next: choose a PIN</button><button type="button" class="btn" id="cx">Cancel</button></div>`, (sh) => {
      sh.querySelector("#cx")!.addEventListener("click", closeModal);
      sh.querySelector("#reqGo")!.addEventListener("click", () => go(sh.querySelector<HTMLInputElement>("#reqWord")!.value));
    });
  }));
}

/** The index: the privacy story folded into one row, then the rows in three groups. */
function indexPage(): string {
  const s = ctx.session;
  if (isNew()) {
    const how: Record<string, string> = { bio: "Fingerprint", remember: "Stays unlocked", pass: "Passphrase every time" }, req = incoming().length, last = ctx.store ? lastBackup(ctx.store.all<LogRec>(BACKUP_LOG)) : undefined, p = plan();
    return newSettings({ groups: [
      { t: "This device", rows: [["#/settings/look", "Look", "The new design is on", "sunn", "amber"], isNative() ? '<div id="notifRow"></div>' : "", ...(s ? [["#/settings/sec", "Unlock and passphrase", `${how[s.mode] ?? ""}, and your Secret Key`, "lock", "blue"] as const] : [])].filter(Boolean) as never },
      { t: "My things", rows: [["#/profile", "Profile", "About you, your income, cover and goals", "people", "pink"], ["#/family", "Family", "Who shares with you, and what", "heart", "pink"], ...(s ? [["#/settings/req", "Requests", req ? `${req} to answer` : "None now", "bell", "amber"] as const] : [])] as never },
      { t: "Data", rows: [...(s ? [["#/settings/bk", "Backup", last ? `Last on ${new Date(last.made).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}` : "None yet", "cloud", "aqua"], ["#/settings/data", "Download and import", "Excel or a file", "clip", "blue"]] : []), ["#/settings/priv", "Privacy", aiOn() ? `Ask Claude is ${claudeOn() ? "on" : "off"}` : "Encrypted end to end", "shield", "aqua"]] as never },
      { t: "Money", rows: ctx.store ? [["#/money/more", "Money setup", "Categories, tags, payers, reminders and the setup list", "rupee", "amber"]] as never : [] },
      { t: "About the app", rows: [...(s ? [["#/settings/plan", "Web and family plan", p.via === "owner" ? "Included for you" : p.family ? "You have Web and Family" : p.web && p.via ? "You have Web" : "What this account has", "laptop", "blue"], ["#/settings/acc", "Account", "Your name, sign out, delete the account", "key", "pink"]] : []), ["#/help", "Help", "How things work, and questions people ask", "info", "pink"], ["#/settings/about", "About", `Version ${version(config())}`, "star", "amber"]] as never },
      ...(s && isOwner() && adminVisible() ? [{ t: "Only you", rows: [["#/settings/admin", "Admin", "People, private space, errors", "star", "blue"]] as never }] : []),
    ] });
  }
  const pv = html`<button type="button" class="setpv" id="pvFold" aria-expanded="false" aria-controls="pvCard"><span class="setic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/></svg></span><span class="main"><span class="t">Encrypted end to end</span><span class="s">How it works</span></span><span class="chev" aria-hidden="true">›</span></button><div id="pvFoldBody" hidden>${raw(privacyCard())}</div>`;
  return html`${raw(pv)}
    ${raw(group("This phone", [srow("#/settings/look", "sun", "Look", isNew() ? "Design, colours and effects" : "Design, sky, colour and effects"), isNative() ? html`<div id="notifRow"></div>` : "", isNew() ? "" : html`<button type="button" class="row morow setrow" id="barRow">${raw(pic("house", 44))}<span class="main"><span class="t">Bottom bar</span><span class="s">${(dockTabs)((id) => MODULES_IDS().includes(id)).map(barLabel).join(", ")}${", then All"}</span></span><span class="chev" aria-hidden="true">›</span></button>`, s ? srow("#/settings/sec", "lock", "Unlock", "How this device opens, passphrase, lock, sign out") : ""]))}
    ${raw(group("Your data", [s ? srow("#/settings/bk", "cloud", "Backup", "A full encrypted copy, weekly or now") : "", ctx.store ? srow("#/money/more", "rupee", "Money", "About you, reminders, people, tags, categories, setup checklist", "moneySet") : "", s ? srow("#/settings/data", "down", "Download my data", isOwner() ? "JSON or Excel, and import" : "JSON or Excel") : ""]))}
    ${raw(s ? group("Privacy", [aiOn() ? html`<label class="bksw setsw" id="aiRow"><span><b>Ask Claude</b><span class="note">Off: no question goes to Claude. On: what a question needs is sent when you ask, and nothing else.</span></span><input type="checkbox" id="aiSw" role="switch" ${raw(claudeOn() ? "checked" : "")}></label>` : "", html`<label class="bksw setsw" id="findRow"><span><b>Let people find me by email</b><span class="note">Turn this on when someone wants to invite you to a chat, the family or a shared loan: they'll see your name and can send a request. While it's off, your email finds no one.</span></span><input type="checkbox" id="findSw" role="switch" disabled></label>`, srow("#/settings/agree", "info", "Privacy policy and terms", "What you agreed to")]) : "")}
    ${raw(group("Account", [incoming().length ? srow("#/settings/req", "bell", `Requests · ${String(incoming().length)}`, "Someone asked to share with you") : "", s ? srow("#/settings/sk", "key", "Passphrase and Secret Key", "Your Emergency Kit") : "", s ? srow("#/settings/plan", "web", "Web & family", "What this account has") : "", s ? srow("#/settings/acc", "user", "Your account", "Name, photo, delete account") : "", srow("#/settings/about", "info", "About", `Version ${version(config())}`)]))}
    ${raw(s && isOwner() && adminVisible() ? group("Only you", [srow("#/settings/admin", "star", "Admin", "People, private space, errors")]) : "")}`;
}

/** Android: notifications switched off for the app → one line with Turn on (reminders, the chat dot). */
async function notifRow(root: HTMLElement): Promise<void> {
  const box = root.querySelector<HTMLElement>("#notifRow");
  if (!box) return;
  try {
    const p = await nativeCall<{ display: string }>("LocalNotifications", "checkPermissions");
    if (p.display === "granted") { box.closest(".setgrp")?.querySelector("#notifRow")?.remove(); return; }
    box.outerHTML = html`<div class="row setrow setoff" id="notifRow"><span class="setic warn" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${SI.bell!}"/></svg></span><span class="main"><span class="t">Notifications are off</span><span class="s">Reminders won't show on this phone</span></span><button type="button" class="btn sm" id="notifOn">Turn on</button></div>`;
    root.querySelector("#notifOn")?.addEventListener("click", async () => {
      const r = await nativeCall<{ display: string }>("LocalNotifications", "requestPermissions").catch(() => ({ display: "denied" }));
      if (r.display === "granted") { root.querySelector("#notifRow")?.remove(); scheduleReminders(0); }
      else toast("Turn them on in the phone's Settings › Apps › Akhila Vrutta › Notifications");
    });
  } catch { box.remove(); }
}

/** What a page is called in the new design, where it differs. */
const NEW_NAMES: Record<string, string> = { sec: "Unlock and passphrase", sk: "Unlock and passphrase", data: "Download and import", plan: "Web and family plan", acc: "Account" };
let reqHooked = false;
export const settings: Module = {
  id: "settings",
  label: "Settings",
  icon: ICON,
  title: () => (sub() === "admin" && adminVisible() ? adminTitle() : sub() === "admin" ? "Settings" : sub() ? (isNew() && NEW_NAMES[sub()]) || SECTIONS[sub()]![0] : "Settings"),
  back: () => (sub() === "admin" && adminPart() ? "#/settings/admin" : sub() ? "#/settings" : ""),
  render(root) {
    // Admin hidden until the secret key is typed in Search (21 Dec 2026): its address alone shows Settings
    const k0 = sub(), k = k0 === "admin" && !adminVisible() ? "" : k0;
    root.innerHTML = k ? SECTIONS[k]![1]() || html`<p class="note">Nothing here.</p>` : indexPage();
    root.querySelector("#pvFold")?.addEventListener("click", (e) => {
      const b = e.currentTarget as HTMLElement, body = root.querySelector<HTMLElement>("#pvFoldBody")!;
      body.hidden = !body.hidden; b.setAttribute("aria-expanded", String(!body.hidden));
    });
    void notifRow(root);
    // Settings › Privacy › Ask Claude (approved, 13 Dec 2026): off until turned on, with what's sent shown first
    const asw = root.querySelector<HTMLInputElement>("#aiSw");
    asw?.addEventListener("change", () => {
      if (!asw.checked) { setClaude(false); toast("Claude is off"); return; }
      asw.checked = false;
      void turnOnClaude().then((on) => { asw.checked = on; if (on) toast("Claude is on"); });
    });
    // Settings › Privacy (approved, 13 Dec 2026): off until switched on
    const fsw = root.querySelector<HTMLInputElement>("#findSw");
    if (fsw) {
      void findable().then((on) => { fsw.checked = on; fsw.disabled = false; }, () => { fsw.disabled = false; });
      fsw.addEventListener("change", () => { const on = fsw.checked; fsw.disabled = true; void setFindable(on).then(() => toast(on ? "People can find you by email" : "People can't find you by email"), (e) => { fsw.checked = !on; toast(`Couldn't change it: ${e instanceof Error ? e.message : String(e)}`); }).finally(() => { fsw.disabled = false; }); });
    }
    // Bottom bar (approved mockup B, 12 Dec 2026): your four tabs; More is always the fifth
    root.querySelector("#barRow")?.addEventListener("click", () => {
      const ids = MODULES_IDS(), cur = dockTabs((id) => ids.includes(id)), opts = BAR_CHOICES.filter((c) => ids.includes(c.id));
      openSheet("Bottom bar", html`<p class="note">Three places of your choice. All is always the fourth and has everything else.</p>${raw(cur.map((v, i) => html`<div class="f"><label for="bar${String(i)}">${["First", "Second", "Third"][i]!}</label><select id="bar${String(i)}">${raw(opts.map((o) => html`<option value="${o.id}" ${o.id === v ? "selected" : ""}>${o.label}</option>`).join(""))}</select></div>`).join(""))}
        <div class="btns"><button type="button" class="btn pri" id="barSv">Save</button><button type="button" class="btn" id="barDef">Back to the usual</button></div>`, (sh) => {
        sh.querySelector("#barSv")!.addEventListener("click", () => {
          const v = cur.map((_, i) => sh.querySelector<HTMLSelectElement>(`#bar${String(i)}`)!.value);
          if (new Set(v).size < v.length) { toast("Pick three different tabs."); return; }
          setBarTabs(withFourth(v)); closeModal(); ctx.rerender();
        });
        sh.querySelector("#barDef")!.addEventListener("click", () => { setBarTabs(null); closeModal(); ctx.rerender(); });
      });
    });
    wireRequests(root);
    if (!reqHooked) { reqHooked = true; onRequests(() => { if (document.body.dataset.mod === "settings") ctx.rerender(); }); }
    // Download my data: the Money data as JSON, or as Excel (the planner's own exports)
    root.querySelector("#dlMine")?.addEventListener("click", () => { startMoney(); exportSheet(); });
    root.querySelector("#dlMineX")?.addEventListener("click", () => { startMoney(); exportSheet(true); });
    void wireImport(root);
    wireBackup(root);
    wireLook(root);
    wireSk(root);
    void wireSecurity(root);
    wireAccount(root);
    wireAdmin(root);
    // tapping the version 7 times shows (or hides again) Private space and Activity log in Admin (owner, 11 Dec 2026)
    const ver = root.querySelector<HTMLElement>("#abVer");
    if (ver && isOwner()) { let n = 0, last = 0; ver.addEventListener("click", () => { const now = Date.now(); n = now - last < 1500 ? n + 1 : 1; last = now; if (n >= 7) { n = 0; toast(toggleAdminMore() ? "Admin now shows Private space" : "Admin hides Private space again"); } }); }
  },
};
