/** Going back in the new design (1 Jan 2027): the arrow returns to the page you came from, and only a page opened straight
 *  from its address (or reached by going up) uses its fixed parent. Each page's step in the browser's history says where it
 *  was opened from, so Back, the arrow and the phone's Back agree. */
import { isNew } from "./look.ts";

/** `mvFrom`: the page this one was opened from. `at`: the address asked for, when the page shows under another (Wealth, Tax, Banks). */
export interface Step { mvFrom?: string; mvLevel?: number; at?: string; seen?: 1 }
const arrowTo = (): string => document.getElementById("backBtn")?.dataset.to ?? "";
/** The step for going from one page to another: going up to a page's own parent isn't "opened from" it, or the arrow would
 *  lead back down (to a loan just deleted, or round and round). */
export function stepFor(from: string, to: string, parent: string): Step {
  return !from || from === to || parent === to ? { seen: 1 } : { mvFrom: from, seen: 1 };
}
let last = "", link = false;
/** Marks a page just opened by a link; one already marked was reached with Back or Forward, and keeps its mark. */
export function markStep(): void {
  const here = location.hash; link = !history.state;
  if (isNew() && !history.state) history.replaceState(stepFor(last, here, arrowTo()), "", here);
  last = here;
}
/** Money changes its own address without a link: the last page follows. */
export const noteStep = (): void => { last = location.hash; };
/** The arrow: back to the page this one was opened from, when there was one. */
export function stepBack(): boolean {
  if (!isNew() || !(history.state as Step | null)?.mvFrom) return false;
  history.back(); return true;
}
/** Whether a link or a tab opened this page, rather than Back or Forward; asked once for each opening. */
export function byLink(): boolean { const l = link; link = false; return l; }
