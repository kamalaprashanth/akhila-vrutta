/**
 * NPS from his email (approved mockups 31 to 35, 28 Dec 2026; the Android app, only the owner): Protean emails a statement each month;
 * this phone finds it in Gmail, opens it with the password, reads it here and updates the units. Google has no permission smaller than
 * "read all your email", so everything asked of Gmail is in this file: one search for Protean's address, and those emails only.
 * The password is on this phone only, sealed with the data key (so it needs the app unlocked), and goes with "remove from this device".
 */
import { esc } from "../../../core/dom.ts";
import { ctx } from "../../../core/app.ts";
import { isOwner } from "../../../core/ai.ts";
import { openJSON, sealJSON, type Sealed } from "../../../core/crypto.ts";
import { googleAccess, googleStale } from "../../../core/firebase.ts";
import { IDB } from "../../../core/idb.ts";
import { isNative } from "../../../core/native.ts";
import type { Rec } from "../calc/data.ts";
import { mLabel, type YM } from "../calc/dates.ts";
import type { Holding } from "../calc/invest.ts";
import { masked, periodOf, putBack, readStatement, stmtUpTo, takeStatements, type NpsNews, type Statement } from "../calc/npsstmt.ts";
import { rs0 } from "../views/accounts.ts";
import { E } from "./env.ts";
import { closeModal, openSheet, sheetOpen, toast } from "./kit.ts";
import { canSite, npsGet, siteForget, siteSaved } from "./npssite.ts";
import { pdfRows } from "./pdf.ts";

export const GMAIL = "https://www.googleapis.com/auth/gmail.readonly", FROM = "nps-statements@mailer.proteantech.in";
const API = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
/** Google's side, so the tests can give a made-up one. */
export const port = { token: (quiet: boolean): Promise<string> => googleAccess(GMAIL, quiet), stale: googleStale };
export const canMail = (): boolean => isNative() && isOwner();

/* ---------- what this phone keeps ---------- */
interface Kept { pw: string; on: boolean; checked: string; trouble?: string; undone?: string; news?: NpsNews | null; report?: string }
let mem: Kept | null = null, loaded = "";
const key = (): string => `npsmail.${ctx.session?.uid ?? ""}`;
async function load(): Promise<Kept | null> {
  const s = ctx.session; if (!s) return null; if (loaded === s.uid) return mem;
  mem = null; try { const b = await IDB.get<Sealed>(key()); if (b) mem = await openJSON<Kept>(s.dek, b, "npsmail"); } catch { mem = null; }
  loaded = s.uid; return mem;
}
async function keep(x: Partial<Kept> | null): Promise<void> {
  const s = ctx.session; if (!s) return; mem = x ? { pw: "", on: true, checked: "", ...mem, ...x } : null; loaded = s.uid;
  if (mem) await IDB.set(key(), await sealJSON(s.dek, mem, "npsmail")); else await IDB.del(key());
}
/** For the page: undefined while it's being read. */
export function mailState(): Kept | null | undefined {
  if (loaded === (ctx.session?.uid ?? "")) return mem;
  void load().then(() => { if (loaded) E().refresh(); }); return undefined;
}

/* ---------- Gmail ---------- */
export class Stop extends Error { readonly why: string; constructor(why: string) { super(why); this.why = why; } }
let tok = "";
export async function ask<T>(path: string, quiet: boolean): Promise<T> {
  for (let i = 0; i < 2; i++) {
    if (!tok) try { tok = await port.token(quiet); } catch (e) { throw new Stop((e as { code?: string }).code === "ask" ? "google" : (e as { code?: string }).code === "cancelled" ? "cancelled" : "access"); }
    let r: Response; try { r = await fetch(API + path, { headers: { Authorization: `Bearer ${tok}` } }); } catch { throw new Stop("offline"); }
    if (r.ok) return (await r.json()) as T;
    if (r.status === 401) { const old = tok; tok = ""; await port.stale(old); if (!i) continue; throw new Stop("google"); }
    const t = await r.text().catch(() => ""); 
    if (r.status === 403) { if (/accessNotConfigured|SERVICE_DISABLED|has not been used/i.test(t)) throw new Stop("off"); if (/insufficient|scope/i.test(t)) { const old = tok; tok = ""; await port.stale(old); throw new Stop("google"); } }
    throw new Stop(r.status >= 500 || r.status === 429 ? "offline" : "gmail");
  }
  throw new Stop("google");
}
export interface Part { filename?: string; mimeType?: string; headers?: { name: string; value: string }[]; body?: { attachmentId?: string; data?: string; size?: number }; parts?: Part[] }
export interface Mail { id: string; internalDate: string; payload: Part }
export const bytes = (b: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(b.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export const head = (m: Mail, n: string): string => m.payload.headers?.find((h) => h.name.toLowerCase() === n)?.value ?? "";
export const pdfOf = (p: Part): Part | undefined => (/\.pdf$/i.test(p.filename ?? "") && p.body ? p : (p.parts ?? []).map(pdfOf).find(Boolean));
export const isoDay = (ms: number): string => { const t = new Date(ms); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
interface Found { from: string; to: string; mail: Mail; at: number }
/** Protean's statements for months after `after`, oldest first, one per period (Protean sends some twice: the later one). */
async function find(after: string, quiet: boolean): Promise<Found[]> {
  const q = `from:${FROM} has:attachment ${after ? `after:${after.replace(/-/g, "/")}` : "newer_than:120d"}`;
  const L = await ask<{ messages?: { id: string }[] }>(`?maxResults=40&q=${encodeURIComponent(q)}`, quiet), by = new Map<string, Found>();
  for (const { id } of L.messages ?? []) {
    const mail = await ask<Mail>(`/${encodeURIComponent(id)}?format=full`, quiet), P = periodOf(head(mail, "subject")), at = +mail.internalDate;
    if (!P || P.to <= after || (head(mail, "from").match(/([^<>\s]+@[^<>\s]+)>?\s*$/)?.[1] ?? "").toLowerCase() !== FROM || !pdfOf(mail.payload)) continue;
    if (!by.has(P.to) || by.get(P.to)!.at < at) by.set(P.to, { ...P, mail, at });
  }
  const all = [...by.values()].sort((a, b) => a.to.localeCompare(b.to)); return after ? all : all.slice(-1);
}
async function rowsOf(f: Found, pw: string, quiet: boolean) {
  const p = pdfOf(f.mail.payload)!, data = p.body!.data ?? (await ask<{ data: string }>(`/${encodeURIComponent(f.mail.id)}/attachments/${encodeURIComponent(p.body!.attachmentId ?? "")}`, quiet)).data;
  try { return await pdfRows(new Blob([bytes(data)]), pw); } catch (e) { throw new Stop((e as { name?: string }).name === "PasswordException" ? "password" : "file"); }
}

/* ---------- a check ---------- */
let busy = false;
/** Looks, reads and updates. The news, or null when there's no newer statement. */
async function check(h: Holding, quiet: boolean): Promise<NpsNews | null> {
  const upTo = stmtUpTo(h), from = quiet && mem?.undone && mem.undone > upTo ? mem.undone : upTo, F = await find(from, quiet), got: Statement[] = [], pran = (h.nps as { pran?: string } | undefined)?.pran ?? "";
  let report = ""; if (!F.length) { await keep({ checked: E().data().today, trouble: "" }); return null; }
  for (const f of F) {
    const rows = await rowsOf(f, mem!.pw, quiet), S = readStatement(rows, f), last = f === F[F.length - 1];
    if (!S || S.paid === null || !S.contrib) report = `${S ? `read: units${S.paid ? ", payments" : ""}${S.contrib ? ", total" : ""}` : "not read"}\n${masked(rows)}`;
    if (!S) { if (last) { await keep({ report }); throw new Stop("layout"); } continue; }
    if (/^\d{12}$/.test(pran) && S.pran && S.pran !== pran) throw new Stop("other");
    got.push(S);
  }
  const cur = E().data().byId<Holding & Rec>("holdings", h.id); if (!cur) return null;
  const { h: o, news } = takeStatements(E().data(), cur, got, isoDay(F[F.length - 1]!.at));
  E().write([{ c: "holdings", r: { ...o, updatedAt: Date.now() } as Rec }]);
  await keep({ checked: E().data().today, trouble: "", undone: "", news, report }); return news;
}
const hold = (): Holding | undefined => E().data().live<Holding>("holdings").find((h) => h.type === "NPS" && h.nps);
const onPage = (): boolean => (E().state() as unknown as { view?: string } | null)?.view === "nps" && location.hash.startsWith("#/money");

/** Once a day, when the app opens: nothing is asked, and a problem waits on the NPS page. */
export async function npsDaily(): Promise<void> {
  if (!canMail() || busy) return; const K = await load(), h = hold(); if (!K?.on || !K.pw || K.trouble || !h || K.checked === E().data().today) return;
  busy = true;
  try { const n = await check(h, true); if (n) { if (onPage() && !sheetOpen()) newsSheet(); else toast(`NPS updated from ${monthOf(n.to)}'s statement`); } }
  catch (e) { const w = e instanceof Stop ? e.why : "app"; if (w !== "offline") { await keep({ trouble: w, checked: E().data().today }); if (onPage()) E().refresh(); } }
  finally { busy = false; }
}
/** "Check my email now", or the first time's sheet. */
export async function npsMail(h: Holding): Promise<void> {
  await load(); if (!mem?.pw || mem.trouble === "password") { setup(h, mem?.trouble === "password" ? WRONG : ""); return; }
  await go(h);
}
async function go(h: Holding): Promise<void> {
  if (busy) { toast("Already looking."); return; } busy = true; let shut = false;
  openSheet("Looking in your email", '<p class="note" style="margin-top:0" role="status">Finding Protean\'s NPS statements and reading them on this phone. Keep the app open.</p><div class="btns"><button class="btn" type="button" id="npX">Hide</button></div>', (s) => { s.querySelector<HTMLElement>("#npX")!.onclick = () => { shut = true; closeModal(); }; });
  try { const n = await check(h, false); if (n) newsSheet(); else { if (!shut) closeModal(); E().refresh(); const u = stmtUpTo(h); toast(u ? `No newer statement yet. Yours goes up to ${long(u)}.` : "No NPS statement found in this Google account's email."); } }
  catch (e) { const w = e instanceof Stop ? e.why : "app"; await keep(["offline", "cancelled"].includes(w) ? {} : { trouble: w }); E().refresh(); problem(h, w); }
  finally { busy = false; }
}

/* ---------- the sheets ---------- */
const MONTHS = "January February March April May June July August September October November December".split(" ");
export const long = (d: string): string => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const monthOf = (d: string): string => MONTHS[+d.slice(5, 7) - 1]!, dm = (d: string): string => `${+d.slice(8, 10)} ${monthOf(d)}`;
const LBL: Record<string, string> = { E: "Equity (E)", C: "Corporate bonds (C)", G: "Government bonds (G)", A: "Alternative (A)" };
const TICK = '<span class="sp1 ok" role="img" aria-label="Matches"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';
const note = (t: string, s: string): string => `<div class="card epn"><b>${t}</b><p class="cnote">${s}</p></div>`;
const row = (t: string, s: string, r = ""): string => `<div class="row"><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${r}</div>`;
const pwBox = '<div class="f"><label for="npP">Password that opens the statement</label><input id="npP" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></div><p class="note" style="margin-top:6px">Usually the first 4 letters of your first name in small letters, then your birth day and month, like ravi0512. Kept only on this phone.</p>';
const WRONG = "That password didn't open the statement. Your figures haven't changed.";
const on = (s: HTMLElement, id: string, f: () => void): void => { const b = s.querySelector<HTMLElement>("#" + id); if (b) b.onclick = f; };

function setup(h: Holding, why = ""): void {
  const again = !!mem?.pw;
  openSheet(again ? "Statement password" : "Update NPS from your email", `${why ? `<div class="banner" role="alert">${esc(why)}</div>` : ""}${again ? "" : `<p class="note" style="margin-top:0">Protean emails you a statement every month. The app finds it, reads it on this phone and updates your units.</p>${note("Google will ask to read all your email", "Google has no smaller permission. The app only looks for Protean's NPS statements, and nothing from your email goes to our server.")}${note("Google may say it hasn't verified this app", "That is expected: this feature is only for you, so it wasn't sent to Google for checking. Tap Advanced, then continue.")}`}
    ${pwBox}<div class="btns"><button class="btn" type="button" id="npX">Cancel</button><button class="btn pri" type="button" id="npGo">${again ? "Save and check" : "Continue to Google"}</button></div>`, (s) => {
    const i = s.querySelector<HTMLInputElement>("#npP")!, yes = (): void => { const pw = i.value.trim(); if (!pw) { toast("Type the statement's password."); return; } void keep({ pw, trouble: "" }).then(() => go(h)); };
    on(s, "npX", () => closeModal()); on(s, "npGo", yes); i.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); yes(); } };
  });
}
/** Why, and what to do: [title, words, the button]. */
export const WHY: Record<string, [string, string, string]> = {
  google: ["Google access ended", "Allow it again to go on.", "Continue to Google"], cancelled: ["Google access wasn't given", "Nothing was read.", "Try again"], access: ["Google didn't give access", "Try again. If it says so each time, open the app's newest version from Google Play.", "Try again"],
  off: ["Gmail isn't switched on for this app yet", "Switch on the Gmail API in the app's Google Cloud project, wait a few minutes, then try again.", "Try again"], offline: ["Gmail couldn't be reached", "Check the internet, then try again.", "Try again"], gmail: ["Gmail refused", "Try again later.", "Try again"],
  file: ["The statement didn't open", "The file may be damaged. Try again, or update it by hand.", "Try again"], layout: ["The statement opened, but couldn't be read", "Its layout is new to the app, so nothing was changed. The report has only the layout: every figure is a 9 and every name is x.", "Copy the report"],
  other: ["This statement is for another PRAN", "Nothing was changed.", "Close"], app: ["This couldn't be finished", "Try again.", "Try again"],
};
function copy(t: string): void { void navigator.clipboard.writeText(t).then(() => toast("Report copied"), () => toast("Couldn't copy it.")); }
export function problem(h: Holding, w: string): void {
  if (w === "password") { setup(h, WRONG); return; }
  const [t, s, b] = WHY[w] ?? WHY.app!;
  openSheet(t, `<p class="note" style="margin-top:0">${esc(s)} Your old figures stay until a statement is read.</p>${w === "layout" ? `<div class="f"><label for="npR">Report</label><textarea id="npR" rows="6" readonly>${esc(mem?.report ?? "")}</textarea></div>` : ""}<div class="btns">${b === "Close" ? "" : '<button class="btn" type="button" id="npX">Close</button>'}<button class="btn pri" type="button" id="npGo">${b}</button></div>${w === "layout" || w === "file" ? '<div class="eplinks"><button class="lnk" type="button" id="npAg">Check again</button></div>' : ""}`, (x) => {
    on(x, "npX", () => closeModal()); on(x, "npAg", () => { void go(h); }); on(x, "npGo", () => { if (w === "layout") copy(mem?.report ?? ""); else if (b === "Close") closeModal(); else void go(h); });
  });
}
const un = (n: number): string => n.toLocaleString("en-IN", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
/** What the last statement changed; opened by itself once. */
export function newsSheet(): void {
  const n = mem?.news; if (!n) return; const rep = mem?.report ?? "", miss = n.paid.filter((p) => !p.entry), M = monthOf(n.to);
  void keep({ news: null });
  const more = [n.gaps.length ? `No statement came by email for ${n.gaps.map((g) => mLabel(g as YM)).join(", ")}, so payments then weren't checked.` : "", n.paidRead ? "" : "The payments in the statement couldn't be read, so they weren't checked."].filter(Boolean);
  const units = n.units.map((u) => { const x = u.now - u.was; return row(esc(LBL[u.k] ?? u.k), `${un(u.was)} to ${un(u.now)} units`, `<div class="amt">${x < 0 ? "−" : "+"}${un(Math.abs(x))}</div>`); }).join("");
  openSheet(miss.length ? `${miss.length} contribution${miss.length === 1 ? " isn't" : "s aren't"} in your entries` : `Updated from ${M}'s statement`, `<p class="note" style="margin-top:0">${miss.length ? `Your units are updated from ${M}'s statement. It has ${miss.length === 1 ? "a payment" : "payments"} you haven't entered.` : `Emailed by Protean on ${dm(n.sent)}.`}</p>
    <div class="list">${miss.map((p) => row(rs0(p.amt), `${dm(p.d)}. In the statement, not in the app`)).join("")}${units}${n.paid.filter((p) => p.entry).map((p) => row("Contribution", `${rs0(p.amt)} on ${dm(p.d)}, matches your entry`, TICK)).join("")}</div>
    ${more.length ? `<p class="note">${esc(more.join(" "))}</p>` : ""}<div class="btns">${miss.length ? `<button class="btn" type="button" id="npX">Leave it</button><button class="btn pri" type="button" id="npAdd">Add the ${miss.length === 1 ? "entry" : "entries"}</button>` : '<button class="btn" type="button" id="npUn">Undo</button><button class="btn pri" type="button" id="npX">Done</button>'}</div>
    <div class="eplinks">${miss.length ? '<button class="lnk" type="button" id="npUn">Undo the update</button>' : ""}${rep ? '<button class="lnk" type="button" id="npRep">Copy a report of the statement\'s layout</button>' : ""}</div>`, (s) => {
    on(s, "npX", () => closeModal()); on(s, "npRep", () => copy(rep));
    on(s, "npAdd", () => { closeModal(); addNext(n.hid, miss); });
    on(s, "npUn", () => { const h = E().data().byId<Holding & Rec>("holdings", n.hid); if (!h) return; closeModal(); E().write([{ c: "holdings", r: { ...putBack(h, n), updatedAt: Date.now() } as Rec }]); void keep({ undone: n.to }).then(() => E().refresh()); toast("Back to the figures before."); });
  });
}
let form: (h: Holding, preset: { amt: number; d: string }, then: () => void) => void = () => { /* set by invforms */ };
export const setContribForm = (f: typeof form): void => { form = f; };
function addNext(hid: string, L: NpsNews["paid"]): void { const h = E().data().byId<Holding>("holdings", hid), p = L[0]; if (h && p) form(h, { amt: p.amt, d: p.d }, () => addNext(hid, L.slice(1))); }

/** NPS settings (mockup 35). */
export async function npsSettings(h: Holding, rates: () => void, hand: () => void): Promise<void> {
  const K = canMail() ? await load() : null, saved = canSite() ? await siteSaved() : null, al = Object.entries(h.nps?.alloc ?? {}).map(([k, p]) => `${p}% ${k}`).join(", ");
  openSheet("NPS settings", `${K?.pw ? `<div class="epsw" style="margin-top:0"><label class="opt"><input type="checkbox" id="npOn" ${K.on ? "checked" : ""}><div><b>Look for new statements</b><span>When you open the app, once a day</span></div></label></div>
    <div class="list">${row("Statement password", "Saved on this phone", '<button class="btn sm" type="button" id="npC">Change</button>')}${row("Stop reading my email", "Deletes the password from this phone", '<button class="btn sm" type="button" id="npS">Stop</button>')}</div>` : ""}
    ${saved ? `<div class="list" style="margin-bottom:12px">${row("Protean sign-in", saved.saved ? `Saved on this phone. PRAN ending ${esc(saved.ends)}` : "Not saved on this phone", saved.saved ? '<button class="btn sm" type="button" id="npD">Delete</button>' : "")}${h.nps?.years ? row("Get every year again", "Reads all your statements from Protean once more", '<button class="btn sm" type="button" id="npAll">Get</button>') : ""}</div>` : ""}
    <div class="list"><div class="row tap" id="npA" role="button" tabindex="0"><div class="main"><div class="t">Split, retirement age</div><div class="s">${esc([al, h.nps?.retireAge || 60].filter(Boolean).join(". "))}</div></div><span class="chev" style="transform:rotate(-90deg)" aria-hidden="true"></span></div><div class="row tap" id="npH" role="button" tabindex="0"><div class="main"><div class="t">Update units by hand</div><div class="s">From a statement you have</div></div><span class="chev" style="transform:rotate(-90deg)" aria-hidden="true"></span></div></div>
    <div class="btns"><button class="btn pri" type="button" id="npOk">Done</button></div>`, (s) => {
    on(s, "npOk", () => closeModal()); on(s, "npC", () => setup(h)); on(s, "npA", () => { closeModal(); rates(); }); on(s, "npH", () => { closeModal(); hand(); }); on(s, "npAll", () => { closeModal(); void npsGet(h.id, true); });
    on(s, "npD", () => { const b = s.querySelector<HTMLElement>("#npD")!; if (!b.dataset.arm) { b.dataset.arm = "1"; b.textContent = "Tap again"; return; } void siteForget().then(() => { closeModal(); toast("The saved sign-in is deleted."); }); });
    const c = s.querySelector<HTMLInputElement>("#npOn"); if (c) c.onchange = () => { void keep({ on: c.checked }); };
    on(s, "npS", () => { const b = s.querySelector<HTMLElement>("#npS")!; if (!b.dataset.arm) { b.dataset.arm = "1"; b.textContent = "Tap again"; return; }
      const old = tok; tok = ""; void keep(null).then(() => { if (old) void port.stale(old); E().refresh();
        openSheet("Stopped", `<p class="note" style="margin-top:0">The password is deleted and the app doesn't look in your email any more. Your NPS figures stay.</p>${note("Google still lists the permission", "Google can only remove all of the app's access together, including the files the app keeps in your Drive. If you remove it there, the app asks for Drive once more when it needs it.")}<div class="btns"><a class="btn" href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer">Open Google's page</a><button class="btn pri" type="button" id="npOk">Done</button></div>`, (x) => on(x, "npOk", () => closeModal())); }); });
  });
}
