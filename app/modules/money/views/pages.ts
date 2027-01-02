/**
 * Money pages drawn by Akhila Vrutta. Each page builds its HTML from the stored data and the shared page
 * state, and handles its own taps; the rest (forms, links to other pages) are answered by ui/actions.ts.
 */
import { notOpened } from "../../../orbit/messages.ts";
import { report } from "../../../core/errlog.ts";
import { isNew } from "../../../core/look.ts";
import type { MoneyData } from "../calc/data.ts";
import { dress } from "./txlist.ts";
import { resetCharts } from "./charts.ts";
import { appAct } from "../ui/actions.ts";
import type { PlannerState } from "./transactions.ts";

export interface PageHost {
  data(): MoneyData;
  state(): PlannerState & Record<string, unknown>;
  pref<T>(k: string, d: T): T;
  prefSet(k: string, v: unknown): void;
  /** A fragment drawn elsewhere (the prices status line). */
  plannerHtml(name: string): string;
  /** Goes to another money page. */
  go(view: string): void;
  toast(t: string): void;
  /** Adds what goes on top of every page (a new user's note). */
  decorate?(root: HTMLElement): void;
}
export interface Page {
  html(d: MoneyData, h: PageHost): string;
  /** Handles a tap; false: not handled here (ui/actions.ts answers it). */
  act?(el: HTMLElement, h: PageHost, redraw: () => void): boolean | void;
  change?(el: HTMLInputElement, h: PageHost, redraw: () => void): boolean | void;
  input?(el: HTMLInputElement, h: PageHost, redraw: () => void): boolean | void;
  /** Runs after the page is drawn (e.g. keep focus in a search box). */
  after?(root: HTMLElement, h: PageHost): void;
}

const KEYS = "[data-tx],[data-hold],[data-ghold],[data-rec],[data-loan],[data-acc],[data-card]";
const keyOf = (e: Element): string | null => e.getAttribute("data-tx") || e.getAttribute("data-hold") || e.getAttribute("data-ghold") || e.getAttribute("data-rec") || e.getAttribute("data-loan") || e.getAttribute("data-acc") || e.getAttribute("data-card");
/** Everything tappable on a page: data-* targets, buttons with an id, role=button rows. */
/** The parts of a page that open in place (a menu like ⋯ is not one: it closes once something in it is chosen). */
const FOLDS = "details.o-more,details.fm,details.ctab";
/** A fold by its title, without amounts and counts. */
const foldOf = (e: Element): string => (e.id || (e.querySelector("summary")?.textContent ?? "")).replace(/[\d₹,.\s−-]+/g, " ").trim();
const TAP = "[data-ewset],[data-tfy],[data-tpart],[data-tcopy],[data-cay],[data-tfill],[data-tshare],[data-tpaper],[data-temp],[data-tcut],[data-town],[data-tsale],[data-taddr],[data-tasks],[data-tdone],[data-tinc],[data-tnow],[data-tus],[data-ypdf],[data-yall],[data-us],[data-usd],[data-cap],[data-cal],[data-kln],[data-klo],[data-kld],[data-klc],[data-klk],[data-klp],[data-adt],[data-adg],[data-dvf],[data-ivf],[data-ivs],[data-gkd],[data-dv],[data-dva],[data-dvc],[data-dvy],[data-kt],[data-kev],[data-kadd],[data-kmon],[data-kfix],[data-ny],[data-ew],[data-ep],[data-epslip],[data-eptwin],[data-bk],[data-bkacc],[data-bkmore],[data-bksplit],[data-bkunsplit],[data-bkcat],[data-bkpick],[data-bkno],[data-bkoff],[data-bkas],[data-bkonly],[data-bkday],[data-gudiv],[data-taxgo],[data-taxded],[data-tact],[data-tpay],[data-tudiv],[data-gundo],[data-gdiv],[data-ghold],[data-gsf],[data-ghand],[data-gact],[data-prof],[data-payer],[data-tagedit],[data-advq],[data-ins],[data-hm],[data-hmt],[data-hmo],[data-hmo2],[data-yr],[data-ytab],[data-taxfy],[data-trn],[data-trp],[data-trd],[data-ymc],[data-day],[data-mi],[data-cat],[data-insopen],[data-ptnext],[data-ptgo],[data-ptpay],[data-invpay],[data-invall],[data-hyr],[data-homem],[data-pt],[data-h],[data-bcm],[data-bcd],[data-repign],[data-repadd],[data-pay],[data-miss],[data-undo],[data-cpay],[data-rec],[data-goal],[data-emcat],[data-holi],[data-ptmove],[data-ptsrc],[data-pksel],[data-pkskip],[data-ptaside],[data-acct],[data-nwn],[data-hg],[data-hgo],[data-po],[data-card],[data-loan],[data-acc],[data-hold],[data-prop],[data-pact],[data-ym],[data-tx],[data-ftag],[data-ftype],[data-fcat],[data-ccv],[data-ccr],[data-ccy],[data-ccm],[data-ccother],[data-ccp],[data-ccsm],[data-ccsy],[data-fclear],[data-view],[data-bulk],[data-m],[data-go],[data-ins],button[id],[role=button]";

export function mountPages(box: HTMLElement, pages: Record<string, Page>, host: PageHost) {
  const view = (): HTMLElement => box.querySelector<HTMLElement>("#view")!;
  let shownView = "";
  function render(first = false): void {
    const S = host.state();
    const page = pages[S.view];
    if (!page) return;
    const v = view();
    const same = !first && shownView === S.view;
    const before = same ? new Set([...v.querySelectorAll(KEYS)].map(keyOf)) : null;
    // a part he opened stays open when a tap inside it draws the page again (owner, 2 Jan 2027)
    const folds = new Set(same ? [...v.querySelectorAll(FOLDS.replace(/,|$/g, "[open]$&"))].map(foldOf) : []);
    resetCharts();
    let body: string;
    try { body = page.html(host.data(), host); } catch (e) { if (!isNew()) throw e; console.error(e); report(e); body = notOpened("This page"); }
    // in the new design a page not drawn again has its own parts in the new panels, one under the other
    if (isNew() && !body.includes('class="o-pg')) body = `<div class="o-pg o-one"><div class="o-old">${dress(body)}</div></div>`;
    const drawn = body.includes('class="o-pg');
    // a page of the new design is drawn whole: its amounts are written as they're meant to look
    v.innerHTML = drawn ? (same ? body.replace('class="o-pg', 'class="o-pg still') : body) : dress(body);
    if (drawn) document.body.dataset.drawn = "1"; else delete document.body.dataset.drawn;
    if (folds.size) v.querySelectorAll<HTMLDetailsElement>(FOLDS).forEach((e) => { if (folds.has(foldOf(e))) e.open = true; });
    host.decorate?.(v);
    if (before && before.size) v.querySelectorAll(KEYS).forEach((e) => { if (!before.has(keyOf(e))) e.classList.add("enter"); });
    if (!same) { v.classList.remove("swap"); void v.offsetWidth; v.classList.add("swap"); window.setTimeout(() => v.classList.remove("swap"), 600); box.scrollTop = 0; }
    shownView = S.view;
    page.after?.(v, host);
  }
  const redraw = (): void => render();
  const page = (): Page | undefined => pages[host.state().view];
  const attrsOf = (el: HTMLElement): Record<string, string> => {
    const a: Record<string, string> = {};
    for (const at of el.getAttributeNames()) if (at.startsWith("data-") || at === "id") a[at] = el.getAttribute(at)!;
    return a;
  };
  function act(el: HTMLElement): void {
    const p = page();
    if (!p) return;
    if (p.act && p.act(el, host, redraw) !== false) return;
    if (appAct(el, host.data())) return;
    const a = attrsOf(el);
    if (Object.keys(a).length) console.debug("[money] tap not handled:", a);
  }
  box.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("label[for], input, select, textarea, details > summary")) return;   // native controls behave natively
    // Any button counts too, so nothing tappable is missed (answered by the page, else by ui/actions.ts).
    const el = t.closest<HTMLElement>(TAP) ?? t.closest<HTMLElement>("button");
    if (el && box.contains(el)) {
      if (el.matches('a[href="#"]')) e.preventDefault();   // a link the page handles itself, not an address
      act(el);
    }
  });
  box.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if ((e.key === "Enter" || e.key === " ") && t.matches('[role="button"]')) {
      e.preventDefault();
      const lbl = t.matches("label[for]") ? box.querySelector<HTMLInputElement>("#" + t.getAttribute("for")) : null;
      if (lbl) lbl.click(); else act(t);
    }
  });
  box.addEventListener("input", (e) => { page()?.input?.(e.target as HTMLInputElement, host, redraw); });
  box.addEventListener("change", (e) => { page()?.change?.(e.target as HTMLInputElement, host, redraw); });
  return { render };
}
