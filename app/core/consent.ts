/**
 * Before you start (approved mockup, 13 Dec 2026): once per account, after the first unlock, and again when the
 * policy changes. Three points, then "I agree" to the Privacy policy and Terms. The choice is kept in the account's
 * own store (so every device knows), and the date and version also in consents/{uid}, readable only by that account
 * and the app's server, as the record that it was given.
 */
import "./features.ts";   // __HEALTH__
import { ctx } from "./app.ts";
import { initFirebase } from "./firebase.ts";
import { META } from "./store.ts";
import { closeModal, openSheet } from "./ui.ts";
import { html, raw } from "./dom.ts";

/** Change this when the Privacy policy or Terms change in a way people must agree to again. */
export const POLICY_V = "2026-12-13";
const ID = "agree";
type Agree = { id: string; v?: string; at?: number; deleted?: boolean };
export const agreed = (): Agree | null => { const r = ctx.store?.get(META, ID) as Agree | undefined; return r && !r.deleted && r.v === POLICY_V ? r : null; };

const ic = (d: string): string => html`<span class="setic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${d}"/></svg></span>`;
export const POINTS = (): string => html`
  <div class="agpt">${raw(ic("M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3"))}<span>Everything you add is encrypted on your device before it's saved. Nobody else can read it, not even the app's owner.</span></div>
  <div class="agpt">${raw(ic("M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"))}<span>The app's owner can see each account's name, sign-up email, when it was last used, and what it bought. Never your records.</span></div>
  <div class="agpt">${raw(ic("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5v.5"))}<span>Money's figures and plans are a guide, not financial advice${__HEALTH__ ? ", and Health is for your records, not medical advice" : ""}.</span></div>`;

/** Shows the sheet when this account hasn't agreed to the current version; resolves once it has. */
export function askAgree(signOut: () => void): Promise<void> {
  if (!ctx.store || !ctx.session) return Promise.resolve();
  if (agreed()) { document.body.dataset.agree = "ok"; return Promise.resolve(); }
  document.body.dataset.agree = "ask";
  return new Promise((res) => {
    const show = (): void => {
      let done = false;
      openSheet("Before you start", html`<p class="note">Read once. It's in Settings › Privacy too.</p>${raw(POINTS())}
        <label class="agok"><input type="checkbox" id="agreeChk"><span>I agree to the <a href="/privacy" target="_blank" rel="noopener">Privacy policy</a> and <a href="/terms" target="_blank" rel="noopener">Terms of use</a></span></label>
        <div class="btns"><button type="button" class="btn pri" id="agreeGo">Continue</button><button type="button" class="btn" id="agreeOut">Sign out</button></div>`, (s) => {
        const go = s.querySelector<HTMLButtonElement>("#agreeGo")!, chk = s.querySelector<HTMLInputElement>("#agreeChk")!;
        go.addEventListener("click", () => {
          if (!chk.checked) { chk.focus(); s.querySelector(".agok")!.classList.add("need"); return; }
          done = true;
          const at = Date.now();
          ctx.store?.writeMany([{ c: META, id: ID, r: { id: ID, v: POLICY_V, at } }]);
          void record();
          document.body.dataset.agree = "ok";
          closeModal(); res();
        });
        s.querySelector("#agreeOut")!.addEventListener("click", () => { done = true; closeModal(); signOut(); });
        // closed another way (Back, a tap outside): it comes back
        const ob = new MutationObserver(() => { if (!s.isConnected) { ob.disconnect(); if (!done) setTimeout(show, 300); } }); ob.observe(document.body, { childList: true, subtree: true });
      });
    };
    show();
  });
}

async function record(): Promise<void> {
  try {
    const fb = await initFirebase(); if (!fb || !ctx.session) return;
    await fb.fs.setDoc!(fb.fs.doc!(fb.db, "consents", ctx.session.uid), { v: POLICY_V, at: fb.fs.serverTimestamp!() });
  } catch (e) { console.warn("consent record", e); }
}
