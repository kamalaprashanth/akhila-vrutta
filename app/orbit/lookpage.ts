/** Settings › Look: which design, and in the new one a colour for each place (approved 31 Dec 2026). Kept on this device only. */
import { html, raw, toast } from "../core/dom.ts";
import { ctx } from "../core/app.ts";
import { isCalm, isNew, look, setLook, type Look } from "../core/look.ts";
import { PLACE_COLORS, PLACE_NAMES, readPlaces, USUAL_PLACES, type PlaceId } from "./colors.ts";
import { doneMark, ic, panel, section } from "./parts.ts";

const NEW = `<span class="o-mini new" aria-hidden="true"><i><b></b></i><i></i><i></i></span>`, NOW = `<span class="o-mini" aria-hidden="true"><i></i><i></i><i></i></span>`;
/** The two designs side by side, the same in both looks. */
export function designChoice(): string {
  const on = isNew(), one = (id: string, name: string, sub: string, pic: string, picked: boolean): string => html`<button type="button" class="o-pick" data-design="${id}" aria-pressed="${String(picked)}">${raw(pic)}<b>${name}</b><span>${sub}</span>${raw(picked ? doneMark("Picked") : `<em>Tap to use</em>`)}</button>`;
  return html`<div class="o-picks" role="group" aria-label="Design" id="lookDesign">${raw(one("new", "New design", "The ring and four places", NEW, on) + one("", "Current design", "Glass and the sky", NOW, !on))}</div>
    <p class="note o-under2">Kept on this device only. Both designs show the same data and the same figures. The new one is still being drawn: pages that aren't ready yet show in its colours with today's layout.</p>`;
}
export function lookPage(): string {
  const l = look(), p = readPlaces(l.places);
  const pal = ([id, name]: [PlaceId, string]): string => html`<div class="o-row o-pal"><p class="o-name" id="lk-${id}">${name}</p><div role="group" aria-labelledby="lk-${id}">${raw(PLACE_COLORS.map((c) => html`<button type="button" data-place="${id}" data-pc="${c.id}" aria-pressed="${String(p[id] === c.id)}"><i style="background:radial-gradient(circle at 35% 30%,${c.a},${c.b})">${raw(p[id] === c.id ? ic("tick") : "")}</i>${c.name}</button>`).join(""))}</div></div>`;
  return `<div class="o-pg still">${section("", designChoice())}${section("Colours", panel(...PLACE_NAMES.map(pal)), { countHtml: `<button type="button" class="o-link" id="lkReset">Reset</button>` })}
    ${section("", panel(html`<label class="o-row bksw setsw"><span class="o-grow"><span class="o-name">Lighter effects</span><span class="o-mut">Nothing moves. Turn it on if the phone gets warm.</span></span><input type="checkbox" id="lkCalm" role="switch" ${raw(isCalm(l) ? "checked" : "")}></label>`))}
    <p class="o-mut" style="padding:0 6px">Text size follows your phone's own setting. Due, Overdue and loss keep their colours, so they always mean the same.</p></div>`;
}
export function wireDesign(root: HTMLElement): void {
  const change = (c: Partial<Look>, focus: string): void => { void setLook(c).then(() => { ctx.rerender(); document.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true }); }, (e) => toast(e instanceof Error ? e.message : String(e))); };
  root.querySelectorAll<HTMLElement>("[data-design]").forEach((b) => b.addEventListener("click", () => { if (b.getAttribute("aria-pressed") !== "true") change({ design: b.dataset.design === "new" ? "new" : undefined }, `[data-design="${b.dataset.design ?? ""}"]`); }));
  root.querySelectorAll<HTMLElement>("[data-pc]").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.place as PlaceId; change({ places: { ...readPlaces(look().places), [k]: b.dataset.pc! } }, `[data-place="${k}"][data-pc="${b.dataset.pc!}"]`); }));
  root.querySelector("#lkReset")?.addEventListener("click", () => change({ places: { ...USUAL_PLACES } }, "#lkReset"));
}
