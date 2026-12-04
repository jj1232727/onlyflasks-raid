// What the Catalyst did to a piece of gear, read back off the item.
//
// Two different questions share one test here, which is why they live together:
//
//   1. A tier piece converted from the wrong source. The Catalyst keeps the
//      SOURCE item's secondary stats this season, so "tier hands from Grasps of
//      the Eternal Shadow" and "tier hands from something else" wear the same
//      name and are not the same item. statsMatch is how the board tells them
//      apart.
//
//   2. A BiS item converted for its looks. Outside the five tier slots the
//      Catalyst changes only the appearance: same slot, same item level, same
//      secondaries, new item id. The board matches targets by item id, so this
//      read as the raider having lost the item.
//
// Both reduce to "do these two items have the same stat shape", pointed in
// opposite directions.
import { equippedGroup, slot } from "./gear-slots.js";
import { trackOrder } from "./tier-set.js";

// Secondaries as a share of their own total, so two copies of one item at
// different levels compare equal. BiS stats come off a tooltip rendered at
// whatever level Wowhead chose, which is not the level anyone is wearing, so
// the shape is the only part that survives.
export const statProfile = (item) => {
  const stats = (item?.secondaryStats || []).filter((stat) => stat.value > 0);
  const total = stats.reduce((sum, stat) => sum + stat.value, 0);
  return total
    ? new Map(stats.map((stat) => [stat.type.replace(/_RATING$/u, ""), stat.value / total]))
    : null;
};

// true / false, or null when either side has no stats to compare - which is not
// a mismatch and must not be read as one. Crafted gear lands here: its stats
// are chosen with missives, so there is no shape to match.
export const statsMatch = (equippedItem, desired) => {
  const actual = statProfile(equippedItem);
  const wanted = statProfile(desired);
  if (!actual || !wanted) return null;
  if (actual.size !== wanted.size || [...wanted.keys()].some((key) => !actual.has(key))) return false;
  // Rounding differs between levels, so compare within a tolerance rather than
  // exactly. A real stat split is nowhere near this close to another one.
  return [...wanted].every(([key, ratio]) => Math.abs((actual.get(key) || 0) - ratio) <= 0.06);
};

// Armour slots, which are the ones the Catalyst converts. It does not touch
// weapons, trinkets, rings or necks, and without the restriction this check
// claimed that a raider who had once been given a weapon and since replaced it
// was still wearing it.
export const CATALYST_SLOTS = new Set([
  "HEAD", "SHOULDER", "CHEST", "HANDS", "LEGS", "BACK", "WAIST", "FEET", "WRIST",
]);
// The five where the conversion also makes the piece tier.
export const TIER_CATALYST_SLOTS = new Set(["HEAD", "SHOULDER", "CHEST", "HANDS", "LEGS"]);

// The equipped piece that is `target` after a Catalyst conversion, if there is
// one. Two shapes of the same thing:
//
//   Outside a tier slot it is only an appearance change, and the converted item
//   keeps an id of its own, so any piece in the slot can be it.
//
//   In a tier slot the output is the class tier piece for that slot, so require
//   exactly that id. Nothing else can be the result of converting into tier,
//   and the restriction is what keeps a coarse match - a single-stat BiS item
//   against any single-stat piece in the slot - from claiming more than it
//   knows. The conversion is still stat-preserving, so a raider wearing their
//   class tier piece with their BiS item's stat shape converted that item: the
//   stats came from somewhere, and their own list names it in that slot.
//
// `stats` is the target's own secondary stats, passed in because a saved
// wishlist is a trimmed copy that does not carry them - reading them off the
// target would make this a no-op for anyone who has saved one. `tierIdForSlot`
// is the character's class tier item for the slot, needed only for tier slots.
export function catalyzedCopy(character, target, stats, tierIdForSlot) {
  const wornSlot = slot(target?.slot);
  if (!CATALYST_SLOTS.has(wornSlot)) return undefined;
  if (!(stats || []).some((stat) => stat.value > 0)) return undefined;
  const tierOnly = TIER_CATALYST_SLOTS.has(wornSlot);
  if (tierOnly && !Number(tierIdForSlot)) return undefined;
  const wanted = { secondaryStats: stats };
  return equippedGroup(character, target).find(
    (worn) =>
      +worn.itemId !== +target.itemId &&
      trackOrder(worn) > 0 &&
      (!tierOnly || +worn.itemId === Number(tierIdForSlot)) &&
      statsMatch(worn, wanted) === true,
  );
}
