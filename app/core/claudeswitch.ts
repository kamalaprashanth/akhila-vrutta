/**
 * Settings › Privacy › Ask Claude (approved, 13 Dec 2026): off for everyone, the app's owner included, until
 * turned on. Kept as a record in the account's own (encrypted) store, so it's the same on every device.
 */
import { ctx } from "./app.ts";
import { META } from "./store.ts";

export const CLAUDE_REC = "claude";
export const claudeOn = (): boolean => { const r = ctx.store?.get(META, CLAUDE_REC) as { on?: boolean; deleted?: boolean } | undefined; return !!r && !r.deleted && r.on === true; };
export function setClaude(on: boolean): void { ctx.store?.writeMany([{ c: META, id: CLAUDE_REC, r: { id: CLAUDE_REC, on, at: Date.now() } }]); }
export const CLAUDE_OFF = "Claude is off. Turn it on in Settings › Privacy › Ask Claude.";
