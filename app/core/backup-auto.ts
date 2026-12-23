/** The weekly backup to Google Drive, made by itself a little after the app opens (when one is due). */
import { ctx } from "./app.ts";
import { backupDrive, backupToDrive, fileName, logBackup, makeBackup, setBackupDrive, weeklyDue, weeklyOn, type LogRec } from "./backup.ts";
import { driveBackups } from "./files.ts";
import { config } from "./firebase.ts";
import { BACKUP_LOG } from "./store.ts";
import type { PassWrap } from "./crypto.ts";
import { passWrapOf } from "./vault.ts";
import { sharedByMe } from "./family.ts";

/** Makes a backup file of everything now (for Download, Drive, or before a restore). */
export async function backupNow(): Promise<Uint8Array<ArrayBuffer>> {
  const s = ctx.session, st = ctx.store;
  if (!s || !st) throw new Error("The app is locked.");
  const wrap = (window as unknown as { AV_TEST_WRAP?: PassWrap }).AV_TEST_WRAP ?? await passWrapOf(s.home, s.uid);
  if (!wrap) throw new Error("Couldn't read your key from the cloud. Check the connection and try again.");
  // your own records, and the ones you shared with the family (review #3): a member can't delete them for good
  return makeBackup(wrap, s.dek, (c) => [...(st.own?.(c) ?? st.all(c)), ...sharedByMe(c)], config().build);
}

/** After a new passphrase: one new backup in Drive, and the older ones (they open with the old passphrase) to its bin.
 *  Returns how many older ones couldn't be removed. */
export async function replaceBackups(): Promise<number> {
  const d = backupDrive(); if (!d) throw new Error("Google Drive isn't available here.");
  const old = (await d.list()).filter((f) => f.name.endsWith(".avb")), bytes = await backupNow();
  await d.upload(fileName(), bytes);   // the new one is there before any old one goes
  logBackup(bytes.length, "drive", fileName());
  let left = 0;
  for (const f of old) await d.remove(f.id).catch(() => { left++; });
  return left;
}

let running = false;
export async function weeklyBackup(force = false): Promise<boolean> {
  const st = ctx.store, d = backupDrive();
  if (running || !st || !d || !d.available()) return false;
  if (!force && (!weeklyOn((c) => st.all(c)) || !weeklyDue(st.all<LogRec>(BACKUP_LOG)))) return false;
  running = true;
  try {
    const bytes = await backupNow();
    await backupToDrive(bytes);
    logBackup(bytes.length, "drive", fileName());
    return true;
  } finally { running = false; }
}

export function startBackups(): void {
  if (!backupDrive()) setBackupDrive(driveBackups);
  setTimeout(() => { weeklyBackup().catch((e) => console.warn("weekly backup", e)); }, 20_000);
}
