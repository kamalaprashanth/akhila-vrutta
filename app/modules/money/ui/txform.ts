/**
 * Adding and editing a transaction (expense, income, transfer, investment), splitting a spend across
 * categories, and the month's carried balance. The same sheets as KP Money Planner, reading and saving
 * the stored records in paise.
 */
import { atomsOf, type AtomAcc } from "../calc/atoms.ts";
import { esc } from "../../../core/dom.ts";
import { addM, dLabel, lastDay, mLabel, todayOf, ymOf } from "../calc/dates.ts";
import { num, type MoneyData, type Paise, type Rec, type Txn } from "../calc/data.ts";
import { expMonth, monthNet } from "../calc/accounts.ts";
import { activeBudgets, budgetIn, budgetSpent, recurs, stampDuty, stockCharges, accName, catName, fmtD, type Recurring } from "../calc/plan.ts";
import { mainAcc, monthEndBalance } from "../calc/forecast.ts";
import { reserveAcc } from "../calc/properties.ts";
import { reserveState } from "../calc/reserve.ts";
import { holdingFor, UNIT_TYPES as _U } from "../calc/invest.ts";
import { bankOf, kindOf } from "../calc/loans.ts";
import type { Loan } from "../calc/data.ts";
import { allTags, money, payers, type Tx } from "../views/txlist.ts";
import { calcValue } from "../calc/expr.ts";
import { INFO_ICON } from "../../../core/helpview.ts";
import { $, $$, accOpts, askConfirm, attachInstPicker, attachPickers, type InstOpt, catOpts, closeModal, field, openSheet, paiseOf, rs, toast, val, inrFmt } from "./kit.ts";
import { kiteSays } from "../calc/kitelink.ts";
import { kiteRec } from "../calc/kite.ts";
import { TICK } from "./kitefiles.ts";
import { divOptions, saleForm } from "./gainforms.ts";
import { isDivCat, stockCat } from "../calc/gains.ts";
import { E, del, uid, upsert } from "./env.ts";
void _U;

const TYPE_LBL: Record<string, string> = { expense: "Expense", income: "Income", investment: "Investment", transfer: "Transfer" };
export const INV_TYPES = ["Mutual Fund", "Stock", "US Stocks", "PPF", "NPS", "EPF", "Gold", "FD / RD", "Bonds", "Real estate", "Other"];
interface Payer extends Rec { name: string; own?: boolean; tag?: string }
const payersAll = (d: MoneyData): Payer[] => d.all<Payer>("payers");
const payerNote = (p: Payer): string => p.own
  ? `No ${p.name} balance is kept and it isn't added to your totals (for cash, record the ATM withdrawal as the spending). It shows in the list and under its tags.`
  : `Paid by ${p.name} with their own money. It isn't in your balances or totals; it shows in the list and under its tags${p.tag ? `, tagged ${p.tag} automatically` : ""}.`;
const payerLbl = (d: MoneyData, t: Tx): string => (t.paidBy ? (payersAll(d).find((p) => p.id === t.paidBy)?.name ?? t.paidBy) : "");
const loanLbl = (l: Loan & { name?: string; lender?: string }): string => `${l.name}${l.lender ? ` · ${l.lender}` : ""}`;
export const legacyLoanOpt = (d: MoneyData, id?: string): [string, string][] => { const l = id ? d.byId<Loan & { name?: string; lender?: string }>("loans", id) : undefined; return l ? [["~" + l.id, `${loanLbl(l)} · loan`]] : []; };
export const instruments = (d: MoneyData): string[] => [...new Set([
  ...d.live<Rec & { instrument?: string; name?: string }>("holdings").map((h) => String(h.instrument || h.name)),
  ...[...d.live<Rec & { type?: string; instrument?: string }>("txns"), ...d.live<Rec & { type?: string; instrument?: string }>("recurring")].filter((x) => x.type === "investment" && x.instrument).map((x) => x.instrument!),
])];

/** What the investment picker lists: holdings (type, platform), this month's planned buys first, and names used before. */
export function instOptions(d: MoneyData): InstOpt[] {
  const lc = (x: unknown): string => String(x ?? "").trim().toLowerCase(), ym = ymOf(d.today), out = new Map<string, InstOpt>();
  for (const h of d.live<Rec & { instrument?: string; name?: string; type?: string; platform?: string; closed?: boolean }>("holdings")) {
    const n = String(h.instrument || h.name || "").trim(); if (!n || out.has(lc(n))) continue;
    out.set(lc(n), { name: n, sub: String(h.name ?? ""), type: h.type, platform: h.platform });
  }
  for (const r of d.live<Recurring & { instrument?: string; invType?: string }>("recurring")) {
    if (r.type !== "investment" || !r.instrument) continue;
    const o = out.get(lc(r.instrument)) ?? { name: r.instrument, type: r.invType };
    if (recurs(r, ym)) o.planned = true;
    out.set(lc(r.instrument), o);
  }
  for (const t of d.live<Rec & { type?: string; instrument?: string; invType?: string }>("txns")) if (t.type === "investment" && t.instrument && !out.has(lc(t.instrument))) out.set(lc(t.instrument), { name: t.instrument, type: t.invType });
  return [...out.values()];
}

/* ---------- money from loans ---------- */
type Fund = { loan: string; amt: Paise; part?: string };
export function fundsOf(t: Tx): Fund[] {
  if (t.type !== "expense") return [];
  const tot = Math.abs(num(t.amount));
  if ((t.funds ?? []).length) { let left = tot; return t.funds!.map((f) => { const a = Math.max(0, Math.min(num(f.amt), left)); left -= a; return { loan: f.loan ?? "", amt: a, part: f.part || "" }; }).filter((f) => f.loan && f.amt > 0); }
  if (t.fundLoan) return [{ loan: t.fundLoan, amt: Math.min(num(t.fundAmt) || num(t.amount), num(t.amount)), part: "" }];
  if (t.fromLoan) return [{ loan: t.fromLoan, amt: num(t.amount), part: "" }];
  return [];
}
const fundLoanOpts = (d: MoneyData): [string, string][] => [["", "No, my own money"], ...d.live<Loan & { name?: string; lender?: string }>("loans").filter((l) => kindOf(l) !== "cardemi").map((l) => [l.id, loanLbl(l)] as [string, string])];
export const fundsBox = (): string => `<div class="f" id="w_funds"><label>Money from loans</label><div class="fundList"></div><button type="button" class="btn sm fundAdd">+ Add a loan</button><div class="note fundOwn" style="margin:6px 0 0"></div><div class="hint">For borrowed money (from family, a friend or a lender) that came into your account and paid for this.</div></div>`;
/** The "Money from loans" rows. Amounts typed in rupees; `get` returns paise. */
export function fundsUI(d: MoneyData, host: HTMLElement, init: Fund[], totalFn: () => number) {
  const L = fundLoanOpts(d).slice(1);
  let rows = init.map((f) => ({ loan: f.loan, amt: f.amt ? String(f.amt / 100) : "", part: f.part || "own" }));
  const tot = (): number => Math.abs(totalFn() || 0), sum = (): number => rows.reduce((a, r) => a + (parseFloat(String(r.amt).replace(/,/g, "")) || 0), 0);
  const own = (): void => {
    const el = host.querySelector<HTMLElement>(".fundOwn")!;
    if (!rows.some((r) => r.loan)) { el.textContent = "All your own money"; el.classList.remove("warn"); return; }
    const t = tot(), lone = rows.filter((r) => r.loan).length === 1 && !String(rows.find((r) => r.loan)!.amt).trim();
    const rest = lone ? 0 : t - sum();
    el.textContent = rest < -0.5 ? `The loans add up to ${money(Math.round(sum() * 100))}, more than the ${money(Math.round(t * 100))} paid` : `Your own money: ${money(Math.round(Math.max(0, rest) * 100))}`;
    el.classList.toggle("warn", rest < -0.5);
  };
  const draw = (): void => {
    host.querySelector(".fundList")!.innerHTML = rows.map((r, i) => {
      const l = r.loan ? d.byId<Loan & { lender?: string }>("loans", r.loan) : undefined, hy = !!l && kindOf(l) === "hybrid";
      return `<div class="fundrow" data-i="${i}"><select data-k="loan" aria-label="Loan">${[["", "Choose a loan"], ...L].map(([v, x]) => `<option value="${esc(v)}" ${v === r.loan ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
        <input data-k="amt" data-inr type="text" inputmode="decimal" aria-label="Amount from this loan" placeholder="${rows.length === 1 ? "All of it" : "Amount"}" value="${esc(inrFmt(r.amt))}">
        <button type="button" class="btn sm" data-x aria-label="Remove this loan">✕</button>
        ${hy ? `<select data-k="part" class="fpart" aria-label="Which part"><option value="own" ${r.part !== "bank" ? "selected" : ""}>${esc(l!.lender || "Their")}'s own money (interest-free)</option><option value="bank" ${r.part === "bank" ? "selected" : ""}>Bank-loan money (${esc((bankOf(l!) as { lender?: string } | null)?.lender || "bank")}, with interest)</option></select>` : ""}</div>`;
    }).join("");
    own();
  };
  host.addEventListener("change", (e) => { const t = e.target as HTMLInputElement, row = t.closest<HTMLElement>(".fundrow"); if (!row) return; const r = rows[+row.dataset.i!], k = t.dataset.k as "loan" | "amt" | "part" | undefined; if (!r || !k) return; r[k] = t.value; if (k === "loan") draw(); else own(); });
  host.addEventListener("input", (e) => { const t = e.target as HTMLInputElement, row = t.closest<HTMLElement>(".fundrow"); if (!row || t.dataset.k !== "amt") return; rows[+row.dataset.i!]!.amt = t.value; own(); });
  host.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-x]")) { rows.splice(+t.closest<HTMLElement>(".fundrow")!.dataset.i!, 1); draw(); }
    else if (t.closest(".fundAdd")) { rows.push({ loan: "", amt: "", part: "own" }); draw(); }
  });
  draw();
  return {
    refresh: own,
    get(): Fund[] {
      const t = tot(), rs0 = rows.filter((r) => r.loan);
      if (!rs0.length) return [];
      const out = rs0.map((r) => { const l = d.byId<Loan>("loans", r.loan), a = parseFloat(String(r.amt).replace(/,/g, "")); return { loan: r.loan, amt: a > 0 ? a : rs0.length === 1 ? t : 0, ...(l && kindOf(l) === "hybrid" ? { part: r.part === "bank" ? "bank" : "own" } : {}) }; });
      if (out.some((f) => !(f.amt > 0))) throw new Error("Enter how much came from each loan.");
      if (out.reduce((a, f) => a + f.amt, 0) > t + 0.5) throw new Error("The loans add up to more than the amount paid.");
      return out.map((f) => ({ ...f, amt: Math.round(f.amt * 100) }));
    },
  };
}

/* ---------- tags and note suggestions ---------- */
function tagPicker(d: MoneyData, sheet: HTMLElement, initial?: string[]): () => string[] {
  const sel = new Set(initial ?? []), host = sheet.querySelector<HTMLElement>("#w_tags .tagbox")!;
  const draw = (): void => {
    const tags = [...new Set([...allTags(d), ...sel])];
    host.innerHTML = tags.map((g) => `<button type="button" class="tagchip ${sel.has(g) ? "on" : ""}" data-tg="${esc(g)}" aria-pressed="${sel.has(g)}">${esc(g)}</button>`).join("")
      + `<span class="tagnew"><input type="text" id="tagNew" placeholder="New tag" maxlength="30" aria-label="New tag"><button type="button" class="btn sm" id="tagAdd">Add</button></span>`;
    host.querySelectorAll<HTMLElement>("[data-tg]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); const g = b.dataset.tg!; if (sel.has(g)) sel.delete(g); else sel.add(g); draw(); });
    const inp = host.querySelector<HTMLInputElement>("#tagNew")!;
    const add = (): void => { const g = inp.value.trim().replace(/\s+/g, " "); if (!g) return; const ex = [...sel, ...allTags(d)].find((x) => x.toLowerCase() === g.toLowerCase()); sel.add(ex || g); draw(); host.querySelector<HTMLElement>("#tagNew")!.focus(); };
    host.querySelector<HTMLElement>("#tagAdd")!.onclick = (e) => { e.stopPropagation(); add(); };
    inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } };
  };
  draw();
  return () => { const pending = sheet.querySelector<HTMLInputElement>("#tagNew")?.value.trim(); if (pending) { const ex = allTags(d).find((x) => x.toLowerCase() === pending.toLowerCase()); sel.add(ex || pending); } return [...sel]; };
}
function noteSuggest(d: MoneyData, sheet: HTMLElement): void {
  const inp = sheet.querySelector<HTMLInputElement>("#f_note");
  if (!inp) return;
  const stats = new Map<string, { text: string; count: number; last: string }>();
  for (const t of d.live<Tx>("txns")) {
    if (!["expense", "income", "transfer", "investment"].includes(String(t.type))) continue;
    const n = (t.note || "").trim();
    if (!n) continue;
    const k = n.toLowerCase(), e = stats.get(k) ?? { text: n, count: 0, last: "" };
    e.count++;
    if ((t.date ?? "") > e.last) { e.last = t.date ?? ""; e.text = n; }
    stats.set(k, e);
  }
  const all = [...stats.values()];
  inp.setAttribute("autocomplete", "off"); inp.setAttribute("role", "combobox"); inp.setAttribute("aria-autocomplete", "list"); inp.setAttribute("aria-expanded", "false");
  const box = document.createElement("div");
  box.className = "sugg"; box.id = "noteSugg"; box.setAttribute("role", "listbox"); box.hidden = true;
  (inp.parentNode as HTMLElement).style.position = "relative";
  inp.insertAdjacentElement("afterend", box);
  let items: typeof all = [], hi = -1;
  const close = (): void => { box.hidden = true; inp.setAttribute("aria-expanded", "false"); hi = -1; };
  const pick = (v: string): void => { inp.value = v; close(); inp.dispatchEvent(new Event("input", { bubbles: true })); };
  const draw = (): void => {
    const q = inp.value.trim().toLowerCase();
    if (!q) { close(); return; }
    const score = (e: { text: string }): number => { const k = e.text.toLowerCase(); return k === q ? -1 : k.startsWith(q) ? 0 : k.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : k.includes(q) ? 2 : 9; };
    items = all.map((e) => [e, score(e)] as const).filter(([, sc]) => sc >= 0 && sc < 9).sort((a, b) => a[1] - b[1] || b[0].count - a[0].count || b[0].last.localeCompare(a[0].last)).slice(0, 6).map(([e]) => e);
    if (!items.length) { close(); return; }
    box.innerHTML = items.map((e, i) => `<button type="button" role="option" class="sopt ${i === hi ? "on" : ""}" data-i="${i}" aria-selected="${i === hi}"><span>${esc(e.text)}</span><span class="sc">${e.count}×</span></button>`).join("");
    box.hidden = false; inp.setAttribute("aria-expanded", "true");
  };
  inp.addEventListener("input", (e) => { if (e.isTrusted !== false) { hi = -1; draw(); } });
  inp.addEventListener("focus", draw);
  inp.addEventListener("keydown", (e) => {
    if (box.hidden) return;
    if (e.key === "ArrowDown") { e.preventDefault(); hi = Math.min(items.length - 1, hi + 1); draw(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); hi = Math.max(0, hi - 1); draw(); }
    else if (e.key === "Enter" && hi >= 0) { e.preventDefault(); pick(items[hi]!.text); }
    else if (e.key === "Escape") { e.stopPropagation(); close(); }
  });
  box.addEventListener("pointerdown", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-i]"); if (!b) return; e.preventDefault(); pick(items[+b.dataset.i!]!.text); });
  inp.addEventListener("blur", () => window.setTimeout(close, 120));
}

/** A yes/no option on one line, its explanation behind (i) (27 Nov 2026). */
const swRow = (k: string, on: boolean, title: string, why: string, hide = false): string =>
  `<div class="swrow" id="w_${k}" ${hide ? "hidden" : ""}><label class="swt" for="f_${k}">${esc(title)}</label><button type="button" class="swi" data-swi="${k}" aria-expanded="false" aria-controls="why_${k}" aria-label="What is ${esc(title)}?">${INFO_ICON}</button><input type="checkbox" role="switch" class="swck" id="f_${k}" ${on ? "checked" : ""}><p class="swwhy" id="why_${k}" hidden>${esc(why)}</p></div>`;

/** The calculator under the amount (27 Nov 2026): optional, for adding up a bill; "Use" puts the answer in. */
const CALC_KEYS = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ".", "⌫", "+"];
const calcPad = (): string => `<div class="calcp" id="calcPad" hidden><div class="calcd"><span id="calcEx">0</span><b id="calcEq"></b></div><div class="calck">${CALC_KEYS.map((k) => `<button type="button" data-ck="${k}" class="${/\d|\./.test(k) ? "" : "op"}">${k}</button>`).join("")}</div><div class="btns"><button type="button" class="btn" data-ck="C">Clear</button><button type="button" class="btn pri" id="calcUse" disabled>Use it</button></div></div>`;

/* ---------- the transaction form ---------- */
interface TxIn extends Partial<Tx> { pot?: string; invType?: string; units?: number; sale?: boolean; divOf?: string }
export function txnForm(t0: TxIn = {}, preset: TxIn = {}): void {
  if (t0.sale) { saleForm(t0 as never); return; }   // a fund or stock sold: its own form (26 Dec 2026)
  const d = E().data(), S = E().state() as (Record<string, unknown> & { _potNext?: string | null }) | null;
  const isNew = !t0.id;
  const t: TxIn = { type: "expense", date: todayOf(), ...preset, ...t0 };
  if (S && S._potNext) { if (isNew) t.pot = S._potNext; S._potNext = null; }
  const PA = payersAll(d), P = payers(d) as Payer[];
  // form v2 (approved 9 Dec 2026): Note and Tags up front; budget, borrowed money, reserve, already in balances and
  // split behind More (it turns into Less). An entry that uses any of them opens with More open.
  const moreStart = !!(t.budgetId || t.funds?.length || t.pot === "reserve" || t.hist);
  const body = `<div class="txsum" id="txSum" aria-hidden="true" hidden></div>
    <div class="seg" role="group" aria-label="Type" id="tseg">${["expense", "income", "transfer", "investment"].map((k) => `<button type="button" data-k="${k}" aria-pressed="${t.type === k}">${TYPE_LBL[k]}</button>`).join("")}</div><div style="height:12px"></div>
    ${field(["amount", "Amount (₹)", "number", { value: rs(t.amount), step: "0.01", ph: "0.00", neg: 1, hint: "A negative expense, e.g. -500, is a refund or cashback: it reduces that category's spending and adds back to the account." }])}
    ${calcPad()}
    <div class="grid2">${field(["date", "Date", "date", { value: t.date }])}${field(["accountId", "From account", "select", { value: t.paidBy ? "@" + t.paidBy : t.fromLoan ? "~" + t.fromLoan : t.accountId, options: [...accOpts(d, "", t.accountId), ...P.map((p) => ["@" + p.id, p.name] as [string, string]), ...legacyLoanOpt(d, t.fromLoan), ...(t.paidBy && !P.some((p) => p.id === t.paidBy) ? [["@" + t.paidBy, payerLbl(d, t as Tx)] as [string, string]] : [])] }])}</div>
    <p class="note spnote" id="spNote" hidden></p>
    ${field(["forYm", "Counts for", "select", { value: (t as { forYm?: string }).forYm || "", options: [["", mLabel(ymOf(t.date || todayOf()))]], hint: "Salary paid before the 1st? Choose next month: it's in your bank from the day it came, but counts as next month's income and isn't in this month's month-end." }])}

    ${field(["atom", "In this account", "select", { value: (t as { atom?: string }).atom || "", options: [["", "Savings"]] }])}
    ${field(["toAccountId", "To account", "select", { value: t.toAccountId, options: accOpts(d, "", t.toAccountId), hint: "Use transfers for card bill payments, moving money to savings, or withdrawing cash. They don't count as spending." }])}
    ${field(["toAtom", "In the account it goes to", "select", { value: (t as { toAtom?: string }).toAtom || "", options: [["", "Savings"]] }])}
    ${field(["categoryId", "Category", "select", { value: t.categoryId, options: catOpts(d, "expense") }])}
    ${field(["divOf", "Stock", "select", { value: t.divOf === undefined ? "auto" : t.divOf, options: divOptions(d, String(t.note ?? ""), String(t.id ?? "")), hint: "Shows on this stock's page and in your dividends for tax." }])}<div id="kMatch"></div>
    ${field(["instrument", "Investment", "text", { value: t.instrument, ph: "e.g. Nifty 50 index fund SIP", list: "instl", hint: "Only for new money leaving your account. For what you'd already invested, use Accounts → Investments → + Add." }])}<datalist id="instl">${instruments(d).map((i) => `<option value="${esc(i)}">`).join("")}</datalist>
    ${field(["invType", "Investment type", "select", { value: t.invType || "", options: [["", "Choose a type"], ...INV_TYPES.map((x) => [x, x] as [string, string])] }])}
    ${field(["units", "Units bought (optional)", "number", { value: t.units ?? "", step: "any", ph: "e.g. 12.345", hint: "Adds to the holding's units for units × price." }])}
    ${field(["charges", "Charges (₹)", "number", { value: rs(t.charges), step: "0.01", ph: "0.00", hint: "Part of the amount that didn't go into the investment: stamp duty, platform or broker charges. Counted as Fees & Charges; the rest is invested." }])}
    <button type="button" class="linkbtn invmore" id="invMore" hidden>› More: note, tags, already in my balances</button>
    ${field(["note", "Note", "text", { value: t.note, ph: "Optional" }])}
    <div class="f" id="w_tags"><label>Tags</label><div class="tagbox"></div><div class="hint">Tap to tag, e.g. Home, Office, Trip. Use as many as you like.</div></div>
    <button type="button" class="btn txmoreb" id="txMoreBtn" aria-expanded="${moreStart}" aria-controls="txMoreBox">${moreStart ? "Less" : "More"}</button>
    <div class="txmorebox" id="txMoreBox" ${moreStart ? "" : "hidden"}>
    ${field(["budgetId", "Counts toward budget", "select", { value: t.budgetId || "", options: [] }])}
    <details class="txmore" id="w_more" ${t.funds?.length ? "open" : ""}><summary>Paid with borrowed money</summary>${fundsBox()}</details>
    <div class="swl">${swRow("pot", t.pot === "reserve", "Paid from the big-bills reserve", "The reserve pays for this bill (not your emergency fund). Paid by card or from another account? Pay by Tuesday will ask you to move it from the reserve account in the week the card bill is due.", true)}${swRow("hist", !!t.hist, "Already in my balances", "For a past entry you're adding late, when your account balances already include it. It shows in Insights and reports but doesn't change any balance, card bill or loan.")}</div>
    <button type="button" class="btn txsplit" id="spl">Split across categories</button>
    </div>
    ${!isNew && t.type === "transfer" && (t as { parts?: unknown[] }).parts?.length ? `<button type="button" class="btn mknorm" id="mkNormal">Make it a normal transfer</button>` : ""}
    ${!isNew && t.type === "transfer" && t.toAccountId && t.toAccountId === reserveAcc(d)?.id && !(t as { pot?: string }).pot && !((t as { parts?: { pot?: string }[] }).parts ?? []).some((x) => x.pot === "reserve") ? `<button type="button" class="btn mknorm" id="mkRes">Count it as big-bills money</button>` : ""}
    <div class="btns"><button class="btn pri" id="sv" type="button">${isNew ? "Add" : "Save"}</button>${isNew ? "" : '<button class="btn danger" id="dl" type="button">Delete</button>'}<button class="btn" id="cx" type="button">Cancel</button></div>`;
  openSheet(isNew ? "Add transaction" : "Edit transaction", body, (s) => {
    const getTags = tagPicker(d, s, t.tags);
    noteSuggest(d, s);
    let type = String(t.type), first = true;
    let moreOpen = false, dupAsked = "";
    const CUR = t.categoryId;
    const FU = fundsUI(d, $("#mvLayer #w_funds")!, t.fromLoan ? [] : fundsOf(t as Tx), () => parseFloat(val("amount")) || 0);
    const el = <T extends HTMLElement = HTMLElement>(id: string): T => s.querySelector<T>("#" + id)!;
    // (i): the option's explanation, shown and hidden in place
    s.querySelectorAll<HTMLElement>("[data-swi]").forEach((b) => { b.onclick = () => { const w = el("why_" + b.dataset.swi), open = w.hidden; w.hidden = !open; b.setAttribute("aria-expanded", String(open)); }; });
    // the calculator: a key beside the amount opens it
    {
      const amt = el<HTMLInputElement>("f_amount"), pad = el("calcPad"), ex = el("calcEx"), eq = el("calcEq"), use = el<HTMLButtonElement>("calcUse");
      const cb = document.createElement("button");
      cb.type = "button"; cb.className = "btn negbtn calcbtn"; cb.id = "calcBtn"; cb.setAttribute("aria-label", "Calculator"); cb.setAttribute("aria-expanded", "false");
      cb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/></svg>';
      (amt.closest(".negwrap") ?? amt).append(cb);
      let e = "";
      const show = (): void => { ex.textContent = e || "0"; const v = /[-+×÷−]/.test(e.slice(1)) ? calcValue(e) : null; eq.textContent = v === null ? "" : `= ₹${v.toLocaleString("en-IN")}`; use.disabled = calcValue(e) === null; };
      cb.onclick = () => { const open = pad.hidden; pad.hidden = !open; cb.setAttribute("aria-expanded", String(open)); if (open) { e = val("amount").replace(/^-/, ""); show(); } };
      pad.addEventListener("click", (ev) => {
        const k = (ev.target as HTMLElement).closest<HTMLElement>("[data-ck]")?.dataset.ck;
        if (!k) return;
        if (k === "C") e = ""; else if (k === "⌫") e = e.slice(0, -1);
        else if (/[-+×÷−]/.test(k)) e = e && /[-+×÷−]$/.test(e) ? e.slice(0, -1) + k : e ? e + k : e;
        else e += k;
        show();
      });
      use.onclick = () => { const v = calcValue(e); if (v === null) return; amt.value = inrFmt(String(v)); amt.dispatchEvent(new Event("input", { bubbles: true })); pad.hidden = true; cb.setAttribute("aria-expanded", "false"); };
    }
    /* mutual funds: fill the 0.005% stamp duty, stocks their buy charges, until you type your own charges */
    let chgTouched = t.charges != null && (t.charges as unknown) !== "";
    const chgAuto = (): void => {
      if (chgTouched || type !== "investment") return;
      const ty = val("invType") || holdingFor(d, val("instrument"))?.type, a = parseFloat(val("amount"));
      // …and for a stock (9 Dec 2026): STT, stamp duty, exchange and SEBI fees, GST on them (≈0.119% of a delivery buy)
      el<HTMLInputElement>("f_charges").value = a > 0 && ty === "Mutual Fund" ? (stampDuty(Math.round(a * 100)) / 100).toFixed(2) : a > 0 && ty === "Stock" ? (stockCharges(Math.round(a * 100)) / 100).toFixed(2) : "";
    };
    el("f_charges").addEventListener("input", () => { chgTouched = true; });
    el("f_amount").addEventListener("input", chgAuto); el("f_invType").addEventListener("change", chgAuto); el("f_instrument").addEventListener("input", chgAuto);
    // the investment picker (9 Dec 2026): picking a holding fills in its type
    attachInstPicker(s, el<HTMLInputElement>("f_instrument"), () => { const L = instOptions(d), k = (o: InstOpt): number => Number(/kite|zerodha/i.test(String(o.platform ?? ""))); return val("accountId") && val("accountId") === kiteRec(d)?.wallet ? L.sort((a, b) => k(b) - k(a)) : L; }, (o) => {
      if (o?.type && INV_TYPES.includes(o.type)) { const ts = el<HTMLSelectElement>("f_invType"); ts.value = o.type; ts.dispatchEvent(new Event("change", { bubbles: true })); }
    });
    // savings or one of the account's atoms (approved 9 Dec 2026), only for an account that has atoms
    const atomSel = (fid: string, accId: string, keep: string): void => {
      const ats = atomsOf(d.byId<AtomAcc>("accounts", accId)), sel = el<HTMLSelectElement>(`f_${fid}`), cur = sel.value || keep;
      el(`w_${fid}`).hidden = !ats.length;
      if (!ats.length) { sel.value = ""; return; }
      const acc = d.byId<AtomAcc>("accounts", accId)!;
      el(`w_${fid}`).querySelector("label")!.textContent = `In ${acc.name}`;
      sel.innerHTML = [["", "Savings"], ...ats.map((x) => [x.id, x.name])].map(([v, l]) => `<option value="${esc(v!)}" ${v === cur ? "selected" : ""}>${esc(l!)}</option>`).join("");
    };
    const sync = (): void => {
      $$("#tseg button", s).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === type)));
      el("w_toAccountId").hidden = type !== "transfer";
      atomSel("atom", val("accountId"), (t as { atom?: string }).atom || ""); atomSel("toAtom", val("toAccountId"), (t as { toAtom?: string }).toAtom || "");
      if (type !== "transfer") el("w_toAtom").hidden = true;
      el("w_categoryId").hidden = type === "transfer" || type === "investment";
      el("w_instrument").hidden = type !== "investment"; el("w_instrument").querySelector("label")!.textContent = val("accountId") && val("accountId") === kiteRec(d)?.wallet ? "Stock" : "Investment"; el("w_invType").hidden = type !== "investment"; el("w_units").hidden = type !== "investment"; el("w_charges").hidden = type !== "investment";
      {
        const gl = (): void => {
          const ty = val("invType") || holdingFor(d, val("instrument"))?.type, g = ty === "Gold", us = ty === "US Stocks";
          s.querySelector("#w_units label")!.textContent = g ? "Grams bought (optional)" : us ? "Shares bought (optional)" : "Units bought (optional)";
          s.querySelector("#w_units .hint")!.textContent = g ? "Adds to the grams in your gold holding." : us ? "Adds to the shares in this US stock holding. Enter the amount above in ₹, as it left your bank." : "Adds to the holding's units for units × price.";
        };
        gl(); el("f_invType").onchange = gl; el("f_instrument").oninput = gl;
      }
      chgAuto();
      {
        // a card spend counts toward the budget of the month its bill is paid (4 Dec 2026)
        const ym = expMonth(d, { ...t, type, accountId: val("accountId"), date: val("date") || todayOf() } as Txn), bs0 = activeBudgets(d, ym), bsel = el<HTMLSelectElement>("f_budgetId"), keep = bsel.value || t.budgetId || "";
        const onCard = ym !== ymOf(val("date") || todayOf());
        const leftOf = (r: Recurring): number => budgetIn(r as never, ym) - budgetSpent(d, r.id, ym) + (t.budgetId === r.id && t.date && expMonth(d, t as Txn) === ym ? num(t.amount) : 0);
        // a used-up budget is still offered (8 Dec 2026; hidden from 27 Nov), below the others and marked over, so
        // what's spent beyond it is still counted against it
        const bs = bs0, open = bs.filter((r) => leftOf(r) > 50), used = bs.filter((r) => leftOf(r) <= 50);
        const opt = (r: Recurring): string => { const left = leftOf(r); return `<option value="${esc(r.id)}" ${r.id === keep ? "selected" : ""}>${esc(`${r.name} · ${left > 50 ? money(left) + " left" : left >= -50 ? "used up" : "over by " + money(-left)}`)}</option>`; };
        bsel.innerHTML = `<option value="" ${keep ? "" : "selected"}>None</option>${open.map(opt).join("")}${used.length ? `<optgroup label="Used up">${used.map(opt).join("")}</optgroup>` : ""}`;
        el("w_budgetId").hidden = !(type === "expense" || type === "transfer") || !bs.length;
        el("w_budgetId").querySelector("label")!.textContent = onCard ? `Counts toward ${new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long" })}'s budget (when the card's bill is paid)` : "Counts toward budget";
      }
      s.querySelector("#w_accountId label")!.textContent = type === "income" ? "Into account" : "From account";
      el("spl").hidden = type !== "expense";
      el("w_pot").hidden = !(type === "expense" && reserveAcc(d));
      // an investment rarely needs a note, tags or "already in my balances": folded under More (9 Dec 2026)
      { const fold = type === "investment" && !moreOpen && !val("note") && !(t.tags ?? []).length && !el<HTMLInputElement>("f_hist").checked;
        el("invMore").hidden = !fold; el("w_note").hidden = fold; el("w_tags").hidden = fold; el("w_hist").hidden = fold;
        el("txMoreBtn").hidden = fold; }
      const asel = el<HTMLSelectElement>("f_accountId");
      el("w_funds").hidden = type !== "expense" || asel.value.startsWith("~") || asel.value.startsWith("@");
      el("w_more").hidden = el("w_funds").hidden;
      FU.refresh();
      {
        const has = asel.querySelector('option[value^="@"]');
        if (type !== "expense") { if (asel.value.startsWith("~")) asel.value = mainAcc(d)?.id || ""; asel.querySelectorAll('option[value^="~"]').forEach((o) => o.remove()); }
        else if (!asel.querySelector('option[value^="~"]')) for (const [v, l] of legacyLoanOpt(d, t.fromLoan)) { const o = document.createElement("option"); o.value = v; o.textContent = l; asel.appendChild(o); }
        if (type !== "expense") { if (asel.value.startsWith("@")) { asel.value = mainAcc(d)?.id || ""; asel.dispatchEvent(new Event("change", { bubbles: true })); } asel.querySelectorAll('option[value^="@"]').forEach((o) => o.remove()); }
        else if (!has) for (const p of P) { const o = document.createElement("option"); o.value = "@" + p.id; o.textContent = p.name; asel.appendChild(o); }
        const py = type === "expense" && asel.value.startsWith("@") ? PA.find((p) => "@" + p.id === asel.value) : null;
        const fl = type === "expense" && asel.value.startsWith("~");
        el("spNote").hidden = !py && !fl;
        if (py) { el("spNote").textContent = payerNote(py); el("w_budgetId").hidden = true; }
        if (fl) el("spNote").textContent = "Paid straight from the loan: it counts as spending, but no bank balance changes. Record the borrowing on the loan as usual, so it shows what you owe.";
      }
      const sel = el<HTMLSelectElement>("f_categoryId"), kind = type === "income" ? "income" : "expense", opts = catOpts(d, kind);
      const cur = first ? CUR : opts.some(([v]) => v === sel.value) ? sel.value : undefined;
      first = false;
      sel.innerHTML = [["", "Choose a category"], ...opts].map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`).join("");
      divSync(); forSync();
    };
    // Counts for (owner's choice, 29 Dec 2026): income in early for next month. A new salary on the 25th or later
    // starts on next month; once picked by hand, the choice stays (it follows the date's month).
    let forTouched = !isNew, forNext = !!(t as { forYm?: string }).forYm;
    const forSync = (): void => {
      const fs = el<HTMLSelectElement>("f_forYm"), dt = val("date") || todayOf(), ym = ymOf(dt), nx = addM(ym, 1);
      el("w_forYm").hidden = type !== "income";
      fs.innerHTML = `<option value="">${esc(mLabel(ym))}</option><option value="${nx}">${esc(mLabel(nx))} · came in early</option>`;
      if (!forTouched) forNext = type === "income" && /salary|payroll|wages/i.test(catName(d, val("categoryId"))) && +dt.slice(8) >= 25;
      fs.value = forNext ? nx : "";
    };
    el("f_forYm").addEventListener("change", () => { forTouched = true; forNext = !!val("forYm"); });
    el("f_categoryId").addEventListener("change", forSync);
    // a dividend's stock (approved 26 Dec 2026): found from the note, or picked
    const divSync = (): void => {
      el("w_divOf").hidden = !(type === "income" && (isDivCat(d, val("categoryId")) || stockCat(d, val("categoryId")))) || !d.live("holdings").length;
      const o = el<HTMLSelectElement>("f_divOf").options[0]; if (o) o.textContent = divOptions(d, val("note"), String(t.id ?? ""))[0]![1];
      { const m = kiteSays(d, String(t.id ?? "")), b = el("kMatch"); b.innerHTML = m && type === t.type ? `<div class="list" style="margin-bottom:12px"><div class="row">${TICK}<div class="main"><div class="t">${m[0]}</div><div class="s">${esc(m[1])}</div></div></div></div>` : ""; }
    };
    el("f_categoryId").addEventListener("change", divSync); el("f_note").addEventListener("input", divSync);
    $$("#tseg button", s).forEach((b) => b.onclick = () => { type = b.dataset.k!; sync(); });
    el("f_date").addEventListener("change", sync);
    el("f_accountId").addEventListener("change", sync);
    el("f_toAccountId").addEventListener("change", sync);
    el("invMore").onclick = () => { moreOpen = true; setMore(true); sync(); };
    // More / Less (form v2)
    const setMore = (on: boolean): void => { el("txMoreBox").hidden = !on; const b = el("txMoreBtn"); b.textContent = on ? "Less" : "More"; b.setAttribute("aria-expanded", String(on)); };
    el("txMoreBtn").onclick = () => { const on = el("txMoreBox").hidden === true; setMore(on); if (on) el("txMoreBox").scrollIntoView({ block: "nearest", behavior: "smooth" }); };
    // a line at the top keeps the amount, category and account in view once the amount scrolls away
    { const sum = el("txSum"), amt = el("w_amount");
      const txt = (): string => { const a = val("amount"), c = el<HTMLSelectElement>("f_categoryId"), ac = el<HTMLSelectElement>("f_accountId");
        const cn = c.value ? catName(d, c.value) : "", an = (ac.selectedOptions[0]?.textContent || "").split(" · ")[0] || "";
        return [a ? `₹${Number(a).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "", cn, an].filter(Boolean).join(" · "); };
      if (sum && amt && "IntersectionObserver" in window) new IntersectionObserver(([e]) => { const show = !!e && !e.isIntersecting && e.boundingClientRect.top < 200; sum.hidden = !show || !txt(); if (show) sum.textContent = txt(); }, { threshold: 0 }).observe(amt); }
    el("f_amount").addEventListener("input", () => FU.refresh());
    sync();
    el("cx").onclick = closeModal;
    const dl = s.querySelector<HTMLElement>("#dl");
    if (dl) dl.onclick = () => askConfirm("Delete this transaction?", "Delete", () => del("txns", t.id!));
    const mk = s.querySelector<HTMLElement>("#mkNormal");
    if (mk) mk.onclick = () => { closeModal(); normalTransfer(t.id!); };
    const mr = s.querySelector<HTMLElement>("#mkRes");
    if (mr) mr.onclick = () => { closeModal(); bigBillsTransfer(t.id!); };
    el("spl").onclick = () => {
      const amount = parseFloat(val("amount"));
      if (!(amount > 0)) { toast("Enter the full amount first."); return; }
      const acc = val("accountId"), o: TxIn = { ...t, type: "expense", amount: Math.round(amount * 100), date: val("date") || todayOf(), note: val("note"), categoryId: val("categoryId") || t.categoryId };
      if (acc.startsWith("@")) { o.paidBy = acc.slice(1); delete o.accountId; delete o.fromLoan; }
      else if (acc.startsWith("~")) { o.fromLoan = acc.slice(1); delete o.accountId; delete o.paidBy; }
      else { o.accountId = acc; delete o.paidBy; delete o.fromLoan; }
      const tg = getTags();
      if (tg.length) o.tags = tg; else delete o.tags;
      closeModal();
      splitSheet(o);
    };
    el("sv").onclick = () => {
      const amount = parseFloat(val("amount"));
      /* expenses and income may be negative (a refund, reversal or cashback booked against its category); transfers and investments may not */
      if (isNaN(amount) || amount === 0) { toast("Enter an amount."); return; }
      if (amount < 0 && !["expense", "income"].includes(type)) { toast("Only expenses and income can be negative. For money coming back, use a transfer the other way."); return; }
      if (!d.live("accounts").length) { toast("Add an account first under Setup."); return; }
      if (type === "transfer" && val("accountId") === val("toAccountId")) { toast("Pick two different accounts for a transfer."); return; }
      if ((type === "expense" || type === "income") && !val("categoryId")) { toast("Pick a category."); return; }
      const o: TxIn & Record<string, unknown> = { ...t, id: t.id || uid(), type, amount: Math.round(amount * 100), date: val("date") || todayOf(), accountId: val("accountId"), note: val("note") };
      const payer = type === "expense" && String(o.accountId || "").startsWith("@") ? o.accountId!.slice(1) : null, pobj = payer ? PA.find((p) => p.id === payer) : undefined;
      if ((type === "expense" || type === "transfer") && val("budgetId")) o.budgetId = val("budgetId"); else delete o.budgetId;
      const tg = getTags();
      if (pobj && pobj.tag && !tg.some((g) => g.toLowerCase() === pobj.tag!.toLowerCase())) tg.push(allTags(d).find((g) => g.toLowerCase() === pobj.tag!.toLowerCase()) || pobj.tag);
      if (tg.length) o.tags = tg; else delete o.tags;
      if (payer) { o.paidBy = payer; delete o.accountId; delete o.budgetId; } else delete o.paidBy;
      if (type === "expense" && String(o.accountId || "").startsWith("~")) { o.fromLoan = o.accountId!.slice(1); delete o.accountId; } else delete o.fromLoan;
      if (type === "expense" && !o.fromLoan && !o.paidBy) { let fs: Fund[]; try { fs = FU.get(); } catch (e) { toast((e as Error).message); return; } if (fs.length) o.funds = fs; else delete o.funds; } else delete o.funds;
      delete o.fundLoan; delete o.fundAmt;
      if (type === "expense") { if (el<HTMLInputElement>("f_pot").checked) o.pot = "reserve"; else if (o.pot === "reserve") delete o.pot; }
      if (type !== "investment") delete o.charges;
      if (!el("w_atom").hidden && val("atom")) o.atom = val("atom"); else delete o.atom;
      if (type === "transfer" && !el("w_toAtom").hidden && val("toAtom")) o.toAtom = val("toAtom"); else delete o.toAtom;
      if (type === "transfer") { o.toAccountId = val("toAccountId"); delete o.categoryId; delete o.instrument; }
      else if (type === "investment") {
        if (!val("invType")) { toast("Pick the investment type."); return; }
        o.instrument = val("instrument") || "Investment"; o.invType = val("invType");
        { const u = parseFloat(val("units")); if (u > 0) o.units = u; else delete o.units; }
        { const c = parseFloat(val("charges")); if (c >= amount) { toast("Charges must be less than the amount."); return; } if (c > 0) o.charges = Math.round(c * 100); else delete o.charges; }
        delete o.categoryId; delete o.toAccountId;
      } else { o.categoryId = val("categoryId"); delete o.toAccountId; delete o.instrument; }
      if (el("w_divOf").hidden || val("divOf") === "auto") delete o.divOf; else o.divOf = val("divOf");
      // the same dividend twice (one typed, one imported): asked once
      if (isNew && !el("w_divOf").hidden && dupAsked !== `${o.date}|${o.amount}` && d.live<Tx>("txns").some((x) => x.type === "income" && x.date === o.date && num(x.amount) === num(o.amount) && isDivCat(d, x.categoryId))) { dupAsked = `${o.date}|${o.amount}`; toast("A dividend of this amount is already there on this date. Tap Add again to keep both."); return; }
      if (el<HTMLInputElement>("f_hist").checked) o.hist = true; else delete o.hist;
      { const f = val("forYm"); if (type === "income" && f && f > ymOf(String(o.date))) o.forYm = f; else delete (o as Record<string, unknown>).forYm; }
      // a month's set-aside in one transfer: its parts only hold while the transfer stays as recorded
      { const x = o as Record<string, unknown>; if (x.parts && (o.type !== "transfer" || Math.round(num(o.amount)) !== Math.round(num(t.amount)) || o.accountId !== t.accountId || o.toAccountId !== t.toAccountId)) delete x.parts; }
      closeModal();
      upsert("txns", o as Rec);
      toast(isNew ? "Added" : "Saved");
    };
    attachPickers(d, s);
  });
}

/* ---------- split one spend across categories ---------- */
export function splitSheet(base: TxIn): void {
  const d = E().data();
  const total: Paise = num(base.amount);
  const rows: { c: string; a: string }[] = [{ c: base.categoryId || "", a: String(total / 100) }, { c: "", a: "" }];
  const leftTxt = (l: number): string => (Math.abs(l) < 1 ? "✓ Adds up" : l > 0 ? `${money(l)} still to assign` : `${money(-l)} too much`);
  const leftOf = (): number => total - rows.reduce((s, r) => s + (paiseOf(r.a) || 0), 0);
  const draw = (): void => {
    $("#splitRows")!.innerHTML = rows.map((r, i) => `<div class="grid2" style="align-items:end">${field(["sc" + i, i === 0 ? "Category" : "", "select", { value: r.c, options: [["", "Choose"], ...catOpts(d, "expense")] }])}${field(["sa" + i, i === 0 ? "Amount (₹)" : "", "number", { value: r.a, step: "0.01" }])}</div>`).join("");
    $("#splitLeft")!.textContent = leftTxt(leftOf());
    rows.forEach((r, i) => {
      $<HTMLSelectElement>("#f_sc" + i)!.onchange = (e) => { r.c = (e.target as HTMLSelectElement).value; };
      $<HTMLInputElement>("#f_sa" + i)!.oninput = (e) => { r.a = (e.target as HTMLInputElement).value.replace(/,/g, ""); $("#splitLeft")!.textContent = leftTxt(leftOf()); };
    });
  };
  openSheet(`Split ${money(total)}`, `<p class="note">${esc(base.note || "This spend")} · ${fmtD(d, base.date ?? todayOf())} · ${esc(base.paidBy ? payerLbl(d, base as Tx) : accName(d, base.accountId))}. Each part becomes its own entry with the same date, account, note and tags.</p>
    <div id="splitRows"></div><p class="note" id="splitLeft" style="font-weight:700"></p>
    <div class="btns"><button class="btn sm" id="addRow" type="button">+ Add a part</button></div>
    <div class="btns"><button class="btn pri" id="sv" type="button">Save split</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    draw();
    s.querySelector<HTMLElement>("#addRow")!.onclick = () => { rows.push({ c: "", a: "" }); draw(); };
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
    s.querySelector<HTMLElement>("#sv")!.onclick = () => {
      const parts = rows.filter((r) => paiseOf(r.a) > 0);
      if (parts.length < 2) { toast("Add at least two parts."); return; }
      if (parts.some((r) => !r.c)) { toast("Pick a category for each part."); return; }
      if (parts.reduce((x, r) => x + paiseOf(r.a), 0) !== total) { toast("The parts must add up to " + money(total) + "."); return; }
      const gid = base.id || uid(), now = Date.now();
      const ops = parts.map((r, i) => {
        const o: Record<string, unknown> = { ...base, id: i === 0 ? gid : uid(), type: "expense", amount: paiseOf(r.a), categoryId: r.c, splitOf: gid, updatedAt: now };
        delete o.budgetId;
        if (i === 0 && base.budgetId) o.budgetId = base.budgetId;
        return { c: "txns", r: o as Rec };
      });
      closeModal();
      E().write(ops);
      toast(`Split into ${parts.length}`);
    };
  });
}

/* ---------- a month's carried balance ---------- */
export function carrySheet(t: Tx): void {
  const d = E().data();
  const pair = [`carry-out-${t.accountId}-${t.ym}`, `carry-in-${t.accountId}-${t.ym}`].map((id) => d.byId<Tx>("txns", id)).filter((x): x is Tx => !!x && !x.deleted);
  const calc = monthEndBalance(d, t.accountId!, t.ym!);
  openSheet(`${mLabel(t.ym!)} balance carried`, `
    <p class="note">${esc(accName(d, t.accountId))}'s balance for ${mLabel(t.ym!)} is carried to ${mLabel(addM(t.ym!, 1))} as "Last month balance" income, and ${mLabel(t.ym!)} closes at ₹0.00. Your bank balance isn't changed by this.</p>
    ${field(["carry", "Amount carried (₹)", "number", { value: rs(t.carry), step: "0.01", neg: 1, hint: `${accName(d, t.accountId)}'s balance on ${dLabel(lastDay(t.ym!))}: ${money(calc)}. A negative amount carries a shortfall: type the amount, then tap − / +.` }])}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="rc" type="button">Use calculated</button><button class="btn danger" id="dl" type="button">Remove</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
    s.querySelector<HTMLElement>("#rc")!.onclick = () => { $<HTMLInputElement>("#mvLayer #f_carry")!.value = inrFmt(calc / 100); };
    s.querySelector<HTMLElement>("#dl")!.onclick = () => askConfirm(`Remove the ${mLabel(t.ym!)} carry-over? It won't be added again automatically.`, "Remove", () => {
      const now = Date.now();
      E().write(pair.map((x) => ({ c: "txns", r: { ...x, deleted: true, updatedAt: now } })));
    });
    s.querySelector<HTMLElement>("#sv")!.onclick = () => {
      const v = parseFloat(val("carry"));
      if (isNaN(v)) { toast("Enter an amount."); return; }
      const p = Math.round(v * 100), now = Date.now();
      closeModal();
      E().write(pair.map((x) => ({ c: "txns", r: { ...x, carry: p, amount: Math.abs(p), updatedAt: now } })));
      toast("Carry-over updated");
    };
  });
}
export { catName };

/**
 * Make it a normal transfer (approved, 16 Dec 2026): a parked or set-aside transfer keeps its date, accounts and
 * amount; only what it was for comes off, so the bills and reserve it covered show as not done. Optionally the
 * account stops parking bills too.
 */
/** A transfer already into the reserve's account counted as big-bills money, all or part (approved mockup, 21 Dec
    2026). Money parked by it becomes big-bills money instead; the rest stays free. */
export function bigBillsTransfer(id: string): void {
  const d = E().data(), t = d.byId<Txn & { parts?: Array<{ pot?: string; park?: string; back?: string; amt: Paise }>; note?: string }>("txns", id);
  if (!t) return;
  const to = accName(d, String(t.toAccountId ?? "")), total = num(t.amount);
  const kept = (t.parts ?? []).filter((x) => !x.park), room = total - kept.reduce((x, p) => x + num(p.amt), 0);
  const held = reserveState(d).held;
  openSheet("Count as big-bills money?", `<p>${money(total)} from ${esc(accName(d, String(t.accountId ?? "")))} on ${esc(fmtD(d, t.date ?? todayOf()))} is already in ${esc(to)}. Count it toward the big-bills reserve from that day.</p>
    ${field(["bba", "How much (₹)", "number", { value: rs(room), step: "0.01" }])}
    <p class="note" id="bbn"></p>
    <div class="btns"><button class="btn pri" type="button" id="bbGo">Count it</button><button class="btn" type="button" id="cx">Cancel</button></div>`, (sh) => {
    const amt = (): Paise => Math.round((parseFloat(val("bba")) || 0) * 100);
    const nt = (): void => { sh.querySelector<HTMLElement>("#bbn")!.textContent = `Big bills will then hold ${money(held + Math.max(0, amt()))}. What's left of the transfer stays free money in ${to}.`; };
    sh.querySelector<HTMLInputElement>("#f_bba")!.addEventListener("input", nt); nt();
    sh.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
    sh.querySelector<HTMLElement>("#bbGo")!.onclick = () => {
      const a = amt();
      if (!(a > 0)) { toast("Enter an amount above zero."); return; }
      if (a > room + 0.5) { toast(`Only ${money(room)} of this transfer is free to count.`); return; }
      const r: Record<string, unknown> = { ...t, parts: [...kept, { pot: "reserve", amt: a }], updatedAt: Date.now() };
      if (!t.note || /^Parked for/.test(String(t.note))) r.note = "Set aside for big bills";
      E().write([{ c: "txns", r: r as Rec }]);
      closeModal(); toast(`${money(a)} counted as big-bills money`);
    };
  });
}

export function normalTransfer(id: string): void {
  const d = E().data(), t = d.byId<Txn & { parts?: Array<{ park?: string }>; note?: string }>("txns", id);
  if (!t || !t.parts?.length) return;
  const to = d.byId<Rec & { name?: string; park?: boolean }>("accounts", String(t.toAccountId ?? "")), from = accName(d, String(t.accountId ?? ""));
  const parked = t.parts.some((x) => x.park), mon = mLabel(ymOf(t.date ?? todayOf()));
  openSheet("Make it a normal transfer?", `<p>${esc(from)} → ${esc(to?.name ?? "")}, ${money(num(t.amount))} on ${esc(fmtD(d, t.date ?? todayOf()))} stays as it is; only "${esc(t.note || "set aside")}" comes off. Balances don't change.</p>
    <p class="note">${parked ? `${esc(mon)}'s parked bills then show as not parked, and are paid from wherever each one is set to be paid.` : `${esc(mon)}'s set-aside then shows as not done.`}</p>
    ${parked && to?.park ? `<label class="opt"><input type="checkbox" id="f_unpark"><div><b>Also stop parking bills in ${esc(to.name ?? "")}</b><span>The Park card won't come back on the 1st. You can turn it on again by editing ${esc(to.name ?? "the account")}.</span></div></label>` : ""}
    <div class="btns"><button class="btn pri" type="button" id="mnGo">Make it normal</button><button class="btn" type="button" id="cx">Cancel</button></div>`, (sh) => {
    sh.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
    sh.querySelector<HTMLElement>("#mnGo")!.onclick = () => {
      const r: Record<string, unknown> = { ...t, updatedAt: Date.now() };
      delete r.parts;
      if (/^(Parked for|Set aside for)/.test(String(t.note ?? ""))) r.note = "";
      const ops: { c: string; r: Rec }[] = [{ c: "txns", r: r as Rec }];
      if (to && sh.querySelector<HTMLInputElement>("#f_unpark")?.checked) ops.push({ c: "accounts", r: { ...to, park: false, updatedAt: Date.now() } as Rec });
      E().write(ops);
      closeModal(); toast("Now a normal transfer");
    };
  });
}
