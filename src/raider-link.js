// Personal links: …/onlyflasks-raid/#key=k0123…
//
// The key sits after the #, which browsers never send to a server, and the page
// takes it back out of the address bar as soon as it has read it. Apps Script
// decides what the key may do; nothing here protects anything by itself.

/** The key in a URL hash, or "" when there is none. */
export function keyFromHash(hash) {
  const found = /^#\/?(?:.*[?&])?key=([^&]*)/u.exec(String(hash || ""));
  if (!found) return "";
  // Chat apps like to glue a bracket or a full stop onto the end of a link.
  return found[1].replace(/[^a-z0-9]+$/iu, "").slice(0, 80);
}

export const personalLink = (site, key) => `${String(site).replace(/#.*$/u, "")}#key=${key}`;

/** A request with whatever proof this browser holds added to it. */
export const withAccess = (payload, { raiderKey = "", token = "" } = {}) => ({
  ...(raiderKey ? { raiderKey } : {}),
  ...(token ? { token } : {}),
  ...payload,
});

/**
 * What Apps Script said about a key. "unsupported" is a deployment from before
 * personal links: it takes the question for a wishlist save and complains.
 */
export function readIdentity(reply) {
  if (reply?.ok && "raider" in reply) {
    const raider = reply.raider;
    return raider ? { state: "known", raider: { id: Number(raider.characterId), name: String(raider.characterName || "") } } : { state: "unknown" };
  }
  return /characterId is required/iu.test(String(reply?.error || "")) ? { state: "unsupported" } : { state: "unreachable" };
}
