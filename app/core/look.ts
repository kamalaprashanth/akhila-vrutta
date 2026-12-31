/**
 * Sunrise, the app's look (approved 24 Dec 2026, everyone's since 25 Dec 2026). The green and copper look before it is
 * gone (owner, 31 Dec 2026). Its styles are a file of their own (/sun.css). The sky behind the pages follows the sun of the city chosen, worked out here.
 */
import { paintPlaces, readPlaces, type Places } from "../orbit/colors.ts";
import { isNative, nativeCall } from "./native.ts";

export type SkyName = "dawn" | "day" | "eve" | "night";
export interface Look { sky: "auto" | SkyName; color: string; city: string; calm?: boolean; /** the new design (approved 31 Dec 2026): off unless switched on, on this device */ design?: "new" | undefined; /** its colour for each place */ places?: Places }
const KEY = "av.look";
/** The app's colours: name, the pair for main buttons and charts, the dark one for buttons, and the turn for the pictures. */
export const COLORS: { id: string; name: string; a: string; b: string; dark: string; turn: number }[] = [
  { id: "rose", name: "Sunrise", a: "#C21F63", b: "#C93A24", dark: "#3B0F3A", turn: 0 },
  { id: "amber", name: "Amber", a: "#9A5B00", b: "#B8430F", dark: "#3D2100", turn: 18 },
  { id: "leaf", name: "Leaf", a: "#1F7A3E", b: "#5B7300", dark: "#0F3018", turn: 112 },
  { id: "teal", name: "Teal", a: "#0A7470", b: "#0B66B0", dark: "#06302F", turn: 165 },
  { id: "ocean", name: "Ocean", a: "#0B66B0", b: "#4A45C4", dark: "#0B2347", turn: 205 },
  { id: "grape", name: "Grape", a: "#6D3BC4", b: "#A82C9A", dark: "#26104F", turn: 262 },
];
export const CITIES: { id: string; name: string; lat: number; lon: number }[] = [
  ["ahm", "Ahmedabad", 23.02, 72.57], ["blr", "Bengaluru", 12.97, 77.59], ["bho", "Bhopal", 23.26, 77.41], ["bbs", "Bhubaneswar", 20.3, 85.82],
  ["chd", "Chandigarh", 30.73, 76.78], ["che", "Chennai", 13.08, 80.27], ["cbe", "Coimbatore", 11.02, 76.96], ["del", "Delhi", 28.61, 77.21],
  ["gau", "Guwahati", 26.14, 91.74], ["hyd", "Hyderabad", 17.39, 78.49], ["jai", "Jaipur", 26.91, 75.79], ["koc", "Kochi", 9.93, 76.27],
  ["kol", "Kolkata", 22.57, 88.36], ["lko", "Lucknow", 26.85, 80.95], ["mum", "Mumbai", 19.08, 72.88], ["mys", "Mysuru", 12.3, 76.64],
  ["nag", "Nagpur", 21.15, 79.09], ["pat", "Patna", 25.59, 85.14], ["pun", "Pune", 18.52, 73.86], ["tpt", "Tirupati", 13.63, 79.42],
  ["tvm", "Thiruvananthapuram", 8.52, 76.94], ["vjw", "Vijayawada", 16.51, 80.65], ["vzg", "Visakhapatnam", 17.69, 83.22],
].map(([id, name, lat, lon]) => ({ id: id as string, name: name as string, lat: lat as number, lon: lon as number }));

const USUAL: Look = { sky: "auto", color: "rose", city: "blr" };
/** The choice as kept, with anything unknown put back to the usual. */
export function readLook(text: string | null): Look {
  let v: Partial<Look> | null = null;
  try { v = JSON.parse(text ?? "null") as Partial<Look> | null; } catch { /* */ }
  if (!v || typeof v !== "object") return { ...USUAL };
  return {
    sky: (["dawn", "day", "eve", "night"] as const).find((x) => x === v!.sky) ?? "auto",
    color: COLORS.some((c) => c.id === v!.color) ? v.color! : USUAL.color,
    city: CITIES.some((c) => c.id === v!.city) ? v.city! : USUAL.city,
    ...(typeof v.calm === "boolean" ? { calm: v.calm } : {}),
    ...(v.design === "new" ? { design: "new" as const } : {}),
    ...(v.places ? { places: readPlaces(v.places) } : {}),
  };
}
export function look(): Look { try { return readLook(localStorage.getItem(KEY)); } catch { return { ...USUAL }; } }

/** The new design is on. Both designs stay for good (owner, 31 Dec 2026). */
export const isNew = (): boolean => typeof document !== "undefined" && document.documentElement.classList.contains("orb");
/** The hour as the new design names it: its colours and greeting follow the phone's clock. */
export const timeOfDay = (h = new Date().getHours()): "morning" | "day" | "evening" | "night" => (h >= 5 && h < 11 ? "morning" : h >= 11 && h < 16 ? "day" : h >= 16 && h < 20 ? "evening" : "night");

/* ---------- the sun ---------- */
/** Sunrise and sunset (ms since 1970) on the day `now` falls in at the place, by NOAA's method (within a minute or two). */
export function sunTimes(now: number, lat: number, lon: number): { rise: number; set: number } {
  const DAY = 864e5, shift = lon / 360 * DAY, day0 = Math.floor((now + shift) / DAY) * DAY - shift;   // midnight by the sun, there
  const at = (rise: boolean): number => {
    let ms = day0 + DAY / 2;
    for (let i = 0; i < 3; i++) {
      const T = (ms / DAY + 2440587.5 - 2451545) / 36525, rad = Math.PI / 180;
      const L = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360, M = 357.52911 + T * (35999.05029 - 0.0001537 * T), e = 0.016708634 - T * 0.000042037;
      const C = Math.sin(M * rad) * (1.914602 - T * 0.004817) + Math.sin(2 * M * rad) * 0.019993 + Math.sin(3 * M * rad) * 0.000289;
      const om = 125.04 - 1934.136 * T, lam = L + C - 0.00569 - 0.00478 * Math.sin(om * rad), eps = 23.439291 - 0.0130042 * T + 0.00256 * Math.cos(om * rad);
      const dec = Math.asin(Math.sin(eps * rad) * Math.sin(lam * rad)), y = Math.tan(eps / 2 * rad) ** 2;
      const eot = 4 / rad * (y * Math.sin(2 * L * rad) - 2 * e * Math.sin(M * rad) + 4 * e * y * Math.sin(M * rad) * Math.cos(2 * L * rad) - 0.5 * y * y * Math.sin(4 * L * rad) - 1.25 * e * e * Math.sin(2 * M * rad));
      const ha = Math.acos(Math.max(-1, Math.min(1, Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) - Math.tan(lat * rad) * Math.tan(dec)))) / rad;
      ms = day0 + DAY / 2 + (rise ? -4 * ha : 4 * ha) * 6e4 - eot * 6e4;
    }
    return ms;
  };
  return { rise: at(true), set: at(false) };
}
/** How strongly each sky shows now (each lies over the one before; night is under them all, and over them after dusk). */
export function skyMix(now: number, rise: number, set: number): { dawn: number; day: number; eve: number; night: number; name: SkyName } {
  const m = (from: number, to: number): number => Math.max(0, Math.min(1, (now - from) / (to - from))), min = 6e4;
  const dawn = m(rise - 60 * min, rise - 10 * min), day = m(rise + 75 * min, rise + 150 * min), eve = m(set - 80 * min, set - 20 * min), night = m(set + 15 * min, set + 60 * min);
  return { dawn, day, eve, night, name: dawn < 0.5 || night > 0.5 ? "night" : eve > 0.5 ? "eve" : day > 0.5 ? "day" : "dawn" };
}

/* ---------- on the page ---------- */
let sky: HTMLElement | null = null, timer = 0, barsSet: "" | "sky" | "page" = "";
/** The living sky (owner, 24 Dec 2026, instead of the lotus): the sun and moon where they are now, clouds, birds, stars, hills.
 *  The pieces are built once; `paint` moves them each minute. What drifts is in sun.css and stops with "Lighter effects". */
function buildSky(): HTMLElement {
  const e = document.createElement("div"), star = (i: number): string => { const r = (k: number): number => { const x = Math.sin((i + 1) * k) * 43758.5; return x - Math.floor(x); };
    return `<i style="left:${(r(12.9) * 100).toFixed(1)}%;top:${(r(78.2) ** 1.3 * 27).toFixed(1)}%;--s:${(1 + r(37.7) ** 3 * 2.4).toFixed(1)}px;animation-delay:-${(r(9.1) * 5).toFixed(1)}s"></i>`; };
  const bird = '<path d="M0 0q6-8 12 0q6-8 12 0"/>';
  e.id = "sky"; e.setAttribute("aria-hidden", "true");
  e.innerHTML = `<b class="k night"></b><b class="k dawn"></b><b class="k day"></b><b class="k eve"></b><div class="st">${Array.from({ length: 40 }, (_, i) => star(i)).join("")}<u></u></div><div class="gl"></div><div class="mo"></div><div class="su"></div>
    <div class="cw"><i></i><i></i></div><svg class="bd" width="80" height="40"><g transform="translate(0 14)">${bird}</g><g transform="translate(30 26) scale(.8)">${bird}</g><g transform="translate(34 6) scale(.7)">${bird}</g></svg>
    <b class="h night"></b><b class="h dawn"></b><b class="h day"></b><b class="h eve"></b>`;
  document.body.prepend(e); return e;
}
/** Where the sun and moon are at `now`: 0 at rising, 1 at setting (outside 0 to 1: below the hills). */
export function skyBodies(now: number, rise: number, set: number): { sun: number; moon: number } {
  const DAY = 864e5, dusk = set + 18e5, night = now < rise ? now + DAY : now;
  return { sun: (now - rise) / (set - rise), moon: (night - dusk) / (rise + DAY - 18e5 - dusk) };
}
const blend = (a: number[], b: number[], k: number): string => a.map((v, i) => Math.round(v + (b[i]! - v) * k)).join(",");
/** Phones with little to spare draw the cards without the blur (Settings › Look has a switch for it too). */
export function calmDevice(): boolean {
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.deviceMemory ?? 8) <= 3 || (n.hardwareConcurrency ?? 8) <= 4;
}
export const isCalm = (l = look()): boolean => l.calm ?? calmDevice();
function paint(): void {
  const l = look(), c = COLORS.find((x) => x.id === l.color)!, h = document.documentElement, p = CITIES.find((x) => x.id === l.city)!;
  h.classList.toggle("calm", isCalm(l));
  if (h.classList.contains("orb")) {   // no sky: a light page whose washes follow the clock
    h.dataset.time = timeOfDay(); paintPlaces(h, readPlaces(l.places)); for (const k of ["--s-a", "--s-b", "--s-dark", "--s-turn"]) h.style.removeProperty(k);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#F5F5FC"); systemBars(false); return;
  }
  h.style.setProperty("--s-a", c.a); h.style.setProperty("--s-b", c.b); h.style.setProperty("--s-dark", c.dark); h.style.setProperty("--s-turn", `${String(c.turn)}deg`);
  const now = Date.now(), t = sunTimes(now, p.lat, p.lon), mix = skyMix(now, t.rise, t.set);
  const show = l.sky === "auto" ? mix : { dawn: l.sky === "dawn" ? 1 : 0, day: l.sky === "day" ? 1 : 0, eve: l.sky === "eve" ? 1 : 0, night: l.sky === "night" ? 1 : 0, name: l.sky };
  h.dataset.sky = show.name;
  sky ??= buildSky();
  const q = <T extends HTMLElement>(c: string): T => sky!.querySelector<T>(c)!, on = (c: string, v: number): void => { q(c).style.opacity = String(+v.toFixed(3)); };
  // night lies under the others: they fade out over it after dusk
  const up = 1 - show.night;
  for (const k of ["dawn", "day", "eve"] as const) { on(`.k.${k}`, show[k] * up); on(`.h.${k}`, show[k] * up); }
  const dark = l.sky === "auto" ? Math.max(show.night, 1 - show.dawn) : show.night;
  on(".st", dark); on(".cw", 0.92 - 0.72 * dark); q(".bd").style.display = dark > 0.5 ? "none" : "";
  // a fixed sky holds its best moment
  const at = l.sky === "auto" ? skyBodies(now, t.rise, t.set) : { sun: { dawn: 0.06, day: 0.56, eve: 0.93, night: 2 }[l.sky], moon: l.sky === "night" ? 0.36 : 2 };
  const W = window.innerWidth, H = window.innerHeight, wide = W >= H, z = wide ? Math.max(W / 1600, H / 1000) : Math.max(W / 786, H / 1704), hill = (wide ? 312 : 392) * z, top = Math.min(hill - 40, 96);
  const x0 = W >= 900 ? 268 : 0, put = (c: string, p: number, size: number): void => { const e = q(c), show1 = p > -0.12 && p < 1.12; e.style.opacity = show1 ? "1" : "0"; if (show1) e.style.transform = `translate(${Math.round(x0 + (W - x0) * (0.1 + 0.8 * p))}px,${Math.round(hill - (hill - top) * Math.sin(Math.PI * p))}px) scale(${size.toFixed(2)})`; };
  const low = Math.max(0, Math.min(1, (1 - Math.sin(Math.PI * Math.max(0, Math.min(1, at.sun)))) * 1.25)), am = at.sun < 0.5;
  put(".su", at.sun, 1 + 0.35 * low); put(".gl", at.sun, 1); put(".mo", at.moon, 1);
  q(".su").style.background = `rgb(${blend([255, 253, 238], am ? [255, 232, 170] : [255, 205, 120], low)})`;
  sky.style.setProperty("--gl", blend([255, 246, 216], am ? [255, 190, 120] : [255, 150, 70], low));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", { dawn: "#7B5BD6", day: "#4C8BE8", eve: "#3B2C86", night: "#0B0D2E" }[show.name]);
  systemBars();
}
/** The phone's own clock and battery: white over the sky, dark on the new design's light page. */
function systemBars(onSky = true): void {
  if (!isNative() || barsSet === (onSky ? "sky" : "page")) return;
  barsSet = onSky ? "sky" : "page";
  nativeCall("SystemBars", "setStyle", { style: onSky ? "DARK" : "LIGHT", bar: "StatusBar" }).catch(() => { /* not on this phone */ });   // "DARK" is Capacitor's word for light icons
}
const sheet = (id: string, href: string): Promise<void> => (document.getElementById(id) ? Promise.resolve() : new Promise((res, rej) => {
  const s = document.createElement("link"); s.rel = "stylesheet"; s.href = href; s.id = id;
  s.onload = () => res(); s.onerror = () => { s.remove(); rej(new Error("The app's look couldn't load. Check your connection.")); };
  document.head.append(s);
}));
/** Puts the look on the page right away (nothing reloads, nothing locks). static/look.js has mostly done it already. */
export async function applyLook(): Promise<void> {
  const h = document.documentElement, on = look().design === "new";
  await sheet("sunCss", "/sun.css"); if (on) await sheet("orbCss", "/orbit.css");
  h.classList.add("sun"); h.classList.toggle("orb", on); if (!on) delete h.dataset.time;
  paint(); if (!timer) timer = window.setInterval(paint, 60_000);
}
export function setLook(change: Partial<Look>): Promise<void> {
  try { localStorage.setItem(KEY, JSON.stringify({ ...look(), ...change })); } catch { /* */ }
  return applyLook();
}
/** At start. */
export function installLook(): void {
  void applyLook().catch(() => { /* the plain page still works */ });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") paint(); });
  let wait = 0; window.addEventListener("resize", () => { window.clearTimeout(wait); wait = window.setTimeout(paint, 150); });
}
