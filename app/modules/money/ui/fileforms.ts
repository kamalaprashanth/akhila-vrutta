/** The forms behind "File it yourself" (approved 2 Jan 2027): your employer, tax cut by others, tax you paid, a sale outside the brokers' files, company addresses, the site's questions; and the whole return handed over as Excel or PDF. */
import { type MoneyData, type Paise, type Rec } from "../calc/data.ts";
import { caFile, caName } from "../calc/cafile.ts";
import { ASKS, CUT_LBL, doneRec, SECTIONS, taxInfo, type CutKind, type CutRec, type DoneRec, type MoreInt, type PaidRec, type SaleRec } from "../calc/taxdetails.ts";
import { filedRec } from "../calc/taxfile.ts";
import type { TaxYear } from "../calc/tax.ts";
import { caPack, caYears, fyName } from "../calc/usca.ts";
import { canShareBlobs, saveBlob, shareBlobs } from "../../../core/files.ts";
import { closeModal, field, openSheet, rs, toast, val } from "./kit.ts";
import { del, E, uid, upsert } from "./env.ts";
import { XL } from "./xlsxw.ts";

const P = (id: string): Paise => { const v = parseFloat(val(id).replace(/,/g, "")); return isFinite(v) ? Math.round(v * 100) : 0; };
const btn = (s: HTMLElement, id: string, fn: () => void): void => { const b = s.querySelector<HTMLElement>("#" + id); if (b) b.onclick = fn; };
const foot = (had: boolean): string => `<div class="btns"><button class="btn pri" id="sv" type="button">Save</button>${had ? '<button class="btn danger" id="dl" type="button">Delete</button>' : ""}<button class="btn" id="cx" type="button">Cancel</button></div>`;
const TAN = /^[A-Z]{4}\d{5}[A-Z]$/;
const tanOk = (t: string): boolean => { if (!t || TAN.test(t)) return true; toast("A TAN has 4 letters, 5 digits and a letter, like BLRA12345B."); return false; };
const inYear = (fy: number, day: string): boolean => { if (day >= `${fy}-04-01` && day <= `${fy + 1}-03-31`) return true; toast(`Pick a day in the tax year ${fyName(fy)}.`); return false; };
const first = (d: MoneyData, fy: number): string => (d.today <= `${fy + 1}-03-31` ? d.today : `${fy + 1}-03-31`);

export function employerForm(): void {
  const r = taxInfo(E().data());
  openSheet("Your employer", `${field(["temp", "Name", "text", { value: r.emp ?? "" }])}${field(["ttan", "TAN", "text", { value: r.tan ?? "", ph: "BLRA12345B", hint: "On Form 130 (Form 16)" }])}${field(["tadr", "Address", "textarea", { value: r.addr ?? "" }])}${foot(false)}`, (s) => {
    btn(s, "sv", () => { const tan = val("ttan").toUpperCase().replace(/\s/g, ""); if (!tanOk(tan)) return; const rec = { ...r, emp: val("temp"), tan, addr: val("tadr") } as Rec; closeModal(); upsert("settings", rec); toast("Saved"); }); btn(s, "cx", closeModal);
  });
}
export function cutForm(fy: number, id?: string, kind0: CutKind = "bond"): void {
  const d = E().data(), r: Partial<CutRec> = (id ? d.byId<CutRec>("settings", id) : undefined) ?? {}, k0 = r.kind ?? kind0;
  openSheet(id ? "Edit tax cut" : "Tax cut by others", `<p class="note" style="margin-top:0">From Form 16A, or the bond app's tax report. Your salary's tax comes from your payslips.</p>${field(["ck", "On", "select", { value: k0, options: Object.entries(CUT_LBL) as [string, string][] }])}${field(["cf", "Who cut it", "text", { value: r.from ?? "" }])}
    <div class="grid2">${field(["ct", "Their TAN", "text", { value: r.tan ?? "" }])}${field(["cs", "Section", "text", { value: r.sec ?? SECTIONS[k0] }])}</div>${field(["cd", "Date paid", "date", { value: r.date ?? first(d, fy) }])}
    <div class="grid2">${field(["ci", "Before tax (₹)", "number", { value: rs(r.income ?? ""), step: "0.01" }])}${field(["cx1", "Tax cut (₹)", "number", { value: rs(r.tax ?? ""), step: "0.01" }])}</div>${foot(!!id)}`, (s) => {
    s.querySelector<HTMLSelectElement>("#f_ck")!.addEventListener("change", () => { s.querySelector<HTMLInputElement>("#f_cs")!.value = SECTIONS[val("ck") as CutKind]; });
    btn(s, "sv", () => { const tan = val("ct").toUpperCase().replace(/\s/g, ""), income = P("ci"), tax = P("cx1"), date = val("cd"); if (!val("cf")) { toast("Enter who cut it."); return; } if (!(income > 0) || tax < 0 || tax >= income) { toast("The tax must be less than the amount before it."); return; } if (!inYear(fy, date) || !tanOk(tan)) return; const rec = { ...r, id: id ?? `taxcut:${uid()}`, kind: val("ck"), from: val("cf"), tan, sec: val("cs"), date, income, tax } as Rec; closeModal(); upsert("settings", rec); toast("Saved"); });
    btn(s, "dl", () => { closeModal(); del("settings", id!); toast("Deleted"); }); btn(s, "cx", closeModal);
  });
}
export function moreIntForm(fy: number, id?: string): void {
  const d = E().data(), r: Partial<MoreInt> = (id ? d.byId<MoreInt>("settings", id) : undefined) ?? {};
  openSheet(id ? "Edit interest" : "Interest not in your accounts", `<p class="note" style="margin-top:0">For interest in your AIS that no account here shows. It counts for the tax only. No bank balance changes.</p>${field(["mf", "Paid by", "text", { value: r.from ?? "" }])}${field(["mk", "Kind", "select", { value: r.kind ?? "savings", options: [["savings", CUT_LBL.savings], ["fd", CUT_LBL.fd], ["bond", CUT_LBL.bond]] }])}<div class="grid2">${field(["md", "Date", "date", { value: r.date ?? first(d, fy) }])}${field(["ma", "Amount (₹)", "number", { value: rs(r.amount ?? ""), step: "0.01" }])}</div>${foot(!!id)}`, (s) => {
    btn(s, "sv", () => { const amount = P("ma"), date = val("md"); if (!val("mf")) { toast("Enter who paid it."); return; } if (!(amount > 0)) { toast("Enter the amount."); return; } if (!inYear(fy, date)) return; const rec = { ...r, id: id ?? `taxinc:${uid()}`, from: val("mf"), kind: val("mk"), date, amount } as Rec; closeModal(); upsert("settings", rec); toast("Saved"); });
    btn(s, "dl", () => { closeModal(); del("settings", id!); toast("Deleted"); }); btn(s, "cx", closeModal);
  });
}
const DONE: [Exclude<keyof DoneRec, "on" | "id" | "updatedAt" | "deleted">, string, string][] = [["salary", "Salary, after the standard deduction", ""], ["other", "Income from other sources", ""], ["tax", "Tax, with cess", ""], ["late", "Interest for paying late", "Sections 234A, 234B and 234C"], ["cut", "Tax already cut (TDS)", ""], ["paid", "Tax you paid yourself", ""], ["lossSt", "Short-term loss carried forward", "Schedule CFL, the last row"], ["lossLt", "Long-term loss carried forward", "Schedule CFL, the last row"]];
/** The return as the tax office accepted it. */
export function doneForm(fy: number): void {
  const r = doneRec(E().data(), fy) ?? ({ id: `taxdone:${fy}` } as DoneRec), had = !!doneRec(E().data(), fy);
  openSheet(`${fyName(fy)}, as filed`, `<p class="note" style="margin-top:0">From the filed form, or the tax office's order (the intimation mail). Losses carried forward come off next year's gains.</p>${field(["nd", "Accepted on", "date", { value: r.on ?? "" }])}${DONE.map(([k, l, hint]) => field([`n_${String(k)}`, `${l} (₹)`, "number", { value: rs((r[k] as number | undefined) ?? ""), step: "1", ...(hint ? { hint } : {}) }])).join("")}${foot(had)}`, (s) => {
    btn(s, "sv", () => { const rec = { ...r, on: val("nd") } as Record<string, unknown>; let any = false; for (const [k] of DONE) { if (val(`n_${String(k)}`) === "") { delete rec[k as string]; continue; } const v = P(`n_${String(k)}`); if (v < 0) { toast("Type each amount without a minus."); return; } rec[k as string] = v; any = true; } if (!any) { toast("Enter at least one amount."); return; } closeModal(); upsert("settings", rec as unknown as Rec); toast("Saved"); });
    btn(s, "dl", () => { closeModal(); del("settings", r.id); toast("Deleted"); }); btn(s, "cx", closeModal);
  });
}
export function ownPaidForm(fy: number, id?: string): void {
  const d = E().data(), r: Partial<PaidRec> = (id ? d.byId<PaidRec>("settings", id) : undefined) ?? {};
  openSheet(id ? "Edit tax you paid" : "Tax you paid", `<p class="note" style="margin-top:0">For the tax year ${fyName(fy)}. The BSR code and number are on the challan.</p>${field(["ok", "Kind", "select", { value: r.kind ?? "self", options: [["advance", "Advance tax"], ["self", "Self-assessment tax, when filing"]] }])}<div class="grid2">${field(["od", "Date", "date", { value: r.date ?? d.today }])}${field(["oam", "Amount (₹)", "number", { value: rs(r.amount ?? ""), step: "1" }])}</div><div class="grid2">${field(["ob", "BSR code", "text", { value: r.bsr ?? "" }])}${field(["on", "Challan number", "text", { value: r.no ?? "" }])}</div>${foot(!!id)}`, (s) => {
    btn(s, "sv", () => { const amount = P("oam"); if (!(amount > 0)) { toast("Enter the amount."); return; } if (val("ob") && !/^\d{7}$/.test(val("ob"))) { toast("A BSR code has 7 digits."); return; } const rec = { ...r, id: id ?? `taxpaid:${uid()}`, kind: val("ok"), fy, date: val("od"), bsr: val("ob"), no: val("on"), amount } as Rec; closeModal(); upsert("settings", rec); toast("Saved"); });
    btn(s, "dl", () => { closeModal(); del("settings", id!); toast("Deleted"); }); btn(s, "cx", closeModal);
  });
}
export function saleForm(fy: number, id?: string): void {
  const d = E().data(), r: Partial<SaleRec> = (id ? d.byId<SaleRec>("settings", id) : undefined) ?? {};
  openSheet(id ? "Edit a sale" : "Add something sold", `<p class="note" style="margin-top:0">For what your brokers' files don't have, such as bonds. Shares and funds you hold here are counted already. No bank balance changes.</p>${field(["sn", "Name", "text", { value: r.name ?? "" }])}<div class="grid2">${field(["si", "ISIN", "text", { value: r.isin ?? "" }])}${field(["su", "Units", "number", { value: r.units ?? "", step: "any", hint: " " }])}</div><div class="grid2">${field(["sb", "Bought", "date", { value: r.bought ?? "" }])}${field(["ss", "Sold", "date", { value: r.sold ?? first(d, fy) }])}</div><div class="grid2">${field(["sc", "Cost (₹)", "number", { value: rs(r.cost ?? ""), step: "0.01" }])}${field(["sg", "Sale value (₹)", "number", { value: rs(r.got ?? ""), step: "0.01" }])}</div>${field(["sl", "Listed on an exchange?", "select", { value: r.listed === false ? "n" : "y", options: [["y", "Yes: long-term after 12 months"], ["n", "No: long-term after 24 months"]] }])}${foot(!!id)}`, (s) => {
    btn(s, "sv", () => { const cost = P("sc"), got = P("sg"), b = val("sb"), x = val("ss"), isin = val("si").toUpperCase(); if (!val("sn")) { toast("Enter its name."); return; } if (!b || !x || b > x) { toast("Pick both dates, the purchase first."); return; } if (!inYear(fy, x)) return; if (!(cost > 0) || got < 0) { toast("Enter the cost and the sale value."); return; } if (isin && !/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) { toast("An ISIN has 12 letters and digits."); return; } const rec = { ...r, id: id ?? `taxsale:${uid()}`, name: val("sn"), isin, units: parseFloat(val("su")) || 0, bought: b, sold: x, cost, got, listed: val("sl") !== "n" } as Rec; closeModal(); upsert("settings", rec); toast("Saved"); });
    btn(s, "dl", () => { closeModal(); del("settings", id!); toast("Deleted"); }); btn(s, "cx", closeModal);
  });
}
/** Every broker and company abroad that the return asks an address and ZIP for. */
export const abroadNames = (d: MoneyData, fy: number): string[] => { if (!caYears(d).includes(fy)) return []; const p = caPack(d, fy); return [...new Set([...p.accounts.map((a) => a.site.name), ...p.lots.map((l) => l.name)])]; };
export function addressForm(fy: number): void {
  const d = E().data(), r = taxInfo(d), L = abroadNames(d, fy); if (!L.length) { toast("No shares abroad that year."); return; }
  openSheet("Addresses abroad", `<p class="note" style="margin-top:0">The return asks the address and ZIP of each broker and company. They're kept for next year.</p>${L.map((n, i) => field([`ab${i}`, n, "text", { value: r.cos?.[n] ?? "", ph: "Street, city, state, ZIP" }])).join("")}${foot(false)}`, (s) => {
    btn(s, "sv", () => { const cos = { ...(r.cos ?? {}) }; L.forEach((n, i) => { const v = val(`ab${i}`); if (v) cos[n] = v; else delete cos[n]; }); const rec = { ...r, cos } as Rec; closeModal(); upsert("settings", rec); toast("Saved"); }); btn(s, "cx", closeModal);
  });
}
export function asksForm(fy: number): void {
  const d = E().data(), r = filedRec(d, fy), before = filedRec(d, fy - 1), banks = d.live<{ id: string; name?: string; type?: string; hidden?: boolean }>("accounts").filter((a) => a.type === "bank" && !a.hidden).map((a) => String(a.name));
  openSheet("The tax site's questions", `${ASKS.map(([k, q]) => field([`q${k}`, q, "select", { value: r.ans?.[k] ?? before.ans?.[k] ?? "", options: [["", "Not answered"], ["n", "No"], ["y", "Yes"]] }])).join("")}${field(["qbank", "Bank for a refund", "select", { value: r.bank ?? before.bank ?? "", options: [["", "Not picked"], ...banks.map((b) => [b, b] as [string, string])], hint: "Only its name is kept here. You pick the account on the tax site." }])}${foot(false)}`, (s) => {
    btn(s, "sv", () => { const ans: Record<string, string> = {}; for (const [k] of ASKS) if (val(`q${k}`)) ans[k] = val(`q${k}`); const rec = { ...r, ans, bank: val("qbank") } as Rec; closeModal(); upsert("settings", rec); toast("Saved"); }); btn(s, "cx", closeModal);
  });
}
export function paperTick(fy: number, k: string): void { const r = filedRec(E().data(), fy), p = { ...(r.papers ?? {}) }; if (p[k]) delete p[k]; else p[k] = Date.now(); E().write([{ c: "settings", r: { ...r, papers: p, updatedAt: Date.now() } as Rec }]); }

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** The whole return as one file, through the share sheet; where there isn't one, it's saved. */
export async function returnShare(fy: number, T: TaxYear, kind: "xlsx" | "pdf"): Promise<void> {
  try {
    const d = E().data(), F = caFile(d, fy, T), name = `${caName(fy)}.${kind}`, blob = kind === "xlsx" ? new Blob([XL.book(F.sheets) as BlobPart], { type: XLSX }) : new Blob([(await import("../../records/pdf.ts")).tablePdf(`Tax return details, ${fyName(fy)}`, "For form ITR-2, amounts in rupees. Worked out from the owner's records, to be checked before filing", F.tables, F.lines)], { type: "application/pdf" });
    if (canShareBlobs([{ name, blob }])) { await shareBlobs([{ name, blob }]); return; } toast(await saveBlob(name, blob.type, blob));
  } catch (e) { toast(`Couldn't share it: ${e instanceof Error ? e.message : String(e)}`); }
}

