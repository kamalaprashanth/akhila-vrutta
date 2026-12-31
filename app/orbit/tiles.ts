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
/** A picture that fits a category's name. */
export function catTile(name: string): string {
  const M: [RegExp, Icon, Tint][] = [[/salary|bonus|income/i, "rupee", "aqua"], [/interest|bank|loan|emi/i, "bank", "blue"], [/dividend|invest|stock|mutual/i, "line", "aqua"], [/rent|house|home/i, "house", "pink"], [/grocer|shop|market/i, "cart", "aqua"], [/food|eat|dining|restaurant/i, "fork", "pink"], [/transport|travel|cab|vehicle|car\b/i, "car", "amber"], [/fuel|petrol/i, "fuel", "amber"], [/bill|electric|utilit|power/i, "bolt", "amber"], [/health|medic|doctor|hospital/i, "med", "pink"], [/school|educat|book|course|professional/i, "book", "blue"], [/gift|donat|charit/i, "gift", "pink"], [/apparel|cloth|dress/i, "shirt", "blue"], [/insur/i, "shield", "aqua"], [/entertain|movie|subscri/i, "play", "blue"], [/repair|mainten/i, "wrench", "aqua"], [/tax|fee|charge/i, "file", "amber"], [/spirit|puja|pooja|temple/i, "flame", "amber"], [/beaut|personal|groom/i, "heart", "pink"], [/phone|mobile|internet/i, "wifi", "blue"]];
  const m = M.find(([re]) => re.test(name)); return m ? tile(m[1], m[2]) : tile("bag", "blue");
}
