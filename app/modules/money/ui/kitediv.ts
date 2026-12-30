/** Dividends from Console's file (approved mockups 69 and 70, 29 Dec 2026): what a file brought, adding one that's missing, and choosing the entry. */
import { isDivCat, stockCat } from "../calc/gains.ts";
import { esc } from "../../../core/dom.ts";
import { num, type Rec } from "../calc/data.ts";
import { divMissing, divRec, divRows, dueBy, likelyDay, takeDivs, type DivRow, type KDiv } from "../calc/kitediv.ts";
import { kiteRec, type KTxn } from "../calc/kite.ts";
import { money } from "../views/txlist.ts";
import { E, uid } from "./env.ts";
import { closeModal, openSheet, toast } from "./kit.ts";
import { note, on, row, TICK } from "./kitefiles.ts";
import { long } from "./npsset.ts";
import { divCat, NO_DIVCAT } from "./taxforms.ts";

const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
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
    <div class="list">${a.length ? row(`${a.length} ${a.length === 1 ? "matches an entry" : "match your entries"}`, "Counted once, as the income you already have", TICK) : ""}${b.length ? row(`${b.length} still to come`, `${names(b)}. Matched by itself when it reaches the bank`) : ""}${c.length ? row(`${c.length} ${c.length === 1 ? "isn't" : "aren't"} in your entries`, names(c), '<button class="btn sm" type="button" id="dA">Fix</button>') : ""}</div>
    ${c.length ? note("Nothing is added without a bank date", "The file has the company's day, not the day your bank got the money. Tap Fix to record them.") : ""}</div>
    <div class="btns">${added.length ? '<button class="btn" type="button" id="dU">Undo</button>' : ""}<button class="btn pri" type="button" id="dK">Done</button></div>`, (s) => {
    on(s, "dK", () => closeModal()); on(s, "dA", () => (c.length === 1 ? divAdd(c[0]!.key) : divFix()));
    on(s, "dU", () => { closeModal(); E().write([{ c: "settings", r: { ...was, updatedAt: Date.now() } as Rec }]); E().refresh(); toast("Undone"); });
  });
}
type A = Rec & { name?: string; type?: string; hidden?: boolean };
/** The bank: Kite's, or the first one there is. */
const bankOf = (): string => { const d = E().data(); return kiteRec(d)?.bank || d.live<A>("accounts").find((a) => !a.hidden && a.type === "bank")?.id || ""; };
const entry = (r: DivRow, date: string, amount: number, accountId: string, categoryId: string, inIt: boolean): Rec => ({ id: uid(), type: "income", date, amount, accountId, categoryId, note: `${divName(r)} dividend`, src: "kite", ...(r.hold ? { divOf: r.hold.id } : {}), ...(inIt ? { hist: true } : {}) }) as unknown as Rec;
/** Most dividends reached the bank long ago, and the balance here has them: adding one again would count it twice (his question, 29 Dec 2026). */
const inSeg = '<p class="note" style="margin:0 0 8px">Is this money already in your bank balance here?</p><div class="seg" role="group" aria-label="Already in the balance" style="margin-bottom:12px"><button type="button" data-di="1" aria-pressed="true">Yes, already in it</button><button type="button" data-di="" aria-pressed="false">No, add it</button></div>';
const segOn = (s: HTMLElement, f: (yes: boolean) => void): void => s.querySelectorAll<HTMLElement>("[data-di]").forEach((b) => { b.onclick = () => { s.querySelectorAll("[data-di]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); f(!!b.dataset.di); }; });
/** Every missing one at once (mockup 74). */
export function divFix(): void {
  const d = E().data(), R = divMissing(d), cat = divCat(d); if (!R.length) { toast("All your dividends are in your entries."); return; } if (R.length === 1) { divAdd(R[0]!.key); return; } if (!cat) { toast(NO_DIVCAT); return; }
  const bank = bankOf(), name = String(d.byId<A>("accounts", bank)?.name ?? "The bank"), sum = R.reduce((a, r) => a + r.x.amt, 0); let inIt = true;
  const eff = (): string => `<span>${esc(name)} balance<small>${inIt ? "They only count as income and for tax" : "Each on its own day"}</small></span><b>${inIt ? "No change" : `+${money(sum)}`}</b>`;
  openSheet(`${R.length} dividends aren't in your entries`, `${inSeg}<div class="list">${R.map((r) => { const t = likelyDay(d, r.x); return `<div class="row npy tap" data-dx="${esc(r.key)}" role="button" tabindex="0"><span class="epd"><b>${+t.slice(8, 10)}</b>${MON[+t.slice(5, 7) - 1]}</span><div class="main"><div class="t">${esc(divName(r))}</div><div class="s">${sharesOf(r)}</div></div><div class="amt">${money(r.x.amt)}</div></div>`; }).join("")}</div>
    <div class="card kgap"><div class="kv" style="margin-top:0" id="dE" aria-live="polite">${eff()}</div></div>${note("The days are a guess", "About 5 weeks after the company's day. Tap one to change its day or amount, or to say it never came.")}
    <div class="btns"><button class="btn" type="button" id="dX">Later</button><button class="btn pri" type="button" id="dK">Record all ${R.length}</button></div>`, (s) => {
    segOn(s, (v) => { inIt = v; s.querySelector("#dE")!.innerHTML = eff(); }); on(s, "dX", () => closeModal()); s.querySelectorAll<HTMLElement>("[data-dx]").forEach((b) => { b.onclick = () => divAdd(b.dataset.dx!); b.onkeydown = (e) => { if (e.key === "Enter") divAdd(b.dataset.dx!); }; });
    on(s, "dK", () => {
      const was = divRec(E().data()), list = { ...was.list }, made = R.map((r) => { const t = entry(r, likelyDay(d, r.x), r.x.amt, bank, cat, inIt); list[r.key] = { ...list[r.key]!, pin: t.id }; return t; }); save(list, made.map((r) => ({ c: "txns", r })));
      openSheet(`${made.length} dividends recorded`, `<p class="note" style="margin-top:0">${inIt ? "They count as income and for tax. No balance changed." : `${esc(name)} went up by ${money(sum)}.`}</p><div class="btns"><button class="btn" type="button" id="dU">Undo</button><button class="btn pri" type="button" id="dK">Done</button></div>`, (x) => { on(x, "dK", () => closeModal());
        on(x, "dU", () => { closeModal(); save(was.list, made.map((r) => ({ c: "txns", r: { ...r, deleted: true } as Rec }))); toast("Undone"); }); });
    });
  });
}
export function divAdd(key: string): void {
  const d = E().data(), r = divRows(d).find((x) => x.key === key), cat = divCat(d); if (!r) return; if (!cat) { toast(NO_DIVCAT); return; }
  const bank = bankOf(), L = d.live<A>("accounts").filter((a) => !a.hidden && a.type === "bank"), dt = likelyDay(d, r.x); let inIt = true;
  openSheet("Record this dividend", `<p class="note" style="margin-top:0">${esc(divName(r))}, ${sharesOf(r)}. The company's day was ${long(r.x.d)}.</p>${inSeg}<div class="f"><label for="dD">Date it reached the bank</label><input id="dD" type="date" value="${dt}" max="${d.today}"></div><div class="f"><label for="dM">Amount that came (₹)</label><input id="dM" type="text" inputmode="decimal" value="${(r.x.amt / 100).toFixed(2)}"></div>
    <div class="f"><label for="dB">Into</label><select id="dB">${L.map((a) => `<option value="${esc(a.id)}" ${a.id === bank ? "selected" : ""}>${esc(a.name ?? "")}</option>`).join("")}</select></div>${note(`If less came than ${money(r.x.amt)}`, "The rest is kept as tax the company took (TDS). Your tax page then counts the full amount and the tax already paid.")}
    <div class="btns"><button class="btn" type="button" id="dX">Cancel</button><button class="btn pri" type="button" id="dK">Record it</button></div><div class="eplinks"><button class="lnk" type="button" id="dP">It's already in my entries, let me pick it</button><button class="lnk" type="button" id="dO">It never came</button></div>`, (s) => {
    const v = (id: string): string => s.querySelector<HTMLInputElement>("#" + id)!.value.trim();
    segOn(s, (v) => { inIt = v; }); on(s, "dX", () => closeModal()); on(s, "dP", () => divPick(key)); on(s, "dO", () => { const R = divRec(E().data()); closeModal(); if (R.list[key]) save({ ...R.list, [key]: { ...R.list[key]!, off: true } }); toast("Left out. It counts nowhere."); });
    on(s, "dK", () => {
      const date = v("dD"), a = Math.round(parseFloat(v("dM").replace(/,/g, "")) * 100); if (!date || date > d.today) { toast("Pick the day it came."); return; } if (!(a > 0)) { toast("Enter the amount."); return; } if (a > r.x.amt + 100) { toast(`The dividend was ${(r.x.amt / 100).toFixed(2)}. The amount can't be more.`); return; }
      const t = entry(r, date, a, v("dB"), cat, inIt); closeModal(); pin(key, t.id, [{ c: "txns", r: t }]); toast(inIt ? "Recorded. No balance changed." : "Added as income");
    });
  });
}
/** His own entry for it, from the income of those months. */
export function divPick(key: string): void {
  const d = E().data(), R = divRows(d), r = R.find((x) => x.key === key); if (!r) return; const used = new Set(R.filter((x) => x.key !== key).map((x) => x.tx?.id)), end = new Date(Date.parse(r.x.d) + 200 * 864e5).toISOString().slice(0, 10);
  const L = d.live<KTxn>("txns").filter((t) => t.type === "income" && !used.has(t.id) && t.date! >= r.x.d && t.date! <= end && num(t.amount) > 0 && (num(t.amount) <= r.x.amt + 100 || ((isDivCat(d, t.categoryId) || stockCat(d, t.categoryId)) && Date.parse(t.date!) - Date.parse(r.x.d) <= 75 * 864e5))).sort((a, b) => Math.abs(num(a.amount) - r.x.amt) - Math.abs(num(b.amount) - r.x.amt)).slice(0, 12);
  openSheet("Which entry is it?", `<p class="note" style="margin-top:0">${esc(divName(r))}, ${money(r.x.amt)}. Income after ${long(r.x.d)}, the nearest amounts first. A bigger one can have several dividends in it.</p>${L.length ? `<div class="list">${L.map((t) => row(money(num(t.amount)), `${long(t.date!)}${t.note ? `. ${esc(t.note)}` : ""}`, `<button class="btn sm" type="button" data-dp="${esc(t.id)}">This one</button>`)).join("")}</div>` : '<div class="empty">No income of that size in those months.</div>'}
    <div class="btns"><button class="btn" type="button" id="dX">Cancel</button></div>`, (s) => { on(s, "dX", () => closeModal()); s.querySelectorAll<HTMLElement>("[data-dp]").forEach((b) => { b.onclick = () => { closeModal(); pin(key, b.dataset.dp!); toast("Matched"); }; }); });
}
export function divOpen(key: string): void {
  const r = divRows(E().data()).find((x) => x.key === key); if (!r) return; if (r.state === "missing") { divAdd(key); return; }
  openSheet(esc(divName(r)), `<div class="card" style="margin-top:0"><div class="kv"><span>Company's day</span><b>${long(r.x.d)}</b><span>${sharesOf(r)}</span><b>${money(r.x.amt)}</b>${r.tx ? `<span>Reached the bank</span><b>${long(r.tx.date!)}</b><span>Came</span><b>${money(num(r.tx.amount))}</b>${r.tds ? `<span>Tax the company took</span><b>${money(r.tds)}</b>` : ""}` : ""}</div>${r.tx ? "" : r.state === "off" ? `<p class="cnote">You said it never came, so it counts nowhere.</p>` : `<p class="cnote">Expected by about ${long(dueBy(r.x.d))}. It matches by itself when you add the income.</p>`}</div>
    ${r.tx ? `<label class="opt kgap"><input type="checkbox" id="dH" ${(r.tx as { hist?: boolean }).hist ? "checked" : ""}><div><b>Already in my bank balance</b><span>It counts as income and for tax, and changes no balance</span></div></label>` : ""}
    <div class="btns">${r.state === "off" ? '<button class="btn" type="button" id="dB2">It did come</button>' : r.tx ? '<button class="btn" type="button" id="dN">Not this entry</button>' : '<button class="btn" type="button" id="dA">It has come</button>'}<button class="btn pri" type="button" id="dK">Done</button></div>`, (s) => { const c = s.querySelector<HTMLInputElement>("#dH"); if (c && r.tx) c.onchange = () => { const { hist: _h, ...t } = r.tx as KTxn & { hist?: boolean }; E().write([{ c: "txns", r: { ...t, ...(c.checked ? { hist: true } : {}), updatedAt: Date.now() } as unknown as Rec }]); E().refresh(); toast(c.checked ? "Taken out of the balance" : "Counted in the balance"); };
    on(s, "dB2", () => { const R = divRec(E().data()), { off: _o, ...x } = R.list[key]!; closeModal(); save({ ...R.list, [key]: x }); }); on(s, "dK", () => closeModal()); on(s, "dA", () => divAdd(key)); on(s, "dN", () => { closeModal(); pin(key, ""); toast("Not matched any more. Tap it to add or pick another."); }); });
}
