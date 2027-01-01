/**
 * Search everything: one search over every section's records, run on this device (the data is only ever
 * decrypted here, so the words never leave it). Every word must appear (in any order, any case); an amount
 * like 5000, 5,000 or ₹5,000 also finds Money entries of that amount.
 */
import { loansVisible } from "../../core/adminkey.ts";
import type { Rec } from "../../core/store.ts";
import "../../core/features.ts";   // __HEALTH__: is the Health area in this copy of the app (features.ts)

type Day = string;
export type Area = "Money" | "Household" | "Health" | "Papers" | "Habits";
export const AREAS: Area[] = __HEALTH__ ? ["Money", "Household", "Health", "Papers", "Habits"] : ["Money", "Household", "Papers", "Habits"];
export interface Hit { area: Area; key: string; title: string; sub: string; date?: Day; amount?: number; href: string; open?: { c: string; id: string } }
export interface Reader { all<T extends Rec = Rec>(c: string): T[]; get<T extends Rec = Rec>(c: string, id: string): T | undefined }

type R = Rec & Record<string, unknown>;
const live = (r: Reader, c: string): R[] => r.all<R>(c).filter((x) => !x.deleted);
const s = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayLabel = (d: Day): string => (d && /^\d{4}-\d\d-\d\d/.test(d) ? `${+d.slice(8, 10)} ${MN[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : "");

/** The words of a query, lower case; an amount also as whole rupees. */
export function parse(q: string): { words: string[]; rupees: number | null } {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const m = q.replace(/[₹,\s]/g, "").match(/^(\d+(?:\.\d{1,2})?)$/);
  return { words, rupees: m ? Number(m[1]) : null };
}
const hit = (hay: string[], words: string[]): boolean => { const h = hay.filter(Boolean).join(" ").toLowerCase(); return words.every((w) => h.includes(w)); };

const PAGES: [string, string, string, string, string][] = [
  ["tax", "This year's tax", "Salary, interest, dividends and gains", "#/money/tax", "income tax new old regime tds advance payslip salary"],
  ["gains", "Tax if you sell", "LTCG and STCG for each fund and stock", "#/money/gains", "ltcg stcg capital gains withdraw redeem"],
  ["epftax", "EPF and tax", "Its interest, your service, withdrawing", "#/money/epftax", "provident fund pf withdraw 2.5 lakh five years"],
  ["kite", "Kite", "Your stocks there and the wallet", "#/money/kite", "zerodha demat shares stocks wallet"],
  ["kitemoney", "Kite, every month's money", "Bank to Kite, Kite to stocks", "#/money/kitemoney", "zerodha deposit contract note charges"],
  ["kitelinks", "Kite links", "HDFC, the Kite wallet and each stock", "#/money/kitelinks", "zerodha link match purchase transfer dividend stock wallet"],
  ["kiteadded", "Added from Kite", "Find a wrong one and take it back", "#/money/kiteadded", "zerodha balance wrong twice double mistake undo"],
  ["vested", "Vested", "Your US stocks there and its dollar wallet", "#/money/vested", "us stocks dollar usd statement drivewealth wallet"],
  ["indus", "INDmoney US stocks", "Your US stocks there and the dollar wallet", "#/money/indus", "us stocks dollar usd statement ind money wallet"],
  ["usca", "For your CA", "Foreign assets, income and US tax", "#/money/usca", "schedule fa fsi tr form 67 44 ca accountant tax return us stocks vested foreign"],
  ["kitediv", "Kite dividends", "Matched with your bank", "#/money/kitediv", "zerodha dividend income tds"],
  ["npsyears", "NPS, every year", "Payments from Protean, matched with your entries", "#/money/npsyears", "national pension protean pran history"],
  ["epfwd", "EPF: if I withdraw", "The tax, and what it costs you later", "#/money/epfwd", "provident fund pf withdrawal"],
  ["epfslip", "Payslip and passbook", "Did each month's EPF reach your passbook?", "#/money/epfslip", "epf pf payslip"],
  ["taxint", "Interest and dividends", "This tax year, US ones in dollars too", "#/money/taxint", "tax us dividend"],
];

export function searchAll(r: Reader, q: string, opts: { catName?: (id: string) => string; accName?: (id: string) => string; fileNames?: (c: string, id: string) => string[] } = {}): Hit[] {
  const { words, rupees } = parse(q);
  if (!words.length || q.trim().length < 2) return [];
  const cat = opts.catName ?? ((id: string) => s(r.get<R>("categories", id)?.name));
  const acc = opts.accName ?? ((id: string) => s(r.get<R>("accounts", id)?.name));
  const files = opts.fileNames ?? (() => []);
  const out: Hit[] = [];
  const homeName = (id: unknown): string => s(r.get<R>("hhHomes", s(id))?.name) || s(r.get<R>("props", s(id))?.name);

  /* Money */
  // pages people look for by name (27 Dec 2026: tax sat four taps deep)
  if (words.some((w) => w.length >= 3)) for (const [key, title, sub, href, also] of PAGES) if ((!key.startsWith("kite") || r.get("settings", "kite")) && (!/^(vested|indus|usca)$/.test(key) || (key !== "indus" && !!r.get("settings", "us:ves")) || (key !== "vested" && !!r.get("settings", "us:ind"))) && hit([title, also], words)) out.push({ area: "Money", key: `p:${key}`, title, sub, href });
  // hidden loans (21 Dec 2026): neither they nor entries naming them are found until the secret key is typed
  const hidLoans = loansVisible() ? [] : live(r, "loans").filter((l) => (l as { hidden?: boolean }).hidden), hidIds = new Set(hidLoans.map((l) => l.id)), hidNames = hidLoans.map((l) => s(l.name).toLowerCase()).filter((x) => x.length >= 2);
  const namesHidden = (...xs: string[]): boolean => hidNames.some((n) => xs.some((x) => x.toLowerCase().includes(n)));
  for (const t of live(r, "txns")) {
    if (t.type === "carry") continue;
    if (hidIds.has(s(t.loanId)) || namesHidden(s(t.note))) continue;
    const amt = Number(t.amount) || 0, c = cat(s(t.categoryId)), a = acc(s(t.accountId)), to = acc(s(t.toAccountId));
    const byAmount = rupees != null && Math.abs(Math.abs(amt) / 100 - rupees) < 0.005;
    if (byAmount || hit([s(t.note), c, a, to, ...((t.tags as string[]) ?? []), s(t.type)], words)) {
      out.push({ area: "Money", key: `t:${t.id}`, title: s(t.note) || c || (t.type === "transfer" ? `${a} → ${to}` : s(t.type)), sub: [dayLabel(s(t.date)), c && s(t.note) ? c : "", a].filter(Boolean).join(" · "), date: s(t.date), amount: amt, href: "#/money/activity", open: { c: "txns", id: t.id } });
    }
  }
  for (const [c, what, href] of [["accounts", "Account", "#/money/accounts"], ["loans", "Loan", "#/money/accounts"], ["recurring", "Regular item", "#/money/plan"], ["goals", "Goal", "#/money/plan"], ["holdings", "Investment", "#/money/accounts"], ["props", "Property", "#/money/accounts"]] as const) {
    for (const x of live(r, c)) if (!(c === "loans" && hidIds.has(x.id)) && !(c === "recurring" && namesHidden(s(x.name))) && hit([s(x.name), s(x.bank), s(x.sym), s(x.note)], words)) out.push({ area: "Money", key: `${c}:${x.id}`, title: s(x.name) || s(x.sym), sub: what, href });
  }
  /* Home */
  for (const x of live(r, "hhVehicles")) if (hit([s(x.name), s(x.reg), s(x.model), s(x.kind)], words)) out.push({ area: "Household", key: `v:${x.id}`, title: s(x.name), sub: [s(x.reg), s(x.model)].filter(Boolean).join(" · ") || "Vehicle", href: "#/household/veh", open: { c: "hhVehicles", id: x.id } });
  for (const x of live(r, "hhFuel")) { const v = r.get<R>("hhVehicles", s(x.vehicleId)); if (v && hit([s(v.name), s(x.note), "fuel"], words)) out.push({ area: "Household", key: `f:${x.id}`, title: "Fuel", sub: [s(v.name), dayLabel(s(x.date))].filter(Boolean).join(" · "), date: s(x.date), href: "#/household/veh" }); }
  for (const x of live(r, "hhAppliances")) if (hit([s(x.name), s(x.model), s(x.service), s(x.note), homeName(x.home)], words)) out.push({ area: "Household", key: `a:${x.id}`, title: s(x.name), sub: [s(x.model), homeName(x.home)].filter(Boolean).join(" · ") || "Appliance", href: `#/household/appl/${encodeURIComponent(x.id)}`, open: { c: "hhAppliances", id: x.id } });
  for (const x of live(r, "hhJobs")) if (hit([s(x.name), s(x.note), homeName(x.home)], words)) out.push({ area: "Household", key: `j:${x.id}`, title: s(x.name), sub: [homeName(x.home), x.due ? `next ${dayLabel(s(x.due))}` : ""].filter(Boolean).join(" · "), date: s(x.due), href: "#/household/due" });
  for (const x of live(r, "hhItems")) if (hit([s(x.text)], words)) out.push({ area: "Household", key: `i:${x.id}`, title: s(x.text), sub: `${x.list === "grocery" ? "Groceries" : "To do"}${x.doneOn ? " · done" : ""}`, href: "#/household/lists" });
  for (const x of live(r, "hhHomes")) if (hit([s(x.name)], words)) out.push({ area: "Household", key: `h:${x.id}`, title: s(x.name), sub: "Home", href: "#/household/due" });
  /* Health (not in the Play Store app) */
  if (__HEALTH__) {
  const person = (id: unknown): string => s(r.get<R>("docOwners", s(id))?.name);
  for (const x of live(r, "hlMeds")) if (hit([s(x.name), s(x.dose), s(x.note), person(x.person)], words)) out.push({ area: "Health", key: `m:${x.id}`, title: s(x.name), sub: ["Medicine", person(x.person), x.stopped ? "stopped" : ""].filter(Boolean).join(" · "), href: "#/health" });
  for (const x of live(r, "hlLabs")) {
    const vals = ((x.values as { name?: string }[]) ?? []).map((v) => s(v.name));
    const match = vals.filter((n) => words.some((w) => n.toLowerCase().includes(w)));
    if (hit([s(x.lab), person(x.person), "lab report", ...vals, ...files("hlLabs", x.id)], words)) out.push({ area: "Health", key: `l:${x.id}`, title: match.length ? match.slice(0, 3).join(", ") : "Lab report", sub: ["Lab report", dayLabel(s(x.date)), person(x.person)].filter(Boolean).join(" · "), date: s(x.date), href: `#/health/lab/${encodeURIComponent(x.id)}` });
  }
  for (const x of live(r, "hlVisits")) if (hit([s(x.doctor), s(x.reason), s(x.notes), person(x.person), ...files("hlVisits", x.id)], words)) out.push({ area: "Health", key: `w:${x.id}`, title: s(x.doctor) || "Doctor visit", sub: ["Visit", dayLabel(s(x.date)), s(x.reason)].filter(Boolean).join(" · "), date: s(x.date), href: "#/health" });
  for (const x of live(r, "hlCheckups")) if (hit([s(x.name), person(x.person), "check-up checkup"], words)) out.push({ area: "Health", key: `c:${x.id}`, title: s(x.name), sub: ["Check-up", person(x.person), x.due ? `due ${dayLabel(s(x.due))}` : ""].filter(Boolean).join(" · "), href: "#/health" });
  }
  /* Habits */
  for (const x of live(r, "habits")) if (hit([s(x.name)], words)) out.push({ area: "Habits", key: `b:${x.id}`, title: s(x.name), sub: x.stopped ? "Stopped" : "Habit", href: `#/habits/${encodeURIComponent(x.id)}` });
  return out;
}

/** Hits by area, newest first inside an area (undated ones first: things rather than entries). */
export function grouped(hits: Hit[]): [Area, Hit[]][] {
  return AREAS.map((a) => [a, hits.filter((h) => h.area === a).sort((x, y) => (x.date ? 1 : 0) - (y.date ? 1 : 0) || (y.date ?? "").localeCompare(x.date ?? ""))] as [Area, Hit[]]).filter(([, l]) => l.length);
}
