/** The round +: add anything, from anywhere (approved mockup, 24 Dec 2026). Each opens the area's own form. */
import { isNew } from "../core/look.ts";
import { html, raw } from "../core/dom.ts";
import { closeModal, openSheet } from "../core/ui.ts";
import { addTxn } from "../modules/money/index.ts";
import { pic } from "./parts.ts";
import { row, tile } from "../orbit/parts.ts";

interface Add { /** what it's for, in the new design */ says: string; id: string; label: string; pic: string; money?: "expense" | "income" | "transfer"; at?: string; button?: string }
export const ADDS: Add[] = [
  { id: "spent", says: "An expense, from any account", label: "Spent", pic: "receipt", money: "expense" }, { id: "received", says: "Salary, interest or a refund", label: "Received", pic: "wallet", money: "income" },
  { id: "moved", says: "Between your own accounts", label: "Moved", pic: "bank", money: "transfer" }, { id: "doc", says: "A photo or a file", label: "Document", pic: "papers", at: "#/docs", button: "#addDoc" },
  { id: "habit", says: "Something to do or avoid", label: "Habit", pic: "flame", at: "#/habits", button: "#addHabit" }, { id: "job", says: "A repair or a service", label: "Home job", pic: "hammer", at: "#/household/due", button: "#addJob" },
  { id: "record", says: "A reading or a record, for anyone in the family", label: "Record", pic: "records", at: "#/records" }, { id: "day", says: "A birthday, anniversary or shraddha", label: "Family day", pic: "calendar", at: "#/calendar", button: "#calAdd" },
];
const TILE: Record<string, Parameters<typeof tile>> = { spent: ["up", "amber"], received: ["tray", "aqua"], moved: ["loop", "blue"], doc: ["file", "amber"], habit: ["flame", "pink"], job: ["wrench", "aqua"], record: ["book", "blue"], day: ["heart", "pink"], hold: ["bars", "aqua"], load: ["tray", "blue"] };
/** Only in the new design's list. */
const MORE: Add[] = [{ id: "hold", says: "A stock, fund, gold, EPF, PPF or NPS", label: "Investment", pic: "", at: "#/money/invest", button: "#addHold" }, { id: "load", says: "From Kite, Vested, INDmoney, NPS or EPF", label: "Load a file", pic: "", at: "#/money/updates" }];
/** Opens a page, then presses its own add button once it's drawn (a page may need a moment). */
function openAt(at: string, button?: string): void {
  location.hash = at;
  if (!button) return;
  let n = 0;
  const go = (): void => { const b = document.querySelector<HTMLElement>(`:is(#main,#moneyView) ${button}`); if (b) b.click(); else if (n++ < 20) window.setTimeout(go, 50); };
  window.setTimeout(go, 60);
}
export function addMenu(moneyReady: boolean): void {
  const all = isNew() ? [...ADDS, ...(moneyReady ? MORE : [])] : ADDS, list = all.filter((a) => !a.money || moneyReady);
  // in the new design a page's own + is here, first (Money's is Spent)
  const own = isNew() && document.body.dataset.mod !== "money" ? document.querySelector<HTMLElement>("#main :is(.fab,.hbadd,.hhfab,#addHabit,#addJob,#addAppl,#addVeh,#addDoc,#calAdd,#rcAddName,#rcAddHead)") : null, says = own ? own.getAttribute("aria-label") ?? { addHabit: "Add a habit or to-do", addJob: "Add a job" }[own.id] ?? own.textContent!.replace(/›/, "").trim() : "";
  openSheet(isNew() ? "Add" : "Add something", html`${raw(own && says ? html`<button type="button" class="o-gold o-here" id="addHere">${says}</button>` : "")}${raw(isNew() ? `<div class="o-adds">${list.map((a) => row(a.label, { tile: tile(...TILE[a.id]!), sub: a.says, act: html`data-add="${a.id}"` })).join("")}</div>` : html`<div class="s-adds">${raw(list.map((a) => html`<button type="button" data-add="${a.id}">${raw(pic(a.pic, 76))}<span>${a.label}</span></button>`).join(""))}</div>`)}
    <div class="btns"><button type="button" class="btn" id="cx">Cancel</button></div>`, (s) => {
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
    s.querySelector("#addHere")?.addEventListener("click", () => { closeModal(); own!.click(); });
    s.querySelectorAll<HTMLElement>("[data-add]").forEach((b) => b.addEventListener("click", () => {
      const a = all.find((x) => x.id === b.dataset.add)!;
      closeModal();
      if (a.money) addTxn(a.money); else openAt(a.at!, a.button);
    }));
  });
}
