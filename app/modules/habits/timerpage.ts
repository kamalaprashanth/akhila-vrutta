/** A habit's timer on the screen (approved screen 10, 25 Dec 2026): the ring, its sounds, and saving what was timed. */
import { html, raw } from "../../core/dom.ts";
import { ctx } from "../../core/app.ts";
import { field, toast } from "../../core/ui.ts";
import { HABITS, type Habit, type TimerSet } from "./data.ts";
import { hidden } from "./alerts.ts";
import { keepAwake, phoneTimer } from "./phone.ts";
import { clock, endsAt, face, firstSet, gone, inMinutes, over, pause, resume, saveRun, timedOn, whole, type Run } from "./timer.ts";
import { isNew } from "../../core/look.ts";
import { newTimer } from "../../orbit/habitpages.ts";
import { hbWrite, reader, today } from "./index.ts";

const KEY = "av.habitTimer";
let run: Run | null = null, read = false, loop = 0, beat = "", pick: { h: string; set: TimerSet } | null = null;
const load = (): Run | null => { if (!read) { read = true; try { const x = JSON.parse(localStorage.getItem(KEY) ?? "null") as Run | null; run = x && typeof x.h === "string" && typeof x.at === "number" ? x : null; } catch { run = null; } } return run; };
export const running = (): Run | null => load();
const habitOf = (id: string): Habit | undefined => { const h = reader().get<Habit>(HABITS, id); return h && !h.deleted ? h : undefined; };

function keep(x: Run | null): void {
  run = x; read = true;
  try { if (x) localStorage.setItem(KEY, JSON.stringify(x)); else localStorage.removeItem(KEY); } catch { /* private mode: this page only */ }
  const h = x && habitOf(x.h), hide = hidden(reader());
  phoneTimer(x ? endsAt(x) : 0, h && !hide ? `${h.name}: time's up` : "Time's up", "Open Akhila Vrutta to save it.");
  tick();
}

/* ---------- sounds: made here, so nothing is downloaded ---------- */
let au: AudioContext | null = null;
const wake = (): void => { try { au ??= new AudioContext(); if (au.state === "suspended") void au.resume(); } catch { /* no sound here */ } };
function beeps(n: number, hz = 880, gap = 0.32): void {
  try { navigator.vibrate?.(Array.from({ length: n * 2 - 1 }, (_, i) => (i % 2 ? 120 : 200))); } catch { /* not allowed */ }
  if (!au || au.state !== "running") return;
  for (let i = 0; i < n; i++) { const o = au.createOscillator(), g = au.createGain(), t = au.currentTime + i * gap; o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + gap * 0.75); o.connect(g).connect(au.destination); o.start(t); o.stop(t + gap); }
}

/** Saves what's been timed and puts the clock away. */
function finish(rang: boolean): void {
  const x = load(); if (!x || !ctx.store) return;
  const h = habitOf(x.h), now = Date.now(), end = over(x, now);
  keep(null);
  if (!h) return;
  const ops = saveRun(reader(), h, x, now), mins = Math.round(Math.min(gone(x, now), whole(x)) / 60000) || 1;
  if (!ops.length) return toast("Nothing saved: that was under half a minute.");
  if (rang) beeps(8, 990, 0.4);
  hbWrite(ops);
  const ticked = h.kind !== "steps" && !inMinutes(h) && (end || x.mode === "up");
  toast(`${h.name}: ${mins} minute${mins === 1 ? "" : "s"} saved${ticked ? ", and ticked" : end || inMinutes(h) ? "" : ". Not ticked yet."}`);
}
function tick(): void {
  clearInterval(loop); loop = 0;
  const x = load(); if (!x || x.paused) { keepAwake(false); paint(); return; }
  beat = face(x, Date.now()).beat;
  loop = window.setInterval(step, 250); step();
}
function step(): void {
  const x = load(); if (!x || x.paused) return;
  const now = Date.now();
  if (over(x, now)) { finish(true); return; }
  const f = face(x, now);
  if (f.beat !== beat) { beat = f.beat; beeps(f.beat.endsWith("r") ? 2 : 1, f.beat.endsWith("r") ? 660 : 990); }
  keepAwake(!!document.getElementById("tmFace"));
  paint();
}
function paint(): void {
  const x = load(); if (!x) return;
  const f = face(x, Date.now()), t = document.getElementById("tmTime");
  if (t && t.dataset.h === x.h) { const s = clock(f.secs); if (t.textContent !== s) t.textContent = s; document.getElementById("tmLabel")!.textContent = x.paused ? `Paused, ${f.label}` : f.label; document.getElementById("tmArc")!.setAttribute("stroke-dasharray", `${(f.part * 100).toFixed(2)} 100`); }
  document.querySelectorAll<HTMLElement>("[data-tmleft]").forEach((e) => { const s = clock(f.secs); if (e.textContent !== s) e.textContent = s; });
}
/** After unlocking: one that ended meanwhile is saved, one still going goes on. */
export function startTimer(): void { const x = load(); if (!x) return; document.addEventListener("pointerdown", wake, { once: true }); if (!habitOf(x.h) && ctx.store) { if (over(x, Date.now())) keep(null); return; } if (over(x, Date.now())) finish(false); else tick(); }

const LABEL: Record<TimerSet["mode"], string> = { up: "Stopwatch", down: "Countdown", rounds: "Intervals" };
export const timerLabel = (x: TimerSet): string => (x.mode === "down" ? `Countdown, ${x.min ?? 20} minutes` : x.mode === "up" ? "Stopwatch" : `Intervals, ${x.rounds ?? 8} rounds`);
export function timerPage(h: Habit): string {
  const x0 = load(), x = x0?.h === h.id ? x0 : null, other = x0 && !x ? habitOf(x0.h) : undefined, t = today(), had = timedOn(reader(), h, t);
  if (pick?.h === h.id && !x0) typed(); else if (pick?.h !== h.id) pick = { h: h.id, set: { ...firstSet(h, t) } };
  const s = x ?? pick.set, left: Run = { ...s, h: h.id, d: t, at: 0, held: 0, paused: true, had: s.mode === "down" && had < (s.min ?? 0) ? had : 0 }, f = face(x ?? left, Date.now());
  if (isNew()) return newTimer({ id: h.id, name: h.name, had: had ? `${had} minute${had === 1 ? "" : "s"} today` : "Nothing timed today", modes: (["down", "up", "rounds"] as const).map((m) => [m, LABEL[m], m === s.mode]), running: !!x, paused: !!x?.paused, time: clock(f.secs), label: x?.paused ? `Paused, ${f.label}` : f.label, part: f.part, other: other ? { id: other.id, name: other.name } : null, go: left.had ? "Go on" : "Start",
    fields: s.mode === "down" ? field(["tmmin", "Minutes", "number", { value: s.min ?? 20 }]) : s.mode === "rounds" ? field(["tmwork", "Work, seconds", "number", { value: s.work ?? 40 }]) + field(["tmrest", "Rest, seconds", "number", { value: s.rest ?? 20 }]) + field(["tmrounds", "Rounds", "number", { value: s.rounds ?? 8 }]) : "",
    foot: `Keeps the right time if you leave the app or the phone locks. ${s.mode === "up" ? "Finish now saves the minutes and ticks the habit." : h.kind === "steps" ? "At the end it rings and saves the minutes." : `At the end it rings and ${inMinutes(h) ? "saves the minutes" : "ticks the habit"}. Finish now saves only the minutes done.`}${s.mode === "rounds" ? " The beeps between rounds need this page open." : ""}` });
  return html`<div class="hbtitle"><div><h2>${h.name}</h2><div class="s">${had ? `${had} minute${had === 1 ? "" : "s"} today` : "Nothing timed today"}</div></div></div>
    <div class="card hbtm"><div class="hbpick" role="group" aria-label="Timer">${raw((["up", "down", "rounds"] as const).map((m) => html`<button type="button" class="btn ${m === s.mode ? "on" : ""}" data-tmode="${m}" aria-pressed="${String(m === s.mode)}" ${x ? "disabled" : ""}>${LABEL[m]}</button>`).join(""))}</div>
      <div class="tmring" id="tmFace"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle id="tmArc" class="arc" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="${(f.part * 100).toFixed(2)} 100"/></svg>
        <div><b id="tmTime" data-h="${h.id}" role="timer">${clock(f.secs)}</b><span id="tmLabel">${x?.paused ? `Paused, ${f.label}` : f.label}</span></div></div>
      ${raw(x ? html`<div class="hbtmb"><button type="button" class="btn pri" id="${x.paused ? "tmGo" : "tmPause"}">${x.paused ? "Resume" : "Pause"}</button><button type="button" class="btn" id="tmDone">Finish now</button></div><button type="button" class="lnk" id="tmDrop">Stop without saving</button>`
        : other ? html`<p class="note">${other.name} is being timed now. Finish that one first.</p><a class="btn" href="#/habits/${encodeURIComponent(other.id)}/timer">Open ${other.name}</a>`
        : html`<div class="hbtmb"><button type="button" class="btn pri" id="tmStart">${left.had ? "Go on" : "Start"}</button></div>`)}</div>
    ${raw(!x && s.mode === "down" ? html`<div class="card hbcard">${raw(field(["tmmin", "Minutes", "number", { value: s.min ?? 20 }]))}</div>` : "")}
    ${raw(!x && s.mode === "rounds" ? html`<div class="card hbcard"><div class="hbct">Intervals, for breathing or exercise</div><div class="hb3">${raw(field(["tmwork", "Work, seconds", "number", { value: s.work ?? 40 }]))}${raw(field(["tmrest", "Rest, seconds", "number", { value: s.rest ?? 20 }]))}${raw(field(["tmrounds", "Rounds", "number", { value: s.rounds ?? 8 }]))}</div></div>` : "")}
    <p class="note">Keeps the right time if you leave the app or the phone locks. ${s.mode === "up" ? "Finish now saves the minutes and ticks the habit." : h.kind === "steps" ? "At the end it rings and saves the minutes." : `At the end it rings and ${inMinutes(h) ? "saves the minutes" : "ticks the habit"}. Finish now saves only the minutes done.`}${s.mode === "rounds" ? " The beeps between rounds need this page open." : ""}</p>
    <div class="btns"><button class="btn" type="button" id="hbBack">Back</button></div>`;
}
const int = (id: string, lo: number, hi: number): number => { const n = Math.round(Number(document.querySelector<HTMLInputElement>(`#f_${id}`)?.value)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo; };
/** The settings on the page as they are typed now. */
function typed(): void { if (!pick) return; const s = pick.set, has = (id: string): boolean => !!document.getElementById(`f_${id}`); if (has("tmmin")) s.min = int("tmmin", 1, 600); if (has("tmwork")) { s.work = int("tmwork", 5, 3600); s.rest = int("tmrest", 0, 3600); s.rounds = int("tmrounds", 1, 99); } }
/** A tap on the page; true when it was the timer's. `redraw` draws the page again. */
export function timerTap(el: HTMLElement, h: Habit, redraw: () => void): boolean {
  const now = Date.now(), x = load();
  if (el.dataset.tmode && pick && !x) { typed(); pick.set.mode = el.dataset.tmode as TimerSet["mode"]; redraw(); return true; }
  if (el.id === "tmStart" && pick && !x) {
    typed(); wake(); const s = { ...pick.set }, had = timedOn(reader(), h, today());
    const { min, work, rest, rounds } = s, set: TimerSet = s.mode === "down" ? { mode: "down", min: min ?? 20 } : s.mode === "up" ? { mode: "up" } : { mode: "rounds", work: work ?? 40, rest: rest ?? 20, rounds: rounds ?? 8 };
    keep({ ...set, h: h.id, d: today(), at: now, held: 0, ...(set.mode === "down" && had < set.min! && had ? { had } : {}) });
    if (h.timer && JSON.stringify(h.timer) !== JSON.stringify({ ...h.timer, ...set })) hbWrite([{ c: HABITS, r: { ...h, timer: { ...h.timer, ...set } } }]);
    redraw(); return true;
  }
  if (!x || x.h !== h.id) return false;
  if (el.id === "tmPause") { keep(pause(x, now)); redraw(); return true; }
  if (el.id === "tmGo") { wake(); keep(resume(x, now)); redraw(); return true; }
  if (el.id === "tmDone") { finish(false); redraw(); return true; }
  if (el.id === "tmDrop") { keep(null); toast("Stopped. Nothing saved."); redraw(); return true; }
  return false;
}
