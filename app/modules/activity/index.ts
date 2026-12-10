/**
 * Settings › Admin › Activity log (approved 9 Dec 2026; the owner only): each open of the app on the phone, with its
 * photo and what was done, read from Google Drive and unsealed here. Delete one, or all but the open going on now.
 * The log itself: core/activity.ts.
 */
import type { Module } from "../types.ts";
import { html, raw, toast } from "../../core/dom.ts";
import { askConfirm, closeModal, openSheet } from "../../core/ui.ts";
import { actAvailable, actOn, currentLog, flushActivity, deleteLog, listLogs, readLog, setActOn, type ActLog } from "../../core/activity.ts";
import { fileSize, type ActFile } from "../../core/files.ts";

const ICON = "M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z";
let root: HTMLElement | null = null, files: ActFile[] | null = null, err = "", shownFor = "";

const day = (t: number): string => new Date(t).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const hm = (t: number): string => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const hms = (t: number): string => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit" });
const KIND: Record<string, string> = { open: "🔓", page: "›", add: "＋", edit: "✎", del: "🗑", private: "🔒", away: "⏸", back: "▶" };

async function load(): Promise<void> {
  err = "";
  await flushActivity().catch(() => {});
  try { files = await listLogs(); } catch (e) { files = []; err = e instanceof Error ? e.message : String(e); }
  draw();
}
function draw(): void {
  if (!root) return;
  if (!actAvailable()) { root.innerHTML = html`<section class="card"><h2>Activity log</h2><p class="note">Only for the app's owner, in the Android app.</p></section>`; return; }
  const on = actOn(), cur = currentLog();
  const rows = files === null ? html`<p class="note">Loading from Google Drive…</p>`
    : err ? html`<p class="note err">Couldn't read Google Drive: ${err}</p>`
    : files.length ? html`<div class="list aclist">${raw(files.map((f) => html`<button type="button" class="row acrow" data-log="${f.id}"><span class="main"><span class="t">${day(f.made)} · ${hm(f.made)}</span><span class="s">${fileSize(f.size)}${f.id === cur ? " · this open, going on now" : ""}</span></span><span aria-hidden="true">›</span></button>`).join(""))}</div>`
    : html`<p class="note">None yet.</p>`;
  root.innerHTML = html`<section class="card" id="acCard">
    <h2>Activity log <span class="chip">Only you</span></h2>
    <p class="note">Each time the app is opened on this phone: a front-camera photo, and what was done until it's left, closed or locked (amounts included; in the private space, only what was done, never what was said or shown). Each open is one file, sealed with your account's key, in your Google Drive (Akhila Vrutta › Activity). Only this account can read them.</p>
    <div class="row pvsetrow"><div class="main"><div class="t">On this phone</div><div class="s">${on ? "Logging every open" : "Not logging"}</div></div><button type="button" class="btn sm" id="acOn" aria-pressed="${String(on)}">${on ? "On" : "Off"}</button></div>
    ${raw(rows)}
    ${raw(files && files.length > 1 ? html`<div class="btns"><button type="button" class="btn" id="acAll">Delete all but this open</button></div>` : "")}
  </section>`;
}
async function openLog(id: string): Promise<void> {
  openSheet("Activity", html`<div id="acView"><p class="note">Opening…</p></div>`, (s) => {
    s.classList.add("acsheet");
    void readLog(id).then((log: ActLog) => {
      const box = s.querySelector("#acView"); if (!box) return;
      box.innerHTML = html`${raw(log.photo ? html`<img class="acphoto" src="${log.photo}" alt="Front-camera photo when the app was opened">` : html`<p class="note">No photo.</p>`)}
        <p class="note">${day(log.start)} · ${hm(log.start)} to ${hm(log.end)} · ${log.dev}</p>
        <ol class="acev">${raw(log.ev.map((e) => html`<li class="k-${e.k}"><time>${hms(e.t)}</time><span aria-hidden="true">${KIND[e.k] ?? "·"}</span><span>${e.s}</span></li>`).join(""))}</ol>
        <div class="btns">${raw(id === currentLog() ? "" : `<button type="button" class="btn danger" id="acDel">Delete</button>`)}<button type="button" class="btn" id="cx">Close</button></div>`;
      box.querySelector("#cx")!.addEventListener("click", closeModal);
      box.querySelector("#acDel")?.addEventListener("click", () => askConfirm("Delete this open's log? It goes to your Drive's trash (kept 30 days).", "Delete", () => {
        void deleteLog(id).then(() => { files = files?.filter((f) => f.id !== id) ?? null; draw(); toast("Deleted"); }, (e) => toast(e instanceof Error ? e.message : String(e)));
      }));
    }, (e) => { const box = s.querySelector("#acView"); if (box) box.innerHTML = html`<p class="note err">Couldn't open it: ${e instanceof Error ? e.message : String(e)}</p>`; });
  });
}

export const activity: Module = {
  id: "activity",
  label: "Activity log",
  icon: ICON,
  hidden: true,
  render(r) {
    if (root !== r) {
      root = r;
      window.addEventListener("hashchange", () => { if (!location.hash.startsWith("#/activity")) shownFor = ""; });
      window.addEventListener("av:refresh", () => { if (location.hash.startsWith("#/activity")) { files = null; draw(); void load(); } });   // pull to refresh
      r.addEventListener("click", (e) => {
        if (document.body.dataset.mod !== "activity") return;
        const t = e.target as HTMLElement;
        if (t.closest("#acOn")) { setActOn(!actOn()); draw(); toast(actOn() ? "Activity log on (from the next open)" : "Activity log off on this phone"); return; }
        if (t.closest("#acAll")) {
          askConfirm("Delete every open's log except the one going on now? They go to your Drive's trash (kept 30 days).", "Delete all", () => {
            const cur = currentLog(), gone = (files ?? []).filter((f) => f.id !== cur);
            void Promise.all(gone.map((f) => deleteLog(f.id).catch(() => {}))).then(() => { files = (files ?? []).filter((f) => f.id === cur); draw(); toast(`${String(gone.length)} deleted`); });
          });
          return;
        }
        const row = t.closest<HTMLElement>("[data-log]");
        if (row) void openLog(row.dataset.log!);
      });
    }
    // read from Drive when the page is opened (not on every redraw)
    if (shownFor !== location.hash) { shownFor = location.hash; files = null; draw(); void load(); return; }
    draw();
  },
};
