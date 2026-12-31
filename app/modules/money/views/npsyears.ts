/** Every year's NPS payments, as Protean has them (approved mockup 53, 29 Dec 2026): matched with his entries from 1 April 2026, history before. */
import { sumBy } from "../calc/lists.ts";
import { esc } from "../../../core/dom.ts";
import type { MoneyData } from "../calc/data.ts";
import { fyOf, npsCalc } from "../calc/invest.ts";
import { npsHistory } from "../calc/npsstmt.ts";
import { accountsPage, rs0 } from "./accounts.ts";
import { npsHold, type NpsState } from "./nps.ts";
import { isNew } from "../../../core/look.ts";
import { newNpsYears } from "../../../orbit/investpages.ts";
import type { Page } from "./pages.ts";

const fyLbl = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" "), FULL = "January February March April May June July August September October November December".split(" ");
const TICK = '<span class="sp1 ok" role="img" aria-label="Matches"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';
interface S1 extends NpsState { npsFy?: number | null }
type P = ReturnType<typeof npsHistory>[number]["paid"][number];

export function npsYearsHtml(d: MoneyData, S: S1): string | null {
  const h = npsHold(d, S); if (!h) return null; const Y = npsHistory(d, h), n = npsCalc(d, h), N = n.N, now = fyOf(d.today);
  if (isNew()) return newNpsYears(!Y.length ? null : { paid: N.contrib ?? sumBy(Y, (y) => y.total), worth: n.x.value, charges: N.charges ?? 0, got: N.got ? `${+N.got.slice(8, 10)} ${FULL[+N.got.slice(5, 7) - 1]} ${N.got.slice(0, 4)}` : "", years: Y.map((y) => ({ y: y.fy, t: fyLbl(y.fy), total: y.total, pays: y.paid.map((p) => ({ d: p.d, v: p.amt, entry: p.entry })), now: y.fy === now, on: S.npsFy === y.fy })) });
  if (!Y.length) return `<div class="card"><p class="cnote" style="margin:0">Your payments show here after Get from Protean.</p></div>`;
  const pay = (p: P): string => `<div class="row npy"><span class="epd"><b>${+p.d.slice(8, 10)}</b>${MON[+p.d.slice(5, 7) - 1]}</span><div class="main"><div class="t">${rs0(p.amt)}</div><div class="s">${p.entry === null ? p.d.slice(0, 4) : p.entry ? `Your entry, ${+p.entry.slice(8, 10)} ${FULL[+p.entry.slice(5, 7) - 1]}` : "In the statement, not in your entries"}</div></div>${p.entry === null ? "" : p.entry ? TICK : `<button class="btn sm" type="button" data-na="addp" data-d="${p.d}" data-amt="${p.amt}">Add</button>`}</div>`;
  const cur = Y.find((y) => y.fy === now), old = Y.filter((y) => y.fy !== now), no = '<div class="empty">No payments.</div>';
  const paid = N.contrib ?? sumBy(Y, (y) => y.total);
  return `<div class="hero epfh"><div class="lbl">Paid in since you joined</div><div class="big">${rs0(paid)}</div><div class="epfsub">Worth ${rs0(n.x.value)} now.${N.charges ? ` Charges so far ${rs0(N.charges)}` : ""}</div></div>
    ${cur ? `<h2>${fyLbl(now)}</h2><div class="list">${cur.paid.map(pay).join("") || no}</div>` : ""}
    ${old.length ? `<h2>Earlier years</h2><div class="list">${old.map((y) => { const on = S.npsFy === y.fy; return `<div class="row tap" data-ny="${y.fy}" role="button" tabindex="0" aria-expanded="${on}"><div class="main"><div class="t">${fyLbl(y.fy)}</div><div class="s">${y.paid.length ? `${rs0(y.total)} in ${y.paid.length} payment${y.paid.length === 1 ? "" : "s"}` : "No payments"}</div></div><span class="chev" ${on ? "" : 'style="transform:rotate(-90deg)"'} aria-hidden="true"></span></div>${on ? y.paid.map(pay).join("") : ""}`; }).join("")}</div>` : ""}
    <div class="card"><b>Matching starts from 1 April 2026</b><p class="cnote">Older payments are kept as history. They aren't shown as missing.</p></div>
    ${N.got ? `<p class="note">Collected from Protean on ${esc(`${+N.got.slice(8, 10)} ${FULL[+N.got.slice(5, 7) - 1]} ${N.got.slice(0, 4)}`)}.</p>` : ""}`;
}
export const npsYearsPage: Page = {
  html(d, h) { const x = npsYearsHtml(d, h.state() as S1); if (x != null) return x; (h.state() as { view: string }).view = "accounts"; return accountsPage.html(d, h); },
  act(el, h, redraw) { if (el.dataset.ny) { const S = h.state() as unknown as S1, y = +el.dataset.ny; S.npsFy = S.npsFy === y ? null : y; redraw(); return; } return false; },
};
