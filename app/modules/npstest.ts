/**
 * Settings › Admin › NPS test (owner's yes, 29 Dec 2026; the Android app only). Opens Protean's own NPS site in a window
 * of its own (NpsTestActivity), then says whether it opened and whether the statements he downloaded there can be read.
 * Nothing is saved: not the sign-in, not the statements, not his NPS figures. The report has no names, numbers or amounts.
 */
import { esc, html, raw } from "../core/dom.ts";
import { nativeCall } from "../core/native.ts";
import { toast } from "../core/ui.ts";
import { npsReport, npsJudge, npsSays, type NpsFound, type NpsRead } from "./money/ui/npsread.ts";

export const npsCard = (): string => html`<section class="card" id="ntBox"><p class="note">Checks two things before anything is built: whether Protean's NPS site opens inside the app, and whether your statement can be collected from it.</p>
  <ol class="note"><li>Tap Start. Protean's own NPS site opens.</li><li>Sign in there yourself with your PRAN and password, as you do in Chrome.</li><li>Open Transaction Statement, choose this financial year and Tier I, and download the PDF. If you have time, download last year's too.</li><li>Tap Finish at the top.</li></ol>
  <p class="note">What you type is never read or saved, and your NPS figures don't change.</p>
  <div class="btns"><button class="btn pri" type="button" id="ntGo">Start the test</button></div>
  <div id="ntOut" aria-live="polite"></div></section>`;

export function wireNps(card: HTMLElement): void {
  const go = card.querySelector<HTMLButtonElement>("#ntGo"), out = card.querySelector<HTMLElement>("#ntOut");
  if (!go || !out) return;
  go.onclick = () => { go.disabled = true; void run(out).finally(() => { go.disabled = false; }); };
}
async function run(out: HTMLElement): Promise<void> {
  out.innerHTML = "";
  let f: NpsFound;
  try { f = await nativeCall<NpsFound>("AkhilaNative", "npsTest"); }
  catch (e) { out.innerHTML = html`<p class="note">It couldn't start: ${String((e as { message?: string })?.message ?? e)}</p>`; return; }
  const { pdfRows } = await import("./money/ui/pdf.ts"), R: NpsRead[] = [];
  for (const b of f.files ?? []) {
    try { R.push(npsJudge(await pdfRows(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))])))); }
    catch (e) { const n = String((e as { name?: string })?.name ?? "error"); R.push({ st: null, locked: n === "PasswordException", why: n, shape: "" }); }
  }
  const rep = npsReport(f, R);
  out.innerHTML = html`<h3>What it found</h3>${raw(R.length ? `<div class="list">${R.map((r) => `<div class="row"><div class="main"><div class="t">${esc(npsSays(r))}</div></div></div>`).join("")}</div>` : `<p class="note">No statement was collected.</p>`)}
    <p class="note">Copy the report and paste it in the chat with Claude. Passwords, names, your PRAN and amounts aren't in it; you can read it here first.</p>
    <div class="btns"><button class="btn pri" type="button" id="ntCopy">Copy the report</button></div>
    <label class="note" for="ntRep">The report</label><textarea class="skin" id="ntRep" rows="10" readonly style="width:100%;text-transform:none;letter-spacing:normal">${rep}</textarea>`;
  out.querySelector<HTMLElement>("#ntCopy")!.onclick = () => { const say = (): void => toast("Copied. Paste it in the chat."); void navigator.clipboard.writeText(rep).then(say, () => { const t = out.querySelector<HTMLTextAreaElement>("#ntRep")!; t.select(); toast(document.execCommand("copy") ? "Copied. Paste it in the chat." : "Press and hold the report to copy it."); }); };
}
