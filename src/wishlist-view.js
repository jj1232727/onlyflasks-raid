// What the wishlist page needs to know about a list, kept out of the page.
import { PAIRED_SLOTS, norm, slot } from "./gear-slots.js";

// The in-game character sheet: armor on one side, everything else on the other.
export const WISHLIST_GROUPS = [
  { title: "Armor", slots: ["HEAD", "SHOULDER", "BACK", "CHEST", "WRIST", "HANDS", "WAIST", "LEGS", "FEET"] },
  { title: "Jewelry, trinkets and weapons", slots: ["NECK", "FINGER", "TRINKET", "MAIN_HAND", "OFF_HAND"] },
];

const NAMES = { MAIN_HAND: "Main hand", OFF_HAND: "Off hand", FINGER: "Ring" };
export const slotName = (key) => NAMES[key] || key[0] + key.slice(1).toLowerCase();

// Each wishlist entry with its place in the saved list and a readable name.
// "Ring 2" is numbered by the saved order, so sorting cannot rename it.
export function wishlistSlots(items) {
  const seen = {};
  return items.flatMap((item, originalIndex) => {
    const key = slot(item.slot);
    if (!key) return [];
    seen[key] = (seen[key] || 0) + 1;
    return [{ item, originalIndex, key, label: `${slotName(key)}${PAIRED_SLOTS.has(key) ? ` ${seen[key]}` : ""}` }];
  });
}

const same = (a, b) => Boolean(a && b) && +a.itemId === +b.itemId && +(a.sourceItemId || 0) === +(b.sourceItemId || 0) && Boolean(a.catalyst) === Boolean(b.catalyst);
export const samePick = same;

// How many slots differ from what the guild can see.
export const unsavedChanges = (current, saved) =>
  Array.from({ length: Math.max(current.length, saved.length) }).filter((_, i) => !same(current[i], saved[i])).length;

// Old dungeons list some armor twice: the original item and this season's
// remake, same name and source. Nobody can tell them apart in a list. Keep the
// one already wanted, else the newer.
export function withoutDuplicates(items, wanted = new Set()) {
  const kept = new Map();
  for (const item of items) {
    const key = `${norm(item.name)}|${norm(item.source)}`, other = kept.get(key);
    const rank = (x) => [wanted.has(+x.itemId) ? 1 : 0, +x.itemId];
    if (!other) { kept.set(key, item); continue; }
    const [a, b] = [rank(item), rank(other)];
    if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) kept.set(key, item);
  }
  return [...kept.values()];
}
