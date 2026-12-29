/**
 * "Get from Protean" (approved mockups 49 to 54, 29 Dec 2026; the Android app, only the owner from that afternoon): Protean's own NPS site, worked behind the app's
 * screens, as EPFO's is (epfofetch.ts). The PRAN and password are kept only on the phone, under a fingerprint; the person reads and types
 * the captcha. A year's statement is read from the page itself, every year the first time and then only what can have changed. The native
 * side is AkhilaNativePlugin's epfo* with site "nps", and nps_drive.js.
 */
import { isOwner, notOwner } from "../../../core/ai.ts";
import { esc } from "../../../core/dom.ts";
import { expectAway, isNative, nativeCall } from "../../../core/native.ts";
import type { Rec } from "../calc/data.ts";
import { fyOf, type Holding } from "../calc/invest.ts";
import { MATCH_FROM, matchPaid, npsReads, putBack, readYear, stmtUpTo, takeStatements, takeYears, yearsWanted, type NpsNews, type YearPage } from "../calc/npsstmt.ts";
import { E } from "./env.ts";
import { fyLbl, yearIn } from "./epfofetch.ts";
import { $, closeModal, openSheet, sheetOpen, toast } from "./kit.ts";

export const canSite = (): boolean => isNative() && isOwner();
/** Both were everyone's for a day: a sign-in someone else saved then is deleted, as they have no button left to do it. */
export function forgetOthers(): void { if (!isNative() || !notOwner()) return; for (const o of [{}, { site: "nps" }]) void nativeCall("AkhilaNative", "epfoForget", o).catch(() => {}); }
const call = <T,>(m: string, o: object = {}): Promise<T> => nativeCall<T>("AkhilaNative", m, { ...o, site: "nps" });
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const esq = (n: number): string => n.toLocaleString("en-IN", { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const MONTHS = "January February March April May June July August September October November December".split(" ");
const long = (d: string): string => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;

/* ---------- the page behind ---------- */
interface Shown { pg: string; at: string; ready: boolean; form: boolean; cap: string; menu: boolean; change: boolean; step: boolean; says: string[]; years: string[][]; stmt: boolean; alert: string }
class Stop extends Error { readonly why: string; readonly says: string; constructor(why: string, says = "") { super(why); this.why = why; this.says = says; } }
const doIt = async (what: string, arg = ""): Promise<string> => (await call<{ r?: string }>("epfoDo", { what, arg })).r ?? "";
let run = 0, live = false, hold = "";
async function look(id: number): Promise<Shown | null> {
  if (id !== run) throw new Stop("closed");
  const o = await call<{ r?: string; trouble?: string; alert?: string }>("epfoDo", { what: "state" }); if (o.trouble) throw new Stop(o.trouble);
  try { return o.r ? { ...(JSON.parse(o.r) as Shown), alert: o.alert ?? "" } : null; } catch { return null; }
}
async function until<T>(id: number, f: (s: Shown) => T | null | undefined | false, ms = 90000, why = "slow"): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end; await wait(350)) { const s = await look(id), v = s && f(s); if (v) return v; }
  throw new Stop(why);
}

/* ---------- the sheets ---------- */
const STEPS = ["Opening Protean's site", "Signing in", "Collecting your statements", "Adding what's new"];
const TICK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const field = (id: string, l: string, attrs: string): string => `<div class="f"><label for="${id}">${l}</label><input id="${id}" ${attrs}></div>`;
const note = (t: string, s: string): string => `<div class="card epn"><b>${t}</b><p class="cnote">${s}</p></div>`;
const on = (s: HTMLElement, id: string, f: () => void): void => { const b = s.querySelector<HTMLElement>("#" + id); if (b) b.onclick = f; };
/** One sheet for the whole run: drawn again at each step, and closing it stops the run. */
function sheet(title: string, body: string, mount: (s: HTMLElement) => void): void { const was = sheetOpen(); live = false; openSheet(title, body, mount); live = true; if (was) document.querySelector("#mvLayer #scrim")?.classList.add("epstill"); }
const stepsHtml = (at: number, more = ""): string => `<ol class="eps">${STEPS.map((t, i) => `<li class="${i < at ? "ok" : i === at ? "now" : ""}"${i === at ? ' aria-current="step"' : ""}><span class="sp1">${i < at ? TICK : ""}</span><span>${t}${i === at && more ? `<small>${esc(more)}</small>` : ""}</span></li>`).join("")}</ol>`;
const waiting = (at: number, more = ""): void => sheet("Get from Protean", `<p class="note" style="margin-top:0">Keep the app open. Protean's site can be slow.</p>${stepsHtml(at, more)}<div class="btns"><button class="btn" type="button" id="epX">Cancel</button></div>`, (s) => on(s, "epX", () => closeModal()));

export const siteSaved = async (): Promise<{ saved: boolean; ends: string } | null> => { try { return await call<{ saved: boolean; ends: string }>("epfoSaved"); } catch { return null; } };
export const siteForget = (): Promise<unknown> => call("epfoForget").catch(() => {});
/** The start: the saved sign-in (a fingerprint), or the first time's sheet. */
export async function npsGet(hid: string, all = false): Promise<void> {
  hold = hid; const saved = await siteSaved(); if (!saved) { toast("This needs the newest app from Google Play."); return; }
  if (!saved.saved) setup(all); else await begin({}, all);
}
function setup(all: boolean, why = ""): void {
  sheet("Your Protean sign-in", `${why ? `<div class="banner">${esc(why)}</div>` : ""}<p class="note" style="margin-top:0">Type it once. After this the app fills it in for you.</p>
    ${field("epU", "PRAN", 'type="text" inputmode="numeric" maxlength="16" autocomplete="off"')}${field("epP", "Protean password", 'type="password" autocomplete="off"')}
    ${note("Kept only on this phone, locked by your fingerprint", "It is never sent to our server, and you can delete it any time in NPS settings.")}
    ${note("This app is not part of Protean, NPS or the government", "It opens Protean's own site, cra.nps-proteantech.in, ticks its terms box for you, and reads your statement.")}
    <div class="btns"><button class="btn" type="button" id="epX">Cancel</button><button class="btn pri" type="button" id="epGo">Save and continue</button></div><div class="eplinks"><button class="lnk" type="button" id="epNo">Don't save, I'll type it each time</button></div>`, (s) => {
    const go = (save: boolean): void => {
      const uan = s.querySelector<HTMLInputElement>("#epU")!.value.replace(/\D/g, ""), password = s.querySelector<HTMLInputElement>("#epP")!.value;
      if (uan.length !== 12) { toast("The PRAN has 12 digits."); return; } if (!password) { toast("Type your Protean password."); return; }
      void begin({ uan, password, save }, all);
    };
    on(s, "epX", () => closeModal()); on(s, "epGo", () => go(true)); on(s, "epNo", () => go(false));
  });
}
async function begin(sign: object, all: boolean): Promise<void> {
  const id = ++run, back = expectAway(), got: YearPage[] = [];
  const shut = new MutationObserver(() => { if (live && id === run && !$("#mvLayer .sheet")) { run++; live = false; void call("epfoStop").catch(() => {}); toast("Stopped. Nothing was changed."); } });
  try {
    try { await call("epfoStart", sign); }
    catch (e) {
      const c = (e as { code?: string }).code; if (c === "cancelled") return;
      if (c === "changed" || c === "missing") { setup(all, c === "changed" ? "A fingerprint was added to this phone, so the saved sign-in was deleted. Type it once more." : ""); return; }
      toast(String((e as Error).message || "It couldn't start. Try again.")); return;
    }
    waiting(0); shut.observe($("#mvLayer #modal")!, { childList: true });
    await signIn(id); await years(id, got, all);
    waiting(3); await doIt("out").catch(() => ""); await wait(1200); if (id !== run) return;
    run++; shut.disconnect(); await call("epfoStop").catch(() => {});
    finish(got);
  } catch (e) {
    if (id !== run) return;
    shut.disconnect(); const s = e instanceof Stop ? e : new Stop("app", String((e as { code?: string }).code ?? ""));
    // signed in: out again, so Protean doesn't call it a second sign-in next time
    if (!["password", "expired"].includes(s.why)) { await doIt("out").catch(() => ""); await wait(600); run++; await call("epfoStop").catch(() => {}); }
    failed(s, all);
  } finally { shut.disconnect(); back(); }
}
/** He types the captcha. A wrong captcha brings a new one; a wrong password stops at once, and one that could be either gets one more go. */
async function signIn(id: number): Promise<void> {
  let why = "", either = 0;
  for (let n = 0; n < 7; n++) {
    await until(id, (s) => s.ready && s.form, 60000); await until(id, (s) => s.form && s.cap, 20000, "nocap");
    const typed = await askCaptcha(id, why); if (typed === null) { n--; why = ""; waiting(0); await doIt("again"); await wait(900); continue; }
    waiting(1); const s0 = await until(id, (s) => s); if (await doIt("login", typed) !== "ok") throw new Stop("changed");
    let alert = "", heard = 0;
    const end = await until<{ in?: boolean; says?: string }>(id, (s) => {
      alert ||= s.alert; if (alert && s.pg === s0.pg) { heard ||= Date.now(); if (Date.now() - heard > 2500) return { says: alert }; }
      if (s.pg === s0.pg || !s.ready) return null;
      if (s.menu) return { in: true }; if (s.change) throw new Stop("expired"); if (s.step) throw new Stop("step");
      return s.form ? { says: alert || s.says.filter((x) => !s0.says.includes(x)).join(" ") } : null;
    });
    if (end.in) return;
    const r = end.says ? npsReads(end.says) : "either"; if (r === "password" || r === "locked" || r === "expired") throw new Stop(r, end.says);
    if (r !== "captcha" && ++either > 1) throw new Stop("password", end.says);
    why = r === "captcha" ? "That didn't match the picture. Here is a new one." : end.says ? `Protean said: ${end.says}` : "Protean didn't sign you in. Check the letters and try once more.";
    waiting(0); if ((await until(id, (s) => s)).pg === s0.pg) { await doIt("again"); await wait(900); }
  }
  throw new Stop("other", why);
}
function askCaptcha(id: number, why: string, area = ""): Promise<string | null> {
  return new Promise((done, bad) => { void doIt("captcha", area).then((img) => {
    if (id !== run) { bad(new Stop("closed")); return; } if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(img)) { bad(new Stop("nocap")); return; }
    sheet("Get from Protean", `${stepsHtml(1)}${why ? `<div class="banner" role="alert">${esc(why)}</div>` : ""}<img class="epcap" src="${img}" alt="Protean's captcha picture"><div class="f"><label for="epC">Type the letters in the picture</label><input id="epC" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go"></div>
      <div class="btns"><button class="btn" type="button" id="epN">New picture</button><button class="btn pri" type="button" id="epGo">Continue</button></div><div class="eplinks"><button class="lnk" type="button" id="epNone">I can't see any letters</button></div>`, (s) => {
      const c = s.querySelector<HTMLInputElement>("#epC")!, go = (): void => { const v = c.value.trim(); if (!v) { toast("Type the letters in the picture."); return; } done(v); };
      on(s, "epGo", go); c.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } }; on(s, "epN", () => done(null)); on(s, "epNone", () => { if (area) bad(new Stop("nocap")); else { clearInterval(t); askCaptcha(id, "This is that part of Protean's page.", "area").then(done, bad); } });
    });
    const t = setInterval(() => { if (id !== run) { clearInterval(t); bad(new Stop("closed")); } else void doIt("state").catch(() => { clearInterval(t); bad(new Stop("slow")); }); }, 20000);   // keeps the page alive while he reads
    const over = done, off = bad; done = (v) => { clearInterval(t); over(v); }; bad = (e) => { clearInterval(t); off(e); };
  }, bad); });
}
/** Every year worth having, the newest first; none from before the account was opened. */
async function years(id: number, got: YearPage[], all: boolean): Promise<void> {
  const d = E().data(), h = d.byId<Holding>("holdings", hold); if (!h) throw new Stop("app");
  const choose = async (): Promise<{ s: Shown; L: { v: string; y: number }[] }> => {
    const s0 = await until(id, (x) => x.ready && x); if (s0.stmt || !s0.years.length) { if (await doIt("open") !== "ok") throw new Stop("changed"); }
    const s = await until(id, (x) => x.ready && !x.stmt && x.years.length > 0 && x, 60000); return { s, L: s.years.map(([v, t]) => ({ v: v!, y: yearIn(t!) ?? yearIn(v!) })).filter((x): x is { v: string; y: number } => x.y != null) };
  };
  waiting(2); let { L } = await choose(); if (!L.length) throw new Stop("changed");
  let since = 0, empty = 0;
  for (const y of yearsWanted(h, L.map((x) => x.y), d.today, all)) {
    if (y < since || empty > 1) break;
    waiting(2, fyLbl(y)); const c = await choose(); L = c.L; if (await doIt("year", L.find((x) => x.y === y)!.v) !== "ok") throw new Stop("changed");
    let alert = ""; await until(id, (s) => { alert ||= s.alert; return (alert && s.pg === c.s.pg) || (s.pg !== c.s.pg && s.ready && (s.stmt || s.years.length || s.says.length)); }); await wait(400);
    const t = await doIt("stmt"); if (!t) { empty++; continue; }
    const p = readYear(JSON.parse(t) as string[][]); if (!p || p.fy !== y) throw new Stop("unread");
    if (!got.length && p.st && (h.nps as { pran?: string } | undefined)?.pran && p.st.pran && (h.nps as { pran?: string }).pran!.replace(/\D/g, "") !== p.st.pran) throw new Stop("pran");
    empty = 0; got.push(p); if (p.since) since = fyOf(p.since);
  }
}

/* ---------- the end ---------- */
/** The years into the holding, and the newest statement's units. Null: nothing in them could be used. */
function save(got: YearPage[]): NpsNews | null {
  const d = E().data(), h0 = d.byId<Holding & Rec>("holdings", hold), S = got.map((y) => y.st).find((x) => x && x.to === got[0]!.to) ?? null; if (!h0) return null;
  const h = takeYears(h0, got, d.today); let o = h, news: NpsNews | null = null;
  if (S && S.to >= stmtUpTo(h0)) { const t = takeStatements(d, h, [S], d.today); o = t.h; news = { ...t.news, before: { ...t.news.before, nps: h0.nps } }; }
  E().write([{ c: "holdings", r: { ...o, updatedAt: Date.now() } as Rec }]); return news;
}
const LBL: Record<string, string> = { E: "Equity (E)", C: "Corporate bonds (C)", G: "Government bonds (G)", A: "Alternative (A)" };
const row = (t: string, s: string, r = "", attrs = ""): string => `<div class="row${attrs ? " tap" : ""}" ${attrs}><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${r}</div>`;
const see = (): void => { closeModal(); const S = E().state() as unknown as { npsId?: string } | null; if (S) S.npsId = hold; E().planner("go", "npsyears"); };
function finish(got: YearPage[]): void {
  live = false; if (!got.length) { closeModal(); toast("Protean has no statement for these years. Nothing was changed."); return; }
  const unread = got.filter((y) => !y.paid), top = got[0]!, news = save(got), d = E().data(), h = d.byId<Holding>("holdings", hold)!; E().refresh();
  const now = matchPaid(d, h, (h.nps?.years?.[fyOf(d.today)]?.paid ?? []).filter((p) => p.d >= MATCH_FROM)), miss = now.filter((p) => !p.entry).length, first = Math.min(...got.map((y) => y.fy));
  const units = (news?.units ?? []).map((u) => { const x = u.now - u.was; return row(esc(LBL[u.k] ?? u.k), Math.abs(x) < 0.00005 ? `${esq(u.now)} units, no change` : `${esq(u.was)} to ${esq(u.now)} units`, Math.abs(x) < 0.00005 ? "" : `<div class="amt">${x < 0 ? "−" : "+"}${esq(Math.abs(x))}</div>`); }).join("");
  openSheet(news ? "Updated from Protean" : "Your payments are in", `<p class="note" style="margin-top:0">Up to ${long(top.to)}. ${got.length === 1 ? `${fyLbl(top.fy)} was read.` : `Statements from ${fyLbl(first)} onwards were read.`}${news ? "" : " Your units weren't changed: the schemes in the statement couldn't be read, or yours are newer."}</p>
    <div class="list">${units}${now.length ? row(`${now.length} payment${now.length === 1 ? "" : "s"} since April`, miss ? `${now.length - miss} match${now.length - miss === 1 ? "es" : ""} your entries, ${miss} ${miss === 1 ? "isn't" : "aren't"} there yet` : "All match your entries", miss ? '<span class="chev" style="transform:rotate(-90deg)" aria-hidden="true"></span>' : `<span class="sp1 ok">${TICK}</span>`, 'id="epSee2" role="button" tabindex="0"') : ""}</div>
    ${unread.length ? `<p class="note">The payments of ${unread.map((y) => fyLbl(y.fy)).join(", ")} couldn't be read.</p>` : ""}<div class="btns">${news ? '<button class="btn" type="button" id="epUn">Undo</button>' : ""}<button class="btn pri" type="button" id="epOk">Done</button></div><div class="eplinks"><button class="lnk" type="button" id="epSee">See every year</button></div>`, (s) => {
    on(s, "epOk", () => closeModal()); on(s, "epSee", see); on(s, "epSee2", see);
    on(s, "epUn", () => { const x = E().data().byId<Holding & Rec>("holdings", hold); closeModal(); if (x && news) { E().write([{ c: "holdings", r: { ...putBack(x, news), updatedAt: Date.now() } as Rec }]); E().refresh(); toast("Back to the figures before."); } });
  });
}
const WHY: Record<string, [string, string]> = {
  offline: ["Protean's site didn't open", "Check the internet, then try again."], down: ["Protean's site isn't working right now", "Try again later."], certificate: ["Protean's site didn't open safely", "Its security certificate has a problem, so the app didn't go on."],
  slow: ["Protean's site took too long", "Try again in a while."], stopped: ["Protean's page stopped", "Try again."], closed: ["Protean's page closed", "Try again."], nocap: ["The picture couldn't be shown here", "You can sign in on Protean's own page instead."],
  locked: ["Protean has locked this sign-in", "Reset the password on Protean's site, then try again."], step: ["Protean asked for one more step", "Do it on Protean's own page."], unread: ["The statement couldn't be read", "Its layout is new to the app."],
  other: ["Protean didn't sign you in", "Try again in a while."], pran: ["This sign-in is for another PRAN", "It isn't the one on this NPS account."],
};
function failed(s: Stop, all: boolean): void {
  live = false; const said = s.says ? ` Protean said: ${s.says}` : "";
  if (s.why === "password" || s.why === "expired") {
    void siteForget();
    openSheet(s.why === "expired" ? "Protean wants a new password" : "Protean didn't accept the sign-in", `<p class="note" style="margin-top:0">${esc(`Nothing was changed. If the password has changed or expired, set it right on Protean's site, then type the new one here.${said}`)}</p>${field("epP", "Protean password", 'type="password" autocomplete="off"')}${note("The app won't keep trying", "It stops after a wrong password, so your NPS account doesn't get locked. The saved sign-in was deleted.")}
      <div class="btns"><button class="btn" type="button" id="epX">Cancel</button><button class="btn pri" type="button" id="epGo">Save and try again</button></div><div class="eplinks"><button class="lnk" type="button" id="epU2">The PRAN is wrong too</button><button class="lnk" type="button" id="epBy">Open Protean's site myself</button></div>`, (x) => {
      const done = (): void => { run++; void call("epfoStop").catch(() => {}); };
      on(x, "epGo", () => { const password = x.querySelector<HTMLInputElement>("#epP")!.value; if (!password) { toast("Type your Protean password."); return; } void begin({ password, save: true }, all); });
      on(x, "epX", () => { done(); closeModal(); }); on(x, "epU2", () => { done(); setup(all); }); on(x, "epBy", () => { done(); closeModal(); void byHand(); });
    }); return;
  }
  const [t, w] = WHY[s.why] ?? ["This couldn't be finished", "Protean may have changed its site."];
  openSheet(t, `<p class="note" style="margin-top:0">${esc(`${w} Nothing was changed.${said}`.trim())}</p><div class="btns"><button class="btn" type="button" id="epX">Close</button><button class="btn pri" type="button" id="epGo">Try again</button></div><div class="eplinks"><button class="lnk" type="button" id="epBy">Open Protean's site myself</button></div>`, (x) => {
    on(x, "epX", () => closeModal()); on(x, "epGo", () => { closeModal(); void npsGet(hold, all); }); on(x, "epBy", () => { closeModal(); void byHand(); });
  });
}
/** The way round: Protean's page in a window of its own; each year's statement he opens there is read. */
export async function byHand(): Promise<void> {
  const back = expectAway(); let P: string[] = [];
  try { P = (await call<{ pages?: string[] }>("epfoPage")).pages ?? []; } catch (e) { toast(String((e as Error).message || "It couldn't open.")); return; } finally { back(); }
  const by = new Map<number, YearPage>(); for (const t of P) { try { const y = readYear(JSON.parse(t) as string[][]); if (y) by.set(y.fy, y); } catch { /* not a year's statement */ } }
  if (!by.size) { toast(P.length ? "Those statements couldn't be read. Choose the whole year, not a quarter." : "No statement was opened. Nothing was changed."); return; }
  finish([...by.values()].sort((a, b) => b.fy - a.fy));
}
