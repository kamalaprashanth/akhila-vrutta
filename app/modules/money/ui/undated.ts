/** Shares with no buy date (approved mockup 75, 29 Dec 2026): the older years, a bonus or a split, an IPO or a move from another broker, or the day and price by hand. */
import { esc } from "../../../core/dom.ts";
import { num, type MoneyData, type Rec } from "../calc/data.ts";
import { todayOf } from "../calc/dates.ts";
import { GAIN_TYPES, holdGains, type GHold, type GTrade, type HoldGains } from "../calc/gains.ts";
import { fyOf } from "../calc/invest.ts";
import { kiteRec } from "../calc/kite.ts";
import { buyForm, qty, unitName } from "./gainforms.ts";
import { del, E, uid, upsert } from "./env.ts";
import { askConfirm, closeModal, field, openSheet, toast, val } from "./kit.ts";
import { note, on, row } from "./kitefiles.ts";

export type Unit = "share" | "unit" | "gram";
const unitOf = (h: GHold): Unit => (h.type === "Mutual Fund" ? "unit" : h.type === "Gold" ? "gram" : "share");
/** What's still without a day, by shares, units and grams: they can't be added up together. */
export function undated(d: MoneyData): { u: Unit; q: number; H: HoldGains[] }[] {
  const G = d.live<GHold>("holdings").filter((h) => GAIN_TYPES.includes(String(h.type))).map((h) => holdGains(d, h)).filter((g) => g.units > 0 && g.undated > 0.0005);
  return (["share", "unit", "gram"] as Unit[]).map((u) => { const H = G.filter((g) => unitOf(g.h) === u).sort((a, b) => b.undated - a.undated); return { u, H, q: +H.reduce((a, g) => a + g.undated, 0).toFixed(4) }; }).filter((x) => x.H.length);
}
export const undatedTitle = (x: { u: Unit; q: number }): string => `${qty(x.q)} ${x.q === 1 ? `${x.u} has` : `${x.u}s have`} no buy date`;
/** The Tradebook years with nothing in them: from two years back, or the first one loaded. */
const gaps = (d: MoneyData): string[] => {
  const ys = new Set(d.live<GTrade & { note?: boolean }>("trades").filter((t) => t.broker === "Kite" && t.date && !t.note).map((t) => fyOf(t.date!))), now = fyOf(d.today), first = Math.min(now - 2, ...ys);
  return Array.from({ length: now - first + 1 }, (_, i) => first + i).filter((y) => !ys.has(y)).map((y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`);
};

export function undatedFix(u: Unit, only?: string): void {
  const d = E().data(), x = undated(d).find((g) => g.u === u); if (!x) { toast("Everything you hold has a buy date."); return; }
  const H = only ? x.H.filter((g) => g.h.id === only) : x.H; if (!H.length) { toast("All of these have a buy date."); return; }
  const g0 = H[0]!, T = { u, q: +H.reduce((a, g) => a + g.undated, 0).toFixed(4) }, stk = u === "share", ind = H.some((g) => g.h.type === "Stock"), kite = !!kiteRec(d) && ind, Y = ind ? gaps(d) : [];
  const one = H.length === 1 ? { qty: +g0.undated.toFixed(4) } : {}, add = (id: string): string => `<button class="btn sm" type="button" id="${id}">Add</button>`;
  let k = 0; const line = (t: string, s: string, r: string): string => row(`${++k}. ${t}`, s, r);
  openSheet(undatedTitle(T), `<p class="note" style="margin-top:0">${H.slice(0, 6).map((g) => `${esc(g.h.name)} ${qty(+g.undated.toFixed(4))}`).join(", ")}${H.length > 6 ? `, and ${H.length - 6} more` : ""}</p><div class="list">
    ${ind ? line("Load the older years", `${Y.length ? `Not loaded: ${Y.slice(-4).join(", ")}. ` : "Go back to your first trade. "}This usually fixes it`, '<button class="btn sm" type="button" id="uL">Load</button>') : ""}
    ${stk ? line("Bonus or split", "Shares you got without paying", add("uB")) + line("IPO, or moved from another broker", ind ? "They aren't in a Tradebook" : "They aren't in this broker's file", add("uI")) : ""}
    ${line("I know the day and price", stk ? "Type them" : "From your statement. Each SIP instalment has its own day", add("uD"))}</div>
    ${note("Your value and balance are right", `Only the gain and the tax are missing for these ${qty(T.q)} ${T.q === 1 ? u : `${u}s`}, until they have a day and a price.`)}
    <div class="btns"><button class="btn" type="button" id="uX">Later</button>${ind ? '<button class="btn pri" type="button" id="uL2">Load older years</button>' : ""}</div>`, (s) => {
    const load = (): void => { closeModal(); E().planner("go", kite ? "kiteold" : "gaindates"); };
    on(s, "uX", () => closeModal()); on(s, "uL", load); on(s, "uL2", load); on(s, "uB", () => bonusForm({ hold: g0.h.id }));
    on(s, "uI", () => buyForm({ hold: g0.h.id, ...one }, "For an IPO, use the day you got the shares and the issue price. For shares moved from another broker, use the day and price you first bought them at.")); on(s, "uD", () => buyForm({ hold: g0.h.id, ...one }));
  });
}

/** Bonus shares are a purchase at ₹0 on the day they came; a split keeps each share's own day and lowers its price. */
export function bonusForm(t0: Partial<GTrade> = {}): void {
  const d = E().data(), H = d.live<GHold>("holdings").filter((h) => ["Stock", "US Stocks"].includes(String(h.type))).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  if (!H.length) { toast("Add the stock under Investments first."); return; }
  const id0 = t0.id; let kind: "buy" | "split" = t0.side === "split" ? "split" : "buy";
  openSheet(id0 ? "Edit a bonus or split" : "Bonus or split", `<div class="seg" role="group" aria-label="Which one"><button type="button" data-bs="buy">Bonus</button><button type="button" data-bs="split">Split</button></div><div class="kgap">${field(["ghold", "Stock", "select", { value: t0.hold || H[0]!.id, options: H.map((h) => [h.id, String(h.name)] as [string, string]) }])}
    ${field(["gdate", "Date the new shares came", "date", { value: t0.date || "" }])}${field(["gqty", "Shares", "number", { value: t0.qty ?? "", step: "any" }])}<p class="note" id="bn"></p></div>
    <div class="btns"><button class="btn pri" type="button" id="sv">Save</button>${id0 ? '<button class="btn danger" type="button" id="dl">Delete</button>' : ""}<button class="btn" type="button" id="cx">Cancel</button></div>`, (s) => {
    const draw = (): void => {
      s.querySelectorAll<HTMLElement>("[data-bs]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.bs === kind)));
      s.querySelector("#w_gqty label")!.textContent = kind === "buy" ? "Shares you got" : "Each share became how many?";
      s.querySelector("#bn")!.textContent = kind === "buy" ? "They count as bought that day for ₹0, as the tax rules do. No balance or number of shares changes." : "For a ₹10 share split into five of ₹2, type 5. Each keeps the day you bought it. No balance or number of shares changes.";
    };
    s.querySelectorAll<HTMLElement>("[data-bs]").forEach((b) => { b.onclick = () => { kind = b.dataset.bs as typeof kind; draw(); }; }); draw();
    on(s, "cx", () => closeModal()); on(s, "dl", () => askConfirm("Delete this? The shares it explains will have no date again.", "Delete", () => del("trades", id0!)));
    on(s, "sv", () => {
      const h = E().data().byId<GHold>("holdings", val("ghold")), q = num(parseFloat(val("gqty").replace(/,/g, ""))), date = val("gdate");
      if (!h || !date) { toast("Pick the date."); return; } if (date > todayOf()) { toast("The date can't be in the future."); return; }
      if (!(q > 0) || (kind === "split" && q <= 1)) { toast(kind === "split" ? "Type how many shares each one became, like 2 or 5." : "Type how many shares you got."); return; }
      const r: Record<string, unknown> = { ...t0, id: id0 || `hand:${uid()}`, broker: "By hand", hold: h.id, sym: String(h.name ?? ""), isin: "", date, side: kind, qty: q, price: 0, ex: "", at: "" };
      if (h.type === "US Stocks" && h.ccy === "USD") r.ccy = "USD"; else delete r.ccy;
      closeModal(); upsert("trades", r as Rec); toast("Saved");
    });
  });
}
/** A purchase, bonus or split added by hand, opened in its own form. */
export const openHand = (t: Partial<GTrade>): void => (t.side === "split" || (t.side === "buy" && !num(t.price) && t.amt == null) ? bonusForm({ ...t }) : buyForm({ ...t }));
