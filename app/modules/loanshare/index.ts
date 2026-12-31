/**
 * Shared loans (10 Dec 2026, owner): a loan is shared with someone who uses the app, by their sign-up email. They
 * get a request (Accounts › Loans, and one notification); once they accept, they see the loan as you do, kept up to
 * date, and can't change anything. On their side it reads "<you> owe(s) you"; each repayment that reaches them is
 * added to their Money as income, into an account they choose when accepting. Stop takes it back at once.
 * (It began with one-time links, approved mockups LoanShareOwner / LoanShareViewer; those stopped the same day.)
 *
 * In the cloud: loanShares/{sid} = { owner, viewers, invited, box, at }. The box is the loan's figures sealed with
 * a key that reaches them sealed in the request (core/requests.ts), and lives in each side's own encrypted data
 * (lnShares: yours; lnSeen: theirs).
 */
import type { Module } from "../types.ts";
import { isNew } from "../../core/look.ts";
import { newShared } from "../../orbit/shared.ts";
import { ctx } from "../../core/app.ts";
import { html, raw } from "../../core/dom.ts";
import { aesKey, fromB64, open, rnd, seal, TD, TE, toB64, type Sealed } from "../../core/crypto.ts";
import { currentUser, fullName, initFirebase, type Fb } from "../../core/firebase.ts";
import { cancelRequest, closeRequest, findPerson, incoming, NOT_FOUND, onRequests, outgoing, sendRequest, type Incoming, type Person } from "../../core/requests.ts";
import type { Rec } from "../../core/store.ts";
import { askConfirm, closeModal, field, openSheet, toast } from "../../core/ui.ts";
import { moneyNow, moneyRefresh, moneyWrite, rawMoneyData, startMoney } from "../money/index.ts";
import { moneyExtras } from "../money/views/extras.ts";
import { money } from "../money/views/txlist.ts";
import { changedPays, incomeTxn, newPays, owedOn, repayCategory, shareState, snapKey, snapOf, type EmiRow, type LoanSnap, type PlanRow } from "./data.ts";

export const OWN = "lnShares", SEEN = "lnSeen";
interface OwnRec extends Rec { loan: string; name: string; key: string; at: number; to?: string; v?: 2; deleted?: boolean }
interface SeenRec extends Rec { key: string; acc: string; got: string[]; kept?: Record<string, string>; who?: string; name?: string; v?: 2; deleted?: boolean }
interface ShareDoc { owner: string; viewers?: Record<string, boolean>; invited?: string | null; inv?: string | null; box: Sealed; vname?: Sealed }

const b64u = (u: Uint8Array): string => toB64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string): Uint8Array<ArrayBuffer> => fromB64(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
const aad = (sid: string): string => `lnshare/${sid}`;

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

/** Shares a loan with one person: the share, and a request with its key sealed for them. */
export async function createShare(loanId: string, to: Person): Promise<void> {
  const d = rawMoneyData(), s = snapOf(d, loanId, myName || "Someone");
  if (!s || !store()) throw new Error("The loan wasn't found.");
  if (ownRecs().some((r) => r.loan === loanId && r.to === to.uid)) throw new Error(`It's already shared with ${to.name}.`);
  const sid = b64u(rnd(16)), key = b64u(rnd(32));
  const { fs, db } = await fb();
  await fs.setDoc!(fs.doc!(db, "loanShares", sid), { owner: me, viewers: {}, invited: to.uid, box: await sealSnap(sid, key, s), at: fs.serverTimestamp!() });
  sent.set(sid, snapKey(s));
  store()!.writeMany([{ c: OWN, id: sid, r: { id: sid, loan: loanId, name: to.name, to: to.uid, key, at: Date.now(), v: 2 } }]);
  await sendRequest(to, "loan", sid, { what: s.name, sid, key });
}

/** Stops a share (or cancels a link not yet opened): gone from the cloud at once. */
export async function stopShare(sid: string): Promise<void> {
  const { fs, db } = await fb();
  await fs.deleteDoc!(fs.doc!(db, "loanShares", sid)).catch(() => {});
  for (const q of outgoing("loan").filter((x) => x.ref === sid)) await cancelRequest(q.id);
  store()?.writeMany([{ c: OWN, id: sid, r: null }]);
  mine.delete(sid);
}

/** Sends every share whose loan changed (a payment, an edit). */
async function publish(): Promise<void> {
  if (!store()) return;
  const d = rawMoneyData(), { fs, db } = await fb();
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

/** What a loan request shares (null: it was stopped meanwhile). */
export async function readRequest(q: Incoming): Promise<LoanSnap | null> {
  const sid = String(q.body.sid ?? ""), key = String(q.body.key ?? "");
  const { fs, db } = await fb();
  const snap = await fs.getDoc!(fs.doc!(db, "loanShares", sid)).catch(() => null);
  if (!snap || !snap.exists()) return null;
  return openSnap(sid, key, (snap.data() as ShareDoc).box);
}
/** Accepts a loan request: you're added (once), and repayments from now on go to `acc`. */
export async function acceptRequest(q: Incoming, acc: string): Promise<string> {
  const sid = String(q.body.sid ?? ""), key = String(q.body.key ?? "");
  const s = await readRequest(q);
  if (!s) { await closeRequest(q.id).catch(() => {}); throw new Error("They stopped sharing it."); }
  const { fs, db } = await fb();
  await fs.updateDoc!(fs.doc!(db, "loanShares", sid), { [`viewers.${me}`]: true, invited: null, ...(myName ? { vname: await sealName(sid, key, myName) } : {}) });
  store()!.writeMany([{ c: SEEN, id: sid, r: { id: sid, key, acc, got: s.pays.map((p) => p.id), who: s.who, name: s.name, v: 2 } }]);
  theirs.set(sid, { snap: s, gone: false });
  await closeRequest(q.id).catch(() => {});
  return sid;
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
  const d = moneyNow(), fresh = newPays(s, rec.got ?? [], d.today);
  if (!fresh.length) return;
  const had = new Set(d.live<Rec & { lnShare?: string }>("txns").map((t) => t.lnShare).filter(Boolean));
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
  moneyExtras.loanShared = (loanId) => ownRecs().some((r) => r.loan === loanId && r.v === 2 && mine.has(r.id));
  onRequests(redraw);
  // links stopped (owner, 10 Dec 2026): shares made with a link end, and loans opened from one leave your list
  for (const r of ownRecs()) if (r.v !== 2) void stopShare(r.id).catch(() => {});
  for (const r of seenRecs()) if (r.v !== 2) void leaveShare(r.id).catch(() => {});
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
  const list = ownRecs().filter((r) => r.loan === loanId && r.v === 2);
  const row = (r: OwnRec): string => {
    const d = mine.get(r.id), st = shareState(d ? { viewers: d.viewers, invited: d.invited ?? null } : undefined, outgoing("loan").some((q) => q.ref === r.id));
    return html`<div class="row"><span class="lnav" aria-hidden="true">${(vnames.get(r.id) || r.name || "?").slice(0, 1).toUpperCase()}</span><div class="main"><div class="t">${vnames.get(r.id) || r.name}</div><div class="s">${st.t}</div></div><button class="btn sm ${st.t === "Can view" ? "danger" : ""}" type="button" data-lnstop="${r.id}">${st.t === "Can view" ? "Stop" : st.live ? "Cancel" : "Remove"}</button></div>`;
  };
  return html`<h2>Shared with<span class="sp"></span><button class="btn sm" type="button" data-lnshare="${loanId}">+ Share</button></h2>
    <div class="list lnlist">${raw(list.length ? list.map(row).join("") : html`<div class="empty">Not shared. + Share asks someone who uses the app, by their email: once they accept, they see this loan as you do, and can't change anything.</div>`)}</div>`;
}

/** What the people sharing with you changed since it was added to your Money, still to be answered. */
function pendingEdits(): { r: SeenRec; s: LoanSnap; c: ReturnType<typeof changedPays>[number] }[] {
  const d = moneyNow(), txns = d.live<Rec>("txns") as never;
  return seenRecs().filter((r) => r.v === 2).flatMap((r) => { const t = theirs.get(r.id); return t?.snap && !t.gone ? changedPays(t.snap, r.id, txns, r.kept ?? {}, d.today).map((c) => ({ r, s: t.snap!, c })) : []; });
}
/** Their answer: their own entry follows the change, or stays as it is. */
function answerEdit(ref: string, fix: boolean): void {
  const e = pendingEdits().find((x) => `${x.r.id}|${x.c.pid}` === ref); if (!e) return;
  if (fix) { const t = e.c.txn as unknown as Rec; moneyWrite([{ c: "txns", r: { ...t, ...(e.c.now ? { amount: e.c.now.amount, date: e.c.now.date } : { deleted: true }), updatedAt: Date.now() } as Rec }]); toast(e.c.now ? "Updated" : "Removed"); }
  else store()?.writeMany([{ c: SEEN, id: e.r.id, r: { ...e.r, kept: { ...(e.r.kept ?? {}), [e.c.pid]: e.c.mark } } }]);
  redraw();
}

function sharedLoans(): string {
  if (!started) return "";
  const reqs = incoming("loan").map((q) => html`<div class="card lnreq"><b>${q.body.name} wants to share a loan</b><p class="note">“${q.body.what}” · view only · you can remove it any time</p>
    <div class="btns"><button class="btn pri" type="button" data-lnaccept="${q.id}">Accept</button><button class="btn" type="button" data-lndecline="${q.id}">Decline</button></div></div>`);
  const day = (x: string): string => new Date(`${x}T00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const edits = pendingEdits().map(({ r, s, c }) => html`<div class="card lnreq"><b>${s.who} ${c.now ? "changed" : "removed"} a repayment</b><p class="note">Your Money has ${money(Number(c.txn.amount) || 0)} on ${day(c.txn.date ?? "")}${c.now ? `. It's now ${money(c.now.amount)} on ${day(c.now.date)}` : ", which they no longer have"}. “${s.name}”</p>
    <div class="btns"><button class="btn pri" type="button" data-lnfix="${r.id}|${c.pid}">${c.now ? "Update mine" : "Remove mine"}</button><button class="btn" type="button" data-lnkeep="${r.id}|${c.pid}">Keep mine</button></div></div>`);
  const rows = seenRecs().filter((r) => r.v === 2).map((r) => {
    const t = theirs.get(r.id), s = t?.snap, who = s?.who ?? r.who ?? "Someone", name = s?.name ?? r.name ?? "Loan";
    const sub = t?.gone ? "Stopped sharing" : s ? (owedOn(s).mine ? `owes you ${money(owedOn(s).amount)} · view only` : `${money(owedOn(s).amount)} left · view only`) : "Loading…";
    return html`<div class="row tap" data-lnopen="${r.id}" role="button" tabindex="0"><span class="lnav" aria-hidden="true">${who.slice(0, 1).toUpperCase()}</span><div class="main"><div class="t">${who}'s loan · ${name}</div><div class="s">${sub}</div></div></div>`;
  });
  return html`${raw(reqs.join(""))}${raw(edits.slice(0, 5).join(""))}<h2>Shared with you</h2>
    <div class="list">${raw(rows.length ? rows.join("") : html`<div class="empty">Loans other people share with you show here. They aren't counted in your balances.</div>`)}</div>`;
}

/* ---------- sheets ---------- */

function shareSheet(loanId: string): void {
  let found: Person | null = null;
  openSheet("Share this loan", html`<p class="note">They see what's still owed, the money they gave with dates, the repayment plan month by month (paid, missed, due), and each repayment, kept up to date. For a loan they took on your behalf, also that bank loan (amount, interest, EMI, what's left) and the EMIs they paid. Never your notes. They can't change anything. Repayments that reach them are added to their Money as income.</p>
    ${raw(field(["lnEmail", "Their email (the one they signed up with)", "email", { ph: "name@gmail.com" }]))}
    <div class="lnwho" id="lnWho" hidden></div>
    <div class="btns"><button class="btn pri" type="button" id="lnGo">Find</button><button class="btn" type="button" id="cx">Cancel</button></div>`, (sh) => {
    const go = sh.querySelector<HTMLButtonElement>("#lnGo")!, who = sh.querySelector<HTMLElement>("#lnWho")!, em = sh.querySelector<HTMLInputElement>("#f_lnEmail")!;
    em.addEventListener("input", () => { found = null; who.hidden = true; go.textContent = "Find"; });
    sh.querySelector("#cx")!.addEventListener("click", closeModal);
    go.addEventListener("click", async () => {
      go.disabled = true;
      try {
        if (!found) {
          go.textContent = "Looking…";
          found = await findPerson(em.value);
          if (!found) { go.textContent = "Find"; toast(NOT_FOUND); return; }
          who.innerHTML = html`<span class="lnav" aria-hidden="true">${found.name.slice(0, 1).toUpperCase()}</span><div><b>${found.name}</b><div class="note">They'll be asked to accept</div></div>`;
          who.hidden = false; go.textContent = "Send request";
          return;
        }
        go.textContent = "Sending…";
        await createShare(loanId, found);
        closeModal(); toast(`Request sent to ${found.name}`); redraw();
      } catch (x) { go.textContent = found ? "Send request" : "Find"; toast(x instanceof Error ? x.message : "Couldn't send it. Try again."); }
      finally { go.disabled = false; }
    });
  });
}

function acceptSheet(q: Incoming): void {
  const accs = moneyNow().live<Rec & { name?: string; type?: string; hidden?: boolean }>("accounts").filter((a) => !a.hidden && !["card", "loan"].includes(String(a.type ?? "")));
  openSheet(`${q.body.name}'s loan`, html`<p>“${q.body.what}”. You'll see what's still owed, the money you gave, the repayment plan (paid, missed, due) and each repayment, kept up to date. View only.</p>
    <label class="lnacc">Repayments that reach you go into<select id="lnAcc">${raw(accs.map((a) => html`<option value="${a.id}">${String(a.name ?? "Account")}</option>`).join(""))}</select></label>
    <p class="note">Each repayment is added to your Money as income from now on. Not counted in your balances otherwise.</p>
    <div class="btns"><button class="btn pri" type="button" id="lnAccept">Accept</button><button class="btn" type="button" id="cx">Not now</button></div>`, (sh) => {
    sh.querySelector("#cx")!.addEventListener("click", closeModal);
    sh.querySelector("#lnAccept")!.addEventListener("click", async (e) => {
      const b = e.currentTarget as HTMLButtonElement, acc = sh.querySelector<HTMLSelectElement>("#lnAcc")?.value ?? "";
      if (!acc) { toast("Add a bank account in Money first."); return; }
      b.disabled = true;
      try { const sid = await acceptRequest(q, acc); closeModal(); toast("Added to your loans"); location.hash = `#/lnview/${sid}`; }
      catch (x) { b.disabled = false; closeModal(); toast(x instanceof Error ? x.message : "Couldn't add it. Try again."); redraw(); }
    });
  });
}

function onTap(e: Event): void {
  const t = (e.target as HTMLElement).closest<HTMLElement>("[data-lnshare],[data-lnstop],[data-lnopen],[data-lnaccept],[data-lndecline],[data-lnfix],[data-lnkeep]");
  if (!t) return;
  e.stopPropagation();
  if (t.dataset.lnfix) { answerEdit(t.dataset.lnfix, true); return; }
  if (t.dataset.lnkeep) { answerEdit(t.dataset.lnkeep, false); return; }
  if (t.dataset.lnshare) { shareSheet(t.dataset.lnshare); return; }
  if (t.dataset.lnaccept) { const q = incoming("loan").find((x) => x.id === t.dataset.lnaccept); if (q) acceptSheet(q); return; }
  if (t.dataset.lndecline) { const q = incoming("loan").find((x) => x.id === t.dataset.lndecline); if (q) askConfirm(`Decline ${q.body.name}'s loan “${q.body.what}”?`, "Decline", () => { void closeRequest(q.id).then(redraw, () => toast("Couldn't decline it. Try again.")); }); return; }
  if (t.dataset.lnopen) { location.hash = `#/lnview/${t.dataset.lnopen}`; return; }
  const sid = t.dataset.lnstop!, r = ownRecs().find((x) => x.id === sid);
  askConfirm(`Stop sharing this loan with ${r?.name ?? "them"}? They lose it at once.`, "Stop", () => { void stopShare(sid).then(() => { toast("Stopped"); redraw(); }, () => toast("Couldn't stop it. Try again.")); });
}

/* ---------- the page: a loan shared with you ---------- */

const route = (): string[] => location.hash.replace(/^#\/?/, "").split("/");

/** What they see (approved mockups, 11 and 19 Dec 2026): what's still owed and what's next, the money they gave,
    the repayment plan (the month that matters, the whole plan folded), what was missed, and the payments. */
export function snapCard(s: LoanSnap): string {
  const dt = (d: string): string => new Date(`${d}T00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const dd = (d: string): string => new Date(`${d}T00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const mo = (ym: string): string => new Date(`${ym}-01T00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
  const { amount: left, mine } = owedOn(s), total = s.borrowed;
  const plan = s.plan ?? [], next = plan.find((r) => r.st === "due" || r.st === "later");
  const tag = (r: PlanRow): string => r.st === "paid" ? html`<span class="lntag ok">Paid${r.on ? ` ${dd(r.on)}` : ""}</span>` : r.st === "missed" ? html`<span class="lntag miss">Missed</span>` : r.st === "due" ? html`<span class="lntag due">Due</span>` : "";
  const prow = (r: PlanRow): string => html`<div class="lnrow"><span>${mo(r.ym)}</span><span>${money(r.amount)} ${raw(tag(r))}</span></div>`;
  const focus = next ?? plan[plan.length - 1];
  // a loan taken on their behalf (approved mockup, 21 Dec 2026): the bank loan in their name is part of what's owed
  const bl = s.bankLoan, em = s.emis ?? [], toRepay = em.filter((e) => e.st === "lender").reduce((x, e) => x + e.amount, 0);
  const given = (s.given ?? []).reduce((x, g) => x + g.amount, 0), nextEmi = em.find((e) => e.st === "due");
  const hero = bl ? html`<div class="lnhero"><div class="k">${s.who} owes you</div><div class="v">${money(left)}</div>
      <div class="lnbreak"><div><span>${bl.lender} loan left</span><span>${money(bl.left)}</span></div>${raw(given ? html`<div><span>You gave</span><span>${money(given)}</span></div>` : "")}${raw(toRepay ? html`<div><span>EMIs you paid, not yet repaid</span><span>${money(toRepay)}</span></div>` : "")}</div>
      <div class="k2">${nextEmi ? `Next EMI ${money(nextEmi.amount)}${bl.day ? ` on ${String(bl.day)} ${mo(nextEmi.ym).split(" ")[0]!}` : ` in ${mo(nextEmi.ym)}`} · ` : ""}view only</div></div>`
    : html`<div class="lnhero"><div class="k">${mine ? `${s.who} still owes you` : `${s.who}'s loan · still owed`}</div><div class="v">${money(left)}</div>
      <div class="k2">${total && left <= total ? `of ${money(total)} · view only` : "view only"}</div>
      ${raw(next ? html`<div class="lnnext">Next: ${money(next.amount)} in ${mo(next.ym)}</div>` : "")}</div>`;
  const emiTag = (e: EmiRow): string => e.st === "lender" ? html`<span class="lntag due">To repay you</span>` : e.st === "repaid" ? html`<span class="lntag ok">Repaid${e.on ? ` ${dd(e.on)}` : ""}</span>` : e.st === "borrower" ? html`<span class="lntag ok">Paid by ${s.who.split(" ")[0]!}</span>` : html`<span class="lntag up">Due${bl?.day ? ` ${String(bl.day)} ${mo(e.ym).split(" ")[0]!}` : ""}</span>`;
  const emiRow = (e: EmiRow): string => html`<div class="lnrow"><span><b class="lnd">${mo(e.ym)}</b>${raw(e.st === "lender" || e.st === "repaid" ? html`<span class="lnp">you paid it</span>` : "")}</span><span>${money(e.amount)} ${raw(emiTag(e))}</span></div>`;
  const bank = bl ? html`<h3 class="lnh">${bl.lender} loan in your name</h3><div class="card lnpays">
      <div class="lnrow"><span>Loan</span><b>${money(bl.principal)}</b></div>
      ${raw(bl.rate ? html`<div class="lnrow"><span>Interest</span><span>${String(Math.round(bl.rate * 100) / 100)}% a year</span></div>` : "")}
      <div class="lnrow"><span>EMI</span><span>${money(bl.emi)}${bl.day ? ` on the ${String(bl.day)}${bl.day % 100 >= 11 && bl.day % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][bl.day % 10] ?? "th"}` : ""}</span></div>
      ${raw(bl.start ? html`<div class="lnrow"><span>Term</span><span>${mo(bl.start)}${bl.end ? ` to ${mo(bl.end)}` : ""}</span></div>` : "")}
      <div class="lnrow"><span>Left</span><b>${money(bl.left)}</b></div></div>
    ${raw(em.length ? html`<h3 class="lnh">EMIs</h3><div class="card lnpays">${raw(em.slice(0, 4).map(emiRow).join(""))}${raw(em.length > 4 ? html`<details class="lnall"><summary>Older · ${String(em.length - 4)}</summary>${raw(em.slice(4).map(emiRow).join(""))}</details>` : "")}</div>` : "")}` : "";
  return html`${raw(hero)}${raw(bank)}
    ${raw(s.given?.length ? html`<h3 class="lnh">You gave</h3><div class="card lnpays">${raw(s.given.map((g) => html`<div class="lnrow"><span><b class="lnd">${dt(g.date)}</b>${raw(g.purpose ? html`<span class="lnp">${g.purpose}</span>` : "")}</span><b>${money(g.amount)}</b></div>`).join(""))}</div>` : "")}
    ${raw(focus ? html`<h3 class="lnh">Repayment plan</h3><div class="card lnpays">${raw(prow(focus))}${raw(plan.length > 1 ? html`<details class="lnall"><summary>Whole plan · ${String(plan.length)} months</summary>${raw(plan.map(prow).join(""))}</details>` : "")}</div>` : "")}
    ${raw(s.missed?.length ? html`<h3 class="lnh">Missed</h3><div class="card lnpays">${raw(s.missed.map((m) => html`<div class="lnrow"><span><b class="lnd">${mo(m.ym)}${m.kind === "emi" ? " EMI" : ""}</b><span class="lnp">${m.kind === "emi" ? `you paid ${s.who}'s bank EMI${m.repaid ? ` · repaid ${dd(m.repaid)}` : ""}` : "planned repayment"}</span></span><b class="${m.kind === "emi" && m.repaid ? "" : "neg"}">${money(m.amount)}</b></div>`).join(""))}</div>` : "")}
    <h3 class="lnh">Payments</h3>
    <div class="card lnpays">${raw(s.pays.length ? s.pays.slice(0, 36).map((p) => html`<div class="lnrow"><span><b class="lnd">${dt(p.date)}</b>${raw(p.purpose ? html`<span class="lnp">${p.purpose}</span>` : "")}</span><b class="pos">+${money(p.amount)}</b></div>`).join("") : html`<p class="note">No payments yet.</p>`)}</div>
    <p class="note">Updated ${dt(s.asOf)}.</p>`;
}

export const lnview: Module = {
  id: "lnview", label: "Shared loan", icon: "M4 12v8h16v-8M12 3v13M7 8l5-5 5 5", hidden: true,
  place: () => "money", back: () => (isNew() ? "#/money/loans" : "#/money/accounts"), spot: () => ({ place: "wealth", tab: "loans" }),
  title: () => { const r = seenRecs().find((x) => x.id === route()[1]); const s = theirs.get(route()[1] ?? "")?.snap; return `${s?.who ?? r?.who ?? "Shared"}'s loan`; },
  render(root) {
    const sid = route()[1] ?? "", rec = seenRecs().find((x) => x.id === sid), t = theirs.get(sid);
    if (!started) void startLoanShare();
    if (!rec) { root.innerHTML = html`<section class="card"><p>This loan isn't on your list.</p><a class="btn" href="#/money/accounts">Back</a></section>`; return; }
    const s = t?.snap;
    if (isNew()) { root.innerHTML = newShared(s ?? null, s?.who ?? rec.who ?? "They", !!t?.gone, !rec.acc); document.body.dataset.drawn = "1"; }
    else root.innerHTML = html`<div class="lnview"><div class="lnban">${t?.gone ? `${rec.who ?? "They"} stopped sharing this loan` : `Shared by ${s?.who ?? rec.who ?? "them"} · view only`}</div>
      ${raw(s ? snapCard(s) : html`<p class="note">Loading…</p>`)}
      <p class="note">Repayments that reach you are added to your Money as income${rec.acc ? "" : " (choose an account to switch this on)"}.</p>
      <button class="btn" type="button" id="lnLeave">Remove from my list</button></div>`;
    root.querySelector("#lnLeave")!.addEventListener("click", () => askConfirm("Remove this loan from your list? The income already added stays.", "Remove", () => { void leaveShare(sid).then(() => { location.hash = "#/money/accounts"; }); }));
  },
};
