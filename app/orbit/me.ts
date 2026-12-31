/** The greeting, and what the Me button opens (new design). */
import { raw } from "../core/dom.ts";
import { ctx } from "../core/app.ts";
import { timeOfDay } from "../core/look.ts";
import { closeModal, openSheet } from "../core/ui.ts";
import { ME } from "./frame.ts";
import { panel, row, tile } from "./parts.ts";

export const greetNow = (): string => ({ morning: "Good morning", day: "Good afternoon", evening: "Good evening", night: "Good night" })[timeOfDay()];
export function meSheet(): void {
  const locks = ctx.session && ctx.session.mode !== "remember";
  openSheet("Me", `<div class="o-pg">${panel(...ME.map((x) => row(x.label, { sub: x.sub, tile: tile(x.icon, x.tint), href: x.href })), locks ? row("Lock now", { sub: "Closes your data on this device until you unlock it", tile: tile("lock", "amber"), act: 'id="oLock"' }) : "")}</div><div class="btns"><button type="button" class="btn" id="cx">Close</button></div>`, (s) => {
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal; s.querySelector("#oLock")?.addEventListener("click", () => location.reload());
    s.querySelectorAll("a.o-row").forEach((a) => a.addEventListener("click", () => closeModal()));
  });
}
