/** A colour for each of the four places (approved 31 Dec 2026): six to pick from. It colours the place's picture and its big panel;
 *  Today's panel follows the clock. Due, overdue and loss never change. */
export type PlaceId = "today" | "money" | "wealth" | "life";
export interface PlaceColor { id: string; name: string; a: string; b: string; /** the picture's own two, and its line */ t1: string; t2: string; ink: string; /** the panel: three glows and two base colours */ g: [string, string, string]; base: [string, string] }
export const PLACE_COLORS: PlaceColor[] = [
  { id: "gold", name: "Gold", a: "#FFD25E", b: "#C97A0A", t1: "#FFD98A", t2: "#F08A1C", ink: "#2A1800", g: ["#D98A1C", "#B03A78", "#C2660E"], base: ["#8A4B06", "#5A2A86"] },
  { id: "coral", name: "Coral", a: "#FFA98F", b: "#C8452A", t1: "#FFC2AE", t2: "#D9552F", ink: "#2A0D05", g: ["#E0653F", "#A02C78", "#C24A26"], base: ["#9C3520", "#5F1C58"] },
  { id: "rose", name: "Rose", a: "#FF9DBE", b: "#C2306C", t1: "#FFB3CC", t2: "#D93A7A", ink: "#FFFFFF", g: ["#D94A80", "#7A3FF2", "#B83272"], base: ["#94204F", "#4A1C88"] },
  { id: "teal", name: "Teal", a: "#5EE6D8", b: "#0C948E", t1: "#8FF5E6", t2: "#0C948E", ink: "#04211F", g: ["#19C7A8", "#1F5FD0", "#0FA3B8"], base: ["#0A6672", "#0C4488"] },
  { id: "blue", name: "Blue", a: "#8FB0FF", b: "#2F56D0", t1: "#B3BCFF", t2: "#4450DC", ink: "#FFFFFF", g: ["#5B8CFF", "#7A3FF2", "#2A6FE0"], base: ["#1B3BB8", "#2A1F9E"] },
  { id: "violet", name: "Violet", a: "#BBA2FF", b: "#6A49E0", t1: "#CBB8FF", t2: "#6A49E0", ink: "#FFFFFF", g: ["#8A6BF5", "#B0408F", "#5A54E0"], base: ["#4A2BB5", "#2B1A86"] },
];
export type Places = Record<PlaceId, string>;
export const USUAL_PLACES: Places = { today: "gold", money: "teal", wealth: "blue", life: "rose" };
export const PLACE_NAMES: [PlaceId, string][] = [["today", "Today"], ["money", "Money"], ["wealth", "Wealth"], ["life", "Life"]];
/** What was kept, with anything unknown put back to the usual. */
export function readPlaces(v: unknown): Places {
  const x = (v && typeof v === "object" ? v : {}) as Partial<Places>, o = { ...USUAL_PLACES };
  for (const [k] of PLACE_NAMES) if (PLACE_COLORS.some((c) => c.id === x[k])) o[k] = x[k]!;
  return o;
}
export function paintPlaces(h: HTMLElement, p: Places): void {
  for (const [k] of PLACE_NAMES) { const c = PLACE_COLORS.find((x) => x.id === p[k])!;
    h.style.setProperty(`--p-${k}`, `linear-gradient(145deg,${c.t1},${c.t2})`); h.style.setProperty(`--p-${k}-ink`, c.ink);
    if (k !== "today") [...c.g, ...c.base].forEach((v, i) => h.style.setProperty(`--p-${k}-${i}`, v)); }
}
