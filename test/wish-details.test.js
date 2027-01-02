import test from "node:test";
import assert from "node:assert/strict";
import { wishDetails } from "../src/wish-details.js";

// As WoWAudit returned it.
const cowl = { name: "Venomkeeper's Horrific Cowl", id: 271874, slot: "head", alternative: null, wishes: [{
  specialization: "Arcane", timestamp: "2026-10-14T23:40:39.000+00:00", percentage: 0.6169, manually_edited: false, comment: null,
  outdated: { old: { item_level: 334, id: 271564 }, new: { item_level: 344, id: 271564 } } }] };

test("reads best in slot and the outdated warning", () => {
  const details = wishDetails(cowl, "Arcane");
  assert.equal(details.bestInSlot, true);
  assert.deepEqual(details.outdated, { before: { itemId: 271564, itemLevel: 334 }, now: { itemId: 271564, itemLevel: 344 } });
});
test("names the stronger item when there is one", () => {
  const details = wishDetails({ ...cowl, alternative: { item: 268241, percentage: 0.5592, item_level: 334 } }, "Arcane");
  assert.equal(details.bestInSlot, false);
  assert.deepEqual(details.better, { itemId: 268241, percentage: 0.5592, itemLevel: 334 });
});
test("a current sim carries no warning", () => {
  assert.equal(wishDetails({ ...cowl, wishes: [{ ...cowl.wishes[0], outdated: null }] }, "Arcane").outdated, null);
});
test("another spec's wish is not borrowed", () => {
  assert.equal(wishDetails(cowl, "Frost"), null);
  assert.equal(wishDetails(undefined, "Arcane"), null);
});
