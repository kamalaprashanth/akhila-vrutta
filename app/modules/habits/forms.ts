/** Habits' sheets (Money's sheet kit, so they look and work the same). */
import { guess, ownLine } from "../../sun/own.ts";
import { html, raw } from "../../core/dom.ts";
import { isNative } from "../../core/native.ts";
import { askConfirm, closeModal, field, openSheet, toast, val } from "../../core/ui.ts";
import {
  active, addDays, dayLabel, dayOps, DN, dow, forAllDays, fromToday, habitsOf, HABITS, ICON_NAME, ICONS, LOG, logOn, logsOf, nextDays, NTH, nudgeTime, OFF_MAX, offTill, PREFS, ruleOf, ruleOn, sameRule, slotsOn, STARTERS,
  streak, valueOn, WHY_OFF, type Day, type DayPick, type Habit, type Kind, type Repeat,
} from "./data.ts";
import { hbWrite, reader, slotChips, timeLabel, today, toggleSlot } from "./index.ts";

const uid = (): string => "hb" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const $ = <T extends HTMLElement = HTMLElement>(s: HTMLElement, id: string): T => s.querySelector<T>("#" + id)!;
const KINDS: [Kind, string][] = [["check", "Done / not"], ["amount", "Amount"], ["weekly", "So many times"], ["avoid", "Avoid"]];
const OFTEN: [string, string, string][] = [["day", "Every day", ""], ["week", "Some days of the week", "Mon, Wed, Fri"], ["month", "Some days of the month", "1st, 15th, last day"], ["nth", "A weekday in the month", "Second Saturday"], ["year", "Days of the year", "14 Aug, 26 Jan"], ["every", "Every few days", "Every 3 days"], ["cycle", "Days on, days off", "5 on, 2 off"]];
const whole = (s: string): number => { const n = Math.round(Number(s)); return Number.isFinite(n) ? n : 0; };

/* ---------- add or change a habit ---------- */
export function habitForm(id?: string): void {
  const r = reader(), h = id ? r.get<Habit>(HABITS, id) : undefined, t = today();
  const hasLog = !!h && r.all<{ h: string; deleted?: boolean } & { id: string }>(LOG).some((l) => l.h === h.id && !l.deleted);
  let kind: Kind = h?.kind ?? "check", icon = h?.icon ?? ICONS[0]!;
  const days = new Set<number>(h?.days?.length ? h.days : [0, 1, 2, 3, 4, 5, 6]);
  const rp = h?.repeat, mdays = new Set<number>(rp?.k === "month" ? rp.days : [1]), dates = new Set<string>(rp?.k === "year" ? rp.dates : []);
  let often: string = rp ? rp.k : h?.days?.length ? "week" : "day", mlast = rp?.k === "month" && !!rp.last;
  const wkOf = (n: number): string => `${String(n)}×`;
  openSheet(h ? h.name : "New habit", html`${raw(ownLine(HABITS, h, h?.name ?? "", guess(h?.name ?? "", "🪷")))}${raw(field(["hbname", "Name", "text", { value: h?.name, ph: "e.g. Walk 30 min, Surya namaskara, No sugar" }]))}
    <div class="f"><label>Kind${hasLog ? " (can't change once ticked)" : ""}</label><div class="hbkinds" id="hbKinds">${raw(KINDS.map(([k, l]) => html`<button type="button" data-kind="${k}" ${hasLog && k !== kind ? "disabled" : ""}>${l}</button>`).join(""))}</div><div class="hint" id="hbKindHint"></div></div>
    <div class="grid2" id="hbAmt">${raw(field(["hbtarget", "Target a day", "number", { value: h?.kind === "amount" ? h.target : 8 }]))}${raw(field(["hbunit", "Unit", "text", { value: h?.unit ?? "glasses", ph: "glasses, steps, minutes" }]))}</div>
    <div class="grid2" id="hbWk">${raw(field(["hbtimes", "How many times", "select", { value: String(h?.kind === "weekly" ? h.target : 3), options: Array.from({ length: 60 }, (_, i) => [String(i + 1), wkOf(i + 1)]) }]))}${raw(field(["hbper", "In a", "select", { value: h?.per ?? "week", options: [["week", "Week"], ["month", "Month"], ["year", "Year"]] }]))}</div>
    <div class="f" id="hbGoalBox"><label class="opt hbopt"><input type="checkbox" id="hbGoalOn" ${h?.goal ? "checked" : ""}><div><b>For a set number of days</b><span>Every day until it's done that many days. A missed day moves the finish on.</span></div></label>
      <div id="hbGoalN">${raw(field(["hbgoal", "Number of days", "number", { value: h?.goal ?? 40 }]))}</div></div>
    <div class="f" id="hbDays"><label>How often</label><div class="hbofts" role="group" aria-label="How often">${raw(OFTEN.map(([k, l, eg]) => html`<button type="button" data-oft="${k}"><i></i><span>${l}${raw(eg ? html`<small>${eg}</small>` : "")}</span></button>`).join(""))}</div>
      <div id="oftMonth" hidden><div class="hblab">Which days</div><div class="hbmdays">${raw(Array.from({ length: 31 }, (_, i) => html`<button type="button" data-md="${String(i + 1)}" aria-label="Day ${String(i + 1)}">${String(i + 1)}</button>`).join(""))}<button type="button" class="wide" data-md="last">Last day</button></div><div class="hint">A month without the 29th, 30th or 31st leaves that one out. For month ends, use Last day.</div></div>
      <div class="grid2" id="oftNth" hidden>${raw(field(["nthn", "Which one", "select", { value: String(rp?.k === "nth" ? rp.n : 2), options: NTH.map(([n, l]) => [String(n), l]) }]))}${raw(field(["nthd", "Day", "select", { value: String(rp?.k === "nth" ? rp.dow : 5), options: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((x, i) => [String(i), x]) }]))}</div>
      <div id="oftYear" hidden><div class="hblab">Dates</div><div class="hbpick" id="yDates"></div><div class="hbyadd">${raw(field(["ydate", "Add a date (its year doesn't matter)", "date", { value: "" }]))}<button type="button" class="btn" id="yAdd">Add</button></div></div>
      <div class="grid2" id="oftEvery" hidden>${raw(field(["evn", "Every how many days", "number", { value: rp?.k === "every" ? rp.n : 3 }]))}${raw(field(["evfrom", "Counted from", "date", { value: rp?.k === "every" ? rp.from : t }]))}</div>
      <div id="oftCycle" hidden><div class="grid2">${raw(field(["cyon", "Days on", "number", { value: rp?.k === "cycle" ? rp.on : 5 }]))}${raw(field(["cyoff", "Days off", "number", { value: rp?.k === "cycle" ? rp.off : 2 }]))}</div>${raw(field(["cyfrom", "Counted from", "date", { value: rp?.k === "cycle" ? rp.from : t }]))}</div>
      <div class="hbdows" id="oftWeek">${raw(DN.map((n, i) => html`<button type="button" data-dow="${String(i)}" aria-label="${n}">${n.slice(0, 1)}</button>`).join(""))}</div>
      <label class="opt hbopt" id="lateBox"><input type="checkbox" id="hbLate" ${h?.late ? "checked" : ""}><div><b>Can be done late</b><span>A missed one waits, until the next is due</span></div></label>
      <p class="note" id="hbNext" aria-live="polite"></p></div>
    <div class="f"><label>Icon</label><div class="hbicons">${raw(ICONS.map((e) => html`<button type="button" data-icon="${e}" aria-label="${ICON_NAME[e] ?? "Icon"}">${e}</button>`).join(""))}</div></div>
    ${raw(h ? "" : field(["hbstart", "Starts", "date", { value: t }]))}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button>${raw(h ? '<button class="btn danger" id="dl" type="button">Delete</button>' : "")}</div>`, (s) => {
    /** The rule as the form has it now, or what's missing. */
    const repeatNow = (): Repeat | string | undefined => {
      const from = (id: string): string => val(id) || t, n = (id: string): number => whole(val(id));
      if (often === "month") return mdays.size || mlast ? { k: "month", days: [...mdays].sort((a, b) => a - b), ...(mlast ? { last: true as const } : {}) } : "Pick at least one day of the month.";
      if (often === "nth") return { k: "nth", n: Number(val("nthn")), dow: Number(val("nthd")) };
      if (often === "year") return dates.size ? { k: "year", dates: [...dates].sort() } : "Add at least one date.";
      if (often === "every") return n("evn") >= 2 && n("evn") <= 365 ? { k: "every", n: n("evn"), from: from("evfrom") } : "Every how many days: 2 to 365.";
      if (often === "cycle") return n("cyon") >= 1 && n("cyoff") >= 1 && n("cyon") + n("cyoff") <= 365 ? { k: "cycle", on: n("cyon"), off: n("cyoff"), from: from("cyfrom") } : "Days on and days off: 1 or more each.";
      return undefined;
    };
    const soon = (): void => {
      const rep = repeatNow(), start = h?.start ?? (val("hbstart") || t), box = $(s, "hbNext");
      if (typeof rep === "string") { box.textContent = rep; return; }
      const x = { id: "", name: "", kind, start: start > t ? start : t, ...(rep ? { repeat: rep } : often === "week" && days.size < 7 ? { days: [...days] } : {}) } as Habit;
      box.textContent = often === "day" ? "" : `Next: ${nextDays(x, x.start, 3).map((d) => `${DN[dow(d)]!} ${dayLabel(d, t)}`).join(", ")}`;
    };
    const paint = (): void => {
      s.querySelectorAll<HTMLButtonElement>("[data-oft]").forEach((b) => { const on = b.dataset.oft === often; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
      s.querySelectorAll<HTMLButtonElement>("[data-md]").forEach((b) => { const on = b.dataset.md === "last" ? mlast : mdays.has(+b.dataset.md!); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
      for (const [k, id] of [["week", "oftWeek"], ["month", "oftMonth"], ["nth", "oftNth"], ["year", "oftYear"], ["every", "oftEvery"], ["cycle", "oftCycle"]] as const) $(s, id).hidden = often !== k;
      $(s, "lateBox").hidden = often === "day";
      $(s, "yDates").innerHTML = [...dates].sort().map((x) => html`<button type="button" class="btn on" data-ydel="${x}" aria-label="Take off ${dayLabel(`2024-${x}`, "2024-01-01")}">${dayLabel(`2024-${x}`, "2024-01-01")} ✕</button>`).join("");
      soon();
      s.querySelectorAll<HTMLButtonElement>("[data-kind]").forEach((b) => { b.classList.toggle("on", b.dataset.kind === kind); b.setAttribute("aria-pressed", String(b.dataset.kind === kind)); });
      s.querySelectorAll<HTMLButtonElement>("[data-dow]").forEach((b) => { const on = days.has(+b.dataset.dow!); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
      s.querySelectorAll<HTMLButtonElement>("[data-icon]").forEach((b) => b.classList.toggle("on", b.dataset.icon === icon));
      const goalOk = kind === "check" || kind === "amount", goal = goalOk && $<HTMLInputElement>(s, "hbGoalOn").checked;
      $(s, "hbAmt").hidden = kind !== "amount";
      $(s, "hbWk").hidden = kind !== "weekly";
      $(s, "hbGoalBox").hidden = !goalOk;
      $(s, "hbGoalN").hidden = !goal;
      $(s, "hbDays").hidden = !goalOk || goal;
      $(s, "hbKindHint").textContent = { check: "Tick it on the days you do it.", amount: "Count up to a target each day, like 8 glasses of water.", weekly: "A number of times each week, month or year, on any days.", avoid: "Every day counts as clean unless you mark a slip." }[kind];
    };
    s.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-kind],[data-dow],[data-icon],[data-oft],[data-md],[data-ydel],#yAdd,#hbGoalOn");
      if (!b || b.disabled) return;
      if (b.dataset.kind) kind = b.dataset.kind as Kind;
      if (b.dataset.dow) { const n = +b.dataset.dow; if (days.has(n)) { if (days.size > 1) days.delete(n); } else days.add(n); }
      if (b.dataset.icon) icon = b.dataset.icon;
      if (b.dataset.oft) { often = b.dataset.oft; if (often === "week" && days.size === 7) for (const x of [1, 3, 5, 6]) days.delete(x); }
      if (b.dataset.md === "last") mlast = !mlast; else if (b.dataset.md) { const n = +b.dataset.md; if (mdays.has(n)) mdays.delete(n); else mdays.add(n); }
      if (b.dataset.ydel) dates.delete(b.dataset.ydel);
      if (b.id === "yAdd") { const x = val("ydate"); if (!/^\d{4}-\d\d-\d\d$/.test(x)) return toast("Pick a date to add."); dates.add(x.slice(5)); }
      paint();
    });
    s.addEventListener("input", (e) => { if ((e.target as HTMLElement).closest("#hbDays,#w_hbstart")) soon(); });
    paint();
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const name = val("hbname"); if (!name) return toast("Give it a name.");
      const o: Habit = { ...(h ?? { id: uid(), start: val("hbstart") || t, order: habitsOf(reader()).length }), name, icon, kind };
      delete o.target; delete o.unit; delete o.days; delete o.goal; delete o.repeat; delete o.late; delete o.per;
      if (kind === "amount") { const n = whole(val("hbtarget")); if (n < 1) return toast("Set a target, like 8."); o.target = n; o.unit = val("hbunit") || undefined; if (!o.unit) delete o.unit; }
      if (kind === "weekly") {
        const per = val("hbper"), n = whole(val("hbtimes")) || 3, top = per === "year" ? 60 : per === "month" ? 28 : 6;
        if (n > top) return toast(per === "month" ? "Up to 28 times a month." : "Up to 6 times a week. For every day, use Done / not.");
        o.target = n; if (per === "month" || per === "year") o.per = per;
      }
      const goalOn = (kind === "check" || kind === "amount") && $<HTMLInputElement>(s, "hbGoalOn").checked;
      if (goalOn) { const n = whole(val("hbgoal")); if (n < 2 || n > 1000) return toast("Number of days: 2 to 1000."); o.goal = n; if (h?.completed && n !== h.goal) delete o.completed; }
      else {
        delete o.completed;
        if (kind === "check" || kind === "amount") {
          const rep = repeatNow();
          if (typeof rep === "string") return toast(rep);
          if (rep) o.repeat = rep; else if (often === "week" && days.size < 7) o.days = [...days].sort();
          if ((o.repeat || o.days) && $<HTMLInputElement>(s, "hbLate").checked) o.late = true;
        }
      }
      const keep = (x: Habit): void => { closeModal(); hbWrite([{ c: HABITS, r: x }]); toast(h ? "Saved" : "Habit added"); };
      // a changed rule on a habit with days behind it: from today, or for all days (approved screen 13, 24 Dec 2026)
      if (h && h.start < t && (h.per ?? "") === (o.per ?? "") && !sameRule(h, o) && reader().all<{ id: string; h: string; d: Day; deleted?: boolean }>(LOG).some((l) => l.h === h.id && !l.deleted && l.d < t)) return ruleSheet(h, o, keep);
      keep(h && (h.per ?? "") === (o.per ?? "") && sameRule(h, o) ? o : forAllDays(o));
    };
    s.querySelector<HTMLElement>("#dl")?.addEventListener("click", () => askConfirm(`Delete "${h!.name}" and all its ticks? To keep its history, use Stop habit instead.`, "Delete", () => {
      const logs = reader().all<{ id: string; h: string }>(LOG).filter((l) => l.h === h!.id);
      hbWrite([{ c: HABITS, id: h!.id, r: null }, ...logs.map((l) => ({ c: LOG, id: l.id, r: null }))]);
      location.hash = "#/habits";
    }));
  });
}

/** The new target or days: from today on, or for all the days there have been. */
function ruleSheet(was: Habit, now: Habit, keep: (h: Habit) => void): void {
  const t = today(), L = logsOf(reader()), a = fromToday(was, now, t), b = forAllDays(now), unit = was.kind === "weekly" ? `${was.per ?? "week"}s` : "days";
  const row = (n: number): string => `${n} ${n === 1 ? unit.slice(0, -1) : unit} in a row`;
  const sa = streak(L, a, t), sb = streak(L, b, t);
  openSheet(`Changing ${was.name}`, html`<p class="note" style="margin-top:0">${row(streak(L, was, t))} so far. Which days should the change count for?</p>
    <div class="hbrules"><button type="button" class="btn pri" id="ruToday"><b>From today</b><span>Earlier days stay as they are: ${row(sa)}</span></button>
    <button type="button" class="btn" id="ruAll"><b>For all days</b><span>Earlier days are checked again: ${row(sb)}</span></button></div>
    <div class="btns"><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    $(s, "cx").onclick = closeModal;
    $(s, "ruToday").onclick = () => keep(a);
    $(s, "ruAll").onclick = () => keep(b);
  });
}

/* ---------- the usual ones ---------- */
export function starterSheet(): void {
  const have = new Set(habitsOf(reader()).map((h) => h.name.toLowerCase()));
  const opts = STARTERS.filter((x) => !have.has(x.name.toLowerCase()));
  const sub = (x: (typeof STARTERS)[number]): string => (x.kind === "amount" ? `${x.target} ${x.unit} a day` : x.kind === "weekly" ? `${x.target}× a week` : x.kind === "avoid" ? "to avoid" : "every day");
  openSheet("The usual habits", html`<p class="note" style="margin-top:0">Tick the ones you want. You can change them later.</p>
    ${raw(opts.map((x, i) => html`<label class="opt"><input type="checkbox" id="hs${String(i)}"><div><b>${x.icon ?? ""} ${x.name}</b><span>${sub(x)}</span></div></label>`).join(""))}
    <div class="btns"><button class="btn pri" id="sv" type="button">Add these</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const t = today(), n0 = habitsOf(reader()).length;
      const ops = opts.flatMap((x, i) => ($<HTMLInputElement>(s, `hs${i}`).checked ? [{ c: HABITS, r: { ...x, id: uid() + i, start: t, order: n0 + i } as Habit }] : []));
      if (!ops.length) return toast("Tick at least one.");
      closeModal(); hbWrite(ops); toast(`${ops.length} habit${ops.length === 1 ? "" : "s"} added`);
    };
  });
}

/* ---------- the evening nudge ---------- */
export function nudgeSheet(): void {
  const cur = nudgeTime(reader());
  openSheet("Evening nudge", html`<p class="note" style="margin-top:0">One reminder on the phone in the evening, only when something is left for that day. It says how many, never which.</p>
    <label class="opt"><input type="checkbox" id="nuOn" ${cur ? "checked" : ""}><div><b>Remind me</b><span>if anything's left for the day</span></div></label>
    ${raw(field(["nutime", "At", "time", { value: cur || "21:00" }]))}
    ${raw(isNative() ? "" : html`<p class="note">Reminders come on the Android app.</p>`)}
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const on = $<HTMLInputElement>(s, "nuOn").checked, at = val("nutime");
      if (on && !/^\d\d:\d\d$/.test(at)) return toast("Pick a time.");
      closeModal(); hbWrite([{ c: PREFS, r: { id: "prefs", nudge: on ? at : "" } }]);
      toast(on ? `Nudge at ${timeLabel(at)}` : "Nudge off");
    };
  });
}

/* ---------- one day ---------- */
/** A habit with times from Records: each its own tick (12 Dec 2026). */
export function amountSheet(h: Habit, d: Day): void {
    const draw = (s: HTMLElement): void => { s.querySelector("#slx")!.innerHTML = slotChips(h, slotsOn(reader(), h, d)); };
    openSheet(`${h.name} · ${dayLabel(d, today())}`, html`<div id="slx"></div><div class="btns"><button class="btn" id="cx" type="button">Done</button></div>`, (s) => {
      draw(s);
      $(s, "cx").onclick = closeModal;
      s.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-slot]"); if (b?.dataset.name) { toggleSlot(h, d, b.dataset.name); setTimeout(() => draw(s), 30); } });
    });
}

/** One day of a habit (approved screen 2, 24 Dec 2026): done, not done or a day off, with why and until when, for this habit
 *  or all of them, and a note. From a hold on the list, the calendar, or the habit's page. */
export function dayMenu(h: Habit, d: Day): void {
  if (h.slots?.length) return amountSheet(h, d);
  const r = reader(), t = today(), L = logsOf(r), was = logOn(r, h, d), off = !!was?.off, v = valueOn(L, h, d), st = streak(L, h, t);
  if (!active(h, d)) { toast(d < h.start ? `${h.name} starts on ${dayLabel(h.start, t)}.` : `${h.name} isn't going on then.`); return; }
  const amount = h.kind === "amount", tg = ruleOn(h, d).target ?? 1, avoid = h.kind === "avoid", coming = d > t;
  // for something to avoid, "done" in the records is a slip
  let as: DayPick["as"] = off ? "off" : v >= 1 ? "done" : "not", why = was?.off ?? WHY_OFF[0]!, until: "one" | "pick" = "one";
  const own = why && !WHY_OFF.includes(why) ? [why] : [], till = off ? offTill(L, h, d) : d;
  const names: [DayPick["as"], string][] = coming ? [["not", "As usual"], ["off", "Day off"]] : avoid ? [["not", "Kept away"], ["done", "Slipped"], ["off", "Day off"]] : amount ? [["done", "Count"], ["off", "Day off"], ["not", "None"]] : [["done", "Done"], ["off", "Day off"], ["not", "Not done"]];
  const chip = (a: string, x: string, l: string): string => html`<button type="button" class="btn" data-${raw(a)}="${x}">${l}</button>`;
  openSheet(`${h.name} · ${DN[dow(d)]!} ${dayLabel(d, t)}`, html`<p class="note" id="dNow" style="margin-top:0">Now: ${off ? `day off${till > d ? ` till ${dayLabel(till, t)}` : ""}` : coming ? "still to come" : amount ? `${v} of ${tg} ${h.unit ?? ""}` : names.find(([a]) => a === as)![1]}.${!avoid && st ? ` ${st} ${h.kind === "weekly" ? h.per ?? "week" : "day"}${st === 1 ? "" : "s"} in a row.` : ""}</p>
    <div class="hbpick" role="group" aria-label="This day" id="dAs">${raw(names.map(([a, l]) => chip("as", a, l)).join(""))}</div>
    <div id="dCount" hidden>${raw(field(["amt", `How many ${h.unit ?? ""} (target ${tg})`, "number", { value: v || "" }]))}</div>
    <div id="dOffBox" hidden><div class="hblab">Why</div><div class="hbpick" role="group" aria-label="Why">${raw([...WHY_OFF, ...own].map((x) => chip("why", x, x)).join(""))}</div>
      <div class="hblab">Until</div><div class="hbpick" role="group" aria-label="Until">${raw(chip("until", "one", "Only this day"))}${raw(chip("until", "pick", "Till a date"))}</div>
      <div id="dTill" hidden>${raw(field(["offtill", "Last day off", "date", { value: till > d ? till : addDays(d, 1) }]))}</div>
      <label class="opt hbopt"><input type="checkbox" id="dAll"><div><b>All my habits</b><span>For a trip. Not the ones with times from Records.</span></div></label></div>
    <div id="dBack" hidden><label class="opt hbopt"><input type="checkbox" id="dEnd" checked><div><b>End the days off after this one too</b><span>They go on till ${dayLabel(till, t)}.</span></div></label>
      <label class="opt hbopt"><input type="checkbox" id="dEndAll"><div><b>For all my habits</b><span>Back early from a trip</span></div></label></div>
    ${raw(field(["dnote", "Note (only if you want)", "text", { value: was?.note ?? "", ph: "A few words about the day" }]))}
    <p class="note" id="dSay" hidden>A day off keeps your days in a row and isn't counted in the score. It isn't counted as done either.</p>
    <div class="btns"><button class="btn pri" id="sv" type="button">Save</button><button class="btn" id="cx" type="button">Cancel</button></div>`, (s) => {
    $<HTMLInputElement>(s, "f_dnote").maxLength = 200;
    if (till > d) until = "pick";
    const paint = (): void => {
      const mark = (a: string, on: string): void => s.querySelectorAll<HTMLButtonElement>(`[data-${a}]`).forEach((b) => { const x = b.dataset[a] === on; b.classList.toggle("on", x); b.setAttribute("aria-pressed", String(x)); });
      mark("as", as); mark("why", why); mark("until", until);
      $(s, "dCount").hidden = !(amount && as === "done"); $(s, "dOffBox").hidden = $(s, "dSay").hidden = as !== "off";
      $(s, "dTill").hidden = until !== "pick"; $(s, "dBack").hidden = !(off && as !== "off" && till > d);
    };
    s.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-as],[data-why],[data-until]"); if (!b) return;
      if (b.dataset.as) as = b.dataset.as as DayPick["as"];
      if (b.dataset.why) why = b.dataset.why;
      if (b.dataset.until) until = b.dataset.until as typeof until;
      paint();
    });
    paint();
    $(s, "cx").onclick = closeModal;
    $(s, "sv").onclick = () => {
      const last = until === "pick" ? val("offtill") : d;
      if (as === "off" && (!/^\d{4}-\d\d-\d\d$/.test(last) || last < d)) return toast(`Pick a day from ${dayLabel(d, t)} on.`);
      if (as === "off" && last > addDays(d, OFF_MAX)) return toast(`Up to ${OFF_MAX} days at a time. For longer, use Stop habit.`);
      let n = 1;
      if (amount && as === "done") { n = whole(val("amt")); if (n < 0) return toast("A number from 0 up."); if (!n) as = "not"; }
      const p: DayPick = { as, v: n, note: val("dnote"), ...(as === "off" ? { why, until: last, all: $<HTMLInputElement>(s, "dAll").checked } : off && till > d && $<HTMLInputElement>(s, "dEnd").checked ? { endAfter: true, all: $<HTMLInputElement>(s, "dEndAll").checked } : {}) };
      const ops = dayOps(reader(), h, d, p);
      closeModal(); hbWrite(ops);
      if (as === "off") toast(last > d ? `Off till ${dayLabel(last, t)}` : "Day off");
    };
  });
}

/* ---------- a set number of days, done ---------- */
export function goalDoneSheet(h: Habit): void {
  openSheet(`🎉 ${h.goal} days`, html`<p>You've done <b>${h.name}</b> for ${String(h.goal)} days.</p><p class="note">Carry on as a daily habit (its days so far count towards the streak), or finish it here; it stays under Stopped or finished.</p>
    <div class="btns"><button class="btn pri" id="goOn" type="button">Carry on daily</button><button class="btn" id="goEnd" type="button">Finish</button></div>`, (s) => {
    $(s, "goOn").onclick = () => { const o: Habit = { ...h }; delete o.goal; delete o.completed; closeModal(); hbWrite([{ c: HABITS, r: o }]); toast(`${h.name} carries on every day`); };
    $(s, "goEnd").onclick = () => { closeModal(); hbWrite([{ c: HABITS, r: { ...h, completed: today() } }]); toast("Finished. Well done!"); };
  });
}
