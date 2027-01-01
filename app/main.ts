/** The shell: unlock, then header, tab bar and routing between modules. */
import { markStep, noteStep, stepBack } from "./core/steps.ts";
import { isNew } from "./core/look.ts";
import { backTo, bar, me, rail, spotOf, tabs, titleOf } from "./orbit/frame.ts";
import { greetNow, meSheet } from "./orbit/me.ts";
import { startActivity } from "./core/activity.ts";
import { startLoanShare } from "./modules/loanshare/index.ts";
import { startRequests } from "./core/requests.ts";
import { mark, markDone, markStart } from "./core/startup.ts";
import { installTextSize } from "./core/textsize.ts";
import { installLook } from "./core/look.ts";
import { BAR_PIC, pic } from "./sun/parts.ts";
import { installGroups, onSky } from "./sun/group.ts";
import { installOwn } from "./sun/own.ts";
import { addMenu } from "./sun/addmenu.ts";
import { clearDot, registerDot } from "./core/dot.ts";
import { freshStart, markDelivered, pvRooms } from "./core/private.ts";
import { focusSoon, installPhone, setRefresh, takePendingRoute } from "./core/phone.ts";
import { refreshAi } from "./core/ai.ts";
import { plan, refreshPlan, syncPurchases } from "./core/plan.ts";
import { installErrorReports, report } from "./core/errlog.ts";
import { MODULES } from "./modules/pages.ts";
import { MORE_APP, MORE_SECTIONS } from "./modules/more/index.ts";
import { barLabel, dockTabs } from "./core/bar.ts";
import type { Module } from "./modules/types.ts";
import { todayCount } from "./modules/today/index.ts";
import { lotus } from "./core/logo.ts";
import { html, raw, $, toast } from "./core/dom.ts";
import { AWAY_OK_MS, awayExpected, installNative, isNative } from "./core/native.ts";
import { config, initFirebase, signOutNow } from "./core/firebase.ts";
import { onRoute } from "./core/adminkey.ts";
import { notOpened } from "./orbit/messages.ts";
import { installSyncLine } from "./core/syncline.ts";
import { ctx } from "./core/app.ts";
import { closeLock, lockProgress, unlock } from "./core/lock.ts";
import { Store } from "./core/store.ts";
import { hideMoney, startMoney } from "./modules/money/index.ts";
import { startHousehold } from "./modules/household/index.ts";
import { startHabits } from "./modules/habits/index.ts";
import { startRecords } from "./modules/records/index.ts";
import { startDocs } from "./modules/documents/index.ts";
import { startHealth } from "./modules/health/index.ts";
import { startCalendar } from "./modules/calendar/index.ts";
import { famStore, joinSaved, startFamily } from "./core/family.ts";
import { startFamilyFiles } from "./core/famfiles.ts";
import { userName } from "./core/firebase.ts";
import { startBackups } from "./core/backup-auto.ts";
import { moveNames } from "./core/rename.ts";
import { askAgree } from "./core/consent.ts";
import { addTip, installHelp, newAccountTips } from "./core/helptips.ts";
import "./core/features.ts";   // __HEALTH__: is the Health area in this copy of the app (features.ts)

const AUTO_LOCK_MS = 2 * 60 * 1000;

const routeId = (): string => { const r = location.hash.replace(/^#\/?/, "").split("/")[0] || "today"; return r === "home" ? "today" : r; };
const svg = (d: string): string => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

/* ---------- the shell (revamp Phase 4 · shell, approved 10 Dec 2026) ----------
   The bottom bar is the same five places everywhere: Home, Money, Habits, Documents, More. A section's own pages
   are tabs at the top. Sections that aren't in the bar open from More, with a back arrow to it. On a laptop the
   five places and More's sections make one fixed side list. */
const BAR_LABEL: Record<string, string> = { today: "Home", money: "Money", habits: "Habits", docs: "Documents", more: "More" };
/** Your four tabs (Settings › Bottom bar, 12 Dec 2026) and More. */
const inBuild = (id: string): boolean => MODULES.some((m) => m.id === id);
const dock = (): string[] => [...dockTabs(inBuild), "more"];
/** The place in the bar a page belongs to: its own, or More. */
const placeOf = (mod: Module): string => mod.place?.() ?? (dock().includes(mod.id) ? mod.id : "more");
/** Where the header's back arrow goes ("" = no arrow): sections under More go back to More. */
const backOf = (mod: Module): string => mod.back?.() || (placeOf(mod) === "more" && mod.id !== "more" ? "#/more" : "");

const SIDE_PIC: Record<string, string> = { settings: "gear", help: "chat" };
/** The side list on a laptop: the bar's places, More's sections, then Settings, Help and Lock now. */
function renderDrawer(mod: Module): string {
  const item = (m: Module | undefined, label?: string): string => {
    if (!m) return "";
    const on = m.id === mod.id && mod.place?.() !== "more" || m.id === "settings" && mod.back?.() === "#/settings", n = m.id === "today" ? todayCount() : 0;
    return html`<a href="#/${m.id}" class="dit${on ? " on" : ""}" ${raw(on ? 'aria-current="page"' : "")}>${raw(pic(SIDE_PIC[m.id] ?? BAR_PIC[m.id] ?? "grid", 30))}<span>${label ?? m.label}</span>${raw(n ? html`<i>${String(n)}</i>` : "")}</a>`;
  };
  const by = (id: string): Module | undefined => MODULES.find((m) => m.id === id);
  const locks = ctx.session && ctx.session.mode !== "remember";
  return html`<div class="dhead">${raw(lotus(36))}<b>Akhila Vrutta</b></div>
    <nav class="dlist" aria-label="Sections">${raw(["today", "money", "habits", "docs"].map((id) => item(by(id), BAR_LABEL[id])).join(""))}
      <div class="dgrp">More</div>${raw(MORE_SECTIONS.map((x) => item(by(x.id), x.label)).join(""))}</nav>
    <div class="dfoot">${raw(MORE_APP.map((x) => item(by(x.id), x.label)).join(""))}${raw(locks ? html`<button type="button" class="dit" id="lockNow">${raw(pic("lock", 30))}<span>Lock now</span></button>` : "")}</div>`;
}

/** The bottom bar on a phone: three places and All, with the glass pictures. Any other section belongs to All. */
function renderDock(mod: Module): string {
  const tabs = dock(), place = placeOf(mod), cur = tabs.includes(place) ? place : "more";
  const nav = document.getElementById("nav"); if (nav) nav.dataset.n = "4";
  return tabs.map((id) => html`<a href="#/${id}" data-sub="main:${id}" class="tab${id === cur ? " on" : ""}" ${raw(id === cur ? 'aria-current="page"' : "")}>${raw(pic(BAR_PIC[id] ?? "grid", 32))}<span>${id === "more" ? "All" : barLabel(id)}</span></a>`).join("");
}
/** The round +, on pages that have no + of their own. */
const OWN_ADD = ["money", "habits", "household", "records", "docs", "calendar", "health", "private"];
function placeAdd(mod: Module): void {
  let b = document.getElementById("sunAdd");
  if (OWN_ADD.includes(mod.id) || !ctx.store) { b?.remove(); return; }
  if (b) return;
  b = document.createElement("button"); b.id = "sunAdd"; b.className = "fab"; b.setAttribute("type", "button"); b.setAttribute("aria-label", "Add something");
  b.innerHTML = svg("M12 5v14M5 12h14");
  b.addEventListener("click", () => addMenu(!!ctx.store?.all("accounts").length));
  document.body.append(b);
}

/** A section's own pages, as tabs at the top. */
function renderTabs(mod: Module): string {
    // a loan or card page has the back arrow instead; a level inside a tab's page (its arrow back to that page) keeps the tabs
    if (mod.place?.() === "more" || (mod.id === "money" && !["", "#/money/home"].includes(mod.back?.() ?? "") && !mod.keepTabs?.())) return "";
  const subs = [...(mod.subs?.() ?? []), ...(mod.more?.() ?? [])].filter((x) => x.href !== "#menu"), cur = mod.sub?.() ?? "";
  return subs.map((x) => html`<a href="${x.href}" data-sub="${mod.id}:${x.id}" class="stab${x.id === cur ? " on" : ""}" ${raw(x.id === cur ? 'aria-current="page"' : "")}>${raw(mod.id === "money" ? svg(x.icon) : "")}<span>${x.label}</span></a>`).join("");
}

function render(): void {
  const mod = MODULES.find((m) => m.id === routeId()) ?? MODULES[0];
  if (!mod) return;
  const main = $("#main");
  document.body.dataset.mod = mod.id;
  document.body.classList.toggle("onsky", onSky(mod.id)); delete document.body.dataset.drawn;
  if (mod.id !== "money") hideMoney();
  const sb = $("#searchBtn"); if (sb) sb.hidden = mod.id === "search";
  if (main) {
    if (!isNew()) mod.render(main);
    // in the new design a page that breaks says so, with Try again; what broke still goes to the errors list
    else try { mod.render(main); } catch (e) { console.error(e); report(e); main.innerHTML = notOpened(mod.title?.() || mod.label); }
    // a new user's note on top of the page (Money puts its own)
    if (mod.id !== "money") addTip(main, [mod.id, mod.sub?.()].filter(Boolean).join(":"));
    main.focus({ preventScroll: true });
  }
  if (isNew() && main?.querySelector(".o-pg")) document.body.dataset.drawn = "1";
  // after the page: a section may pick its tab while rendering (Money, Household)
  chrome(mod);
}

document.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest?.("#oRetry")) render(); });

/** The same in the new design: four places, the place's pages as tabs, Search and Me. */
function newChrome(mod: Module): void {
  const nav = $("#nav"), drawer = $("#drawer"), title = $("#title"), subs = $("#subnav"), s = spotOf(mod), to = backTo(mod, s), list = tabs(s), name = titleOf(mod, s, to);
  document.body.classList.remove("hassubs"); document.body.dataset.place = s.place; document.body.dataset.tab = s.tab ?? "";
  if (nav) { nav.innerHTML = bar(s); delete nav.dataset.n; } if (drawer) drawer.innerHTML = rail(s);
  document.getElementById("sunAdd")?.remove();
  if (subs) { const was = subs.dataset.at, at = `${s.place}:${s.tab ?? ""}`; subs.innerHTML = list; subs.hidden = !list; subs.dataset.at = at;
    const on = subs.querySelector<HTMLElement>(".stab.on"); if (on && was !== at) subs.scrollLeft = Math.max(0, on.offsetLeft - subs.offsetLeft - (subs.clientWidth - on.offsetWidth) / 2); }
  document.body.classList.toggle("hastabs", !!list); document.body.classList.toggle("hasback", !!to);
  const back = $("#backBtn"); if (back) { back.hidden = !to; back.dataset.to = to; back.setAttribute("aria-label", "Back"); }
  if (title) { title.textContent = name; const today = s.place === "today"; if (today) { title.dataset.pre = greetNow(); title.dataset.note = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); } else { delete title.dataset.pre; delete title.dataset.note; } }
  document.title = mod.id === "today" ? "Akhila Vrutta" : `${name} · Akhila Vrutta`;
  me(() => meSheet()); if (!ctx.store) document.getElementById("oMe")?.remove();
}
/** The bar, the top tabs, the back arrow, the side list and the title, for the page shown now. */
function chrome(mod: Module): void {
  if (isNew()) return newChrome(mod);
  document.getElementById("oMe")?.remove(); $("#title")?.removeAttribute("data-pre"); delete document.body.dataset.tab;
  const nav = $("#nav"), drawer = $("#drawer"), title = $("#title");
  document.body.classList.add("hassubs");
  if (nav) nav.innerHTML = renderDock(mod);
  placeAdd(mod);
  const tabs = $("#subnav"), tabHtml = renderTabs(mod);
  if (tabs) { tabs.innerHTML = tabHtml; tabs.hidden = !tabHtml;
    // the open tab is always in view when the row is wider than the phone (Money's five)
    const on = tabs.querySelector<HTMLElement>(".stab.on");
    if (on) tabs.scrollLeft = Math.max(0, on.offsetLeft + on.offsetWidth / 2 - tabs.clientWidth / 2); }
  document.body.classList.toggle("hastabs", !!tabHtml); document.body.classList.toggle("hasback", !!backOf(mod));
  const back = $("#backBtn"), to = backOf(mod);
  if (back) { back.hidden = !to; back.dataset.to = to; back.setAttribute("aria-label", ({ "#/settings": "Back to Settings", "#/more": "Back to More", "#/money/accounts": "Back to Accounts", "#/money/home": "Back to Money", "#/money/props": "Back to Properties", "#/money/insights": "Back to Insights", "#/money/plan": "Back to Plan", "#/money/activity": "Back to Entries", "#/money/tax": "Back to Tax", "#/money/epftax": "Back to EPF", "#/money/nps": "Back to NPS", "#/money/gains": "Back to Gains", "#/money/bank": "Back to Match with bank" } as Record<string, string>)[to] ?? "Back"); }
  if (drawer) drawer.innerHTML = renderDrawer(mod);
  const name = mod.title?.() ?? mod.label;
  if (title) { title.textContent = name; const note = mod.note?.() ?? ""; if (note) title.dataset.note = note; else delete title.dataset.note; }
  document.title = mod.id === "today" ? "Akhila Vrutta" : `${name} · Akhila Vrutta`;
}
// a page that changes inside itself (Money's pages) asks for the chrome to follow
window.addEventListener("av:shell", () => { const mod = MODULES.find((m) => m.id === routeId()); if (mod) chrome(mod); });

function installShell(): void {
  // the new design's gold + (the bar's and the rail's)
  document.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest?.("#oAdd,#oAddWide")) addMenu(!!ctx.store?.all("accounts").length); });
  // the laptop side list's Lock now (on a phone it's on More)
  $("#drawer")?.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("#lockNow")) location.reload(); });
  // the header's back arrow on a section under More
  $("#backBtn")?.addEventListener("click", (e) => {
    if (MODULES.find((m) => m.id === routeId())?.up?.()) return;   // Money: a level inside a page, or a step back in the history
    if (stepBack()) return;   // the new design: the page this one was opened from
    location.hash = (e.currentTarget as HTMLElement).dataset.to || "#/more";
  });
  // the left-edge swipe and the side menu on a phone are gone: More is in the bottom bar (owner, 10 Dec 2026)
}

/** Takes the start-up screen away (the lock screen, or the app, is showing). */
const hideBoot = (): void => { document.getElementById("boot")?.remove(); };
/** How long the first page waits for the latest amounts. */
const HOLD_MS = 1500;
async function boot(): Promise<void> {
  installErrorReports();
  installTextSize();
  installLook();
  installGroups();
  installOwn();
  ctx.rerender = render;
  installShell();
  installHelp();
  installPhone();
  // pull to refresh: reconnect to the cloud (the live listeners catch up), redraw, and lists read from Drive reload
  setRefresh(async () => {
    if (config().firebase && ctx.store) {
      const fb = await initFirebase().catch(() => null);
      if (fb?.fs.disableNetwork && fb.fs.enableNetwork) { await fb.fs.disableNetwork(fb.db).catch(() => {}); await fb.fs.enableNetwork(fb.db).catch(() => {}); }
    }
    render();
    window.dispatchEvent(new Event("av:refresh"));
  });
  markStep(); window.addEventListener("hashchange", markStep); window.addEventListener("av:shell", noteStep);   // first: what opened this page
  window.addEventListener("hashchange", () => onRoute(location.hash));   // before render: leaving Admin or Money hides them again
  window.addEventListener("hashchange", render);
  if (!config().firebase) { hideBoot(); render(); return; } // local and test builds run without the cloud
  // the start-up screen (approved mockup, 18 Dec 2026): until the lock shows, nothing behind it; slow, it says so
  const slow = window.setTimeout(() => { const m = document.getElementById("bootMsg"); if (m) m.textContent = "Slow network · still connecting"; }, 4000);
  const session = await unlock();
  clearTimeout(slow); hideBoot();
  markStart();
  lockProgress("Opening your data…");
  try {
    ctx.store = await Store.open(session.home, session.uid, session.dek, lockProgress, undefined, true, true);
  } catch (e) {
    lockProgress(`Couldn't open your data: ${e instanceof Error ? e.message : String(e)}. Reload to try again.`);
    return;
  }
  // The first amounts are the latest ones (28 Dec 2026): the family space's saved copy joins before the first page, and the
  // page waits a moment for what's newer, mostly fetched already. A slower cloud doesn't hold it: it opens on what's here
  // and the line under the header says "Updating…".
  const held = Date.now(), st0 = ctx.store;
  await Promise.race([joinSaved(st0).then(() => Promise.all([st0.whenAnswered, famStore()?.whenAnswered])), new Promise((r) => setTimeout(r, navigator.onLine ? HOLD_MS : 300))]);
  mark(st0.answered ? "latest" : "not-latest");
  ctx.session = session;
  if (session.fresh) newAccountTips();
  // a save the cloud refused stays on this device only until the app closes: say so
  ctx.store.onWriteError((e) => {
    const code = (e as { code?: string })?.code ?? "";
    toast(code === "permission-denied" ? "Couldn't save your last change to the cloud (not allowed). Reload the app and try again; it will be lost when the app closes." : `Couldn't save your last change to the cloud${code ? ` (${code})` : ""}. Check your connection and try again.`);
  });
  let queued = false;
  ctx.store.subscribe(() => {
    if (queued || document.body.dataset.mod === "money") return; // the planner redraws itself
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      // Don't redraw under someone typing in a form.
      // …nor under a backup or restore in progress in Settings.
      if (!document.activeElement?.closest("form, #impArea, #bkArea") && !document.querySelector("#bkArea > *, #skArea > *, #impArea .confirm, #impArea form")) render();
    });
  });
  render();
  closeLock();
  requestAnimationFrame(() => markDone());
  document.body.classList.add("unlocked");
  installSyncLine(held);
  { const r = takePendingRoute(); if (r) { location.hash = r; focusSoon(); } }   // a reminder tapped while locked

  // Claude (Advisor, Read with Claude): on for this account? Redraw if that changed.
  void refreshAi().then((changed) => { if (changed) render(); void startActivity(); });
  clearDot();
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") clearDot(); });
  // Web & family: a purchase not yet recorded (phone), then what this account has. On the website, an account
  // that no longer has the web (refunded, or taken out of the family) goes back to the lock screen, which says why.
  void syncPurchases().then(() => refreshPlan()).then((changed) => {
    if (!isNative() && !plan().web) { location.reload(); return; }
    if (changed) render();
  });
  startMoney();   // Home and Money use it from the first page; what it writes by itself waits for the cloud too
  if (config().emulators) Object.assign(window, { __avName: (c: string, id: string) => ctx.store!.nameOf(c, id), __avPutPlain: (c: string, r: { id: string }) => ctx.store!.putPlainForTest(c, r), __avPut: (c: string, r: { id: string }) => ctx.store!.writeMany([{ c, id: r.id, r }]), __avToMove: () => ctx.store!.toMove(), __avMove: () => moveNames() });
  // The app opened on what this device had (approved, 23 Dec 2026). What asks, writes or shares by itself waits until the
  // cloud has answered (or 15 seconds; 1.5 offline), or it would go by old records.
  void ctx.store.whenCaughtUp.then(() => {
    // Before you start (approved, 13 Dec 2026): once per account, and when the policy changes
    void askAgree(() => { void signOutNow().then(() => location.reload()); });
    // Phone reminders from Money, Household, Habits, Documents and Health, whichever tab is open
    startHousehold();
    startHabits();
    startDocs();
    startRecords();   // Records' reminders (and "remind after") from the start, not only once Records is opened (22 Dec 2026)
    if (__HEALTH__) startHealth();
    startCalendar();
    startBackups();
    // records saved before scrambled names move once, after a backup (approved, 13 Dec 2026)
    setTimeout(() => { void moveNames(); }, config().emulators ? 20_000 : 30_000);
    // the family space, if this account is in one: its shared items join yours
    startFamilyFiles();
    void userName().then((n) => startFamily(ctx.store!, n ?? "")).catch((e) => console.warn("family", e));

    // the extras wait until the first page is on screen (start-up speed, 10 Dec 2026)
    window.setTimeout(() => {
      // the owner's activity log (9 Dec 2026): a photo at each open and what's done, sealed into their Drive
      void startActivity();
      // loans shared with you, and those you share (10 Dec 2026)
      void startLoanShare();
      // the chat's dot: this phone's token (when the private space is set up), and opening the app clears it
      // this phone's notifications (Off / Badge / Sound): for chats and for requests, so every phone app registers
      void registerDot();
      // requests to you and from you (a shared loan, a private chat), 10 Dec 2026
      void startRequests();
      // private chats: "delivered" (✓✓) for what reached this phone, now, when the app comes back, and every minute
      // the private space starts fresh for everyone once (owner, 10 Dec 2026), then "delivered" ticks
      void freshStart().then(() => markDelivered());
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void markDelivered(); });
      window.setInterval(() => { if (document.visibilityState === "visible" && pvRooms().length) void markDelivered(); }, config().emulators ? 5_000 : 60_000);
    }, 800);
  });

  // The Android app: Back, and locking after a minute away (choosing a file also leaves the app for a moment).
  installNative({ home: "#/today", hint: (t) => toast(t), lockAfterMs: 60 * 1000, lock: () => location.reload(), locks: () => session.mode !== "remember" });
  if (isNative()) return;
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
    if (session.mode !== "remember" && hiddenAt && Date.now() - hiddenAt > AUTO_LOCK_MS && !(awayExpected() && Date.now() - hiddenAt < AWAY_OK_MS)) location.reload();
  });
}

void boot();
