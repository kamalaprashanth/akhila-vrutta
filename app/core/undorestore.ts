/** Undo after restoring a backup (approved 31 Dec 2026): what was here just before is kept on this device for 30 days, encrypted as every backup is, and opens with the account's own key. */
import { ctx } from "./app.ts";
import { BACKED_UP, readOutside, restoreSet, type Contents } from "./backup.ts";
import { openJSON } from "./crypto.ts";
import { IDB } from "./idb.ts";

const KEEP = 30 * 864e5, key = (): string => `prerestore:${ctx.session?.home ?? ""}`;
/** `at`: when the restore was done. `from`: when the backup that was restored was made. */
export interface Before { at: number; from: string; /** a data file was loaded, not a backup restored */ file?: true; bytes: Uint8Array<ArrayBuffer> }
export async function keepBefore(bytes: Uint8Array<ArrayBuffer>, from: string, file = false): Promise<boolean> { try { await IDB.set(key(), { at: Date.now(), from, bytes, ...(file ? { file: true as const } : {}) } satisfies Before); return true; } catch { return false; } }
export async function keptBefore(): Promise<Before | null> {
  const k = await IDB.get<Before>(key()).catch(() => undefined); if (!k) return null;
  if (Date.now() - k.at > KEEP) { await forgetBefore(); return null; }
  return k;
}
export const forgetBefore = (): Promise<void> => IDB.del(key()).then(() => undefined, () => undefined);
/** Puts back what was here before the restore. The kept copy goes only once everything is back. */
export async function undoRestore(tell: (done: number, all: number) => void): Promise<{ written: number; removed: number }> {
  const k = await keptBefore(), s = ctx.session, st = ctx.store; if (!k || !s || !st) throw new Error("There's nothing to undo on this device.");
  const c = await openJSON<Contents>(s.dek, readOutside(k.bytes).data, "backup"), res = await st.replaceAll(restoreSet(c, true), tell, BACKED_UP());
  await forgetBefore(); return res;
}
