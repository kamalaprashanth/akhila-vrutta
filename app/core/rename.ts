/**
 * Scrambled record names (approved, 13 Dec 2026): your own home's documents are named by a keyed hash of the
 * record's id, so the cloud no longer shows dates or kinds in the names. Records saved before are moved once,
 * a little after the app opens, and only after a backup: to your Google Drive when it's connected, and always
 * kept on this phone too (Settings › Backup offers it for 30 days).
 */
import { ctx } from "./app.ts";
import { backupNow } from "./backup-auto.ts";
import { backupDrive, backupToDrive, fileName, logBackup } from "./backup.ts";
import { IDB } from "./idb.ts";

const KEEP = 30 * 864e5;
type Kept = { at: number; bytes: Uint8Array<ArrayBuffer>; name: string };
const key = (): string => `premove:${ctx.session?.home ?? ""}`;

/** The backup made before the move, while it's kept on this phone. */
export async function keptBackup(): Promise<Kept | null> {
  const k = await IDB.get<Kept>(key()).catch(() => undefined);
  if (!k) return null;
  if (Date.now() - k.at > KEEP) { await IDB.del(key()).catch(() => undefined); return null; }
  return k;
}

let running = false;
export async function moveNames(): Promise<void> {
  const st = ctx.store;
  if (running || !st || !st.toMove()) return;
  running = true;
  try {
    if (!(await keptBackup())) {
      const bytes = await backupNow(), name = fileName().replace(".avb", "-before-update.avb");
      await IDB.set(key(), { at: Date.now(), bytes, name } satisfies Kept);
      const d = backupDrive();
      if (d?.available()) { try { await backupToDrive(bytes); logBackup(bytes.length, "drive", name); } catch (e) { console.warn("backup before the move", e); } }
    }
    const n = await st.moveNames();
    if (n) console.info(`moved ${n} records to scrambled names`);
  } catch (e) { console.warn("move names", e); }
  finally { running = false; }
}
