/**
 * Settings › Admin › EPFO test (owner's yes, 28 Dec 2026; the Android app only). Opens EPFO's own passbook site in a window
 * of its own (EpfoTestActivity), then says whether it opened and whether the passbooks he downloaded there can be read.
 * Nothing is saved: not the sign-in, not the passbooks, not the EPF entries. The report has no names, numbers or amounts.
 */
import { esc, html, raw } from "../core/dom.ts";
import { nativeCall } from "../core/native.ts";
import { toast } from "../core/ui.ts";
import type { EpfoFound, EpfoRead } from "./money/ui/epforead.ts";

export const epfoCard = (): string => html`<section class="card" id="epBox"><p class="note">Checks two things before anything is built: whether EPFO's site opens inside the app, and whether your passbook can be collected from it.</p>
  <ol class="note"><li>Tap Start. EPFO's own site opens.</li><li>Sign in there yourself, as you do in Chrome.</li><li>Open this year's passbook and download it. If you have time, download last year's too.</li><li>Tap Finish at the top.</li></ol>
  <p class="note">What you type is never read or saved, and your EPF entries don't change.</p>
  <div class="btns"><button class="btn pri" type="button" id="epGo">Start the test</button></div>
  <div id="epOut" aria-live="polite"></div></section>`;

export function wireEpfo(card: HTMLElement): void {
  const go = card.querySelector<HTMLButtonElement>("#epGo"), out = card.querySelector<HTMLElement>("#epOut");
  if (!go || !out) return;
  go.onclick = () => { go.disabled = true; void run(out).finally(() => { go.disabled = false; }); };
}
async function run(out: HTMLElement): Promise<void> {
  out.innerHTML = "";
  let f: EpfoFound;
  try { f = await nativeCall<EpfoFound>("AkhilaNative", "epfoTest"); }
  catch (e) { out.innerHTML = html`<p class="note">It couldn't start: ${String((e as { message?: string })?.message ?? e)}</p>`; return; }
  const [{ judge, readSays, epfoReport }, { pdfLines }] = await Promise.all([import("./money/ui/epforead.ts"), import("./money/ui/pdf.ts")]), R: EpfoRead[] = [];
  for (const b of f.files ?? []) {
    try { R.push(judge(await pdfLines(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))])))); }
    catch (e) { R.push({ ok: false, fy: null, months: 0, interest: false, adds: null, lines: [`pdf: ${String((e as { name?: string })?.name ?? "error")}`] }); }
  }
  const rep = epfoReport(f, R);
  out.innerHTML = html`<h3>What it found</h3>${raw(R.length ? `<div class="list">${R.map((r) => `<div class="row"><div class="main"><div class="t">${esc(readSays(r))}</div></div></div>`).join("")}</div>` : `<p class="note">No passbook was collected.</p>`)}
    <p class="note">Copy the report and paste it in the chat with Claude. Passwords, names, your UAN and amounts aren't in it; you can read it here first.</p>
    <div class="btns"><button class="btn pri" type="button" id="epCopy">Copy the report</button></div>
    <label class="note" for="epRep">The report</label><textarea class="skin" id="epRep" rows="10" readonly style="width:100%;text-transform:none;letter-spacing:normal">${rep}</textarea>`;
  out.querySelector<HTMLElement>("#epCopy")!.onclick = () => { const say = (): void => toast("Copied. Paste it in the chat."); void navigator.clipboard.writeText(rep).then(say, () => { const t = out.querySelector<HTMLTextAreaElement>("#epRep")!; t.select(); toast(document.execCommand("copy") ? "Copied. Paste it in the chat." : "Press and hold the report to copy it."); }); };
}
