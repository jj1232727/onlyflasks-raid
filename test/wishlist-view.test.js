import test from "node:test";
import assert from "node:assert/strict";
import { WISHLIST_GROUPS, samePick, unsavedChanges, wishlistSlots, withoutDuplicates } from "../src/wishlist-view.js";

const it = (itemId, slot, extra = {}) => ({ itemId, slot, name: `i${itemId}`, ...extra });

test("rings and trinkets are numbered, others are not, and shirts are left out", () => {
  const rows = wishlistSlots([it(1, "Ring"), it(2, "Helm"), it(3, "Shirt"), it(4, "Ring"), it(5, "Main Hand")]);
  assert.deepEqual(rows.map((r) => [r.label, r.originalIndex]), [["Ring 1", 0], ["Head", 1], ["Ring 2", 3], ["Main hand", 4]]);
});
test("every slot a wishlist can name has a home on the page", () => {
  const homes = WISHLIST_GROUPS.flatMap((g) => g.slots);
  for (const s of ["Helm", "Neck", "Shoulders", "Cloak", "Chest", "Bracers", "Hands", "Waist", "Legs", "Feet", "Ring", "Trinket", "Main Hand", "Off Hand", "Ranged"])
    assert.ok(homes.includes(wishlistSlots([it(1, s)])[0].key), s);
});
test("a different base for the same tier piece is a change", () => {
  const a = it(1, "Helm", { catalyst: true, sourceItemId: 7 });
  assert.ok(samePick(a, { ...a }));
  assert.equal(unsavedChanges([a], [{ ...a, sourceItemId: 8 }]), 1);
  assert.equal(unsavedChanges([a, it(2, "Neck")], [a]), 1);
  assert.equal(unsavedChanges([a], [a]), 0);
});
test("same-named copies collapse to the wanted one, else the newer", () => {
  const old = it(100, "Helm", { name: "Crown", source: "Kings' Rest" }), remake = it(900, "Helm", { name: "Crown", source: "Kings' Rest" });
  assert.deepEqual(withoutDuplicates([old, remake]).map((x) => x.itemId), [900]);
  assert.deepEqual(withoutDuplicates([remake, old], new Set([100])).map((x) => x.itemId), [100]);
  assert.equal(withoutDuplicates([old, it(5, "Helm", { name: "Crown", source: "Elsewhere" })]).length, 2);
});
