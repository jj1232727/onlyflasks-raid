// Which of a boss's drops could fill a tier slot this raider is missing, and how:
//
//   token    - the boss's own set token, for that slot and armor type
//   curio    - trades for a set piece of any slot
//   catalyst - ordinary armor of the right type; the Catalyst turns it into tier
import { norm, slot } from "./gear-slots.js";

// The journal gives the curio no slot, so the data build leaves it out of the
// boss's items. Ula'tek drops it.
export const TIER_CURIO = {
  itemId: 270909,
  name: "Slumbering Coil Curio",
  slot: "",
  icon: "https://render.worldofwarcraft.com/us/icons/56/538441.jpg",
};
const CURIO_ENCOUNTER = 2895;

export function tierSources(boss, missingSlots, armorType) {
  const missing = new Set(missingSlots);
  if (!missing.size) return [];
  const sources = (boss.items || []).flatMap((item) => {
    const itemSlot = slot(item.slot);
    if (!missing.has(itemSlot) || !item.armorType || norm(item.armorType) !== norm(armorType)) return [];
    return [{ item, kind: item.tierToken ? "token" : "catalyst", slots: [itemSlot] }];
  });
  if (Number(boss.encounterId) === CURIO_ENCOUNTER)
    sources.push({ item: TIER_CURIO, kind: "curio", slots: [...missing] });
  const order = { token: 0, curio: 1, catalyst: 2 };
  return sources.sort((a, b) => order[a.kind] - order[b.kind]);
}
