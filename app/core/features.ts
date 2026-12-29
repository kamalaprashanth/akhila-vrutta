/**
 * What this copy of the app carries. __HEALTH__: the Health area (readings, lab reports, medicines, check-ups and
 * their reminders). The website has it; the Play Store app is built without it (owner's decision, 2 Dec 2026:
 * Play needs an organisation account for health features), so its code and words aren't in that app at all.
 * scripts/build.mjs defines __HEALTH__ as true or false (AV_HEALTH; off for AV_MOBILE unless AV_HEALTH=1), so what
 * it guards folds away, and points imports of the Health area at its empty stand-in (modules/health/off.ts).
 * Anything built without that (tests) gets true from here: files that use __HEALTH__ import this file first.
 */
declare global { const __HEALTH__: boolean; const __ICONS__: { host: string; here: string[] } | null }
(globalThis as { __HEALTH__?: boolean }).__HEALTH__ ??= true;
/* __ICONS__: in the Android app, the address the icons it doesn't carry load from, and the 3D ones it carries
   (scripts/icons-here.mjs, 29 Dec 2026). null: every icon is here (the website, tests). */
(globalThis as { __ICONS__?: unknown }).__ICONS__ ??= null;
export {};
