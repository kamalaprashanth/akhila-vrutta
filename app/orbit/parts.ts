/**
 * The new design's parts (Today, Money, Wealth, Life; approved 31 Dec 2026), as drawn. They only draw: every figure comes
 * worked out from calc/. Text given to them is escaped; `raw` markup is only what another part made.
 */
import { html, raw } from "../core/dom.ts";
import { formatINR } from "../core/money.ts";
import { ICONS, type Icon } from "./icons.ts";

export type Tint = "amber" | "aqua" | "blue" | "pink";
export const ic = (n: Icon, size = 22): string => `<svg class="o-ic" viewBox="0 0 24 24" aria-hidden="true"${size === 22 ? "" : ` style="width:${size}px;height:${size}px"`}>${ICONS[n]}</svg>`;
export const tile = (n: Icon, tint: Tint = "blue", small = false): string => `<span class="o-tile t-${tint}${small ? " sm" : ""}">${ic(n)}</span>`;

/* ---------- amounts ---------- */
/** Every amount shows its paise, ".00" too (owner, 31 Dec 2026). With its sign as the design writes it: "+ ₹1,45,000.00", "− ₹500.00". */
export const rs = (p: number): string => formatINR(Math.abs(p), { paise: true });
export const signed = (p: number): string => (p > 0 ? "+ " : p < 0 ? "− " : "") + rs(p);
export const plain = (p: number): string => (p < 0 ? "− " : "") + rs(p);
/** A headline amount: the paise smaller. */
export const big = (p: number): string => { const m = /^(.*)(\.\d\d)$/.exec(plain(p)); return m ? html`${m[1]!}<small>${m[2]!}</small>` : plain(p); };

/* ---------- small marks ---------- */
export const due = (t: string): string => html`<span class="o-tag">${raw(ic("clock", 14))}${t}</span>`;
export const over = (t: string): string => html`<span class="o-tag late">${raw(ic("warn", 14))}${t}</span>`;
export const pill = (t: string): string => html`<span class="o-pill">${t}</span>`;
export const doneMark = (t = "Done"): string => html`<span class="o-done"><i>${raw(ic("tick", 16))}</i>${t}</span>`;

/* ---------- rows and panels ---------- */
export interface RowOpts { /** The amount beside the name, with the words under both: for columns with long amounts. */ top?: boolean;
  tile?: string; sub?: string; /** second line made of parts (tags, words) */ subHtml?: string; amount?: string; good?: boolean; bold?: boolean;
  /** opens something: the whole row is the link, with a chevron */ href?: string;
  /** attributes of a row that's a button (data-…), with a chevron */ act?: string;
  /** at the right, under the amount */ button?: string; /** full width under the row */ under?: string; tag?: string; label?: string;
}
export function row(name: string, o: RowOpts = {}): string {
  if (o.top && o.amount !== undefined) { const { top, amount, ...rest } = o; void top; const out = row(name, rest), at = out.indexOf('<span class="o-name'), end = out.indexOf("</span>", at) + 7; return out.slice(0, at) + `<span class="o-hd">${out.slice(at, end)}${html`<span class="o-amt${o.good ? " good" : ""}">${amount}</span>`}</span>` + out.slice(end); }
  const words = html`<span class="o-grow"><span class="o-name${o.bold ? " b" : ""}">${name}</span>${raw(o.sub ? html`<span class="o-mut">${o.sub}</span>` : "")}${raw(o.subHtml ? `<span class="o-mut o-mix">${o.subHtml}</span>` : "")}</span>`;
  const side = o.amount !== undefined || o.button || o.tag ? html`<span class="o-side">${raw(o.amount !== undefined ? html`<span class="o-amt${o.good ? " good" : ""}">${o.amount}</span>` : "")}${raw(o.tag ?? "")}${raw(o.button ?? "")}</span>` : "";
  const main = (o.tile ?? "") + words + side;
  if (o.href) return html`<a class="o-row" href="${o.href}"${raw(o.label ? html` aria-label="${o.label}"` : "")}>${raw(main + ic("chev"))}</a>`;
  if (o.act) return html`<button type="button" class="o-row" ${raw(o.act)}${raw(o.label ? html` aria-label="${o.label}"` : "")}>${raw(main + ic("chev"))}</button>`;
  return `<div class="o-row">${main}${o.under ? `<div class="o-under">${o.under}</div>` : ""}</div>`;
}
/** Name on the left, amount on the right, no picture. */
export const stat = (name: string, value: string, o: { bold?: boolean; good?: boolean; sub?: string } = {}): string =>
  html`<div class="o-row o-stat${o.bold ? " b" : ""}"><span class="o-name">${name}${raw(o.sub ? html`<span class="o-mut">${o.sub}</span>` : "")}</span><span class="o-amt${o.good ? " good" : ""}">${value}</span></div>`;
export const panel = (...rows: string[]): string => `<div class="o-panel">${rows.join("")}</div>`;
export const quiet = (t: string): string => html`<div class="o-row"><span class="o-mut">${t}</span></div>`;
/** A section: its heading (with a link pill or a count) and what's under it. `n`: its place, for the order it rises in. */
export function section(title: string, body: string, o: { link?: string; href?: string; count?: string; countHtml?: string; id?: string; n?: number } = {}): string {
  const right = o.link ? html`<a class="o-link" href="${o.href ?? "#"}">${o.link}</a>` : o.countHtml ? `<span class="o-mut">${o.countHtml}</span>` : o.count ? html`<span class="o-mut">${o.count}</span>` : "";
  return html`<section class="o-sec"${raw(o.id ? html` id="${o.id}"` : "")} style="--n:${String(o.n ?? 0)}">${raw(title ? html`<div class="o-head"><h2>${title}</h2>${raw(right)}</div>` : "")}${raw(body)}</section>`;
}
export const gold = (t: string, attrs: string, href = ""): string => href ? html`<a class="o-gold" href="${href}" ${raw(attrs)}>${t}</a>` : html`<button type="button" class="o-gold" ${raw(attrs)}>${t}</button>`;
export const outline = (t: string, attrs: string): string => html`<button type="button" class="o-ob" ${raw(attrs)}>${t}</button>`;
/** The button that marks something as done: it says what it will do ("Mark paid"), and isn't green, so it never looks done already (owner, 31 Dec 2026).
 *  The app never sends money, so it never says Pay. */
export const paid = (t: string, attrs: string, says: string): string => html`<button type="button" class="o-paid" ${raw(attrs)} aria-label="${says}">${t}</button>`;
export const tick = (on: boolean, attrs: string, says: string): string => html`<button type="button" class="o-tick${on ? " on" : ""}" ${raw(attrs)} aria-pressed="${String(on)}" aria-label="${says}">${raw(on ? ic("tick") : "")}</button>`;
export const segments = (done: number, of: number, says = `${String(done)} of ${String(of)}`): string => html`<div class="o-seg" role="img" aria-label="${says}">${raw(Array.from({ length: of }, (_, i) => `<i${i < done ? ' class="on"' : ""}></i>`).join(""))}</div>`;

/* ---------- the hero ---------- */
const STARS = [["64px", "left:64px", 0], ["22px", "left:46%", -.8], ["120px", "right:18px", -1.5], ["330px", "left:16px", -.4], ["318px", "right:30px", -2]] as const;
export type Place = "today" | "money" | "wealth" | "life";
/** The one coloured panel of a main page: the ring, a legend and the gold button. */
export const hero = (place: Place, ring: string, legend: string, button: string): string => `<section class="o-hero h-${place}">
  ${STARS.map(([t, x, d]) => `<span class="o-star" aria-hidden="true" style="top:${t};${x};animation-delay:${d}s"></span>`).join("")}<span class="o-orb a" aria-hidden="true"></span><span class="o-orb b" aria-hidden="true"></span><span class="o-orb c" aria-hidden="true"></span>
  ${ring}${legend ? `<p class="o-legend">${legend}</p>` : ""}${button}</section>`;

const C = 2 * Math.PI * 124, C2 = 2 * Math.PI * 129;
/** Where a share of the ring (0 to 1, from the top, clockwise) is, at a radius. */
const at = (f: number, r = 124): [string, string] => { const a = f * 2 * Math.PI; return [(160 + r * Math.sin(a)).toFixed(1), (160 - r * Math.cos(a)).toFixed(1)]; };
const DEFS = `<defs><linearGradient id="oRing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFD25E"/><stop offset=".45" stop-color="#FFF3B8"/><stop offset="1" stop-color="#7FF3E3"/></linearGradient>
  <radialGradient id="oDisc" cx=".35" cy=".25" r=".95"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".7" stop-color="#F1EEFF"/><stop offset="1" stop-color="#D9D2FF"/></radialGradient>
  <radialGradient id="oSun" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#FFF8DC"/><stop offset=".5" stop-color="#FFB84D"/><stop offset="1" stop-color="#D2600E"/></radialGradient>
  <radialGradient id="oMoon" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#FFE3EC"/><stop offset=".55" stop-color="#FF7AA8"/><stop offset="1" stop-color="#A81F58"/></radialGradient>
  <linearGradient id="oOut" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFD25E"/><stop offset="1" stop-color="#FF8FB8"/></linearGradient></defs>`;
const planet = (f: number): string => { const [x, y] = at(f); return `<circle class="o-halo" cx="${x}" cy="${y}" r="18" style="transform-origin:${x}px ${y}px"/><circle cx="${x}" cy="${(+y + 4.7).toFixed(1)}" r="15" fill="#14085A" opacity=".35"/><circle cx="${x}" cy="${y}" r="15" fill="url(#oSun)"/><ellipse cx="${x}" cy="${y}" rx="25" ry="7" fill="none" stroke="#FFFFFF" stroke-width="2.5" transform="rotate(-24 ${x} ${y})"/>`; };
/** The filled arc from the top to `f` of the way round, with its glow, its light edge and the glint. */
const arc = (f: number, ink = "oRing"): string => { const a = Math.max(0.001, Math.min(1, f)); return `<circle class="o-arc" cx="160" cy="160" r="124" stroke="url(#${ink})" stroke-width="38" opacity=".22" stroke-dasharray="${(a * C).toFixed(2)} ${C.toFixed(2)}"/><circle class="o-arc" cx="160" cy="160" r="124" stroke="url(#${ink})" stroke-width="20" stroke-dasharray="${(a * C).toFixed(2)} ${C.toFixed(2)}"/><circle class="o-arc" cx="160" cy="160" r="129" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="3" stroke-dasharray="${(a * C2).toFixed(2)} ${C2.toFixed(2)}"/><circle class="o-glint" cx="160" cy="160" r="124" stroke="#FFFFFF" stroke-width="9" stroke-dasharray="14 ${(C - 14).toFixed(2)}" style="--far:${(-(a * C - 22)).toFixed(0)}"/>`; };
const ring = (says: string, track: string, f: number, over1: string, words: string, ink?: string): string => html`<div class="o-ring"><svg viewBox="0 0 320 320" role="img" aria-label="${says}">${raw(DEFS)}<circle cx="160" cy="170" r="104" fill="#14085A" opacity=".4"/><circle cx="160" cy="160" r="104" fill="url(#oDisc)"/>
  <g fill="none" transform="rotate(-90 160 160)" stroke-linecap="round">${raw(track + arc(f, ink))}</g>${raw(over1 + planet(f))}</svg><div class="o-disc">${raw(words)}</div></div>`;
/** Today's ring: the month as an orbit, the planet at today, a moon on each day a bill is due (its number beside it). */
export function orbit(day: number, days: number, bills: number[], words: string, says: string): string {
  const step = C / days, dots = `<circle cx="160" cy="160" r="124" stroke="#FFFFFF" stroke-opacity=".45" stroke-width="7" stroke-dasharray="1 ${(step - 1).toFixed(3)}" stroke-dashoffset="${(-step / 2).toFixed(2)}"/>`;
  const f = (d: number): number => (d - 0.5) / days, shown = [...new Set(bills)].filter((d) => d !== day);
  // a number only where it has room: days next to each other share the first one's
  const named = shown.filter((d, i) => i === 0 || d - shown[i - 1]! > 1);
  const moons = shown.map((d) => { const [x, y] = at(f(d)); return `<circle cx="${x}" cy="${(+y + 4).toFixed(1)}" r="10" fill="#14085A" opacity=".35"/><circle cx="${x}" cy="${y}" r="10" fill="url(#oMoon)"/>`; }).join("");
  const text = [...named, ...(shown.some((d) => days - d < 2) || days - day < 2 ? [] : [days])].map((d) => { const [x, y] = at(d === days && !shown.includes(d) ? 1 : f(d), 148); return `<text x="${x}" y="${(+y + 5).toFixed(1)}">${d}</text>`; }).join("");
  return ring(says, dots, f(day), `${moons}<g fill="#FFFFFF" font-size="14" font-weight="700" text-anchor="middle">${text}</g>`, words);
}
/** One part of a whole: money out of money in, tax paid of tax in all, owed out of owned. */
/** `out`: money gone, in gold and pink; otherwise what's done, in gold and aqua. */
export const share = (f: number, words: string, says: string, out = false): string => ring(says, `<circle cx="160" cy="160" r="124" stroke="#FFFFFF" stroke-opacity=".28" stroke-width="20"/>`, Math.max(0, Math.min(1, f)), "", words, out ? "oOut" : undefined);
export const discWords = (label: string, amount: string, second = "", value = ""): string => html`<p class="o-lbl">${label}</p><p class="o-fig${amount.replace(/<[^>]*>/g, "").length > 11 ? " long" : ""}">${raw(amount)}</p>${raw(second ? html`<p class="o-lbl two">${second}</p><p class="o-fig2">${value}</p>` : "")}`;
export const key = (kind: "sun" | "moon" | "full" | "rest" | "out", t: string): string => html`<span class="o-key"><i class="${kind}"></i>${t}</span>`;

/* ---------- shares with bars ---------- */
/** The six colours lists of shares go through, the largest first; the last is for what's left over. */
export const BARS = [["#8FB0FF", "#2F56D0"], ["#FF9CC0", "#C22E6E"], ["#5EE6D8", "#0C948E"], ["#FFD25E", "#C97A0A"], ["#BBA2FF", "#6A49E0"], ["#FFB07A", "#C2500A"], ["#C9CCE4", "#7A80A8"]] as const;
/** A name with its colour, its share, its amount and a bar as long as its part of the largest. */
export function bar(name: string, amount: string, pct: string, wide: number, i: number, o: { href?: string; act?: string; noteHtml?: string } = {}): string {
  const [a, b] = BARS[Math.min(i, BARS.length - 1)]!, body = html`<span class="o-bar1"><i class="o-ball" style="background:radial-gradient(circle at 35% 30%,#fff,${a} 45%,${b})"></i><span class="o-name">${name}</span>${raw(pct ? html`<span class="o-mut">${pct}</span>` : "")}<span class="o-amt">${amount}</span></span><span class="o-track"><i style="width:${String(Math.max(0, Math.min(100, Math.round(wide * 100))))}%;background:linear-gradient(90deg,${a},${b})"></i></span>${raw(o.noteHtml ? `<span class="o-mut o-mix">${o.noteHtml}</span>` : "")}`;
  return o.href ? html`<a class="o-bar" href="${o.href}">${raw(body)}</a>` : o.act ? html`<button type="button" class="o-bar" ${raw(o.act)}>${raw(body)}</button>` : `<div class="o-bar">${body}</div>`;
}
export const pctOf = (v: number, all: number): string => (all > 0 ? `${(v / all * 100).toFixed(1)}%` : "");
/** "December 2026", or "December" alone. */
export const monthName = (ym: string, year = true): string => new Date(ym + "-01T00:00").toLocaleDateString("en-IN", { month: "long", ...(year ? { year: "numeric" } : {}) });
/** All the investments as a ring, a piece for each kind (the largest first), its colour the one of its row. */
export function donut(parts: { v: number; i: number }[], words: string, says: string): string {
  const all = parts.reduce((a, x) => a + x.v, 0), gap = parts.length > 1 ? 5 : 0; let at = 0;
  const arcs = parts.map((x) => { const len = x.v / all * C, [a] = BARS[Math.min(x.i, BARS.length - 1)]!, s = `<circle cx="160" cy="160" r="124" stroke="${a}" stroke-width="22" stroke-dasharray="${Math.max(1, len - gap).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-at).toFixed(2)}"/>`; at += len; return s; }).join("");
  return html`<div class="o-ring"><svg viewBox="0 0 320 320" role="img" aria-label="${says}">${raw(DEFS)}<circle cx="160" cy="170" r="104" fill="#14085A" opacity=".4"/><circle cx="160" cy="160" r="104" fill="url(#oDisc)"/><g fill="none" transform="rotate(-90 160 160)">${raw(arcs)}</g></svg><div class="o-disc">${raw(words)}</div></div>`;
}

/** The second row of tabs, on a page that has pages of its own (Bills and plan, Insights): in the same place on each of them (owner, 1 Jan 2027). */
export const row2 = (label: string, attr: string, on: string, tabs: [string, string][]): string => html`<div class="o-chips o-row2 nosw" role="group" aria-label="${label}">${raw(tabs.map(([k, l]) => html`<button type="button" class="o-pick1" data-${raw(attr)}="${k}" aria-pressed="${String(k === on)}">${l}</button>`).join(""))}</div>`;
