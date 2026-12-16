/**
 * Claude, off until turned on (approved, 13 Dec 2026). Turning it on in Settings › Privacy shows what leaves the
 * encryption first; asking while it's off says where to turn it on and sends nothing.
 */
import { claudeOn, CLAUDE_OFF, setClaude } from "./claudeswitch.ts";
import { closeModal, openSheet, toast } from "./ui.ts";
import { html } from "./dom.ts";

/** Resolves true when Claude may be asked now. */
export function claudeOk(): Promise<boolean> {
  if (claudeOn()) return Promise.resolve(true);
  toast(CLAUDE_OFF);
  return Promise.resolve(false);
}

/** Turning Claude on: what's sent, then Turn on / Not now. Resolves whether it was turned on. */
export function turnOnClaude(): Promise<boolean> {
  return new Promise((res) => {
    let done = false;
    const end = (ok: boolean): void => { if (done) return; done = true; if (ok) setClaude(true); closeModal(); res(ok); };
    openSheet("Before you turn on Claude", html`<p>When you ask, Claude reads the figures that question needs, unencrypted. They go through Akhila Vrutta's server to Anthropic, aren't stored by the app, and Anthropic doesn't train on them.</p>
      <p class="note">Everything else stays encrypted, and nothing is sent until you ask. You can turn it off here at any time.</p>
      <div class="btns"><button type="button" class="btn pri" id="cnGo">Turn on</button><button type="button" class="btn" id="cnNo">Not now</button></div>`, (s) => {
      s.querySelector("#cnGo")!.addEventListener("click", () => end(true));
      s.querySelector("#cnNo")!.addEventListener("click", () => end(false));
      const ob = new MutationObserver(() => { if (!s.isConnected) { ob.disconnect(); end(false); } }); ob.observe(document.body, { childList: true, subtree: true });
    });
  });
}
