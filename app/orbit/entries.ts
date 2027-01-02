/** Money › Entries in the new design (rounds 6 to 8, approved 31 Dec 2026). The list, its totals and its filters are txlist.ts's. */
import { html, raw } from "../core/dom.ts";
import { ymOf, type YM } from "../modules/money/calc/dates.ts";
import type { MoneyData, Paise } from "../modules/money/calc/data.ts";
import { entriesTotal } from "../modules/money/calc/lists.ts";
import { bankFigures, endOn } from "../modules/money/calc/mainbank.ts";
import { mainMonth } from "../modules/money/calc/today.ts";
import { bulkBar, dress, entriesMore, PERIODS, TX_TYPES, txData, txKind, txMoreOn, txWords, viewChips, type Tx, type TxState } from "../modules/money/views/txlist.ts";
import type { Icon } from "./icons.ts";
import { big, ic, monthName, panel, pctOf, pill, quiet, rs, signed, stat, tile, type Tint } from "./parts.ts";

export const PIC: Record<string, [Icon, Tint]> = { wallet: ["tray", "aqua"], spark: ["rupee", "aqua"], bank: ["bank", "blue"], trend: ["line", "blue"], cart: ["cart", "aqua"], food: ["fork", "pink"], car: ["car", "blue"], plane: ["plane", "blue"], heart: ["med", "pink"], bag: ["shirt", "pink"], bolt: ["bolt", "amber"], wifi: ["wifi", "amber"], repeat: ["loop", "blue"], play: ["play", "pink"], book: ["book", "pink"], gift: ["gift", "pink"], lamp: ["flame", "amber"], receipt: ["file", "blue"], shield: ["shield", "aqua"], home: ["house", "amber"], people: ["people", "pink"], cash: ["noent", "aqua"], swap: ["loop", "aqua"], carry: ["cal", "blue"], tag: ["tag", "blue"] };
/** An entry: its picture, words, tags and amount. The whole row opens it (or picks it, while selecting). */
export function entryRow(d: MoneyData, it: Parameters<typeof txWords>[1], st: Pick<TxState, "selOn" | "sel">): string {
  const w = txWords(d, it), [i, t] = PIC[txKind(d, w.ref ? { type: w.kind } : it as Tx)] ?? PIC.tag!, on = !!st.sel?.has(it.id), good = w.cls === "in";
  const sign = w.sign === "+" ? "+ " : w.sign === "−" || w.cls === "out" ? "− " : "", more = [...w.marks, ...w.tags, ...(w.family ? [w.family] : [])];
  return html`<button type="button" class="o-row${st.selOn && on ? " picked" : ""}" data-tx="${it.id}"${raw(st.selOn ? html` aria-pressed="${String(on)}"` : "")}>${raw(st.selOn ? `<span class="o-pick2">${on ? ic("tick", 16) : ""}</span>` : "")}${raw(tile(i, t))}<span class="o-grow"><span class="o-name">${w.title}</span><span class="o-mut o-mix"><span>${w.sub}</span>${raw(more.map(pill).join(""))}</span></span><span class="o-side"><span class="o-amt${good ? " good" : ""}">${sign}${w.amt}</span></span></button>`;
}
export const dayName = (day: string): string => { const x = new Date(day + "T00:00"), y = x.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" as const }; return x.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", ...y }); };
const chipBtn = (label: string, attrs: string, on: boolean): string => html`<button type="button" class="o-pick1" ${raw(attrs)} aria-pressed="${String(on)}">${label}</button>`;

export function newEntries(d: MoneyData, st: TxState): string {
  const f = st.f, x = txData(d, st), now = ymOf(d.today), month = f.period === "month", asIs = !x.actChips.length || x.actChips.length === 1 && x.actChips[0]![0] === "q" && !f.q;
  // the list first (owner's pick B, 2 Jan 2027): one row for the month, search and filters, the kinds in a row that slides; on a phone the totals come after the list
  const nav = month ? html`<div class="o-month"><button type="button" class="o-round back" data-m="-1" aria-label="Previous month">${raw(ic("chev"))}</button><label>${monthName(st.month)}<input type="month" id="mpick" value="${st.month}" aria-label="Pick a month"></label><button type="button" class="o-round" data-m="1" aria-label="Next month">${raw(ic("chev"))}</button></div>` : html`<div class="o-month"><b>${f.from || f.to ? "Chosen days" : PERIODS.find(([k]) => k === f.period)?.[1] ?? ""}</b></div>`, finding = !!st.txFind || !!f.q;
  // the whole month: what the Overview's ring and Insights say. With a filter on: only what's listed
  const io = (i: Paise, o: Paise): string => (i ? stat("In", signed(i), { good: true }) : "") + stat("Out", o ? `− ${rs(o)}` : rs(0));
  let top: string;
  if (month && asIs) {
    const x1 = mainMonth(d, st.month), b = bankFigures(d, st.month), name = monthName(st.month, false), out = x1?.out ?? b.expense + b.investment + b.setAside, inn = x1?.in ?? b.income, left = x1 ? x1.left : b.left, over = (left ?? 0) < -50, m = { in: inn, out, used: inn > 0 ? Math.max(0, Math.min(1, out / inn)) : 0 };
    const at = b.name ? `${endOn(b.name, st.month, over)}${st.month > now ? ", as planned" : ""}` : `In less out in ${name}`, size = left == null ? "Not known" : `${!b.name && over ? "− " : ""}${big(Math.abs(left))}`;
    top = html`<section class="o-panel o-total o-ord" style="--n:97"><p class="o-lbl">${at}</p><p class="o-fig">${raw(size)}</p>${raw(m.in > 0 ? html`<span class="o-track" aria-hidden="true"><i style="width:${String(Math.round(m.used * 100))}%;background:linear-gradient(90deg,#FFD25E,#FF8FB8)"></i></span><p class="o-mut">Out is ${pctOf(m.out, m.in)} of what it had and got${st.month === now ? ", with what's still planned" : ""}${x1 && x1.moved > 50 ? `. ${rs(x1.moved)} was moved to your other accounts` : ""}</p>` : "")}${raw(io(m.in, m.out))}</section>`;
  } else {
    const net = x.li - x.lo;
    top = html`<section class="o-panel o-total o-ord" style="--n:97"><p class="o-lbl">${x.homeF ? `Spent on ${f.tag}` : "In these entries"}</p><p class="o-fig">${raw(big(x.homeF ? x.lo : net))}</p>${raw(x.homeF ? "" : io(x.li, x.lo))}</section>`;
  }
  const more = txMoreOn(), moreBtn = html`<button type="button" class="o-link" id="txMoreSum" aria-expanded="${String(more)}">${more ? "Hide the details" : "By category, and more"}</button>`;
  const nOn = x.actChips.length, bar1 = html`<div class="o-top1">${raw(nav)}<button type="button" class="o-round" id="txFind" aria-label="Search entries" aria-expanded="${String(finding)}">${raw(ic("search"))}</button><button type="button" class="o-round" id="txFilters" aria-label="Filters${nOn ? ` (${nOn} on)` : ""}">${raw(ic("filt"))}${raw(nOn ? `<i>${nOn}</i>` : "")}</button></div>`;
  const find = finding ? html`<div class="o-find"><label class="o-search">${raw(ic("search"))}<input type="search" id="txq" placeholder="Search entries" value="${f.q}" autocomplete="off" aria-label="Search entries"></label></div>` : "";
  const kinds = `<div class="o-chips o-slide nosw" role="group" aria-label="Kind">${TX_TYPES.slice(0, 5).map(([k, l]) => chipBtn(l, html`data-ftype="${k}"`, f.type === k)).join("")}</div>`;
  const on = x.actChips.filter(([k]) => k !== "type"), clear = on.length ? `<div class="o-chips" role="group" aria-label="Filters that are on">${on.map(([k, l]) => html`<button type="button" class="o-pick1" data-fclear="${k}" aria-label="Remove filter ${l}" aria-pressed="true">${l} ✕</button>`).join("")}<button type="button" class="o-pick1" data-fclear="all">Clear all</button></div>` : "";
  const n = x.tx.length + x.etx.length, head = html`<div class="o-head" style="padding-bottom:0"><h2>${String(n)} ${n === 1 ? "entry" : "entries"}</h2><span class="o-links"><button type="button" class="o-link" id="txSel" aria-pressed="${String(!!st.selOn)}">${st.selOn ? "Selecting" : "Select"}</button><details class="o-menu"><summary class="o-link">More</summary><div class="o-panel"><button type="button" class="o-row" id="txClean">Clean up</button><a class="o-row" href="#/settings/data">Download</a></div></details></span></div>`;
  // each account's interest a day, folded into one row for the month
  const ints = [...x.intG.entries()].map(([k, ts]) => { const [aid, ym] = k.split("|") as [string, YM], open = (st.intOpen ?? []).includes(k), a = d.byId<{ id: string; name?: string; rate?: number }>("accounts", aid);
    return `<div class="o-panel">${html`<button type="button" class="o-row" data-intfold="${k}" aria-expanded="${String(open)}">${raw(tile("rupee", "aqua"))}<span class="o-grow"><span class="o-name">Interest, ${a?.name ?? ""}, ${monthName(ym, false)}</span><span class="o-mut">${String(ts.length)} day${ts.length === 1 ? "" : "s"}, one a day${a?.rate ? `, worked out at ${String(a.rate)}%` : ""}</span></span><span class="o-side"><span class="o-amt good">${signed(entriesTotal(ts as Tx[]))}</span></span>${raw(ic("chev"))}</button>`}${open ? ts.map((t) => entryRow(d, t, st)).join("") : ""}</div>`; }).join("");
  const days = [...x.g2.entries()].map(([day, ts]) => { const { i, o } = x.dayTot(ts), v = i - o; return html`<section><h3 class="o-day" aria-level="3"><span>${dayName(day)}</span>${raw(i || o ? html`<span class="${v > 0 ? "good" : ""}">${signed(v)}</span>` : "")}</h3>${raw(panel(...ts.map((t) => entryRow(d, t, st))))}</section>`; }).join("");
  const none = !x.g2.size && !ints ? panel(quiet(d.live("txns").length ? "No entries match these filters." : "No entries yet. Add one with the + button.")) : "";
  const rest = x.more > 0 ? html`<button type="button" class="o-ob" id="txMore">Show ${String(Math.min(x.more, 300))} more</button>` : "";
  return `<div class="o-pg"><div class="o-cols two"><div class="o-col" style="--n:0">${bar1}${find}${kinds}${viewChips(d, f)}${clear}${top}<div class="o-links o-ord" style="--n:98">${moreBtn}</div>${more ? `<div class="o-old o-ord" style="--n:99">${dress(entriesMore(d, st))}</div>` : ""}</div><div class="o-col" style="--n:1">${head}<div class="o-group">${ints}${days}${none}</div>${rest}${st.selOn ? '<div class="o-ord" style="height:72px;--n:100"></div>' : ""}</div></div>${bulkBar(st)}</div>`;
}
