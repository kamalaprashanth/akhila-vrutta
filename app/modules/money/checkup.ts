/**
 * The check-up copy of the Money data (approved by KP, 12 Dec 2026): the same records and amounts, so a problem can
 * still be worked out from it, with what identifies a person taken away. Names of accounts, categories, loans and the
 * like become labels ("Account 3"), notes, tags and free text go, identity and account numbers go, and every record id
 * becomes a short token (ids carry dates and order numbers), mapped the same way wherever it's referred to.
 * Public market names (funds, shares, NPS schemes) stay: a price problem can't be checked without them.
 */
import type { Rec } from "./calc/data.ts";

/** Fields removed wherever they appear. */
const DROP = new Set([
  "note", "notes", "tags", "isin", "acct", "accountNo", "folio", "dob", "pran", "uan", "memberId", "place", "aka", "scheme",
  "spouse", "who", "email", "phone", "address", "editedBy", "editedName", "owner", "ownerName", "catBy", "via",
]);
/** Removed when they hold text (a bank's branch names a place); a loan's "bank" part is a record and stays. */
const TEXT_DROP = new Set(["bank", "branch"]);
/** What a name becomes, by the collection (or list inside a record) it is in. */
const LABEL: Record<string, string> = {
  accounts: "Account", categories: "Category", recurring: "Regular item", loans: "Loan", payers: "Payer", goals: "Goal",
  props: "Property", kids: "Child", atoms: "Pot", plan: "Step", views: "View", propItems: "Item",
};
/** Other fields that name a person, shop or employer: a label each, the same one wherever that name is used (23 Dec 2026:
 *  a family loan's lender, who a regular item pays, an EPF employer and account groups were left in). */
const NAMED: Record<string, string> = { lender: "Lender", provider: "Payee", est: "Employer", group: "Group" };
/** Names that are public market data and stay as they are. */
const KEEP_NAMES = new Set(["holdings", "trades", "npsLines"]);
/** An EPF member id (as a key of the passbook books). */
const MEMBER = /^[A-Z]{5}\d{6,}$/;

export type Cols = Record<string, Rec[]>;

export function checkupCols(cols: Cols): Cols {
  const ids = new Map<string, string>(), count = new Map<string, number>();
  const next = (p: string): number => { const n = (count.get(p) ?? 0) + 1; count.set(p, n); return n; };
  const short: Record<string, string> = { accounts: "a", categories: "c", txns: "t", recurring: "r", loans: "l", holdings: "h", payers: "p", snaps: "s", goals: "g", views: "v", trades: "k", props: "pr", propItems: "pi", settings: "st" };
  // every id first, so a reference to a record later in the file maps the same
  const collect = (o: unknown, pre: string): void => {
    if (Array.isArray(o)) { for (const x of o) collect(x, pre); return; }
    if (!o || typeof o !== "object") return;
    const r = o as Record<string, unknown>;
    if (typeof r.id === "string" && !ids.has(r.id)) ids.set(r.id, `${pre}${next("id:" + pre)}`);
    for (const [k, v] of Object.entries(r)) if (v && typeof v === "object") collect(v, pre + k[0]);
  };
  for (const [c, list] of Object.entries(cols)) {
    // settings keep their fixed ids ("profile", "app"): they name the kind of setting, not a person
    if (c === "settings" || !Array.isArray(list)) continue;
    collect(list, short[c] ?? c.slice(0, 2));
  }
  const catNames = new Map<string, string>();
  const mapStr = (s: string): string => {
    const hit = ids.get(s); if (hit) return hit;
    return s.replace(/[A-Za-z0-9]{8,}/g, (t) => ids.get(t) ?? t);   // an id inside another ("l:<id>|2026-11", "carry-in-<id>-2026-01")
  };
  const named = new Map<string, string>();
  const label = (k: string, s: string): string => { const at = `${k}:${s.trim().toLowerCase()}`; if (!named.has(at)) named.set(at, `${NAMED[k]!} ${next("named:" + k)}`); return named.get(at)!; };
  const members = new Map<string, string>();
  const member = (m: string): string => { if (!members.has(m)) members.set(m, `Member ${members.size + 1}`); return members.get(m)!; };
  const walk = (v: unknown, where: string): unknown => {
    if (typeof v === "string") return MEMBER.test(v) ? member(v) : mapStr(v);
    if (Array.isArray(v)) return v.map((x) => walk(x, where));
    if (!v || typeof v !== "object") return v;
    const out: Record<string, unknown> = {};
    for (const [k0, x] of Object.entries(v as Record<string, unknown>)) {
      if (DROP.has(k0) || (TEXT_DROP.has(k0) && typeof x === "string")) continue;
      // a bank loan's lender is a bank, and stays; a family loan's is a person
      const isBank = k0 === "lender" && !["family", "hybrid"].includes(String((v as { kind?: unknown }).kind ?? ""));
      if (NAMED[k0] && typeof x === "string" && !isBank) { if (x.trim()) out[k0] = label(k0, x); continue; }
      let k = ids.get(k0) ?? k0;
      if (MEMBER.test(k0)) k = member(k0);
      if (k0 === "name" && typeof x === "string" && !KEEP_NAMES.has(where)) {
        const lbl = LABEL[where] ?? "Item";
        const named = `${lbl} ${next("name:" + lbl)}`;
        if (where === "categories") catNames.set(x, named);
        out.name = named; continue;
      }
      const inner = Array.isArray(x) && LABEL[k0] ? k0 : KEEP_NAMES.has(k0) ? k0 : where;
      out[k] = walk(x, inner);
    }
    return out;
  };
  const res: Cols = {};
  // categories first, so a transaction's own copy of its category name ("cat") becomes the same label
  const order = ["categories", ...Object.keys(cols).filter((c) => c !== "categories")];
  for (const c of order) {
    if (!Array.isArray(cols[c])) continue;
    // a bank check's lines, its undo, remembered shops and Claude's name list are names inside one text (found 27 Dec 2026)
    res[c] = cols[c].filter((r) => c !== "settings" || !/^(bankdraft:|bankdone:|bankcats$|claude)/.test(r.id)).map((r) => {
      const o = walk(r, c) as Rec & { cat?: string };
      const cat = (r as Rec & { cat?: unknown }).cat;
      if (typeof cat === "string") o.cat = catNames.get(cat) ?? "Category";
      return o;
    });
  }
  return res;
}

/** What the check-up copy leaves out, for the sheet's own words and the test. */
export const CHECKUP_DROPS = [...DROP];
