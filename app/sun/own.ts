/**
 * Your own icon and colour for a habit, a paper, a record, something at home (redesign, Part 3; both icon sets approved 24 Dec 2026).
 * Kept on the thing itself as `icon` (an emoji: the 3D set, and what today's look shows), `pic` ("p:name", the two-tone set) and
 * `tint` (a colour's name). 3D pictures are Microsoft Fluent (/sun/f, MIT), two-tone ones Phosphor (/sun/p, MIT); each loads by itself.
 */
import { ctx } from "../core/app.ts";
import { html, raw, toast } from "../core/dom.ts";
import { sunOn } from "../core/look.ts";
import { onBackClose } from "../core/native.ts";
import type { Rec } from "../core/store.ts";
import "../core/features.ts";   // __ICONS__

export interface OwnLook { icon?: string; pic?: string; tint?: string }
export const TINTS: [string, string, string][] = [["rose", "Rose", "#C21F63"], ["coral", "Coral", "#C93A24"], ["amber", "Amber", "#9A5B00"], ["leaf", "Leaf", "#2E7324"], ["teal", "Teal", "#0A7470"], ["ocean", "Ocean", "#0B66B0"], ["indigo", "Indigo", "#4A45C4"], ["grape", "Grape", "#8433B8"], ["plum", "Plum", "#6B2A5E"], ["slate", "Slate", "#4A5670"]];
export const tintOf = (t?: string): string => (TINTS.find((x) => x[0] === t) ?? TINTS[0]!)[2];
/** An emoji's name in /sun/f: its code points, without the "shown as a picture" mark. */
export const emojiFile = (e: string): string => [...e].map((c) => c.codePointAt(0)!.toString(16)).filter((c) => c !== "fe0f").join("-");
/* Where an icon loads from: here, or (in the Android app, for one it doesn't carry) the website, once; the phone keeps it. */
const carried = __ICONS__ ? new Set(__ICONS__.here) : null;
export const fUrl = (code: string): string => `${carried && !carried.has(code) ? __ICONS__!.host : ""}/sun/f/${code}.webp`;
export const pUrl = (name: string): string => `${carried ? __ICONS__!.host : ""}/sun/p/${name}.svg`;
const twoTone = (pic?: string): string => /^p:([a-z0-9-]+)$/.exec(pic ?? "")?.[1] ?? "";

/** What fits a thing nobody has picked an icon for, by its name. First match wins. */
const GUESS: [RegExp, string][] = [
  [/^(call|phone|ring)\b/i, "📞"], [/^(buy|order|get)\b|shopping|grocer/i, "🛒"], [/\bplants?\b|garden/i, "🌱"],
  [/\bsteps?\b/i, "👣"], [/weigh/i, "⚖️"], [/walk/i, "🚶"], [/\brun\b|jog/i, "🏃"], [/yoga|meditat|pranayam|breath/i, "🧘"], [/surya|sunrise|wake/i, "🌅"], [/\bread|book|study/i, "📖"], [/gym|exercise|workout/i, "🏋️"], [/sleep/i, "😴"], [/pray|pooja|puja|mantra/i, "🙏"], [/sweet/i, "🍬"],
  [/passport|visa/i, "🛂"], [/aadhaa?r|\bpan\b|licen[cs]e|voter|identity|\bid\b/i, "🪪"], [/degree|mark ?s|certificate|diploma|school|college|course/i, "🎓"], [/insulin|inject|vaccin/i, "💉"],
  [/tablet|medic|pill|vitamin|routine|dose/i, "💊"], [/blood|lab\b|test|sugar|hba1c/i, "🧪"], [/doctor|visit|clinic|hospital|appointment/i, "🩺"], [/eye|lens|glasses/i, "👓"], [/dent|tooth|teeth/i, "🦷"], [/weight|bmi/i, "⚖️"], [/\bbp\b|heart|pressure|pulse/i, "🫀"],
  [/insur|polic(y|ies)|cover/i, "🛡️"], [/tax|\bitr\b|form 16|bill|receipt|invoice|gst/i, "🧾"], [/deed|agreement|khata|encumbrance|will\b|registration|sale/i, "📜"], [/bank|loan|statement/i, "🏦"], [/card/i, "💳"],
  [/\b(ac|a\.c\.|air ?con)|cooler/i, "❄️"], [/pest|termite|mosquito|\bants?\b/i, "🐜"], [/fridge|refrigerat|freezer/i, "🧊"], [/wash|laundry/i, "🧺"], [/water|tank|purifier|\bro\b|filter|geyser/i, "💧"], [/clean|sweep|paint/i, "🧹"], [/\btv\b|televis/i, "📺"], [/laptop|computer/i, "💻"], [/phone|mobile/i, "📱"], [/gas|stove|chimney|oven|microwave|kitchen/i, "🍳"], [/fan\b|motor|invert|electric|plug|charger/i, "🔌"], [/light|bulb/i, "💡"], [/lift|repair|service|fix|plumb/i, "🔧"],
  [/bike|scooter|activa/i, "🛵"], [/car\b|puc|vehicle|driv/i, "🚗"], [/house|flat|home|property|\brent|plot/i, "🏠"], [/photo|picture/i, "📷"], [/allerg|avoid/i, "🚫"], [/file|report|scan/i, "📁"], [/birthday/i, "🎂"], [/address|place/i, "📍"], [/contact|people|family/i, "👥"], [/list|note/i, "📋"],
];
export const guess = (name: string, otherwise = "📄"): string => GUESS.find(([re]) => re.test(name))?.[1] ?? otherwise;

/** The tile: a thing's own icon on its own colour. Decoration: the words beside it name the thing. */
export function ownTile(x: OwnLook, otherwise: string, size = 46): string {
  const p = twoTone(x.pic), s = `--z:${String(size)}px;--t:${tintOf(x.tint)}`;
  if (p) return html`<span class="s-own two" aria-hidden="true" style="${s}"><i style="-webkit-mask-image:url(${pUrl(p)});mask-image:url(${pUrl(p)})"></i></span>`;
  return html`<span class="s-own${x.tint ? "" : " plain"}" aria-hidden="true" style="${s}"><img src="${fUrl(emojiFile(x.icon || otherwise))}" alt="" loading="lazy" decoding="async"></span>`;
}
/** The tile as a button on the thing's own page: a tap picks another icon or colour. */
export const ownButton = (c: string, x: OwnLook & { id: string }, name: string, otherwise: string, size = 60): string =>
  html`<button type="button" class="s-ownb" data-own="${c}|${x.id}" data-ownname="${name}" data-ownas="${otherwise}" aria-label="Icon and colour of ${name}: change">${raw(ownTile(x, otherwise, size))}<span class="s-pen" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 20l1-4L16 5l3 3L8 19z"/></svg></span></button>`;
/** The same in a form: the tile and the words. "" in today's look. */
export const ownLine = (c: string, x: (OwnLook & { id: string }) | undefined, name: string, otherwise: string): string =>
  sunOn() && x ? html`<div class="s-ownl">${raw(ownButton(c, x, name, otherwise))}<span>Tap to change the icon and colour</span></div>` : "";

/* ---------- picking ---------- */
type F = [code: string, name: string, words: string, group: string, first?: number];
let sets: { f: F[]; p: F[] } | null = null, box: HTMLElement | null = null;
const emojiOf = (code: string): string => String.fromCodePoint(...code.split("-").map((x) => parseInt(x, 16)));
const close = (): void => { box?.remove(); box = null; };
/** Opens the icon picker; `done` gets what was picked. */
export async function pickLook(name: string, now: OwnLook, otherwise: string, done: (l: OwnLook) => void): Promise<void> {
  try { sets ??= await (await fetch("/sun/icons.json")).json() as { f: F[]; p: F[] }; } catch { toast("The icons couldn't load. Check your connection."); return; }
  close();
  const cur: OwnLook = { icon: now.icon || otherwise, pic: twoTone(now.pic) ? now.pic : undefined, tint: now.tint ?? "rose" };
  let two = !!cur.pic, q = "", n = 0;
  const from = document.activeElement as HTMLElement | null, b = document.createElement("div");
  b.className = "s-pick"; b.setAttribute("role", "dialog"); b.setAttribute("aria-modal", "true"); b.setAttribute("aria-label", `Icon and colour of ${name}`);
  b.innerHTML = html`<div class="s-pickh"><button type="button" class="topb" data-x="1" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><h2>Icon and colour</h2></div>
    <div class="s-pickb"><section class="s-card"><div class="s-pickp"><span id="pkNow"></span><b>${name}</b></div>
      <div class="s-tints" role="group" aria-label="Colour">${raw(TINTS.map(([id, l, c]) => html`<button type="button" data-tint="${id}" aria-label="${l}" style="background:linear-gradient(160deg,rgba(255,255,255,.35),transparent 60%),${c}"></button>`).join(""))}</div></section>
    <div class="s-card s-pickt" role="group" aria-label="Kind of icon"><button type="button" data-set="f">3D, ${String(sets.f.length)}</button><button type="button" data-set="p">Two-tone, ${String(sets.p.length)}</button></div>
    <section class="s-card"><input type="search" id="pkQ" placeholder="Search: walk, car, doctor" aria-label="Search icons" autocomplete="off"><div class="s-icons" id="pkL"></div><p class="s-none" id="pkNo" aria-live="polite"></p></section></div>
    <div class="s-pickf"><button type="button" class="btn pri s-wide" data-use="1">Use this</button></div>`;
  document.body.append(b); box = b;
  const $ = <T extends HTMLElement>(s: string): T => b.querySelector<T>(s)!, list = $("#pkL"), body = $(".s-pickb");
  const found = (): F[] => { const w = q.toLowerCase().split(/\s+/).filter(Boolean), all = two ? sets!.p : sets!.f; if (!w.length) return all;
    const hit = (x: F, how: (t: string, k: string) => boolean): boolean => w.every((k) => `${x[1]} ${x[2]}`.split(/[\s-]+/).some((t) => how(t, k)));
    const a = all.filter((x) => hit(x, (t, k) => t === k)), c = all.filter((x) => !a.includes(x) && hit(x, (t, k) => t.startsWith(k))); return [...a, ...c]; };
  const more = (): void => {
    const L = found(), part = L.slice(n, n + 120); n += part.length;
    list.insertAdjacentHTML("beforeend", part.map((x) => html`<button type="button" data-i="${x[0]}" aria-label="${x[1]}" title="${x[1]}">${raw(two ? html`<i style="-webkit-mask-image:url(${pUrl(x[0])});mask-image:url(${pUrl(x[0])})"></i>` : html`<img src="${fUrl(x[0])}" alt="" loading="lazy" decoding="async">`)}</button>`).join(""));
    $("#pkNo").textContent = L.length ? "" : "No icon with that word. Try another."; mark();
  };
  const mark = (): void => {
    $("#pkNow").innerHTML = ownTile({ ...cur }, otherwise, 84);
    b.style.setProperty("--t", tintOf(cur.tint));
    const id = two ? twoTone(cur.pic) : cur.pic ? "" : emojiFile(cur.icon!);
    list.querySelectorAll<HTMLElement>("[data-i]").forEach((e) => e.setAttribute("aria-pressed", String(e.dataset.i === id)));
    b.querySelectorAll<HTMLElement>("[data-tint]").forEach((e) => e.setAttribute("aria-pressed", String(e.dataset.tint === cur.tint)));
    b.querySelectorAll<HTMLElement>("[data-set]").forEach((e) => e.setAttribute("aria-pressed", String((e.dataset.set === "p") === two)));
  };
  const draw = (): void => { list.innerHTML = ""; n = 0; more(); };
  body.addEventListener("scroll", () => { if (body.scrollTop + body.clientHeight > body.scrollHeight - 500 && n < found().length) more(); }, { passive: true });
  $<HTMLInputElement>("#pkQ").addEventListener("input", (e) => { q = (e.target as HTMLInputElement).value.trim(); draw(); });
  const end = (): void => { close(); from?.focus?.(); };
  b.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); end(); } });
  b.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("button"); if (!t) return;
    const d = t.dataset;
    if (d.x) return end();
    if (d.set) { two = d.set === "p"; return draw(); }
    if (d.tint) { cur.tint = d.tint; return mark(); }
    if (d.i) { if (two) cur.pic = `p:${d.i}`; else { cur.pic = undefined; cur.icon = emojiOf(d.i); } return mark(); }
    if (d.use) { end(); done(cur); }
  });
  draw(); $<HTMLElement>("[data-x]").focus();
}
/** Puts what was picked on the thing (kept with it, encrypted like the rest). */
export function withLook<T extends OwnLook>(r: T, l: OwnLook): T {
  const o: T = { ...r, icon: l.icon, tint: l.tint }; if (l.pic) o.pic = l.pic; else delete o.pic;
  return o;
}
let on = false;
/** Taps on a thing's tile, on any page or form. */
export function installOwn(): void {
  if (on) return; on = true;
  onBackClose(() => { if (!box) return false; close(); return true; });
  window.addEventListener("hashchange", close);
  document.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest?.<HTMLElement>("[data-own]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const [c, id] = b.dataset.own!.split("|") as [string, string], r = ctx.store?.get<Rec & OwnLook>(c, id); if (!r) return;
    void pickLook(b.dataset.ownname ?? "", r, b.dataset.ownas ?? "📄", (l) => {
      const now = ctx.store?.get<Rec & OwnLook>(c, id); if (!now) return;
      ctx.store!.writeMany([{ c, id, r: { ...withLook(now, l), updatedAt: Date.now() } }]);
      if (b.isConnected) { const t = b.querySelector(".s-own"); if (t) t.outerHTML = ownTile(l, b.dataset.ownas ?? "📄", 60); }
      if (!b.closest(".sheet")) ctx.rerender?.();
      toast("Saved");
    });
  }, true);
}
