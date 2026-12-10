// Phase 3 of the revamp (10 Dec 2026): a tapped reminder opens its section's page after unlocking; only safe
// in-app addresses are followed.
import { test } from "node:test";
import assert from "node:assert/strict";
(globalThis as Record<string, unknown>).window ??= globalThis;
const { allNotes, setReminderSource } = await import("../../app/core/reminders.ts");
const { __test } = await import("../../app/core/phone.ts");

test("each section's reminders carry the page to open", () => {
  const at = new Date(Date.now() + 86400000);
  setReminderSource("money", () => [{ title: "Rent due", at }]);
  setReminderSource("household", () => [{ title: "Pest control", at }]);
  setReminderSource("documents", () => [{ title: "Passport renewal", at, route: "#/docs" }]);
  const by = Object.fromEntries(allNotes().map((n) => [n.title, n.route]));
  assert.equal(by["Rent due"], "#/money/plan");
  assert.equal(by["Pest control"], "#/household/due");
  assert.equal(by["Passport renewal"], "#/docs");
});
test("only the app's own pages are followed", () => {
  assert.equal(__test.safeRoute("#/money/plan"), "#/money/plan");
  assert.equal(__test.safeRoute("https://evil.example"), "");
  assert.equal(__test.safeRoute("#/x'><img"), "");
  assert.equal(__test.safeRoute(5), "");
});
