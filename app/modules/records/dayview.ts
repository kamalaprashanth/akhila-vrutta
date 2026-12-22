/**
 * A name's Day / Week / Month (approved mockups, 22 Dec 2026): what was noted with times, on one timeline. Day: the
 * values as a line over your range, each heading's items as a lane of marks with amounts, then the list by time with
 * what's due, skipped or not noted, and plain facts ("12:55 · 1pm · 198 at 3pm, 2 h after"). Week and Month: the
 * average day: each planned check's average (lowest to highest) at its typical time, the typical times and amounts,
 * and how many checks were noted, skipped or not noted. Never advice; general words only.
 */
import { html, raw } from "../../core/dom.ts";
import { saveBlob } from "../../core/files.ts";
import { toast } from "../../core/ui.ts";
import {
  avgDay, dayLabel, dayOf, dayParts, dayRows, hm, mins, parseDay, takeOn, checkOn,
  type Day, type DayRow, type Field, type Head, type Item, type Reader, type RName,
} from "./data.ts";
import { textPdf } from "./pdf.ts";

export const dayView: { mode: "day" | "week" | "month"; at: Day } = { mode: "day", at: "" };
const addD = (d: Day, n: number): Day => { const x = parseDay(d); x.setDate(x.getDate() + n); return dayOf(x); };
const monday = (d: Day): Day => addD(d, -((parseDay(d).getDay() + 6) % 7));
const monthStart = (d: Day): Day => `${d.slice(0, 7)}-01`;
const monthEnd = (d: Day): Day => { const x = parseDay(monthStart(d)); x.setMonth(x.getMonth() + 1); x.setDate(0); return dayOf(x); };
const MN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function shiftDay(d: Day, mode: typeof dayView.mode, n: number): Day {
  if (mode === "day") return addD(d, n);
  if (mode === "week") return addD(monday(d), 7 * n);
  const x = parseDay(monthStart(d)); x.setMonth(x.getMonth() + n); return dayOf(x);
}
const span = (d: Day, mode: typeof dayView.mode): [Day, Day] => (mode === "week" ? [monday(d), addD(monday(d), 6)] : mode === "month" ? [monthStart(d), monthEnd(d)] : [d, d]);
const fmtN = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const COLORS = ["var(--accent)", "var(--pos)", "var(--warn)", "var(--muted)"];

/* ---------- the chart: a line for one value over the day's hours, and lanes of marks ---------- */
interface Mark { at: number; label: string; color: string; tip: string }
interface Pt { at: number; v: number; lo?: number; hi?: number; off?: boolean; label?: string }
function chart(pts: Pt[], f: Field | undefined, lanes: { title: string; marks: Mark[] }[], aria: string): string {
  const all = [...pts.map((p) => p.at), ...lanes.flatMap((l) => l.marks.map((m) => m.at))];
  if (!all.length) return "";
  const t0 = Math.min(6 * 60, Math.floor(Math.min(...all) / 60) * 60), t1 = Math.max(22 * 60, Math.ceil(Math.max(...all) / 60) * 60);
  const W = 360, L = 36, R = 10, x = (m: number): number => L + ((m - t0) / (t1 - t0)) * (W - L - R);
  const vals = pts.flatMap((p) => [p.v, p.lo ?? p.v, p.hi ?? p.v]), lo0 = Math.min(...vals, f?.lo ?? Infinity), hi0 = Math.max(...vals, f?.hi ?? -Infinity);
  const top = 14, bot = 130, vy = (v: number): number => (hi0 === lo0 ? (top + bot) / 2 : bot - ((v - lo0) / (hi0 - lo0)) * (bot - top));
  const laneY = (i: number): number => (pts.length ? bot : 0) + 34 + i * 40, H = (pts.length ? bot : 0) + 34 + lanes.length * 40 + 16;
  const band = pts.length && f?.lo != null && f.hi != null ? html`<rect x="${String(L)}" y="${vy(f.hi).toFixed(1)}" width="${String(W - L - R)}" height="${(vy(f.lo) - vy(f.hi)).toFixed(1)}" class="dvband"/>` : "";
  const ticks: string[] = []; for (let m = t0; m <= t1; m += 180) ticks.push(html`<text x="${x(m).toFixed(1)}" y="${String(H - 4)}" class="dvax" text-anchor="middle">${hm(m)}</text>`);
  const line = pts.length > 1 ? html`<polyline points="${pts.map((p) => `${x(p.at).toFixed(1)},${vy(p.v).toFixed(1)}`).join(" ")}" class="dvline"/>` : "";
  const rng = pts.filter((p) => p.lo != null && p.hi != null && p.hi !== p.lo).map((p) => html`<line x1="${x(p.at).toFixed(1)}" x2="${x(p.at).toFixed(1)}" y1="${vy(p.hi!).toFixed(1)}" y2="${vy(p.lo!).toFixed(1)}" class="dvrange"/>`).join("");
  const dots = pts.map((p) => html`<circle cx="${x(p.at).toFixed(1)}" cy="${vy(p.v).toFixed(1)}" r="5" class="dvdot${p.off ? " off" : ""}"/><text x="${x(p.at).toFixed(1)}" y="${(vy(p.v) + (vy(p.v) > bot - 14 ? -10 : 18)).toFixed(1)}" text-anchor="middle" class="dvval${p.off ? " off" : ""}">${fmtN(p.v)}${p.label ? ` ${p.label}` : ""}</text>`).join("");
  const ys = pts.length ? html`<text x="${String(L - 6)}" y="${(top + 4).toFixed(1)}" text-anchor="end" class="dvax">${fmtN(hi0)}</text><text x="${String(L - 6)}" y="${String(bot)}" text-anchor="end" class="dvax">${fmtN(lo0)}</text>` : "";
  const ln = lanes.map((l, i) => html`<text x="0" y="${(laneY(i) - 12).toFixed(1)}" class="dvlane">${l.title.slice(0, 14)}</text>${raw(l.marks.map((m) => html`<rect x="${(x(m.at) - 5).toFixed(1)}" y="${(laneY(i) - 6).toFixed(1)}" width="10" height="12" rx="2" style="fill:${m.color}"><title>${m.tip}</title></rect><text x="${x(m.at).toFixed(1)}" y="${(laneY(i) + 20).toFixed(1)}" text-anchor="middle" class="dvmk">${m.label}</text>`).join(""))}`).join("");
  return html`<svg class="dvchart" viewBox="0 0 ${String(W)} ${String(H)}" role="img" aria-label="${aria}">${raw(band)}${raw(ys)}${raw(pts.length ? html`<line x1="${String(L)}" x2="${String(W - R)}" y1="${String(bot + 12)}" y2="${String(bot + 12)}" class="dvbase"/>` : "")}${raw(rng)}${raw(line)}${raw(dots)}${raw(ln)}${raw(ticks.join(""))}</svg>`;
}

/** The headings items belong to, as lanes; each item its colour. */
function lanesOf(r: Reader, items: Item[]): { head: Head; items: Item[] }[] {
  const by = new Map<string, Item[]>();
  for (const x of items) { if (!by.has(x.head)) by.set(x.head, []); by.get(x.head)!.push(x); }
  return [...by].map(([h, xs]) => ({ head: r.get<Head>("rcHeads", h)!, items: xs })).filter((l) => !!l.head);
}
const colorOf = (items: Item[]): Map<string, string> => new Map(items.map((x, i) => [x.id, COLORS[i % COLORS.length]!]));
/** The value drawn as the line: the one with planned checks and the most readings. */
function mainField(r: Reader, fields: Field[], rows: { field?: string }[]): Field | undefined {
  return [...fields].sort((a, b) => Number(!!b.plan?.length) - Number(!!a.plan?.length) || rows.filter((x) => x.field === b.id).length - rows.filter((x) => x.field === a.id).length)[0];
}

/* ---------- plain facts: times and gaps, never advice ---------- */
function facts(r: Reader, fields: Field[], items: Item[], rows: DayRow[], d: Day): string[] {
  const out: string[] = [];
  for (const f of fields) for (const [sl, a] of Object.entries(f.after ?? {})) {
    const it = r.get<Item>("rcItems", a.item), tk = takeOn(r, a.item, a.slot, d), v = checkOn(r, f.id, sl, d);
    if (!it || !tk || tk.skip || mins(tk.at) == null) continue;
    const with0 = items.flatMap((x) => (x.with?.[a.slot]?.parts ?? []).map((p) => ({ x, p }))).filter(({ x }) => x.id === a.item).map(({ p }) => { const t2 = takeOn(r, p.item, p.slot, d); const i2 = r.get<Item>("rcItems", p.item); return t2 && !t2.skip && t2.at && i2 ? `${i2.label} ${hm(mins(t2.at)!)}` : ""; }).filter(Boolean);
    const head = `${a.slot}: ${[...with0, `${it.label} ${hm(mins(tk.at)!)}`].join(" · ")}`;
    out.push(!v ? `${head} · ${sl} not noted yet` : v.skip ? `${head} · ${sl} skipped (${v.skip})` : `${head} · ${String(v.v)}${f.unit ? ` ${f.unit}` : ""} at ${v.at ? hm(mins(v.at)!) : "—"}${v.at ? ` (${gap(mins(v.at)! - mins(tk.at)!)} after)` : ""}`);
  }
  // an extra value: what was noted in the 3 hours before it
  for (const x of rows.filter((z) => z.kind === "val" && z.slot === "Extra" && z.state === "done" && z.at != null)) {
    const prev = rows.filter((z) => z.kind === "take" && z.state === "done" && z.at != null && z.at <= x.at! && x.at! - z.at <= 180).pop();
    out.push(`Extra ${x.text} at ${hm(x.at!)}${prev ? ` · ${gap(x.at! - prev.at!)} after ${prev.label} (${prev.slot})` : ""}`);
  }
  return out;
}
const gap = (m: number): string => (m < 60 ? `${String(m)} min` : m % 60 ? `${String(Math.floor(m / 60))} h ${String(m % 60)} min` : `${String(m / 60)} h`);

/* ---------- the page ---------- */
export function dayPage(r: Reader, n: RName, t: Day): string {
  const { items, fields } = dayParts(r, n.id);
  const seg = html`<div class="seg dvseg" role="group" aria-label="Day, week or month">${raw((["day", "week", "month"] as const).map((m) => html`<button type="button" class="${dayView.mode === m ? "on" : ""}" data-dayv="${m}" aria-pressed="${String(dayView.mode === m)}">${m[0]!.toUpperCase()}${m.slice(1)}</button>`).join(""))}</div>`;
  if (!items.length && !fields.length) return html`${raw(seg)}<div class="card"><b>Nothing noted with times yet</b><p class="note">Set an item to "Note an amount each time" or give a value "Planned checks" (Edit on its heading). What you note then shows here by the hour.</p></div>`;
  if (!dayView.at || dayView.at > t) dayView.at = t;
  const [from, to] = span(dayView.at, dayView.mode), cols = colorOf(items), lanes = lanesOf(r, items);
  const title = dayView.mode === "day" ? `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][parseDay(from).getDay()]!} ${dayLabel(from, t)}` : dayView.mode === "week" ? `${dayLabel(from, t)} – ${dayLabel(to, t)}` : `${MN[+from.slice(5, 7) - 1]!} ${from.slice(0, 4)}`;
  const nav = html`<div class="dvnav"><button type="button" class="lnk" data-daygo="-1" aria-label="Before">‹</button><b>${title}</b><button type="button" class="lnk" data-daygo="1" aria-label="After" ${to >= t ? "disabled" : ""}>›</button></div>`;
  const tools = html`<div class="rcact"><button type="button" class="lnk" id="rcPast">Add a past day</button><button type="button" class="lnk" id="rcDayPdf">Save as PDF</button></div>`;
  if (dayView.mode === "day") {
    const d = from, rows = dayRows(r, n.id, d, t), f = mainField(r, fields, rows);
    const pts: Pt[] = rows.filter((x) => x.kind === "val" && x.field === f?.id && x.state === "done" && x.at != null && x.v != null && Number.isFinite(x.v)).map((x) => ({ at: x.at!, v: x.v!, off: !!x.off }));
    const ls = lanes.map((l) => ({ title: l.head.title, marks: rows.filter((x) => x.kind === "take" && x.state === "done" && x.at != null && l.items.some((i) => i.id === x.item)).map((x) => ({ at: x.at!, label: x.amt != null ? `${fmtN(x.amt)}${x.unit ? ` ${x.unit}` : ""}` : hm(x.at!), color: cols.get(x.item!)!, tip: `${x.label} · ${x.slot} · ${hm(x.at!)}` })) })).filter((l) => l.marks.length);
    const aria = `${title}: ${rows.filter((x) => x.state === "done" && x.at != null).map((x) => `${x.label} ${x.slot} ${x.text} at ${hm(x.at!)}`).join("; ")}`;
    const key = ls.length || pts.length ? html`<div class="dvkey">${raw(f && pts.length ? html`<span><i class="dot"></i>${f.label}</span>` : "")}${raw(items.filter((x) => rows.some((y) => y.item === x.id && y.state === "done")).map((x) => html`<span><i style="background:${cols.get(x.id)!}"></i>${x.label}</span>`).join(""))}${raw(f?.lo != null && f.hi != null && pts.length ? html`<span><i class="band"></i>your range</span>` : "")}</div>` : "";
    const list = rows.map((x) => {
      const tap = x.kind === "take" ? `data-note="${x.item!}|${x.slot}"` : `data-notecheck="${x.field!}|${x.slot === "Extra" ? "" : x.slot}"${x.state === "done" || x.state === "skip" ? ` data-vid="${x.id}"` : ""}`;
      const right = x.state === "done" ? html`<b class="${x.off ? "rcoff" : ""}">${x.text}${x.off === "hi" ? " ▲" : x.off === "lo" ? " ▼" : ""}</b>` : x.state === "skip" ? html`<span class="note">skipped${x.skip ? ` · ${x.skip.toLowerCase()}` : ""}</span>` : x.state === "missed" ? html`<span class="note"><i class="dvo" aria-hidden="true"></i>not noted</span>` : html`<span class="note">due</span>`;
      return html`<div class="row tap dvrow" ${raw(tap)} data-day="${d}" role="button" tabindex="0"><span class="dvt">${x.at != null ? hm(x.at) : ""}</span><div class="main"><div class="t">${x.slot === "Extra" ? x.label : x.slot}</div><div class="s">${x.slot === "Extra" ? "extra" : x.label}</div></div>${raw(right)}</div>`;
    }).join("");
    const fx = facts(r, fields, items, rows, d);
    return html`${raw(seg)}${raw(tools)}<div class="card dvcard">${raw(nav)}${raw(chart(pts, f, ls, aria))}${raw(key)}${raw(fx.length ? html`<div class="dvfacts">${raw(fx.map((l) => html`<p>${l}</p>`).join(""))}</div>` : "")}</div>
      ${raw(rows.length ? html`<div class="list">${raw(list)}</div>` : html`<p class="note">Nothing noted on this day.</p>`)}`;
  }
  // Week / Month: the average day
  const a = avgDay(r, n.id, from, to, t), f = mainField(r, fields, a.checks.filter((c) => c.n).map((c) => ({ field: c.field })));
  const mine = a.checks.filter((c) => c.field === f?.id && c.avg != null);
  const spread = (i: number, k: number): number => 7 * 60 + Math.round((i + 0.5) * ((15 * 60) / Math.max(1, k)));
  const pts: Pt[] = mine.map((c, i) => ({ at: c.at ?? spread(i, mine.length), v: c.avg!, lo: c.lo!, hi: c.hi!, off: !!(f && ((f.hi != null && c.avg! > f.hi) || (f.lo != null && c.avg! < f.lo))) }));
  const ls = lanes.map((l) => ({ title: l.head.title, marks: a.takes.filter((x) => x.at != null && x.n && l.items.some((i) => i.id === x.item)).map((x) => ({ at: x.at!, label: x.amt != null ? `${fmtN(x.amt)}${x.unit ? ` ${x.unit}` : ""}` : `~${hm(x.at!)}`, color: cols.get(x.item)!, tip: `${x.label} · ${x.slot}: usually ${hm(x.at!)}` })) })).filter((l) => l.marks.length);
  const takenN = a.takes.reduce((s, x) => s + x.n, 0), takenAll = a.takes.reduce((s, x) => s + x.n + x.missed + x.skipped, 0);
  const tiles = html`<div class="dvtiles"><div><span>Checks noted</span><b>${String(a.noted)} / ${String(a.planned)}</b></div><div><span>In your range</span><b>${a.inRange != null ? `${String(a.inRange)}%` : "—"}</b></div><div><span>Times noted</span><b>${String(takenN)} / ${String(takenAll)}</b></div></div>`;
  const aria = `Average day ${title}: ${mine.map((c) => `${c.slot} ${String(c.avg)} (${String(c.lo)} to ${String(c.hi)})`).join("; ")}`;
  const lines = a.checks.filter((c) => c.n || c.skipped || c.missed).map((c) => html`<div class="row"><div class="main"><div class="t">${c.slot}</div><div class="s">${c.label}${c.at != null ? ` · usually ${hm(c.at)}` : ""}</div></div><div class="dvavg">${raw(c.avg != null ? html`<b>${String(c.avg)}</b> <small>${c.lo === c.hi ? "" : `${String(c.lo)}–${String(c.hi)} · `}${String(c.n)} ${c.n === 1 ? "reading" : "readings"}</small>` : html`<span class="note">no readings</span>`)}${raw(c.skipped || c.missed ? html`<small class="note">${[c.skipped ? `${String(c.skipped)} skipped` : "", c.missed ? `${String(c.missed)} not noted` : ""].filter(Boolean).join(" · ")}</small>` : "")}</div></div>`).join("");
  const tk = a.takes.filter((x) => x.n || x.missed || x.skipped).map((x) => html`<div class="row"><div class="main"><div class="t">${x.slot}</div><div class="s">${x.label}${x.at != null ? ` · usually ${hm(x.at)}` : ""}</div></div><div class="dvavg">${raw(x.amt != null ? html`<b>${fmtN(x.amt)}</b> <small>${x.unit ?? ""}</small>` : html`<b>${String(x.n)}</b> <small>${x.n === 1 ? "time" : "times"}</small>`)}${raw(x.skipped || x.missed ? html`<small class="note">${[x.skipped ? `${String(x.skipped)} skipped` : "", x.missed ? `${String(x.missed)} not noted` : ""].filter(Boolean).join(" · ")}</small>` : "")}</div></div>`).join("");
  return html`${raw(seg)}${raw(tools)}${raw(tiles)}<div class="card dvcard">${raw(nav)}${raw(chart(pts, f, ls, aria))}<p class="note dvnote">Dot: the average · line: lowest to highest · times are the usual (middle) ones.</p></div>
    ${raw(lines ? html`<p class="rcsec">Checks</p><div class="list">${raw(lines)}</div>` : "")}${raw(tk ? html`<p class="rcsec">Times</p><div class="list">${raw(tk)}</div>` : "")}`;
}

/** The PDF of what's on screen: the day's list, or the average day's lines. */
export async function dayPdf(r: Reader, n: RName, t: Day): Promise<void> {
  const [from, to] = span(dayView.at || t, dayView.mode), lines: [string, string][] = [];
  if (dayView.mode === "day") {
    const rows = dayRows(r, n.id, from, t);
    for (const x of rows) lines.push([`${x.at != null ? `${hm(x.at)}  ` : ""}${x.slot === "Extra" ? x.label : `${x.slot} · ${x.label}`}`, x.state === "done" ? x.text : x.state === "skip" ? `skipped${x.skip ? ` (${x.skip})` : ""}` : x.state === "missed" ? "not noted" : "due"]);
    const { items, fields } = dayParts(r, n.id), fx = facts(r, fields, items, rows, from);
    if (fx.length) { lines.push(["", ""]); for (const l of fx) lines.push(["", l]); }
  } else {
    const a = avgDay(r, n.id, from, to, t);
    lines.push(["Checks noted", `${String(a.noted)} of ${String(a.planned)}`], ["In your range", a.inRange != null ? `${String(a.inRange)}%` : "—"], ["", ""]);
    for (const c of a.checks) lines.push([`${c.slot} · ${c.label}`, `${c.avg != null ? `average ${String(c.avg)} (${String(c.lo)}–${String(c.hi)}), ${String(c.n)} readings` : "no readings"}${c.at != null ? `, usually ${hm(c.at)}` : ""}${c.skipped ? `, ${String(c.skipped)} skipped` : ""}${c.missed ? `, ${String(c.missed)} not noted` : ""}`]);
    for (const x of a.takes) lines.push([`${x.slot} · ${x.label}`, `${String(x.n)} times${x.amt != null ? `, usually ${fmtN(x.amt)} ${x.unit ?? ""}` : ""}${x.at != null ? ` at ${hm(x.at)}` : ""}${x.skipped ? `, ${String(x.skipped)} skipped` : ""}${x.missed ? `, ${String(x.missed)} not noted` : ""}`]);
  }
  const what = dayView.mode === "day" ? dayLabel(from, "0000") : `${dayLabel(from, "0000")} to ${dayLabel(to, "0000")}`;
  const pdf = textPdf(`${n.name} · ${dayView.mode === "day" ? "Day" : dayView.mode === "week" ? "Week" : "Month"}`, what, lines);
  try { toast(await saveBlob(`${n.name} ${from}${to !== from ? ` to ${to}` : ""}.pdf`, "application/pdf", new Blob([pdf], { type: "application/pdf" }))); } catch (x) { toast(x instanceof Error ? x.message : String(x)); }
}
