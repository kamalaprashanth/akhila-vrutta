/**
 * The logo: a six-petal lotus, one petal for each part of the app, clockwise from the top:
 * Money, Home, Health, Papers, Habits, Calendar. Big uses carry a small icon on each petal; small ones
 * (the app icon, the side menu) plain petals, which stay crisp.
 */
import { sunOn } from "./look.ts";

type Tone = "onLight" | "onDark";
const PETALS: Record<Tone, [string, string, string, string]> = {
  // petal colours, alternating, and the centre and icon colour
  onLight: ["#0e5e4c", "#3f8f78", "#c9902f", "#ffffff"],
  onDark: ["#f3eedf", "#8fc7b2", "#e8b04b", "#0b4f40"],
};

const ICONS = (c: string): string => `
<text x="60" y="26.5" text-anchor="middle" dominant-baseline="central" font-family="Manrope, system-ui, sans-serif" font-weight="800" font-size="13" fill="${c}">₹</text>
<g transform="translate(78.5 36.5) scale(.6)" fill="none" stroke="${c}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11l8-7 8 7v9H4z"/></g>
<g transform="translate(78.5 66) scale(.6)" fill="none" stroke="${c}" stroke-width="2.8" stroke-linejoin="round"><path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/></g>
<g transform="translate(52.8 79.5) scale(.6)" fill="none" stroke="${c}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/></g>
<g transform="translate(27 66) scale(.6)" fill="none" stroke="${c}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></g>
<g transform="translate(27 36.5) scale(.6)" fill="none" stroke="${c}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></g>`;

/** The new look's logo, "Clear-cut glass" (C4, approved 24 Dec 2026): seven see-through petals with sharp edges, before the sun.
 *  Without its tile inside the app, on the glass and the sky; the tile is for app icons (static/icons/logo-sun.svg). */
const GLASS: [number, number, number, string, string][] = [[-80, 186, 46, "#7A3FE0", "#E9D9FF"], [80, 186, 46, "#7A3FE0", "#E9D9FF"], [-54, 226, 54, "#D8328F", "#FFD3EA"], [54, 226, 54, "#D8328F", "#FFD3EA"], [-27, 252, 60, "#FF4F6A", "#FFE3DC"], [27, 252, 60, "#FF4F6A", "#FFE3DC"], [0, 262, 62, "#FF8A3C", "#FFFFFF"]];
let made = 0;
export function glassArt(): string {
  const id = `lg${String(made++)}`, r = Math.round;
  return `<defs>${GLASS.map(([, L, , a, b], i) => `<linearGradient id="${id}_${i}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${-L}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join("")}</defs><circle cx="256" cy="204" r="112" fill="#FFD25E"/>${GLASS.map(([t, L, w], i) =>
    `<g transform="translate(256 402) rotate(${t})"><path d="M0 0C${-w} ${r(-L * 0.28)} ${r(-w * 0.86)} ${r(-L * 0.72)} 0 ${-L}C${r(w * 0.86)} ${r(-L * 0.72)} ${w} ${r(-L * 0.28)} 0 0Z" fill="url(#${id}_${i})" fill-opacity=".86" stroke="#fff" stroke-opacity=".95" stroke-width="5" stroke-linejoin="round"/><path d="M${r(-w * 0.42)} ${r(-L * 0.34)}C${r(-w * 0.62)} ${r(-L * 0.56)} ${r(-w * 0.4)} ${r(-L * 0.74)} ${r(-w * 0.14)} ${r(-L * 0.86)}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="10" stroke-linecap="round"/></g>`).join("")}`;
}
const glassLotus = (size: number, label: string): string => `<svg class="lotus" viewBox="52 74 408 350" width="${size}" height="${size}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${glassArt()}</svg>`;

/** The lotus as an inline SVG (no user data in it). */
export function lotus(size: number, tone: Tone = "onLight", icons = false, label = ""): string {
  if (sunOn()) return glassLotus(size, label);
  const [a, b, c, mid] = PETALS[tone];
  const petals = [a, b, c, a, b, c].map((f, i) => `<ellipse cx="60" cy="32" rx="14" ry="25" fill="${f}"${i ? ` transform="rotate(${i * 60} 60 60)"` : ""}/>`).join("");
  const center = tone === "onLight" ? (icons ? "#ffffff" : "#0e5e4c") : (icons ? mid : "#f3eedf");
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg class="lotus" viewBox="0 0 120 120" width="${size}" height="${size}" ${a11y}>${petals}<circle cx="60" cy="60" r="9" fill="${center}"/>${icons ? ICONS(tone === "onLight" ? "#ffffff" : mid) : ""}</svg>`;
}
