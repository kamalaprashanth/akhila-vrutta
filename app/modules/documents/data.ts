/**
 * Documents: every paper linked to what it belongs to, in the encrypted store; the files themselves are in the
 * vault (Drive, encrypted), owned by the document record.
 *   docs       { owner: { c, id }, type, year?, validTo?, num4?, note?, na?, added }
 *              na: marked "Not needed" for this owner (a property's checklist)
 *   docOwners  people, insurance policies, and your own headings (group "other"; approved 26 Dec 2026)
 * A paper under a heading has what it is (title), the date on it (date: it never expires) and whose it is (who: a
 * person's id); it shows on that person's page too, kept once.
 * Owners: Money's properties (props), accounts and loans; Household's appliances (hhAppliances) and vehicles
 * (hhVehicles); docOwners.
 */
import type { Rec } from "../../core/store.ts";
import "../../core/features.ts";   // __HEALTH__: is the Health area in this copy of the app (features.ts)

export type Day = string;
export type Kind = "property" | "vehicle" | "person" | "appliance" | "insurance" | "account" | "other";
export interface Owner { c: string; id: string }
export interface Doc extends Rec { owner: Owner; type: string; year?: string; validTo?: Day; num?: string; num4?: string; note?: string; na?: boolean; added: Day; deleted?: boolean; title?: string; date?: Day; who?: string }
export interface DocOwner extends Rec { group: "people" | "insurance" | "other"; name: string; rel?: string; kind?: string; insurer?: string; deleted?: boolean; /** a heading: its papers' dates, whether each is somebody's, its place on the page */ dates?: Dates; noWho?: true; order?: number }
/** The date on the paper; that and a valid till; or none. */
export type Dates = "date" | "both" | "none";
export const datesOf = (h: DocOwner | undefined): Dates => h?.dates ?? "date";
export interface Reader { all<T extends Rec = Rec>(c: string): T[]; get<T extends Rec = Rec>(c: string, id: string): T | undefined }
const live = <T extends Rec>(r: Reader, c: string): T[] => r.all<T>(c).filter((x) => !(x as { deleted?: boolean }).deleted);

/* ---------- document types ---------- */
/** num: the number's name, when the paper has one; id: an ID card (a number, no note); custom: a type you made. */
export interface DocType { k: string; label: string; key?: boolean; yearly?: boolean; expires?: number; edu?: boolean; tax?: boolean; med?: boolean; num?: string; id?: boolean; custom?: boolean }
const OTHER: DocType = { k: "other", label: "Other document" };
export const TYPES: Record<Kind, DocType[]> = {
  property: [
    { k: "sale_deed", label: "Sale deed", key: true },
    { k: "khata", label: "Khata certificate & extract", key: true },
    { k: "tax", label: "Property tax receipt", yearly: true },
    { k: "ec", label: "Encumbrance certificate (EC)", key: true },
    { k: "oc", label: "Occupancy / completion certificate", key: true },
    { k: "plan", label: "Approved building plan", key: true },
    { k: "agreement", label: "Sale agreement", key: true },
    { k: "rtc", label: "RTC / Pahani", key: true },
    { k: "mutation", label: "Mutation extract", key: true },
    { k: "conversion", label: "Land conversion order", key: true },
    { k: "power", label: "Electricity connection transfer", key: true },
    { k: "water", label: "Water connection transfer", key: true },
    { k: "society", label: "Society NOC / share certificate", key: true },
    OTHER,
  ],
  vehicle: [
    { k: "rc", label: "Registration certificate (RC)", key: true, expires: 60, num: "Registration number", id: true },
    { k: "insurance", label: "Insurance policy", key: true, expires: 15, num: "Policy number" },
    { k: "puc", label: "PUC certificate", key: true, expires: 7 },
    { k: "fastag", label: "FASTag" },
    { k: "permit", label: "Permit", expires: 15 },
    { k: "invoice", label: "Purchase invoice" },
    { k: "loan", label: "Loan papers / NOC" },
    { k: "service", label: "Service record" },
    OTHER,
  ],
  person: [
    { k: "aadhaar", label: "Aadhaar", key: true, num: "Aadhaar number", id: true },
    { k: "pan", label: "PAN card", key: true, num: "PAN", id: true },
    { k: "passport", label: "Passport", expires: 180, num: "Passport number", id: true },
    { k: "dl", label: "Driving licence", expires: 60, num: "Licence number", id: true },
    { k: "voter", label: "Voter ID", num: "EPIC number", id: true },
    { k: "pran", label: "PRAN card (NPS)", num: "PRAN", id: true },
    { k: "uan", label: "UAN (EPF)", num: "UAN", id: true },
    { k: "abha", label: "ABHA health ID", num: "ABHA number", id: true },
    { k: "esic", label: "ESIC card", num: "Insurance number", id: true },
    { k: "empid", label: "Employee ID card", num: "Employee ID", id: true },
    { k: "birth", label: "Birth certificate" },
    { k: "marriage", label: "Marriage certificate" },
    { k: "ration", label: "Ration card", num: "Ration card number", id: true },
    { k: "degree", label: "Degree certificate", edu: true },
    { k: "marks", label: "Mark sheets", edu: true },
    { k: "offer", label: "Offer / appointment letter", edu: true },
    { k: "relieving", label: "Relieving / experience letter", edu: true },
    { k: "payslip", label: "Payslips", edu: true },
    { k: "itr", label: "ITR acknowledgement", tax: true, yearly: true },
    { k: "form16", label: "Form 16", tax: true, yearly: true },
    { k: "ais", label: "Form 26AS / AIS", tax: true, yearly: true },
    { k: "taxproof", label: "Tax-saving proofs", tax: true, yearly: true },
    { k: "challan", label: "Tax payment challan", tax: true, yearly: true },
    // medical papers: not in the Play Store app (2 Dec 2026); ones already added show there as other papers
    ...(__HEALTH__ ? [
      { k: "rx", label: "Prescription", med: true },
      { k: "discharge", label: "Discharge summary", med: true },
      { k: "medcert", label: "Medical certificate", med: true },
      { k: "vaccine", label: "Vaccination record", med: true },
      { k: "medbill", label: "Medical bills", med: true },
    ] : []),
    OTHER,
  ],
  appliance: [
    { k: "invoice", label: "Invoice / bill" },
    { k: "warranty", label: "Warranty card" },
    { k: "manual", label: "Manual" },
    { k: "amc", label: "AMC contract", expires: 30 },
    { k: "service", label: "Service report" },
    OTHER,
  ],
  insurance: [
    { k: "policy", label: "Policy document", key: true, expires: 30, num: "Policy number" },
    { k: "premium", label: "Premium receipt", yearly: true },
    { k: "claim", label: "Claim papers" },
    OTHER,
  ],
  account: [
    { k: "sanction", label: "Sanction / opening letter" },
    { k: "statement", label: "Statement", yearly: true },
    { k: "interest", label: "Interest certificate", yearly: true },
    { k: "noc", label: "NOC / closure letter" },
    { k: "card", label: "Card agreement / welcome letter" },
    OTHER,
  ],
  other: [OTHER],
};
/* ---------- your own types (approved 27 Nov 2026) ---------- */
// docPrefs { id: "types", list: [{ k: "c_<id>", label, kind }] }: kept for every owner of that kind
export interface MyType { k: string; label: string; kind: Kind; deleted?: boolean }
export interface TypePref extends Rec { list?: MyType[] }
export const TYPES_PREF = "types";
let mine: MyType[] = [];
/** Reads your own types (call before using typesOf/typeOf on a page or form). */
export const loadMyTypes = (r: Reader): void => { mine = (r.get<TypePref>("docPrefs", TYPES_PREF)?.list ?? []).filter((x) => !x.deleted); };
export const myTypes = (kind?: Kind): MyType[] => mine.filter((x) => !kind || x.kind === kind);
const asType = (x: MyType): DocType => ({ k: x.k, label: x.label, custom: true });
/** The types for a kind: the usual ones, then yours, then Other. */
export const typesOf = (kind: Kind): DocType[] => [...TYPES[kind].filter((t) => t !== OTHER), ...myTypes(kind).map(asType), OTHER];
export const typeOf = (kind: Kind, k: string): DocType => {
  const t = TYPES[kind].find((x) => x.k === k);
  if (t) return t;
  const m = mine.find((x) => x.k === k);
  return m ? asType(m) : OTHER;
};

/** What a paper is called: its own words, or its type. */
export const labelOf = (kind: Kind, d: Doc): string => d.title || typeOf(kind, d.type).label;

/* ---------- your own headings (approved 26 Dec 2026) ---------- */
/** Your headings, in the order you put them. */
export const headingsOf = (r: Reader): DocOwner[] => live<DocOwner>(r, "docOwners").filter((x) => x.group === "other").sort((a, b) => (a.order ?? 1e6) - (b.order ?? 1e6) || a.name.localeCompare(b.name));
/** The day a paper goes by: the one on it, else (nothing on it) none. */
const byDate = (a: Doc, b: Doc): number => (b.date ?? "").localeCompare(a.date ?? "") || b.added.localeCompare(a.added) || b.id.localeCompare(a.id);
/** A heading's papers, newest first; the ones without a date last. */
export const papersOf = (r: Reader, headingId: string): Doc[] => docsOf(r, { c: "docOwners", id: headingId }).filter((d) => !d.na).sort(byDate);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Papers gathered by month, in the order given; "No date" for the rest. */
export function byMonth(l: Doc[]): [string, Doc[]][] {
  const m = new Map<string, Doc[]>();
  for (const d of l) { const k = d.date ? `${MONTHS[+d.date.slice(5, 7) - 1]!} ${d.date.slice(0, 4)}` : "No date"; m.set(k, [...(m.get(k) ?? []), d]); }
  return [...m];
}
/** The papers under your headings that are this person's, by heading. */
export function papersFor(r: Reader, personId: string): { h: DocOwner; l: Doc[] }[] {
  return headingsOf(r).map((h) => ({ h, l: papersOf(r, h.id).filter((d) => d.who === personId) })).filter((x) => x.l.length);
}
/** What papers under a heading were called before, the most used first. */
export function usedTitles(r: Reader, headingId: string, n = 4): string[] {
  const m = new Map<string, number>();
  for (const d of papersOf(r, headingId)) if (d.title) m.set(d.title, (m.get(d.title) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([t]) => t);
}
/** A heading moved up or down: every heading's place, as changes to save. */
export function moveHeading(r: Reader, id: string, by: 1 | -1): DocOwner[] {
  const l = headingsOf(r), i = l.findIndex((x) => x.id === id), j = i + by;
  if (i < 0 || j < 0 || j >= l.length) return [];
  [l[i], l[j]] = [l[j]!, l[i]!];
  return l.flatMap((x, n) => (x.order === n ? [] : [{ ...x, order: n }]));
}

/* ---------- owners ---------- */
export interface OwnerInfo { owner: Owner; kind: Kind; name: string; icon: string; sub?: string }
const OWNER_KIND: Record<string, Kind> = { props: "property", hhVehicles: "vehicle", hhAppliances: "appliance", accounts: "account", loans: "account" };
const VEH_ICON: Record<string, string> = { car: "🚗", bike: "🏍️", other: "🚙" };
export function ownerKind(r: Reader, o: Owner): Kind {
  if (o.c === "docOwners") { const g = r.get<DocOwner>("docOwners", o.id)?.group; return g === "people" ? "person" : g === "insurance" ? "insurance" : "other"; }
  return OWNER_KIND[o.c] ?? "other";
}
export function ownerInfo(r: Reader, o: Owner): OwnerInfo | null {
  // a property, account or loan someone shared with the family: only its name card is here
  const x = r.get<Rec & { name?: string; deleted?: boolean; kind?: string; reg?: string; type?: string; lender?: string; group?: string; rel?: string; insurer?: string; sub?: string }>(o.c, o.id) ?? r.get(o.c === "famOwners" ? "" : "famOwners", `${o.c}:${o.id}`);
  if (!x || x.deleted) return null;
  const kind = ownerKind(r, o);
  const icon = kind === "property" ? "🏠" : kind === "vehicle" ? (VEH_ICON[x.kind ?? "car"] ?? "🚗") : kind === "person" ? "🧑" : kind === "appliance" ? "🔌" : kind === "insurance" ? "🛡️" : kind === "account" ? (o.c === "loans" ? "🏦" : "💳") : "📁";
  if (x.oid) return { owner: o, kind, name: String(x.name || "Untitled"), icon, sub: x.sub || undefined };
  const sub = kind === "vehicle" ? x.reg : kind === "person" ? x.rel : kind === "insurance" ? [x.kind, x.insurer].filter(Boolean).join(" · ") : kind === "account" ? (o.c === "loans" ? ["loan", x.lender].filter(Boolean).join(" · ") : x.type) : undefined;
  return { owner: o, kind, name: String(x.name || (kind === "vehicle" ? "Vehicle" : "Untitled")), icon, sub: sub || undefined };
}
export const sameOwner = (a: Owner, b: Owner): boolean => a.c === b.c && a.id === b.id;

/** Every owner, grouped for the Documents page. */
export function groups(r: Reader): [string, OwnerInfo[]][] {
  // the ones shared with the family that only have a name card here (someone else's property, account or loan)
  const cards = (c: string): Rec[] => live<Rec & { c?: string; oid?: string }>(r, "famOwners").filter((x) => x.c === c && !r.get(c, x.oid!)).map((x) => ({ id: x.oid! }));
  const of = (c: string, pred: (x: Rec) => boolean = () => true): OwnerInfo[] => [...live(r, c).filter(pred), ...cards(c)].map((x) => ownerInfo(r, { c, id: x.id })).filter((x): x is OwnerInfo => !!x).sort((a, b) => a.name.localeCompare(b.name));
  const grp = (g: string) => (x: Rec): boolean => (x as DocOwner).group === g;
  const people = of("docOwners", grp("people"));
  const eduPeople = people.filter((p) => docsOf(r, p.owner).some((d) => typeOf("person", d.type).edu));
  return [
    ["Properties", of("props")],
    ["Vehicles", of("hhVehicles")],
    ["People", people],
    ["Education & work", eduPeople],
    ["Appliances", of("hhAppliances")],
    ["Insurance", of("docOwners", grp("insurance"))],
    // only the ones with a document (Documents › + adds the first)
    ["Loans and accounts", [...of("loans"), ...of("accounts", (x) => (x as { type?: string }).type !== "cash" && !(x as { hidden?: boolean }).hidden)].filter((o) => docsOf(r, o.owner).some((d) => !d.na))],
    ["Your headings", headingsOf(r).map((x) => ownerInfo(r, { c: "docOwners", id: x.id })).filter((x): x is OwnerInfo => !!x)],
  ];
}

/** Per-owner choices: docPrefs { id: "<c>:<id>", taxRemind? } (the property tax receipt's April reminder). */
export interface DocPref extends Rec { taxRemind?: boolean; deleted?: boolean }
export const prefId = (o: Owner): string => `${o.c}:${o.id}`;
export const taxRemind = (r: Reader, o: Owner): boolean => !!r.get<DocPref>("docPrefs", prefId(o))?.taxRemind && !r.get<DocPref>("docPrefs", prefId(o))?.deleted;

/** Documents that count toward the free 10: every paper except "not needed" checklist items. */
export const docCount = (r: Reader): number => live<Doc>(r, "docs").filter((d) => !d.na).length;
export const docsOf = (r: Reader, o: Owner): Doc[] => live<Doc>(r, "docs").filter((d) => sameOwner(d.owner, o));

/* ---------- years ---------- */
/** The Indian financial year a day falls in: "2026-27" for 1 Apr 2026 to 31 Mar 2027. */
export const fyOf = (d: Day): string => { const y = +d.slice(0, 4), m = +d.slice(5, 7), s = m >= 4 ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, "0")}`; };
export const fyLabel = (fy: string): string => fy.replace("-", "–");
export const recentFys = (today: Day, n = 4): string[] => { const cur = +fyOf(today).slice(0, 4); return Array.from({ length: n }, (_, i) => `${cur - i}-${String((cur - i + 1) % 100).padStart(2, "0")}`); };

/* ---------- checklists ---------- */
export interface CheckRow { type: DocType; docs: Doc[]; na: boolean; years?: { fy: string; have: boolean }[] }
/** The key papers for an owner: which are there, which are marked not needed, and yearly ones by year. */
export function checklist(r: Reader, o: Owner, today: Day): CheckRow[] {
  const kind = ownerKind(r, o), ds = docsOf(r, o);
  return TYPES[kind].filter((t) => t.key).map((t) => {
    const mine = ds.filter((d) => d.type === t.k && !d.na), na = ds.some((d) => d.type === t.k && d.na);
    return { type: t, docs: mine, na, ...(t.yearly ? { years: recentFys(today).map((fy) => ({ fy, have: mine.some((d) => d.year === fy) })) } : {}) };
  });
}
/** How many key papers are there (yearly ones count when this year's is there), out of those that apply. */
export function keyScore(rows: CheckRow[]): { have: number; of: number } {
  const apply = rows.filter((x) => !x.na);
  return { have: apply.filter((x) => (x.years ? x.years[0]!.have : x.docs.length > 0)).length, of: apply.length };
}

/* ---------- needs attention ---------- */
export interface Attention { title: string; sub: string; date: Day; owner: Owner; docId?: string; level: "bad" | "warn" }
const days = (a: Day, b: Day): number => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export function attention(r: Reader, today: Day): Attention[] {
  const out: Attention[] = [];
  for (const d of live<Doc>(r, "docs")) {
    const info = ownerInfo(r, d.owner); if (!info || !d.validTo || d.na) continue;
    const t = typeOf(info.kind, d.type), warnFrom = Math.max(t.expires ?? 30, 30), left = days(today, d.validTo);
    // superseded: a newer one of the same type for the same owner
    if (live<Doc>(r, "docs").some((x) => x.id !== d.id && sameOwner(x.owner, d.owner) && x.type === d.type && (x.title ?? "") === (d.title ?? "") && (x.who ?? "") === (d.who ?? "") && (x.validTo ?? "") > d.validTo!)) continue;
    if (left > warnFrom || left < -90) continue;
    out.push({ title: `${labelOf(info.kind, d)} · ${info.name}`, sub: left < 0 ? `Expired ${-left} days ago` : left === 0 ? "Expires today" : `Expires in ${left} days`, date: d.validTo, owner: d.owner, docId: d.id, level: left <= 15 ? "bad" : "warn" });
  }
  // this year's property tax receipt, from April (only where its April reminder is on)
  const fy = fyOf(today);
  for (const p of live(r, "props")) {
    const o = { c: "props", id: p.id }, ds = docsOf(r, o);
    if (!taxRemind(r, o)) continue;
    if (ds.some((d) => d.type === "tax" && (d.na || d.year === fy))) continue;
    const info = ownerInfo(r, o); if (!info) continue;
    out.push({ title: `Property tax ${fyLabel(fy)} · ${info.name}`, sub: "Receipt not added", date: `${fy.slice(0, 4)}-04-30`, owner: o, level: today > `${fy.slice(0, 4)}-04-30` ? "bad" : "warn" });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------- phone reminders ---------- */
const nine = (d: Day, back = 0): Date => { const x = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), 9); x.setDate(x.getDate() - back); return x; };
/** Before a document expires (and on the day), and on 10 and 25 April when a property's tax receipt for the year is missing. Names only. */
export function docNotes(r: Reader, now: Date, horizon = 45): { title: string; at: Date }[] {
  const end = new Date(now.getTime() + horizon * 864e5), out: { title: string; at: Date }[] = [];
  const add = (title: string, at: Date): void => { if (at > now && at <= end) out.push({ title, at }); };
  for (const d of live<Doc>(r, "docs")) {
    if (!d.validTo || d.na) continue;
    const info = ownerInfo(r, d.owner); if (!info) continue;
    // vehicle renewals have their own reminders in Household
    if (info.kind === "vehicle" && ["insurance", "puc", "rc", "fastag", "permit"].includes(d.type)) continue;
    const t = typeOf(info.kind, d.type), before = t.expires ?? 30;
    add(`${labelOf(info.kind, d)} (${info.name}) expires in ${before} days`, nine(d.validTo, before));
    add(`${labelOf(info.kind, d)} (${info.name}) expires today`, nine(d.validTo));
  }
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const y = +today.slice(0, 4);
  for (const fy of new Set([fyOf(`${y}-04-15`), fyOf(`${y + 1}-04-15`)])) {
    for (const p of live(r, "props")) {
      const o = { c: "props", id: p.id };
      if (!taxRemind(r, o)) continue;
      if (docsOf(r, o).some((d) => d.type === "tax" && (d.na || d.year === fy))) continue;
      const name = ownerInfo(r, o)?.name ?? "Property";
      for (const day of ["10", "25"]) add(`Property tax ${fyLabel(fy)} for ${name}: receipt not added`, nine(`${fy.slice(0, 4)}-04-${day}`));
    }
  }
  return out.sort((a, b) => +a.at - +b.at);
}

/* ---------- search ---------- */
const dateWords = (d: Day): string => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1] ?? ""} ${d.slice(0, 4)}`;
export interface Hit { doc: Doc; info: OwnerInfo; label: string }
export function search(r: Reader, q: string, fileNames: (docId: string) => string[]): Hit[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out: Hit[] = [];
  for (const d of live<Doc>(r, "docs")) {
    if (d.na) continue;
    const info = ownerInfo(r, d.owner); if (!info) continue;
    const label = labelOf(info.kind, d), who = d.who ? r.get<DocOwner>("docOwners", d.who) : undefined;
    const hay = [label, d.title ? typeOf(info.kind, d.type).label : "", who && !who.deleted ? who.name : "", d.date ? dateWords(d.date) : "", info.name, info.sub, d.note, d.year ? fyLabel(d.year) : "", d.num, d.num ? d.num.replace(/\s/g, "") : "", d.num4, ...fileNames(d.id)].filter(Boolean).join(" ").toLowerCase();
    if (words.every((w) => hay.includes(w))) out.push({ doc: d, info, label });
  }
  return out.sort((a, b) => a.info.name.localeCompare(b.info.name) || a.label.localeCompare(b.label));
}

/** The last 4 characters of a number (older documents kept only these). */
export const last4 = (s: string): string => s.replace(/[\s-]/g, "").slice(-4).toUpperCase();
/** A number tidied for keeping: capitals, single spaces (since 27 Nov 2026 the full number is kept, encrypted). */
export const cleanNum = (s: string): string => s.trim().replace(/\s+/g, " ").toUpperCase();
/** A number with all but the last 4 hidden: "•••• •••• 9012". */
export const maskNum = (s: string): string => { const t = s.replace(/\s/g, ""); return t.length <= 4 ? t : "•".repeat(Math.min(8, t.length - 4)).replace(/(.{4})(?=.)/g, "$1 ") + " " + t.slice(-4); };

/** Health records that belong to a person (by `person`), moved along when two people are merged. */
const PERSON_COLLECTIONS = ["hlReadings", "hlLabs", "hlMeds", "hlVisits", "hlCheckups"] as const;
/**
 * Merging one person into another (owner's decision, 10 Dec 2026: the duplicate "me"): every paper, file and health
 * record of `from` moves to `to`, then `from` is removed. Nothing is lost; the kept person's own details stay.
 */
export function mergePlan(r: Reader, from: string, to: string): { c: string; id: string; r: Rec | null }[] {
  if (!from || !to || from === to) return [];
  const live = <T extends Rec>(c: string): T[] => r.all<T>(c).filter((x) => !(x as { deleted?: boolean }).deleted);
  const ops: { c: string; id: string; r: Rec | null }[] = [];
  const is = (o: unknown): boolean => !!o && (o as Owner).c === "docOwners" && (o as Owner).id === from;
  for (const d of live<Rec & { owner?: Owner }>("docs")) if (is(d.owner)) ops.push({ c: "docs", id: d.id, r: { ...d, owner: { c: "docOwners", id: to } } });
  for (const d of live<Doc>("docs")) if (d.who === from && !is(d.owner)) ops.push({ c: "docs", id: d.id, r: { ...d, who: to } });
  for (const f of live<Rec & { owner?: Owner }>("files")) if (is(f.owner)) ops.push({ c: "files", id: f.id, r: { ...f, owner: { c: "docOwners", id: to } } });
  for (const c of PERSON_COLLECTIONS) for (const x of live<Rec & { person?: string }>(c)) if (x.person === from) ops.push({ c, id: x.id, r: { ...x, person: to } });
  // a height kept for the one going over, when the kept one has none
  const pf = r.get<Rec & { height?: number }>("hlProfiles", from), pt = r.get<Rec & { height?: number }>("hlProfiles", to);
  if (pf && !(pf as { deleted?: boolean }).deleted && !pt?.height && pf.height) ops.push({ c: "hlProfiles", id: to, r: { ...(pt ?? {}), id: to, height: pf.height } });
  ops.push({ c: "docOwners", id: from, r: null });
  return ops;
}
