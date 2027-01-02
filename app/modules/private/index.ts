/**
 * The private space's page (approved design V-Pin, V-Grid, V-View, 4 Dec 2026; chats each with their own lock,
 * 9 Dec 2026). Hidden: reached only through Search (core/private.ts); a typed address shows Today instead.
 * PIN pad (every time; a front-camera photo of each PIN typed) → your chats → a chat: Chat | Photos and videos.
 * Chat (approved 4 Dec 2026): no alerts; ✓ sent, ✓✓ seen by everyone; long-press your own message to edit it
 * (15 minutes), copy it or delete it for both; a photo or video sent in the chat is in Photos too.
 * Part 2 (approved 9 Dec 2026): long-press any message to react (one per person) or reply; 🔍 searches the chat;
 * ＋ sends a photo or video, one to view once (never copied to a Drive; gone once everyone opened it), or a document
 * (read inside the app); 🎤 records a voice note; "typing…" while someone types. Screenshots are blocked app-wide.
 */

import { isNew } from "../../core/look.ts";
import { petals } from "../../sun/parts.ts";
import type { Module } from "../types.ts";
import { config } from "../../core/firebase.ts";
import { isNative, nativeOn, onBackClose } from "../../core/native.ts";
import { html, raw, toast } from "../../core/dom.ts";
import { askConfirm, closeModal, ensureLayer, openSheet } from "../../core/ui.ts";
import { notePrivate } from "../../core/activity.ts";
import { askPushPermission, dotAvailable, pushAllowed, pushMode, pushTest, setPushMode, type PushMode } from "../../core/dot.ts";
import { findPerson, NOT_FOUND, securityCode, type Person } from "../../core/requests.ts";
import { fileSize, pdfPages, shareCopy, type FileRec } from "../../core/files.ts";
import { closeFull, fullOpen, showFull } from "./viewer.ts";
import {
  addItem, addPerson, canEdit, hideMsgs, tickOf, canOpenOnce, doneOnce, isMedia, openedBy, typing, TYPING_MS, whoTyping, checkPin, closeSpace, deleteItem, deleteMsg, deleteRoom, deleteShots, dropUrl, editMsg, enterRoom, itemUrl,
  markSeen, MSG_MAX, onPrivate, onSendFail, openSpace, poke, pvActive, pvAvailable, pvGate, pvItems, pvMe, pvMembers, pvMsgs, pvName, pvOpen, pvRooms,
  pvReacts, pvShots, pvSpace, pvWait, react, REACTS, removeMember, roomInfo, searchMsgs, seenBy, sendMsg, setPin, setShots, changeWord, shotsMine, shotsOn, shotsTold,
  isStarred, startChat, takeShot, unread, renameRoom, sending, fetchAhead, keptHere, onSending, itemUrlWhole, cantSend, driveReport, copyNow, type PvItem, type PvMsg,
} from "../../core/private.ts";

const ICON = "M6 10V7a6 6 0 0 1 12 0v3M5 10h14v11H5z";
let root: HTMLElement | null = null, pin = "", first = "", busy = false, viewing: PvItem | null = null, viewUrl = "";
let tab: "photos" | "chat" = "chat", editing: PvMsg | null = null, replyTo: PvMsg | null = null, menuAt = 0, pressed = false;
let finding = false, q = "";   // search in chat
let picking: Set<string> | null = null, mpicking: Set<string> | null = null;   // select mode: messages, media (10 Dec 2026)
let typingTimer = 0, playing = "", playUrl = "";
// the chat like WhatsApp (approved mockups ChatMain / ChatHold, 10 Dec 2026): line icons
const IC = {
  back: "M15 5l-7 7 7 7", find: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5", lock: "M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3",
  people: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-5-6",
  attach: "M21 11l-9 9a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8", mic: "M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  send: "M4 12l16-8-6 16-3-7z", ok: "M5 12l4 4 10-10", down: "M6 9l6 6 6-6", reply: "M10 9V5l-7 7 7 7v-4c5 0 8 1 11 5-1-6-4-11-11-11",
  copy: "M8 8h12v12H8zM4 16V4h12", gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.5-1.5L17 5l-3-1-1 2h-2l-1-2-3 1 .5 1.8L6 8.3 4 8l-1 3 2 1-2 1 1 3 2-.3 1.5 1.5L7 19l3 1 1-2h2l1 2 3-1-.5-1.8 1.5-1.5 2 .3 1-3z", edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4", trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
};
const ic = (k: keyof typeof IC): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[k]}"/></svg>`;
const coarse = (): boolean => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;   // the typing line; the voice note playing
let rec: { mr: MediaRecorder; chunks: Blob[]; at: number; tick: number; stream: MediaStream } | null = null;

const when = (t: number): string => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const dur = (s?: number): string => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "");
const isVideo = (r: PvItem): boolean => r.mime.startsWith("video/");

function pinPad(title: string, sub: string): string {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((k) =>
    k === "" ? "<span></span>" : html`<button type="button" class="pvk" data-k="${k}" ${busy ? "disabled" : ""} aria-label="${k === "del" ? "Delete" : k}">${k === "del" ? "Delete" : k}</button>`).join("");
  // approved mockup RvPin (10 Dec 2026): a dark top with a lock tile, big round keys, full screen
  // each digit lights a petal
  return html`<div class="pvlock"><div class="pvhero s-card"><a class="pvx topb" href="#/" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></a>${raw(isNew() ? html`<div class="o-pin" role="img" aria-label="${String(pin.length)} of 6">${raw([0, 1, 2, 3, 4, 5].map((i) => `<i${i < pin.length ? ' class="on"' : ""}></i>`).join(""))}</div>` : petals(pin.length, 6, [], `${String(pin.length)} of 6`))}<h2 aria-level="1">${title}</h2><p>${sub}</p></div><div class="pvkeys">${raw(keys)}</div>
    <p class="note pvc">${pvWait() ? `Too many wrong tries. Wait ${pvWait()} minute${pvWait() === 1 ? "" : "s"}.` : "5 wrong tries: it closes, and Search stops answering the word for 30 minutes."}</p></div>`;
}

/** Files sent in a chat: documents (not photos, videos, voice notes or view-once). */
const isFile = (r: PvItem): boolean => !isMedia(r) && !r.once && !r.mime.startsWith("audio/");
let mq = "";   // the search on Media & files
/** What the search on Media & files leaves: Select all takes these, never one that isn't on the page. */
const mediaShown = (): PvItem[] => { const words = mq.toLowerCase().split(/\s+/).filter(Boolean); return pvItems().filter((r) => (isMedia(r) || isFile(r)) && (!words.length || words.every((w) => `${r.name} ${pvName(r.by)}`.toLowerCase().includes(w)))); };
/** Media & files: photos and videos, then files, both narrowed by the search (approved mockup PvMedia, 10 Dec 2026). */
function mediaBody(): string {
  const words = mq.trim(), all = mediaShown(), items = all.filter(isMedia), files = all.filter(isFile);
  const grid = items.length ? html`<div class="pvgrid${mpicking ? " picking" : ""}">${raw(items.map((r) => html`<button type="button" class="pvtile${mpicking?.has(r.id) ? " picked" : ""}" data-item="${r.id}" aria-label="${isVideo(r) ? "Video" : "Photo"} from ${pvName(r.by)}, ${when(r.added)}">${raw(r.thumb ? html`<img src="${r.thumb}" alt="">` : html`<span class="pvfile">${r.name}</span>`)}${raw(isVideo(r) ? html`<span class="pvdur">▶ ${dur(r.dur)}</span>` : "")}${raw(r.chat ? `<span class="pvfrom">from chat</span>` : "")}</button>`).join(""))}</div>`
    : html`<p class="note">${words.length ? "No photo or video matches." : "No photos or videos yet. Tap + to add some."}</p>`;
  const list = files.length ? html`<div class="list pvfiles${mpicking ? " picking" : ""}">${raw(files.map((r) => html`<button type="button" class="row pvfilerow${mpicking?.has(r.id) ? " picked" : ""}" data-item="${r.id}"><span class="pvfic" aria-hidden="true">${raw(FILE_IC)}</span><span class="main"><span class="t">${r.name}</span><span class="s">${r.mime === "application/pdf" ? "PDF · " : ""}${fileSize(r.size)} · ${r.by === pvMe() ? "You" : pvName(r.by)} · ${when(r.added)}</span></span></button>`).join(""))}</div>`
    : html`<p class="note">${words.length ? "No file matches." : "No files yet. Send one in the chat with the paperclip."}</p>`;
  // Select, in sight (24 Dec 2026: only press and hold did it, and he couldn't find it)
  const pick = !mpicking && items.length + files.length ? `<span><button type="button" class="lnk" id="pvMSelOn">Select</button><button type="button" class="lnk" id="pvMSelAll">Select all</button></span>` : "";
  return html`<div class="pvsech"><h3 class="pvsec">Photos and videos · ${String(items.length)}</h3>${raw(pick)}</div>${raw(grid)}<h3 class="pvsec">Files · ${String(files.length)}</h3>${raw(list)}
    <p class="note">Only the people in this chat see these. Leaving this page or the app, or a minute without a tap, closes it.</p>`;
}
const FILE_IC = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7zM14 3v5h5"/></svg>`;
function renameSheet(): void {
  const home = pvActive(); if (!home) return;
  openSheet("Chat name", html`<div class="f"><label for="pvNewName">Chat name</label><input id="pvNewName" type="text" maxlength="40" autocomplete="off" value="${roomInfo(home).name}"></div>
    <p class="note">Everyone in the chat sees the new name. Anyone in it can change it.</p>
    <div class="btns"><button type="button" class="btn pri" id="pvNameGo">Save</button><button type="button" class="btn" id="cx">Cancel</button></div>`, (sh) => {
    sh.querySelector("#cx")!.addEventListener("click", closeModal);
    sh.querySelector("#pvNameGo")!.addEventListener("click", () => {
      try { renameRoom(home, sh.querySelector<HTMLInputElement>("#pvNewName")!.value); closeModal(); toast("Renamed"); root?.querySelector(".pvwrap")?.removeAttribute("data-room"); draw(); }
      catch (e) { toast(e instanceof Error ? e.message : String(e)); }
    });
  });
}

let shownRoom = "";
function draw(): void { drawView(); sidePane(); }
/** On a laptop your chats stay at the left while one is open (approved mockup WebPrivate). */
let paneShown = "";
function sidePane(): void {
  const old = root?.querySelector<HTMLElement>(".pvpane");
  if (!root || window.innerWidth < 900 || !pvOpen() || !pvActive()) { old?.remove(); return; }
  const t = document.createElement("template"); t.innerHTML = listHtml();
  t.content.querySelector("#pvClose")?.remove();   // the open chat has it
  t.content.querySelectorAll<HTMLElement>(".pvroomrow").forEach((r) => { if (r.dataset.room === pvActive()) { r.classList.add("on"); r.setAttribute("aria-current", "true"); } });
  const box = t.content.querySelector<HTMLElement>(".pvwrap")!, now = box.innerHTML;
  if (old && now === paneShown) return;   // a rebuild under a finger loses the tap
  paneShown = now;
  const p = old ?? document.createElement("aside"); p.className = "pvpane"; p.setAttribute("aria-label", "Your chats"); p.innerHTML = now;
  if (!old) root.append(p);
}
function drawView(): void {
  if (!pvOpen()) closeFull();   // the space closed (locked, timed out): the full-screen viewer goes too
  { const a = pvOpen() ? pvActive() : ""; if (a !== shownRoom) { dropFull(); shownRoom = a; } }
  if (!root) return;
  const sp = pvSpace();
  if (!pvAvailable()) { document.body.classList.remove("pvchat"); root.innerHTML = html`<div class="pvlock"><p class="note">Only in the phone app.</p></div>`; return; }
  if (!sp || (!pvGate() && !pvOpen())) { if (config().emulators) console.info(`private space: away (${sp ? "shut" : "none"})`); if (location.hash.startsWith("#/private")) location.hash = "#/today"; return; }
  if (!sp.pinHash) {
    document.body.classList.remove("pvchat");
    root.innerHTML = pinPad(first ? "Once more" : "Choose a PIN", first ? "The same 6 digits again" : "6 digits, only for this. Not your phone's PIN.");
    return;
  }
  if (!pvOpen()) { document.body.classList.add("pvchat"); root.innerHTML = pinPad(isNew() ? "Enter PIN" : "Private", isNew() ? "" : "Enter its PIN"); return; }
  // the list, a chat and its media fill the screen (approved mockups PvList / ChatMain / PvMedia, 10 Dec 2026)
  document.body.classList.add("pvchat");
  if (!pvActive()) { if (setOpen) drawSettings(); else drawList(); return; }
  const items = pvItems().filter(isMedia), files = pvItems().filter(isFile), ms = pvMembers(), others = ms.filter((m) => m.id !== pvMe());
  const typers = tab === "chat" ? whoTyping() : [];
  const who = typers.length ? `${typers.join(", ")} ${typers.length === 1 ? "is" : "are"} typing…` : others.length ? `You and ${others.map((m) => m.name || "them").join(", ")}` : "Only you so far";
  clearTimeout(typingTimer);
  if (typers.length) typingTimer = window.setTimeout(draw, TYPING_MS + 300);
  const n = unread();
  const tabs = html`<button type="button" role="tab" class="${tab === "chat" ? "on" : ""}" aria-selected="${String(tab === "chat")}" data-tab="chat">Chat${raw(n && tab !== "chat" ? html`<span class="pvdot" aria-label="${String(n)} unread">${String(n)}</span>` : "")}</button><button type="button" role="tab" class="${tab === "photos" ? "on" : ""}" aria-selected="${String(tab === "photos")}" data-tab="photos">Media &amp; files · ${String(items.length + files.length)}</button>`;
  // while chatting, only the messages are redrawn: what's being typed stays
  const shown = root.querySelector<HTMLElement>(".pvwrap");
  if (shown && shown.dataset.view === tab && tab === "chat" && shown.dataset.room === pvActive() && !picking && !shown.querySelector(".pvsel")) {
    root.querySelector("#pvTabs")!.innerHTML = tabs;
    root.querySelector(".pvwho")!.textContent = who;
    { const nb = root.querySelector("#pvName b"); const nm = roomInfo(pvActive()).name; if (nb && nb.textContent !== nm) nb.textContent = nm; }
    root.querySelector(".pvwho")!.classList.toggle("typing", typers.length > 0);
    drawMsgs();
    return;
  }
  const info = roomInfo(pvActive());
  // selecting, like WhatsApp (approved mockup, 11 Dec 2026): the count, then reply (one), copy, delete
  const selBar = picking ? html`<div class="pvhead pvsel"><button type="button" class="pvhb" id="pvSelX" aria-label="Stop selecting">✕</button><b class="pvselN" aria-label="${String(picking.size)} selected">${String(picking.size)}</b>${raw(picking.size === 1 ? `<button type="button" class="pvhb" id="pvSelRe" aria-label="Reply">${ic("reply")}</button>` : "")}<button type="button" class="pvhb" id="pvSelCopy" aria-label="Copy">${raw(ic("copy"))}</button><button type="button" class="pvhb" id="pvSelDel" aria-label="Delete" ${picking.size ? "" : "disabled"}>${raw(ic("trash"))}</button></div>`
    : mpicking ? html`<div class="pvhead pvsel"><button type="button" class="pvhb" id="pvMSelX" aria-label="Stop selecting">✕</button><b class="pvselN">${String(mpicking.size)} selected</b><button type="button" class="lnk" id="pvMSelAll">Select all</button><button type="button" class="btn sm danger" id="pvMSelDel" ${mpicking.size ? "" : "disabled"}>Delete</button></div>` : "";
  const top = selBar || html`<div class="pvhead">
      <button type="button" class="pvhb" id="pvBack" aria-label="Back to your chats">${raw(ic("back"))}</button>
      <span class="pvav" aria-hidden="true">${(info.name || "?").slice(0, 1).toUpperCase()}</span>
      <h1 class="pvsr">${info.name}</h1><button type="button" class="pvroom" id="pvName" aria-label="Rename this chat"><b>${info.name}</b><span class="note pvwho${typers.length ? " typing" : ""}">${who}</span></button>
      <button type="button" class="pvhb" id="pvClose" aria-label="Close and lock">${raw(ic("lock"))}</button><button type="button" class="pvhb pvmore" id="pvMenu" aria-label="More" aria-expanded="false">⋮</button>
      <div class="pvmenu" id="pvMenuBox" hidden role="menu"><button type="button" role="menuitem" id="pvRoomSet">People</button><button type="button" role="menuitem" id="pvMedia">Media &amp; files</button><button type="button" role="menuitem" id="pvFind">Search</button><button type="button" role="menuitem" id="pvClear">Clear chat</button>${raw(info.owner ? `<button type="button" role="menuitem" class="bad" id="pvDelChat">Delete chat</button>` : "")}</div></div>
    <div class="pvtabs" id="pvTabs" role="tablist">${raw(tabs)}</div>`;
  if (tab === "chat") {
    root.innerHTML = html`<div class="pvwrap pvchatwrap" data-view="chat" data-room="${pvActive()}">${raw(top)}
      <div class="pvfind" id="pvFindBar" ${finding ? "" : "hidden"}><input id="pvQ" type="search" placeholder="Search this chat" aria-label="Search this chat" autocomplete="off" value="${q}"><span class="note" id="pvQn"></span><button type="button" class="lnk" id="pvFindX">Done</button></div>
      <div class="pvmsgs" id="pvMsgs" aria-live="polite"></div>
      <div class="pvediting" id="pvEditing" hidden><span>Editing message</span><button type="button" class="lnk" id="pvEdX">Cancel</button></div>
      <div class="pvquote" id="pvReplying" ${replyTo ? "" : "hidden"}><div class="pvqin"><b id="pvReWho">${replyTo ? (replyTo.by === pvMe() ? "You" : pvName(replyTo.by)) : ""}</b><span id="pvReTxt">${replyTo ? snippet(replyTo) : ""}</span></div><button type="button" class="pvqx" id="pvReX" aria-label="Don't reply">✕</button></div>
      <button type="button" class="pvdown" id="pvDown" aria-label="Go to the newest message" hidden>${raw(ic("down"))}</button>
      <form class="pvcomp" id="pvComp" autocomplete="off">
        <input type="file" id="pvChatFile" accept="image/*,video/*" multiple hidden><input type="file" id="pvOnceFile" accept="image/*,video/*" hidden><input type="file" id="pvDocFile" multiple hidden>
        <div class="pvbox"><button type="button" class="pvin" id="pvPlus" aria-label="Send a photo, video or document">${raw(ic("attach"))}</button>
        <textarea id="pvText" rows="1" maxlength="${String(MSG_MAX)}" placeholder="Message" aria-label="Message" enterkeyhint="enter"></textarea></div>
        <button type="button" class="pvround" id="pvMic" aria-label="Record a voice note">${raw(ic("mic"))}</button>
        <button type="submit" class="pvround" id="pvSend" aria-label="Send" hidden>${raw(ic("send"))}</button>
      </form>
      <div class="pvrec" id="pvRec" hidden><span class="pvrecdot" aria-hidden="true"></span><span id="pvRecT">0:00</span><span class="note">Recording a voice note</span><button type="button" class="lnk" id="pvRecX">Cancel</button><button type="button" class="btn pri sm" id="pvRecGo">Send</button></div>
      <audio id="pvAudio" hidden></audio>
      </div>`;
    drawMsgs(true);
    return;
  }
  root.innerHTML = html`<div class="pvwrap pvchatwrap" data-view="photos">${raw(top)}
    <div class="pvfind pvmfind"><input id="pvMQ" type="search" placeholder="Search photos and files" aria-label="Search photos and files" autocomplete="off" value="${mq}"></div>
    <div class="pvmbody" id="pvMBody">${raw(mediaBody())}</div>
    <label class="fab pvadd" aria-label="Add photos or videos">+<input type="file" id="pvFile" accept="image/*,video/*" multiple hidden></label>
  </div>`;
}

/** Your chats, newest message first (approved 9 Dec 2026). */
function listHtml(): string {
  const owner = pvSpace()?.role === "owner";
  const rooms = pvRooms().map((r) => ({ r, i: roomInfo(r.home) })).sort((a, b) => (b.i.last?.at ?? b.r.made) - (a.i.last?.at ?? a.r.made));
  const its = new Map(pvItems().map((x) => [x.id, x]));
  const prev = (m?: PvMsg): string => { if (!m) return "No messages yet"; const it = m.item ? its.get(m.item) : undefined;
    return `${m.by === pvMe() ? "You: " : ""}${m.gone ? "Deleted" : it ? (isMedia(it) ? (isVideo(it) ? "Video" : "Photo") : it.mime.startsWith("audio/") ? "Voice note" : it.once ? "View once" : it.name) : m.item ? "Photo or video" : (m.text ?? "").slice(0, 60)}`; };
  // the new design (drawing ChatList): each chat has its own PIN, so its last message doesn't show here
  if (isNew()) return html`<div class="pvwrap pvchatwrap" data-view="list">
    <div class="pvhead"><span class="pvroom pvlisttitle" role="heading" aria-level="1"><b>Chats</b></span><button type="button" class="pvhb o-lockb" id="pvClose">${raw(ic("lock"))}Lock</button></div>
    <div class="pvlistbody o-stack">${raw(rooms.length ? html`<div class="list pvrooms">${raw(rooms.map(({ r, i }) => html`<button type="button" class="row pvroomrow" data-room="${r.home}"><span class="pvav">${(i.name || "?").slice(0, 1).toUpperCase()}</span><span class="main"><span class="t">${i.name}</span><span class="s">${i.last ? hm(i.last.at) : "No messages yet"}</span></span><span class="pvrt">${raw(i.unread ? html`<span class="o-new">${String(i.unread)} new</span>` : "")}</span></button>`).join(""))}</div>` : html`<p class="note pvempty">${owner ? "No chats yet." : "No chats yet. The owner adds you to one."}</p>`)}
    ${raw(owner ? `<button type="button" class="o-ob" id="pvNewChat">New chat</button>` : "")}
    <div class="list pvrooms"><button type="button" class="row pvroomrow" id="pvSet"><span class="main"><span class="t">Settings</span><span class="s">Word, PIN, copies and notifications</span></span><span class="chev" aria-hidden="true">›</span></button></div>
    <p class="note pvlistnote">Each chat has its own PIN, so its messages do not show here. It locks after one minute without a tap.</p></div></div>`;
  return html`<div class="pvwrap pvchatwrap" data-view="list">
    <div class="pvhead"><span class="pvroom pvlisttitle" role="heading" aria-level="1"><b>Private</b></span><button type="button" class="pvhb" id="pvSet" aria-label="Settings">${raw(ic("gear"))}</button><button type="button" class="pvhb" id="pvClose" aria-label="Close and lock">${raw(ic("lock"))}</button></div>
    <div class="pvlistbody">${raw(rooms.length ? html`<div class="list pvrooms">${raw(rooms.map(({ r, i }) => html`<button type="button" class="row pvroomrow" data-room="${r.home}">
        <span class="pvav">${(i.name || "?").slice(0, 1).toUpperCase()}</span>
        <span class="main"><span class="t">${i.name}</span><span class="s">${prev(i.last)}</span></span>
        <span class="pvrt"><small>${i.last ? hm(i.last.at) : ""}</small>${raw(i.unread ? html`<span class="pvdot">${String(i.unread)}</span>` : "")}</span></button>`).join(""))}</div>`
      : html`<p class="note pvempty">${owner ? "No chats yet. Start one with +." : "No chats yet. The owner adds you to one."}</p>`)}
    <p class="note pvlistnote">Each chat has its own lock. Leaving the app, or a minute without a tap, closes it.</p></div>
    ${raw(owner ? `<button type="button" class="fab pvadd" id="pvNewChat" aria-label="New chat">+</button>` : "")}</div>`;
}
function drawList(): void {
  if (!root) return;
  const markup = listHtml();
  // redrawn only when something on it changed: a rebuild under a finger loses the tap
  if (root.querySelector('.pvwrap[data-view="list"]') && markup === listShown) return;
  listShown = markup; root.innerHTML = markup;
}
let listShown = "";
/** Finds someone by their sign-up email, then `go` with them (New chat, Add someone): approved 10 Dec 2026. */
function emailField(s: HTMLElement, onFound: (p: Person | null) => void): void {
  const em = s.querySelector<HTMLInputElement>("#pvEmail")!, who = s.querySelector<HTMLElement>("#pvWho")!;
  em.addEventListener("input", () => { who.hidden = true; onFound(null); });
  s.querySelector("#pvFindP")!.addEventListener("click", async (e) => {
    const b = e.currentTarget as HTMLButtonElement; b.disabled = true; b.textContent = "Looking…";
    try {
      const p = await findPerson(em.value);
      if (!p) { toast(NOT_FOUND); onFound(null); return; }
      who.innerHTML = html`<span class="pvav">${p.name.slice(0, 1).toUpperCase()}</span><span><b>${p.name}</b><small>They'll be asked to accept</small></span>`;
      who.hidden = false; onFound(p);
    } catch (x) { toast(x instanceof Error ? x.message : String(x)); onFound(null); }
    finally { b.disabled = false; b.textContent = "Find"; }
  });
}
const emailHtml = html`<div class="f"><label for="pvEmail">Their email (the one they signed up with)</label><div class="pvemrow"><input id="pvEmail" type="email" autocomplete="off" placeholder="name@gmail.com"><button type="button" class="btn sm" id="pvFindP">Find</button></div></div><div class="pvwhofound" id="pvWho" hidden></div>`;
/** + New chat (owner): a name and someone found by email; they accept from their app. */
function newChatSheet(): void {
  let who: Person | null = null;
  // email only (owner, 10 Dec 2026): the chat takes their name; it can be renamed in the chat (approved mockup)
  openSheet("New chat", html`<p class="note" style="margin-top:0">Who do you want to chat with?</p>
    <div class="f"><label for="pvEmail">Their email (the one they signed up with)</label><input id="pvEmail" type="email" autocomplete="off" placeholder="name@gmail.com" enterkeyhint="go"></div>
    <div class="pvfound" id="pvWho" hidden></div>
    <div class="btns"><button type="button" class="btn pri" id="pvGo">Find</button><button type="button" class="btn" id="cx">Cancel</button></div>
    <p class="note">They accept from their app, with their own secret word and PIN.</p>`, (s) => {
    const em = s.querySelector<HTMLInputElement>("#pvEmail")!, box = s.querySelector<HTMLElement>("#pvWho")!, b = s.querySelector<HTMLButtonElement>("#pvGo")!;
    em.addEventListener("input", () => { who = null; box.hidden = true; b.textContent = "Find"; });
    em.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); b.click(); } });
    s.querySelector("#cx")!.addEventListener("click", closeModal);
    b.addEventListener("click", () => void (async () => {
      b.disabled = true;
      try {
        if (!who) {
          b.textContent = "Looking…"; who = await findPerson(em.value);
          if (!who) { b.textContent = "Find"; toast(NOT_FOUND); return; }
          box.innerHTML = html`<span class="pvav">${who.name.slice(0, 1).toUpperCase()}</span><span class="main"><b>${who.name}</b><small>The chat will be called ${who.name}</small></span><span class="pvok" aria-hidden="true">✓</span>`;
          box.hidden = false; b.textContent = "Send chat request"; return;
        }
        b.textContent = "Sending…";
        await startChat(who.name, who); closeModal(); tab = "chat"; draw(); toast(`Request sent to ${who.name}`);
      } catch (e) { b.textContent = who ? "Send chat request" : "Find"; toast(e instanceof Error ? e.message : String(e)); }
      finally { b.disabled = false; }
    })());
  });
}
/** A chat's people, each with the security code to compare once; the owner also adds, removes and deletes. */
function roomSheet(): void {
  const ms = pvMembers(), info = roomInfo(pvActive()), owner = info.owner;
  let who: Person | null = null;
  openSheet(info.name, html`<div class="list">${raw(ms.map((m) => html`<div class="row pvperson"><div class="main"><div class="t">${m.id === pvMe() ? "You" : m.name || "Them"}</div>${raw(m.id === pvMe() ? "" : html`<div class="s">Security code <b class="pvcodeval" data-code="${m.id}">…</b></div>`)}</div>${raw(m.id === pvMe() ? (owner ? `<span class="amt mut">owner</span>` : "") : owner ? html`<button type="button" class="btn sm" data-rm="${m.id}" aria-label="Remove ${m.name}">Remove</button>` : "")}</div>`).join(""))}</div>
    <p class="note">Compare each security code with that person once, in person or on a call. If it matches, nobody in between can read this chat.</p>
    ${raw(owner ? html`<h3 class="pvsec">Add someone</h3>${raw(emailHtml)}
    <div class="btns"><button type="button" class="btn pri" id="pvInv">Send request</button><button type="button" class="btn danger" id="pvDelRoom">Delete chat</button><button type="button" class="btn" id="cx">Close</button></div>
    <p class="note">A chat has 5 people at most.</p>` : html`<div class="btns"><button type="button" class="btn" id="cx">Close</button></div>`)}`, (s) => {
    s.querySelectorAll<HTMLElement>("[data-code]").forEach((el) => { void securityCode(pvMe(), el.dataset.code!).then((c) => { el.textContent = c; }, () => { el.textContent = "not available yet"; }); });
    s.querySelector("#cx")!.addEventListener("click", closeModal);
    if (!owner) return;
    emailField(s, (p) => { who = p; });
    s.querySelector("#pvInv")!.addEventListener("click", () => { if (!who) { toast("Find them by their email first."); return; } void addPerson(who).then(() => { closeModal(); toast(`Request sent to ${who!.name}`); }, (e) => toast(e instanceof Error ? e.message : String(e))); });
    s.querySelectorAll<HTMLElement>("[data-rm]").forEach((b) => b.addEventListener("click", () => askConfirm("Take them out of this chat? They stop seeing it.", "Remove", () => { void removeMember(b.dataset.rm!).then(() => { closeModal(); toast("Removed"); }); })));
    s.querySelector("#pvDelRoom")!.addEventListener("click", () => askConfirm(`Delete ${info.name} for everyone? Its messages, photos and videos go from every phone and Drive.`, "Delete chat", () => { void deleteRoom().then(() => { closeModal(); toast("Chat deleted"); draw(); }); }));
  });
}
/** Every photo taken when a PIN was typed on this phone (only you see them). */
function shotsSheet(): void {
  // null: looking; a set: selecting (Select, or press and hold). `big`: one photo opened. (approved 24 Dec 2026)
  let sel: Set<string> | null = null, big = "", sure = false, held = false, press = 0;
  const cap = (x: ReturnType<typeof pvShots>[number]): string => `${when(x.at)} · ${x.ok ? "right PIN" : "wrong PIN"}`;
  const body = (): string => {
    const all = pvShots(), one = all.find((x) => x.id === big);
    if (one) return html`<figure class="pvshot one ${one.ok ? "" : "bad"}"><img src="${one.img}" alt=""><figcaption>${cap(one)}</figcaption></figure>
      ${raw(sure ? html`<p class="pvshask" role="alert">Delete this photo? It can't be brought back.</p>` : "")}
      <div class="btns"><button type="button" class="btn" id="shBack">${sure ? "Cancel" : "Back"}</button><button type="button" class="btn danger" id="shDel">Delete</button></div>`;
    if (!all.length) return `<p class="note">None yet.</p><div class="btns"><button type="button" class="btn" id="cx">Close</button></div>`;
    const n = sel?.size ?? 0, some = `${String(n)} photo${n === 1 ? "" : "s"}`;
    return html`<div class="pvshbar"><span aria-live="polite">${sel ? `${String(n)} selected` : `${String(all.length)} photo${all.length === 1 ? "" : "s"}`}</span><button type="button" class="lnk" id="${sel ? "shAll" : "shSel"}">${sel ? (n === all.length ? "Select none" : "Select all") : "Select"}</button>${raw(sel ? "" : `<button type="button" class="lnk" id="shAll">Select all</button>`)}</div>
      <div class="pvshots">${raw(all.map((x) => { const on = !!sel?.has(x.id);
        return html`<button type="button" class="pvshot ${x.ok ? "" : "bad"}${on ? " on" : ""}" data-shot="${x.id}" ${raw(sel ? `aria-pressed="${String(on)}"` : "")} aria-label="${cap(x)}"><img src="${x.img}" alt="" draggable="false">${raw(sel ? `<i class="pvshtk" aria-hidden="true">${on ? "✓" : ""}</i>` : "")}<small>${when(x.at)}<b>${x.ok ? "right PIN" : "wrong PIN"}</b></small></button>`; }).join(""))}</div>
      <div class="pvshft">${raw(sure ? html`<p class="pvshask" role="alert">Delete ${some}? They can't be brought back.</p>` : "")}
      <div class="btns">${raw(sel ? html`<button type="button" class="btn" id="shNo">Cancel</button><button type="button" class="btn danger" id="shDel" ${n ? "" : "disabled"}>Delete${n ? ` ${String(n)}` : ""}</button>` : html`<button type="button" class="btn" id="cx">Close</button>`)}</div></div>`;
  };
  openSheet("Photos at the PIN", `<div id="pvSh">${body()}</div>`, (s) => {
    const box = s.querySelector<HTMLElement>("#pvSh")!, draw = (): void => { box.innerHTML = body(); };
    box.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (held) { held = false; return; }   // the end of a press-and-hold isn't a tap
      if (t.closest("#cx")) { closeModal(); return; }
      if (t.closest("#shSel")) { sel = new Set(); draw(); return; }
      if (t.closest("#shAll")) { const all = pvShots(); sel = new Set(sel?.size === all.length ? [] : all.map((x) => x.id)); sure = false; draw(); return; }
      if (t.closest("#shNo")) { if (sure) sure = false; else sel = null; draw(); return; }
      if (t.closest("#shBack")) { if (sure) sure = false; else big = ""; draw(); return; }
      if (t.closest("#shDel")) {
        if (!sure) { sure = true; draw(); return; }
        const ids = big ? [big] : [...(sel ?? [])];
        deleteShots(ids); sel = null; big = ""; sure = false; draw(); toast(ids.length === 1 ? "Photo deleted" : `${String(ids.length)} photos deleted`); return;
      }
      const id = t.closest<HTMLElement>("[data-shot]")?.dataset.shot; if (!id) return;
      sure = false;
      if (sel) { if (sel.has(id)) sel.delete(id); else sel.add(id); } else big = id;
      draw();
    });
    // press and hold a photo: selecting starts with it
    let x0 = 0, y0 = 0; const off = (): void => { window.clearTimeout(press); };
    box.addEventListener("pointerdown", (e) => { off(); held = false; const id = (e.target as HTMLElement).closest<HTMLElement>("[data-shot]")?.dataset.shot; x0 = e.clientX; y0 = e.clientY; if (id && !sel) press = window.setTimeout(() => { held = true; sel = new Set([id]); draw(); }, 550); });
    box.addEventListener("pointermove", (e) => { if (Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 12) off(); }, { passive: true });
    box.addEventListener("pointerup", () => { off(); if (held) window.setTimeout(() => { held = false; }, 350); }); box.addEventListener("pointercancel", off);
    box.addEventListener("contextmenu", (e) => { if ((e.target as HTMLElement).closest("[data-shot]")) e.preventDefault(); });
  });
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
  const atEnd = toEnd || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const items = new Map(pvItems().map((r) => [r.id, r])), me = pvMe(), all = pvMsgs(), byId = new Map(all.map((m) => [m.id, m])), reacts = pvReacts();
  const hits = finding && q.trim() ? searchMsgs(q) : null, n = root?.querySelector<HTMLElement>("#pvQn");
  if (n) n.textContent = hits ? (hits.length ? `${String(hits.length)} found` : "None found") : "";
  let day = "", out = "";
  for (const m of hits ? [...hits].reverse() : all) {
    const d = dayOf(m.at);
    if (d !== day) { day = d; out += html`<div class="pvday">${d}</div>`; }
    const mine = m.by === me, it = m.item ? items.get(m.item) : undefined;
    // ✓ sent, ✓✓ delivered, blue ✓✓ read (like WhatsApp, 10 Dec 2026); a clock until the cloud has it (12 Dec 2026)
    const tk = mine ? tickOf(m) : null;
    const tick = tk === "wait" ? `<span class="pvtk wait" aria-label="Sending"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg></span>` : tk === "read" ? `<span class="pvtk seen" aria-label="Read">✓✓</span>` : tk === "delivered" ? `<span class="pvtk" aria-label="Delivered">✓✓</span>` : tk ? `<span class="pvtk" aria-label="Sent">✓</span>` : "";
    const meta = html`<small>${raw(isStarred(m.id) ? '<span class="pvstar" aria-label="Starred">★</span> ' : "")}${m.edited ? "edited · " : ""}${hm(m.at)}${m.item && !m.gone && it && isMedia(it) ? " · also in Photos" : ""}${raw(tick)}</small>`;
    const body = m.gone ? html`<span class="pvgone">${m.once ? "View once · opened" : "Photo deleted"}</span>`
      : m.item && it && it.once ? onceBubble(it, mine)
      : m.item && it && it.mime.startsWith("audio/") ? html`<button type="button" class="pvvoice${playing === it.id ? " on" : ""}" data-voice="${it.id}" aria-label="${playing === it.id ? "Stop" : "Play"} voice note">${playing === it.id ? "⏸" : "▶"}<span class="pvwave" aria-hidden="true"></span><span>${dur(it.dur) || "0:00"}</span></button>`
      : m.item && it && !isMedia(it) ? html`<button type="button" class="pvdoc" data-item="${it.id}" aria-label="Document ${it.name}"><span class="pvdocic" aria-hidden="true">📄</span><span><b>${it.name}</b><small>${fileSize(it.size)}${it.mime === "application/pdf" ? " · PDF" : ""}</small></span></button>`
      : m.item ? (it ? mediaBubble(it, mine) : html`<span class="pvgone">Photo…</span>`)
      : html`<span class="pvtxt">${raw(hits ? marked(m.text ?? "", q) : html`${m.text ?? ""}`)}</span>`;
    const src = m.re ? byId.get(m.re) : undefined;
    const quote = m.re ? (src ? html`<button type="button" class="pvre" data-jump="${src.id}"><b>${src.by === me ? "You" : pvName(src.by)}</b><span>${snippet(src)}</span></button>` : html`<span class="pvre gone"><span>Message deleted</span></span>`) : "";
    const rs = reacts.get(m.id) ?? [], counts = new Map<string, number>();
    for (const r of rs) counts.set(r.e, (counts.get(r.e) ?? 0) + 1);
    const chips = rs.length ? html`<div class="pvrx">${raw([...counts].map(([e, c]) => html`<button type="button" class="pvrc ${rs.some((r) => r.by === me && r.e === e) ? "mine" : ""}" data-rx="${m.id}" data-e="${e}" aria-label="${e} ${String(c)}">${e}${c > 1 ? String(c) : ""}</button>`).join(""))}</div>` : "";
    out += html`<div class="pvmw ${mine ? "me" : "them"}${picking?.has(m.id) ? " picked" : ""}"><div class="pvm ${mine ? "me" : "them"}${m.item && !m.gone ? " pic" : ""}${hits ? " hit" : ""}" data-msg="${m.id}">${raw(!mine && pvMembers().length > 2 ? html`<b class="pvby">${pvName(m.by)}</b>` : "")}${raw(quote)}${raw(body)}${raw(meta)}</div>${raw(chips)}</div>`;
  }
  box.innerHTML = out || (hits ? "" : html`<p class="note pvempty">No messages yet. Say hello.</p>`);
  if (hits) return;
  if (pvOpen() && document.visibilityState === "visible") markSeen();
  if (atEnd) requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; downBtn(); });
  fetchMedia(all.filter((m) => m.item && !m.gone).map((m) => items.get(m.item!)).filter((x): x is PvItem => !!x));
}

/* ---------- photos and videos in the chat (approved mockup, 11 Dec 2026) ---------- */
const full = new Map<string, string>();   // photo id → the full picture, opened from this phone's copy
const ahead = new Set<string>();
const onWifi = (): boolean => (navigator as Navigator & { connection?: { type?: string } }).connection?.type === "wifi";
const mb = (n: number): string => n >= 1048576 ? `${(n / 1048576).toFixed(n >= 10 * 1048576 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
/** A photo or video bubble: the picture at once; a ring while it's being sent (here) or "Sending…" (to the others);
    a photo's full picture once it's on this phone; a video's length and size. */
function mediaBubble(it: PvItem, mine: boolean): string {
  const up = sending.get(it.id), pct = up ? Math.round((up.done / up.n) * 100) : 0;
  const img = full.get(it.id) ?? it.thumb;
  const pic = img ? html`<img src="${img}" alt="">` : html`<span class="pvfile">${isVideo(it) ? "Video" : it.name}</span>`;
  const over = up ? html`<span class="pvring" style="--p:${String(pct)}" aria-label="Sending, ${String(pct)}%"><span>${String(pct)}%</span></span>`
    : it.up ? html`<span class="pvchip pvwait">${mine ? (cantSend.has(it.id) ? "Not sent · open to delete" : "Waiting to send") : "Sending…"}</span>`
    : isVideo(it) ? html`<span class="pvplay" aria-hidden="true">▶</span>` : "";
  const chip = isVideo(it) ? html`<span class="pvdur">${it.dur ? dur(it.dur) : "Video"}${it.size ? ` · ${mb(it.size)}` : ""}</span>` : "";
  return html`<button type="button" class="pvpic${it.up ? " pvup" : ""}" data-item="${it.id}" aria-label="${isVideo(it) ? "Video" : "Photo"}">${raw(pic)}${raw(over)}${raw(chip)}</button>`;
}
/** After drawing: photos fetched and shown full (always), videos fetched ahead (on Wi-Fi only). */
function fetchMedia(items: PvItem[]): void {
  for (const it of items.slice(-30)) {
    if (it.up || it.once || !isMedia(it) || ahead.has(it.id)) continue;
    const photo = it.mime.startsWith("image/");
    if (!photo && !onWifi()) continue;
    ahead.add(it.id);
    void (async () => {
      await fetchAhead(it);
      if (!photo || full.has(it.id) || !(await keptHere(it.id))) return;
      const u = await itemUrl(it).catch(() => "");
      if (!u) return;
      full.set(it.id, u);
      const el = root?.querySelector<HTMLImageElement>(`.pvpic[data-item="${it.id}"] img`);
      if (el) el.src = u;
    })();
  }
}
onSendFail((msg) => { if (pvOpen() && location.hash.startsWith("#/private")) sendFailSheet([msg]); });
onSending((id, done, n) => {
  const pct = Math.round((done / n) * 100), el = root?.querySelector<HTMLElement>(`.pvpic[data-item="${id}"] .pvring`);
  if (el) { el.style.setProperty("--p", String(pct)); el.setAttribute("aria-label", `Sending, ${String(pct)}%`); el.firstElementChild!.textContent = `${String(pct)}%`; }
});
/** Leaving a chat lets the full pictures go (they open again from this phone's copy). */
function dropFull(): void { for (const u of full.values()) dropUrl(u); full.clear(); ahead.clear(); }

/** The ↓ button shows once you've scrolled up from the newest message. */
function downBtn(): void {
  const box = root?.querySelector<HTMLElement>("#pvMsgs"), b = root?.querySelector<HTMLElement>("#pvDown");
  if (box && b) b.hidden = box.scrollHeight - box.scrollTop - box.clientHeight < 160;
}
/** The round button: the mic while the box is empty, Send once there's text (or while editing). */
function sendOrMic(): void {
  const t = root?.querySelector<HTMLTextAreaElement>("#pvText"), sb = root?.querySelector<HTMLElement>("#pvSend"), mb = root?.querySelector<HTMLElement>("#pvMic");
  if (!t || !sb || !mb) return;
  const has = !!t.value.trim() || !!editing;
  sb.hidden = !has; mb.hidden = has;
  // the box grows with the lines typed, up to five
  t.style.height = "auto"; t.style.height = `${Math.min(t.scrollHeight, 124)}px`;
}
/** A view-once photo or video in the chat: the sender sees whether it was opened; the others can open it once. */
function onceBubble(it: PvItem, mine: boolean): string {
  const kind = isVideo(it) ? "Video" : "Photo", others = pvMembers().filter((x) => x.id !== it.by).length, n = openedBy(it.id).length;
  if (mine) return html`<span class="pvonce done"><span class="pvone" aria-hidden="true">1</span>${kind} · view once · ${n === 0 ? "not opened yet" : n >= others ? "opened" : `opened by ${String(n)} of ${String(others)}`}</span>`;
  return canOpenOnce(it) ? html`<button type="button" class="pvonce" data-once="${it.id}"><span class="pvone" aria-hidden="true">1</span>${kind} · view once · tap to open</button>`
    : html`<span class="pvonce done"><span class="pvone" aria-hidden="true">1</span>Opened</span>`;
}
/** ＋ in the chat: a photo or video, one to view once, or a document. */
function plusSheet(): void {
  openSheet("Send", html`<div class="list pvacts">
    <label class="row" for="pvChatFile"><b>Photo or video</b><span class="note">Also kept in this chat's Photos and videos</span></label>
    <label class="row" for="pvOnceFile"><b>View once</b><span class="note">They can open it one time; then it's gone. Not kept in anyone's Drive.</span></label>
    <label class="row" for="pvDocFile"><b>Document</b><span class="note">PDFs and text are read inside the app</span></label>
  </div><div class="btns"><button type="button" class="btn" id="cx">Cancel</button></div>`, (sh) => {
    sh.querySelector("#cx")!.addEventListener("click", closeModal);
    sh.querySelectorAll("label").forEach((l) => l.addEventListener("click", () => setTimeout(closeModal, 0)));
  });
}
/** Plays a voice note (one at a time), from the chat's own audio player (kept while the messages redraw). */
async function playVoice(id: string): Promise<void> {
  const a = root?.querySelector<HTMLAudioElement>("#pvAudio"); if (!a) return;
  const stop = (): void => { a.pause(); a.removeAttribute("src"); if (playUrl) { dropUrl(playUrl); playUrl = ""; } playing = ""; drawMsgs(); };
  if (playing === id) { stop(); return; }
  if (playing) stop();
  const r = pvItems().find((x) => x.id === id); if (!r) return;
  playing = id; drawMsgs();
  try {
    playUrl = await itemUrl(r);
    if (playing !== id) { dropUrl(playUrl); playUrl = ""; return; }
    a.src = playUrl; a.onended = stop; a.ontimeupdate = () => poke();   // listening counts as a tap
    await a.play();
  } catch (e) { toast(e instanceof Error ? e.message : String(e)); stop(); }
}
/** 🎤: records until Send or Cancel (5 minutes at most). */
async function startRec(): Promise<void> {
  if (rec) return;
  // why the microphone, before Android asks (Play's permission guidance, 10 Dec 2026): once per phone
  let told = false; try { told = localStorage.getItem("av.mic.told") === "1"; } catch { /* private mode */ }
  if (!told) {
    openSheet("Voice notes", html`<p>To record a voice note, Akhila Vrutta needs the microphone. It records only while you hold the button, and the note is sealed before it leaves this phone.</p><div class="btns"><button type="button" class="btn pri" id="micOk">Continue</button><button type="button" class="btn" id="cx">Not now</button></div>`, (s) => {
      s.querySelector("#cx")!.addEventListener("click", closeModal);
      s.querySelector("#micOk")!.addEventListener("click", () => { try { localStorage.setItem("av.mic.told", "1"); } catch { /* private mode */ } closeModal(); void startRec(); });
    });
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { toast("This phone can't record here."); return; }
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { toast("The microphone isn't allowed. Allow it for Akhila Vrutta in the phone's or the browser's settings."); return; }
  const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), chunks: Blob[] = [];
  mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  mr.start(1000);
  const bar = root?.querySelector<HTMLElement>("#pvRec"), form = root?.querySelector<HTMLElement>("#pvComp"), t = root?.querySelector<HTMLElement>("#pvRecT");
  if (bar) bar.hidden = false; if (form) form.hidden = true;
  rec = { mr, chunks, at: Date.now(), stream, tick: window.setInterval(() => {
    poke();
    const s = Math.floor((Date.now() - (rec?.at ?? Date.now())) / 1000);
    if (t) t.textContent = dur(s) || "0:00";
    if (s >= 300) void stopRec(true);
  }, 500) };
}
async function stopRec(send: boolean): Promise<void> {
  const r = rec; if (!r) return;
  rec = null;
  clearInterval(r.tick);
  const done = new Promise<void>((res) => { r.mr.onstop = () => res(); });
  if (r.mr.state !== "inactive") r.mr.stop();
  await done.catch(() => {});
  r.stream.getTracks().forEach((x) => x.stop());
  const bar = root?.querySelector<HTMLElement>("#pvRec"), form = root?.querySelector<HTMLElement>("#pvComp");
  if (bar) bar.hidden = true; if (form) form.hidden = false;
  const secs = Math.max(1, Math.round((Date.now() - r.at) / 1000));
  if (!send || !r.chunks.length) return;
  const type = (r.mr.mimeType || "audio/webm").split(";")[0]!, ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
  const f = new File(r.chunks, `Voice note.${ext}`, { type });
  try { const id = await addItem(f, undefined, true, { dur: secs }); sendMsg("", id, replyTo?.id); stopReply(); drawMsgs(true); }
  catch (e) { toast(e instanceof Error ? e.message : String(e)); }
}
/** A message in a line (for a reply): its text, or what it was. */
function snippet(m: PvMsg): string {
  if (m.gone) return "Photo deleted";
  if (m.item) { const it = pvItems().find((x) => x.id === m.item); return !it ? "📷 Photo" : it.once ? "View once" : it.mime.startsWith("audio/") ? "🎤 Voice note" : !isMedia(it) ? `📄 ${it.name}` : isVideo(it) ? "🎥 Video" : "📷 Photo"; }
  const t = (m.text ?? "").replace(/\s+/g, " ");
  return t.length > 60 ? `${t.slice(0, 60)}…` : t;
}
/** Text with every searched word marked (escaped). */
function marked(text: string, query: string): string {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean), low = text.toLowerCase(), on = new Array<boolean>(text.length).fill(false);
  for (const w of words) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + 1)) for (let j = i; j < i + w.length; j++) on[j] = true;
  let out = "", i = 0;
  while (i < text.length) { let j = i; while (j < text.length && on[j] === on[i]) j++; out += on[i] ? html`<mark>${text.slice(i, j)}</mark>` : html`${text.slice(i, j)}`; i = j; }
  return out;
}
/** Go to a message in the chat (from a reply or a search result), briefly lit. */
function jumpTo(id: string): void {
  if (finding) { finding = false; q = ""; const bar = root?.querySelector<HTMLElement>("#pvFindBar"); if (bar) bar.hidden = true; drawMsgs(); }
  const el = root?.querySelector<HTMLElement>(`[data-msg="${CSS.escape(id)}"]`); if (!el) return;
  el.scrollIntoView({ block: "center" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1600);
}
function startReply(m: PvMsg): void {
  if (editing) stopEditing();
  replyTo = m;
  const bar = root?.querySelector<HTMLElement>("#pvReplying"), txt = root?.querySelector<HTMLElement>("#pvReTxt");
  if (txt) txt.textContent = snippet(m);
  const who = root?.querySelector<HTMLElement>("#pvReWho"); if (who) who.textContent = m.by === pvMe() ? "You" : pvName(m.by);
  if (bar) bar.hidden = false;
  root?.querySelector<HTMLInputElement>("#pvText")?.focus();
}
function stopReply(): void { replyTo = null; const bar = root?.querySelector<HTMLElement>("#pvReplying"); if (bar) bar.hidden = true; }
/** Long-press (or right-click) a message: the chat dims, reactions above it, Reply / Edit / Copy / Delete below
 * (approved mockup ChatHold, 10 Dec 2026; was a sheet). */
function msgMenu(id: string): void {
  const m = pvMsgs().find((x) => x.id === id); if (!m) return;
  if (Date.now() - menuAt < 800) return;
  menuAt = Date.now();
  const bub = root?.querySelector<HTMLElement>(`[data-msg="${CSS.escape(id)}"]`);
  const mine = m.by === pvMe(), sb = mine ? seenBy(m) : null;
  const seenLine = sb ? (sb.not.length === 0 && sb.seen.length ? "Seen by everyone" : `${sb.seen.length ? `Seen by ${sb.seen.join(", ")}` : "Not seen yet"}${sb.not.length && sb.seen.length ? ` · not yet: ${sb.not.join(", ")}` : ""}`) : "";
  const rs = pvReacts().get(m.id) ?? [], myR = rs.find((r) => r.by === pvMe())?.e;
  const whoR = rs.length ? rs.map((r) => `${r.e} ${r.by === pvMe() ? "You" : pvName(r.by)}`).join(" · ") : "";
  const item = (idA: string, k: keyof typeof IC, label: string, cls = ""): string => `<button type="button" class="pvhi ${cls}" id="${idA}">${ic(k)}<span>${label}</span></button>`;
  const layer = ensureLayer().querySelector<HTMLElement>("#modal")!;
  layer.innerHTML = html`<div class="pvhold" id="pvHold" role="dialog" aria-modal="true" aria-label="Message">
    ${raw(bub ? `<div class="pvhcopy ${mine ? "me" : "them"}">${bub.outerHTML}</div>` : "")}
    <div class="pvemo" role="group" aria-label="React">${raw(REACTS.map((e) => html`<button type="button" class="${e === myR ? "on" : ""}" data-react="${e}" aria-pressed="${String(e === myR)}" aria-label="React ${e}">${e}</button>`).join(""))}</div>
    <div class="pvhmenu">${raw(seenLine || whoR ? html`<p class="pvhnote">${[seenLine, whoR].filter(Boolean).join(" · ")}</p>` : "")}
      ${raw(m.gone ? "" : item("pvMReply", "reply", "Reply"))}
      ${raw(canEdit(m) ? item("pvMEdit", "edit", "Edit") : "")}
      ${raw(m.text ? item("pvMCopy", "copy", "Copy") : "")}
      ${raw(item("pvMSel", "ok", "Select"))}
      ${raw(item("pvMHide", "trash", "Delete for me", "bad"))}
      ${raw(mine && !m.gone ? item("pvMDel", "trash", "Delete for everyone", "bad") : "")}
    </div></div>`;
  const hold = layer.querySelector<HTMLElement>("#pvHold")!, copy = hold.querySelector<HTMLElement>(".pvhcopy"), bar = hold.querySelector<HTMLElement>(".pvemo")!, menu = hold.querySelector<HTMLElement>(".pvhmenu")!;
  // the copy of the bubble where the bubble is, the reactions above it and the menu below (flipped near the edges)
  const W = window.innerWidth, H = window.innerHeight;
  const r = bub?.getBoundingClientRect() ?? ({ top: H / 2 - 30, bottom: H / 2 + 30, left: 16, right: W - 16, width: W - 32, height: 60 } as DOMRect);
  const top = Math.min(Math.max(r.top, 70), Math.max(70, H - r.height - 70));
  if (copy) Object.assign(copy.style, { top: `${top}px`, left: `${r.left}px`, width: `${r.width}px` });
  const side = (el: HTMLElement): void => { const w = el.offsetWidth; el.style.left = `${Math.max(8, Math.min(mine ? r.right - w : r.left, W - w - 8))}px`; };
  side(bar); side(menu);
  const bh = bar.offsetHeight, mh = menu.offsetHeight;
  let barTop = top - bh - 8, menuTop = top + r.height + 8;
  if (barTop < 8) { barTop = top + r.height + 8; menuTop = barTop + bh + 8; }
  if (menuTop + mh > H - 8) menuTop = Math.max(8, (barTop < top ? barTop : top) - mh - 8);
  bar.style.top = `${barTop}px`; menu.style.top = `${menuTop}px`;
  const done = (): void => closeModal();
  hold.addEventListener("click", (e) => { if (e.target === hold || (e.target as HTMLElement).closest(".pvhcopy")) done(); });
  hold.querySelectorAll<HTMLElement>("[data-react]").forEach((b) => b.addEventListener("click", () => { done(); react(m, b.dataset.react!); drawMsgs(); }));
  hold.querySelector("#pvMReply")?.addEventListener("click", () => { done(); startReply(m); });
  hold.querySelector("#pvMEdit")?.addEventListener("click", () => {
    done(); stopReply(); editing = m;
    const inp = root?.querySelector<HTMLTextAreaElement>("#pvText"); if (inp) { inp.value = m.text ?? ""; inp.focus(); }
    const eb = root?.querySelector<HTMLElement>("#pvEditing"); if (eb) eb.hidden = false;
    root?.querySelector("#pvSend")?.replaceChildren(document.createRange().createContextualFragment(ic("ok")));
    sendOrMic();
  });
  hold.querySelector("#pvMCopy")?.addEventListener("click", () => { void navigator.clipboard?.writeText(m.text ?? "").then(() => toast("Copied"), () => toast("Couldn't copy")); done(); });
  hold.querySelector("#pvMSel")?.addEventListener("click", () => { done(); picking = new Set([m.id]); draw(); });
  hold.querySelector("#pvMHide")?.addEventListener("click", () => { done(); askConfirm("Delete this message for you? The others keep it.", "Delete for me", () => { hideMsgs([m.id]); toast("Deleted for you"); }); });
  hold.querySelector("#pvMDel")?.addEventListener("click", () => { done(); askConfirm(m.item ? "Delete it for everyone? The photo goes from Photos and Drive too." : "Delete this message for everyone?", "Delete", () => { void deleteMsg(m).then(() => toast("Deleted for everyone")); }); });
}
function stopEditing(): void {
  editing = null;
  const bar = root?.querySelector<HTMLElement>("#pvEditing"); if (bar) bar.hidden = true;
  root?.querySelector("#pvSend")?.replaceChildren(document.createRange().createContextualFragment(ic("send")));
  sendOrMic();
}
function onSend(e: Event): void {
  if ((e.target as HTMLElement).id !== "pvComp") return;
  e.preventDefault();
  const inp = root!.querySelector<HTMLTextAreaElement>("#pvText")!;
  if (!inp.value.trim()) return;
  try {
    if (editing) { editMsg(editing, inp.value); stopEditing(); } else { sendMsg(inp.value, undefined, replyTo?.id); stopReply(); }
    inp.value = "";
    sendOrMic();
    drawMsgs(true);
  } catch (x) { toast(x instanceof Error ? x.message : String(x)); }
  inp.focus();
}

function showViewer(r: PvItem): void {
  if (r.once && !canOpenOnce(r)) return;
  // photos and videos full screen, like any chat (approved mockup, 21 Dec 2026)
  if (/^(image|video)\//.test(r.mime)) {
    showFull(r, {
      list: () => pvItems().filter(isMedia).sort((a, b) => a.added - b.added),
      thumb: (x) => full.get(x.id) ?? x.thumb,
      reply: (m) => { if (tab !== "chat") { tab = "chat"; draw(); } startReply(m); root?.querySelector<HTMLTextAreaElement>("#pvText")?.focus(); },
      showInChat: (m) => { if (tab !== "chat") { tab = "chat"; draw(); } setTimeout(() => jumpTo(m.id), 50); },
    });
    return;
  }
  viewing = r;
  const meta = r.once ? html`<div class="pvmeta"><span><b>View once</b> · from ${pvName(r.by)}. Closing this ends it.</span><button type="button" class="lnk" id="pvVClose">Close</button></div>`
    : html`<div class="pvmeta"><span><b>From ${pvName(r.by)}</b> · ${when(r.added)}${r.dur ? ` · ${dur(r.dur)}` : ""}${isMedia(r) ? "" : ` · ${fileSize(r.size)}`}</span><button type="button" class="lnk pvdel" id="pvDel">Delete for both</button><button type="button" class="lnk" id="pvVClose">Close</button></div>`;
  openSheet(r.name, html`<div class="pvview" id="pvView"><p class="note">Opening…</p></div>${raw(meta)}`, (s) => {
    s.classList.add("pvsheet");
    if (r.once) {   // closed any way (Close, Back, the space closing): marked opened, and gone once everyone has
      const t = window.setInterval(() => { if (!s.isConnected) { clearInterval(t); void doneOnce(r); } }, 400);
    }
    s.querySelector("#pvVClose")?.addEventListener("click", closeViewer);
    s.querySelector("#pvDel")?.addEventListener("click", () => askConfirm("Delete it for everyone? It goes from every phone and Drive.", "Delete", () => { void deleteItem(r).then(() => { closeViewer(); toast("Deleted for everyone"); }); }));
    const prog = (d: number, n: number): void => { const p = s.querySelector("#pvView .note"); if (p && n > 1) p.textContent = `Opening… ${String(Math.round((d / n) * 100))}%`; };
    void itemUrl(r, prog).then(async (u) => {
      if (viewing !== r) { dropUrl(u); return; }
      viewUrl = u;
      const box = s.querySelector<HTMLElement>("#pvView")!;
      box.addEventListener("contextmenu", (e) => e.preventDefault());
      if (isVideo(r)) {
        box.innerHTML = html`<video src="${u}" controls playsinline autoplay controlslist="nodownload noremoteplayback noplaybackrate" disablepictureinpicture disableremoteplayback></video><p class="note pvvnote" id="pvVNote">${u.startsWith("/pvstream/") ? "Starting…" : ""}</p>`;
        const v = box.querySelector("video")!, vn = box.querySelector<HTMLElement>("#pvVNote")!;
        v.addEventListener("timeupdate", () => { if (!v.paused) poke(); });   // watching counts as a tap
        v.addEventListener("playing", () => { vn.textContent = ""; }, { once: true });
        if (u.startsWith("/pvstream/")) {
          // playing while it downloads; if this phone can't, it opens whole instead (11 Dec 2026)
          let fell = false;
          const fallBack = (): void => {
            if (fell || viewing !== r || v.readyState >= 2) return; fell = true;
            dropUrl(u); vn.textContent = "Opening…";
            void itemUrlWhole(r, (d, n) => { vn.textContent = `Opening… ${String(Math.round((d / n) * 100))}%`; }).then((w) => { if (viewing !== r) { dropUrl(w); return; } viewUrl = w; v.src = w; vn.textContent = ""; void v.play().catch(() => {}); }, (e) => { vn.textContent = e instanceof Error ? e.message : String(e); });
          };
          v.addEventListener("error", fallBack, { once: true });
          window.setTimeout(fallBack, 20000);
        }
      } else if (r.mime.startsWith("image/")) box.innerHTML = html`<img src="${u}" alt="">`;
      else if (r.mime.startsWith("audio/")) box.innerHTML = html`<audio src="${u}" controls autoplay controlslist="nodownload"></audio>`;
      else await showDoc(r, u, box);
    }, (e) => { s.querySelector("#pvView")!.innerHTML = html`<p class="note err">${e instanceof Error ? e.message : String(e)}</p>`; });
  });
}
/** A document, read inside the app: a PDF's pages as pictures (drawn by the phone), text as text. Anything else
    can only be opened in another app, after a warning (it leaves the private space unencrypted). */
async function showDoc(r: PvItem, u: string, box: HTMLElement): Promise<void> {
  box.classList.add("pvdocview");
  const blob = await (await fetch(u)).blob();
  if (r.mime === "application/pdf" || /\.pdf$/i.test(r.name)) {
    const p = await pdfPages(blob, Math.min(1600, Math.round(window.innerWidth * (window.devicePixelRatio || 1)))).catch((e) => { toast(e instanceof Error ? e.message : String(e)); return null; });
    if (viewing !== r) return;
    if (p) { box.innerHTML = html`${raw(p.pages.map((b, i) => html`<img class="pvpage" src="data:image/jpeg;base64,${b}" alt="Page ${String(i + 1)}">`).join(""))}${raw(p.count > p.pages.length ? html`<p class="note">The first ${String(p.pages.length)} of ${String(p.count)} pages.</p>` : "")}`; return; }
    box.innerHTML = html`<iframe class="pvpdf" src="${u}" title="${r.name}"></iframe>`;   // the website (and the test servers): the browser's own viewer
    return;
  }
  if (r.mime.startsWith("text/") || /\.(txt|csv|md|json)$/i.test(r.name)) {
    box.innerHTML = html`<pre class="pvtext">${(await blob.text()).slice(0, 200_000)}</pre>`;
    return;
  }
  box.innerHTML = html`<p class="note">${r.name} (${fileSize(r.size)}) can't be shown inside the app.</p><div class="btns"><button type="button" class="btn" id="pvOut">Open in another app</button></div>`;
  box.querySelector("#pvOut")!.addEventListener("click", () => askConfirm("The other app gets an unencrypted copy, outside the private space. Open it there?", "Open", () => {
    void shareCopy({ name: r.name, mime: r.mime } as FileRec, blob).catch((e) => toast(e instanceof Error ? e.message : String(e)));
  }));
}
/** The phone locked or the app was left: a photo, video or file on screen goes at once, whatever page is under it
    (owner's report, 2 Jan 2027: it was still there after unlocking). Also when the space closes, and on coming back. */
function hideOpened(): void { closeFull(); if (viewing) closeViewer(); }
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.hidden || !pvOpen()) hideOpened(); });
  window.addEventListener("pagehide", hideOpened);
  if (isNative()) void nativeOn("App", "appStateChange", (d) => { if (!(d as { isActive?: boolean }).isActive || !pvOpen()) hideOpened(); });
  onPrivate(() => { if (!pvOpen()) hideOpened(); });
}
function closeViewer(): void { viewing = null; if (viewUrl) { dropUrl(viewUrl); viewUrl = ""; } closeModal(); }

/** The private space's Settings (approved mockups, 11 Dec 2026): four plain rows; Secret word and Notifications are
    pages of their own. */
let setOpen = false, setView: "" | "word" | "notif" | "drive" = "", driveAgain = false;
function settings(): void { setOpen = true; setView = ""; listShown = ""; draw(); }
function drawSettings(): void {
  if (!root) return;
  if (setView === "word" && root.querySelector("#pvWordCur")) return;   // a sync mustn't wipe what's being typed
  if (setView === "drive" && root.querySelector("#pvDrv") && !driveAgain) return;   // checked once per visit (or Copy now)
  driveAgain = false;
  const sp = pvSpace(); if (!sp) return;
  const title = setView === "word" ? "Secret word" : setView === "notif" ? "Notifications" : setView === "drive" ? "Drive copies" : "Settings";
  const head = html`<div class="pvhead"><button type="button" class="pvhb" id="pvSetBack" aria-label="Back">${raw(ic("back"))}</button><span class="pvroom pvlisttitle" role="heading" aria-level="1"><b>${title}</b></span></div>`;
  let body = "";
  if (setView === "word") {
    body = html`<div class="pvform">
      <label for="pvWordCur">Current word</label><input id="pvWordCur" type="password" autocomplete="off">
      <label for="pvWordNew">New word</label><input id="pvWordNew" type="text" autocomplete="off" spellcheck="false" placeholder="At least 6 letters">
      <label for="pvWordNew2">Again</label><div class="pvagain"><input id="pvWordNew2" type="text" autocomplete="off" spellcheck="false"><span id="pvWordMatch" aria-live="polite"></span></div>
      <button type="button" class="btn pri" id="pvWordGo">Save</button></div>`;
  } else if (setView === "drive") {
    body = html`<div id="pvDrv"><p class="note pvlistnote">Checking your Drive…</p></div>`;
    void driveReport().then((x) => {
      const el = root?.querySelector<HTMLElement>("#pvDrv"); if (!el) return;
      const ok = x.inDrive === x.files;
      const parts = [`${x.files} file${x.files === 1 ? "" : "s"}`, `${x.inDrive} in Drive`, x.copying ? `${x.copying} still copying` : "", x.notSent ? `${x.notSent} not sent` : ""].filter(Boolean).join(" · ");
      el.innerHTML = html`<div class="list pvsetlist">
        <div class="row"><div class="main"><div class="t">${ok ? "✓ " : "⚠ "}Your copies</div><div class="s">${parts}</div>${raw(x.once ? html`<div class="s">View once: ${String(x.once)}, in the sender's Drive only until opened</div>` : "")}${raw(x.old ? html`<div class="s">Older videos to make faster: ${String(x.old)}, one at a time on Wi-Fi while the app is open</div>` : "")}</div>${raw(ok ? "" : html`<button type="button" class="lnk" id="pvCopyNow">Copy now</button>`)}</div>
        <div class="row"><div class="main"><div class="t">Waiting in Firebase</div><div class="s">${x.relay ? `${x.relay} (a Drive link couldn't be read) · removed once everyone has their copy` : "Nothing: photos, videos and files go Drive to Drive"}</div></div></div></div>
        ${raw(x.notSent ? html`<p class="note pvlistnote pvwarnnote">${String(x.notSent)} never finished sending. Open the chat, delete it (it says Not sent), and send it again.</p>` : "")}
        ${raw(x.tidied ? html`<p class="note pvlistnote">Removed ${String(x.tidied)} old cop${x.tidied === 1 ? "y" : "ies"} whose chats are gone.</p>` : "")}
        <p class="note pvlistnote">Your Drive only, in Akhila Vrutta/Library. The others' copies are in their own Drives.</p>`;
    }, (e) => { const el = root?.querySelector<HTMLElement>("#pvDrv"); if (el) el.innerHTML = html`<p class="note pvlistnote">${e instanceof Error ? e.message : String(e)}</p>`; });
  } else if (setView === "notif") {
    const opts: [PushMode, string, string][] = [["off", "Off", ""], ["badge", "Badge only", "A silent dot on the app icon"], ["sound", "With sound", "Says only “You have a new update”"]];
    body = html`<div id="pvPerm"></div><div class="list pvsetlist pvnotif" role="radiogroup" aria-label="Notifications">${raw(opts.map(([k, t, d]) => html`<button type="button" class="row pvradio${pushMode() === k ? " on" : ""}" role="radio" aria-checked="${String(pushMode() === k)}" data-push="${k}"><span class="pvrad" aria-hidden="true"></span><span class="main"><span class="t">${t}</span>${raw(d ? html`<span class="s">${d}</span>` : "")}</span></button>`).join(""))}</div>
      <div class="list pvsetlist"><button type="button" class="row pvlinkrow" id="pvPushTest"><span class="main"><span class="t">Send a test</span></span></button></div>`;
    void pushAllowed().then((ok) => { const el = root?.querySelector<HTMLElement>("#pvPerm"); if (el && !ok && pushMode() !== "off") el.innerHTML = html`<div class="list pvsetlist pvpermrow"><div class="row"><div class="main"><div class="t">Android is blocking them</div></div><button type="button" class="lnk" id="pvPermOn">Turn on</button></div></div>`; });
  } else {
    const nm = { off: "Off", badge: "Badge only", sound: "With sound" }[pushMode()];
    body = html`<div class="list pvsetlist">
      <button type="button" class="row pvlinkrow" id="pvWordCh"><span class="main"><span class="t">Secret word</span></span><span class="pvchev" aria-hidden="true">›</span></button>
      <button type="button" class="row pvlinkrow" id="pvPin"><span class="main"><span class="t">PIN</span></span><span class="pvchev" aria-hidden="true">›</span></button>
      ${raw(shotsMine() ? html`<div class="row"><div class="main"><div class="t">Photo at every PIN</div></div><button type="button" class="pvswitch${shotsOn() ? " on" : ""}" id="pvShots" role="switch" aria-checked="${String(shotsOn())}" aria-label="Photo at every PIN"><span class="pvsr">${shotsOn() ? "On" : "Off"}</span></button></div>` : "")}
      ${raw(pvShots().length ? html`<button type="button" class="row pvlinkrow" id="pvShotsAll"><span class="main"><span class="t">PIN photos</span></span><span class="s">${String(pvShots().length)}</span><span class="pvchev" aria-hidden="true">›</span></button>` : "")}</div>
      <div class="list pvsetlist"><button type="button" class="row pvlinkrow" id="pvDrive"><span class="main"><span class="t">Drive copies</span></span><span class="pvchev" aria-hidden="true">›</span></button></div>
      ${raw(dotAvailable() ? html`<div class="list pvsetlist"><button type="button" class="row pvlinkrow" id="pvNotif"><span class="main"><span class="t">Notifications</span><span class="s">${nm}</span></span><span class="pvchev" aria-hidden="true">›</span></button></div>` : "")}
      <p class="note pvlistnote">Closes after a minute away.</p>`;
  }
  root.innerHTML = html`<div class="pvwrap pvchatwrap pvsetpage" data-view="settings">${raw(head)}<div class="pvsetbody">${raw(body)}</div></div>`;
  if (setView === "word") {
    const v = (id: string): string => root!.querySelector<HTMLInputElement>(id)!.value.trim().toLowerCase(), m = root.querySelector<HTMLElement>("#pvWordMatch")!;
    const check = (): void => { const ok = !!v("#pvWordNew") && v("#pvWordNew") === v("#pvWordNew2"); m.textContent = ok ? "✓" : ""; };
    root.querySelector("#pvWordNew")!.addEventListener("input", check); root.querySelector("#pvWordNew2")!.addEventListener("input", check);
  }
}
let changingPin = false, here = false;
// going to any other page closes it, like leaving the app (only Search's word and the PIN open it again)
if (typeof window !== "undefined") window.addEventListener("hashchange", (e) => {
  if (location.hash.startsWith("#/private")) return;
  here = false;
  if (pvOpen() && new URL(e.oldURL).hash.startsWith("#/private")) { if (viewing) closeViewer(); closeFull(); closeSpace("left the page"); }
});
/** Choosing a new PIN while open: the same pad, then back to the grid. */
function draw2(): void {
  if (!root) return;
  root.innerHTML = pinPad(first ? "Once more" : "New PIN", first ? "The same 6 digits again" : "6 digits, only for this");
}

async function digit(k: string): Promise<void> {
  const sp = pvSpace(); if (!sp || busy) return;
  poke();
  if (k === "del") { pin = pin.slice(0, -1); return changingPin ? draw2() : draw(); }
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
    tellShots();
    return;
  }
  busy = true; draw();
  const ok = await checkPin(pin);
  void takeShot(ok);   // the owner only: a photo of every PIN typed (approved 9 Dec 2026)
  busy = false; pin = "";
  if (ok) { await openSpace(); tellShots(); }
  else { notePrivate("a wrong PIN was typed"); toast(pvWait() ? "Too many wrong tries" : "Wrong PIN"); if (pvWait()) { closeSpace(); location.hash = "#/today"; } else draw(); }
}

/** Once, before any photo is taken (approved 9 Dec 2026): what the photo at every PIN is, keep it on or turn it off. */
function tellShots(): void {
  if (!shotsMine() || shotsTold() || !pvOpen()) return;
  openSheet("Photo at every PIN", html`<p>A front-camera photo is taken each time a PIN is typed here, right or wrong, so you can see who tried to open it.</p>
    <p class="note">The photos stay locked in your own private space, on your account: only you can see them, and you can delete them. Change this any time in Settings.</p>
    <div class="btns"><button type="button" class="btn pri" id="pvShotKeep">Keep on</button><button type="button" class="btn" id="pvShotOff">Turn off</button></div>`, (s) => {
    s.querySelector("#pvShotKeep")!.addEventListener("click", () => { setShots(true); closeModal(); });
    s.querySelector("#pvShotOff")!.addEventListener("click", () => { setShots(false); closeModal(); toast("No photos at the PIN"); });
  });
}
function onTap(e: Event): void {
  if (document.body.dataset.mod !== "private" || !root) return;
  const t = e.target as HTMLElement;
  if (pressed) { pressed = false; return; }   // the end of a long-press isn't a tap
  const k = t.closest<HTMLElement>("[data-k]");
  if (k && root.contains(k)) { void digit(k.dataset.k!); return; }
  poke();
  if (t.closest("#pvClose")) { closeSpace("Close tapped"); location.hash = "#/today"; return; }
  // select mode (10 Dec 2026): tap to pick; Select all; Delete
  if (t.closest("#pvSelX")) { picking = null; draw(); return; }
  // the ⋮ menu (approved mockup, 11 Dec 2026)
  if (t.closest("#pvMenu")) { const m = root?.querySelector<HTMLElement>("#pvMenuBox"); if (m) { m.hidden = !m.hidden; t.closest("#pvMenu")!.setAttribute("aria-expanded", String(!m.hidden)); } return; }
  if (t.closest("#pvMenuBox")) { const m = root?.querySelector<HTMLElement>("#pvMenuBox"); if (m) m.hidden = true; }
  else { const m = root?.querySelector<HTMLElement>("#pvMenuBox"); if (m && !m.hidden) { m.hidden = true; return; } }
  if (t.closest("#pvMedia")) { root?.querySelector<HTMLElement>('#pvTabs [data-tab="photos"]')?.click(); return; }
  if (t.closest("#pvFind") && tab !== "chat") { tab = "chat"; picking = null; mpicking = null; finding = true; q = ""; draw(); root?.querySelector<HTMLInputElement>("#pvQ")?.focus(); return; }
  if (t.closest("#pvClear")) { const n = pvMsgs().length; if (!n) { toast("Nothing to clear"); return; } askConfirm("Clear this chat? Every message goes from your phone. The others keep theirs.", "Clear", () => { hideMsgs(pvMsgs().map((m) => m.id)); draw(); toast("Chat cleared"); }); return; }
  if (t.closest("#pvDelChat")) { const nm = roomInfo(pvActive()).name; askConfirm(`Delete ${nm} for everyone? Its messages, photos and videos go from every phone and Drive.`, "Delete chat", () => { void deleteRoom().then(() => { toast("Chat deleted"); draw(); }); }); return; }
  if (t.closest("#pvSelRe")) { const m = pvMsgs().find((x) => picking?.has(x.id)); picking = null; draw(); if (m) startReply(m); return; }
  if (t.closest("#pvSelCopy")) { const txt = pvMsgs().filter((x) => picking?.has(x.id) && x.text).map((x) => x.text).join("\n"); picking = null; draw(); if (txt) void navigator.clipboard?.writeText(txt).then(() => toast("Copied"), () => toast("Couldn't copy")); return; }
  if (t.closest("#pvMSelOn")) { mpicking = new Set(); draw(); return; }
  if (t.closest("#pvMSelX")) { mpicking = null; draw(); return; }
  if (t.closest("#pvSelAll")) { picking = new Set(pvMsgs().map((m) => m.id)); draw(); return; }
  if (t.closest("#pvMSelAll")) { mpicking = new Set(mediaShown().map((r) => r.id)); draw(); return; }
  if (t.closest("#pvSelDel")) { delPicked(); return; }
  if (t.closest("#pvMSelDel")) { delMediaPicked(); return; }
  const side = t.closest<HTMLElement>(".pvpane .pvroomrow[data-room]"); if (side) { if (side.dataset.room !== pvActive()) { stopEditing(); stopReply(); picking = null; mpicking = null; tab = "chat"; finding = false; q = ""; enterRoom(side.dataset.room!); } return; }
  if (picking) { const pm = t.closest<HTMLElement>("[data-msg]"); if (pm) { const id = pm.dataset.msg!; if (picking.has(id)) picking.delete(id); else picking.add(id); draw(); } return; }
  if (mpicking) { const pi = t.closest<HTMLElement>("[data-item]"); if (pi) { const id = pi.dataset.item!; if (mpicking.has(id)) mpicking.delete(id); else mpicking.add(id); draw(); } return; }
  if (t.closest("#pvSet")) { settings(); if (pvActive()) { stopEditing(); stopReply(); enterRoom(""); } return; }
  if (t.closest("#pvSetBack")) { if (setView) setView = ""; else setOpen = false; draw(); return; }
  if (t.closest("#pvWordCh")) { setView = "word"; draw(); return; }
  if (t.closest("#pvNotif")) { setView = "notif"; draw(); return; }
  if (t.closest("#pvDrive")) { setView = "drive"; draw(); return; }
  if (t.closest("#pvCopyNow")) { toast("Copying…"); void copyNow().then(() => { if (setView === "drive") { driveAgain = true; draw(); } toast("Done for now. Anything left carries on next time."); }); return; }
  if (t.closest("#pvWordGo")) {
    const v = (id: string): string => root?.querySelector<HTMLInputElement>(id)?.value ?? "";
    if (v("#pvWordNew").trim().toLowerCase() !== v("#pvWordNew2").trim().toLowerCase()) { toast("The two new words don't match."); return; }
    void changeWord(v("#pvWordCur"), v("#pvWordNew")).then(() => { setView = ""; draw(); toast("Secret word changed"); }, (e) => toast(e instanceof Error ? e.message : String(e)));
    return;
  }
  const pu = t.closest<HTMLElement>("[data-push]");
  if (pu) { void setPushMode(pu.dataset.push as PushMode).then(() => { draw(); toast("Saved for this phone"); }); return; }
  if (t.closest("#pvPermOn")) { void askPushPermission(true).then((ok) => { if (ok) { toast("Notifications allowed"); draw(); } else toast("Allow them in the phone's Settings › Apps › Akhila Vrutta › Notifications"); }); return; }
  if (t.closest("#pvPushTest")) { void pushTest().then((n) => toast(n ? "Sent. Close the app to see it." : "Nothing sent: choose Badge or Sound above, then try again."), () => toast("Couldn't send it. Try again.")); return; }
  if (t.closest("#pvPin")) { const cur = pvSpace(); if (cur) { pin = ""; first = ""; changingPin = true; draw2(); } return; }
  if (t.closest("#pvShots")) { setShots(!shotsOn()); draw(); return; }
  if (t.closest("#pvShotsAll")) { shotsSheet(); return; }
  if (t.closest("#pvNewChat")) { newChatSheet(); return; }
  if (t.closest("#pvRoomSet")) { roomSheet(); return; }
  if (t.closest("#pvBack")) { picking = null; mpicking = null; stopEditing(); stopReply(); finding = false; q = ""; enterRoom(""); return; }
  if (t.closest("#pvFind")) { finding = !finding; q = ""; const bar = root.querySelector<HTMLElement>("#pvFindBar"), inp = root.querySelector<HTMLInputElement>("#pvQ"); if (bar) bar.hidden = !finding; if (inp) { inp.value = ""; if (finding) inp.focus(); } drawMsgs(!finding); return; }
  if (t.closest("#pvFindX")) { finding = false; q = ""; const bar = root.querySelector<HTMLElement>("#pvFindBar"); if (bar) bar.hidden = true; drawMsgs(true); return; }
  if (t.closest("#pvReX")) { stopReply(); return; }
  if (t.closest("#pvName")) { renameSheet(); return; }
  if (t.closest("#pvDown")) { const b = root.querySelector<HTMLElement>("#pvMsgs"); if (b) b.scrollTo({ top: b.scrollHeight, behavior: "smooth" }); return; }
  if (t.closest("#pvPlus")) { plusSheet(); return; }
  if (t.closest("#pvMic")) { void startRec(); return; }
  if (t.closest("#pvRecX")) { void stopRec(false); return; }
  if (t.closest("#pvRecGo")) { void stopRec(true); return; }
  const vc = t.closest<HTMLElement>("[data-voice]");
  if (vc) { void playVoice(vc.dataset.voice!); return; }
  const oc = t.closest<HTMLElement>("[data-once]");
  if (oc) { const r = pvItems().find((x) => x.id === oc.dataset.once); if (r) showViewer(r); return; }
  const jp = t.closest<HTMLElement>("[data-jump]");
  if (jp) { jumpTo(jp.dataset.jump!); return; }
  const rc = t.closest<HTMLElement>("[data-rx]");
  if (rc) { const m = pvMsgs().find((x) => x.id === rc.dataset.rx); if (m) { react(m, rc.dataset.e!); drawMsgs(); } return; }
  if (finding && q.trim()) { const hit = t.closest<HTMLElement>(".pvm.hit[data-msg]"); if (hit && !t.closest("[data-item]")) { jumpTo(hit.dataset.msg!); return; } }
  const rm = t.closest<HTMLElement>(".pvroomrow[data-room]");   // a row in the list (the open chat carries data-room too)
  if (rm) { tab = "chat"; editing = null; replyTo = null; finding = false; q = ""; enterRoom(rm.dataset.room!); return; }
  const tb = t.closest<HTMLElement>("button[data-tab]");
  if (tb) { const next = tb.dataset.tab as "photos" | "chat"; if (next !== tab) { tab = next; picking = null; mpicking = null; stopEditing(); draw(); if (tab === "chat") root.querySelector<HTMLInputElement>("#pvText")?.focus({ preventScroll: true }); } return; }
  if (t.closest("#pvEdX")) { const i = root.querySelector<HTMLTextAreaElement>("#pvText"); if (i) i.value = ""; stopEditing(); return; }
  const it = t.closest<HTMLElement>("[data-item]");
  if (it) { const r = pvItems().find((x) => x.id === it.dataset.item); if (r) showViewer(r); }
}
/** Delete what's picked in the chat: for you, or (all yours) for everyone. */
function delPicked(): void {
  const ms = pvMsgs().filter((m) => picking?.has(m.id)); if (!ms.length) return;
  const allMine = ms.every((m) => m.by === pvMe()), n = ms.length;
  openSheet(`Delete ${String(n)} message${n === 1 ? "" : "s"}?`, html`<div class="btns pvdelb">${raw(allMine ? `<button type="button" class="btn danger" id="pvDelAll">Delete for everyone</button>` : "")}<button type="button" class="btn danger" id="pvDelMe">Delete for me</button><button type="button" class="btn" id="cx">Cancel</button></div>
    ${raw(allMine ? "" : `<p class="note">Some aren't yours, so they can be deleted only for you.</p>`)}`, (s) => {
    s.querySelector("#cx")!.addEventListener("click", closeModal);
    s.querySelector("#pvDelMe")!.addEventListener("click", () => { closeModal(); hideMsgs(ms.map((m) => m.id)); picking = null; draw(); toast("Deleted for you"); });
    s.querySelector("#pvDelAll")?.addEventListener("click", () => { closeModal(); void Promise.all(ms.map((m) => deleteMsg(m))).then(() => { picking = null; draw(); toast("Deleted for everyone"); }); });
  });
}
/** Delete what's picked in Media & files (for everyone: from every phone and Drive). */
function delMediaPicked(): void {
  const rs = pvItems().filter((r) => mpicking?.has(r.id)); if (!rs.length) return;
  askConfirm(`Delete ${String(rs.length)} for everyone? They go from every phone and Drive.`, "Delete", () => { void (async () => { for (const r of rs) await deleteItem(r).catch(() => {}); mpicking = null; draw(); toast("Deleted"); })(); });
}
/** Why something wasn't sent, in words, until it's closed (24 Dec 2026). */
function sendFailSheet(why: string[]): void {
  openSheet("Not sent", html`${raw(why.map((w) => html`<p>${w}</p>`).join(""))}<div class="btns"><button class="btn pri" type="button" id="pvWhyOk">OK</button></div>`, (s) => s.querySelector("#pvWhyOk")!.addEventListener("click", closeModal));
}
async function onFiles(e: Event): Promise<void> {
  const inp = e.target as HTMLInputElement;
  if (!["pvFile", "pvChatFile", "pvOnceFile", "pvDocFile"].includes(inp.id) || !inp.files?.length) return;
  const files = [...inp.files], chat = inp.id !== "pvFile", once = inp.id === "pvOnceFile";
  inp.value = "";
  const why: string[] = [];
  for (const f of files) {
    try { const id = await addItem(f, (m) => toast(`${f.name}: ${m}`), chat, { once }); if (chat) { sendMsg("", id, replyTo?.id); stopReply(); drawMsgs(true); } poke(); }
    catch (x) { why.push(x instanceof Error ? x.message : String(x)); }
  }
  // what didn't go is said on a sheet that stays (24 Dec 2026: "Added" used to cover the reason at once)
  if (why.length) sendFailSheet(why); else toast(files.length === 1 ? "Added" : `${files.length} added`);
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
      // the PIN from a keyboard (approved, 16 Dec 2026): digits (top row or number pad), Backspace, Esc closes
      document.addEventListener("keydown", (ev) => {
        if (document.body.dataset.mod !== "private" || !root?.querySelector(".pvlock .pvkeys") || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (document.querySelector("#mvLayer #modal .sheet")) return;   // a sheet over it takes its own keys
        if (/^[0-9]$/.test(ev.key)) { ev.preventDefault(); void digit(ev.key); }
        else if (ev.key === "Backspace") { ev.preventDefault(); void digit("del"); }
        else if (ev.key === "Escape") { ev.preventDefault(); root.querySelector<HTMLAnchorElement>(".pvx")?.click(); }
      });
      // Back inside a chat goes to the list of chats; from the list it leaves (and the space closes)
      onBackClose(() => { if (fullOpen() || document.body.dataset.mod !== "private" || !pvOpen() || !pvActive()) return false; stopEditing(); stopReply(); finding = false; q = ""; enterRoom(""); return true; });
      r.addEventListener("change", (e) => void onFiles(e));
      r.addEventListener("submit", onSend);
      // the keyboard opening shrinks the chat: the newest message stays just above the box (owner's report, 10 Dec 2026)
      const toEnd = (): void => { const b = root?.querySelector<HTMLElement>("#pvMsgs"); if (b) b.scrollTop = b.scrollHeight; };
      const keepEnd = (): void => { for (const ms of [60, 250, 500, 800]) setTimeout(toEnd, ms); };
      r.addEventListener("focusin", (ev) => { if ((ev.target as HTMLElement).id === "pvText") keepEnd(); });
      window.addEventListener("resize", () => { if (document.activeElement?.id === "pvText") keepEnd(); });
      window.visualViewport?.addEventListener("resize", () => { if (document.activeElement?.id === "pvText") keepEnd(); });
      r.addEventListener("input", (ev) => { poke(); if ((ev.target as HTMLElement).id === "pvQ") { q = (ev.target as HTMLInputElement).value; drawMsgs(); } if ((ev.target as HTMLElement).id === "pvMQ") { mq = (ev.target as HTMLInputElement).value; const b = root?.querySelector("#pvMBody"); if (b) b.innerHTML = mediaBody(); } if ((ev.target as HTMLElement).id === "pvText") { typing(!!(ev.target as HTMLInputElement).value.trim()); sendOrMic(); } });   // typing counts as a tap
      // Enter: a new line on a phone (Send is the button), sends on a computer (Shift+Enter for a new line), like WhatsApp
      r.addEventListener("keydown", (ev) => {
        const t = ev.target as HTMLElement;
        if (t.id !== "pvText" || ev.key !== "Enter" || ev.shiftKey || ev.isComposing || coarse()) return;
        ev.preventDefault(); root?.querySelector<HTMLFormElement>("#pvComp")?.requestSubmit();
      });
      // long-press a message (Android also sends contextmenu for it), or right-click
      let press = 0, px = 0, py = 0;
      r.addEventListener("scroll", (ev) => { if ((ev.target as HTMLElement).id === "pvMsgs") { clearTimeout(press); downBtn(); } }, { capture: true, passive: true });
      // swipe a message right to reply (touch): it follows the finger, a reply arrow shows, past 56px it replies
      let sw: { el: HTMLElement; id: string; x: number; y: number; on: boolean } | null = null;
      r.addEventListener("pointerdown", (ev) => {
        const b = (ev.target as HTMLElement).closest<HTMLElement>(".pvmw"), id = b?.querySelector<HTMLElement>("[data-msg]")?.dataset.msg;
        sw = ev.pointerType !== "mouse" && b && id ? { el: b, id, x: ev.clientX, y: ev.clientY, on: false } : null;
      });
      r.addEventListener("pointermove", (ev) => {
        if (!sw) return;
        const dx = ev.clientX - sw.x, dy = Math.abs(ev.clientY - sw.y);
        if (!sw.on && dx > 10 && dy < dx * 0.6) sw.on = true;
        if (!sw.on) { if (dy > 12) sw = null; return; }
        clearTimeout(press);
        const d = Math.max(0, Math.min(dx, 80));
        sw.el.style.transform = `translateX(${d}px)`; sw.el.classList.toggle("pvswipe", d > 20); sw.el.classList.toggle("pvswiped", d >= 56);
      }, { passive: true });
      const endSwipe = (): void => {
        if (!sw) return;
        const go = sw.on && sw.el.classList.contains("pvswiped"), id = sw.id, el = sw.el;
        el.style.transform = ""; el.classList.remove("pvswipe", "pvswiped");
        if (sw.on) pressed = true;   // the end of a swipe isn't a tap
        sw = null;
        if (go) { const m = pvMsgs().find((x) => x.id === id); if (m && !m.gone) startReply(m); }
      };
      for (const k of ["pointerup", "pointercancel"]) r.addEventListener(k, endSwipe, { passive: true });

      const msgAt = (ev: Event): string | undefined => (ev.target as HTMLElement).closest<HTMLElement>("[data-msg]")?.dataset.msg;
      r.addEventListener("contextmenu", (ev) => { const id = msgAt(ev); if (id) { ev.preventDefault(); if (!picking) msgMenu(id); return; } const ti = tileAt(ev); if (ti && !mpicking) { ev.preventDefault(); mpicking = new Set([ti]); pressed = true; draw(); } });
      const tileAt = (ev: Event): string | undefined => (ev.target as HTMLElement).closest<HTMLElement>(".pvtile[data-item],.pvfilerow[data-item]")?.dataset.item;
      r.addEventListener("pointerdown", (ev) => { const id = msgAt(ev), ti = tileAt(ev); clearTimeout(press); px = ev.clientX; py = ev.clientY; pressed = false;
        if (id && !picking) press = window.setTimeout(() => { pressed = true; msgMenu(id); }, 550);
        else if (ti && !mpicking) press = window.setTimeout(() => { pressed = true; mpicking = new Set([ti]); draw(); }, 550); });
      r.addEventListener("pointermove", (ev) => { if (Math.abs(ev.clientX - px) + Math.abs(ev.clientY - py) > 12) clearTimeout(press); }, { passive: true });
      for (const k of ["pointerup", "pointercancel"]) r.addEventListener(k, () => clearTimeout(press), { passive: true });
      window.addEventListener("scroll", () => clearTimeout(press), { passive: true });
      onPrivate(() => { if (document.body.dataset.mod === "private" && location.hash.startsWith("#/private")) { if (!pvOpen() && viewing) closeViewer(); if (!pvOpen()) { void stopRec(false); if (playing) { root?.querySelector<HTMLAudioElement>("#pvAudio")?.pause(); playing = ""; if (playUrl) { dropUrl(playUrl); playUrl = ""; } } } if (!changingPin) draw(); } });
    }
    // the app redraws pages when anything changes: a PIN half typed stays (only arriving afresh starts again)
    if (!here) { pin = ""; first = ""; changingPin = false; tab = "chat"; editing = null; picking = null; mpicking = null; setOpen = false; here = true; }
    if (changingPin) draw2(); else draw();
  },
};
