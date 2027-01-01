/**
 * Home as Sunrise draws it (approved 24 Dec 2026). It only draws: what's due, the figures and what a tap does are in index.ts,
 * so every design shows the same amounts and does the same things.
 */
import { sumBy } from "../money/calc/lists.ts";
import { endOn } from "../money/calc/mainbank.ts";
import { html, raw } from "../../core/dom.ts";
import { formatINR } from "../../core/money.ts";
import type { dashMoney, moneySummary } from "../money/views/home.ts";
import type { Rec } from "../../core/store.ts";
import { petals, pic } from "../../sun/parts.ts";
import type { Area, Item } from "./index.ts";

type Day = string;
export interface HomeView {
  t: Day; money: { m: NonNullable<ReturnType<typeof moneySummary>>; dm: NonNullable<ReturnType<typeof dashMoney>>; today: Day } | null;
  today: Item[]; habits: Item[]; next: Item[]; showAll: boolean; why: Set<string>;
  todos: (Rec & { text?: string; due?: string })[];
  short(d: Day): string; inDays(d: Day, t: Day): string; weekday(d: Day): string;
  slots(x: Item): string;
}
const PIC: Record<Area, string> = { Money: "receipt", Health: "pill", Habit: "flame", Home: "hammer", Papers: "papers", Records: "records", Family: "calendar" };
const picOf = (x: Item): string => (x.key.startsWith("v:") ? "car" : PIC[x.area]);
const NAME: Record<Area, string> = { Money: "Money", Health: "Health", Habit: "Habit", Home: "Household", Papers: "Documents", Records: "Records", Family: "Family" };

/** A row: a picture, the words, and at the right (below them, in large text) an amount or a button. */
const row = (picture: string, title: string, sub: string, right = "", o: { late?: boolean; href?: string; under?: string } = {}): string => {
  const main = html`${raw(pic(picture, 46))}<span class="s-t"><b>${title}</b>${raw(sub ? html`<span class="${o.late ? "late" : ""}">${sub}</span>` : "")}</span>`;
  return html`<div class="s-row">${raw(o.href ? html`<a class="s-main" href="${o.href}">${raw(main)}</a>` : html`<div class="s-main">${raw(main)}</div>`)}${raw(right ? html`<div class="s-right">${raw(right)}</div>` : "")}${raw(o.under ?? "")}</div>`;
};
const card = (title: string, body: string, right = "", cls = ""): string => html`<section class="s-card ${cls}"><div class="s-h"><h2>${title}</h2>${raw(right)}</div>${raw(body)}</section>`;

function money(v: HomeView): string {
  if (!v.money) return "";
  const { m, dm, today: td } = v.money;
  const why = (key: string, text: string): string => (v.why.has(key) ? html`<p class="s-why">${raw(text)}</p>` : "");
  const amt = (key: string, a: number, label: string): string => html`<button type="button" class="s-amt" data-why="${key}" aria-expanded="${String(v.why.has(key))}" aria-label="${label}: why">${formatINR(a)}</button>`;
  const tue = v.short(m.tue), due = (d: Day): string => (d < td ? `was due ${v.short(d)}` : d === td ? "due today" : `due ${v.weekday(d)} ${v.short(d)}`);
  const low = m.end < -5000;
  const hero = html`<section class="s-card s-bal"><a class="s-open" href="#/money/home"><span>${m.name} today</span><span class="s-go">Money</span></a>
    <b class="s-big">${formatINR(m.cb)}</b>
    <button type="button" class="s-end${low ? " low" : ""}" data-why="end" aria-expanded="${String(v.why.has("end"))}">${raw(low ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l9 16H3zM12 10v4M12 17h.01"/></svg>` : "")}<span>${endOn(m.name, td.slice(0, 7), low)}: ${formatINR(Math.abs(m.end))}</span></button>
    ${raw(why("end", dm.endWhy))}<p class="s-spent">${formatINR(m.spent)} spent this month</p></section>`;
  const PAY = 4, rest = dm.pay.slice(PAY);
  const pays = dm.pay.slice(0, PAY).map((o) => row("receipt", o.name, `${formatINR(o.amount)}, ${due(o.date)}`, html`<button type="button" class="btn sm pri" data-ptpay="${o.key}" aria-label="Pay ${o.name}">Pay</button>`, { late: o.date < td })).join("")
    + (rest.length ? html`<a class="s-more" href="#/money/home">${String(rest.length)} more, ${formatINR(sumBy(rest, (o) => o.amount))}</a>` : "");
  const moves = dm.moves.map((x, i) => row("bank", `${x.from} to ${x.to}`, `Move by ${v.weekday(x.by)} ${v.short(x.by)}`, html`${raw(amt(`mv${String(i)}`, x.amt, `${x.from} to ${x.to}`))}<button type="button" class="btn sm pri" ${raw(x.act)}>Move</button>`, { under: why(`mv${String(i)}`, x.why) })).join("");
  // what to move comes first: the bills are paid from it (approved mockup)
  const pay = dm.pay.length || dm.moves.length ? card(dm.isTue ? "Pay today" : "Pay by Tuesday", moves + pays, html`<a class="s-link" href="#/money/home">${dm.isTue ? "Money" : tue}</a>`, "dbmc") : "";
  const pk = dm.park;
  const park = pk ? html`<section class="s-card dbmc">${raw(row("coins", `Park in ${pk.to}`, [pk.till ? `Back by Tue ${v.short(pk.till)}` : "", pk.earns > 5000 ? `earns about ${formatINR(pk.earns)}` : ""].filter(Boolean).join(", "), html`${raw(amt("park", pk.amt, `Park in ${pk.to}`))}<button type="button" class="btn sm pri" data-samove="1">Park</button>`, { under: why("park", pk.why) }))}</section>` : "";
  const conf = dm.confirm.length ? card(`To confirm · ${String(dm.confirm.length)}`, dm.confirm.slice(0, 3).map((c) => row("calendar", c.t, `${formatINR(c.a)} · ${c.s}`, c.act, { late: true })).join("")
    + (dm.confirm.length > 3 ? html`<a class="s-more" href="#/money/home">${String(dm.confirm.length - 3)} more</a>` : ""), "", "dbmc") : "";
  return hero + pay + park + conf;
}

const TICK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>`;
function item(x: Item, v: HomeView): string {
  const right = x.tick ? html`<button type="button" class="s-tick ${x.tick.on ? "on" : ""}" data-tk="${x.tick.kind}" data-id="${x.tick.id}" data-time="${x.tick.time ?? ""}" aria-pressed="${String(x.tick.on)}" aria-label="${x.tick.on ? "Done" : "Mark done"}: ${x.title}">${raw(TICK)}</button>`
    : x.amount != null ? html`<span class="s-n">${formatINR(x.amount)}</span>` : "";
  return row(picOf(x), x.title, x.sub, right, { late: x.late, href: x.href, under: x.slots ? v.slots(x) : "" });
}

const GO = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>`;
function habits(v: HomeView): string {
  if (!v.habits.length) return "";
  const done = v.habits.filter((x) => x.tick?.on || x.done).length;
  // one tap to tick, as before: each habit is a chip; those with an amount open, those with times have theirs below
  const small = (x: Item): string => (x.sub && x.sub !== "Habit" ? html`<small>${x.sub}</small>` : "");
  const chips = v.habits.filter((x) => !x.slots).map((x) => (x.tick
    ? html`<div class="s-chip${x.tick.on ? " on" : ""}"><button type="button" data-tk="${x.tick.kind}" data-id="${x.tick.id}" data-time="${x.tick.time ?? ""}" aria-pressed="${String(x.tick.on)}" aria-label="${x.tick.on ? "Done" : "Mark done"}: ${x.title}">${raw(x.tick.on ? TICK : "")}<span>${x.title}${raw(small(x))}</span></button><a href="${x.href}" aria-label="Open ${x.title}">${raw(GO)}</a></div>`
    : html`<a class="s-chip" href="${x.href}"><span>${x.title}${raw(small(x))}</span></a>`)).join("");
  const names = v.habits.filter((x) => !(x.tick?.on || x.done)).map((x) => x.title), left = names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${String(names.length - 2)} more` : names.join(", ");
  return card(`Habits · ${String(done)} of ${String(v.habits.length)} today`, html`<div class="s-habtop">${raw(petals(done, v.habits.length))}<p><b>${done === v.habits.length ? "All done today" : `${String(v.habits.length - done)} left today`}</b><span>${left}</span></p></div><div class="s-chips">${raw(chips)}</div>${raw(v.habits.filter((x) => x.slots).map((x) => item(x, v)).join(""))}`, html`<a class="s-link" href="#/habits">All</a>`, "s-hab");
}

function todos(v: HomeView): string {
  const rows = v.todos.slice(0, 4).map((i) => html`<div class="s-todo"><button type="button" class="s-box" data-todo="${i.id}" aria-label="Done: ${i.text ?? ""}"></button><span>${i.text ?? ""}${raw(i.due ? html`<small class="${i.due < v.t ? "late" : ""}">${i.due < v.t ? "was due " : ""}${v.short(i.due)}</small>` : "")}</span></div>`).join("");
  return card(`To do${v.todos.length ? ` · ${String(v.todos.length)}` : ""}`, (rows || html`<p class="s-none">Nothing on your to-do list. Add things in Household › Lists.</p>`) + (v.todos.length > 4 ? html`<a class="s-more" href="#/household/lists">${String(v.todos.length - 4)} more</a>` : ""), html`<a class="s-link" href="#/household/lists">Lists</a>`);
}

export function sunHome(v: HomeView): string {
  const left = v.today.filter((x) => !x.tick?.on).length, nx = v.showAll ? v.next : v.next.slice(0, 3), mon = money(v);
  return html`<div class="s-home">
    <div class="s-open-sky" aria-hidden="true"></div>
    <div class="s-cards">${raw(mon)}
    ${raw(v.today.length || !mon ? card(`${mon ? "Also today" : "Today"}${left ? ` · ${String(left)} to do` : ""}`, v.today.length ? v.today.map((x) => item(x, v)).join("") : html`<p class="s-none">Nothing due today.</p>`) : "")}
    ${raw(habits(v))}${raw(todos(v))}
    ${raw(card("Next up", (v.next.length ? nx.map((x) => row(picOf(x), x.title, `${v.weekday(x.date)} ${v.short(x.date)}, ${v.inDays(x.date, v.t)} · ${NAME[x.area]}`, x.amount != null ? html`<span class="s-n">${formatINR(x.amount)}</span>` : "", { href: x.href })).join("") : html`<p class="s-none">Nothing in the next two months.</p>`)
      + (v.next.length > 3 ? html`<button type="button" class="btn s-all" id="tdAll">${v.showAll ? "Show fewer" : `See all ${String(v.next.length)} coming up`}</button>` : "")))}</div>
  </div>`;
}
