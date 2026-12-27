/**
 * Hiding details in a bank statement and in the Money copy before the owner shares them with Claude (approved mockups,
 * 27 Dec 2026). Pure. What's typed becomes "Hidden"; people become "Person 1", the same one in both files; UPI IDs, phone,
 * reference and cheque numbers are taken out. Which name is a person's is a guess: anything not known as a shop counts as
 * one, and the owner looks at both lists before the file is made.
 */
import { STOP } from "./bankread.ts";

export interface Rules { words: string[]; ids: boolean; refs: boolean; people: boolean; hide: string[]; show: string[] }
export const newRules = (): Rules => ({ words: [], ids: true, refs: true, people: true, hide: [], show: [] });
/** Who the labels stand for; kept in the owner's own encrypted records so names can be put back. */
export interface Who { people: string[]; firms: string[] }

const list = (s: string): Set<string> => new Set(s.split(/\s+/));
/** Words banks and people write that name nobody. */
const PLAIN = list("interest salary payroll wages charges charge emi loan loans cash withdrawal withdraw deposit gst igst cgst sgst refund insurance premium tax tds fee fees cheque chq clearing clg self own account acct accounts quarterly sms annual maintenance reversal reversed returned return bill bills electricity recharge fuel rent food breakfast lunch dinner tea coffee snacks milk vegetables veg fruits groceries grocery medicine medicines gift trip travel ticket tickets office home house school tuition maid monthly month weekly week daily bonus reimbursement cashback reward rewards dividend sip mutual fund funds investment opening closing balance atw eaw nwd purchase fixed recurring amount saving savings maturity auto sweep customer induced net tpt wallet load money family friend friends with without part share advance online mobile phone number transaction txn statement direct branch other others misc new old monthly yearly half year day date value rate via using against towards order orders delivery booking online subscription donation parking toll fastag repair service booking january february march april june july august september october november december jan feb mar apr jun jul aug sep oct nov dec mon tue wed thu fri sat sun consolidated credited debited issued issue stop min minimum penalty penal processing foreign currency markup international domestic visa rupay mastercard card cards pin ecom vps cdm crm atmwdl non cwdr dcc emandate standing instruction inward outward realisation quarter ended period upto collection received sent transferred kotak axis canara yes idfc indusind federal union baroda unity airtel fino utkarsh equitas small finance limited hidden person till micr cts no paid neftcr neftdr upiar upiab impsp2p rev ret rtn chrg avg bal");
/** Words that make a name a shop's or company's. */
const TRADE = list("store stores mart supermarket market bazaar bazar traders trader trading enterprise enterprises agency agencies foods hotel hotels restaurant cafe canteen bakery bakers sweets medical medicals pharmacy pharma chemist hospital hospitals clinic dental diagnostics labs services solutions technologies technology tech infotech software systems private pvt ltd llp inc corp corporation company industries motors automobiles auto garage petroleum petrol diesel filling station fuels electronics electricals mobiles hardware textiles silks fashions fashion garments jewellers jewellery provision provisions kirana general center centre club gym fitness salon spa parlour studio academy institute university college trust society association apartments builders developers properties infra constructions power telecom telecommunications communications broadband gas agro dairy farms organics juice biryani tiffin tiffins darshini sagar kitchen dhaba mess caterers ice cream books stationery optical opticals opticians tours travels transport logistics couriers cabs metro railway railways airlines airways payments pay securities broking capital investments amc life municipal corporation council government govt board police court temple swiggy zomato amazon flipkart blinkit zepto bigbasket instamart dunzo uber ola rapido irctc makemytrip goibibo redbus ksrtc bmtc namma jio vodafone bsnl act bescom bwssb netflix spotify hotstar jiohotstar google apple microsoft zerodha groww indmoney vested upstox kite cred phonepe billdesk cams kfintech lic hpcl bpcl iocl shell decathlon dmart reliance tata croma myntra ajio nykaa meesho lenskart pharmeasy apollo medplus starbucks kfc mcdonalds dominos pizza burger subway bookmyshow pvr inox urban cult practo ikea lifestyle westside zudio trends nandini honeywell plus shop house basket");
/** Plain words that, beside a name, make it a shop's: "SRI GROCERY". */
const GOODS = list("grocery groceries vegetables veg fruits milk food coffee tea snacks medicine medicines parking fuel electricity");
const MERCHANT = /paytmqr|paytm-?\d|bharatpe|\bq\d{5,}@|\brzp|razorpay|vyapar|okbizaxis|pinelabs|merchant|payu|\.bqr|ezetap|cashfree|@pty/i;

const L = "\\p{L}", N = "\\p{N}", esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isNum = (s: string): boolean => /^\d+$/.test(s);
/** A typed value as banks may print it: any spacing or dots, broken over two lines, a name's words in any order. */
export function pattern(word: string, anyOrder = true): RegExp | null {
  let runs = word.normalize("NFC").match(/[\p{L}\p{M}]+|\p{N}+/gu) ?? [];
  if (runs.length && runs.every(isNum)) { let d = runs.join(""); if (d.length === 12 && d.startsWith("91")) d = d.slice(2); runs = [d]; }
  if (runs.join("").length < 2) return null;
  const run = (r: string): string => [...r].map(esc).join(isNum(r) ? "[\\s-]?" : "\\s?"), glue = `[^${L}${N}]*`;
  const orders = (a: string[]): string[][] => (a.length < 2 ? [a] : a.flatMap((x, i) => orders([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r])));
  const all = anyOrder && runs.length > 1 && runs.length < 4 && !runs.some(isNum) ? orders(runs) : [runs];
  const side = (r: string): string => (isNum(r) ? N : L);
  return new RegExp(all.map((o) => `(?<![${side(o[0]!)}])${o.map(run).join(glue)}(?![${side(o[o.length - 1]!)}])`).join("|"), "giu");
}
export const count = (word: string, text: string): number => { const re = pattern(word); return re ? [...text.matchAll(re)].length : 0; };

const words = (s: string): string[] => s.split(/\s+/).filter(Boolean), bare = (w: string): string => w.toLowerCase().replace(/[^\p{L}\p{M}]/gu, "");
const dull = (w: string): boolean => { const b = bare(w); return !b || PLAIN.has(b) || STOP.has(b); };
const key = (n: string): string => words(n).map(bare).join("");
const nice = (n: string): string => words(n).map((w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase()).join(" ");

/** The other side of a statement line: its name as printed, and whether it's a shop's, a person's or an employer's. */
export function otherSide(text: string): { name: string; kind: "person" | "shop" | "firm" } | null {
  if (/\b(pos|ach|nach|ecs|atm|atw|nwd|eaw)\b/i.test(text) && !/\bupi\b|imps|neft/i.test(text)) return null;
  const pay = /salary|payroll/i.test(text);
  for (const seg of text.split(/[-/|:*,()]+/)) {
    if (seg.includes("@") || /\bhidden\b/i.test(seg)) continue;
    const w = words(seg).filter((x) => /^[\p{L}\p{M}.'’]+$/u.test(x)), a = w.findIndex((x) => !dull(x)); if (a < 0) continue;
    let b = w.length; while (b > a && dull(w[b - 1]!) && !TRADE.has(bare(w[b - 1]!)) && !GOODS.has(bare(w[b - 1]!))) b--;
    const got = w.slice(a, b), real = got.filter((x) => !dull(x)); if (!real.some((x) => bare(x).length > 2)) continue;
    // an initial written before the name belongs to it
    const from = a > 0 && bare(w[a - 1]!).length < 3 && !/^(to|by|dr|cr|of|in|at)$/i.test(w[a - 1]!) ? [w[a - 1]!, ...got] : got;
    return { name: from.join(" "), kind: pay ? "firm" : MERCHANT.test(text) || got.some((x) => TRADE.has(bare(x)) || GOODS.has(bare(x))) ? "shop" : "person" };
  }
  return null;
}

export class Hider {
  private re: [RegExp, string][]; private seen: Map<string, string>; private parts: [RegExp, string][] | null = null; private full = new Map<string, RegExp>(); private single: RegExp[];
  readonly rules: Rules; readonly who: Who;
  constructor(rules: Rules, who: Who) {
    this.rules = rules; this.who = who;
    this.re = [...rules.words, ...rules.hide].map((w) => pattern(w)).filter((x): x is RegExp => !!x).map((x) => [x, "Hidden"]);
    this.single = rules.words.flatMap((x) => (words(x).length > 1 && words(x).length < 5 && !/\d/.test(x) ? words(x).filter((w) => bare(w).length > 2 && !dull(w)) : [])).map((w) => pattern(w)).filter((x): x is RegExp => !!x);
    this.seen = new Map([...who.people.map((n, i) => [key(n), `Person ${i + 1}`] as const), ...who.firms.map((n, i) => [key(n), `Employer ${i + 1}`] as const)]);
  }
  shown(name: string): boolean { const k = key(name); return this.rules.show.some((s) => key(s) === k); }
  label(name: string, kind: "person" | "firm"): string {
    const k = key(name), old = this.seen.get(k); if (old) return old;
    const at = kind === "firm" ? this.who.firms : this.who.people; at.push(nice(name)); this.parts = null;
    const l = `${kind === "firm" ? "Employer" : "Person"} ${at.length}`; this.seen.set(k, l); return l;
  }
  private typed(t: string): string { for (const [re, to] of this.re) t = t.replace(re, to); return t; }
  private numbers(t: string): string {
    if (this.rules.ids) {
      // the whole piece holding the @ when the line is in pieces: a long UPI ID can be broken over two lines
      if ((t.match(/[-/|]/g) ?? []).length > 1) t = t.replace(/[^-/|]*@[^-/|]*/g, ""); else t = t.replace(/[\w.-]+\s?@\s?[\w.]+/g, "");
      t = t.replace(/(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g, "");
    }
    // anything with four digits or more, except a year, and long codes with a digit in them
    if (this.rules.refs) t = t.replace(/[\p{L}\p{N}*]*\p{N}[\p{L}\p{N}*]*/gu, (m) => (!/^20[2-4]\d$/.test(m) && ((m.match(/\d/g) ?? []).length > 3 || m.length > 7) ? "" : m));
    return t;
  }
  private tidy(t: string): string { return t.replace(/(Hidden)(\W+Hidden)+/g, "$1").replace(/\s*([-/|])(\s*[-/|])*\s*/g, (m, s: string) => (/\s/.test(m) ? ` ${s} ` : s)).replace(/^[\s\-/|:,]+|[\s\-/|:,]+$/g, "").replace(/\s+/g, " "); }
  /** One statement line. */
  line(text: string): string {
    let t = this.typed(text);
    if (this.rules.people) { const o = otherSide(t); if (o && o.kind !== "shop" && !this.shown(o.name)) { const re = pattern(o.name, false); if (re) t = t.replace(re, this.label(o.name, o.kind)); }
      // someone met on another line, named here in the remarks
      for (const n of this.who.people) if (words(n).length > 1 && !this.shown(n)) { const re = this.full.get(n) ?? pattern(n, false)!; this.full.set(n, re); t = t.replace(re, this.label(n, "person")); } }
    return this.tidy(this.numbers(t)) || "Hidden";
  }
  /** Free text from the app: what's typed (a name's single words too: "Kiran" for "Kiran Rao"), numbers, and people already met in a statement (their full name or one word of it). */
  note(text: string): string {
    let t = this.typed(text); for (const re of this.single) t = t.replace(re, "Hidden"); t = this.numbers(t);
    if (this.rules.people) {
      this.parts ??= [...this.who.firms.map((n, i) => [n, `Employer ${i + 1}`] as const), ...this.who.people.map((n, i) => [n, `Person ${i + 1}`] as const)].flatMap(([n, l]) => [n, ...words(n).filter((w) => words(n).length > 1 && bare(w).length > 3 && !dull(w) && !TRADE.has(bare(w)))].map((x) => [x, l] as const)).sort((a, b) => b[0].length - a[0].length).flatMap(([x, l]) => { const re = pattern(x, false); return re ? [[re, l] as [RegExp, string]] : []; });
      for (const [re, l] of this.parts) t = t.replace(re, l);
    }
    return this.tidy(t);
  }
  /** An account's or category's own name: only what's typed and long numbers go. */
  name(text: string): string { const t = this.typed(text), n = this.rules.refs ? t.replace(/\d{4,}/g, "") : t; return n.replace(/\s+/g, " ").trim() || "Hidden"; }
}
/** All of a statement's lines, twice: a name first met near the end is hidden near the start too. */
export const hideAll = (h: Hider, texts: string[]): string[] => { for (const t of texts) h.line(t); return texts.map((t) => h.line(t)); };
/** Words still readable in the finished lines, most used first, so a missed name is easy to spot. */
export function visible(lines: string[]): [string, number][] {
  const m = new Map<string, [string, number]>();
  for (const l of lines) for (const w of new Set(l.replace(/(Person|Employer) \d+/g, " ").split(/[^\p{L}\p{M}'’]+/u))) { if (bare(w).length < 3 || dull(w)) continue; const k = bare(w), o = m.get(k); m.set(k, [o?.[0] ?? w, (o?.[1] ?? 0) + 1]); }
  return [...m.values()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
/** The real names back in text that came from Claude; "" when it still has something only "Hidden" stands for. */
export function restore(text: string, who: Who): string {
  if (/\bHidden\b/.test(text)) return "";
  return text.replace(/\b(Person|Employer) (\d+)\b/g, (m, k: string, n: string) => (k === "Person" ? who.people : who.firms)[+n - 1] ?? m).replace(/\s+/g, " ").trim();
}
