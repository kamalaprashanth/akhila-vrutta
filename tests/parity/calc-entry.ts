/* Injected into the planner's frame by calc.mjs: the new typed calculations, next to the old ones. */
import { MoneyData } from "../../app/modules/money/calc/data.ts";
import * as loans from "../../app/modules/money/calc/loans.ts";
import * as dates from "../../app/modules/money/calc/dates.ts";
import * as accounts from "../../app/modules/money/calc/accounts.ts";
import * as plan from "../../app/modules/money/calc/plan.ts";
import * as forecast from "../../app/modules/money/calc/forecast.ts";
import * as props from "../../app/modules/money/calc/properties.ts";
import * as insights from "../../app/modules/money/calc/insights.ts";
import * as reserve from "../../app/modules/money/calc/reserve.ts";
import * as invest from "../../app/modules/money/calc/invest.ts";
import { toStored, unclassified } from "../../app/modules/money/paise.ts";
import { MONEY_COLLECTIONS } from "../../app/core/store.ts";

(window as unknown as { NEW: unknown }).NEW = {
  loans, dates, accounts, plan, forecast, props, insights, reserve, invest,
  /** The planner's data (rupees) as stored (paise), wrapped for the new calculations. */
  dataFrom(legacy: Record<string, unknown>, today: string) {
    const cols: Record<string, { id: string }[]> = {};
    const unknown: string[] = [];
    // Parts of moves, splits, budget steps and pot goals sit in the planner's data in rupees (files from 9 Dec 2026,
    // partsRupees): the app's import turns them into paise one by one (money/import.ts), so the same here.
    const P = (v: unknown): unknown => (typeof v === "number" ? Math.round(v * 100) : v);
    const NESTED = ["parts", "split", "steps", "atoms", "atomMoves"];
    for (const c of MONEY_COLLECTIONS) cols[c] = ((legacy[c] as { id: string }[]) ?? []).map((r) => {
      const flat = Object.fromEntries(Object.entries(r).filter(([k]) => !NESTED.includes(k))) as { id: string };
      for (const p of unclassified(c, flat)) unknown.push(`${c}: ${p}`);
      const st = toStored(c, r) as Record<string, unknown> & { id: string };
      if (c === "txns" && Array.isArray(st.parts)) st.parts = (st.parts as Record<string, unknown>[]).map((q) => ({ ...q, amt: P(q.amt) }));
      if (c === "txns" && st.split && typeof st.split === "object") st.split = Object.fromEntries(Object.entries(st.split as Record<string, number>).map(([k, v]) => [k, P(v)]));
      if (c === "recurring" && st.steps && typeof st.steps === "object") st.steps = Object.fromEntries(Object.entries(st.steps as Record<string, number>).map(([k, v]) => [k, P(v)]));
      if (c === "accounts" && Array.isArray(st.atoms)) st.atoms = (st.atoms as Record<string, unknown>[]).map((q) => ("goal" in q ? { ...q, goal: P(q.goal) } : q));
      if (c === "accounts" && Array.isArray(st.atomMoves)) st.atomMoves = (st.atomMoves as Record<string, unknown>[]).map((q) => ({ ...q, amt: P(q.amt) }));
      return st;
    });
    // Any number field the paise lists don't know would be converted wrongly: stop here.
    if (unknown.length) throw new Error(`number fields not classified as money or not: ${[...new Set(unknown)].join(", ")}`);
    return new MoneyData(cols, today);
  },
};
