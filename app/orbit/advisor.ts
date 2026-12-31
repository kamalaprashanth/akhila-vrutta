/** Money › Advisor, as drawn (approved 31 Dec 2026): the month's check-up in short, quick questions, and the chat. What's asked and answered is views/advisor.ts's. */
import { html, raw } from "../core/dom.ts";
import { doneMark, due, gold, ic, outline, panel, quiet, row, section, tile } from "./parts.ts";

const ob = (t: string, attrs: string): string => html`<button type="button" class="o-ob" ${raw(attrs)}>${t}</button>`;
export interface AdvisorNew {
  month: string; on: boolean; why: string; writing: boolean; busy: boolean;
  check: { verdict: string; pts: { ok: boolean; t: string }[]; at: string } | null;
  profile: { title: string; says: string } | null; updated: string; qs: string[];
  /** The chat so far; answers are ready-made markup (advFmt escapes them). */ chat: { me: boolean; html: string }[]; live: string | null; more: boolean;
}
export function newAdvisor(o: AdvisorNew): string {
  const c = o.check, write = o.on && !o.writing;
  const top = html`<section class="o-panel o-total o-sec"><p class="o-lbl">${o.month}'s check-up</p><p class="o-fig" style="font-size:calc(25px/var(--ts,1)*min(var(--ts,1),1.35));line-height:1.2">${c ? c.verdict : o.writing ? "Writing it now" : "Not written yet"}</p>${raw(c ? "" : html`<p class="o-mut">${o.on ? "It looks at your last 24 months, loans, investments and cover" : o.why}</p>`)}</section>`;
  const short = c ? section("In short", panel(...c.pts.map((p) => html`<div class="o-row"><span class="o-grow"><span class="o-name">${p.t}</span>${raw(p.ok ? "" : due("Have a look"))}</span>${raw(p.ok ? doneMark("Good") : "")}</div>`), row(`Read ${o.month}'s check-up`, { tile: tile("book", "blue"), sub: `Written on ${c.at}`, act: 'id="advFull"' })), { n: 1 }) : "";
  const ck = write ? `<div class="o-ord" style="--n:2">${c ? outline("Write it again", 'id="advCk" style="width:100%"') : gold("Write it now", 'id="advCk"')}</div>` : c && o.writing ? `<p class="o-mut o-ord" style="--n:2;padding:0 6px" role="status">Writing it again…</p>` : "";
  const box = o.on ? html`<div class="o-ask"><input type="text" id="advIn" placeholder="${o.chat.length ? "Ask a follow-up" : "Ask about your money"}" autocomplete="off" aria-label="Ask about your money"><button type="button" id="advGo" aria-label="Ask"${raw(o.busy ? " disabled" : "")}>${raw(ic("send", 22))}</button></div>` : quiet(o.why);
  const talk = o.chat.map((m) => `<div class="${m.me ? "o-mine" : "o-ans"}">${m.html}</div>`).join("") + (o.live === null ? "" : `<div class="o-ans" id="advLive" role="status">${o.live || '<span class="o-mut">Looking through everything…</span>'}</div>`);
  const chat = section("Ask Claude", `<div class="o-panel o-chat">${talk}${o.more ? `<div class="o-two">${ob("Go deeper", 'id="advDeep"')}${ob("What would change this?", 'id="advWhat"')}</div>` : ""}${o.busy ? `<div class="o-two">${ob("Stop", 'id="advStop"')}</div>` : ""}${box}</div>`, { n: 5, ...(o.chat.length && !o.busy ? { countHtml: '<button type="button" class="o-link" id="advNew">New chat</button>' } : {}) });
  return `<div class="o-pg o-one">${top}${o.profile ? `<div class="o-sec" style="--n:1">${panel(row(o.profile.title, { tile: tile("people", "amber"), sub: o.profile.says, href: "#/profile" }))}</div>` : ""}${short}${ck}${section("Quick questions", `<div class="o-qs">${o.qs.map((q, i) => ob(q, html`data-advq="${String(i)}"${raw(o.busy || !o.on ? " disabled" : "")}`)).join("")}</div>`, { n: 4 })}${chat}
  ${html`<p class="o-mut o-ord" style="padding:0 6px;--n:98">Your question and your figures go to Claude: the last 24 months, holdings, loans, properties, cover and your profile. Answers are estimates, not advice from a SEBI-registered adviser. You can turn this off in Settings. The chat is cleared when you close the app.${o.updated ? ` Profile updated ${o.updated}.` : ""} <a href="#/profile">Edit profile</a></p>`}</div>`;
}
