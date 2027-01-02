// "Does this raider still want this drop?" when they may already have it.
//
// The board calls a slot finished at Myth 334, but the last bosses' items go to
// 344. Someone wearing the 341 copy was therefore never listed for the 344, even
// with a droptimizer from this week saying it is an upgrade. A measured gain
// outranks the track rule; only a copy already at the top is really done.

// Fully upgraded item level a drop can reach. Only the last two bosses of The
// Venomous Abyss go past 334 on Mythic: these are the levels Raidbots sims each
// boss at. Keyed by journal encounter id.
const TOP_ITEM_LEVEL = { normal: 308, heroic: 321, mythic: 334 },
  EXTENDED_BOSSES = new Set([2883, 2895]); // The Coiled Altar, Ula'tek
export const topItemLevel = (boss, difficulty) =>
  difficulty === "mythic" && EXTENDED_BOSSES.has(Number(boss?.encounterId)) ? 344 : TOP_ITEM_LEVEL[difficulty];

// `sim` must already be a current-week number: a stale one may predate the copy
// being worn, and would list people for items they have since been given.
export const stillNeeds = ({ satisfied, sim, wornCopy, top }) => {
  if (!satisfied) return true;
  if (!(sim > 0)) return false;
  return !wornCopy || (wornCopy.itemLevel || 0) < top;
};

// Item-level gain to show. Against a better-levelled copy of the same item the
// raw drop level reads as a loss, so compare what the drop upgrades to instead.
export const dropGain = ({ expected, worn, itemId, top }) => {
  if (!worn) return expected;
  const level = worn.itemLevel || 0;
  return +worn.itemId === +itemId && level >= expected
    ? Math.max(0, top - level)
    : expected - level;
};

// One number for a raider on one boss: the best sim in each slot, added up. Two
// trinkets off one boss are alternatives to each other, not a combined gain.
export const bossGain = (claims, slotOf) => {
  const best = new Map();
  for (const { sim, slot } of claims) {
    if (!(sim > 0)) continue;
    const key = slotOf(slot);
    best.set(key, Math.max(best.get(key) || 0, sim));
  }
  return [...best.values()].reduce((sum, value) => sum + value, 0);
};
