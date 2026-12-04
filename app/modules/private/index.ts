/**
 * The private space's page (approved design V-Pin, V-Grid, V-View, 4 Dec 2026). Hidden: reached only through
 * Search (core/private.ts); a typed address shows Today instead. PIN pad → Photos | Chat tabs → viewer.
 * Chat (approved 4 Dec 2026): no alerts; ✓ sent, ✓✓ seen by everyone; long-press your own message to edit it
 * (15 minutes), copy it or delete it for both; a photo or video sent in the chat is in Photos too.
 */
import type { Module } from "../types.ts";
import { config } from "../../core/firebase.ts";
import { html, raw, toast } from "../../core/dom.ts";
import { askConfirm, closeModal, openSheet } from "../../core/ui.ts";
import {
  addItem, allSeen, bioCheck, bioOff, bioOn, bioPossible, canEdit, checkPin, closeSpace, deleteItem, deleteMsg, dropUrl, editMsg, invite, itemUrl,
  markSeen, MSG_MAX, onPrivate, openSpace, poke, pvAvailable, pvGate, pvItems, pvMe, pvMembers, pvMsgs, pvName, pvOpen, pvSpace, pvWait,
  removeMember, seenBy, sendMsg, setPin, setWord, unread, type PvItem, type PvMsg,
} from "../../core/private.ts";

const ICON = "M6 10V7a6 6 0 0 1 12 0v3M5 10h14v11H5z";
let root: HTMLElement | null = null, pin = "", first = "", busy = false, viewing: PvItem | null = null, viewUrl = "";
let tab: "photos" | "chat" = "photos", editing: PvMsg | null = null, menuAt = 0, pressed = false;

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
  const n = unread();
  const tabs = html`<button type="button" role="tab" class="${tab === "photos" ? "on" : ""}" aria-selected="${String(tab === "photos")}" data-tab="photos">Photos · ${String(items.length)}</button><button type="button" role="tab" class="${tab === "chat" ? "on" : ""}" aria-selected="${String(tab === "chat")}" data-tab="chat">Chat${raw(n && tab !== "chat" ? html`<span class="pvdot" aria-label="${String(n)} unread">${String(n)}</span>` : "")}</button>`;
  // while chatting, only the messages are redrawn: what's being typed stays
  const shown = root.querySelector<HTMLElement>(".pvwrap");
  if (shown && shown.dataset.view === tab && tab === "chat") {
    root.querySelector("#pvTabs")!.innerHTML = tabs;
    root.querySelector(".pvwho")!.textContent = who;
    drawMsgs();
    return;
  }
  const top = html`<div class="pvtop"><span class="pvavs">${raw(ms.slice(0, 4).map((m) => html`<i>${(m.name || "?").slice(0, 1).toUpperCase()}</i>`).join(""))}</span>
      <span class="note pvwho">${who}</span>
      <button type="button" class="lnk" id="pvSet">Settings</button><button type="button" class="lnk" id="pvClose">Close 🔒</button></div>
    <div class="pvtabs" id="pvTabs" role="tablist">${raw(tabs)}</div>`;
  if (tab === "chat") {
    root.innerHTML = html`<div class="pvwrap pvchatwrap" data-view="chat">${raw(top)}
      <div class="pvmsgs" id="pvMsgs" aria-live="polite"></div>
      <div class="pvediting" id="pvEditing" hidden><span>Editing message</span><button type="button" class="lnk" id="pvEdX">Cancel</button></div>
      <form class="pvcomp" id="pvComp" autocomplete="off">
        <label class="pvplus" aria-label="Send a photo or video">＋<input type="file" id="pvChatFile" accept="image/*,video/*" multiple hidden></label>
        <input id="pvText" type="text" maxlength="${String(MSG_MAX)}" placeholder="Message" aria-label="Message" enterkeyhint="send">
        <button type="submit" class="pvsend" id="pvSend" aria-label="Send">➤</button>
      </form>
      <p class="note pvfoot">No alerts: messages show only while the space is open. ✓ sent · ✓✓ seen by everyone.</p></div>`;
    drawMsgs(true);
    return;
  }
  root.innerHTML = html`<div class="pvwrap" data-view="photos">${raw(top)}
    ${raw(items.length ? html`<div class="pvgrid">${raw(items.map((r) => html`<button type="button" class="pvtile" data-item="${r.id}" aria-label="${isVideo(r) ? "Video" : "Photo"} from ${pvName(r.by)}, ${when(r.added)}">${raw(r.thumb ? html`<img src="${r.thumb}" alt="">` : html`<span class="pvfile">${r.name}</span>`)}${raw(isVideo(r) ? html`<span class="pvdur">▶ ${dur(r.dur)}</span>` : "")}${raw(r.chat ? `<span class="pvfrom">from chat</span>` : "")}</button>`).join(""))}</div>`
      : html`<div class="card"><p class="note">Nothing here yet. Tap + to add a photo or video.</p></div>`)}
    <p class="note">Leaving this page or the app, or a minute without a tap, closes it. It never appears in the menu, Search results, Today or backups.</p>
    <label class="fab pvadd" aria-label="Add photos or videos">+<input type="file" id="pvFile" accept="image/*,video/*" multiple hidden></label>
  </div>`;
}

const hm = (t: number): string => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
function dayOf(t: number): string {
  const d = new Date(t), today = new Date(), y = new Date(Date.now() - 864e5);
  const same = (a: Date, b: Date): boolean => a.toDateString() === b.toDateString();
  return same(d, today) ? "Today" : same(d, y) ? "Yesterday" : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) });
}
/** The messages, oldest first, with a line for each day; kept at the bottom when you were there. */
function drawMsgs(toEnd = false): void {
  const box = root?.querySelector<HTMLElement>("#pvMsgs"); if (!box) return;
  const atEnd = toEnd || window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 80;
  const items = new Map(pvItems().map((r) => [r.id, r])), me = pvMe();
  let day = "", out = "";
  for (const m of pvMsgs()) {
    const d = dayOf(m.at);
    if (d !== day) { day = d; out += html`<div class="pvday">${d}</div>`; }
    const mine = m.by === me, it = m.item ? items.get(m.item) : undefined;
    const tick = mine ? (allSeen(m) ? `<span class="pvtk seen" aria-label="Seen">✓✓</span>` : `<span class="pvtk" aria-label="Sent">✓</span>`) : "";
    const meta = html`<small>${m.edited ? "edited · " : ""}${hm(m.at)}${m.item && !m.gone ? " · also in Photos" : ""}${raw(tick)}</small>`;
    const body = m.gone ? html`<span class="pvgone">Photo deleted</span>`
      : m.item ? (it ? html`<button type="button" class="pvpic" data-item="${it.id}" aria-label="${isVideo(it) ? "Video" : "Photo"}">${raw(it.thumb ? html`<img src="${it.thumb}" alt="">` : html`<span class="pvfile">${it.name}</span>`)}${raw(isVideo(it) ? html`<span class="pvdur">▶ ${dur(it.dur)}</span>` : "")}</button>` : html`<span class="pvgone">Photo…</span>`)
      : html`<span class="pvtxt">${m.text ?? ""}</span>`;
    out += html`<div class="pvm ${mine ? "me" : "them"}${m.item && !m.gone ? " pic" : ""}" data-msg="${m.id}">${raw(!mine && pvMembers().length > 2 ? html`<b class="pvby">${pvName(m.by)}</b>` : "")}${raw(body)}${raw(meta)}</div>`;
  }
  box.innerHTML = out || html`<p class="note pvempty">No messages yet. Say hello.</p>`;
  if (pvOpen() && document.visibilityState === "visible") markSeen();
  if (atEnd) requestAnimationFrame(() => window.scrollTo(0, document.documentElement.scrollHeight));
}

/** Long-press (or right-click) a message: edit, copy, delete for both; who has seen your own. */
function msgMenu(id: string): void {
  const m = pvMsgs().find((x) => x.id === id); if (!m) return;
  if (Date.now() - menuAt < 800) return;
  menuAt = Date.now();
  const mine = m.by === pvMe(), sb = mine ? seenBy(m) : null;
  const seenLine = sb ? (sb.not.length === 0 && sb.seen.length ? "Seen by everyone" : `${sb.seen.length ? `Seen by ${sb.seen.join(", ")}` : "Not seen yet"}${sb.not.length && sb.seen.length ? ` · not yet: ${sb.not.join(", ")}` : ""}`) : "";
  openSheet("Message", html`${raw(m.text ? html`<p class="pvq ${mine ? "me" : ""}">${m.text}</p>` : "")}${raw(seenLine ? html`<p class="note">${seenLine}</p>` : "")}
    <div class="list pvacts">
      ${raw(canEdit(m) ? `<button type="button" class="row" id="pvMEdit"><b>Edit</b><span class="note">Shows "edited" to everyone</span></button>` : "")}
      ${raw(m.text ? `<button type="button" class="row" id="pvMCopy"><b>Copy</b></button>` : "")}
      ${raw(mine ? `<button type="button" class="row" id="pvMDel"><b class="err">Delete for both</b><span class="note">${m.item ? "Gone from the chat and Photos, on every phone" : "Gone from every phone"}</span></button>` : "")}
    </div><div class="btns"><button type="button" class="btn" id="cx">Close</button></div>`, (sh) => {
    sh.querySelector("#cx")!.addEventListener("click", closeModal);
    sh.querySelector("#pvMEdit")?.addEventListener("click", () => {
      closeModal(); editing = m;
      const inp = root?.querySelector<HTMLInputElement>("#pvText"); if (inp) { inp.value = m.text ?? ""; inp.focus(); }
      const bar = root?.querySelector<HTMLElement>("#pvEditing"); if (bar) bar.hidden = false;
      root?.querySelector("#pvSend")?.replaceChildren("✓");
    });
    sh.querySelector("#pvMCopy")?.addEventListener("click", () => { void navigator.clipboard?.writeText(m.text ?? "").then(() => toast("Copied"), () => toast("Couldn't copy")); closeModal(); });
    sh.querySelector("#pvMDel")?.addEventListener("click", () => { closeModal(); askConfirm(m.item ? "Delete it for everyone? The photo goes from Photos and Drive too." : "Delete this message for everyone?", "Delete", () => { void deleteMsg(m).then(() => toast("Deleted for everyone")); }); });
  });
}
function stopEditing(): void {
  editing = null;
  const bar = root?.querySelector<HTMLElement>("#pvEditing"); if (bar) bar.hidden = true;
  root?.querySelector("#pvSend")?.replaceChildren("➤");
}
function onSend(e: Event): void {
  if ((e.target as HTMLElement).id !== "pvComp") return;
  e.preventDefault();
  const inp = root!.querySelector<HTMLInputElement>("#pvText")!;
  try {
    if (editing) { editMsg(editing, inp.value); stopEditing(); } else sendMsg(inp.value);
    inp.value = "";
    drawMsgs(true);
  } catch (x) { toast(x instanceof Error ? x.message : String(x)); }
  inp.focus();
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
  if (pressed) { pressed = false; return; }   // the end of a long-press isn't a tap
  const k = t.closest<HTMLElement>("[data-k]");
  if (k && root.contains(k)) { void digit(k.dataset.k!); return; }
  poke();
  if (t.closest("#pvClose")) { closeSpace("Close tapped"); location.hash = "#/today"; return; }
  if (t.closest("#pvSet")) { settings(); return; }
  const tb = t.closest<HTMLElement>("button[data-tab]");
  if (tb) { const next = tb.dataset.tab as "photos" | "chat"; if (next !== tab) { tab = next; stopEditing(); draw(); if (tab === "chat") root.querySelector<HTMLInputElement>("#pvText")?.focus({ preventScroll: true }); } return; }
  if (t.closest("#pvEdX")) { stopEditing(); const i = root.querySelector<HTMLInputElement>("#pvText"); if (i) i.value = ""; return; }
  const it = t.closest<HTMLElement>("[data-item]");
  if (it) { const r = pvItems().find((x) => x.id === it.dataset.item); if (r) showViewer(r); }
}
async function onFiles(e: Event): Promise<void> {
  const inp = e.target as HTMLInputElement;
  if ((inp.id !== "pvFile" && inp.id !== "pvChatFile") || !inp.files?.length) return;
  const files = [...inp.files], chat = inp.id === "pvChatFile";
  inp.value = "";
  for (const f of files) {
    try { const id = await addItem(f, (m) => toast(`${f.name}: ${m}`), chat); if (chat) sendMsg("", id); poke(); }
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
      r.addEventListener("submit", onSend);
      r.addEventListener("input", () => poke());   // typing counts as a tap
      // long-press a message (Android also sends contextmenu for it), or right-click
      let press = 0, px = 0, py = 0;
      const msgAt = (ev: Event): string | undefined => (ev.target as HTMLElement).closest<HTMLElement>("[data-msg]")?.dataset.msg;
      r.addEventListener("contextmenu", (ev) => { const id = msgAt(ev); if (id) { ev.preventDefault(); msgMenu(id); } });
      r.addEventListener("pointerdown", (ev) => { const id = msgAt(ev); clearTimeout(press); px = ev.clientX; py = ev.clientY; pressed = false; if (id) press = window.setTimeout(() => { pressed = true; msgMenu(id); }, 550); });
      r.addEventListener("pointermove", (ev) => { if (Math.abs(ev.clientX - px) + Math.abs(ev.clientY - py) > 12) clearTimeout(press); }, { passive: true });
      for (const k of ["pointerup", "pointercancel"]) r.addEventListener(k, () => clearTimeout(press), { passive: true });
      window.addEventListener("scroll", () => clearTimeout(press), { passive: true });
      onPrivate(() => { if (document.body.dataset.mod === "private" && location.hash.startsWith("#/private")) { if (!pvOpen() && viewing) closeViewer(); if (!changingPin) draw(); } });
    }
    // the app redraws pages when anything changes: a PIN half typed stays (only arriving afresh starts again)
    if (!here) { pin = ""; first = ""; changingPin = false; tab = "photos"; editing = null; here = true; }
    if (changingPin) draw2(); else draw();
  },
};
