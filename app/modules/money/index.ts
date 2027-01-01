/**
 * The Money tab (KP Money Planner, rewritten into Akhila Vrutta). Every page and form is drawn here from
 * the encrypted store, where amounts are kept in paise; the page state (filters, month, tabs, which loan
 * or card is open) lives here too. Writes go straight to the store, then the automatic entries are made
 * and the page is drawn again; other devices' changes redraw it as well.
 */
import { byLink, stepFor, type Step } from "../../core/steps.ts";
import { isNew } from "../../core/look.ts";
import { moneySpot } from "../../orbit/frame.ts";
import { loansVisible } from "../../core/adminkey.ts";
import { reserveHeld } from "./calc/reserve.ts";
import { pruneCopies } from "./ui/exportsheet.ts";
import { claudeOk } from "../../core/claudenotice.ts";
import { morePart, MORE_NEW, MORE_TITLE } from "./views/more.ts";
import type { Module } from "../types.ts";
import { html } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import { META, MONEY_COLLECTIONS, type Changes, type Rec } from "../../core/store.ts";
import { AMOUNTS_VERSION, fromStored, toStored, upgradeWrites } from "./paise.ts";
import { callable, config } from "../../core/firebase.ts";
import { moneyData, txPage, type PlannerState } from "./views/transactions.ts";
import { ACC_TABS, accountsPage } from "./views/accounts.ts";
import { planPage } from "./views/plan.ts";
import { homePage } from "./views/home.ts";
import { tuePage } from "./views/sunhome.ts";

import { insightsPage } from "./views/insights.ts";
import { advisorPage, setAsk } from "./views/advisor.ts";
import { morePage, phoneItems } from "./views/more.ts";
import { cardPage } from "./views/card.ts";
import { accountPage } from "../../orbit/bank.ts";
import { bigBillsPage } from "../../orbit/bigbills.ts";
import { updatesPage } from "../../orbit/updates.ts";
import { loanPage } from "./views/loan.ts";
import { epfPage } from "./views/epf.ts";
import { ppfPage } from "./views/ppf.ts";
import { npsPage } from "./views/nps.ts";
import { npsYearsPage } from "./views/npsyears.ts";
import { kitePage } from "./views/kite.ts";
import { kiteDivPage } from "./views/kitediv.ts";
import { CA_NAMES, usBack, usPage } from "./views/us.ts";
import { kiteLinksPage, pathName } from "./views/kitelinks.ts";
import { kiteAddedPage } from "./views/kiteadded.ts";
import { forgetMail } from "./ui/kitefiles.ts";
import { forgetOthers } from "./ui/npssite.ts";
import { GAIN_NAMES, GAIN_UP, gainsPage } from "./views/gains.ts";
import { TAX_NAMES, TAX_UP, taxOfYear, taxPage } from "./views/tax.ts";
import { PART_NAMES, taxFilePage } from "../../orbit/taxfile.ts";
import { EPFTAX_NAMES, EPFTAX_UP, epfTaxPage } from "./views/epftax.ts";
import { BANK_NAMES, BANK_UP, bankPage } from "./views/bank.ts";
import { propPage } from "./views/prop.ts";
import { mountPages } from "./views/pages.ts";
import { blankFilter } from "./views/txlist.ts";
import { addM, ymOf, todayOf } from "./calc/dates.ts";
import type { MoneyData } from "./calc/data.ts";
import { txFilterSheet } from "./ui/txsheets.ts";
import { pxLine, pxRefresh } from "./ui/prices.ts";
import { maybeNotify, plannerData, restoreWrites } from "./ui/dataio.ts";
import { formatINR } from "../../core/money.ts";
import { checkFile, type FileCheck } from "../../core/loadfile.ts";
import { autoEntries } from "./ui/auto.ts";
import { repairNames, unmask } from "./calc/hidden.ts";
import { familyShown } from "../../core/family.ts";
import { closeModal, ensureLayer, onSheet, sheetOpen, toast as kitToast } from "./ui/kit.ts";
import { phoneReminders } from "./ui/phone.ts";
import { scheduleReminders, setReminderSource } from "../../core/reminders.ts";
import { onBackClose } from "../../core/native.ts";
import { prefGet, prefSet, setEnv, uid, type WriteOp as MoneyWrite } from "./ui/env.ts";
import { txnForm } from "./ui/txform.ts";
import { mainAcc, monthEndBalance } from "./calc/forecast.ts";
import { freshPage } from "./fresh.ts";
import { addTip, hideStart, markSeen, setHelpGo } from "../../core/helptips.ts";
import { recForm } from "./ui/planforms.ts";
import { starterRec } from "./views/plan.ts";

/** Every money page. */
const PAGES = { home: homePage, tue: tuePage, activity: txPage, accounts: accountsPage, plan: planPage, insights: insightsPage, advisor: advisorPage, more: morePage, card: cardPage, account: accountPage, bigbills: bigBillsPage, updates: updatesPage, loan: loanPage, epf: epfPage, ppf: ppfPage, nps: npsPage, npsyears: npsYearsPage, kite: kitePage, kitemoney: kitePage, kiteold: kitePage, kitediv: kiteDivPage, vested: usPage, vestedwal: usPage, indus: usPage, induswal: usPage, usca: usPage, uscap: usPage, kiteadded: kiteAddedPage, kitelinks: kiteLinksPage, kitepath: kiteLinksPage, prop: propPage, gains: gainsPage, gainhold: gainsPage, gainwd: gainsPage, gaindates: gainsPage, gaindivs: gainsPage, gainguide: gainsPage, epftax: epfTaxPage, epfwd: epfTaxPage, epfsvc: epfTaxPage, epfslip: epfTaxPage, tax: taxPage, taxfile: taxFilePage(taxOfYear), taxpart: taxFilePage(taxOfYear), taxpay: taxPage, taxint: taxPage, ...Object.fromEntries(Object.keys(BANK_UP).map((k) => [k, bankPage])) as Record<"bank", typeof bankPage> };
type View = keyof typeof PAGES;
const isView = (v: string): v is View => v in PAGES;

const ICON = "M3 7h18v12H3zM3 11h18M7 15h3";

/** Money's own tabs: [page, label]. */
export const SUBTABS: [string, string][] = [
  ["home", "Overview"], ["activity", "Transactions"], ["plan", "Plan"], ["accounts", "Accounts"], ["insights", "Insights"],
];   // revamp (approved 9 Dec 2026): Activity is Transactions, Insights its own tab; Money settings is under Settings
/** Each page has its own name at the top (approved mockups, 24 Dec 2026). */
const SUN_TITLE: Record<string, string> = { tue: "Pay by Tuesday", activity: "Entries", plan: "Plan", accounts: "Accounts", insights: "Insights", advisor: "Your advisor" };
/** Pages that belong under a tab. */
const PARENT: Record<string, string> = {
  tue: "home", bigbills: "plan", updates: "accounts", forecast: "plan", loan: "accounts", card: "accounts", account: "accounts", epf: "accounts", ppf: "accounts",
  nps: "accounts", npsyears: "accounts", kite: "accounts", kitemoney: "accounts", kiteold: "accounts", kitediv: "accounts", vested: "accounts", vestedwal: "accounts", indus: "accounts", induswal: "accounts", usca: "accounts", uscap: "accounts", kiteadded: "accounts", kitelinks: "accounts", kitepath: "accounts", props: "accounts", prop: "accounts", ...Object.fromEntries(Object.keys(GAIN_UP).map((k) => [k, "accounts"])), ...Object.fromEntries(Object.keys(BANK_UP).map((k) => [k, "accounts"])), more: "more", advisor: "insights", tax: "insights", taxpay: "insights", taxint: "insights", ...Object.fromEntries(Object.keys(EPFTAX_UP).map((k) => [k, "insights"])),
};
const tabOf = (v: string) => PARENT[v] ?? v;
const INNER = ["loan", "card", "account", "bigbills", "updates", "epf", "ppf", "nps", "npsyears", "kite", "kitemoney", "kiteold", "kitediv", "kiteadded", "kitelinks", "kitepath", "vested", "vestedwal", "indus", "induswal", "usca", "uscap", "prop", ...Object.keys(GAIN_UP), ...Object.keys(TAX_UP), ...Object.keys(EPFTAX_UP), ...Object.keys(BANK_UP)];
const inner = (): boolean => INNER.includes(S.view);
/** What an inner page is called: the loan's, card's or property's own name (a hidden loan's stays hidden). */
function innerName(): string {
  if (!inner() || !ctx.store) return "";
  if (S.view === "gainhold" && S.gHold) return String(currentData().byId<Rec & { name?: string }>("holdings", String(S.gHold))?.name ?? "Holding");
  if (isNew() && (S.view === "banksum" || BANK_NAMES[S.view])) return "Match with bank";
  if (S.view === "banksum") return String(currentData().byId<Rec & { name?: string }>("accounts", String(S.bk ?? ""))?.name ?? "Match with bank");
  if (BANK_NAMES[S.view]) return BANK_NAMES[S.view]!;
  if (EPFTAX_NAMES[S.view]) return EPFTAX_NAMES[S.view]!;
  if (S.view === "taxpart") return PART_NAMES[(S as { tPart?: "sal" }).tPart ?? "sal"];
  if (TAX_NAMES[S.view]) return TAX_NAMES[S.view]!;
  if (isNew() && S.view === "gains") return "Stocks and funds"; if (isNew() && S.view === "gainwd") return "If I sell or withdraw";
  if (GAIN_NAMES[S.view]) return GAIN_NAMES[S.view]!;
  if (S.view === "bigbills") return "Money for big bills"; if (S.view === "updates") return "Update this month";
  if (S.view === "npsyears") return "NPS history";
  if (S.view === "vested") return "Vested"; if (S.view === "vestedwal") return "Vested wallet"; if (S.view === "indus") return "INDmoney US stocks"; if (S.view === "induswal") return "INDmoney wallet"; if (S.view === "usca") return isNew() ? "US shares for the return" : "For your CA"; if (S.view === "uscap") return CA_NAMES[String((S as { caPart?: string }).caPart ?? "a3")] ?? "For your CA";
  if (S.view === "kite") return "Kite"; if (S.view === "kitemoney") return "Kite money"; if (S.view === "kiteold") return "Older Kite trades"; if (S.view === "kitediv") return "Dividends"; if (S.view === "kiteadded") return "Added from Kite"; if (S.view === "kitelinks") return "Kite links"; if (S.view === "kitepath") return pathName(currentData(), String((S as { kPath?: string }).kPath ?? ""));
  const st = S as { loanId?: string; cardId?: string; accId?: string; propId?: string };
  const [c, id] = S.view === "loan" ? ["loans", st.loanId] : S.view === "card" ? ["accounts", st.cardId] : S.view === "account" ? ["accounts", st.accId] : S.view === "prop" ? ["props", st.propId] : ["", ""];
  return c ? String(currentData().byId<Rec & { name?: string }>(c, id ?? "")?.name ?? "") : S.view.toUpperCase();
}

/** The page state the planner kept in its S (filters, month, tabs, open loan / card / holding). */
const S = { view: lastTab(), month: ymOf(todayOf()), fcH: 12, f: blankFilter() } as PlannerState & Record<string, unknown>;
/** Money opens on the tab used last (approved, 16 Dec 2026), on this device. */
function lastTab(): string { try { const t = localStorage.getItem("av.mtab") ?? ""; return SUBTABS.some(([id]) => id === t) ? t : "home"; } catch { return "home"; } }
/** Where each tab was scrolled to, so going back to it (a swipe or a tap) lands where you were. */
const scrolls = new Map<string, number>();
let box: HTMLElement | null = null;
let pages: { render(first?: boolean): void } | null = null;
let shown = false;
let started = false;

/* ---------- going back (29 Dec 2026, owner's choice: the header arrow and the browser's Back, everywhere in Money) ---------- */
/** The Money address shown last, and when the browser's Back or Forward last moved. */
let lastHash = "", popAt = 0;
type Hist = Step | null;
const hist = (): Hist => history.state as Hist;
/** A deeper level open inside a page, and how to close it: Insights › Tax › Deductions, a category in Trends. */
function level(): (() => void) | null {
  if (S.view === "insights" && S.insTab === "tax" && S.taxDed) return () => { S.taxDed = false; };
  if (S.view === "insights" && S.insTab === "trends" && S.trD) return () => { S.trD = ""; };
  // in the new design the pages inside By year have their own name and arrow; those in a second row of tabs don't (1 Jan 2027)
  if (isNew() && S.view === "insights" && S.insTab === "year" && S.yearTab && S.yearTab !== "summary") return () => { S.yearTab = "summary"; };
  return null;
}
/** What an open level is called, in the new design. */
function levelName(): string {
  if (!isNew() || !level()) return "";
  if ((S as { taxDed?: boolean }).taxDed && S.insTab === "tax") return "Deductions";
  if (S.insTab === "year") return { expense: "Categories by month", income: "Income by month", reserve: "Big-bills money", table: "Month by month", review: "Year in review" }[String(S.yearTab)] ?? "By year";
  return S.insTab === "trends" ? "Trends" : "";
}
/** Closes the open level, if there is one. */
function stepUp(): boolean {
  const f = level(); if (!f) return false;
  f(); pages?.render(); window.dispatchEvent(new Event("av:shell"));
  return true;
}
/** A level gets its own step in the history (so Back closes it); one closed another way takes its step out again. */
let levelKey = "", dropping = false;
function levelStep(): void {
  const key = level() ? S.view + levelName() : "";
  if (key === levelKey) return;
  levelKey = key;
  const here = `#/money/${S.view}`;
  if (location.hash === here) {
    if (key && !hist()?.mvLevel) history.pushState({ mvLevel: 1 }, "", here);
    else if (!key && hist()?.mvLevel) { dropping = true; history.back(); }
  }
  queueMicrotask(() => window.dispatchEvent(new Event("av:shell")));   // the header arrow follows
}
if (typeof window !== "undefined") window.addEventListener("popstate", () => {
  popAt = Date.now();
  if (dropping) { dropping = false; return; }
  // the address didn't change (a level's step): close the level; an address change is routed by the shell
  if (shown && location.hash === `#/money/${S.view}` && !hist()?.mvLevel && stepUp()) levelKey = "";
  // the same address with another page under it (Wealth's pages, Tax and Insights): the page this step was for
  else if (isNew() && shown && location.hash === `#/money/${S.view}` && hist()?.at) { const at = hist()!.at!, now = S.view === "accounts" ? (S.accTab === "overview" ? "wealth" : S.accTab) : S.insTab === "tax" ? "taxes" : "insights"; if (at !== now) go(at); }
});

/** Insights' page before Tax was opened from it. */
let insWas = "";
/** Goes to a money page (the planner's go(): Forecast is Plan › Cash flow, Year is an Insights tab, Properties an Accounts tab). */
function go(v0: string): void {
  let v = v0;
  if (v === "forecast") { S.planTab = "cashflow"; v = "plan"; }
  if (v === "year") { S.insTab = "year"; v = "insights"; }
  if (v === "props") { S.accTab = "props"; v = "accounts"; }
  // the new design's places name these pages themselves (31 Dec 2026): the same pages as Accounts' and Insights' own buttons
  if (["banks", "invest", "loans", "wealth"].includes(v)) { S.accTab = v === "wealth" ? "overview" : v; prefSet("accTab", S.accTab); v = "accounts"; }
  if (v === "taxes") { S.insTab = "tax"; v = "insights"; } else if (v0 === "insights" && isNew() && S.insTab === "tax") S.insTab = hist() && Date.now() - popAt < 400 && insWas ? insWas : "month";   // back to the page inside Insights it was opened from
  if (v === "insights" && S.insTab !== "tax") insWas = String(S.insTab || "month");
  if (!isView(v)) v = "home";
  if (box && !box.hidden) scrolls.set(S.view, box.scrollTop);
  const changed = v !== S.view, parent = money.back?.() ?? "";
  // a page that shows under another's address (Wealth, Tax, Banks) keeps the one asked for, so coming back shows it again
  const at: Step = !isNew() ? {} : v === "accounts" ? { at: { banks: "banks", invest: "invest", loans: "loans", props: "props" }[String(S.accTab)] ?? "wealth" } : v === "insights" ? { at: S.insTab === "tax" ? "taxes" : "insights" } : {};
  if (v === "accounts") S.gainUp = "";   // opened from Invest: the back arrow returns there
  S.view = v;
  if (SUBTABS.some(([id]) => id === v)) { try { localStorage.setItem("av.mtab", v); } catch { /* private window */ } }
  const t = tabOf(v);
  // the shell's tabs (bottom bar and side menu) follow the page shown
  document.querySelectorAll<HTMLElement>("[data-sub^='money:']").forEach((b) => {
    const on = b.dataset.sub === `money:${t}` || b.dataset.sub === `money:${v}`;
    b.classList.toggle("on", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  // the address first: the shell reads it to draw the header (29 Dec 2026)
  const want = `#/money/${v}`;
  if (location.hash.startsWith("#/money") && location.hash !== want && !(v === "more" && location.hash.startsWith("#/money/more/"))) {
    // a page opened from another adds a step to the browser's history, so its Back (and the header arrow) returns
    // there (29 Dec 2026: it replaced the address, and Back left Money); a swipe from tab to tab doesn't
    const from = location.hash.split("?")[0]!, tab = (x: string): boolean => SUBTABS.some(([id]) => `#/money/${id}` === x);
    // that address, just opened by a link, becomes the page's own: a second step here would send Back round in a circle (1 Jan 2027)
    if (isNew() && from === `#/money/${v0}`) history.replaceState({ ...hist(), ...at }, "", want);
    else if (changed && !(tab(from) && tab(want)) && from !== "#/money") history.pushState(isNew() ? { ...stepFor(from, want, parent), ...at } : { mvFrom: from }, "", want);
    else history.replaceState(isNew() ? { seen: 1, ...at } : null, "", want);
  } else if (changed && !history.state && Date.now() - popAt > 400 && lastHash && lastHash !== want && lastHash.startsWith("#/money/")) {
    // a link went here (the address already changed): remember where from, so the arrow steps back in the history
    history.replaceState({ mvFrom: lastHash }, "", want);
  } else if (at.at && location.hash === want && hist()?.at !== at.at) history.replaceState({ seen: 1, ...hist(), ...at }, "", want);
  lastHash = want;
  // the shell follows: Money settings sits under Settings (More lit, back to Settings, no Money tabs)
  window.dispatchEvent(new Event("av:shell"));
  show();
  // a tab comes back where it was; another page starts at the top
  if (changed && box) { const b = box, y = SUBTABS.some(([id]) => id === v) ? scrolls.get(v) ?? 0 : 0; requestAnimationFrame(() => { b.scrollTop = y; }); }
}
function show(): void {
  const first = !shown;
  shown = true;
  ensureBox().hidden = false;
  pages?.render(first);
}
function refresh(): void { if (!shown) return; pages?.render(); if (inner()) window.dispatchEvent(new Event("av:shell")); }

function ensureBox(): HTMLElement {
  if (box) return box;
  box = document.createElement("div");
  box.id = "moneyView";
  box.hidden = true;
  box.innerHTML = '<div class="mv"><div class="wrap" id="view" role="main"></div></div>';
  swipeTabs(box);
  document.body.appendChild(box);
  pages = mountPages(box, PAGES, {
    data: currentData,
    state: () => S,
    pref: prefGet,
    prefSet,
    plannerHtml: (name) => (name === "pxLine" ? pxLine(currentData()) : ""),
    go,
    toast: kitToast,
    decorate: (v) => {
      const plan = S.view === "plan" ? String(S.planTab || "month") : "";
      addTip(v, `money:${S.view}${plan ? `:${plan === "ready" ? "cashflow" : plan}` : ""}`);
      if (plan === "cashflow" || plan === "ready") markSeen("cashflow");
      // large text: the open tab of the second row stays in view (a frame later, once the row is in its panel)
      requestAnimationFrame(() => requestAnimationFrame(() => { const r = v.querySelector<HTMLElement>(".o-row2"), b = r?.querySelector<HTMLElement>("[aria-pressed=true]"); if (!r || !b) return; const x = r.getBoundingClientRect(), y = b.getBoundingClientRect(); r.scrollLeft += y.left + y.width / 2 - x.left - x.width / 2; }));
      levelStep();
    },
  });
  return box;
}

const dueItems = () => phoneItems(currentData());
/** The family space's shared items are in what Money sees (or there is no family space). */
const famOk = (): boolean => !ctx.store || familyShown(ctx.store);
/** The entries Money makes by itself (carry-overs, card EMIs, the month's snapshot): none until the cloud has answered. */
const autoNow = (): ReturnType<typeof autoEntries> => (ctx.store?.caughtUp === false ? [] : autoEntries(rawMoneyData(), Date.now(), famOk()));
/** The data and every total worked out from it are kept until a record changes, the day changes, or hidden loans are
 *  shown or hidden (23 Dec 2026: each page worked them all out again, 2 to 3 seconds on a slow phone). */
let kept: { store: unknown; rev: number; today: string; raw?: MoneyData; masked?: MoneyData } | null = null;
function dataNow(mask: boolean): MoneyData {
  const store = ctx.store!, rev = store.rev, today = todayOf(), make = (m: boolean): MoneyData => moneyData((c) => store.all(c), MONEY_COLLECTIONS, m);
  if (!kept || kept.store !== store || kept.rev !== rev || kept.today !== today) kept = { store, rev, today };
  // with no loan hidden both are the same
  if (!mask || !store.all<Rec & { hidden?: boolean }>("loans").some((l) => l.hidden && !l.deleted)) return (kept.raw ??= make(false));
  return (kept.masked ??= make(true));
}
const currentData = () => dataNow(!loansVisible());
/** Unmasked (hidden loans by name): for what writes entries or shares a loan. */
export const rawMoneyData = () => dataNow(false);

/** Saves records (in paise), makes the automatic entries that follow, and draws the page again. */
function writeMoney(ops0: MoneyWrite[]): void {
  if (!ctx.store || !ops0.length) return;
  // a hidden loan's name isn't on the screen, so what's saved from it gets the name back (23 Dec 2026)
  const ops = loansVisible() ? ops0 : unmask(ops0, (c) => ctx.store!.all(c));
  ctx.store.writeMany(ops.map(({ c, r }) => ({ c, id: r.id, r })));
  // what the planner filled in by itself after every change (carry-overs, card EMIs, the month's snapshot)
  const a = autoNow();
  if (a.length) ctx.store.writeMany(a.map(({ c, r }) => ({ c, id: r.id, r })));
  refresh();
  scheduleReminders();
}
/** Another device changed something: make what follows from it and draw the page again. */
function onStoreChange(ch: Changes): void {
  if (ch.local || !ctx.store) return;
  // (no keys: the family space was just joined to your data, so the carried balances can be made now)
  if (ch.keys.length && !ch.keys.some(({ c }) => (MONEY_COLLECTIONS as readonly string[]).includes(c))) return;
  const a = autoNow();
  if (a.length) ctx.store.writeMany(a.map(({ c, r }) => ({ c, id: r.id, r })));
  refresh();
  scheduleReminders();
}

/** The Advisor asks Claude through Akhila Vrutta's askClaude function (signed in, same session). */
function startAsk(): void {
  setAsk(async (turns, signal) => {
    if (!(await claudeOk())) throw { code: "cancelled", message: "Not asked." };   // Claude off until turned on (13 Dec 2026)
    const fn = await callable("askClaude", 300000);
    const stop = new Promise<never>((_, rej) => { signal?.addEventListener("abort", () => rej({ code: "cancelled" }), { once: true }); });
    try {
      const r = await Promise.race([fn({ messages: turns.map((m) => ({ role: m.role, content: m.content })) }), stop]) as { data?: { text?: string } };
      return { text: r.data?.text || "" };
    } catch (e) {
      const err = e as { code?: string; message?: string };
      if (err?.code === "cancelled") throw e;
      throw { code: String(err?.code || "error").replace(/^functions\//, ""), message: err?.message || "Couldn't get an answer." };
    }
  });
}

/** What loading a data file (Download data's .json) would change here; nothing is written (the check page shows it first). */
export function moneyFile(j: { exported?: string; data?: Record<string, unknown> }): FileCheck {
  const d = dataNow(false), w = restoreWrites(d, j, false), x = (j.data ?? j) as Record<string, unknown>;
  return checkFile(w, (c) => d.all(c), (c) => (Array.isArray(x[c]) ? (x[c] as unknown[]).length : 0), String(j.exported ?? ""), (p) => formatINR(p));
}
/** Test builds only (the emulator build and the test page): the planner's names for its data and page state. */
function testHooks(): void {
  const w = window as unknown as Record<string, unknown>;
  w.S = new Proxy(S, { get: (t, k) => (k === "data" ? plannerData(currentData()) : (t as Record<string | symbol, unknown>)[k]), set: (t, k, v) => { (t as Record<string | symbol, unknown>)[k] = v; return true; } });
  w.go = go;
  w.uid = uid;
  w.closeModal = closeModal;
  w.today = () => currentData().today;
  /** A record in the planner's rupees, saved as the app saves it. */
  w.upsert = (c: string, r: Rec) => writeMoney([{ c, r: toStored(c, { ...r, updatedAt: Date.now() }) }]);
  w.fromStored = fromStored;
  /** Saved straight to the store (through the family space's routing), without the automatic entries that follow. */
  w.rawPut = (c: string, r: Rec) => ctx.store!.writeMany([{ c, id: r.id, r: toStored(c, { ...r, updatedAt: Date.now() }) }]);
  w.mainId = () => mainAcc(currentData())?.id ?? "";
  w.reserveHeldNow = () => reserveHeld(currentData());
  /** The main account's actual balance at the end of a month, in rupees (what its carry-over should be). */
  w.monthEnd = (ym: string) => { const m = mainAcc(currentData()); return m ? monthEndBalance(currentData(), m.id, ym as never) / 100 : 0; };
  const pd = (): Record<string, Rec[]> => plannerData(currentData()) as Record<string, Rec[]>;
  w.live = (c: string) => (pd()[c] || []).filter((x) => !x.deleted);
  w.byId = (c: string, id: string) => (pd()[c] || []).find((x) => x.id === id);
  w.prefGet = prefGet;
  w.ymOf = ymOf;
  w.addM = addM;
  w.txFilterSheet = txFilterSheet;
  w.phoneReminders = () => phoneReminders(dueItems()).map((r) => ({ ...r, at: r.at.toISOString() }));
  w.dueItems = dueItems;
}

function start(): void {
  if (started) return;
  started = true;
  pruneCopies();
  if (ctx.session) startAsk();
  setEnv({
    data: currentData,
    write: writeMoney,
    state: () => S,
    refresh,
    planner: (name, ...args) => { if (name === "go") go(String(args[0])); },
  });
  ensureLayer();
  ensureBox();
  ctx.store!.subscribe(onStoreChange);
  if (config().emulators || (window as unknown as { AV_TEST?: boolean }).AV_TEST) testHooks();
  // Carry-overs, card EMIs due by today and this month's snapshot, made once when Money opens (then after each change).
  const firstWrites = (): void => { const ops = [...repairNames((c) => ctx.store!.all(c)), ...autoNow()]; if (ops.length) ctx.store!.writeMany(ops.map(({ c, r }) => ({ c, id: r.id, r }))); };
  // Today's official prices onto the linked holdings (at most every 3 hours), and today's due reminders on this device.
  const prices = (): void => { if (ctx.session) window.setTimeout(() => { void pxRefresh(); void maybeNotify(); forgetOthers(); forgetMail(); }, 1500); };
  // both save records by themselves, so they wait until the cloud has answered (23 Dec 2026)
  if (ctx.store!.caughtUp === false) void ctx.store!.whenCaughtUp.then(() => { firstWrites(); refresh(); prices(); }); else { firstWrites(); prices(); }
  onSheet((open) => { document.body.classList.toggle("msheet", open); });
  // Help's buttons in Money: the Get started list and Regular's starters
  setHelpGo((k) => {
    if (k === "add") return addTxn();
    if (k === "hidestart") { hideStart(); document.getElementById("getStarted")?.remove(); return; }
    if (k === "regular" || k === "cashflow") { S.planTab = k; return go("plan"); }
    if (k === "accounts") { S.accTab = "banks"; return go("accounts"); }
    if (k.startsWith("rec:")) return recForm(starterRec(currentData(), +k.slice(4)));
  });
  // The Android app: Back closes an open sheet first; bills, EMIs and card dues as phone notifications.
  onBackClose(() => { if (!sheetOpen()) return false; closeModal(); return true; });
  // …then a level open inside a page (Insights › Tax › Deductions)
  onBackClose(() => shown && location.hash.startsWith("#/money/") && stepUp());
  setReminderSource("money", () => phoneReminders(dueItems()));
  scheduleReminders(1000);
}

/** For other areas (Household): Money's data and writer, ready without opening the Money tab. */
export function startMoney(): void { if (ctx.store) start(); }
export const moneyWrite = (ops: MoneyWrite[]): void => writeMoney(ops);
export const moneyNow = () => currentData();
/** Draws the open Money page again (other areas whose blocks show on it, like shared loans). */
export const moneyRefresh = (): void => refresh();

const SUBICON: Record<string, string> = {
  home: "M4 11l8-7 8 7v9H4z", activity: "M5 7h14M5 12h14M5 17h9", plan: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4",
  accounts: "M3 10l9-6 9 6M5 10v9M19 10v9M9 10v9M15 10v9M3 21h18", insights: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  advisor: "M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z", more: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3",
};
const sub = ([id, label]: [string, string]) => ({ id, label, icon: SUBICON[id] ?? "", href: `#/money/${id}` });
export const money: Module = {
  id: "money",
  label: "Money",
  icon: ICON,
  // a laptop's tabs have Pay by Tuesday too (on a phone it opens from Money's first page)
  subs: () => { const t = SUBTABS.map(sub); return [t[0]!, { ...sub(["tue", "Pay by Tuesday"]), icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2" }, { ...t[1]!, label: "Entries" }, ...t.slice(2)]; },
  sub: () => (S.view === "tue" && window.matchMedia("(min-width:900px)").matches ? "tue" : tabOf(S.view)),
  // Money settings (#/money/more) is a Settings page: More lit, back arrow to Settings, its own title, no Money tabs
  place: () => (S.view === "more" ? "more" : "money"),
  spot: () => moneySpot(S.view, String(S.accTab || prefGet("accTab", "overview")), String(S.insTab || "month")),
  // a loan, card or other page opened from Accounts has its own name and the header's back arrow (23 Dec 2026)
  // a level open inside a page (Insights › Tax › Deductions) has the arrow too, back to the page (29 Dec 2026); every other
  // page that isn't one of Money's tabs goes back to the tab it's under (Your advisor to Insights), in both looks
  back: () => (level() ? `#/money/${S.view}` : S.view === "more" ? (morePart() ? "#/money/more" : "#/settings") : S.view === "prop" ? "#/money/props" : S.view === "account" ? "#/money/banks" : S.view === "bigbills" ? "#/money/plan" : S.view === "updates" ? "#/money/invest" : S.view === "npsyears" ? "#/money/nps" : S.view === "vestedwal" || S.view === "induswal" || S.view === "usca" ? usBack(S.view) : S.view === "uscap" ? "#/money/usca" : S.view === "kitemoney" || S.view === "kiteold" || S.view === "kitediv" || S.view === "kiteadded" || S.view === "kitelinks" ? "#/money/kite" : S.view === "kitepath" ? `#/money/${S.gHold ? "gainhold" : "kitelinks"}` : EPFTAX_UP[S.view] ? `#/money/${EPFTAX_UP[S.view]}` : TAX_UP[S.view] ? `#/money/${TAX_UP[S.view]}` : S.view === "gainhold" && S.ghUp ? `#/money/${String(S.ghUp)}` : GAIN_UP[S.view] ? `#/money/${GAIN_UP[S.view] === "accounts" && S.gainUp ? String(S.gainUp) : GAIN_UP[S.view]}` : BANK_UP[S.view] ? `#/money/${BANK_UP[S.view]}` : inner() ? "#/money/accounts" : !SUBTABS.some(([id]) => id === S.view) ? `#/money/${tabOf(S.view)}` : ""),
  // a level, and the pages that sit under a tab like one of its own (Your advisor, Pay by Tuesday), keep Money's tabs
  keepTabs: () => !!level() || S.view === "advisor" || S.view === "tue",
  // the arrow steps back through the browser's history when that's where it goes, so Back and the arrow agree
  up: () => {
    if (level()) { if (hist()?.mvLevel) history.back(); else stepUp(); return true; }
    const to = money.back?.() ?? "";
    if (to && hist()?.mvFrom === to) { history.back(); return true; }
    return false;
  },
  title: () => (S.view === "more" ? (isNew() ? MORE_NEW[morePart()] : "") || (MORE_TITLE[morePart()] ?? (isNew() ? "Money setup" : "Money settings")) : innerName() || levelName() || (isNew() && S.view === "advisor" ? "Advisor" : "") || SUN_TITLE[S.view] || "Money"),
  render(root) {
    const s = ctx.store;
    if (!s) {
      root.innerHTML = html`<section class="card"><h2>Money</h2><p>Your money planner opens here once the app is unlocked.</p></section>`;
      return;
    }
    let meta = s.get(META, "money");
    // One version behind: the new money fields are converted where they are (no import needed).
    if (meta && meta.amounts !== AMOUNTS_VERSION) { const up = upgradeWrites(meta, (c) => s.all(c)); if (up) { s.writeMany(up.ops); meta = up.meta; } }
    // a new user: set up Money (the main account and starting categories)
    if (!meta) { freshPage(root, () => money.render(root)); return; }
    if (meta.amounts !== AMOUNTS_VERSION) {
      root.innerHTML = html`<section class="card"><h2>Money is updating</h2>
        <p>This version stores a few more amounts in paise and couldn't convert them here. Close the app and open it again; if this stays, tell us from Help.</p></section>`;
      return;
    }
    const want = hist()?.at ?? location.hash.split("/")[2];
    root.innerHTML = html`    <button class="fab" id="moneyAdd" type="button" aria-label="Add transaction">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>`;
    // + : the add form, into the main account, from every money page.
    root.querySelector("#moneyAdd")!.addEventListener("click", () => addTxn());
    start();
    // the bottom bar's Money (#/money) never reopens Money settings: that's a Settings page (owner, 10 Dec 2026)
    // a link or the tab opens the first page of a second row; Back returns to the one that was open
    const fresh = byLink() && isNew();
    if (fresh && want === "plan") S.planTab = "month"; if (fresh && want === "insights") S.insTab = "month";
    go(want ? want : S.view === "more" ? "home" : S.view);
  },
};

/** The Add transaction form, into the main account (Money's + and Today's +). */
export function addTxn(type?: "expense" | "income" | "transfer"): void {
  txnForm({}, { ...(type ? { type } : {}), accountId: mainAcc(currentData())?.id || currentData().live("accounts")[0]?.id });
}

/** Called by the shell when another tab is shown. */
export function hideMoney(): void {
  if (box) box.hidden = true;
  shown = false;
}

/** The pages inside Plan, Accounts and Insights, in the order of their buttons, and where each keeps the one shown. */
const STOPS: Record<string, { key: "planTab" | "accTab" | "insTab"; ids: string[] }> = {
  plan: { key: "planTab", ids: ["month", "regular", "cashflow", "goals"] },
  accounts: { key: "accTab", ids: ACC_TABS.map(([id]) => id) },
  insights: { key: "insTab", ids: ["month", "trends", "year", "tax", "home"] },
};
const setInner = (view: string, id: string): void => { const x = STOPS[view]; if (!x) return; S[x.key] = id; if (x.key === "accTab") prefSet("accTab", id); };
/** In the new design a swipe stays in its place: Money's pages, or Wealth's. */
const at = (view: string, ...ids: string[]): { view: string; inner?: string }[] => (ids.length ? ids.map((inner) => ({ view, inner })) : [{ view }]);
const NEW_STOPS = [[...at("home"), ...at("activity"), ...at("plan", "month", "regular", "cashflow", "goals"), ...at("accounts", "banks"), ...at("insights", "month", "trends", "year", "home")], [...at("accounts", "overview", "invest", "loans", "props"), ...at("insights", "tax")]];
/** One swipe on from here (dir 1: the next, -1: the one before): the next page inside, then the next tab, from its first (or last) page inside. */
function nextStop(dir: 1 | -1): { view: string; inner?: string } | null {
  if (isNew()) { const here = (x: { view: string; inner?: string }): boolean => x.view === S.view && (!x.inner || x.inner === String(S[STOPS[x.view]!.key] || STOPS[x.view]!.ids[0])); const l = NEW_STOPS.find((p) => p.some(here)); return l?.[l.findIndex(here) + dir] ?? null; }
  const order = SUBTABS.map(([id]) => id), x = STOPS[S.view];
  if (x) { const i = x.ids.indexOf(String(S[x.key] || x.ids[0])), n = i < 0 ? undefined : x.ids[i + dir]; if (n) return { view: S.view, inner: n }; }
  const v = order[order.indexOf(S.view) + dir]; if (!v) return null;
  const y = STOPS[v]; return { view: v, ...(y ? { inner: dir > 0 ? y.ids[0]! : y.ids[y.ids.length - 1]! } : {}) };
}
/**
 * Swipe in Money (approved, 16 Dec 2026; through the pages inside a tab: 24 Dec 2026): left for the next page, right for the one
 * before. Plan's Month, Regular, Cash flow and Goals come one after the other, then Accounts, and so on (`nextStop`); on the row of
 * tabs itself a swipe goes a whole tab. The page follows the finger and settles; past a quarter of the width (or a quick
 * flick) it moves on. Not when the touch starts on something that scrolls sideways itself (charts, wide tables, chips),
 * on a field, or while a sheet is open; at the first and last page it only gives a little.
 */
function swipeTabs(b: HTMLElement): void {
  let x0 = 0, y0 = 0, t0 = 0, dx = 0, on = false, dead = true;
  const order = SUBTABS.map(([id]) => id);
  const view = (): HTMLElement | null => b.querySelector<HTMLElement>("#view");
  const sideways = (t: EventTarget | null): boolean => {
    for (let e = t as HTMLElement | null; e && e !== b; e = e.parentElement) {
      if (e.matches("input, textarea, select, [contenteditable], canvas, .nosw")) return true;
      const ox = getComputedStyle(e).overflowX;
      if ((ox === "auto" || ox === "scroll") && e.scrollWidth > e.clientWidth + 2) return true;
    }
    return false;
  };
  b.addEventListener("touchstart", (e) => {
    const p = e.touches[0];
    dead = !p || e.touches.length > 1 || !order.includes(S.view) || !!document.querySelector("#mvLayer #modal .scrim") || sideways(e.target);
    on = false; dx = 0;
    if (p) { x0 = p.clientX; y0 = p.clientY; t0 = Date.now(); }
  }, { passive: true });
  b.addEventListener("touchmove", (e) => {
    const p = e.touches[0]; if (dead || !p) return;
    const mx = p.clientX - x0, my = p.clientY - y0;
    if (!on) { if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.5) on = true; else { if (Math.abs(my) > 12) dead = true; return; } }
    e.preventDefault();
    const edge = !nextStop(mx < 0 ? 1 : -1);
    dx = edge ? mx / 4 : mx;
    const v = view(); if (v) { v.style.transition = "none"; v.style.transform = `translateX(${dx}px)`; v.style.opacity = String(1 - Math.min(0.35, Math.abs(dx) / b.clientWidth)); }
  }, { passive: false });
  const settle = (v: HTMLElement): void => { v.style.transition = "transform .18s ease-out, opacity .18s"; v.style.transform = ""; v.style.opacity = ""; };
  const end = (): void => {
    if (!on) return; on = false;
    const v = view(); if (!v) return;
    const dir = dx < 0 ? 1 : -1, next = nextStop(dir), w = b.clientWidth;
    const fast = Math.abs(dx) / Math.max(1, Date.now() - t0) > 0.5 && Math.abs(dx) > 40;
    if (!next || !(Math.abs(dx) > w * 0.25 || fast)) { settle(v); return; }
    v.style.transition = "transform .15s ease-in, opacity .15s"; v.style.transform = `translateX(${-dir * w}px)`; v.style.opacity = "0";
    setTimeout(() => {
      if (next.inner) setInner(next.view, next.inner);
      // in the new design each page has its own address, so the lit tab follows
      const to = !isNew() ? "" : next.view === "accounts" ? (next.inner === "overview" ? "wealth" : next.inner ?? "") : next.view === "insights" && next.inner === "tax" ? "taxes" : next.view;
      if (to && location.hash !== `#/money/${to}`) { scrolls.set(next.view, 0); location.hash = `#/money/${to}`; }
      else if (next.view === S.view) { refresh(); b.scrollTop = 0; } else { scrolls.set(next.view, 0); location.hash = `#/money/${next.view}`; }
      requestAnimationFrame(() => { const n = view(); if (!n) return; n.style.transition = "none"; n.style.transform = `translateX(${dir * w * 0.3}px)`; n.style.opacity = "0"; requestAnimationFrame(() => settle(n)); });
    }, 150);
  };
  // on the row of tabs: a whole tab at a time, on the page inside it that was open
  let bx = 0, by = 0; const bar = document.getElementById("subnav");
  bar?.addEventListener("touchstart", (e) => { const p = e.touches[0]; bx = p?.clientX ?? 0; by = p?.clientY ?? 0; }, { passive: true });
  bar?.addEventListener("touchend", (e) => {
    const p = e.changedTouches[0]; if (!p || isNew() || document.body.dataset.mod !== "money") return;
    const mx = p.clientX - bx, i = order.indexOf(S.view), v = i < 0 ? undefined : order[i + (mx < 0 ? 1 : -1)];
    if (v && Math.abs(mx) > 40 && Math.abs(mx) > Math.abs(p.clientY - by) * 1.5) location.hash = `#/money/${v}`;
  });
  b.addEventListener("touchend", end); b.addEventListener("touchcancel", () => { if (on) { on = false; const v = view(); if (v) settle(v); } });
}
