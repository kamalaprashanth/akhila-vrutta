/**
 * Records (approved design, 11 Dec 2026): a journal for each name (Me, Dad…) that the owner builds himself. A
 * name has headings he types; each heading is one of six general kinds. Nothing here names what a record is about:
 * every heading, field and item is the owner's own words.
 *   rcNames   a name: { name, order }
 *   rcHeads   a heading: { who, title, kind, order, sum? (on the Summary) }
 *   rcFields  a field under Details or Values over time: { head, label, type, options?, unit?, hist?, lo?, hi?, sum?,
 *             shape? (pair: two numbers like 120/80, with lo2?/hi2?; calc: worked out by formula?), tags? (17 Dec 2026) }
 *   rcVals    a field's value: { field, v, v2? (a pair's second number), tag?, date, src? } (id = the field's id when it keeps no history)
 *   rcItems   a Routine item: { head, label, slots, from, until?, stopped?, left?, leftOn?, alert?, habit?, by?, note? }
 *   rcLog     a Routine item's history: { item, date, what: start | change | stop, note?, ch? (what changed: old → new,
 *             since 12 Dec 2026), sum? (what it started with) }
 *   rcEvents  an Event: { head, title, date, place?, notes?, cost?, txnId?, next?, nextWhat? } (files owned by it)
 *   rcDocs    a Files entry: { head, title, date, place?, note? } (files owned by it)
 *   rcList    a List item: { head, label, note? }
 *   rcDue     a Due item: { head, label, how: date | age | every, date?, age? (months), every? (months), from?, done?[], note? }
 *   rcPlaces  a place or person: { name, phone?, address?, note? }
 */
import type { Rec } from "../../core/store.ts";

export type Day = string;
export type Kind = "details" | "values" | "routine" | "events" | "files" | "list" | "due";
export type FType = "date" | "check" | "choice" | "dropdown" | "amount" | "number" | "text" | "long";

export interface RName extends Rec { name: string; order?: number; deleted?: boolean }
export interface Head extends Rec { who: string; title: string; kind: Kind; order?: number; sum?: 1; deleted?: boolean;
  /** a Details heading pinned as a card at the top of its name's page, with Show for a large view (17 Dec 2026) */
  pin?: 1 }
export interface Field extends Rec { head: string; label: string; type: FType; options?: string[]; unit?: string; hist?: 1; lo?: number; hi?: number; order?: number; sum?: 1; deleted?: boolean;
  /** pair: two numbers (120/80); calc: worked out from other fields by a formula (17 Dec 2026) */
  shape?: "pair" | "calc"; lo2?: number; hi2?: number; formula?: string;
  /** a detail on its own: 1 pinned to the top of the name's page, 0 not; left out, it follows its heading (1 Jan 2027) */
  pin?: 0 | 1;
  /** words a value can carry (before food, after a walk) */
  tags?: string[];
  /** planned checks, by your own names, from a day; each can be reminded some minutes after an item's time (22 Dec 2026) */
  plan?: string[]; planFrom?: Day; after?: Record<string, { item: string; slot: string; mins: number }>;
  /** its planned checks in Habits */
  habit?: string }
export interface Val extends Rec { field: string; v: string | number | boolean; v2?: number; tag?: string; date: Day; src?: string; deleted?: boolean;
  /** noted at a time ("HH:MM"), for one of the field's planned checks (or "Before <part>"), or skipped with a reason (22 Dec 2026) */
  at?: string; slot?: string; skip?: string }
export interface Item extends Rec { head: string; label: string; slots: string[]; from: Day; until?: Day; stopped?: Day; left?: number; leftOn?: Day; alert?: number; habit?: string; by?: string; note?: string; deleted?: boolean;
  /** its icon in Habits (12 Dec 2026) */
  icon?: string;
  /** note an amount each time it's done, in this word ("units", "ml"); each time is a Take (22 Dec 2026) */
  amt?: string;
  /** what's noted together with one of its times: other items' times, and a value asked before (22 Dec 2026) */
  with?: Record<string, Tog> }
/** Noted together with a time of an item (approved mockup, 22 Dec 2026): the Lunch sheet takes the meal, its dose, a value before. */
export interface Tog { parts?: { item: string; slot: string }[]; ask?: string }
/** One time an item was done (or skipped): when, how much (22 Dec 2026). */
export interface Take extends Rec { item: string; slot: string; date: Day; at?: string; amt?: number; skip?: string; note?: string; deleted?: boolean }
export interface Change { k: string; a?: string; b?: string }
export interface Log extends Rec { item: string; date: Day; what: "start" | "change" | "stop"; note?: string; by?: string; deleted?: boolean; ch?: Change[]; sum?: string }
export interface Event extends Rec { head: string; title: string; date: Day; place?: string; notes?: string; cost?: number; txnId?: string; next?: Day; nextWhat?: string; early?: 1; deleted?: boolean;
  /** an episode (17 Dec 2026): readings and what was given, at times, until it ends */
  ep?: 1; end?: Day; log?: EpLog[] }
export interface EpLog { at: string; what: string; v?: number; unit?: string }
export interface Doc extends Rec { head: string; title: string; date: Day; place?: string; note?: string; deleted?: boolean }
export interface ListItem extends Rec { head: string; label: string; note?: string; deleted?: boolean }
/** Something due by a date, at an age, or every so often (step 5, approved mockup 17 Dec 2026). */
export interface Due extends Rec { head: string; label: string; how: "date" | "age" | "every"; date?: Day; age?: number; every?: number; from?: Day; done?: Day[]; note?: string; deleted?: boolean }
export interface Place extends Rec { name: string; phone?: string; address?: string; note?: string; deleted?: boolean }

export const KINDS: { k: Kind; label: string; sub: string; icon: string }[] = [
  { k: "details", label: "Details", sub: "Fields you fill in once", icon: "M4 5h16v14H4zM8 10h8M8 14h5" },
  { k: "values", label: "Values over time", sub: "Numbers with dates, a chart and your own range", icon: "M4 19l5-6 4 3 7-9" },
  { k: "routine", label: "Routine", sub: "Things done at set times; can show in Habits", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2" },
  { k: "events", label: "Events", sub: "Dated entries with notes, files and linked items", icon: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" },
  { k: "files", label: "Files", sub: "Dated attachments, linked to a place", icon: "M8 12l5-5a3 3 0 0 1 4 4l-7 7a5 5 0 0 1-7-7l6-6" },
  { k: "list", label: "List", sub: "Simple named items with a note", icon: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" },
  { k: "due", label: "Due", sub: "Things due on a date, at an age, or every so often", icon: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M9 15l2 2 4-4" },
];
export const kindOf = (k: Kind): (typeof KINDS)[number] => KINDS.find((x) => x.k === k) ?? KINDS[0]!;
export const FTYPES: [FType, string][] = [["date", "Date"], ["check", "Checkbox"], ["choice", "Choice"], ["dropdown", "Dropdown"], ["amount", "Amount ₹"], ["number", "Number"], ["text", "Text"], ["long", "Long text"]];
export const SLOTS = ["Morning", "Afternoon", "Evening", "Night"];

export interface Reader { all<T extends Rec = Rec>(c: string): T[]; get<T extends Rec = Rec>(c: string, id: string): T | undefined }
const live = <T extends Rec>(r: Reader, c: string): T[] => r.all<T>(c).filter((x) => !(x as { deleted?: boolean }).deleted);
const ord = <T extends { order?: number; title?: string; label?: string; name?: string }>(a: T, b: T): number => (a.order ?? 0) - (b.order ?? 0) || String(a.title ?? a.label ?? a.name ?? "").localeCompare(String(b.title ?? b.label ?? b.name ?? ""));

/* ---------- days ---------- */
const pad = (n: number): string => String(n).padStart(2, "0");
export const dayOf = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (d: Day): Date => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const daysBetween = (a: Day, b: Day): number => Math.round((+parseDay(b) - +parseDay(a)) / 864e5);
const MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayLabel = (d: Day, today: Day): string => (d ? `${+d.slice(8, 10)} ${MN[+d.slice(5, 7) - 1]}${d.slice(0, 4) === today.slice(0, 4) ? "" : ` ${d.slice(0, 4)}`}` : "");
/** Whole years from a date of birth. */
export const yearsSince = (d: Day, today: Day): number => { let y = +today.slice(0, 4) - +d.slice(0, 4); if (today.slice(5) < d.slice(5)) y--; return y; };

/* ---------- reading the store ---------- */
export const names = (r: Reader): RName[] => live<RName>(r, "rcNames").sort(ord);
export const headsOf = (r: Reader, who: string): Head[] => live<Head>(r, "rcHeads").filter((h) => h.who === who).sort(ord);
export const fieldsOf = (r: Reader, head: string): Field[] => live<Field>(r, "rcFields").filter((f) => f.head === head).sort(ord);
/** A field's values, oldest first (a field without history has at most one). */
export const valsOf = (r: Reader, field: string): Val[] => live<Val>(r, "rcVals").filter((v) => v.field === field && !v.skip).sort((a, b) => a.date.localeCompare(b.date) || ((a.updatedAt as number) ?? 0) - ((b.updatedAt as number) ?? 0));
export const latest = (r: Reader, field: string): Val | undefined => { const l = valsOf(r, field); return l[l.length - 1]; };
export const itemsOf = (r: Reader, head: string): Item[] => live<Item>(r, "rcItems").filter((x) => x.head === head).sort((a, b) => Number(!!a.stopped) - Number(!!b.stopped) || b.from.localeCompare(a.from) || a.label.localeCompare(b.label));
export const logOf = (r: Reader, item: string): Log[] => live<Log>(r, "rcLog").filter((l) => l.item === item).sort((a, b) => b.date.localeCompare(a.date));
export const eventsOf = (r: Reader, head: string): Event[] => live<Event>(r, "rcEvents").filter((x) => x.head === head).sort((a, b) => b.date.localeCompare(a.date));
export const docsOf = (r: Reader, head: string): Doc[] => live<Doc>(r, "rcDocs").filter((x) => x.head === head).sort((a, b) => b.date.localeCompare(a.date));
export const dueOf = (r: Reader, head: string): Due[] => live<Due>(r, "rcDue").filter((x) => x.head === head);
/** A name's date of birth: a date field called "Date of birth" (or born, DOB) under one of its Details headings. */
export function dobOf(r: Reader, who: string): Day | null {
  for (const h of live<Head>(r, "rcHeads").filter((x) => x.who === who && x.kind === "details"))
    for (const f of live<Field>(r, "rcFields").filter((x) => x.head === h.id && x.type === "date" && /birth|born|dob/i.test(x.label))) {
      const v = live<Val>(r, "rcVals").filter((x) => x.field === f.id).sort((a, b) => b.date.localeCompare(a.date))[0]?.v;
      if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    }
  return null;
}
export const addMonths = (d: Day, m: number): Day => {
  const y = +d.slice(0, 4), mo = +d.slice(5, 7) - 1 + m, day = +d.slice(8, 10), ny = y + Math.floor(mo / 12), nm = ((mo % 12) + 12) % 12;
  const last = new Date(ny, nm + 1, 0).getDate();
  return `${String(ny)}-${String(nm + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
};
const lastDone = (x: Due): Day | undefined => [...(x.done ?? [])].sort().pop();
/** When it's next due; null once done (a date or an age), or when an age has no date of birth to count from. */
export function nextDue(x: Due, dob: Day | null): Day | null {
  if (x.how === "date") return x.done?.length ? null : x.date ?? null;
  if (x.how === "age") return x.done?.length || !dob || x.age == null ? null : addMonths(dob, x.age);
  const base = lastDone(x) ?? x.from;
  return base && x.every ? addMonths(base, x.every) : null;
}
/** "5 yrs", "18 mths", "1 yr 6 mths". */
export const monthsText = (m: number): string => { const y = Math.floor(m / 12), mo = m % 12; return [y ? `${String(y)} ${y === 1 ? "yr" : "yrs"}` : "", mo ? `${String(mo)} ${mo === 1 ? "mth" : "mths"}` : ""].filter(Boolean).join(" ") || "0 mths"; };
const everyText = (m: number): string => (m === 12 ? "every year" : m % 12 === 0 ? `every ${String(m / 12)} years` : m === 1 ? "every month" : `every ${String(m)} months`);
/** The right-hand words: "overdue 3 days", "due today", "in 5 days", "at 5 yrs · Mar 2031", "every year · Jun", "done 4 Mar". */
export function dueText(x: Due, nd: Day | null, today: Day): { text: string; late: boolean } {
  if (!nd) {
    const ld = lastDone(x);
    if (ld) return { text: `done ${dayLabel(ld, today)}`, late: false };
    return { text: x.how === "age" ? "needs a date of birth" : "no date", late: false };
  }
  const days = Math.round((+parseDay(nd) - +parseDay(today)) / 864e5);
  if (days < 0) return { text: `overdue ${String(-days)} ${days === -1 ? "day" : "days"}`, late: true };
  if (days === 0) return { text: "due today", late: false };
  if (days <= 30) return { text: `in ${String(days)} ${days === 1 ? "day" : "days"}`, late: false };
  const mon = `${MN[+nd.slice(5, 7) - 1]!}${nd.slice(0, 4) === today.slice(0, 4) ? "" : ` ${nd.slice(0, 4)}`}`;
  return { text: x.how === "age" ? `at ${monthsText(x.age ?? 0)} · ${mon}` : x.how === "every" ? `${everyText(x.every ?? 12)} · ${mon}` : `due ${dayLabel(nd, today)}`, late: false };
}
/* ---------- episodes (step 5, approved mockup 17 Dec 2026) ---------- */
/** "8am", "2:30pm". */
export const clock = (at: string): string => { const h = +at.slice(11, 13), m = at.slice(14, 16), h12 = h % 12 || 12; return `${String(h12)}${m === "00" ? "" : `:${m}`}${h < 12 ? "am" : "pm"}`; };
const unitOf = (u?: string): string => (u ? (/^[a-z%°]/i.test(u) && !/^[%°]/.test(u) ? ` ${u}` : u) : "");
/** One line per thing logged: numbers that change "101.2 → 99.1 · 6 readings"; the rest "5 ml · 8am, 2pm, 9pm" (times, with the day once it runs over days). */
export function epSummary(e: Event, today: Day): [string, string][] {
  const by = new Map<string, EpLog[]>();
  for (const l of [...(e.log ?? [])].sort((a, b) => a.at.localeCompare(b.at))) { const k = l.what.trim(); if (!by.has(k)) by.set(k, []); by.get(k)!.push(l); }
  const out: [string, string][] = [];
  for (const [what, ls] of by) {
    const nums = ls.filter((l) => typeof l.v === "number"), oneDay = new Set(ls.map((l) => l.at.slice(0, 10))).size === 1;
    const when = (l: EpLog): string => (oneDay ? clock(l.at) : `${clock(l.at)} ${dayLabel(l.at.slice(0, 10), today)}`);
    // numbers that change are readings; the same amount each time is something given (5 ml at 8am, 2pm…)
    if (nums.length === ls.length && (nums.length === 1 || new Set(nums.map((l) => l.v)).size > 1)) {
      const u = unitOf(ls[ls.length - 1]!.unit), f = nums[0]!.v!, z = nums[nums.length - 1]!.v!;
      out.push([what, nums.length === 1 ? `${String(f)}${u} · ${when(ls[0]!)}` : `${String(f)} → ${String(z)}${u} · ${String(nums.length)} readings`]);
    } else {
      const last = ls[ls.length - 1]!, amt = last.v != null ? `${String(last.v)}${unitOf(last.unit)} · ` : "";
      out.push([what, ls.length <= 4 ? `${amt}${ls.map(when).join(", ")}` : `${amt}${String(ls.length)} times, last ${when(last)}`]);
    }
  }
  return out;
}
/** Every log line, oldest first, for the episode's PDF. */
export const epLines = (e: Event, today: Day): [string, string][] =>
  [...(e.log ?? [])].sort((a, b) => a.at.localeCompare(b.at)).map((l) => [`${dayLabel(l.at.slice(0, 10), today)} ${clock(l.at)}`, `${l.what}${l.v != null ? ` ${String(l.v)}${unitOf(l.unit)}` : ""}`]);
/* ---------- reading values from a file (step 5, approved mockup 17 Dec 2026; the owner, with Claude on) ---------- */
/** What Claude is asked: only the field names and units, and the file's text. */
export function readPrompt(fields: Field[], text: string): string {
  const names = fields.map((f) => `- ${f.label}${f.unit ? ` (${f.unit})` : ""}`).join("\n");
  return `From the text below, find a value for each of these names. Match the names in the text to them even when worded differently, and convert to the unit given if needed. Reply with JSON only: {"<name exactly as listed>": <number or null>}. Use null when a name isn't in the text; never guess.\n\nNames:\n${names}\n\nText:\n${text.slice(0, 120000)}`;
}
/** Claude's reply → field id → number; names matched without case or spacing; anything else ignored. */
export function parseRead(reply: string, fields: Field[]): Map<string, number> {
  const out = new Map<string, number>(), m = reply.match(/\{[\s\S]*\}/);
  if (!m) return out;
  let o: unknown; try { o = JSON.parse(m[0]); } catch { return out; }
  if (!o || typeof o !== "object") return out;
  const key = (x: string): string => x.toLowerCase().replace(/\(.*?\)|\s+/g, "");
  const byName = new Map(fields.map((f) => [key(f.label), f.id]));
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    const id = byName.get(key(k)), n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    if (id && Number.isFinite(n)) out.set(id, n);
  }
  return out;
}
export const listOf = (r: Reader, head: string): ListItem[] => live<ListItem>(r, "rcList").filter((x) => x.head === head).sort((a, b) => a.label.localeCompare(b.label));
export const places = (r: Reader): Place[] => live<Place>(r, "rcPlaces").sort((a, b) => a.name.localeCompare(b.name));
/** Is a Routine item going on that day. */
export const running = (x: Item, d: Day): boolean => d >= x.from && (!x.stopped || d < x.stopped) && (!x.until || d <= x.until);
/** The items an event started or stopped (its own Routine history lines). */
export const linkedTo = (r: Reader, event: string): { item: Item; what: Log["what"]; date: Day }[] =>
  live<Log>(r, "rcLog").filter((l) => l.by === event).map((l) => ({ item: r.get<Item>("rcItems", l.item)!, what: l.what, date: l.date })).filter((x) => x.item && !x.item.deleted);
/** Where a heading's entries belong (its name). */
export const whoOf = (r: Reader, head: string): string => r.get<Head>("rcHeads", head)?.who ?? "";

/* ---------- values ---------- */
export function show(f: Field, v: Val | undefined): string {
  if (!v || v.v === "" || v.v == null) return "";
  if (f.shape === "pair") return `${String(v.v)}/${v.v2 != null ? String(v.v2) : "—"}${f.unit ? ` ${f.unit}` : ""}`;
  if (f.shape === "calc") return `${String(v.v)}${f.unit ? ` ${f.unit}` : ""}`;
  if (f.type === "check") return v.v ? "Yes" : "No";
  if (f.type === "amount") return `₹${Number(v.v).toLocaleString("en-IN")}`;
  if (f.type === "date") return dayLabel(String(v.v), "0000");
  return `${String(v.v)}${f.unit ? ` ${f.unit}` : ""}`;
}
/** Outside the range the owner typed for it. */
export const outside = (f: Field, v: number): "" | "high" | "low" => (f.hi != null && v > f.hi ? "high" : f.lo != null && v < f.lo ? "low" : "");
/** Outside the range, for either number of a pair. */
export const offOf = (f: Field, v: Val | undefined): "" | "high" | "low" => {
  if (!v || typeof v.v !== "number") return "";
  const a = outside(f, v.v); if (a) return a;
  if (f.shape === "pair" && v.v2 != null) return v.v2 > (f.hi2 ?? Infinity) ? "high" : v.v2 < (f.lo2 ?? -Infinity) ? "low" : "";
  return "";
};
const rng = (lo?: number, hi?: number): string => (lo != null && hi != null ? `${lo}–${hi}` : lo != null ? `from ${lo}` : hi != null ? `up to ${hi}` : "");
export const rangeText = (f: Field): string => f.shape === "pair" && (f.lo2 != null || f.hi2 != null || f.lo != null || f.hi != null) ? `${rng(f.lo, f.hi) || "any"} / ${rng(f.lo2, f.hi2) || "any"}` : rangeOne(f);
const rangeOne = (f: Field): string => rng(f.lo, f.hi);

/** Is this detail at the top of its name's page? Its own choice, or else its heading's. */
export const pinned = (h: Head, f: Field): boolean => (f.pin != null ? !!f.pin : !!h.pin);
/** Does this heading have a card at the top? */
export const hasCard = (r: Reader, h: Head): boolean => { const fs = fieldsOf(r, h.id); return h.kind === "details" && (fs.length ? fs.some((f) => pinned(h, f)) : !!h.pin); };
/** A pinned card's lines: each pinned, filled-in field, label and value (a date of birth with the age). */
export function pinLines(r: Reader, h: Head, today: Day): [string, string][] {
  const out: [string, string][] = [];
  for (const f of fieldsOf(r, h.id)) {
    if (!pinned(h, f)) continue;
    const v = latest(r, f.id), shown = show(f, v); if (!shown) continue;
    out.push([f.label, f.type === "date" && /birth|born|dob/i.test(f.label) ? `${shown} · ${yearsSince(String(v!.v), today)} years` : shown]);
  }
  return out;
}

/* ---------- worked-out values (17 Dec 2026): a formula over the name's other fields ---------- */
/** The names a formula uses: {Weight}, {Height}. */
export const refsOf = (formula: string): string[] => [...formula.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!.trim());
/** Works out a formula with numbers for its names; null if it can't (a name missing, a divide by nothing). Only
 *  numbers, + − × ÷ ^ and brackets: nothing else is ever run. */
export function evalFormula(formula: string, vals: Record<string, number>): number | null {
  const src = formula.replace(/\{([^}]+)\}/g, (_, k: string) => { const v = vals[k.trim().toLowerCase()]; return v == null ? "NaN" : `(${String(v)})`; });
  const t = src.match(/NaN|\d+(?:\.\d+)?|[-+*/^()×÷]/g); if (!t || t.join("") !== src.replace(/\s+/g, "")) return null;
  let i = 0;
  const peek = (): string | undefined => t[i];
  const prim = (): number => { const x = t[i++]; if (x === "(") { const v = sum(); if (t[i++] !== ")") throw 0; return v; } if (x === "-") return -prim(); if (x === "NaN") return NaN; const n = Number(x); if (!Number.isFinite(n)) throw 0; return n; };
  const pow = (): number => { const b = prim(); if (peek() === "^") { i++; return b ** pow(); } return b; };
  const prod = (): number => { let v = pow(); while (peek() && "*/×÷".includes(peek()!)) { const o = t[i++]; const w = pow(); v = o === "*" || o === "×" ? v * w : v / w; } return v; };
  const sum = (): number => { let v = prod(); while (peek() === "+" || peek() === "-") { const o = t[i++]; const w = prod(); v = o === "+" ? v + w : v - w; } return v; };
  try { const v = sum(); return i === t.length && Number.isFinite(v) ? Math.round(v * 100) / 100 : null; } catch { return null; }
}
/** A worked-out field's values: one for each date any of its numbers changed, using each one's latest as of then. */
export function calcVals(r: Reader, f: Field): Val[] {
  if (f.shape !== "calc" || !f.formula) return [];
  const who = whoOf(r, f.head), mine = headsOf(r, who).flatMap((h) => fieldsOf(r, h.id)).filter((x) => x.id !== f.id && x.shape !== "calc");
  const refs = refsOf(f.formula).map((k) => mine.find((x) => x.label.trim().toLowerCase() === k.toLowerCase())).filter((x): x is Field => !!x);
  if (refs.length !== refsOf(f.formula).length) return [];
  // a field that keeps no history (a height under Details) counts at every date; dates come from those that do
  const series = refs.map((x) => ({ k: x.label.trim().toLowerCase(), once: !x.hist, vs: valsOf(r, x.id).filter((v) => typeof v.v === "number") }));
  const dates = [...new Set(series.filter((s) => !s.once).flatMap((s) => s.vs.map((v) => v.date)))].sort();
  if (!dates.length && series.every((s) => s.once && s.vs.length)) dates.push(series.map((s) => s.vs[0]!.date).sort().pop()!);
  const out: Val[] = [];
  for (const d of dates) {
    const at: Record<string, number> = {};
    for (const s of series) { const v = s.once ? s.vs[s.vs.length - 1] : [...s.vs].reverse().find((x) => x.date <= d); if (v) at[s.k] = Number(v.v); }
    const v = evalFormula(f.formula, at);
    if (v != null) out.push({ id: `${f.id}:${d}`, field: f.id, v, date: d } as Val);
  }
  return out;
}
/** What a values field shows: its own values, or for a worked-out one, the worked-out ones. */
export const shownVals = (r: Reader, f: Field): Val[] => (f.shape === "calc" ? calcVals(r, f) : valsOf(r, f.id));

/** What changed, old → new, for the history (12 Dec 2026). */
export function changesOf(a: Item, b: Item, t: string): Change[] {
  const out: Change[] = [], times = (x: Item): string => (x.slots.length === 1 ? `${x.slots[0]!} only` : x.slots.join(", "));
  const d = (x?: string): string => (x ? dayLabel(x, t) : "");
  if (a.label !== b.label) out.push({ k: "Renamed", a: a.label, b: b.label });
  if (a.slots.join("|") !== b.slots.join("|")) out.push({ k: "Times changed", a: times(a), b: times(b) });
  if (a.from !== b.from) out.push({ k: "Start date changed", a: d(a.from), b: d(b.from) });
  if ((a.until ?? "") !== (b.until ?? "")) out.push({ k: b.until ? (a.until ? "End date changed" : "End date set") : "End date removed", a: d(a.until) || "none", b: d(b.until) || "none" });
  if ((a.left ?? null) !== (b.left ?? null)) out.push({ k: "Count left set", a: a.left != null ? String(a.left) : "none", b: b.left != null ? String(b.left) : "none" });
  if ((a.alert ?? null) !== (b.alert ?? null)) out.push({ k: "Reminder changed", a: a.alert != null ? `at ${String(a.alert)} left` : "none", b: b.alert != null ? `at ${String(b.alert)} left` : "none" });
  if ((a.icon ?? "") !== (b.icon ?? "")) out.push({ k: "Icon changed", a: a.icon || "none", b: b.icon || "none" });
  if (!!a.habit !== !!b.habit) out.push({ k: b.habit ? "Shown in Habits" : "Taken out of Habits" });
  if ((a.note ?? "") !== (b.note ?? "")) out.push({ k: "Note changed", a: a.note || "none", b: b.note || "none" });
  return out;
}

/* ---------- Routine: count left, Habits ---------- */
/** Its habit: its times each ticked on their own when there's more than one (12 Dec 2026), and its icon. */
export const habitOf = (x: Item): Rec => ({ id: x.habit!, name: x.label, kind: x.slots.length > 1 ? "amount" : "check", ...(x.slots.length > 1 ? { target: x.slots.length, unit: "times", slots: x.slots } : {}), ...(x.icon ? { icon: x.icon } : {}), start: x.from, ...(x.stopped ? { stopped: x.stopped } : {}) });
/** Habits linked before times were kept one by one (12 Dec 2026): brought in step, once. */
export function habitFixes(r: Reader): { c: string; r: Rec }[] {
  const out: { c: string; r: Rec }[] = [];
  for (const x of live<Item>(r, "rcItems")) {
    if (!x.habit) continue;
    const h = r.get<Rec & { slots?: string[]; icon?: string; deleted?: boolean }>("habits", x.habit);
    if (!h || h.deleted) continue;
    const want = x.slots.length > 1 ? x.slots.join("|") : "", icon = x.icon ?? h.icon;
    if ((h.slots ?? []).join("|") !== want || (h.icon ?? "") !== (icon ?? "")) { const o: Rec & { slots?: string[]; icon?: string } = { ...h, ...(icon ? { icon } : {}) }; if (want) o.slots = x.slots; else delete o.slots; out.push({ c: "habits", r: o }); }
  }
  return out;
}
/** Times a day it's done (its slots). */
export const perDay = (x: Item): number => Math.max(1, x.slots.length);
/** How many are left: the count typed, less what Habits has ticked since. */
export function leftNow(r: Reader, x: Item, today: Day): number | null {
  if (x.left == null) return null;
  let used = 0;
  if (x.habit) for (const l of r.all<Rec & { h: string; d: Day; v: number; deleted?: boolean }>("habitLog")) if (!l.deleted && l.h === x.habit && l.d >= (x.leftOn ?? x.from) && l.d <= today) used += Number(l.v) || 0;
  return Math.max(0, x.left - used);
}
const addD = (d: Day, n: number): Day => { const x = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
/** The last day the count left covers, at its times a day (step 3, approved 17 Dec 2026); null with no count or once stopped. */
export function lastsTill(r: Reader, x: Item, today: Day): Day | null {
  const n = leftNow(r, x, today);
  if (n == null || !running(x, today)) return null;
  return addD(today, Math.ceil(n / perDay(x)) - 1);
}
/** Each day this month (before today, from its first tick) it ran in Habits with times left unticked: "9 Dec night". */
export function skipped(r: Reader, x: Item, today: Day): { d: Day; slots: string[] }[] {
  if (!x.habit) return [];
  const got = new Map<Day, { v: number; s?: string[] }>();
  for (const l of r.all<Rec & { h: string; d: Day; v: number; s?: string[]; deleted?: boolean }>("habitLog")) if (!l.deleted && l.h === x.habit) got.set(l.d, { v: (got.get(l.d)?.v ?? 0) + (Number(l.v) || 0), s: l.s });
  const first = [...got.keys()].sort()[0];
  const out: { d: Day; slots: string[] }[] = [];
  if (!first) return out;
  const n = perDay(x);
  for (let d = today.slice(0, 8) + "01"; d < today; d = addD(d, 1)) {
    if (d < first || !running(x, d)) continue;
    const g = got.get(d), v = g?.v ?? 0;
    if (v >= n) continue;
    // which times: the ones not ticked (a day ticked before times were kept counts its first ones)
    const done = g?.s ? g.s : x.slots.slice(0, v);
    out.push({ d, slots: x.slots.length > 1 ? x.slots.filter((t) => !done.includes(t)) : [] });
  }
  return out;
}
/** The routine line's extra: "18 left · 9 days" (approved mockup, 17 Dec 2026). */
export function stockLine(r: Reader, x: Item, today: Day): string {
  const left = leftNow(r, x, today), till = lastsTill(r, x, today);
  if (left == null) return "";
  return till ? `${String(left)} left · ${String(Math.ceil(left / perDay(x)))} ${Math.ceil(left / perDay(x)) === 1 ? "day" : "days"}` : `${String(left)} left`;
}
/** The day the count left reaches the refill reminder's number, at its times a day. */
export function refillOn(r: Reader, x: Item, today: Day): Day | null {
  const left = leftNow(r, x, today);
  if (left == null || x.alert == null || !running(x, today)) return null;
  return left <= x.alert ? today : addD(today, Math.floor((left - x.alert) / perDay(x)));
}
export const lowNow = (r: Reader, x: Item, today: Day): boolean => { const n = leftNow(r, x, today); return n != null && x.alert != null && n <= x.alert && running(x, today); };

/* ---------- what's coming up, for a name, Home and Calendar ---------- */
export interface Upcoming { key: string; who: string; date: Day; title: string; sub: string; href: string; late?: boolean }
export function upcoming(r: Reader, today: Day, who?: string, days = 60): Upcoming[] {
  const out: Upcoming[] = [], heads = new Map(live<Head>(r, "rcHeads").map((h) => [h.id, h])), nm = new Map(names(r).map((n) => [n.id, n.name]));
  const end = dayOf(new Date(+parseDay(today) + days * 864e5));
  for (const e of live<Event>(r, "rcEvents")) {
    const h = heads.get(e.head); if (!h || (who && h.who !== who) || !e.next || e.next > end) continue;
    if (live<Event>(r, "rcEvents").some((o) => o.head === e.head && o.date >= e.next! && o.id !== e.id)) continue;   // done: a later entry
    out.push({ key: `rn:${e.id}`, who: h.who, date: e.next, late: e.next < today, title: e.nextWhat || `Next: ${e.title}`, sub: `${nm.get(h.who) ?? ""} · ${h.title}`, href: `#/records/${h.who}/e/${e.id}` });
  }
  // Due items (17 Dec 2026): on the day, or overdue
  const dobs = new Map<string, Day | null>();
  for (const x of live<Due>(r, "rcDue")) {
    const h = heads.get(x.head); if (!h || (who && h.who !== who)) continue;
    if (!dobs.has(h.who)) dobs.set(h.who, dobOf(r, h.who));
    const nd = nextDue(x, dobs.get(h.who) ?? null); if (!nd || nd > end) continue;
    out.push({ key: `rd:${x.id}`, who: h.who, date: nd, late: nd < today, title: x.label, sub: `${nm.get(h.who) ?? ""} · ${h.title}`, href: `#/records/${h.who}/h/${h.id}` });
  }
  for (const x of live<Item>(r, "rcItems")) {
    const h = heads.get(x.head); if (!h || (who && h.who !== who)) continue;
    if (lowNow(r, x, today)) out.push({ key: `rl:${x.id}`, who: h.who, date: today, title: `${x.label}: ${stockLine(r, x, today)}`, sub: `${nm.get(h.who) ?? ""} · ${h.title} · get more`, href: `#/records/${h.who}/h/${h.id}` });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* ---------- one timeline for a name ---------- */
export interface Line { date: Day; head: Head; title: string; sub: string; href: string; kind: Kind }
export function timeline(r: Reader, who: string): Line[] {
  const out: Line[] = [];
  for (const h of headsOf(r, who)) {
    const at = (id: string, k: string): string => `#/records/${who}/${k}/${id}`;
    if (h.kind === "events") for (const e of eventsOf(r, h.id)) out.push({ date: e.date, head: h, title: e.ep ? `Episode · ${e.title}${e.end ? ` till ${dayLabel(e.end, "0000")}` : ""}` : e.title, sub: [e.notes?.split("\n")[0], ...(e.ep ? epSummary(e, "0000").map(([k, v]) => `${k} ${v}`) : []), e.next ? `next ${dayLabel(e.next, "0000")}` : ""].filter(Boolean).join(" · "), href: at(e.id, "e"), kind: h.kind });
    if (h.kind === "files") for (const d of docsOf(r, h.id)) out.push({ date: d.date, head: h, title: d.title, sub: d.note ?? "", href: at(d.id, "d"), kind: h.kind });
    if (h.kind === "routine") for (const x of itemsOf(r, h.id)) for (const l of logOf(r, x.id)) out.push({ date: l.date, head: h, title: `${x.label} ${l.what === "start" ? "started" : l.what === "stop" ? "stopped" : "changed"}`, sub: l.note ?? "", href: `#/records/${who}/h/${h.id}`, kind: h.kind });
    if (h.kind === "values" || h.kind === "details") for (const f of fieldsOf(r, h.id)) if (h.kind === "values" || f.hist) for (const v of valsOf(r, f.id)) out.push({ date: v.date, head: h, title: `${f.label}: ${show(f, v)}`, sub: v.tag ?? "", href: `#/records/${who}/f/${f.id}`, kind: h.kind });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** The timeline between two dates, oldest first, as PDF lines (step 5, approved mockup 17 Dec 2026). */
export const periodLines = (r: Reader, who: string, from: Day, to: Day): [string, string][] =>
  timeline(r, who).filter((l) => l.date >= from && l.date <= to).reverse().map((l) => [`${dayLabel(l.date, "0000")} · ${l.head.title}`, `${l.title}${l.sub ? ` (${l.sub})` : ""}`]);

/* ---------- copying a name's headings (without values) ---------- */
export function copyPlan(r: Reader, from: string, to: string, uid: () => string): { c: string; r: Rec }[] {
  const ops: { c: string; r: Rec }[] = [];
  for (const h of headsOf(r, from)) {
    const hid = uid();
    ops.push({ c: "rcHeads", r: { ...strip(h), id: hid, who: to } });
    for (const f of fieldsOf(r, h.id)) ops.push({ c: "rcFields", r: { ...strip(f), id: uid(), head: hid } });
  }
  return ops;
}
const strip = <T extends Rec>(x: T): T => { const { updatedAt: _u, ...rest } = x as T & { updatedAt?: unknown }; return rest as T; };

/** The phone's reminders: next steps on their day at 9 AM (only "Records" on the lock screen, never what it's about). */
export function recordNotes(r: Reader, now: Date, horizon = 7): { title: string; at: Date }[] {
  const t = dayOf(now), end = new Date(now.getTime() + horizon * 864e5), out: { title: string; at: Date }[] = [];
  for (const u of upcoming(r, t, undefined, horizon + 1)) if (u.key.startsWith("rn:") || u.key.startsWith("rd:")) {
    const at = parseDay(u.date); at.setHours(9, 0, 0, 0); if (at > now && at <= end) out.push({ title: "Something is due today in Records", at });
    // remind a day before too (step 4, approved mockup 17 Dec 2026)
    if (u.key.startsWith("rn:") && r.get<Event>("rcEvents", u.key.slice(3))?.early) { const b = new Date(at); b.setDate(b.getDate() - 1); if (b > now && b <= end) out.push({ title: "Something is due tomorrow in Records", at: b }); }
  }
  return out;
}

/* ---------- noting with times: amounts, planned checks, skipped (approved mockups, 22 Dec 2026) ---------- */
export const SKIPS = ["Forgot", "Not at home", "Unwell", "Ran out", "Other"];
/** "08:05" → minutes past midnight. */
export const mins = (at?: string): number | null => (at && /^\d{2}:\d{2}$/.test(at) ? +at.slice(0, 2) * 60 + +at.slice(3, 5) : null);
/** 485 → "8:05am". */
export const hm = (m: number): string => { const h = Math.floor(m / 60) % 24, mm = m % 60, h12 = h % 12 || 12; return `${String(h12)}${mm ? `:${String(mm).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`; };
export const nowAt = (d = new Date()): string => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
export const takesOf = (r: Reader, item: string): Take[] => live<Take>(r, "rcTakes").filter((x) => x.item === item);
/** A field's skipped checks. */
export const skipsOf = (r: Reader, field: string): Val[] => live<Val>(r, "rcVals").filter((v) => v.field === field && !!v.skip);
/** Its times that day as they were noted: taken, skipped or not yet. */
export const takeOn = (r: Reader, item: string, slot: string, d: Day): Take | undefined => takesOf(r, item).find((x) => x.slot === slot && x.date === d);
export const checkOn = (r: Reader, field: string, slot: string, d: Day): Val | undefined => live<Val>(r, "rcVals").find((v) => v.field === field && v.slot === slot && v.date === d);
/** The amount it was last noted at for that time (or any time): "last 8". */
export function lastAmt(r: Reader, item: string, slot?: string): number | null {
  const ts = takesOf(r, item).filter((x) => x.amt != null && !x.skip).sort((a, b) => b.date.localeCompare(a.date) || (b.at ?? "").localeCompare(a.at ?? ""));
  return (ts.find((x) => x.slot === slot) ?? ts[0])?.amt ?? null;
}
/** Which items and values a name's day is made of: items that note an amount or are noted together, values with planned checks or times. */
export function dayParts(r: Reader, who: string): { items: (Item & { unit?: string })[]; fields: Field[] } {
  const hs = live<Head>(r, "rcHeads").filter((h) => h.who === who), hid = new Set(hs.map((h) => h.id));
  const items = live<Item>(r, "rcItems").filter((x) => hid.has(x.head));
  const linked = new Set(items.flatMap((x) => Object.values(x.with ?? {}).flatMap((t) => (t.parts ?? []).map((p) => p.item))));
  const togOwners = new Set(items.filter((x) => Object.keys(x.with ?? {}).length).map((x) => x.id));
  const its = items.filter((x) => x.amt != null || linked.has(x.id) || togOwners.has(x.id) || takesOf(r, x.id).length);
  const fs = live<Field>(r, "rcFields").filter((f) => hid.has(f.head) && (f.plan?.length || live<Val>(r, "rcVals").some((v) => v.field === f.id && v.at)));
  return { items: its, fields: fs };
}
export interface DayRow { at: number | null; kind: "val" | "take"; id: string; label: string; slot: string; text: string; amt?: number; v?: number; off?: "hi" | "lo"; skip?: string; state: "done" | "skip" | "due" | "missed"; field?: string; item?: string; unit?: string }
const offV = (f: Field, v: number): "hi" | "lo" | undefined => (f.hi != null && v > f.hi ? "hi" : f.lo != null && v < f.lo ? "lo" : undefined);
const itemRunning = (x: Item, d: Day): boolean => d >= x.from && (!x.stopped || d < x.stopped) && (!x.until || d <= x.until);
/** Everything noted for a name on a day, by time; planned times not noted are "due" today and "missed" before. */
export function dayRows(r: Reader, who: string, d: Day, today: Day): DayRow[] {
  const { items, fields } = dayParts(r, who), out: DayRow[] = [];
  for (const f of fields) {
    const vs = live<Val>(r, "rcVals").filter((v) => v.field === f.id && v.date === d);
    for (const v of vs) {
      const n = typeof v.v === "number" ? v.v : Number(v.v);
      out.push({ at: mins(v.at), kind: "val", id: v.id, label: f.label, slot: v.slot ?? "Extra", text: v.skip ? "skipped" : `${String(v.v)}${f.unit ? ` ${f.unit}` : ""}`, ...(v.skip ? { skip: v.skip } : { v: n, ...(Number.isFinite(n) && offV(f, n) ? { off: offV(f, n) } : {}) }), state: v.skip ? "skip" : "done", field: f.id, ...(f.unit ? { unit: f.unit } : {}) });
    }
    if (f.plan && d >= planStart(r, f) && d <= today) for (const sl of f.plan) if (!vs.some((v) => v.slot === sl))
      out.push({ at: null, kind: "val", id: `${f.id}:${sl}`, label: f.label, slot: sl, text: d === today ? "due" : "not noted", state: d === today ? "due" : "missed", field: f.id });
  }
  for (const x of items) {
    const ts = takesOf(r, x.id).filter((t) => t.date === d);
    for (const t of ts) out.push({ at: mins(t.at), kind: "take", id: t.id, label: x.label, slot: t.slot, text: t.skip ? "skipped" : t.amt != null ? `${String(t.amt)} ${x.amt ?? ""}`.trim() : "done", ...(t.skip ? { skip: t.skip } : t.amt != null ? { amt: t.amt } : {}), state: t.skip ? "skip" : "done", item: x.id, ...(x.amt ? { unit: x.amt } : {}) });
    if (itemRunning(x, d) && d <= today) for (const sl of x.slots) if (!ts.some((t) => t.slot === sl))
      out.push({ at: null, kind: "take", id: `${x.id}:${sl}`, label: x.label, slot: sl, text: d === today ? "due" : "not noted", state: d === today ? "due" : "missed", item: x.id });
  }
  return out.sort((a, b) => (a.at ?? 9999) - (b.at ?? 9999) || a.label.localeCompare(b.label));
}
const median = (xs: number[]): number | null => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2); };
export interface AvgCheck { field: string; label: string; slot: string; unit?: string; n: number; avg: number | null; lo: number | null; hi: number | null; at: number | null; skipped: number; missed: number; off: number; skips: { d: Day; why: string }[]; missedDays: Day[] }
export interface AvgTake { item: string; label: string; slot: string; unit?: string; n: number; at: number | null; amt: number | null; skipped: number; missed: number }
/** The average day over a stretch (Week, Month): each planned check's average, lowest and highest and typical time; each item time's typical time and amount; what was skipped or not noted. */
export function avgDay(r: Reader, who: string, from: Day, to: Day, today: Day): { checks: AvgCheck[]; takes: AvgTake[]; noted: number; planned: number; inRange: number | null } {
  const { items, fields } = dayParts(r, who), end = to < today ? to : today, days: Day[] = [];
  for (let d = from; d <= end; d = addD(d, 1)) days.push(d);
  const checks: AvgCheck[] = [], takes: AvgTake[] = [];
  let noted = 0, planned = 0, inR = 0, numN = 0;
  for (const f of fields) {
    const vs = live<Val>(r, "rcVals").filter((v) => v.field === f.id && v.date >= from && v.date <= to);
    const slots = [...new Set([...(f.plan ?? []), ...vs.map((v) => v.slot ?? "Extra")])];
    for (const sl of slots) {
      const mine = vs.filter((v) => (v.slot ?? "Extra") === sl), got = mine.filter((v) => !v.skip), nums = got.map((v) => Number(v.v)).filter(Number.isFinite);
      const ps = planStart(r, f), isPlan = !!f.plan?.includes(sl), inPlan = isPlan ? days.filter((d) => d >= ps) : [];
      const missedDays = inPlan.filter((d) => d < today && !mine.some((v) => v.date === d));
      const off = nums.filter((n) => offV(f, n)).length;
      checks.push({ field: f.id, label: f.label, slot: sl, ...(f.unit ? { unit: f.unit } : {}), n: nums.length, avg: nums.length ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length) : null, lo: nums.length ? Math.min(...nums) : null, hi: nums.length ? Math.max(...nums) : null,
        at: median(got.map((v) => mins(v.at)).filter((m): m is number => m != null)), skipped: mine.filter((v) => v.skip).length, missed: missedDays.length, off, skips: mine.filter((v) => v.skip).map((v) => ({ d: v.date, why: v.skip! })), missedDays });
      if (isPlan) { planned += inPlan.filter((d) => d < today || mine.some((v) => v.date === d)).length; noted += got.filter((v) => inPlan.includes(v.date)).length; }
      numN += nums.length; inR += nums.length - off;
    }
  }
  for (const x of items) {
    const ts = takesOf(r, x.id).filter((t) => t.date >= from && t.date <= to);
    for (const sl of x.slots) {
      const mine = ts.filter((t) => t.slot === sl), got = mine.filter((t) => !t.skip), run = days.filter((d) => itemRunning(x, d));
      takes.push({ item: x.id, label: x.label, slot: sl, ...(x.amt ? { unit: x.amt } : {}), n: got.length, at: median(got.map((t) => mins(t.at)).filter((m): m is number => m != null)), amt: median(got.map((t) => t.amt).filter((a): a is number => a != null)),
        skipped: mine.filter((t) => t.skip).length, missed: run.filter((d) => d < today && !mine.some((t) => t.date === d)).length });
    }
  }
  return { checks, takes, noted, planned, inRange: numN ? Math.round((inR / numN) * 100) : null };
}
/** What an item's time carries besides itself: its past entries, reminders after it, and items noted together with it. */
export function timeUses(r: Reader, item: string, slot: string): { past: number; after: { name: string; mins: number }[]; parts: string[] } {
  return {
    past: takesOf(r, item).filter((k) => k.slot === slot).length,
    after: live<Field>(r, "rcFields").flatMap((f) => Object.entries(f.after ?? {}).filter(([, a]) => a.item === item && a.slot === slot).map(([name, a]) => ({ name, mins: a.mins }))),
    parts: live<Item>(r, "rcItems").filter((y) => Object.values(y.with ?? {}).some((w) => w.parts?.some((p) => p.item === item && p.slot === slot))).map((y) => y.label),
  };
}
/** An item's time got a new name (approved mockup, 23 Dec 2026): its past entries, ticks, reminders and links move to it.
 *  `to` null: the time is gone, so what pointed at it stops. `x` is the item as saved now (changed here when needed). */
export function moveTime(r: Reader, x: Item, was: Item, slot: string, to: string | null): { c: string; r: Rec }[] {
  const out: { c: string; r: Rec }[] = [];
  for (const f of live<Field>(r, "rcFields")) {
    const hit = Object.entries(f.after ?? {}).filter(([, a]) => a.item === x.id && a.slot === slot); if (!hit.length) continue;
    const after = { ...f.after }; for (const [k, a] of hit) if (to) after[k] = { ...a, slot: to }; else delete after[k];
    const o = { ...f, after }; if (!Object.keys(after).length) delete (o as Field).after;
    out.push({ c: "rcFields", r: o });
  }
  const fix = (w: NonNullable<Item["with"]>): NonNullable<Item["with"]> => Object.fromEntries(Object.entries(w).map(([z, v]) => {
    if (!v.parts?.some((p) => p.item === x.id && p.slot === slot)) return [z, v];
    const parts = v.parts.flatMap((p) => (p.item === x.id && p.slot === slot ? (to ? [{ ...p, slot: to }] : []) : [p])), o = { ...v, parts }; if (!parts.length) delete (o as { parts?: unknown }).parts;
    return [z, o]; }).filter(([, v]) => Object.keys(v as object).length));
  for (const y of live<Item>(r, "rcItems")) if (y.id !== x.id && Object.values(y.with ?? {}).some((w) => w.parts?.some((p) => p.item === x.id && p.slot === slot))) { const w = fix(y.with!), o = { ...y, with: w }; if (!Object.keys(w).length) delete (o as Item).with; out.push({ c: "rcItems", r: o }); }
  if (!to) return out;
  const own = was.with?.[slot];
  if (own && !x.with?.[to]) x.with = { ...x.with, [to]: own };
  if (own?.ask) for (const v of live<Val>(r, "rcVals")) if (v.field === own.ask && v.slot === `Before ${slot}`) out.push({ c: "rcVals", r: { ...v, slot: `Before ${to}` } });
  for (const k of takesOf(r, x.id)) if (k.slot === slot) out.push({ c: "rcTakes", r: { ...k, slot: to } });
  if (x.habit) for (const l of r.all<Rec & { h: string; s?: string[]; deleted?: boolean }>("habitLog")) if (!l.deleted && l.h === x.habit && l.s?.includes(slot)) out.push({ c: "habitLog", r: { ...l, s: l.s.map((z) => (z === slot ? to : z)) } });
  return out;
}
/** "Remind N after": a planned check that's due some minutes after an item's time was noted today, not yet noted. */
export function afterNotes(r: Reader, now: Date): { title: string; body: string; at: Date; who: string }[] {
  // yesterday's too (23 Dec 2026): a late one can fall after midnight
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1), out: { title: string; body: string; at: Date; who: string }[] = [];
  for (const d of [dayOf(y), dayOf(now)]) for (const f of live<Field>(r, "rcFields")) for (const [sl, a] of Object.entries(f.after ?? {})) {
    const t = takeOn(r, a.item, a.slot, d), m = mins(t?.at);
    if (!t || t.skip || m == null || checkOn(r, f.id, sl, d)) continue;
    const at = parseDay(d); at.setHours(0, m + a.mins, 0, 0);
    if (at > now) { const h = r.get<Head>("rcHeads", f.head), n = h ? r.get<RName>("rcNames", h.who) : undefined; out.push({ title: `${n?.name ? `${n.name}: ` : ""}${sl}`, body: "Due now in Records", at, who: h?.who ?? "" }); }   // the name and the check's name only: never what or how much
  }
  return out;
}
/** When a field's planned checks count from: the day they were set, or earlier when past days were added for them. */
export function planStart(r: Reader, f: Field): Day {
  let d = f.planFrom ?? "0000";
  for (const v of live<Val>(r, "rcVals")) if (v.field === f.id && v.slot && f.plan?.includes(v.slot) && v.date < d) d = v.date;
  return d;
}
/** A planned-checks field's habit (its checks as times in Habits, 22 Dec 2026). */
export const habitOfField = (f: Field): Rec => ({ id: f.habit!, name: f.label, kind: (f.plan?.length ?? 0) > 1 ? "amount" : "check", ...((f.plan?.length ?? 0) > 1 ? { target: f.plan!.length, unit: "times", slots: f.plan } : {}), start: f.planFrom ?? "2000-01-01" });
