/**
 * The bottom bar on a phone (approved mockups A and B, 12 Dec 2026): four tabs you choose (Settings › Bottom bar)
 * and More, always. Inside a section that isn't one of your four, it gets its own tab next to More while you're in it.
 * Kept on this device (it's about this phone's screen).
 */
export const BAR_DEFAULT = ["today", "money", "habits", "docs"] as const;
/** What can go in the bar: the main areas and the sections under More. */
export const BAR_CHOICES: { id: string; label: string }[] = [
  { id: "today", label: "Home" }, { id: "money", label: "Money" }, { id: "habits", label: "Habits" }, { id: "docs", label: "Documents" },
  { id: "household", label: "Household" }, { id: "calendar", label: "Calendar" }, { id: "health", label: "Health" }, { id: "records", label: "Records" }, { id: "profile", label: "Profile" },
];
const KEY = "av.bar";
export function barTabs(allowed: (id: string) => boolean = () => true): string[] {
  let v: unknown = null;
  try { v = JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { /* */ }
  const ok = Array.isArray(v) && v.length === 4 && new Set(v).size === 4 && v.every((x) => typeof x === "string" && BAR_CHOICES.some((c) => c.id === x) && allowed(x));
  return ok ? (v as string[]) : [...BAR_DEFAULT];
}
/** The new look's bar (redesign, Part 1): the first three of your four, then All, with the round + beside them. */
export const dockTabs = (allowed?: (id: string) => boolean): string[] => barTabs(allowed).slice(0, 3);
/** The new look's three, saved with a fourth behind them (the look before it shows four). */
export const withFourth = (three: string[]): string[] => [...three, [barTabs()[3]!, ...BAR_DEFAULT, ...BAR_CHOICES.map((c) => c.id)].find((x) => !three.includes(x))!];
export function setBarTabs(tabs: string[] | null): void {
  try { if (tabs) localStorage.setItem(KEY, JSON.stringify(tabs)); else localStorage.removeItem(KEY); } catch { /* */ }
}
export const barLabel = (id: string): string => BAR_CHOICES.find((c) => c.id === id)?.label ?? id;
