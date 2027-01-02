import test from "node:test";
import assert from "node:assert/strict";
import { bossGain, dropGain, stillNeeds, topItemLevel } from "../src/loot-needs.js";
import { equipped, slot } from "../src/gear-slots.js";

const bow = { slot: "MAIN_HAND", itemId: 268207, itemLevel: 341 };

test("a bow the journal calls Ranged is a main-hand weapon", () => {
  assert.equal(slot("Ranged"), "MAIN_HAND");
  assert.equal(equipped({ equipment: [bow] }, { itemId: 268207, slot: "Ranged" }), bow);
});

test("a 341 copy still needs the 344 when this week's sim says so", () => {
  const ask = (sim, wornCopy) => stillNeeds({ satisfied: true, sim, wornCopy, top: 344 });
  assert.equal(ask(0.83, bow), true);
  assert.equal(ask(null, bow), false);
  assert.equal(ask(-0.2, bow), false);
  assert.equal(ask(0.83, { ...bow, itemLevel: 344 }), false);
});

test("only the last two bosses' drops go past 334", () => {
  assert.equal(topItemLevel({ encounterId: 2895 }, "mythic"), 344);
  assert.equal(topItemLevel({ encounterId: 2895 }, "heroic"), 321);
  assert.equal(topItemLevel({ encounterId: 2888 }, "mythic"), 334);
  assert.equal(topItemLevel({}, "mythic"), 334);
});

test("an unsatisfied target is needed with or without a sim", () => {
  assert.equal(stillNeeds({ satisfied: false, sim: null, top: 321 }), true);
});

test("gain over a better copy of the same item is measured at its top level", () => {
  const gain = (worn, itemId = 268207) => dropGain({ expected: 327, worn, itemId, top: 344 });
  assert.equal(gain(bow), 3);
  assert.equal(gain({ ...bow, itemLevel: 314 }), 13);
  assert.equal(gain(bow, 1), -14);
  assert.equal(gain(undefined), 327);
});

test("boss gain adds slots but not alternatives within one", () => {
  const claims = [{ sim: 2, slot: "Trinket" }, { sim: 3, slot: "Trinket" }, { sim: 1, slot: "Ranged" }, { sim: null, slot: "Head" }, { sim: -1, slot: "Neck" }];
  assert.equal(bossGain(claims, slot), 4);
});
