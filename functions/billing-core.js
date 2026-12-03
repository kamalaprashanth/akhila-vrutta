/* Web & family (approved 2 Dec 2026): what an account has from its Google Play purchases. No dependencies, so
   the unit tests load it directly.
     web            ₹499  the website, for you
     web_family     ₹999  the website, and a family space for up to 5 people (they join free and get the website)
     family_upgrade ₹500  adds the family space to Web (only for accounts that have Web) */
const PRODUCTS = {
  web: { web: true },
  web_family: { web: true, family: true },
  family_upgrade: { family: true, needsWeb: true },
};
const FAMILY_MAX = 5;

/** What an account has from its purchases ({ product, voided }); refunded (voided) ones don't count. */
function entitlementFrom(list) {
  const live = (list || []).filter((p) => p && !p.voided && PRODUCTS[p.product]);
  const has = (id) => live.some((p) => p.product === id);
  const web = has("web") || has("web_family");
  const family = has("web_family") || (has("family_upgrade") && web);
  return { web, family, products: [...new Set(live.map((p) => p.product))].sort() };
}

/** Adds a free gift from the app's owner (Settings › Admin, 3 Dec 2026): "web" or "web_family". `via` says where
    the web comes from: a purchase, else the gift. */
function withGift(ent, gift) {
  const g = gift === "web" || gift === "web_family" ? gift : null;
  const web = ent.web || !!g, family = ent.family || g === "web_family";
  return { ...ent, web, family, gift: g, via: ent.web ? "bought" : g ? "gift" : "" };
}

/** Why Google Play's record of a purchase doesn't count for this account, or null when it does. `acct` is the
    hash of the account's id that the app gave Google Play with the purchase. */
function checkPurchase(pp, acct) {
  if (!pp || typeof pp !== "object") return "Google Play didn't return this purchase.";
  if (pp.purchaseState === 2) return "This payment is still pending. It unlocks as soon as Google Play confirms it.";
  if (pp.purchaseState !== 0) return "This purchase was cancelled.";
  if (!pp.obfuscatedExternalAccountId || pp.obfuscatedExternalAccountId !== acct) return "This purchase was made for another Akhila Vrutta account.";
  return null;
}

/** Who gets the website: the app's owner; an account that bought it; a member of a family space whose owner has
    Web + Family (or is the app's owner). `homes` are the family spaces the account is a member of: their members
    maps. `famOf(uid)` says whether that account has Web + Family. */
async function accessFor(uid, owner, own, homes, famOf) {
  if (uid && uid === owner) return { web: true, family: true, via: "owner" };
  if (own && own.web) return { web: true, family: !!own.family, via: own.via === "gift" ? "gift" : "bought" };
  for (const members of homes || []) {
    for (const [o, role] of Object.entries(members || {})) {
      if (role === "owner" && o !== uid && (o === owner || (await famOf(o)))) return { web: true, family: false, via: "family" };
    }
  }
  return { web: false, family: false, via: "" };
}

module.exports = { PRODUCTS, FAMILY_MAX, GIFTS: ["web", "web_family"], entitlementFrom, withGift, checkPurchase, accessFor };
