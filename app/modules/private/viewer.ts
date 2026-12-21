/**
 * A chat's photos and videos full screen (approved mockup, 21 Dec 2026), like any chat app: pinch or double-tap to zoom,
 * drag when zoomed, swipe (or ← →) for the next one, a strip of the chat's photos and videos; Reply, Save, Share,
 * Delete; and a menu: Show in chat, Forward, Star, Rotate, Info, Delete for me / for both.
 * Saving or sharing makes a readable copy outside the private space, so it asks first. A view-once item can be zoomed,
 * never saved, shared, forwarded or starred, and it ends when closed.
 */
import { html, raw, toast } from "../../core/dom.ts";
import { askConfirm } from "../../core/ui.ts";
import { onBackClose } from "../../core/native.ts";
import { fileSize, saveBlob, shareCopy, type FileRec } from "../../core/files.ts";
import {
  addItem, deleteItem, doneOnce, dropUrl, enterRoom, hideMsgs, isStarred, itemUrl, itemUrlWhole, poke, pvActive, pvMsgs, pvName, pvRooms,
  roomInfo, seenBy, sendMsg, toggleStar, type PvItem, type PvMsg,
} from "../../core/private.ts";

export interface FullDeps {
  /** this chat's photos and videos, oldest first (view-once left out) */
  list: () => PvItem[];
  thumb: (r: PvItem) => string | undefined;
  reply: (m: PvMsg) => void;
  showInChat: (m: PvMsg) => void;
}

let el: HTMLElement | null = null, cur: PvItem | null = null, url = "", deps: FullDeps | null = null;
let scale = 1, tx = 0, ty = 0, rot = 0;
let backHooked = false;

const isVid = (r: PvItem): boolean => r.mime.startsWith("video/");
const msgOf = (r: PvItem): PvMsg | undefined => pvMsgs().find((m) => m.item === r.id);
const when = (t: number): string => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const fullOpen = (): boolean => !!el;

export function closeFull(): void {
  if (!el) return;
  const r = cur;
  if (url) { dropUrl(url); url = ""; }
  el.remove(); el = null; cur = null;
  window.removeEventListener("keydown", onKey, true);
  if (r?.once) void doneOnce(r);   // closed any way: marked opened, and gone once everyone has
}

export function showFull(r: PvItem, d: FullDeps): void {
  deps = d;
  if (!backHooked) { backHooked = true; onBackClose(() => { if (!el || sheetUp()) return false; if (el.querySelector(".pvfmenu:not([hidden])")) { menu(false); return true; } closeFull(); return true; }); }
  if (!el) {
    el = document.createElement("div");
    el.className = "pvfs"; el.id = "pvFull";
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
    document.body.appendChild(el);
    window.addEventListener("keydown", onKey, true);
    el.addEventListener("click", onClick);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  open(r);
}

function open(r: PvItem): void {
  if (!el || !deps) return;
  if (url) { dropUrl(url); url = ""; }
  cur = r; scale = 1; tx = 0; ty = 0; rot = 0;
  const all = r.once ? [r] : deps.list(), i = all.findIndex((x) => x.id === r.id), m = msgOf(r);
  const ic = (p: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
  const I = { back: "M15 5l-7 7 7 7", save: "M12 4v11M7 10l5 5 5-5M5 20h14", more: "M12 5h.01M12 12h.01M12 19h.01", reply: "M10 8L4 13l6 5M4 13h11a5 5 0 0 1 5 5", share: "M16 6l-4-4-4 4M12 2v14M5 12v8h14v-8", del: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" };
  el.innerHTML = html`<div class="pvftop"><button type="button" class="pvfb" data-f="close" aria-label="Back">${raw(ic(I.back))}</button>
      <div class="pvfwho"><b>${pvName(r.by)}</b><span>${when(r.added)}${all.length > 1 ? ` · ${String(i + 1)} of ${String(all.length)}` : ""}${r.once ? " · view once" : ""}</span></div>
      ${raw(r.once ? "" : html`<button type="button" class="pvfb" data-f="save" aria-label="Save to phone">${raw(ic(I.save))}</button>`)}
      <button type="button" class="pvfb" data-f="menu" aria-label="More" aria-haspopup="menu">${raw(ic(I.more))}</button></div>
    <div class="pvfstage" id="pvfStage"><p class="pvfnote" id="pvfNote">Opening…</p></div>
    ${raw(all.length > 1 ? html`<div class="pvfstrip" role="list">${raw(all.map((x) => { const t = deps!.thumb(x); return html`<button type="button" role="listitem" class="pvfth${x.id === r.id ? " on" : ""}" data-fgo="${x.id}" aria-label="${isVid(x) ? "Video" : "Photo"} from ${pvName(x.by)}" ${x.id === r.id ? 'aria-current="true"' : ""}>${raw(t ? html`<img src="${t}" alt="">` : "")}${raw(isVid(x) ? '<i aria-hidden="true">▶</i>' : "")}</button>`; }).join(""))}</div>` : "")}
    <div class="pvfbar">
      ${raw(m && !m.gone ? html`<button type="button" data-f="reply">${raw(ic(I.reply))}<span>Reply</span></button>` : "")}
      ${raw(r.once ? "" : html`<button type="button" data-f="save">${raw(ic(I.save))}<span>Save</span></button><button type="button" data-f="share">${raw(ic(I.share))}<span>Share</span></button>`)}
      <button type="button" data-f="delmenu">${raw(ic(I.del))}<span>Delete</span></button></div>
    <div class="pvfmenu" role="menu" hidden></div>`;
  el.querySelector<HTMLElement>(".pvfth.on")?.scrollIntoView({ inline: "center", block: "nearest" });
  const stage = el.querySelector<HTMLElement>("#pvfStage")!;
  wireGestures(stage);
  const note = (t: string): void => { const n = el?.querySelector<HTMLElement>("#pvfNote"); if (n) n.textContent = t; };
  void itemUrl(r, (dn, n) => { if (n > 1) note(`Opening… ${String(Math.round((dn / n) * 100))}%`); }).then((u) => {
    if (cur !== r || !el) { dropUrl(u); return; }
    url = u;
    if (isVid(r)) {
      stage.innerHTML = html`<video src="${u}" controls playsinline autoplay controlslist="nodownload noremoteplayback" disablepictureinpicture disableremoteplayback></video>`;
      const v = stage.querySelector("video")!;
      v.addEventListener("timeupdate", () => { if (!v.paused) poke(); });
      if (u.startsWith("/pvstream/")) {
        let fell = false;
        const fall = (): void => {
          if (fell || cur !== r || v.readyState >= 2) return; fell = true;
          dropUrl(u);
          void itemUrlWhole(r).then((w) => { if (cur !== r) { dropUrl(w); return; } url = w; v.src = w; void v.play().catch(() => {}); });
        };
        v.addEventListener("error", fall, { once: true });
        window.setTimeout(fall, 20000);
      }
    } else stage.innerHTML = html`<img src="${u}" alt="Photo from ${pvName(r.by)}" draggable="false">`;
    apply();
  }, (e) => note(e instanceof Error ? e.message : String(e)));
}

/* ---------- zoom, pan, swipe ---------- */
function apply(): void {
  const t = el?.querySelector<HTMLElement>("#pvfStage img, #pvfStage video");
  if (t) t.style.transform = `translate(${String(tx)}px, ${String(ty)}px) scale(${String(scale)}) rotate(${String(rot)}deg)`;
}
function zoomAt(s: number, cx = 0, cy = 0): void {
  const n = Math.min(5, Math.max(1, s));
  // keep the point under the fingers where it is
  tx = cx - ((cx - tx) * n) / scale; ty = cy - ((cy - ty) * n) / scale; scale = n;
  if (scale === 1) { tx = 0; ty = 0; }
  apply();
}
function step(dir: 1 | -1): void {
  if (!cur || !deps || cur.once) return;
  const all = deps.list(), i = all.findIndex((x) => x.id === cur!.id), nx = all[i + dir];
  if (nx) open(nx);
}
function wireGestures(stage: HTMLElement): void {
  const pts = new Map<number, { x: number; y: number }>();
  let start = { d: 0, s: 1, x: 0, y: 0, tx: 0, ty: 0, t: 0 }, lastTap = 0, moved = false;
  const centre = (): { x: number; y: number } => { const r = stage.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  stage.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).tagName === "VIDEO" && scale === 1) return;   // the player's own controls
    stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = false;
    const p = [...pts.values()];
    if (p.length === 2) start = { ...start, d: Math.hypot(p[0]!.x - p[1]!.x, p[0]!.y - p[1]!.y), s: scale };
    else start = { d: 0, s: scale, x: e.clientX, y: e.clientY, tx, ty, t: Date.now() };
  });
  stage.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pts.values()], c = centre();
    if (p.length === 2 && start.d) {
      moved = true;
      const d = Math.hypot(p[0]!.x - p[1]!.x, p[0]!.y - p[1]!.y), mx = (p[0]!.x + p[1]!.x) / 2 - c.x, my = (p[0]!.y + p[1]!.y) / 2 - c.y;
      zoomAt(start.s * (d / start.d), mx, my);
    } else if (p.length === 1) {
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (Math.abs(dx) + Math.abs(dy) > 8) moved = true;
      if (scale > 1) { tx = start.tx + dx; ty = start.ty + dy; apply(); }
      else { const t = el?.querySelector<HTMLElement>("#pvfStage img"); if (t) t.style.transform = `translateX(${String(dx)}px) rotate(${String(rot)}deg)`; }
    }
  });
  const up = (e: PointerEvent): void => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size) return;
    const dx = e.clientX - start.x, c = centre();
    if (!moved) {
      const now = Date.now();
      if (now - lastTap < 300) { lastTap = 0; zoomAt(scale > 1 ? 1 : 2.5, e.clientX - c.x, e.clientY - c.y); return; }
      lastTap = now; return;
    }
    if (scale === 1 && start.d === 0) { if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1); else apply(); }
    start.d = 0;
  };
  stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
  stage.addEventListener("wheel", (e) => { e.preventDefault(); const c = centre(); zoomAt(scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - c.x, e.clientY - c.y); }, { passive: false });
}
const sheetUp = (): boolean => !!document.querySelector("#mvLayer #modal")?.firstElementChild;
function onKey(e: KeyboardEvent): void {
  if (!el || sheetUp()) return;   // a sheet over the viewer (Save, Delete) takes the keys
  if (e.key === "Escape") { e.preventDefault(); if (el.querySelector(".pvfmenu:not([hidden])")) menu(false); else closeFull(); }
  else if (e.key === "ArrowRight") step(1);
  else if (e.key === "ArrowLeft") step(-1);
  else if (e.key === "+" || e.key === "=") zoomAt(scale * 1.25);
  else if (e.key === "-") zoomAt(scale / 1.25);
}

/* ---------- actions ---------- */
async function blobOf(): Promise<Blob> { return (await fetch(url)).blob(); }
function outside(what: string, go: () => Promise<void>): void {
  askConfirm(`${what}? A readable copy goes outside the private space. Anyone with access to it there can see it.`, what, () => { void go().catch((e) => toast(e instanceof Error ? e.message : String(e))); });
}
function menu(on: boolean, kind: "all" | "delete" = "all"): void {
  const mn = el?.querySelector<HTMLElement>(".pvfmenu"); if (!mn || !cur) return;
  if (!on) { mn.hidden = true; return; }
  const m = msgOf(cur), once = !!cur.once, mine = cur.by === (m?.by ?? cur.by);
  const it = (f: string, t: string, cls = ""): string => html`<button type="button" role="menuitem" class="${cls}" data-f="${f}">${t}</button>`;
  mn.innerHTML = kind === "delete" ? [m ? it("delme", "Delete for me") : "", mine ? it("delall", "Delete for both", "bad") : "", it("menux", "Cancel")].join("")
    : [m ? it("inchat", "Show in chat") : "", once ? "" : it("fwd", "Forward to another chat"), once || !m ? "" : it("star", m && isStarred(m.id) ? "Unstar" : "Star"),
      it("rot", "Rotate"), it("info", "Info"), m ? it("delme", "Delete for me") : "", mine ? it("delall", "Delete for both", "bad") : ""].join("");
  mn.hidden = false;
  mn.querySelector<HTMLElement>("button")?.focus();
}
function onClick(e: Event): void {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-f],[data-fgo],[data-fto]");
  if (!b || !el || !cur || !deps) { if (!(e.target as HTMLElement).closest(".pvfmenu")) menu(false); return; }
  if (b.dataset.fgo) { const nx = deps.list().find((x) => x.id === b.dataset.fgo); if (nx) open(nx); return; }
  if (b.dataset.fto) { void forward(b.dataset.fto); return; }
  const r = cur, m = msgOf(r), f = b.dataset.f!;
  if (f !== "menu" && f !== "delmenu") menu(false);
  switch (f) {
    case "close": closeFull(); return;
    case "menu": menu(el.querySelector<HTMLElement>(".pvfmenu")!.hidden === true); return;
    case "menux": return;
    case "delmenu": menu(true, "delete"); return;
    case "reply": if (m) { closeFull(); deps.reply(m); } return;
    case "inchat": if (m) { closeFull(); deps.showInChat(m); } return;
    case "save": outside("Save to phone", async () => { toast(await saveBlob(r.name || "photo", r.mime, await blobOf())); }); return;
    case "share": outside("Share", async () => { await shareCopy({ name: r.name, mime: r.mime } as FileRec, await blobOf()); }); return;
    case "star": if (m) toast(toggleStar(m.id) ? "Starred" : "Star removed"); return;
    case "rot": rot = (rot + 90) % 360; apply(); return;
    case "info": {
      const s = m ? seenBy(m) : null;
      const mn = el.querySelector<HTMLElement>(".pvfmenu")!;
      mn.innerHTML = html`<div class="pvfinfo"><b>${r.name}</b><span>${fileSize(r.size)}${r.w && r.h ? ` · ${String(r.w)}×${String(r.h)}` : ""}</span><span>Sent by ${pvName(r.by)}, ${when(r.added)}</span>${raw(s ? html`<span>${s.seen.length ? `Seen by ${s.seen.join(", ")}` : "Not seen yet"}${s.not.length ? ` · not yet: ${s.not.join(", ")}` : ""}</span>` : "")}</div><button type="button" role="menuitem" data-f="menux">Close</button>`;
      mn.hidden = false; return;
    }
    case "fwd": {
      const rooms = pvRooms().filter((x) => x.home !== pvActive());
      const mn = el.querySelector<HTMLElement>(".pvfmenu")!;
      mn.innerHTML = rooms.length ? html`<p class="pvfmh">Forward to</p>${raw(rooms.map((x) => html`<button type="button" role="menuitem" data-fto="${x.home}">${roomInfo(x.home).name}</button>`).join(""))}<button type="button" role="menuitem" data-f="menux">Cancel</button>`
        : html`<p class="pvfmh">No other chats to forward to.</p><button type="button" role="menuitem" data-f="menux">Close</button>`;
      mn.hidden = false; return;
    }
    case "delme": if (m) { hideMsgs([m.id]); toast("Deleted for you"); closeFull(); } return;
    case "delall": askConfirm("Delete it for everyone? It goes from every phone and Drive.", "Delete", () => { void deleteItem(r).then(() => { closeFull(); toast("Deleted for everyone"); }); }); return;
  }
}
/** A copy into another chat: sealed again with that chat's key, sent there, and back to this chat. */
async function forward(home: string): Promise<void> {
  const r = cur; if (!r || r.once) return;
  menu(false);
  const back = pvActive(), name = roomInfo(home).name;
  try {
    toast(`Forwarding to ${name}…`);
    const f = new File([await blobOf()], r.name || (isVid(r) ? "video.mp4" : "photo.jpg"), { type: r.mime });
    enterRoom(home);
    const id = await addItem(f, undefined, true, r.dur ? { dur: r.dur } : {});
    sendMsg("", id);
    toast(`Forwarded to ${name}`);
  } catch (e) { toast(e instanceof Error ? e.message : String(e)); }
  finally { enterRoom(back); }
}
