/**
 * The Money Overview: what to pay by Tuesday, short balances, invest day, renewals, the main account's
 * month-end, what needs confirming, this month so far, insights, and recent entries. As in KP Money
 * Planner, built from the stored data (paise).
 */
import { isDailyInt } from "../calc/interest.ts";
import { sunOn } from "../../../core/look.ts";
import { sunOverview } from "./sunhome.ts";
import { aiOn } from "../../../core/ai.ts";
import { esc } from "../../../core/dom.ts";
import { addDays, addM, dayDiff, dayIn, dLabel, lastDay, mLabel, MN, mShort, ymOf, type Day, type YM, newerFirst } from "../calc/dates.ts";
import { num, type Loan, type MoneyData, type Paise, type Rec } from "../calc/data.ts";
import { balances, cardInfo, countsAcc, dueOf, expMonth, histCovered, openDateOf, stmtFor, type Account } from "../calc/accounts.ts";
import { accName, catName, catTop, cemiDue, paidMap, planFor } from "../calc/plan.ts";
import { balancesToday, earlyIn, forecast, mainAcc, type ForecastRow } from "../calc/forecast.ts";
import { backBy, bigBills, isAutoItem, itemDate, monthSetAside, parkEarns, fromSavings, parkComingBack, parkedMainLines, obligations, payTue, readiness, reserveBack, reserveState, resvPaid, resvPlanned, type MonthSetAside, type Shortfall } from "../calc/reserve.ts";
import { parkAcc, reserveAcc } from "../calc/properties.ts";
import { parkOff, parkPick } from "../ui/parksel.ts";
import { catLbl, feeCat, invChg, isRepay, monthFigures, offBook, type MonthFigures } from "../calc/insights.ts";
import { kindOf, schedule } from "../calc/loans.ts";
import { money, txLine, type Tx } from "./txlist.ts";
import { CC, lastMonths, nwHistory, rs0, short } from "./accounts.ts";
import { dFull, findRepeats, goalSum } from "./plan.ts";
import type { Page, PageHost } from "./pages.ts";
import { advAuto } from "./advisor.ts";
import { closeModal, openSheet } from "../ui/kit.ts";
import { startShown, wasSeen } from "../../../core/helptips.ts";
import { INFO_ICON } from "../../../core/helpview.ts";

/** A new user's Get started list (approved design, 27 Nov 2026): five steps, each opening its page; gone when all are done. */
function startList(d: MoneyData): string {
  const tx = d.live<Tx>("txns").filter((t) => t.type !== "carry");
  const steps: [boolean, string, string, string, string][] = [
    [!!mainAcc(d), "Your main account", "Where your salary lands", "", ""],
    [tx.some((t) => t.type === "expense"), "Record one spend", "The + button, any time", "add", "Add"],
    [d.live("recurring").length > 0, "Add what repeats", "Salary, rent, EMIs, SIPs. This is what makes the planning work.", "regular", "Add"],
    [d.live<Rec & { type?: string }>("accounts").some((a) => a.type === "card") || d.live("loans").length > 0, "Add your cards and loans", "For bill reminders and what's left to pay", "accounts", "Add"],
    [wasSeen("cashflow"), "Look ahead", "Plan › Cash flow shows if you'll have enough", "cashflow", "See"],
  ];
  const done = steps.filter((x) => x[0]).length;
  if (done === steps.length) return "";
  const tick = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
  return `<div class="gs" id="getStarted"><div class="gsh"><span>Get started · ${done} of ${steps.length} done</span><button type="button" class="gsx" data-hgo="hidestart">Hide</button></div>
    <div class="gsbar" aria-hidden="true"><i style="width:${done / steps.length * 100}%"></i></div>
    <div class="list">${steps.map(([ok, t, sub, k, lbl]) => `<div class="row gsrow${ok ? " ok" : ""}"><span class="gsck">${ok ? tick : ""}</span><div class="main"><div class="t">${t}</div><div class="s">${sub}</div></div>${!ok && k ? `<button type="button" class="lnk gsgo" data-hgo="${k}">${lbl} ›</button>` : ""}</div>`).join("")}</div></div>`;
}

export interface HomeState { ptNext?: boolean; insOpen?: boolean }
const wd = (d: Day): string => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(d + "T00:00").getDay()]!;
const dShort = (d: Day): string => `${wd(d)} ${dLabel(d)}`;
const dYr = (d: MoneyData, x: Day): string => (x.slice(0, 4) === d.today.slice(0, 4) ? dLabel(x) : dFull(x));
type Row = ForecastRow & { budget?: Paise; spent?: Paise; canMiss?: boolean; sub?: string; day?: number | null; moved?: number };

/* ---------- the advisor button ---------- */
export const ADV_IC = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L4.8 8.3l5-.7z"/></svg>`;
export const advCheck = (d: MoneyData): Rec & { ym?: YM; quick?: { verdict?: string } } => d.byId("settings", "advcheck") ?? { id: "advcheck" };
export function advButton(d: MoneyData): string {
  const c = advCheck(d), now = ymOf(d.today), ready = c.ym === now && c.quick;
  return `<button type="button" class="advbtn" data-go="advisor"><span class="advic">${ADV_IC}</span><span class="advt"><b>Ask your advisor</b><span>${ready ? `${MN[+now.slice(5) - 1]} check-up ready · ${esc((c.quick!.verdict || "").slice(0, 70))}` : "Checks your whole picture: cash, loans, insurance, investments, tax, goals"}</span></span><span class="raa">›</span></button>`;
}

/* ---------- the month's set-aside (approved 27 Nov 2026): from the 1st, one transfer, the details in ⓘ ---------- */
/** When the main account can't spare the whole set-aside (1 Dec 2026): how short it is, or would be after moving it. */
export function saWarn(m: MonthSetAside): string {
  if (m.total <= 50) return "";
  if (m.short) return `<div class="sawarn">⚠ ${esc(m.from.name)} is already ${money(m.short.need)} short on ${dShort(m.short.date)} (${shortWhy(m.short)}). Moving this makes it ${money(m.short.need + m.total)} short.</div>`;
  if (m.after) return `<div class="sawarn">⚠ Moving all of it leaves ${esc(m.from.name)} ${money(m.after.need)} short on ${dShort(m.after.date)}. It can spare ${money(m.spare)} this month.</div>`;
  return "";
}
/** Today's park, for "✓ Parked … today" on the dashboard. */
export function parkedToday(d: MoneyData): { amt: Paise; to: string } | null {
  const a = parkAcc(d);
  if (!a) return null;
  const t = d.live<Rec & { type?: string; date?: string; toAccountId?: string; amount?: Paise; parts?: { park?: string }[] }>("txns").find((x) => x.type === "transfer" && x.date === d.today && x.toAccountId === a.id && x.parts?.some((p) => p.park));
  return t ? { amt: num(t.amount), to: String(a.name) } : null;
}
/** The 1st's park (approved 7 Dec 2026): one move, its two parts shown apart, bills (goes out this month) and the reserve (stays). */
function parkCard(d: MoneyData, m: MonthSetAside): string {
  const p = m.park!, mon = MN[+m.ym.slice(5) - 1]!, o = parkOff(m.ym), pick = parkPick(m), more = p.more;
  const line = (a: string, b: string, cls = ""): string => `<div class="pkl ${cls}"><span>${a}</span><b>${b}</b></div>`;
  // each line can be unticked (8 Dec 2026): Park records only what you moved; the rest stays as "Park ₹X more"
  const tick = (key: string, a: string, b: string): string => { const on = !o.has(key);
    return `<button type="button" class="pkl pkt${on ? "" : " off"}" role="checkbox" aria-checked="${on}" data-pksel="${esc(key)}"><span><i class="pkbox" aria-hidden="true">${on ? "✓" : ""}</i><span>${a}</span></span><b>${b}</b></button>`; };
  const sub = (l: { due: Day; acc: string }): string => `<span class="mut">· ${+l.due.slice(8)} ${mon} · ${esc(accName(d, l.acc))}</span>`;
  const all = [...p.cards, ...p.budgets];
  const bills = `<div class="pksec"><div class="pksh"><i class="pkb"></i>For bills · goes out this month</div>
      ${all.map((l) => tick(l.key, `${esc(l.name.replace(/ bill$/, ""))} ${sub(l)}`, rs0(l.amt))).join("")}
      ${p.carry > 50 && pick.lines.length ? line("Already parked (carried over)", `−${rs0(Math.min(p.carry, pick.lines.reduce((x, l) => x + l.amt, 0)))}`) : ""}
      ${line("Parked for bills", rs0(pick.bills), "st")}</div>`;
  const res = pick.reserve, reserve = res > 50 ? `<div class="pksec"><div class="pksh"><i class="pkr"></i>Into the big-bills reserve · stays</div>
      ${m.share ? line("This month's set-aside", rs0(m.share)) : ""}
      ${m.netted ? line(`Less: big bills paid by card from the reserve <span class="mut">(${esc(m.back!.groups.flatMap((g) => g.items.map((it) => it.name)).slice(0, 3).join(", "))})</span>`, `−${rs0(m.netted)}`) : ""}
      ${m.funds.map((f) => line(`${esc(f.p.name)} fund`, rs0(f.monthly))).join("")}
      ${tick("reserve", "Net into the reserve", rs0(res))}</div>` : "";
  const title = more ? `Park ${rs0(pick.total)} more in ${esc(m.to.name)}` : `Park in ${esc(m.to.name)}`;
  // what the ticked bills earn until each comes back, on its Tuesday (17 Dec 2026)
  const earns = parkEarns(d, pick.lines), till = pick.lines.map((l) => backBy(l.due, d.today)).sort().pop();
  // the main account can't spare any of it now (17 Dec 2026): say why, offer only "Not this month"
  const none = all.length > 0 && m.fits.size === 0 && m.room + p.carry < Math.min(...all.map((l) => l.amt));
  if (none && pick.reserve <= 50) {
    const have = balances(d).get(m.from.id) ?? 0, needBy = m.short ? `needs ${rs0(m.short.need)} more by ${dShort(m.short.by ?? m.short.date)} for its bills` : `needs what it has until ${dShort(m.firstBack ?? d.today)}`;
    return `<div class="sacard pkcard" id="setAside"><div class="sah"><b>Park in ${esc(m.to.name)}</b><button type="button" class="ii" data-sainfo="1" aria-label="What's in it">${INFO_ICON}</button></div>
      <div class="sawarn">${esc(m.from.name)} can't spare this: it has ${rs0(Math.max(0, have))} and ${needBy}. Nothing to park this month${m.short ? `; see Pay by Tuesday for the move into ${esc(m.from.name)}` : ""}.</div>
      <div class="pkl"><span class="mut">${all.map((l) => esc(l.name.replace(/ bill$/, ""))).join(", ")} · ${+all[0]!.due.slice(8)}${all.length > 1 ? `–${+all[all.length - 1]!.due.slice(8)}` : ""} ${mon}</span><b>${rs0(all.reduce((x, l) => x + l.amt, 0))}</b></div>
      <div class="satot"><b>Nothing to move</b><span class="btns" style="flex-wrap:nowrap;gap:6px"><button class="btn sm pri" type="button" data-pkskip="1">Not this month</button></span></div></div>`;
  }
  const partial = !none && all.some((l) => !m.fits.has(l.key));
  return `<div class="sacard pkcard" id="setAside"><div class="sah"><b>${title}</b>${earns > 50 && !more && till ? `<span class="pktag">earns ≈ ${rs0(earns)} till ${dShort(till)}</span>` : ""}<button type="button" class="ii" data-sainfo="1" aria-label="What's in it">${INFO_ICON}</button></div>
    ${more ? `<p class="note" style="margin:0 0 4px">${rs0(more.amt)} parked on ${+more.on.slice(8)} ${mon}. Not parked yet:</p>` : ""}
    ${bills}${reserve}
    ${saWarn(m) || (pick.total > 50 ? `<p class="note pkkeep">${esc(m.from.name)} keeps ${rs0((balances(d).get(m.from.id) ?? 0) - pick.total)} after the move, for its EMIs, SIPs, autopays and UPI.</p>` : "")}
    ${partial ? `<p class="note pkkeep">${esc(m.from.name)} can spare ${rs0(m.room)} until ${dShort(m.firstBack ?? d.today)}: what doesn't fit is unticked.</p>` : ""}
    ${!more && all.length ? `<p class="note pkkeep">Untick anything you didn't move. It stays here as "Park ₹X more" until you park it, or it's paid.</p>` : ""}
    <div class="satot"><b>${pick.total > 50 ? `One move ${esc(m.from.name)} → ${esc(m.to.name)} · ${rs0(pick.total)}` : "Nothing to move"}</b><span class="btns" style="flex-wrap:nowrap;gap:6px">${all.length ? '<button class="btn sm" type="button" data-pkskip="1">Not this month</button>' : ""}<button class="btn sm pri" type="button" data-samove="1">${pick.total > 50 ? "Park" : "Done"}</button></span></div></div>`;
}
function setAsideCard(d: MoneyData): string {
  const m = monthSetAside(d);
  if (!m) return "";
  if (m.park) return parkCard(d, m);
  const mon = MN[+m.ym.slice(5) - 1]!, what = [m.share ? "reserve" : "", ...m.funds.map((f) => f.p.name + " fund")].filter(Boolean);
  const note = m.share && m.reserve < 50 && m.netted ? (m.funds.length ? `${m.funds.map((f) => esc(f.p.name) + " fund").join(", ")} only: the reserve is covered this month` : "nothing to move: the reserve is covered this month")
    : `${esc(what.join(" and ").replace(/^reserve/, "reserve"))}${m.netted ? " · less than usual this month" : ""}`;
  return `<div class="sacard" id="setAside"><div class="sah"><b>Set aside for ${mon}</b><button type="button" class="ii" data-sainfo="1" aria-label="What's in it">${INFO_ICON}</button></div>
    <div class="sas">${dLabel(m.ym + "-01")} · ${note}</div>
    ${saWarn(m)}
    <div class="satot"><b>${m.total > 50 ? `${esc(m.from.name)} → ${esc(m.to.name)} · ${rs0(m.total)}` : "Nothing to move"}</b><span class="btns" style="flex-wrap:nowrap;gap:6px">${m.total > 50 && (m.short || m.after) ? '<button class="btn sm" type="button" data-sapart="1">Move part</button>' : ""}<button class="btn sm pri" type="button" data-samove="1">${m.total > 50 ? "Move" : "Done"}</button></span></div></div>`;
}

/* ---------- pay by Tuesday, short balances, invest day, renewals ---------- */
/** The readiness check Pay by Tuesday uses: as far ahead as the short-balance alert (to the month's end, or the card's
    week when that's later), so both pick the same account to move from. */
function tueReadiness(d: MoneyData): Shortfall[] {
  const td = d.today, end = addDays(payTue(d), 6), endM = lastDay(ymOf(td));
  return readiness(d, Math.max(1, dayDiff(td, end > endM ? end : endM)));
}
/** What the Dashboard's Money card offers (approved mockup, 17 Dec 2026), from the same sums as the Overview's cards;
    each with its "why", shown on a tap. Strings are escaped here. */
export interface DashMoney {
  name: string; cb: Paise; end: Paise; endWhy: string;
  tue: Day; isTue: boolean; pay: { key: string; name: string; amount: Paise; date: Day }[];
  moves: { from: string; to: string; amt: Paise; act: string; why: string }[];
  park: { to: string; amt: Paise; till: Day | null; earns: Paise; why: string } | null;
  confirm: { key: string; t: string; s: string; a: Paise; act: string }[];
}
export function dashMoney(d: MoneyData): DashMoney | null {
  const f = mainFigures(d), mn = mainAcc(d);
  if (!f || !mn) return null;
  const td = d.today, T = payTue(d), end = addDays(T, 6), endM = lastDay(ymOf(td));
  const pay = obligations(d, 21).filter((o) => !o.auto && o.type !== "income" && o.type !== "investment" && !o.budget && o.date <= end).map((o) => ({ key: o.key, name: o.name, amount: o.amount, date: o.date }));
  const moves = tueReadiness(d).filter((s) => s.from && s.by! <= end).map((s) => isBringBack(d, s)
    ? { from: String(s.from!.name), to: String(s.acc.name), amt: s.first, act: `data-ptmove="${esc(s.acc.id)}|${esc(s.from!.id)}|${s.first / 100}|${esc(parkedFor(d, s))}"`, why: `Parked for ${esc(parkedFor(d, s))}; ${esc(s.acc.name)} pays them on ${dShort(s.date)}.` }
    : { from: String(s.from!.name), to: String(s.acc.name), amt: s.first, act: `data-ptmove="${esc(s.acc.id)}|${esc(s.from!.id)}|${s.first / 100}|${esc(s.item.name)}"`, why: `${esc(s.acc.name)} is ${shortHead(s)}: ${shortWhy(s)}.` });
  let park: DashMoney["park"] = null;
  const m = monthSetAside(d);
  if (m?.park) {
    const pick = parkPick(m), all = [...m.park.cards, ...m.park.budgets];
    const none = all.length > 0 && m.fits.size === 0 && m.room + m.park.carry < Math.min(...all.map((l) => l.amt));
    if (!none && pick.total > 50) {
      const earns = parkEarns(d, pick.lines), till = pick.lines.map((l) => backBy(l.due, td)).sort().pop() ?? null;
      const names = pick.lines.map((l) => esc(l.name.replace(/ bill$/, ""))).join(", ");
      park = { to: String(m.to.name), amt: pick.total, till, earns,
        why: `${esc(m.from.name)} can spare ${money(pick.total)} until ${dShort(m.firstBack ?? till ?? td)}${names ? `, for ${names}` : ""}.${earns > 50 && till ? ` In ${esc(m.to.name)} it earns about ${money(earns)} till ${dShort(till)}, when it comes back.` : ""}` };
    }
  }
  const confirm = needsYou(d).filter((x) => x.w === 0).map((x) => ({ key: /data-pay="([^"]*)"/.exec(x.act)?.[1] ?? "", t: x.t, s: x.s, a: x.a, act: x.act.replace(/<span class="pill[^"]*">[^<]*<\/span>/g, "") }));
  const endWhy = `${esc(f.name)} has ${money(f.cb)} today. ${money(f.inS)} comes in and ${money(f.outS)} goes out by ${dShort(endM)}, leaving ${money(f.end)}.`;
  return { name: f.name, cb: f.cb, end: f.end, endWhy, tue: T, isTue: T === td, pay, moves, park, confirm };
}

/** What Pay by Tuesday holds, for today's card and the new look's page. */
export function payTueParts(d: MoneyData, st: HomeState) {
  const td = d.today, T = payTue(d), isTue = T === td, end = addDays(T, 6), O = obligations(d, 21), rst = reserveState(d), dd = dayDiff(td, T);
  // looks as far ahead as the short-balance alert (to the month's end, or this card's week when that's later), so both
  // pick the same account to move from: parked money first (fix, 16 Dec 2026: 45 days ahead chose another bank)
  const Rd = tueReadiness(d);
  const bill = (o: typeof O[number]): boolean => o.type !== "income" && o.type !== "investment" && !o.budget;
  const pay = O.filter((o) => !o.auto && bill(o) && o.date <= end), auto = O.filter((o) => o.auto && bill(o) && o.date >= td && o.date <= end);
  const next = O.filter((o) => !o.auto && bill(o) && o.date > end && o.date <= addDays(end, 7)), nextT = addDays(T, 7), nextSum = next.reduce((x, o) => x + o.amount, 0);
  // the month's set-aside has its own card from the 1st (27 Nov 2026); what it nets off isn't shown here again
  const msa = monthSetAside(d), moves = Rd.filter((s) => s.from && s.by! <= end), backs = reserveBack(d, end, msa?.netted ?? 0);
  const asides: { k: string; name: string; amt: Paise; wrap?: boolean; sub: string }[] = [];
  if (!rst.spareFrom && rst.a && rst.B.length && !rst.doneThis && rst.setAside > 50) asides.push({ k: "reserve", name: "Big-bills reserve", amt: rst.setAside, wrap: rst.capped, sub: rst.capped ? `${money(rst.setAsideFull)} due · ${rst.spareFrom!.name} can spare ${money(rst.setAside)} · the rest is spread over the next months` : `${rst.B.length} big bill${rst.B.length === 1 ? "" : "s"} · into ${(rst.a as Account).name}` });
  if (!rst.spareFrom) for (const f of rst.funds) if (!f.done && f.monthly > 50) asides.push({ k: "prop:" + f.p.id, name: `${f.p.name} fund`, amt: f.monthly, sub: `${short(f.need)} by ${mShort(f.by)}` });
  if (!pay.length && !moves.length && !backs.length && !asides.length && !auto.length && !next.length) return null;
  const nextLine = next.length ? `<button type="button" class="ptnext" data-ptnext="1" aria-expanded="${!!st.ptNext}"><span>Next Tue ${dLabel(nextT)} · ${next.length} to pay · ${rs0(nextSum)}</span><span aria-hidden="true">${st.ptNext ? "▴" : "›"}</span></button>
    ${st.ptNext ? `<div class="ptnl">${next.map((o) => `<div><span>${esc(o.name)}</span><b>${rs0(o.amount)}</b></div>`).join("")}</div>` : ""}` : "";
  const tot = pay.reduce((x, o) => x + o.amount, 0), n = pay.length;
  const split = (o: typeof O[number]): [string, string] => { const i = o.name.indexOf(" · "); return (o.src as string) === "pp" && i > 0 ? [o.name.slice(i + 3), o.name.slice(0, i)] : [o.name, ""]; };
  const when = (o: typeof O[number]): string => { if (o.date < td) return `<span class="ccbad">was due ${dShort(o.date)}</span>`; if (o.anyDay) return `any day in ${MN[+o.ym.slice(5) - 1]}`; if (!isTue && o.date < T) return `<span class="ccbad">due ${dShort(o.date)} · before Tue</span>`; return `due ${dLabel(o.date)}`; };
  const row = (main: string, sub: string, amt: string, btn: string): string => `<div class="ptrow"><div class="main"><div class="t">${main}</div><div class="s">${sub}</div></div><div class="amt">${amt}</div>${btn}</div>`;
  // with parking (7 Dec 2026), each card bill says which account pays it: where it's parked, or the main account
  const pa = parkAcc(d), mn = mainAcc(d);
  const src = (o: typeof O[number]): string => {
    if (!pa || !mn || o.src !== "c") return "";
    const st = o.key.split("|")[1] ?? "", b = (id: string, n: string): string => `<button type="button" class="${o.acc === id ? "on" : ""}" aria-pressed="${o.acc === id}" data-ptsrc="${esc(o.id!)}|${esc(st)}|${esc(id)}">${esc(n)}</button>`;
    return `<span class="pksw" role="group" aria-label="Pay from">${b(pa.id, String(pa.name))}${b(mn.id, String(mn.name))}</span>`;
  };
  const payRows = pay.map((o) => { const [m, pre] = split(o), sw = src(o), r = row(`${o.date < td ? "⚠ " : ""}${esc(m)}`, `${pre ? esc(pre) + " · " : ""}${when(o)}`, rs0(o.amount), `<button class="btn sm pri" type="button" data-ptpay="${esc(o.key)}">Pay</button>`);
    void sw; return r; }).join("");   // no "Pay from" switch on the card (owner, 11 Dec 2026)
  const moveRows = moves.map((s) => isBringBack(d, s)
    ? row(`↩ Bring back from ${esc(s.from!.name)}`, `parked for ${esc(parkedFor(d, s))} · ${esc(s.acc.name)} pays them · ${dShort(s.date)}`, rs0(s.first), `<button class="btn sm pri" type="button" data-ptmove="${esc(s.acc.id)}|${esc(s.from!.id)}|${s.first / 100}|${esc(parkedFor(d, s))}">Bring back</button>`)
    : row(`${esc(s.from!.name)} → ${esc(s.acc.name)}`, `for ${esc(s.item.name)} · ${dShort(s.date)}`, rs0(s.first), `<button class="btn sm pri" type="button" data-ptmove="${esc(s.acc.id)}|${esc(s.from!.id)}|${s.first / 100}|${esc(s.item.name)}">Move</button>`)).join("");
  // reserve bills paid by card or another account: the money goes back out of the reserve's account (27 Nov 2026)
  const backRows = backs.map((b) => { const n = b.groups.reduce((x, g) => x + g.items.length, 0), on = [...new Set(b.groups.map((g) => g.acc))].join(", ");
    return row(`${esc(b.from.name)} → ${esc(b.to.name)}<button type="button" class="ii" data-rback="${esc(b.to.id)}" aria-label="Which bills, and why">${INFO_ICON}</button>`, `${n} reserve bill${n === 1 ? "" : "s"} · ${esc(on)}`, rs0(b.amt), `<button class="btn sm pri" type="button" data-ptback="${esc(b.to.id)}|${esc(b.from.id)}|${b.amt / 100}">Move</button>`); }).join("");
  const asideRows = asides.map((x) => row(esc(x.name), x.wrap ? `<span class="swrap">${esc(x.sub)}</span>` : esc(x.sub), rs0(x.amt), `<button class="btn sm pri" type="button" data-ptaside="${esc(x.k)}|${Math.round(x.amt / 100)}">Done</button>`)).join("");
  const autoLine = auto.length ? `<div class="ptauto">Auto · ${auto.map((o) => { const sh = Rd.find((x) => x.item.key === o.key); return `${esc(o.name)} ${rs0(o.amount)} ${wd(o.date)} ${+o.date.slice(8)} ${sh ? '<span class="ccbad">short</span>' : "✓"}`; }).join(" · ")}</div>` : "";
  return { T, nextT, isTue, when: isTue ? "today" : dd === 1 ? "tomorrow" : `in ${dd} days`, n, tot, payRows, moveRows, backRows, asideRows, autoLine, nextLine };
}
export function payTueCard(d: MoneyData, st: HomeState): string {
  const p = payTueParts(d, st);
  if (!p) return "";
  const { T, nextT, isTue, when, n, tot, payRows, moveRows, backRows, asideRows, autoLine, nextLine } = p;
  if (!n && !moveRows && !backRows && !asideRows)
    return `<div class="ptcard done slim"><div class="ptone">✓ Nothing to pay till Tue ${dLabel(isTue ? nextT : T)}</div>${nextLine}</div>`;
  return `<div class="ptcard">
    <div class="pth"><div><button type="button" class="ptt" data-ptgo="cashflow">${isTue ? "Pay today" : "Pay by Tuesday"} <span aria-hidden="true">›</span></button><div class="pts">${dLabel(T)} · ${when}</div></div>
      ${n ? `<div class="ptr"><b>${rs0(tot)}</b><span>${n} to pay</span></div>` : ""}</div>
    ${n ? `<div class="ptsec">Pay</div>${payRows}` : `<div class="ptnone">✓ No bills to pay till Tue ${dLabel(nextT)}</div>`}
    ${moveRows || backRows ? `<div class="ptsec">Move money</div>${moveRows}${backRows}` : ""}
    ${asideRows ? `<div class="ptsec">Set aside</div>${asideRows}` : ""}
    ${autoLine || nextLine ? `<div class="ptbot">${autoLine}${nextLine}</div>` : ""}</div>`;
}
/** What goes out that day (1 Dec 2026): "6 payments, biggest Loan Repayment ₹1,00,000", or the one payment. */
export const shortWhy = (s: Shortfall): string => {
  if (multi(s)) {   // short over several payments (1 Dec 2026): "2 × Lakeview EMI ₹8,450"
    const o = s.outs, same = o.every((x) => x.name === o[0]!.name && num(x.amount) === num(o[0]!.amount));
    return same ? `${o.length} × ${esc(o[0]!.name)} ${money(num(o[0]!.amount))}` : `${o.length} payments, biggest ${esc(o.reduce((x, y) => (num(y.amount) > num(x.amount) ? y : x)).name)}`;
  }
  return s.n > 1 ? `${s.n} payments, biggest ${esc(s.big.name)} ${money(num(s.big.amount))}` : `${esc(s.big.name)} ${money(num(s.big.amount))}`;
};
/** Short over more than one day with nothing coming in between. */
export const multi = (s: Shortfall): boolean => s.last !== s.date && s.need > s.first + 50;
/** "short by ₹7,731 on Thu 10 Dec, ₹16,181 by Sun 10 Jan" (or the one day). */
export const shortHead = (s: Shortfall): string => `short by ${money(s.first)} on ${dShort(s.date)}${multi(s) ? `, ${money(s.need)} by ${dShort(s.last)}` : ""}`;
/** A shortfall the parked money covers (approved 8 Dec 2026): it's money coming back for its bills, not a shortage. */
export const isBringBack = (d: MoneyData, s: Shortfall): boolean => !!s.from && s.from.id === parkAcc(d)?.id && s.acc.id === mainAcc(d)?.id;
/** "Loan Repayment and 4 card bills": the parked bills among the payments it's for. */
export function parkedFor(d: MoneyData, s: Shortfall): string {
  const outs = s.outs.length ? s.outs : [s.item];
  const buds = [...new Set(outs.filter((o) => o.src === "b" && (d.byId<Rec & { park?: boolean }>("recurring", o.id ?? "") as { park?: boolean } | undefined)?.park).map((o) => o.name))];
  const cards = new Set(outs.filter((o) => o.src === "c").map((o) => o.id)).size;
  const all = [...buds, ...(cards ? [`${cards} card bill${cards === 1 ? "" : "s"}`] : [])];
  // the shortfall falls on a day with no parked bill (the Cash budget on the 31st): name the parked bills the account
  // pays this month instead, as it's their money (9 Dec 2026)
  if (!all.length) {
    const ls = parkedMainLines(d), b2 = [...new Set(ls.filter((l) => l.src === "b").map((l) => l.name))], c2 = new Set(ls.filter((l) => l.src === "c").map((l) => l.id)).size;
    all.push(...b2, ...(c2 ? [`${c2} card bill${c2 === 1 ? "" : "s"}`] : []));
  }
  return all.length ? all.join(all.length > 2 ? ", " : " and ").replace(/, ([^,]+)$/, " and $1") : "these bills";
}
/** What to move: the first day's shortfall (what covers them all, when it's more). */
export const shortMove = (s: Shortfall): string => `${money(s.first)} from ${esc(s.from!.name)} by ${dShort(s.by!)}${multi(s) ? ` (${money(s.need)} covers all ${s.outs.length})` : ""}`;
function shortAlert(d: MoneyData): string {
  const td = d.today, endNext = lastDay(ymOf(td)), Rd = readiness(d, Math.max(1, dayDiff(td, endNext))), wk = addDays(payTue(d), 6);
  const L = Rd.filter((s) => s.date <= endNext && !(s.from && s.by! <= wk));
  if (!L.length) return "";
  return `<button type="button" class="rdyal${L.every((s) => isBringBack(d, s)) ? " bb" : ""}" data-ptgo="cashflow">${L.map((s) => isBringBack(d, s)
    ? `<span class="ra1">↩ Bring back ${money(s.first)} from ${esc(s.from!.name)} by ${dShort(s.by!)}</span>
    <span class="ra2">Parked for ${esc(parkedFor(d, s))} · ${esc(s.acc.name)} pays them${multi(s) ? ` · ${money(s.need)} covers all ${s.outs.length}` : ""}</span>`
    : `<span class="ra1">⚠ ${esc(s.acc.name)} ${shortHead(s)} · ${shortWhy(s)}</span>
    <span class="ra2">${s.from ? `Move ${shortMove(s)}` : `Add money to ${esc(s.acc.name)} before then`}${num((s.acc as Account & { minBal?: Paise }).minBal) ? ` · keeps ${money(num((s.acc as Account & { minBal?: Paise }).minBal))}` : ""}</span>`).join("")}<span class="raa" aria-hidden="true">›</span></button>`;
}
function investCard(d: MoneyData): string {
  const now = ymOf(d.today), td = d.today, m = forecast(d, 1).months[0]!, inv = m.rows.filter((r) => r.type === "investment" && num(r.amount) > 50) as Row[];
  const todo = inv.filter((r) => !r.paid && !isAutoItem(d, r)), auto = inv.filter((r) => isAutoItem(d, r));
  if (!todo.length) return "";
  const dt = (r: Row): Day => itemDate(r, now) || td, day = todo.map(dt).sort()[0]!, tot = todo.reduce((s, r) => s + num(r.amount), 0), first = todo.find((r) => r.moved);
  const late = day < td, dd = dayDiff(td, day);
  return `<div class="ptcard inv"><div class="pth"><div><div class="ptt" style="cursor:default">Invest day</div><div class="pts">${dShort(day)} · ${late ? `<span class="ccbad">${-dd} day${dd === -1 ? "" : "s"} ago</span>` : dd === 0 ? "today" : dd === 1 ? "tomorrow" : `in ${dd} days`}${first ? (() => { const od = dayIn(+now.slice(0, 4), +now.slice(5), first.moved!), g = new Date(od + "T00:00").getDay(); return ` · ${dLabel(od)} is a ${g === 0 ? "Sunday" : g === 6 ? "Saturday" : "market holiday"}`; })() : ""}</div></div>
      <div class="ptr"><b>${rs0(tot)}</b><span>${todo.length} to buy</span></div></div>
    ${todo.map((r) => `<div class="ptrow"><div class="main"><div class="t">${esc(r.name)}</div><div class="s">${esc(accName(d, r.accountId) || "no account set")} · ${dLabel(dt(r))}</div></div><div class="amt">${rs0(num(r.amount))}</div><button class="btn sm pri" type="button" data-invpay="${esc(r.key)}">Invest</button></div>`).join("")}
    ${todo.length > 1 ? `<div class="btns" style="padding:4px 16px 4px;justify-content:flex-end"><button class="btn sm" type="button" data-invall="1">Invest all · ${rs0(tot)}</button></div>` : ""}
    ${auto.length ? `<div class="ptbot"><div class="ptauto" style="padding-bottom:10px">Auto · ${auto.map((r) => `${esc(r.name.replace(/ - Direct Plan - Growth$/i, ""))} ${rs0(num(r.amount))} ${r.paid ? "✓" : dLabel(dt(r))}`).join(" · ")}</div></div>` : ""}</div>`;
}
function renewalsSoon(d: MoneyData): string {
  const td = d.today, L = bigBills(d).map((x) => ({ x, dt: itemDate({ day: x.r.day || 1 }, x.next)! })).filter(({ x, dt }) => num((x.r as { remind?: number }).remind) > 0 && dayDiff(td, dt) >= 0 && dayDiff(td, dt) <= num((x.r as { remind?: number }).remind));
  if (!L.length) return "";
  return `<div class="note rnsoon">🔔 Coming renewals: ${L.map(({ x, dt }) => `<b>${esc(x.r.name)}</b> ${money(x.amt)} due ${dYr(d, dt)} · in ${dayDiff(td, dt)} days`).join(" · ")}</div>`;
}

/* ---------- what needs you ---------- */
interface Need { w: number; d?: number; t: string; s: string; a: Paise; act: string }
export function needsYou(d: MoneyData): Need[] {
  const td = d.today, now = ymOf(td), day = +td.slice(8), out: Need[] = [];
  const cur = forecast(d, 1).months[0]!;
  for (const r of cur.rows as Row[]) {
    if (r.paid || r.type === "income") continue;
    if (r.src === "b") {
      const spent = num(r.spent), budget = num(r.budget);
      if (spent > budget + 50) out.push({ w: 1, t: `${r.name} budget`, s: `Over by ${money(spent - budget)}`, a: spent, act: '<span class="pill bad">Over</span>' });
      else if (budget - spent > 50) out.push({ w: 2.5, d: r.day || 99, t: `${r.name} budget`, s: `Spent ${money(spent)} of ${money(budget)}${r.day ? ` · planned by ${r.day} ${MN[+now.slice(5) - 1]}` : ""}`, a: budget - spent, act: `<span class="pill">Left</span><button class="btn sm" type="button" data-rec="${esc(r.id)}">Edit</button>` });
      continue;
    }
    if (r.src === "c") continue;
    if (!isAutoItem(d, r) || !r.day || r.day > day) continue;
    const late = r.day && r.day < day, soon = r.day && r.day - day <= 5;
    out.push({ w: late ? 0 : soon ? 1 : 2, d: r.day || 99, t: r.name, s: `${r.day ? `${late ? "Was due" : "Due"} ${r.day} ${MN[+now.slice(5) - 1]} · ` : ""}${r.sub || catName(d, r.categoryId)}`, a: num(r.amount),
      act: `${late ? '<span class="pill bad">Overdue</span>' : ""}${r.canMiss ? `<button class="btn sm" type="button" data-miss="${esc(r.key)}">Missed</button>` : ""}<button class="btn sm pri" type="button" data-pay="${esc(r.key)}">${r.type === "income" ? "Received" : "Paid"}</button>` });
  }
  for (const l of d.live<Loan & { name?: string }>("loans")) if (kindOf(l) === "hybrid") {
    const sc = schedule(d, l), pm = paidMap(d);
    if (!sc) continue;
    for (const row of sc.rows) if (row.ym < now && !pm.has(`l:${l.id}|${row.ym}`))
      out.push({ w: 0, t: `${l.name} EMI · ${mLabel(row.ym)}`, s: "Not marked yet", a: row.emi, act: `<button class="btn sm" type="button" data-miss="l:${esc(l.id)}|${esc(row.ym)}">Missed</button><button class="btn sm pri" type="button" data-pay="l:${esc(l.id)}|${esc(row.ym)}">Paid</button>` });
  }
  return out.sort((a, b) => a.w - b.w || (a.d || 99) - (b.d || 99));
}

/* ---------- this month's spending, by account and category ---------- */
type Grp = { name: string; order: number; total: Paise; cats: Map<string, { total: Paise; subs: Map<string, Paise> }> };
export function expenseTree(d: MoneyData, ym: YM): [string, Grp][] {
  const now = ymOf(d.today), G = new Map<string, Grp>();
  const grp = (k: string, name: string, order: number): Grp => { if (!G.has(k)) G.set(k, { name, order, total: 0, cats: new Map() }); return G.get(k)!; };
  const add = (g: Grp, top: string, sub: string | null, v: Paise): void => { g.total += v; if (!g.cats.has(top)) g.cats.set(top, { total: 0, subs: new Map() }); const c = g.cats.get(top)!; c.total += v; if (sub != null) c.subs.set(sub, (c.subs.get(sub) || 0) + v); };
  const accGrp = (id?: string | null): Grp => { const a = id ? d.byId<Account>("accounts", id) : undefined; return a ? grp("a:" + a.id, String(a.name), a.type === "card" ? 1 : 0) : grp("a:none", "No account", 2); };
  type T = Tx & { link?: string };
  const sav = fromSavings(d);
  for (const t of d.live<T & { loanId?: string }>("txns")) if (isRepay(t) && !offBook(t) && ymOf(t.date ?? "") === ym) { const l = d.byId<Rec & { name?: string; lender?: string }>("loans", t.loanId ?? ""); add(grp("repay", "Loan repayments", 4), l ? `Repay ${l.lender || l.name}` : "Repayment", null, num(t.amount)); }
  for (const t of d.live<T>("txns")) if (t.type === "expense" && !offBook(t) && !histCovered(d, t) && expMonth(d, t) === ym) {
    const v = resvPaid(d, t) ? sav.get(t.id) ?? 0 : num(t.amount);
    if (!v) continue;
    if (t.link && t.link.startsWith("l:")) { const l = d.byId<Rec & { name?: string }>("loans", t.link.slice(2).split("|")[0]!); add(grp("emi", "EMIs", 3), l ? `${l.name} EMI` : "EMI", null, v); continue; }
    if (t.link && t.link.startsWith("p:")) { const l = d.byId<Rec & { name?: string; lender?: string }>("loans", t.link.slice(2).split(":")[0]!); add(grp("repay", "Loan repayments", 4), l ? `Repay ${l.lender || l.name}` : "Repayment", null, v); continue; }
    const top = (t.categoryId ? catTop(d, t.categoryId) : "") || "none";
    add(accGrp(t.accountId), top, t.categoryId || "none", v);
  }
  for (const t of d.live<T>("txns")) if (t.type === "investment" && invChg(t) && ymOf(t.date ?? "") === ym) { const f = feeCat(d); add(accGrp(t.accountId), (f ? catTop(d, f) : "") || "none", f || "none", invChg(t)); }
  for (const a of d.live<Account & { stmtDay?: number }>("accounts")) { const od = openDateOf(a); if (a.type === "card" && countsAcc(a) && num(a.stmtDay) >= 1 && num(a.opening) < 0 && od && ymOf(dueOf(a, stmtFor(a, od))) === ym) add(accGrp(a.id), "cardopen", null, -num(a.opening)); }
  if (ym >= now) {
    const paid = paidMap(d);
    for (const it of planFor(d, ym)) {
      if (it.type === "investment" && it.chg && !paid.has(it.key)) { const f = feeCat(d); add(accGrp(it.accountId), (f ? catTop(d, f) : "") || "none", f || "none", Math.min(num(it.amount), it.chg)); continue; }
      if (it.type !== "expense" || it.src === "c" || paid.has(it.key)) continue;
      const v = resvPlanned(d, it) ? sav.get(it.key) ?? 0 : num(it.amount);
      if (!v) continue;
      if (it.src === "l") add(grp("emi", "EMIs", 3), it.name, null, v);
      else if (it.src === "p") add(grp("repay", "Loan repayments", 4), it.name, null, v);
      else if (it.src === "b") add(grp("budget", "Budgets left", 5), it.name, null, v);
      else { const top = (it.categoryId ? catTop(d, it.categoryId) : "") || "none"; add(accGrp(it.accountId), top, it.categoryId || "none", v); }
    }
    for (const e of cemiDue(d, ym)) add(accGrp(e.card), (e.cat ? catTop(d, e.cat) : "") || "none", e.cat || "none", e.v);
  }
  return [...G.entries()].sort((a, b) => b[1].total - a[1].total);
}

/* ---------- insights ---------- */
export const IC: Record<string, string> = {
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16l5-5 4 4 7-7"/><path d="M15 8h5v5"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8l5 5 4-4 7 7"/><path d="M15 16h5v-5"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/></svg>',
  repeat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3l3 3-3 3"/><path d="M4 12V9a3 3 0 013-3h13M7 21l-3-3 3-3"/><path d="M20 12v3a3 3 0 01-3 3H4"/></svg>',
  piggy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 11a7 6 0 0113-2h2v4l-2 1v3h-3v-2H9v2H6v-3a6 6 0 01-1-3z"/><path d="M15 10v.01"/></svg>',
  target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12v.01"/></svg>',
};
const propTxSet = (d: MoneyData): Set<string> => d.memo("ptx", () => new Set(d.live<Rec & { txnId?: string }>("propItems").filter((i) => i.txnId && !i.deleted).map((i) => i.txnId!)));
type MF = MonthFigures & { propEx?: Paise };
/** Month figures without property payments (one-off, often loan-funded, they'd swamp the comparisons). */
export const mfigI = (d: MoneyData, ym: YM): MF => d.memo("mfi:" + ym, () => {
  const f = monthFigures(d, ym), P = propTxSet(d);
  if (!P.size) return f;
  let ex = 0;
  const bc = new Map(f.byCat);
  for (const t of d.live<Tx>("txns")) if (t.type === "expense" && P.has(t.id) && expMonth(d, t) === ym && !offBook(t) && !histCovered(d, t)) { ex += num(t.amount); const k = (t.categoryId ? catTop(d, t.categoryId) : "") || "none"; bc.set(k, (bc.get(k) || 0) - num(t.amount)); }
  return ex ? { ...f, expense: f.expense - ex, byCat: bc, propEx: ex } : f;
});
const incOf = (f: MonthFigures): Paise => f.income - (f.byInc.get("carry") || 0);
interface Cat extends Rec { name: string; kind?: string; parentId?: string | null; limit?: Paise }
export function limitRows(d: MoneyData, ym: YM): { c: Cat; sp: Paise; lim: Paise; p: number }[] {
  const f = monthFigures(d, ym);
  return d.live<Cat>("categories").filter((c) => c.kind === "expense" && num(c.limit) > 0 && !c.parentId).map((c) => { const sp = f.byCat.get(c.id) || 0; return { c, sp, lim: num(c.limit), p: sp / num(c.limit) * 100 }; }).sort((a, b) => b.p - a.p);
}
interface Insight { cls: string; ic: string; tag: string; t: string; s: string; at: string }
export function smartInsights(d: MoneyData, h: { pref<T>(k: string, d: T): T }): Insight[] {
  const now = ymOf(d.today), out: Insight[] = [], f = mfigI(d, now), past = lastMonths(d, 6, addM(now, -1)).map((ym) => mfigI(d, ym)).filter((x) => x.expense > 50);
  const med = (v: number[]): number => { const a = [...v].sort((x, y) => x - y), n = a.length; return n ? (n % 2 ? a[(n - 1) / 2]! : (a[n / 2 - 1]! + a[n / 2]!) / 2) : 0; };
  const avg = med(past.map((x) => x.expense));
  if (avg > 0 && f.expense > 0) {
    const dd = (f.expense - avg) / avg * 100;
    out.push(Math.abs(dd) < 8 ? { cls: "", ic: "piggy", tag: "On track", t: `${MN[+now.slice(5) - 1]} heads for ${money(f.expense)}`, s: `About the same as a typical month (${money(avg)}, the middle of the last ${past.length}).`, at: 'data-ins="trends"' }
      : { cls: dd > 0 ? "bad" : "good", ic: dd > 0 ? "up" : "down", tag: dd > 0 ? "Higher" : "Lower", t: `Spending ${Math.abs(dd).toFixed(0)}% ${dd > 0 ? "above" : "below"} usual`, s: `${MN[+now.slice(5) - 1]} heads for ${money(f.expense)} (so far + still due); a typical month is ${money(avg)}. Property payments are left out.`, at: 'data-ins="trends"' });
  }
  {
    const p3 = lastMonths(d, 3, addM(now, -1)).map((ym) => mfigI(d, ym));
    let best: { k: string; v: number; a: number; d: number } | null = null;
    for (const [k, v] of f.byCat) { if (k === "cardopen" || k === "repay" || k === "none") continue; const a = p3.reduce((s, x) => s + (x.byCat.get(k) || 0), 0) / 3, dd = v - a; if (dd > Math.max(200000, a * .3) && (!best || dd > best.d)) best = { k, v, a, d: dd }; }
    if (best) out.push({ cls: "warn", ic: "up", tag: "Category jump", t: `${catLbl(d, best.k)}: ${money(best.v)}`, s: best.a < 100 ? `New this month: nothing in this category in the last 3 months.` : `${money(best.d)} more than your 3-month average of ${money(best.a)}.`, at: 'data-ins="trends"' });
  }
  for (const x of limitRows(d, now).filter((x) => x.p >= 80).slice(0, 2)) out.push({ cls: x.p > 100 ? "bad" : "warn", ic: "alert", tag: x.p > 100 ? "Over limit" : "Near limit", t: `${x.c.name}: ${x.p.toFixed(0)}% of limit`, s: `${money(x.sp)} of ${money(x.lim)} this month${x.p > 100 ? `, over by ${money(x.sp - x.lim)}` : ""}.`, at: 'data-ins="month"' });
  { const hh = nwHistory(d); if (hh.length >= 2) { const a = hh[hh.length - 2]!, b = hh[hh.length - 1]!, dd = b.total - a.total; if (Math.abs(dd) > 100000) out.push({ cls: dd >= 0 ? "good" : "bad", ic: dd >= 0 ? "up" : "down", tag: "Net worth", t: `${dd >= 0 ? "Up" : "Down"} ${money(Math.abs(dd))} since ${MN[+a.ym.slice(5) - 1]}`, s: `Heading for ${money(b.total)} at month-end${a.est ? " (last month is estimated)" : ""}.`, at: 'data-acct="overview"' }); } }
  { const lm = mfigI(d, addM(now, -1)), li = incOf(lm); if (li > 50) { const r = (li - lm.expense) / li * 100; out.push({ cls: r >= 20 ? "good" : r < 0 ? "bad" : "", ic: "piggy", tag: "Savings rate", t: `You kept ${r.toFixed(0)}% of ${MN[+addM(now, -1).slice(5) - 1]}'s income`, s: `Income ${money(li)}, spent ${money(lm.expense)}. Investing counts as saving.`, at: 'data-ins="trends"' }); } }
  { const Rp = findRepeats(d, h.pref<string[]>("repIgnore", [])); if (Rp.length) out.push({ cls: "", ic: "repeat", tag: "Repeat payments", t: `${Rp.length} regular payment${Rp.length === 1 ? "" : "s"} not in your plan`, s: `${esc(Rp.slice(0, 2).map((r) => r.name).join(", "))}${Rp.length > 2 ? "…" : ""} · about ${money(Rp.reduce((a, r) => a + r.monthly, 0))} a month.`, at: 'data-ptgo="regular"' }); }
  for (const g of d.live<Rec & { name?: string; target?: Paise; by?: YM }>("goals")) { const x = goalSum(d, g); if (x.need > 50 && x.monthsLeft > 0) { out.push({ cls: "", ic: "target", tag: "Goal", t: `${g.name}: ${x.pct.toFixed(0)}% there`, s: `Put aside ${money(x.need)} a month to reach ${money(num(g.target))} by ${mShort(g.by!)}.`, at: 'data-ptgo="goals"' }); break; } }
  return out.slice(0, 5);
}
function insightCards(d: MoneyData, st: HomeState, h: PageHost): string {
  const I = smartInsights(d, h);
  if (!I.length) return "";
  if (!st.insOpen) return `<button type="button" class="insfold" data-insopen="1"><span><b>Insights</b> · ${I.length}</span><span class="mut">${esc(I.map((x) => x.tag).slice(0, 3).join(" · "))} ›</span></button>`;
  return `<div class="sh"><h3 aria-level="2">Insights</h3><button class="lnk" type="button" data-insopen="1">Hide</button>${aiOn() ? `<button class="lnk" type="button" data-go="advisor">Ask your advisor ›</button>` : ""}</div><div class="icards">${I.map((x) => `<button class="icard ${x.cls}" type="button" ${x.at}><span class="ii">${IC[x.ic]}</span><span><span class="itag">${x.tag}</span><div class="it">${x.t}</div><div class="is">${x.s}</div></span></button>`).join("")}</div>`;
}

/** The main account today and at month-end: what's still coming in and going out this month. */
export function mainFigures(d: MoneyData): { name: string; cb: Paise; inS: Paise; outS: Paise; end: Paise; back: Paise; intIn: Paise; later: Paise; early: Paise } | null {
  const m = mainAcc(d);
  if (!m) return null;
  const cur = forecast(d, 1).months[0]!, bal = balances(d);
  // today's balance leaves out entries dated after today; those dated later this month still count by month-end, and
  // income in early for next month (a salary on the 29th) doesn't (owner's choice, 29 Dec 2026)
  const cbToday = balancesToday(d).get(m.id) ?? 0, later = (balances(d, lastDay(ymOf(d.today))).get(m.id) ?? 0) - cbToday, early = earlyIn(d, m.id, ymOf(d.today));
  const on = (id?: string | null): boolean => !id || id === m.id, isIn = (r: Row): boolean => r.type === "income" || (r.type === "transfer" && r.toAccountId === m.id);
  const pend = (cur.rows as Row[]).filter((r) => !r.paid && (r.type === "transfer" ? (r.accountId === m.id) !== (r.toAccountId === m.id) && (r.accountId === m.id || r.toAccountId === m.id) : on(r.accountId))), cb = bal.get(m.id) || 0;
  // the reserve's set-aside this month, less what it nets off (that money stays in the main account for the card bills)
  const ra = reserveAcc(d), msa = monthSetAside(d), sa = ra ? (msa && msa.from.id === m.id ? msa.reserve : reserveState(d).setAside) : 0;
  // parked bills paid from the reserve's account leave the main account for good (7 Dec 2026); those it pays itself come back
  // (12 Dec 2026: what's left to park is net of money already parked and spare; only the part for the main account's own
  // bills comes back, so the rest is what leaves: counting the reserve account's bills in full counted the spare twice)
  const pk = msa?.park ? msa.bills - Math.min(msa.bills, [...msa.park.cards, ...msa.park.budgets].filter((c) => c.acc === m.id).reduce((x, c) => x + c.amt, 0)) : 0;
  // and money already parked for bills the main account pays comes back for them (8 Dec 2026: it was counted out twice)
  const back = parkComingBack(d);
  const saOut = ra && ra.id !== m.id ? sa + pk : 0, saIn = ra && ra.id === m.id ? sa : 0;
  const inS = pend.filter(isIn).reduce((x, r) => x + num(r.amount), 0) + saIn + back, outS = pend.filter((r) => !isIn(r)).reduce((x, r) => x + num(r.amount), 0) + saOut;
  const intIn = pend.filter((r) => r.src === "i").reduce((x, r) => x + num(r.amount), 0);
  return { name: String(m.name), cb: cbToday, inS, outS, end: cbToday + later + inS - outS - early, back, intIn, later, early };
}
/** The hero's tap-through (11 Dec 2026): how today's balance becomes the month-end one. */
export function heroSheet(d: MoneyData): void {
  const f = mainFigures(d);
  if (!f) return;
  const { cb, inS, outS, end, back, intIn, later, early } = f, pk = parkAcc(d)?.name ?? "", nxt = mLabel(addM(ymOf(d.today), 1)).split(" ")[0];
  const row = (k: string, v: string, c = ""): string => `<div class="row"><div class="main"><div class="t">${k}</div></div><b class="${c}">${v}</b></div>`;
  openSheet(`${esc(f.name)} this month`, `<div class="list heroflow">
      ${row("Balance today", money(cb))}${Math.abs(later) >= 100 ? row("Entered for later this month", `${later < 0 ? "−" : "+"}${money(Math.abs(later))}`, later > 0 ? "in" : "") : ""}${row("Coming in", `+${money(inS - back - intIn)}`, "in")}${intIn >= 100 ? row("Interest (estimate)", `+${money(intIn)}`, "in") : ""}${back > 50 ? row(`Back from ${esc(pk)}`, `+${money(back)}`, "in") : ""}
      ${row("Still due", `−${money(outS)}`)}${early >= 100 ? row(`In early for ${nxt}`, `−${money(early)}`) : ""}${row("Month-end balance", money(end), end < -50 ? "neg" : "")}</div>
    ${early >= 100 ? `<p class="note">${money(early)} came in early for ${nxt} (a salary paid before the 1st). It's in your bank now, and counts as ${nxt}'s income.</p>` : ""}
    ${back > 50 ? `<p class="note">If the ${money(back)} stays in ${esc(pk)}, the month ends at ${money(end - back)}.</p>` : ""}
    <div class="btns"><button class="btn" type="button" id="hfOk">Done</button></div>`, (s) => { s.querySelector<HTMLElement>("#hfOk")!.onclick = closeModal; });
}
/** For the Dashboard: the main account, month-end, what to pay by Tuesday, and this month's spending. */
export function moneySummary(d: MoneyData): { name: string; cb: Paise; end: Paise; tue: Day; isTue: boolean; n: number; tot: Paise; spent: Paise; sa: string } | null {
  const f = mainFigures(d);
  if (!f) return null;
  const td = d.today, T = payTue(d), end = addDays(T, 6);
  const pay = obligations(d, 21).filter((o) => !o.auto && o.type !== "income" && o.type !== "investment" && !o.budget && o.date <= end);
  const m = monthSetAside(d), pk = parkedToday(d);
  const pp = m?.park ? parkPick(m) : null;
  const sa = m?.park && pp ? (m.park.more ? `Park ${rs0(pp.total)} more in ${m.to.name} · ${[...m.park.cards, ...m.park.budgets].filter((l) => pp.lines.includes(l)).map((l) => l.name.replace(/ bill$/, "")).join(", ")}`
      : `Park in ${m.to.name} ${rs0(pp.total)} · Bills ${rs0(pp.bills)} · Reserve ${rs0(pp.reserveOn ? pp.reserve : 0)}`)
    : m ? (m.total > 50 ? `Set aside for ${MN[+m.ym.slice(5) - 1]} · ${m.from.name} → ${m.to.name} ${rs0(m.total)}` : `Set aside for ${MN[+m.ym.slice(5) - 1]} · nothing to move, mark it done`)
    : pk ? `✓ Parked ${rs0(pk.amt)} in ${pk.to} · today` : "";
  return { sa, name: f.name, cb: f.cb, end: f.end, tue: T, isTue: T === td, n: pay.length, tot: pay.reduce((x, o) => x + o.amount, 0), spent: d.live<Tx & { hist?: boolean }>("txns").filter((t) => t.type === "expense" && !t.hist && ymOf(t.date ?? "") === ymOf(td)).reduce((x, t) => x + num(t.amount), 0) };
}

/** The whole page. */
export function homeParts(d: MoneyData, st: HomeState, h: PageHost): Record<"first" | "adv" | "pay" | "setAside" | "short" | "invest" | "renew" | "hero" | "needs" | "ins" | "recent", string> {
  const now = ymOf(d.today), cur = forecast(d, 1).months[0]!, m = mainAcc(d), bal = balances(d);
  const first = !d.live("txns").length && !d.live("recurring").length && !d.live("loans").length;
  let hero = "";
  if (m) {
    const { cb, inS, outS, end, back, intIn } = mainFigures(d)!;
    // simpler (approved mockup, 11 Dec 2026): today's balance, and one line for the month's end; the rest on a tap
    void inS; void outS; void back; void intIn;
    hero = `<div class="hero"><div class="lbl">${esc(m.name)} balance today <button class="chg" type="button" id="pickMain">Change</button></div><div class="big">${money(cb)}</div>
      <button class="heroend${end < -50 ? " bad" : ""}" type="button" id="heroMore"><b>${end < -50 ? `Short by ${rs0(-end)}` : "On track"} · ${rs0(end)} at month end</b><span aria-hidden="true">›</span></button></div>`;
  }
  const need = needsYou(d), shown = need.slice(0, 4);
  const needs = `<div class="sh"><h3 aria-level="2">To confirm &amp; budgets</h3>${need.length > 4 ? `<button class="lnk" type="button" data-go="plan">See all ${need.length} ›</button>` : ""}</div>
    <div class="list">${shown.length ? shown.map((x) => `<div class="need"><div class="main"><div class="t">${esc(x.t)}</div><div class="s">${esc(x.s)}</div></div><div class="side"><div class="amt">${money(x.a)}</div><div class="acts">${x.act}</div></div></div>`).join("") : '<div class="empty">Nothing needs you right now.</div>'}</div>`;

  const recent = d.live<Tx>("txns").filter((t) => t.type !== "carry" && !isDailyInt(t as Tx & { auto?: string })).sort((a, b) => newerFirst(String(a.date), String(b.date)) || num(b.updatedAt) - num(a.updatedAt)).slice(0, 3);
  const recentH = `<div class="sh"><h3 aria-level="2">Recent</h3><button class="lnk" type="button" data-go="activity">All ›</button></div>
    <div class="list">${recent.length ? recent.map((t) => txLine(d, t, { f: { type: "all", cat: "", acc: "", tag: "", period: "month", from: "", to: "", q: "" }, month: now })).join("") : '<div class="empty">No transactions yet. Tap Add to record one.</div>'}</div>`;
  void expenseTree; void CC; void short;
  return {
    first: startShown() ? startList(d) : first ? `<div class="banner" style="margin-top:6px"><b>Start here.</b> Add your bank accounts and cards in Accounts › Banks &amp; cards, your salary, SIPs and bills in Plan › Regular, loans in Accounts › Loans, then record spending with Add.</div>` : "",
    adv: aiOn() ? advButton(d) : "", pay: setAsideCard(d) + payTueCard(d, st), setAside: setAsideCard(d), short: shortAlert(d), invest: investCard(d), renew: renewalsSoon(d), hero, needs, ins: insightCards(d, st, h), recent: recentH,
  };
}
/** The Overview (Calm): the balance first, then what to pay, move and put aside this week, what needs you, this
 *  month's investments and renewals, insights and recent; the advisor last. Same parts as the planner's. */
export function homeHtml(d: MoneyData, st: HomeState, h: PageHost): string {
  if (sunOn()) return sunOverview(d, st, h);
  const p = homeParts(d, st, h);
  return `${p.first}<div class="cols"><div>${p.hero}${p.pay}${p.short}${p.needs}${p.invest}${p.renew}</div><div>${p.ins}${p.recent}${p.adv}</div></div>`;
}

export const homePage: Page = {
  html(d, h) { return homeHtml(d, h.state() as unknown as HomeState, h); },
  // the Money self-check (8 Dec 2026), once a day on this device: reports to Admin › Errors, changes nothing here
  after(_root, h) { advAuto(h); void import("./parkcheck.ts").then(async (c) => c.parkSelfCheck(h.data(), (await import("../../../core/errlog.ts")).report)).catch(() => {}); },
  act(el, h, redraw) {
    const S = h.state() as unknown as HomeState & { planTab?: string }, x = el.dataset;
    if (x.ptnext !== undefined) { S.ptNext = !S.ptNext; return redraw(); }
    if (x.insopen !== undefined) { S.insOpen = !S.insOpen; return redraw(); }
    if (x.go !== undefined && ["activity", "accounts", "plan"].includes(x.go)) return h.go(x.go);
    if (x.ptgo !== undefined) { S.planTab = x.ptgo; return h.go("plan"); }
    return false;
  },
};
