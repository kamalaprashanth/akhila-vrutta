/** The new design's messages: the line under the title while something isn't sent, and a page that couldn't open (drawings Sync, Offline, Error). */
import { html, raw } from "../core/dom.ts";
import { ic } from "./parts.ts";
import type { SyncKind } from "../core/syncline.ts";

/** The line's own words: "Syncing… 3 changes" → "Saving 3 changes". Nothing else about when it shows changes. */
export function syncWords(text: string): string {
  const t = text.replace(/ · showing (.+)$/, ". Showing what was here at $1").replace(/ here at (\d{1,2} [A-Z][a-z]{2})$/, " here on $1").replace(/(\d)(am|pm)$/, "$1 $2");
  return t.replace(/^Syncing… /, "Saving ").replace(/^Waiting for network · (.+) not sent yet$/, "No internet. $1 saved on this device").replace(/^Updating…/, "Updating").replace(" · pull down to try now", ". Pull down to try now").replace("Signed out · not syncing", "Signed out, so not syncing");
}
const PIC: Record<SyncKind, string> = { sync: "M5 12a7 7 0 0 1 12-5l2 2M19 5v4h-4M19 12a7 7 0 0 1-12 5l-2-2M5 19v-4h4", wait: "M4 10a12 12 0 0 1 16 0M7 13.5a7.5 7.5 0 0 1 10 0M10 17a3 3 0 0 1 4 0", stuck: "M12 4l9 16H3zM12 10v4M12 17v.01", out: "M12 4l9 16H3zM12 10v4M12 17v.01" };
export const syncLine = (kind: SyncKind, text: string): string => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PIC[kind]}"/></svg><span>${syncWords(text)}</span>${raw(kind === "out" ? '<button type="button" class="lnk" id="slSignIn">Sign in</button>' : "")}`;

/** In place of a page that broke while it was being drawn. */
export const notOpened = (name: string): string => html`<div class="o-pg o-one"><section class="o-panel" role="alert"><div class="o-row">${raw(ic("warn"))}<span class="o-grow"><span class="o-name b">${name} could not be opened</span><span class="o-mut">Nothing was changed or lost. If it happens again, lock the app and open it.</span></span><span class="o-side"><button type="button" class="o-ob" id="oRetry">Try again</button></span></div></section></div>`;
