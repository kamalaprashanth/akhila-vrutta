/**
 * The Play Store app's stand-in for the Health area (2 Dec 2026): scripts/build.mjs points every import of
 * health/index.ts and health/data.ts from outside this folder here when Health is off, so none of its code or
 * words are in that app. Nothing here is called with Health off (callers check HEALTH); these only keep the
 * imports whole.
 */
import type { Module } from "../types.ts";
export type { Med } from "./data.ts";
const none = (): never[] => [];
export const people = none, medsOf = none, checkupsOf = none;
export const dueOn = (): boolean => false, taken = (): boolean => false, timeLabel = (hm: string): string => hm;
export const takeMed = (): void => {}, startHealth = (): void => {};
export const health = { id: "health", label: "", icon: "", mount: () => {} } as unknown as Module;
