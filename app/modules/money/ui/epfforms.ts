/** EPF's small sheets: the date you joined, and a withdrawal typed by hand that the passbook now has too (approved mockups 28 and 29, 28 Dec 2026). */
import { esc } from "../../../core/dom.ts";
import type { Rec } from "../calc/data.ts";
import type { epfCalc, Holding } from "../calc/invest.ts";
import { fmtD } from "../calc/plan.ts";
import { rs0 } from "../views/accounts.ts";
import { E } from "./env.ts";
import { closeModal, field, openSheet, toast, val } from "./kit.ts";

type H = Holding & Rec;
const save = (id: string, f: (e: NonNullable<Holding["epf"]>) => NonNullable<Holding["epf"]>): void => { const cur = E().data().byId<H>("holdings", id); if (cur?.epf) E().write([{ c: "holdings", r: { ...cur, epf: f(cur.epf), updatedAt: Date.now() } as Rec }]); };
export function joinedForm(h: Holding): void {
  const was = h.epf?.joined ?? "";
  openSheet("The date I joined", `<p class="note" style="margin-top:0">The first job whose EPF was moved, year after year, into the account you use now. It's used only when your passbooks start later.</p>${field(["joined", "Joined on", "date", { value: was }])}
    <div class="btns"><button class="btn pri" type="button" id="sv">Save</button><button class="btn" type="button" id="cx">Cancel</button>${was ? '<button class="btn danger" type="button" id="dl">Remove</button>' : ""}</div>`, (s) => {
    const on = (i: string, f: () => void): void => { const b = s.querySelector<HTMLElement>("#" + i); if (b) b.onclick = f; };
    on("cx", closeModal); on("dl", () => { closeModal(); save(h.id, (e) => ({ ...e, joined: "" })); });
    on("sv", () => { const v = val("joined"); if (!v || v > E().data().today) { toast("Pick the date you joined."); return; } closeModal(); save(h.id, (e) => ({ ...e, joined: v })); toast("Saved"); });
  });
}
type Twin = NonNullable<ReturnType<typeof epfCalc>>["twins"][number];
export function twinSheet(h: Holding, t: Twin): void {
  const d = E().data(), row = (day: string, a: string, b: string, v: number): string => `<div class="row"><div class="main"><div class="t">${a}</div><div class="s">${fmtD(d, day)}${b ? ` · ${esc(b)}` : ""}</div></div><div class="amt">${rs0(v)}</div></div>`;
  openSheet("Is this the same withdrawal?", `<p class="note" style="margin-top:0">You typed one, and your passbook has one close to it. Until you choose, only the passbook's is counted.</p>
    <div class="list">${row(t.r.d ?? "", "In your passbook", t.r.note || "Claim", t.r.emp + t.r.er)}${row(t.m.d ?? "", "Typed by you", t.m.note ?? "", (t.m.emp ?? 0) + (t.m.er ?? 0))}</div>
    <div class="btns"><button class="btn" type="button" id="epNo">Two different ones</button><button class="btn pri" type="button" id="epYes">Same one</button></div><p class="note">Same one: only the passbook's stays, with your note on it.</p>`, (s) => {
    const set = (same: string): void => { closeModal(); save(h.id, (e) => ({ ...e, manual: (e.manual ?? []).map((m) => (m.id === t.m.id ? { ...m, same } : m)) })); toast(same === "yes" ? "Counted once" : "Both are counted"); };
    s.querySelector<HTMLElement>("#epYes")!.onclick = () => set("yes"); s.querySelector<HTMLElement>("#epNo")!.onclick = () => set("no");
  });
}
