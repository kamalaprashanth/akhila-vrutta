/** Pieces of the new look: the glass pictures and the petal lotus (redesign, Part 1). */
import { html } from "../core/dom.ts";

const A = ["wallet", "flame", "papers", "house", "calendar", "records", "people", "lock", "gear", "bulb", "key", "bank", "car", "receipt", "pill", "grid"];
const B = ["chat", "bell", "drop", "goal", "umbrella", "coins", "shield", "camera", "cloud", "bars", "bag", "hammer", "washer", "gym", "book", "star"];
/** One of the glass pictures, `size` px square. They're decoration: the words beside them say it. */
export function pic(name: string, size: number): string {
  const second = B.includes(name), i = Math.max(0, (second ? B : A).indexOf(name));
  return html`<span class="s-pic${second ? " b" : ""}" aria-hidden="true" style="width:${String(size)}px;height:${String(size)}px;background-position:${(i % 4 * 100 / 3).toFixed(2)}% ${(Math.floor(i / 4) * 100 / 3).toFixed(2)}%"></span>`;
}
/** Which picture a place in the bar has. */
export const BAR_PIC: Record<string, string> = { today: "house", money: "wallet", habits: "flame", docs: "papers", household: "hammer", calendar: "calendar", health: "pill", records: "records", profile: "people", more: "grid" };

/** A lotus with a petal for each habit; the ones done are lit (15 petals at most: past that, each stands for a share). */
export function petals(done: number, total: number): string {
  const n = Math.max(3, Math.min(15, total)), on = total > 15 ? Math.floor(done / total * n) : done, w = Math.min(1.75, (9 / n) ** 0.75);
  const x = (v: number): string => (180 + v * w).toFixed(0);
  const d = `M180 170C${x(-38)} 128 ${x(-34)} 62 180 34C${x(34)} 62 ${x(38)} 128 180 170Z`;
  return `<svg class="s-petals" viewBox="10 14 340 320" role="img" aria-label="${String(done)} of ${String(total)} habits done"><defs><radialGradient id="sPet" gradientUnits="userSpaceOnUse" cx="180" cy="170" r="140"><stop offset=".15" stop-color="#FFD07A"/><stop offset=".55" stop-color="#FF6A5E"/><stop offset="1" stop-color="#C92E86"/></radialGradient></defs>${Array.from({ length: n }, (_, i) => `<path class="${i < on ? "on" : ""}" d="${d}" transform="rotate(${(i * 360 / n).toFixed(1)} 180 170)"/>`).join("")}<circle cx="180" cy="170" r="38"/><text x="180" y="181" text-anchor="middle">${String(done)}</text></svg>`;
}

/** The lotus pond on Home (owner, 24 Dec 2026: no crystal, and it follows the time of day): a solid lotus, half open at sunrise and in
 *  the evening, open by day and closed at night, with fireflies. The sky decides (html[data-sky], in sun.css); this only draws it. */
const PETALS: [turn: number, len: number, wide: number, color: string][] = [[-74, 78, 21, "#DE4680"], [74, 78, 21, "#DE4680"], [-50, 94, 25, "#EE6699"], [50, 94, 25, "#EE6699"], [-25, 104, 27, "#F88BB1"], [25, 104, 27, "#F88BB1"], [0, 108, 28, "#FFB9CF"]];
export function lotusPond(): string {
  const y = (v: number): string => (128 - v).toFixed(1), x = (v: number): string => (150 + v).toFixed(1);
  const petals = PETALS.map(([r, L, w, c]) => `<path class="pe" style="--r:${r}" d="M150 128C${x(-w * 1.1)} ${y(L * 0.3)} ${x(-w)} ${y(L * 0.72)} 150 ${y(L)}C${x(w)} ${y(L * 0.72)} ${x(w * 1.1)} ${y(L * 0.3)} 150 128Z" fill="${c}"/>`).join("");
  const flies = [[52, 92], [92, 56], [206, 48], [244, 88], [222, 116]].map(([a, b], i) => `<circle style="animation-delay:${i * 0.4}s" cx="${a}" cy="${b}" r="2.8"/>`).join("");
  return `<svg viewBox="0 10 300 158" aria-hidden="true"><ellipse class="wa" cx="150" cy="138" rx="140" ry="27"/><g class="wv"><path d="M44 142h34M224 136h40M92 156h44M178 154h34"/></g>
    <g class="bob"><ellipse cx="92" cy="140" rx="38" ry="9" fill="#23835B"/><ellipse cx="214" cy="146" rx="32" ry="8" fill="#23835B"/>${petals}<ellipse cx="150" cy="131" rx="46" ry="9" fill="#35A273"/></g><g class="ff">${flies}</g></svg>`;
}
