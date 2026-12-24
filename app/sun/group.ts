/**
 * The new look's cards (redesign, Part 2, 24 Dec 2026). A section draws its page as it always has; this only gathers what it
 * drew into glass cards on the sky: a heading goes inside the card it names, and a note or a button joins the card above it.
 * Elements are moved, never made again, so every button keeps what it does. Nothing here runs in today's look.
 */
import { sunOn } from "../core/look.ts";

const HEAD = ".sh,h2,h3,.dayhd,.sect,.molbl";
/** Rows of tabs and month arrows: a glass bar of their own. */
const BAR = ".seg,.accseg,.monthbar,.txsearch,.hhtop,.hbhead,.hbmnav,.hbdays,.dsearch,.srbox,.calbar,.pills:not(.advpills),.fychips";
/** What stands as a card already. */
const CARD = ".hero,.card,.list,.sumcard,.chart,.chartbox,.ptcard,.sacard,.rdyal,.advbtn,.insfold,.pcard,.kp3,.kp4,.sumbar,.nw,.snap,.gs,.setpv,.mshero,.cct,.rnsoon,.epft,.accts,.icards,.cff,.ywrap,.hltiles,.hbstats,details,table,form";
/** Boxes that only hold others: looked into. */
const HOLDS = ".cgrid,.cfl,.cols,.cols>div,.accb,.epfb,.swbox,.more,.tdgrid";
const LEAVE = ".pvlock,.pvwrap,.s-sec,.s-card,.s-bar,.s-keep,.fab,.hbadd,.hhfab,.bulkbar,.toast,.tip,script,style";

const holds = (e: Element): boolean => e.matches(HOLDS) || (e.tagName === "DIV" && !e.className && !!e.querySelector(`:scope > :is(${CARD},${HEAD})`));

function group(box: Element): void {
  let cur: HTMLElement | null = null, full = false;
  const open = (before: Element): HTMLElement => { const s = document.createElement("section"); s.className = "s-sec"; before.before(s); full = false; return s; };
  for (const e of [...box.children]) {
    if (e.matches(LEAVE)) { cur = null; continue; }
    if (holds(e)) { cur = null; group(e); continue; }
    if (e.matches(BAR)) { e.classList.add("s-bar"); cur = null; continue; }
    if (e.matches(HEAD)) { cur = open(e); cur.append(e); continue; }
    if (e.matches(CARD)) { if (!cur || full) cur = open(e); cur.append(e); full = true; continue; }
    if (!cur) cur = open(e);
    cur.append(e);
  }
}

/** The sections whose pages are drawn on the sky so far (redesign, Part by Part). */
const ON_SKY = new Set(["money", "habits", "records", "docs", "household", "calendar", "health", "family", "profile", "more", "search", "activity", "plans", "settings", "help", "private"]);
export const onSky = (mod: string): boolean => sunOn() && ON_SKY.has(mod);

const roots = (): Element[] => {
  const mod = document.body.dataset.mod ?? "";
  if (!onSky(mod)) return [];
  if (mod === "money") { const v = document.querySelector("#moneyView #view"); return v ? [v] : []; }
  const m = document.querySelector("#main"); if (!m) return [];
  const w = [...m.querySelectorAll(":scope > .mv > .wrap, :scope > .more")];
  return w.length ? w : [m];
};
let obs: MutationObserver | null = null;
/** Gathers what's on the page now. */
export function gather(): void {
  const r = roots(), at = document.activeElement as HTMLInputElement | null, typing = !!at && r.some((x) => x.contains(at));
  let from: number | null = null, to: number | null = null;
  if (typing) try { from = at.selectionStart; to = at.selectionEnd; } catch { /* a box without a cursor */ }
  obs?.disconnect();
  r.forEach(group);
  // a box being typed in loses the cursor when it's moved: put it back where it was
  if (typing && document.activeElement !== at && at.isConnected) { at.focus({ preventScroll: true }); if (from != null) try { at.setSelectionRange(from, to); } catch { /* same */ } }
  watch();
}
function watch(): void {
  for (const id of ["main", "moneyView"]) { const e = document.getElementById(id); if (e) obs?.observe(e, { childList: true, subtree: true }); }
}
/** From now on, whatever a page draws is gathered before it's painted. */
export function installGroups(): void {
  if (obs) return;
  obs = new MutationObserver(() => { if (roots().length) gather(); });
  watch();
}
