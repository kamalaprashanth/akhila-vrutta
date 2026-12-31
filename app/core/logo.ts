/** The logo. */
/** "Clear-cut glass" (C4, approved 24 Dec 2026): seven see-through petals with sharp edges, before the sun.
 *  Without its tile inside the app, on the glass and the sky; the tile is for app icons (static/icons/logo-sun.svg). */
const GLASS: [number, number, number, string, string][] = [[-80, 186, 46, "#7A3FE0", "#E9D9FF"], [80, 186, 46, "#7A3FE0", "#E9D9FF"], [-54, 226, 54, "#D8328F", "#FFD3EA"], [54, 226, 54, "#D8328F", "#FFD3EA"], [-27, 252, 60, "#FF4F6A", "#FFE3DC"], [27, 252, 60, "#FF4F6A", "#FFE3DC"], [0, 262, 62, "#FF8A3C", "#FFFFFF"]];
let made = 0;
export function glassArt(): string {
  const id = `lg${String(made++)}`, r = Math.round;
  return `<defs>${GLASS.map(([, L, , a, b], i) => `<linearGradient id="${id}_${i}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${-L}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join("")}</defs><circle cx="256" cy="204" r="112" fill="#FFD25E"/>${GLASS.map(([t, L, w], i) =>
    `<g transform="translate(256 402) rotate(${t})"><path d="M0 0C${-w} ${r(-L * 0.28)} ${r(-w * 0.86)} ${r(-L * 0.72)} 0 ${-L}C${r(w * 0.86)} ${r(-L * 0.72)} ${w} ${r(-L * 0.28)} 0 0Z" fill="url(#${id}_${i})" fill-opacity=".86" stroke="#fff" stroke-opacity=".95" stroke-width="5" stroke-linejoin="round"/><path d="M${r(-w * 0.42)} ${r(-L * 0.34)}C${r(-w * 0.62)} ${r(-L * 0.56)} ${r(-w * 0.4)} ${r(-L * 0.74)} ${r(-w * 0.14)} ${r(-L * 0.86)}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="10" stroke-linecap="round"/></g>`).join("")}`;
}
/** The lotus as an inline SVG (no user data in it). */
export const lotus = (size: number, label = ""): string => `<svg class="lotus" viewBox="52 74 408 350" width="${size}" height="${size}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${glassArt()}</svg>`;
