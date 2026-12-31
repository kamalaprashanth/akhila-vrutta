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
const HOLDS = ".cgrid,.cfl,.cols,.cols>div,.accb,.epfb,.swbox,.more,.tdgrid,.adpage,.adpage>div:not(.adstats)";
const LEAVE = ".s-cols,.pvpane,.pvlock,.pvwrap,.s-sec,.s-card,.s-bar,.s-keep,.fab,.hbadd,.hhfab,.bulkbar,.toast,.tip,script,style";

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

/* ---------- two columns on a laptop (Part 6) ---------- */
const WIDE = "(min-width:900px)";
/** Pages that are read top to bottom keep one column. */
const ONE = new Set(["help", "search", "activity", "plans", "private", "today"]);
/** Cards side by side: left, right, left…, so a card never changes sides when another one opens or grows. */
function columns(box: Element): void {
  const wide = window.matchMedia(WIDE).matches && !ONE.has(document.body.dataset.mod ?? "");
  const kids = [...box.children], held = kids.some((e) => e.matches(".s-cols")), loose = (e: Element | undefined): boolean => !!e?.matches(".s-sec") && !e.querySelector(":scope > .dayhd");   // days go one under the other, newest first
  if (wide ? !kids.some((e, i) => loose(e) && (loose(kids[i + 1]) || kids[i + 1]?.matches(".s-cols") || kids[i - 1]?.matches(".s-cols"))) : !held) return;
  for (const c of kids.filter((e) => e.matches(".s-cols"))) {   // back in one line first, in their order
    const [l, r] = [...c.children].map((x) => [...x.children]);
    for (let i = 0; i < Math.max(l!.length, r!.length); i++) for (const x of [l![i], r![i]]) if (x) c.before(x);
    c.remove();
  }
  if (!wide) return;
  let run: Element[] = [];
  const flush = (): void => {
    const seen = run.filter((e) => e.querySelector(":scope > :not(:empty):not([hidden])"));
    if (seen.length > 1) {
      const c = document.createElement("div"); c.className = "s-cols"; c.innerHTML = "<div></div><div></div>"; run[0]!.before(c);
      let n = 0; for (const e of run) c.children[seen.includes(e) ? n++ % 2 : (n + 1) % 2]!.append(e);
    }
    run = [];
  };
  for (const e of [...box.children]) if (loose(e)) run.push(e); else flush();
  flush();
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
  r.forEach((x) => { group(x); columns(x); });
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
  window.matchMedia(WIDE).addEventListener("change", () => { if (roots().length) gather(); });
  watch();
}
