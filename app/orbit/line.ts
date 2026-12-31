/** The new design's line over time (round 6): one or two lines, the last point marked; a tap (or the arrow keys) on a month shows its figures. */
import { html, raw } from "../core/dom.ts";

export interface Line { name: string; color: string; /** the value at each point, for the height only */ v: (number | null)[]; /** the same, written out */ says: string[] }
const W = 320, H = 150, L = 10, R = 10, T = 16, B = 26;
const xAt = (i: number, n: number): number => (n < 2 ? W / 2 : L + 6 + i * (W - L - R - 12) / (n - 1));
/** `ticks`: under the line; `full`: what the row above calls each point. */
export function lineOver(o: { ticks: string[]; full: string[]; lines: Line[]; title?: string; foot?: string; aria: string }): string {
  const n = o.full.length, all = o.lines.flatMap((s) => s.v).filter((x): x is number => x != null); if (!all.length || !n) return "";
  const hi = Math.max(...all), lo = Math.min(...all), y = (v: number): number => T + (hi - v) / (hi - lo || 1) * (H - T - B), at = n - 1, big = n > 40 ? 0 : n > 14 ? 2.5 : 4.5, id = "ol" + o.aria.replace(/\W+/g, "").slice(0, 24);
  const paths = o.lines.map((s) => { const p = s.v.map((v, i) => (v == null ? null : [xAt(i, n), y(v)] as const)); let d = "", pen = false; for (const q of p) { if (!q) { pen = false; continue; } d += `${pen ? "L" : "M"}${q[0].toFixed(1)} ${q[1].toFixed(1)}`; pen = true; }
    const pts = p.filter((q) => q), fill = o.lines.length === 1 && pts.length > 1 ? `<path d="${d}L${pts[pts.length - 1]![0].toFixed(1)} ${H - B}L${pts[0]![0].toFixed(1)} ${H - B}Z" fill="url(#${id})"/>` : "";
    return `${fill}<path d="${d}" fill="none" stroke="${s.color}" stroke-opacity=".18" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${s.color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${big ? pts.map((q) => `<circle cx="${q![0].toFixed(1)}" cy="${q![1].toFixed(1)}" r="${big}" fill="#fff" stroke="${s.color}" stroke-width="2.2"/>`).join("") : ""}<circle data-mark cx="${xAt(at, n).toFixed(1)}" cy="${s.v[at] == null ? -20 : y(s.v[at]!).toFixed(1)}" r="6.5" fill="${s.color}" stroke="#fff" stroke-width="2"/>`; }).join("");
  const step = n <= 8 ? 1 : n <= 14 ? 2 : Math.ceil(n / 6), labels = o.ticks.map((t, i) => ((n - 1 - i) % step ? "" : `<text x="${xAt(i, n).toFixed(1)}" y="${H - 7}" text-anchor="${i === n - 1 && n > 1 ? "end" : i === 0 ? "start" : "middle"}"${i === at ? ' class="on"' : ""}>${t}</text>`)).join("");
  const data = JSON.stringify({ full: o.full, says: o.lines.map((s) => s.says), y: o.lines.map((s) => s.v.map((v) => (v == null ? -20 : +y(v).toFixed(1)))) });
  return html`<div class="o-panel o-line" data-oline="${data}">${raw(o.title ? html`<p>${o.title}</p>` : "")}${raw(o.lines.map((s) => html`<div class="o-row o-stat"><span class="o-name">${raw(o.lines.length > 1 ? `<i class="o-dot" style="background:${s.color}"></i>` : "")}<span data-l>${o.lines.length > 1 ? `${s.name}, ${o.full[at]!}` : o.full[at]!}</span></span><span class="o-amt" data-v>${s.says[at]!}</span></div>`).join(""))}
    <svg viewBox="0 0 ${String(W)} ${String(H)}" role="slider" tabindex="0" aria-label="${o.aria}" aria-valuemin="0" aria-valuemax="${String(n - 1)}" aria-valuenow="${String(at)}" aria-valuetext="${`${o.full[at]!}: ${o.lines.map((s) => `${s.name} ${s.says[at]!}`).join(", ")}`}">${raw(`<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${o.lines[0]!.color}" stop-opacity=".22"/><stop offset="1" stop-color="${o.lines[0]!.color}" stop-opacity="0"/></linearGradient></defs><path d="M${L} ${T}H${W - R}M${L} ${H - B}H${W - R}" stroke="#14163A" stroke-opacity=".22" stroke-dasharray="3 4"/><path data-cur d="M${xAt(at, n).toFixed(1)} ${T}V${H - B}" stroke="#565B7E" stroke-dasharray="2 4" stroke-width="1.5"/>${paths}${labels}`)}</svg>${raw(o.foot ? html`<span class="o-mut o-foot">${o.foot}</span>` : "")}</div>`;
}
function show(box: HTMLElement, i: number): void {
  const x = JSON.parse(box.dataset.oline!) as { full: string[]; says: string[][]; y: number[][] }, n = x.full.length, k = Math.max(0, Math.min(n - 1, i)), svg = box.querySelector("svg")!, many = x.says.length > 1, X = xAt(k, n).toFixed(1);
  const names = [...box.querySelectorAll<HTMLElement>("[data-l]")];
  names.forEach((e, j) => { e.textContent = many ? `${e.textContent!.split(", ")[0]!}, ${x.full[k]!}` : x.full[k]!; box.querySelectorAll("[data-v]")[j]!.textContent = x.says[j]![k]!; });
  svg.querySelectorAll("[data-mark]").forEach((m, j) => { m.setAttribute("cx", X); m.setAttribute("cy", String(x.y[j]![k]!)); });
  svg.querySelector("[data-cur]")!.setAttribute("d", `M${X} ${T}V${H - B}`);
  svg.setAttribute("aria-valuenow", String(k)); svg.setAttribute("aria-valuetext", names.map((e, j) => `${e.textContent!}: ${x.says[j]![k]!}`).join(", "));
}
let on = false;
/** One listener for every line on every page. */
export function installLines(): void {
  if (on || typeof document === "undefined") return; on = true;
  document.addEventListener("click", (e) => { const svg = (e.target as Element).closest?.(".o-line svg"); if (!svg) return; const r = svg.getBoundingClientRect(), box = svg.closest<HTMLElement>(".o-line")!, n = +svg.getAttribute("aria-valuemax")! + 1; show(box, Math.round(((e.clientX - r.left) / r.width * W - L - 6) / (W - L - R - 12) * (n - 1))); });
  document.addEventListener("keydown", (e) => { const svg = (e.target as Element).closest?.(".o-line svg"); if (!svg || !["ArrowLeft", "ArrowRight"].includes(e.key)) return; e.preventDefault(); show(svg.closest<HTMLElement>(".o-line")!, +svg.getAttribute("aria-valuenow")! + (e.key === "ArrowLeft" ? -1 : 1)); });
}
