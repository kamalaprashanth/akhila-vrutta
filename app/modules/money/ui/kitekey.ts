/**
 * Today's prices with his own Kite key (approved mockups 64 to 67, 29 Dec 2026; the Android app, only the owner). The free Personal key:
 * its secret is on our server, locked with a word only this phone has, so neither can use it alone (functions/kite.js). Each time he signs
 * in on Kite's own page; Kite gives a one-time word, the server asks for today's trades, charges and wallet with it, and ends the sign-in.
 * Only reading: the app has no way to order. Console's Funds statement then makes the charges final (calc/kite.ts).
 */
import { esc } from "../../../core/dom.ts";
import { ctx } from "../../../core/app.ts";
import { openJSON, sealJSON, type Sealed } from "../../../core/crypto.ts";
import { callable } from "../../../core/firebase.ts";
import { IDB } from "../../../core/idb.ts";
import { expectAway, nativeCall } from "../../../core/native.ts";
import { kiteRec, walletCheck, type Live } from "../calc/kite.ts";
import { money } from "../views/txlist.ts";
import { E } from "./env.ts";
import { closeModal, openSheet, toast } from "./kit.ts";
import { kiteNews, note, on, row, setup, takeLive } from "./kitefiles.ts";
import { canMail } from "./npsmail.ts";

const BACK = "https://kp-akhila-vrutta.web.app/kite", DEV = "https://developers.kite.trade/";
interface Kept { key: string; lock: string }
/** What talks to the outside, so the page test can stand in for it. */
export const port = {
  server: async (o: object): Promise<unknown> => (await (await callable("kiteKey", 100000))(o)).data,
  sign: (key: string, state: string): Promise<{ token?: string; state?: string }> => nativeCall("AkhilaNative", "epfoPage", { site: "kitein", key, state }),
};
let mem: Kept | null = null, loaded = "";
const slot = (): string => `kitekey.${ctx.session?.uid ?? ""}`;
async function load(): Promise<Kept | null> {
  const s = ctx.session; if (!s) return null; if (loaded === s.uid) return mem;
  mem = null; try { const b = await IDB.get<Sealed>(slot()); if (b) mem = await openJSON<Kept>(s.dek, b, "kitekey"); } catch { mem = null; } loaded = s.uid; return mem;
}
async function keep(x: Kept | null): Promise<void> { const s = ctx.session; if (!s) return; mem = x; loaded = s.uid; if (x) await IDB.set(slot(), await sealJSON(s.dek, x, "kitekey")); else await IDB.del(slot()); }
const word = (n: number): string => { const A = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789", b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map((x) => A[x % A.length]).join(""); };

function keySetup(why = ""): void {
  openSheet("Set up your Kite key", `${why ? `<div class="banner" role="alert">${esc(why)}</div>` : ""}<p class="note" style="margin-top:0">Zerodha gives you a free one on developers.kite.trade. You do this once.</p>
    <div class="list">${row("1. Make a Personal app there", "It is free. Not the ₹500 a month one", `<a class="btn sm" href="${DEV}" target="_blank" rel="noopener">Open</a>`)}${row("2. Give it this address", "As its Redirect URL: kp-akhila-vrutta.web.app/kite", '<button class="btn sm" type="button" id="kCp">Copy</button>')}</div>
    <div class="f" style="margin-top:12px"><label for="kA">3. API key</label><input id="kA" type="text" maxlength="40" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></div><div class="f"><label for="kZ">4. API secret</label><input id="kZ" type="password" maxlength="40" autocomplete="off"></div>
    ${note("The secret goes to our server, locked", "Zerodha says it must not stay in a phone app. Only this phone can unlock it, nobody can read it back, and you can remove it any time in Settings.")}
    ${note("The key alone opens nothing", "Each time, you also sign in to Kite. The app only reads: it has no way to buy, sell or move money.")}
    <div class="btns"><button class="btn" type="button" id="kX">Cancel</button><button class="btn pri" type="button" id="kGo">Save</button></div>`, (s) => {
    const v = (id: string): string => s.querySelector<HTMLInputElement>("#" + id)!.value.trim(); let busy = false;
    on(s, "kX", () => closeModal()); on(s, "kCp", () => void navigator.clipboard.writeText(BACK).then(() => toast("Address copied"), () => toast(BACK)));
    on(s, "kGo", () => {
      const key = v("kA"), secret = v("kZ"), ok = /^[A-Za-z0-9]{8,40}$/; if (!ok.test(key)) { toast("Paste the API key."); return; } if (!ok.test(secret)) { toast("Paste the API secret."); return; } if (busy) return; busy = true;
      const lock = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
      port.server({ what: "save", key, secret, lock }).then(async () => { await keep({ key, lock }); closeModal(); E().refresh(); toast("Key saved"); await kiteNow(); }, () => { busy = false; toast("It couldn't be saved. Check the internet and try again."); });
    });
  });
}
let busy = false;
/** Sign in on Kite's page, then today's trades and the wallet. */
export async function kiteNow(): Promise<void> {
  if (!canMail()) { toast("This works in the Android app."); return; } if (busy) return;
  const K = await load(); if (!K) { keySetup(); return; }
  if (!kiteRec(E().data())) { setup(() => void kiteNow()); return; }
  busy = true; const back = expectAway();
  try {
    const st = word(24), r = await port.sign(K.key, st); back(); if (!r.token) { toast("You didn't sign in. Nothing was changed."); return; } if (r.state !== st) { toast("That sign-in wasn't started here. Try again."); return; }
    openSheet("Reading today from Kite", '<p class="note" style="margin-top:0" role="status">Your trades, charges and the wallet. This takes a few seconds.</p>', () => {});
    const l = await port.server({ what: "today", token: r.token, lock: K.lock }) as Live, n = takeLive(l); E().refresh();
    if (n) kiteNews(); else { closeModal(); const w = walletCheck(E().data(), kiteRec(E().data())!); toast(`Nothing new in Kite today. The wallet there has ${money(l.live).replace(/<[^>]+>/g, "")}${w && Math.abs(w.now - l.live) <= 5 ? ", the same as here" : ""}.`); }
  } catch (e) { closeModal(); failed(String((e as { message?: string }).message ?? "")); }
  finally { back(); busy = false; }
}
function failed(m: string): void {
  if (m === "nokey") { void keep(null).then(() => keySetup("The saved key can't be used any more. Set it up once again.")); return; }
  const [t, s] = m === "token" ? ["Kite didn't accept the sign-in", "The key or its secret may be wrong, or the sign-in took too long."] : m === "plan" ? ["This key can't read your trades", "Check on developers.kite.trade that the app is active and is for your own Kite account."] : m === "kite" ? ["Kite isn't answering", "Try again in a while."] : ["This couldn't be finished", "Check the internet and try again."];
  openSheet(t, `<p class="note" style="margin-top:0">${s} Nothing was changed. Console's files still bring everything.</p><div class="btns"><button class="btn" type="button" id="kX">Close</button>${m === "token" ? '<button class="btn" type="button" id="kN">New key</button>' : ""}<button class="btn pri" type="button" id="kGo">Try again</button></div>`, (x) => { on(x, "kX", () => closeModal()); on(x, "kN", () => keySetup()); on(x, "kGo", () => { closeModal(); void kiteNow(); }); });
}
/** In Kite settings. */
export const keyRow = (): string => (canMail() ? `<div class="list" style="margin-bottom:12px">${row("Kite key", "For Today's prices now. You set it up once. Zerodha ends each sign-in at 6 the next morning, so you sign in each time", '<button class="btn sm" type="button" id="kKy">Set up</button>')}</div>` : "");
export function keyMount(s: HTMLElement): void {
  void load().then((K) => { const b = s.querySelector<HTMLElement>("#kKy"); if (!b) return; if (!K) { b.onclick = () => keySetup(); return; } b.textContent = "Remove";
    b.onclick = () => { if (!b.dataset.arm) { b.dataset.arm = "1"; b.textContent = "Tap again"; return; } port.server({ what: "forget" }).then(async () => { await keep(null); closeModal(); toast("The key is removed. You can also delete the app on developers.kite.trade."); }, () => toast("It couldn't be removed. Check the internet.")); }; });
}
