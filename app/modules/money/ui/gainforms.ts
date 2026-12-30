/**
 * Forms for funds and stocks (approved mockups, 26 Dec 2026): a purchase added by hand (gives units you already hold
 * their date; changes no balance), a sale (one entry: money into the bank, units out), how a holding is taxed, your
 * slab, and which stock a dividend came from.
 */
import { esc } from "../../../core/dom.ts";
import { num, type MoneyData, type Paise, type Rec, type Txn } from "../calc/data.ts";
import { kiteStock } from "../calc/kitelink.ts";
import { todayOf } from "../calc/dates.ts";
import { mainAcc } from "../calc/forecast.ts";
import { fyOf, holdingSum } from "../calc/invest.ts";
import { fmtD } from "../calc/plan.ts";
import { clearMatch, fifo, GAIN_TYPES, holdGains, isLong, KIND_LBL, kindOfTax, longFrom, slabOf, taxOn, yearGains, type GHold, type GTrade, type TaxKind } from "../calc/gains.ts";
import { money } from "../views/txlist.ts";
import { accOpts, askConfirm, closeModal, field, openSheet, rs, toast, val } from "./kit.ts";
import { del, E, uid, upsert } from "./env.ts";

export const signed = (p: Paise): string => `${p < -50 ? "−" : ""}${money(Math.round(Math.abs(p) / 100) * 100)}`;
export const qty = (q: number): string => q.toLocaleString("en-IN", { maximumFractionDigits: 4 });
export const unitName = (h: GHold | undefined, q = 2): string => (h?.type === "Gold" ? (q === 1 ? "gram" : "grams") : h?.type === "Mutual Fund" ? (q === 1 ? "unit" : "units") : q === 1 ? "share" : "shares");
const n = (id: string): number => { const v = parseFloat(val(id).replace(/,/g, "")); return isFinite(v) ? v : 0; };
const holds = (d: MoneyData): GHold[] => d.live<GHold>("holdings").filter((h) => GAIN_TYPES.includes(String(h.type))).sort((a, b) => String(a.name).localeCompare(String(b.name)));
const isUsd = (h: GHold | undefined): boolean => h?.type === "US Stocks" && h.ccy === "USD";
const btns = (id: string | undefined, add: string, extra = ""): string => `<div class="btns"><button class="btn pri" id="sv" type="button">${id ? "Save" : add}</button>${extra}${id ? '<button class="btn danger" id="dl" type="button">Delete</button>' : ""}<button class="btn" id="cx" type="button">Cancel</button></div>`;
const holdOpts = (d: MoneyData): [string, string][] => holds(d).map((h) => [h.id, `${h.name} · ${h.type}`]);
const noHolds = (d: MoneyData): boolean => { if (holds(d).length) return false; toast("Add the fund or stock under Investments first."); return true; };

/* ---------- a purchase, by hand ---------- */
type HandTrade = GTrade & { fee?: number };
export function buyForm(t0: Partial<HandTrade> = {}, how = "For units you already hold: this gives them their date. Your balances and units don't change."): void {
  const d = E().data(); if (noHolds(d)) return;
  const id0 = t0.id, body = `<p class="note" style="margin-top:0">${esc(how)}</p>
    ${field(["ghold", "Fund or stock", "select", { value: t0.hold || holds(d)[0]!.id, options: holdOpts(d) }])}
    ${field(["gdate", "Date bought", "date", { value: t0.date || "" }])}
    <div class="grid2">${field(["gqty", "Units", "number", { value: t0.qty ?? "", step: "any" }])}${field(["gprice", "Price per unit (₹)", "number", { value: t0.price ?? "", step: "any" }])}</div>
    ${field(["gfee", "Charges, if any (₹)", "number", { value: t0.fee || "", step: "0.01" }])}
    <div class="card gsum" id="gsum" aria-live="polite"></div>
    ${btns(id0, "Save", id0 ? "" : '<button class="btn" id="sv2" type="button">Save and add the next one</button>')}`;
  openSheet(id0 ? "Edit a purchase" : "Add a purchase", body, (s) => {
    const q$ = (id: string): HTMLElement => s.querySelector<HTMLElement>("#" + id)!, H = (): GHold | undefined => E().data().byId<GHold>("holdings", val("ghold"));
    const draw = (): void => {
      const h = H(), us = isUsd(h), q = n("gqty"), p = n("gprice"), date = val("gdate"), k = h ? kindOfTax(h) : "equity";
      q$("w_gqty").querySelector("label")!.textContent = h?.type === "Gold" ? "Grams" : h?.type === "Mutual Fund" ? "Units" : "Shares";
      q$("w_gprice").querySelector("label")!.textContent = `Price per ${unitName(h, 1)} (${us ? "$" : "₹"})`;
      q$("w_gfee").querySelector("label")!.textContent = `Charges, if any (${us ? "$" : "₹"})`;
      const f = (v: number): string => (us ? "$" + v.toLocaleString("en-US", { maximumFractionDigits: 2 }) : money(Math.round(v * 100)));
      const L = date ? longFrom(k, date) : "", rows: string[] = [`<span>You paid</span><b>${q > 0 && p > 0 ? f(q * p + n("gfee")) : "…"}</b>`, `<span>Long-term from</span><b>${date ? (L ? fmtD(E().data(), L) : "Never, taxed at your slab") : "…"}</b>`];
      let warn = "";
      if (h && q > 0) {
        const g = holdGains(E().data(), h), dated = g.lots.reduce((a, l) => a + l.q, 0) - (id0 && t0.hold === h.id ? num(t0.qty) : 0);
        const same = g.evs.some((e) => e.id !== id0 && e.side === "buy" && e.d === date && Math.abs(e.q - q) < 0.001);
        if (same) warn = "This purchase is already here, on the same date with the same units.";
        else if (dated + q > g.units + 0.001) warn = `You hold ${qty(g.units)} ${unitName(h, g.units)} and ${qty(dated)} have a date already. If you sold some later, add the sale too.`;
      }
      q$("gsum").innerHTML = `<div class="kv" style="margin-top:0">${rows.join("")}</div>${warn ? `<p class="note gwarn">${esc(warn)}</p>` : ""}`;
    };
    s.addEventListener("input", draw); s.addEventListener("change", draw); draw();
    const save = (more: boolean): void => {
      const h = H(), q = n("gqty"), p = n("gprice"), date = val("gdate");
      if (!h || !date) { toast("Pick the date it was bought."); return; }
      if (date > todayOf()) { toast("The date can't be in the future."); return; }
      if (!(q > 0) || !(p > 0)) { toast("Enter the units and the price."); return; }
      const us = isUsd(h), fee = n("gfee");
      const r: Record<string, unknown> = { ...t0, id: id0 || `hand:${uid()}`, broker: "By hand", hold: h.id, sym: String(h.name ?? ""), isin: "", date, side: "buy", qty: q, price: p, ex: "", at: "" };
      if (fee > 0) r.fee = fee; else delete r.fee;
      if (us) r.ccy = "USD"; else delete r.ccy;
      if (!more) closeModal();
      upsert("trades", r as Rec);
      toast(id0 ? "Saved" : "Purchase added");
      if (more) { for (const x of ["gdate", "gqty", "gprice", "gfee"]) s.querySelector<HTMLInputElement>(`#f_${x}`)!.value = ""; draw(); s.querySelector<HTMLElement>("#f_gdate")!.focus(); }
    };
    q$("sv").onclick = () => save(false);
    const b2 = s.querySelector<HTMLElement>("#sv2"); if (b2) b2.onclick = () => save(true);
    q$("cx").onclick = closeModal;
    const dl = s.querySelector<HTMLElement>("#dl"); if (dl) dl.onclick = () => askConfirm("Delete this purchase? Its units will have no date again.", "Delete", () => del("trades", id0!));
  });
}

/* ---------- a sale ---------- */
type SaleTxn = Txn & { instrument?: string; invType?: string; units?: number; sale?: boolean; pastIncl?: string; salePrice?: number; saleFee?: Paise; note?: string; hist?: boolean };
/** What one sale makes: its long- and short-term gain, units it has no purchase for, and the tax it adds this year. */
function saleMakes(d: MoneyData, h: GHold, date: string, q: number, p: number, skip?: string): { lt: number; st: number; short: number; tax: number | null } {
  const g = holdGains(d, h), F = fifo([...g.evs.filter((e) => e.id !== skip), { d: date, side: "sell", q, p, src: "entry", id: "new" }], g.offs), kind = kindOfTax(h);
  let lt = 0, st = 0; const Y = yearGains(d, fyOf(date)), b = { ...Y.b };
  for (const x of F.sold) if (x.id === "new") { const long = isLong(kind, x.bought, x.d), v = x.got - x.cost; if (long) lt += v; else st += v; b[long ? (kind === "equity" ? "ltFree" : "lt") : kind === "equity" ? "st20" : "slab"] += v; }
  return { lt, st, short: F.short.filter((x) => x.id === "new").reduce((a, x) => a + x.q, 0), tax: skip ? null : taxOn(b, slabOf(d)) - Y.tax };
}
export function saleForm(t0: Partial<SaleTxn> = {}, pre: { hold?: string; units?: number } = {}): void {
  const d = E().data(); if (noHolds(d)) return;
  const lc = (x: unknown): string => String(x ?? "").trim().toLowerCase(), id0 = t0.id;
  const h0 = pre.hold || (t0.instrument ? holds(d).find((h) => lc(h.instrument || h.name) === lc(t0.instrument))?.id : "") || holds(d)[0]!.id, hh = d.byId<GHold>("holdings", h0);
  const body = `${field(["ghold", "Fund or stock", "select", { value: h0, options: holdOpts(d) }])}
    ${field(["gdate", "Date sold", "date", { value: t0.date || d.today }])}
    <div class="grid2">${field(["gqty", "Units", "number", { value: t0.units ? Math.abs(t0.units) : pre.units ?? "", step: "any" }])}${field(["gprice", "Price per unit (₹)", "number", { value: t0.salePrice ?? (id0 || isUsd(hh) ? "" : hh?.price ?? ""), step: "any" }])}</div>
    ${field(["ggot", "Amount received (₹)", "number", { value: rs(t0.amount != null ? Math.abs(num(t0.amount)) : ""), step: "0.01" }])}
    ${field(["gfee", "Charges, if any (₹)", "number", { value: rs(t0.saleFee), step: "0.01" }])}
    ${field(["gacc", "Money received in", "select", { value: t0.accountId || mainAcc(d)?.id || "", options: accOpts(d, "", t0.accountId) }])}
    <label class="opt"><input type="checkbox" id="f_ghist" ${t0.hist ? "checked" : ""}><div><b>Already in my balances and units</b><span>For an older sale, when the money and the units held already include it. Only the gain is added.</span></div></label>
    <div class="card gsum" id="gsum" aria-live="polite"></div>
    ${btns(id0, "Save the sale")}`;
  openSheet(id0 ? "Edit a sale" : "Add a sale", body, (s) => {
    const q$ = (id: string): HTMLElement => s.querySelector<HTMLElement>("#" + id)!, H = (): GHold | undefined => d.byId<GHold>("holdings", val("ghold"));
    const got = (): Paise => { const h = H(); return Math.round((isUsd(h) ? n("ggot") : n("gqty") * n("gprice") - n("gfee")) * 100); };
    const draw = (): void => {
      const h = H(), us = isUsd(h), q = n("gqty"), date = val("gdate"), g = got();
      q$("w_gprice").hidden = us; q$("w_gfee").hidden = us; q$("w_ggot").hidden = !us;
      q$("w_gqty").querySelector("label")!.textContent = h?.type === "Gold" ? "Grams" : h?.type === "Mutual Fund" ? "Units" : "Shares";
      if (!h || !(q > 0) || !(g > 0) || !date) { q$("gsum").innerHTML = `<p class="note" style="margin:0">Enter the ${unitName(h)} and the ${us ? "amount" : "price"} to see the gain and its tax.</p>`; return; }
      const m = saleMakes(d, h, date, q, g / q, id0), k = kindOfTax(h);
      q$("gsum").innerHTML = `<b>What this sale makes</b><div class="kv"><span>LTCG</span><b>${signed(m.lt)}</b><span>STCG</span><b>${signed(m.st)}</b>${m.tax === null ? "" : `<span>${m.tax < -50 ? "Lowers this year's tax by" : "Adds to this year's tax"}</span><b>${signed(Math.abs(m.tax))}</b>`}<span>You received</span><b>${money(g)}</b></div>
        ${m.short > 0.001 ? `<p class="note gwarn">${qty(m.short)} ${unitName(h, m.short)} have no purchase date before this sale, so their gain is left out. Add the purchase to count it.</p>` : ""}${k === "us" ? '<p class="note">US gains use today\'s dollar rate for both prices, so this is close, not exact.</p>' : ""}`;
    };
    s.addEventListener("input", draw); s.addEventListener("change", draw); draw();
    q$("sv").onclick = () => {
      const h = H(), q = n("gqty"), date = val("gdate"), a = got(), hist = s.querySelector<HTMLInputElement>("#f_ghist")!.checked;
      if (!h || !date) { toast("Pick the date it was sold."); return; }
      if (date > todayOf()) { toast("The date can't be in the future."); return; }
      if (!(q > 0) || !(a > 0)) { toast(isUsd(h) ? "Enter the shares and the amount received." : "Enter the units and the price."); return; }
      if (!hist && !val("gacc")) { toast("Pick where the money came in."); return; }
      const mine = id0 && !t0.hist && lc(t0.instrument) === lc(h.instrument || h.name) ? Math.abs(num(t0.units)) : 0, held = holdingSum(d, h).units + mine;
      if (!hist && q > held + 0.0005) { toast(`You hold ${qty(held)} ${unitName(h, held)}. For an older sale, tick "Already in my balances and units".`); return; }
      const o: Record<string, unknown> = { ...t0, id: id0 || uid(), type: "investment", sale: true, date, amount: -a, units: -q, instrument: String(h.instrument || h.name), invType: h.type, accountId: val("gacc"), note: t0.note ?? "" };
      if (isUsd(h)) { delete o.salePrice; delete o.saleFee; } else { o.salePrice = n("gprice"); if (n("gfee") > 0) o.saleFee = Math.round(n("gfee") * 100); else delete o.saleFee; }
      if (hist) o.hist = true; else delete o.hist;
      { const incl = h.inclTo || h.history?.[0]?.date || ""; if (!hist && incl && date <= incl) o.pastIncl = incl; else delete o.pastIncl; }
      closeModal(); upsert("txns", o as Rec); toast(id0 ? "Saved" : "Sale added");
    };
    q$("cx").onclick = closeModal;
    const dl = s.querySelector<HTMLElement>("#dl"); if (dl) dl.onclick = () => askConfirm("Delete this sale? The units and the money go back to how they were.", "Delete", () => del("txns", id0!));
  });
}

/* ---------- how it's taxed, and your slab ---------- */
const KIND_WHY: Record<Exclude<TaxKind, "us">, string> = {
  equity: "Over 12 months: 12.5% above ₹1.25 lakh a year. Else 20%.", listed: "Over 12 months: 12.5%. Else your slab.", other: "Over 24 months: 12.5%. Else your slab.", debt: "Bought from April 2023: always your slab. Older units, over 24 months: 12.5%.",
};
export function kindSheet(hid: string): void {
  const h = E().data().byId<GHold>("holdings", hid); if (!h) return;
  const cur = kindOfTax(h);
  openSheet("How is it taxed?", `<p class="note" style="margin-top:0">${esc(h.name)}. Guessed from its name until you choose.</p><div class="list">${(Object.keys(KIND_WHY) as (keyof typeof KIND_WHY)[]).map((k) => `<button type="button" class="row tap gpick" data-k="${k}" aria-pressed="${k === cur}"><div class="main"><div class="t">${KIND_LBL[k]}${k === cur ? ' <span class="pill good">Now</span>' : ""}</div><div class="s">${KIND_WHY[k]}</div></div></button>`).join("")}</div><div class="btns"><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    s.querySelectorAll<HTMLElement>("[data-k]").forEach((b) => { b.onclick = () => { closeModal(); upsert("holdings", { ...h, taxKind: b.dataset.k } as Rec); toast("Saved"); }; });
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
  });
}
export function slabSheet(): void {
  const d = E().data(), cur = slabOf(d) * 100;
  const S: [number, string][] = [[0, "No tax"], [5, "5%"], [10, "10%"], [15, "15%"], [20, "20%"], [25, "25%"], [30, "30%"]];
  openSheet("Your tax slab", `<p class="note" style="margin-top:0">The highest rate your income reaches this year. Gold, debt funds and US stocks sold early are taxed at this rate.</p>${field(["gslab", "Highest rate", "select", { value: String(cur), options: S.map(([v, l]) => [String(v), l]) }])}<div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    s.querySelector<HTMLElement>("#sv")!.onclick = () => { const v = +val("gslab"); closeModal(); upsert("settings", { ...(d.byId("settings", "tax") ?? {}), id: "tax", slab: v } as Rec); toast("Saved"); };
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
  });
}

/* ---------- which stock a dividend came from ---------- */
/** The choices: found from the note, not linked, or one of your holdings. */
export function divOptions(d: MoneyData, note: string, id = ""): [string, string][] {
  const k = kiteStock(d).get(id), m = clearMatch(d, note), nm = m ? d.byId<GHold>("holdings", m)?.name : "";
  return [["auto", k ? `From Kite: ${k.name}` : nm ? `From the note: ${nm}` : "From the note: no clear match"], ["", "Not a stock's dividend"], ...holds(d).filter((h) => h.type !== "Gold").map((h) => [h.id, `${h.name} · ${h.type}`] as [string, string])];
}
export function linkDiv(id: string, hid: string | undefined): void {
  const t = E().data().byId<Txn & { divOf?: string }>("txns", id); if (!t) return;
  const o: Record<string, unknown> = { ...t }; if (hid === undefined) delete o.divOf; else o.divOf = hid;
  upsert("txns", o as Rec);
}
export function divSheet(id: string): void {
  const d = E().data(), t = d.byId<Txn & { divOf?: string; note?: string }>("txns", id); if (!t) return;
  openSheet("Which stock?", `<p class="note" style="margin-top:0">${esc(t.note || "Dividend")} · ${money(num(t.amount))} · ${fmtD(d, t.date ?? "")}</p>${field(["gdiv", "This dividend came from", "select", { value: t.divOf === undefined ? "auto" : t.divOf, options: divOptions(d, String(t.note ?? "")) }])}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    s.querySelector<HTMLElement>("#sv")!.onclick = () => { const v = val("gdiv"); closeModal(); linkDiv(id, v === "auto" ? undefined : v); toast("Saved"); };
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
  });
}
