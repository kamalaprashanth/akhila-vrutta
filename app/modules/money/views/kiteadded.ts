/** Everything added from Kite, in one list (approved mockups 76 and 77, 29 Dec 2026). The rules are in calc/kiteadded.ts. */
import { esc } from "../../../core/dom.ts";
import type { MoneyData, Paise, Rec } from "../calc/data.ts";
import { num } from "../calc/data.ts";
import { addedFromKite, effectOf, takeBack, walletAfter, type Added } from "../calc/kiteadded.ts";
import { E } from "../ui/env.ts";
import { closeModal, openSheet, toast } from "../ui/kit.ts";
import { note, on, row, said, TICK } from "../ui/kitefiles.ts";
import { long } from "../ui/npsset.ts";
import { isNew } from "../../../core/look.ts";
import { newKiteAdded, type AddedNew } from "../../../orbit/investpages.ts";
import type { Page } from "./pages.ts";
import { money } from "./txlist.ts";

interface S1 { /** his own ticks, over the app's */ adT?: Record<string, boolean> }
const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" "), sg = (v: Paise): string => `${v < 0 ? "−" : ""}${money(Math.abs(v))}`, n = (c: number, a: string, b: string): string => `${c} ${c === 1 ? a : b}`;
const isOn = (x: Added, S: S1): boolean => S.adT?.[x.id] ?? x.tick;
const saved = (t: Rec): string => {
  const v = num(t.updatedAt); if (!v) return ""; const D = (ms: number): string => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), day = D(v), now = Date.now();
  return `Saved ${day === D(now) ? "today" : day === D(now - 864e5) ? "yesterday" : long(day)}, ${new Date(v).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).toUpperCase()}`;
};
const line = (d: MoneyData, x: Added, S: S1): string => {
  const day = String(x.t.date), k = isOn(x, S), t = x.ev ? said(d, x.ev)[0] : esc(x.t.note || "Dividend");
  return `<div class="row npy tap" data-adt="${esc(x.id)}" role="checkbox" aria-checked="${k}" tabindex="0">${k ? TICK.replace(' role="img" aria-label="Matches"', ' aria-hidden="true"') : '<span class="sp1" aria-hidden="true"></span>'}<span class="epd"><b>${+day.slice(8, 10)}</b>${MON[+day.slice(5, 7) - 1]}</span><div class="main"><div class="t">${t}</div><div class="s">${x.twin ? `You also have ${money(num(x.twin.amount))} on ${long(x.twin.date!)}${x.twin.note ? `, ${esc(x.twin.note)}` : ""}. ${x.group === "twice" ? "" : "Is it the same money?"}` : saved(x.t)}</div></div><div class="amt">${money(Math.abs(num(x.t.amount)))}</div></div>`;
};
const unesc = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const GROUPS: [Added["group"], string, string][] = [["old", "You tapped Add", "Older than the wallet's first day here, so your balances most likely had them already."], ["twice", "Dividends you had already", "Recorded from Kite, but your own entry was there. Yours stays."], ["div", "Dividends", "Leave the tick if your bank balance here already had the money."], ["app", "New since the wallet started", "Usually right. Tick one only if you have the same money entered twice."], ["fix", "Corrections you added", "Tick one if the wallet is off once the others are fixed."]];
export function kiteAddedHtml(d: MoneyData, S: S1): string {
  const A = addedFromKite(d), P = A.filter((x) => isOn(x, S)), eff = effectOf(d, P);
  if (isNew()) {
    if (!A.length) return newKiteAdded(null);
    const one = (x: Added): AddedNew => ({ id: x.id, on: isOn(x, S), name: x.ev ? unesc(said(d, x.ev)[0]) : String(x.t.note || "Dividend"), d: String(x.t.date), v: Math.abs(num(x.t.amount)), says: x.twin ? `You also have ${money(num(x.twin.amount))} on ${long(x.twin.date!)}${x.twin.note ? `, ${x.twin.note}` : ""}.${x.group === "twice" ? "" : " Is it the same money?"}` : saved(x.t) });
    return newKiteAdded({ n: P.length, eff: eff.map((x) => [x.name, x.eff]), groups: GROUPS.map(([g, h, s]): [string, string, AddedNew[]] => [h, s, A.filter((x) => x.group === g).map(one)]).filter(([, , L]) => L.length) });
  }
  if (!A.length) return `<div class="card"><p class="cnote" style="margin:0">Nothing here was added from Kite's files, or it's all marked as already in your balances.</p></div>`;
  const part = (g: Added["group"], h: string, s: string): string => { const L = A.filter((x) => x.group === g); return L.length ? `<h2>${h}</h2><p class="note">${s}</p><div class="list">${L.map((x) => line(d, x, S)).join("")}</div>` : ""; };
  return `<div class="card"><p class="cnote" style="margin:0 0 6px">${P.length ? "What the ticked ones did to your balances" : "Tick the ones that shouldn't be here"}</p>${eff.length ? `<div class="kv">${eff.map((x) => `<span>${esc(x.name)}</span><b>${x.eff > 0 ? "+" : ""}${sg(x.eff)}</b>`).join("")}</div>` : ""}</div>
    ${GROUPS.map(([g, h, s]) => part(g, h, s)).join("")}
    <button class="btn pri epget kgap" type="button" data-adg="1" ${P.length ? "" : "disabled"}>${P.length ? `Fix the ${P.length} ticked` : "Nothing ticked"}</button>`;
}
/** Before anything changes: each balance, and Kite's own statement. */
function fixSheet(S: S1): void {
  const d = E().data(), P = addedFromKite(d).filter((x) => isOn(x, S)); if (!P.length) return; const R = takeBack(d, P), eff = effectOf(d, P), w = R.out ? walletAfter(d, P) : null;
  openSheet(`Fix ${n(P.length, "entry", "entries")}`, `<div class="list">${R.out ? row(`${n(R.out, "Kite entry is", "Kite entries are")} taken out`, "In Kite's list as Not in your entries") : ""}${R.twice ? row(`${n(R.twice, "repeated dividend is", "repeated dividends are")} taken out`, "Your own entries stay") : ""}${R.kept ? row(`${n(R.kept, "dividend stays", "dividends stay")} as income`, "Marked as already in your bank balance") : ""}</div>
    <div class="card kgap"><div class="kv" style="margin-top:0">${eff.map((x) => `<span>${esc(x.name)}<small>${x.eff < 0 ? "Up" : "Down"} by ${money(Math.abs(x.eff))}</small></span><b>${sg(x.now)} → ${sg(x.now - x.eff)}</b>`).join("") || "<span>Your balances</span><b>No change</b>"}</div>${w ? `<p class="cnote">${w.diff ? `The wallet would then be ${money(Math.abs(w.diff))} ${w.diff > 0 ? "less" : "more"} than Kite's statement of ${long(w.d)}.` : `The wallet would then match Kite's statement of ${long(w.d)}.`}</p>` : ""}</div>
    ${note("Does it match your bank app?", "If the new figure doesn't, go back and change the ticks. You can undo this right afterwards.")}
    <div class="btns"><button class="btn" type="button" id="aX">Back</button><button class="btn pri" type="button" id="aK">Fix ${P.length === 1 ? "it" : "them"}</button></div>`, (s) => {
    on(s, "aX", () => closeModal());
    on(s, "aK", () => {
      const now = Date.now(), put = (L: { c: string; r: Rec }[], at: number): void => { E().write(L.map((o) => ({ c: o.c, r: { ...o.r, updatedAt: at } }))); E().refresh(); };
      S.adT = {}; put(R.ops, now);
      openSheet(`${n(P.length, "entry", "entries")} fixed`, `<div class="card"><div class="kv" style="margin-top:0">${eff.map((x) => `<span>${esc(x.name)}</span><b>${sg(x.now - x.eff)}</b>`).join("")}</div></div><div class="btns"><button class="btn" type="button" id="aU">Undo</button><button class="btn pri" type="button" id="aD">Done</button></div>`, (q) => {
        on(q, "aD", () => closeModal()); on(q, "aU", () => { closeModal(); put(R.back, Date.now()); toast("Undone. They're as they were."); });
      });
    });
  });
}
export const kiteAddedPage: Page = {
  html(d, h) { return kiteAddedHtml(d, h.state() as unknown as S1); },
  act(el, h, redraw) {
    const x = el.dataset, S = h.state() as unknown as S1;
    if (x.adt) { const a = addedFromKite(h.data()).find((o) => o.id === x.adt); if (a) { S.adT = { ...S.adT, [a.id]: !isOn(a, S) }; redraw(); } return; }
    if (x.adg) { fixSheet(S); return; } return false;
  },
};
