// Tier set accounting.
//
// The rule that matters: a set bonus counts PIECES, not tracks. Three Champion
// pieces plus one Hero piece is four pieces, so 4PC is active — reporting that
// as "Champion 3/4" reads as incomplete when the bonus is already running.
// Track is reported separately, because it says who still owes upgrades.
//
// The second rule: a piece sitting in bags, or a base plus a catalyst charge,
// is a bonus the raider could switch on today. Surfacing that gap is the whole
// point of the board — it is how you see someone sitting on an unspent upgrade.

import { slot } from "./gear-slots.js";

export const TIER_SLOTS = ["HEAD", "SHOULDER", "CHEST", "HANDS", "LEGS"];
export const TIER_SLOT_KEY = { HEAD: "head", SHOULDER: "shoulder", CHEST: "chest", HANDS: "hands", LEGS: "legs" };
const TRACK_NAMES = ["", "Champion", "Hero", "Myth"];

// Upgrade-track bonus id bands for Midnight Season 2.
//
// The Myth band used to stop at 12854, because that was Myth 6/6 when the
// season shipped. The track was then extended past rank 6, and anything above
// it fell through every band and came back 0 — which does not mean "no track",
// it means "worse than Champion". So a raider who had upgraded their BiS to the
// top read as not owning it at all, and BiS coverage reported far less gear
// than the roster actually had. Keep the bands wide enough for the whole track.
const CHAMPION = [12833, 12838], HERO = [12841, 12846], MYTH = [12849, 12857];
// The rank we treat as done, for the "Myth 6/6" badges.
//
// The track runs deeper than this — 12856 is rank 8 at 341, and there is a rank
// above that — but those come off the last mythic boss, so chasing them is a
// Cutting Edge project and not what the loot board is for. Myth 6/6 at 334 is
// BiS here: a raider holding 334 is finished in that slot, and the badge has to
// say so rather than read "6/9" and send them after two more upgrades. Anything
// above the ceiling still counts as finished, and its item level is shown
// beside the badge, so nothing is hidden by capping the number.
export const BIS_RANK = 6;
// Crafted gear carries no upgrade track — it ranks on its own crafting tier, so
// currentSeasonCraftOrder answers for it. 12214 is the marker build-app-data
// uses for `crafted`, kept the same here so both agree on what crafted means.
const CRAFTED_BONUS = 12214;
// Myth 6/6 for this season. Hero tops out at 321 and Champion at 308, so
// nothing below Myth can reach this — which makes item level a sound backstop
// for a rank marker we have not seen before.
//
// It is needed because the top of the track does not always carry a 128xx id:
// the fully upgraded Mythic drop (344) is marked 13848 instead, and the ids
// around it (13846, 13847) are the Venomcursed affix rather than ranks — they
// appear alongside 12854 at 334 and alongside 13848 at 344, so they cannot be
// rank markers. Rather than invent a band from one observed id, read the item
// level, which Blizzard always gives us and which cannot be mistaken.
const MYTH_ITEM_LEVEL = 334;

const inBand = (bonuses, [low, high]) => bonuses.some((id) => id >= low && id <= high);

export const trackOrder = (item) => {
  const bonuses = (item?.bonusList || []).map(Number);
  if (inBand(bonuses, MYTH)) return 3;
  if (inBand(bonuses, HERO)) return 2;
  if (inBand(bonuses, CHAMPION)) return 1;
  if (bonuses.includes(CRAFTED_BONUS)) return 0;
  return (item?.itemLevel || 0) >= MYTH_ITEM_LEVEL ? 3 : 0;
};
export const trackName = (item) => TRACK_NAMES[trackOrder(item)];
// Compact badge for the slot chips: C / H / M, or — for off-season and empty.
export const trackLetter = (item) => TRACK_NAMES[trackOrder(item)]?.[0] || "—";
// Rank within the track, 0 when there is nothing to read it from.
//
// An item the item-level backstop placed on the Myth track carries no rank id,
// so there is no number in it - but it is at or above 334, which is the ceiling,
// so it is finished and reports the ceiling rank. Without this every 344 item
// read as a bare "Myth" while a 341 read "Myth 6/6", making the better piece
// look like the less finished one.
export const trackRank = (item) => {
  const bonus = (item?.bonusList || [])
    .map(Number)
    .find((id) => [CHAMPION, HERO, MYTH].some(([low, high]) => id >= low && id <= high));
  if (bonus) {
    return bonus >= MYTH[0] ? bonus - (MYTH[0] - 1) : bonus >= HERO[0] ? bonus - (HERO[0] - 1) : bonus - (CHAMPION[0] - 1);
  }
  return (item?.itemLevel || 0) >= MYTH_ITEM_LEVEL && trackOrder(item) === 3 ? BIS_RANK : 0;
};

export const bonusForPieces = (pieces) => (pieces >= 4 ? 4 : pieces >= 2 ? 2 : 0);

// The class's tier item ids for this season, keyed by our slot names.
export function tierIdsForClass(tierItemsBySlot, classId) {
  const raw = tierItemsBySlot?.[classId] || tierItemsBySlot?.[String(classId)] || {};
  const ids = {};
  for (const slotName of TIER_SLOTS) {
    const id = Number(raw[TIER_SLOT_KEY[slotName]] || 0);
    if (id) ids[slotName] = id;
  }
  return ids;
}

// `charges` is null when the /simc export never reported the catalyst currency
// - see currentCatalystBalance. A convertible base then cannot be sorted into
// "ready" or "waiting", because both state a fact about charges we do not have,
// so it gets its own state. Everything that only cares "is this slot still open"
// treats it exactly like waiting; only the claim about charges is withheld.
export function tierSetStatus({ equipment = [], bags = [], tierIds = {}, charges = 0 }) {
  const chargesKnown = charges !== null && charges !== undefined;
  const allTierIds = new Set(Object.values(tierIds).map(Number));

  // A slot describes the character, not their inventory: what is ON them right
  // now. Bags and the vault are separate holdings and get their own rows — the
  // chip row was previously showing a bag item's icon in a slot the raider had
  // something else equipped in, which read as "they are wearing this".
  const slots = TIER_SLOTS.map((slotName) => {
    const tierId = Number(tierIds[slotName] || 0),
      inSlot = equipment.filter((i) => slot(i.slot) === slotName),
      equippedPiece = tierId ? inSlot.find((i) => +i.itemId === tierId) : undefined,
      worn = equippedPiece || inSlot[0],
      // A worn non-tier piece of this season can feed the Catalyst. Off-season
      // gear cannot, so it reads as nothing usable.
      wornBase = equippedPiece ? undefined : inSlot.find((i) => trackOrder(i) > 0 && !allTierIds.has(+i.itemId));
    return {
      slot: slotName,
      tierId,
      worn,
      base: wornBase,
      source: worn,
      sourceTrack: trackName(worn),
      sourceTrackOrder: trackOrder(worn),
      track: trackName(worn),
      trackOrder: trackOrder(worn),
      state: equippedPiece
        ? "tier"
        : wornBase
          ? (chargesKnown ? (charges > 0 ? "ready" : "waiting") : "unknown")
          : "missing",
      evidence: worn,
    };
  });

  // Everything held elsewhere that could still become a tier piece.
  const inTierSlot = (i) => TIER_SLOTS.includes(slot(i.slot));
  const bagTier = bags.filter((i) => allTierIds.has(+i.itemId)),
    bagBases = bags.filter((i) => inTierSlot(i) && trackOrder(i) > 0 && !allTierIds.has(+i.itemId));

  const bySlot = (items) => new Set(items.map((i) => slot(i.slot)));
  const tierSlots = new Set(slots.filter((x) => x.state === "tier").map((x) => x.slot)),
    bagTierSlots = bySlot(bagTier),
    baseSlots = new Set([
      ...slots.filter((x) => x.state === "ready" || x.state === "waiting" || x.state === "unknown").map((x) => x.slot),
      ...bySlot(bagBases),
    ]);

  const count = (state) => slots.filter((x) => x.state === state).length,
    pieces = count("tier"),
    ready = count("ready"),
    // An unreported charge balance is not a charge, so these slots sit with the
    // ones that are still blocked. The card's "?" is what says which it is.
    waiting = count("waiting") + count("unknown"),
    missing = count("missing");

  // Track mix over equipped pieces only — a bag piece is not giving stats yet.
  const trackMix = {};
  for (const entry of slots) {
    if (entry.state === "tier" && entry.track) trackMix[entry.track] = (trackMix[entry.track] || 0) + 1;
  }

  // Count each slot once, best path first: already worn > free from bags >
  // convert with a charge. Otherwise a slot holding both a bag piece and a
  // base would be counted twice and reachable could exceed five.
  const freeSlots = [...bagTierSlots].filter((s) => !tierSlots.has(s)).length,
    convertibleSlots = [...baseSlots].filter((s) => !tierSlots.has(s) && !bagTierSlots.has(s)).length,
    // Unknown charges count as none: `reachable` drives "can self-solve", and
    // promising a 4PC nobody can actually assemble is the worse mistake.
    catalysable = Math.min(convertibleSlots, Math.max(0, chargesKnown ? charges : 0)),
    reachable = Math.min(TIER_SLOTS.length, pieces + freeSlots + catalysable),
    setBonus = bonusForPieces(pieces),
    reachableBonus = bonusForPieces(reachable);

  return {
    slots, pieces, ready, waiting, missing,
    bagTier, bagBases,
    stored: freeSlots,
    trackMix, setBonus, reachable, reachableBonus,
    freePieces: freeSlots,
    convertibleSlots,
    catalysable,
    // A better set bonus available right now, with no new drops needed.
    hiddenUpgrade: reachableBonus > setBonus,
    // The raid-leader verdict, in priority order:
    //   done   — already 4PC, do not spend loot here
    //   self   — can hit 4PC themselves today (bags and/or charges in hand)
    //   charge — has the bases but not the charges; a charge unblocks them
    //   drop   — needs the boss to actually drop something
    verdict:
      pieces >= 4 ? "done"
        : reachable >= 4 ? "self"
          : pieces + freeSlots + convertibleSlots >= 4 ? "charge"
            : "drop",
  };
}

// "Should we go back and clear Normal/Heroic for tier?"
//
// The set-bonus half of that question is difficulty-blind — a piece is a piece,
// so any difficulty fills an empty slot. The item-level half is not: a run only
// upgrades someone if its track beats what they already wear. Scoring both per
// difficulty is the only way to compare Normal against Heroic against Mythic.
//
// `targetTrackOrder`: 1 Champion (Normal), 2 Hero (Heroic), 3 Myth (Mythic).
export function tierDifficultyValue(statuses, targetTrackOrder) {
  let needFor4 = 0, selfSolve = 0, newPieces = 0, trackUpgrades = 0, upgradeSlots = 0;
  for (const status of statuses) {
    const emptySlots = status.slots.filter((s) => s.state !== "tier").length;
    if (emptySlots > 0) newPieces++;
    // Below 4PC and a run here could carry them there.
    if (status.pieces < 4 && status.pieces + emptySlots >= 4) {
      if (status.reachable >= 4) selfSolve++;
      else needFor4++;
    }
    // Count any slot whose best current track is below this run's — an equipped
    // Champion tier piece and a Champion base they have yet to convert are both
    // improved by a Heroic drop.
    const below = status.slots.filter(
      (s) => s.sourceTrackOrder > 0 && s.sourceTrackOrder < targetTrackOrder,
    ).length;
    if (below > 0) trackUpgrades++;
    upgradeSlots += below;
  }
  return {
    needFor4, selfSolve, newPieces, trackUpgrades, upgradeSlots,
    // worth  — someone reaches 4PC who cannot get there alone
    // ilvl   — nobody gains a bonus, but equipped tier would move up a track
    // skip   — nothing here for anyone
    verdict: needFor4 > 0 ? "worth" : upgradeSlots > 0 ? "ilvl" : "skip",
  };
}

// Roster roll-up. Answers "do we need to run this boss for tier?" directly.
export function tierRosterSummary(rows) {
  const tally = { done: 0, self: 0, charge: 0, drop: 0, charges: 0 };
  for (const row of rows) {
    tally[row.verdict] = (tally[row.verdict] || 0) + 1;
    tally.charges += Math.max(0, Number(row.charges) || 0);
  }
  return tally;
}
