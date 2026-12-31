/** The round +: add anything, from anywhere (approved mockup, 24 Dec 2026). Each opens the area's own form. */
import { isNew } from "../core/look.ts";
import { html, raw } from "../core/dom.ts";
import { closeModal, openSheet } from "../core/ui.ts";
import { addTxn } from "../modules/money/index.ts";
import { pic } from "./parts.ts";

interface Add { id: string; label: string; pic: string; money?: "expense" | "income" | "transfer"; at?: string; button?: string }
export const ADDS: Add[] = [
  { id: "spent", label: "Spent", pic: "receipt", money: "expense" }, { id: "received", label: "Received", pic: "wallet", money: "income" },
  { id: "moved", label: "Moved", pic: "bank", money: "transfer" }, { id: "doc", label: "Document", pic: "papers", at: "#/docs", button: "#addDoc" },
  { id: "habit", label: "Habit", pic: "flame", at: "#/habits", button: "#addHabit" }, { id: "job", label: "Home job", pic: "hammer", at: "#/household/due", button: "#addJob" },
  { id: "record", label: "Record", pic: "records", at: "#/records" }, { id: "day", label: "Family day", pic: "calendar", at: "#/calendar", button: "#calAdd" },
];
/** Opens a page, then presses its own add button once it's drawn (a page may need a moment). */
function openAt(at: string, button?: string): void {
  location.hash = at;
  if (!button) return;
  let n = 0;
  const go = (): void => { const b = document.querySelector<HTMLElement>(`#main ${button}`); if (b) b.click(); else if (n++ < 20) window.setTimeout(go, 50); };
  window.setTimeout(go, 60);
}
export function addMenu(moneyReady: boolean): void {
  const list = ADDS.filter((a) => !a.money || moneyReady);
  // in the new design a page's own + is here, first (Money's is Spent)
  const own = isNew() && document.body.dataset.mod !== "money" ? document.querySelector<HTMLElement>("#main :is(.fab,.hbadd,.hhfab,#addHabit,#addJob,#addAppl,#addVeh,#addDoc,#calAdd,#rcAddName,#rcAddHead)") : null, says = own ? own.getAttribute("aria-label") ?? { addHabit: "Add a habit or to-do", addJob: "Add a job" }[own.id] ?? own.textContent!.replace(/›/, "").trim() : "";
  openSheet("Add something", html`${raw(own && says ? html`<button type="button" class="o-gold o-here" id="addHere">${says}</button>` : "")}<div class="s-adds">${raw(list.map((a) => html`<button type="button" data-add="${a.id}">${raw(pic(a.pic, 76))}<span>${a.label}</span></button>`).join(""))}</div>
    <div class="btns"><button type="button" class="btn" id="cx">Cancel</button></div>`, (s) => {
    s.querySelector<HTMLElement>("#cx")!.onclick = closeModal;
    s.querySelector("#addHere")?.addEventListener("click", () => { closeModal(); own!.click(); });
    s.querySelectorAll<HTMLElement>("[data-add]").forEach((b) => b.addEventListener("click", () => {
      const a = ADDS.find((x) => x.id === b.dataset.add)!;
      closeModal();
      if (a.money) addTxn(a.money); else openAt(a.at!, a.button);
    }));
  });
}
