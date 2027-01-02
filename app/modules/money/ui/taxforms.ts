/**
 * The tax page's forms (approved mockups, 26 Dec 2026): a payslip read on this phone and checked by you, a month by hand,
 * an expected bonus, a US dividend in dollars, and what else was already paid. Only the figures are saved, never the PDF.
 */
import { num, type MoneyData, type Paise, type Rec } from "../calc/data.ts";
import { addDays, addM, mLabel, todayOf, ymOf, type YM } from "../calc/dates.ts";
import { fyOf } from "../calc/invest.ts";
import { fmtD } from "../calc/plan.ts";
import { bankFor, bonusDue, fyMonths, netOf, payRec, payRecs, payYear, readSlip, type Pay, type Slip } from "../calc/salary.ts";
import { regimeTax, taxYear, taxYearRec, usDivs, type UsDiv } from "../calc/tax.ts";
import type { GHold } from "../calc/gains.ts";
import { oldDeductions } from "../calc/olddeductions.ts";
import { money } from "../views/txlist.ts";
import { askConfirm, closeModal, field, openSheet, rs, toast, val } from "./kit.ts";
import { del, E, upsert, uid } from "./env.ts";
import { pdfLines } from "./pdf.ts";
import { txnForm } from "./txform.ts";

const P = (id: string): Paise => { const v = parseFloat(val(id).replace(/,/g, "")); return isFinite(v) ? Math.round(v * 100) : 0; };
const N = (id: string): number => { const v = parseFloat(val(id).replace(/,/g, "")); return isFinite(v) ? v : 0; };
const act = (s: HTMLElement, id: string, fn: () => void): void => { const b = s.querySelector<HTMLElement>("#" + id); if (b) b.onclick = fn; };
/** The months a payslip can be for: this tax year and the one before, newest first. */
const months = (d: MoneyData, also?: YM): [string, string][] => { const fy = fyOf(d.today), M = [...fyMonths(fy - 1), ...fyMonths(fy)]; if (also && !M.includes(also)) M.push(also); return M.sort().reverse().map((m) => [m, mLabel(m)]); };

/* ---------- one month's payslip: read from a PDF, or typed ---------- */
interface PayIn { ym: YM; pay: Partial<Pay>; src: "pdf" | "hand"; slip?: Slip }
export function payForm(x: PayIn): void {
  const d = E().data(), p = x.pay, had = payRec(d, x.ym), pdf = x.src === "pdf";
  const f = (id: string, l: string, v: Paise | undefined): string => field([id, `${l} (₹)`, "number", { value: rs(v ?? 0), step: "0.01" }]);
  const top = !pdf ? `<p class="note" style="margin-top:0">${had ? "Change what's wrong." : "Filled in from your nearest month. Change only what's different. No salary that month? Make gross pay 0."}</p>`
    : x.slip!.sure ? `<p class="note" style="margin-top:0"><b>Read from your PDF.</b> Gross pay minus the deductions equals the net pay on it. Check each figure, then save.</p>`
      : `<div class="card gflag"><b>Check these carefully</b><p class="cnote">The figures read from the PDF don't add up to its net pay${x.slip!.net ? ` of ${money(x.slip!.net)}` : ""}. Correct them from your payslip.</p></div>`;
  openSheet(pdf ? "Check the payslip" : had ? "Edit salary" : "Enter salary by hand", `${top}
    ${field(["pym", "Month it's for", "select", { value: x.ym, options: months(d, x.ym) }])}
    ${f("pg", "Gross pay, bonus included", p.gross)}
    <div class="grid2">${f("pe", "Your EPF", p.epf)}${f("pp", "Professional tax", p.pt)}</div>
    <div class="grid2">${f("px", "Income tax (TDS)", p.tds)}${f("po", "Other deductions", p.other)}</div>
    <div class="grid2">${f("pb", "Bonus in this month", p.bonus)}${f("pm", "Meal card (Sodexo, Pluxee)", p.meal)}</div>
    <div class="card gsum" id="psum" aria-live="polite"></div>${pdf ? '<p class="note">The PDF was read on this phone and isn\'t kept or uploaded. Only these figures are saved, encrypted.</p>' : ""}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button>${had && !pdf ? '<button class="btn danger" id="dl" type="button">Delete</button>' : ""}<button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    const now = (): Pay => ({ gross: P("pg"), epf: P("pe"), pt: P("pp"), tds: P("px"), other: P("po"), bonus: P("pb"), meal: P("pm") });
    const draw = (): void => {
      const q = now(), net = netOf(q), ym = val("pym") as YM, b = net > 0 ? bankFor(d, ym, net) : null;
      s.querySelector("#psum")!.innerHTML = `<div class="kv" style="margin-top:0"><span>Net pay</span><b>${net < 0 ? "−" : ""}${money(Math.abs(net))}</b></div>${b === null ? '<p class="note">No salary entry found for it in your bank yet.</p>' : Math.abs(b - net) <= 100 ? '<p class="note"><b>Matches your bank.</b></p>' : `<p class="note gwarn">Your bank got ${money(b)}, a difference of ${money(Math.abs(b - net))}.</p>`}${!pdf && had ? "" : payRec(d, ym) ? `<p class="note gwarn">${mLabel(ym)} is already here. Saving replaces it.</p>` : ""}`;
    };
    s.addEventListener("input", draw); s.addEventListener("change", draw); draw();
    act(s, "sv", () => {
      const q = now(), ym = val("pym") as YM;
      if (Object.values(q).some((v) => num(v) < 0)) { toast("Amounts can't be negative."); return; }
      if (netOf(q) < 0) { toast("The deductions are more than the gross pay."); return; }
      if (q.bonus > q.gross) { toast("Gross pay should include the bonus."); return; }
      const now0 = Date.now(), ops = [{ c: "settings", r: { id: `pay:${ym}`, ...q, src: x.src, updatedAt: now0 } as Rec }];
      if (had && !pdf && ym !== x.ym) ops.push({ c: "settings", r: { ...had, deleted: true, updatedAt: now0 } as Rec });
      closeModal(); E().write(ops); toast(`${mLabel(ym)} saved`);
    });
    act(s, "cx", closeModal); act(s, "dl", () => askConfirm(`Delete ${mLabel(x.ym)}'s salary figures? Your bank entries stay.`, "Delete", () => del("settings", `pay:${x.ym}`)));
  });
}
export function handMonth(ym0?: YM): void {
  const d = E().data(), now = ymOf(d.today), R = payRecs(d), ym = ym0 ?? fyMonths(fyOf(d.today)).filter((m) => m <= now && !payRec(d, m)).pop() ?? now, had = payRec(d, ym);
  const near = had ?? R.filter((r) => r.ym < ym && num(r.gross) > 0).pop() ?? R.find((r) => num(r.gross) > 0);
  const p: Partial<Pay> = near ? { gross: num(near.gross), epf: num(near.epf), pt: num(near.pt), tds: num(near.tds), other: num(near.other), bonus: num(near.bonus), meal: num(near.meal) } : {};
  if (!had && near && num(near.bonus)) { const m = payYear(d, fyOf(`${ym}-01`)).find((q) => q.ym === ym); p.gross = num(near.gross) - num(near.bonus); p.bonus = 0; if (m) p.tds = m.tds; }
  payForm({ ym, pay: p, src: "hand" });
}
/** Payslip PDFs: read here, one after the other, each checked before it's saved. */
export async function payslipFile(file: File, password?: string): Promise<void> {
  toast("Reading the payslip…");
  let lines: string[];
  try { lines = await pdfLines(file, password); } catch (e) {
    if ((e as { name?: string }).name === "PasswordException") { askPassword(file, !!password); return; }
    console.warn("payslip", (e as Error).name); toast("Couldn't open this file as a PDF."); return;
  }
  const r = readSlip(lines);
  if (r.gross === undefined && r.net === undefined) {
    openSheet("Couldn't read this payslip", `<p>${lines.length ? "The figures aren't laid out in a way this can read." : "It's a picture, not text, so there's nothing to read."} Enter the month by hand from it.</p><div class="btns"><button class="btn pri" id="hd" type="button">Enter by hand</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => { act(s, "hd", () => handMonth(r.ym)); act(s, "cx", closeModal); });
    return;
  }
  const d = E().data();
  payForm({ ym: r.ym && r.ym <= ymOf(d.today) ? r.ym : addM(ymOf(d.today), -1), src: "pdf", slip: r, pay: { gross: r.gross ?? 0, epf: r.epf, pt: r.pt, tds: r.tds, other: r.other, bonus: r.bonus, meal: r.meal } });
}
function askPassword(file: File, wrong: boolean): void {
  openSheet("This PDF has a password", `<p class="note" style="margin-top:0">${wrong ? "That password didn't open it. " : ""}It's used once to open the file and isn't saved.</p>${field(["ppw", "PDF password", "password", {}])}<div class="btns"><button class="btn pri" id="sv" type="button">Open</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    s.querySelector<HTMLInputElement>("#f_ppw")!.autocomplete = "off";
    act(s, "sv", () => { const v = s.querySelector<HTMLInputElement>("#f_ppw")!.value; if (!v) return; closeModal(); void payslipFile(file, v); }); act(s, "cx", closeModal);
  });
}

/* ---------- an expected bonus ---------- */
export function bonusForm(ym0?: YM): void {
  const d = E().data(), fy = fyOf(d.today), now = ymOf(d.today), open = payYear(d, fy).filter((m) => m.kind === "estimate" && m.ym >= now);
  if (!payYear(d, fy).length) { toast("Add one payslip first."); return; }
  const ym = ym0 ?? open.find((m) => m.bonusDue)?.ym ?? open[open.length - 1]?.ym;
  if (!ym) { toast("Every month of this year already has its payslip."); return; }
  const had = bonusDue(d, ym);
  openSheet("Expected bonus", `${field(["ba", "Bonus before tax (₹)", "number", { value: rs(had || ""), step: "1" }])}${field(["bm", "Paid with the salary of", "select", { value: ym, options: open.map((m) => [m.ym, mLabel(m.ym)]) }])}
    <div class="card gsum" id="bsum" aria-live="polite"></div><p class="note">Counted once. That month's payslip replaces it.</p>
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button>${had ? '<button class="btn danger" id="dl" type="button">Remove</button>' : ""}<button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    const draw = (): void => {
      const a = P("ba"); if (!(a > 0)) { s.querySelector("#bsum")!.innerHTML = '<p class="note" style="margin:0">Enter the bonus to see its tax.</p>'; return; }
      const T = taxYear(d, fy, (e) => oldDeductions(d, fy, e)), base = T.salary - T.mealNew - had, inc = (g: Paise): number => Math.max(0, g - 7500000) + T.interest + T.indDiv + T.usDiv, x = regimeTax(inc(base + a), T.taxGains, false).tax - regimeTax(inc(base), T.taxGains, false).tax;
      s.querySelector("#bsum")!.innerHTML = `<div class="kv" style="margin-top:0"><span>Extra tax, new regime</span><b>${money(x)}</b><span>You get</span><b>${money(a - x)}</b></div><p class="note">Your employer usually cuts this tax from the bonus, so what's left to pay stays about the same.</p>`;
    };
    s.addEventListener("input", draw); draw();
    act(s, "sv", () => { const a = P("ba"), m = val("bm"); if (!(a > 0)) { toast("Enter the bonus."); return; } const t = Date.now(), ops = [{ c: "settings", r: { id: `bonus:${m}`, amount: a, updatedAt: t } as Rec }]; if (had && m !== ym) ops.push({ c: "settings", r: { id: `bonus:${ym}`, deleted: true, updatedAt: t } as unknown as Rec }); closeModal(); E().write(ops); toast("Bonus saved"); });
    act(s, "dl", () => { closeModal(); del("settings", `bonus:${ym}`); toast("Removed"); }); act(s, "cx", closeModal);
  });
}

/** A dividend from a stock's own page (27 Dec 2026): a US one in dollars, any other as income, linked to it. */
export function addDividend(hold: string): void {
  const d = E().data(), h = d.byId<GHold>("holdings", hold); if (!h) return;
  if (h.type === "US Stocks") { usDivForm(undefined, hold); return; }
  const c = divCat(d); if (!c) { toast(NO_DIVCAT); return; }
  txnForm({}, { type: "income", categoryId: c, divOf: hold, note: `${String(h.name)} dividend` });
}
/** Your income category for dividends. */
export const divCat = (d: MoneyData): string | undefined => d.live<{ id: string; name?: string; kind?: string }>("categories").find((q) => q.kind === "income" && /dividend/i.test(String(q.name)))?.id;
export const NO_DIVCAT = "Add an income category called Dividends first, in Settings, so it's counted.";

/* ---------- a US dividend, in dollars ---------- */
export function usDivForm(id?: string, hold0?: string): void {
  const d = E().data(), t: Partial<UsDiv> = id ? d.byId<UsDiv>("settings", id) ?? {} : {}, H = d.live<GHold>("holdings").filter((h) => h.type === "US Stocks");
  if (!H.length) { toast("Add the US stock under Investments first."); return; }
  const lastRate = usDivs(d)[0]?.rate ?? H.find((h) => num(h.fx) > 0)?.fx ?? "";
  openSheet(id ? "Edit a US dividend" : "Add a US dividend", `<p class="note" style="margin-top:0">For dividends that stay in dollars with your broker. No bank balance changes.</p>
    ${field(["uh", "Share or ETF", "select", { value: t.hold ?? hold0 ?? H[0]!.id, options: H.map((h) => [h.id, String(h.name)]) }])}${field(["ud", "Date paid", "date", { value: t.date ?? d.today }])}
    <div class="grid2">${field(["ug", "Before tax ($)", "number", { value: t.usd ?? "", step: "0.01" }])}${field(["ut", "US tax cut ($)", "number", { value: t.usTax ?? "", step: "0.01" }])}</div>
    ${field(["ur", "Rupees for $1", "number", { value: t.rate ?? lastRate, step: "any", hint: " " }])}<div class="card gsum" id="usum" aria-live="polite"></div>
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button>${id ? '<button class="btn danger" id="dl" type="button">Delete</button>' : ""}<button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    let taxOwn = t.usTax != null; s.querySelector("#f_ut")!.addEventListener("input", () => { taxOwn = true; });
    s.querySelector("#f_ug")!.addEventListener("input", () => { if (!taxOwn) s.querySelector<HTMLInputElement>("#f_ut")!.value = N("ug") > 0 ? (N("ug") * 0.25).toFixed(2) : ""; });
    const draw = (): void => {
      const dt = val("ud"), g = N("ug"), x = N("ut"), r = N("ur");
      if (dt) s.querySelector("#w_ur .hint")!.textContent = `The tax rules use SBI's TT buying rate of ${fmtD(E().data(), addDays(`${dt.slice(0, 7)}-01`, -1))}. This starts from ${usDivs(d).length ? "the last one you used" : "today's rate"}, so change it if you know SBI's.`;
      s.querySelector("#usum")!.innerHTML = `<div class="kv" style="margin-top:0"><span>Counted as income</span><b>${money(Math.round(g * r * 100))}</b><span>US tax cut</span><b>${money(Math.round(x * r * 100))}</b><span>You received</span><b>$${(g - x).toFixed(2)}</b></div>`;
    };
    s.addEventListener("input", draw); draw();
    act(s, "sv", () => {
      const g = N("ug"), x = N("ut"), r = N("ur"), dt = val("ud"), hold = val("uh");
      if (!dt || dt > todayOf()) { toast("Pick the date it was paid."); return; }
      if (!(g > 0) || !(r > 0)) { toast("Enter the dividend and the dollar rate."); return; }
      if (x < 0 || x >= g) { toast("The US tax must be less than the dividend."); return; }
      closeModal(); upsert("settings", { ...t, id: id ?? `udiv:${uid()}`, hold, date: dt, usd: g, usTax: x, rate: r } as Rec); toast(id ? "Saved" : "Dividend added");
    });
    act(s, "dl", () => askConfirm("Delete this dividend?", "Delete", () => del("settings", id!))); act(s, "cx", closeModal);
  });
}

/* ---------- already paid, and other deductions ---------- */
export function otherForm(fy: number): void {
  const d = E().data(), r = taxYearRec(d, fy);
  openSheet("Other tax details", `${field(["ot", "TDS on interest and dividends (₹)", "number", { value: rs(r.tds), step: "1", hint: "From your AIS or Form 26AS. Not your salary's TDS." }])}${field(["oa", "Advance tax you've paid (₹)", "number", { value: rs(r.advance), step: "1" }])}${field(["oh", "HRA and other old-regime deductions (₹)", "number", { value: rs(r.hra), step: "1", hint: "Only what isn't found from your entries: 80C, NPS, health insurance and home loans are." }])}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    act(s, "sv", () => { const o = { ...r, tds: P("ot"), advance: P("oa"), hra: P("oh") }; if (o.tds < 0 || o.advance < 0 || o.hra < 0) { toast("Amounts can't be negative."); return; } closeModal(); upsert("settings", o as Rec); toast("Saved"); });
    act(s, "cx", closeModal);
  });
}
