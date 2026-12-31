/** What the money in one account is for: free, bills set aside, big bills, property funds and each atom. The parts add up to its balance. */
import { atomBals, atomsOf, type AtomAcc } from "./atoms.ts";
import { num, type MoneyData, type Paise } from "./data.ts";
import { reserveState } from "./reserve.ts";

export interface InsidePart { id: string; name: string; v: Paise; goal: Paise; kind: "free" | "parked" | "big" | "fund" | "atom" }
/** Its parts, the free money first; none when nothing in the account is set aside. */
export function insideParts(d: MoneyData, a: AtomAcc, bal: Paise): InsidePart[] {
  const at = atomsOf(a), ab = atomBals(d, a), st = a.reserve ? reserveState(d) : null, res = st?.a?.id === a.id ? st : null;
  if (!res && !at.length) return [];
  const rest: InsidePart[] = [
    ...(res && res.parked !== 0 ? [{ id: "parked", name: "This month's bills", v: res.parked, goal: 0, kind: "parked" as const }] : []),
    ...(res ? [{ id: "bb", name: "Big bills", v: res.held, goal: res.target, kind: "big" as const }] : []),
    ...(res?.funds ?? []).filter((f) => f.have !== 0).map((f) => ({ id: `f:${f.p.id}`, name: `${f.p.name} fund`, v: f.have, goal: 0, kind: "fund" as const })),
    ...at.map((x) => ({ id: x.id, name: x.name, v: ab.get(x.id) ?? 0, goal: num(x.goal), kind: "atom" as const })),
  ];
  return [{ id: "", name: res ? "Free" : "Savings", v: bal - rest.reduce((s, x) => s + x.v, 0), goal: 0, kind: "free" }, ...rest];
}
