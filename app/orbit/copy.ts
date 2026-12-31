/** Copy one figure, and say so on its button. */
import { toast } from "../modules/money/ui/kit.ts";
export function copyText(v: string, el: HTMLElement): void {
  void (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject(new Error())).then(() => { toast(`Copied ${v}`); el.textContent = "Copied"; }).catch(() => toast(`Couldn't copy. It's ${v}`));
}
