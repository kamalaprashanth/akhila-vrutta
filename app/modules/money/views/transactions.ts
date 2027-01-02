/**
 * The Transactions page: drawn by Akhila Vrutta from the encrypted store (paise). Its state (filter, month,
 * selection) is the planner's shared page state, which the planner's other pages also set when they link here.
 */
import { isNew } from "../../../core/look.ts";
import { newEntries } from "../../../orbit/entries.ts";
import { maskLoans } from "../calc/hidden.ts";
import { addM, todayOf } from "../calc/dates.ts";
import { MoneyData, type Rec } from "../calc/data.ts";
import { activityHtml, blankFilter, txMatches, txMoreOn, txMoreSet, type TxFilter, type TxState } from "./txlist.ts";
import type { Page } from "./pages.ts";
import { carrySheet, txnForm } from "../ui/txform.ts";
import { bulkAct, cleanupSheet, txFilterSheet } from "../ui/txsheets.ts";
import type { Tx } from "./txlist.ts";

/** The planner's state object (shared, live). */
export interface PlannerState extends TxState { view: string; f: TxFilter; sel?: Set<string> }

let qTimer = 0, keepFocus = false;
export const txPage: Page = {
  html(d, h) {
    const S = h.state();
    S.f = S.f || blankFilter();
    S.cv = S.cv || {};
    return (isNew() ? newEntries : activityHtml)(d, { f: S.f, month: S.month, txLimit: S.txLimit, selOn: S.selOn, sel: S.sel, cv: S.cv, pkOpen: S.pkOpen, intOpen: S.intOpen, txFind: S.txFind });
  },
  after(root) {
    if (!keepFocus) return;
    keepFocus = false;
    const el = root.querySelector<HTMLInputElement>("#txq");
    if (el) { el.focus({ preventScroll: true }); el.setSelectionRange(el.value.length, el.value.length); }
  },
  act(el, h, redraw) {
    const s = h.state(), d = el.dataset, f = s.f;
    const reset = (): void => { s.txLimit = 0; redraw(); };
    if (d.tx !== undefined) {
      const t = h.data().byId<Tx>("txns", d.tx);
      if (s.selOn) {
        if (!t || t.type === "carry") return;
        s.sel = s.sel || new Set();
        if (s.sel.has(d.tx)) s.sel.delete(d.tx); else s.sel.add(d.tx);
        return redraw();
      }
      if (t && t.type === "carry") return carrySheet(t);
      if (t && ["expense", "income", "transfer", "investment"].includes(String(t.type))) return txnForm({ ...t });
      return false;   // loan entries, EPF / PPF lines and trades: the planner opens them
    }
    if (d.ftag !== undefined) { f.tag = f.tag === d.ftag ? "" : d.ftag; return reset(); }
    if (d.ftype !== undefined) { f.type = d.ftype; return reset(); }
    if (d.fcat !== undefined) { f.cat = d.fcat; s.cv = { ...s.cv, open: true, other: false }; return reset(); }
    if (d.ccv !== undefined) { s.cv = { ...s.cv, view: d.ccv as "list" | "share" | "trend", chart: undefined, open: true }; return redraw(); }
    if (d.ccother !== undefined) { s.cv = { ...s.cv, other: true, open: true }; return redraw(); }
    if (d.ccp !== undefined) { const per = d.ccp as "month" | "12" | "yr"; s.cv = { ...s.cv, per, open: true }; if (per === "month" && f.period !== "month") { f.period = "month"; f.from = f.to = ""; } return reset(); }
    if (d.ccsm !== undefined) { s.month = addM(s.month, +d.ccsm); if (f.period !== "month") { f.period = "month"; f.from = f.to = ""; } s.cv = { ...s.cv, per: "month", open: true }; return reset(); }
    if (d.ccsy !== undefined) { s.cv = { ...s.cv, syr: +d.ccsy, open: true }; return redraw(); }
    if (d.ccr !== undefined) { s.cv = { ...s.cv, range: d.ccr === "yr" ? "yr" : "12", open: true }; return redraw(); }
    if (d.ccy !== undefined) { s.cv = { ...s.cv, yr: +d.ccy, open: true }; return redraw(); }
    if (d.ccm !== undefined) { f.period = "month"; f.from = f.to = ""; s.month = d.ccm as typeof s.month; s.cv = { ...s.cv, open: true }; return reset(); }
    if (d.fclear !== undefined) {
      const k = d.fclear;
      if (k === "all") s.f = blankFilter("all");
      else if (k === "type") f.type = "all";
      else if (k === "period") { f.period = "month"; f.from = f.to = ""; }
      else if (k === "amt") { f.min = f.max = ""; }
      else if (k === "uncat") f.uncat = false;
      else (f as unknown as Record<string, string>)[k] = "";
      return reset();
    }
    if (d.view !== undefined) {
      const v = h.data().byId<Rec & { f?: Partial<TxFilter> }>("views", d.view);
      if (v) { s.f = { ...blankFilter(), ...v.f }; reset(); }
      return;
    }
    if (d.bulk !== undefined) {
      if (d.bulk === "all") {
        const data = h.data();
        s.sel = s.sel || new Set();
        for (const t of data.live<Rec & { type?: string }>("txns")) if (txMatches(data, t, f, s.month) && t.type !== "carry") s.sel.add(t.id);
        return redraw();
      }
      return bulkAct(d.bulk);
    }
    if (d.intfold !== undefined) { const o = new Set(s.intOpen ?? []); if (o.has(d.intfold)) o.delete(d.intfold); else o.add(d.intfold); s.intOpen = [...o]; return redraw(); }
    if (d.m !== undefined) { s.month = addM(s.month, Number(d.m)); return redraw(); }
    switch (el.id) {
      case "txFind": if (s.txFind || f.q) { s.txFind = false; f.q = ""; return reset(); } s.txFind = true; keepFocus = true; return redraw();
      case "txFilters": return txFilterSheet();
      case "txClean": el.closest("details")?.removeAttribute("open"); return cleanupSheet();
      case "txMoreSum": txMoreSet(!txMoreOn()); return redraw();
      case "txSel": s.selOn = true; s.sel = s.sel || new Set(); s.sel.clear(); return redraw();
      case "pkFold": s.pkOpen = !s.pkOpen; return redraw();
      case "txMore": s.txLimit = (s.txLimit || 300) + 300; return redraw();
    }
    return false;
  },
  input(t, h, redraw) {
    if (t.id !== "txq") return false;
    window.clearTimeout(qTimer);
    qTimer = window.setTimeout(() => { h.state().f.q = t.value.trim(); h.state().txLimit = 0; h.state().txFind = true; keepFocus = true; redraw(); }, 250);
  },
  change(t, h, redraw) {
    if (t.id === "mpick" && /^\d{4}-\d{2}$/.test(t.value)) { h.state().month = t.value; redraw(); }
  },
};

/** The stored money data as the calculations read it. `mask` (the screens, 21 Dec 2026): loans marked hidden are
    still counted everywhere but named "Other loan" (their lender and notes blank, their name taken out of entries'
    notes) until the secret key is typed in Search. Anything that writes or shares a loan reads it unmasked. */
export function moneyData(all: (c: string) => Rec[], collections: readonly string[], mask = false): MoneyData {
  const cols: Record<string, Rec[]> = {};
  for (const c of collections) cols[c] = all(c);
  if (mask) maskLoans(cols);
  return new MoneyData(cols, todayOf());
}
