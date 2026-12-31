/**
 * Match with bank (approved mockups, 27 Dec 2026): a full statement is read on this phone, every line is matched with an entry,
 * and nothing is saved until the account's balance equals the bank's. The unfinished check is kept with the other records,
 * encrypted, and dropped once saved. Sums: calc/bankmatch.ts; reading files: calc/bankread.ts and ui/bankfile.ts.
 */
import { isNew } from "../../../core/look.ts";
import { sumBy } from "../calc/lists.ts";
import { ctx } from "../../../core/app.ts";
import { esc } from "../../../core/dom.ts";
import { accEff, type Account } from "../calc/accounts.ts";
import { addAs, catFor, daysApart, learned, match, outcome, undoOps, type AddAs, type After, type BTxn, type Choices, type Kind, type Plan, type SplitP } from "../calc/bankmatch.ts";
import { at, dateAt, joinLines, readPdf, readSheet, showName, type Cols, type Field, type Line, type Row } from "../calc/bankread.ts";
import { isDividend } from "../calc/gains.ts";
import { num, type MoneyData, type Paise, type Rec } from "../calc/data.ts";
import type { Day } from "../calc/dates.ts";
import { fyOf } from "../calc/invest.ts";
import { catName, fmtD } from "../calc/plan.ts";
import { statementRows } from "../ui/bankfile.ts";
import { accOpts, askConfirm, catOpts, closeModal, field, openSheet, toast, val } from "../ui/kit.ts";
import { E, uid } from "../ui/env.ts";
import { moneyP } from "./txlist.ts";
import type { Page, PageHost } from "./pages.ts";
import { newAddStep, newBanksStep, newColsStep, newFixStep, newLoanStep, newOnlyStep, newSaveStep, newSplitStep, newSumStep, type BankRow } from "../../../orbit/match.ts";

export const BANK_UP: Record<string, string> = { bank: "accounts", bankcols: "bank", banksum: "bank", banksplit: "banksum", bankfix: "banksum", bankadd: "banksum", bankonly: "banksum", bankloan: "banksum", banksave: "banksum" };
export const BANK_NAMES: Record<string, string> = { bank: "Match with bank", bankcols: "Check the columns", banksplit: "Added as one", bankfix: "Rounded", bankadd: "Missing in the app", bankonly: "Only in the app", bankloan: "Loans and transfers", banksave: "Check and save" };
type Acc = Account & { hidden?: boolean };
interface St { view: string; bk?: string; bkMore?: Record<string, number> }
interface Draft { lines: Line[]; ch: Choices }
type DraftRec = Rec & { lines?: string; ch?: string };
type DoneRec = Rec & { to?: string; stamp?: number; was?: string; add?: string };

const signed = (p: Paise): string => `${p < -0.5 ? "−" : ""}${moneyP(Math.abs(p))}`, plus = (p: Paise): string => (p > 0 ? "+ " : p < 0 ? "− " : "") + moneyP(Math.abs(p));
const banks = (d: MoneyData): Acc[] => d.live<Acc>("accounts").filter((a) => a.type === "bank" || a.type === "wallet").sort((a, b) => Number(!!a.hidden) - Number(!!b.hidden));
const head = (t: string): string => `<div class="sh"><h3 aria-level="2">${t}</h3></div>`;
const start = (d: MoneyData): Day => `${fyOf(d.today)}-04-01`;
const chev = '<span class="chev" aria-hidden="true"></span>';
const row = (t: string, s: string, v: string, attr = ""): string => `<div class="row ${attr ? "tap" : ""}" ${attr ? `${attr} role="button" tabindex="0"` : ""}><div class="main"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ""}</div><div class="amt">${v}</div>${attr ? chev : ""}</div>`;

/* ---------- the unfinished check ---------- */
const drafts = new Map<string, Draft>(); let store0: unknown = null, timer = 0;
/** Another person signed in on this device: nothing of the last one's stays in memory. */
const forgetBank = (store: unknown): void => { if (store !== store0) { drafts.clear(); store0 = store; pend = null; window.clearTimeout(timer); } };
function draft(d: MoneyData, acc: string): Draft | null {
  const m = drafts.get(acc); if (m) return m;
  const r = d.byId<DraftRec>("settings", `bankdraft:${acc}`); if (!r || r.deleted || !r.lines) return null;
  try { const x: Draft = { lines: JSON.parse(r.lines) as Line[], ch: JSON.parse(r.ch ?? "{}") as Choices }; drafts.set(acc, x); return x; } catch { return null; }
}
const draftRec = (acc: string, x: Draft): DraftRec => ({ id: `bankdraft:${acc}`, lines: JSON.stringify(x.lines), ch: JSON.stringify(x.ch), updatedAt: Date.now() } as DraftRec);
/** Kept a moment after the last tap, so a check can go on after the app locks. */
function keep(acc: string, x: Draft, now = false): void { drafts.set(acc, x); window.clearTimeout(timer); const go = (): void => { if (drafts.get(acc) === x) E().write([{ c: "settings", r: draftRec(acc, x) }]); }; if (now) go(); else timer = window.setTimeout(go, 1500); }
let memo: { d: MoneyData; key: string; P: Plan; O: After } | null = null;
function work(d: MoneyData, acc: string): { x: Draft; P: Plan; O: After } | null {
  const x = draft(d, acc); if (!x) return null;
  const key = `${acc}|${x.lines.length}|${JSON.stringify(x.ch)}`;
  if (!memo || memo.d !== d || memo.key !== key) { const P = match(d, acc, x.lines, x.ch); let n = 0; memo = { d, key, P, O: outcome(d, acc, P, x.ch, () => `~${n++}`, 0) }; }
  return { x, P: memo.P, O: memo.O };
}
const waiting = (P: Plan, ch: Choices): { split: number; fix: number; add: number; only: number } => ({ split: P.splits.filter((s) => !ch.split?.[s.t.id]).length, fix: ch.fixed ? 0 : P.fixes.length, add: ch.added ? 0 : P.missing.length, only: P.only.filter((t) => !ch.only?.[t.id]).length });
const total = (w: ReturnType<typeof waiting>): number => w.split + w.fix + w.add + w.only;

/** The line on Accounts › Banks that opens it. */
export const bankLine = (d: MoneyData): string => (banks(d).length ? `<div class="list ginv"><div class="row tap" data-go="bank" role="button" tabindex="0"><div class="main"><div class="t">Match with bank statement</div><div class="s">Check every entry against the bank, line by line</div></div>${chev}</div></div>` : "");

/* ---------- pages ---------- */
function banksHtml(d: MoneyData, S: St): string {
  const B = banks(d); if (!B.length) return '<div class="list"><div class="empty">Add your bank accounts first, under Accounts.</div></div>';
  const cur = S.bk && B.some((a) => a.id === S.bk) ? S.bk : undefined;
  if (isNew()) {
    const one1 = (a: Acc): BankRow => { const x = work2(d, a.id), dn = d.byId<DoneRec>("settings", `bankdone:${a.id}`), n = x ? total(waiting(x.P, x.x.ch)) : 0, L = x?.P.lines, base = { id: a.id, name: String(a.name ?? ""), hidden: !!a.hidden };
      return x && L?.length ? { ...base, says: `${fmtD(d, L[0]!.d)} to ${fmtD(d, L[L.length - 1]!.d)}`, state: n ? "todo" : "ready", tag: n ? `${n} to check` : "Ready to save" } : dn && !dn.deleted ? { ...base, says: `Last matched up to ${fmtD(d, String(dn.to))}`, state: "done", tag: "" } : { ...base, says: "No statement yet", state: "none", tag: "" }; };
    const R = B.map(one1), has1 = !!(cur && draft(d, cur)), dn = cur ? d.byId<DoneRec>("settings", `bankdone:${cur}`) : undefined;
    return newBanksStep({ rows: R, cur: R.find((r) => r.id === cur) ?? null, from: fmtD(d, start(d)), has: has1, undo: !!(dn && !dn.deleted && dn.was), file: `<label class="${has1 ? "o-ob" : "o-gold"}" for="bkFile" tabindex="0" role="button">${has1 ? "Add another file" : "Choose a file"}</label><input type="file" id="bkFile" accept="${FILES}" multiple hidden>` });
  }
  const rowOf = (a: Acc): string => {
    const x = work2(d, a.id), done = d.byId<DoneRec>("settings", `bankdone:${a.id}`), n = x ? total(waiting(x.P, x.x.ch)) : 0, last = x?.P.lines;
    const [s, c, p] = x && last?.length ? [`${fmtD(d, last[0]!.d)} to ${fmtD(d, last[last.length - 1]!.d)}`, "warn", n ? `${n} to check` : "Ready to save"] : done && !done.deleted ? [`Matched up to ${fmtD(d, String(done.to))}`, "good", "Done"] : ["No statement yet", "mute", "Start"];
    return `<div class="row tap" data-bkacc="${esc(a.id)}" role="button" tabindex="0"><div class="main"><div class="t">${esc(a.name)}${a.hidden ? ' <span class="chip mute">Hidden</span>' : ""}</div><div class="s">${s}</div></div><span class="pill ${c}">${p}</span></div>`;
  }, a = cur ? d.byId<Acc>("accounts", cur) : undefined, done = cur ? d.byId<DoneRec>("settings", `bankdone:${cur}`) : undefined, has = cur ? draft(d, cur) : null;
  // in the new design the bank picked comes first, and hidden ones fold
  const hid = isNew() ? B.filter((x) => x.hidden && x.id !== cur) : [], list = B.filter((x) => !hid.includes(x)).map(rowOf).join("") + (hid.length ? `<details class="bkhid"><summary class="row tap"><div class="main"><div class="t">${hid.length} hidden account${hid.length === 1 ? "" : "s"}</div></div><span class="chev" aria-hidden="true"></span></summary>${hid.map(rowOf).join("")}</details>` : "");
  const one = `${a ? `<div class="card"><b>${esc(a.name)}'s statement</b><p class="cnote">PDF, Excel or CSV, from ${fmtD(d, start(d))}. More than one file is fine. If two files overlap, the same line is counted once.</p><div class="btns"><label class="btn pri" for="bkFile" tabindex="0" role="button">${has ? "Add another file" : "Choose a file"}</label><input type="file" id="bkFile" accept=".pdf,.xls,.xlsx,.csv,.txt,.tsv,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" multiple hidden>${has ? '<button class="btn" type="button" data-go="banksum">Go on checking</button><button class="btn danger" type="button" data-bk="drop">Start again</button>' : ""}${done && !done.deleted && done.was ? '<button class="btn" type="button" data-bk="undo">Undo the last save</button>' : ""}</div></div>` : '<p class="note">Tap a bank to add its statement. Had an account that\'s closed? Add it under Accounts first, so its interest is counted.</p>'}`;
  return `${isNew() && a ? one : ""}${head("Your banks")}<div class="list">${list}</div>
    ${isNew() && a ? "" : one}
    <div class="card"><b>The file stays on your phone</b><p class="cnote">It's read here and isn't uploaded. While you're checking, its lines are kept with your other records, encrypted, and removed once you save.</p></div>`;
}
const FILES = ".pdf,.xls,.xlsx,.csv,.txt,.tsv,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** How far the app is from the bank with what's chosen so far; null: the statement has no balance, or it's from before the account starts. */
const offBy = (O: After): Paise | null => (O.bank === null || O.older ? null : O.bank - O.after);
const nameOf = (d: MoneyData, t: BTxn): string => String(t.note || (t.type === "investment" ? t.instrument : t.type === "transfer" ? "Transfer" : t.type === "loan" ? "Loan payment" : catName(d, t.categoryId)) || "Entry");
const work2 = (d: MoneyData, acc: string): ReturnType<typeof work> => { const k = memo, r = work(d, acc); if (k) memo = k; return r; };

function sumHtml(d: MoneyData, acc: string, x: Draft, P: Plan, O: After): string {
  const w = waiting(P, x.ch), n = P.lines.length, inSplit = P.splits.reduce((a, s) => a + s.ks.length, 0), done = P.same.size + P.group.reduce((a, g) => a + g.ks.length, 0), st = (left: number, all: number): string => (left ? `${left}` : all ? "✓" : "0");
  const cl = P.splits.filter((s) => s.clear && !x.ch.split?.[s.t.id]).length + (x.ch.fixed ? 0 : P.fixes.length), kinds = d.live<Rec & { name?: string }>("categories"), isC = (id: string | undefined, re: RegExp): boolean => re.test(String(kinds.find((c) => c.id === id)?.name ?? "")), found = (f: (t: BTxn) => boolean): number => [...P.same.values()].filter((ts) => ts.some(f)).length;
  const miss = P.missing.map((l) => addAs(d, acc, P, l, x.ch)), tax: [string, number, number][] = [["Interest", found((t) => t.type === "income" && isC(t.categoryId, /interest/i) && !isDividend(d, t)), miss.filter((a) => a.kind === "income" && isC(a.cat, /interest/i)).length], ["Salary", found((t) => t.type === "income" && isC(t.categoryId, /salary/i)), miss.filter((a) => a.kind === "income" && isC(a.cat, /salary/i)).length], ["Dividends", found((t) => t.type === "income" && isDividend(d, t)), miss.filter((a) => a.kind === "income" && isC(a.cat, /dividend/i) && !isC(a.cat, /interest/i)).length], ["Investments", found((t) => t.type === "investment"), 0]];
  if (isNew()) return newSumStep({ n, done, from: fmtD(d, P.lines[0]!.d), to: fmtD(d, P.lines[n - 1]!.d), same: done, clear: cl, left: total(w), diff: offBy(O), older: O.older, tax: tax.filter(([, a, b]) => a + b).map(([t, a, b]) => [t, `${a} matched${b ? `, ${b} missing` : ""}`]),
    rows: [{ name: "Added as one", says: P.splits.length ? `${P.splits.length} of your entries cover ${inSplit} lines` : "None", left: w.split, all: P.splits.length, go: P.splits.length ? "banksplit" : "", pic: ["copy", "blue"] }, { name: "Rounded", says: P.fixes.length ? "A small difference in amount or date" : "None", left: w.fix, all: P.fixes.length, go: P.fixes.length ? "bankfix" : "", pic: ["wrench", "amber"] }, { name: "Missing in the app", says: P.missing.length ? "At the bank, with no entry" : "None", left: w.add, all: P.missing.length, go: P.missing.length ? "bankadd" : "", pic: ["plus", "aqua"] }, { name: "Only in the app", says: P.only.length ? "Doubles, cash or another bank" : "None", left: w.only, all: P.only.length, go: P.only.length ? "bankonly" : "", pic: ["noent", "pink"] }, { name: "Loans and transfers", says: "Linked, and left as they are", left: 0, all: 0, go: "bankloan", pic: ["bank", "blue"] }] });
  return `<div class="card"><b>${n} lines in your statement</b><div class="bar gbar" role="img" aria-label="${done} of ${n} matched"><i style="width:${(done / n * 100).toFixed(1)}%;background:var(--good)"></i></div><div class="s">${fmtD(d, P.lines[0]!.d)} to ${fmtD(d, P.lines[n - 1]!.d)}</div></div>
    <div class="list">${row("Matched already", "Same amount, within 3 days", String(done))}${row("Added as one", `${P.splits.length} of your entries cover ${inSplit} lines`, st(w.split, P.splits.length), P.splits.length ? 'data-go="banksplit"' : "")}${row("Rounded", "A small difference in amount or date", st(w.fix, P.fixes.length), P.fixes.length ? 'data-go="bankfix"' : "")}${row("Missing in the app", "", st(w.add, P.missing.length), P.missing.length ? 'data-go="bankadd"' : "")}${row("Only in the app", "Doubles, cash or another bank", st(w.only, P.only.length), P.only.length ? 'data-go="bankonly"' : "")}${row("Loans and transfers", "Linked, and left as they are", "", 'data-go="bankloan"')}</div>
    <div class="btns">${total(w) ? `<button class="btn pri" type="button" data-bk="next">Check them one by one</button>${cl ? `<button class="btn" type="button" data-bk="clear">Accept ${cl} clear match${cl === 1 ? "" : "es"}</button>` : ""}` : ""}<button class="btn ${total(w) ? "" : "pri"}" type="button" data-go="banksave">Check and save</button></div>
    ${tax.some(([, a, b]) => a + b) ? `${head("For your tax")}<div class="list">${tax.filter(([, a, b]) => a + b).map(([t, a, b]) => row(t, `${a} matched${b ? `, ${b} missing` : ""}`, "")).join("")}</div>` : ""}${O.older ? `<p class="note">These lines are from before the app's balance for this account starts. Correcting them changes your reports and tax, not your balance.</p>` : ""}`;
}
const chip = (label: string, attr: string): string => `<button type="button" class="bkchip" ${attr}>${esc(label)}</button>`;
const lineRow = (d: MoneyData, l: Line, extra = ""): string => `<div class="bkl"><div><div>${fmtD(d, l.d)} · ${esc(showName(l.text))}</div>${extra}</div><b>${moneyP(Math.abs(l.amt))}</b></div>`;
const more = (S: St, k: string, step: number): number => S.bkMore?.[k] ?? step;
const moreBtn = (k: string, left: number): string => (left > 0 ? `<div class="btns"><button class="btn" type="button" data-bkmore="${k}">Show ${left} more</button></div>` : "");
const doneNote = (t: string): string => `<div class="card"><b>${t}</b><div class="btns"><button class="btn pri" type="button" data-bk="next">Next</button></div></div>`;
const entryName = (d: MoneyData, t: BTxn): string => esc(t.note || (t.type === "investment" ? t.instrument : t.type === "transfer" ? "Transfer" : t.type === "loan" ? "Loan payment" : catName(d, t.categoryId)) || "Entry");

function splitHtml(d: MoneyData, S: St, x: Draft, P: Plan, O: After): string {
  const left = P.splits.filter((s) => !x.ch.split?.[s.t.id]), ok = P.splits.filter((s) => x.ch.split?.[s.t.id]), n = more(S, "split", 8);
  if (isNew()) return newSplitStep({ left: left.length, diff: offBy(O), ok: ok.map((s) => ({ id: s.t.id, name: nameOf(d, s.t), says: `${fmtD(d, s.t.date ?? "")}, into ${s.ks.length}` })), todo: left.slice(0, n).map((s) => { const io = s.t.type === "expense" || s.t.type === "income", exact = Math.abs(s.diff) < 1; return { id: s.t.id, name: nameOf(d, s.t), d: fmtD(d, s.t.date ?? ""), cat: s.t.categoryId ? catName(d, s.t.categoryId) : "", amt: Math.abs(num(s.t.amount)), ok: exact && s.clear,
    says: !exact ? `These come to ${moneyP(sumOf(P, s))}, ${moneyP(Math.abs(s.diff))} ${Math.abs(num(s.t.amount)) < sumOf(P, s) ? "more" : "less"} than your entry` : s.clear ? "They add up to exactly this" : "They add up, but other lines could too", lines: s.ks.map((k) => { const l = P.byK.get(k)!; return { k, name: showName(l.text), d: fmtD(d, l.d), amt: Math.abs(l.amt), cat: io ? catName(d, splitCat(d, P, s, k)) || "Choose a category" : "" }; }) }; }) });
  const card = (s: SplitP, i: number): string => { const inOut = s.t.type === "expense" || s.t.type === "income"; return `<div class="card"><div class="k">${i + 1} of ${left.length}</div><div class="bkl bkh"><b>${entryName(d, s.t)}</b><b>${moneyP(Math.abs(num(s.t.amount)))}</b></div><div class="s">In the app, ${fmtD(d, s.t.date ?? "")}${s.t.categoryId ? ` · ${esc(catName(d, s.t.categoryId))}` : ""}</div>
    <div class="bksub">${s.ks.map((k) => { const l = P.byK.get(k)!, c = splitCat(d, P, s, k); return lineRow(d, l, inOut ? chip(catName(d, c), `data-bkcat="${esc(s.t.id)}" data-k="${esc(k)}"`) : ""); }).join("")}</div>
    <p class="cnote ${s.clear ? "" : "gwarn"}">${Math.abs(s.diff) >= 1 ? `These come to ${moneyP(sumOf(P, s))}, ${moneyP(Math.abs(s.diff))} ${Math.abs(num(s.t.amount)) < sumOf(P, s) ? "more" : "less"} than your entry. Is this right?` : s.clear ? "They add up to exactly this. Tap a category to change it." : "They add up, but other lines could too. Is this right?"}</p>
    <div class="btns"><button class="btn pri" type="button" data-bksplit="${esc(s.t.id)}">Split into ${s.ks.length}</button><button class="btn" type="button" data-bkpick="${esc(s.t.id)}">Not these, choose the lines</button></div></div>`; };
  return (left.length ? left.slice(0, n).map(card).join("") + moreBtn("split", left.length - n) : doneNote(ok.length ? "All of these are decided" : "Nothing was added as one"))
    + (ok.length ? `${head("Will be split")}<div class="list">${ok.map((s) => `<div class="row"><div class="main"><div class="t">${entryName(d, s.t)}</div><div class="s">${fmtD(d, s.t.date ?? "")} · into ${s.ks.length}</div></div><button class="btn sm" type="button" data-bkunsplit="${esc(s.t.id)}">Change</button></div>`).join("")}</div>` : "") + `<p class="note">Each new entry gets the bank's date and amount, and keeps your note and tags. The category you choose for a shop is remembered.</p>`;
}
const sumOf = (P: Plan, s: SplitP): Paise => Math.abs(sumBy(s.ks, (k) => P.byK.get(k)!.amt));
const picked = new Map<string, string>();   // "entry|line" → the category tapped before accepting
const splitCat = (d: MoneyData, P: Plan, s: SplitP, k: string): string => picked.get(`${s.t.id}|${k}`) ?? (s.t.type === "expense" || s.t.type === "income" ? (P.byK.get(k)!.amt > 0) === (s.t.type === "income") ? catFor(d, P, P.byK.get(k)!) || s.t.categoryId || "" : s.t.categoryId || "" : "");
const box = (on: boolean): string => `<span class="bkck ${on ? "on" : ""}" aria-hidden="true">${on ? "✓" : ""}</span>`;

function fixHtml(d: MoneyData, S: St, x: Draft, P: Plan, O: After): string {
  if (isNew()) return newFixStep({ all: P.fixes.length, fixed: !!x.ch.fixed, diff: offBy(O), sum: sumBy(P.fixes, (f) => Math.abs(Math.abs(num(f.t.amount)) - Math.abs(P.byK.get(f.k)!.amt))), rows: P.fixes.slice(0, more(S, "fix", 30)).map((f) => { const l = P.byK.get(f.k)!; return { a: `${f.t.id}|${f.k}`, name: nameOf(d, f.t), bank: showName(l.text), was: fmtD(d, f.t.date ?? ""), is: fmtD(d, l.d), app: Math.abs(num(f.t.amount)), at: Math.abs(l.amt) }; }) });
  if (!P.fixes.length) return doneNote("No rounded amounts");
  const n = more(S, "fix", 30);
  return `<div class="list">${P.fixes.slice(0, n).map((f) => { const l = P.byK.get(f.k)!, was = Math.abs(num(f.t.amount)), off = Math.abs(was - Math.abs(l.amt)) >= 1; return `<div class="row tap" data-bkno="${esc(f.t.id)}|${esc(f.k)}" role="checkbox" aria-checked="true" tabindex="0">${box(true)}<div class="main"><div class="t">${entryName(d, f.t)}</div><div class="s">${esc(showName(l.text))} · ${f.date ? `<s>${fmtD(d, f.t.date ?? "")}</s> ` : ""}${fmtD(d, l.d)}</div></div><div class="ccamt">${off ? `<div class="s"><s>${moneyP(was)}</s></div>` : ""}<div class="amt">${moneyP(Math.abs(l.amt))}</div></div></div>`; }).join("")}</div>${moreBtn("fix", P.fixes.length - n)}<p class="note">Untick any that aren't the same payment.</p>
    ${x.ch.fixed ? doneNote(`The bank's figure will be used for ${P.fixes.length}`) : `<div class="btns"><button class="btn pri" type="button" data-bk="fixed">Use the bank's figure for ${P.fixes.length}</button></div>`}`;
}
const KIND: Record<Kind, string> = { expense: "Spending", income: "Income", transfer: "Transfer", investment: "Investment" };
function addLabel(d: MoneyData, a: AddAs, l: Line): string {
  if (a.kind === "transfer") { const n = d.byId<Acc>("accounts", a.acc ?? "")?.name; return n ? `Transfer ${l.amt < 0 ? "to" : "from"} ${n}` : "Choose the account"; }
  if (a.kind === "investment") return String(d.byId<Rec & { name?: string }>("holdings", a.hold ?? "")?.name ?? "Choose the investment");
  return a.cat ? catName(d, a.cat) : `${KIND[a.kind]}: choose a category`;
}
function addHtml(d: MoneyData, S: St, acc: string, x: Draft, P: Plan, O: After): string {
  if (isNew()) { const A = P.missing.map((l) => [l, addAs(d, acc, P, l, x.ch)] as const); return newAddStep({ all: A.length, on: A.filter(([, a]) => !a.off).length, added: !!x.ch.added, diff: offBy(O), transfer: A.some(([, a]) => a.kind === "transfer" && !a.off), un: A.filter(([, a]) => !a.off && (a.kind === "expense" || a.kind === "income") && !a.cat).length, rows: A.slice(0, more(S, "add", 30)).map(([l, a]) => ({ k: l.k, name: showName(l.text), d: fmtD(d, l.d), amt: l.amt, as: addLabel(d, a, l), off: !!a.off })) }); }
  if (!P.missing.length) return doneNote("Nothing is missing");
  const n = more(S, "add", 30), A = P.missing.map((l) => [l, addAs(d, acc, P, l, x.ch)] as const), on = A.filter(([, a]) => !a.off).length, tr = A.some(([, a]) => a.kind === "transfer" && !a.off), un = A.filter(([, a]) => !a.off && (a.kind === "expense" || a.kind === "income") && !a.cat).length;
  return `<div class="list">${A.slice(0, n).map(([l, a]) => `<div class="row"><button type="button" class="bkt" data-bkoff="${esc(l.k)}" role="checkbox" aria-checked="${!a.off}" aria-label="Add ${esc(showName(l.text))}">${box(!a.off)}</button><div class="main"><div class="t">${esc(showName(l.text))}</div><div class="s">${fmtD(d, l.d)}</div>${a.off ? "" : chip(addLabel(d, a, l), `data-bkas="${esc(l.k)}"`)}</div><div class="amt ${l.amt > 0 ? "in" : ""}">${l.amt > 0 ? "+" : ""}${moneyP(Math.abs(l.amt))}</div></div>`).join("")}</div>${moreBtn("add", P.missing.length - n)}
    ${tr ? '<div class="card gtips"><b>Between your own accounts</b><p>It\'s one transfer, not spending. It won\'t be added again when you match the other bank.</p></div>' : ""}${un ? `<p class="note gwarn">${un} ${un === 1 ? "has" : "have"} no category yet. ${un === 1 ? "It'll" : "They'll"} show as Uncategorised.</p>` : ""}<p class="note">A loan's EMI missing here? Untick it, and add it from the loan's own page.</p>
    ${x.ch.added ? doneNote(`${on} will be added`) : `<div class="btns"><button class="btn pri" type="button" data-bk="added">${on === P.missing.length ? `Add all ${on}` : `Add ${on}`}</button></div>`}`;
}
function onlyHtml(d: MoneyData, S: St, x: Draft, P: Plan, O: After): string {
  if (!P.only.length && isNew()) return newOnlyStep({ rows: [], all: 0, decided: true, diff: offBy(O) });
  if (!P.only.length) return doneNote("Nothing extra in the app");
  const end = P.lines[P.lines.length - 1]!.d, n = more(S, "only", 20), sorted = [...P.only].sort((a, b) => Number(!!x.ch.only?.[a.id]) - Number(!!x.ch.only?.[b.id]));
  const why = (t: BTxn): string => { const w = P.twin.get(t.id); return w ? `Looks like a double of ${fmtD(d, w.date ?? "")}` : daysApart(end, t.date ?? "") <= 4 ? "May not have reached the bank yet" : "No line in the statement fits it"; };
  const did = (v: string): string => (v === "remove" ? "Will be removed" : v === "keep" ? "Stays as it is" : `Moves to ${esc(d.byId<Acc>("accounts", v.slice(4))?.name)}`);
  if (isNew()) return newOnlyStep({ all: P.only.length, decided: P.only.every((t) => x.ch.only?.[t.id]), diff: offBy(O), rows: sorted.slice(0, n).map((t) => { const v = x.ch.only?.[t.id]; return { id: t.id, name: nameOf(d, t), d: fmtD(d, t.date ?? ""), cat: t.categoryId ? catName(d, t.categoryId) : "", amt: Math.abs(num(t.amount)), why: why(t), did: !v ? "" : v === "remove" ? "Will be removed" : v === "keep" ? "Stays as it is" : `Moves to ${String(d.byId<Acc>("accounts", v.slice(4))?.name ?? "")}` }; }) });
  return sorted.slice(0, n).map((t) => { const v = x.ch.only?.[t.id], b = (k: string, l: string, p = false): string => `<button class="btn sm ${p ? "pri" : ""}" type="button" data-bkonly="${esc(t.id)}" data-v="${k}">${l}</button>`; return `<div class="card"><div class="bkl bkh"><b>${entryName(d, t)}</b><b>${moneyP(Math.abs(num(t.amount)))}</b></div><div class="s">${fmtD(d, t.date ?? "")}${t.categoryId ? ` · ${esc(catName(d, t.categoryId))}` : ""}</div><p class="cnote">${v ? `<b>${did(v)}</b>` : why(t)}</p><div class="btns">${v ? b("", "Change") : b("remove", "Remove") + b("move", "Cash or another bank") + b("keep", "Keep")}</div></div>`; }).join("") + moreBtn("only", P.only.length - n) + (P.only.every((t) => x.ch.only?.[t.id]) ? doneNote("All of these are decided") : "") + '<p class="note">Nothing is removed by itself. You choose for each one.</p>';
}
function loanHtml(d: MoneyData, acc: string, P: Plan, O: After): string {
  const by = new Map<string, { n: number; v: Paise }>(), tr = new Map<string, { n: number; v: Paise }>(), put = (m: typeof by, k: string, t: BTxn): void => { const o = m.get(k) ?? { n: 0, v: 0 }; o.n++; o.v += Math.abs(accEff(acc, t)); m.set(k, o); };
  for (const t of [...[...P.same.values()].flat(), ...P.group.map((g) => g.t), ...P.fixes.map((f) => f.t)]) { const id = t.loanId || (/^l:/.test(String(t.link ?? t.key ?? "")) ? String(t.link ?? t.key).slice(2).split("|")[0]! : ""); if (id) put(by, id, t); else if (t.type === "transfer") put(tr, t.accountId === acc ? t.toAccountId ?? "" : t.accountId ?? "", t); }
  const L = [...by].map(([id, o]) => ({ l: d.byId<Rec & { name?: string; closedOn?: string }>("loans", id), o })).filter((x) => x.l), rows = (a: typeof L): string => a.map(({ l, o }) => row(esc(l!.name), `${o.n} payment${o.n === 1 ? "" : "s"} matched`, moneyP(o.v))).join(""), closed = L.filter((x) => x.l!.closedOn), open = L.filter((x) => !x.l!.closedOn), card = (id: string): boolean => d.byId<Acc>("accounts", id)?.type === "card";
  if (isNew()) { const li = (a: typeof L): [string, string, Paise][] => a.map(({ l, o }) => [String(l!.name ?? ""), `${o.n} payment${o.n === 1 ? "" : "s"} matched`, o.v]); return newLoanStep({ closed: li(closed), open: li(open), diff: offBy(O), moves: [...tr].map(([id, o]) => [String(d.byId<Acc>("accounts", id)?.name ?? "Another account"), `${o.n} matched${card(id) ? ", as bill payments" : ""}`, o.v]) }); }
  return `${head("Closed loans stay closed")}<div class="list">${closed.length ? rows(closed) : '<div class="empty">No payments to a closed loan in this statement.</div>'}</div><p class="note">A loan that's closed stays closed. Its past payments are only linked to the bank's lines.</p>
    ${open.length ? head("Loans still running") + `<div class="list">${rows(open)}</div>` : ""}${tr.size ? head("Transfers and card bills") + `<div class="list">${[...tr].map(([id, o]) => row(esc(d.byId<Acc>("accounts", id)?.name ?? "Another account"), `${o.n} matched${card(id) ? ", as bill payments, not spending" : ""}`, moneyP(o.v))).join("")}</div>` : ""}`;
}
function saveHtml(d: MoneyData, acc: string, x: Draft, P: Plan, O: After): string {
  const nm = esc(d.byId<Acc>("accounts", acc)?.name), w = waiting(P, x.ch), end = P.lines[P.lines.length - 1]!.d, off = O.bank === null || O.older ? 0 : O.bank - O.after, ready = !O.todo && Math.abs(off) < 1, line = (l: string, s: string, v: string, c = ""): string => `<span class="${c}">${l}${s ? `<small>${s}</small>` : ""}</span><b class="${c}">${v}</b>`;
  const rem = P.only.filter((t) => x.ch.only?.[t.id] && x.ch.only[t.id] !== "keep").length, nS = P.splits.length - w.split;
  if (isNew()) {
    const nA = x.ch.added ? P.missing.filter((l) => !addAs(d, acc, P, l, x.ch).off).length : 0, nF = x.ch.fixed ? P.fixes.length : 0, kept = P.only.filter((t) => x.ch.only?.[t.id] === "keep"), pl = (n: number, a: string, b: string): string => `${n} ${n === 1 ? a : b}`;
    return newSaveStep({ name: String(d.byId<Acc>("accounts", acc)?.name ?? ""), ready, older: O.older, now: O.now, after: O.after, later: O.later, bank: O.bank, end: fmtD(d, end), first: O.firstBad ? { day: O.firstBad, says: fmtD(d, O.firstBad) } : null,
      todo: O.todo ? [w.split ? `${w.split} added as one` : "", w.fix ? `${w.fix} rounded` : "", w.add ? `${w.add} missing` : "", w.only ? `${w.only} only in the app` : "", !total(w) ? "Some missing entries need an account or investment" : ""].filter(Boolean).join(", ") : "",
      changes: [...(nF ? [{ name: pl(nF, "amount corrected", "amounts corrected"), says: "To the bank's figure", v: O.from.fixed, pic: ["wrench", "amber"] as ["wrench", "amber"] }] : []), ...(nA ? [{ name: pl(nA, "entry added", "entries added"), says: "At the bank, not in the app", v: O.from.added, pic: ["plus", "aqua"] as ["plus", "aqua"] }] : []), ...(nS ? [{ name: pl(nS, "entry split", "entries split"), says: "One entry for each line at the bank", v: O.from.split, pic: ["copy", "blue"] as ["copy", "blue"] }] : []), ...(rem ? [{ name: `${pl(rem, "entry", "entries")} taken out`, says: "Removed, or moved to another account", v: O.from.only, pic: ["bin", "pink"] as ["bin", "pink"] }] : []), ...(kept.length ? [{ name: pl(kept.length, "entry kept", "entries kept"), says: "Not at the bank yet", v: 0, pic: ["clock", "amber"] as ["clock", "amber"] }] : [])],
      spend: O.spend.slice(0, 8).map((s) => [catName(d, s.cat), s.was, s.now]) });
  }
  const todo = O.todo ? `<div class="card gflag"><b>${O.todo} still to check</b><p class="cnote">${[w.split ? `${w.split} added as one` : "", w.fix ? `${w.fix} rounded` : "", w.add ? `${w.add} missing` : "", w.only ? `${w.only} only in the app` : "", !total(w) ? "Some missing entries need an account or investment" : ""].filter(Boolean).join(" · ")}</p><div class="btns"><button class="btn pri" type="button" data-bk="next">Go on checking</button></div></div>` : "";
  const bal = O.older ? `<div class="card"><b>Your balance doesn't change</b><p class="cnote">These entries are from before the app's balance for ${nm} starts. Only your reports and tax change.</p></div>`
    : `<div class="card"><b>${ready ? "Your balance stays right" : O.todo ? "Your balance so far" : `${moneyP(Math.abs(off))} still to find`}</b><div class="kv">${line(`${nm} in the app`, `On ${fmtD(d, end)}`, signed(O.now))}${Math.abs(O.from.split) >= 1 ? line("Added as one", `${nS} split`, plus(O.from.split)) : ""}${line("Rounded amounts", `${x.ch.fixed ? P.fixes.length : 0} corrected`, plus(O.from.fixed))}${line("Missing entries", `${x.ch.added ? P.missing.filter((l) => !addAs(d, acc, P, l, x.ch).off).length : 0} added`, plus(O.from.added))}${line("Only in the app", `${rem} taken out of ${nm}`, plus(O.from.only))}${line("After these fixes", "", signed(O.after), "tot")}${O.bank !== null ? line("The bank says", fmtD(d, end), signed(O.bank)) : ""}</div>
      ${ready ? `<p class="cnote">${O.bank === null ? "This statement has no balance to compare with, so please look at the total yourself." : "They match, so it's safe to save."}</p>` : O.todo ? "" : `<p class="cnote gwarn">${O.firstBad ? `First different on ${fmtD(d, O.firstBad)}. Everything before that day matches the bank.` : "Look at what you kept or left out."}</p><div class="btns">${O.firstBad ? `<button class="btn pri" type="button" data-bkday="${O.firstBad}">Show ${fmtD(d, O.firstBad)}</button>` : ""}<button class="btn" type="button" data-bk="later">Finish later</button></div>`}</div>`;
  const sp = O.spend.length ? `${head("How your spending changes")}<div class="list">${O.spend.slice(0, 8).map((s) => row(esc(catName(d, s.cat)), `${moneyP(s.was)} before`, moneyP(s.now))).join("")}</div><p class="note">Insights, budgets and tax use the new figures.</p>` : "";
  return todo + bal + sp + (ready ? `<div class="btns"><button class="btn pri" type="button" data-bk="save">Save ${nm}</button></div><p class="note">A copy of what changes is kept, so you can undo ${nm} in one tap.</p>` : '<p class="note">Your entries haven\'t changed. Your choices are kept, and nothing is saved to your accounts until the balance matches.</p>');
}

/* ---------- columns, when a file isn't clear ---------- */
let pend: { acc: string; rows: Row[]; cols: Cols; name: string } | null = null;
const FIELDS: [Field, string][] = [["date", "Date"], ["text", "Description"], ["out", "Money out"], ["in", "Money in"], ["amt", "Amount, if there's only one column"], ["bal", "Balance after it"]];
function colsHtml(d: MoneyData): string {
  if (!pend && isNew()) return newBanksStep({ rows: [], cur: null, from: "", file: "", has: false, undo: false });
  if (!pend) return `<div class="card"><b>No file to check</b><div class="btns"><button class="btn pri" type="button" data-go="bank">Back to your banks</button></div></div>`;
  const { rows, cols } = pend, first = rows.find((r) => cols.date !== undefined ? dateAt(at(r, cols.date))[0] : r.some((c) => dateAt(c.v)[0])), max = Math.max(...rows.map((r) => r[r.length - 1]?.x ?? 0)), got = readSheet(rows, cols), good = got.lines.length > 0 && got.sure;
  const opt = Array.from({ length: Math.min(max + 1, 40) }, (_, i) => { const v = at(first, i); return `<option value="${i}">${String.fromCharCode(65 + (i % 26))}: ${esc(v === undefined ? "empty on this line" : dateAt(v)[0] ? fmtD(d, dateAt(v)[0]) : String(v).slice(0, 26))}</option>`; });
  if (isNew()) return newColsStep({ n: got.lines.length, good, can: got.lines.length > 0 && got.lines.some((l) => l.bal !== null), says: good ? "They add up from the opening to the closing balance" : !got.lines.length ? "Choose the date and the amounts" : got.lines.every((l) => l.bal === null) ? "There's no balance to check them with" : `The balance doesn't follow on ${got.breaks.length} of them. Check money in and money out`,
    fields: FIELDS.map(([f, l]) => ({ f, name: l, found: cols[f] === undefined ? "" : "y", opts: `<option value="">None</option>${opt.map((o, i) => (cols[f] === i ? o.replace("<option", "<option selected") : o)).join("")}` })), lines: got.lines.slice(0, 5).map((l) => ({ name: showName(l.text), d: fmtD(d, l.d), amt: l.amt, bal: l.bal })) });
  return `<div class="card gflag"><b>Is this right?</b><p class="cnote">This file's columns aren't clear. Choose which is which. The samples are from its first line.</p></div><div class="card">${FIELDS.map(([f, l]) => `<div class="f"><label for="bkc_${f}">${l}</label><select id="bkc_${f}"><option value="">None</option>${opt.map((o, i) => (cols[f] === i ? o.replace("<option", "<option selected") : o)).join("")}</select></div>`).join("")}</div>
    <div class="card"><b>${got.lines.length} lines found</b><p class="cnote ${good ? "" : "gwarn"}">${good ? "They add up from the opening to the closing balance." : !got.lines.length ? "Choose the date and the amounts." : got.lines.every((l) => l.bal === null) ? "There's no balance to check them with." : `The balance doesn't follow on ${got.breaks.length} of them. Check money in and money out.`}</p><div class="btns"><button class="btn pri" type="button" data-bk="cols" ${got.lines.length && got.lines.some((l) => l.bal !== null) ? "" : "disabled"}>Yes, match them</button><button class="btn" type="button" data-go="bank">Cancel</button></div></div>`;
}

/* ---------- files ---------- */
async function addFiles(files: File[], acc: string, h: PageHost, password?: string): Promise<void> {
  for (const f of files) {
    toast("Reading the statement…"); let R: { rows: Row[]; pdf: boolean };
    try { R = await statementRows(f, password); } catch (e) {
      if ((e as { name?: string }).name === "PasswordException") { askPassword(f, acc, h, !!password, files.slice(files.indexOf(f) + 1)); return; }
      console.warn("statement", (e as Error).name); toast("Couldn't open this file. A password-protected Excel file has to be saved without its password first."); return;
    }
    const got = R.pdf ? readPdf(R.rows) : readSheet(R.rows);
    if (!got.sure) {
      if (!R.pdf && R.rows.length) { pend = { acc, rows: R.rows, cols: got.cols, name: f.name }; h.go("bankcols"); return; }
      openSheet("Couldn't read this PDF fully", `<p>${got.lines.length ? `${got.lines.length} lines were found, but the balance doesn't follow on ${got.breaks.length} of them${got.breaks[0] ? `, first on ${fmtD(h.data(), got.breaks[0])}` : ""}.` : R.rows.length ? "Its lines aren't laid out in a way this can read." : "It's a picture, not text."}</p><p class="note">The Excel or CSV statement from the bank's website usually works better.</p><div class="btns"><button class="btn pri" id="cx" type="button">OK</button></div>`, (s) => { s.querySelector<HTMLElement>("#cx")!.onclick = closeModal; });
      return;
    }
    if (!join(h, acc, got.lines)) return;
  }
  h.go("banksum");
}
function join(h: PageHost, acc: string, lines: Line[]): boolean {
  const d = h.data(), from = start(d), old = draft(d, acc), J = joinLines([old?.lines ?? [], lines]), L = J.lines.filter((l) => l.d >= from && l.d <= d.today);
  if (!L.length) { toast(`There's nothing from ${fmtD(d, from)} on in this file.`); return false; }
  const gap = J.gaps.find((g) => g > from); if (gap) toast(`Some days before ${fmtD(d, gap)} are missing. Add the file that covers them.`); else toast(`${L.length} lines read`);
  // new lines bring new things to look at: earlier "accept" taps for the lists don't cover them
  keep(acc, { lines: L, ch: { ...(old?.ch ?? {}), fixed: false, added: false } }, true); return true;
}
function askPassword(f: File, acc: string, h: PageHost, wrong: boolean, rest: File[]): void {
  openSheet("This PDF has a password", `<p class="note" style="margin-top:0">${wrong ? "That password didn't open it. " : ""}It's used once to open the file and isn't saved. Banks often use your customer ID, or your name and date of birth.</p>${field(["bpw", "PDF password", "password", {}])}<div class="btns"><button class="btn pri" id="sv" type="button">Open</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    const i = s.querySelector<HTMLInputElement>("#f_bpw")!; i.autocomplete = "off";
    s.querySelector<HTMLElement>("#sv")!.onclick = () => { const v = i.value; if (!v) return; closeModal(); void addFiles([f, ...rest], acc, h, v); }; s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
  });
}

/* ---------- small sheets ---------- */
function catSheet(d: MoneyData, kind: "expense" | "income", cur: string, done: (id: string) => void): void {
  openSheet("Which category?", `${field(["categoryId", "Category", "select", { value: cur, options: [["", "Choose a category"], ...catOpts(d, kind)] }])}<div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => { s.querySelector<HTMLElement>("#sv")!.onclick = () => { const v = val("categoryId"); closeModal(); if (v) done(v); }; s.querySelector<HTMLElement>("#cx")!.onclick = closeModal; });
}
function asSheet(d: MoneyData, acc: string, l: Line, a: AddAs, done: (a: AddAs) => void): void {
  const H = d.live<Rec & { name?: string; type?: string }>("holdings"), out = l.amt < 0, kinds: [string, string][] = out ? [["expense", "Spending"], ["transfer", "Transfer to my own account or card"], ...(H.length ? [["investment", "Put into an investment"] as [string, string]] : [])] : [["income", "Income"], ["expense", "Refund of something I spent"], ["transfer", "Transfer from my own account"]];
  openSheet("What is this?", `<p class="note" style="margin-top:0">${fmtD(d, l.d)} · ${moneyP(Math.abs(l.amt))} ${out ? "out" : "in"}<br>${esc(l.text)}</p>${field(["bkind", "It's", "select", { value: a.kind, options: kinds }])}<div id="bkCatE">${field(["categoryId", "Category", "select", { value: a.cat ?? "", options: [["", "Choose a category"], ...catOpts(d, a.kind === "income" ? "income" : "expense")] }])}</div>${field(["bacc", "Which account?", "select", { value: a.acc ?? "", options: [["", "Choose"], ...accOpts(d).filter(([v]) => v !== acc)] }])}${field(["bhold", "Which investment?", "select", { value: a.hold ?? "", options: [["", "Choose"], ...H.map((x) => [x.id, `${x.name} · ${x.type}`] as [string, string])] }])}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    const q = <T extends HTMLElement>(x: string): T => s.querySelector<T>("#" + x)!, sync = (): void => { const k = val("bkind"); q("bkCatE").hidden = k !== "expense" && k !== "income"; q("w_bacc").hidden = k !== "transfer"; q("w_bhold").hidden = k !== "investment"; };
    q("f_bkind").addEventListener("change", () => { const k = val("bkind"), c = q<HTMLSelectElement>("f_categoryId"); if (k === "expense" || k === "income") c.innerHTML = [["", "Choose a category"], ...catOpts(d, k)].map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join(""); sync(); }); sync();
    q("sv").onclick = () => { const k = val("bkind") as Kind; if (k === "transfer" && !val("bacc")) { toast("Choose the account."); return; } if (k === "investment" && !val("bhold")) { toast("Choose the investment."); return; } const r: AddAs = { kind: k, ...(k === "transfer" ? { acc: val("bacc") } : k === "investment" ? { hold: val("bhold") } : { cat: val("categoryId") }) }; closeModal(); done(r); }; q("cx").onclick = closeModal;
  });
}
function pickSheet(d: MoneyData, P: Plan, s: SplitP, done: (ks: string[] | null) => void): void {
  const own = new Set(s.ks), sg = Math.sign(P.byK.get(s.ks[0]!)!.amt), C = [...P.missing, ...s.ks.map((k) => P.byK.get(k)!)].filter((l) => Math.sign(l.amt) === sg && daysApart(l.d, s.t.date ?? "") >= -45 && daysApart(l.d, s.t.date ?? "") <= 10).sort((a, b) => a.d.localeCompare(b.d)), want = Math.abs(num(s.t.amount));
  openSheet("Choose the lines", `<p class="note" style="margin-top:0">Which payments make up ${moneyP(want)}, ${fmtD(d, s.t.date ?? "")}?</p><div class="bkpick">${C.map((l) => `<label class="opt"><input type="checkbox" value="${esc(l.k)}" ${own.has(l.k) ? "checked" : ""}><div><b>${moneyP(Math.abs(l.amt))} · ${esc(showName(l.text))}</b><span>${fmtD(d, l.d)}</span></div></label>`).join("")}</div><div class="card gsum" id="bkSum" aria-live="polite"></div><div class="btns"><button class="btn pri" id="sv" type="button">Use these</button><button class="btn" id="no" type="button">None of them</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (e) => {
    const on = (): string[] => [...e.querySelectorAll<HTMLInputElement>(".bkpick input:checked")].map((i) => i.value), draw = (): void => { const v = sumBy(on(), (k) => Math.abs(P.byK.get(k)!.amt)); e.querySelector("#bkSum")!.innerHTML = `<div class="kv" style="margin-top:0"><span>Chosen</span><b>${moneyP(v)}</b><span>${v === want ? "Same as your entry" : v > want ? "More than your entry by" : "Less than your entry by"}</span><b>${v === want ? "✓" : moneyP(Math.abs(v - want))}</b></div>`; };
    e.addEventListener("change", draw); draw();
    e.querySelector<HTMLElement>("#sv")!.onclick = () => { const k = on(); if (!k.length) { toast("Choose at least one line."); return; } closeModal(); done(k); }; e.querySelector<HTMLElement>("#no")!.onclick = () => { closeModal(); done(null); }; e.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
  });
}
function daySheet(d: MoneyData, acc: string, P: Plan, O: After, day: Day): void {
  const L = P.lines.filter((l) => l.d === day), W = new Map(O.ops.map((o) => [o.r.id, o.r as BTxn])), T = [...d.live<BTxn>("txns").filter((t) => !W.has(t.id)), ...W.values()].filter((t) => !t.deleted && t.date === day && accEff(acc, t) !== 0);
  openSheet(fmtD(d, day), `<b>In the bank</b><div class="bksub">${L.map((l) => `<div class="bkl"><div>${esc(showName(l.text))}</div><b>${plus(l.amt)}</b></div>`).join("")}</div><p></p><b>In the app, after these fixes</b><div class="bksub">${T.map((t) => `<div class="bkl"><div>${entryName(d, t)}</div><b>${plus(accEff(acc, t))}</b></div>`).join("") || '<div class="bkl">Nothing on this day</div>'}</div><p class="note">An entry you kept or a line you left out is the usual reason.</p><div class="btns"><button class="btn pri" id="cx" type="button">Close</button></div>`, (s) => { s.querySelector<HTMLElement>("#cx")!.onclick = closeModal; });
}

function save(d: MoneyData, acc: string, x: Draft, P: Plan, h: PageHost): void {
  const stamp = Date.now(), O = outcome(d, acc, P, x.ch, uid, stamp), nm = d.byId<Acc>("accounts", acc)?.name;
  if (O.todo || (!O.older && O.bank !== null && Math.abs(O.bank - O.after) >= 1)) { toast("The balance doesn't match the bank yet."); return; }
  // what only got linked needn't be kept whole: undoing leaves the link, which does nothing by itself
  const now = new Map(O.ops.map((o) => [o.r.id, o.r])), was = O.undo.was.filter((r) => { const n = { ...now.get(r.id)! } as BTxn, o = { ...r } as BTxn; delete n.bank; delete o.bank; delete n.updatedAt; delete o.updatedAt; return JSON.stringify(n) !== JSON.stringify(o); });
  window.clearTimeout(timer); drafts.delete(acc); memo = null; picked.clear();
  E().write([...O.ops, { c: "settings", r: { id: "bankcats", cats: learned(d, P, O.ops, acc), updatedAt: stamp } as Rec }, { c: "settings", r: { id: `bankdone:${acc}`, to: P.lines[P.lines.length - 1]!.d, stamp, was: JSON.stringify(was), add: JSON.stringify(O.undo.add), updatedAt: stamp } as Rec }, { c: "settings", r: { id: `bankdraft:${acc}`, deleted: true, updatedAt: stamp } as Rec }]);
  toast(`${nm} matches the bank`); h.go("bank");
}

export const bankPage: Page = {
  html(d, h) {
    forgetBank(ctx.store);
    const S = h.state() as unknown as St, wrap = (x: string): string => (isNew() ? x : `<div class="gpage bkpage">${x}</div>`);
    if (S.view === "bankcols") return wrap(colsHtml(d));
    const w = S.view !== "bank" && S.bk ? work(d, S.bk) : null; if (!w || !w.P.lines.length) { S.view = "bank"; return wrap(banksHtml(d, S)); }
    const { x, P, O } = w, acc = S.bk!;
    return wrap(S.view === "banksplit" ? splitHtml(d, S, x, P, O) : S.view === "bankfix" ? fixHtml(d, S, x, P, O) : S.view === "bankadd" ? addHtml(d, S, acc, x, P, O) : S.view === "bankonly" ? onlyHtml(d, S, x, P, O) : S.view === "bankloan" ? loanHtml(d, acc, P, O) : S.view === "banksave" ? saveHtml(d, acc, x, P, O) : sumHtml(d, acc, x, P, O));
  },
  act(el, h, redraw) {
    const S = h.state() as unknown as St, a = el.dataset, d = h.data();
    if (a.bkacc !== undefined) { S.bk = a.bkacc; S.bkMore = {}; if (draft(d, a.bkacc)) h.go("banksum"); else redraw(); return; }
    if (a.bkmore !== undefined) { S.bkMore = { ...S.bkMore, [a.bkmore]: 9999 }; redraw(); return; }
    if (a.bk === "cols") { if (!pend) return; const L = readSheet(pend.rows, pend.cols).lines, acc = pend.acc; pend = null; S.bk = acc; if (join(h, acc, L)) h.go("banksum"); return; }
    const acc = S.bk; if (!acc) return false;
    if (a.bk === "undo") { const r = d.byId<DoneRec>("settings", `bankdone:${acc}`); if (!r?.was) return; askConfirm("Put this bank's entries back as they were before the last save?", "Undo", () => { const D = h.data(), u = undoOps(D, JSON.parse(r.was!) as Rec[], JSON.parse(r.add ?? "[]") as string[], num(r.stamp), Date.now()); E().write([...u.ops, { c: "settings", r: { id: r.id, deleted: true, updatedAt: Date.now() } as Rec }]); toast(u.kept ? `Undone, except ${u.kept} you've changed since` : "Undone"); }); return; }
    if (a.bk === "drop") { askConfirm("Forget this statement and your choices? Your entries stay as they are.", "Start again", () => { window.clearTimeout(timer); drafts.delete(acc); memo = null; E().write([{ c: "settings", r: { id: `bankdraft:${acc}`, deleted: true, updatedAt: Date.now() } as Rec }]); }); return; }
    const w = work(d, acc); if (!w) return false;
    const { x, P, O } = w, set = (ch: Partial<Choices>): void => { keep(acc, { lines: x.lines, ch: { ...x.ch, ...ch } }); redraw(); }, no = x.ch.no ?? [], find = (id: string): SplitP | undefined => P.splits.find((s) => s.t.id === id);
    const accept = (s: SplitP): Record<string, { ks: string[]; cats: Record<string, string> }> => ({ [s.t.id]: { ks: s.ks, cats: Object.fromEntries(s.ks.map((k) => [k, splitCat(d, P, s, k)])) } });
    const next = (): void => { const n = waiting(P, x.ch), v = n.split ? "banksplit" : n.fix ? "bankfix" : n.add ? "bankadd" : n.only ? "bankonly" : "banksave"; h.go(v); };
    if (a.bksplit !== undefined) { const s = find(a.bksplit); if (s) set({ split: { ...x.ch.split, ...accept(s) } }); return; }
    if (a.bkunsplit !== undefined) { const r = { ...x.ch.split }; delete r[a.bkunsplit]; set({ split: r }); return; }
    if (a.bkcat !== undefined) { const s = find(a.bkcat), k = a.k!; if (s) catSheet(d, s.t.type === "income" ? "income" : "expense", splitCat(d, P, s, k), (v) => { picked.set(`${s.t.id}|${k}`, v); redraw(); }); return; }
    if (a.bkpick !== undefined) { const s = find(a.bkpick); if (s) pickSheet(d, P, s, (ks) => { if (!ks) set({ no: [...no, s.t.id] }); else set({ split: { ...x.ch.split, ...accept({ ...s, ks }) } }); }); return; }
    if (a.bkno !== undefined) { set({ no: [...no, a.bkno] }); toast("Not the same payment. It's now under Missing and Only in the app."); return; }
    if (a.bkoff !== undefined || a.bkas !== undefined) { const k = (a.bkoff ?? a.bkas)!, l = P.byK.get(k)!, c = addAs(d, acc, P, l, x.ch), put = (v: AddAs): void => set({ add: { ...x.ch.add, [k]: v } }); if (a.bkoff !== undefined) put({ ...c, off: !c.off }); else asSheet(d, acc, l, c, put); return; }
    if (a.bkonly !== undefined) { const id = a.bkonly, o = { ...x.ch.only }, put = (v: string): void => { if (v) o[id] = v; else delete o[id]; set({ only: o }); };
      if (a.v !== "move") { put(a.v ?? ""); return; }
      openSheet("Where was it paid from?", `${field(["bmv", "Account", "select", { value: "", options: [["", "Choose"], ...accOpts(d).filter(([v]) => v !== acc)] }])}<div class="btns"><button class="btn pri" id="sv" type="button">Move it</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => { s.querySelector<HTMLElement>("#sv")!.onclick = () => { const v = val("bmv"); if (!v) { toast("Choose the account."); return; } closeModal(); put(`acc:${v}`); }; s.querySelector<HTMLElement>("#cx")!.onclick = closeModal; }); return; }
    if (a.bkday !== undefined) { daySheet(d, acc, P, O, a.bkday); return; }
    switch (a.bk) {
      case "next": next(); return;
      case "clear": { let sp = { ...x.ch.split }; for (const s of P.splits) if (s.clear && !sp[s.t.id]) sp = { ...sp, ...accept(s) }; set({ split: sp, fixed: true }); toast("Accepted. You can still change them before saving."); return; }
      case "fixed": set({ fixed: true }); return;
      case "added": set({ added: true }); return;
      case "later": keep(acc, x, true); toast("Kept. Go on whenever you like."); h.go("bank"); return;
      case "save": save(d, acc, x, P, h); return;
    }
    return false;
  },
  change(t, h, redraw) {
    const S = h.state() as unknown as St;
    if (t.id === "bkSel") { S.bk = t.value; S.bkMore = {}; redraw(); return; }
    if (t.id === "bkFile") { const f = [...(t.files ?? [])]; t.value = ""; if (f.length && S.bk) void addFiles(f, S.bk, h); return; }
    if (t.id.startsWith("bkc_") && pend) { const f = t.id.slice(4) as Field, c = { ...pend.cols }; if (t.value === "") delete c[f]; else c[f] = +t.value; pend.cols = c; redraw(); }
  },
};
