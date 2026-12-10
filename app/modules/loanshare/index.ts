/**
 * Shared loans (approved mockups LoanShareOwner / LoanShareViewer, 10 Dec 2026; owner's choices the same day): any
 * loan can be shared with anyone, family or not, apart from the family space. "+ Share" on the loan's page makes a
 * private link (Android's share sheet sends it); it works once, for 7 days. Whoever opens it (signed in, with Money
 * set up) sees the loan as you do, kept up to date, and can't change anything. On their side it reads "<you> owe(s)
 * you"; each repayment that reaches them is added to their Money as income, into an account they choose once. Stop
 * takes it back at once.
 *
 * In the cloud: loanShares/{sid} = { owner, viewers, inv, exp, box, at }. The box is the loan's figures sealed with
 * a key that exists only in the link and in each side's own encrypted data (lnShares: yours; lnSeen: theirs).
 */
import type { Module } from "../types.ts";
import { ctx } from "../../core/app.ts";
import { html, raw } from "../../core/dom.ts";
import { aesKey, fromB64, open, rnd, seal, TD, TE, toB64, type Sealed } from "../../core/crypto.ts";
import { config, currentUser, fullName, initFirebase, type Fb } from "../../core/firebase.ts";
import { isNative, nativeCall } from "../../core/native.ts";
import type { Rec } from "../../core/store.ts";
import { askConfirm, closeModal, field, openSheet, toast } from "../../core/ui.ts";
import { moneyNow, moneyRefresh, moneyWrite, startMoney } from "../money/index.ts";
import { moneyExtras } from "../money/views/extras.ts";
import { money } from "../money/views/txlist.ts";
import { mLabel } from "../money/calc/dates.ts";
import { incomeTxn, newPays, parseLink, repayCategory, shareState, snapKey, snapOf, type LoanSnap } from "./data.ts";

export const OWN = "lnShares", SEEN = "lnSeen";
interface OwnRec extends Rec { loan: string; name: string; key: string; at: number; deleted?: boolean }
interface SeenRec extends Rec { key: string; acc: string; got: string[]; who?: string; name?: string; deleted?: boolean }
interface ShareDoc { owner: string; viewers?: Record<string, boolean>; inv?: string | null; exp?: { toMillis(): number } | null; box: Sealed; vname?: Sealed }

const LINK_DAYS = 7;
const b64u = (u: Uint8Array): string => toB64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string): Uint8Array<ArrayBuffer> => fromB64(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
const aad = (sid: string): string => `lnshare/${sid}`;
const site = (): string => `https://${config().firebase?.authDomain || location.host}`;

let fbP: Promise<Fb> | null = null;
const fb = (): Promise<Fb> => (fbP ??= initFirebase().then((f) => { if (!f) throw new Error("No cloud here."); return f; }));
let me = "", started = false, myName = "";
const mine = new Map<string, ShareDoc>();   // shares I made, as the cloud has them
const theirs = new Map<string, { snap: LoanSnap | null; gone: boolean }>();   // shares made with me
const sent = new Map<string, string>();   // what each of my shares last carried
const vnames = new Map<string, string>();   // the name each of my shares' viewer signed up with (10 Dec 2026)
let pubTimer = 0;

const store = () => ctx.store;
const ownRecs = (): OwnRec[] => (store()?.all<OwnRec>(OWN) ?? []).filter((x) => !x.deleted);
const seenRecs = (): SeenRec[] => (store()?.all<SeenRec>(SEEN) ?? []).filter((x) => !x.deleted);

async function sealSnap(sid: string, keyB64u: string, s: LoanSnap): Promise<Sealed> {
  return seal(await aesKey(unb64u(keyB64u)), TE.encode(JSON.stringify(s)), aad(sid));
}
async function openSnap(sid: string, keyB64u: string, box: Sealed): Promise<LoanSnap | null> {
  try { return JSON.parse(TD.decode(await open(await aesKey(unb64u(keyB64u)), box, aad(sid)))) as LoanSnap; } catch { return null; }
}

/** The viewer's sign-up name, sealed with the share's key (only the owner, who has the key, can read it). */
const vAad = (sid: string): string => `lnshare/${sid}/vname`;
async function sealName(sid: string, keyB64u: string, n: string): Promise<Sealed> {
  return seal(await aesKey(unb64u(keyB64u)), TE.encode(JSON.stringify({ n })), vAad(sid));
}
async function openName(sid: string, keyB64u: string, box: Sealed): Promise<string> {
  try { const x = JSON.parse(TD.decode(await open(await aesKey(unb64u(keyB64u)), box, vAad(sid)))) as { n?: unknown }; return typeof x.n === "string" ? x.n.slice(0, 80) : ""; } catch { return ""; }
}

/* ---------- your side: share, keep it up to date, stop ---------- */

/** Makes a share of a loan for one person; returns the link to send them. */
export async function createShare(loanId: string, name: string): Promise<string> {
  const d = moneyNow(), s = snapOf(d, loanId, myName || "Someone");
  if (!s || !store()) throw new Error("The loan wasn't found.");
  const sid = b64u(rnd(16)), inv = b64u(rnd(18)), key = b64u(rnd(32));
  const { fs, db } = await fb();
  await fs.setDoc!(fs.doc!(db, "loanShares", sid), {
    owner: me, viewers: {}, inv, box: await sealSnap(sid, key, s), at: fs.serverTimestamp!(),
    exp: (fs.Timestamp as unknown as { fromMillis(n: number): unknown }).fromMillis(Date.now() + LINK_DAYS * 86400e3),
  });
  sent.set(sid, snapKey(s));
  store()!.writeMany([{ c: OWN, id: sid, r: { id: sid, loan: loanId, name: name.trim() || "Someone", key, at: Date.now() } }]);
  return `${site()}/#/lnjoin/${sid}/${inv}/${key}`;
}

/** Stops a share (or cancels a link not yet opened): gone from the cloud at once. */
export async function stopShare(sid: string): Promise<void> {
  const { fs, db } = await fb();
  await fs.deleteDoc!(fs.doc!(db, "loanShares", sid));
  store()?.writeMany([{ c: OWN, id: sid, r: null }]);
  mine.delete(sid);
}

/** Sends every share whose loan changed (a payment, an edit). */
async function publish(): Promise<void> {
  if (!store()) return;
  const d = moneyNow(), { fs, db } = await fb();
  for (const r of ownRecs()) {
    if (!mine.has(r.id)) continue;
    const s = snapOf(d, r.loan, myName || "Someone");
    if (!s || sent.get(r.id) === snapKey(s)) continue;
    sent.set(r.id, snapKey(s));
    await fs.updateDoc!(fs.doc!(db, "loanShares", r.id), { box: await sealSnap(r.id, r.key, s), at: fs.serverTimestamp!() }).catch(() => sent.delete(r.id));
  }
}
const publishSoon = (): void => { clearTimeout(pubTimer); pubTimer = window.setTimeout(() => void publish(), 1500); };

/* ---------- their side: open the link, view, the income ---------- */

/** Reads what a link shares, before accepting it (null: used, stopped or expired). */
export async function readLink(sid: string, inv: string, key: string): Promise<{ snap: LoanSnap; mineAlready: boolean } | null> {
  const { fs, db } = await fb();
  const snap = await fs.getDoc!(fs.doc!(db, "loanShares", sid)).catch(() => null);
  if (!snap || !snap.exists()) return null;
  const doc = snap.data() as ShareDoc;
  const s = await openSnap(sid, key, doc.box);
  if (!s) return null;
  if (doc.viewers?.[me]) return { snap: s, mineAlready: true };
  if (doc.owner === me || doc.inv !== inv || !doc.exp || doc.exp.toMillis() < Date.now()) return null;
  return { snap: s, mineAlready: false };
}

/** Accepts a share: you're added once (the link stops working), and repayments from now on go to `acc`. */
export async function acceptLink(sid: string, inv: string, key: string, acc: string, s: LoanSnap): Promise<void> {
  const { fs, db } = await fb();
  await fs.updateDoc!(fs.doc!(db, "loanShares", sid), { [`viewers.${me}`]: true, inv: null, exp: null, used: inv, ...(myName ? { vname: await sealName(sid, key, myName) } : {}) });
  store()!.writeMany([{ c: SEEN, id: sid, r: { id: sid, key, acc, got: s.pays.map((p) => p.id), who: s.who, name: s.name } }]);
  theirs.set(sid, { snap: s, gone: false });
}

/** Takes a shared loan off your list. */
export async function leaveShare(sid: string): Promise<void> {
  const { fs, db } = await fb();
  if (!theirs.get(sid)?.gone) await fs.updateDoc!(fs.doc!(db, "loanShares", sid), { [`viewers.${me}`]: fs.deleteField!(), vname: fs.deleteField!() }).catch(() => {});
  store()?.writeMany([{ c: SEEN, id: sid, r: null }]);
  theirs.delete(sid);
}

/** New repayments on a loan shared with you become income in your Money (each once). */
function takeIncome(sid: string, s: LoanSnap): void {
  const rec = seenRecs().find((x) => x.id === sid);
  if (!rec || !rec.acc || !store()) return;
  const fresh = newPays(s, rec.got ?? []);
  if (!fresh.length) return;
  const d = moneyNow(), had = new Set(d.live<Rec & { lnShare?: string }>("txns").map((t) => t.lnShare).filter(Boolean));
  const cat = repayCategory(d), now = Date.now();
  const add = fresh.filter((p) => !had.has(`${sid}:${p.id}`)).map((p, i) => ({ c: "txns", r: incomeTxn(s, sid, p, rec.acc, cat, `ln${now.toString(36)}${i}${Math.random().toString(36).slice(2, 6)}`, now) as Rec }));
  if (add.length) moneyWrite(add);
  store()!.writeMany([{ c: SEEN, id: sid, r: { ...rec, got: [...new Set([...(rec.got ?? []), ...fresh.map((p) => p.id)])], who: s.who, name: s.name } }]);
  if (add.length) toast(`${s.who} repaid: ${add.length === 1 ? money(fresh[0]!.amount) : `${add.length} repayments`} added to your Money`);
}

/* ---------- start: listen to both sides ---------- */

export async function startLoanShare(): Promise<void> {
  if (started || !store()) return;
  const u = await currentUser().catch(() => null);
  if (!u) return;
  started = true; me = u.uid;
  myName = await fullName().catch(() => "");   // their sign-up name, in full (10 Dec 2026)
  startMoney();
  moneyExtras.loanBlock = loanBlock;
  moneyExtras.sharedLoans = sharedLoans;
  const { fs, db } = await fb();
  const col = fs.collection!(db, "loanShares");
  fs.onSnapshot!(fs.query!(col, fs.where!("owner", "==", me)), (qs: { docs: { id: string; data(): unknown }[] }) => {
    mine.clear();
    for (const x of qs.docs) mine.set(x.id, x.data() as ShareDoc);
    void (async () => {   // who joined each share, by the name they signed up with
      let changed = false;
      for (const r of ownRecs()) { const v = mine.get(r.id)?.vname; if (!v) continue; const n = await openName(r.id, r.key, v); if (n && vnames.get(r.id) !== n) { vnames.set(r.id, n); changed = true; } }
      if (changed) redraw();
    })();
    publishSoon(); redraw();
  }, () => {});
  fs.onSnapshot!(fs.query!(col, fs.where!(`viewers.${me}`, "==", true)), async (qs: { docs: { id: string; data(): unknown }[] }) => {
    const seen = new Set<string>();
    for (const x of qs.docs) {
      seen.add(x.id);
      const rec = seenRecs().find((r) => r.id === x.id);
      const s = rec ? await openSnap(x.id, rec.key, (x.data() as ShareDoc).box) : null;
      theirs.set(x.id, { snap: s, gone: false });
      if (s) takeIncome(x.id, s);
    }
    // a share stopped by its owner stays on your list, marked, until you remove it
    for (const r of seenRecs()) if (!seen.has(r.id)) theirs.set(r.id, { snap: theirs.get(r.id)?.snap ?? null, gone: true });
    redraw();
  }, () => {});
  store()!.subscribe((ch) => { if (ch.keys.some((k) => k.c === "loans" || k.c === "txns")) publishSoon(); });
  document.addEventListener("click", onTap);
}

function redraw(): void {
  if (document.body.dataset.mod === "money") moneyRefresh();
  else if (document.body.dataset.mod === "lnview") ctx.rerender();
}

/* ---------- on Money's pages ---------- */

function loanBlock(loanId: string): string {
  if (!started || !loanId) return "";
  const now = Date.now(), list = ownRecs().filter((r) => r.loan === loanId);
  const row = (r: OwnRec): string => {
    const d = mine.get(r.id), st = shareState(d ? { viewers: d.viewers, inv: d.inv, exp: d.exp?.toMillis() ?? null } : undefined, now);
    return html`<div class="row"><span class="lnav" aria-hidden="true">${(vnames.get(r.id) || r.name || "?").slice(0, 1).toUpperCase()}</span><div class="main"><div class="t">${vnames.get(r.id) || r.name}</div><div class="s">${st.t}</div></div><button class="btn sm ${st.t === "Can view" ? "danger" : ""}" type="button" data-lnstop="${r.id}">${st.t === "Can view" ? "Stop" : st.live ? "Cancel" : "Remove"}</button></div>`;
  };
  return html`<h2>Shared with<span class="sp"></span><button class="btn sm" type="button" data-lnshare="${loanId}">+ Share</button></h2>
    <div class="list lnlist">${raw(list.length ? list.map(row).join("") : html`<div class="empty">Not shared. + Share sends a private link: they see this loan as you do, and can't change anything.</div>`)}</div>`;
}

function sharedLoans(): string {
  if (!started) return "";
  const rows = seenRecs().map((r) => {
    const t = theirs.get(r.id), s = t?.snap, who = s?.who ?? r.who ?? "Someone", name = s?.name ?? r.name ?? "Loan";
    const sub = t?.gone ? "Stopped sharing" : s ? (s.owed > 50 ? `owes you ${money(s.owed)} · view only` : `${money(s.out)} left · view only`) : "Loading…";
    return html`<div class="row tap" data-lnopen="${r.id}" role="button" tabindex="0"><span class="lnav" aria-hidden="true">${who.slice(0, 1).toUpperCase()}</span><div class="main"><div class="t">${who}'s loan · ${name}</div><div class="s">${sub}</div></div></div>`;
  });
  return html`<h2>Shared with you<span class="sp"></span><button class="btn sm" type="button" data-lnpaste="1">Open a link</button></h2>
    <div class="list">${raw(rows.length ? rows.join("") : html`<div class="empty">Loans other people share with you show here. They aren't counted in your balances.</div>`)}</div>`;
}

/* ---------- sheets ---------- */

function shareSheet(loanId: string): void {
  openSheet("Share this loan", html`<p class="note">They see what you see: the amount, what's left, what's paid and what's due, kept up to date. They can't change anything. Repayments that reach them are added to their Money as income.</p>
    ${raw(field(["lnName", "Their name", "text", { ph: "e.g. Amma, Ravi" }]))}
    <p class="note">A private link: send it to anyone, family or not. It works once, for ${String(LINK_DAYS)} days. They open it in Akhila Vrutta (on the website, or in the app: Accounts › Loans › Open a link).</p>
    <div id="lnOut" hidden><input class="lnlink" id="lnLink" readonly aria-label="The link"></div>
    <div class="btns"><button class="btn pri" type="button" id="lnGo">Create link</button><button class="btn" type="button" id="cx">Cancel</button></div>`, (sh) => {
    sh.querySelector("#cx")!.addEventListener("click", closeModal);
    sh.querySelector("#lnGo")!.addEventListener("click", async (e) => {
      const b = e.currentTarget as HTMLButtonElement, linkBox = sh.querySelector<HTMLInputElement>("#lnLink")!;
      if (linkBox.value) { void sendLink(linkBox.value); return; }
      b.disabled = true; b.textContent = "Making the link…";
      try {
        const link = await createShare(loanId, sh.querySelector<HTMLInputElement>("#f_lnName")?.value ?? "");
        linkBox.value = link; sh.querySelector<HTMLElement>("#lnOut")!.hidden = false;
        b.disabled = false; b.textContent = isNative() || "share" in navigator ? "Share link" : "Copy link";
        void sendLink(link);
      } catch (x) { b.disabled = false; b.textContent = "Create link"; toast(x instanceof Error ? x.message : "Couldn't make the link."); }
    });
  });
}

async function sendLink(link: string): Promise<void> {
  const text = `${myName || "I"} shared a loan with you on Akhila Vrutta. Open this private link (it works once): ${link}`;
  try {
    if (isNative()) { await nativeCall("AkhilaNative", "shareText", { text }); return; }
    if ("share" in navigator) { await navigator.share({ text }); return; }
  } catch { /* closed, or not offered: copy instead */ }
  try { await navigator.clipboard.writeText(link); toast("Link copied"); } catch { toast("Copy the link above."); }
}

function pasteSheet(): void {
  openSheet("Open a shared link", html`${raw(field(["lnPaste", "The link you were sent", "text", { ph: "https://…/#/lnjoin/…" }]))}
    <div class="btns"><button class="btn pri" type="button" id="lnOpen">Open</button><button class="btn" type="button" id="cx">Cancel</button></div>`, (sh) => {
    sh.querySelector("#cx")!.addEventListener("click", closeModal);
    sh.querySelector("#lnOpen")!.addEventListener("click", () => {
      const p = parseLink(sh.querySelector<HTMLInputElement>("#f_lnPaste")?.value ?? "");
      if (!p) { toast("That isn't a shared-loan link."); return; }
      closeModal(); location.hash = `#/lnjoin/${p.sid}/${p.inv}/${p.key}`;
    });
  });
}

function onTap(e: Event): void {
  const t = (e.target as HTMLElement).closest<HTMLElement>("[data-lnshare],[data-lnstop],[data-lnopen],[data-lnpaste]");
  if (!t) return;
  e.stopPropagation();
  if (t.dataset.lnshare) { shareSheet(t.dataset.lnshare); return; }
  if (t.dataset.lnpaste) { pasteSheet(); return; }
  if (t.dataset.lnopen) { location.hash = `#/lnview/${t.dataset.lnopen}`; return; }
  const sid = t.dataset.lnstop!, r = ownRecs().find((x) => x.id === sid);
  askConfirm(`Stop sharing this loan with ${r?.name ?? "them"}? They lose it at once.`, "Stop", () => { void stopShare(sid).then(() => { toast("Stopped"); redraw(); }, () => toast("Couldn't stop it. Try again.")); });
}

/* ---------- the pages: opening a link, a loan shared with you ---------- */

const route = (): string[] => location.hash.replace(/^#\/?/, "").split("/");

function snapCard(s: LoanSnap): string {
  const bank = s.bank ? html`<div class="lnrow"><span>Bank part</span><b>${money(s.bank.bal)} left · EMI ${money(s.bank.emi)} · ${String(s.bank.rate)}%${s.bank.end ? ` · ends ${mLabel(s.bank.end)}` : ""}</b></div>` : "";
  const next = s.next ? html`<div class="lnrow"><span>Next planned</span><b>${money(s.next.amount)} in ${mLabel(s.next.ym)}</b></div>` : "";
  return html`<div class="lnhero"><div class="k">${s.owed > 50 ? `${s.who} owes you` : `${s.who}'s loan · what's left`}</div><div class="v">${money(s.owed > 50 ? s.owed : s.out)}</div>
      <div class="k2">${s.borrowed ? `Borrowed ${money(s.borrowed)} · repaid ${money(s.repaid)}` : s.name}</div></div>
    <div class="card lnfacts">${raw(bank)}${raw(next)}<div class="lnrow"><span>Updated</span><b>${new Date(`${s.asOf}T00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</b></div></div>
    <h3 class="lnh">Repayments</h3>
    <div class="card lnpays">${raw(s.pays.length ? s.pays.slice(0, 24).map((p) => html`<div class="lnrow"><span>Received ${new Date(`${p.date}T00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span><b class="pos">+${money(p.amount)}</b></div>`).join("") : html`<p class="note">No repayments yet.</p>`)}</div>`;
}

export const lnjoin: Module = {
  id: "lnjoin", label: "Shared loan", icon: "M4 12v8h16v-8M12 3v13M7 8l5-5 5 5", hidden: true,
  place: () => "money", back: () => "#/money/accounts",
  render(root) {
    const [, sid = "", inv = "", key = ""] = route();
    if (!ctx.store) { root.innerHTML = html`<section class="card"><p>Unlock first, then open the link again.</p></section>`; return; }
    root.innerHTML = html`<section class="card lnjoin"><p class="note">Opening the shared loan…</p></section>`;
    void (async () => {
      if (!started) await startLoanShare();
      const got = await readLink(sid, inv, key).catch(() => null);
      if (!got) { root.innerHTML = html`<section class="card lnjoin"><h2>This link doesn't work any more</h2><p>It was already used, stopped, or it's more than ${String(LINK_DAYS)} days old. Ask for a new one.</p></section>`; return; }
      if (got.mineAlready) { location.hash = `#/lnview/${sid}`; return; }
      const accs = moneyNow().live<Rec & { name?: string; type?: string; hidden?: boolean }>("accounts").filter((a) => !a.hidden && !["card", "loan"].includes(String(a.type ?? "")));
      root.innerHTML = html`<section class="card lnjoin"><h2>${got.snap.who} shared a loan with you</h2>
        <p>“${got.snap.name}”. You'll see what's owed, the repayments and what's planned, kept up to date. View only.</p>
        ${raw(snapCard(got.snap))}
        <label class="lnacc">Repayments that reach you go into<select id="lnAcc">${raw(accs.map((a) => html`<option value="${a.id}">${String(a.name ?? "Account")}</option>`).join(""))}</select></label>
        <p class="note">Each repayment is added to your Money as income from now on. Not counted in your balances otherwise.</p>
        <div class="btns"><button class="btn pri" type="button" id="lnAccept">Add to my loans</button><a class="btn" href="#/today">Not now</a></div></section>`;
      root.querySelector("#lnAccept")!.addEventListener("click", async (e) => {
        const b = e.currentTarget as HTMLButtonElement; b.disabled = true;
        const acc = root.querySelector<HTMLSelectElement>("#lnAcc")?.value ?? "";
        if (!acc) { b.disabled = false; toast("Add a bank account in Money first."); return; }
        try { await acceptLink(sid, inv, key, acc, got.snap); toast("Added to your loans"); location.hash = `#/lnview/${sid}`; }
        catch { b.disabled = false; toast("Couldn't add it: the link may have just been used or stopped."); }
      });
    })();
  },
};

export const lnview: Module = {
  id: "lnview", label: "Shared loan", icon: "M4 12v8h16v-8M12 3v13M7 8l5-5 5 5", hidden: true,
  place: () => "money", back: () => "#/money/accounts",
  title: () => { const r = seenRecs().find((x) => x.id === route()[1]); const s = theirs.get(route()[1] ?? "")?.snap; return `${s?.who ?? r?.who ?? "Shared"}'s loan`; },
  render(root) {
    const sid = route()[1] ?? "", rec = seenRecs().find((x) => x.id === sid), t = theirs.get(sid);
    if (!started) void startLoanShare();
    if (!rec) { root.innerHTML = html`<section class="card"><p>This loan isn't on your list.</p><a class="btn" href="#/money/accounts">Back</a></section>`; return; }
    const s = t?.snap;
    root.innerHTML = html`<div class="lnview"><div class="lnban">${t?.gone ? `${rec.who ?? "They"} stopped sharing this loan` : `Shared by ${s?.who ?? rec.who ?? "them"} · view only`}</div>
      ${raw(s ? snapCard(s) : html`<p class="note">Loading…</p>`)}
      <p class="note">Repayments that reach you are added to your Money as income${rec.acc ? "" : " (choose an account to switch this on)"}.</p>
      <button class="btn" type="button" id="lnLeave">Remove from my list</button></div>`;
    root.querySelector("#lnLeave")!.addEventListener("click", () => askConfirm("Remove this loan from your list? The income already added stays.", "Remove", () => { void leaveShare(sid).then(() => { location.hash = "#/money/accounts"; }); }));
  },
};
