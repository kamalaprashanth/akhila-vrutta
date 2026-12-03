import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const B = createRequire(import.meta.url)("../../functions/billing-core.js") as {
  PRODUCTS: Record<string, unknown>; FAMILY_MAX: number;
  withGift(e: { web: boolean; family: boolean; products: string[] }, g: unknown): { web: boolean; family: boolean; gift: string | null; via: string };
  entitlementFrom(l: { product: string; voided?: boolean }[]): { web: boolean; family: boolean; products: string[] };
  checkPurchase(pp: unknown, acct: string): string | null;
  accessFor(uid: string, owner: string, own: { web?: boolean; family?: boolean } | undefined, homes: Record<string, string>[], famOf: (u: string) => Promise<boolean>): Promise<{ web: boolean; family: boolean; via: string }>;
};

test("what a purchase gives: Web, Web + Family, and Add Family only on top of Web", () => {
  assert.deepEqual(B.entitlementFrom([]), { web: false, family: false, products: [] });
  assert.deepEqual(B.entitlementFrom([{ product: "web" }]), { web: true, family: false, products: ["web"] });
  assert.deepEqual(B.entitlementFrom([{ product: "web_family" }]), { web: true, family: true, products: ["web_family"] });
  assert.deepEqual(B.entitlementFrom([{ product: "web" }, { product: "family_upgrade" }]), { web: true, family: true, products: ["family_upgrade", "web"] });
  assert.equal(B.entitlementFrom([{ product: "family_upgrade" }]).family, false, "Add Family without Web gives nothing");
  assert.equal(B.entitlementFrom([{ product: "something" }]).web, false);
});

test("a refunded purchase stops counting", () => {
  assert.deepEqual(B.entitlementFrom([{ product: "web_family", voided: true }]), { web: false, family: false, products: [] });
  const e = B.entitlementFrom([{ product: "web", voided: true }, { product: "family_upgrade" }]);
  assert.equal(e.web, false); assert.equal(e.family, false);
  assert.equal(B.entitlementFrom([{ product: "web" }, { product: "family_upgrade", voided: true }]).family, false);
});

test("Google Play's record must be paid, and for this account", () => {
  assert.equal(B.checkPurchase({ purchaseState: 0, obfuscatedExternalAccountId: "abc" }, "abc"), null);
  assert.match(B.checkPurchase({ purchaseState: 2, obfuscatedExternalAccountId: "abc" }, "abc")!, /pending/);
  assert.match(B.checkPurchase({ purchaseState: 1, obfuscatedExternalAccountId: "abc" }, "abc")!, /cancelled/);
  assert.match(B.checkPurchase({ purchaseState: 0, obfuscatedExternalAccountId: "xyz" }, "abc")!, /another/);
  assert.match(B.checkPurchase({ purchaseState: 0 }, "abc")!, /another/);
  assert.ok(B.checkPurchase(null, "abc"));
});

test("who gets the website: the owner, a buyer, and members of a Web + Family space", async () => {
  const fam = async (u: string) => u === "payer";
  assert.equal((await B.accessFor("kp", "kp", undefined, [], fam)).via, "owner");
  assert.deepEqual(await B.accessFor("u", "kp", { web: true }, [], fam), { web: true, family: false, via: "bought" });
  assert.deepEqual(await B.accessFor("u", "kp", { web: true, family: true }, [], fam), { web: true, family: true, via: "bought" });
  // KP's wife: a member of KP's family space
  assert.deepEqual(await B.accessFor("wife", "kp", undefined, [{ kp: "owner", wife: "member" }], fam), { web: true, family: false, via: "family" });
  assert.equal((await B.accessFor("m", "kp", undefined, [{ payer: "owner", m: "member" }], fam)).via, "family");
  assert.equal((await B.accessFor("m", "kp", undefined, [{ freeloader: "owner", m: "member" }], fam)).web, false, "a space whose owner hasn't Web + Family gives nothing");
  assert.equal((await B.accessFor("m", "kp", undefined, [], fam)).web, false);
});

test("the rules allow at most 5 people in a family space, and invites only with Web + Family", () => {
  const r = readFileSync("firestore.rules", "utf8");
  assert.equal(B.FAMILY_MAX, 5);
  assert.match(r, /members\.size\(\) < 5/);
  assert.match(r, /hasFamily\(\)/);
  assert.match(r, /match \/entitlements\/\{uid\} \{\s*allow read: if allowed\(\) && request\.auth\.uid == uid;\s*\}/);
});

test("a free gift from the owner: Web or Web + Family, on top of any purchase", async () => {
  const none = B.entitlementFrom([]);
  assert.deepEqual(B.withGift(none, "web"), { web: true, family: false, products: [], gift: "web", via: "gift" });
  assert.equal(B.withGift(none, "web_family").family, true);
  assert.equal(B.withGift(none, "everything").web, false, "only the two gifts exist");
  assert.equal(B.withGift(B.entitlementFrom([{ product: "web" }]), "web_family").via, "bought");
  assert.equal(B.withGift(B.entitlementFrom([{ product: "web" }]), "web_family").family, true);
  assert.equal((await B.accessFor("g", "kp", B.withGift(none, "web"), [], async () => false)).via, "gift");
});
