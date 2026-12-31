/** Today in the new design (drawn in round 1, approved 31 Dec 2026). It only draws: the lists, the figures and what a tap does are today/index.ts's. */
import { html, raw } from "../core/dom.ts";
import type { HomeView } from "../modules/today/sun.ts";
import type { Area, Item } from "../modules/today/index.ts";
import { big, discWords, due, gold, hero, key, orbit, over, paid, panel, quiet, row, rs, section, segments, tick, tile, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";

const LOOK: Record<Area, [Icon, Tint]> = { Money: ["card", "blue"], Health: ["med", "pink"], Habit: ["check", "pink"], Home: ["wrench", "aqua"], Papers: ["file", "blue"], Records: ["note", "pink"], Family: ["gift", "amber"] };
/** A picture that fits a bill's name. */
export function billTile(name: string): string {
  const M: [RegExp, Icon, Tint][] = [[/rent|house|home loan|maintenance|flat/i, "house", "pink"], [/electric|power|bescom|current/i, "bolt", "amber"], [/card/i, "card", "blue"], [/water/i, "drop", "aqua"], [/phone|mobile|broadband|internet|wifi/i, "wifi", "blue"], [/insur|premium|lic/i, "shield", "aqua"], [/gas|fuel|petrol/i, "fuel", "amber"], [/car|vehicle/i, "car", "amber"], [/loan|emi/i, "bank", "blue"], [/school|fee|tuition/i, "book", "pink"]];
  const m = M.find(([re]) => re.test(name)); return m ? tile(m[1], m[2]) : tile("file", "blue");
}
const picOf = (x: Item): string => (x.key.startsWith("v:") ? tile("car", "amber") : x.area === "Money" ? billTile(x.title) : tile(...LOOK[x.area]));
/** "Due in 2 days" as a tag when it's close, else the day in words. */
function when(d: string, t: string, v: HomeView): string {
  const n = Math.round((Date.parse(d) - Date.parse(t)) / 864e5), day = `${v.weekday(d)} ${v.short(d)}`;
  if (n < 0) return over(`Overdue by ${-n} day${n === -1 ? "" : "s"}`) + html` ${day}`;
  return n === 0 ? due("Due today") : n === 1 ? due("Due tomorrow") + html` ${day}` : n === 2 ? due("Due in 2 days") + html` ${day}` : html`Due ${day}`;
}
/** A picture that fits a habit's name. */
export function habitTile(name: string): string {
  const M: [RegExp, Icon][] = [[/walk|run|jog|steps/i, "walk"], [/read|book|study|learn/i, "book"], [/water|drink/i, "drop"], [/pray|puja|pooja|sandhya|japa|lamp|diya|medit/i, "flame"], [/medic|tablet|vitamin|pill/i, "med"], [/sleep|wake|early/i, "sunn"], [/eat|food|fruit|meal/i, "fork"], [/yoga|exercise|gym|workout|stretch/i, "heart"]];
  return tile(M.find(([re]) => re.test(name))?.[1] ?? "check", "pink");
}
/** Habits shown on this visit: those ticked here stay, struck through, until the page is left. */
let shown: Set<string> | null = null;

export function newToday(v: HomeView, again: boolean): string {
  if (!again || !shown) shown = new Set();
  for (const x of v.habits) if (!(x.tick?.on || x.done)) shown.add(x.key);
  const t = v.t, [y, m, day] = t.split("-").map(Number) as [number, number, number], days = new Date(y, m, 0).getDate();
  const out: string[] = []; let n = 0; const add = (title: string, body: string, o: Parameters<typeof section>[2] = {}): string => section(title, body, { ...o, n: n++ });
  const why = (k: string, text: string): string => (v.why.has(k) ? `<p class="o-mut o-why s-why">${text}</p>` : "");
  let top = "";
  if (v.money) {
    const { m: s, dm } = v.money, k = dm.pay.length, days2 = [...dm.pay.map((o) => o.date), ...v.next.filter((x) => x.area === "Money").map((x) => x.date)].filter((d) => d.slice(0, 7) === t.slice(0, 7)).map((d) => +d.slice(8));
    const low = s.end < -5000, button = k ? gold(`See ${k} bill${k === 1 ? "" : "s"} · ${rs(s.tot)}`, 'id="tdBills"', "#/money/tue") : gold("See this month's plan", 'id="tdBills"', "#/money/plan");
    top = hero("today", orbit(day, days, days2, discWords(`${s.name} today`, big(s.cb), low ? "Short at month end" : "At month end", rs(Math.abs(s.end))), `The month as an orbit: day ${day} of ${days}${days2.length ? `, bills due on ${[...new Set(days2)].sort((a, b) => a - b).join(", ")}` : ""}`),
      key("sun", `Today, ${day}`) + (days2.some((d) => d !== day) ? key("moon", "Bill due, with its date") : ""), button);
    const rows = dm.pay.slice(0, 6).map((o) => row(o.name, { tile: billTile(o.name), subHtml: when(o.date, t, v), amount: rs(o.amount), button: paid("Paid", html`data-ptpay="${o.key}"`, `Mark ${o.name} as paid`) }));
    if (rows.length > 1) rows.push(`<div class="o-row o-stat b o-lap"><span class="o-name">Total</span><span class="o-amt">${rs(s.tot)}</span></div>`);
    if (rows.length) out.push(add(dm.isTue ? "Bills to pay today" : "Bills to pay by Tuesday", `<div class="dbmc">${panel(...rows)}</div>`, { link: "See all", href: "#/money/plan", id: "tdPay" }));
    const move = dm.moves.map((x, i) => row(`${x.from} to ${x.to}`, { tile: tile("loop", "aqua"), sub: `Move by Tuesday ${v.short(s.tue)}`, amount: rs(x.amt), button: html`<span class="o-two">${raw(`<button type="button" class="o-ob" data-why="mv${i}" aria-expanded="${v.why.has(`mv${i}`)}">Why</button>`)}<button type="button" class="o-paid" ${raw(x.act)} aria-label="Move ${x.from} to ${x.to}: record it">Moved</button></span>`, under: why(`mv${i}`, x.why) }));
    if (dm.park) move.push(row(`Park in ${dm.park.to}`, { tile: tile("bank", "blue"), sub: [dm.park.till ? `Back by Tuesday ${v.short(dm.park.till)}` : "", dm.park.earns > 5000 ? `earns about ${rs(dm.park.earns)}` : ""].filter(Boolean).join(", "), amount: rs(dm.park.amt), button: html`<span class="o-two"><button type="button" class="o-ob" data-why="park" aria-expanded="${String(v.why.has("park"))}">Why</button><button type="button" class="o-paid" data-samove="1">Moved</button></span>`, under: why("park", dm.park.why) }));
    if (move.length) out.push(add("Money to move", `<div class="dbmc">${panel(...move)}</div>`));
    const u = dm.toValue, inv = u && u.left.length ? [row("Update investments this month", { tile: tile("bars", "blue"), subHtml: html`<span>${`${u.of - u.left.length} of ${u.of} done. Left: ${u.left.slice(0, 3).join(", ")}${u.left.length > 3 ? ` and ${u.left.length - 3} more` : ""}`}</span>` + (u.of <= 12 ? segments(u.of - u.left.length, u.of) : ""), href: "#/money/invest" })] : [], asks = dm.confirm.length + inv.length;
    if (asks) out.push(add("To confirm", `<div class="dbmc">${panel(...dm.confirm.slice(0, 4).map((c) => row(c.t, { tile: billTile(c.t), sub: c.s, amount: rs(c.a), under: `<div class="o-two o-acts">${c.act}</div>` })), ...inv)}</div>`, dm.confirm.length > 4 ? { link: `See all ${dm.confirm.length}`, href: "#/money/plan" } : { count: String(asks) }));
  }
  const tickOf = (x: Item): string => tick(!!x.tick?.on, html`data-tk="${x.tick!.kind}" data-id="${x.tick!.id}" data-time="${x.tick!.time ?? ""}"`, `${x.tick!.on ? "Done" : "Mark done"}: ${x.title}`);
  if (v.habits.length) {
    const done = v.habits.filter((x) => x.tick?.on || x.done).length, list = v.habits.filter((x) => shown!.has(x.key)), sub = (x: Item): string => (x.sub === "Habit" ? "" : x.sub);
    const cards = list.map((x) => x.slots ? "" : html`<div class="o-panel o-habit${x.tick?.on ? " on" : ""}"><div>${raw(habitTile(x.title) + (x.tick ? tickOf(x) : ""))}</div><a href="${x.href}"><span class="o-name">${x.title}</span>${raw(sub(x) ? html`<span class="o-mut">${sub(x)}</span>` : "")}</a></div>`).join("");
    const timed = list.filter((x) => x.slots).map((x) => row(x.title, { tile: habitTile(x.title), sub: x.sub, under: v.slots(x) }));
    const dots = v.habits.length <= 10 ? `<span class="o-dots" aria-hidden="true">${v.habits.map((_, i) => `<i${i < done ? ' class="on"' : ""}></i>`).join("")}</span>` : "";
    const best = Math.max(0, ...v.habits.map((x) => x.run ?? 0));
    out.push(add(done === v.habits.length ? "Habits today" : "Habits left today", ((cards ? `<div class="o-habits">${cards}</div>` : "") + (timed.length ? `<div${cards ? ' style="margin-top:12px"' : ""}>${panel(...timed)}</div>` : "") || panel(quiet("All done today."))) + (best > 1 ? html`<p class="o-mut o-best">Best streak now: ${String(best)} days</p>` : ""), { countHtml: dots + html`${String(done)} of ${String(v.habits.length)} done`, id: "tdHabits" }));
  }
  const todo = v.todos.slice(0, 5).map((i) => row(i.text ?? "", { subHtml: i.due ? when(i.due, t, v).replace(/^Due /, "") : "", button: tick(false, html`data-todo="${i.id}"`, `Done: ${i.text ?? ""}`) }));
  if (todo.length) out.push(add("To do", panel(...todo), { link: v.todos.length > 5 ? `See all ${v.todos.length}` : "Lists", href: "#/household/lists" }));
  const todoKeys = new Set(v.todos.map((i) => `j:todo:${i.id}`)), home = [...v.today, ...v.next].filter((x) => x.area === "Home" && !todoKeys.has(x.key) && Date.parse(x.date) - Date.parse(t) <= 14 * 864e5), jobs = new Set(home.map((x) => x.key)), also = v.today.filter((x) => !jobs.has(x.key) && !todoKeys.has(x.key));
  const item = (x: Item): string => row(x.title, { tile: picOf(x), subHtml: x.area === "Home" ? when(x.date, t, v) : html`${x.sub}`, ...(x.amount != null ? { amount: rs(x.amount) } : {}), ...(x.tick ? { button: tickOf(x) } : x.slots ? { under: v.slots(x) } : { href: x.href }) });
  if (also.length) out.push(add("Also today", panel(...also.map(item))));
  if (home.length) out.push(add("Home jobs due", panel(...home.slice(0, 5).map(item)), { link: "Household", href: "#/household" }));
  const week = v.next.filter((x) => Date.parse(x.date) - Date.parse(t) <= 7 * 864e5), cnt = (f: (x: Item) => boolean, a: string, b = `${a}s`): string => { const c = week.filter(f).length; return c ? `${c} ${c === 1 ? a : b}` : ""; };
  const said = [cnt((x) => x.area === "Money", "bill"), cnt((x) => x.area === "Home", "home job"), cnt((x) => x.area === "Family", "family day"), cnt((x) => x.area === "Papers", "paper"), cnt((x) => x.area === "Records", "record")].filter(Boolean), words = said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}` : said[0] ?? "Nothing is due";
  out.push(add("What's next", panel(row("Next 7 days", { tile: tile("cal", "blue"), sub: `${words}. Open Calendar`, href: "#/calendar" }))));
  if (!v.money && !v.today.length && !v.habits.length && !todo.length) out.unshift(add("", panel(quiet("Nothing due today. Add your money, habits or home jobs with the + button."))));
  // on a laptop: the ring, then two columns that fill in turn
  const cols: [string[], string[]] = [[], []]; out.forEach((x, i) => cols[i % 2]!.push(x));
  return `<div class="o-pg s-home2${again ? " still" : ""}"><div class="o-cols"><div class="o-col">${top}</div><div class="o-col">${cols[0].join("")}</div><div class="o-col">${cols[1].join("")}</div></div></div>`;
}
