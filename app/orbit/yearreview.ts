/** Money › Insights › By year › Year in review, as drawn (approved 31 Dec 2026). `sunReview` is the same page in Sunrise's own parts. */
import { esc, html, raw } from "../core/dom.ts";
import type { MoneyData, Paise } from "../modules/money/calc/data.ts";
import { ymOf } from "../modules/money/calc/dates.ts";
import { yearReview, type YearReview } from "../modules/money/calc/yearreview.ts";
import { MN } from "../modules/money/calc/dates.ts";
import { catLbl } from "../modules/money/calc/insights.ts";
import { installLines, lineOver } from "./line.ts";
import { backNote, mostly, outName } from "./money.ts";
import { bar, big, ic, monthName, outline, panel, pctOf, plain, quiet, row, rs, section, signed, stat, tile, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";
import { billTile } from "./tiles.ts";

const day = (s: string, year = false): string => `${+s.slice(8)} ${monthName(s.slice(0, 7), year)}`;
const name = (d: MoneyData, x: { note: string; cat: string }): string => x.note || (x.cat ? catLbl(d, x.cat) : "No category");
interface Line { t: string; s: string; v: string; good?: boolean; pic: [Icon, Tint] }
/** The year in up to five lines, each only when there's something to say. */
function five(d: MoneyData, r: YearReview): Line[] {
  const L: Line[] = [], up = (a: Paise, b: Paise): boolean => b >= a;
  if (r.heavy) L.push({ t: `${monthName(r.heavy.ym, false)} was the heaviest month`, s: r.heavy.cat ? `More than usual on ${outName(d, r.heavy.cat)}` : "", v: rs(r.heavy.v), pic: ["cal", "amber"] });
  if (r.light) L.push({ t: `${monthName(r.light.ym, false)} was the lightest`, s: r.light.under > 50 ? `${rs(r.light.under)} less than an average month` : "", v: rs(r.light.v), pic: ["cal", "aqua"] });
  const from = (ym: string): string => `at the end of ${monthName(ym)}`;
  if (r.net) L.push({ t: `Your net worth went ${up(r.net.from, r.net.to) ? "up" : "down"}`, s: `From ${plain(r.net.from)} ${from(r.net.at)} to ${plain(r.net.to)}${r.net.est ? ". Partly an estimate" : ""}`, v: signed(r.net.to - r.net.from), good: up(r.net.from, r.net.to), pic: ["line", "blue"] });
  if (r.loans && Math.abs(r.loans.to - r.loans.from) > 50) L.push({ t: r.loans.to < r.loans.from ? "Loans came down" : "Loans went up", s: `From ${rs(r.loans.from)} to ${rs(r.loans.to)}`, v: rs(r.loans.to - r.loans.from), pic: ["bank", "blue"] });
  if (r.day) L.push({ t: "The most you spent on a day", s: `${day(r.day.d)}: ${name(d, r.day)}`, v: rs(r.day.v), pic: ["bag", "pink"] });
  return L;
}
const rateLine = (r: YearReview): string => { if (r.kept < 0) return "This includes anything a loan paid for."; if (r.rate == null) return ""; const p = r.before?.rate, a = Math.round(r.rate), b = p == null ? null : Math.round(p); return `${a}% of what came in${b == null || b < 0 ? "" : a === b ? `, the same as in ${r.y - 1}` : `, ${a > b ? "up" : "down"} from ${b}% in ${r.y - 1}`}`; };
const FOOT = "Investing counts as keeping. Card spends count in the month their bill is due; a day's total goes by the date you spent.";
/** What a category's note says: how much more or less than last year, for the one that changed the most. */
function changed(r: YearReview): { k: string; s: string } | null {
  if (!r.before) return null; let k = "", most = 0;
  for (const [c, v] of r.cats) { if (c.startsWith("__") || !r.before.cats.has(c)) continue; const x = v - r.before.cats.get(c)!; if (Math.abs(x) > Math.abs(most)) { most = x; k = c; } }
  return k && Math.abs(most) > 50 ? { k, s: `${rs(most)} ${most > 0 ? "more" : "less"} than in ${r.y - 1}` } : null;
}
export function newReview(d: MoneyData, y: number): string {
  const r = yearReview(d, y), now = +d.today.slice(0, 4), L: string[] = [], R: string[] = []; let n = 1;
  const add = (to: string[], title: string, body: string, o: Parameters<typeof section>[2] = {}): void => { to.push(section(title, body, { ...o, n: n++ })); };
  L.push(html`<div class="o-month"><button type="button" class="o-round back" data-yr="-1" aria-label="Earlier year">${raw(ic("chev"))}</button><b class="o-name">${String(y)}</b><button type="button" class="o-round" data-yr="1" aria-label="Later year"${raw(y >= now ? " disabled" : "")}>${raw(ic("chev"))}</button></div>`);
  if (!r.any) return `<div class="o-pg o-one">${L.join("")}${panel(quiet(y > now ? "This year hasn't started." : `Nothing recorded in ${y}.`))}</div>`;
  const soFar = r.whole ? "" : " so far";
  L.push(html`<section class="o-panel o-total o-sec"><p class="o-lbl">${r.kept < 0 ? `Spent above what came in, ${String(y)}` : `You kept, in ${String(y)}`}${soFar}</p><p class="o-fig">${raw(big(Math.abs(r.kept)))}</p>${raw(r.kept > 0 && r.in > 0 ? html`<span class="o-track" aria-hidden="true"><i style="width:${String(Math.round(Math.min(1, r.kept / r.in) * 100))}%;background:linear-gradient(90deg,#5EE6D8,#0C948E)"></i></span>` : "")}<p class="o-mut">${rateLine(r)}</p>${raw(stat("Came in", signed(r.in), { good: true }) + stat("Spent", `− ${rs(r.spent)}`) + stat("Invested", rs(r.invested)))}</section>`);
  const F = five(d, r), W = ["", "one line", "two lines", "three lines", "four lines", "five lines"];
  if (F.length) add(L, `The year in ${W[F.length]!}`, panel(...F.map((x) => row(x.t, { tile: tile(...x.pic), sub: x.s, amount: x.v, good: x.good, top: true }))));
  if (r.months.length > 1) add(R, "Month by month", lineOver({ aria: `Money in and spent in each month of ${y}`, title: r.best ? `You kept the most in ${monthName(r.best, false)}.` : "", ticks: r.months.map((m) => MN[+m.slice(5) - 1]!), full: r.months.map((m) => monthName(m)), lines: [{ name: "In", color: "#087A6E", v: r.ins, says: r.ins.map(signed) }, { name: "Spent", color: "#2F56D0", v: r.outs, says: r.outs.map((v) => `− ${rs(v)}`) }], foot: `Tap a month for its figures.${r.months.includes(ymOf(d.today)) ? ` ${monthName(ymOf(d.today), false)} includes what's still due.` : ""}` }));
  const hi = r.cats[0]?.[1] ?? 0, ch = changed(r), head = mostly(d, r.cats, r.catTotal);
  if (r.cats.length) add(R, "Where it went", `<div class="o-panel o-bars">${head ? html`<p>${head}</p>` : ""}${r.cats.map(([k, v], i) => bar(outName(d, k, r.cashback), plain(v), pctOf(v, r.catTotal), hi > 0 ? v / hi : 0, k.startsWith("__") ? 6 : i % 6, { noteHtml: ch?.k === k ? html`<span>${ch.s}</span>` : backNote(k, r.cashback) })).join("")}</div>`);
  if (r.large.length) add(R, "Largest things you paid for", panel(...r.large.map((x) => row(name(d, x), { tile: billTile(`${x.note} ${x.cat ? catLbl(d, x.cat) : ""}`), sub: day(x.d), amount: `− ${rs(x.v)}`, act: html`data-tx="${x.id}"`, top: true }))) + '<p class="o-mut" style="padding:10px 6px 0">What you pay month after month, such as rent and EMIs, isn\'t listed here.</p>', { countHtml: html`<button type="button" class="o-link" data-yall="${String(y)}">See all ›</button>` });
  if (r.before) { const b = r.before; add(L, `Against ${y - 1}`, panel(row("Came in", { sub: `${rs(b.in)} in ${y - 1}${r.whole ? "" : ", in the same months"}`, amount: signed(r.in - b.in), good: r.in > b.in, top: true }), row("Spent", { sub: `${rs(b.spent)} in ${y - 1}${r.whole ? "" : ", in the same months"}`, amount: signed(r.spent - b.spent), top: true }))); }
  L.push(`<div class="o-ord" style="--n:90">${outline("Save this page as a PDF", html`data-ypdf="${String(y)}" style="width:100%"`)}</div><p class="o-mut o-ord" style="padding:0 6px;--n:98">${FOOT}</p>`);
  installLines();
  return `<div class="o-pg"><div class="o-cols half"><div class="o-col">${L.join("")}</div><div class="o-col">${R.join("")}</div></div></div>`;
}
/** The same page in Sunrise. */
export function sunReview(d: MoneyData, y: number): string {
  const r = yearReview(d, y), now = +d.today.slice(0, 4), h = (t: string): string => `<div class="sh"><h3 aria-level="2">${t}</h3></div>`, line = (t: string, s: string, v: string, attr = ""): string => `<div class="row${attr ? " tap" : ""}" ${attr}><div class="main"><div class="t">${esc(t)}</div>${s ? `<div class="s">${esc(s)}</div>` : ""}</div><div class="amt">${v}</div></div>`, sr = (t: string, v: string, c = ""): string => `<div class="sr"><span>${t}</span><b class="${c}">${v}</b></div>`;
  const top = `<div class="btns"><button class="btn sm" type="button" data-ytab="summary">‹ By year</button></div><div class="monthbar"><button class="btn sm" type="button" data-yr="-1" aria-label="Previous year">‹</button><div class="m">${y}</div><button class="btn sm" type="button" data-yr="1" aria-label="Next year"${y >= now ? " disabled" : ""}>›</button></div>`;
  if (!r.any) return `${top}<div class="list"><div class="empty">Nothing recorded in ${y}.</div></div>`;
  const ch = changed(r);
  return `${top}<div class="sumcard" style="margin-top:12px">${sr(r.kept < 0 ? "Spent above what came in" : `You kept${r.whole ? "" : " so far"}`, rs(r.kept), r.kept < 0 ? "" : "in")}${sr("Came in", rs(r.in))}${sr("Spent", rs(r.spent))}${sr("Invested", rs(r.invested))}</div><p class="note">${rateLine(r)}</p>
    ${h("The year in short")}<div class="list">${five(d, r).map((x) => line(x.t, x.s, x.v)).join("")}</div>
    ${h("Where it went")}<div class="list">${r.cats.map(([k, v]) => line(outName(d, k, r.cashback), `${pctOf(v, r.catTotal)}${ch?.k === k ? ` · ${ch.s}` : ""}`, plain(v))).join("")}</div>
    ${r.large.length ? `${h("Largest things you paid for")}<div class="list">${r.large.map((x) => line(name(d, x), day(x.d), rs(x.v), `data-tx="${esc(x.id)}" role="button" tabindex="0"`)).join("")}</div>` : ""}
    ${r.before ? `${h(`Against ${y - 1}`)}<div class="list">${line("Came in", `${rs(r.before.in)} in ${y - 1}`, signed(r.in - r.before.in))}${line("Spent", `${rs(r.before.spent)} in ${y - 1}`, signed(r.spent - r.before.spent))}</div>` : ""}
    <div class="btns" style="margin-top:14px"><button class="btn" type="button" data-ypdf="${y}">Save this page as a PDF</button></div><p class="note">${FOOT}</p>`;
}
