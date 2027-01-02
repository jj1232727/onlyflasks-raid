import test from "node:test";
import assert from "node:assert/strict";
import { TIER_CURIO, tierSources } from "../src/tier-sources.js";

const boss = { encounterId: 2874, items: [
  { itemId: 3, slot: "Hands", armorType: "Cloth" },
  { itemId: 1, slot: "Hands", armorType: "Cloth", tierToken: true },
  { itemId: 2, slot: "Hands", armorType: "Mail", tierToken: true },
  { itemId: 4, slot: "Waist", armorType: "Cloth" },
  { itemId: 5, slot: "Head" },
] };
const found = (...args) => tierSources(...args).map((x) => [x.item.itemId, x.kind]);

test("finds the token and the catalyst base for a missing slot, own armor only", () => {
  assert.deepEqual(found(boss, ["HANDS", "HEAD"], "Cloth"), [[1, "token"], [3, "catalyst"]]);
});
test("offers nothing for slots that already hold tier", () => {
  assert.deepEqual(found(boss, ["LEGS"], "Cloth"), []);
  assert.deepEqual(found({ encounterId: 2895, items: [] }, [], "Cloth"), []);
});
test("the curio fills any missing slot, from Ula'tek only", () => {
  const [curio] = tierSources({ encounterId: 2895, items: [] }, ["HEAD", "LEGS"], "Plate");
  assert.equal(curio.item, TIER_CURIO);
  assert.deepEqual([curio.kind, curio.slots], ["curio", ["HEAD", "LEGS"]]);
});
