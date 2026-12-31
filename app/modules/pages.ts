import { life } from "../orbit/life.ts";
import type { Module } from "./types.ts";
import { settings } from "./settings.ts";
import { money } from "./money/index.ts";
import { household } from "./household/index.ts";
import { habits } from "./habits/index.ts";
import { today } from "./today/index.ts";
import { search } from "./search/index.ts";
import { profile } from "./profile/index.ts";
import { calendar } from "./calendar/index.ts";
import { family } from "./family/index.ts";
import { help } from "./help/index.ts";
import { plans } from "./plans/index.ts";
import { records } from "./records/index.ts";
import { privateSpace } from "./private/index.ts";
import { activity } from "./activity/index.ts";
import { more } from "./more/index.ts";
import { lnview } from "./loanshare/index.ts";

import { health } from "./health/index.ts";
export { health };

import { documents as docs } from "./documents/index.ts";
import "../core/features.ts";   // __HEALTH__: is the Health area in this copy of the app (features.ts)
export { docs };

export { today };
/** In the side menu's order. */
export const MODULES: Module[] = [today, money, household, ...(__HEALTH__ ? [health] : []), records, habits, docs, calendar, profile, help, settings, search, family, plans, privateSpace, activity, more, lnview, life];   // Calendar just above Profile (27 Nov 2026)
