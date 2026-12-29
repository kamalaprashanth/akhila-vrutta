/** Dividends from Console's file (approved mockups 69 and 70, 29 Dec 2026): what a file brought, adding one that's missing, and choosing the entry. */
import { esc } from "../../../core/dom.ts";
import { num, type Rec } from "../calc/data.ts";
import { divRec, divRows, dueBy, takeDivs, type DivRow, type KDiv } from "../calc/kitediv.ts";
import { kiteRec, type KTxn } from "../calc/kite.ts";
import { money } from "../views/txlist.ts";
import { E, uid } from "./env.ts";
import { closeModal, openSheet, toast } from "./kit.ts";
import { note, on, row, TICK } from "./kitefiles.ts";
import { long } from "./npsmail.ts";
import { divCat, NO_DIVCAT } from "./taxforms.ts";

const kq = (v: number): string => v.toLocaleString("en-IN", { maximumFractionDigits: 4 });
export const divName = (r: DivRow): string => String(r.hold?.name ?? r.x.sym);
export const sharesOf = (r: DivRow): string => `${kq(r.x.q)} ${r.x.q === 1 ? "share" : "shares"} × ${money(Math.round(r.x.amt / r.x.q))}`;
const save = (list: Record<string, KDiv>, more: { c: string; r: Rec }[] = []): void => { const now = Date.now(); E().write([...more.map((o) => ({ c: o.c, r: { ...o.r, updatedAt: now } })), { c: "settings", r: { ...divRec(E().data()), list, updatedAt: now } as Rec }]); E().refresh(); };
const pin = (key: string, id: string, more: { c: string; r: Rec }[] = []): void => { const R = divRec(E().data()); if (R.list[key]) save({ ...R.list, [key]: { ...R.list[key]!, pin: id } }, more); };

/** A file's dividends, into the record; then what they are to his entries. */
export function takeDivFile(L: KDiv[]): void {
  const d = E().data(), was = divRec(d), { rec, added } = takeDivs(was, L, d.today); E().write([{ c: "settings", r: { ...rec, updatedAt: Date.now() } as Rec }]); E().refresh();
  const keys = new Set(L.map((x) => `${x.isin || x.sym}:${x.d}:${x.amt}`)), R = divRows(E().data()).filter((r) => keys.has(r.key)), of = (s: string): DivRow[] => R.filter((r) => r.state === s), a = of("in"), b = of("due"), c = of("missing"), names = (X: DivRow[]): string => X.slice(0, 3).map((r) => `${esc(divName(r))}, ${money(r.x.amt)}`).join(". ") + (X.length > 3 ? `. And ${X.length - 3} more` : "");
  openSheet(`${R.length} ${R.length === 1 ? "dividend" : "dividends"} read`, `<div class="knews"><p class="note" style="margin-top:0">From Console's file.${added.length < R.length ? ` ${R.length - added.length} ${R.length - added.length === 1 ? "was" : "were"} here already.` : ""}</p>
    <div class="list">${a.length ? row(`${a.length} ${a.length === 1 ? "matches an entry" : "match your entries"}`, "Counted once, as the income you already have", TICK) : ""}${b.length ? row(`${b.length} still to come`, `${names(b)}. Matched by itself when it reaches the bank`) : ""}${c.length ? row(`${c.length} ${c.length === 1 ? "isn't" : "aren't"} in your entries`, names(c), c.length === 1 ? '<button class="btn sm" type="button" id="dA">Add</button>' : "") : ""}</div>
    ${c.length ? note("Nothing is added without a bank date", "The file has the company's day, not the day your bank got the money. Tap Add and choose the day.") : ""}</div>
    <div class="btns">${added.length ? '<button class="btn" type="button" id="dU">Undo</button>' : ""}<button class="btn pri" type="button" id="dK">Done</button></div>`, (s) => {
    on(s, "dK", () => closeModal()); on(s, "dA", () => divAdd(c[0]!.key));
    on(s, "dU", () => { closeModal(); E().write([{ c: "settings", r: { ...was, updatedAt: Date.now() } as Rec }]); E().refresh(); toast("Undone"); });
  });
}
type A = Rec & { name?: string; type?: string; hidden?: boolean };
export function divAdd(key: string): void {
  const d = E().data(), r = divRows(d).find((x) => x.key === key), cat = divCat(d); if (!r) return; if (!cat) { toast(NO_DIVCAT); return; }
  const bank = kiteRec(d)?.bank, L = d.live<A>("accounts").filter((a) => !a.hidden && a.type === "bank"), near = new Date(Date.parse(r.x.d) + 35 * 864e5).toISOString().slice(0, 10), dt = near < d.today ? near : d.today;
  openSheet("Add this dividend", `<p class="note" style="margin-top:0">${esc(divName(r))}, ${sharesOf(r)}. The company's day was ${long(r.x.d)}.</p><div class="f"><label for="dD">Date it reached the bank</label><input id="dD" type="date" value="${dt}" max="${d.today}"></div><div class="f"><label for="dM">Amount that came (₹)</label><input id="dM" type="text" inputmode="decimal" value="${(r.x.amt / 100).toFixed(2)}"></div>
    <div class="f"><label for="dB">Into</label><select id="dB">${L.map((a) => `<option value="${esc(a.id)}" ${a.id === bank ? "selected" : ""}>${esc(a.name ?? "")}</option>`).join("")}</select></div>${note(`If less came than ${money(r.x.amt)}`, "The rest is kept as tax the company took (TDS). Your tax page then counts the full amount and the tax already paid.")}
    <div class="btns"><button class="btn" type="button" id="dX">Cancel</button><button class="btn pri" type="button" id="dK">Add as income</button></div><div class="eplinks"><button class="lnk" type="button" id="dP">It's already in my entries, let me pick it</button></div>`, (s) => {
    const v = (id: string): string => s.querySelector<HTMLInputElement>("#" + id)!.value.trim();
    on(s, "dX", () => closeModal()); on(s, "dP", () => divPick(key));
    on(s, "dK", () => {
      const date = v("dD"), a = Math.round(parseFloat(v("dM").replace(/,/g, "")) * 100); if (!date || date > d.today) { toast("Pick the day it came."); return; } if (!(a > 0)) { toast("Enter the amount."); return; } if (a > r.x.amt + 100) { toast(`The dividend was ${(r.x.amt / 100).toFixed(2)}. The amount can't be more.`); return; }
      const t = { id: uid(), type: "income", date, amount: a, accountId: v("dB"), categoryId: cat, note: `${divName(r)} dividend`, src: "kite", ...(r.hold ? { divOf: r.hold.id } : {}) }; closeModal(); pin(key, t.id, [{ c: "txns", r: t as unknown as Rec }]); toast("Added as income");
    });
  });
}
/** His own entry for it, from the income of those months. */
export function divPick(key: string): void {
  const d = E().data(), R = divRows(d), r = R.find((x) => x.key === key); if (!r) return; const used = new Set(R.filter((x) => x.key !== key).map((x) => x.tx?.id)), end = new Date(Date.parse(r.x.d) + 200 * 864e5).toISOString().slice(0, 10);
  const L = d.live<KTxn>("txns").filter((t) => t.type === "income" && !used.has(t.id) && t.date! >= r.x.d && t.date! <= end && num(t.amount) > 0 && num(t.amount) <= r.x.amt + 100).sort((a, b) => Math.abs(num(a.amount) - r.x.amt) - Math.abs(num(b.amount) - r.x.amt)).slice(0, 12);
  openSheet("Which entry is it?", `<p class="note" style="margin-top:0">${esc(divName(r))}, ${money(r.x.amt)}. Income after ${long(r.x.d)}, the nearest amounts first.</p>${L.length ? `<div class="list">${L.map((t) => row(money(num(t.amount)), `${long(t.date!)}${t.note ? `. ${esc(t.note)}` : ""}`, `<button class="btn sm" type="button" data-dp="${esc(t.id)}">This one</button>`)).join("")}</div>` : '<div class="empty">No income of that size in those months.</div>'}
    <div class="btns"><button class="btn" type="button" id="dX">Cancel</button></div>`, (s) => { on(s, "dX", () => closeModal()); s.querySelectorAll<HTMLElement>("[data-dp]").forEach((b) => { b.onclick = () => { closeModal(); pin(key, b.dataset.dp!); toast("Matched"); }; }); });
}
export function divOpen(key: string): void {
  const r = divRows(E().data()).find((x) => x.key === key); if (!r) return; if (r.state === "missing") { divAdd(key); return; }
  openSheet(esc(divName(r)), `<div class="card" style="margin-top:0"><div class="kv"><span>Company's day</span><b>${long(r.x.d)}</b><span>${sharesOf(r)}</span><b>${money(r.x.amt)}</b>${r.tx ? `<span>Reached the bank</span><b>${long(r.tx.date!)}</b><span>Came</span><b>${money(num(r.tx.amount))}</b>${r.tds ? `<span>Tax the company took</span><b>${money(r.tds)}</b>` : ""}` : ""}</div>${r.tx ? "" : `<p class="cnote">Expected by about ${long(dueBy(r.x.d))}. It matches by itself when you add the income.</p>`}</div>
    <div class="btns">${r.tx ? '<button class="btn" type="button" id="dN">Not this entry</button>' : '<button class="btn" type="button" id="dA">It has come</button>'}<button class="btn pri" type="button" id="dK">Done</button></div>`, (s) => { on(s, "dK", () => closeModal()); on(s, "dA", () => divAdd(key)); on(s, "dN", () => { closeModal(); pin(key, ""); toast("Not matched any more. Tap it to add or pick another."); }); });
}
