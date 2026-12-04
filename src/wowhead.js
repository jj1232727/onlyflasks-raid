export class WowheadError extends Error {
  constructor(message, { status, cause } = {}) {
    super(message, { cause });
    this.name = "WowheadError";
    this.status = status;
  }
}

export function parseUpgradeTrack(tooltip) {
  const match = tooltip?.match(/Upgrade Level:\s*([^<]+?)\s*<!--uindex-->\s*(\d+\s*\/\s*\d+)/iu);
  if (!match) return null;
  return {
    track: match[1].trim(),
    rank: match[2].replace(/\s/gu, ""),
  };
}

// Secondary stats off a tooltip.
//
// Blizzard's static item endpoint reports an item's stats at its base level,
// and for this season's raid gear that comes back empty - the stats arrive with
// the bonus ids. The tooltip has the resolved numbers, so read them there.
//
// The absolute values are whatever level the tooltip rendered at, which is not
// the level the raider is wearing. Callers compare the SHAPE (the split between
// secondaries) rather than the numbers, because that is what survives scaling.
export function parseSecondaryStats(tooltip) {
  const stats = [];
  for (const match of String(tooltip || "").matchAll(/<!--rtg\d+-->([\d,]+)\s+([^<]+)<\/span>/gu)) {
    const label = match[2].trim().toUpperCase().replace(/\s+/gu, "_");
    if (!/CRITICAL_STRIKE|HASTE|MASTERY|VERSATILITY/u.test(label)) continue;
    stats.push({
      type: label === "CRITICAL_STRIKE" ? "CRIT_RATING" : `${label}_RATING`,
      value: Number(match[1].replace(/,/gu, "")),
    });
  }
  return stats;
}

async function tooltip(itemId, { bonusList } = {}, fetchImpl = fetch) {
  const url = new URL(`https://nether.wowhead.com/tooltip/item/${itemId}`);
  url.searchParams.set("dataEnv", "1");
  url.searchParams.set("locale", "0");
  if (bonusList?.length) url.searchParams.set("bonus", bonusList.join(":"));

  let response;
  try {
    response = await fetchImpl(url, { headers: { accept: "application/json" } });
  } catch (cause) {
    throw new WowheadError(`Could not resolve item ${itemId}: ${cause.message}`, { cause });
  }
  if (!response.ok) {
    throw new WowheadError(`Wowhead returned HTTP ${response.status} for item ${itemId}.`, {
      status: response.status,
    });
  }
  return (await response.json()).tooltip;
}

export async function fetchUpgradeTrack(item, fetchImpl = fetch) {
  return parseUpgradeTrack(await tooltip(item.itemId, { bonusList: item.bonusList }, fetchImpl));
}

export async function fetchSecondaryStats(itemId, fetchImpl = fetch) {
  return parseSecondaryStats(await tooltip(itemId, {}, fetchImpl));
}
