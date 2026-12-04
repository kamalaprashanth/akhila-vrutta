/**
 * The private space's page (approved design V-Pin, V-Grid, V-View, 4 Dec 2026). Hidden: reached only through
 * Search (core/private.ts); a typed address shows Today instead. PIN pad → grid of photos and videos → viewer.
 */
import type { Module } from "../types.ts";
import { config } from "../../core/firebase.ts";
import { html, raw, toast } from "../../core/dom.ts";
import { askConfirm, closeModal, openSheet } from "../../core/ui.ts";
import {
  addItem, bioCheck, bioOff, bioOn, bioPossible, checkPin, closeSpace, deleteItem, dropUrl, invite, itemUrl, onPrivate, openSpace, poke,
  pvAvailable, pvGate, pvItems, pvMe, pvMembers, pvName, pvOpen, pvSpace, pvWait, removeMember, setPin, setWord, type PvItem,
} from "../../core/private.ts";

const ICON = "M6 10V7a6 6 0 0 1 12 0v3M5 10h14v11H5z";
let root: HTMLElement | null = null, pin = "", first = "", busy = false, viewing: PvItem | null = null, viewUrl = "";

const when = (t: number): string => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const dur = (s?: number): string => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");
const isVideo = (r: PvItem): boolean => r.mime.startsWith("video/");

function pinPad(title: string, sub: string, bio: boolean): string {
  const dots = Array.from({ length: 6 }, (_, i) => `<i class="${i < pin.length ? "f" : ""}"></i>`).join("");
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", bio ? "bio" : "", "0", "del"].map((k) =>
    k === "" ? "<span></span>" : html`<button type="button" class="pvk" data-k="${k}" ${busy ? "disabled" : ""} aria-label="${k === "del" ? "Delete" : k === "bio" ? "Fingerprint" : k}">${k === "del" ? "⌫" : k === "bio" ? "Fingerprint" : k}</button>`).join("");
  return html`<div class="pvlock"><div class="pvic" aria-hidden="true">🔒</div><h2>${title}</h2><p class="note">${sub}</p>
    <div class="pvdots" aria-label="${String(pin.length)} of 6">${raw(dots)}</div><div class="pvkeys">${raw(keys)}</div>
    <p class="note pvc">${pvWait() ? `Too many wrong tries. Wait ${pvWait()} minute${pvWait() === 1 ? "" : "s"}.` : "5 wrong tries: it closes, and Search stops answering the word for 30 minutes."}</p></div>`;
}

function draw(): void {
  if (!root) return;
  const sp = pvSpace();
  if (!pvAvailable()) { root.innerHTML = html`<div class="pvlock"><p class="note">Only in the phone app.</p></div>`; return; }
  if (!sp || (!pvGate() && !pvOpen())) { if (config().emulators) console.info(`private space: away (${sp ? "shut" : "none"})`); if (location.hash.startsWith("#/private")) location.hash = "#/today"; return; }
  if (!sp.pinHash) {
    root.innerHTML = pinPad(first ? "Once more" : "Choose a PIN", first ? "The same 6 digits again" : "6 digits, only for this. Not your phone's PIN.", false);
    return;
  }
  if (!pvOpen()) { root.innerHTML = pinPad("Private", "Enter its PIN", !!sp.bio); return; }
  const items = pvItems(), ms = pvMembers(), others = ms.filter((m) => m.id !== pvMe());
  const who = others.length ? `You and ${others.map((m) => m.name || "them").join(", ")}` : "Only you so far";
  root.innerHTML = html`<div class="pvwrap">
    <div class="pvtop"><span class="pvavs">${raw(ms.slice(0, 4).map((m) => html`<i>${(m.name || "?").slice(0, 1).toUpperCase()}</i>`).join(""))}</span>
      <span class="note">${who} · ${String(items.length)} item${items.length === 1 ? "" : "s"}</span>
      <button type="button" class="lnk" id="pvSet">Settings</button><button type="button" class="lnk" id="pvClose">Close 🔒</button></div>
    ${raw(items.length ? html`<div class="pvgrid">${raw(items.map((r) => html`<button type="button" class="pvtile" data-item="${r.id}" aria-label="${isVideo(r) ? "Video" : "Photo"} from ${pvName(r.by)}, ${when(r.added)}">${raw(r.thumb ? html`<img src="${r.thumb}" alt="">` : html`<span class="pvfile">${r.name}</span>`)}${raw(isVideo(r) ? html`<span class="pvdur">▶ ${dur(r.dur)}</span>` : "")}</button>`).join(""))}</div>`
      : html`<div class="card"><p class="note">Nothing here yet. Tap + to add a photo or video.</p></div>`)}
    <p class="note">Leaving this page or the app, or a minute without a tap, closes it. It never appears in the menu, Search results, Today or backups.</p>
    <label class="fab pvadd" aria-label="Add photos or videos">+<input type="file" id="pvFile" accept="image/*,video/*" multiple hidden></label>
  </div>`;
}

function showViewer(r: PvItem): void {
  viewing = r;
  openSheet(r.name, html`<div class="pvview" id="pvView"><p class="note">Opening…</p></div>
    <div class="pvmeta"><span><b>From ${pvName(r.by)}</b> · ${when(r.added)}${r.dur ? ` · ${dur(r.dur)}` : ""}</span><button type="button" class="lnk pvdel" id="pvDel">Delete for both</button></div>`, (s) => {
    s.classList.add("pvsheet");
    s.querySelector("#pvDel")!.addEventListener("click", () => askConfirm("Delete it for everyone? It goes from every phone and Drive.", "Delete", () => { void deleteItem(r).then(() => { closeViewer(); toast("Deleted for everyone"); }); }));
    void itemUrl(r).then((u) => {
      if (viewing !== r) { dropUrl(u); return; }
      viewUrl = u;
      const box = s.querySelector("#pvView")!;
      if (isVideo(r)) {
        box.innerHTML = html`<video src="${u}" controls playsinline autoplay controlslist="nodownload noremoteplayback noplaybackrate" disablepictureinpicture disableremoteplayback></video>`;
        const v = box.querySelector("video")!;
        v.addEventListener("timeupdate", () => { if (!v.paused) poke(); });   // watching counts as a tap
      } else if (r.mime.startsWith("image/")) box.innerHTML = html`<img src="${u}" alt="">`;
      else box.innerHTML = html`<p class="note">${r.name}: this kind of file can't be shown here.</p>`;
      box.addEventListener("contextmenu", (e) => e.preventDefault());
    }, (e) => { s.querySelector("#pvView")!.innerHTML = html`<p class="note err">${e instanceof Error ? e.message : String(e)}</p>`; });
  });
}
function closeViewer(): void { viewing = null; if (viewUrl) { dropUrl(viewUrl); viewUrl = ""; } closeModal(); }

function settings(): void {
  const sp = pvSpace(); if (!sp) return;
  const owner = sp.role === "owner", ms = pvMembers();
  openSheet("Private space", html`
    ${raw(owner ? html`<div class="list">${raw(ms.map((m) => html`<div class="row"><div class="main"><div class="t">${m.id === pvMe() ? "You" : m.name || "Them"}</div></div>${raw(m.id === pvMe() ? `<span class="amt mut">owner</span>` : html`<button type="button" class="btn sm" data-rm="${m.id}" aria-label="Remove ${m.name}">Remove</button>`)}</div>`).join(""))}</div>
      <div class="btns"><button type="button" class="btn pri" id="pvInv">Add someone</button></div>
      <p class="note">They type the 6 words into Search in their Akhila Vrutta app (24 hours, once), then choose their own PIN.</p>
      <div class="field"><label for="pvWord">Secret word</label><input id="pvWord" type="text" autocomplete="off" placeholder="A new word (at least 6 letters)"></div>
      <div class="btns"><button type="button" class="btn" id="pvWordGo">Change the word</button></div>` : "")}
    <div class="btns"><button type="button" class="btn" id="pvPin">Change my PIN</button>${raw(html`<button type="button" class="btn" id="pvBio">${sp.bio ? "Fingerprint off" : "Fingerprint on"}</button>`)}<button type="button" class="btn" id="cx">Close</button></div>`, (s) => {
    s.querySelector("#cx")!.addEventListener("click", closeModal);
    s.querySelector("#pvInv")?.addEventListener("click", () => { void invite().then((code) => openSheet("6 words, once", html`<p class="pvcode">${code}</p><p class="note">Give these to the person you're adding (in person is best). Within 24 hours, they type them into Search in their app.</p><div class="btns"><button type="button" class="btn" id="cx">Done</button></div>`, (t) => t.querySelector("#cx")!.addEventListener("click", closeModal)), (e) => toast(e instanceof Error ? e.message : String(e))); });
    s.querySelector("#pvWordGo")?.addEventListener("click", () => { const w = s.querySelector<HTMLInputElement>("#pvWord")!.value; void setWord(w).then(() => { closeModal(); toast("Secret word changed. Tell the others the new word."); }, (e) => toast(e instanceof Error ? e.message : String(e))); });
    s.querySelectorAll<HTMLElement>("[data-rm]").forEach((b) => b.addEventListener("click", () => askConfirm("Remove them from the private space? They stop seeing it.", "Remove", () => { void removeMember(b.dataset.rm!).then(() => { closeModal(); toast("Removed"); }); })));
    s.querySelector("#pvPin")!.addEventListener("click", () => { closeModal(); const cur = pvSpace(); if (cur) { pin = ""; first = ""; changingPin = true; draw2(); } });
    s.querySelector("#pvBio")!.addEventListener("click", () => {
      void (async () => {
        if (sp.bio) { await bioOff(); toast("Fingerprint off for the private space"); }
        else if (await bioPossible()) { await bioOn(); toast("Fingerprint on for the private space"); }
        else toast("This phone has no fingerprint set up.");
        closeModal();
      })().catch((e) => toast(e instanceof Error ? e.message : String(e)));
    });
  });
}
let changingPin = false, here = false;
// going to any other page closes it, like leaving the app (only Search's word and the PIN open it again)
if (typeof window !== "undefined") window.addEventListener("hashchange", (e) => {
  if (location.hash.startsWith("#/private")) return;
  here = false;
  if (pvOpen() && new URL(e.oldURL).hash.startsWith("#/private")) { if (viewing) closeViewer(); closeSpace("left the page"); }
});
/** Choosing a new PIN while open: the same pad, then back to the grid. */
function draw2(): void {
  if (!root) return;
  root.innerHTML = pinPad(first ? "Once more" : "New PIN", first ? "The same 6 digits again" : "6 digits, only for this", false);
}

async function digit(k: string): Promise<void> {
  const sp = pvSpace(); if (!sp || busy) return;
  poke();
  if (k === "del") { pin = pin.slice(0, -1); return changingPin ? draw2() : draw(); }
  if (k === "bio") {
    busy = true; draw();
    const ok = await bioCheck();
    busy = false;
    if (ok) { await openSpace(); } else draw();
    return;
  }
  if (pin.length >= 6) return;
  pin += k;
  if (pin.length < 6) return changingPin ? draw2() : draw();
  // six digits
  if (!sp.pinHash || changingPin) {
    if (!first) { first = pin; pin = ""; return changingPin ? draw2() : draw(); }
    if (first !== pin) { toast("They don't match. Choose again."); first = ""; pin = ""; return changingPin ? draw2() : draw(); }
    busy = true;
    await setPin(pin);
    busy = false; pin = ""; first = "";
    if (changingPin) { changingPin = false; toast("PIN changed"); return draw(); }
    await openSpace();
    if (await bioPossible()) askConfirm("Open it with your fingerprint too?", "Use fingerprint", () => { void bioOn().then(() => toast("Fingerprint on"), () => {}); });
    return;
  }
  busy = true; draw();
  const ok = await checkPin(pin);
  busy = false; pin = "";
  if (ok) await openSpace();
  else { toast(pvWait() ? "Too many wrong tries" : "Wrong PIN"); if (pvWait()) { closeSpace(); location.hash = "#/today"; } else draw(); }
}

function onTap(e: Event): void {
  if (document.body.dataset.mod !== "private" || !root) return;
  const t = e.target as HTMLElement;
  const k = t.closest<HTMLElement>("[data-k]");
  if (k && root.contains(k)) { void digit(k.dataset.k!); return; }
  poke();
  if (t.closest("#pvClose")) { closeSpace("Close tapped"); location.hash = "#/today"; return; }
  if (t.closest("#pvSet")) { settings(); return; }
  const it = t.closest<HTMLElement>("[data-item]");
  if (it) { const r = pvItems().find((x) => x.id === it.dataset.item); if (r) showViewer(r); }
}
async function onFiles(e: Event): Promise<void> {
  const inp = e.target as HTMLInputElement;
  if (inp.id !== "pvFile" || !inp.files?.length) return;
  const files = [...inp.files];
  inp.value = "";
  for (const f of files) {
    try { await addItem(f, (m) => toast(`${f.name}: ${m}`)); poke(); }
    catch (x) { toast(x instanceof Error ? x.message : String(x)); }
  }
  toast(files.length === 1 ? "Added" : `${files.length} added`);
}

export const privateSpace: Module = {
  id: "private",
  label: "Private",
  icon: ICON,
  hidden: true,
  render(r) {
    if (root !== r) {
      root = r;
      r.addEventListener("click", onTap);
      r.addEventListener("change", (e) => void onFiles(e));
      onPrivate(() => { if (document.body.dataset.mod === "private" && location.hash.startsWith("#/private")) { if (!pvOpen() && viewing) closeViewer(); if (!changingPin) draw(); } });
    }
    // the app redraws pages when anything changes: a PIN half typed stays (only arriving afresh starts again)
    if (!here) { pin = ""; first = ""; changingPin = false; here = true; }
    if (changingPin) draw2(); else draw();
  },
};
