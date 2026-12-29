/** NPS settings (mockup 35), and what the owner's own pages share. (NPS from his email went on 29 Dec 2026, at his word: Protean's site does it.) */
import { esc } from "../../../core/dom.ts";
import { isOwner } from "../../../core/ai.ts";
import { isNative } from "../../../core/native.ts";
import type { Holding } from "../calc/invest.ts";
import { closeModal, openSheet, toast } from "./kit.ts";
import { canSite, npsGet, siteForget, siteSaved } from "./npssite.ts";

/** The owner, in the Android app. */
export const ownApp = (): boolean => isNative() && isOwner();
const MONTHS = "January February March April May June July August September October November December".split(" ");
export const long = (d: string): string => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const row = (t: string, s: string, r = ""): string => `<div class="row"><div class="main"><div class="t">${t}</div><div class="s">${s}</div></div>${r}</div>`;
const on = (s: HTMLElement, id: string, f: () => void): void => { const b = s.querySelector<HTMLElement>("#" + id); if (b) b.onclick = f; };

/** NPS settings (mockup 35). */
export async function npsSettings(h: Holding, rates: () => void, hand: () => void): Promise<void> {
  const saved = canSite() ? await siteSaved() : null, al = Object.entries(h.nps?.alloc ?? {}).map(([k, p]) => `${p}% ${k}`).join(", ");
  openSheet("NPS settings", `${saved ? `<div class="list" style="margin-bottom:12px">${row("Protean sign-in", saved.saved ? `Saved on this phone. PRAN ending ${esc(saved.ends)}` : "Not saved on this phone", saved.saved ? '<button class="btn sm" type="button" id="npD">Delete</button>' : "")}${h.nps?.years ? row("Get every year again", "Reads all your statements from Protean once more", '<button class="btn sm" type="button" id="npAll">Get</button>') : ""}</div>` : ""}
    <div class="list"><div class="row tap" id="npA" role="button" tabindex="0"><div class="main"><div class="t">Split, retirement age</div><div class="s">${esc([al, h.nps?.retireAge || 60].filter(Boolean).join(". "))}</div></div><span class="chev" style="transform:rotate(-90deg)" aria-hidden="true"></span></div><div class="row tap" id="npH" role="button" tabindex="0"><div class="main"><div class="t">Update units by hand</div><div class="s">From a statement you have</div></div><span class="chev" style="transform:rotate(-90deg)" aria-hidden="true"></span></div></div>
    <div class="btns"><button class="btn pri" type="button" id="npOk">Done</button></div>`, (s) => {
    on(s, "npOk", () => closeModal()); on(s, "npA", () => { closeModal(); rates(); }); on(s, "npH", () => { closeModal(); hand(); }); on(s, "npAll", () => { closeModal(); void npsGet(h.id, true); });
    on(s, "npD", () => { const b = s.querySelector<HTMLElement>("#npD")!; if (!b.dataset.arm) { b.dataset.arm = "1"; b.textContent = "Tap again"; return; } void siteForget().then(() => { closeModal(); toast("The saved sign-in is deleted."); }); });
  });
}
