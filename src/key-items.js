// The items worth a loot discussion: weapons, trinkets, and cantrips - armor and
// jewelry with an effect a stat budget does not explain. Everything else is item
// level, and sorts itself out.
import { slot } from "./gear-slots.js";

const WEAPON_SLOTS = new Set(["MAIN_HAND", "OFF_HAND"]);
// Several Venomous Abyss necks and rings carry only this raid-wide resistance.
// It flags them as special without making them worth fighting over.
const RESISTANCE = /Equip:\s*Damage taken from Deadly Venom[^.]*?reduced by \d+%\.?/giu;

export const isCantrip = (item) => {
  if (!item?.specialEffect) return false;
  const text = String(item.effectText || "");
  return !text || text.replace(RESISTANCE, "").trim() !== "";
};

// Which coverage column an item belongs to, or null when it is ordinary armor.
export const keyColumn = (item) => {
  const itemSlot = slot(item?.slot);
  if (itemSlot === "TRINKET" || WEAPON_SLOTS.has(itemSlot)) return itemSlot;
  return isCantrip(item) ? "CANTRIP" : null;
};
export const isKeyItem = (item) => keyColumn(item) !== null;
