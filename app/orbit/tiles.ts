/** Pictures that fit a name: a bill's, a habit's. */
import { tile, type Tint } from "./parts.ts";
import type { Icon } from "./icons.ts";

/** A picture that fits a bill's name. */
export function billTile(name: string): string {
  const M: [RegExp, Icon, Tint][] = [[/card/i, "card", "blue"], [/rent|house|home loan|maintenance|flat/i, "house", "pink"], [/electric|power|bescom|current/i, "bolt", "amber"], [/water/i, "drop", "aqua"], [/\b(phone|mobile|broadband|internet|wifi)\b/i, "wifi", "blue"], [/insur|premium|lic/i, "shield", "aqua"], [/gas|fuel|petrol/i, "fuel", "amber"], [/car|vehicle/i, "car", "amber"], [/loan|emi/i, "bank", "blue"], [/school|fee|tuition/i, "book", "pink"], [/ bill$/i, "card", "blue"]];
  const m = M.find(([re]) => re.test(name)); return m ? tile(m[1], m[2]) : tile("file", "blue");
}
/** A picture that fits a habit's name. */
export function habitTile(name: string): string {
  const M: [RegExp, Icon][] = [[/walk|run|jog|steps/i, "walk"], [/read|book|study|learn/i, "book"], [/water|drink/i, "drop"], [/pray|puja|pooja|sandhya|japa|lamp|diya|medit/i, "flame"], [/medic|tablet|vitamin|pill/i, "med"], [/sleep|wake|early/i, "sunn"], [/eat|food|fruit|meal/i, "fork"], [/yoga|exercise|gym|workout|stretch/i, "heart"]];
  return tile(M.find(([re]) => re.test(name))?.[1] ?? "check", "pink");
}
