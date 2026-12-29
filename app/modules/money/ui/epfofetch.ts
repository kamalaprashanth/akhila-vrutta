/**
 * "Get from EPFO" (approved mockups 15 to 22, 36 and 37, 28 Dec 2026; the Android app, only the owner from 29 Dec 2026): EPFO's own passbook site, worked behind
 * the app's screens. The sign-in is kept only on the phone, under a fingerprint; the person reads and types the captcha; the OTP is
 * taken from above the keyboard, typed, or read once from Android's own box. Only the years that can have something new are fetched. The native side is AkhilaNativePlugin's
 * epfo* and epfo_drive.js; `Port` is all this file needs of it, so the tests can give a made-up EPFO.
 */
import { isOwner } from "../../../core/ai.ts";
import { esc } from "../../../core/dom.ts";
import { expectAway, isNative, nativeCall } from "../../../core/native.ts";
import type { MoneyData, Rec } from "../calc/data.ts";
import { mLabel } from "../calc/dates.ts";
import { epfCalc, type Holding } from "../calc/invest.ts";
import { rs0 } from "../views/accounts.ts";
import { E } from "./env.ts";
import { epfParse, epfPdfToHolding, epfSave, type Book } from "./epfpdf.ts";
import { $, closeModal, openSheet, sheetOpen, toast } from "./kit.ts";
import { pdfLines } from "./pdf.ts";

export const canFetch = (): boolean => isNative() && isOwner();
const call = <T,>(m: string, o: object = {}): Promise<T> => nativeCall<T>("AkhilaNative", m, o);
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const fyLbl = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;

/* ---------- what to fetch ---------- */
type Books = NonNullable<NonNullable<Holding["epf"]>["books"]>;
/** The years worth fetching for one member ID, out of those EPFO lists: ones not here yet, this year for the member ID in use, and last
 *  year until its interest is in. `all`: every one of them. */
export function yearsFor(books: Books | undefined, acc: string, listed: number[], fyNow: number, all: boolean): number[] {
  const mine = books?.[acc]?.fys ?? {}, lastIn = (a: string): string => Object.values(books?.[a]?.fys ?? {}).flatMap((y) => y.rows).reduce((m, r) => (r.k === "cont" && String(r.d ?? "") > m ? String(r.d) : m), "");
  const inUse = lastIn(acc) >= Object.keys(books ?? {}).map(lastIn).reduce((m, x) => (x > m ? x : m), "");   // not an old member ID, moved to a newer one
  return [...new Set(listed)].sort((a, b) => b - a).filter((y) => all || !mine[y] || (inUse && (y >= fyNow || (y === fyNow - 1 && !mine[y]!.int?.some((x) => x > 0)))));
}
export const fyOf = (day: string): number => (+day.slice(5, 7) >= 4 ? +day.slice(0, 4) : +day.slice(0, 4) - 1);
/** "2026-2027" → 2026. */
export const yearIn = (t: string): number | null => { const m = t.match(/\b(20\d\d)\b/); return m ? +m[1]! : null; };
/** What EPFO's answer to a sign-in means. Only a clear "wrong password" is taken as one. */
export function reads(says: string): "captcha" | "password" | "locked" | "other" {
  if (/captcha/i.test(says)) return "captcha";
  if (/lock(ed)?\b|block(ed)?\b|too many|exceed/i.test(says)) return "locked";
  return /password|credential|user ?name|user ?id|\buan\b/i.test(says) && /invalid|incorrect|wrong|not match|mismatch|does ?n.t|fail/i.test(says) ? "password" : "other";
}

/* ---------- the page behind ---------- */
export interface Shown { at: string; ready: boolean; form: boolean; cap: string; otp: number; busy: number; n: Record<string, number>; last: { what: string; status: number; says: string } | null; mids: string[][]; fys: string[][]; mid: string; fy: string; pdf: string; file: boolean; trouble: string; alert: string; files: number }
class Stop extends Error { readonly why: string; readonly says: string; constructor(why: string, says = "") { super(why); this.why = why; this.says = says; } }
const doIt = async (what: string, arg = ""): Promise<string> => (await call<{ r?: string }>("epfoDo", { what, arg })).r ?? "";
let run = 0;   // a newer run, or closing the sheet, ends the older one
async function look(id: number): Promise<Shown | null> {
  if (id !== run) throw new Stop("closed");
  const o = await call<{ r?: string; trouble?: string; alert?: string; files?: number }>("epfoDo", { what: "state" });
  if (o.trouble && o.trouble !== "file") throw new Stop(o.trouble);
  if (o.trouble === "file") throw new Stop("file");
  try { return o.r ? { ...(JSON.parse(o.r) as Shown), trouble: "", alert: o.alert ?? "", files: o.files ?? 0 } : null; } catch { return null; }
}
/** Looks until `f` gives something (EPFO can be slow: a minute and a half). */
async function until<T>(id: number, f: (s: Shown) => T | null | undefined | false, ms = 90000): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end; await wait(350)) { const s = await look(id), v = s && f(s); if (v) return v; }
  throw new Stop("slow");
}
const quiet = async (id: number, ms = 1200): Promise<Shown> => { let since = 0; return until(id, (s) => { if (!s.ready || s.busy) { since = 0; return null; } since ||= Date.now(); return Date.now() - since >= ms ? s : null; }); };

/* ---------- the sheets ---------- */
const STEPS = ["Opening EPFO's site", "Captcha", "Signing in", "Reading your passbook", "Signing out"];
const TICK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const field = (id: string, l: string, attrs: string): string => `<div class="f"><label for="${id}">${l}</label><input id="${id}" ${attrs}></div>`;
const note = (t: string, s: string): string => `<div class="card epn"><b>${t}</b><p class="cnote">${s}</p></div>`;
let hold = "", live = false;
/** One sheet for the whole run: drawn again at each step, and closing it stops the run. */
function sheet(title: string, body: string, mount: (s: HTMLElement) => void): void { const on = sheetOpen(); live = false; openSheet(title, body, mount); live = true; if (on) document.querySelector("#mvLayer #scrim")?.classList.add("epstill"); }
function stepsHtml(at: number, more = ""): string {
  return `<ol class="eps">${STEPS.map((t, i) => `<li class="${i < at ? "ok" : i === at ? "now" : ""}"${i === at ? ' aria-current="step"' : ""}><span class="sp1">${i < at ? TICK : ""}</span><span>${t}${i === at && more ? `<small>${esc(more)}</small>` : ""}</span></li>`).join("")}</ol>`;
}
const waiting = (at: number, more = ""): void => sheet("Getting your passbook", `<p class="note" style="margin-top:0">Keep the app open. EPFO's site can be slow.</p>${stepsHtml(at, more)}<div class="btns"><button class="btn" type="button" id="epX">Cancel</button></div>`, (s) => { s.querySelector<HTMLElement>("#epX")!.onclick = () => closeModal(); });

/** The start: the saved sign-in (a fingerprint), or the first time's sheet. */
export async function epfoGet(hid: string, all = false): Promise<void> {
  hold = hid;
  let saved = { saved: false, ends: "" };
  try { saved = await call<typeof saved>("epfoSaved"); } catch { toast("This needs the newest app from Google Play."); return; }
  if (!saved.saved) { setup(all); return; }
  await begin({}, all);
}
/** The passbook PDFs he has: works with or without the EPF page behind it. */
function pickPdfs(): void {
  const i = document.createElement("input"); Object.assign(i, { type: "file", accept: "application/pdf,.pdf", multiple: true, hidden: true }); document.body.append(i);
  i.onchange = () => { void epfPdfToHolding(hold, [...(i.files ?? [])]); i.remove(); }; i.addEventListener("cancel", () => i.remove()); i.click();
}
function setup(all: boolean, why = ""): void {
  sheet("Your EPFO sign-in", `${why ? `<div class="banner">${esc(why)}</div>` : ""}<p class="note" style="margin-top:0">Type it once. After this the app fills it in for you.</p>
    ${field("epU", "UAN", 'type="text" inputmode="numeric" maxlength="12" autocomplete="off"')}${field("epP", "EPFO password", 'type="password" autocomplete="off"')}
    ${note("Kept only on this phone, locked by your fingerprint", "It is never sent to our server, never in the backup or on your other devices, and never shown on screen. You can delete it any time in EPF settings.")}
    ${note("This app is not part of EPFO or the government", "It opens EPFO's own site, passbook.epfindia.gov.in, and reads your passbook for you.")}
    <div class="btns"><button class="btn" type="button" id="epX">Cancel</button><button class="btn pri" type="button" id="epGo">Save and continue</button></div><div class="eplinks"><button class="lnk" type="button" id="epNo">Don't save, I'll type it each time</button><button class="lnk" type="button" id="epPd">Load the PDFs myself</button></div>`, (s) => {
    s.querySelector<HTMLElement>("#epPd")!.onclick = () => { closeModal(); pickPdfs(); };
    const go = (save: boolean): void => {
      const uan = s.querySelector<HTMLInputElement>("#epU")!.value.replace(/\D/g, ""), password = s.querySelector<HTMLInputElement>("#epP")!.value;
      if (uan.length !== 12) { toast("The UAN has 12 digits."); return; }
      if (!password) { toast("Type your EPFO password."); return; }
      void begin({ uan, password, save }, all);
    };
    s.querySelector<HTMLElement>("#epX")!.onclick = () => closeModal();
    s.querySelector<HTMLElement>("#epGo")!.onclick = () => go(true);
    s.querySelector<HTMLElement>("#epNo")!.onclick = () => go(false);
  });
}

async function begin(sign: object, all: boolean): Promise<void> {
  const id = ++run, back = expectAway(), got: Book[] = [];
  const shut = new MutationObserver(() => { if (live && id === run && !$("#mvLayer .sheet")) { run++; live = false; void call("epfoStop").catch(() => {}); if (got.length) finish(got, true); else toast("Stopped. Nothing was changed."); } });
  try {
    try { await call("epfoStart", sign); }
    catch (e) {
      const c = (e as { code?: string }).code;
      if (c === "cancelled") return;
      if (c === "changed" || c === "missing") { setup(all, c === "changed" ? "A fingerprint was added to this phone, so the saved sign-in was deleted. Type it once more." : ""); return; }
      toast(String((e as Error).message || "It couldn't start. Try again.")); return;
    }
    waiting(0); shut.observe($("#mvLayer #modal")!, { childList: true });
    await signIn(id);
    await books(id, got, all);
    waiting(4); await doIt("out"); await wait(1500);
    if (id !== run) return;
    run++; shut.disconnect(); await call("epfoStop").catch(() => {});
    finish(got, false);
  } catch (e) {
    if (id !== run) return;
    shut.disconnect(); const s = e instanceof Stop ? e : new Stop("app", String((e as { code?: string }).code ?? ""));
    if (s.why !== "password") { run++; await call("epfoStop").catch(() => {}); }
    if (got.length) save(got);
    failed(s, all, got.length);
  } finally { shut.disconnect(); back(); }
}

/** Sign-in: he types the captcha. A wrong captcha brings a new one; a wrong password stops at once, so EPFO doesn't lock the account. */
async function signIn(id: number): Promise<void> {
  let why = "", tries = 0;
  for (;;) {
    await until(id, (s) => s.ready && s.form && s.cap);
    const typed = await askCaptcha(id, why);
    if (typed === null) { why = ""; waiting(0); await doIt("again"); await wait(900); continue; }
    if (++tries > 6) throw new Stop("other", why);
    waiting(2); const n0 = (await until(id, (s) => s)).n;
    listen();
    if (await doIt("login", typed) !== "ok") throw new Stop("changed");
    let heard = 0, alert = "";
    const end = await until(id, (s) => {
      alert ||= s.alert;
      if (s.otp) return { otp: true, says: "" };
      if (s.at && s.at !== "login" && s.ready && !s.form) return { otp: false, says: "" };
      const L = s.last; if (alert || (L && (s.n[L.what] ?? 0) > (n0[L.what] ?? 0) && !s.busy)) { heard ||= Date.now(); if (Date.now() - heard > 2500) return { otp: false, says: alert || L?.says || "It didn't sign in." }; }
      return null;
    });
    if (end.otp) { await otp(id); return; }
    if (!end.says) return;
    const r = reads(end.says); if (r === "password" || r === "locked") throw new Stop(r, end.says);
    why = r === "captcha" ? "That didn't match the picture. Here is a new one." : `EPFO said: ${end.says}`;
    waiting(0); await doIt("again"); await wait(900);
  }
}
function askCaptcha(id: number, why: string): Promise<string | null> {
  return new Promise((done, bad) => { void doIt("captcha").then((img) => {
    if (id !== run) { bad(new Stop("closed")); return; }
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(img)) { bad(new Stop("changed")); return; }
    sheet("Getting your passbook", `${stepsHtml(1)}${why ? `<div class="banner" role="alert">${esc(why)}</div>` : ""}<img class="epcap" src="${img}" alt="EPFO's captcha picture"><div class="f"><label for="epC">Type the letters in the picture</label><input id="epC" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go"></div>
      <div class="btns"><button class="btn" type="button" id="epN">New picture</button><button class="btn pri" type="button" id="epGo">Continue</button></div>`, (s) => {
      const c = s.querySelector<HTMLInputElement>("#epC")!, go = (): void => { const v = c.value.trim(); if (!v) { toast("Type the letters in the picture."); return; } done(v); };
      s.querySelector<HTMLElement>("#epGo")!.onclick = go; c.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } };
      s.querySelector<HTMLElement>("#epN")!.onclick = () => done(null);
    });
    const t = setInterval(() => { if (id !== run) { clearInterval(t); bad(new Stop("closed")); } else void doIt("state").catch(() => { clearInterval(t); bad(new Stop("slow")); }); }, 20000);   // keeps EPFO's page alive while he reads
    const over = done; done = (v) => { clearInterval(t); over(v); };
  }, bad); });
}
/** The OTP's message, listened for from before EPFO sends it: Android offers only what came while listening. Nothing is asked until he taps. */
let sms: Promise<string> = Promise.resolve("");
function listen(): void { sms = call<{ code: string }>("epfoOtp", { hold: true }).then((r) => r.code ?? "", () => ""); }
async function otp(id: number): Promise<void> {
  for (let why = "", n = 0; n < 3; n++) {
    const code = await new Promise<string>((done, bad) => {
      sheet("Type the OTP", `<p class="note" style="margin-top:0">EPFO sent it by SMS. Tap it above your keyboard when it appears.</p>${why ? `<div class="banner" role="alert">${esc(why)}</div>` : ""}<div class="f"><label for="epO">OTP</label><input id="epO" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6 digits"></div><p class="note" style="margin-top:6px">It goes on by itself after the sixth digit.</p>
        <div class="btns"><button class="btn" type="button" id="epX">Cancel</button><button class="btn pri" type="button" id="epGo">Continue</button></div><div class="eplinks"><button class="lnk" type="button" id="epSms">It isn't showing. Read the SMS once</button></div>`, (s) => {
        const o = s.querySelector<HTMLInputElement>("#epO")!, go = (): void => { const v = o.value.replace(/\D/g, ""); if (v.length !== 6) { toast("The OTP has 6 digits."); return; } done(v); };
        s.querySelector<HTMLElement>("#epGo")!.onclick = go; s.querySelector<HTMLElement>("#epX")!.onclick = () => closeModal();
        o.oninput = () => { if (o.value.replace(/\D/g, "").length === 6) go(); };
        const b = s.querySelector<HTMLElement>("#epSms"); if (b) b.onclick = () => {
          void sms.then((c) => { if (o.isConnected && !o.value && c) { o.value = c; go(); } else if (o.isConnected && !c) toast("Type the OTP from the SMS."); });
          void call<{ r: string }>("epfoOtpShow").then((x) => { if (x.r === "waiting") toast("No SMS yet. Android will ask as soon as it comes."); }, () => { /* he types it */ });
        };
      });
      const t = setInterval(() => { if (id !== run) { clearInterval(t); bad(new Stop("closed")); } else void doIt("state").catch(() => { clearInterval(t); bad(new Stop("slow")); }); }, 5000), over = done; done = (v) => { clearInterval(t); over(v); };
    });
    waiting(2, "Checking the OTP"); const n0 = (await until(id, (s) => s)).n;
    if (await doIt("otp", code) !== "ok") throw new Stop("changed");
    let heard = 0, alert = "";
    const says = await until(id, (s) => { alert ||= s.alert; if (s.at && s.at !== "login" && s.ready) return "in"; const L = s.last; if (alert || (L && (s.n[L.what] ?? 0) > (n0[L.what] ?? 0) && !s.busy)) { heard ||= Date.now(); if (Date.now() - heard > 4000) return alert || L?.says || "That OTP didn't work."; } return null; });
    if (says === "in") return;
    why = `EPFO said: ${says}`;
  }
  throw new Stop("other", "The OTP wasn't accepted.");
}

/** Every year worth having, one by one. */
async function books(id: number, got: Book[], all: boolean): Promise<void> {
  // EPFO's first page after signing in loads itself again about three seconds later (his report, 28 Dec 2026): that comes first
  waiting(3); await quiet(id, 3500); await doIt("passbook");
  const there = (s: Shown): unknown => s.ready && s.mids.length && s.fys.length;
  try { await until(id, there, 25000); } catch (e) { if (!(e instanceof Stop) || e.why !== "slow") throw e; await doIt("passbook"); await until(id, there, 45000); }
  const d = E().data(), h = d.byId<Holding>("holdings", hold), have = h?.epf?.books, fyNow = fyOf(d.today);
  const mids = (await quiet(id)).mids.map(([v, t]) => ({ v: v!, acc: (t!.match(/[A-Z]{5}\d{10,17}/) ?? v!.match(/[A-Z]{5}\d{10,17}/) ?? [""])[0]! })).filter((m) => m.acc);
  if (!mids.length) throw new Stop("changed");
  for (const m of mids) {
    if (mids.length > 1) { if ((await quiet(id, 600)).mid !== m.v) { await doIt("mid", m.v); await wait(600); } }
    const list = (await quiet(id)).fys.map(([v, t]) => ({ v: v!, y: yearIn(t!) ?? yearIn(v!) })).filter((x): x is { v: string; y: number } => x.y != null);
    for (const y of yearsFor(have, m.acc, list.map((x) => x.y), fyNow, all)) {
      waiting(3, `${fyLbl(y)}${mids.length > 1 ? `, member ID ending ${m.acc.slice(-4)}` : ""}`);
      const B = await one(id, list.find((x) => x.y === y)!.v);
      if (B.acc !== m.acc || B.fy !== y) throw new Stop("wrongbook");
      got.push(B);
    }
  }
}
async function one(id: number, v: string): Promise<Book> {
  const s0 = await quiet(id, 600); await doIt("fy", v);
  // its entries are asked for; a year already on the page may not be asked for again
  const t0 = Date.now(), sum = (s: Shown): number => Object.values(s.n).reduce((a, b) => a + b, 0);
  await until(id, (s) => (sum(s) > sum(s0) || Date.now() - t0 > 6000) && !s.busy && s.fy === v && s.pdf);
  const s1 = await quiet(id, 600), a = "generate-passbook-pdf"; if (await doIt("make") !== "ok") throw new Stop("changed");
  await until(id, (s) => (s.n[a] ?? 0) > (s1.n[a] ?? 0) && !s.busy && s.file);
  await wait(300); if (await doIt("get") !== "ok") throw new Stop("changed");
  await until(id, (s) => s.files > 0);
  const f = await call<{ pdf?: string }>("epfoFile"); if (!f.pdf) throw new Stop("file");
  const B = await readBook(f.pdf); if (!B) throw new Stop("unread");
  return B;
}
export async function readBook(b64: string): Promise<Book | null> {
  try { const B = epfParse(await pdfLines(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]))); return B.acc && B.fy != null && B.ob ? B : null; } catch { return null; }
}

/* ---------- the end ---------- */
const months = (d: MoneyData): Set<string> => { const h = d.byId<Holding>("holdings", hold), e = h ? epfCalc(d, h, { noProj: true }) : null; return new Set((e?.rows ?? []).filter((r) => r.k === "cont" && !r.manual).map((r) => `${r.acc}|${r.wm}`)); };
function save(got: Book[]): number { const was = months(E().data()); epfSave(hold, got, E().data().today); return [...months(E().data())].filter((x) => !was.has(x)).length; }
function finish(got: Book[], part: boolean): void {
  if (!got.length) { closeModal(); E().refresh(); epfSave(hold, [], E().data().today); toast("Your passbooks are up to date. Nothing new to fetch."); return; }
  const n = save(got), d = E().data(), h = d.byId<Holding>("holdings", hold); if (!h) return;
  const e = epfCalc(d, h, { noProj: true })!, off = e.issues.filter((x) => /add up/.test(x)), li = e.ints.filter((x) => x.fy === e.fyNow - 1).reduce((a, x) => a + x.emp + x.er, 0);
  live = false;
  openSheet(n ? `${n} new month${n === 1 ? "" : "s"} added` : "Your EPF is up to date", `<p class="note" style="margin-top:0">${part ? "You stopped before the end. What had come was kept. " : ""}${n ? "Expected months they cover were replaced. Nothing was added twice." : "EPFO has no new month yet. Nothing was added twice."}</p>
    <div class="list"><div class="row"><div class="main"><div class="t">Balance</div><div class="s">${e.expected.length ? `With ${e.expected.length} expected month${e.expected.length === 1 ? "" : "s"}` : `Up to ${e.lastWm ? mLabel(e.lastWm) : ""}`}</div></div><div class="amt">${rs0(e.value)}</div></div>
    <div class="row"><div class="main"><div class="t">${off.length ? "Doesn't add up to EPFO's total" : "Adds up to EPFO's total"}</div><div class="s">${off.length ? esc(off.join(". ")) : got.map((B) => fyLbl(B.fy!)).filter((x, i, a) => a.indexOf(x) === i).join(", ")}</div></div>${off.length ? "" : `<span class="sp1 ok">${TICK}</span>`}</div>
    <div class="row"><div class="main"><div class="t">Last year's interest</div><div class="s">${fyLbl(e.fyNow - 1)}${li ? "" : ", not added by EPFO yet"}</div></div><div class="amt">${li ? rs0(li) : "—"}</div></div></div>
    <div class="btns"><button class="btn" type="button" id="epSee">See entries</button><button class="btn pri" type="button" id="epOk">Done</button></div>`, (s) => {
    s.querySelector<HTMLElement>("#epOk")!.onclick = () => closeModal();
    s.querySelector<HTMLElement>("#epSee")!.onclick = () => { closeModal(); const S = E().state() as unknown as { view?: string; epfId?: string; epfTab?: string; epfFy?: number } | null; if (S) { S.epfId = hold; S.epfTab = "passbook"; S.epfFy = undefined; } if (S?.view === "epf") E().refresh(); else E().planner("go", "epf"); };
  });
}
const WHY: Record<string, [string, string]> = {
  offline: ["EPFO's site didn't open", "Check the internet, then try again."], down: ["EPFO's site isn't working now", "It's often busy. Try again later."], certificate: ["EPFO's site couldn't be trusted", "Its security certificate has a problem, so the app didn't sign in. Try again later."],
  slow: ["EPFO's site took too long", "Try again later."], locked: ["EPFO has locked this sign-in", "Wait for the time EPFO says, or reset the password on EPFO's site."], stopped: ["EPFO's page stopped", "Try again."], file: ["The passbook's file didn't come", "Try again in a few minutes."],
};
function failed(s: Stop, all: boolean, had: number): void {
  live = false;
  const kept = had ? `${had} passbook${had === 1 ? " was" : "s were"} added before this.` : "Nothing was changed in your entries.", said = s.says ? ` EPFO said: ${s.says}` : "";
  if (s.why === "password") {
    void call("epfoForget").catch(() => {});
    openSheet("EPFO didn't accept the sign-in", `<p class="note" style="margin-top:0">${esc(kept + said)}</p>${field("epP", "EPFO password", 'type="password" autocomplete="off"')}${note("The app won't keep trying", "It stops after one wrong password, so your EPFO account doesn't get locked. The saved sign-in was deleted.")}
      <div class="btns"><button class="btn" type="button" id="epX">Cancel</button><button class="btn pri" type="button" id="epGo">Save and try again</button></div><div class="eplinks"><button class="lnk" type="button" id="epU2">The UAN is wrong too</button></div>`, (x) => {
      const done = (): void => { run++; void call("epfoStop").catch(() => {}); };
      x.querySelector<HTMLElement>("#epGo")!.onclick = () => { const password = x.querySelector<HTMLInputElement>("#epP")!.value; if (!password) { toast("Type your EPFO password."); return; } void begin({ password, save: true }, all); };
      x.querySelector<HTMLElement>("#epX")!.onclick = () => { done(); closeModal(); };
      x.querySelector<HTMLElement>("#epU2")!.onclick = () => { done(); setup(all); };
    });
    return;
  }
  const [t, w] = WHY[s.why] ?? ["This couldn't be finished", "EPFO may have changed its site."];
  openSheet(t, `<p class="note" style="margin-top:0">${esc(`${w} ${kept}${said}`)}</p><div class="btns"><button class="btn" type="button" id="epX">Close</button><button class="btn pri" type="button" id="epGo">Try again</button></div>
    <div class="eplinks"><button class="lnk" type="button" id="epBy">Do it myself on EPFO's page</button><button class="lnk" type="button" id="epPd">Load the PDFs myself</button></div>`, (x) => {
    x.querySelector<HTMLElement>("#epX")!.onclick = () => closeModal();
    x.querySelector<HTMLElement>("#epGo")!.onclick = () => { closeModal(); void epfoGet(hold, all); };
    x.querySelector<HTMLElement>("#epBy")!.onclick = () => { closeModal(); void byHand(); };
    x.querySelector<HTMLElement>("#epPd")!.onclick = () => { closeModal(); pickPdfs(); };
  });
}
/** EPFO's page in a window of its own: he signs in and downloads, the app takes the passbooks. */
async function byHand(): Promise<void> {
  try {
    const r = await call<{ files?: string[] }>("epfoPage"), got: Book[] = []; let bad = 0;
    for (const f of r.files ?? []) { const B = await readBook(f); if (B) got.push(B); else bad++; }
    if (bad) toast(`${bad} file${bad === 1 ? "" : "s"} couldn't be read`);
    if (got.length) finish(got, false); else if (!bad) toast("No passbook was downloaded.");
  } catch { toast("EPFO's page couldn't open. Try again."); }
}

/* ---------- EPF settings (mockup 22) ---------- */
export async function epfSettings(h: Holding & Rec, rates: () => void): Promise<void> {
  hold = h.id;
  const s0 = await call<{ saved: boolean; ends: string }>("epfoSaved").catch(() => ({ saved: false, ends: "" })), X = h.epf as Record<string, unknown>;
  const sw = (id: string, t: string, sub: string, on: boolean): string => `<label class="opt"><input type="checkbox" id="${id}" ${on ? "checked" : ""}><div><b>${t}</b><span>${sub}</span></div></label>`;
  openSheet("EPF settings", `<div class="list"><div class="row"><div class="main"><div class="t">EPFO sign-in</div><div class="s">${s0.saved ? `UAN ends ${esc(s0.ends)}, saved on this phone` : "Not saved on this phone"}</div></div>${s0.saved ? '<button class="btn sm" type="button" id="epC">Change</button>' : ""}</div>
    ${s0.saved ? '<div class="row"><div class="main"><div class="t">Delete the saved sign-in</div><div class="s">Your EPF entries stay</div></div><button class="btn sm" type="button" id="epD">Delete</button></div>' : ""}</div><div class="epsw">
    ${sw("epR", "Remind me to fetch", "Six months after the last time", X.remind !== false)}${sw("epE", "Add expected months", "Until the passbook has them", X.expected !== false)}</div>
    <div class="eplinks"><button class="lnk" type="button" id="epA">Interest rate, retirement age</button><button class="lnk" type="button" id="epAll">Get every year EPFO lists again</button></div><div class="btns"><button class="btn pri" type="button" id="epOk">Done</button></div>`, (s) => {
    const on = (id: string, f: () => void): void => { const b = s.querySelector<HTMLElement>("#" + id); if (b) b.onclick = f; };
    on("epC", () => setup(false)); on("epOk", () => closeModal()); on("epA", () => { closeModal(); rates(); }); on("epAll", () => { closeModal(); void epfoGet(h.id, true); });
    on("epD", () => { const b = s.querySelector<HTMLElement>("#epD")!; if (!b.dataset.arm) { b.dataset.arm = "1"; b.textContent = "Tap again"; return; } void call("epfoForget").then(() => { closeModal(); toast("Deleted from this phone."); }, () => toast("Couldn't delete it. Try again.")); });
    const flip = (id: string, k: string): void => { const c = s.querySelector<HTMLInputElement>("#" + id)!; c.onchange = () => { const cur = E().data().byId<Holding & Rec>("holdings", h.id); if (cur?.epf) E().write([{ c: "holdings", r: { ...cur, epf: { ...cur.epf, [k]: c.checked }, updatedAt: Date.now() } as Rec }]); }; };
    flip("epR", "remind"); flip("epE", "expected");
  });
}
