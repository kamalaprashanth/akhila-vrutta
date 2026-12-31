/**
 * Settings › Look (redesign, Part 1, approved 24 Dec 2026): the sky, city, colour and effects. Kept on this device.
 */
import { html, raw, toast } from "../core/dom.ts";
import { ctx } from "../core/app.ts";
import { designChoice, lookPage, wireDesign } from "../orbit/lookpage.ts";
import { CITIES, COLORS, isCalm, isNew, look, setLook, type Look } from "../core/look.ts";

const SKIES: [Look["sky"], string][] = [["auto", "Follow the sun"], ["dawn", "Sunrise"], ["day", "Day"], ["eve", "Evening"], ["night", "Night"]];
export function lookCard(): string {
  if (isNew()) return lookPage();
  const l = look();
  return html`<section class="card"><h2>Design</h2>${raw(designChoice())}</section><section class="card" id="lookSky"><h2>Sky</h2><div class="lksky" role="group" aria-label="Sky">${raw(SKIES.map(([id, name]) => html`<button type="button" class="lk-${id}" data-sky="${id}" aria-pressed="${String(l.sky === id)}"><i aria-hidden="true"></i><span>${name}</span></button>`).join(""))}</div>
      <p class="note">Follow the sun uses your city's sunrise and sunset, worked out on this device. Your location isn't used.</p>
      <div class="f"><label for="lkCity">City</label><select id="lkCity">${raw(CITIES.map((c) => html`<option value="${c.id}" ${raw(c.id === l.city ? "selected" : "")}>${c.name}</option>`).join(""))}</select></div></section>
    <section class="card" id="lookColor"><h2>Colour</h2><div class="lkcol" role="group" aria-label="Colour">${raw(COLORS.map((c) => html`<button type="button" data-color="${c.id}" aria-pressed="${String(l.color === c.id)}"><i aria-hidden="true" style="background:linear-gradient(135deg,${c.a},${c.b})"></i><span>${c.name}</span></button>`).join(""))}</div>
      <p class="note">Changes buttons, charts and pictures. Red still means a problem.</p></section>
    <section class="card"><label class="bksw setsw"><span><b>Lighter effects</b><span class="note">No blur and no moving pictures. Turn it on if scrolling isn't smooth or the phone gets warm.</span></span><input type="checkbox" id="lkCalm" role="switch" ${raw(isCalm(l) ? "checked" : "")}></label></section>`;
}
export function wireLook(root: HTMLElement): void {
  if (root.querySelector("#lookDesign")) wireDesign(root);
  if (!root.querySelector("#lookDesign")) return;
  const change = (c: Partial<Look>, focus: string): void => {
    void setLook(c).then(() => { ctx.rerender(); document.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true }); },
      (e) => { toast(e instanceof Error ? e.message : String(e)); });
  };
  root.querySelectorAll<HTMLElement>("[data-sky]").forEach((b) => b.addEventListener("click", () => change({ sky: b.dataset.sky as Look["sky"] }, `[data-sky="${b.dataset.sky!}"]`)));
  root.querySelectorAll<HTMLElement>("[data-color]").forEach((b) => b.addEventListener("click", () => change({ color: b.dataset.color! }, `[data-color="${b.dataset.color!}"]`)));
  root.querySelector<HTMLSelectElement>("#lkCity")?.addEventListener("change", (e) => change({ city: (e.target as HTMLSelectElement).value }, "#lkCity"));
  root.querySelector<HTMLInputElement>("#lkCalm")?.addEventListener("change", (e) => change({ calm: (e.target as HTMLInputElement).checked }, "#lkCalm"));
}
