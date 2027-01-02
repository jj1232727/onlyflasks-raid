import test from "node:test";
import assert from "node:assert/strict";
import { isCantrip, isKeyItem, keyColumn } from "../src/key-items.js";

const venom = "Equip: Damage taken from Deadly Venom on the Coiled Isle and within the Venomous Abyss reduced by 7%.";

test("weapons, off-hands and trinkets always count", () => {
  assert.equal(keyColumn({ slot: "Trinket" }), "TRINKET");
  assert.equal(keyColumn({ slot: "Ranged" }), "MAIN_HAND");
  assert.equal(keyColumn({ slot: "Held In Off-hand" }), "OFF_HAND");
});
test("armor counts only with a real effect", () => {
  assert.equal(isKeyItem({ slot: "Chest" }), false);
  assert.equal(keyColumn({ slot: "Chest", specialEffect: true, effectText: "Equip: Your attacks have a chance to erupt." }), "CANTRIP");
});
test("venom resistance alone is not a cantrip, but does not hide one", () => {
  assert.equal(isCantrip({ slot: "Neck", specialEffect: true, effectText: venom }), false);
  assert.equal(isCantrip({ slot: "Neck", specialEffect: true, effectText: `${venom} Equip: Your spells have a chance to increase a stat.` }), true);
});
