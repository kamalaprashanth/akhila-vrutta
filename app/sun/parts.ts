/** Pieces of Sunrise: the glass pictures and the petal lotus (redesign, Part 1). */
import { isNew } from "../core/look.ts";
import { tile, type Tint } from "../orbit/parts.ts";
import type { Icon } from "../orbit/icons.ts";
import { html } from "../core/dom.ts";

const A = ["wallet", "flame", "papers", "house", "calendar", "records", "people", "lock", "gear", "bulb", "key", "bank", "car", "receipt", "pill", "grid"];
const B = ["chat", "bell", "drop", "goal", "umbrella", "coins", "shield", "camera", "cloud", "bars", "bag", "hammer", "washer", "gym", "book", "star"];
/** The same pictures in the new design: a line icon on its tile. */
const NEW_PIC: Record<string, [Icon, Tint]> = { wallet: ["wallet", "aqua"], flame: ["flame", "pink"], papers: ["file", "amber"], house: ["house", "aqua"], calendar: ["cal", "blue"], records: ["note", "blue"], people: ["people", "pink"], lock: ["lock", "blue"], gear: ["filt", "blue"], bulb: ["flame", "amber"], key: ["key", "amber"], bank: ["bank", "blue"], car: ["car", "amber"], receipt: ["card", "amber"], pill: ["med", "pink"], grid: ["list", "blue"],
  chat: ["chat", "aqua"], bell: ["bell", "amber"], drop: ["drop", "aqua"], goal: ["flag", "pink"], umbrella: ["shield", "aqua"], coins: ["coin", "amber"], shield: ["shield", "blue"], camera: ["cam", "pink"], cloud: ["cloud", "blue"], bars: ["bars", "blue"], bag: ["bag", "pink"], hammer: ["wrench", "aqua"], washer: ["loop", "blue"], gym: ["heart", "pink"], book: ["book", "pink"], star: ["star", "amber"] };
/** One of the glass pictures, `size` px square. They're decoration: the words beside them say it. */
export function pic(name: string, full: number): string {
  if (isNew()) { const [i, t] = NEW_PIC[name] ?? ["star", "blue"]; return tile(i, t, full < 44); }
  const size = Math.round(full * 0.82);
  const second = B.includes(name), i = Math.max(0, (second ? B : A).indexOf(name));
  return html`<span class="s-pic${second ? " b" : ""}" aria-hidden="true" style="width:${String(size)}px;height:${String(size)}px;background-position:${(i % 4 * 100 / 3).toFixed(2)}% ${(Math.floor(i / 4) * 100 / 3).toFixed(2)}%"></span>`;
}
/** Which picture a place in the bar has. */
export const BAR_PIC: Record<string, string> = { today: "house", money: "wallet", habits: "flame", docs: "papers", household: "hammer", calendar: "calendar", health: "pill", records: "records", profile: "people", more: "grid" };

/** A flower with a petal for each habit; the ones done are lit (15 petals at most: past that, each stands for a share). With `own`,
 *  each petal has its habit's colour. */
export function petals(done: number, total: number, own: { on: boolean; c: string }[] = [], says = `${String(done)} of ${String(total)} habits done`): string {
  const n = Math.max(3, Math.min(15, total)), on = total > 15 ? Math.floor(done / total * n) : done, w = Math.min(1.75, (9 / n) ** 0.75), each = own.length && own.length <= n ? own : null;
  const x = (v: number): string => (180 + v * w).toFixed(0);
  const d = `M180 170C${x(-38)} 128 ${x(-34)} 62 180 34C${x(34)} 62 ${x(38)} 128 180 170Z`;
  return `<svg class="s-petals" viewBox="10 14 340 320" role="img" aria-label="${says}"><defs><radialGradient id="sPet" gradientUnits="userSpaceOnUse" cx="180" cy="170" r="140"><stop offset=".15" stop-color="#FFD07A"/><stop offset=".55" stop-color="#FF6A5E"/><stop offset="1" stop-color="#C92E86"/></radialGradient></defs>${Array.from({ length: n }, (_, i) => `<path class="${(each ? each[i]?.on : i < on) ? "on" : ""}"${each?.[i]?.on ? ` style="fill:${each[i]!.c}"` : ""} d="${d}" transform="rotate(${(i * 360 / n).toFixed(1)} 180 170)"/>`).join("")}<circle cx="180" cy="170" r="38"/><text x="180" y="181" text-anchor="middle">${String(done)}</text></svg>`;
}
