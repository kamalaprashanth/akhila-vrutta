/**
 * Get help from Claude (approved mockups, 27 Dec 2026): on the website, for the owner. A statement is read in the browser, the
 * details the owner types (and what the app finds) are hidden, and a new Excel file with only the lines comes out; the Money copy
 * hides the same. Nothing is sent from here. The file Claude gives back is shown, checked against the banks, then saved with Undo.
 * What's typed stays in memory only. Rules: calc/hidewords.ts; the copy and the way back: calc/claudefile.ts.
 */
import { isOwner } from "../../../core/ai.ts";
import { ctx } from "../../../core/app.ts";
import { esc } from "../../../core/dom.ts";
import { isNative } from "../../../core/native.ts";
import type { Account } from "../calc/accounts.ts";
import { undoOps, type BTxn } from "../calc/bankmatch.ts";
import { joinLines, readPdf, readSheet, type Line } from "../calc/bankread.ts";
import { copyFor, helpOf, helpRec, readBack, settleBack, writesFor, type Back, type Change, type Kind, type Result } from "../calc/claudefile.ts";
import { num, type MoneyData, type Rec } from "../calc/data.ts";
import { count, hideAll, Hider, newRules, otherSide, visible, type Rules, type Who } from "../calc/hidewords.ts";
import { fyOf } from "../calc/invest.ts";
import { catName, fmtD } from "../calc/plan.ts";
import { statementRows } from "../ui/bankfile.ts";
import { saveFile } from "../ui/dataio.ts";
import { E } from "../ui/env.ts";
import { askConfirm, closeModal, field, openSheet, toast } from "../ui/kit.ts";
import { XL } from "../ui/xlsxw.ts";
import { moneyP } from "./txlist.ts";
import type { Page, PageHost } from "./pages.ts";

export const CL_UP: Record<string, string> = { claude: "bank", clhide: "claude", cllook: "clhide", clcopy: "claude", clback: "claude", clall: "clback" };
export const CL_NAMES: Record<string, string> = { claude: "Get help from Claude", clhide: "What to hide", cllook: "Check the lines", clcopy: "Money copy", clback: "Claude's changes", clall: "Each change" };
/** The website only, and only the owner (test pages have no account). */
const allowed = (): boolean => !isNative() && (!ctx.session || isOwner());
const chev = '<span class="chev" aria-hidden="true"></span>';
const row = (t: string, s: string, v = "", go = ""): string => `<div class="row ${go ? "tap" : ""}" ${go ? `data-go="${go}" role="button" tabindex="0"` : ""}><div class="main"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ""}</div>${v ? `<div class="amt">${v}</div>` : ""}${go ? chev : ""}</div>`;
const head = (t: string): string => `<div class="sh"><h3 aria-level="2">${t}</h3></div>`;
/** The line on Match with bank that opens it. */
export const helpLine = (): string => (allowed() ? `<div class="list">${row("Get help from Claude", "Share a statement and your entries with the private details hidden", "", "claude")}</div>` : "");

interface Doc { acc: string; lines: Line[]; text: string; names: string[]; gap: string; broken: number }
interface Mem { rules: Rules; doc: Doc | null; back: { j: unknown; name: string } | null; more: Record<string, boolean> }
const blank = (): Mem => ({ rules: newRules(), doc: null, back: null, more: {} });
let M = blank(), store0: unknown = null;
type Named = Rec & { name?: string };
const accName = (d: MoneyData, id: string): string => String(d.byId<Named>("accounts", id)?.name ?? "Account");
const start = (d: MoneyData): string => `${fyOf(d.today)}-04-01`;
const copyWho = (w: Who): Who => ({ people: [...w.people], firms: [...w.firms] });

/* ---------- the result, worked out once per change ---------- */
let memo: { key: string; lines: Line[]; out: string[]; who: Who; names: [string, boolean][]; seen: [string, number][] } | null = null;
function result(d: MoneyData, x: Doc): NonNullable<typeof memo> {
  const who0 = helpOf(d).who, key = JSON.stringify([M.rules, who0]); if (memo && memo.key === key && memo.lines === x.lines) return memo;
  const who = copyWho(who0), h = new Hider(M.rules, who), out = hideAll(h, x.lines.map((l) => l.text));
  // the names found as people in this file, and whether they're hidden now
  const plain = new Hider({ ...M.rules, show: [] }, { people: [], firms: [] }), names = new Map<string, boolean>();
  if (M.rules.people) for (const l of x.lines) { plain.line(l.text); const o = otherSide(l.text); if (o && o.kind !== "shop") names.set(o.name.toUpperCase(), !h.shown(o.name)); }
  for (const n of [...names.keys()]) if (M.rules.words.some((w) => count(w, n))) names.delete(n);
  return (memo = { key, lines: x.lines, out, who, names: [...names], seen: visible(out) });
}

/* ---------- pages ---------- */
const FILES = ".pdf,.xls,.xlsx,.csv,.txt,.tsv,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const pick = (id: string, label: string, accept: string, pri = true): string => `<label class="btn ${pri ? "pri" : ""}" for="${id}" tabindex="0" role="button">${label}</label><input type="file" id="${id}" accept="${accept}" ${id === "clFile" ? "multiple" : ""} hidden>`;
function startHtml(d: MoneyData): string {
  const done = d.byId<Rec & { was?: string }>("settings", "claudedone"), banks = Object.entries(helpOf(d).banks).filter(([a]) => d.byId("accounts", a));
  return `<div class="card"><b>1. Hide details in your statements</b><p class="cnote">You get a new Excel file for each bank, from ${fmtD(d, start(d))} on.</p><div class="btns">${pick("clFile", "Choose a statement", FILES)}${M.doc ? '<button class="btn" type="button" data-go="clhide">Go on with the last one</button>' : ""}</div></div>
    <div class="card"><b>2. Download your Money copy</b><p class="cnote">Your entries, with the same details hidden.</p><div class="btns"><button class="btn" type="button" data-go="clcopy">Money copy</button></div></div>
    <div class="card"><b>3. Open the file Claude gives back</b><p class="cnote">See every change before you save.</p><div class="btns">${pick("clBack", "Open the file", ".json,application/json", false)}${done && !done.deleted ? '<button class="btn" type="button" data-cl="undo">Undo the last save</button>' : ""}</div></div>
    ${banks.length ? `${head("Statements made")}<div class="list">${banks.map(([a, b]) => row(esc(accName(d, a)), `Up to ${fmtD(d, b.to)}`, moneyP(b.bal))).join("")}</div>` : ""}
    <div class="card"><b>Nothing is sent from here</b><p class="cnote">Your statement is read in this browser. You download the files and share them in Claude yourself.</p></div>`;
}
const wordBox = (): string => `<div class="clw f"><input id="f_clw" type="text" aria-label="Name, account number or phone to hide" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" placeholder="Name or number to hide"><button class="btn" type="button" data-cl="add">Add</button></div>`;
const tick = (k: "ids" | "refs" | "people", t: string, s: string): string => `<label class="opt"><input type="checkbox" id="clr_${k}" ${M.rules[k] ? "checked" : ""}><div><b>${t}</b><span>${s}</span></div></label>`;
function hideHtml(d: MoneyData, x: Doc): string {
  const all = x.lines.map((l) => l.text).join("\n"), B = d.live<Account & { hidden?: boolean }>("accounts").filter((a) => a.type === "bank" || a.type === "wallet");
  const says = (w: string): string => { const n = count(w, all); return n ? `Found ${n} time${n === 1 ? "" : "s"}` : count(w, x.text) ? "Only outside the entries, so it's left out already" : '<span class="gwarn">Not found. Check the spelling</span>'; };
  return `<div class="card"><b>${x.lines.length} lines, ${fmtD(d, x.lines[0]!.d)} to ${fmtD(d, x.lines[x.lines.length - 1]!.d)}</b>${x.gap ? `<p class="cnote gwarn">Some days before ${fmtD(d, x.gap)} are missing. Add the file that covers them.</p>` : ""}${x.broken ? `<p class="cnote gwarn">The balance doesn't follow on ${x.broken} line${x.broken === 1 ? "" : "s"}. The bank's Excel or CSV file may read better.</p>` : ""}<div class="f"><label for="clAcc">Which account is it?</label><select id="clAcc"><option value="">Choose</option>${B.map((a) => `<option value="${esc(a.id)}" ${a.id === x.acc ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></div><div class="btns">${pick("clFile", "Add another file", FILES, false)}</div></div>
    ${head("Hide these words and numbers")}${M.rules.words.length ? `<div class="list">${M.rules.words.map((w, i) => `<div class="row"><div class="main"><div class="t clv">${esc(w)}</div><div class="s">${says(w)}</div></div><button class="btn sm" type="button" data-cl="del" data-i="${i}" aria-label="Remove ${esc(w)}">Remove</button></div>`).join("")}</div>` : ""}
    <div class="card">${wordBox()}<p class="cnote">Your name, your account number, anything private. A bank may write your name in more than one way: add each. Hidden in your Money copy too, and forgotten when you close this page.</p></div>
    ${head("Also hide")}<div class="card">${tick("ids", "UPI IDs and phone numbers", "Found by the app")}${tick("refs", "Reference and cheque numbers", "Found by the app")}${tick("people", "Other people's names", "Each becomes Person 1, Person 2. Your employer becomes Employer 1")}</div>
    <div class="card"><b>Always kept</b><p class="cnote">Dates, amounts and balances. Without them nothing can be matched. Everything around the lines, such as your address and customer ID, is left out.</p></div>
    <div class="btns"><button class="btn pri" type="button" data-cl="look">See the result</button></div>`;
}
const chips = (a: string[], k: string, max: number): string => `<div class="clchips">${a.slice(0, M.more[k] ? 9999 : max).join("")}${a.length > max && !M.more[k] ? `<button class="bkchip" type="button" data-cl="more" data-i="${k}">Show ${a.length - max} more</button>` : ""}</div>`;
const wordChip = ([w, n]: [string, number]): string => `<button type="button" class="bkchip" data-clhide="${esc(w)}">${esc(w)}${n > 1 ? ` · ${n}` : ""}</button>`;
const tapped = (): string => (M.rules.hide.length ? `<div class="card"><b>Hidden by you</b><p class="cnote">Tap to show it again.</p>${chips(M.rules.hide.map((w, i) => `<button type="button" class="bkchip on" data-cl="unhide" data-i="${i}">${esc(w)}</button>`), "hide", 40)}</div>` : "");
function lookHtml(d: MoneyData, x: Doc): string {
  const r = result(d, x), n = x.lines.filter((l, i) => l.text !== r.out[i]).length, max = M.more.lines ? x.lines.length : 20;
  const tokens = (t: string): string => t.split(/((?:Person|Employer) \d+|Hidden|[\p{L}\p{M}'’]{2,})/u).map((q, k) => (!(k % 2) ? esc(q) : /^((Person|Employer) \d+|Hidden)$/.test(q) ? `<mark>${esc(q)}</mark>` : `<span class="clt" data-clhide="${esc(q)}">${esc(q)}</span>`)).join("");
  return `<div class="card"><b>${x.lines.length} lines, ${n} with something hidden</b><p class="cnote">Look through the two lists below first. They cover every line.</p></div>
    ${r.names.length ? `<div class="card"><b>Hidden as people</b><p class="cnote">Is one of these a shop? Tap it to show it, so Claude can choose its category.</p>${chips(r.names.map(([nm, on]) => `<button type="button" class="bkchip ${on ? "on" : ""}" data-clwho="${esc(nm)}" aria-pressed="${on}">${esc(nm)}</button>`), "names", 30)}</div>` : ""}
    <div class="card"><b>Still readable</b><p class="cnote">Missed a name? Tap a word to hide it on every line.</p>${chips(r.seen.map(wordChip), "seen", 40)}</div>${tapped()}
    ${head("The lines")}<div class="list">${x.lines.slice(0, max).map((l, i) => `<div class="clline"><div class="bkl"><span class="s">${fmtD(d, l.d)}</span><b>${l.amt > 0 ? "+" : "−"} ${moneyP(Math.abs(l.amt))}</b></div>${l.text !== r.out[i] ? `<s class="s">${esc(l.text)}</s>` : ""}<div class="clo">${tokens(r.out[i]!)}</div></div>`).join("")}</div>${x.lines.length > max ? `<div class="btns"><button class="btn" type="button" data-cl="more" data-i="lines">Show all ${x.lines.length}</button></div>` : ""}
    <div class="btns"><button class="btn pri" type="button" data-cl="xlsx">Download Excel file</button></div><p class="note">A new file with only these lines. The original isn't inside it.</p>`;
}
const copyNow = (d: MoneyData, made: number): ReturnType<typeof copyFor> & { who: Who } => { const who = copyWho(helpOf(d).who); return { ...copyFor(d, new Hider(M.rules, who), start(d), made), who }; };
function copyHtml(d: MoneyData): string {
  const c = copyNow(d, 0), seen = visible(c.notes), n = Object.keys(helpOf(d).banks).length;
  return `${n ? "" : '<div class="card gflag"><b>Make your statements first</b><p class="cnote">People found in a statement get the same number here, so their names in your notes are hidden too.</p></div>'}
    ${head("What's in it")}<div class="list">${row(`Entries from ${fmtD(d, start(d))}`, "Date, amount, account, category and note", String(c.entries))}${row("Accounts and categories", "Names kept, numbers taken out")}${row("Loans", "Only their names. People are hidden")}</div>
    <div class="card"><b>What's left out</b><p class="cnote">Documents, photos, passwords, PAN and other ID numbers, investments' values, and everything outside Money.</p></div>
    ${head("Hide these words and numbers")}${M.rules.words.length ? `<div class="list">${M.rules.words.map((w, i) => `<div class="row"><div class="main"><div class="t clv">${esc(w)}</div></div><button class="btn sm" type="button" data-cl="del" data-i="${i}" aria-label="Remove ${esc(w)}">Remove</button></div>`).join("")}</div>` : ""}<div class="card">${wordBox()}</div>
    ${seen.length ? `<div class="card"><b>Still readable in your notes</b><p class="cnote">Tap a word to hide it everywhere.</p>${chips(seen.map(wordChip), "notes", 40)}</div>` : ""}${tapped()}
    <div class="card gtips"><b>Same names in both files</b><p>Person 1 in the statement is Person 1 here. Only your account knows who that is.</p></div>
    <div class="btns"><button class="btn pri" type="button" data-cl="json">Download Money copy</button></div>`;
}
const KINDS: [Kind, string][] = [["split", "Split to match the bank"], ["amount", "Amounts corrected"], ["add", "Missing entries added"], ["category", "Categories changed"], ["other", "Dates, notes or accounts changed"], ["remove", "Doubles removed"]];
let backMemo: { d: MoneyData; j: unknown; B: Back; R: Result } | null = null;
function backNow(d: MoneyData): NonNullable<typeof backMemo> | string {
  const j = M.back?.j; if (!j) return "";
  if (backMemo?.d === d && backMemo.j === j) return backMemo;
  try { const h = helpOf(d), B = readBack(d, j, h.who); return (backMemo = { d, j, B, R: settleBack(d, B, h.banks) }); } catch (e) { return e instanceof Error ? e.message : "This file can't be read."; }
}
function backHtml(d: MoneyData): string {
  const x = backNow(d); if (typeof x === "string") return `<div class="card gflag"><b>${x ? esc(x) : "No file open"}</b><p class="cnote">Nothing has changed in your entries.</p><div class="btns">${pick("clBack", x ? "Open another file" : "Open the file", ".json,application/json")}</div></div>`;
  const { B, R } = x, n = B.changes.length, nU = R.use.length;
  const acc = R.accounts.map((a) => { const off = a.bank ? a.now - a.bank.bal : 0; return `<div class="row"><div class="main"><div class="t">${esc(accName(d, a.acc))}</div><div class="s">${a.bank ? (Math.abs(off) >= 1 ? `${moneyP(Math.abs(off))} ${off > 0 ? "more" : "less"} than the bank on ${fmtD(d, a.bank.to)}` : a.ok ? `Same as the bank on ${fmtD(d, a.bank.to)}` : "Waits for another account's transfer") : `No statement to check with. ${moneyP(a.was)} before`}</div></div><span class="pill ${!a.ok ? "warn" : a.bank ? "good" : "mute"}">${!a.ok ? "Check" : a.bank ? "Matches" : moneyP(a.now)}</span></div>`; }).join("");
  return `<div class="card"><b>${n} change${n === 1 ? "" : "s"}</b>${B.done ? `<p class="cnote">${B.done} more ${B.done === 1 ? "is" : "are"} already in the app.</p>` : ""}${B.newer ? `<p class="cnote">${B.newer} left out: you've changed ${B.newer === 1 ? "that entry" : "those entries"} since you made the Money copy.</p>` : ""}</div>
    ${B.bad.length ? `<div class="card gflag"><b>${B.bad.length} can't be used</b><p class="cnote">${B.bad.slice(0, 6).map(esc).join("<br>")}${B.bad.length > 6 ? `<br>and ${B.bad.length - 6} more` : ""}</p><p class="cnote">Tell Claude these lines and ask for a new file.</p></div>` : ""}
    ${n ? `<div class="list">${KINDS.map(([k, l]) => [l, B.changes.filter((c) => c.kind === k).length] as const).filter(([, c]) => c).map(([l, c]) => row(l, "", String(c))).join("")}</div><div class="btns"><button class="btn" type="button" data-go="clall">See each change</button></div>${head("Balances after this")}<div class="list">${acc}</div>` : ""}
    ${R.held.length ? `<div class="card gflag"><b>${R.held.length} held back</b><p class="cnote">They touch an account that wouldn't match its bank. They aren't saved.</p></div>` : ""}
    <div class="btns">${nU ? `<button class="btn pri" type="button" data-cl="save">Save ${nU === n ? `${n} change${n === 1 ? "" : "s"}` : `the ${nU} that match`}</button>` : ""}<button class="btn" type="button" data-cl="shut">Close without saving</button></div>
    ${nU ? '<p class="note">Real names are put back. A copy of what changes is kept first, so you can undo it in one tap.</p>' : ""}`;
}
function allHtml(d: MoneyData): string {
  const x = backNow(d); if (typeof x === "string") return backHtml(d);
  const cat = (t: BTxn): string => (t.categoryId ? catName(d, t.categoryId) : t.type === "transfer" ? `To ${accName(d, t.toAccountId ?? "")}` : ""), one = (t: BTxn): string => `<div class="bkl"><div>${fmtD(d, t.date ?? "")} · ${esc(t.note || cat(t) || "Entry")}<div class="s">${esc([accName(d, t.accountId ?? ""), cat(t)].filter(Boolean).join(" · "))}</div></div><b>${moneyP(num(t.amount))}</b></div>`;
  const on = new Set(x.R.use), max = M.more.all ? 9999 : 40, name = (c: Change): string => KINDS.find(([k]) => k === c.kind)![1];
  return x.B.changes.slice(0, max).map((c) => `<div class="card"><div class="k">${name(c)}${on.has(c) ? "" : " · held back"}</div>${c.was ? `<div class="${c.kind === "remove" ? "" : "clwas"}">${one(c.was)}</div>` : ""}${c.kind === "remove" ? "" : `<div class="bksub">${c.now.map(one).join("")}</div>`}</div>`).join("") + (x.B.changes.length > max ? `<div class="btns"><button class="btn" type="button" data-cl="more" data-i="all">Show all ${x.B.changes.length}</button></div>` : "");
}

/* ---------- files ---------- */
async function addFiles(files: File[], h: PageHost, password?: string): Promise<void> {
  const add = h.state().view === "clhide" && M.doc; let doc: Doc | null = add ? M.doc : null;
  for (const [i, f] of files.entries()) {
    toast("Reading the statement…"); let R: Awaited<ReturnType<typeof statementRows>>;
    try { R = await statementRows(f, password); } catch (e) {
      if ((e as { name?: string }).name === "PasswordException") { M.doc = doc ?? M.doc; ask(files.slice(i), h, !!password); return; }
      toast("Couldn't open this file. A password-protected Excel file has to be saved without its password first."); return;
    }
    const got = R.pdf ? readPdf(R.rows) : readSheet(R.rows), d = h.data(), from = start(d);
    if (!got.lines.length) { toast(R.rows.length ? "Its lines can't be read. Try the bank's Excel or CSV file." : "This PDF is a picture, not text. Try the bank's Excel or CSV file."); return; }
    const J = joinLines([doc?.lines ?? [], got.lines]), lines = J.lines.filter((l) => l.d >= from && l.d <= d.today);
    if (!lines.length) { toast(`There's nothing from ${fmtD(d, from)} on in this file.`); return; }
    doc = { acc: doc?.acc ?? "", lines, text: `${doc?.text ?? ""}\n${R.rows.map((r) => r.map((c) => c.v).join(" ")).join("\n")}`, names: [], gap: J.gaps.find((g) => g > from) ?? "", broken: (doc?.broken ?? 0) + got.breaks.length };
  }
  M.doc = doc; M.more = {}; toast(`${doc!.lines.length} lines read`); h.go("clhide");
}
function ask(files: File[], h: PageHost, wrong: boolean): void {
  openSheet("This PDF has a password", `<p class="note" style="margin-top:0">${wrong ? "That password didn't open it. " : ""}It's used once to open the file and isn't saved. Banks often use your customer ID, or your name and date of birth.</p>${field(["cpw", "PDF password", "password", {}])}<div class="btns"><button class="btn pri" id="sv" type="button">Open</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    const i = s.querySelector<HTMLInputElement>("#f_cpw")!; i.autocomplete = "off";
    s.querySelector<HTMLElement>("#sv")!.onclick = () => { const v = i.value; if (!v) return; closeModal(); void addFiles(files, h, v); }; s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
  });
}
const safe = (s: string): string => s.replace(/[^\p{L}\p{N} _-]+/gu, " ").replace(/\s+/g, " ").trim();
async function makeXlsx(d: MoneyData, x: Doc): Promise<void> {
  const r = result(d, x), last = x.lines[x.lines.length - 1]!, h = new Hider(M.rules, copyWho(r.who)), name = safe(h.name(accName(d, x.acc))), help = helpOf(d);
  const bytes = XL.book([{ name: "Statement", cols: [{ h: "Date", t: "d", w: 13 }, { h: "Description", w: 60 }, { h: "Money out", t: "m", w: 15 }, { h: "Money in", t: "m", w: 15 }, { h: "Balance", t: "m", w: 16 }], rows: x.lines.map((l, i) => [l.d, r.out[i], l.amt < 0 ? -l.amt / 100 : "", l.amt > 0 ? l.amt / 100 : "", l.bal === null ? "" : l.bal / 100]) }]);
  await saveFile(`Statement ${name} ${x.lines[0]!.d} to ${last.d}.xlsx`, bytes as BlobPart, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  // who the numbers stand for, and the bank's last balance, so what comes back can be checked
  if (last.bal !== null) help.banks[x.acc] = { to: last.d, bal: last.bal }; E().write([{ c: "settings", r: helpRec({ who: r.who, banks: help.banks }, Date.now()) }]);
}
function addWord(redraw: () => void): void {
  const i = document.querySelector<HTMLInputElement>("#moneyView #f_clw"), v = i?.value.trim() ?? ""; if (!v) return;
  if (!/[\p{L}\p{N}].*[\p{L}\p{N}]/u.test(v)) { toast("Type at least two letters or numbers."); return; }
  if (!M.rules.words.some((w) => w.toLowerCase() === v.toLowerCase())) M.rules = { ...M.rules, words: [...M.rules.words, v] };
  redraw(); document.querySelector<HTMLInputElement>("#moneyView #f_clw")?.focus({ preventScroll: true });
}

export const claudePage: Page = {
  html(d, h) {
    if (ctx.store !== store0) { store0 = ctx.store; M = blank(); memo = null; backMemo = null; }
    const S = h.state() as { view: string }, wrap = (x: string): string => `<div class="gpage bkpage">${x}</div>`;
    if (!allowed()) return wrap('<div class="card"><b>This is only on the website</b></div>');
    if ((S.view === "clhide" || S.view === "cllook") && !M.doc) S.view = "claude";
    return wrap(S.view === "clhide" ? hideHtml(d, M.doc!) : S.view === "cllook" ? lookHtml(d, M.doc!) : S.view === "clcopy" ? copyHtml(d) : S.view === "clback" ? backHtml(d) : S.view === "clall" ? allHtml(d) : startHtml(d));
  },
  act(el, h, redraw) {
    const a = el.dataset, d = h.data(), i = Number(a.i), cut = (l: string[]): string[] => l.filter((_, k) => k !== i);
    if (a.clhide !== undefined) { const w = a.clhide; if (!M.rules.hide.some((x) => x.toLowerCase() === w.toLowerCase())) M.rules = { ...M.rules, hide: [...M.rules.hide, w] }; redraw(); toast(`"${w}" is hidden everywhere`); return; }
    if (a.clwho !== undefined) { const w = a.clwho, on = M.rules.show.includes(w); M.rules = { ...M.rules, show: on ? M.rules.show.filter((x) => x !== w) : [...M.rules.show, w] }; redraw(); return; }
    switch (a.cl) {
      case "add": addWord(redraw); return;
      case "del": M.rules = { ...M.rules, words: cut(M.rules.words) }; redraw(); return;
      case "unhide": M.rules = { ...M.rules, hide: cut(M.rules.hide) }; redraw(); return;
      case "more": M.more = { ...M.more, [a.i!]: true }; redraw(); return;
      case "look": if (!M.doc?.acc) { toast("Choose which account it is."); document.querySelector("#moneyView #clAcc")?.scrollIntoView({ block: "center" }); return; }
        if (document.querySelector<HTMLInputElement>("#moneyView #f_clw")?.value.trim()) addWord(() => undefined); h.go("cllook"); return;
      case "xlsx": if (M.doc) void makeXlsx(d, M.doc); return;
      case "json": { if (document.querySelector<HTMLInputElement>("#moneyView #f_clw")?.value.trim()) { addWord(redraw); toast("Added. Look at the notes again, then download."); return; }
        const now = Date.now(), c = copyNow(d, now); void saveFile(`Money copy for Claude ${d.today}.json`, JSON.stringify(c.file, null, 1), "application/json"); E().write([{ c: "settings", r: helpRec({ who: c.who, banks: helpOf(d).banks }, now) }]); return; }
      case "shut": M.back = null; backMemo = null; h.go("claude"); return;
      case "save": { const x = backNow(d); if (typeof x === "string" || !x.R.use.length) return; const stamp = Date.now(), W = writesFor(d, x.R.use, stamp), left = x.R.held.length;
        E().write([...W.ops, { c: "settings", r: { id: "claudedone", stamp: String(stamp), was: JSON.stringify(W.was), add: JSON.stringify(W.add), updatedAt: stamp } as Rec }]);
        toast(left ? `Saved. ${left} held back` : "Saved"); if (!left) { M.back = null; h.go("claude"); } else redraw(); return; }
      case "undo": { const r = d.byId<Rec & { stamp?: string; was?: string; add?: string }>("settings", "claudedone"); if (!r?.was) return;
        askConfirm("Put your entries back as they were before Claude's changes were saved?", "Undo", () => { const u = undoOps(h.data(), JSON.parse(r.was!) as Rec[], JSON.parse(r.add ?? "[]") as string[], Number(r.stamp), Date.now()); E().write([...u.ops, { c: "settings", r: { id: r.id, deleted: true, updatedAt: Date.now() } as Rec }]); toast(u.kept ? `Undone, except ${u.kept} you've changed since` : "Undone"); }); return; }
    }
    return false;
  },
  change(t, h, redraw) {
    if (t.id === "clFile") { const f = [...(t.files ?? [])]; t.value = ""; if (f.length) void addFiles(f, h); return; }
    if (t.id === "clBack") { const f = t.files?.[0]; t.value = ""; if (f) void f.text().then((x) => { let j: unknown; try { j = JSON.parse(x); } catch { j = "x"; } M.back = { j, name: f.name }; backMemo = null; M.more = {}; if (h.state().view === "clback") redraw(); else h.go("clback"); }); return; }
    if (t.id === "clAcc" && M.doc) { M.doc = { ...M.doc, acc: t.value }; return; }
    if (t.id.startsWith("clr_")) { M.rules = { ...M.rules, [t.id.slice(4)]: t.checked }; }
  },
};
