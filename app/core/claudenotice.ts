/**
 * Before the first question to Claude (approved mockup, 13 Dec 2026): what leaves the encryption, said once per
 * account. Kept as a record in the account's own (encrypted) store, so it shows once on every device together.
 */
import { ctx } from "./app.ts";
import { META } from "./store.ts";
import { closeModal, openSheet } from "./ui.ts";
import { html } from "./dom.ts";

const ID = "claudeNotice";
const seen = (): boolean => !!ctx.store?.get(META, ID) && !(ctx.store.get(META, ID) as { deleted?: boolean }).deleted;
/** Resolves true to go ahead (seen before, or Continue now); false for Not now. */
export function claudeOk(): Promise<boolean> {
  if (seen() || !ctx.store) return Promise.resolve(true);
  return new Promise((res) => {
    let done = false;
    const end = (ok: boolean): void => { if (done) return; done = true; if (ok) ctx.store?.writeMany([{ c: META, id: ID, r: { id: ID, at: Date.now() } }]); closeModal(); res(ok); };
    openSheet("Before you ask Claude", html`<p>To answer, Claude reads the figures this question needs, unencrypted. They go through Akhila Vrutta's server to Anthropic, aren't stored by the app, and Anthropic doesn't train on them.</p>
      <p class="note">Everything else stays encrypted, and nothing is sent until you ask.</p>
      <div class="btns"><button type="button" class="btn pri" id="cnGo">Continue</button><button type="button" class="btn" id="cnNo">Not now</button></div>`, (s) => {
      s.querySelector("#cnGo")!.addEventListener("click", () => end(true));
      s.querySelector("#cnNo")!.addEventListener("click", () => end(false));
      // closed another way (the scrim, Back): not now
      const ob = new MutationObserver(() => { if (!s.isConnected) { ob.disconnect(); end(false); } }); ob.observe(document.body, { childList: true, subtree: true });
    });
  });
}
