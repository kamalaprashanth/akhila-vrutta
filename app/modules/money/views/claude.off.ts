/** Get help from Claude is only on the website: what the Android app's build gets instead of claude.ts (scripts/build.mjs). */
import type { Page } from "./pages.ts";
export const CL_UP: Record<string, string> = {};
export const CL_NAMES: Record<string, string> = {};
export const helpLine = (): string => "";
export const claudePage: Page = { html: () => "" };
