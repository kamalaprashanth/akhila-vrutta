/**
 * Atoms inside a savings account (approved 9 Dec 2026): add one, move money between savings and atoms, rename,
 * change the goal or remove one. Moves are kept on the account (`atomMoves`), not as transactions: the account's
 * balance doesn't change. What can be moved out of savings is only its free money, so the reserve and the parked bill
 * money can't be moved by mistake.
 */
import { esc } from "../../../core/dom.ts";
import { num, type Paise, type Rec } from "../calc/data.ts";
import { atomBals, atomsOf, type Atom, type AtomAcc, type AtomMove } from "../calc/atoms.ts";
import { balances } from "../calc/accounts.ts";
import { BB, reserveState } from "../calc/reserve.ts";
import { MoneyData as MD } from "../calc/data.ts";
import { mainAcc } from "../calc/forecast.ts";
import { MONEY_COLLECTIONS } from "../../../core/store.ts";
import { money } from "../views/txlist.ts";
import { askConfirm, closeModal, field, openSheet, toast, val } from "./kit.ts";
import { E, uid } from "./env.ts";

const $s = <T extends HTMLElement = HTMLElement>(s: HTMLElement, id: string): T => s.querySelector<T>("#" + id)!;
const save = (a: AtomAcc): void => { E().write([{ c: "accounts", r: { ...(a as unknown as Rec), updatedAt: Date.now() } }]); };

/** What each place inside the account can give: savings' free money, or an atom's balance. */
function room(a: AtomAcc): Map<string, Paise> {
  const d = E().data(), ab = atomBals(d, a), inA = [...ab.values()].reduce((x, v) => x + v, 0);
  const st = a.reserve ? reserveState(d) : null;
  const free = st?.a && st.a.id === a.id ? num(st.free) : (balances(d).get(a.id) ?? 0) - inA;
  // the big-bills reserve is a place too, in the account that holds it (approved mockup, 21 Dec 2026)
  const bb: [string, Paise][] = st?.a && st.a.id === a.id ? [[BB, num(st.held)]] : [];
  return new Map<string, Paise>([["", free], ...bb, ...ab]);
}
const isRes = (a: AtomAcc): boolean => { const st = a.reserve ? reserveState(E().data()) : null; return !!(st?.a && st.a.id === a.id); };
const placeOpts = (a: AtomAcc): [string, string][] => [["", isRes(a) ? "Free" : "Savings"], ...(isRes(a) ? [[BB, "Big bills"] as [string, string]] : []), ...atomsOf(a).map((x) => [x.id, x.name] as [string, string])];
/** This month's set-aside if the account looked like `a2` (for the note under Move money). */
function setAsideIf(a2: AtomAcc, txn?: Rec): Paise {
  const d = E().data(), cols: Record<string, Rec[]> = {};
  for (const c of MONEY_COLLECTIONS) cols[c] = d.live(c);
  cols.accounts = cols.accounts!.map((x) => (x.id === a2.id ? (a2 as unknown as Rec) : x));
  if (txn) cols.txns = [...cols.txns!, txn];
  return reserveState(new MD(cols as never, d.today)).setAsideFull;
}

export function addAtomSheet(accId: string): void {
  const a = E().data().byId<AtomAcc>("accounts", accId); if (!a) return;
  const rm = room(a);
  openSheet(`New atom in ${esc(a.name)}`, `
    ${field(["an", "Name", "text", { ph: "e.g. Emergency, Travel" }])}
    ${field(["ag", "Goal (₹, optional)", "number", { step: "0.01" }])}
    <div class="grid2">${field(["aa", "Put in now (₹, optional)", "number", { step: "0.01" }])}${field(["af", "From", "select", { value: "", options: placeOpts(a).map(([k, l]) => [k, `${l} · ${money(rm.get(k) ?? 0)}`] as [string, string]) }])}</div>
    <p class="note">Moving money between atoms changes nothing in Transactions: it's all inside ${esc(a.name)}. Make the same atom and move in the ${esc(a.name)} app.</p>
    <div class="btns"><button class="btn pri" id="sv" type="button">Add atom</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    $s(s, "cx").onclick = closeModal;
    $s(s, "sv").onclick = () => {
      const name = val("an").trim(); if (!name) { toast("Give the atom a name."); return; }
      if (atomsOf(a).some((x) => x.name.toLowerCase() === name.toLowerCase())) { toast(`There's already an atom called ${name}.`); return; }
      const goal = Math.round((parseFloat(val("ag")) || 0) * 100), amt = Math.round((parseFloat(val("aa")) || 0) * 100), from = val("af");
      if (amt > 0 && amt > (rm.get(from) ?? 0) + 0.5) { toast(`${from ? "That atom" : "Savings' free money"} has only ${money(rm.get(from) ?? 0)}.`); return; }
      const at: Atom = { id: uid(), name, ...(goal > 0 ? { goal } : {}) };
      const mv: AtomMove[] = amt > 0 ? [{ id: uid(), date: E().data().today, from, to: at.id, amt }] : [];
      closeModal(); save({ ...a, atoms: [...atomsOf(a), at], atomMoves: [...(a.atomMoves ?? []), ...mv] });
      toast(`${name} added${amt > 0 ? ` with ${money(amt)}` : ""}`);
    };
  });
}

export function moveAtomSheet(accId: string, to0 = ""): void {
  const d0 = E().data(), a = d0.byId<AtomAcc>("accounts", accId); if (!a) return;
  const rm = room(a), main = mainAcc(d0), res = isRes(a), out = res && main && main.id !== a.id ? main : null;
  const opts = placeOpts(a).map(([k, l]) => [k, `${l} · ${money(rm.get(k) ?? 0)}`] as [string, string]);
  const toOpts: [string, string][] = [...opts, ...(out ? [[`acc:${out.id}`, String(out.name)] as [string, string]] : [])];
  const nm = (k: string): string => (k.startsWith("acc:") ? String(out?.name ?? "") : placeOpts(a).find(([x]) => x === k)?.[1] ?? "Savings");
  openSheet(`Move money in ${esc(a.name)}`, `
    <div class="grid2">${field(["mf", "From", "select", { value: "", options: opts }])}${field(["mt", "To", "select", { value: to0 || (res ? BB : atomsOf(a)[0]?.id || ""), options: toOpts }])}</div>
    ${field(["ma", "Amount (₹)", "number", { step: "0.01" }])}
    <p class="note" id="mnote"></p>
    <div class="btns"><button class="btn pri" id="sv" type="button">Move</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    const before = res ? reserveState(d0).setAsideFull : 0;
    const plan = (): { mv?: AtomMove; txn?: Rec } | null => {
      const from = val("mf"), to = val("mt"), amt = Math.round((parseFloat(val("ma")) || 0) * 100);
      if (from === to || !(amt > 0)) return null;
      if (to.startsWith("acc:")) {
        // out of the account: a real transfer, from big bills (pot), free money, or an atom
        const t: Rec & Record<string, unknown> = { id: uid(), type: "transfer", accountId: a.id, toAccountId: to.slice(4), amount: amt, date: E().data().today, note: `From ${nm(from)} in ${a.name}` };
        if (from === BB) t.pot = "reserve"; else if (from) t.atom = from;
        return { txn: t };
      }
      return { mv: { id: uid(), date: E().data().today, from, to, amt } };
    };
    const note = (): void => {
      const from = val("mf"), to = val("mt"), p = plan(), el = $s(s, "mnote");
      const base = to.startsWith("acc:") ? `Recorded as a transfer from ${esc(a.name)} to ${esc(nm(to))}.` : `Not added to Transactions, as it's all inside ${esc(a.name)}.`;
      if (!res || !p || (from !== BB && to !== BB)) { el.textContent = from === BB || to === BB || !res ? base : `${base} Parked bill money stays put.`; return; }
      const after = setAsideIf(p.mv ? { ...a, atomMoves: [...(a.atomMoves ?? []), p.mv] } : a, p.txn);
      el.innerHTML = `${to === BB ? "Big bills will hold more" : "Big bills will hold less"}: ${Math.abs(after - before) < 100 ? `this month's set-aside stays at ${money(before)}` : `this month's set-aside goes from ${money(before)} to ${money(after)}${to === BB ? "" : ", to refill it by each bill's date"}`}. ${base}`;
    };
    for (const id of ["f_mf", "f_mt", "f_ma"]) $s(s, id).addEventListener("input", note);
    note();
    $s(s, "cx").onclick = closeModal;
    $s(s, "sv").onclick = () => {
      const from = val("mf"), to = val("mt"), amt = Math.round((parseFloat(val("ma")) || 0) * 100);
      if (from === to) { toast("Pick two different places."); return; }
      if (!(amt > 0)) { toast("Enter an amount above zero."); return; }
      if (amt > (rm.get(from) ?? 0) + 0.5) { toast(`${nm(from)} has only ${money(rm.get(from) ?? 0)}.`); return; }
      const p = plan()!;
      closeModal();
      if (p.txn) E().write([{ c: "txns", r: p.txn }]);
      else save({ ...a, atomMoves: [...(a.atomMoves ?? []), p.mv!] });
      toast(`Moved ${money(amt)} from ${nm(from)} to ${nm(to)}`);
    };
  });
}

export function atomSheet(accId: string, atomId: string): void {
  const d = E().data(), a = d.byId<AtomAcc>("accounts", accId), at = atomsOf(a).find((x) => x.id === atomId); if (!a || !at) return;
  const v = atomBals(d, a).get(at.id) ?? 0;
  openSheet(`${esc(at.name)} · ${money(v)}`, `
    ${field(["an", "Name", "text", { value: at.name }])}
    ${field(["ag", "Goal (₹, optional)", "number", { value: at.goal ? num(at.goal) / 100 : "", step: "0.01" }])}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="mv" type="button">Move money</button><button class="btn" id="cx" type="button">Close</button></div>
    <div class="btns" style="margin-top:12px"><button class="btn danger" id="dl" type="button">Remove atom</button></div>`, (s) => {
    $s(s, "cx").onclick = closeModal;
    $s(s, "mv").onclick = () => { closeModal(); moveAtomSheet(accId, at.id); };
    $s(s, "sv").onclick = () => {
      const name = val("an").trim(); if (!name) { toast("Give the atom a name."); return; }
      const goal = Math.round((parseFloat(val("ag")) || 0) * 100);
      closeModal(); save({ ...a, atoms: atomsOf(a).map((x) => (x.id === at.id ? { id: x.id, name, ...(goal > 0 ? { goal } : {}) } : x)) }); toast("Saved");
    };
    // what it held goes back to savings by itself: savings is whatever isn't in an atom
    $s(s, "dl").onclick = () => askConfirm(`Remove ${at.name}?${Math.abs(v) >= 1 ? ` Its ${money(v)} goes back to savings.` : ""} Entries tagged to it count as savings from then on.`, "Remove", () => {
      closeModal(); save({ ...a, atoms: atomsOf(a).filter((x) => x.id !== at.id) }); toast(`${at.name} removed`);
    });
  });
}

/** One move inside the account (21 Dec 2026): what it was, and Undo, if the place it went to still holds it. */
export function moveSheet(accId: string, moveId: string): void {
  const a = E().data().byId<AtomAcc>("accounts", accId), m = a?.atomMoves?.find((x) => x.id === moveId);
  if (!a || !m) { toast("That move is gone."); return; }
  const nm = (k: string): string => placeOpts(a).find(([x]) => x === k)?.[1] ?? "Savings", rm = room(a), there = rm.get(m.to) ?? 0, amt = num(m.amt);
  const can = there >= amt - 50;
  openSheet(`${nm(m.from)} → ${nm(m.to)} · ${money(amt)}`, `<p>${esc(fmtDay(m.date))} · inside ${esc(a.name)}. No money left the account.</p>
    <p class="note">${can ? `Undo puts it back in ${esc(nm(m.from))}.${m.to === BB || m.from === BB ? " Big bills and next month's set-aside go back to how they were." : ""}` : `${esc(nm(m.to))} holds only ${money(there)} now, so this can't be undone whole. Use Move money to move part of it back.`}</p>
    <div class="btns">${can ? '<button class="btn pri" id="un" type="button">Undo this move</button>' : ""}<button class="btn" id="cx" type="button">Close</button></div>`, (s) => {
    $s(s, "cx").onclick = closeModal;
    s.querySelector<HTMLElement>("#un")?.addEventListener("click", () => {
      closeModal(); save({ ...a, atomMoves: (a.atomMoves ?? []).filter((x) => x.id !== m.id) });
      toast(`Undone: ${money(amt)} back in ${nm(m.from)}`);
    });
  });
}
const fmtDay = (d: string): string => new Date(`${d}T00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
